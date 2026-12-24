import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, SearchCheck } from 'lucide-react'
import { getApiBaseUrl, getApiHeaders } from '../lib/apiConfig'
import { canAccessModule } from '../lib/adminPermissions'
import { accountRoleLabel, adminErrorMessage, orderStatusLabel } from './adminDisplay'
import { matchesAdvanced } from './advancedSearch'
import AdminDataTable from './AdminDataTable'
import AdvancedSearchPanel from './AdvancedSearchPanel'
import { ADMIN_MODULES } from './AdminSidebar'
import { ADV_FIELDS as ORDER_FIELDS } from './AdminOrderManagement'
import { ADV_FIELDS as INVOICE_FIELDS } from './AdminInvoiceManagement'
import { ADV_FIELDS as CUSTOMER_FIELDS } from './AdminCustomerManagement'
import { ADV_FIELDS as PRODUCT_FIELDS } from './AdminProductManagement'
import { ADV_FIELDS as SUPPLIER_FIELDS } from './AdminSupplierManagement'
import { ADV_FIELDS as USER_FIELDS } from './AdminUserManagement'
import { ADV_FIELDS as STAFF_FIELDS } from './AdminStaffManagement'
import { ADV_FIELDS as CONTACT_FIELDS } from './AdminContactManagement'
import { ADV_FIELDS as CATEGORY_FIELDS } from './AdminCategoryManagement'
import { ADV_FIELDS as PROMOTION_FIELDS } from './AdminPromotionManagement'

const PAGE_SIZE = 10
const money = value => `${Number(value || 0).toLocaleString('vi-VN')} đ`
const date = value => value ? new Date(value).toLocaleDateString('vi-VN') : '—'
const active = value => value ? 'Đang hoạt động' : 'Đã khóa'
const selling = value => value ? 'Đang bán' : 'Đã ẩn'
const visible = value => value ? 'Đang dùng' : 'Đã ẩn'
const contactStatus = value => ({ PENDING: 'Chờ xử lý', IN_PROGRESS: 'Đang xử lý', RESOLVED: 'Đã giải quyết' })[value] || 'Chưa xác định'
const promotionStatus = value => ({ ACTIVE: 'Đã kích hoạt', DRAFT: 'Bản nháp', INACTIVE: 'Tạm dừng' })[value] || 'Chưa xác định'
const col = (key, label, render, align) => ({ key, label, render, align })

// Mỗi loại dữ liệu dùng API danh sách và ô tìm của trang quản lý tương ứng.
// openable: trang đích mở được đúng bản ghi; local: API trả hết dữ liệu nên lọc tại chỗ.
const SOURCES = {
  products: {
    openable: true,
    fields: [...PRODUCT_FIELDS, { key: 'price', label: 'Giá bán (đ)', type: 'number' }],
    columns: [col('id', 'Mã'), col('name', 'Tên sản phẩm'), col('categoryName', 'Danh mục'), col('sellingPrice', 'Giá bán', money, 'right'), col('quantity', 'Tồn kho', undefined, 'right'), col('isActive', 'Trạng thái', selling)],
  },
  orders: {
    openable: true,
    fields: [...ORDER_FIELDS, { key: 'date', label: 'Ngày đặt', type: 'date' }],
    columns: [col('id', 'Mã đơn'), col('customerName', 'Người nhận'), col('phone', 'Số điện thoại'), col('orderDate', 'Ngày đặt', date), col('staffName', 'Nhân viên xử lý'), col('totalAmount', 'Tổng tiền', money, 'right'), col('status', 'Trạng thái', orderStatusLabel)],
  },
  invoices: {
    fields: [...INVOICE_FIELDS, { key: 'date', label: 'Ngày thanh toán', type: 'date' }],
    columns: [col('invoiceCode', 'Mã hóa đơn'), col('orderId', 'Mã đơn'), col('customerName', 'Tên khách'), col('phone', 'Số điện thoại'), col('paymentDate', 'Ngày thanh toán', date), col('finalAmount', 'Thành tiền', money, 'right')],
  },
  customers: {
    fields: CUSTOMER_FIELDS,
    columns: [col('id', 'Mã'), col('fullName', 'Họ tên'), col('phone', 'Số điện thoại'), col('email', 'Email'), col('address', 'Địa chỉ'), col('totalOrders', 'Số đơn', undefined, 'right'), col('totalSpent', 'Tổng chi tiêu', money, 'right')],
  },
  suppliers: {
    fields: SUPPLIER_FIELDS,
    columns: [col('id', 'Mã'), col('name', 'Tên nhà cung cấp'), col('phone', 'Số điện thoại'), col('email', 'Email'), col('address', 'Địa chỉ'), col('totalReceiptsCount', 'Số phiếu nhập', undefined, 'right')],
  },
  promotions: {
    local: true,
    fields: PROMOTION_FIELDS,
    columns: [col('id', 'Mã'), col('name', 'Tên chiến dịch'), col('voucherCodes', 'Mã voucher', codes => codes.join(', ') || '—'), col('startDate', 'Ngày bắt đầu', date), col('endDate', 'Ngày kết thúc', date), col('status', 'Trạng thái', promotionStatus)],
  },
  categories: {
    local: true,
    fields: CATEGORY_FIELDS,
    columns: [col('id', 'Mã'), col('name', 'Tên danh mục'), col('description', 'Mô tả'), col('productCount', 'Số sản phẩm', undefined, 'right'), col('isActive', 'Trạng thái', visible)],
  },
  staff: {
    fields: STAFF_FIELDS,
    columns: [col('id', 'Mã'), col('fullName', 'Họ tên'), col('username', 'Tên đăng nhập'), col('phone', 'Số điện thoại'), col('email', 'Email'), col('handledOrdersCount', 'Đơn đã xử lý', undefined, 'right'), col('isActive', 'Trạng thái', active)],
  },
  users: {
    fields: USER_FIELDS,
    columns: [col('id', 'Mã'), col('username', 'Tên đăng nhập'), col('role', 'Vai trò', accountRoleLabel), col('createdAt', 'Ngày tạo', date), col('isActive', 'Trạng thái', active)],
  },
  contacts: {
    openable: true,
    fields: CONTACT_FIELDS,
    columns: [col('id', 'Mã'), col('fullName', 'Họ tên'), col('phone', 'Số điện thoại'), col('message', 'Nội dung'), col('createdAt', 'Ngày gửi', date), col('status', 'Trạng thái', contactStatus)],
  },
}

async function getJson(path, signal) {
  const response = await fetch(`${getApiBaseUrl()}/api/admin/${path}`, { headers: getApiHeaders(), signal })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Không thể tải kết quả (HTTP ${response.status})`)
  return data
}

// Trả { rows, total } của một trang kết quả.
async function search(type, adv, page, signal) {
  const source = SOURCES[type]
  // shortcut: API liên hệ trả tối đa 500 dòng, cần phân trang phía server khi vượt quá.
  const params = new URLSearchParams({ ...(source.local ? {} : adv), page, size: PAGE_SIZE, limit: 500 })
  let data = await getJson(`${type}?${params}`, signal)
  if (!Array.isArray(data)) return { rows: data.content, total: data.totalElements }
  if (type === 'promotions') {
    const vouchers = await getJson('promotions/vouchers', signal)
    data = data.map(p => ({ ...p, voucherCodes: vouchers.filter(v => v.promotionProgramId === p.id).map(v => v.code) }))
  }
  if (source.local) data = data.filter(item => matchesAdvanced(item, adv, source.fields))
  return { rows: data.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), total: data.length }
}

// Trang tìm kiếm nâng cao: chọn loại dữ liệu, kết hợp nhiều điều kiện và xem kết quả ở một chỗ.
export default function AdminAdvancedSearch({ currentUser, onNavigateModule }) {
  const types = ADMIN_MODULES.filter(m => SOURCES[m.id] && canAccessModule(currentUser, m.id))
  const [query, setQuery] = useState({ type: types[0].id, adv: {}, page: 0 })
  const [result, setResult] = useState({ rows: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const source = SOURCES[query.type]
  const typeName = types.find(t => t.id === query.type).name

  // Đổi câu tìm thì xóa kết quả cũ ngay để không vẽ dòng của loại này bằng cột của loại khác.
  const run = (next) => {
    setResult({ rows: [], total: 0 })
    setError('')
    setLoading(true)
    setQuery(next)
  }

  useEffect(() => {
    const controller = new AbortController()
    search(query.type, query.adv, query.page, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult(data) })
      .catch(err => { if (!controller.signal.aborted) setError(adminErrorMessage(err, 'Không thể tải kết quả tìm kiếm.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query])

  const columns = source.openable
    ? [...source.columns, { key: 'open', label: 'Thao tác', align: 'center', render: (_, row) => (
      <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" aria-label={`Xem chi tiết mã ${row.id}`} onClick={() => onNavigateModule(query.type, row.id)}>Xem</button>
    ) }]
    : source.columns

  return (
    <div className="admin-module-wrapper">
      <div className="admin-page-header" style={{ marginBottom: '20px' }}>
        <h2 className="admin-page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
          <SearchCheck size={22} />
          <span>Tìm Kiếm Nâng Cao</span>
        </h2>
        <p style={{ margin: '4px 0 0', color: 'var(--admin-text-muted)', fontSize: '0.88rem' }}>
          Chọn loại dữ liệu, nhập một hoặc nhiều điều kiện rồi bấm Áp dụng. Gõ không dấu vẫn tìm được.
        </p>
      </div>

      <div className="order-status-tabs-wrapper" style={{ flexWrap: 'wrap' }} role="group" aria-label="Loại dữ liệu cần tìm">
        {types.map(({ id, name, icon: Icon }) => (
          <button key={id} type="button" className={`admin-status-tab ${id === query.type ? 'active' : ''}`} aria-pressed={id === query.type} onClick={() => { if (id !== query.type) run({ type: id, adv: {}, page: 0 }) }}>
            <Icon size={14} />
            <span>{name}</span>
          </button>
        ))}
      </div>

      <div className="admin-card" style={{ padding: '14px 16px', margin: '16px 0', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <AdvancedSearchPanel key={query.type} defaultOpen fields={source.fields} onApply={adv => run({ ...query, adv, page: 0 })} />
      </div>

      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <strong role="status">{loading ? 'Đang tìm...' : error ? 'Chưa có kết quả' : `Tìm thấy ${result.total} kết quả`}</strong>
          <button type="button" className="admin-btn admin-btn-outline" onClick={() => onNavigateModule(query.type)}>
            <span>Mở trang {typeName}</span>
            <ArrowRight size={14} />
          </button>
        </div>
        {error ? (
          <div className="modal-alert-error" role="alert" style={{ margin: '0 16px 16px' }}>
            <AlertCircle size={18} /> <span>{error}</span>{' '}
            <button type="button" className="admin-btn admin-btn-outline" onClick={() => run({ ...query })}>Thử lại</button>
          </div>
        ) : (
          <AdminDataTable
            columns={columns}
            data={result.rows}
            loading={loading}
            emptyMessage="Không có bản ghi nào khớp. Hãy bớt điều kiện hoặc chọn “Khớp một trong các điều kiện”."
            pagination={{
              currentPage: query.page + 1,
              pageSize: PAGE_SIZE,
              totalItems: result.total,
              totalPages: Math.ceil(result.total / PAGE_SIZE),
              onPageChange: page => run({ ...query, page: page - 1 }),
            }}
          />
        )}
      </div>
    </div>
  )
}
