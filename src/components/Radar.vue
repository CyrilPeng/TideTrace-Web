<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { capability, cost, dateTime, dealState, payment, renewal, states } from '../lib/benefits.ts'
import {
  comparison, createOptions, defaults, facets, filterRows, labels, publicSearch, readFilters,
  type Facet, type RecordRow,
} from '../lib/catalog.ts'
import { observeTime } from '../scripts/time.ts'

const props = defineProps<{ digest: string, sequence: number, origin: string }>()
const records = shallowRef<RecordRow[]>([])
const filters = ref({ ...defaults })
const options = computed(() => createOptions(records.value))
const query = ref('')
const ready = ref(false)
const failed = ref(false)
const now = ref(NaN)
const panel = ref(false)
const feedback = ref('')
const selection = ref<string[]>([])
const toggle = ref<HTMLButtonElement>()
const firstFilter = ref<HTMLSelectElement>()
const comparisonDialog = ref<HTMLDialogElement>()
const compareButton = ref<HTMLButtonElement>()
const copyField = ref<HTMLInputElement>()
const results = computed(() => filterRows(records.value, filters.value, query.value, now.value))
const compared = computed(() => records.value.filter(row => selection.value.includes(row.id)))
const columns = computed(() => compared.value.map(row => ({ row, fields: comparison(row, now.value) })))
const fields = computed(() => Object.keys(columns.value[0]?.fields ?? {}) as (keyof ReturnType<typeof comparison>)[])
const sidebar: Facet[] = ['period', 'price', 'payment', 'renewal', 'capability', 'status', 'region', 'platform', 'cycle', 'protocol', 'eligibility']
const count = computed(() => facets.filter(field => field !== 'sort' && !!filters.value[field]).length)
let stopClock: (() => void) | undefined

function pageState() {
  return { ...history.state, radar: { search: query.value, selection: [...selection.value], position: window.scrollY } }
}

function remember() {
  if (ready.value) history.replaceState(pageState(), '')
}

function restore() {
  const saved = history.state?.radar
  filters.value = readFilters(new URLSearchParams(location.search), options.value)
  query.value = saved?.search ?? ''
  selection.value = records.value.filter(row => saved?.selection?.includes(row.id)).map(row => row.id).slice(0, 3)
  feedback.value = ''
  if (saved?.position) requestAnimationFrame(() => window.scrollTo(0, saved.position))
}

function apply() {
  feedback.value = ''
  if (copyField.value) copyField.value.hidden = true
  const search = publicSearch(filters.value, options.value)
  if (location.search !== search) history.pushState(pageState(), '', '/deals/' + search)
  else remember()
}

function reset() {
  query.value = ''
  filters.value = { ...defaults }
  apply()
}

async function share() {
  const url = (props.origin || location.origin) + '/deals/' + publicSearch(filters.value, options.value)
  try {
    await navigator.clipboard.writeText(url)
    feedback.value = '已复制公开筛选链接，搜索词和比较选择仅留在本页。'
  } catch {
    if (!copyField.value) return
    copyField.value.value = url
    copyField.value.hidden = false
    copyField.value.select()
    feedback.value = '请手动复制筛选链接。'
  }
}

async function openFilters() {
  panel.value = !panel.value
  await nextTick()
  if (panel.value) firstFilter.value?.focus()
  else toggle.value?.focus()
}

function openComparison() {
  remember()
  comparisonDialog.value?.showModal()
}

async function fetchRecords() {
  failed.value = false
  try {
    const response = await fetch('/deals/index.json', { cache: 'no-cache', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error()
    const bytes = await response.arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    if (hash !== props.digest) throw new Error()
    const data = JSON.parse(new TextDecoder().decode(bytes))
    if (data.sequence !== props.sequence || !Array.isArray(data.records)) throw new Error()
    records.value = data.records
    restore()
    stopClock = observeTime(value => { now.value = value }, records.value.flatMap(({ deal }) => [deal.verified_at, deal.ends_at, deal.valid_until]))
    ready.value = true
    document.getElementById('catalog-static')!.hidden = true
    window.addEventListener('popstate', restore)
    window.addEventListener('pagehide', remember)
  } catch {
    failed.value = true
  }
}

onMounted(fetchRecords)
onBeforeUnmount(() => {
  stopClock?.()
  window.removeEventListener('popstate', restore)
  window.removeEventListener('pagehide', remember)
})
</script>

<template>
  <div v-if="failed" class="actions" role="status">
    <p>搜索索引暂不可用，仍可浏览静态分类和详情。</p>
    <button type="button" class="button outline" @click="fetchRecords">重新加载</button>
  </div>
  <div v-if="ready" class="radar">
    <div class="toolbar">
      <label class="search">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="10" cy="10" r="7"/><path d="m15.5 15.5 6 6"/>
        </svg>
        <input v-model="query" type="search" aria-label="搜索福利" autocomplete="off" placeholder="搜索资源、用途或提供方" @input="remember" />
      </label>
      <button ref="toggle" class="button outline mobile" aria-controls="filters" :aria-expanded="panel" @click="openFilters">筛选{{ count ? ' · ' + count : '' }}</button>
      <button class="button outline" @click="share">分享筛选</button>
      <button ref="compareButton" class="button primary" :disabled="selection.length < 2" @click="openComparison">比较所选 ({{ selection.length }}/3)</button>
    </div>
    <p role="status" class="share-status">{{ feedback }}</p>
    <input ref="copyField" hidden readonly aria-label="公开筛选链接" />
    <nav class="categories" aria-label="资源分类">
      <button :aria-pressed="!filters.category" @click="filters.category = ''; apply()">全部</button>
      <button v-for="choice in options.category" :key="choice.value" :aria-pressed="choice.value === filters.category" @click="filters.category = choice.value; apply()">{{ choice.name }}</button>
    </nav>
    <div class="workspace">
      <aside id="filters" :class="{ open: panel }" @keydown.esc="panel && openFilters()">
        <div class="filter-heading"><h2>筛选条件</h2><button @click="reset">重置</button></div>
        <label v-for="field in sidebar" :key="field">
          <span>{{ labels[field] }}</span>
          <select :ref="element => { if (field === 'period') firstFilter = element as HTMLSelectElement }" v-model="filters[field]" @change="apply">
            <option value="">全部</option>
            <option v-for="choice in options[field]" :key="choice.value" :value="choice.value">{{ choice.name }}</option>
          </select>
        </label>
        <button class="button primary mobile" @click="openFilters">收起筛选 · {{ results.length }} 项</button>
      </aside>
      <section aria-label="福利结果">
        <div class="results-header">
          <p aria-live="polite">找到 <strong>{{ results.length }}</strong> 项资源</p>
          <select v-model="filters.sort" aria-label="排序" @change="apply">
            <option value="">编辑顺序</option>
            <option v-for="choice in options.sort" :key="choice.value" :value="choice.value">{{ choice.name }}</option>
          </select>
        </div>
        <div v-if="selection.length" class="selected">
          <button v-for="item in compared" :key="item.id" :aria-label="'移除 ' + item.title" @click="selection = selection.filter(id => id !== item.id); remember()">{{ item.publisher }} ×</button>
          <button v-if="selection.length >= 2" @click="openComparison">比较条件</button>
        </div>
        <div v-if="!results.length" class="empty">
          <h2>没有匹配的福利</h2>
          <p>试试减少筛选条件或更换关键词。</p>
          <button class="button outline" @click="reset">清除筛选和搜索</button>
        </div>
        <article v-for="item in results" :key="item.id" :data-offer="item.id">
          <div class="result-title">
            <div>
              <div class="meta">
                <span class="status" :data-state="dealState(item.deal, now)">{{ states[dealState(item.deal, now)] }}</span>
                <span>{{ item.publisher }}</span><span>修订 {{ item.revision }}</span><span v-if="item.ai_assisted">AI 辅助整理</span>
              </div>
              <h2><a :href="'/deals/' + item.id" @click="remember">{{ item.title }}</a></h2>
            </div>
            <label class="compare-check">
              <input v-model="selection" type="checkbox" :value="item.id" :aria-label="'比较 ' + item.title" :disabled="selection.length >= 3 && !selection.includes(item.id)" @change="remember" />比较
            </label>
          </div>
          <dl>
            <div><dt>额度与周期</dt><dd>{{ item.deal.quota || '未披露' }} · {{ item.deal.cycle || '未知' }}</dd></div>
            <div><dt>实际费用</dt><dd>{{ cost(item.deal) }} · {{ payment(item.deal.payment_required) }}</dd></div>
            <div><dt>到期安排</dt><dd :class="{ warning: item.deal.auto_renew }">{{ renewal(item.deal.auto_renew) }}</dd></div>
          </dl>
          <p>{{ item.deal.conditions }}</p>
          <p v-if="item.disclosure" class="warning">利益披露 · {{ item.disclosure }}</p>
          <div class="meta facts">
            <span>{{ item.deal.region }} · {{ item.deal.platform }}</span>
            <span v-if="item.deal.capabilities?.length" class="label">{{ item.deal.capabilities.map(capability).join(' · ') }}</span>
            <span v-if="item.deal.protocols?.length">协议 · {{ item.deal.protocols.join('、') }}</span>
          </div>
          <div class="meta facts">
            <span>核实于 {{ dateTime(item.deal.verified_at) }}</span>
            <span>有效至 {{ dateTime(item.deal.valid_until) }}</span>
            <span>{{ item.deal.ends_at ? '截止 ' + dateTime(item.deal.ends_at) : '未设固定截止' }}</span>
          </div>
        </article>
      </section>
    </div>
    <dialog ref="comparisonDialog" aria-labelledby="comparison-title" @close="compareButton?.focus()">
      <div class="dialog-header">
        <h2 id="comparison-title">资源比较</h2>
        <button class="button outline" autofocus @click="comparisonDialog?.close()">关闭比较</button>
      </div>
      <p class="meta">时间均为 UTC+8</p>
      <div class="comparison" :style="{ '--count': columns.length }">
        <div class="compare-row names">
          <strong>资源</strong>
          <a v-for="column in columns" :key="column.row.id" :href="'/deals/' + column.row.id" @click="remember">{{ column.row.title }}</a>
        </div>
        <div v-for="field in fields" :key="field" class="compare-row">
          <strong>{{ field }}</strong>
          <div v-for="column in columns" :key="column.row.id">{{ column.fields[field] }}</div>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.toolbar, .categories, .filter-heading, .results-header, .result-title, .compare-check, .dialog-header, .selected {
  display: flex; flex-wrap: wrap; gap: .65rem 1rem; align-items: center; justify-content: space-between;
}
.toolbar { margin-bottom: 1rem; }
.search { position: relative; display: flex; align-items: center; flex: 1 1 14rem; }
.search svg { color: var(--muted); position: absolute; left: 1rem; }
.search input[type=search] { padding-left: 3rem; min-height: 52px; }
.share-status { font-size: .92rem; color: var(--accent); }
.categories { gap: .3rem 1.65rem; border-bottom: 1px solid var(--line); justify-content: flex-start; padding-top: .65rem; }
.categories button { color: var(--muted); min-width: 48px; min-height: 48px; padding-block: .7rem; border-bottom: 3px solid transparent; }
.categories button[aria-pressed=true], .categories button:hover { border-color: var(--accent); color: var(--accent); font-weight: 650; }
.workspace { display: grid; grid-template-columns: minmax(13rem, 21%) minmax(0, 1fr); gap: clamp(1.9rem, 4vw, 4rem); padding-top: 1.5rem; }
.filter-heading h2 { font-size: 1.15rem; }
.filter-heading button, .selected button { color: var(--accent); min-height: 48px; min-width: 48px; }
aside label { display: block; margin-top: .9rem; }
aside label span { display: block; margin-bottom: .3rem; font-size: .89rem; font-weight: 630; }
select { font-size: .92rem; text-overflow: ellipsis; }
.results-header { padding-bottom: 1rem; border-bottom: 2px solid var(--ink); }
.results-header select { width: auto; }
.results-header strong { color: var(--accent); font-size: 1.24rem; }
.selected { justify-content: flex-start; background: var(--pale); padding-inline: .8rem; }
.selected button:last-child { margin-left: auto; }
.empty p { margin-block: 1rem; }
article { border-bottom: 1px solid var(--line); padding-block: 1.6rem; }
.result-title { align-items: flex-start; }
.result-title > div { flex: 1 1 12rem; }
.result-title h2 { font-size: clamp(1.23rem, 1.75vw, 1.5rem); margin: .44rem 0 .12rem; }
.result-title h2 a { color: var(--ink); }
.result-title h2 a:hover { color: var(--accent); }
.compare-check { min-height: 48px; color: var(--accent); gap: .45rem; font-size: .92rem; cursor: pointer; }
.compare-check:has(:disabled) { color: var(--muted); }
dl { display: grid; grid-template-columns: 1.1fr 1.1fr 1fr; gap: 1rem; margin-block: 1rem; padding: .85rem 1rem; background: var(--surface); border-radius: .5rem; }
dt { color: var(--muted); font-size: .8rem; }
dd { font-weight: 630; font-size: .96rem; }
.facts { font-size: .855rem; margin-top: .4rem; gap: .2rem .95rem; }
.mobile { display: none; }
dialog { color: var(--ink); background: var(--bg); padding: 0 clamp(1rem,3vw,2.25rem) 1.6rem; width: min(95vw, 58rem); max-width: 95vw; border: none; border-radius: 1rem; }
dialog::backdrop { background: rgb(2 19 22 / .56); }
.dialog-header { position: sticky; top: 0; background: var(--bg); padding-block: 1rem; }
.comparison { font-size: .96rem; }
.compare-row { display: grid; grid-template-columns: 7rem repeat(var(--count), minmax(0,1fr)); gap: 1rem; padding-block: .85rem; border-bottom: 1px solid var(--line); }
.compare-row.names { font-weight: 670; border-bottom: 2px solid var(--ink); }
@media(max-width: 58rem) {
  .workspace { grid-template-columns: minmax(0,1fr); gap: 1rem; }
  .mobile { display: inline-flex; }
  aside { display: none; }
  aside.open { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .65rem 1rem; }
  .filter-heading, aside .mobile { grid-column: 1/-1; }
  aside label { margin: .25rem 0; min-width: 0; }
  .toolbar { gap: .65rem; }
}
@media(max-width: 46rem) {
  .search { flex-basis: 100%; }
  .toolbar { justify-content: flex-start; gap: .45rem; }
  .toolbar button { font-size: .88rem; padding-inline: .7rem; flex: 1 1 auto; }
  .categories { gap: 0 .7rem; font-size: .9rem; }
  dl { grid-template-columns: 1fr; gap: .45rem; }
  dl div { display: flex; align-items: baseline; gap: .75rem; }
  dt { flex: 0 0 4.5rem; }
  .compare-row { grid-template-columns: repeat(var(--count), minmax(0,1fr)); gap: .4rem .65rem; font-size: .88rem; }
  .compare-row strong { grid-column: 1/-1; color: var(--muted); font-size: .8rem; }
  .result-title { gap: .4rem; }
}
</style>
