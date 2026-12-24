import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  User,
  X
} from 'lucide-react'
import { getApiBaseUrl, getApiHeaders } from '../lib/apiConfig'
import { formatNotificationTime } from '../lib/notifications'
import { adminErrorMessage } from './adminDisplay'
import { toastEvents } from './AdminToastContainer'
import AdvancedSearchPanel from './AdvancedSearchPanel'

export const ADV_FIELDS = [
  { key: 'name', label: 'Họ tên', type: 'text' },
  { key: 'phone', label: 'Số điện thoại', type: 'text' },
  { key: 'email', label: 'Email', type: 'text' },
  { key: 'message', label: 'Nội dung', type: 'text' },
  { key: 'created', label: 'Ngày gửi', type: 'date' },
]

const STATUS_META = {
  PENDING: { label: 'Chờ xử lý', bg: '#fff4df', color: '#92400e', border: '#fcd34d' },
  IN_PROGRESS: { label: 'Đang xử lý', bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
  RESOLVED: { label: 'Đã giải quyết', bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' },
}

// Trang quản lý và giải quyết yêu cầu liên hệ khách hàng dành riêng cho Quản trị viên.
export default function AdminContactManagement({ notificationTarget }) {
  const [contacts, setContacts] = useState([])
  const [counts, setCounts] = useState({ ALL: 0, PENDING: 0, IN_PROGRESS: 0, RESOLVED: 0 })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [selectedContact, setSelectedContact] = useState(null)
  const [editStatus, setEditStatus] = useState('PENDING')
  const [editNote, setEditNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const handledTargetRef = useRef(null)
  const advRef = useRef({})

  const fetchContacts = useCallback(async (status = statusFilter, search = searchKeyword) => {
    setLoading(true)
    setError('')
    try {
      const baseUrl = getApiBaseUrl()
      const params = new URLSearchParams(advRef.current)
      if (status && status !== 'ALL') params.set('status', status)
      if (search && search.trim()) params.set('search', search.trim())
      const query = params.toString() ? `?${params.toString()}` : ''

      const [listRes, countsRes] = await Promise.all([
        fetch(`${baseUrl}/api/admin/contacts${query}`, { headers: getApiHeaders() }),
        fetch(`${baseUrl}/api/admin/contacts/counts`, { headers: getApiHeaders() }),
      ])
      if (!listRes.ok) {
        const errBody = await listRes.json().catch(() => ({}))
        throw new Error(errBody.error || `Không thể tải danh sách liên hệ (HTTP ${listRes.status})`)
      }
      const listData = await listRes.json()
      setContacts(Array.isArray(listData) ? listData : [])
      if (countsRes.ok) {
        const countsData = await countsRes.json()
        setCounts({
          ALL: Number(countsData.ALL || 0),
          PENDING: Number(countsData.PENDING || 0),
          IN_PROGRESS: Number(countsData.IN_PROGRESS || 0),
          RESOLVED: Number(countsData.RESOLVED || 0),
        })
      }
    } catch (err) {
      setError(adminErrorMessage(err, 'Không thể tải danh sách yêu cầu liên hệ.'))
    } finally {
      setLoading(false)
    }
  }, [statusFilter, searchKeyword])

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchContacts(statusFilter, searchKeyword)
    }, 150)
    return () => clearTimeout(timer)
  }, [statusFilter, searchKeyword, fetchContacts])

  const openContactModal = useCallback((contact) => {
    setSelectedContact(contact)
    setEditStatus(contact.status || 'PENDING')
    setEditNote(contact.adminNote || '')
    setSaveError('')
  }, [])

  // Tự động mở chi tiết khi Quản trị viên bấm từ chuông thông báo.
  useEffect(() => {
    if (!notificationTarget?.id || handledTargetRef.current === notificationTarget.id) return
    const targetId = Number(notificationTarget.id)
    const found = contacts.find((c) => Number(c.id) === targetId)
    if (found) {
      handledTargetRef.current = notificationTarget.id
      openContactModal(found)
      return
    }
    let cancelled = false
    const loadTarget = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/admin/contacts/${targetId}`, { headers: getApiHeaders() })
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled && data?.id) {
          handledTargetRef.current = notificationTarget.id
          openContactModal(data)
        }
      } catch {
        // Bỏ qua nếu không tải được mục tiêu thông báo.
      }
    }
    loadTarget()
    return () => { cancelled = true }
  }, [notificationTarget, contacts, openContactModal])

  const handleSave = async (nextStatus = editStatus) => {
    if (!selectedContact || saving) return
    setSaving(true)
    setSaveError('')
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/contacts/${selectedContact.id}`, {
        method: 'PUT',
        headers: getApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: nextStatus, adminNote: editNote }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Không thể cập nhật yêu cầu liên hệ.')
      }
      toastEvents.show(`Đã cập nhật yêu cầu liên hệ #${selectedContact.id} (${STATUS_META[data.status]?.label || data.status})`)
      setSelectedContact(null)
      await fetchContacts(statusFilter, searchKeyword)
    } catch (err) {
      setSaveError(adminErrorMessage(err, 'Lỗi cập nhật yêu cầu liên hệ.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="admin-module-wrapper">
      <div className="admin-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h2 className="admin-page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <MessageSquare size={22} />
            <span>Yêu Cầu Liên Hệ Khách Hàng</span>
          </h2>
          <p style={{ margin: '4px 0 0', color: 'var(--admin-text-muted)', fontSize: '0.88rem' }}>
            Tiếp nhận, theo dõi và giải quyết các yêu cầu tư vấn / hỗ trợ do khách hàng gửi từ trang Liên hệ.
          </p>
        </div>

        <button
          type="button"
          className="admin-btn admin-btn-outline"
          onClick={() => fetchContacts(statusFilter, searchKeyword)}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Thẻ lọc trạng thái */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '18px' }}>
        {[
          { key: 'ALL', label: 'Tất cả yêu cầu', count: counts.ALL, color: '#0f172a', bg: '#f8fafc' },
          { key: 'PENDING', label: 'Chờ xử lý', count: counts.PENDING, color: '#92400e', bg: '#fffbeb' },
          { key: 'IN_PROGRESS', label: 'Đang xử lý', count: counts.IN_PROGRESS, color: '#1d4ed8', bg: '#eff6ff' },
          { key: 'RESOLVED', label: 'Đã giải quyết', count: counts.RESOLVED, color: '#047857', bg: '#ecfdf5' },
        ].map((tab) => {
          const active = statusFilter === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className="admin-card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: '14px 16px',
                background: active ? tab.bg : '#fff',
                border: active ? `1.5px solid ${tab.color}` : '1px solid var(--admin-border)',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)', fontWeight: 600 }}>{tab.label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: tab.color, marginTop: '4px' }}>{tab.count}</div>
            </button>
          )
        })}
      </div>

      {/* Thanh tìm kiếm */}
      <div className="admin-card" style={{ padding: '14px 16px', marginBottom: '16px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="search"
            className="form-input"
            style={{ paddingLeft: '36px', width: '100%' }}
            placeholder="Tìm theo họ tên, số điện thoại, email hoặc nội dung yêu cầu..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
          />
        </div>
        {searchKeyword && (
          <button type="button" className="admin-btn admin-btn-outline" onClick={() => setSearchKeyword('')}>
            Xóa tìm kiếm
          </button>
        )}
        <AdvancedSearchPanel fields={ADV_FIELDS} onApply={(values) => { advRef.current = values; fetchContacts(statusFilter, searchKeyword) }} />
      </div>

      {/* Bảng danh sách */}
      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        {error && (
          <div style={{ margin: '16px', padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '8px' }} role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <div className="admin-table-container" style={{ border: 'none' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ width: '65px' }}>Mã</th>
                <th style={{ minWidth: '160px' }}>Họ và tên</th>
                <th style={{ width: '130px' }}>Số điện thoại</th>
                <th style={{ minWidth: '170px' }}>Email</th>
                <th style={{ minWidth: '240px' }}>Nội dung yêu cầu</th>
                <th style={{ width: '155px' }}>Ngày giờ gửi</th>
                <th style={{ width: '130px', textAlign: 'center' }}>Trạng thái</th>
                <th style={{ width: '125px', textAlign: 'center' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--admin-text-muted)' }}>
                    Đang tải danh sách yêu cầu liên hệ...
                  </td>
                </tr>
              ) : contacts.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--admin-text-muted)' }}>
                    Chưa có yêu cầu liên hệ nào phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                contacts.map((item) => {
                  const meta = STATUS_META[item.status] || STATUS_META.PENDING
                  return (
                    <tr key={item.id}>
                      <td><strong>#{item.id}</strong></td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.fullName}</div>
                        {item.customerId && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>KH #{item.customerId}</div>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <a href={`tel:${item.phone}`} style={{ color: '#376757', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem' }}>
                          <Phone size={12} />
                          <span>{item.phone}</span>
                        </a>
                      </td>
                      <td style={{ fontSize: '0.83rem', color: '#475569' }}>
                        {item.email ? (
                          <a href={`mailto:${item.email}`} style={{ color: '#1d4ed8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Mail size={12} />
                            <span>{item.email}</span>
                          </a>
                        ) : '—'}
                      </td>
                      <td>
                        <div style={{ color: '#1e293b', fontSize: '0.86rem', lineHeight: 1.45, maxWidth: '360px', whiteSpace: 'pre-wrap' }}>
                          {item.message.length > 140 ? `${item.message.slice(0, 140)}…` : item.message}
                        </div>
                        {item.adminNote && (
                          <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '4px' }}>
                            Ghi chú Admin: {item.adminNote.length > 80 ? `${item.adminNote.slice(0, 80)}…` : item.adminNote}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: '#475569', whiteSpace: 'nowrap' }}>
                        {formatNotificationTime(item.createdAt) || '—'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            background: meta.bg,
                            color: meta.color,
                            border: `1px solid ${meta.border}`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="admin-btn admin-btn-outline"
                          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                          onClick={() => openContactModal(item)}
                        >
                          Xem &amp; Xử lý
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal chi tiết & xử lý yêu cầu liên hệ */}
      {selectedContact && (
        <div className="admin-modal-overlay">
          <div
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="contact-detail-modal-title"
            style={{ maxWidth: '580px', width: '95%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#eff6ff', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <MessageSquare size={18} />
                </div>
                <div>
                  <h3 className="admin-modal-title" id="contact-detail-modal-title">
                    Yêu cầu liên hệ #{selectedContact.id}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                    Gửi lúc {formatNotificationTime(selectedContact.createdAt) || '—'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                disabled={saving}
                onClick={() => setSelectedContact(null)}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#fff',
                  color: '#64748b',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={17} />
              </button>
            </div>

            <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Thông tin khách hàng */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 14px', display: 'grid', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem' }}>
                  <User size={15} color="#475569" />
                  <strong>{selectedContact.fullName}</strong>
                  {selectedContact.customerId && (
                    <span style={{ fontSize: '0.75rem', padding: '2px 7px', borderRadius: '999px', background: '#e2e8f0', color: '#334155' }}>
                      KH #{selectedContact.customerId}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '0.85rem' }}>
                  <a href={`tel:${selectedContact.phone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#376757', fontWeight: 600, textDecoration: 'none' }}>
                    <Phone size={14} /> {selectedContact.phone}
                  </a>
                  {selectedContact.email && (
                    <a href={`mailto:${selectedContact.email}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#1d4ed8', textDecoration: 'none' }}>
                      <Mail size={14} /> {selectedContact.email}
                    </a>
                  )}
                </div>
              </div>

              {/* Nội dung yêu cầu */}
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                  Nội dung khách hàng gửi
                </div>
                <div style={{ padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#0f172a', fontSize: '0.9rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                  {selectedContact.message}
                </div>
              </div>

              {/* Trạng thái & ghi chú xử lý */}
              <div>
                <span className="form-label" style={{ marginBottom: '8px' }}>
                  Trạng thái xử lý
                </span>
                <div
                  role="radiogroup"
                  aria-label="Trạng thái xử lý"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}
                >
                  {[
                    { value: 'PENDING', label: 'Chờ xử lý' },
                    { value: 'IN_PROGRESS', label: 'Đang xử lý' },
                    { value: 'RESOLVED', label: 'Đã giải quyết' },
                  ].map((option) => {
                    const meta = STATUS_META[option.value]
                    const active = editStatus === option.value
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={saving}
                        onClick={() => setEditStatus(option.value)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          padding: '9px 10px',
                          borderRadius: '8px',
                          fontSize: '0.84rem',
                          fontWeight: active ? 700 : 500,
                          background: active ? meta.bg : '#fff',
                          color: active ? meta.color : '#475569',
                          border: active ? `1.5px solid ${meta.color}` : '1px solid #e2e8f0',
                          cursor: saving ? 'not-allowed' : 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '50%',
                            background: active ? meta.color : '#cbd5e1',
                            flexShrink: 0,
                          }}
                        />
                        <span>{option.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="contact-admin-note" className="form-label">
                  Ghi chú xử lý của Quản trị viên
                </label>
                <textarea
                  id="contact-admin-note"
                  rows={4}
                  maxLength={2000}
                  className="form-input"
                  style={{ resize: 'vertical', minHeight: '96px', lineHeight: 1.5, fontFamily: 'inherit' }}
                  placeholder="Ghi lại kết quả liên hệ lại với khách (VD: Đã gọi tư vấn báo giá số lượng lớn, khách chốt đặt tuần sau)..."
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  disabled={saving}
                />
              </div>

              {selectedContact.handledAt && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: '#64748b' }}>
                  <Clock size={13} />
                  <span>
                    Cập nhật gần nhất bởi <strong>{selectedContact.handledByUsername || 'Admin'}</strong> lúc {formatNotificationTime(selectedContact.handledAt)}
                  </span>
                </div>
              )}

              {saveError && (
                <div style={{ padding: '10px 12px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.84rem' }} role="alert">
                  {saveError}
                </div>
              )}
            </div>

            <div className="admin-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                className="btn-admin btn-admin-secondary"
                disabled={saving}
                onClick={() => setSelectedContact(null)}
              >
                Đóng
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                {selectedContact.status !== 'RESOLVED' && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-outline"
                    disabled={saving}
                    onClick={() => handleSave('RESOLVED')}
                  >
                    <CheckCircle2 size={15} />
                    <span>Đánh dấu đã giải quyết</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-admin btn-admin-primary"
                  disabled={saving}
                  onClick={() => handleSave(editStatus)}
                >
                  {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
