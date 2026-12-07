// Kiểm tra bộ lọc báo cáo, chỉ số và chức năng tải Excel.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from '../../frontend/node_modules/vite/dist/node/index.js'
import { chromium } from 'file:///C:/Users/LENOVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../../frontend', import.meta.url)), server: { host: '127.0.0.1', port: 0 } })
await server.listen()
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  const requests = []
  let mode = 'ok'
  const overview = { totalRevenue: 1250000, revenueGrowthPercent: 25, grossProfit: 1000000,
    totalPurchaseCost: 250000, completedOrdersCount: 4, orderCompletionRate: 80, totalItemsSold: 12, lowStockProductsCount: 2 }
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    Date.now = () => Date.parse('2026-11-10T18:30:00Z')
    sessionStorage.setItem('furniture_custom_api_url', 'http://127.0.0.1:18080')
    sessionStorage.setItem('furniture_admin_user', JSON.stringify({ role: 'ADMIN', accessToken: 'reports-test', apiBaseUrl: 'http://127.0.0.1:18080' }))
  })
  const path = '/__reports_check'
  await page.route(`**${path}`, async route => route.fulfill({ contentType: 'text/html', body: await server.transformIndexHtml(path, `
    <style>body { margin: 0; }</style>
    <div class="admin-shell"><div class="admin-main"><main class="admin-content-body"><div id="root"></div></main></div></div>
    <script type="module">
      import React from 'react'; import {createRoot} from 'react-dom/client';
      import Reports from '/src/admin/AdminReportsManagement.jsx';
      import '/src/admin/admin.css'; import '/src/admin/admin-modern.css';
      createRoot(document.getElementById('root')).render(React.createElement(Reports));
    </script>`),
  }))
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    requests.push(url)
    assert.equal(url.origin, 'http://127.0.0.1:18080')
    assert.equal(route.request().headers().authorization, 'Bearer reports-test')
    if (mode === 'failed') return route.fulfill({ status: 500, json: { message: 'unavailable' } })
    if (url.pathname.endsWith('/export-excel')) return route.fulfill({
      contentType: 'application/vnd.ms-excel', body: '<?xml version="1.0"?><Workbook/>',
    })
    const responses = {
      overview: mode === 'invalid' ? {} : mode === 'empty' ? Object.fromEntries(Object.keys(overview).map(key => [key, 0])) : overview,
      'revenue-trend': [
        { day: '2026-10-15', dateLabel: '15/10', salesRevenue: 0, importCost: 0, ordersCount: 0 },
        { day: '2026-11-08', dateLabel: '08/11', salesRevenue: 500000, importCost: 250000, ordersCount: 2 },
        { day: '2026-11-11', dateLabel: '11/11', salesRevenue: 750000, importCost: 0, ordersCount: 2 },
      ].filter(({ day }) => day >= url.searchParams.get('fromDate') && day <= url.searchParams.get('toDate'))
        .map(({ day, ...point }) => point),
      'category-share': [{ categoryId: 1, categoryName: 'Sofa', totalRevenue: 1250000, percentage: 100 }],
      'top-products': Array.from({ length: 23 }, (_, index) => ({ productId: index + 1, productName: `Sản phẩm ${index + 1}`, unit: 'cai', soldQuantity: index === 0 ? 12 : 0, totalRevenue: index === 0 ? 1250000 : 0, currentStock: 2 })).slice(0, Number(url.searchParams.get('limit')) || 23),
      'dead-stock': [{ productId: 2, productName: 'Bàn chưa bán', currentStock: 3, sellingPrice: 500000, daysSinceLastSold: null },
        { productId: 3, productName: 'Ghế bán hôm nay', currentStock: 1, sellingPrice: 250000, daysSinceLastSold: 0 },
        ...Array.from({ length: 10 }, (_, i) => ({ productId: i + 4, productName: `Tồn kho ${i + 4}`, currentStock: 2, sellingPrice: 250000, daysSinceLastSold: i + 1 }))].slice(0, Number(url.searchParams.get('limit')) > 0 ? Number(url.searchParams.get('limit')) : 5),
      'voucher-efficiency': [{ voucherId: 1, voucherCode: 'SALE10', programName: 'Tháng 11', discountPercent: 10, usedQuantity: 2, totalQuantity: 10, totalDiscountGiven: 100000 }],
    }
    const key = url.pathname.split('/').at(-1)
    assert(key in responses)
    await route.fulfill({ json: mode === 'empty' && key !== 'overview' ? [] : responses[key] })
  })
  await page.goto(new URL(path, server.resolvedUrls.local[0]).href)
  await page.getByText('5 sản phẩm · Trang 1/1', { exact: true }).waitFor()
  const summary = page.getByRole('region', { name: 'Thông tin thống kê' })
  const trend = page.getByRole('region', { name: 'Doanh thu và chi phí nhập kho' })
  const period = page.getByLabel('Kỳ báo cáo', { exact: true })
  const year = page.getByLabel('Năm', { exact: true })
  const quarter = page.getByLabel('Quý', { exact: true })
  const month = page.getByLabel('Tháng', { exact: true })
  const apply = page.getByRole('button', { name: 'Xem báo cáo', exact: true })
  const overviewRange = () => Object.fromEntries(requests.filter(url => url.pathname.endsWith('/overview')).at(-1).searchParams)
  const applyFilters = async () => {
    await apply.click()
    await page.waitForFunction(() => document.querySelector('.admin-reports-view').getAttribute('aria-busy') === 'false')
  }
  const reportLayout = () => trend.evaluate(element => {
    const chart = element.getBoundingClientRect()
    const info = element.previousElementSibling.getBoundingClientRect()
    return { beside: chart.left >= info.right && chart.top === info.top,
      below: chart.top >= info.bottom, bottomGap: Math.abs(chart.bottom - info.bottom) }
  })
  assert(await summary.getByRole('heading', { name: /Cơ cấu doanh thu/ }).isVisible())
  const reportTypography = await page.locator('.admin-reports-view').evaluate(element => {
    const title = getComputedStyle(element.querySelector('.admin-page-title'))
    const amount = getComputedStyle(element.querySelector('.admin-kpi-value'))
    const tableHeader = getComputedStyle(element.querySelector('.admin-table th'))
    return { family: title.fontFamily, amountWeight: amount.fontWeight, numbers: amount.fontVariantNumeric, tableSize: parseFloat(tableHeader.fontSize) }
  })
  assert.match(reportTypography.family, /Segoe UI/)
  assert.equal(reportTypography.amountWeight, '400')
  assert.equal(reportTypography.numbers, 'tabular-nums')
  assert(reportTypography.tableSize >= 13)
  const desktopLayout = await reportLayout()
  assert.equal(desktopLayout.beside, true, 'summary is left of the bar chart')
  assert(desktopLayout.bottomGap <= 1, 'trend chart fills the right column to the bottom of the summary')
  const originalChart = await page.locator('.admin-reports-charts-row').elementHandle()
  await page.locator('.admin-report-product-toolbar').scrollIntoViewIfNeeded()
  const originalScroll = await page.evaluate(() => scrollY)
  const topRows = page.locator('.admin-report-tab-body tbody tr')
  await page.getByRole('button', { name: '10 sản phẩm', exact: true }).click()
  await page.getByText('10 sản phẩm · Trang 1/1', { exact: true }).waitFor()
  await page.getByRole('button', { name: '5 sản phẩm', exact: true }).click()
  await page.getByText('5 sản phẩm · Trang 1/1', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => scrollY), originalScroll, 'changing Top keeps scroll position')
  assert.equal(await originalChart.evaluate(element => element.isConnected), true, 'changing Top keeps charts mounted')
  await page.getByRole('button', { name: '20 sản phẩm', exact: true }).click()
  await page.getByText('20 sản phẩm · Trang 1/2', { exact: true }).waitFor()
  assert.equal(await topRows.count(), 10)
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  await topRows.first().getByText('Mã SP: #11', { exact: true }).waitFor()
  await topRows.first().getByRole('cell', { name: '0 cái', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Tất cả', exact: true }).click()
  await page.getByText('23 sản phẩm · Trang 1/3', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  assert.equal(await topRows.count(), 3)
  await topRows.last().getByText('Mã SP: #23', { exact: true }).waitFor()
  await page.getByRole('button', { name: '20 sản phẩm', exact: true }).click()
  await page.locator('.admin-kpi-card').first().waitFor()
  await page.getByText('20 sản phẩm · Trang 1/2', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '20 sản phẩm', exact: true }).getAttribute('aria-pressed'), 'true')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    const toolbar = page.locator('.admin-report-product-toolbar')
    assert(await toolbar.evaluate(el => el.getBoundingClientRect().right <= innerWidth), 'product filter fits viewport')
    await toolbar.screenshot({ path: fileURLToPath(new URL(`../artifacts/report-product-filter-${width}.png`, import.meta.url)) })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  assert.equal(requests.length, 6, 'Top selection must not reload report APIs')
  await page.getByRole('button', { name: /Hàng tồn/ }).click()
  await page.getByText('12 sản phẩm · Trang 1/2', { exact: true }).waitFor()
  const stockPaging = page.getByRole('navigation', { name: 'Phân trang hàng tồn ứ đọng' })
  await stockPaging.getByRole('button', { name: 'Sau', exact: true }).click()
  await page.getByText('12 sản phẩm · Trang 2/2', { exact: true }).waitFor()
  assert.equal(await page.locator('.admin-report-tab-body tbody tr').count(), 2)
  await stockPaging.getByRole('button', { name: 'Trước', exact: true }).click()
  assert.equal(await page.locator('.admin-report-tab-body tbody tr').count(), 10)
  assert.equal(requests.filter(url => url.pathname.endsWith('/dead-stock')).every(url => Number(url.searchParams.get('limit')) > 20), true)
  await page.getByRole('button', { name: /Sản phẩm bán chạy/ }).click()
  assert.equal(await period.inputValue(), 'quarter')
  assert.equal(await year.inputValue(), '2026')
  assert.equal(await quarter.inputValue(), '4')
  assert.deepEqual(await quarter.locator('option').allTextContents(), ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'])
  await page.getByText('Quý 4/2026', { exact: true }).waitFor()
  await page.getByText('01/10/2026 – 11/11/2026', { exact: true }).waitFor()
  const initialRange = requests.find(url => url.pathname.endsWith('/overview')).searchParams
  assert.deepEqual(Object.fromEntries(initialRange), { fromDate: '2026-10-01', toDate: '2026-11-11' })
  assert.match(await page.locator('.admin-kpi-card').first().innerText(), /1\.250\.000/)
  assert.deepEqual(await trend.locator('.admin-bar-label').allTextContents(), ['Tháng 10', 'Tháng 11'])
  assert.match(await trend.locator('.admin-bar-revenue').last().getAttribute('title'), /1\.250\.000/)
  assert.equal(await trend.locator('.admin-bar-revenue').first().evaluate(el => el.getBoundingClientRect().height), 0, 'Zero revenue must not draw a bar')
  assert.equal(await trend.locator('.admin-bar-cost').first().evaluate(el => el.getBoundingClientRect().height), 0, 'Zero import cost must not draw a bar')
  assert((await trend.locator('.admin-bar-cost').last().boundingBox()).height > 0, 'Positive import cost must draw a bar')
  assert((await trend.locator('.admin-bar-revenue').last().boundingBox()).height > 180, 'bars use the increased plot height')
  assert.match(await trend.locator('.admin-chart-desc').innerText(), /theo tháng trong quý.*ngày lập phiếu/)
  assert(await page.locator('.admin-kpi-card').evaluateAll(cards => cards.every(card => {
    const top = card.querySelector('.admin-kpi-top').getBoundingClientRect()
    const value = card.querySelector('.admin-kpi-value').getBoundingClientRect()
    const sub = card.querySelector('.admin-kpi-sub').getBoundingClientRect()
    return top.bottom <= value.top && value.bottom <= sub.top
  })), 'KPI title, value and description must not overlap')
  const beforePeriodChange = requests.length
  await year.fill('2025')
  await quarter.selectOption('2')
  assert.equal(requests.length, beforePeriodChange, 'draft changes wait for Xem báo cáo')
  await applyFilters()
  assert.deepEqual(overviewRange(), { fromDate: '2025-04-01', toDate: '2025-06-30' })
  await page.getByText('Quý 2/2025', { exact: true }).waitFor()
  for (const [preset, fromDate] of [['today', '2026-11-11'], ['7days', '2026-11-05'], ['30days', '2026-10-13']]) {
    await period.selectOption(preset)
    await applyFilters()
    assert.deepEqual(overviewRange(), { fromDate, toDate: '2026-11-11' })
  }
  await period.selectOption('year')
  await year.fill('2026')
  await applyFilters()
  assert.deepEqual(overviewRange(), { fromDate: '2026-01-01', toDate: '2026-11-11' })
  assert.deepEqual(await trend.locator('.admin-bar-label').allTextContents(), ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'])
  await period.selectOption('month')
  await year.fill('2024')
  await month.selectOption('02')
  await applyFilters()
  assert.deepEqual(overviewRange(), { fromDate: '2024-02-01', toDate: '2024-02-29' })
  await year.fill('2026')
  await month.selectOption('11')
  await applyFilters()
  assert.deepEqual(overviewRange(), { fromDate: '2026-11-01', toDate: '2026-11-11' })
  assert.deepEqual(await trend.locator('.admin-bar-label').allTextContents(), ['08/11', '11/11'])
  await page.getByRole('button', { name: /Hàng tồn/ }).click()
  await page.getByText('Chưa từng bán', { exact: true }).waitFor()
  await page.getByText('0 ngày', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Hiệu quả khuyến mãi/ }).click()
  await page.getByText('SALE10', { exact: true }).waitFor()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất báo cáo Excel', exact: true }).click()
  assert.equal((await download).suggestedFilename(), 'Bao_Cao_Doanh_Thu_2026-11-01_2026-11-11.xls')
  await page.evaluate(() => { Date.now = () => Date.parse('2026-12-31T17:15:00Z') })
  await period.selectOption('quarter')
  await year.fill('2027')
  await quarter.selectOption('1')
  await applyFilters()
  await trend.getByText('Không có dữ liệu giao dịch trong khoảng thời gian này').waitFor()
  assert.deepEqual(overviewRange(), { fromDate: '2027-01-01', toDate: '2027-01-01' })
  await page.evaluate(() => { Date.now = () => Date.parse('2026-11-10T18:30:00Z') })
  const count = requests.length
  await period.selectOption('custom')
  await page.getByLabel('Từ ngày', { exact: true }).fill('2027-01-02')
  await page.getByRole('alert').waitFor()
  assert(await apply.isDisabled())
  assert.equal(await page.getByRole('button', { name: 'Xuất báo cáo Excel', exact: true }).isDisabled(), true)
  assert.equal(requests.length, count, 'Invalid ranges must not reach the API')
  await page.getByLabel('Từ ngày', { exact: true }).fill('2026-11-05')
  await page.getByLabel('Đến ngày', { exact: true }).fill('2026-11-10')
  await applyFilters()
  assert.deepEqual(overviewRange(), { fromDate: '2026-11-05', toDate: '2026-11-10' })
  await page.locator('.admin-kpi-card').first().waitFor()
  mode = 'failed'
  await page.getByRole('button', { name: 'Làm mới', exact: true }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('.admin-kpi-card').count(), 0)
  mode = 'invalid'
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await page.getByText('Dữ liệu báo cáo không hợp lệ. Vui lòng thử lại.').waitFor()
  mode = 'empty'
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await page.locator('.admin-kpi-card').first().waitFor()
  assert.match(await page.locator('.admin-kpi-card').first().innerText(), /0\s*₫/)
  assert(!(await page.locator('.admin-reports-view').textContent()).includes('undefined'))
  fs.mkdirSync(new URL('../runtime/reports', import.meta.url), { recursive: true })
  await page.screenshot({ path: 'qa/runtime/reports/empty.png', fullPage: true })
  mode = 'ok'
  await period.selectOption('quarter')
  await year.fill('2026')
  await quarter.selectOption('4')
  await applyFilters()
  await page.locator('.admin-kpi-card').first().waitFor()
  await page.screenshot({ path: 'qa/runtime/reports/desktop.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Mobile overflow')
  assert.equal((await reportLayout()).below, true, 'the chart follows summary on mobile')
  await page.screenshot({ path: 'qa/runtime/reports/mobile.png', fullPage: true, animations: 'disabled' })
  assert.deepEqual(errors, [])
  console.log('PASS Reports: quarter/month/year and custom dates GMT+7, balanced layout, chart scaling, export, API retry and mobile')
} finally {
  await browser.close()
  await server.close()
}
