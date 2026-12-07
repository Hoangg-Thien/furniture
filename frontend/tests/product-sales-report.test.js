// Kiểm tra nhãn cột, trục biểu đồ và file Excel của bảng Top 5 (phần gom số liệu đã chuyển sang backend).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartTicks, formatDong, productSalesWorkbook, salesColumns, salesYearRange } from '../src/admin/productSalesReport.js'

test('month, quarter and year modes build matching columns', () => {
  assert.equal(salesColumns('month', 2026).length, 12)
  assert.deepEqual(salesColumns('quarter', 2026), ['Q1', 'Q2', 'Q3', 'Q4'])
  assert.deepEqual(salesColumns('year', 2026), ['2022', '2023', '2024', '2025', '2026'])
  assert.deepEqual(salesYearRange('year', 2026), [2022, 2026])
  assert.deepEqual(salesYearRange('quarter', 2026), [2026, 2026])
})

test('axis ticks and money format', () => {
  assert.deepEqual(chartTicks(21), [0, 6, 12, 18, 24])
  assert.deepEqual(chartTicks(0), [0, 1, 2, 3, 4])
  assert.equal(formatDong(750000), '750.000đ')
})

test('excel export escapes product names', () => {
  const xml = productSalesWorkbook([{ productName: 'Bàn & <Ghế>', totalQuantity: 2, revenues: [1, 2], totalRevenue: 3 }], ['Q1', 'Q2'], 'Top 5')
  assert.match(xml, /Bàn &amp; &lt;Ghế&gt;/)
  assert.match(xml, /<Data ss:Type="Number">3<\/Data>/)
})
