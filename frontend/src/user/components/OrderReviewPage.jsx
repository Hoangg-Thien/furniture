import { useEffect, useState, useMemo, useRef } from 'react'
import { productImageUrl } from '../../lib/productImages'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Home,
  MapPin,
  Package,
  Phone,
  ShoppingBag,
  Truck,
  User,
  X,
  Copy,
  Check,
  RotateCcw,
  Clock,
  ShieldCheck,
  Store,
  XCircle,
  FileText,
  AlertCircle,
  ExternalLink,
  Tag,
  Sparkles,
  UserCheck,
  Landmark,
  QrCode,
  Download,
  RefreshCw,
  Ticket,
} from 'lucide-react'
import { createOrder, previewOrder, fetchOrderById, getOrderUrl } from '../../lib/orders'
import CancelOrderDialog from './CancelOrderDialog'
import OrderShippingInfo from './OrderShippingInfo'
import { VIP_TIER_LABELS, validateVoucherApi, fetchActiveVouchers } from '../../lib/vouchers'
import { FREE_SHIP_THRESHOLD, estimateShippingFee, voucherDiscount, suggestedVoucher as findSuggestedVoucher } from '../lib/checkout'
import { CART_TIMEOUT_MS } from '../lib/cart'
import { getAllProvinces, getDistricts, getWards, splitSavedAddress } from '../lib/vietnamLocations'
import VoucherPickerModal, { calculateVoucherDiscount } from './VoucherPickerModal'

// Định dạng tiền theo kiểu hiển thị tiếng Việt.
const formatPrice = (price) => `${new Intl.NumberFormat('vi-VN').format(price)}₫`

export const BANKING_CONFIG = {
  bankId: 'MB',
  bankName: 'MB Bank (Ngân hàng TMCP Quân Đội)',
  accountNo: '0988686868',
  accountName: 'CTY NOI THAT FUNISTORE',
  template: 'compact2',
}

export const PAYMENT_METHODS = [
  {
    id: 'cod',
    label: 'Thanh toán khi nhận hàng (COD)',
    badge: 'Tiền mặt',
    desc: 'Trả tiền mặt trực tiếp cho nhân viên giao hàng sau khi nhận và kiểm tra kiện hàng.',
  },
  {
    id: 'banking',
    label: 'Chuyển khoản ngân hàng (VietQR / Banking)',
    badge: 'Quét mã QR',
    desc: 'Quét mã VietQR bằng app ngân hàng bất kỳ (MB, Vietcombank, Techcombank, MoMo...). Nhanh chóng & an toàn.',
  },
]

const PAYMENT_METHOD = PAYMENT_METHODS[0]

// Hiện các bước giao hàng, xác nhận và kết quả của checkout.
function StepIndicator({ step }) {
  const steps = [
    { id: 1, label: 'Thông tin giao hàng' },
    { id: 2, label: 'Thanh toán' },
    { id: 3, label: 'Xác nhận' },
  ]
  return (
    <div className="order-steps">
      {steps.map((s, i) => (
        <div key={s.id} className="order-step-wrapper">
          <div className={`order-step ${step === s.id ? 'active' : ''} ${step > s.id ? 'done' : ''}`}>
            <span className="order-step-num">
              {step > s.id ? <CheckCircle2 size={14} /> : s.id}
            </span>
            <span className="order-step-label">{s.label}</span>
          </div>
          {i < steps.length - 1 && <ChevronRight size={13} className="order-step-sep" />}
        </div>
      ))}
    </div>
  )
}

// Hiển thị từng dòng hàng và số tiền lấy từ báo giá đang áp dụng.
function OrderSummary({
  cartItems,
  cart,
  subtotal,
  customerTier,
  isCustomer,
  appliedVoucher,
  voucherInput,
  setVoucherInput,
  onApplyVoucher,
  onRemoveVoucher,
  onQuickApply,
  promotionBusy,
  voucherError,
  voucherLoading,
  availableVouchers = [],
  voucherListError,
  voucherChoices,
  quote,
  quoteError,
  onRetryQuote,
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [voucherPopupOpen, setVoucherPopupOpen] = useState(false)
  const voucherDialog = useRef(null)
  useEffect(() => {
    if (!voucherPopupOpen) return
    const dialog = voucherDialog.current
    if (!dialog) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
    }
  }, [voucherPopupOpen])

  const discount = Number(quote?.discountAmount ?? appliedVoucher?.discountAmount ?? 0)
  const productDiscountAmount = Number(quote?.automaticDiscountAmount || 0)
  const voucherDiscountAmount = Number(quote?.voucherDiscountAmount ?? (quote?.voucherId ? Math.max(0, discount - productDiscountAmount) : (appliedVoucher?.discountAmount ?? 0)))
  const rawSubtotal = Number(quote?.subtotal ?? subtotal)
  const subtotalAfterProductDiscount = Math.max(0, rawSubtotal - productDiscountAmount)
  const shippingBase = isCustomer ? rawSubtotal - discount : rawSubtotal
  const voucherBase = rawSubtotal
  const shippingFee = quote ? Number(quote.shippingFee) : estimateShippingFee(rawSubtotal, customerTier)
  const total = quote ? Number(quote.totalAmount) : Math.max(0, subtotalAfterProductDiscount - voucherDiscountAmount + shippingFee)

  // Phân tích và tìm voucher tối ưu nhất
  const optimalAnalysis = useMemo(() => {
    if (!Array.isArray(availableVouchers) || availableVouchers.length === 0 || rawSubtotal <= 0) {
      return { bestEligible: null, nextEligible: null, eligibleCount: 0 }
    }

    const evaluated = availableVouchers.map((v) => {
      const choice = voucherChoices?.[v.id]
      const minAmt = Number(v.minimum_amount || 0)
      const isEligible = choice ? Boolean(choice.quote) : rawSubtotal >= minAmt
      const savings = isEligible
        ? Number(choice?.quote?.voucherDiscountAmount ?? calculateVoucherDiscount(v, rawSubtotal))
        : 0
      const missing = isEligible ? 0 : Math.max(0, minAmt - rawSubtotal)
      return { ...v, isEligible, savings, missing }
    })

    const eligible = evaluated
      .filter((v) => v.isEligible && v.savings > 0)
      .sort((a, b) => b.savings - a.savings)

    const ineligible = evaluated
      .filter((v) => !v.isEligible && v.missing > 0)
      .sort((a, b) => a.missing - b.missing)

    return {
      bestEligible: eligible[0] || null,
      nextEligible: ineligible[0] || null,
      eligibleCount: eligible.length,
    }
  }, [availableVouchers, voucherChoices, rawSubtotal])

  const { bestEligible, nextEligible } = optimalAnalysis

  const isAppliedBest = useMemo(() => {
    if (!appliedVoucher || !bestEligible) return false
    return (
      appliedVoucher.code === bestEligible.code ||
      voucherDiscountAmount >= Number(bestEligible.savings || 0)
    )
  }, [appliedVoucher, bestEligible, voucherDiscountAmount])

  const hasBetterVoucher = useMemo(() => {
    if (!appliedVoucher || !bestEligible || appliedVoucher.code === bestEligible.code) return false
    return Number(bestEligible.savings || 0) > voucherDiscountAmount
  }, [appliedVoucher, bestEligible, voucherDiscountAmount])

  const eligibleVouchers = useMemo(() => {
    if (!voucherChoices) return availableVouchers.filter(v => Number(v.minimum_amount || 0) <= subtotal)
    return availableVouchers.filter(v => voucherChoices[v.id]?.quote)
      .sort((a, b) => voucherChoices[a.id].quote.totalAmount - voucherChoices[b.id].quote.totalAmount)
  }, [availableVouchers, voucherChoices, subtotal])

  const ineligibleVouchers = useMemo(() => {
    if (!voucherChoices) return availableVouchers.filter(v => Number(v.minimum_amount || 0) > subtotal)
    return availableVouchers.filter(v => voucherChoices[v.id]?.error)
  }, [availableVouchers, voucherChoices, subtotal])
  const bestVoucher = eligibleVouchers[0] || bestEligible

  return (
    <aside className="order-summary-panel">
      <p className="eyebrow order-summary-eyebrow">ĐƠN HÀNG CỦA BẠN</p>
      <h3 className="order-summary-title">
        <ShoppingBag size={16} strokeWidth={1.7} />
        {cartItems.length} sản phẩm
      </h3>
      <div className="order-summary-items">
        {cartItems.map((product) => {
          const productOffer = quote?.productOffers?.find(item => String(item.productId) === String(product.id))
          const itemDiscount = quote?.itemDiscounts?.find(item => String(item.productId) === String(product.id))
          return (
          <div className="order-summary-item" key={product.id}>
            <div className="order-item-img-wrap">
              {product.image ? (
                <img
                  src={productImageUrl(product.image)}
                  alt={product.name}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                    if (e.currentTarget.nextElementSibling) {
                      e.currentTarget.nextElementSibling.style.display = 'flex'
                    }
                  }}
                />
              ) : null}
              <div
                className="order-item-fallback-icon"
                style={{ display: product.image ? 'none' : 'flex' }}
              >
                <Package size={16} />
              </div>
              <span className="order-item-qty">{cart[product.id]}</span>
            </div>
            <div className="order-item-detail">
              <span className="order-item-category">{product.category}</span>
              <p className="order-item-name">{product.name}</p>
              {itemDiscount ? <div className="item-offer-prices">
                <del>{formatPrice(itemDiscount.originalAmount)}</del><strong>{formatPrice(itemDiscount.finalAmount)}</strong>
                <span className="item-offer-badge">Đã áp dụng {itemDiscount.label}: −{formatPrice(itemDiscount.discountAmount)}</span>
              </div> : <strong className="order-item-price">{formatPrice(Number(quote?.items.find(item => String(item.productId) === String(product.id))?.unitPrice ?? product.price) * cart[product.id])}</strong>}
            </div>
          </div>
        )})}
      </div>

      {/* Khung Áp Dụng Voucher Khách Hàng (Tầng 2 - Tự động chọn voucher tốt nhất) */}
      <div className="order-summary-voucher-section">
        <div className="voucher-section-title-bar">
          <div className="voucher-section-title">
            <Tag size={14} />
            <span>Mã giảm giá FuniStore</span>
          </div>
          {availableVouchers.length > 0 && (
            <button
              type="button"
              className="voucher-browse-all-btn"
              onClick={() => setPickerOpen(true)}
              title="Xem danh sách tất cả voucher khả dụng"
            >
              <Ticket size={13} />
              <span>Kho voucher ({availableVouchers.length})</span>
            </button>
          )}
        </div>

        <div className="voucher-input-action-row">
          <input
            type="text"
            className="voucher-code-input"
            placeholder="Nhập mã"
            aria-label="Mã giảm giá"
            value={voucherInput}
            onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
            disabled={voucherLoading || promotionBusy}
          />
          {appliedVoucher ? (
            <button
              type="button"
              className="voucher-btn voucher-btn--remove"
              disabled={promotionBusy}
              onClick={onRemoveVoucher}
            >
              Hủy
            </button>
          ) : (
            <button
              type="button"
              className="voucher-btn voucher-btn--apply"
              disabled={voucherLoading || promotionBusy || !voucherInput.trim()}
              onClick={() => onApplyVoucher()}
            >
              {voucherLoading ? 'Kiểm tra...' : 'Áp dụng'}
            </button>
          )}
        </div>

        {voucherError && (
          <div className="voucher-msg-alert error" role="alert">
            <AlertCircle size={13} />
            <span>{voucherError}</span>
          </div>
        )}

        {appliedVoucher && (
          <div className="voucher-msg-alert success" role="status">
            <CheckCircle2 size={13} />
            <div className="voucher-success-content">
              <span>
                {appliedVoucher.isAutoApplied ? 'Đã tự động chọn ưu đãi tốt nhất: ' : 'Đã áp dụng mã: '}
                <strong>{appliedVoucher.code}</strong> (giảm {formatPrice(voucherDiscountAmount)} cho đơn hàng).
              </span>
              <button type="button" className="voucher-remove-link" disabled={promotionBusy} onClick={onRemoveVoucher} title="Bỏ chọn mã này">
                Bỏ chọn
              </button>
            </div>
          </div>
        )}

        {/* Thông báo nếu đã dùng mã tốt nhất */}
        {appliedVoucher && isAppliedBest && (
          <div className="voucher-best-confirmed">
            <Sparkles size={12} className="sparkle-gold" />
            <span>Bạn đang dùng voucher tiết kiệm nhiều nhất cho đơn này!</span>
          </div>
        )}

        {/* Gợi ý nâng cấp nếu đang dùng mã thấp hơn */}
        {appliedVoucher && hasBetterVoucher && bestEligible && (
          <div className="voucher-upgrade-card">
            <div className="upgrade-content">
              <Sparkles size={13} className="sparkle-gold" />
              <span>
                Mã <strong>{bestEligible.code}</strong> giảm nhiều hơn! Tiết kiệm thêm{' '}
                <strong className="text-emerald">
                  +{formatPrice(Math.max(0, Number(bestEligible.savings || 0) - voucherDiscountAmount))}
                </strong>
              </span>
            </div>
            <button
              type="button"
              className="voucher-upgrade-btn"
              onClick={() => onQuickApply(bestEligible.code)}
            >
              Đổi mã
            </button>
          </div>
        )}

        {/* Đề xuất voucher tối ưu nhất khi chưa nhập mã */}
        {!appliedVoucher && bestEligible && (
          <div className="voucher-optimal-card">
            <div className="optimal-header">
              <span className="optimal-badge">
                <Sparkles size={11} /> ƯU ĐÃI TỐT NHẤT CHO BẠN
              </span>
              <button
                type="button"
                className="optimal-see-all-link"
                onClick={() => setPickerOpen(true)}
              >
                Xem tất cả ({availableVouchers.length})
              </button>
            </div>
            <div className="optimal-body">
              <div className="optimal-ticket-preview">
                <div className="optimal-code-badge">{bestEligible.code}</div>
                <div className="optimal-desc">
                  <span className="optimal-saving-text">
                    Tiết kiệm <strong>-{formatPrice(bestEligible.savings)}</strong>
                  </span>
                  <span className="optimal-condition">
                    {bestEligible.program_name || `Đơn từ ${formatPrice(bestEligible.minimum_amount)}`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="optimal-apply-btn"
                onClick={() => onQuickApply(bestEligible.code)}
              >
                Dùng ngay
              </button>
            </div>
          </div>
        )}

        {!appliedVoucher && !bestEligible && nextEligible && (
          <div className="voucher-suggest-box">
            <div className="suggest-info">
              <AlertCircle size={13} className="suggest-sparkle" />
              <span>
                Gợi ý mã <strong>{nextEligible.code}</strong>: Mua thêm{' '}
                <strong className="text-emerald">{formatPrice(nextEligible.missing)}</strong> để được giảm{' '}
                {nextEligible.discount_percent
                  ? `${nextEligible.discount_percent}%${nextEligible.maximum_discount ? ` (Tối đa ${formatPrice(nextEligible.maximum_discount)})` : ''}`
                  : formatPrice(nextEligible.maximum_discount)}
              </span>
            </div>
            <button
              type="button"
              className="suggest-apply-btn-outline"
              onClick={() => setPickerOpen(true)}
            >
              Xem kho
            </button>
          </div>
        )}

        {!appliedVoucher && (
          <p className="voucher-selection-hint">Chưa áp dụng mã giảm giá. Nhấn “Áp dụng” hoặc “Dùng ngay” để chọn mã.</p>
        )}
      </div>

      <VoucherPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        vouchers={availableVouchers}
        subtotal={subtotal}
        appliedVoucher={appliedVoucher}
        onApplyVoucher={(code) => {
          onQuickApply(code)
          setPickerOpen(false)
        }}
      />

      <button type="button" className="checkout-voucher-trigger" aria-haspopup="dialog" onClick={() => setVoucherPopupOpen(true)}>
        <Tag size={18} /><span>{appliedVoucher ? 'Đổi mã / Xem tất cả voucher' : 'Xem tất cả voucher'} ({availableVouchers.length})</span><ChevronRight size={18} />
      </button>
      <dialog ref={voucherDialog} className="checkout-voucher-dialog checkout-voucher-list" aria-labelledby="checkout-voucher-title"
        onClose={() => setVoucherPopupOpen(false)} onClick={event => { if (event.target === event.currentTarget) voucherDialog.current.close() }}>
        <div className="checkout-voucher-dialog-content">
        <header className="checkout-voucher-dialog-header">
          <div><p className="eyebrow">ƯU ĐÃI DÀNH CHO BẠN</p><h2 id="checkout-voucher-title">Chọn voucher</h2></div>
          <button type="button" className="checkout-voucher-close" aria-label="Đóng chọn voucher" onClick={() => voucherDialog.current.close()}><X size={22} /></button>
        </header>
        <p className="checkout-voucher-intro">Chọn một mã để giảm thêm trên giá sản phẩm đã ưu đãi. Mã tốt nhất được chọn tự động.</p>
        {voucherPopupOpen && voucherError && <p role="alert" className="voucher-msg-alert error">{voucherError}</p>}
        {voucherLoading && <p role="status">Đang kiểm tra ưu đãi phù hợp...</p>}
        {voucherListError ? (
          <p role="alert">{voucherListError} Bạn vẫn có thể nhập mã để kiểm tra.</p>
        ) : !availableVouchers.length ? (
          <p>Chưa có voucher đang hoạt động.</p>
        ) : (
          <div className="checkout-voucher-options">
            {eligibleVouchers.length > 0 && (
              <div className="checkout-voucher-group">
                <span className="checkout-voucher-group-title">Mã đủ điều kiện ({eligibleVouchers.length})</span>
                {eligibleVouchers.map(voucher => {
                  const selected = appliedVoucher?.id === voucher.id
                  const isBest = bestVoucher?.id === voucher.id
                  return (
                    <div className={`checkout-voucher-option ${selected ? 'selected' : ''}`} key={voucher.id}>
                      <div className="voucher-option-info">
                        <div className="voucher-code-line">
                          <strong>{voucher.code}</strong>
                          {isBest && <span className="voucher-best-badge">Ưu đãi tốt nhất</span>}
                        </div>
                        <p>Giảm <strong>{formatPrice(voucherChoices[voucher.id]?.quote?.voucherDiscountAmount || 0)}</strong> cho đơn này</p>
                        <p>Đơn từ {formatPrice(Number(voucher.minimum_amount || 0))}</p>
                      </div>
                      <button
                        type="button"
                        className="suggest-apply-btn"
                        disabled={selected || voucherLoading || promotionBusy || !quote || !!quoteError}
                        aria-label={selected ? `Đang dùng ${voucher.code}` : `Chọn voucher ${voucher.code}`}
                        onClick={async () => { if (await onQuickApply(voucher)) voucherDialog.current.close() }}
                      >
                        {selected ? 'Đang dùng' : 'Chọn mã'}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            {ineligibleVouchers.length > 0 && (
              <div className="checkout-voucher-group ineligible-group">
                <span className="checkout-voucher-group-title">Chưa đủ điều kiện ({ineligibleVouchers.length})</span>
                {ineligibleVouchers.map(voucher => {
                  const missing = Math.max(0, Number(voucher.minimum_amount || 0) - voucherBase)
                  const type = voucher.voucher_type || 'ORDER'
                  return (
                    <div className="checkout-voucher-option disabled" key={voucher.id}>
                      <div className="voucher-option-info">
                        <strong>{voucher.code}</strong>
                        <p>Giảm {voucher.discount_percent}%{Number(voucher.maximum_discount) > 0 ? `, tối đa ${formatPrice(voucher.maximum_discount)}` : ''}</p>
                        <p className="voucher-reason-note">
                          {voucherChoices[voucher.id]?.error || (missing > 0
                            ? `Đơn từ ${formatPrice(Number(voucher.minimum_amount || 0))} · Mua thêm ${formatPrice(missing)} để áp dụng`
                            : type === 'VIP'
                            ? `Chỉ áp dụng cho hạng ${VIP_TIER_LABELS[voucher.customer_tier] || ''}`
                            : 'Giỏ hàng không có sản phẩm áp dụng')}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="suggest-apply-btn"
                        disabled
                        aria-label={`Chọn voucher ${voucher.code}`}
                      >
                        Chưa đủ điều kiện
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
        <footer className="checkout-voucher-dialog-footer"><button type="button" onClick={() => voucherDialog.current.close()}>Xong</button></footer>
        </div>
      </dialog>

      <div className="order-summary-totals">
        {!quote && !quoteError && <p role="status">Đang tính ưu đãi và tổng thanh toán...</p>}
        {quoteError && <p role="alert">{quoteError} <button type="button" onClick={onRetryQuote}>Thử lại</button></p>}
        <div className="order-total-row">
          <span>Tạm tính (đã bao gồm ưu đãi sản phẩm)</span>
          <span>{formatPrice(subtotalAfterProductDiscount)}</span>
        </div>
        {productDiscountAmount > 0 && (
          <div className="order-total-row order-discount-row order-product-discount">
            <span>Ưu đãi sản phẩm (Tầng 1)</span>
            <span className="order-discount-text">−{formatPrice(productDiscountAmount)}</span>
          </div>
        )}
        {appliedVoucher && quote?.voucherId === appliedVoucher.id && voucherDiscountAmount > 0 && (
          <div className="order-total-row order-discount-row order-voucher-discount">
            <span>
              <span>Voucher {quote.voucherCode}</span>
              <small className="suggest-program-name">
                {appliedVoucher.isAutoApplied ? 'Đã tự động chọn ưu đãi tốt nhất' : `Giảm ${appliedVoucher.discountPercent}% cho đơn hàng`}
              </small>
            </span>
            <span className="order-discount-text">−{formatPrice(voucherDiscountAmount)}</span>
          </div>
        )}
        <div className="order-total-row">
          <span>Phí giao hàng</span>
          <span>
            {shippingFee === 0 ? (
              <span className="order-free-ship">Miễn phí</span>
            ) : (
              formatPrice(shippingFee)
            )}
          </span>
        </div>
        {shippingFee > 0 && shippingBase < FREE_SHIP_THRESHOLD && (
          <p className="order-freeship-hint">
            Còn thiếu {formatPrice(FREE_SHIP_THRESHOLD - shippingBase)} tiền hàng{isCustomer && ' sau ưu đãi'} để được miễn phí giao hàng
          </p>
        )}
        <div className="order-total-row order-grand-total">
          <span>Tổng cộng</span>
          <strong>{formatPrice(total)}</strong>
        </div>
      </div>
      <div className="order-trust-badges">
        <div className="order-trust-item">
          <Truck size={14} strokeWidth={1.6} />
          <span>Giao hàng toàn quốc</span>
        </div>
        <div className="order-trust-item">
          <Package size={14} strokeWidth={1.6} />
          <span>Đổi trả trong 7 ngày</span>
        </div>
      </div>
    </aside>
  )
}

// Điều phối thông tin nhận, báo giá, đặt COD và theo dõi kết quả.
export default function OrderReviewPage({
  cartItems,
  cart,
  cartExpiresAt,
  subtotal,
  currentUser,
  catalogProducts = [],
  onClose,
  onOrderSuccess,
  initialOrder = null,
  onReorder = null,
  onOpenMyOrders = null,
}) {
  const shippingFee = estimateShippingFee(subtotal, currentUser?.customerTier)
  const total = subtotal + shippingFee

  const [step, setStep] = useState(initialOrder ? 3 : 1)
  const [orderSnapshot, setOrderSnapshot] = useState(initialOrder)
  const [liveStatus, setLiveStatus] = useState(initialOrder?.status || 'PENDING')
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false)
  const statusRequest = useRef(null)

  // Đồng bộ khi initialOrder thay đổi từ component cha (App.jsx fetch live order)
  useEffect(() => {
    if (initialOrder) {
      setOrderSnapshot(initialOrder)
      setStep(3)
      if (initialOrder.status) setLiveStatus(initialOrder.status)
    }
  }, [initialOrder])

  // Cập nhật liveStatus khi orderSnapshot thay đổi
  useEffect(() => {
    if (orderSnapshot?.status) {
      setLiveStatus(orderSnapshot.status)
    }
  }, [orderSnapshot?.status])

  // Hàm tự động gọi backend lấy trạng thái duyệt đơn mới nhất
  const handleRefreshStatus = async () => {
    const orderKey = orderSnapshot?.orderNumber || orderSnapshot?.id || initialOrder?.orderNumber || initialOrder?.id
    if (!orderKey || statusRequest.current) return
    const controller = new AbortController()
    statusRequest.current = controller
    setIsRefreshingStatus(true)
    try {
      const { order, error } = await fetchOrderById(orderKey, orderSnapshot?.guestToken || initialOrder?.guestToken, controller.signal)
      if (!controller.signal.aborted && order && !error && order.status) {
        setLiveStatus(order.status)
        setOrderSnapshot((prev) => ({
          ...(prev || {}),
          status: order.status,
          approved_at: order.approved_at,
          shippingInfo: { ...prev?.shippingInfo, address: order.address ?? prev?.shippingInfo?.address },
          total_amount: order.total_amount ?? prev?.total_amount,
        }))
      }
    } catch (e) {
      console.warn('Lỗi làm mới trạng thái đơn hàng:', e)
    } finally {
      if (statusRequest.current === controller) statusRequest.current = null
      if (!controller.signal.aborted) setIsRefreshingStatus(false)
    }
  }

  // Tự động kiểm tra và cập nhật trạng thái liên tục theo thời gian thực (Polling mỗi 3.5s)
  useEffect(() => {
    if (step !== 3 || ['COMPLETED', 'CANCELLED'].includes(liveStatus)) return
    const orderKey = orderSnapshot?.orderNumber || orderSnapshot?.id || initialOrder?.orderNumber || initialOrder?.id
    if (!orderKey) return

    // Kiểm tra ngay lập tức
    if (!document.hidden) handleRefreshStatus()

    // Cập nhật liên tục mỗi 3.5 giây để nhận ngay trạng thái Duyệt từ Admin mà không cần tải lại trang
    const interval = setInterval(() => {
      if (!document.hidden) handleRefreshStatus()
    }, 3500)

    return () => {
      clearInterval(interval)
      statusRequest.current?.abort()
      statusRequest.current = null
    }
  }, [step, liveStatus, orderSnapshot?.orderNumber, orderSnapshot?.id, initialOrder?.orderNumber, initialOrder?.id])

  const [orderNumber] = useState(
    () =>
      initialOrder?.orderNumber ||
      `FUNI-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`
  )

  const [useDefaultAccountInfo, setUseDefaultAccountInfo] = useState(() => {
    return Boolean(currentUser && (currentUser.fullName || currentUser.phone || currentUser.address))
  })

  const [form, setForm] = useState(() => {
    const savedAddress = splitSavedAddress(currentUser?.address)
    return {
      fullName: initialOrder?.shippingInfo?.fullName || currentUser?.fullName || currentUser?.username || '',
      phone: initialOrder?.shippingInfo?.phone || currentUser?.phone || '',
      address: initialOrder?.shippingInfo?.address || savedAddress.address,
      ward: initialOrder?.shippingInfo?.ward || savedAddress.ward,
      district: initialOrder?.shippingInfo?.district || savedAddress.district,
      city: initialOrder?.shippingInfo?.city || savedAddress.city,
    }
  })

  const provinces = useMemo(() => getAllProvinces(), [])
  const districts = useMemo(() => getDistricts(form.city), [form.city])
  const wards = useMemo(() => getWards(form.city, form.district), [form.city, form.district])

  // Đặt lại cấp địa chỉ thấp hơn khi đổi tỉnh hoặc thành phố.
  function handleCitySelect(e) {
    const selectedCity = e.target.value
    setForm((prev) => ({
      ...prev,
      city: selectedCity,
      district: '',
      ward: '',
    }))
    if (errors.city) setErrors((prev) => ({ ...prev, city: '' }))
  }

  // Đặt lại phường hoặc xã khi đổi quận hoặc huyện.
  function handleDistrictSelect(e) {
    const selectedDistrict = e.target.value
    setForm((prev) => ({
      ...prev,
      district: selectedDistrict,
      ward: '',
    }))
    if (errors.district) setErrors((prev) => ({ ...prev, district: '' }))
  }

  // Cập nhật phường hoặc xã cho địa chỉ nhận hàng.
  function handleWardSelect(e) {
    const selectedWard = e.target.value
    setForm((prev) => ({
      ...prev,
      ward: selectedWard,
    }))
  }

  // Điền lại thông tin giao hàng từ hồ sơ khi khách chọn dùng mặc định.
  function handleToggleDefaultInfo(checked) {
    setUseDefaultAccountInfo(checked)
    if (checked && currentUser) {
      const savedAddress = splitSavedAddress(currentUser.address)
      setForm((prev) => ({
        ...prev,
        fullName: currentUser.fullName || currentUser.username || prev.fullName,
        phone: currentUser.phone || prev.phone,
        ...savedAddress,
      }))
    }
  }
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // State hỗ trợ Shopee tracking & actions
  const [copied, setCopied] = useState(false)
  const [pendingCancelOrder, setPendingCancelOrder] = useState(null)
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState('')
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(() => initialOrder?.paymentMethod?.id || 'cod')
  const [copiedField, setCopiedField] = useState(null)
  const [hasTransferred, setHasTransferred] = useState(false)

  function handleCopyText(text, fieldName) {
    if (!text) return
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(String(text))
      }
    } catch (err) {
      console.warn('Clipboard write error:', err)
    }
    setCopiedField(fieldName)
    window.clearTimeout(window.__copyTimer)
    window.__copyTimer = window.setTimeout(() => setCopiedField(null), 2000)
  }

  // State quản lý Voucher áp dụng cho đơn hàng
  const [appliedVoucher, setAppliedVoucher] = useState(null)
  const [userDismissedVoucher, setUserDismissedVoucher] = useState(false)
  const [preferProductDiscounts, setPreferProductDiscounts] = useState(true)
  const [promotionNotice, setPromotionNotice] = useState('')
  const voucherVersion = useRef(0)
  const [quoteState, setQuoteState] = useState({})
  const [quoteAttempt, setQuoteAttempt] = useState(0)
  const quoteKey = JSON.stringify({
    customerId: currentUser?.customerId ?? null,
    items: cartItems.map(p => ({ productId: Number(p.id), quantity: cart[p.id], unitPrice: p.price })),
    voucherId: appliedVoucher?.id ?? null,
    preferProductDiscounts,
  })
  const quote = quoteState.key === quoteKey ? quoteState.quote : null
  const quoteError = quoteState.key === quoteKey ? quoteState.error : ''
  const showingOrder = step === 3

  useEffect(() => {
    if (showingOrder) return
    const controller = new AbortController()
    const { items, voucherId, preferProductDiscounts: productOnly } = JSON.parse(quoteKey)
    setQuoteState({ key: quoteKey })
    // Báo giá từ backend được dùng để hiển thị tiền và xác nhận ở lần gửi đơn chính thức.
    previewOrder(items, voucherId, controller.signal, productOnly).then(result => {
      if (!controller.signal.aborted) setQuoteState({ key: quoteKey, quote: result })
    }).catch(error => {
      if (!controller.signal.aborted) setQuoteState({ key: quoteKey, error: error.message || 'Không thể tính tổng đơn hàng.' })
    })
    return () => controller.abort()
  }, [quoteKey, quoteAttempt, showingOrder])
  const [voucherInput, setVoucherInput] = useState('')
  const [voucherError, setVoucherError] = useState('')
  const [voucherLoading, setVoucherLoading] = useState(false)
  const [availableVouchers, setAvailableVouchers] = useState([])
  const [voucherListError, setVoucherListError] = useState('')
  const [loadingVoucherList, setLoadingVoucherList] = useState(true)
  const [voucherChoices, setVoucherChoices] = useState({})
  const [checkingVouchers, setCheckingVouchers] = useState(false)
  const voucherItemsKey = JSON.stringify(JSON.parse(quoteKey).items)
  const manualVoucherSelected = !!appliedVoucher && !appliedVoucher.isAutoApplied

  useEffect(() => {
    if (showingOrder) return
    const controller = new AbortController()
    setVoucherChoices({})
    setCheckingVouchers(true)
    const options = currentUser?.customerId && availableVouchers.length ? [null, ...availableVouchers] : availableVouchers
    Promise.all(options.map(async voucher => {
      const id = voucher?.id ?? 'productPrice'
      try {
        const quote = await previewOrder(JSON.parse(voucherItemsKey), voucher?.id ?? null, controller.signal, true)
        return [id, { quote }]
      } catch (error) {
        return [id, { error: error.message }]
      }
    })).then(entries => {
      if (!controller.signal.aborted) {
        setVoucherChoices(Object.fromEntries(entries))
        setCheckingVouchers(false)
      }
    })
    return () => controller.abort()
  }, [voucherItemsKey, availableVouchers, currentUser?.customerId, showingOrder, quoteAttempt])

  useEffect(() => {
    if (checkingVouchers || userDismissedVoucher || manualVoucherSelected || showingOrder) return
    const productPrice = voucherChoices.productPrice?.quote?.totalAmount
    const best = availableVouchers.reduce((best, voucher) => {
      const choice = voucherChoices[voucher.id]?.quote
      if (!choice?.voucherDiscountAmount) return best
      const bestTotal = voucherChoices[best?.id]?.quote?.totalAmount ?? productPrice ?? Infinity
      return choice.totalAmount < bestTotal ? voucher : best
    }, null)
    if (best?.id === appliedVoucher?.id) return
    setAppliedVoucher(best ? { id: best.id, code: best.code, discountPercent: best.discount_percent, isAutoApplied: true } : null)
    setVoucherInput(best?.code || '')
  }, [voucherChoices, checkingVouchers, availableVouchers, userDismissedVoucher, manualVoucherSelected, showingOrder, appliedVoucher?.id])

  // Tải danh sách voucher đang hoạt động từ backend
  useEffect(() => {
    let isMounted = true
    // Lấy các voucher khả dụng để khách chọn trước khi xác nhận.
    async function loadVouchers() {
      try {
        const res = await fetchActiveVouchers()
        const list = res?.vouchers || (Array.isArray(res) ? res : [])
        if (isMounted) {
          setAvailableVouchers(list)
          setVoucherListError(res?.error || '')
        }
      } catch (err) {
        console.error('Failed to load active vouchers', err)
        if (isMounted) setVoucherListError('Không thể tải danh sách voucher.')
      } finally {
        if (isMounted) setLoadingVoucherList(false)
      }
    }
    loadVouchers()
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    voucherVersion.current++
    setVoucherLoading(false)
    return () => { voucherVersion.current++ }
  }, [cart])

  // Xử lý áp dụng voucher
  async function handleApplyVoucher(codeToApply) {
    const code = (typeof codeToApply === 'string' ? codeToApply : voucherInput).trim().toUpperCase()
    if (!code) {
      setVoucherError('Vui lòng nhập mã voucher')
      return
    }
    setPromotionNotice('')
    const version = ++voucherVersion.current
    setVoucherLoading(true)
    setVoucherError('')
    try {
      const res = await validateVoucherApi({ code, subtotal: quote?.subtotal ?? subtotal, items: JSON.parse(quoteKey).items })
      if (version !== voucherVersion.current) return
      if (!res.valid) {
        setVoucherError(res.error || 'Mã giảm giá không hợp lệ')
      } else {
        await previewOrder(JSON.parse(quoteKey).items, res.voucherId, undefined, true)
        if (version !== voucherVersion.current) return false
        setPreferProductDiscounts(true)
        setUserDismissedVoucher(false)
        setPromotionNotice('')
        setAppliedVoucher({
          id: res.voucherId,
          code: res.code || code,
          discountAmount: res.discountAmount,
          discountPercent: res.discountPercent,
          isAutoApplied: false,
        })
        setVoucherInput(res.code || code)
        setVoucherError('')
        return true
      }
    } catch (err) {
      if (version === voucherVersion.current) setVoucherError(err.message || 'Lỗi kiểm tra voucher, vui lòng thử lại.')
    } finally {
      if (version === voucherVersion.current) setVoucherLoading(false)
    }
  }

  // Xử lý gỡ voucher
  function handleUseProductDiscount() {
    setUserDismissedVoucher(true)
    voucherVersion.current++
    setVoucherLoading(false)
    setAppliedVoucher(null)
    setPreferProductDiscounts(true)
    setVoucherInput('')
    setVoucherError('')
    setPromotionNotice('product')
  }

  // Gỡ voucher đang dùng và yêu cầu tính lại tiền.
  function handleRemoveVoucher() {
    setUserDismissedVoucher(true)
    setPreferProductDiscounts(true)
    setPromotionNotice('')
    voucherVersion.current++
    setVoucherLoading(false)
    setAppliedVoucher(null)
    setVoucherInput('')
    setVoucherError('')
  }

  // Áp dụng nhanh từ gợi ý (hỗ trợ cả mã string lẫn object voucher)
  function handleQuickApply(voucher) {
    if (!voucher) return
    const code = typeof voucher === 'string' ? voucher : voucher.code
    if (!code) return
    return handleApplyVoucher(code)
  }

  // Đóng màn checkout và cập nhật trạng thái thông qua component cha.
  function handleClose() {
    if (window.location.pathname.includes('/order-success')) {
      window.history.pushState({}, '', window.location.origin + '/')
    }
    onClose?.()
  }

  // Sao chép thông tin được chọn để khách có thể lưu hoặc chia sẻ.
  function handleCopyCode(code) {
    if (!code) return
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2200)
      }).catch(() => {
        alert(`Không sao chép được tự động. Mã đơn hàng của bạn: ${code}`)
      })
    } else {
      alert(`Mã đơn hàng của bạn: ${code}`)
    }
  }

  // Đổi trạng thái đơn đang hiển thị sau khi API hủy thành công.
  function handleOrderCancelled() {
    setPendingCancelOrder(null)
    setCancelSuccessMsg('Đã hủy đơn hàng thành công theo yêu cầu của bạn.')
    setOrderSnapshot((prev) => ({ ...prev, status: 'CANCELLED' }))
    setLiveStatus('CANCELLED')
  }

  // Chuyển các dòng đơn cũ về luồng mua lại của App.
  function handleReorderClick(itemsToReorder) {
    if (onReorder) {
      onReorder(itemsToReorder)
    }
    handleClose()
  }

  useEffect(() => {
    // Đóng kết quả đơn nếu khách đã quay về đường dẫn khác.
    function handlePopState() {
      if (!window.location.pathname.includes('/order-success') && step === 3) {
        onClose?.()
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [step, onClose])

  // Cập nhật trường nhận hàng và xóa lỗi cũ của trường đang nhập.
  function handleFormChange(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
  }

  // Kiểm tra họ tên, điện thoại và các cấp địa chỉ trước khi gửi đơn.
  function validateShipping() {
    const newErrors = {}
    if (!form.fullName.trim()) newErrors.fullName = 'Vui lòng nhập họ và tên'
    if (!form.phone.trim()) newErrors.phone = 'Vui lòng nhập số điện thoại'
    else if (!/^(0|\+84)\d{8,10}$/.test(form.phone.trim().replace(/\s+/g, '')))
      newErrors.phone = 'Số điện thoại không hợp lệ'
    if (!form.city.trim()) newErrors.city = 'Vui lòng chọn tỉnh/thành phố'
    if (!form.district.trim()) newErrors.district = 'Vui lòng chọn quận/huyện'
    if (!form.address.trim()) newErrors.address = 'Vui lòng nhập địa chỉ'
    return newErrors
  }

  // Chỉ chuyển bước khi thông tin cần thiết ở bước hiện tại hợp lệ.
  function handleNextStep() {
    if (step === 1) {
      const errs = validateShipping()
      if (Object.keys(errs).length > 0) {
        setErrors(errs)
        return
      }
    }
    setStep((s) => s + 1)
  }

  const checkoutAttempt = useRef(null)
  const submittingRef = useRef(false)
  const [unconfirmedOrder, setUnconfirmedOrder] = useState(null)

  // Gửi giỏ và báo giá đã xác nhận với checkoutKey để có thể thử lại an toàn.
  async function handlePlaceOrder() {
    if (submittingRef.current || submitting) return
    let attempt = unconfirmedOrder
    if (!attempt) {
      if (loadingVoucherList || checkingVouchers || voucherLoading) return
      if (!quote) {
        setSubmitError(quoteError || 'Vui lòng chờ tính tổng thanh toán.')
        return
      }
      if (Date.now() >= cartExpiresAt) {
        setSubmitError(`Giỏ hàng đã hết hạn sau ${CART_TIMEOUT_MS / 60000} phút không cập nhật. Vui lòng chọn lại sản phẩm.`)
        return
      }
      if (cartItems.length === 0) {
        setSubmitError('Vui lòng thêm sản phẩm vào giỏ trước khi đặt hàng.')
        return
      }
      const shippingErrors = validateShipping()
      if (Object.keys(shippingErrors).length > 0) {
        setErrors(shippingErrors)
        setStep(1)
        return
      }

      // Dùng lại khóa của cùng giỏ khi chưa xác định được kết quả lần gửi trước.
      const scope = `${currentUser?.customerId ?? 'guest'}:${cartExpiresAt}`
      let key = checkoutAttempt.current?.scope === scope ? checkoutAttempt.current.key : null
      if (!key) {
        try {
          const saved = JSON.parse(sessionStorage.getItem('furniture_checkout_attempt'))
          if (saved?.scope === scope) key = saved.key
        } catch { /* Keep checkout available when storage is blocked. */ }
      }
      if (!key) key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
      checkoutAttempt.current = { scope, key }
      try { sessionStorage.setItem('furniture_checkout_attempt', JSON.stringify(checkoutAttempt.current)) } catch { /* Keep the in-memory key. */ }

      attempt = {
        products: cartItems,
        payload: {
          customerId: currentUser?.customerId || null,
          userId: currentUser?.userId || null,
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          ward: form.ward.trim(),
          district: form.district.trim(),
          city: form.city.trim(),
          totalAmount: Number(quote.totalAmount),
          checkoutKey: key,
          voucherId: appliedVoucher?.id || null,
          preferProductDiscounts,
          discountAmount: Number(quote.discountAmount),
          paymentMethod: selectedPaymentMethod === 'banking' ? 'BANK_TRANSFER' : 'COD',
          items: cartItems.map(product => ({
            productId: Number(product.id),
            quantity: cart[product.id],
            unitPrice: product.price,
          })),
        },
      }
    }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError('')

    const { payload } = attempt
    const { order: backendOrder, error: apiError, status } = await createOrder(payload)

    submittingRef.current = false
    setSubmitting(false)

    if (apiError) {
      // | status >= 500|Lỗi kết nối hoặc máy chủ có thể xảy ra sau khi đơn đã lưu, nên giữ lần gửi để thử lại.
      const unconfirmed = !status || status >= 500
      setUnconfirmedOrder(unconfirmed ? attempt : null)
      if (status === 409) {
        setQuoteState({})
        setQuoteAttempt(value => value + 1)
      }
      setSubmitError(unconfirmed ? 'Chưa xác nhận được kết quả đặt hàng. Bấm Kiểm tra lại đơn để tiếp tục lần đặt này.' : apiError)
      return
    }
    setUnconfirmedOrder(null)
    checkoutAttempt.current = null
    try { sessionStorage.removeItem('furniture_checkout_attempt') } catch { /* The cart is cleared after success. */ }

    const assignedOrderNumber = backendOrder?.orderCode || orderNumber

    // Dùng tiền và số lượng backend trả về để hiển thị đơn đã chốt.
    const currentOrderSnapshot = {
      customerId: payload.customerId,
      userId: payload.userId,
      guestToken: backendOrder.guestToken,
      orderNumber: assignedOrderNumber,
      orderId: backendOrder?.orderId || null,
      id: backendOrder?.orderId || null,
      items: attempt.products.map((p) => {
        const saved = backendOrder.items.find((item) => String(item.productId) === String(p.id))
        const price = Number(saved.unitPrice)
        return {
          id: p.id,
          name: p.name,
          category: p.category,
          price,
          image: p.image,
          quantity: saved.quantity,
          lineTotal: price * saved.quantity,
        }
      }),
      subtotal: Number(backendOrder.subtotal),
      discountAmount: Number(backendOrder.discountAmount),
      discountLabel: backendOrder.discountLabel,
      appliedVoucher: backendOrder.voucherId ? {
        id: backendOrder.voucherId,
        code: backendOrder.voucherCode,
        discountAmount: Number(backendOrder.discountAmount),
      } : null,
      shippingFee: Number(backendOrder.shippingFee),
      total: Number(backendOrder.totalAmount),
      status: 'PENDING',
      shippingInfo: {
        fullName: payload.fullName,
        phone: payload.phone,
        address: payload.address,
        ward: payload.ward,
        district: payload.district,
        city: payload.city,
      },
      paymentMethod: chosenPaymentMethodObj,
      orderDate: new Date().toISOString(),
    }

    setOrderSnapshot(currentOrderSnapshot)
    setStep(3)

    // Keep the guest access token out of navigation history.
    const orderUrl = getOrderUrl({ orderNumber: assignedOrderNumber })
    window.history.pushState({ orderId: assignedOrderNumber }, '', orderUrl)

    onOrderSuccess?.(currentOrderSnapshot)
  }

  // TRANG CẢM ƠN BẠN ĐÃ MUA HÀNG & THÔNG TIN ĐƠN HÀNG (BƯỚC 3)
  if (step === 3) {
    const PRODUCT_IMAGES = {
      1: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=600&q=80',
      2: 'https://images.unsplash.com/photo-1493663284031-b7e3aefcae8e?auto=format&fit=crop&w=600&q=80',
      3: 'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=600&q=80',
      4: 'https://images.unsplash.com/photo-1577140917170-285929fb55b7?auto=format&fit=crop&w=600&q=80',
      5: 'https://images.unsplash.com/photo-1615066390971-03e4e1c36ddf?auto=format&fit=crop&w=600&q=80',
      6: 'https://images.unsplash.com/photo-1592078615290-033ee584e267?auto=format&fit=crop&w=600&q=80',
      7: 'https://images.unsplash.com/photo-1503602642458-232111445657?auto=format&fit=crop&w=600&q=80',
      8: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80',
      9: 'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=600&q=80',
      10: 'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80',
      11: 'https://images.unsplash.com/photo-1549488344-cbb6c34cf08b?auto=format&fit=crop&w=600&q=80',
      12: 'https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=600&q=80',
      13: 'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80',
      14: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=600&q=80',
      15: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=80',
      16: 'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=600&q=80',
      17: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=600&q=80',
      18: 'https://images.unsplash.com/photo-1600121848594-d8644e57abab?auto=format&fit=crop&w=600&q=80',
      19: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=600&q=80',
      20: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=600&q=80',
    }

    // Tìm ảnh sản phẩm theo dữ liệu đơn, danh mục hoặc ảnh dự phòng.
    const resolveProductImg = (it) => {
      if (!it) return ''

      // 1. Ưu tiên lấy trực tiếp URL từ database hoặc cart (hỗ trợ cả link /images/... lẫn link http)
      const directUrl = it.image_url || it.imageUrl || it.image
      if (directUrl && typeof directUrl === 'string' && directUrl.trim()) {
        const trimmed = directUrl.trim()
        if (
          trimmed.startsWith('http://') ||
          trimmed.startsWith('https://') ||
          trimmed.startsWith('/') ||
          trimmed.startsWith('data:')
        ) {
          return productImageUrl(trimmed)
        }
      }

      // 2. Tra cứu từ danh mục sản phẩm của giao diện chính (catalog)
      const pId = it.id || it.product_id || it.productId
      if (pId && Array.isArray(catalogProducts)) {
        const found = catalogProducts.find((p) => String(p.id) === String(pId))
        if (found?.image) return found.image
      }

      // 3. Tra cứu theo tên trong catalog
      const nameStr = (it.name || it.product_name || '').trim().toLowerCase()
      if (nameStr && Array.isArray(catalogProducts)) {
        const foundByName = catalogProducts.find(
          (p) => (p.name || '').trim().toLowerCase() === nameStr
        )
        if (foundByName?.image) return foundByName.image
      }

      // 4. Nhận diện fallback cho ghế Luna (/images/ghe_an_go_soi.jpg trong DB)
      if (nameStr.includes('luna')) {
        return '/images/ghe_an_go_soi.jpg'
      }

      // 5. Fallback dự phòng
      if (pId && PRODUCT_IMAGES[pId]) return PRODUCT_IMAGES[pId]
      return ''
    }

    const currentOrder = orderSnapshot || {
      orderNumber,
      items: cartItems.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        price: p.price,
        image: p.image,
        quantity: cart[p.id] || 1,
        lineTotal: p.price * (cart[p.id] || 1),
      })),
      subtotal,
      shippingFee,
      total,
      shippingInfo: form,
      paymentMethod: PAYMENT_METHOD,
      orderDate: new Date().toLocaleString('vi-VN'),
      status: 'PENDING',
    }

    const rawItems = currentOrder.items || []
    const items = rawItems.map((it) => ({
      id: it.id || it.product_id || it.productId,
      name: it.name || it.product_name || 'Sản phẩm FuniStore',
      category: it.category || it.category_name || 'Nội thất gỗ tự nhiên',
      image: resolveProductImg(it),
      quantity: it.quantity || 1,
      price: Number(it.price || it.unit_price || 0),
      lineTotal: Number(it.lineTotal || it.amount || (Number(it.price || it.unit_price || 0) * (it.quantity || 1))),
    }))

    const itemsCalculatedSubtotal = items.reduce((sum, item) => sum + (item.lineTotal || 0), 0)
    const activeSubtotal = currentOrder.subtotal != null && currentOrder.subtotal > 0
      ? currentOrder.subtotal
      : (itemsCalculatedSubtotal > 0 ? itemsCalculatedSubtotal : Number(currentOrder.total_amount || currentOrder.total || 0))

    const activeDiscountAmount = Number(
      currentOrder.discount_amount ??
      (currentOrder.discountAmount ??
      (currentOrder.appliedVoucher?.discountAmount ?? (appliedVoucher?.discountAmount || 0)))
    )

    const activeVoucherCode =
      currentOrder.voucher_code ||
      currentOrder.voucherCode ||
      currentOrder.appliedVoucher?.code ||
      appliedVoucher?.code ||
      ''

    const recordedTotal = currentOrder.total_amount ?? currentOrder.total
    const activeShippingFee = currentOrder.shippingFee ?? (recordedTotal == null ? shippingFee
      : Math.max(0, Math.round((Number(recordedTotal) - activeSubtotal + activeDiscountAmount) * 100) / 100))

    const activeTotal = Number(
      recordedTotal ?? Math.max(0, activeSubtotal - activeDiscountAmount + activeShippingFee)
    )

    const {
      orderNumber: activeOrderNumber = orderNumber,
      shippingInfo = {},
      paymentMethod = PAYMENT_METHOD,
      orderDate = '',
      status: rawStatus = 'PENDING',
    } = currentOrder

    const totalQty = items.reduce((sum, item) => sum + (item.quantity || 1), 0)

    const activeStatus = (liveStatus || rawStatus || 'PENDING').toUpperCase()

    const statusConfig = {
      CONFIRMED: {
        badgeClass: 'status-pill-confirmed',
        icon: <UserCheck size={15} strokeWidth={2.2} />,
        label: 'ĐÃ DUYỆT',
        title: 'Đơn hàng của bạn đã được duyệt!',
        subtitle: 'FuniStore đã duyệt đơn và phân công nhân viên phụ trách. Nhân viên sẽ liên hệ để sắp xếp giao lắp.',
        circleClass: 'circle-confirmed',
      },
      SHIPPING: {
        badgeClass: 'status-pill-shipping',
        icon: <Truck size={15} strokeWidth={2.2} />,
        label: 'ĐANG VẬN CHUYỂN',
        title: 'Đơn hàng đang trên đường giao!',
        subtitle: 'Kiện hàng của bạn đang được vận chuyển. Vui lòng giữ liên lạc điện thoại để nhận hàng nhanh nhất.',
        circleClass: 'circle-shipping',
      },
      COMPLETED: {
        badgeClass: 'status-pill-completed',
        icon: <CheckCircle2 size={15} strokeWidth={2.2} />,
        label: 'GIAO HÀNG THÀNH CÔNG',
        title: 'Đơn hàng hoàn tất thành công!',
        subtitle: 'Cảm ơn bạn đã lựa chọn FuniStore. Chúc bạn có không gian sống ấm cúng và an yên cùng sản phẩm mới!',
        circleClass: 'circle-completed',
      },
      CANCELLED: {
        badgeClass: 'status-pill-cancelled',
        icon: <XCircle size={15} strokeWidth={2.2} />,
        label: 'ĐƠN HÀNG ĐÃ BỊ HỦY',
        title: 'Đơn hàng đã được hủy',
        subtitle: 'Đơn hàng này hiện ở trạng thái Đã Hủy. Nếu bạn cần hỗ trợ thêm, vui lòng liên hệ hotline 1900 6868.',
        circleClass: 'circle-cancelled',
      },
      PENDING: {
        badgeClass: 'status-pill-pending',
        icon: <Clock size={15} strokeWidth={2.2} />,
        label: 'CHỜ TIẾP NHẬN & DUYỆT ĐƠN',
        title: 'Cảm ơn bạn đã mua hàng!',
        subtitle: 'Đơn hàng của bạn đã được ghi nhận thành công. FuniStore sẽ sớm liên hệ xác nhận và duyệt đơn hàng.',
        circleClass: 'circle-pending',
      },
    }

    const currentStatusConfig = statusConfig[activeStatus] || statusConfig.PENDING

    return (
      <div className="order-page-layer" role="dialog" aria-modal="true" aria-label="Xác nhận đơn hàng thành công">
        <div className="order-page-container order-success-modern-container">
          {/* Header thanh thoát */}
          <header className="order-success-top-header">
            <a
              className="wordmark order-wordmark"
              href="#top"
              aria-label="FuniStore - Trang chủ"
              onClick={(e) => {
                e.preventDefault()
                handleClose()
              }}
            >
              <span className="wordmark-symbol" aria-hidden="true">f.</span>
            <span>FUNI <em>STORE</em></span>
            </a>
            <button className="order-close-btn" type="button" onClick={handleClose} aria-label="Đóng">
              <X size={20} />
            </button>
          </header>

          <div className="order-success-scroll-content">
            {/* Hero Cảm Ơn FuniStore */}
            <div className="order-thankyou-hero">
              <div className={`order-thankyou-icon-circle ${currentStatusConfig.circleClass}`}>
                {activeStatus === 'CANCELLED' ? (
                  <XCircle size={46} strokeWidth={2.2} />
                ) : activeStatus === 'CONFIRMED' ? (
                  <UserCheck size={44} strokeWidth={2.2} />
                ) : activeStatus === 'SHIPPING' ? (
                  <Truck size={42} strokeWidth={2.2} />
                ) : (
                  <CheckCircle2 size={46} strokeWidth={2.2} />
                )}
              </div>

              {/* Status Badge */}
              <div className={`order-live-status-pill ${currentStatusConfig.badgeClass}`}>
                {currentStatusConfig.icon}
                <span>{currentStatusConfig.label}</span>
              </div>

              <h1 className="order-thankyou-title">{currentStatusConfig.title}</h1>
              <p className="order-thankyou-subtitle">
                {currentStatusConfig.subtitle}
              </p>

              <div className="order-thankyou-code-pill">
                <span className="code-label">MÃ ĐƠN HÀNG</span>
                <strong className="code-value">{activeOrderNumber}</strong>
                <button
                  type="button"
                  className="code-copy-btn"
                  onClick={() => handleCopyCode(activeOrderNumber)}
                  title="Sao chép mã đơn hàng"
                >
                  {copied ? <Check size={13} color="#2b8a3e" /> : <Copy size={13} />}
                  <span>{copied ? 'Đã sao chép' : 'Sao chép'}</span>
                </button>
                <button
                  type="button"
                  className="code-copy-btn"
                  onClick={handleRefreshStatus}
                  disabled={isRefreshingStatus}
                  title="Kiểm tra trạng thái duyệt đơn mới nhất từ máy chủ"
                >
                  <RefreshCw size={13} className={isRefreshingStatus ? 'spin-anim' : ''} />
                  <span>{isRefreshingStatus ? 'Đang kiểm tra...' : 'Cập nhật trạng thái'}</span>
                </button>
              </div>
            </div>

            <OrderShippingInfo order={{ ...currentOrder, status: activeStatus }} />

            {currentOrder.guestToken && (
              <div className="order-success-card">
                <p>Bạn đã đặt hàng không cần tài khoản. Hãy lưu liên kết để xem trạng thái hoặc hủy đơn khi còn chờ duyệt.</p>
                <button type="button" className="order-btn-view-history"
                  onClick={() => handleCopyCode(`${window.location.origin}${getOrderUrl(currentOrder)}`)}>
                  <Copy size={16} /> {copied ? 'Đã sao chép' : 'Sao chép liên kết đơn hàng'}
                </button>
                <p>Chỉ chia sẻ liên kết này với người bạn tin tưởng vì liên kết cho phép xem thông tin đơn hàng.</p>
              </div>
            )}

            {/* Layout 2 cột sang trọng */}
            <div className="order-success-grid-layout">
              {/* CỘT TRÁI: Danh sách sản phẩm & Tổng tiền */}
              <div className="order-success-card items-card">
                <div className="card-heading-row">
                  <Package size={18} className="card-heading-icon" />
                  <h3>Chi tiết sản phẩm ({totalQty} món)</h3>
                </div>

                <div className="order-success-items-list">
                  {items.map((item, idx) => (
                    <div className="order-success-item-row" key={`${item.id}-${idx}`}>
                      <div className="order-success-item-thumb">
                        {item.image ? (
                          <img
                            src={productImageUrl(item.image)}
                            alt={item.name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none'
                              if (e.currentTarget.nextElementSibling) {
                                e.currentTarget.nextElementSibling.style.display = 'flex'
                              }
                            }}
                          />
                        ) : null}
                        <div
                          className="order-item-fallback-icon"
                          style={{ display: item.image ? 'none' : 'flex' }}
                        >
                          <Package size={20} />
                        </div>
                        <span className="order-success-item-qty-badge">{item.quantity}</span>
                      </div>
                      <div className="order-success-item-info">
                        <h4 className="item-title">{item.name}</h4>
                        <span className="item-category">{item.category}</span>
                        <div className="item-unit-calc">
                          <span>{formatPrice(item.price)} × {item.quantity}</span>
                        </div>
                      </div>
                      <div className="order-success-item-total">
                        <strong>{formatPrice(item.lineTotal)}</strong>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bảng phân tích thanh toán */}
                <div className="order-success-payment-breakdown">
                  <div className="breakdown-line">
                    <span>Tạm tính</span>
                    <span>{formatPrice(activeSubtotal)}</span>
                  </div>
                  {activeDiscountAmount > 0 && (
                    <div className="breakdown-line discount-line">
                      <span className="order-success-voucher-label">
                        <Tag size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {currentOrder.discountLabel || currentOrder.discount_label || (activeVoucherCode ? `Voucher ${activeVoucherCode}` : 'Ưu đãi')}
                      </span>
                      <strong className="order-success-voucher-discount">
                        -{formatPrice(activeDiscountAmount)}
                      </strong>
                    </div>
                  )}
                  <div className="breakdown-line">
                    <span>Phí giao hàng</span>
                    <span>
                      {activeShippingFee === 0 ? (
                        <span className="free-shipping-tag">Miễn phí giao hàng</span>
                      ) : (
                        formatPrice(activeShippingFee)
                      )}
                    </span>
                  </div>
                  <div className="breakdown-divider" />
                  <div className="breakdown-line grand-total-line">
                    <span>Tổng thanh toán</span>
                    <strong>{formatPrice(activeTotal)}</strong>
                  </div>
                </div>
              </div>

              {/* CỘT PHẢI: Thông tin nhận hàng & Thanh toán */}
              <div className="order-success-card-column">
                {/* Thông tin người nhận */}
                <div className="order-success-card info-card">
                  <div className="card-heading-row">
                    <MapPin size={18} className="card-heading-icon" />
                    <h3>Thông tin nhận hàng</h3>
                  </div>

                  <div className="order-info-details-box">
                    <div className="info-detail-row">
                      <span className="info-label">Người nhận:</span>
                      <strong className="info-val">{shippingInfo.fullName || form.fullName || 'Khách hàng'}</strong>
                    </div>
                    <div className="info-detail-row">
                      <span className="info-label">Số điện thoại:</span>
                      <span className="info-val">{shippingInfo.phone || form.phone || '(Chưa cập nhật)'}</span>
                    </div>
                    <div className="info-detail-row">
                      <span className="info-label">Địa chỉ:</span>
                      <span className="info-val address-text">
                        {shippingInfo.address || form.address}
                        {shippingInfo.ward ? `, ${shippingInfo.ward}` : ''}
                        {shippingInfo.district ? `, ${shippingInfo.district}` : (form.district ? `, ${form.district}` : '')}
                        {shippingInfo.city ? `, ${shippingInfo.city}` : (form.city ? `, ${form.city}` : '')}
                      </span>
                    </div>
                    <div className="info-detail-row">
                      <span className="info-label">Thời gian giao:</span>
                      <span className="info-val">{activeStatus === 'PENDING' ? 'Cửa hàng xác nhận sau khi duyệt đơn' : 'Xem trạng thái giao hàng của đơn'}</span>
                    </div>
                  </div>
                </div>

                {/* Phương thức thanh toán */}
                <div className="order-success-card info-card">
                  <div className="card-heading-row">
                    {paymentMethod?.id === 'banking' || currentOrder?.payment_method === 'BANK_TRANSFER' ? (
                      <QrCode size={18} className="card-heading-icon text-emerald" />
                    ) : (
                      <CreditCard size={18} className="card-heading-icon" />
                    )}
                    <h3>Phương thức thanh toán</h3>
                    {paymentMethod?.id === 'banking' || currentOrder?.payment_method === 'BANK_TRANSFER' ? (
                      <span className="order-banking-status-tag">Chuyển khoản VietQR</span>
                    ) : (
                      <span className="order-banking-status-tag cod">Thu tiền COD</span>
                    )}
                  </div>

                  {paymentMethod?.id === 'banking' || currentOrder?.payment_method === 'BANK_TRANSFER' ? (
                    <div className="payment-method-box banking-success-box">
                      <div className="payment-method-badge qr-badge">
                        <QrCode size={16} />
                        <strong>Chuyển khoản ngân hàng (VietQR)</strong>
                      </div>
                      <p className="payment-method-desc">
                        Đơn hàng đã được lưu. Nếu chưa thanh toán ở bước trước, bạn vui lòng quét mã VietQR bên dưới để hoàn tất.
                      </p>

                      {/* Khung QR và thông tin chuyển khoản chính thức */}
                      {(() => {
                        const finalMemo = 'FUNI ' + (activeOrderNumber ? activeOrderNumber.replace(/^FUNI-/, '') : 'DONHANG')
                        const successQrUrl = `https://img.vietqr.io/image/${BANKING_CONFIG.bankId}-${BANKING_CONFIG.accountNo}-${BANKING_CONFIG.template}.png?amount=${activeTotal}&addInfo=${encodeURIComponent(finalMemo)}&accountName=${encodeURIComponent(BANKING_CONFIG.accountName)}`

                        return (
                          <div className="banking-success-qr-wrap">
                            <div className="banking-qr-img-box">
                              <img
                                src={successQrUrl}
                                alt="Mã VietQR đơn hàng"
                                className="banking-qr-img"
                              />
                              <span className="banking-qr-sub">Quét bằng ứng dụng ngân hàng</span>
                            </div>
                            <div className="banking-success-info-list">
                              <div className="banking-info-item">
                                <span className="b-label">Ngân hàng:</span>
                                <span className="b-val font-semibold">{BANKING_CONFIG.bankName}</span>
                              </div>
                              <div className="banking-info-item">
                                <span className="b-label">Số tài khoản:</span>
                                <div className="b-val-copy">
                                  <strong>{BANKING_CONFIG.accountNo}</strong>
                                  <button type="button" onClick={() => handleCopyText(BANKING_CONFIG.accountNo, 'stk-success')}>
                                    {copiedField === 'stk-success' ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                                    <span>{copiedField === 'stk-success' ? 'Đã chép' : 'Chép'}</span>
                                  </button>
                                </div>
                              </div>
                              <div className="banking-info-item">
                                <span className="b-label">Chủ tài khoản:</span>
                                <span className="b-val font-semibold">{BANKING_CONFIG.accountName}</span>
                              </div>
                              <div className="banking-info-item">
                                <span className="b-label">Số tiền:</span>
                                <div className="b-val-copy">
                                  <strong className="text-emerald">{formatPrice(activeTotal)}</strong>
                                  <button type="button" onClick={() => handleCopyText(String(activeTotal), 'amt-success')}>
                                    {copiedField === 'amt-success' ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                                    <span>{copiedField === 'amt-success' ? 'Đã chép' : 'Chép'}</span>
                                  </button>
                                </div>
                              </div>
                              <div className="banking-info-item">
                                <span className="b-label">Nội dung CK:</span>
                                <div className="b-val-copy">
                                  <strong className="text-blue">{finalMemo}</strong>
                                  <button type="button" onClick={() => handleCopyText(finalMemo, 'memo-success')}>
                                    {copiedField === 'memo-success' ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                                    <span>{copiedField === 'memo-success' ? 'Đã chép' : 'Chép'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })()}

                      {!hasTransferred ? (
                        <button
                          type="button"
                          className="btn-confirm-transferred"
                          onClick={() => setHasTransferred(true)}
                        >
                          <CheckCircle2 size={16} /> Tôi đã chuyển khoản xong
                        </button>
                      ) : (
                        <div className="transferred-notice-badge">
                          <CheckCircle2 size={16} color="#059669" />
                          <span>Đã ghi nhận! FuniStore sẽ kiểm tra và xác nhận thanh toán sớm nhất.</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="payment-method-box">
                      <div className="payment-method-badge">
                        <ShieldCheck size={16} />
                        <strong>Thanh toán khi nhận hàng (COD)</strong>
                      </div>
                      <p className="payment-method-desc">
                        Bạn thanh toán tiền mặt trực tiếp cho nhân viên giao hàng sau khi nhận và kiểm tra kiện hàng.
                      </p>
                    </div>
                  )}
                </div>

                {/* Cam kết của Nếp */}
                <div className="order-nep-guarantee-box">
                  <div className="guarantee-item">
                    <Truck size={15} />
                    <span>Đồng kiểm cùng shipper khi nhận hàng</span>
                  </div>
                  <div className="guarantee-item">
                    <ShieldCheck size={15} />
                    <span>Đổi trả miễn phí trong 7 ngày nếu lỗi</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Các nút hành động chính ở chân trang */}
            {cancelSuccessMsg && <p className="catalog-note" role="status">{cancelSuccessMsg}</p>}
            <div className="order-success-bottom-actions">
              {activeStatus === 'PENDING' && (
                <button type="button" className="order-btn-view-history" onClick={() => setPendingCancelOrder(currentOrder)}>
                  <XCircle size={16} /> Hủy đơn hàng
                </button>
              )}
              {currentUser?.customerId && onOpenMyOrders && (
                <button
                  type="button"
                  className="order-btn-view-history"
                  onClick={() => {
                    handleClose()
                    onOpenMyOrders()
                  }}
                >
                  <Package size={16} />
                  <span>Xem lịch sử đơn mua</span>
                </button>
              )}
              <button
                type="button"
                className="order-btn-continue-shopping"
                onClick={handleClose}
              >
                <span>Tiếp tục mua sắm</span>
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </div>
        {pendingCancelOrder && (
          <CancelOrderDialog order={pendingCancelOrder} onClose={() => setPendingCancelOrder(null)} onCancelled={handleOrderCancelled} />
        )}
      </div>
    )
  }


  // MAIN ORDER PAGE
  return (
    <div
      className="order-page-layer"
      role="dialog"
      aria-modal="true"
      aria-label="Xem và xác nhận đơn hàng"
    >
      <div className="order-page-container">
        <header className="order-page-header">
          <a
            className="wordmark order-wordmark"
            href="#top"
            aria-label="FuniStore - Trang chủ"
            onClick={(e) => {
              e.preventDefault()
              handleClose()
            }}
          >
            <span className="wordmark-symbol" aria-hidden="true">f.</span>
            <span>FUNI <em>STORE</em></span>
          </a>
          <StepIndicator step={step} />
          <button
            className="order-close-btn"
            type="button"
            aria-label="Quay lại giỏ hàng"
            onClick={handleClose}
          >
            <X size={19} />
          </button>
        </header>

        <div className="order-page-body">
          <div className="order-form-area">
            <div className="cart-expiry-notice order-expiry-notice" role="status">
              <Clock size={18} aria-hidden="true" />
              <div><strong>Lưu ý về giỏ hàng</strong><p>
              {cartItems.length === 0 ? 'Giỏ hàng đang trống hoặc đã hết hạn. Vui lòng quay lại và chọn lại sản phẩm.'
                : `Giỏ hàng tự xóa sau ${CART_TIMEOUT_MS / 60000} phút không thêm hàng hoặc đổi số lượng. Nhập thông tin giao hàng không gia hạn giỏ.`}
              </p></div>
            </div>
            {step === 1 && (
              <section className="order-form-section order-shipping-section" aria-label="Thông tin giao hàng">
                <div className="order-section-heading">
                  <Truck size={18} strokeWidth={1.6} />
                  <div>
                    <p className="eyebrow">BƯỚC 1 / 2</p>
                    <h2>Thông tin giao hàng</h2>
                  </div>
                </div>

                {!currentUser && <p className="order-guest-note"><ShieldCheck size={18} aria-hidden="true" /><span>Mua hàng không cần đăng nhập. Điền thông tin nhận hàng để tiếp tục.</span></p>}
                {currentUser && (
                  <div className="order-use-default-box">
                    <label className="order-use-default-label">
                      <input
                        type="checkbox"
                        checked={useDefaultAccountInfo}
                        onChange={(e) => handleToggleDefaultInfo(e.target.checked)}
                      />
                      <div className="order-use-default-info">
                        <span className="order-use-default-title">
                          Lấy thông tin mặc định đã nhập trong tài khoản
                        </span>
                        <span className="order-use-default-hint">
                          Tự động điền họ tên ({currentUser.fullName || currentUser.username}), SĐT ({currentUser.phone || "Chưa cập nhật"}) và địa chỉ
                        </span>
                      </div>
                    </label>
                  </div>
                )}

                <div className="order-form-grid">
                  <div className={`order-field ${errors.fullName ? 'has-error' : ''}`}>
                    <label htmlFor="ord-fullName">
                      <User size={12} /> Họ và tên người nhận <i>*</i>
                    </label>
                    <input
                      id="ord-fullName"
                      name="fullName"
                      value={form.fullName}
                      onChange={handleFormChange}
                      placeholder="Nguyễn Văn A"
                      autoComplete="off"
                    />
                    {errors.fullName && <span className="order-field-error">{errors.fullName}</span>}
                  </div>

                  <div className={`order-field ${errors.phone ? 'has-error' : ''}`}>
                    <label htmlFor="ord-phone">
                      <Phone size={12} /> Số điện thoại <i>*</i>
                    </label>
                    <input
                      id="ord-phone"
                      name="phone"
                      value={form.phone}
                      onChange={handleFormChange}
                      placeholder="0901 234 567"
                      autoComplete="off"
                      inputMode="tel"
                    />
                    {errors.phone && <span className="order-field-error">{errors.phone}</span>}
                  </div>

                  <div className={`order-field order-field-full ${errors.city ? 'has-error' : ''}`}>
                    <label htmlFor="ord-city">
                      <MapPin size={12} /> Tỉnh / Thành phố <i>*</i>
                    </label>
                    <div className="order-select-wrapper">
                      <select
                        id="ord-city"
                        name="city"
                        value={form.city}
                        onChange={handleCitySelect}
                        className="order-select"
                      >
                        <option value="">-- Chọn Tỉnh / Thành phố --</option>
                        {form.city && !provinces.includes(form.city) && (
                          <option value={form.city}>{form.city}</option>
                        )}
                        {provinces.map((prov) => (
                          <option key={prov} value={prov}>
                            {prov}
                          </option>
                        ))}
                      </select>
                    </div>
                    {errors.city && <span className="order-field-error">{errors.city}</span>}
                  </div>

                  <div className={`order-field ${errors.district ? 'has-error' : ''}`}>
                    <label htmlFor="ord-district">
                      Quận / Huyện <i>*</i>
                    </label>
                    <div className="order-select-wrapper">
                      <select
                        id="ord-district"
                        name="district"
                        value={form.district}
                        onChange={handleDistrictSelect}
                        disabled={!form.city}
                        className="order-select"
                      >
                        <option value="">
                          {form.city ? "-- Chọn Quận / Huyện --" : "-- Chọn Tỉnh/TP trước --"}
                        </option>
                        {form.district && !districts.includes(form.district) && (
                          <option value={form.district}>{form.district}</option>
                        )}
                        {districts.map((dist) => (
                          <option key={dist} value={dist}>
                            {dist}
                          </option>
                        ))}
                      </select>
                    </div>
                    {errors.district && <span className="order-field-error">{errors.district}</span>}
                  </div>

                  <div className="order-field">
                    <label htmlFor="ord-ward">Phường / Xã</label>
                    <div className="order-select-wrapper">
                      <select
                        id="ord-ward"
                        name="ward"
                        value={form.ward}
                        onChange={handleWardSelect}
                        disabled={!form.district}
                        className="order-select"
                      >
                        <option value="">
                          {form.district ? "-- Chọn Phường / Xã --" : "-- Chọn Quận/Huyện trước --"}
                        </option>
                        {form.ward && !wards.includes(form.ward) && (
                          <option value={form.ward}>{form.ward}</option>
                        )}
                        {wards.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className={`order-field order-field-full ${errors.address ? 'has-error' : ''}`}>
                    <label htmlFor="ord-address">
                      <MapPin size={12} /> Địa chỉ chi tiết (số nhà, tên đường) <i>*</i>
                    </label>
                    <input
                      id="ord-address"
                      name="address"
                      value={form.address}
                      onChange={handleFormChange}
                      placeholder="VD: 123 Nguyễn Thị Minh Khai, Tòa nhà Bitexco..."
                      autoComplete="off"
                    />
                    {errors.address && <span className="order-field-error">{errors.address}</span>}
                  </div>
                </div>
              </section>
            )}

            {step === 2 && (
              <section className="order-form-section" aria-label="Phương thức thanh toán">
                <div className="order-section-heading">
                  <CreditCard size={18} strokeWidth={1.6} />
                  <div>
                    <p className="eyebrow">BƯỚC 2 / 2</p>
                    <h2>Phương thức thanh toán</h2>
                  </div>
                </div>

                {/* Danh sách lựa chọn phương thức thanh toán */}
                <div className="order-payment-methods">
                  {/* 1. COD */}
                  <div
                    className={`order-payment-option ${selectedPaymentMethod === 'cod' ? 'selected' : ''}`}
                    onClick={() => setSelectedPaymentMethod('cod')}
                    role="button"
                    tabIndex={0}
                  >
                    <span className="order-payment-icon">
                      <Truck size={20} strokeWidth={1.7} />
                    </span>
                    <div className="order-payment-info">
                      <div className="payment-title-row">
                        <strong>Thanh toán khi nhận hàng (COD)</strong>
                        <span className="payment-badge-tag cash">Tiền mặt</span>
                      </div>
                      <span>Trả tiền mặt trực tiếp cho nhân viên giao hàng sau khi nhận và đồng kiểm kiện hàng.</span>
                    </div>
                    <span className="order-payment-check">
                      {selectedPaymentMethod === 'cod' ? (
                        <CheckCircle2 size={18} />
                      ) : (
                        <span className="radio-uncheck" />
                      )}
                    </span>
                  </div>

                  {/* 2. Banking / VietQR */}
                  <div
                    className={`order-payment-option ${selectedPaymentMethod === 'banking' ? 'selected' : ''}`}
                    onClick={() => setSelectedPaymentMethod('banking')}
                    role="button"
                    tabIndex={0}
                  >
                    <span className="order-payment-icon banking-icon">
                      <QrCode size={20} strokeWidth={1.7} />
                    </span>
                    <div className="order-payment-info">
                      <div className="payment-title-row">
                        <strong>Chuyển khoản ngân hàng (VietQR / Banking)</strong>
                        <span className="payment-badge-tag qr">Quét mã QR</span>
                      </div>
                      <span>Quét mã VietQR bằng app ngân hàng bất kỳ (MB, Vietcombank, Techcombank, MoMo...). Nhanh chóng & an toàn.</span>
                    </div>
                    <span className="order-payment-check">
                      {selectedPaymentMethod === 'banking' ? (
                        <CheckCircle2 size={18} />
                      ) : (
                        <span className="radio-uncheck" />
                      )}
                    </span>
                  </div>
                </div>

                {/* Khung quét mã QR Banking khi chọn phương thức chuyển khoản */}
                {selectedPaymentMethod === 'banking' && (() => {
                  const step2Fee = subtotal >= FREE_SHIP_THRESHOLD ? 0 : SHIPPING_FEE
                  const step2Discount = appliedVoucher ? Number(appliedVoucher.discountAmount || 0) : 0
                  const step2Total = Math.max(0, subtotal - step2Discount + step2Fee)
                  const step2Memo = 'FUNI ' + (form.phone ? form.phone.trim().replace(/\s+/g, '') : 'THANHTOAN')
                  const qrUrl = `https://img.vietqr.io/image/${BANKING_CONFIG.bankId}-${BANKING_CONFIG.accountNo}-${BANKING_CONFIG.template}.png?amount=${step2Total}&addInfo=${encodeURIComponent(step2Memo)}&accountName=${encodeURIComponent(BANKING_CONFIG.accountName)}`

                  return (
                    <div className="banking-qr-card">
                      <div className="banking-qr-card-header">
                        <div className="banking-qr-title">
                          <Landmark size={18} strokeWidth={1.8} />
                          <div>
                            <h4>Mã QR chuyển khoản ngân hàng (VietQR)</h4>
                            <p>Mở ứng dụng ngân hàng bất kỳ để quét mã thanh toán tự động</p>
                          </div>
                        </div>
                        <span className="napas-badge">Napas 247</span>
                      </div>

                      <div className="banking-qr-card-body">
                        {/* Cột trái: Ảnh QR Code */}
                        <div className="banking-qr-frame">
                          <div className="banking-qr-img-wrap">
                            <img
                              src={qrUrl}
                              alt="Mã QR thanh toán VietQR FuniStore"
                              className="banking-qr-code-img"
                            />
                          </div>
                          <div className="banking-qr-caption">
                            <Sparkles size={13} />
                            <span>Tự động điền đúng số tiền & nội dung</span>
                          </div>
                          <a
                            href={qrUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="banking-download-btn"
                          >
                            <ExternalLink size={13} /> Mở ảnh QR lớn
                          </a>
                        </div>

                        {/* Cột phải: Chi tiết tài khoản & nút sao chép */}
                        <div className="banking-details-box">
                          <div className="bank-detail-row">
                            <span className="detail-lbl">Ngân hàng:</span>
                            <span className="detail-val font-semibold">{BANKING_CONFIG.bankName}</span>
                          </div>

                          <div className="bank-detail-row">
                            <span className="detail-lbl">Số tài khoản:</span>
                            <div className="detail-val-action">
                              <span className="detail-val highlight-val">{BANKING_CONFIG.accountNo}</span>
                              <button
                                type="button"
                                className="copy-field-btn"
                                onClick={() => handleCopyText(BANKING_CONFIG.accountNo, 'accNo')}
                              >
                                {copiedField === 'accNo' ? (
                                  <>
                                    <Check size={12} color="#059669" />
                                    <span className="copied-text">Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Sao chép</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="bank-detail-row">
                            <span className="detail-lbl">Chủ tài khoản:</span>
                            <span className="detail-val font-semibold">{BANKING_CONFIG.accountName}</span>
                          </div>

                          <div className="bank-detail-row">
                            <span className="detail-lbl">Số tiền cần chuyển:</span>
                            <div className="detail-val-action">
                              <span className="detail-val amount-val">{formatPrice(step2Total)}</span>
                              <button
                                type="button"
                                className="copy-field-btn"
                                onClick={() => handleCopyText(String(step2Total), 'amount')}
                              >
                                {copiedField === 'amount' ? (
                                  <>
                                    <Check size={12} color="#059669" />
                                    <span className="copied-text">Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Sao chép</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="bank-detail-row">
                            <span className="detail-lbl">Nội dung chuyển khoản:</span>
                            <div className="detail-val-action">
                              <span className="detail-val memo-val">{step2Memo}</span>
                              <button
                                type="button"
                                className="copy-field-btn"
                                onClick={() => handleCopyText(step2Memo, 'memo')}
                              >
                                {copiedField === 'memo' ? (
                                  <>
                                    <Check size={12} color="#059669" />
                                    <span className="copied-text">Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Sao chép</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="banking-notice-box">
                            <AlertCircle size={14} className="notice-icon" />
                            <span>Vui lòng giữ nguyên <strong>Nội dung chuyển khoản</strong> để hệ thống tự động nhận diện và kích hoạt đơn hàng nhanh nhất.</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })()}

                <div className="order-recap-card">
                  <div className="order-recap-heading">
                    <Truck size={14} strokeWidth={1.6} />
                    <span>Giao hàng đến</span>
                    <button
                      type="button"
                      className="order-recap-edit"
                      onClick={() => setStep(1)}
                    >
                      Sửa
                    </button>
                  </div>
                  <p className="order-recap-address">
                    <strong>{form.fullName}</strong> · {form.phone}
                  </p>
                  <p className="order-recap-address">
                    {[form.address, form.ward, form.district, form.city]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              </section>
            )}

            {submitError && (
              <div
                role="alert"
                style={{
                  padding: '12px 16px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '12.5px',
                  borderRadius: '4px',
                  marginBottom: '16px',
                  lineHeight: '1.5',
                }}
              >
                ⚠️ <strong>Lỗi đặt hàng:</strong> {submitError}
              </div>
            )}

            <div className="order-form-nav">
              {step > 1 ? (
                <button
                  type="button"
                  className="order-back-btn"
                  onClick={() => setStep((s) => s - 1)}
                  disabled={submitting}
                >
                  <ArrowLeft size={15} /> Quay lại
                </button>
              ) : (
                <button type="button" className="order-back-btn" onClick={onClose} disabled={submitting}>
                  <ArrowLeft size={15} /> Giỏ hàng
                </button>
              )}

              {step < 2 ? (
                <button
                  type="button"
                  className="order-next-btn"
                  onClick={handleNextStep}
                >
                  Tiếp theo <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="order-place-btn"
                  onClick={handlePlaceOrder}
                  disabled={submitting || (!unconfirmedOrder && (loadingVoucherList || checkingVouchers || voucherLoading || !quote || cartItems.length === 0))}
                >
                  <CheckCircle2 size={16} /> {submitting ? 'Đang lưu vào hệ thống...' : unconfirmedOrder ? 'Kiểm tra lại đơn' : 'Đặt hàng ngay'}
                </button>
              )}
            </div>
          </div>

          <OrderSummary
            cartItems={cartItems}
            cart={cart}
            subtotal={Number(quote?.subtotal ?? subtotal)}
            customerTier={currentUser?.customerTier}
            isCustomer={Boolean(currentUser?.customerId)}
            quote={quote}
            quoteError={quoteError}
            onRetryQuote={() => setQuoteAttempt(value => value + 1)}
            appliedVoucher={appliedVoucher}
            voucherInput={voucherInput}
            setVoucherInput={setVoucherInput}
            onApplyVoucher={handleApplyVoucher}
            onRemoveVoucher={handleRemoveVoucher}
            onQuickApply={handleQuickApply}
            onUseProductDiscount={handleUseProductDiscount}
            promotionNotice={promotionNotice}
            promotionBusy={submitting || loadingVoucherList || checkingVouchers}
            voucherError={voucherError}
            voucherLoading={voucherLoading || loadingVoucherList || checkingVouchers}
            availableVouchers={availableVouchers}
            voucherListError={voucherListError}
            voucherChoices={voucherChoices}
          />
        </div>
      </div>
    </div>
  )
}
