const ORDER_MESSAGES = {
  PENDING: ['Đã nhận đơn hàng', 'Đơn hàng đang chờ cửa hàng xác nhận.'],
  CONFIRMED: ['Đơn hàng đã được duyệt', 'Cửa hàng đang chuẩn bị hàng. Xem ngày giao dự kiến trong chi tiết đơn.'],
  SHIPPING: ['Đơn hàng đang vận chuyển', 'Vui lòng chú ý điện thoại để nhận hàng đúng thời hạn.'],
  COMPLETED: ['Đơn hàng đã giao thành công', 'Cảm ơn bạn đã mua sắm tại FuniStore.'],
  CANCELLED: ['Đơn hàng đã được hủy', 'Bạn có thể xem lại đơn hoặc mua lại sản phẩm.'],
}

const CONTACT_MESSAGES = {
  PENDING: ['FuniStore đã nhận yêu cầu liên hệ', 'Bên em sẽ liên hệ với anh/chị trong thời gian sớm nhất.'],
  IN_PROGRESS: ['Admin đang xử lý yêu cầu liên hệ', 'Bên em đang kiểm tra và sẽ liên hệ lại anh/chị trong thời gian sớm nhất.'],
  RESOLVED: ['Yêu cầu liên hệ đã được giải quyết', 'Cảm ơn anh/chị đã liên hệ FuniStore.'],
}

// shortcut: show only each order's latest status, store server events when a full history is needed.
export function getOrderNotifications(orders, dismissedIds = new Set()) {
  return orders.flatMap(order => {
    const orderId = order?.orderId ?? order?.id
    const status = String(order?.status || '').toUpperCase()
    const message = ORDER_MESSAGES[status]
    if (!orderId || !message || dismissedIds.has(`order-${orderId}-${status}`)) return []
    return [{
      id: `order-${orderId}-${status}`,
      kind: 'order',
      orderId,
      title: message[0],
      description: `${order.orderCode || order.orderNumber || `#${orderId}`} · ${message[1]}`,
      timestamp: parseNotificationTimestamp(order.orderDate || order.order_date) ?? 0,
    }]
  })
}

// Biến trạng thái yêu cầu liên hệ thành thông báo phản hồi từ Admin cho khách hàng.
export function getContactNotifications(contacts, dismissedIds = new Set()) {
  if (!Array.isArray(contacts)) return []
  return contacts.flatMap(contact => {
    const contactId = contact?.id
    const status = String(contact?.status || '').toUpperCase()
    const message = CONTACT_MESSAGES[status]
    if (!contactId || !message || dismissedIds.has(`contact-${contactId}-${status}`)) return []
    const note = typeof contact.adminNote === 'string' && contact.adminNote.trim()
      ? ` Phản hồi từ Admin: ${contact.adminNote.trim()}`
      : ''
    return [{
      id: `contact-${contactId}-${status}`,
      kind: 'contact',
      contactId,
      title: message[0],
      description: `Yêu cầu #${contactId} · ${message[1]}${note}`,
      timestamp: parseNotificationTimestamp(contact.handledAt || contact.createdAt) ?? 0,
    }]
  })
}

// Khôi phục mã thông báo đã đọc theo khóa; khách dùng sessionStorage, admin truyền localStorage để nhớ qua lần đăng nhập sau.
export function loadReadNotificationIds(key, storage = globalThis.sessionStorage) {
  try {
    const ids = JSON.parse(storage.getItem(key) || '[]')
    return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

// Lưu trạng thái đã đọc; chỉ giữ 500 mã mới nhất để bộ nhớ không phình mãi.
export function saveReadNotificationIds(key, ids, storage = globalThis.sessionStorage) {
  try {
    storage.setItem(key, JSON.stringify([...ids].slice(-500)))
  } catch { /* Unavailable storage must not prevent reading notifications. */ }
}

// Dọn bộ nhớ thông báo tương ứng khi thay đổi phiên.
export function clearNotificationState(role) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(`funi_notifications_${role}_`)) sessionStorage.removeItem(key)
    }
  } catch { /* Nothing can be read when storage is unavailable. */ }
}

// Chuẩn hóa thời điểm từ UTC ISO (hoạt động) hoặc LocalDateTime giờ Việt Nam (đơn hàng).
export function parseNotificationTimestamp(value) {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
    ? raw
    : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw)
      ? `${raw.replace(' ', 'T')}+07:00`
      : raw
  const ms = Date.parse(normalized)
  return Number.isFinite(ms) ? ms : null
}

export function formatNotificationTime(value) {
  const ms = parseNotificationTimestamp(value)
  return ms === null ? '' : new Date(ms).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

// Đưa sự kiện mới nhất (đơn hàng, hoạt động nhân viên) lên đầu; cảnh báo tồn kho xếp sau.
export function sortAdminNotifications(items) {
  return [...items].sort((a, b) => {
    const aStock = a.kind === 'stock'
    const bStock = b.kind === 'stock'
    if (aStock !== bStock) return aStock ? 1 : -1
    if (aStock && bStock) return (a.stockQty ?? 0) - (b.stockQty ?? 0) || (b.sortId ?? 0) - (a.sortId ?? 0)
    if (a.timestamp !== b.timestamp) {
      if (a.timestamp == null) return 1
      if (b.timestamp == null) return -1
      return b.timestamp - a.timestamp
    }
    return (b.sortId ?? 0) - (a.sortId ?? 0)
  })
}
