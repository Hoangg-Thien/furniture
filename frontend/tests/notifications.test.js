// Kiểm tra cách tạo và lưu trạng thái thông báo của đơn.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import {
  formatNotificationTime,
  getContactNotifications,
  getOrderNotifications,
  loadReadNotificationIds,
  parseNotificationTimestamp,
  saveReadNotificationIds,
  sortAdminNotifications,
} from '../src/lib/notifications.js'

beforeEach(() => {
  const values = new Map()
  globalThis.sessionStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
})
afterEach(() => { delete globalThis.sessionStorage })

test('order notifications cover the actual lifecycle and ignore unsupported records', () => {
  const statuses = ['PENDING', 'CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED']
  const items = getOrderNotifications([...statuses.map((status, index) => ({ id: index + 1, status })), null, { id: 6, status: 'UNKNOWN' }])
  assert.equal(items.length, 5)
  assert.match(items[2].title, /vận chuyển/)
  assert.match(items[2].description, /điện thoại/)
  assert.deepEqual(items.map(item => item.orderId), [1, 2, 3, 4, 5])
})

test('reading one stage does not hide a later stage of the same order', () => {
  const [approved] = getOrderNotifications([{ id: 42, status: 'CONFIRMED' }])
  const [shipping] = getOrderNotifications([{ id: 42, status: 'SHIPPING' }])
  saveReadNotificationIds('customer_4', new Set([approved.id]))
  const read = loadReadNotificationIds('customer_4')
  assert.equal(read.has(approved.id), true)
  assert.equal(read.has(shipping.id), false)
  assert.equal(loadReadNotificationIds('customer_5').size, 0)
  assert.equal(loadReadNotificationIds('admin_4').size, 0)
})

test('dismissals persist per customer and status without changing orders or read state', () => {
  const orders = [{ id: 42, status: 'CONFIRMED' }, { id: 43, status: 'COMPLETED' }]
  const original = structuredClone(orders)
  const [item] = getOrderNotifications(orders)
  saveReadNotificationIds('customer_4_dismissed', new Set([item.id]))
  const dismissed = loadReadNotificationIds('customer_4_dismissed')
  assert.deepEqual(getOrderNotifications(orders, dismissed).map(item => item.orderId), [43])
  assert.deepEqual(orders, original)
  assert.equal(getOrderNotifications(orders, loadReadNotificationIds('customer_5_dismissed')).length, 2)
  assert.equal(loadReadNotificationIds('customer_4').size, 0)
  assert.equal(getOrderNotifications([{ id: 42, status: 'SHIPPING' }], dismissed).length, 1)
  assert.equal(getOrderNotifications([orders[0]], dismissed).length, 0)
})

test('corrupt and blocked storage never prevents reading notifications', () => {
  sessionStorage.setItem('broken', '{')
  sessionStorage.setItem('object', '{}')
  sessionStorage.setItem('mixed', '["order-42-SHIPPING", null, 5]')
  assert.equal(loadReadNotificationIds('broken').size, 0)
  assert.equal(loadReadNotificationIds('object').size, 0)
  assert.deepEqual([...loadReadNotificationIds('mixed')], ['order-42-SHIPPING'])
  globalThis.sessionStorage = {
    getItem() { throw new Error('blocked') },
    setItem() { throw new Error('blocked') },
  }
  assert.equal(loadReadNotificationIds('any').size, 0)
  assert.doesNotThrow(() => saveReadNotificationIds('any', new Set(['order-42-SHIPPING'])))
})

test('admin read state uses the given storage, survives logout and keeps the 500 newest ids', () => {
  const values = new Map()
  const local = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  saveReadNotificationIds('funi_admin_read_notifications_1', new Set(['activity-7']), local)
  assert.deepEqual([...loadReadNotificationIds('funi_admin_read_notifications_1', local)], ['activity-7'])
  assert.equal(loadReadNotificationIds('funi_admin_read_notifications_1').size, 0) // sessionStorage untouched
  const many = new Set(Array.from({ length: 600 }, (_, index) => `order-${index}`))
  saveReadNotificationIds('funi_admin_read_notifications_1', many, local)
  const kept = loadReadNotificationIds('funi_admin_read_notifications_1', local)
  assert.equal(kept.size, 500)
  assert.equal(kept.has('order-599'), true)
  assert.equal(kept.has('order-0'), false)
})

test('admin notifications place newest orders and staff activities first and stock alerts after', () => {
  const orderOld = { id: 'order-10', kind: 'event', timestamp: parseNotificationTimestamp('2026-11-30 08:10:00'), sortId: 10 }
  const staffEdit = { id: 'activity-5', kind: 'event', timestamp: parseNotificationTimestamp('2026-11-30T01:15:00Z'), sortId: 5 }
  const orderNew = { id: 'order-11', kind: 'event', timestamp: parseNotificationTimestamp('2026-11-30T08:20:00'), sortId: 11 }
  const undatedOrder = { id: 'order-9', kind: 'event', timestamp: null, sortId: 9 }
  const outOfStock = { id: 'stock-1-0', kind: 'stock', stockQty: 0, sortId: 1 }
  const lowStock = { id: 'stock-2-3', kind: 'stock', stockQty: 3, sortId: 2 }

  const sorted = sortAdminNotifications([outOfStock, orderOld, lowStock, staffEdit, undatedOrder, orderNew])
  assert.deepEqual(sorted.map(item => item.id), ['order-11', 'activity-5', 'order-10', 'order-9', 'stock-1-0', 'stock-2-3'])
  assert.match(formatNotificationTime('2026-11-30 08:10:00'), /08:10:00/)
  assert.equal(parseNotificationTimestamp(null), null)
})

test('contact notifications acknowledge pending requests and include admin note on updates', () => {
  const items = getContactNotifications([
    { id: 1, status: 'PENDING', createdAt: '2026-12-07T16:57:38Z' },
    { id: 2, status: 'RESOLVED', adminNote: 'Đã gửi báo giá qua Zalo', handledAt: '2026-12-07T17:10:00Z' },
  ])
  assert.equal(items.length, 2)
  assert.equal(items[0].id, 'contact-1-PENDING')
  assert.match(items[0].description, /liên hệ với anh\/chị trong thời gian sớm nhất/)
  assert.equal(items[1].id, 'contact-2-RESOLVED')
  assert.match(items[1].description, /Đã gửi báo giá qua Zalo/)
})
