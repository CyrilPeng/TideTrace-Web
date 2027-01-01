import { demo, detailOf, items, kinds, manifest, site } from '../lib/site.ts'
import { route } from '../lib/protocol.ts'
import { xml, xmlResponse } from '../lib/xml.ts'

export function GET() {
  const records = items.filter(item => item.kind !== 'deal').map(item => {
    const url = site + route(item)
    const detail = detailOf(item)
    const description = [item.summary, item.disclosure, detail.correction && '更正 · ' + detail.correction,
      item.ai_assisted && 'AI 辅助整理', '修订 ' + item.revision, '更新于 ' + item.updated_at,
      ...detail.references.map(reference => reference.publisher + ' ' + reference.url)].filter(Boolean).join(' · ')
    return `<item><title>${xml(item.title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(item.published_at).toUTCString()}</pubDate>
      <dc:creator>${xml(item.byline ?? item.publisher)}</dc:creator><category>${kinds[item.kind]}</category>
      <description>${xml(description)}</description></item>`
  })
  return xmlResponse(`<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
    <title>潮迹 TideTrace${demo ? ' · 合成演示' : ''}</title><link>${site}/</link>
    <atom:link href="${site}/rss.xml" rel="self" type="application/rss+xml"/>
    <language>zh-CN</language><description>文章、观点与事件进展</description>
    <lastBuildDate>${new Date(manifest.generated_at).toUTCString()}</lastBuildDate>
    ${records.join('\n')}
  </channel></rss>`)
}
