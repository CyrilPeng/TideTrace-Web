import { activeWindow, dealState, states, type Timing } from '../lib/benefits.ts'
import { observeTime, startClock } from './time.ts'

const root = document.documentElement
const theme = document.querySelector<HTMLButtonElement>('[data-theme-switch]')!
theme.hidden = false
theme.addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  root.dataset.theme = dark ? 'light' : 'dark'
  try { localStorage.setItem('tide-theme', root.dataset.theme) } catch {}
})

for (const share of document.querySelectorAll<HTMLElement>('[data-share]')) {
  share.hidden = false
  const input = share.querySelector('input')!
  const status = share.querySelector('span')!
  share.querySelector('button')!.addEventListener('click', async () => {
    const canonical = new URL(document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href)
    if (root.dataset.demo === 'yes') canonical.host = location.host
    if (root.dataset.demo === 'yes') canonical.protocol = location.protocol
    try {
      await navigator.clipboard.writeText(canonical.href)
      status.textContent = '已复制公开链接'
    } catch {
      input.value = canonical.href
      input.hidden = false
      input.select()
      status.textContent = '请选择并复制链接'
    }
  })
}

for (const element of document.querySelectorAll<HTMLElement>('[data-window]')) {
  const windowData = JSON.parse(element.dataset.window!)
  const key = 'tide-dismissed-' + element.dataset.banner
  let closed = false
  if (element.dataset.banner) {
    try { closed = localStorage.getItem(key) === 'yes' } catch {}
    element.querySelector('button')?.addEventListener('click', () => {
      closed = true
      element.hidden = true
      try { localStorage.setItem(key, 'yes') } catch {}
    })
  }
  observeTime(now => { element.hidden = closed || !activeWindow(windowData, now) }, [windowData.starts_at, windowData.ends_at])
}

const placements = [...document.querySelectorAll<HTMLElement>('[data-placement]')].map(element => ({
  element, entry: JSON.parse(element.dataset.placement!),
}))
if (placements.length) {
  observeTime(now => {
    const active = placements.filter(({ entry }) => activeWindow(entry, now))
    for (const placement of placements) {
      const visible = active.length === 1 && placement === active[0]
      placement.element.hidden = !visible
      placement.element.closest<HTMLElement>('[data-story]')!.classList.toggle('promoted', visible)
    }
  }, placements.flatMap(({ entry }) => [entry.starts_at, entry.ends_at]))
}

for (const element of document.querySelectorAll<HTMLElement>('[data-timing]')) {
  const timing: Timing = JSON.parse(element.dataset.timing!)
  observeTime(now => {
    const state = dealState(timing, now)
    element.dataset.state = state
    element.textContent = states[state]
  }, [timing.ends_at, timing.valid_until, timing.verified_at])
}
startClock()
