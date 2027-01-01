let serverTime = NaN
let checkedAt = NaN
let timer: ReturnType<typeof setTimeout>
let request: Promise<void> | undefined
const listeners = new Set<(time: number) => void>()
const deadlines = new Set<number>()

export function currentTime() {
  const elapsed = performance.now() - checkedAt
  if (!Number.isFinite(serverTime) || elapsed > 65000) return NaN
  const local = Date.now()
  const expected = serverTime + elapsed
  if (document.documentElement.dataset.demo === 'yes') return local
  return Math.abs(local - expected) > 300000 ? NaN : Math.max(expected, local)
}

function tick() {
  clearTimeout(timer)
  const now = currentTime()
  for (const listener of listeners) listener(now)
  const next = [...deadlines].filter(value => value > now).sort((left, right) => left - right)[0]
  if (next) timer = setTimeout(tick, Math.min(60000, next - now + 1))
}

export function observeTime(listener: (time: number) => void, dates: (string | null)[] = []) {
  for (const date of dates) if (date) deadlines.add(Date.parse(date))
  listeners.add(listener)
  tick()
  return () => listeners.delete(listener)
}

function outdated() {
  const main = document.createElement('main')
  main.className = 'wrap page'
  const title = document.createElement('h1')
  title.textContent = '此页已有更新或撤回'
  const reload = document.createElement('a')
  reload.href = location.pathname
  reload.className = 'button primary'
  reload.textContent = '重新读取当前页'
  document.title = '内容已更新 · 潮迹'
  document.querySelectorAll('meta[property^="og:"], meta[name="description"]').forEach(node => node.remove())
  main.append(title, reload)
  document.body.replaceChildren(main)
}

async function readClock() {
  const { sequence, generated, demo, snapshot } = document.documentElement.dataset
  try {
    const response = await fetch('/site-state.json', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5500) })
    if (!response.ok) throw new Error()
    const data = await response.json()
    if (data.sequence !== Number(sequence) || data.generated_at !== generated || data.snapshotKey !== snapshot || data.demo !== (demo === 'yes')) {
      if (data.sequence >= Number(sequence)) outdated()
      throw new Error()
    }
    serverTime = demo === 'yes' ? Date.now() : Date.parse(response.headers.get('date') ?? '')
    if (demo !== 'yes' && serverTime < Date.parse(generated!) - 300000) serverTime = NaN
    checkedAt = performance.now()
  } catch {
    serverTime = NaN
  }
  tick()
}

export function refreshTime() {
  request ??= readClock().finally(() => { request = undefined })
  return request
}

export function startClock() {
  void refreshTime()
  setInterval(() => { if (!document.hidden) void refreshTime() }, 60000)
  window.addEventListener('pageshow', event => { if (event.persisted) void refreshTime() })
  window.addEventListener('online', () => void refreshTime())
  document.addEventListener('visibilitychange', () => {
    serverTime = NaN
    tick()
    if (!document.hidden) void refreshTime()
  })
}
