import { useEffect, useState, useMemo, useRef } from 'react'
import { filterByVietnameseSearch } from '../../lib/vietnameseSearch'
import {
  X,
  Tag,
  Search,
  Check,
  Clock,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Plus,
  ArrowRight,
  TrendingDown,
  Gift,
  Store,
  Layers,
} from 'lucide-react'
import {
  MEMBERSHIP_MILESTONES,
  VIP_TIER_LABELS,
  VOUCHER_TYPE_LABELS,
  isDefaultVoucherCode,
  memberVoucherCode,
  fetchActiveVouchers,
  fetchAllVouchersForAdmin,
  approveVoucherApi,
  rejectVoucherApi,
  createVoucherApi,
} from '../../lib/vouchers'

// Định dạng tiền theo kiểu hiển thị tiếng Việt.
const formatPrice = (price) => `${new Intl.NumberFormat('vi-VN').format(price || 0)}₫`

// Hiển thị ví voucher và các thao tác mà người dùng hiện tại được phép thực hiện.
export default function VouchersModal({
  onClose,
  currentUser,
  cartSubtotal,
  cartPriceError,
  onRetryCartPrice,
  onUseVoucher,
  onOpenStore,
}) {
  const isAdmin = currentUser?.role === 'ADMIN'
  const isStaff = currentUser?.role === 'STAFF'
  const canManageVouchers = isAdmin || isStaff
  const dialog = useRef(null)

  const [activeTab, setActiveTab] = useState('KHO') // 'KHO' | 'DUYET' | 'CREATE'
  const [activeVouchers, setActiveVouchers] = useState([])
  const [adminVouchers, setAdminVouchers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [actionAlert, setActionAlert] = useState(null) // { type: 'success'|'error', message: '' }
  const [processingId, setProcessingId] = useState(null)

  // Form tạo voucher mới
  const [createForm, setCreateForm] = useState({
    programName: '',
    description: '',
    code: '',
    discountPercent: 10,
    minimumAmount: 0,
    hasMaxDiscount: false,
    maximumDiscount: '',
    quantity: 100,
    startDate: new Date().toISOString().slice(0, 10) + ' 00:00:00',
    endDate: '2026-12-31 23:59:59',
    autoApprove: isAdmin, // Nếu là Admin thì có thể tự động duyệt ngay
  })
  const [creating, setCreating] = useState(false)
  const createTier = createForm.customerTier || 'VIP_DIAMOND'

  // Tải dữ liệu voucher
  const loadData = async () => {
    setLoading(true)
    const [activeRes, adminRes] = await Promise.all([
      fetchActiveVouchers(),
      canManageVouchers ? fetchAllVouchersForAdmin() : Promise.resolve({ vouchers: [] }),
    ])
    setActiveVouchers(activeRes.vouchers || [])
    setLoadError(activeRes.error)
    if (adminRes.vouchers) {
      setAdminVouchers(adminRes.vouchers || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [canManageVouchers, currentUser?.customerId])

  useEffect(() => { dialog.current.showModal() }, [])

  // Đóng ví và đồng bộ trạng thái mở với component cha.
  const closeWallet = () => dialog.current.close()

  // Xử lý áp dụng voucher ngay
  const handleApplyNow = (voucher) => {
    if (onUseVoucher) {
      onUseVoucher(voucher.code)
    }
    closeWallet()
  }

  // Admin duyệt voucher
  const handleApprove = async (voucherId) => {
    setProcessingId(voucherId)
    const res = await approveVoucherApi(voucherId)
    setProcessingId(null)
    if (res.success) {
      setActionAlert({ type: 'success', message: res.message })
      await loadData()
      setTimeout(() => setActionAlert(null), 4000)
    } else {
      setActionAlert({ type: 'error', message: res.error })
    }
  }

  // Admin từ chối voucher
  const handleReject = async (voucherId) => {
    if (!window.confirm('Bạn có chắc muốn từ chối / ngừng áp dụng voucher này không?')) return
    setProcessingId(voucherId)
    const res = await rejectVoucherApi(voucherId)
    setProcessingId(null)
    if (res.success) {
      setActionAlert({ type: 'success', message: res.message })
      await loadData()
      setTimeout(() => setActionAlert(null), 4000)
    } else {
      setActionAlert({ type: 'error', message: res.error })
    }
  }

  // Xử lý tạo voucher mới
  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    const code = createForm.code.trim().toUpperCase()
    if (!code || isDefaultVoucherCode(code)) {
      setActionAlert({ type: 'error', message: 'Hãy nhập mã riêng cho voucher bổ sung.' })
      return
    }
    setCreating(true)
    const payload = {
      ...createForm,
      code,
      customerTier: createTier,
      discountPercent: Number(createForm.discountPercent),
      minimumAmount: Number(createForm.minimumAmount) || 0,
      maximumDiscount: createForm.hasMaxDiscount && createForm.maximumDiscount ? Number(createForm.maximumDiscount) : null,
      quantity: Number(createForm.quantity) || 100,
    }
    const res = await createVoucherApi(payload)
    setCreating(false)
    if (res.voucher) {
      setActionAlert({ type: 'success', message: res.voucher.message })
      setCreateForm({
        programName: '',
        description: '',
        code: '',
        discountPercent: 10,
        minimumAmount: 0,
        hasMaxDiscount: false,
        maximumDiscount: '',
        quantity: 100,
        startDate: new Date().toISOString().slice(0, 10) + ' 00:00:00',
        endDate: '2026-12-31 23:59:59',
        autoApprove: isAdmin,
      })
      await loadData()
      setActiveTab(isAdmin ? 'KHO' : 'DUYET')
      setTimeout(() => setActionAlert(null), 4000)
    } else {
      setActionAlert({ type: 'error', message: res.error })
    }
  }

  // Lọc voucher trong kho
  const filteredActiveVouchers = useMemo(() => {
    return filterByVietnameseSearch(
      activeVouchers,
      searchTerm,
      (v) => [v.code || '', v.program_name || '', v.program_description || ''].join(' '),
    )
  }, [activeVouchers, searchTerm])

  // Voucher chờ duyệt của Admin
  const pendingVouchers = useMemo(() => {
    return adminVouchers.filter((v) => v.approval_state === 'PENDING_APPROVAL')
  }, [adminVouchers])

  return (
    <dialog ref={dialog} className="vouchers-overlay" onClick={closeWallet} onClose={onClose} aria-labelledby="vouchers-title">
      <div className="vouchers-container" onClick={(e) => e.stopPropagation()}>
        {/* Header Modal */}
        <header className="vouchers-header">
          <div className="vouchers-title-group">
            <div className="vouchers-icon-badge">
              <Tag size={20} />
            </div>
            <div>
              <h2 id="vouchers-title" className="vouchers-title">Kho Voucher & Ưu Đãi</h2>
              <p className="vouchers-subtitle">
                Thu thập và sử dụng mã giảm giá độc quyền từ FuniStore
              </p>
            </div>
          </div>
          <button
            className="vouchers-close-btn"
            type="button"
            onClick={closeWallet}
            aria-label="Đóng cửa sổ"
          >
            <X size={20} />
          </button>
        </header>

        {/* Thanh Tabs & Navigation */}
        <div className="vouchers-toolbar">
          <div className="vouchers-tabs">
            <button
              type="button"
              className={`vouchers-tab ${activeTab === 'KHO' ? 'active' : ''}`}
              onClick={() => setActiveTab('KHO')}
            >
              <Gift size={16} />
              <span>Kho Voucher Khách Hàng</span>
              {activeVouchers.length > 0 && (
                <span className="vouchers-tab-badge">{activeVouchers.length}</span>
              )}
            </button>

            {canManageVouchers && (
              <button
                type="button"
                className={`vouchers-tab ${activeTab === 'DUYET' ? 'active' : ''}`}
                onClick={() => setActiveTab('DUYET')}
              >
                <ShieldCheck size={16} />
                <span>Duyệt Voucher Cửa Hàng</span>
                {pendingVouchers.length > 0 && (
                  <span className="vouchers-tab-badge alert">{pendingVouchers.length}</span>
                )}
              </button>
            )}

            {canManageVouchers && (
              <button
                type="button"
                className={`vouchers-tab ${activeTab === 'CREATE' ? 'active' : ''}`}
                onClick={() => setActiveTab('CREATE')}
              >
                <Plus size={16} />
                <span>Tạo voucher theo hạng thành viên</span>
              </button>
            )}
          </div>

          {activeTab === 'KHO' && (
            <div className="vouchers-search-box">
              <Search size={15} />
              <input
                type="text"
                aria-label="Tìm mã voucher hoặc chương trình ưu đãi"
                placeholder="Tìm mã voucher hoặc chương trình ưu đãi..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="vouchers-search-clear"
                  aria-label="Xóa nội dung tìm voucher"
                  onClick={() => setSearchTerm('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Thông báo Alert */}
        {actionAlert && (
          <div className={`vouchers-alert ${actionAlert.type}`}>
            {actionAlert.type === 'success' ? (
              <CheckCircle2 size={16} />
            ) : (
              <AlertCircle size={16} />
            )}
            <span>{actionAlert.message}</span>
          </div>
        )}

        {/* Nội dung chính Modal */}
        <div className="vouchers-content">
          {loading ? (
            <div className="vouchers-loading" role="status">
              <div className="vouchers-spinner" />
              <p>Đang tải thông tin ưu đãi...</p>
            </div>
          ) : activeTab === 'KHO' ? (
            /* TAB 1: KHO VOUCHER KHÁCH HÀNG */
            <div className="vouchers-grid-list">
              {cartSubtotal === null && filteredActiveVouchers.some(v => Number(v.minimum_amount) > 0) && (
                <div className="cart-price-feedback vouchers-price-feedback" role="status">
                  {cartPriceError ? 'Chưa kiểm tra được giá trị giỏ hàng.' : 'Đang kiểm tra giá trị giỏ hàng…'}
                  {onRetryCartPrice && <button type="button" onClick={onRetryCartPrice}>Thử lại</button>}
                </div>
              )}
              {loadError ? (
                <div className="vouchers-empty-state">
                  <p role="alert">Không tải được danh sách voucher.</p>
                  <button type="button" className="vouchers-shop-now-btn" onClick={loadData}>Thử lại</button>
                </div>
              ) : filteredActiveVouchers.length === 0 ? (
                <div className="vouchers-empty-state">
                  <Gift size={52} strokeWidth={1.3} />
                  <h3>Chưa tìm thấy voucher phù hợp</h3>
                  <p>
                    Các mã giảm giá mới đang được FuniStore chuẩn bị. Bạn hãy ghé lại sau nhé!
                  </p>
                  {onOpenStore && (
                    <button
                      type="button"
                      className="vouchers-shop-now-btn"
                      onClick={() => {
                        closeWallet()
                        onOpenStore()
                      }}
                    >
                      Dạo xem sản phẩm ngay
                    </button>
                  )}
                </div>
              ) : (
                filteredActiveVouchers.map((voucher) => {
                  const minAmt = Number(voucher.minimum_amount || 0)
                  const maxDisc = Number(voucher.maximum_discount || 0)
                  const pct = Number(voucher.discount_percent || 0)
                  const is500kSpecial = voucher.code === 'FUNI500K' || voucher.code === 'NEP500K' || maxDisc >= 500000
                  const type = voucher.voucher_type || 'ORDER'
                  const memberTier = MEMBERSHIP_MILESTONES[voucher.customer_tier || 'VIP_DIAMOND']?.label
                  const fixedDiscount = type !== 'PRODUCT' && maxDisc > 0 && minAmt * pct >= maxDisc * 100
                  const missingAmount = cartSubtotal === null ? 0 : minAmt - cartSubtotal
                  const checkingMinimum = cartSubtotal === null && minAmt > 0

                  return (
                    <article
                      className={`voucher-card ${is500kSpecial ? 'voucher-card--highlight' : ''}`}
                      key={voucher.id}
                    >
                      {/* Cột trái: Giá trị giảm */}
                      <div className="voucher-left-col">
                        {is500kSpecial && (
                          <span className="voucher-ribbon-tag">Hot Funi</span>
                        )}
                        <div className="voucher-discount-val">
                          {fixedDiscount || ((!pct || pct <= 0) && maxDisc > 0) ? (
                            <>
                              <span className="unit">Giảm</span>
                              <strong>{formatPrice(maxDisc).replace('₫', '')}</strong>
                              <span className="currency">₫</span>
                            </>
                          ) : (
                            <>
                              <span className="unit">Giảm</span>
                              <strong>{pct}%</strong>
                            </>
                          )}
                        </div>
                        <span className="voucher-type-label">MÃ GIẢM GIÁ</span>
                      </div>

                      {/* Rãnh răng cưa ngăn cách phong cách vé voucher */}
                      <div className="voucher-ticket-divider">
                        <div className="notch notch-top" />
                        <div className="dashed-line" />
                        <div className="notch notch-bottom" />
                      </div>

                      {/* Cột phải: Thông tin & Nút hành động */}
                      <div className="voucher-right-col">
                        <div className="voucher-body">
                          <h4 className="voucher-code-title">{voucher.code}</h4>
                          <p className="voucher-condition-text">
                            {type === 'VIP' ? `Dành cho thành viên${memberTier ? ` ${memberTier}` : ''}`
                              : type === 'PRODUCT' ? `${VOUCHER_TYPE_LABELS.PRODUCT} — sản phẩm #${voucher.product_id}`
                              : VOUCHER_TYPE_LABELS.ORDER}
                          </p>
                          <p className="voucher-condition-text">
                            {minAmt > 0
                              ? `Áp dụng cho đơn hàng từ ${formatPrice(minAmt)}`
                              : 'Áp dụng cho mọi giá trị đơn hàng'}
                            {maxDisc > 0 && !fixedDiscount && (
                              <span className="voucher-max-hint">
                                {' '}(Giảm tối đa {formatPrice(maxDisc)})
                              </span>
                            )}
                            {(!maxDisc || maxDisc === 0) && pct > 0 && (
                              <span className="voucher-max-hint" style={{ color: '#059669', fontWeight: 600 }}>
                                {' '}(Không giới hạn số tiền giảm)
                              </span>
                            )}
                          </p>
                          {missingAmount > 0 && (
                            <p className="voucher-condition-text voucher-shortfall">
                              Chưa đủ điều kiện. Mua thêm {formatPrice(missingAmount)} để dùng mã.
                            </p>
                          )}
                          <span className="voucher-expiry">
                            <Clock size={12} /> HSD: {voucher.end_date?.slice(0, 10)}
                          </span>
                        </div>

                        <div className="voucher-footer-row">
                          <button
                            type="button"
                            className="voucher-use-btn"
                            disabled={checkingMinimum || missingAmount > 0}
                            onClick={() => handleApplyNow(voucher)}
                          >
                            <span>Dùng ngay</span>
                            <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })
              )}
            </div>
          ) : activeTab === 'DUYET' ? (
            /* TAB 2: QUẢN TRỊ DUYỆT VOUCHER CỬA HÀNG */
            <div className="vouchers-admin-view">
              <div className="vouchers-admin-banner">
                <Store size={20} />
                <div>
                  <strong>Phê duyệt Vouchers Cửa Hàng trong tháng</strong>
                  <p>
                    Voucher do nhân viên/cửa hàng đề xuất sẽ ở trạng thái chờ duyệt. Sau khi
                    Admin phê duyệt, voucher sẽ tự động mở trong Kho Voucher của khách hàng.
                  </p>
                </div>
              </div>

              {pendingVouchers.length === 0 ? (
                <div className="vouchers-empty-state">
                  <CheckCircle2 size={46} color="#2b8a3e" />
                  <h3>Không có voucher nào đang chờ duyệt</h3>
                  <p>Tất cả các voucher đề xuất đã được xử lý hoặc đã vào kho.</p>
                </div>
              ) : (
                <div className="vouchers-approval-table-wrap">
                  <table className="vouchers-approval-table">
                    <thead>
                      <tr>
                        <th>Mã Voucher</th>
                        <th>Chương trình / Mô tả</th>
                        <th>Mức giảm</th>
                        <th>Đơn tối thiểu</th>
                        <th>Thời hạn</th>
                        <th>Trạng thái</th>
                        <th>Thao tác Admin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingVouchers.map((v) => (
                        <tr key={v.id}>
                          <td>
                            <strong className="code-badge">{v.code}</strong>
                          </td>
                          <td>
                            <strong>{v.program_name}</strong>
                            <p className="sub-desc">{v.program_description}</p>
                          </td>
                          <td>
                            <span className="discount-tag">
                              Giảm {Number(v.discount_percent)}%
                              {v.maximum_discount ? ` (tối đa ${formatPrice(v.maximum_discount)})` : ''}
                            </span>
                          </td>
                          <td>{formatPrice(v.minimum_amount)}</td>
                          <td>
                            <span className="date-hint">
                              {v.start_date?.slice(0, 10)} → {v.end_date?.slice(0, 10)}
                            </span>
                          </td>
                          <td>
                            <span className="status-badge pending">Chờ Admin duyệt</span>
                          </td>
                          <td>
                            <div className="admin-actions-cell">
                              <button
                                type="button"
                                className="admin-approve-btn"
                                disabled={processingId === v.id}
                                onClick={() => handleApprove(v.id)}
                              >
                                <Check size={14} />
                                {processingId === v.id ? 'Đang duyệt...' : 'Duyệt vào Kho'}
                              </button>
                              <button
                                type="button"
                                className="admin-reject-btn"
                                disabled={processingId === v.id}
                                onClick={() => handleReject(v.id)}
                              >
                                <X size={14} />
                                Từ chối
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Danh sách các voucher khác trong hệ thống */}
              <div className="vouchers-all-list-section">
                <h3 className="section-title">
                  <Layers size={16} /> Toàn bộ voucher trong hệ thống ({adminVouchers.length})
                </h3>
                <div className="vouchers-mini-table-wrap">
                  <table className="vouchers-approval-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Mã</th>
                        <th>Chương trình</th>
                        <th>Đơn tối thiểu</th>
                        <th>Lượt dùng</th>
                        <th>Trạng thái</th>
                        <th>Xử lý</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminVouchers.map((v) => (
                        <tr key={v.id}>
                          <td>#{v.id}</td>
                          <td>
                            <strong>{v.code}</strong>
                          </td>
                          <td>{v.program_name}</td>
                          <td>{formatPrice(v.minimum_amount)}</td>
                          <td>
                            {v.used_quantity} / {v.quantity}
                          </td>
                          <td>
                            <span className={`status-badge ${v.approval_state?.toLowerCase()}`}>
                              {v.approval_state === 'ACTIVE'
                                ? 'Đang hoạt động'
                                : v.approval_state === 'ARCHIVED'
                                ? 'Vô hiệu hóa'
                                : v.approval_state === 'PENDING_APPROVAL'
                                ? 'Chờ duyệt'
                                : v.approval_state === 'EXPIRED'
                                ? 'Đã hết hạn'
                                : v.approval_state === 'EXHAUSTED'
                                ? 'Đã hết'
                                : v.approval_state === 'SCHEDULED'
                                ? 'Chưa đến hạn'
                                : 'Đã tạm ngừng'}
                            </span>
                          </td>
                          <td>
                            {v.approval_state === 'PENDING_APPROVAL' ? (
                              <button
                                type="button"
                                className="table-quick-btn approve"
                                onClick={() => handleApprove(v.id)}
                              >
                                Duyệt
                              </button>
                            ) : ['ACTIVE', 'SCHEDULED'].includes(v.approval_state) ? (
                              <button
                                type="button"
                                className="table-quick-btn reject"
                                onClick={() => handleReject(v.id)}
                              >
                                Ngừng
                              </button>
                            ) : v.approval_state === 'EXHAUSTED' ? (
                              <span className="date-hint">Đã hết lượt</span>
                            ) : v.approval_state === 'ARCHIVED' ? (
                              <span className="date-hint">Đã vô hiệu hóa</span>
                            ) : (
                              <button
                                type="button"
                                className="table-quick-btn approve"
                                onClick={() => handleApprove(v.id)}
                              >
                                Mở lại
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* TAB 3: TẠO VOUCHER MỚI CHO CỬA HÀNG */
            <div className="vouchers-create-view">
              <div className="vouchers-create-intro">
                <Sparkles size={20} />
                <div>
                  <h4>Phát hành voucher theo hạng thành viên</h4>
                  <p>
                    {isAdmin
                      ? 'Bạn đang đăng nhập với tư cách Quản trị viên (Admin). Bạn có thể phê duyệt trực tiếp voucher vào Kho hoặc lưu nháp.'
                      : 'Voucher do cửa hàng tạo sẽ được gửi tới Admin để phê duyệt trước khi khách hàng có thể sử dụng.'}
                  </p>
                </div>
              </div>

              <form className="vouchers-create-form" onSubmit={handleCreateSubmit}>
                <p>Chọn hạng khách được sử dụng voucher. Phần trăm giảm do bạn nhập.</p>
                <label htmlFor="create-voucher-tier">Hạng thành viên áp dụng</label>
                <select id="create-voucher-tier" value={createTier} onChange={event => setCreateForm({ ...createForm, customerTier: event.target.value })}>
                  {Object.entries(VIP_TIER_LABELS).map(([tier, label]) => <option key={tier} value={tier}>{label}</option>)}
                </select>
                <div className="form-grid">
                  <div className="form-group">
                    <label>
                      Tên chương trình ưu đãi <i>*</i>
                    </label>
                    <input
                      type="text"
                      placeholder="VD: Ưu đãi Đơn Hàng Lớn FuniStore"
                      value={createForm.programName}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, programName: e.target.value })
                      }
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="create-voucher-code">Mã voucher</label>
                    <input id="create-voucher-code" type="text" value={createForm.code} maxLength={50} required
                      placeholder={`VD: ${memberVoucherCode(createTier)}-THANG12`}
                      onChange={e => setCreateForm({ ...createForm, code: e.target.value.toUpperCase() })} />
                  </div>

                  <div className="form-group">
                    <label>Phần trăm giảm giá (%) <i>*</i></label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={createForm.discountPercent}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          discountPercent: e.target.value,
                        })
                      }
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Đơn hàng tối thiểu (₫) <i>*</i></label>
                    <input
                      type="number"
                      min="0"
                      step="50000"
                      placeholder="5000000"
                      value={createForm.minimumAmount}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          minimumAmount: e.target.value,
                        })
                      }
                      required
                    />
                    <small className="field-hint">
                      VD: 5.000.000₫ để khách mua trên 5 triệu mới được giảm
                    </small>
                  </div>

                  <div className="form-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={!createForm.hasMaxDiscount}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            hasMaxDiscount: !e.target.checked,
                            maximumDiscount: !e.target.checked ? (createForm.maximumDiscount || 1000000) : ''
                          })
                        }
                      />
                      <span>Không giới hạn mức giảm tối đa (Giảm đủ {createForm.discountPercent}% giá trị đơn)</span>
                    </label>
                    {createForm.hasMaxDiscount && (
                      <div style={{ marginTop: '8px' }}>
                        <label style={{ fontSize: '0.85rem' }}>Số tiền giảm tối đa (₫)</label>
                        <input
                          type="number"
                          step="50000"
                          placeholder="VD: 1000000"
                          value={createForm.maximumDiscount}
                          onChange={(e) =>
                            setCreateForm({
                              ...createForm,
                              maximumDiscount: e.target.value ? Number(e.target.value) : '',
                            })
                          }
                          required={createForm.hasMaxDiscount}
                        />
                        <small className="field-hint">
                          Đơn hàng dù tính theo % cao hơn cũng chỉ giảm tối đa số tiền này.
                        </small>
                      </div>
                    )}
                    
                  </div>

                  <div className="form-group">
                    <label>Số lượng phát hành</label>
                    <input
                      type="number"
                      min="1"
                      value={createForm.quantity}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          quantity: Number(e.target.value),
                        })
                      }
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Ngày bắt đầu áp dụng</label>
                    <input
                      type="text"
                      value={createForm.startDate}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, startDate: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Ngày hết hạn</label>
                    <input
                      type="text"
                      value={createForm.endDate}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, endDate: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="form-group full-width">
                  <label>Mô tả chi tiết ưu đãi</label>
                  <textarea
                    rows={2}
                    placeholder="Mô tả quyền lợi và đối tượng khách hàng áp dụng..."
                    value={createForm.description}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, description: e.target.value })
                    }
                  />
                </div>

                {isAdmin && (
                  <div className="form-checkbox-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={createForm.autoApprove}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, autoApprove: e.target.checked })
                        }
                      />
                      <span>
                        <strong>Duyệt ngay vào Kho Voucher</strong> (Bỏ qua bước chờ duyệt)
                      </span>
                    </label>
                  </div>
                )}

                <div className="form-actions-row">
                  <button
                    type="button"
                    className="cancel-btn"
                    onClick={() => setActiveTab('KHO')}
                  >
                    Hủy bỏ
                  </button>
                  <button type="submit" className="submit-btn" disabled={creating}>
                    <Plus size={16} />
                    {creating
                      ? 'Đang lưu...'
                      : isAdmin && createForm.autoApprove
                      ? 'Tạo và Mở Vào Kho'
                      : 'Gửi Đề Xuất Chờ Admin Duyệt'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}

