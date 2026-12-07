import { getApiBaseUrl, getApiHeaders } from './apiConfig'

function readCustomerToken(apiBaseUrl) {
  try {
    const raw = sessionStorage.getItem('furniture_customer_user')
    const user = raw ? JSON.parse(raw) : null
    if (user?.accessToken && (!user.apiBaseUrl || user.apiBaseUrl.trim().replace(/\/+$/, '') === apiBaseUrl)) {
      return user.accessToken
    }
  } catch {
    // Bỏ qua nếu sessionStorage bị chặn.
  }
  return null
}

// Gửi yêu cầu liên hệ của khách hàng lên backend để thông báo cho Quản trị viên.
export async function submitContactRequest({ fullName, email, phone, message }) {
  const apiBaseUrl = getApiBaseUrl()
  const customerToken = readCustomerToken(apiBaseUrl)

  try {
    const headers = getApiHeaders({
      'Content-Type': 'application/json',
      ...(customerToken ? { Authorization: `Bearer ${customerToken}` } : {}),
    })
    const res = await fetch(`${apiBaseUrl}/api/contacts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fullName, email, phone, message }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return { contact: null, error: data.error || 'Không thể gửi yêu cầu liên hệ. Vui lòng thử lại.' }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('funi-contact-submitted', { detail: data }))
    }
    return { contact: data, error: null }
  } catch {
    return { contact: null, error: 'Không thể kết nối đến máy chủ. Vui lòng thử lại hoặc gọi hotline 1900 6868.' }
  }
}

// Tải danh sách yêu cầu liên hệ của khách đang đăng nhập để hiển thị ở chuông thông báo.
export async function fetchMyContactRequests() {
  const apiBaseUrl = getApiBaseUrl()
  const customerToken = readCustomerToken(apiBaseUrl)
  if (!customerToken) return { contacts: [], error: null }

  try {
    const res = await fetch(`${apiBaseUrl}/api/contacts/my`, {
      headers: getApiHeaders({ Authorization: `Bearer ${customerToken}` }),
      cache: 'no-store',
    })
    if (!res.ok) {
      return { contacts: [], error: `HTTP ${res.status}` }
    }
    const data = await res.json()
    return { contacts: Array.isArray(data) ? data : [], error: null }
  } catch {
    return { contacts: [], error: 'Không thể tải thông báo liên hệ.' }
  }
}
