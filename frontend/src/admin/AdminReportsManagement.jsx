import { useState, useEffect } from 'react'
import { adminErrorMessage } from './adminDisplay'
import { getApiBaseUrl, getApiHeaders } from '../lib/apiConfig'
import { productImageUrl } from '../lib/productImages'
import { formatProductUnit } from '../lib/productUnits.js'
import {
  chartTicks,
  formatDong,
  productSalesRows,
  salesColumns,
  salesModes,
  salesYearRange
} from './productSalesReport.js'
import {
  FileSpreadsheet,
  FileText,
  Flame,
  Package,
  PackageX,
  RefreshCw,
  Tag
} from 'lucide-react'

// Năm hiện tại theo giờ Việt Nam (UTC+7).
const currentYear = Number(new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 4))
// Màu cố định theo hạng 1-5 để bảng, biểu đồ và chú thích khớp nhau.
const productColors = ['#0F766E', '#C2410C', '#A16207', '#4338CA', '#64748B']

// Gọi một endpoint thống kê và đọc JSON.
async function fetchStatistics(path, signal) {
  const response = await fetch(`${getApiBaseUrl()}/api/admin/statistics/${path}`, { headers: getApiHeaders(), signal })
  if (!response.ok) throw new Error('Không tải được báo cáo. Vui lòng kiểm tra kết nối và quyền truy cập rồi thử lại.')
  return response.json()
}

// Hiện thống kê sản phẩm theo Tháng/Quý/Năm và các bảng bán chạy, tồn kho, voucher.
export default function AdminReportsManagement() {
  const [attempt, setAttempt] = useState(0)

  // Thống kê sản phẩm theo kỳ: mở trang là chế độ Quý của năm hiện tại.
  const [salesMode, setSalesMode] = useState('quarter')
  const [salesYear, setSalesYear] = useState(currentYear)
  const [selectedProductId, setSelectedProductId] = useState('all')
  // Top 5 do backend trả về, kèm kỳ đã tải để không vẽ dữ liệu kỳ cũ lên cột của kỳ mới.
  const [sales, setSales] = useState({ key: '', products: [] })
  const [salesLoading, setSalesLoading] = useState(true)
  const [salesError, setSalesError] = useState('')
  const salesKey = `${salesMode}-${salesYear}`
  const salesPending = salesLoading || (!salesError && sales.key !== salesKey)
  const [fromYear, toYear] = salesYearRange(salesMode, salesYear)
  const columns = salesColumns(salesMode, salesYear)
  const topSales = (sales.key === salesKey ? sales.products : [])
    .map((product, index) => ({ ...product, color: productColors[index] }))
  const selectedProduct = topSales.find(product => String(product.productId) === selectedProductId)
  const chartProducts = selectedProduct ? [selectedProduct] : topSales
  const ticks = chartTicks(Math.max(0, ...chartProducts.flatMap(product => product.quantities)))
  const chartTop = ticks[ticks.length - 1]
  const periodName = salesModes[salesMode]
  const yearLabel = fromYear === toYear ? `năm ${salesYear}` : `${fromYear}–${toYear}`

  // Dữ liệu 3 tab bên dưới
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [topProducts, setTopProducts] = useState([])
  const [topProductLimit, setTopProductLimit] = useState(5)
  const [showAllTopProducts, setShowAllTopProducts] = useState(false)
  const [topPage, setTopPage] = useState(0)
  const visibleTopProducts = showAllTopProducts ? topProducts : topProducts.slice(0, topProductLimit)
  const topPageCount = Math.max(1, Math.ceil(visibleTopProducts.length / 10))
  const [deadStock, setDeadStock] = useState([])
  const [deadStockPage, setDeadStockPage] = useState(0)
  const deadStockPageCount = Math.max(1, Math.ceil(deadStock.length / 10))
  const [voucherReport, setVoucherReport] = useState([])
  const [activeTab, setActiveTab] = useState('topSelling') // 'topSelling' | 'deadStock' | 'vouchers'

  // Tải Top 5 của kỳ đang xem; backend đã gom theo tháng/quý/năm.
  useEffect(() => {
    const controller = new AbortController()
    async function loadSales() {
      setSalesLoading(true)
      setSalesError('')
      try {
        const products = await fetchStatistics(`product-sales?period=${salesMode}&year=${salesYear}`, controller.signal)
        if (!Array.isArray(products)) throw new Error('Dữ liệu báo cáo không hợp lệ. Vui lòng thử lại.')
        if (!controller.signal.aborted) setSales({ key: `${salesMode}-${salesYear}`, products })
      } catch (err) {
        if (!controller.signal.aborted) setSalesError(adminErrorMessage(err, 'Không thể kết nối máy chủ.'))
      } finally {
        if (!controller.signal.aborted) setSalesLoading(false)
      }
    }
    loadSales()
    return () => controller.abort()
  }, [salesMode, salesYear, attempt])

  // Tải dữ liệu 3 tab (không phụ thuộc kỳ đang xem).
  useEffect(() => {
    const controller = new AbortController()
    async function loadData() {
      setLoading(true)
      setError('')
      try {
        // Older running backends interpret limit=0 as the default five rows.
        const [topRes, deadRes, voucherRes] = await Promise.all(['top-products?limit=2147483647',
          'dead-stock?limit=2147483647', 'voucher-efficiency'].map(path => fetchStatistics(path, controller.signal)))
        if (![topRes, deadRes, voucherRes].every(Array.isArray)) {
          throw new Error('Dữ liệu báo cáo không hợp lệ. Vui lòng thử lại.')
        }
        if (controller.signal.aborted) return
        setTopProducts(topRes)
        setTopPage(0)
        setDeadStock(deadRes)
        setDeadStockPage(0)
        setVoucherReport(voucherRes)
      } catch (err) {
        if (!controller.signal.aborted) setError(adminErrorMessage(err, 'Không thể kết nối máy chủ.'))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadData()
    return () => controller.abort()
  }, [attempt])

  // Xuất bảng Top 5 đang xem ra file Excel, tạo ngay trên trình duyệt.
  async function handleExportExcel() {
    const title = `Top 5 sản phẩm theo ${periodName.toLowerCase()} - ${yearLabel}`
    const XLSX = await import('xlsx')
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(productSalesRows(topSales, columns, title)), 'Top 5')
    XLSX.writeFile(workbook, `Top5_san_pham_${salesMode}_${fromYear === toYear ? salesYear : `${fromYear}-${toYear}`}.xlsx`)
  }

  // Xuất PDF bằng hộp thoại in của trình duyệt (chọn "Lưu dưới dạng PDF"); tiêu đề trang thành tên file gợi ý.
  function handleExportPdf() {
    const pageTitle = document.title
    document.title = `Top5_san_pham_${salesMode}_${fromYear === toYear ? salesYear : `${fromYear}-${toYear}`}`
    window.print()
    document.title = pageTitle
  }

  // Định dạng tiền tệ VND
  const formatCurrency = (val) => {
    if (val === null || val === undefined) return '0 ₫'
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val)
  }

  const chartQuantity = chartProducts.reduce((sum, product) => sum + product.totalQuantity, 0)
  const chartRevenue = chartProducts.reduce((sum, product) => sum + product.totalRevenue, 0)

  return (
    <div className="admin-reports-view" aria-busy={loading || salesLoading}>
      <div className="admin-page-header">
        <div>
          <div className="admin-breadcrumb">
            Bán Hàng & Dòng Tiền &gt; <span>Thống kê & Báo cáo</span>
          </div>
          <h1 className="admin-page-title">Trung tâm phân tích & báo cáo doanh thu</h1>
        </div>
        <div className="admin-header-actions">
          <button
            className="admin-btn admin-btn-secondary"
            onClick={() => setAttempt(value => value + 1)}
            disabled={loading || salesLoading}
            title="Làm mới số liệu"
          >
            <RefreshCw size={16} className={loading || salesLoading ? 'admin-spin' : ''} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Thống kê sản phẩm theo kỳ: một khung dọc gồm điều khiển, số liệu, biểu đồ và bảng */}
      <section className="admin-sales-panel" aria-labelledby="sales-title">
        <header className="admin-sales-head">
          <div>
            <h2 className="admin-sales-title" id="sales-title">Thống kê sản phẩm theo {periodName.toLowerCase()}</h2>
            <p className="admin-sales-desc">Top 5 theo số lượng bán • {yearLabel} • Chỉ tính đơn đã giao</p>
          </div>
          <div className="admin-sales-exports">
            <button type="button" className="admin-sales-export" onClick={handleExportExcel}
              disabled={salesLoading || !!salesError || topSales.length === 0}>
              <FileSpreadsheet size={16} />
              <span>Xuất Excel</span>
            </button>
            <button type="button" className="admin-sales-export" onClick={handleExportPdf}
              disabled={salesLoading || !!salesError || topSales.length === 0}>
              <FileText size={16} />
              <span>Xuất PDF</span>
            </button>
          </div>
        </header>

        <div className="admin-sales-toolbar">
          <div className="admin-sales-modes" role="group" aria-label="Thống kê theo">
            {Object.entries(salesModes).map(([mode, label]) => (
              <button key={mode} type="button" aria-pressed={salesMode === mode} onClick={() => setSalesMode(mode)}>{label}</button>
            ))}
          </div>
          <label className="admin-sales-field">
            <span>{salesMode === 'year' ? 'Giai đoạn' : 'Năm'}</span>
            <select value={salesYear} onChange={event => setSalesYear(Number(event.target.value))}>
              {Array.from({ length: 6 }, (_, index) => currentYear - index).map(year => <option key={year} value={year}>{salesMode === 'year' ? `${year - 4} – ${year}` : year}</option>)}
            </select>
          </label>
          <label className="admin-sales-field">
            <span>Sản phẩm</span>
            <select value={selectedProduct ? selectedProductId : 'all'} onChange={event => setSelectedProductId(event.target.value)}>
              <option value="all">Tất cả</option>
              {topSales.map(product => <option key={product.productId} value={product.productId}>{product.productName}</option>)}
            </select>
          </label>
        </div>

        <dl className="admin-sales-stats">
          <div>
            <dt>Đang xem</dt>
            <dd>{selectedProduct ? selectedProduct.productName : 'Cả Top 5'}</dd>
          </div>
          <div>
            <dt>Tổng số lượng</dt>
            <dd>{chartQuantity}</dd>
          </div>
          <div>
            <dt>{selectedProduct ? 'Doanh thu' : 'Doanh thu Top 5'}</dt>
            <dd>{formatDong(chartRevenue)}</dd>
          </div>
        </dl>

        {salesPending ? <p className="admin-sales-empty" role="status">Đang tải thống kê...</p>
          : salesError ? <div className="admin-sales-empty" role="alert">
            <p>{salesError}</p>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>
          </div>
          : topSales.length === 0 ? <p className="admin-sales-empty">Chưa có đơn đã giao trong {yearLabel}.</p>
          : <>
            <div className="admin-sales-body">
              {/* Bảng Top 5: màu ở ô hạng trùng màu cột trên biểu đồ, thay cho chú thích riêng */}
              <div className="admin-table-responsive">
                <table className="admin-sales-table">
                  <thead>
                    <tr>
                      <th scope="col">Sản phẩm</th>
                      {columns.map(column => <th key={column} scope="col">{column}</th>)}
                      <th scope="col">Tổng cộng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topSales.map((product, index) => (
                      <tr key={product.productId} className={selectedProduct?.productId === product.productId ? 'is-selected' : undefined}>
                        <th scope="row">
                          <span className="admin-sales-rank" style={{ backgroundColor: product.color }}>{index + 1}</span>
                          <span>
                            <span className="admin-sales-name">{product.productName}</span>
                            <span className="admin-sales-meta">
                              Đã bán {product.totalQuantity} •{' '}
                              <button type="button" className="admin-sales-link" onClick={() => setSelectedProductId(String(product.productId))}>Xem trên biểu đồ</button>
                            </span>
                          </span>
                        </th>
                        {product.revenues.map((revenue, columnIndex) => <td key={columns[columnIndex]}>{formatDong(revenue)}</td>)}
                        <td>{formatDong(product.totalRevenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Biểu đồ cột nhóm: số lượng bán của từng sản phẩm trong mỗi kỳ */}
              <figure className="admin-sales-chart">
                <figcaption>Số lượng bán theo {periodName.toLowerCase()} • {yearLabel}</figcaption>
                <div className="admin-sales-plot" role="img" aria-label={`Biểu đồ số lượng bán theo ${periodName.toLowerCase()}, ${yearLabel}`}>
                  {ticks.map(tick => (
                    <div key={tick} className="admin-sales-gridline" style={{ bottom: `${tick / chartTop * 100}%` }}><span>{tick}</span></div>
                  ))}
                  <div className="admin-sales-groups">
                    {columns.map((column, columnIndex) => (
                      <div key={column} className="admin-sales-group">
                        {chartProducts.map(product => (
                          <span key={product.productId} className="admin-sales-bar"
                            style={{ height: `${product.quantities[columnIndex] / chartTop * 100}%`, backgroundColor: product.color }}
                            title={`${product.productName} • ${column}: ${product.quantities[columnIndex]}`} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="admin-sales-xlabels">{columns.map(column => <span key={column}>{column}</span>)}</div>
              </figure>
            </div>
          </>}
      </section>

      {loading ? <p role="status">Đang tải báo cáo...</p>
        : error ? <div role="alert"><p>{error}</p><button className="admin-btn admin-btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></div>
        : <>

      {/* Vùng Báo Cáo Chuyên Sâu dạng Tabs */}
      <div className="admin-reports-detail-section">
        <p>Số liệu bán chạy và hiệu quả voucher được tính tích lũy. Tồn kho lấy theo số lượng hiện tại.</p>
        <div className="admin-reports-tab-nav">
          <button
            className={`admin-report-tab ${activeTab === 'topSelling' ? 'active' : ''}`}
            onClick={() => setActiveTab('topSelling')}
          >
            <Flame size={16} />
            <span>Sản phẩm bán chạy</span>
          </button>
          <button
            className={`admin-report-tab ${activeTab === 'deadStock' ? 'active' : ''}`}
            onClick={() => setActiveTab('deadStock')}
          >
            <PackageX size={16} />
            <span>Hàng tồn lâu ngày</span>
          </button>
          <button
            className={`admin-report-tab ${activeTab === 'vouchers' ? 'active' : ''}`}
            onClick={() => setActiveTab('vouchers')}
          >
            <Tag size={16} />
            <span>Hiệu quả khuyến mãi & voucher</span>
          </button>
        </div>

        {/* Nội dung Tab 1: Top bán chạy */}
        {activeTab === 'topSelling' && (
          <div className="admin-report-tab-body">
            <div className="admin-report-product-toolbar">
              <div className="admin-report-product-caption">
                <strong>{showAllTopProducts ? 'Tất cả sản phẩm' : `${topProductLimit} sản phẩm bán chạy nhất`}</strong>
                <span>{showAllTopProducts ? 'Bao gồm sản phẩm chưa phát sinh bán hàng' : 'Xếp hạng theo số lượng đã bán'}</span>
              </div>
              <div className="admin-report-product-options" role="group" aria-label="Số sản phẩm hiển thị">
                {[5, 10, 20].map(limit => <button key={limit} type="button"
                  aria-pressed={!showAllTopProducts && topProductLimit === limit}
                  onClick={() => { setTopProductLimit(limit); setShowAllTopProducts(false); setTopPage(0) }}>{limit} sản phẩm</button>)}
                <button type="button" aria-pressed={showAllTopProducts} onClick={() => { setShowAllTopProducts(true); setTopPage(0) }}>Tất cả</button>
              </div>
            </div>
            <div className="admin-table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th style={{ width: 60, textAlign: 'center' }}>Hạng</th>
                    <th>Sản phẩm nội thất</th>
                    <th style={{ textAlign: 'center' }}>Đơn vị tính</th>
                    <th style={{ textAlign: 'right' }}>Số lượng đã bán</th>
                    <th style={{ textAlign: 'right' }}>Doanh số tích lũy</th>
                    <th style={{ textAlign: 'center' }}>Tồn kho hiện tại</th>
                    <th style={{ textAlign: 'center' }}>Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTopProducts.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '24px', color: '#64748B' }}>
                        Chưa có dữ liệu sản phẩm bán ra
                      </td>
                    </tr>
                  ) : (
                    visibleTopProducts.slice(topPage * 10, (topPage + 1) * 10).map((p, index) => (
                      <tr key={p.productId || index}>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`admin-rank-badge rank-${topPage * 10 + index + 1}`}>{topPage * 10 + index + 1}</span>
                        </td>
                        <td>
                          <div className="admin-product-cell">
                            {p.imageUrl ? (
                              <img src={productImageUrl(p.imageUrl)} alt={p.productName} className="admin-product-thumb" />
                            ) : (
                              <div className="admin-product-placeholder">
                                <Package size={18} />
                              </div>
                            )}
                            <div>
                              <div className="admin-product-cell-name">{p.productName}</div>
                              <div className="admin-product-cell-id">Mã SP: #{p.productId}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>{formatProductUnit(p.unit)}</td>
                        <td style={{ textAlign: 'right', color: '#0F766E' }}>
                          {p.soldQuantity ?? 0} {formatProductUnit(p.unit)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {formatCurrency(p.totalRevenue)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={p.currentStock <= 5 ? 'admin-badge admin-badge-danger' : 'admin-badge admin-badge-success'}>
                            {p.currentStock ?? 0}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="admin-badge admin-badge-primary">{p.soldQuantity > 0 ? 'Đã bán' : 'Chưa bán'}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'topSelling' && visibleTopProducts.length > 0 && <nav aria-label="Phân trang sản phẩm báo cáo" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: 16 }}>
          <span>{visibleTopProducts.length} sản phẩm · Trang {topPage + 1}/{topPageCount}</span>
          <button type="button" className="admin-btn admin-btn-outline" disabled={topPage === 0 || loading} onClick={() => setTopPage(value => value - 1)}>Trước</button>
          <button type="button" className="admin-btn admin-btn-outline" disabled={topPage + 1 >= topPageCount || loading} onClick={() => setTopPage(value => value + 1)}>Sau</button>
        </nav>}

        {/* Nội dung Tab 2: Hàng tồn chậm */}
        {activeTab === 'deadStock' && (
          <div className="admin-report-tab-body">
            <div className="admin-report-product-toolbar">
              <div className="admin-report-product-caption">
                <span>{deadStock.length} sản phẩm còn tồn kho · {deadStock.filter(item => item.daysSinceLastSold == null).length} sản phẩm chưa từng bán</span>
                <span>Hiển thị toàn bộ sản phẩm đang bán còn tồn kho, ưu tiên sản phẩm chưa từng bán.</span>
              </div>
            </div>
            <div className="admin-table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Sản phẩm ứ đọng</th>
                    <th style={{ textAlign: 'center' }}>Đơn vị tính</th>
                    <th style={{ textAlign: 'center' }}>Tồn kho</th>
                    <th style={{ textAlign: 'right' }}>Đơn giá niêm yết</th>
                    <th style={{ textAlign: 'right' }}>Giá trị tồn vốn đọng</th>
                    <th style={{ textAlign: 'center' }}>Số ngày chưa bán</th>
                    <th style={{ textAlign: 'center' }}>Khuyến nghị đề xuất</th>
                  </tr>
                </thead>
                <tbody>
                  {deadStock.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '24px', color: '#64748B' }}>
                        Không có sản phẩm đang bán còn tồn kho.
                      </td>
                    </tr>
                  ) : (
                    deadStock.slice(deadStockPage * 10, (deadStockPage + 1) * 10).map((item, idx) => {
                      const totalDeadValue = (item.currentStock || 0) * Number(item.sellingPrice || 0)
                      return (
                        <tr key={item.productId || idx}>
                          <td>
                            <div className="admin-product-cell">
                              {item.imageUrl ? (
                                <img src={productImageUrl(item.imageUrl)} alt={item.productName} className="admin-product-thumb" />
                              ) : (
                                <div className="admin-product-placeholder">
                                  <Package size={18} />
                                </div>
                              )}
                              <div>
                                <div className="admin-product-cell-name">{item.productName}</div>
                                <div className="admin-product-cell-id">Mã SP: #{item.productId}</div>
                              </div>
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>{formatProductUnit(item.unit)}</td>
                          <td style={{ textAlign: 'center', color: '#EF4444' }}>
                            {item.currentStock}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {formatCurrency(item.sellingPrice)}
                          </td>
                          <td style={{ textAlign: 'right', color: '#D97706' }}>
                            {formatCurrency(totalDeadValue)}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="admin-badge admin-badge-warning">
                              {item.daysSinceLastSold == null ? 'Chưa từng bán' : `${item.daysSinceLastSold} ngày`}
                            </span>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="admin-badge admin-badge-accent">
                              Tạo Voucher giảm giá 15% - 20%
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'deadStock' && deadStock.length > 0 && <nav aria-label="Phân trang hàng tồn ứ đọng" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: 16 }}>
          <span>{deadStock.length} sản phẩm · Trang {deadStockPage + 1}/{deadStockPageCount}</span>
          <button type="button" className="admin-btn admin-btn-outline" disabled={deadStockPage === 0 || loading} onClick={() => setDeadStockPage(value => value - 1)}>Trước</button>
          <button type="button" className="admin-btn admin-btn-outline" disabled={deadStockPage + 1 >= deadStockPageCount || loading} onClick={() => setDeadStockPage(value => value + 1)}>Sau</button>
        </nav>}

        {/* Nội dung Tab 3: Hiệu quả khuyến mãi */}
        {activeTab === 'vouchers' && (
          <div className="admin-report-tab-body">
            <div className="admin-table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Mã Voucher</th>
                    <th>Chương trình khuyến mãi</th>
                    <th style={{ textAlign: 'center' }}>Mức chiết khấu</th>
                    <th style={{ textAlign: 'center' }}>Đã sử dụng</th>
                    <th style={{ textAlign: 'center' }}>Tổng phát hành</th>
                    <th style={{ textAlign: 'center' }}>Tỉ lệ kích hoạt</th>
                    <th style={{ textAlign: 'right' }}>Tổng ngân sách đã giảm</th>
                  </tr>
                </thead>
                <tbody>
                  {voucherReport.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '24px', color: '#64748B' }}>
                        Chưa có voucher nào phát sinh lượt sử dụng
                      </td>
                    </tr>
                  ) : (
                    voucherReport.map((v, idx) => {
                      const used = v.usedQuantity || 0
                      const total = v.totalQuantity || 1
                      const pct = Math.round((used / total) * 100)
                      return (
                        <tr key={v.voucherId || idx}>
                          <td>
                            <span className="admin-voucher-code-tag">{v.voucherCode}</span>
                          </td>
                          <td>
                            <strong>{v.programName}</strong>
                          </td>
                          <td style={{ textAlign: 'center', color: '#0F766E' }}>
                            {v.discountPercent}%
                          </td>
                          <td style={{ textAlign: 'center' }}>{used}</td>
                          <td style={{ textAlign: 'center' }}>{v.totalQuantity}</td>
                          <td style={{ textAlign: 'center' }}>
                            <div className="admin-cat-progress-track" style={{ width: 100, margin: '0 auto 4px' }}>
                              <div
                                className="admin-cat-progress-fill"
                                style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: '#3B82F6' }}
                              ></div>
                            </div>
                            <span style={{ fontSize: '0.8rem', color: '#64748B' }}>{pct}%</span>
                          </td>
                          <td style={{ textAlign: 'right', color: '#EF4444' }}>
                            {formatCurrency(v.totalDiscountGiven)}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      </>}
    </div>
  )
}
