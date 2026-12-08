import { getApiBaseUrl } from './apiConfig.js'
import { productImageUrl } from './productImages.js'

let cachedProducts = []

/**
 * Tải danh sách sản phẩm từ Backend API với cơ chế tự động cache và fallback an toàn
 */
export async function loadProducts() {
  const apiBaseUrl = getApiBaseUrl()
  try {
    const response = await fetch(`${apiBaseUrl}/api/products`)
    if (!response.ok) throw new Error(`Product API returned ${response.status}`)

    const rows = await response.json()
    if (Array.isArray(rows)) {
      const mapped = rows.map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category ?? 'Khác',
        price: Number(row.price),
        discountPercent: row.discountPercent,
        discountedPrice: row.discountedPrice,
        soldQuantity: row.soldQuantity ?? null,
        bestSeller: row.bestSeller === true,
        badge: '',
        image: productImageUrl(row.imageUrl),
        quantity: Number.isSafeInteger(row.quantity) && row.quantity >= 0 ? row.quantity : null,
      }))

      cachedProducts = mapped
      return { products: mapped, error: null }
    }
    throw new Error('Danh sách sản phẩm trống')
  } catch (error) {
    console.warn('Lỗi kết nối Backend products, đang kiểm tra cache...', error)

    if (cachedProducts.length) {
      return { products: cachedProducts.map(product => ({ ...product, quantity: null, discountPercent: null, discountedPrice: null, soldQuantity: null, bestSeller: false })), error }
    }
    // Không có dữ liệu thật thì chỉ báo lỗi, không hiện danh sách mẫu sai giá/ảnh.
    return { products: [], error }
  }
}
