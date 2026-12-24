export const STAFF_TYPES = {
  SALES: 'Bán hàng / CSKH',
  WAREHOUSE: 'Nhân viên kho',
  CONTENT: 'Nhân viên nội dung',
}

const modules = {
  ADMIN: ['dashboard', 'orders', 'invoices', 'customers', 'products', 'suppliers', 'users', 'staff', 'categories', 'promotions', 'reports', 'contacts', 'search'],
  SALES: ['orders', 'invoices', 'customers', 'products', 'promotions', 'search'],
  WAREHOUSE: ['suppliers', 'products', 'orders', 'search'],
  CONTENT: ['products', 'search'],
}

// Lấy các mục quản trị hiển thị theo vai trò và loại công việc.
export function allowedAdminModules(user) {
  if (user?.role === 'ADMIN') return modules.ADMIN
  return user?.role === 'STAFF' && Object.hasOwn(STAFF_TYPES, user.staffType) ? modules[user.staffType] : []
}

// Kiểm tra một mục có nằm trong danh sách đã cấp cho giao diện hiện tại.
export const canAccessModule = (user, module) => allowedAdminModules(user).includes(module)
// Chọn trang quản trị mở đầu từ quyền của người dùng.
export const defaultAdminModule = user => allowedAdminModules(user)[0] || 'products'
// Giới hạn thao tác quản lý toàn bộ sản phẩm cho quản trị.
export const canManageProducts = user => user?.role === 'ADMIN'
// Cho phép quản trị và nhân viên nội dung truy cập thao tác chỉnh nội dung.
export const canEditProductContent = user => canManageProducts(user) || (user?.role === 'STAFF' && user.staffType === 'CONTENT')
// Hiện thao tác xử lý đơn cho quản trị và nhân viên bán hàng.
export const canProcessOrders = user => user?.role === 'ADMIN' || (user?.role === 'STAFF' && user.staffType === 'SALES')
// Đổi mã vai trò thành nhãn hiển thị trong giao diện quản trị.
export const adminRoleLabel = user => user?.role === 'ADMIN' ? 'Quản trị viên' : STAFF_TYPES[user?.staffType] || 'Chưa phân công'
