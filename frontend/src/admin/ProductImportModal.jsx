import { useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X
} from 'lucide-react'
import { adminErrorMessage } from './adminDisplay'
import { getApiBaseUrl, getApiHeaders } from '../lib/apiConfig'
import { downloadProductExcelTemplate, parseProductExcelFile } from '../lib/productExcel'

const currencyFormatter = new Intl.NumberFormat('vi-VN')

function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${currencyFormatter.format(value)} ₫`
}

// Hộp thoại nhập hàng loạt sản phẩm từ file Excel (.xlsx, .xls, .csv) có xem trước và báo lỗi từng dòng.
export default function ProductImportModal({ categories, onClose, onImported }) {
  const fileInputRef = useRef(null)
  const [selectedFileName, setSelectedFileName] = useState('')
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState('')
  const [rows, setRows] = useState([])
  const [onlyShowErrors, setOnlyShowErrors] = useState(false)
  const [skipInvalid, setSkipInvalid] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [downloadingTemplate, setDownloadingTemplate] = useState(false)

  const summary = useMemo(() => {
    const validCount = rows.filter((row) => row.isValid).length
    return {
      total: rows.length,
      valid: validCount,
      error: rows.length - validCount
    }
  }, [rows])

  const displayedRows = useMemo(() => {
    if (!onlyShowErrors) return rows
    return rows.filter((row) => !row.isValid)
  }, [rows, onlyShowErrors])

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true)
    setParseError('')
    try {
      await downloadProductExcelTemplate(categories)
    } catch (err) {
      setParseError(adminErrorMessage(err, 'Không thể tạo file mẫu Excel'))
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const processFile = async (file) => {
    if (!file) return
    const lowerName = file.name.toLowerCase()
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls') && !lowerName.endsWith('.csv')) {
      setParseError('Vui lòng chọn file định dạng .xlsx, .xls hoặc .csv')
      return
    }

    setParsing(true)
    setParseError('')
    setSubmitError('')
    setOnlyShowErrors(false)
    setSelectedFileName(file.name)

    try {
      const result = await parseProductExcelFile(file, categories)
      if (result.rows.length === 0) {
        setRows([])
        setParseError('Không tìm thấy dòng sản phẩm nào có dữ liệu trong file Excel.')
      } else if (result.rows.length > 500) {
        setRows([])
        setParseError(`File có ${result.rows.length} dòng, vượt quá giới hạn tối đa 500 sản phẩm mỗi lần nhập.`)
      } else {
        setRows(result.rows)
      }
    } catch (err) {
      setRows([])
      setParseError(adminErrorMessage(err, 'Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng.'))
    } finally {
      setParsing(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDrop = (e) => {
    e.preventDefault()
    if (parsing || submitting) return
    const file = e.dataTransfer?.files?.[0]
    if (file) processFile(file)
  }

  const handleSubmit = async () => {
    if (rows.length === 0 || submitting) return
    if (summary.valid === 0) {
      setSubmitError('Không có dòng hợp lệ nào để nhập vào hệ thống.')
      return
    }
    if (!skipInvalid && summary.error > 0) {
      setSubmitError('Vui lòng sửa các dòng lỗi hoặc chọn "Bỏ qua dòng lỗi, chỉ nhập dòng hợp lệ".')
      return
    }

    setSubmitting(true)
    setSubmitError('')
    try {
      const payloadRows = rows.map((row) => ({
        rowNumber: row.rowNumber,
        name: row.name,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        unit: row.unit,
        sellingPrice: row.sellingPrice,
        quantity: row.quantity,
        description: row.description,
        imageUrl: row.imageUrl,
        isActive: row.isActive,
        sku: row.sku,
        brand: row.brand,
        origin: row.origin,
        material: row.material,
        dimensions: row.dimensions,
        weightKg: row.weightKg,
        color: row.color,
        warrantyMonths: row.warrantyMonths,
        careInstructions: row.careInstructions,
        detailedDescription: row.detailedDescription,
      }))

      const res = await fetch(`${getApiBaseUrl()}/api/admin/products/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getApiHeaders()
        },
        body: JSON.stringify({
          rows: payloadRows,
          skipInvalid
        })
      })
      const data = await res.json().catch(() => ({}))

      if (Array.isArray(data.errors) && data.errors.length > 0 && (!res.ok || data.importedCount === 0)) {
        const errorMap = new Map()
        data.errors.forEach((errItem) => {
          const prev = errorMap.get(errItem.rowNumber) || []
          prev.push(errItem.message)
          errorMap.set(errItem.rowNumber, prev)
        })
        setRows((prevRows) => prevRows.map((row) => {
          const serverMessages = errorMap.get(row.rowNumber)
          if (!serverMessages) return row
          const merged = Array.from(new Set([...row.errors, ...serverMessages]))
          return { ...row, errors: merged, isValid: false }
        }))
        setSubmitError(`Phát hiện ${data.errors.length} dòng chưa hợp lệ từ máy chủ. Vui lòng kiểm tra các dòng báo đỏ bên dưới.`)
        return
      }

      if (!res.ok) {
        throw new Error(data.error || 'Không thể nhập danh sách sản phẩm')
      }

      onImported?.(data)
    } catch (err) {
      setSubmitError(adminErrorMessage(err, 'Lỗi khi gửi dữ liệu nhập sản phẩm'))
    } finally {
      setSubmitting(false)
    }
  }

  const canSubmit = rows.length > 0 && summary.valid > 0 && (skipInvalid || summary.error === 0) && !submitting && !parsing

  return (
    <div className="admin-modal-backdrop" onClick={onClose}>
      <div
        className="admin-modal-card large"
        style={{ maxWidth: '1040px', width: '94vw' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-excel-modal-title"
      >
        <div className="admin-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="modal-icon-badge success">
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <h3 id="import-excel-modal-title" className="modal-title">Nhập sản phẩm hàng loạt từ Excel</h3>
              <p className="modal-subtitle">
                Hỗ trợ file .xlsx, .xls, .csv (tối đa 500 sản phẩm/lần) — tự động khớp tên danh mục và kiểm tra dữ liệu trước khi lưu.
              </p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Đóng hộp thoại">
            <X size={18} />
          </button>
        </div>

        <div className="admin-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Hướng dẫn & Nút tải file mẫu */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: '10px',
              background: '#F8FAFC',
              border: '1px solid #E2E8F0'
            }}
          >
            <div style={{ fontSize: '0.84rem', color: '#334155', lineHeight: 1.5 }}>
              <strong>Các cột bắt buộc:</strong> <code>Tên sản phẩm</code>, <code>Danh mục</code> (hoặc <code>Mã danh mục</code>), <code>Đơn vị tính</code>, <code>Giá bán</code>, <code>Tồn kho</code>.<br />
              <span style={{ color: '#64748B', fontSize: '0.8rem' }}>
                Cột tùy chọn: <code>Mô tả</code>, <code>Link ảnh</code>, <code>Trạng thái</code> và thông số chi tiết (<code>SKU</code>, <code>Thương hiệu</code>, <code>Chất liệu</code>, <code>Kích thước</code>, <code>Bảo hành (tháng)</code>...).
              </span>
            </div>

            <button
              type="button"
              className="admin-btn admin-btn-outline"
              onClick={handleDownloadTemplate}
              disabled={downloadingTemplate}
            >
              <Download size={15} />
              <span>{downloadingTemplate ? 'Đang tạo...' : 'Tải file mẫu (.xlsx)'}</span>
            </button>
          </div>

          {/* Vùng chọn / kéo thả file */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => !parsing && !submitting && fileInputRef.current?.click()}
            style={{
              border: '2px dashed #CBD5E1',
              borderRadius: '10px',
              padding: '20px 16px',
              textAlign: 'center',
              background: '#FFFFFF',
              cursor: parsing || submitting ? 'not-allowed' : 'pointer'
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => processFile(e.target.files?.[0])}
            />
            <Upload size={24} style={{ color: '#059669', marginBottom: '6px' }} />
            <div style={{ fontWeight: 600, fontSize: '0.92rem', color: '#0F172A' }}>
              {parsing
                ? 'Đang đọc và kiểm tra dữ liệu Excel...'
                : selectedFileName
                  ? `Đã chọn: ${selectedFileName} (bấm để chọn file khác)`
                  : 'Kéo thả file Excel vào đây hoặc bấm để chọn từ máy'}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '4px' }}>
              Định dạng hỗ trợ: .xlsx, .xls, .csv
            </div>
          </div>

          {(parseError || submitError) && (
            <div className="modal-alert-error" role="alert">
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span>{parseError || submitError}</span>
            </div>
          )}

          {/* Bảng xem trước dữ liệu */}
          {rows.length > 0 && (
            <>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#F1F5F9', fontSize: '0.82rem', fontWeight: 600 }}>
                    Tổng: {summary.total} dòng
                  </span>
                  <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#ECFDF5', color: '#047857', fontSize: '0.82rem', fontWeight: 600 }}>
                    Hợp lệ: {summary.valid}
                  </span>
                  {summary.error > 0 && (
                    <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#FEF2F2', color: '#DC2626', fontSize: '0.82rem', fontWeight: 600 }}>
                      Có lỗi: {summary.error}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', fontSize: '0.84rem' }}>
                  {summary.error > 0 && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#DC2626', fontWeight: 500 }}>
                      <input
                        type="checkbox"
                        checked={onlyShowErrors}
                        onChange={(e) => setOnlyShowErrors(e.target.checked)}
                      />
                      Chỉ hiện dòng lỗi
                    </label>
                  )}
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={skipInvalid}
                      onChange={(e) => setSkipInvalid(e.target.checked)}
                    />
                    Bỏ qua dòng lỗi, chỉ nhập các dòng hợp lệ
                  </label>
                </div>
              </div>

              <div className="table-responsive" style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th style={{ width: '58px' }}>Dòng</th>
                      <th>Tên sản phẩm</th>
                      <th>Danh mục</th>
                      <th style={{ width: '80px' }}>ĐVT</th>
                      <th style={{ width: '125px', textAlign: 'right' }}>Giá bán</th>
                      <th style={{ width: '80px', textAlign: 'right' }}>Tồn</th>
                      <th style={{ width: '105px' }}>Trạng thái</th>
                      <th>Kiểm tra dữ liệu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedRows.map((row) => (
                      <tr key={row.rowNumber} style={!row.isValid ? { background: '#FEF2F2' } : undefined}>
                        <td>#{row.rowNumber}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0F172A' }}>{row.name || '—'}</div>
                          {(row.sku || row.brand) && (
                            <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                              {[row.sku && `SKU: ${row.sku}`, row.brand].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td>{row.categoryName || (row.categoryId ? `#${row.categoryId}` : '—')}</td>
                        <td>{row.unit}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatPrice(row.sellingPrice)}</td>
                        <td style={{ textAlign: 'right' }}>{row.quantity ?? '—'}</td>
                        <td>
                          <span className={`admin-status-pill ${row.isActive ? 'active' : 'inactive'}`}>
                            {row.isActive ? 'Đang bán' : 'Tạm ẩn'}
                          </span>
                        </td>
                        <td>
                          {row.isValid ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#059669', fontSize: '0.82rem', fontWeight: 600 }}>
                              <CheckCircle2 size={14} /> Hợp lệ
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#DC2626', fontSize: '0.8rem', fontWeight: 600 }}>
                              <AlertCircle size={14} style={{ flexShrink: 0 }} />
                              <span>{row.errors.join('; ')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="admin-modal-footer">
          <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose} disabled={submitting}>
            Đóng
          </button>
          <button
            type="button"
            className="admin-btn admin-btn-accent"
            onClick={handleSubmit}
            disabled={!canSubmit}
          >
            <Upload size={16} />
            <span>
              {submitting
                ? 'Đang nhập sản phẩm...'
                : summary.valid > 0
                  ? `Nhập ${summary.valid} sản phẩm hợp lệ`
                  : 'Nhập dữ liệu'}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
