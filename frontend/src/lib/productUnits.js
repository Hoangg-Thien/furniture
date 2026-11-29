const UNIT_LABELS = { cai: 'cái', bo: 'bộ', tam: 'tấm', chiec: 'chiếc', doi: 'đôi', met: 'mét' }

// Chuẩn hóa cách hiển thị đơn vị bán khi dữ liệu thiếu hoặc dùng cách viết cũ.
export function formatProductUnit(unit) {
  const value = unit?.trim() || 'cái'
  return UNIT_LABELS[value.toLowerCase()] || value
}
