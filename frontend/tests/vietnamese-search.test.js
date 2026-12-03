import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterByVietnameseSearch, normalizeVietnamese } from '../src/lib/vietnameseSearch.js'

const CATALOG = [
  { id: 1, name: 'Sofa góc chữ L vải bọc Milan' },
  { id: 2, name: 'Sofa băng 3 chỗ da PU Oslo' },
  { id: 3, name: 'Ghế thư giãn bập bênh Relax' },
  { id: 4, name: 'Bàn ăn gỗ cao su 6 chỗ Nordic' },
  { id: 5, name: 'Bàn ăn mặt đá ceramic 4 chỗ Venus' },
  { id: 6, name: 'Ghế ăn gỗ sồi đệm bọc Luna' },
  { id: 7, name: 'Ghế bar chân sắt Loft' },
  { id: 8, name: 'Giường ngủ gỗ sồi 1m8 Hana' },
  { id: 12, name: 'Bàn làm việc chân sắt 1m2 Office' },
  { id: 16, name: 'Đèn chùm pha lê 8 bóng' },
]

const searchNames = (query) => filterByVietnameseSearch(CATALOG, query, item => item.name).map(item => item.name)

test('supports accented, unaccented, and starting-letter prefix search', () => {
  assert.equal(normalizeVietnamese('Đèn chùm Ghế Bàn'), 'den chum ghe ban')

  // Bắt đầu bằng g: khớp Ghế, Giường, gỗ, góc (không khớp Đèn chùm hay Sofa băng)
  const gResults = searchNames('g')
  assert.ok(gResults.includes('Ghế ăn gỗ sồi đệm bọc Luna'))
  assert.ok(gResults.includes('Giường ngủ gỗ sồi 1m8 Hana'))
  assert.ok(!gResults.includes('Đèn chùm pha lê 8 bóng'))
  assert.ok(!gResults.includes('Sofa băng 3 chỗ da PU Oslo'))

  // Bắt đầu bằng gh / ghe / ghế: chỉ ra các sản phẩm Ghế
  for (const q of ['gh', 'ghe', 'ghế', 'GHẾ']) {
    const names = searchNames(q)
    assert.equal(names.length, 3, `query "${q}" should match 3 chairs`)
    assert.ok(names.every(name => name.startsWith('Ghế')))
  }

  // Exact match 'Sofa' keeps 2 Sofa products without leaking unrelated items
  assert.equal(searchNames('Sofa').length, 2)
  assert.deepEqual(searchNames('bar'), ['Ghế bar chân sắt Loft'])
})

test('understands Telex typing mistakes and stretched letters like ghees, gheeseee, banf', () => {
  for (const q of ['ghees', 'gheeseee', 'ghes']) {
    const names = searchNames(q)
    assert.equal(names.length, 3, `query "${q}" should match Ghế`)
    assert.ok(names.every(name => name.startsWith('Ghế')))
  }

  for (const q of ['banf', 'bafn', 'baafn']) {
    const names = searchNames(q)
    assert.equal(names.length, 3, `query "${q}" should match Bàn`)
    assert.ok(names.every(name => name.startsWith('Bàn')))
  }

  assert.deepEqual(searchNames('ddefnf'), ['Đèn chùm pha lê 8 bóng'])
  assert.deepEqual(searchNames('banf anw').length, 2)
  assert.deepEqual(searchNames('soffa').length, 2)
})

test('falls back to fuzzy spelling tolerance for typos while rejecting gibberish', () => {
  assert.equal(searchNames('bna').length, 3)
  assert.equal(searchNames('soaf').length, 2)
  assert.deepEqual(searchNames('giuog'), ['Giường ngủ gỗ sồi 1m8 Hana'])
  assert.deepEqual(searchNames('zzzz-no-product'), [])
  assert.deepEqual(searchNames('ggg'), [])
})

test('supports numeric order code substrings', () => {
  const orders = [{ orderNumber: 'FUNI-2026-000042', name: 'Sofa' }]
  assert.equal(filterByVietnameseSearch(orders, '42', o => `${o.orderNumber} ${o.name}`).length, 1)
})
