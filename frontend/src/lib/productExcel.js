// Chuẩn hóa chuỗi tiếng Việt để so khớp tiêu đề cột Excel và tên danh mục không phân biệt dấu/hoa thường.
export function normalizeExcelKey(value) {
  return String(value ?? '')
    .trim()
    .replace(/&/g, ' va ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const COLUMN_ALIASES = {
  name: ['ten san pham', 'san pham', 'name', 'product name', 'ten'],
  categoryId: ['ma danh muc', 'id danh muc', 'category id', 'categoryid'],
  categoryName: ['danh muc', 'loai noi that', 'loai san pham', 'category', 'category name', 'categoryname'],
  unit: ['don vi tinh', 'don vi', 'dvt', 'unit'],
  sellingPrice: ['gia ban', 'gia ban vnd', 'gia niem yet', 'don gia', 'selling price', 'sellingprice', 'price'],
  quantity: ['so luong', 'ton kho', 'so luong ton', 'ton', 'quantity', 'qty', 'stock'],
  description: ['mo ta', 'mo ta ngan', 'description', 'desc'],
  imageUrl: ['link anh', 'url anh', 'hinh anh', 'anh dai dien', 'image url', 'imageurl', 'image'],
  isActive: ['trang thai', 'hien thi', 'dang ban', 'is active', 'isactive', 'active', 'status'],
  sku: ['sku', 'ma sku', 'ma san pham'],
  brand: ['thuong hieu', 'hang', 'brand'],
  origin: ['xuat xu', 'origin'],
  material: ['chat lieu', 'material'],
  dimensions: ['kich thuoc', 'dimensions', 'size'],
  weightKg: ['khoi luong', 'khoi luong kg', 'can nang', 'weight kg', 'weightkg', 'weight'],
  color: ['mau sac', 'mau', 'color'],
  warrantyMonths: ['bao hanh', 'bao hanh thang', 'thoi gian bao hanh', 'warranty months', 'warrantymonths', 'warranty'],
  careInstructions: ['huong dan bao quan', 'bao quan', 'care instructions', 'careinstructions'],
  detailedDescription: ['mo ta chi tiet', 'chi tiet san pham', 'detailed description', 'detaileddescription'],
}

const HEADER_TO_FIELD = Object.entries(COLUMN_ALIASES).reduce((acc, [field, aliases]) => {
  aliases.forEach((alias) => {
    acc[alias] = field
  })
  return acc
}, {})

export function parseNumberInput(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') return null
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : NaN
  }
  const text = String(rawValue)
    .trim()
    .replace(/[₫đvnđvnd\s]/gi, '')
  if (!text) return null

  // Nếu có dạng 14.500.000 hoặc 14,500,000 -> bỏ dấu phân cách hàng nghìn.
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(text)) {
    const num = Number(text.replace(/[.,]/g, ''))
    return Number.isFinite(num) ? num : NaN
  }

  // Hỗ trợ dấu phẩy thập phân kiểu Việt Nam (vd: "16,5")
  const normalized = text.includes(',') && !text.includes('.')
    ? text.replace(',', '.')
    : text.replace(/,/g, '')
  const num = Number(normalized)
  return Number.isFinite(num) ? num : NaN
}

export function parseActiveInput(rawValue) {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') return true
  if (typeof rawValue === 'boolean') return rawValue
  if (typeof rawValue === 'number') return rawValue !== 0

  const normalized = normalizeExcelKey(rawValue)
  if (['true', '1', 'co', 'yes', 'y', 'active', 'dang ban', 'mo ban', 'hien thi', 'hien'].includes(normalized)) {
    return true
  }
  if (['false', '0', 'khong', 'no', 'n', 'inactive', 'hidden', 'tam an', 'an', 'ngung ban', 'tam ngung'].includes(normalized)) {
    return false
  }
  return null
}

function mapRawRowFields(rawRow) {
  const mapped = {}
  Object.entries(rawRow || {}).forEach(([header, value]) => {
    const field = HEADER_TO_FIELD[normalizeExcelKey(header)]
    if (field && mapped[field] === undefined) {
      mapped[field] = value
    }
  })
  return mapped
}

function isRowEmpty(mapped) {
  return Object.values(mapped).every((value) => value === null || value === undefined || String(value).trim() === '')
}

function cleanText(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

// Chuyển đổi và kiểm tra dữ liệu từng dòng đọc từ Excel dựa trên danh sách danh mục hiện có.
export function parseProductRows(rawRows, categories = []) {
  const categoryById = new Map()
  const categoryByName = new Map()
  categories.forEach((cat) => {
    if (cat?.id != null) categoryById.set(Number(cat.id), cat)
    if (cat?.name) {
      const key = normalizeExcelKey(cat.name)
      if (key && !categoryByName.has(key)) categoryByName.set(key, cat)
    }
  })

  const parsedRows = []
  const seenSkus = new Set()

  rawRows.forEach((rawRow, index) => {
    const rowNumber = index + 2
    const mapped = mapRawRowFields(rawRow)
    if (isRowEmpty(mapped)) return

    const errors = []
    const name = cleanText(mapped.name)
    if (!name) {
      errors.push('Thiếu tên sản phẩm')
    } else if (name.length > 200) {
      errors.push('Tên sản phẩm vượt quá 200 ký tự')
    }

    const rawCategoryId = parseNumberInput(mapped.categoryId)
    const rawCategoryName = cleanText(mapped.categoryName)
    let matchedCategory = null

    if (rawCategoryId !== null) {
      if (!Number.isInteger(rawCategoryId) || rawCategoryId <= 0) {
        errors.push('Mã danh mục phải là số nguyên dương')
      } else {
        matchedCategory = categoryById.get(rawCategoryId) || null
        if (!matchedCategory) {
          errors.push(`Mã danh mục ${rawCategoryId} không tồn tại`)
        }
      }
    } else if (rawCategoryName) {
      matchedCategory = categoryByName.get(normalizeExcelKey(rawCategoryName)) || null
      if (!matchedCategory) {
        errors.push(`Không tìm thấy danh mục "${rawCategoryName}"`)
      }
    } else {
      errors.push('Thiếu danh mục hoặc mã danh mục')
    }

    const unit = cleanText(mapped.unit) || 'Cái'
    if (unit.length > 50) {
      errors.push('Đơn vị tính vượt quá 50 ký tự')
    }

    const sellingPrice = parseNumberInput(mapped.sellingPrice)
    if (sellingPrice === null || !Number.isInteger(sellingPrice) || sellingPrice < 1 || sellingPrice > 10_000_000_000) {
      errors.push('Giá bán phải là số nguyên từ 1 đến 10.000.000.000')
    }

    const quantity = parseNumberInput(mapped.quantity)
    if (quantity === null || !Number.isInteger(quantity) || quantity < 0 || quantity > 1_000_000) {
      errors.push('Số lượng tồn phải là số nguyên từ 0 đến 1.000.000')
    }

    const isActive = parseActiveInput(mapped.isActive)
    if (isActive === null) {
      errors.push('Trạng thái không hợp lệ (dùng: Đang bán / Tạm ẩn)')
    }

    const weightKg = parseNumberInput(mapped.weightKg)
    if (weightKg !== null && (Number.isNaN(weightKg) || weightKg < 0)) {
      errors.push('Khối lượng (kg) phải là số >= 0')
    }

    const warrantyMonths = parseNumberInput(mapped.warrantyMonths)
    if (warrantyMonths !== null && (!Number.isInteger(warrantyMonths) || warrantyMonths < 0)) {
      errors.push('Bảo hành (tháng) phải là số nguyên >= 0')
    }

    const sku = cleanText(mapped.sku)
    if (sku) {
      if (sku.length > 50) {
        errors.push('Mã SKU vượt quá 50 ký tự')
      } else {
        const skuKey = sku.toLowerCase()
        if (seenSkus.has(skuKey)) {
          errors.push(`Mã SKU "${sku}" bị trùng trong file`)
        }
        seenSkus.add(skuKey)
      }
    }

    parsedRows.push({
      rowNumber,
      name,
      categoryId: matchedCategory ? matchedCategory.id : (Number.isInteger(rawCategoryId) ? rawCategoryId : null),
      categoryName: matchedCategory ? matchedCategory.name : rawCategoryName,
      unit,
      sellingPrice: sellingPrice !== null && !Number.isNaN(sellingPrice) ? sellingPrice : null,
      quantity: Number.isInteger(quantity) ? quantity : null,
      description: cleanText(mapped.description) || null,
      imageUrl: cleanText(mapped.imageUrl) || null,
      isActive: isActive ?? true,
      sku: sku || null,
      brand: cleanText(mapped.brand) || null,
      origin: cleanText(mapped.origin) || null,
      material: cleanText(mapped.material) || null,
      dimensions: cleanText(mapped.dimensions) || null,
      weightKg: weightKg !== null && !Number.isNaN(weightKg) ? weightKg : null,
      color: cleanText(mapped.color) || null,
      warrantyMonths: Number.isInteger(warrantyMonths) ? warrantyMonths : null,
      careInstructions: cleanText(mapped.careInstructions) || null,
      detailedDescription: cleanText(mapped.detailedDescription) || null,
      errors,
      isValid: errors.length === 0,
    })
  })

  const validCount = parsedRows.filter((row) => row.isValid).length
  return {
    rows: parsedRows,
    validCount,
    errorCount: parsedRows.length - validCount,
  }
}

// Đọc file .xlsx / .xls / .csv thành danh sách sản phẩm đã chuẩn hóa và kiểm tra lỗi.
export async function parseProductExcelFile(file, categories = []) {
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    throw new Error('File Excel không có sheet dữ liệu nào')
  }
  const sheet = workbook.Sheets[firstSheetName]
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' })
  if (!rawRows.length) {
    throw new Error('Sheet đầu tiên trong file Excel đang trống')
  }
  return parseProductRows(rawRows, categories)
}

// Tạo và tải file Excel mẫu kèm danh sách danh mục thật trong hệ thống.
export async function downloadProductExcelTemplate(categories = []) {
  const XLSX = await import('xlsx')
  const defaultCat1 = categories[0]?.name || 'Sofa & Ghế thư giãn'
  const defaultCat2 = categories[1]?.name || defaultCat1

  const sampleRows = [
    {
      'Tên sản phẩm': 'Sofa văng gỗ sồi Nordic 3 chỗ',
      'Danh mục': defaultCat1,
      'Đơn vị tính': 'Bộ',
      'Giá bán': 12500000,
      'Tồn kho': 10,
      'Mô tả': 'Sofa khung gỗ sồi tự nhiên bọc vải bố thoáng khí, phù hợp phòng khách hiện đại.',
      'Link ảnh': '',
      'Trạng thái': 'Đang bán',
      'SKU': 'SF-NORDIC-101',
      'Thương hiệu': 'Nordic Wood',
      'Xuất xứ': 'Việt Nam',
      'Chất liệu': 'Gỗ sồi tự nhiên, vải bố',
      'Kích thước': 'Dài 210cm x Rộng 85cm x Cao 80cm',
      'Khối lượng (kg)': 45.5,
      'Màu sắc': 'Xám nhạt',
      'Bảo hành (tháng)': 24,
      'Hướng dẫn bảo quản': 'Hút bụi định kỳ, tránh ẩm ướt kéo dài.',
      'Mô tả chi tiết': 'Thiết kế Bắc Âu tối giản với phần đệm mút D40 đàn hồi cao.',
    },
    {
      'Tên sản phẩm': 'Bàn trà tròn mặt đá Marble',
      'Danh mục': defaultCat2,
      'Đơn vị tính': 'Chiếc',
      'Giá bán': 3850000,
      'Tồn kho': 15,
      'Mô tả': 'Bàn trà tròn mặt đá nhân tạo chống ố, khung chân thép sơn tĩnh điện.',
      'Link ảnh': '',
      'Trạng thái': 'Đang bán',
      'SKU': '',
      'Thương hiệu': '',
      'Xuất xứ': '',
      'Chất liệu': '',
      'Kích thước': '',
      'Khối lượng (kg)': '',
      'Màu sắc': '',
      'Bảo hành (tháng)': '',
      'Hướng dẫn bảo quản': '',
      'Mô tả chi tiết': '',
    },
  ]

  const productSheet = XLSX.utils.json_to_sheet(sampleRows)
  productSheet['!cols'] = [
    { wch: 30 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 12 },
    { wch: 40 }, { wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 16 },
    { wch: 14 }, { wch: 26 }, { wch: 28 }, { wch: 16 }, { wch: 16 },
    { wch: 16 }, { wch: 32 }, { wch: 36 },
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, productSheet, 'SanPham')

  const categoryRows = (categories.length ? categories : [{ id: 1, name: defaultCat1 }]).map((cat) => ({
    'Mã danh mục': cat.id,
    'Tên danh mục (copy sang cột Danh mục)': cat.name,
  }))
  const categorySheet = XLSX.utils.json_to_sheet(categoryRows)
  categorySheet['!cols'] = [{ wch: 14 }, { wch: 38 }]
  XLSX.utils.book_append_sheet(workbook, categorySheet, 'DanhMucHeThong')

  XLSX.writeFile(workbook, 'mau_nhap_san_pham_funistore.xlsx')
}
