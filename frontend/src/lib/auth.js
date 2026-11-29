import { getApiBaseUrl } from './apiConfig.js'
import { clearNotificationState } from './notifications.js'

const SESSION_CUSTOMER_KEY = 'furniture_customer_user'
const SESSION_ADMIN_KEY = 'furniture_admin_user'

/**
 * ====================================================================
 * PHÂN HỆ KHÁCH HÀNG (STOREFRONT CLIENT)
 * Chỉ cho phép tài khoản có vai trò 'CUSTOMER' đăng nhập tại Cửa hàng.
 * Tuyệt đối không cho tài khoản ADMIN hoặc STAFF hiển thị tại đây.
 * ====================================================================
 */

/**
 * Lấy thông tin tài khoản Khách hàng trong tab hiện tại
 */
export function getCurrentUser() {
  try {
    const user = JSON.parse(sessionStorage.getItem(SESSION_CUSTOMER_KEY) || 'null')
    return user?.role === 'CUSTOMER' ? user : null
  } catch {
    return null
  }
}

// Cập nhật thông tin phiên khách trong tab hiện tại.
export function setCurrentUser(user) {
  if (!user || user.customerId !== getCurrentUser()?.customerId) clearNotificationState('customer')
  if (user && user.role === 'CUSTOMER') {
    sessionStorage.setItem(SESSION_CUSTOMER_KEY, JSON.stringify(user))
  } else {
    try { sessionStorage.removeItem(SESSION_CUSTOMER_KEY) } catch { /* No stored session is available. */ }
  }
}

// Thu hồi phiên khách và dọn dữ liệu đăng nhập phía trình duyệt.
export function logoutUser() {
  const user = getCurrentUser()
  if (user?.accessToken && user.apiBaseUrl) fetch(`${user.apiBaseUrl}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${user.accessToken}` } }).catch(() => {})
  setCurrentUser(null)
}

/**
 * Đăng nhập dành riêng cho Khách hàng tại Cửa hàng (Storefront)
 * Chặn tài khoản ADMIN / STAFF không cho đăng nhập tại modal mua sắm
 */
export async function loginCustomer(username, password, signal) {
  const apiBaseUrl = getApiBaseUrl()
  try {
    const response = await fetch(`${apiBaseUrl}/api/auth/login`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })

    const data = await response.json()
    if (!response.ok) {
      return { user: null, error: data.error || 'Tên đăng nhập hoặc mật khẩu không chính xác' }
    }

    // Tại Cửa hàng: Chỉ cho phép tài khoản Khách hàng (CUSTOMER).
    // Bất kỳ tài khoản nào khác đều coi là không chính xác để bảo mật tuyệt đối.
    if (data.role !== 'CUSTOMER') {
      return {
        user: null,
        error: 'Tên đăng nhập hoặc mật khẩu không chính xác',
      }
    }

    const user = { ...data, apiBaseUrl }
    if (!user.customerTier && user.userId != null && user.accessToken && !signal?.aborted) {
      // Older backends return the tier only from the profile endpoint.
      const profile = await fetch(`${apiBaseUrl}/api/auth/me?userId=${encodeURIComponent(user.userId)}`, {
        signal,
        headers: { Authorization: `Bearer ${user.accessToken}` },
      }).then(res => res.ok ? res.json() : null).catch(() => null)
      user.customerTier = profile?.customerTier ?? null
    }
    if (!signal?.aborted) setCurrentUser(user)
    return { user, error: null }
  } catch (err) {
    return {
      user: null,
      error: 'Không thể kết nối đến Backend Server (port 8080). Vui lòng kiểm tra backend.',
    }
  }
}

// Alias cho backwards compatibility
export const loginUser = loginCustomer

/**
 * Đăng ký tài khoản Khách hàng
 */
export async function registerUser({ username, password, fullName, email, phone, address }, signal) {
  const apiBaseUrl = getApiBaseUrl()
  try {
    const response = await fetch(`${apiBaseUrl}/api/auth/register`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, fullName, email, phone, address }),
    })

    const data = await response.json()
    if (!response.ok) {
      return { user: null, error: data.error || 'Đăng ký tài khoản thất bại' }
    }

    return { user: { ...data, apiBaseUrl }, error: null }
  } catch (err) {
    return {
      user: null,
      error: 'Không thể kết nối đến Backend Server (port 8080). Vui lòng kiểm tra backend.',
    }
  }
}

/**
 * Cập nhật thông tin tài khoản Khách hàng
 */
export async function updateProfile(userId, { fullName, email, phone, address, currentPassword, newPassword }) {
  const apiBaseUrl = getApiBaseUrl()
  const accessToken = getCurrentUser()?.accessToken
  try {
    const response = await fetch(`${apiBaseUrl}/api/auth/update/${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, phone, address, currentPassword, newPassword }),
    })

    const data = await response.json()
    if (!response.ok) {
      return { user: null, error: data.error || 'Cập nhật thất bại' }
    }

    if (getCurrentUser()?.accessToken !== accessToken) return { user: null, error: 'Phiên đăng nhập đã thay đổi.' }
    const user = { ...data, apiBaseUrl }
    setCurrentUser(user)
    return { user, error: null }
  } catch {
    return { user: null, error: 'Không thể kết nối đến Backend Server (port 8080).' }
  }
}


/**
 * ====================================================================
 * PHÂN HỆ QUẢN TRỊ (ADMIN & STAFF PORTAL)
 * Hoàn toàn tách biệt khỏi phiên làm việc mua sắm của Khách hàng.
 * ====================================================================
 */

/**
 * Lấy thông tin tài khoản Quản trị / Nhân viên đang đăng nhập
 */
export function getCurrentAdminUser() {
  try {
    const raw = sessionStorage.getItem(SESSION_ADMIN_KEY)
    if (!raw) return null
    const user = JSON.parse(raw)
    if (user?.accessToken && (user.role === 'ADMIN' || user.role === 'STAFF')) {
      return user
    }
    sessionStorage.removeItem(SESSION_ADMIN_KEY)
    return null
  } catch {
    return null
  }
}

// Lưu định danh quản trị tách với phiên khách.
export function setCurrentAdminUser(user) {
  const previous = getCurrentAdminUser()
  if (!user || user.username !== previous?.username || user.role !== previous?.role) clearNotificationState('admin')
  if (user && (user.role === 'ADMIN' || user.role === 'STAFF')) {
    sessionStorage.setItem(SESSION_ADMIN_KEY, JSON.stringify(user))
  } else {
    try { sessionStorage.removeItem(SESSION_ADMIN_KEY) } catch { /* No stored session is available. */ }
  }
}

// Thu hồi phiên quản trị và xóa dữ liệu phiên tương ứng.
export function logoutAdminUser() {
  const user = getCurrentAdminUser()
  if (user?.accessToken && user.apiBaseUrl) {
    fetch(`${user.apiBaseUrl}/api/auth/admin/logout`, { method: 'POST', headers: { Authorization: `Bearer ${user.accessToken}` } }).catch(() => {})
  }
  setCurrentAdminUser(null)
}

/**
 * Đăng nhập dành riêng cho Trang Quản Trị (/admin)
 */
export async function loginAdmin(username, password) {
  const apiBaseUrl = getApiBaseUrl()
  try {
    const response = await fetch(`${apiBaseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })

    const result = await response.json()
    const data = { ...result.user, accessToken: result.accessToken, staffType: result.staffType, apiBaseUrl }
    if (!response.ok) {
      return { user: null, error: result.error || 'Tên đăng nhập hoặc mật khẩu không chính xác' }
    }

    // Tại Trang Quản trị: Chỉ cho phép ADMIN hoặc STAFF.
    if (!data.accessToken || (data.role !== 'ADMIN' && data.role !== 'STAFF')) {
      return {
        user: null,
        error: 'Tên đăng nhập hoặc mật khẩu không chính xác',
      }
    }

    setCurrentAdminUser(data)
    return { user: data, error: null }
  } catch (err) {
    return {
      user: null,
      error: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
    }
  }
}
