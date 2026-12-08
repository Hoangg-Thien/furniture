const CART_KEY = 'furniture_cart'
// Giỏ không giữ kho nên không cần hết hạn nhanh; 30 phút đủ cho khách điền thông tin giao hàng.
export const CART_TIMEOUT_MS = 30 * 60 * 1000

// Chọn khóa giỏ riêng theo khách để tránh trộn các tài khoản.
export function cartStorageKey(customerId) {
  return customerId == null ? CART_KEY : `${CART_KEY}:${customerId}`
}

// Lấy hạn giỏ tương thích với hàm đọc giỏ mặc định.
export function loadCartExpiresAt() {
  return readCart().expiresAt
}

// Chỉ dùng giá trị tồn là số nguyên không âm để giới hạn số lượng chọn.
export function getProductStock(product) {
  return Number.isSafeInteger(product?.quantity) && product.quantity >= 0 ? product.quantity : 0
}

// Giữ các dòng còn bán và giảm số lượng vượt tồn hiện có.
export function limitCartToStock(cart, products) {
  const limited = {}
  for (const product of products) {
    const quantity = Math.min(Number.isSafeInteger(cart[product.id]) ? cart[product.id] : 0, getProductStock(product))
    if (quantity > 0) limited[product.id] = quantity
  }
  return Object.keys(cart).length === Object.keys(limited).length
    && Object.entries(limited).every(([id, quantity]) => cart[id] === quantity) ? cart : limited
}

// Cộng số lượng của giỏ thêm vào giỏ gốc; không có gì để cộng thì trả nguyên giỏ gốc (tồn kho được giới hạn sau khi tải sản phẩm).
export function mergeCartItems(base, extra) {
  if (Object.keys(extra).length === 0) return base
  const merged = { ...base }
  for (const [id, quantity] of Object.entries(extra)) merged[id] = (merged[id] || 0) + quantity
  return merged
}

// Lấy riêng các dòng từ cấu trúc giỏ mặc định.
export function loadCart() {
  return readCart().items
}

// Đọc đúng loại bộ nhớ, kiểm tra hạn và loại các dòng có dữ liệu sai.
export function readCart(key = CART_KEY) {
  try {
    const storage = key === CART_KEY ? sessionStorage : localStorage
    const saved = JSON.parse(storage.getItem(key) || '{}')
    const items = saved?.items
    if (!items || typeof items !== 'object' || Array.isArray(items)) return { items: {}, expiresAt: 0 }
    const cart = Object.fromEntries(Object.entries(items).filter(([id, quantity]) =>
      /^[1-9]\d*$/.test(id) && Number.isSafeInteger(quantity) && quantity > 0
    ))
    if (Object.keys(cart).length === 0) return { items: {}, expiresAt: 0 }
    const now = Date.now()
    const expiresAt = Number(saved.expiresAt)
    if (!Number.isSafeInteger(expiresAt) || Number.isNaN(new Date(expiresAt).getTime()) || expiresAt <= now) {
      saveCart({}, 0, key)
      return { items: {}, expiresAt: 0 }
    }
    // Shortening the policy caps the old deadline once without discarding its items.
    const deadline = Math.min(expiresAt, now + CART_TIMEOUT_MS)
    if (deadline !== expiresAt) saveCart(cart, deadline, key)
    return { items: cart, expiresAt: deadline }
  } catch {
    return { items: {}, expiresAt: 0 }
  }
}

// Lưu giỏ và hạn vào bộ nhớ phù hợp với khách vãng lai hoặc khách đăng nhập.
export function saveCart(cart, expiresAt = Date.now() + CART_TIMEOUT_MS, key = CART_KEY) {
  try {
    const storage = key === CART_KEY ? sessionStorage : localStorage
    storage.setItem(key, JSON.stringify({ items: cart, expiresAt: Object.keys(cart).length ? expiresAt : 0 }))
  } catch {
    // Shopping remains available if browser storage is blocked or full.
  }
}
