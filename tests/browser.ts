import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium, type Page, type BrowserContext } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { preview } from '../scripts/server.ts'

const base = resolve('.web-checks/screenshots')
await mkdir(base, { recursive: true })
const clock = new Date('2027-01-01T12:00:00Z')
const state = JSON.parse(await readFile('dist/site-state.json', 'utf8'))
assert.equal(state.demo, true, '浏览器回放只接受合成构建')
const browser = await chromium.launch({ executablePath: process.env.TIDETRACE_BROWSER, headless: true })
const server = await preview()
const origin = server.origin
const failures: string[] = []
const axeIssues = new Set<string>()
const feedbackUrl = process.env.TIDETRACE_DEMO_FEEDBACK
const appPlatforms = process.env.TIDETRACE_DEMO_APP?.split(',') ?? []

async function isolate(context: BrowserContext) {
  await context.route('**/*', async route => {
    const url = route.request().url()
    if (url.startsWith(origin + '/')) return route.continue()
    if (!url.startsWith('tidetrace:')) failures.push('意外的外部请求 ' + new URL(url).hostname)
    return route.abort()
  })
  context.on('page', page => {
    page.setDefaultTimeout(5500)
    page.on('pageerror', error => failures.push(page.url() + ' ' + error.message))
  })
}

async function go(page: Page, path: string, code = 200) {
  const result = await page.goto(origin + path, { waitUntil: 'networkidle' })
  assert.equal(result?.status(), code, path)
  assert.equal(await page.locator('h1').count(), 1, path)
  await page.evaluate(() => document.fonts.ready)
}

async function capture(page: Page, name: string) {
  const bounds = await page.evaluate(() => {
    const root = document.documentElement
    const overflow = [...document.querySelectorAll<HTMLElement>('body *')].filter(node => {
      if (node.closest('svg, [hidden]') || node.matches('svg, script, style, option, select, input, textarea, .skip')) return false
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && rect.right > root.clientWidth + 2
    })
    return { width: root.clientWidth, scroll: root.scrollWidth, overflow: overflow.slice(0, 5).map(node => node.localName + '.' + node.className) }
  })
  if (bounds.scroll > bounds.width + 1) failures.push(name + ' 横向溢出 ' + JSON.stringify(bounds))
  await page.screenshot({ path: join(base, name + '.png'), fullPage: true, animations: 'disabled' })
}

async function accessibility(page: Page, label: string) {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  for (const issue of scan.violations) {
    const targets = issue.nodes.slice(0, 2).map(node => String(node.target)).join(', ')
    axeIssues.add(label + ' ' + issue.id + ' ' + targets + ' ' + issue.nodes[0]?.failureSummary?.slice(0, 220))
  }
}

async function checkWidth(width: number) {
  const context = await browser.newContext({ viewport: { width, height: 880 }, locale: 'zh-CN', colorScheme: 'light', reducedMotion: 'reduce' })
  await isolate(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const page = await context.newPage()
  await page.clock.setFixedTime(clock)
  const prefix = String(width) + '-'
  await go(page, '/')
  await capture(page, prefix + 'home')
  if (width === 1280) await accessibility(page, '首页')
  await page.keyboard.press('Tab')
  assert.equal(await page.locator(':focus').getAttribute('href'), '#content')
  await page.keyboard.press('Enter')
  assert.equal(await page.locator(':focus').getAttribute('id'), 'content')
  await page.getByRole('button', { name: '关闭公告' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(await page.locator('[data-banner]:visible').count(), 0)
  await go(page, '/deals/')
  await page.locator('.radar').waitFor()
  await capture(page, prefix + 'radar')
  if (width === 1280) await accessibility(page, '福利雷达')
  assert.equal(await page.locator('[data-offer]').count(), 6)
  const search = page.getByRole('searchbox', { name: '搜索福利' })
  await search.fill('测试私有词')
  assert.equal(await page.locator('[data-offer]').count(), 0)
  await page.getByRole('button', { name: '清除筛选和搜索' }).click()
  const mobile = page.locator('button[aria-controls=filters]')
  if (width < 920) {
    await mobile.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator(':focus').evaluate(node => node.tagName), 'SELECT')
  }
  const payment = page.getByRole('combobox', { name: '绑卡', exact: true })
  await payment.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Tab')
  if (width < 920) {
    await page.keyboard.press('Escape')
    assert.ok(await mobile.evaluate(node => node === document.activeElement))
  }
  await page.waitForURL(/payment=no/)
  assert.equal(await page.locator('[data-offer]').count(), 4)
  await page.getByRole('button', { name: 'AI 资源', exact: true }).click()
  assert.equal(await page.locator('[data-offer]').count(), 2)
  for (const id of ['starport', 'cloud-chat']) {
    const checkbox = page.locator('[data-offer=' + id + '] input')
    await checkbox.focus()
    await page.keyboard.press('Space')
  }
  const compare = page.getByRole('button', { name: /比较所选/ })
  await compare.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  assert.ok((await page.getByRole('dialog').innerText()).includes('20 次网页对话'))
  await capture(page, prefix + 'compare')
  if (width === 360) await accessibility(page, '移动比较')
  await page.keyboard.press('Escape')
  assert.ok(await compare.evaluate(node => node === document.activeElement))
  await search.fill('星港')
  await page.getByRole('button', { name: '分享筛选', exact: true }).click()
  await page.getByText('已复制公开筛选链接', { exact: false }).waitFor()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(copied, origin + '/deals/?category=ai&payment=no')
  const another = await context.newPage()
  await another.clock.setFixedTime(clock)
  await another.goto(copied, { waitUntil: 'networkidle' })
  assert.equal(await another.locator('[data-offer]').count(), 2)
  assert.equal(await another.locator('input:checked').count(), 0)
  await another.close()
  await page.bringToFront()
  const detail = page.locator('[data-offer=starport] h2 a')
  await detail.focus()
  await detail.evaluate(node => node.scrollIntoView({ block: 'center' }))
  const position = await page.evaluate(() => window.scrollY)
  await page.keyboard.press('Enter')
  await page.waitForURL('**/deals/starport')
  await page.waitForLoadState('networkidle')
  assert.equal(await page.locator('[data-id=starport]').getAttribute('data-revision'), '2')
  assert.equal(await page.locator('[data-access] button:visible').count(), 1)
  await capture(page, prefix + 'deal')
  if (width === 1280) await accessibility(page, '福利详情')
  await page.goBack({ waitUntil: 'networkidle' })
  await page.locator('[data-offer=starport]').waitFor()
  assert.equal(await search.inputValue(), '星港')
  assert.equal(await page.locator('[data-offer]').count(), 1)
  assert.ok((await compare.innerText()).includes('2/3'))
  const restored = await page.evaluate(() => window.scrollY)
  assert.ok(Math.abs(position - restored) < 8, '返回位置 ' + position + ' → ' + restored)
  await page.goForward({ waitUntil: 'networkidle' })
  await page.getByRole('link', { name: '查看安装方式' }).click()
  await page.waitForURL('**/download/starport')
  await page.locator('a[data-platform=ios]').click()
  await page.locator('#ios:visible').waitFor()
  assert.equal(await page.locator('.systems a[download]').count(), 0)
  assert.ok((await page.locator('#ios').innerText()).includes('尚未开放'))
  await capture(page, prefix + 'install')
  await page.getByRole('link', { name: /返回 星港/ }).click()
  await page.waitForURL('**/deals/starport')
  await go(page, '/event/signal')
  assert.equal(await page.locator('[data-node]').first().getAttribute('id'), 'node-step3')
  assert.ok((await page.locator('article').first().innerText()).includes('更正'))
  await capture(page, prefix + 'event')
  if (width === 1280) await accessibility(page, '事件页')
  await go(page, '/article/letter')
  await capture(page, prefix + 'article')
  await go(page, '/author/founder')
  await capture(page, prefix + 'author')
  await go(page, '/developers/')
  await capture(page, prefix + 'developers')
  await page.locator('[data-theme-switch]').click()
  await go(page, '/')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await capture(page, prefix + 'home-dark')
  if (width === 360) await accessibility(page, '移动深色首页')
  await go(page, '/deals/')
  await page.locator('.radar').waitFor()
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await capture(page, prefix + 'zoom-dark')
  await context.close()
  console.log(width + 'px · 键盘筛选、比较、分享、返回、安装、阅读与缩放通过')
}

async function withoutScripts() {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 820 } })
  await isolate(context)
  const page = await context.newPage()
  for (const path of ['/article/letter', '/author/founder', '/event/signal', '/deals/', '/deals/starport', '/download/starport']) {
    await go(page, path)
    assert.ok((await page.locator('main').innerText()).length > 20, path)
    if (path === '/deals/starport') {
      assert.equal(await page.locator('[data-access] button:visible').count(), 0)
      assert.ok((await page.locator('article').first().innerText()).includes('100 万 tokens'))
      assert.ok((await page.locator('#sources').innerText()).includes('starport.example'))
    }
    if (path === '/download/starport') assert.equal(await page.locator('.system:visible').count(), 6)
    if (path === '/deals/') assert.equal(await page.locator('#catalog-static article:visible').count(), 6)
  }
  await capture(page, '360-noscript-install')
  await context.close()
  console.log('禁用脚本 · 文章、作者、事件、目录、条款与平台入口通过')
}

async function failuresAndTime() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 880 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
  await isolate(context)
  const page = await context.newPage()
  await page.clock.setFixedTime(clock)
  await page.route('**/deals/index.json', route => route.fulfill({ json: { sequence: 42, records: [] } }))
  await go(page, '/deals/')
  assert.equal(await page.locator('#catalog-static article:visible').count(), 6)
  await page.unroute('**/deals/index.json')
  await page.getByRole('button', { name: '重新加载' }).click()
  await page.locator('.radar').waitFor()
  await go(page, '/deals/ink')
  assert.equal(await page.locator('[data-access] button:visible').count(), 0)
  await go(page, '/deals/pixel')
  assert.equal(await page.locator('[data-access] button:visible').count(), 0)
  await go(page, '/deals/paper')
  assert.ok((await page.locator('#terms').innerText()).includes('佣金'))
  await page.getByRole('button', { name: '预览申请流程' }).click()
  await page.locator('.preview:visible').waitFor()
  await page.clock.setFixedTime(new Date('2027-01-05T16:00:00Z'))
  await page.locator('[data-access] button').click()
  await page.locator('[data-access] button').waitFor({ state: 'hidden' })
  assert.ok((await page.locator('#terms').innerText()).includes('活动已结束'))
  await capture(page, '1280-expired')
  await page.clock.setFixedTime(clock)
  await go(page, '/deals/starport?token=demo-only')
  const app = page.locator('a[href^="tidetrace:"]')
  if (appPlatforms.includes('windows')) {
    assert.equal(await app.getAttribute('href'), 'tidetrace://deals/starport')
    await app.evaluate(node => node.addEventListener('click', event => event.preventDefault(), { once: true }))
    await app.click()
    assert.ok((await page.locator('[data-handoff]').innerText()).includes('未能唤起'))
  } else assert.equal(await app.count(), 0)
  await page.route('**/site-state.json', route => route.abort())
  await page.getByRole('button', { name: '预览申请流程' }).click()
  await page.locator('[data-access] button').waitFor({ state: 'hidden' })
  await page.unroute('**/site-state.json')
  await page.locator('#feedback summary').click()
  await page.locator('textarea[name=text]').fill('合成联调报告')
  await page.locator('input[name=url]').fill('https://provider.example/terms?secret=demo')
  await page.locator('#feedback button').click()
  assert.ok((await page.locator('#feedback [role=status]').innerText()).includes('查询参数'))
  await page.locator('input[name=url]').fill('https://provider.example/terms')
  if (feedbackUrl) {
    let count = 0
    await page.route(feedbackUrl, async route => {
      count++
      assert.equal(route.request().method(), 'POST')
      assert.deepEqual(route.request().postDataJSON(), { item_id: 'starport', type: 'invalid', text: '合成联调报告', url: 'https://provider.example/terms' })
      await route.fulfill({ status: count === 1 ? 503 : 202, json: { accepted: count === 2 }, headers: { 'Access-Control-Allow-Origin': origin } })
    })
    await page.locator('#feedback button').click()
    await page.getByText('服务未接受反馈', { exact: false }).waitFor()
    assert.equal(await page.locator('textarea[name=text]').inputValue(), '合成联调报告')
    await page.locator('#feedback button').click()
    await page.getByText('服务已接收反馈', { exact: false }).waitFor()
    assert.equal(count, 2)
  } else {
    await page.locator('#feedback button').click()
    await page.getByText('尚未提交', { exact: false }).waitFor()
  }
  await go(page, '/event/signal')
  await page.evaluate(() => localStorage.setItem('tide-event-signal', JSON.stringify({ revision: 2, nodes: {step1: 1, step2: 2}, latest: Date.parse('2026-12-30T09:00:00Z') })))
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(await page.locator('[data-delta]').first().innerText(), '新增进展')
  await page.getByRole('button', { name: '记下本次阅读进度' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(await page.locator('[data-delta]').first().innerText(), '')
  await go(page, '/deals/retired', 410)
  assert.equal(await page.locator('article,[data-share]').count(), 0)
  await go(page, '/deals/no-such-resource', 404)
  const newSnapshot = { ...state, snapshotKey: 'f'.repeat(64) }
  for (const path of ['/', '/deals/starport', '/download/', '/download/starport']) {
    await go(page, path)
    const distribution = page.locator('.availability, [data-handoff], .systems')
    assert.equal(await distribution.count(), 1, path)
    await page.route('**/site-state.json', route => route.fulfill({ json: newSnapshot }))
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.getByRole('link', { name: '重新读取当前页' }).waitFor()
    assert.equal(await distribution.count(), 0, path)
    assert.equal(await page.locator('a[href]').count(), 1, path)
    await page.unroute('**/site-state.json')
  }
  await context.close()
  console.log('故障注入 · 索引损坏、到期、回源失败、反馈、复访、撤回和 404 通过')
}

try {
  for (const width of [360, 800, 1280]) await checkWidth(width)
  await withoutScripts()
  await failuresAndTime()
  if (axeIssues.size) failures.push(...axeIssues)
  assert.deepEqual(failures, [])
  console.log('浏览器 ' + browser.version() + ' · 自动可访问性检查通过，截图保存在 ' + base)
} finally {
  if (failures.length) console.error(failures)
  if (axeIssues.size) console.error(...axeIssues)
  await browser.close()
  server.close()
}
