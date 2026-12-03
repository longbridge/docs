/**
 * 官网帮助中心内容同步：按地区 × 语言拉取 CMS 分类树、推荐文章与全部文章详情(含不在分类树里的，见 pullAll)，
 * 生成 apps/web-{region}/docs/{locale}/ 下的 md(正文保留 CMS HTML) 与 JSON 索引。
 *
 * 用法 (在 app 目录执行):bun run ../../packages/web-support/scripts/fetch-support.ts --region hk
 * 环境变量:SUPPORT_SYNC_HOST 覆盖接口域名 (默认生产 mr.lbkrs.com，内容为公开已发布数据);
 *          SUPPORT_SITEMAP_HOST 覆盖帮助中心网站地图域名 (默认 longbridge.com)。
 *
 * 全部请求成功后才落盘;任何一篇失败即非 0 退出且不改动已有文件，避免发布残缺内容。
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_API_HOST, getRegion, supportHeaders } from '../region.mjs'
import { updateImageMeta } from './image-meta'
import { cleanTitle, normalizeTree, parseSitemapTopics, parseTopicUrl, flattenTopics, renderTopicFile, type SupportCategory, type TopicRecord, type RecommendedTopic } from '../src/lib/content-format'

const regionFlag = process.argv.indexOf('--region')
const regionCode = regionFlag > -1 ? process.argv[regionFlag + 1] : undefined
if (!regionCode) {
  console.error('[sync] missing --region <hk|sg>')
  process.exit(2)
}
const region = getRegion(regionCode)
const host = (process.env.SUPPORT_SYNC_HOST ?? DEFAULT_API_HOST).replace(/\/$/, '')
const DOCS_DIR = join(process.cwd(), 'docs')
const CONCURRENCY = 8
const SITEMAP_HOST = (process.env.SUPPORT_SITEMAP_HOST ?? 'https://longbridge.com').replace(/\/$/, '')
const SAFE_SLUG = /^[A-Za-z0-9_-]+$/
const TIMEOUT_MS = 30_000

async function getJson(path: string, locale: string): Promise<any> {
  const url = `${host}/api/forward${path}`
  let lastErr: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500 * attempt * attempt))
    try {
      const res = await fetch(url, {
        headers: { ...supportHeaders(region, locale), 'user-agent': 'lb-docs-support-sync' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = await res.json()
      // 查无此文:CMS 回 HTTP 200、业务码 404。全量清单里会有已删除的文章(网站地图、相关文章带来的),按不存在处理
      if (body?.code === 404) return null
      if (body?.code !== 0) throw new Error(`code ${body?.code} ${body?.message ?? ''}`)
      return body.data
    } catch (err) {
      lastErr = err
    }
  }
  throw new Error(`${url} [${locale}] failed: ${String(lastErr)}`)
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

interface LocaleSnapshot {
  locale: string
  tree: SupportCategory[]
  recommended: RecommendedTopic[]
  topics: TopicRecord[]
}

/** 帮助中心网站地图(补全文章清单的来源之一);拿不到只告警，不影响同步 */
async function fetchSitemapTopics(locale: string): Promise<{ categorySlug: string; slug: string }[]> {
  const url = `${SITEMAP_HOST}/sitemaps/${locale}/help-center/sitemap.xml`
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'lb-docs-support-sync' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parseSitemapTopics(await res.text(), region.code, locale, region.defaultLocale)
  } catch (err) {
    console.warn(`[sync] ${region.code}/${locale} sitemap skipped (${url}): ${String(err)}`)
    return []
  }
}

function toRecord(slug: string, categorySlug: string, data: any): TopicRecord | null {
  const topic = data?.data
  if (!topic?.title || !topic?.content) return null
  return {
    slug,
    categorySlug,
    topicId: data.id != null ? String(data.id) : undefined,
    title: cleanTitle(topic.title),
    seoTitle: cleanTitle(topic.seo_title) || undefined,
    seoDescription: topic.seo_description || undefined,
    updatedAt: topic.updated_at || undefined,
    related: (data.other_topics ?? [])
      .filter((o: any) => o?.slug && o?.title)
      .map((o: any) => ({ categorySlug: o.category_slug, slug: o.slug, title: cleanTitle(o.title) })),
    content: topic.content,
  }
}

/**
 * 全量文章：分类树只列导航里的文章，活动规则、独立页面等大量文章不在树里。清单取以下几路的并集，
 * 直到不再出现新分类、新文章：
 *   1. 各语言分类树;
 *   2. 帮助中心网站地图;
 *   3. 已知分类的文章列表(带 independent=1 才返回不在树里的文章);
 *   4. 已拉到的文章详情里的所属分类(categories)和相关文章(other_topics);
 *   5. app 目录下的 extra-topics.txt:列表接口查不到、只能直链打开的文章(手工补充，见文件头)。
 * 详情接口只认 slug,三种语言都按并集拉：线上任一语言地址能打开的文章，构建后照样有静态页。
 */
async function pullAll(): Promise<LocaleSnapshot[]> {
  const trees = new Map<string, SupportCategory[]>()
  const treeCategoryOf = new Map<string, Map<string, string>>()
  const candidates = new Map<string, string>() // slug → 请求用的分类段
  const categories = new Set<string>()
  let unsafe = 0
  const addCandidate = (slug: unknown, categorySlug: unknown) => {
    if (!slug || !categorySlug) return
    const s = String(slug)
    if (candidates.has(s)) return
    // 与 nginx 取 slug 的规则一致，只收安全字符(文件名、HTML 占位符都用它)
    if (!SAFE_SLUG.test(s)) return void unsafe++
    candidates.set(s, String(categorySlug))
  }

  for (const locale of region.locales) {
    const treeData = await getJson('/v1/support/categories_tree', locale)
    const tree = normalizeTree(treeData?.tree?.data ?? [])
    if (tree.length === 0) throw new Error(`[${locale}] categories_tree is empty`)
    trees.set(locale, tree)
    const walk = (c: SupportCategory) => { categories.add(c.slug); c.children.forEach(walk) }
    tree.forEach(walk)
    const own = new Map<string, string>()
    for (const ref of flattenTopics(tree)) { own.set(ref.slug, ref.categorySlug); addCandidate(ref.slug, ref.categorySlug) }
    treeCategoryOf.set(locale, own)
    for (const ref of await fetchSitemapTopics(locale)) { categories.add(ref.categorySlug); addCandidate(ref.slug, ref.categorySlug) }
  }
  const extraFile = join(process.cwd(), 'extra-topics.txt')
  if (existsSync(extraFile)) {
    for (const line of readFileSync(extraFile, 'utf8').split('\n')) {
      const [cat, slug] = line.trim().split('/')
      if (cat && slug && !cat.startsWith('#')) addCandidate(slug, cat)
    }
  }

  const listed = new Set<string>()
  const records = new Map(region.locales.map((l) => [l, new Map<string, TopicRecord | null>()]))
  for (let round = 1; ; round++) {
    const lists: { locale: string; cat: string }[] = []
    for (const locale of region.locales) for (const cat of categories) if (!listed.has(`${locale} ${cat}`)) lists.push({ locale, cat })
    await mapLimit(lists, CONCURRENCY, async ({ locale, cat }) => {
      listed.add(`${locale} ${cat}`)
      const data = await getJson(`/v1/support/topics/${encodeURIComponent(cat)}?independent=1`, locale)
      for (const t of data?.topics ?? []) addCandidate(t?.slug, cat)
    })

    const details: { locale: string; slug: string; cat: string }[] = []
    for (const locale of region.locales) {
      const got = records.get(locale)!
      for (const [slug, cat] of candidates) if (!got.has(slug)) details.push({ locale, slug, cat })
    }
    if (details.length === 0) break
    await mapLimit(details, CONCURRENCY, async ({ locale, slug, cat }) => {
      const data = await getJson(`/v1/support/topics/${encodeURIComponent(cat)}/${encodeURIComponent(slug)}`, locale)
      // 直属分类：在分类树里的沿用树(导航、上一篇下一篇按它);其余用 CMS 给的文章地址里的分类
      const categorySlug = treeCategoryOf.get(locale)!.get(slug) ?? parseTopicUrl(data?.data?.url)?.categorySlug ?? cat
      records.get(locale)!.set(slug, toRecord(slug, categorySlug, data))
      for (const c of data?.data?.categories ?? []) if (c?.slug) categories.add(String(c.slug))
      for (const o of data?.other_topics ?? []) addCandidate(o?.slug, o?.category_slug)
    })
    console.log(`[sync] ${region.code} round ${round}: ${categories.size} categories, ${candidates.size} candidate topics, ${details.length} detail requests`)
  }
  if (unsafe > 0) console.warn(`[sync] ${region.code} skipped ${unsafe} topic slugs with unsafe characters`)

  const snapshots: LocaleSnapshot[] = []
  for (const locale of region.locales) {
    const tree = trees.get(locale)!
    const got = records.get(locale)!
    for (const ref of flattenTopics(tree)) {
      if (!got.get(ref.slug)) console.warn(`[sync] ${region.code}/${locale} skip ${ref.categorySlug}/${ref.slug}: not found or empty`)
    }
    const topics = [...got.values()].filter((t): t is TopicRecord => t !== null)
    const present = new Set(topics.map((t) => t.slug))

    const recData = await getJson('/v1/support/topics/recommended_topics', locale)
    const recommended: RecommendedTopic[] = []
    for (const item of recData?.topics ?? []) {
      const parsed = parseTopicUrl(item?.url)
      if (!parsed || !present.has(parsed.slug) || !item.title) continue
      recommended.push({ slug: parsed.slug, categorySlug: parsed.categorySlug, title: cleanTitle(item.title) })
    }
    const inTree = flattenTopics(tree).filter((r) => present.has(r.slug)).length
    console.log(`[sync] ${region.code}/${locale}: ${tree.length} categories, ${topics.length} topics (${inTree} in tree), ${recommended.length} recommended`)
    snapshots.push({ locale, tree, recommended, topics })
  }
  return snapshots
}

function writeLocale(snap: LocaleSnapshot): void {
  const dir = join(DOCS_DIR, snap.locale)
  const topicsDir = join(dir, 'topics')
  mkdirSync(topicsDir, { recursive: true })
  const present = new Set(snap.topics.map((t) => t.slug))
  // 分类树里拉不到正文的文章同步剔除，导航不出现死链
  const prune = (cats: SupportCategory[]): SupportCategory[] =>
    cats.map((c) => ({ ...c, topics: c.topics.filter((t) => present.has(t.slug)), children: prune(c.children) }))
  writeFileSync(join(dir, '_tree.json'), JSON.stringify(prune(snap.tree), null, 2) + '\n')
  writeFileSync(join(dir, '_recommended.json'), JSON.stringify(snap.recommended, null, 2) + '\n')
  for (const t of snap.topics) writeFileSync(join(topicsDir, `${t.slug}.md`), renderTopicFile(t))
  for (const f of readdirSync(topicsDir)) {
    if (f.endsWith('.md') && !present.has(f.slice(0, -3))) rmSync(join(topicsDir, f))
  }
}

let snapshots: LocaleSnapshot[]
try {
  snapshots = await pullAll()
} catch (err) {
  console.error(`[sync] ${region.code} aborted, docs/ left untouched:`, err)
  process.exit(1)
}
for (const snap of snapshots) writeLocale(snap)
if (existsSync(DOCS_DIR)) {
  for (const d of readdirSync(DOCS_DIR, { withFileTypes: true })) {
    if (d.isDirectory() && !region.locales.includes(d.name)) rmSync(join(DOCS_DIR, d.name), { recursive: true })
  }
}
// 正文图片的格式和尺寸(构建时加 !web、写宽高用);尽力而为，失败不影响同步
try {
  await updateImageMeta(DOCS_DIR)
} catch (err) {
  console.warn(`[sync] ${region.code} image meta skipped:`, err)
}
console.log(`[sync] ${region.code} done → ${DOCS_DIR}`)
