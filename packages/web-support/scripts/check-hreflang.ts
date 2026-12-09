/**
 * 构建后检查：产物里每个帮助中心首页、文章页的 hreflang 都指向存在的静态页，
 * 且有这篇静态页的语言都列上了(含页面自己)。不通过时列出前 20 条并非 0 退出。
 *
 * 用法 (在 app 目录、构建后执行):bun run ../../packages/web-support/scripts/check-hreflang.ts --region hk
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { getRegion } from '../region.mjs'
import { distFileOf } from '../src/lib/paths'

const regionFlag = process.argv.indexOf('--region')
const region = getRegion(regionFlag > -1 ? process.argv[regionFlag + 1] : '')
const DIST = join(process.cwd(), 'dist')
const opts = { origin: 'https://longbridge.com', region: region.code, locales: region.locales, defaultLocale: region.defaultLocale }
const prefixOf = (l: string) => (l === region.defaultLocale ? '' : `${l}/`)

// rel:去掉语言前缀的产物路径，同一篇在各语言下 rel 相同
const pages: { locale: string; rel: string }[] = []
for (const l of region.locales) {
  pages.push({ locale: l, rel: 'support.html' })
  const dir = join(DIST, `${prefixOf(l)}support/topics`)
  for (const f of existsSync(dir) ? readdirSync(dir) : []) if (f.endsWith('.html')) pages.push({ locale: l, rel: `support/topics/${f}` })
}

const problems: string[] = []
let links = 0
for (const { locale, rel } of pages) {
  const page = `${prefixOf(locale)}${rel}`
  const html = readFileSync(join(DIST, page), 'utf8')
  const targets = new Set<string>()
  for (const m of html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) {
    links++
    const file = distFileOf(m[2], opts)
    if (!file) problems.push(`${page}: ${m[1]} ${m[2]} 不是本地区帮助中心地址`)
    else if (!existsSync(join(DIST, file))) problems.push(`${page}: ${m[1]} → ${file} 没有静态页`)
    else targets.add(file)
  }
  // 反向：有这篇静态页的语言都要列上
  for (const l of region.locales) {
    const file = `${prefixOf(l)}${rel}`
    if (existsSync(join(DIST, file)) && !targets.has(file)) problems.push(`${page}: 缺 ${region.hreflang[l]}(${file} 存在)`)
  }
}

console.log(`[hreflang] ${region.code}: ${pages.length} pages, ${links} hreflang links, ${problems.length} problems`)
if (problems.length > 0) {
  for (const p of problems.slice(0, 20)) console.error(`  ${p}`)
  process.exit(1)
}
