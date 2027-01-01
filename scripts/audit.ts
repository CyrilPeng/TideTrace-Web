import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const placeholder = /\.example\b|example\.(?:com|net|org)\b|https?:\/\/(?:127\.0\.0\.1|localhost)\b|合成样刊|合成演示|示例地区|样例授权/i

export async function audit(directory: string) {
  const entries = await readdir(directory, { recursive: true })
  for (const file of entries) {
    if (file !== 'apple-app-site-association' && !/\.(html|xml|js|json|txt|css|svg)$/.test(file)) continue
    const body = await readFile(join(directory, file), 'utf8')
    if (placeholder.test(body)) throw new Error('生产产物包含合成材料或示例入口 · ' + file)
    if (file.endsWith('.html') && !body.includes('data-demo="no"')) throw new Error('页面未按正式模式生成 · ' + file)
  }
  const state = JSON.parse(await readFile(join(directory, 'site-state.json'), 'utf8'))
  if (state.demo !== false) throw new Error('生产产物缺少有效发布状态')
}
