import { normalizeVietnamese } from '../lib/vietnameseSearch.js'

// Lọc tại chỗ cho trang đã tải hết dữ liệu; cùng quy tắc với AdvancedSearch.append phía server.
export function matchesAdvanced(item, adv, fields) {
  const checks = []
  for (const f of fields) {
    const value = f.get(item)
    if (f.type === 'text') {
      const q = adv[`adv_${f.key}`]
      if (q) checks.push(normalizeVietnamese(value).includes(normalizeVietnamese(q)))
      continue
    }
    const [lo, hi] = f.type === 'date' ? [adv[`adv_${f.key}From`], adv[`adv_${f.key}To`]] : [adv[`adv_${f.key}Min`], adv[`adv_${f.key}Max`]]
    if (!lo && !hi) continue
    const v = f.type === 'date' ? String(value ?? '').slice(0, 10) : Number(value)
    const low = f.type === 'date' ? lo : Number(lo)
    const high = f.type === 'date' ? hi : Number(hi)
    checks.push((!lo || v >= low) && (!hi || v <= high))
  }
  return !checks.length || (adv.adv_match === 'any' ? checks.some(Boolean) : checks.every(Boolean))
}
