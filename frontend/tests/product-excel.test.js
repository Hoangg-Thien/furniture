import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import {
  normalizeExcelKey,
  parseActiveInput,
  parseNumberInput,
  parseProductExcelFile,
  parseProductRows,
} from '../src/lib/productExcel.js'

const sampleCategories = [
  { id: 1, name: 'Sofa & Ghế thư giãn' },
  { id: 2, name: 'Bàn ăn' },
  { id: 3, name: 'Giường ngủ' },
]

test('normalizes Vietnamese text, formatted numbers, and active flags cleanly', () => {
  assert.equal(normalizeExcelKey('Tên Sản Phẩm (VNĐ)'), 'ten san pham vnd')
  assert.equal(normalizeExcelKey('Đơn vị tính'), 'don vi tinh')

  assert.equal(parseNumberInput('14.500.000₫'), 14500000)
  assert.equal(parseNumberInput('16,5'), 16.5)
  assert.equal(parseNumberInput(8), 8)
  assert.equal(parseNumberInput(''), null)
  assert.ok(Number.isNaN(parseNumberInput('abc')))

  assert.equal(parseActiveInput('Đang bán'), true)
  assert.equal(parseActiveInput('Tạm ẩn'), false)
  assert.equal(parseActiveInput(0), false)
  assert.equal(parseActiveInput('linh-tinh'), null)
})

test('parses Vietnamese Excel headers, matches categories accent-insensitively, and flags row errors', () => {
  const result = parseProductRows([
    {
      'Tên sản phẩm': 'Sofa góc chữ L Milan',
      'Danh mục': 'sofa va ghe thu gian',
      'Đơn vị tính': 'Bộ',
      'Giá bán': '14.500.000₫',
      'Tồn kho': 5,
      'Trạng thái': 'Đang bán',
      'SKU': 'SF-MILAN-99',
      'Khối lượng (kg)': '78,5',
      'Bảo hành (tháng)': 24,
    },
    {
      'Tên sản phẩm': '',
      'Danh mục': 'Danh mục lạ',
      'Giá bán': -100,
      'Tồn kho': '2.5',
      'SKU': 'SF-MILAN-99',
    },
  ], sampleCategories)

  assert.equal(result.rows.length, 2)
  assert.equal(result.validCount, 1)
  assert.equal(result.errorCount, 1)

  const first = result.rows[0]
  assert.equal(first.isValid, true)
  assert.equal(first.categoryId, 1)
  assert.equal(first.categoryName, 'Sofa & Ghế thư giãn')
  assert.equal(first.sellingPrice, 14500000)
  assert.equal(first.quantity, 5)
  assert.equal(first.weightKg, 78.5)
  assert.equal(first.warrantyMonths, 24)
  assert.equal(first.isActive, true)

  const second = result.rows[1]
  assert.equal(second.isValid, false)
  assert.match(second.errors.join(' | '), /Thiếu tên sản phẩm/)
  assert.match(second.errors.join(' | '), /Không tìm thấy danh mục/)
  assert.match(second.errors.join(' | '), /Giá bán/)
  assert.match(second.errors.join(' | '), /Số lượng tồn/)
  assert.match(second.errors.join(' | '), /bị trùng trong file/)
})

test('reads an actual .xlsx binary workbook buffer end-to-end', async () => {
  const sheet = XLSX.utils.json_to_sheet([
    {
      'Tên sản phẩm': 'Bàn ăn gỗ sồi',
      'Mã danh mục': 2,
      'Đơn vị tính': 'Bộ',
      'Giá bán': 8900000,
      'Tồn kho': 4,
      'Trạng thái': 'Tạm ẩn',
    },
  ])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet, 'SanPham')
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  const fakeFile = {
    name: 'products.xlsx',
    arrayBuffer: async () => bytes,
  }

  const parsed = await parseProductExcelFile(fakeFile, sampleCategories)
  assert.equal(parsed.validCount, 1)
  assert.equal(parsed.errorCount, 0)
  assert.equal(parsed.rows[0].name, 'Bàn ăn gỗ sồi')
  assert.equal(parsed.rows[0].categoryId, 2)
  assert.equal(parsed.rows[0].isActive, false)
})
