import { loadSite } from './publication.ts'
import { isDeal, route, type Card } from './protocol.ts'
import { createReleaseCatalog, emptyReleaseCatalog } from './releases.ts'
import { loadDeepLinks } from './deep-links.ts'

const loaded = loadSite(process.env)
export const { demo, site, domain, api, edition, editionSha256, snapshotKey, supported, feedback, releases } = loaded
export const releaseCatalog = loaded.config ? createReleaseCatalog(loaded.config)
  : emptyReleaseCatalog(edition.manifest.sequence, edition.manifest.generated_at)
export const deepLinks = loadDeepLinks(process.env, demo)
export const { home, manifest, withdrawals } = edition
export const { items } = home
export const stories = items.filter(item => !['deal', 'event'].includes(item.kind))
export const events = items.filter(item => item.kind === 'event')
export const deals = items.filter(isDeal)
export const authors = new Map(items.flatMap(item => item.author_id && item.byline ? [[item.author_id, item.byline]] : []))
export const sections = { article: '文章', event: '事件追踪', deals: '福利雷达', author: '作者' }
export const kinds = { brief: '简讯', opinion: '观点', original: '原创', event: '事件', notice: '公告', deal: '福利' }
export const detailOf = (item: Card) => edition.details[item.id]!
export const itemById = (id: string) => items.find(item => item.id === id)
export const channelName = (id: string) => home.channels.find(channel => channel.id === id)?.title
export const external = (value: string) => !demo || !/(^|\.)example$/.test(new URL(value).hostname)
export const publicPages = ['/', '/article/', '/author/', '/event/', '/deals/', '/download/', '/developers/', '/messages/',
  ...items.map(route), ...Array.from(authors.keys(), id => '/author/' + id)]

export function relatedTo(card: Card) {
  const publishers = new Set([card.publisher, ...detailOf(card).references.map(reference => reference.publisher)])
  return items.filter(other => {
    if (other.id === card.id) return false
    const references = detailOf(other).references
    return publishers.has(other.publisher) || references.some(reference => publishers.has(reference.publisher))
      || card.tags?.some(tag => other.tags?.includes(tag))
  })
}
