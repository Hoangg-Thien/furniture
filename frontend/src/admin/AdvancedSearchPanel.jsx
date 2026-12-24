import { useId, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'

// Nút "Tìm kiếm nâng cao" + khung nhiều ô tìm, dùng chung cho các trang quản trị.
// fields: [{ key, label, type: 'text' | 'number' | 'date', get?: item => giá trị }] — get chỉ cần cho trang lọc tại chỗ.
// onApply nhận các ô có giá trị: adv_<key>, adv_<key>Min/Max (số), adv_<key>From/To (ngày), adv_match=any khi chọn "một trong".
// Server-side: tên ô phải khớp ADV_FIELDS của repository tương ứng.
export default function AdvancedSearchPanel({ fields, onApply, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const [draft, setDraft] = useState({})
  const [appliedCount, setAppliedCount] = useState(0)
  const id = useId()

  const set = (key, value) => setDraft(d => ({ ...d, [key]: value }))
  const apply = (values) => {
    const result = Object.fromEntries(Object.entries(values).filter(([k, v]) => k !== 'adv_match' && String(v).trim() !== ''))
    const count = fields.filter(f => Object.keys(result).some(k => k.startsWith(`adv_${f.key}`))).length
    if (values.adv_match === 'any' && count > 1) result.adv_match = 'any'
    setAppliedCount(count)
    onApply(result)
  }
  const box = (key, label, type, placeholder) => (
    <input className="form-input" type={type} aria-label={label} placeholder={placeholder}
      min={type === 'number' ? 0 : undefined} value={draft[key] ?? ''} onChange={e => set(key, e.target.value)} />
  )

  return (
    <>
      <button type="button" className="admin-btn admin-btn-outline" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
        <SlidersHorizontal size={16} />
        <span>Tìm kiếm nâng cao{appliedCount ? ` (${appliedCount})` : ''}</span>
      </button>
      {open && (
        <form id={id} className="admin-advanced-search" onSubmit={e => { e.preventDefault(); apply(draft) }}>
          <div className="admin-advanced-search-grid">
            {fields.map(f => (
              <div key={f.key} className="admin-advanced-search-field">
                <span>{f.label}</span>
                {f.type === 'text' ? box(`adv_${f.key}`, f.label, 'text', 'Nhập từ khóa') : (
                  <div className="admin-advanced-search-range">
                    {f.type === 'date'
                      ? <>{box(`adv_${f.key}From`, `${f.label} từ ngày`, 'date')}<span>–</span>{box(`adv_${f.key}To`, `${f.label} đến ngày`, 'date')}</>
                      : <>{box(`adv_${f.key}Min`, `${f.label} từ`, 'number', 'Từ')}<span>–</span>{box(`adv_${f.key}Max`, `${f.label} đến`, 'number', 'Đến')}</>}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="admin-advanced-search-footer">
            <div role="radiogroup" aria-label="Cách kết hợp điều kiện" className="admin-advanced-search-match">
              <label><input type="radio" name={`${id}-match`} checked={draft.adv_match !== 'any'} onChange={() => set('adv_match', 'all')} /> Khớp tất cả điều kiện</label>
              <label><input type="radio" name={`${id}-match`} checked={draft.adv_match === 'any'} onChange={() => set('adv_match', 'any')} /> Khớp một trong các điều kiện</label>
            </div>
            <button type="button" className="admin-btn admin-btn-outline" onClick={() => { setDraft({}); apply({}) }}>Xóa điều kiện</button>
            <button type="submit" className="admin-btn admin-btn-primary">Áp dụng</button>
          </div>
        </form>
      )}
    </>
  )
}
