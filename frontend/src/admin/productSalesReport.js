// Nhãn cột, trục biểu đồ và file Excel cho bảng Top 5 (backend đã gom Tháng / Quý / Năm và chọn Top 5).
export const salesModes = { month: 'Tháng', quarter: 'Quý', year: 'Năm' }

// Khoảng năm đang xem (cho tiêu đề và tên file): chế độ Năm là 5 năm gần nhất.
export const salesYearRange = (mode, year) => mode === 'year' ? [year - 4, year] : [year, year]

// Tên các cột của bảng và các nhóm cột của biểu đồ.
export function salesColumns(mode, year) {
  if (mode === 'month') return Array.from({ length: 12 }, (_, index) => `T${index + 1}`)
  if (mode === 'quarter') return ['Q1', 'Q2', 'Q3', 'Q4']
  return Array.from({ length: 5 }, (_, index) => String(year - 4 + index))
}

// 5 mốc trục dọc cách đều, mốc cao nhất luôn >= giá trị lớn nhất (vd max 21 → 0, 6, 12, 18, 24).
export function chartTicks(maxValue) {
  const step = Math.max(1, Math.ceil(maxValue / 4))
  return [0, 1, 2, 3, 4].map(index => index * step)
}

// Tiền theo kiểu 750.000đ.
export const formatDong = value => `${Math.round(Number(value) || 0).toLocaleString('vi-VN')}đ`

const escapeXml = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]))

// Tạo file Excel (XML Spreadsheet 2003, cùng định dạng với file xuất của backend) từ bảng đang xem.
export function productSalesWorkbook(products, columns, title) {
  const cell = value => typeof value === 'number'
    ? `<Cell><Data ss:Type="Number">${value}</Data></Cell>`
    : `<Cell><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`
  const rows = [
    [title],
    ['STT', 'Sản phẩm', 'Đã bán', ...columns, 'Tổng cộng'],
    ...products.map((product, index) => [index + 1, product.productName, product.totalQuantity, ...product.revenues, product.totalRevenue])
  ]
  return '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n'
    + '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
    + `<Worksheet ss:Name="Top 5"><Table>${rows.map(row => `<Row>${row.map(cell).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`
}
