import { useState } from 'react'
import { AlertCircle, CheckCircle2, Send } from 'lucide-react'
import { submitContactRequest } from '../../lib/contacts'

// Biểu mẫu gửi yêu cầu liên hệ từ trang khách hàng tới Quản trị viên.
export default function ContactSupportForm({ currentUser, readOnly = false }) {
  const [form, setForm] = useState(() => ({
    fullName: currentUser?.fullName ?? '',
    email: currentUser?.email ?? '',
    phone: currentUser?.phone ?? '',
    message: '',
  }))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(null)

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }))
    if (error) setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (readOnly || submitting) return

    const fullName = form.fullName.trim()
    const phone = form.phone.trim()
    const email = form.email.trim()
    const message = form.message.trim()

    if (!fullName) {
      setError('Vui lòng nhập họ và tên.')
      return
    }
    if (!phone || !/^(0|\+84)\d{8,10}$/.test(phone.replace(/\s+/g, ''))) {
      setError('Vui lòng nhập số điện thoại hợp lệ (VD: 0912345678).')
      return
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Định dạng email không hợp lệ.')
      return
    }
    if (!message) {
      setError('Vui lòng nhập nội dung cần FuniStore hỗ trợ.')
      return
    }

    setSubmitting(true)
    setError('')
    setSubmitted(null)
    try {
      const { contact, error: apiError } = await submitContactRequest({
        fullName,
        email,
        phone,
        message,
      })
      if (apiError || !contact) {
        setError(apiError || 'Không thể gửi yêu cầu liên hệ.')
        return
      }
      setSubmitted(contact)
      setForm((prev) => ({ ...prev, message: '' }))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="contact-support" aria-labelledby="contact-support-title">
      <h2 id="contact-support-title">Gửi yêu cầu liên hệ</h2>
      <p>Để lại thông tin và nhu cầu của bạn, Quản trị viên FuniStore sẽ nhận thông báo và liên hệ hỗ trợ sớm nhất.</p>

      <form className="contact-fields" onSubmit={handleSubmit} noValidate>
        <label>
          <span>Họ và tên <span className="contact-req">*</span></span>
          <input
            name="fullName"
            autoComplete="name"
            placeholder="Nhập họ và tên của bạn"
            maxLength={150}
            value={form.fullName}
            onChange={handleChange('fullName')}
            disabled={readOnly || submitting}
            required
          />
        </label>

        <label>
          <span>Số điện thoại <span className="contact-req">*</span></span>
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            placeholder="VD: 0912345678"
            maxLength={20}
            value={form.phone}
            onChange={handleChange('phone')}
            disabled={readOnly || submitting}
            required
          />
        </label>

        <label>
          <span>Email (không bắt buộc)</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="VD: ban@email.com"
            maxLength={150}
            value={form.email}
            onChange={handleChange('email')}
            disabled={readOnly || submitting}
          />
        </label>

        <label>
          <span>Nội dung cần liên hệ <span className="contact-req">*</span></span>
          <textarea
            name="message"
            rows={4}
            maxLength={2000}
            placeholder="Ví dụ: Tư vấn sản phẩm, đặt số lượng lớn, kiểm tra đơn hàng..."
            value={form.message}
            onChange={handleChange('message')}
            disabled={readOnly || submitting}
            required
          />
        </label>

        {error && (
          <div className="contact-feedback contact-feedback--error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {submitted && (
          <div className="contact-feedback contact-feedback--success" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>
              Cảm ơn anh/chị! FuniStore đã tiếp nhận yêu cầu liên hệ <strong>#{submitted.id}</strong> — bên em sẽ liên hệ với anh/chị qua số <strong>{submitted.phone}</strong> trong thời gian sớm nhất.
            </span>
          </div>
        )}

        <button
          type="submit"
          className="contact-submit-btn"
          disabled={readOnly || submitting}
        >
          <Send size={16} aria-hidden="true" />
          <span>{readOnly ? 'Chế độ chỉ xem (Admin)' : submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu liên hệ'}</span>
        </button>
      </form>
    </section>
  )
}
