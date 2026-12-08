import { useEffect, useRef, useState } from 'react'
import { Bell, Trash2, X } from 'lucide-react'
import { fetchOrders } from '../../lib/orders.js'
import { fetchMyContactRequests } from '../../lib/contacts.js'
import {
  getContactNotifications,
  getOrderNotifications,
  loadReadNotificationIds,
  saveReadNotificationIds
} from '../../lib/notifications.js'

// Biến trạng thái đơn hàng và phản hồi liên hệ thành thông báo cho khách đăng nhập.
export default function NotificationsMenu({ customerId, onLogin, onOpenOrder, onOpenContact }) {
  const storageKey = `funi_notifications_customer_${customerId}`
  // shortcut: dismissals stay in this browser, use server storage when cross-device sync is needed.
  const dismissedStorageKey = `${storageKey}_dismissed`
  // Giống admin: lưu theo từng tài khoản trong localStorage để đăng xuất rồi vào lại vẫn nhớ đã đọc/đã xóa.
  const storage = globalThis.localStorage
  const [open, setOpen] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [orders, setOrders] = useState([])
  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [readIds, setReadIds] = useState(() => loadReadNotificationIds(storageKey, storage))
  const [dismissedIds, setDismissedIds] = useState(() => loadReadNotificationIds(dismissedStorageKey, storage))
  const wrapperRef = useRef(null)
  const bellRef = useRef(null)

  useEffect(() => {
    if (!customerId) return
    let cancelled = false
    let fetching = false
    // Lấy lại lịch sử đơn và yêu cầu liên hệ để làm mới nội dung chuông thông báo.
    async function load() {
      if (fetching) return
      fetching = true
      setLoading(true)
      try {
        const [ordersResult, contactsResult] = await Promise.all([
          fetchOrders(customerId),
          fetchMyContactRequests(),
        ])
        if (cancelled) return
        if (!ordersResult.error) setOrders(ordersResult.orders)
        if (!contactsResult.error) setContacts(contactsResult.contacts)
        setError(Boolean(ordersResult.error && contactsResult.error))
      } finally {
        fetching = false
        if (!cancelled) setLoading(false)
      }
    }
    load()
    const handleContactSubmitted = () => load()
    window.addEventListener('funi-contact-submitted', handleContactSubmitted)
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => {
      cancelled = true
      window.removeEventListener('funi-contact-submitted', handleContactSubmitted)
      clearInterval(timer)
    }
  }, [customerId, refreshVersion])

  useEffect(() => {
    if (!open) return
    // Đóng danh sách thông báo khi khách bấm ngoài khu vực chuông.
    function outside(event) {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false)
    }
    // Đóng menu thông báo khi khách nhấn Escape.
    function escape(event) {
      if (event.key === 'Escape') { setOpen(false); bellRef.current?.focus() }
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const notifications = [
    ...getContactNotifications(contacts, dismissedIds),
    ...getOrderNotifications(orders, dismissedIds),
  ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
  const unreadCount = notifications.filter(item => !readIds.has(item.id)).length
  // Lưu mã thông báo đã đọc theo phạm vi tài khoản.
  function markRead(ids) {
    const next = new Set([...readIds, ...ids])
    setReadIds(next)
    saveReadNotificationIds(storageKey, next, storage)
  }

  // Ẩn thông báo đã chọn khỏi danh sách hiện tại.
  function dismiss(id) {
    const next = new Set([...dismissedIds, id])
    setDismissedIds(next)
    saveReadNotificationIds(dismissedStorageKey, next, storage)
    bellRef.current?.focus()
  }

  return (
    <div className="client-notifications" ref={wrapperRef}>
      <button type="button" className="icon-button" ref={bellRef}
        aria-label={`Thông báo, ${unreadCount} chưa đọc`} aria-expanded={open}
        aria-controls="client-notifications-panel" onClick={() => {
          if (!open) setRefreshVersion(value => value + 1)
          setOpen(value => !value)
        }}>
        <Bell size={20} strokeWidth={1.7} />
        {unreadCount > 0 && <span className="tiny-count">{unreadCount}</span>}
      </button>
      {open && (
        <section className="client-notifications-panel" id="client-notifications-panel" aria-label="Thông báo">
          <header className="client-notifications-header">
            <div><h2>Thông báo</h2><p>Đơn hàng và phản hồi liên hệ từ FuniStore</p></div>
            <button type="button" className="icon-button" aria-label="Đóng thông báo" onClick={() => { setOpen(false); bellRef.current?.focus() }}><X size={18} /></button>
          </header>
          {!customerId ? (
            <div className="client-notifications-status"><p>Đăng nhập để nhận thông báo đơn hàng và phản hồi liên hệ.</p><button type="button" className="category-chip" onClick={() => { setOpen(false); onLogin() }}>Đăng nhập</button></div>
          ) : (
            <>
              {unreadCount > 0 && <button type="button" className="client-notifications-read" onClick={() => markRead(notifications.map(item => item.id))}>Đánh dấu tất cả đã đọc</button>}
              <div className="client-notifications-list">
                {loading && notifications.length === 0 && <p className="client-notifications-status" role="status">Đang tải thông báo...</p>}
                {error && <p className="client-notifications-status" role="status">Chưa cập nhật được thông báo. Mở lại để thử lại.</p>}
                {!loading && !error && notifications.length === 0 && <p className="client-notifications-status">Chưa có thông báo nào.</p>}
                {notifications.map(item => {
                  const isContact = item.kind === 'contact'
                  const href = isContact ? '/contact' : `/order-success?id=${encodeURIComponent(item.orderId)}`
                  return (
                    <div key={item.id} className={`client-notification-row ${readIds.has(item.id) ? '' : 'unread'}`}>
                      <a className={`client-notification-item ${readIds.has(item.id) ? '' : 'unread'}`}
                        href={href}
                        onClick={event => {
                          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                          event.preventDefault()
                          markRead([item.id])
                          setOpen(false)
                          if (isContact) {
                            onOpenContact?.(event)
                          } else {
                            onOpenOrder(item.orderId)
                          }
                        }}>
                        <strong>{!readIds.has(item.id) && <span className="client-notification-dot" aria-label="Chưa đọc" />}{item.title}</strong>
                        <span>{item.description}</span>
                      </a>
                      <button type="button" className="icon-button client-notification-delete"
                        aria-label={`Xóa thông báo: ${item.description}`} title="Xóa thông báo"
                        onClick={() => dismiss(item.id)}><Trash2 size={16} /></button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}
