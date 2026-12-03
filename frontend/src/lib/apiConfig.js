/**
 * Quản lý Base URL kết nối đến máy chủ Backend Spring Boot
 * - Ưu tiên cấu hình cho tab hiện tại (furniture_custom_api_url)
 * - Tiếp theo lấy từ biến môi trường VITE_API_BASE_URL (.env)
 * - Fallback mặc định: http://localhost:8080
 */
const PERSISTENT_API_KEY = 'furniture_server_url'

function normalizeBaseUrl(raw) {
  const value = raw?.trim().replace(/\/+$/, '')
  if (!value) return ''
  return /^https?:\/\//i.test(value) ? value : `https://${value}`
}

export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    try {
      const custom = sessionStorage.getItem('furniture_custom_api_url')
      if (custom && custom.includes('ngrok')) {
        sessionStorage.removeItem('furniture_custom_api_url')
      } else if (custom && custom.trim()) {
        return normalizeBaseUrl(custom)
      }
      const saved = localStorage.getItem(PERSISTENT_API_KEY)
      if (saved && saved.trim()) {
        return normalizeBaseUrl(saved)
      }
    } catch { /* Browser storage may be blocked; use the configured backend. */ }
  }

  const envUrl = import.meta.env?.VITE_API_BASE_URL
  if (envUrl && envUrl.trim()) {
    return normalizeBaseUrl(envUrl)
  }

  // shortcut: Android native mặc định trỏ 10.0.2.2 cho Emulator; khi test máy thật qua Wi-Fi cần đặt VITE_API_BASE_URL.
  if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === 'android') {
    return 'http://10.0.2.2:8080'
  }

  // Mặc định kết nối trực tiếp Backend Localhost cổng 8080
  return 'http://localhost:8080'
}

// Lưu hoặc xóa địa chỉ backend tùy chỉnh cho tab hiện tại.
export function setCustomApiBaseUrl(url) {
  if (typeof window !== 'undefined') {
    if (url && url.trim()) {
      sessionStorage.setItem('furniture_custom_api_url', url.trim().replace(/\/+$/, ''))
    } else {
      sessionStorage.removeItem('furniture_custom_api_url')
    }
  }
}

// Lưu hoặc xóa địa chỉ backend lâu dài trên trình duyệt/app điện thoại.
export function setPersistentApiBaseUrl(url) {
  if (typeof window !== 'undefined') {
    if (url && url.trim()) {
      localStorage.setItem(PERSISTENT_API_KEY, normalizeBaseUrl(url))
    } else {
      localStorage.removeItem(PERSISTENT_API_KEY)
    }
  }
}

/**
 * Trả về headers tiêu chuẩn cho các API request (tự động đính kèm ngrok-skip-browser-warning để tránh trang cảnh báo nếu dùng ngrok sau này)
 */
export function getApiHeaders(extraHeaders = {}) {
  return {
    'ngrok-skip-browser-warning': 'true',
    ...extraHeaders,
  }
}

// Tự động can thiệp vào fetch toàn cục để đảm bảo mọi request tới ngrok luôn có header ngrok-skip-browser-warning khi dùng ngrok
if (typeof window !== 'undefined' && window.fetch) {
  const originalFetch = window.fetch.bind(window)
  // Tự gắn phiên đúng loại vào các API cùng backend và xử lý khi phiên hết hạn.
  window.fetch = async function (resource, init = {}) {
    let target
    let authenticatedAdminRequest = false
    let customerRequest = false
    try { target = new URL(typeof resource === 'string' || resource instanceof URL ? resource : resource.url, window.location.href) } catch {}
    if (target) {
      const api = new URL(getApiBaseUrl(), window.location.href)
      const apiPath = target.pathname.slice(api.pathname.replace(/\/$/, '').length)
      customerRequest = apiPath === '/api/vouchers/active' || apiPath === '/api/vouchers/validate' || /^\/api\/(orders(?:\/|$)|auth\/(me|update\/))/.test(apiPath)
      if (target.origin === api.origin && target.pathname.startsWith(api.pathname.replace(/\/$/, '') + '/api/')
          && (customerRequest || apiPath.startsWith('/api/admin/') || apiPath.startsWith('/api/auth/admin/')
            || /^\/api\/auth\/(users|customers)$/.test(apiPath) || apiPath.startsWith('/api/vouchers'))) {
        let user
        try { user = JSON.parse(sessionStorage.getItem(customerRequest ? 'furniture_customer_user' : 'furniture_admin_user') || 'null') } catch {}
        init = { ...init, cache: 'no-store' }
        const targetBackend = getApiBaseUrl()
        const userBackend = user?.apiBaseUrl ? user.apiBaseUrl.trim().replace(/\/+$/, '') : null
        if (user?.accessToken && (!userBackend || userBackend === targetBackend)) {
          const headers = new Headers(init?.headers || (typeof resource === 'object' && resource?.headers) || {})
          if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${user.accessToken}`)
          init = { ...init, headers }
          authenticatedAdminRequest = !customerRequest
        }
      } else customerRequest = false
    }
    try {
      const url = typeof resource === 'string' ? resource : resource?.url || ''
      if (url.includes('ngrok') || url.includes('loca.lt')) {
        const headers = new Headers(init?.headers || (typeof resource === 'object' && resource?.headers) || {})
        if (!headers.has('ngrok-skip-browser-warning')) {
          headers.set('ngrok-skip-browser-warning', 'true')
        }
        init = { ...init, headers }
      }
    } catch {
      // Bỏ qua nếu có lỗi xử lý header, tiếp tục gọi fetch gốc
    }
    const response = await originalFetch(resource, init)
    if (authenticatedAdminRequest && response.status === 401 && target?.pathname.includes('/api/admin/')) {
      window.dispatchEvent(new Event('admin-session-expired'))
    }
    if (customerRequest && response.status === 401 && init.headers instanceof Headers) {
      const sentToken = init.headers.get('Authorization')
      try {
        const current = JSON.parse(sessionStorage.getItem('furniture_customer_user') || 'null')
        if (current?.accessToken && sentToken === `Bearer ${current.accessToken}`) window.dispatchEvent(new Event('customer-session-expired'))
      } catch { /* No customer session to expire. */ }
    }
    return response
  }
}
