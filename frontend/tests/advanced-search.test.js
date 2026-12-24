// Kiểm tra lọc tìm kiếm nâng cao tại chỗ (khớp tất cả / khớp một trong).
import assert from 'node:assert/strict'
import test from 'node:test'
import { matchesAdvanced } from '../src/admin/advancedSearch.js'

const FIELDS = [
  { key: 'name', type: 'text', get: c => c.name },
  { key: 'products', type: 'number', get: c => c.productCount },
  { key: 'start', type: 'date', get: c => c.startDate },
]
const ITEMS = [
  { id: 1, name: 'Sofa phòng khách', productCount: 3, startDate: '2026-01-10T08:00:00' },
  { id: 2, name: 'Bàn ăn', productCount: 12, startDate: '2026-06-01T08:00:00' },
]
const ids = adv => ITEMS.filter(item => matchesAdvanced(item, adv, FIELDS)).map(item => item.id)

test('no conditions keeps everything', () => {
  assert.deepEqual(ids({}), [1, 2])
})

test('all conditions must match, accents ignored', () => {
  assert.deepEqual(ids({ adv_name: 'ban an', adv_productsMin: '10' }), [2])
  assert.deepEqual(ids({ adv_name: 'sofa', adv_productsMin: '10' }), [])
})

test('any condition matches, a from/to range counts as one condition', () => {
  assert.deepEqual(ids({ adv_name: 'sofa', adv_productsMin: '10', adv_match: 'any' }), [1, 2])
  assert.deepEqual(ids({ adv_name: 'khong co', adv_startFrom: '2026-05-01', adv_startTo: '2026-06-30', adv_match: 'any' }), [2])
})
