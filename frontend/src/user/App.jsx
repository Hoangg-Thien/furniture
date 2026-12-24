import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  ArrowUpDown,
  Check,
  ChevronDown,
  Filter,
  Heart,
  LogOut,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  Truck,
  Upload,
  User,
  X,
} from 'lucide-react'
import { loadProducts } from '../lib/products'
import { getApiBaseUrl, setPersistentApiBaseUrl } from '../lib/apiConfig'
import { productImageUrl } from '../lib/productImages'
import { filterByVietnameseSearch } from '../lib/vietnameseSearch'
import { readCart, saveCart, cartStorageKey, CART_TIMEOUT_MS, getProductStock, limitCartToStock, mergeCartItems } from './lib/cart'
import { FREE_SHIP_THRESHOLD, STANDARD_SHIPPING_FEE, isCheckoutPath } from './lib/checkout'
import { fetchOrderById, previewOrder } from '../lib/orders'
import {
  getCurrentUser,
  logoutUser,
  updateProfile,
  getCurrentAdminUser,
  logoutAdminUser,
} from '../lib/auth'
import AuthModal from './components/AuthModal'
import ProfileModal from './components/ProfileModal'
import AccountModal, { AccountTier, MembershipModal } from './components/AccountModal'
import OrderReviewPage from './components/OrderReviewPage'
import MyOrdersPage from './components/MyOrdersPage'
import NotificationsMenu from './components/NotificationsMenu'
import VouchersModal from './components/VouchersModal'
import NotFoundPage from './components/NotFoundPage'
import ProductDetails from './components/ProductDetails'
import ContactSupportForm from './components/ContactSupportForm'
import './App.css'

// Định dạng tiền theo kiểu hiển thị tiếng Việt.
const formatPrice = (price) => `${new Intl.NumberFormat('vi-VN').format(price)}₫`
const AdminLayout = lazy(() => import('../admin/AdminLayout'))
const AdminLoginPage = lazy(() => import('../admin/AdminLoginPage'))

// Nối các màn cửa hàng, giỏ, checkout, lịch sử và khu quản trị qua trạng thái chung.
function App() {
  // Hệ thống định tuyến:
  // - '/orders' => lịch sử đơn hàng; '/', '/checkout', '/order-success' => cửa hàng và đặt hàng
  // - '/admin' hoặc bất kỳ trang con nào bắt đầu bằng '/admin' => 'admin' (Trang quản trị Admin)
  // - Bất kỳ đường dẫn lạ nào khác (như /1321, /abc) => '404' (Trang Không tìm thấy)
  function getCurrentRoute() {
    if (typeof window === 'undefined') return 'store'
    const path = window.location.pathname.toLowerCase().replace(/\/+$/, '')
    if (/^\/products\/[1-9]\d*$/.test(path)) return path
    if (path === '/orders') return 'orders'
    if (path === '/contact') return 'contact'
    if (path === '' || path === '/' || isCheckoutPath(path) || path.startsWith('/order-success')) return 'store'
    if (path === '/admin' || path.startsWith('/admin/')) return 'admin'
    return '404'
  }

  const [currentRoute, setCurrentRoute] = useState(() => getCurrentRoute())
  const [adminViewNotice, setAdminViewNotice] = useState(null)
  const [isAdminPreviewMode, setIsAdminPreviewMode] = useState(false)
  const [contactFromProduct, setContactFromProduct] = useState(() => window.history.state?.fromStockWarning === true)
  const [detailReturnScroll, setDetailReturnScroll] = useState(null)
  const detailProductId = currentRoute.startsWith('/products/') ? currentRoute.split('/')[2] : null
  const showContactBack = currentRoute === 'contact' && contactFromProduct
  const activeRoute = useRef(currentRoute)
  const productReturn = useRef(null)

  // Ghi ngữ cảnh mở liên hệ để khách có thể quay lại sản phẩm khi cần.
  function openContact(event, fromStockWarning = false) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setContactFromProduct(fromStockWarning)
    if (currentRoute === 'contact') {
      window.history.replaceState(null, '', '/contact')
      return
    }
    if (detailProductId) {
      window.history.replaceState({ ...window.history.state, contactReturnScrollY: window.scrollY }, '')
    }
    window.history.pushState(fromStockWarning ? { fromStockWarning: true } : null, '', '/contact')
    setCurrentRoute('contact')
  }

  // Đưa mã sản phẩm lên URL và ghi vị trí cuộn của danh sách.
  function openProduct(productId) {
    const history = window.history
    const path = `/products/${productId}`
    history.replaceState({ ...history.state, productReturn: { productId, scrollY: window.scrollY } }, '')
    history.pushState({ fromProductList: true }, '', path)
    setDetailReturnScroll(null)
    setCurrentRoute(path)
  }

  // Trả khách về danh sách và giữ vị trí trước khi mở chi tiết.
  function backFromProduct() {
    if (window.history.state?.fromProductList) {
      window.history.back()
      return
    }
    productReturn.current = { sectionId: 'products' }
    window.history.replaceState(null, '', '/')
    setCurrentRoute('store')
  }

  // Mở lại cửa hàng từ quản trị trong phạm vi phiên hiện tại.
  function handleBackToStore(fromAdmin = false) {
    if ((fromAdmin || currentRoute === 'admin') && (adminUser?.role === 'ADMIN' || adminUser?.role === 'STAFF')) {
      try { sessionStorage.setItem('furniture_store_preview', 'true') } catch { /* Keep preview in memory if storage is blocked. */ }
      setStorePreview(true)
    }
    window.history.pushState(null, '', '/')
    setCurrentRoute('store')
    if (fromAdmin && adminUser && (adminUser.role === 'ADMIN' || adminUser.role === 'STAFF')) {
      setIsAdminPreviewMode(true)
      setAdminViewNotice('Bạn đang xem với vai trò Admin')
      window.scrollTo(0, 0)
      setTimeout(() => {
        setAdminViewNotice(null)
      }, 5000)
    } else {
      setIsAdminPreviewMode(false)
      setAdminViewNotice(null)
    }
  }

  useEffect(() => {
    // Đồng bộ giao diện khi người dùng bấm Back hoặc Forward của trình duyệt.
    function handleLocationChange(event) {
      const route = getCurrentRoute()
      setDetailReturnScroll(activeRoute.current === 'contact' && route.startsWith('/products/') ? event.state?.contactReturnScrollY : null)
      setContactFromProduct(event.state?.fromStockWarning === true)
      const target = route === 'store' && activeRoute.current.startsWith('/products/') ? event.state?.productReturn : null
      productReturn.current = target ? { ...target, scrollRestoration: window.history.scrollRestoration } : null
      if (target) window.history.scrollRestoration = 'manual'
      setCurrentRoute(route)
    }
    // Xóa hash sót lại nếu có
    if (window.location.hash.toLowerCase().includes('admin')) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    window.addEventListener('popstate', handleLocationChange)
    return () => {
      window.removeEventListener('popstate', handleLocationChange)
    }
  }, [])

  const [products, setProducts] = useState([])
  useLayoutEffect(() => {
    activeRoute.current = currentRoute
    if (currentRoute.startsWith('/products/')) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    if (currentRoute === 'contact') {
      window.scrollTo({ top: 0, behavior: 'instant' })
      document.getElementById('contact-title')?.focus({ preventScroll: true })
    }
  }, [currentRoute])

  useLayoutEffect(() => {
    const target = productReturn.current
    if (currentRoute !== 'store' || !target) return
    if (target.sectionId) {
      const section = document.getElementById(target.sectionId)
      const headerHeight = document.querySelector('.site-header').offsetHeight + document.querySelector('.mobile-sub-nav').offsetHeight
      window.scrollTo({ top: section ? section.getBoundingClientRect().top + window.scrollY - headerHeight : 0, behavior: 'instant' })
    } else {
      if (!products.length) return
      document.getElementById(`product-image-${target.productId}`)?.focus({ preventScroll: true })
      window.scrollTo({ top: target.scrollY, behavior: 'instant' })
      window.history.scrollRestoration = target.scrollRestoration
    }
    productReturn.current = null
  }, [currentRoute, products.length])
  const [catalogError, setCatalogError] = useState('')
  const [catalogLoaded, setCatalogLoaded] = useState(false)
  const [activeCategory, setActiveCategory] = useState('Tất cả')

  const categories = ['Tất cả', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))]

  // Bộ lọc giá và sắp xếp sản phẩm
  const PRICE_PRESETS = [
    { id: 'ALL', label: 'Tất cả mức giá', min: null, max: null },
    { id: 'OVER_1M', label: 'Trên 1 triệu', min: 1000000, max: null, minExclusive: true },
    { id: 'OVER_2M', label: 'Trên 2 triệu', min: 2000000, max: null, minExclusive: true },
    { id: 'OVER_5M', label: 'Trên 5 triệu', min: 5000000, max: null, minExclusive: true },
    { id: 'UNDER_2M', label: 'Dưới 2 triệu', min: 0, max: 2000000 },
    { id: '2M_5M', label: '2 - 5 triệu', min: 2000000, max: 5000000 },
    { id: '5M_10M', label: '5 - 10 triệu', min: 5000000, max: 10000000 },
    { id: 'OVER_10M', label: 'Trên 10 triệu', min: 10000000, max: null, minExclusive: true },
  ]
  const [pricePreset, setPricePreset] = useState('ALL')
  const [customMin, setCustomMin] = useState('')
  const [customMax, setCustomMax] = useState('')
  const [appliedPriceRange, setAppliedPriceRange] = useState({ min: null, max: null })
  const [sortOrder, setSortOrder] = useState('DEFAULT')

  // Áp dụng khoảng giá có sẵn cho danh sách sản phẩm.
  function handleSelectPricePreset(preset) {
    setPricePreset(preset.id)
    setAppliedPriceRange({ min: preset.min, max: preset.max, minExclusive: preset.minExclusive ?? false })
    if (preset.id !== 'CUSTOM') {
      setCustomMin('')
      setCustomMax('')
    }
  }

  // Xác thực và áp dụng hai đầu mút của khoảng giá khách nhập.
  function handleApplyCustomPrice(e) {
    if (e) e.preventDefault()
    const minVal = customMin === '' ? null : Number(customMin)
    const maxVal = customMax === '' ? null : Number(customMax)
    if ([minVal, maxVal].some((value) => value != null && (!Number.isFinite(value) || value < 0))) {
      setNotice('Vui lòng nhập mức giá hợp lệ, không âm.')
      setTimeout(() => setNotice(''), 3000)
      return
    }
    if (minVal != null && maxVal != null && minVal > maxVal) {
      setNotice('Giá tối thiểu không được lớn hơn giá tối đa.')
      setTimeout(() => setNotice(''), 3000)
      return
    }
    setPricePreset('CUSTOM')
    setAppliedPriceRange({ min: minVal, max: maxVal })
  }

  // Bỏ bộ lọc giá và đưa ô nhập về trạng thái mặc định.
  function handleResetPriceFilter() {
    setPricePreset('ALL')
    setCustomMin('')
    setCustomMax('')
    setAppliedPriceRange({ min: null, max: null })
  }

  const [searchTerm, setSearchTerm] = useState('')
  const [customerUser, setCustomerUser] = useState(getCurrentUser)
  const cartKey = cartStorageKey(customerUser?.customerId)
  // Khôi phục giỏ theo khách trước khi render trang đầu.
  const [initialCart] = useState(() => readCart(cartKey))
  const [cart, setCart] = useState(initialCart.items)
  const syncedCart = useRef(null)
  const [cartExpiresAt, setCartExpiresAt] = useState(initialCart.expiresAt)
  const [cartExpired, setCartExpired] = useState(false)
  const [favorites, setFavorites] = useState([])
  const [showFavorites, setShowFavorites] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [cartQuoteState, setCartQuoteState] = useState({})
  const [cartQuoteAttempt, setCartQuoteAttempt] = useState(0)
  const [orderOpen, setOrderOpen] = useState(false)
  const [productFormOpen, setProductFormOpen] = useState(false)
  const [productImagePreview, setProductImagePreview] = useState('')
  const [notice, setNotice] = useState('')
  const [adminUser, setAdminUser] = useState(() => getCurrentAdminUser())
  const [storePreview, setStorePreview] = useState(() => {
    try { return sessionStorage.getItem('furniture_store_preview') === 'true' } catch { return false }
  })
  const storeReadOnly = storePreview && (adminUser?.role === 'ADMIN' || adminUser?.role === 'STAFF')
  const currentUser = storeReadOnly ? null : customerUser
  useEffect(() => {
    if (currentRoute === 'admin') {
      try { sessionStorage.removeItem('furniture_store_preview') } catch { /* Preview still resets in memory. */ }
      setStorePreview(false)
    }
  }, [currentRoute])
  const [authOpen, setAuthOpen] = useState(false)
  const [authNotice, setAuthNotice] = useState('')
  const [adminLogoutReason, setAdminLogoutReason] = useState('')
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const welcomeDialog = useRef(null)
  useEffect(() => {
    if (welcomeOpen) welcomeDialog.current?.showModal()
  }, [welcomeOpen])
  const [profileOpen, setProfileOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [membershipOpen, setMembershipOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef(null)
  const [vouchersOpen, setVouchersOpen] = useState(false)
  const showVoucherWallet = !storeReadOnly && !!currentUser && vouchersOpen
  const [completedOrder, setCompletedOrder] = useState(null)
  const [justAddedId, setJustAddedId] = useState(null)
  const [cartBump, setCartBump] = useState(false)
  const [cartToast, setCartToast] = useState(null)
  const [activeSection, setActiveSection] = useState('home')

  // Đổi phiên khách và khôi phục đúng giỏ khi mã khách thay đổi.
  const setCurrentUser = useCallback(user => {
    const nextCartKey = cartStorageKey(user?.customerId)
    if (nextCartKey !== cartKey) {
      const wasGuest = cartKey === cartStorageKey(null)
      // Khách vãng lai vừa đăng nhập: cộng giỏ đang chọn vào giỏ đã lưu của tài khoản.
      const guestItems = wasGuest ? readCart(cartKey).items : {}
      saveCart({}, 0, cartStorageKey(null))
      const saved = readCart(nextCartKey)
      const merged = mergeCartItems(saved.items, guestItems)
      const items = merged !== saved.items && products.length ? limitCartToStock(merged, products) : merged
      const expiresAt = items === saved.items ? saved.expiresAt : Date.now() + CART_TIMEOUT_MS
      if (items !== saved.items) saveCart(items, expiresAt, nextCartKey)
      syncedCart.current = items
      setCart(items)
      setCartExpiresAt(expiresAt)
      setCartExpired(false)
      setCartToast(null)
      setJustAddedId(null)
      setCartBump(false)
      setCartOpen(false)
      setProfileOpen(false)
      setAccountOpen(false)
      setMembershipOpen(false)
      setUserMenuOpen(false)
      setVouchersOpen(false)
      setOrderOpen(false)
      setCompletedOrder(null)
      if (!wasGuest) {
        setFavorites([])
        setShowFavorites(false)
      }
    }
    setCustomerUser(user)
  }, [cartKey, products])

  useEffect(() => {
    // Dọn phiên khách đã hết hạn và mở lại hộp đăng nhập.
    const expireSession = () => { logoutUser(); setCurrentUser(null); setAuthNotice('Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa. Vui lòng đăng nhập lại.'); setAuthOpen(true) }
    window.addEventListener('customer-session-expired', expireSession)
    return () => window.removeEventListener('customer-session-expired', expireSession)
  }, [setCurrentUser])

  useEffect(() => {
    // Do not echo a storage event over a newer change made in another tab.
    if (cart !== syncedCart.current) saveCart(cart, cartExpiresAt, cartKey)
  }, [cart, cartExpiresAt, cartKey])

  useEffect(() => {
    if (!customerUser?.customerId) return
    // Chuyển sang giỏ tương ứng khi định danh khách thay đổi.
    const syncCart = event => {
      if (event.storageArea === localStorage && (event.key === cartKey || event.key === null)) {
        const { items, expiresAt } = readCart(cartKey)
        syncedCart.current = items
        setCart(items)
        setCartExpiresAt(expiresAt)
      }
    }
    window.addEventListener('storage', syncCart)
    return () => window.removeEventListener('storage', syncCart)
  }, [cartKey, customerUser?.customerId])

  useEffect(() => {
    if (Object.keys(cart).length === 0) return
    // Xóa giỏ hết hạn và cập nhật trạng thái để thông báo cho khách.
    const expire = () => {
      if (Date.now() < cartExpiresAt) return
      setCart({})
      setCartExpiresAt(0)
      setCartExpired(true)
      setCartToast(null)
    }
    const timer = window.setTimeout(expire, Math.max(0, cartExpiresAt - Date.now()))
    window.addEventListener('focus', expire)
    document.addEventListener('visibilitychange', expire)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', expire)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [cart, cartExpiresAt])

  // Điều hướng tới một vùng trên trang cửa hàng.
  function scrollToSection(sectionId) {
    if (currentRoute !== 'store') {
      productReturn.current = { sectionId }
      handleBackToStore()
      return
    }
    setActiveSection(sectionId)
    if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      const el = document.getElementById(sectionId)
      if (el) {
        const offset = 76
        const bodyRect = document.body.getBoundingClientRect().top
        const elementRect = el.getBoundingClientRect().top
        const elementPosition = elementRect - bodyRect
        const offsetPosition = elementPosition - offset

        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth',
        })
      }
    }
  }

  // Tự động phát hiện section đang hiển thị trên màn hình khi cuộn trang
  useEffect(() => {
    let ticking = false
    // Đồng bộ mục điều hướng được chọn theo vị trí cuộn thực tế.
    function handleScroll() {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const scrollPos = window.scrollY + 140
          const productsEl = document.getElementById('products')
          const storyEl = document.getElementById('story')

          if (storyEl && scrollPos >= storyEl.offsetTop - 120) {
            setActiveSection('story')
          } else if (productsEl && scrollPos >= productsEl.offsetTop - 120) {
            setActiveSection('products')
          } else {
            setActiveSection('home')
          }
          ticking = false
        })
        ticking = true
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Dọn phiên khách và trạng thái giao diện gắn với tài khoản đã đăng xuất.
  function handleLogout() {
    if (isCheckoutPath(window.location.pathname) || window.location.pathname === '/order-success') window.history.replaceState({}, '', '/')
    logoutUser()
    setCurrentUser(null)
    setAccountOpen(false)
    setMembershipOpen(false)
    setOrderOpen(false)
    setCompletedOrder(null)
    setUserMenuOpen(false)
    setNotice('Đã đăng xuất tài khoản thành công.')
    window.setTimeout(() => setNotice(''), 3000)
  }

  // Đồng bộ hồ sơ vừa cập nhật với dữ liệu phiên dùng trên giao diện.
  function handleUserUpdate(updatedUser) {
    setCurrentUser(updatedUser)
  }

  // Đóng user-menu khi click ra ngoài
  useEffect(() => {
    if (!userMenuOpen) return
    // Đóng menu tài khoản khi khách bấm ra ngoài menu.
    function handleOutside(e) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [userMenuOpen])

  useEffect(() => {
    let cancelled = false
    let requestVersion = 0

    // Lấy lại danh sách sản phẩm và tồn từ API để giỏ dùng dữ liệu mới.
    function refreshProducts() {
      const version = ++requestVersion
      loadProducts().then(({ products: loadedProducts, error }) => {
        if (cancelled || version !== requestVersion) return
        if (Array.isArray(loadedProducts)) {
          setProducts(loadedProducts)
          if (!error) setCart(currentCart => limitCartToStock(currentCart, loadedProducts))
        }
        setCatalogError(error?.message ?? '')
        setCatalogLoaded(true)
      })
    }
    refreshProducts()
    window.addEventListener('focus', refreshProducts)
    window.addEventListener('online', refreshProducts)
    // Tải lại tồn khi khách quay về tab cửa hàng hoặc cửa sổ có tiêu điểm.
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshProducts()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)

    return () => {
      cancelled = true
      window.removeEventListener('focus', refreshProducts)
      window.removeEventListener('online', refreshProducts)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [cartOpen, completedOrder?.orderId])

  useEffect(() => {
    return () => {
      if (productImagePreview) URL.revokeObjectURL(productImagePreview)
    }
  }, [productImagePreview])

  useEffect(() => {
    let orderRequest
    // Đọc URL checkout hoặc kết quả đơn rồi khôi phục đúng màn và dữ liệu tương ứng.
    async function restoreOrderFromUrl() {
      orderRequest?.abort()
      if (storeReadOnly) return
      if (isCheckoutPath(window.location.pathname)) {
        setCompletedOrder(null)
        if (Object.keys(readCart(cartKey).items).length === 0) {
          setOrderOpen(false)
          setCartOpen(true)
          window.history.replaceState({}, '', '/')
          return
        }
        setOrderOpen(true)
        return
      }
      if (window.location.pathname.includes('/order-success')) {
        const urlParams = new URLSearchParams(window.location.search)
        const orderIdParam = urlParams.get('id')
        // Chuyển token từ fragment sang request đọc đơn qua hàm fetchOrderById.
        let guestToken = new URLSearchParams(window.location.hash.slice(1)).get('token')
        try { guestToken ||= sessionStorage.getItem(`furniture_guest_order:${orderIdParam}`) } catch { /* Storage bị chặn: cần liên kết có token. */ }
        setOrderOpen(false)
        setCompletedOrder(null)

        if (orderIdParam) {
          const request = new AbortController()
          orderRequest = request
          try {
            const { order, items, error } = await fetchOrderById(orderIdParam, guestToken, request.signal)
            if (request.signal.aborted) return
            if (guestToken) window.history.replaceState(null, '', window.location.pathname + window.location.search)
            if (order && !error) {
              const liveOrder = {
                guestToken,
                orderNumber: order.orderCode || orderIdParam,
                orderId: order.id,
                id: order.id,
                customerId: order.customer_id,
                status: order.status || 'PENDING',
                approved_at: order.approved_at,
                orderDate: order.order_date || new Date().toLocaleString('vi-VN'),
                items: (items || []).map((it) => ({
                  id: it.product_id,
                  name: it.product_name,
                  image: productImageUrl(it.image_url),
                  category: it.category_name,
                  quantity: it.quantity,
                  price: Number(it.unit_price || 0),
                  lineTotal: Number(it.amount || 0),
                })),
                subtotal: (items || []).reduce((sum, it) => sum + Number(it.amount || 0), 0),
                discount_amount: Number(order.discount_amount || 0),
                discountAmount: Number(order.discount_amount || 0),
                discountLabel: order.discount_label,
                total_amount: Number(order.total_amount || 0),
                total: Number(order.total_amount || 0),
                shippingInfo: {
                  fullName: order.full_name,
                  phone: order.phone,
                  address: order.address,
                },
                paymentMethod: {
                  id: 'cod',
                  label: 'Thanh toán khi nhận hàng (COD)',
                },
              }
              setCompletedOrder(liveOrder)
              setOrderOpen(true)
              return
            }
          } catch (err) {
            console.warn('Cannot fetch live order by ID:', err)
          }
        }

        setNotice('Không thể mở đơn hàng. Vui lòng kiểm tra kết nối và dùng đầy đủ liên kết đơn hàng đã lưu.')
      }
    }

    restoreOrderFromUrl()

    // Nạp lại trạng thái trang đặt hàng khi lịch sử trình duyệt thay đổi.
    function handlePopState() {
      if (isCheckoutPath(window.location.pathname) || window.location.pathname.includes('/order-success')) {
        restoreOrderFromUrl()
      } else {
        orderRequest?.abort()
        setOrderOpen(false)
        setCompletedOrder(null)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => {
      orderRequest?.abort()
      window.removeEventListener('popstate', handlePopState)
    }
  }, [cartKey, currentUser?.customerId, storeReadOnly])

  // Khóa cuộn nền khi mở giỏ hoặc đặt hàng; Escape đóng giỏ hàng.
  useEffect(() => {
    if (cartOpen || orderOpen) {
      const originalOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      // Cho phép khách dùng Escape để đóng lớp giỏ đang mở.
      const handleKeyDown = (e) => {
        if (e.key === 'Escape') setCartOpen(false)
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => {
        document.body.style.overflow = originalOverflow
        window.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [cartOpen, orderOpen])

  // Giá khách thấy trên thẻ sản phẩm (giá ưu đãi nếu có), dùng cho lọc và sắp xếp theo giá.
  const shownPrice = (product) => product.discountPercent > 0 && product.discountedPrice != null ? product.discountedPrice : product.price
  // Lọc và sắp xếp danh sách đã tải ngay trên giao diện.
  const filteredProducts = filterByVietnameseSearch(
    products.filter((product) => {
      const matchesCategory = activeCategory === 'Tất cả' || product.category === activeCategory
      const matchesFav = !showFavorites || favorites.includes(product.id)
      const matchesMin = appliedPriceRange.min == null || (
        appliedPriceRange.minExclusive
          ? shownPrice(product) > appliedPriceRange.min
          : shownPrice(product) >= appliedPriceRange.min
      )
      const matchesMax = appliedPriceRange.max == null || shownPrice(product) <= appliedPriceRange.max
      return matchesCategory && matchesFav && matchesMin && matchesMax
    }),
    searchTerm,
    (product) => product.name,
  )
    .sort((a, b) => {
      if (sortOrder === 'PRICE_ASC') return shownPrice(a) - shownPrice(b)
      if (sortOrder === 'PRICE_DESC') return shownPrice(b) - shownPrice(a)
      if (sortOrder === 'NAME_ASC') return a.name.localeCompare(b.name, 'vi')
      if (sortOrder === 'NAME_DESC') return b.name.localeCompare(a.name, 'vi')
      return 0
    })
  const cartItems = products.filter((product) => cart[product.id])
  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)
  const subtotal = cartItems.reduce((sum, product) => sum + product.price * cart[product.id], 0)
  const cartQuoteKey = JSON.stringify({ cartKey, items: cartItems.map(product => ({ productId: product.id, quantity: cart[product.id] })), prices: cartItems.map(product => product.price) })
  const cartQuote = cartQuoteState.key === cartQuoteKey ? cartQuoteState.quote : null
  const cartQuoteError = cartQuoteState.key === cartQuoteKey ? cartQuoteState.error : null

  useEffect(() => {
    if ((!cartOpen && !showVoucherWallet) || !JSON.parse(cartQuoteKey).items.length) {
      setCartQuoteState({})
      return
    }
    const controller = new AbortController()
    setCartQuoteState({ key: cartQuoteKey })
    previewOrder(JSON.parse(cartQuoteKey).items, null, controller.signal, true).then(quote => {
      if (!controller.signal.aborted) setCartQuoteState({ key: cartQuoteKey, quote })
    }).catch(error => {
      if (!controller.signal.aborted) setCartQuoteState({ key: cartQuoteKey, error: error.message })
    })
    return () => controller.abort()
  }, [cartOpen, showVoucherWallet, cartQuoteKey, products, cartQuoteAttempt])


  // Đổi số lượng trong giới hạn tồn rồi gia hạn giỏ nếu còn sản phẩm.
  function updateQuantity(productId, change) {
    if (storeReadOnly) return
    const now = Date.now()
    setCartExpiresAt(now + CART_TIMEOUT_MS)
    setCartExpired(false)
    const product = products.find((p) => p.id === productId)
    setCart((currentCart) => {
      if (cartExpiresAt > 0 && now >= cartExpiresAt) currentCart = {}
      const currentQty = currentCart[productId] || 0
      const nextQuantity = currentQty + change
      const stock = product ? getProductStock(product) : Infinity
      if (change > 0 && nextQuantity > stock) {
        return currentCart
      }
      const nextCart = { ...currentCart }
      if (nextQuantity <= 0) delete nextCart[productId]
      else nextCart[productId] = nextQuantity
      return limitCartToStock(nextCart, products)
    })
  }

  // Kiểm tra khả năng mua và tồn trước khi thêm số lượng vào giỏ.
  function handleAddToCart(product, requestedOrEvent = 1) {
    if (storeReadOnly || !product) return
    const isEvent = requestedOrEvent && typeof requestedOrEvent === 'object' && typeof requestedOrEvent.stopPropagation === 'function'
    if (isEvent) requestedOrEvent.stopPropagation()
    const requestedQuantity = typeof requestedOrEvent === 'number' ? requestedOrEvent : 1
    const currentQuantity = cartExpiresAt > Date.now() ? (cart[product.id] || 0) : 0
    const quantity = Math.min(requestedQuantity, getProductStock(product) - currentQuantity)
    if (quantity <= 0) return
    updateQuantity(product.id, quantity)

    // 1. Phản hồi trực quan ngay trên nút
    setJustAddedId(product.id)
    window.clearTimeout(window.__justAddedTimer)
    window.__justAddedTimer = window.setTimeout(() => {
      setJustAddedId(null)
    }, 2200)

    // 2. Hiệu ứng nhịp nảy giỏ hàng trên thanh navbar
    setCartBump(true)
    window.clearTimeout(window.__cartBumpTimer)
    window.__cartBumpTimer = window.setTimeout(() => {
      setCartBump(false)
    }, 600)

    // 3. Thông báo nổi Toast Notification
    setCartToast({
      product,
      quantity,
      show: true,
    })
    window.clearTimeout(window.__cartToastTimer)
    window.__cartToastTimer = window.setTimeout(() => {
      setCartToast(null)
    }, 3800)
  }

  // Thêm hoặc gỡ mã sản phẩm khỏi danh sách yêu thích trong state.
  function toggleFavorite(productId) {
    setFavorites((currentFavorites) =>
      currentFavorites.includes(productId)
        ? currentFavorites.filter((id) => id !== productId)
        : [...currentFavorites, productId],
    )
  }

  // Kiểm tra hạn giỏ rồi đóng giỏ và mở bước thanh toán.
  function placeOrder() {
    if (storeReadOnly) return
    if (Date.now() >= cartExpiresAt) {
      setCart({})
      setCartExpiresAt(0)
      setCartExpired(true)
      return
    }
    window.history.pushState({}, '', '/checkout')
    if (detailProductId || currentRoute === 'contact') setCurrentRoute('store')
    setCompletedOrder(null)
    setCartOpen(false)
    setOrderOpen(true)
  }

  // Giữ thông tin đơn vừa tạo để hiển thị rồi xóa giỏ.
  function handleOrderSuccess(orderData) {
    if (orderData) {
      setCompletedOrder(orderData)
    }
    // Clear cart after successful order
    setCart({})
    setCartExpiresAt(0)
    setCartExpired(false)
  }

  // Đưa các sản phẩm còn mua được của đơn cũ về giỏ theo tồn hiện tại.
  function handleReorder(items) {
    if (storeReadOnly) return
    if (!items || items.length === 0) return
    const availableItems = items.filter((item) =>
      products.some((product) => String(product.id) === String(item.productId || item.product_id || item.id) && getProductStock(product) > 0)
    )
    if (availableItems.length === 0) {
      setNotice('Các sản phẩm trong đơn này đã hết hàng, ngừng bán hoặc chưa xác nhận được tồn kho.')
      window.setTimeout(() => setNotice(''), 3000)
      return
    }
    const now = Date.now()
    setCartExpiresAt(now + CART_TIMEOUT_MS)
    setCartExpired(false)
    setCart((prevCart) => {
      if (cartExpiresAt > 0 && now >= cartExpiresAt) prevCart = {}
      const nextCart = { ...prevCart }
      for (const it of availableItems) {
        const pId = it.productId || it.product_id || it.id
        if (pId) {
          nextCart[pId] = (nextCart[pId] || 0) + Math.max(1, Number(it.quantity) || 1)
        }
      }
      return limitCartToStock(nextCart, products)
    })
    setNotice(availableItems.length < items.length
      ? 'Đã thêm các sản phẩm còn hàng vào giỏ, với số lượng không vượt tồn kho hiện tại.'
      : 'Đã cập nhật giỏ hàng theo tồn kho hiện tại; số lượng mua lại không vượt quá số còn hàng.')
    window.setTimeout(() => setNotice(''), 3000)
    setCartOpen(true)
    return true
  }

  // Mở thông tin của đơn được chọn trong khu mua hàng.
  function handleViewOrderDetail(order) {
    setCompletedOrder(order)
    setOrderOpen(true)
  }

  // Chuyển URL và giao diện sang lịch sử đơn, đồng thời đóng các hộp đang mở.
  function handleOpenMyOrders(event) {
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return
    event?.preventDefault()
    if (currentRoute !== 'orders') window.history.pushState({}, '', '/orders')
    setCurrentRoute('orders')
    setUserMenuOpen(false)
    setProfileOpen(false)
    setOrderOpen(false)
    setCompletedOrder(null)
    window.scrollTo(0, 0)
  }

  // Tạo URL tạm từ file ảnh để biểu mẫu hiển thị trước.
  function previewProductImage(event) {
    const file = event.target.files?.[0]
    if (file) setProductImagePreview(URL.createObjectURL(file))
  }

  // Giữ biểu mẫu xem trước tại chỗ và báo rằng thao tác này chưa lưu sản phẩm.
  function submitProductForm(event) {
    event.preventDefault()
    setNotice('Đây mới là giao diện xem trước. Sản phẩm chưa được lưu vì backend chưa hỗ trợ thêm sản phẩm.')
    window.setTimeout(() => setNotice(''), 5000)
  }

  // Nhận định danh quản trị sau khi đăng nhập thành công.
  function handleAdminLoginSuccess(user) {
    setAdminLogoutReason('')
    setAdminUser(user)
  }

  // Dọn phiên quản trị và cập nhật trạng thái màn hình.
  // reason: câu báo khi bị đăng xuất do phiên hết hạn/bị khóa (nút Đăng xuất truyền vào event, bỏ qua).
  function handleAdminLogout(reason) {
    setAdminLogoutReason(typeof reason === 'string' ? reason : '')
    logoutAdminUser()
    window.history.replaceState(null, '', '/admin')
    setAdminUser(null)
    setIsAdminPreviewMode(false)
    setAdminViewNotice(null)
  }

  if (currentRoute === 'admin') {
    const hasAdminAccess = adminUser && (adminUser.role === 'ADMIN' || adminUser.role === 'STAFF')

    if (!hasAdminAccess) {
      return (
        <Suspense fallback={<p role="status">Đang tải trang quản trị...</p>}>
        <AdminLoginPage
          onLoginSuccess={handleAdminLoginSuccess}
          notice={adminLogoutReason}
          onBackToStore={() => handleBackToStore(false)}
        />
        </Suspense>
      )
    }

    return (
      <Suspense fallback={<p role="status">Đang tải trang quản trị...</p>}>
      <AdminLayout
        currentUser={adminUser}
        onLogout={handleAdminLogout}
        onBackToStore={() => handleBackToStore(true)}
      />
      </Suspense>
    )
  }

  if (currentRoute === '404') {
    return <NotFoundPage onBackToStore={handleBackToStore} />
  }

  const detailProduct = detailProductId && products.find(product => String(product.id) === detailProductId)

  return (
    <div className="storefront">
      {/* Toast thông báo: Bạn đang xem với vai trò admin (chỉ hiện khi bấm Xem Cửa Hàng từ trang Admin) */}
      {isAdminPreviewMode && adminViewNotice && (
        <div
          className="admin-view-toast"
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            zIndex: 99999,
            background: '#0f172a',
            color: '#fff',
            padding: '12px 18px',
            borderRadius: '10px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            borderLeft: '4px solid #10b981',
            animation: 'fadeIn 0.3s ease'
          }}
        >
          <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: '#10b98126', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
            <ShieldCheck size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#f8fafc' }}>
              Bạn đang xem với vai trò Admin
            </div>
            <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>
              {adminUser?.fullName || adminUser?.username ? `Tài khoản: ${adminUser?.fullName || adminUser?.username}` : 'Đang ở chế độ xem trước cửa hàng'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAdminViewNotice(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '4px',
              marginLeft: '8px'
            }}
            title="Đóng thông báo"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Dải này đi cùng chế độ chỉ xem (storeReadOnly); muốn thoát thì bấm "Quay lại trang Admin" */}
      {storeReadOnly && (
        <div
          className="admin-store-preview-bar"
          style={{
            background: 'linear-gradient(90deg, #1e293b 0%, #334155 100%)',
            color: '#f8fafc',
            padding: '7px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '12.5px',
            position: 'sticky',
            top: 0,
            zIndex: 9999,
            borderBottom: '1px solid #475569'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: '#047857',
                color: '#fff',
                padding: '2px 8px',
                borderRadius: '4px',
                fontWeight: 700,
                fontSize: '11px'
              }}
            >
              <ShieldCheck size={12} /> CHẾ ĐỘ QUẢN TRỊ
            </span>
            <span>Bạn đang xem cửa hàng với vai trò <strong>Admin ({adminUser?.fullName || adminUser?.username})</strong></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setIsAdminPreviewMode(false)
                setAdminViewNotice(null)
                window.history.pushState(null, '', '/admin')
                setCurrentRoute('admin')
              }}
              style={{
                background: '#376757',
                color: '#fff',
                border: 'none',
                padding: '5px 12px',
                borderRadius: '5px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 5px rgba(0,0,0,0.2)'
              }}
            >
              <span>Quay lại trang Admin</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}
      {storeReadOnly && (
        <div className="toast admin-store-notice" role="status">Bạn đang xem cửa hàng với vai trò {adminUser?.role === 'ADMIN' ? 'admin' : 'nhân viên'}. Chỉ xem, không thể mua hàng.</div>
      )}
      <div className="announcement">
        <span>Giao hàng miễn phí cho đơn từ {formatPrice(FREE_SHIP_THRESHOLD)}</span>
        <span className="announcement-note">Thiết kế tử tế, sống an yên</span>
      </div>

      <div className={detailProductId || showContactBack ? 'store-toolbar store-toolbar-detail' : 'store-toolbar'}>
      <header className="site-header">
        <a
          className="wordmark"
          href="#top"
          aria-label="FuniStore - Trang chủ"
          onClick={(e) => {
            e.preventDefault()
            scrollToSection('home')
          }}
        >
          <span className="wordmark-symbol" aria-hidden="true">f.</span>
          <span>FUNI <em>STORE</em></span>
        </a>
        <nav className="main-nav" aria-label="Điều hướng chính">
          <a
            className={currentRoute === 'store' && activeSection === 'home' ? 'nav-active' : ''}
            href="#top"
            onClick={(e) => {
              e.preventDefault()
              scrollToSection('home')
            }}
          >
            Trang chủ
          </a>
          <a
            className={detailProductId || (currentRoute === 'store' && activeSection === 'products') ? 'nav-active' : ''}
            href="#products"
            onClick={(e) => {
              e.preventDefault()
              scrollToSection('products')
            }}
          >
            Sản phẩm
          </a>
          <a
            className={currentRoute === 'store' && activeSection === 'story' ? 'nav-active' : ''}
            href="#story"
            onClick={(e) => {
              e.preventDefault()
              scrollToSection('story')
            }}
          >
            Câu chuyện FuniStore
          </a>
          <a className={currentRoute === 'contact' ? 'nav-active' : ''} aria-current={currentRoute === 'contact' ? 'page' : undefined} href="/contact" onClick={openContact}>Liên hệ</a>
        </nav>
        <div className="header-actions">
        <label className="search-box">
            <Search size={17} strokeWidth={1.8} aria-hidden="true" />
            <input
              aria-label="Tìm sản phẩm"
              placeholder="Tìm món đồ bạn thích"
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value)
                if (currentRoute !== 'store') scrollToSection('products')
              }}
            />
          </label>
          {storeReadOnly && <a className="user-logged-box" href="/admin"><User size={15} /><span>{adminUser.fullName || adminUser.username} · {adminUser.role === 'ADMIN' ? 'Admin' : 'Nhân viên'}</span></a>}
          {!storeReadOnly && <>
          <NotificationsMenu
            key={`notifications-${currentUser?.customerId || 'guest'}`}
            customerId={currentUser?.customerId}
            onLogin={() => setAuthOpen(true)}
            onOpenContact={event => openContact(event, false)}
            onOpenOrder={id => {
              setCompletedOrder(null)
              setOrderOpen(false)
              window.history.pushState({}, '', `/order-success?id=${encodeURIComponent(id)}`)
              window.dispatchEvent(new PopStateEvent('popstate'))
            }}
          />
          <button
            className={`bag-button ${cartBump ? 'cart-bounce' : ''}`}
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label={`Mở giỏ hàng, ${cartCount} sản phẩm`}
          >
            <span className="bag-icon">
              <ShoppingBag size={19} strokeWidth={1.7} />
              <span className="bag-count">{cartCount}</span>
            </span>
            <span className="bag-label">Giỏ hàng</span>
          </button>
          {currentUser ? (
            <div className="user-menu-wrapper" ref={userMenuRef}>
              <button
                className="user-logged-box"
                type="button"
                aria-haspopup="true"
                aria-expanded={userMenuOpen}
                onClick={() => setUserMenuOpen((v) => !v)}
              >
                <span className="user-avatar-badge">
                  {(currentUser.fullName || currentUser.username || 'U').charAt(0)}
                </span>
                <span className="user-display-name">
                  {currentUser.fullName || currentUser.username}
                </span>
                <ChevronDown size={13} className={userMenuOpen ? 'chevron-up' : ''} />
              </button>

              {userMenuOpen && (
                <div className="user-dropdown-menu" role="menu">
                  <div className="user-dropdown-header">
                    <div className="account-avatar-name-row">
                      <span className="user-dropdown-name">{currentUser.fullName || currentUser.username}</span>
                      {currentUser.userId != null && <AccountTier key={currentUser.userId} userId={currentUser.userId} />}
                    </div>
                    <span className="user-dropdown-sub">@{currentUser.username}</span>
                  </div>
                  <div className="user-dropdown-divider" />
                  <button
                    className="user-dropdown-item"
                    role="menuitem"
                    type="button"
                    onClick={() => { setUserMenuOpen(false); setAccountOpen(true) }}
                  >
                    <User size={15} /> Tài khoản
                  </button>
                  <a
                    className="user-dropdown-item"
                    role="menuitem"
                    href="/orders"
                    onClick={handleOpenMyOrders}
                  >
                    <ShoppingBag size={15} /> Lịch sử đơn hàng
                  </a>
                  <button
                    className="user-dropdown-item"
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false)
                      setVouchersOpen(true)
                    }}
                  >
                    <Tag size={15} /> Voucher của tôi
                  </button>
                  <button className="user-dropdown-item" role="menuitem" type="button" onClick={() => {
                    setUserMenuOpen(false)
                    setMembershipOpen(true)
                  }}>
                    <TrendingUp size={15} /> Xem hạng thành viên
                  </button>
                  <div className="user-dropdown-divider" />
                  <button
                    className="user-dropdown-item user-dropdown-item--logout"
                    role="menuitem"
                    type="button"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} /> Đăng xuất
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              className="user-auth-button"
              type="button"
              onClick={() => setAuthOpen(true)}
            >
              <User size={15} strokeWidth={1.8} />
              <span>Đăng nhập</span>
            </button>
          )}
          </>}
        </div>
      </header>

      {/* Thanh điều hướng trang cho giao diện Mobile / Tablet */}
      <nav className="mobile-sub-nav" aria-label="Điều hướng nhanh trang">
        <button
          type="button"
          className={`mobile-nav-chip ${currentRoute === 'store' && activeSection === 'home' ? 'active' : ''}`}
          onClick={() => scrollToSection('home')}
        >
          Trang chủ
        </button>
        <button
          type="button"
          className={`mobile-nav-chip ${detailProductId || (currentRoute === 'store' && activeSection === 'products') ? 'active' : ''}`}
          onClick={() => scrollToSection('products')}
        >
          Sản phẩm
        </button>
        <button
          type="button"
          className={`mobile-nav-chip ${currentRoute === 'store' && activeSection === 'story' ? 'active' : ''}`}
          onClick={() => scrollToSection('story')}
        >
          Câu chuyện FuniStore
        </button>
        <a className={`mobile-nav-chip ${currentRoute === 'contact' ? 'active' : ''}`} aria-current={currentRoute === 'contact' ? 'page' : undefined} href="/contact" onClick={openContact}>Liên hệ</a>
      </nav>
      {(detailProductId || showContactBack) && <div className="product-detail-nav">
        <button type="button" onClick={showContactBack ? () => window.history.back() : backFromProduct}>
          <ArrowLeft size={20} /> {showContactBack ? 'Quay lại chi tiết sản phẩm' : 'Quay lại sản phẩm'}
        </button>
      </div>}
      </div>

      {detailProductId ? (
        <ProductDetails
          key={detailProductId}
          productId={detailProductId}
          product={detailProduct}
          cartQuantity={cart[detailProductId] || 0}
          returnScrollY={detailReturnScroll}
          onContact={event => openContact(event, true)}
          onChangeQuantity={storeReadOnly ? undefined : change => {
            if (change > 0) handleAddToCart(detailProduct, change)
            else updateQuantity(detailProductId, change)
          }}
        />
      ) : currentRoute === 'contact' ? (
        <main className="contact-page">
          <div className="contact-intro">
            <h1 id="contact-title" tabIndex={-1}>Liên hệ FuniStore</h1>
            <p>Gọi cho cửa hàng để hỏi về sản phẩm, đặt số lượng lớn hoặc được hỗ trợ với đơn hàng của bạn.</p>
            <a className="contact-phone" href="tel:19006868"><Phone size={20} aria-hidden="true" /> 1900 6868</a>
          </div>
          <ContactSupportForm key={currentUser?.customerId ?? 'guest'} currentUser={currentUser} readOnly={storeReadOnly} />
        </main>
      ) : currentRoute === 'orders' ? (
        !storeReadOnly && currentUser?.customerId ? (
          <MyOrdersPage
            key={`orders-${currentUser.customerId}`}
            onClose={handleBackToStore}
            currentUser={currentUser}
            catalogProducts={products}
            onViewOrderDetail={handleViewOrderDetail}
            onReorder={handleReorder}
          />
        ) : (
          <main className="orders-page shopee-orders-empty" id="top">
            <h1>Lịch sử đơn hàng</h1>
            <p>{storeReadOnly ? 'Chế độ xem cửa hàng không hỗ trợ mua hàng hoặc xem đơn hàng cá nhân.' : 'Đăng nhập để xem và theo dõi đơn hàng của bạn.'}</p>
            {!storeReadOnly && <button className="shopee-btn shopee-btn-detail" type="button" onClick={() => setAuthOpen(true)}>Đăng nhập</button>}
          </main>
        )
      ) : (
      <main id="top">
        <section className="hero" aria-label="Bộ sưu tập nội thất FuniStore">
          <div className="hero-copy">
            <p className="eyebrow"><span></span> SỐNG CHẬM, SỐNG CÓ GU</p>
            <h1>Nhà là nơi<br />mình trở về.</h1>
            <p className="hero-description">
              Những món đồ được làm ra để ở lại thật lâu trong ngôi nhà của bạn.
            </p>
            <a
              className="hero-cta"
              href="#products"
              onClick={(e) => {
                e.preventDefault()
                scrollToSection('products')
              }}
            >
              Khám phá bộ sưu tập <ArrowRight size={17} />
            </a>
          </div>
          <div className="hero-caption">
            <span>Bộ sưu tập 01 / 2026</span>
            <span>Chạm vào chất liệu tự nhiên</span>
          </div>
          <div className="hero-index" aria-hidden="true">01 <i></i> 04</div>
        </section>

        <section className="shop-section" id="products">
          <div className="section-heading">
            <div>
              <p className="eyebrow section-eyebrow">ĐỒ ĐẸP CHO NHÀ</p>
              <h2>Món bạn đang tìm</h2>
            </div>
            <a
              className="text-link"
              href="#story"
              onClick={(e) => {
                e.preventDefault()
                scrollToSection('story')
              }}
            >
              Xem câu chuyện FuniStore <ArrowRight size={16} />
            </a>
          </div>
          <div className="shop-tools">
            <div className="category-list" role="group" aria-label="Lọc theo danh mục">
              {categories.map((category) => (
                <button
                  className={activeCategory === category ? 'category-chip selected' : 'category-chip'}
                  key={category}
                  type="button"
                  onClick={() => setActiveCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>
            <button className={`category-chip ${showFavorites ? 'selected' : ''}`} type="button"
              aria-label={`Lọc sản phẩm yêu thích, ${favorites.length} món`} aria-pressed={showFavorites}
              onClick={() => setShowFavorites(value => !value)}><Heart size={14} /> Yêu thích</button>
            <span className="result-count">{filteredProducts.length} sản phẩm</span>
          </div>

          {/* Thanh lọc giá và sắp xếp sản phẩm dành cho khách hàng */}
          <div className="price-filter-bar" aria-label="Bộ lọc giá và sắp xếp">
            <div className="price-filter-presets">
              <span className="filter-group-label">
                <Filter size={13} />
                <span>Khoảng giá:</span>
              </span>
              {PRICE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`price-preset-chip ${pricePreset === p.id ? 'active' : ''}`}
                  aria-pressed={pricePreset === p.id}
                  onClick={() => handleSelectPricePreset(p)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="price-filter-custom-and-sort">
              <form className="price-custom-form" onSubmit={handleApplyCustomPrice}>
                <span className="custom-input-label">Tự nhập:</span>
                <div className="price-input-wrapper">
                  <input
                    type="number"
                    placeholder="Từ (₫)"
                    value={customMin}
                    onChange={(e) => setCustomMin(e.target.value)}
                    min="0"
                    step="100000"
                    aria-label="Giá từ"
                  />
                </div>
                <span className="price-dash">—</span>
                <div className="price-input-wrapper">
                  <input
                    type="number"
                    placeholder="Đến (₫)"
                    value={customMax}
                    onChange={(e) => setCustomMax(e.target.value)}
                    min="0"
                    step="100000"
                    aria-label="Giá đến"
                  />
                </div>
                <button type="submit" className="price-apply-btn" title="Áp dụng lọc giá">
                  Lọc
                </button>
                {(appliedPriceRange.min != null || appliedPriceRange.max != null) && (
                  <button
                    type="button"
                    className="price-clear-btn"
                    onClick={handleResetPriceFilter}
                    title="Xóa bộ lọc giá"
                  >
                    <X size={13} />
                    <span>Xóa lọc</span>
                  </button>
                )}
              </form>

              <div className="shop-sort-control">
                <ArrowUpDown size={13} className="sort-icon" />
                <select
                  className="shop-sort-select"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  aria-label="Sắp xếp sản phẩm"
                >
                  <option value="DEFAULT">Mặc định (Funi chọn)</option>
                  <option value="PRICE_ASC">Giá: Thấp → Cao</option>
                  <option value="PRICE_DESC">Giá: Cao → Thấp</option>
                  <option value="NAME_ASC">Tên: A → Z</option>
                  <option value="NAME_DESC">Tên: Z → A</option>
                </select>
              </div>
            </div>
          </div>

          {catalogError && (
            <p className="catalog-note" role="status">
              {products.length ? 'Chưa tải được tồn kho mới nhất. Hãy kiểm tra kết nối và backend.' : 'Không tải được danh sách sản phẩm. Hãy kiểm tra kết nối rồi thử lại.'}{' '}
              <button type="button" onClick={() => window.dispatchEvent(new Event('focus'))}>Thử lại</button>{' '}
              {/* Chỉ app Android cần đổi địa chỉ server; khách trên web không cần thấy nút này. */}
              {window.Capacitor?.isNativePlatform?.() && <button type="button" onClick={() => {
                const next = window.prompt('Nhập link server (ví dụ https://....trycloudflare.com):', getApiBaseUrl())
                if (next === null) return
                setPersistentApiBaseUrl(next)
                window.location.reload()
              }}>Đổi link server</button>}
            </p>
          )}

          {filteredProducts.length > 0 ? (
            <div className="product-grid">
              {filteredProducts.map((product, index) => {
                const stock = getProductStock(product)
                const isUnconfirmed = product.quantity == null
                const isOutOfStock = !isUnconfirmed && stock <= 0
                const isLowStock = !isUnconfirmed && !isOutOfStock && stock < 5
                const inCartQty = cart[product.id] || 0
                const isMaxInCart = isUnconfirmed || inCartQty >= stock

                return (
                  <article
                    className={`product-card ${isOutOfStock ? 'is-out-of-stock' : ''}`}
                    key={product.id}
                    style={{ '--item-index': index }}
                  >
                    <div className="product-image-wrap">
                      <button type="button" id={`product-image-${product.id}`} className="product-detail-trigger" onClick={() => openProduct(product.id)} aria-label={`Xem chi tiết ${product.name}`}>
                        {product.image
                          ? <img className="product-image" src={product.image} alt={product.name} loading={index < 4 ? 'eager' : 'lazy'} decoding="async" />
                          : <span className="product-image product-image-empty">Chưa có ảnh sản phẩm</span>}
                      </button>
                      {product.badge && <span className="product-badge">{product.badge}</span>}

                      {/* Lớp phủ làm mờ và thông báo khi hết hàng (0 cái) */}
                      {isOutOfStock && (
                        <div className="product-stock-overlay out-of-stock">
                          <span className="stock-overlay-badge">Hết hàng</span>
                          <span className="stock-overlay-msg">Sản phẩm hiện đang hết hàng, vui lòng chờ nhập thêm hàng</span>
                        </div>
                      )}

                      {/* Tag thông báo khi sắp hết hàng (< 5 cái) */}
                      {!isOutOfStock && isLowStock && (
                        <span className="product-stock-tag low-stock" title={`Chỉ còn ${stock} sản phẩm trong kho`}>
                          <AlertTriangle size={11} strokeWidth={2.4} />
                          <span>Sắp hết (còn {stock})</span>
                        </span>
                      )}

                      {inCartQty > 0 && (
                        <span className="product-cart-tag" title={`Đang có ${inCartQty} sản phẩm trong giỏ`}>
                          <ShoppingBag size={11} strokeWidth={2.2} />
                          <span>Trong giỏ: <strong>{inCartQty}</strong></span>
                        </span>
                      )}

                      <button
                        className={favorites.includes(product.id) ? 'favorite-button is-favorite' : 'favorite-button'}
                        type="button"
                        aria-label={favorites.includes(product.id) ? `Bỏ thích ${product.name}` : `Yêu thích ${product.name}`}
                        aria-pressed={favorites.includes(product.id)}
                        onClick={() => toggleFavorite(product.id)}
                      >
                        <Heart size={19} strokeWidth={1.7} fill={favorites.includes(product.id) ? 'currentColor' : 'none'} />
                      </button>

                      {storeReadOnly ? (
                        <button className="quick-add" type="button" disabled><span>Chỉ xem</span></button>
                      ) : isOutOfStock ? (
                        <button
                          className="quick-add is-out-of-stock-btn"
                          type="button"
                          disabled
                          aria-label={`${product.name} hiện đang hết hàng`}
                        >
                          <span>Tạm hết hàng</span>
                        </button>
                      ) : (
                        <button
                          className={`quick-add ${justAddedId === product.id ? 'is-added' : ''} ${inCartQty > 0 ? 'has-in-cart' : ''}`}
                          type="button"
                          aria-label={isMaxInCart ? 'Đã đạt giới hạn số lượng trong kho' : `Thêm ${product.name} vào giỏ hàng`}
                          disabled={isMaxInCart}
                          onClick={(e) => handleAddToCart(product, e)}
                        >
                          {justAddedId === product.id ? (
                            <>
                              <Check size={16} strokeWidth={2.5} className="quick-add-check-icon" />
                              <span>Đã thêm! ({inCartQty || 1})</span>
                            </>
                          ) : isMaxInCart ? (
                            <span>Đã đạt tối đa ({inCartQty})</span>
                          ) : inCartQty > 0 ? (
                            <>
                              <Plus size={15} />
                              <span>Thêm tiếp (đang có {inCartQty})</span>
                            </>
                          ) : (
                            <>
                              <Plus size={15} />
                              <span>Thêm vào giỏ</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="product-meta">
                      <span>{product.category}</span>
                      {isOutOfStock ? (
                        <span className="product-status-label out" title="Sản phẩm tạm hết hàng">
                          <AlertCircle size={11} /> Hết hàng
                        </span>
                      ) : isLowStock ? (
                        <span className="product-status-label low" title={`Kho chỉ còn ${stock} sản phẩm`}>
                          <AlertTriangle size={11} /> Sắp hết ({stock})
                        </span>
                      ) : (
                        <span className="product-rating">Funi chọn</span>
                      )}
                    </div>
                    <h3>{product.name}</h3>
                    {(product.quantity == null || product.quantity <= 5) && (
                      <p className="product-stock">{product.quantity == null ? 'Chưa xác nhận tồn kho' : product.quantity === 0 ? 'Hết hàng' : `Còn ${product.quantity} sản phẩm`}</p>
                    )}
                    <div className="product-price-row">
                      {product.discountPercent > 0 && product.discountedPrice != null ? <>
                        <del aria-label="Giá gốc">{formatPrice(product.price)}</del>
                        <span className="product-discount-badge">-{product.discountPercent}%</span>
                        <strong aria-label="Giá ưu đãi">{formatPrice(product.discountedPrice)}</strong>
                      </> : <strong>{formatPrice(product.price)}</strong>}
                    </div>
                    {product.discountPercent > 0 && product.discountedPrice != null && <p className="product-offer-note">Tự động áp dụng trong giỏ hàng</p>}
                    {product.soldQuantity != null && <div className="product-sales-row">
                      {product.bestSeller && <span className="product-bestseller" title="Top 3 sản phẩm bán nhiều nhất từ đơn hoàn thành trong 30 ngày gần đây"><TrendingUp size={13} aria-hidden="true" />Bán chạy</span>}
                      <span className="product-sold-count" title="Số sản phẩm trong các đơn đã hoàn thành">Đã bán {new Intl.NumberFormat('vi-VN').format(product.soldQuantity)}</span>
                    </div>}
                  </article>
                )
              })}
            </div>
          ) : !catalogLoaded ? (
            <p className="catalog-note" role="status">Đang tải sản phẩm...</p>
          ) : products.length === 0 && catalogError ? null : (
            <div className="empty-results">
              <Search size={24} />
              <p>Chưa tìm thấy món đồ phù hợp với mức giá hoặc danh mục đã chọn.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('')
                  setShowFavorites(false)
                  handleResetPriceFilter()
                  setActiveCategory('Tất cả')
                }}
              >
                Xóa tất cả bộ lọc
              </button>
            </div>
          )}
        </section>

        <section className="story-band" id="story">
          <div className="story-mark" aria-hidden="true">F.</div>
          <div>
            <p className="eyebrow">ÍT HƠN, NHƯNG ĐÚNG HƠN</p>
            <h2>Chọn đồ có ý thức.<br />Sống nhà có tình.</h2>
          </div>
          <p className="story-copy">
            FuniStore tìm những chất liệu gần gũi và dáng hình bền vững, để mỗi món đồ đều có một lý do ở lại.
          </p>
          <a
            href="#products"
            aria-label="Khám phá sản phẩm"
            onClick={(e) => {
              e.preventDefault()
              scrollToSection('products')
            }}
          >
            <ArrowRight size={20} />
          </a>
        </section>
      </main>
      )}

      <footer className="site-footer">
        <a
          className="wordmark footer-wordmark"
          href="#top"
          onClick={(e) => {
            e.preventDefault()
            scrollToSection('home')
          }}
        >
          <span className="wordmark-symbol">f.</span>
          <span>FUNI <em>STORE</em></span>
        </a>
        <span>Đồ đẹp cho những ngày bình thường.</span>
        <span>© 2026 FuniStore</span>
      </footer>

      {/* Thông báo nổi (Toast Notification) xác nhận thêm vào giỏ hàng */}
      {cartToast?.show && (
        <aside className={detailProductId ? 'cart-toast cart-toast-compact' : 'cart-toast'} role="status" aria-live="polite">
          <div className="cart-toast-thumb-wrap">
            <img src={cartToast.product.image} alt="" />
            <span className="cart-toast-badge">
              <Check size={11} strokeWidth={3} />
            </span>
          </div>
          <div className="cart-toast-info">
            <div className="cart-toast-headline">
              <span className="cart-toast-status">Đã thêm vào giỏ</span>
              <span className="cart-toast-dot">•</span>
              <span className="cart-toast-qty">+{cartToast.quantity}</span>
            </div>
            <p className="cart-toast-name">{cartToast.product.name}</p>
            {!detailProductId && <p className="cart-toast-price">{formatPrice(cartToast.product.price)}</p>}
          </div>
          <div className="cart-toast-actions">
            <button
              type="button"
              className="cart-toast-view-btn"
              onClick={() => {
                setCartToast(null)
                setCartOpen(true)
              }}
            >
              <span>Xem giỏ</span>
              <ArrowRight size={13} />
            </button>
            <button
              type="button"
              className="cart-toast-close"
              aria-label="Đóng thông báo"
              onClick={() => setCartToast(null)}
            >
              <X size={15} />
            </button>
          </div>
        </aside>
      )}

      {!storeReadOnly && cartOpen && (
        <div className="cart-layer" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCartOpen(false)
        }}>
          <aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title">
            <div className="cart-header">
              <div><p className="eyebrow">GIỎ HÀNG CỦA BẠN</p><h2 id="cart-title">Món đã chọn <span>({cartCount})</span></h2></div>
              <button className="icon-button close-cart" type="button" aria-label="Đóng giỏ hàng" onClick={() => setCartOpen(false)}><X size={21} /></button>
            </div>
            <p className="cart-expiry-notice" role="status">
              {cartExpired ? `Giỏ hàng đã được xóa sau ${CART_TIMEOUT_MS / 60000} phút không cập nhật. Bạn có thể chọn lại sản phẩm.`
                : `Giỏ hàng tự xóa sau ${CART_TIMEOUT_MS / 60000} phút không thêm hàng hoặc đổi số lượng. Sản phẩm chưa được giữ chỗ.`}
            </p>
            {cartItems.length ? (
              <>
                <div className="cart-items">
                  {cartItems.map((product) => {
                    const itemDiscount = cartQuote?.itemDiscounts?.find(item => String(item.productId) === String(product.id))
                    return (
                    <div className="cart-item" key={product.id}>
                      <img src={product.image} alt="" />
                      <div className="cart-item-info">
                        <span>{product.category}</span>
                        <h3>{product.name}</h3>
                        {itemDiscount ? <div className="item-offer-prices"><del>{formatPrice(itemDiscount.originalAmount)}</del><strong>{formatPrice(itemDiscount.finalAmount)}</strong><span className="item-offer-badge">Đã giảm {formatPrice(itemDiscount.discountAmount)}</span></div>
                          : <strong>{formatPrice((cartQuote?.items.find(item => item.productId === product.id)?.unitPrice ?? product.price) * cart[product.id])}</strong>}
                        <div className="quantity-control">
                          <button type="button" aria-label={`Giảm số lượng ${product.name}`} onClick={() => updateQuantity(product.id, -1)}><Minus size={13} /></button>
                          {/* key theo số lượng để ô nhập reset khi giỏ đổi từ nút +/- hoặc khi bị giới hạn tồn */}
                          <input key={cart[product.id]} type="number" inputMode="numeric" min="1" max={getProductStock(product)} defaultValue={cart[product.id]}
                            aria-label={`Số lượng ${product.name}`}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                            onBlur={(e) => {
                              const current = cart[product.id] || 0
                              const typed = Number.parseInt(e.target.value, 10)
                              const next = Number.isNaN(typed) ? current : Math.min(Math.max(typed, 1), getProductStock(product))
                              if (next !== current) updateQuantity(product.id, next - current)
                              else e.target.value = current
                            }} />
                          <button type="button" aria-label={`Tăng số lượng ${product.name}`} disabled={(cart[product.id] || 0) >= getProductStock(product)} title={(cart[product.id] || 0) >= getProductStock(product) ? "Đã đạt số lượng tồn kho tối đa" : "Tăng số lượng"} onClick={() => updateQuantity(product.id, 1)}><Plus size={13} /></button>
                        </div>
                        <small>{product.quantity == null ? 'Chưa xác nhận tồn kho' : `Tối đa ${product.quantity} sản phẩm theo tồn kho hiện tại`}</small>
                      </div>
                    </div>
                  )})}
                </div>
                <div className="cart-summary">
                  {cartQuote ? <>
                    {cartQuote.discountAmount > 0 && <div className="cart-promotion"><span>Ưu đãi sản phẩm</span><strong>−{formatPrice(cartQuote.discountAmount)}</strong></div>}
                    <div className="subtotal"><span>Tạm tính sau ưu đãi</span><strong>{formatPrice(cartQuote.subtotal - cartQuote.discountAmount)}</strong></div>
                    <div className="cart-shipping-fee"><span>Phí giao hàng</span><strong>{cartQuote.shippingFee === 0 ? 'Miễn phí' : formatPrice(cartQuote.shippingFee)}</strong></div>
                    <div className="cart-payable"><span>Tổng dự kiến</span><strong>{formatPrice(cartQuote.totalAmount)}</strong></div>
                  </>
                    : cartQuoteError ? <div className="cart-price-feedback" role="alert">{cartQuoteError} <button type="button" onClick={() => setCartQuoteAttempt(attempt => attempt + 1)}>Thử lại</button></div>
                    : <p role="status">Đang kiểm tra giá...</p>}
                  <button className="checkout-button" type="button" disabled={!cartQuote || !!catalogError || cartItems.some(product => cart[product.id] > getProductStock(product))} onClick={placeOrder}>Tiếp tục đặt hàng <ArrowRight size={17} /></button>
                </div>
              </>
            ) : (
              <div className="empty-cart">
                <div className="empty-cart-icon-wrap">
                  <ShoppingBag size={32} strokeWidth={1.5} />
                </div>
                <h3>Giỏ hàng đang trống</h3>
                <p>Thêm một món đồ bạn thích để tiếp tục mua sắm.</p>
                <button type="button" onClick={() => setCartOpen(false)}>Tiếp tục khám phá</button>
              </div>
            )}
          </aside>
        </div>
      )}
      {productFormOpen && (
        <div
          className="product-form-layer"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setProductFormOpen(false)
          }}
        >
          <section
            className="product-form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
          >
            <header className="product-form-header">
              <div>
                <p className="eyebrow">DÀNH CHO NHÀ BÁN HÀNG</p>
                <h2 id="product-form-title">Đăng sản phẩm mới</h2>
                <p>Điền thông tin món đồ bạn muốn giới thiệu tại FuniStore.</p>
              </div>
              <button
                className="icon-button close-product-form"
                type="button"
                aria-label="Đóng biểu mẫu"
                onClick={() => setProductFormOpen(false)}
              >
                <X size={21} />
              </button>
            </header>

            <div className="form-preview-note" role="status">
              <strong>Chế độ xem trước</strong>
              <span>Biểu mẫu hiện chưa gửi hoặc lưu dữ liệu.</span>
            </div>

            <form className="product-form" onSubmit={submitProductForm}>
              <div className="product-form-fields">
                <label className="form-field">
                  <span>Tên sản phẩm <i>*</i></span>
                  <input name="name" placeholder="Ví dụ: Ghế thư giãn Lúa" required />
                </label>

                <div className="form-field-row">
                  <label className="form-field">
                    <span>Danh mục <i>*</i></span>
                    <select name="category" defaultValue="" required>
                      <option value="" disabled>Chọn danh mục</option>
                      {categories.slice(1).map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Giá bán (₫) <i>*</i></span>
                    <input name="price" type="number" min="0" step="1000" placeholder="0" required />
                  </label>
                </div>

                <label className="form-field">
                  <span>Số lượng tồn kho <i>*</i></span>
                  <input name="quantity" type="number" min="0" step="1" placeholder="0" required />
                </label>

                <label className="form-field">
                  <span>Mô tả sản phẩm</span>
                  <textarea name="description" rows="4" placeholder="Chất liệu, kích thước và câu chuyện của món đồ..." />
                </label>

                <label className="form-field">
                  <span>Ảnh sản phẩm</span>
                  <input
                    className="image-file-input"
                    name="image"
                    type="file"
                    accept="image/*"
                    onChange={previewProductImage}
                  />
                  <span className="image-upload-hint">Chọn ảnh từ thiết bị · PNG, JPG</span>
                </label>
              </div>

              <aside className="product-image-preview" aria-label="Xem trước ảnh sản phẩm">
                {productImagePreview ? (
                  <img src={productImagePreview} alt="Ảnh xem trước sản phẩm" />
                ) : (
                  <>
                    <Upload size={23} strokeWidth={1.5} />
                    <span>Ảnh sản phẩm<br />sẽ hiển thị tại đây</span>
                  </>
                )}
              </aside>

              <div className="product-form-actions">
                <button className="cancel-product-button" type="button" onClick={() => setProductFormOpen(false)}>
                  Hủy
                </button>
                <button className="save-product-button" type="submit">
                  <Upload size={15} /> Đăng sản phẩm
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {!storeReadOnly && authOpen && <AuthModal
        notice={authNotice}
        onClose={() => { setAuthOpen(false); setAuthNotice('') }}
        onAuthSuccess={(user) => {
          setAuthNotice('')
          setCurrentUser(user)
          setWelcomeOpen(user.role === 'CUSTOMER' && user.customerTier === 'NEW')
        }}
      />}
      {!storeReadOnly && welcomeOpen && currentUser && (
        <dialog ref={welcomeDialog} className="shipping-welcome" aria-labelledby="shipping-welcome-title"
          aria-describedby="shipping-welcome-description shipping-welcome-members" onClose={() => setWelcomeOpen(false)}>
          <div className="shipping-welcome-layout">
            <div className="shipping-welcome-photo" aria-hidden="true" />
            <form method="dialog" className="shipping-welcome-content">
              <button type="submit" className="shipping-welcome-close" aria-label="Đóng thông báo"><X size={20} /></button>
              <header className="shipping-welcome-heading">
                <span><Truck size={22} aria-hidden="true" /></span>
                <h2 id="shipping-welcome-title">Miễn phí giao hàng</h2>
              </header>
              <p id="shipping-welcome-description" className="shipping-welcome-threshold">
                <span>Tiền hàng sau ưu đãi từ</span>
                <strong>{formatPrice(FREE_SHIP_THRESHOLD)}</strong>
              </p>
              <p id="shipping-welcome-members">Dưới mức này, phí giao hàng là {formatPrice(STANDARD_SHIPPING_FEE)}.</p>
              <button type="submit" className="auth-submit-btn">Tiếp tục mua sắm <ArrowRight size={17} aria-hidden="true" /></button>
            </form>
          </div>
        </dialog>
      )}
      <ProfileModal
        isOpen={!storeReadOnly && profileOpen}
        user={currentUser}
        onClose={() => setProfileOpen(false)}
        onLogout={handleLogout}
        onOpenMyOrders={handleOpenMyOrders}
      />
      {showVoucherWallet && <VouchersModal
        key={cartKey}
        onClose={() => setVouchersOpen(false)}
        currentUser={currentUser}
        cartSubtotal={cartCount === 0 ? 0 : cartQuote?.subtotal ?? null}
        cartPriceError={cartQuoteError || catalogError}
        onRetryCartPrice={cartQuoteError ? () => setCartQuoteAttempt(attempt => attempt + 1) : undefined}
        onUseVoucher={(code) => {
          setCartOpen(true)
          setNotice(`Nhập mã ${code} ở bước đặt hàng để áp dụng ưu đãi.`)
          setTimeout(() => setNotice(''), 4500)
        }}
        onOpenStore={() => {
          document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' })
        }}
      />}
      {!storeReadOnly && accountOpen && currentUser && <AccountModal
        user={currentUser}
        onClose={() => setAccountOpen(false)}
        onUserUpdate={handleUserUpdate}
      />}
      {currentUser?.userId != null && membershipOpen && <MembershipModal
        key={currentUser.userId}
        user={currentUser}
        onClose={() => setMembershipOpen(false)}
        onViewVouchers={() => { setMembershipOpen(false); setVouchersOpen(true) }}
      />}
      {!storeReadOnly && orderOpen && (
        <OrderReviewPage
          key={currentUser?.customerId || 'guest'}
          cartItems={cartItems}
          cart={cart}
          cartExpiresAt={cartExpiresAt}
          subtotal={subtotal}
          currentUser={currentUser}
          catalogProducts={products}
          initialOrder={completedOrder}
          onClose={() => {
            setOrderOpen(false)
            setCompletedOrder(null)
            if (isCheckoutPath(window.location.pathname) || window.location.pathname.includes('/order-success')) {
              window.history.pushState({}, '', window.location.origin + '/')
            }
          }}
          onOrderSuccess={handleOrderSuccess}
          onReorder={handleReorder}
          onOpenMyOrders={handleOpenMyOrders}
        />
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  )
}

export default App
