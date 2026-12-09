import { describe, expect, test } from 'bun:test'
import { cleanTitle, demoteH1, flattenTopics, normalizeTree, parseSitemapTopics, parseTopicFile, parseTopicUrl, renderTopicFile } from '../src/lib/content-format'
import { fmt } from '../src/lib/i18n'
import { buildNav, locateArticle } from '../src/lib/nav-core'
import { distFileOf, localesWithTopic } from '../src/lib/paths'

// 接口原始形状(PascalCase),取自 categories_tree 实际返回
const RAW = [
  {
    CategorySlug: 'acct', Title: 'Account ', Desc: 'd', Icon: 'i.png', Topics: [],
    Child: [
      { CategorySlug: 'open', Title: 'Open', Child: null, Topics: [{ Slug: 'a1', Title: 'A1' }, { Slug: 'a2', Title: 'A2' }] },
      { CategorySlug: 'sec', Title: 'Security', Topics: [{ Slug: 'a3', Title: 'A3' }], Child: [{ CategorySlug: 'deep', Title: 'Deep', Topics: [{ Slug: 'a4', Title: 'A4' }] }] },
      { CategorySlug: 'empty', Title: 'Empty', Topics: [] },
    ],
  },
  { CategorySlug: 'desk', Title: 'Desktop', Topics: [{ Slug: 'd1', Title: 'D1' }], Child: [{ CategorySlug: 'win', Title: 'Win', Topics: [{ Slug: 'd2', Title: 'D2' }] }] },
  { CategorySlug: 'none', Title: 'Nothing', Topics: [], Child: [] },
]

describe('content-format', () => {
  test('normalizeTree 归一字段并去掉标题首尾空白', () => {
    const tree = normalizeTree(RAW)
    expect(tree[0].title).toBe('Account')
    expect(tree[0].children[0].topics).toEqual([{ slug: 'a1', title: 'A1' }, { slug: 'a2', title: 'A2' }])
    expect(tree[0].children[0].children).toEqual([])
  })

  test('flattenTopics 先序遍历，带直属分类', () => {
    const flat = flattenTopics(normalizeTree(RAW))
    expect(flat.map((t) => `${t.categorySlug}/${t.slug}`)).toEqual(['open/a1', 'open/a2', 'sec/a3', 'deep/a4', 'desk/d1', 'win/d2'])
  })

  test('parseTopicUrl 解析 CMS 文章地址', () => {
    expect(parseTopicUrl('https://support.longbridgehk.com/topics/depositfunds/41fajdm')).toEqual({ categorySlug: 'depositfunds', slug: '41fajdm' })
    expect(parseTopicUrl('/hk/support/topics/x/y/')).toEqual({ categorySlug: 'x', slug: 'y' })
    expect(parseTopicUrl('https://example.com/other')).toBeNull()
    expect(parseTopicUrl(undefined)).toBeNull()
  })

  test('文章文件写出再读回保持一致(正文 HTML 原样保留)', () => {
    const rec = {
      slug: 'faq', categorySlug: 'marketoverview', topicId: '25388', title: 'Crypto "FAQ": 1',
      seoTitle: 'T | Longbridge', updatedAt: '1784789420',
      related: [{ categorySlug: 'c', slug: 's', title: 'R' }],
      content: '<p>a</p>\n\n    <figure class="image"><img src="x"/></figure>\n<p>b: c</p>',
    }
    const back = parseTopicFile('faq', renderTopicFile(rec))
    expect(back).toEqual({ ...rec, seoDescription: undefined, content: rec.content + '\n' })
  })
})

describe('nav-core', () => {
  const nav = buildNav(normalizeTree(RAW))

  test('无文章的分类不出现在导航里', () => {
    expect(nav.map((c) => c.slug)).toEqual(['acct', 'desk'])
    expect(nav[0].sections.map((s) => s.slug)).toEqual(['open', 'sec'])
  })

  test('一级分类直挂文章成为 direct 分组，三级文章并入所属二级分类', () => {
    expect(nav[1].sections[0]).toMatchObject({ slug: 'desk', direct: true })
    expect(nav[0].sections[1].articles.map((a) => a.path)).toEqual(['/support/topics/sec/a3', '/support/topics/deep/a4'])
    expect(nav[0].count).toBe(4)
  })

  test('上一篇 / 下一篇按导航顺序跨分类', () => {
    const loc = locateArticle(nav, 'd1')!
    expect(loc.category.slug).toBe('desk')
    expect(loc.prev?.slug).toBe('a4')
    expect(loc.next?.slug).toBe('d2')
    expect(locateArticle(nav, 'a1')?.prev).toBeUndefined()
    expect(locateArticle(nav, 'missing')).toBeNull()
  })
})

test('cleanTitle turns non-breaking spaces into normal spaces so titles can wrap', () => {
  expect(cleanTitle('How\u00a0can\u00a0users  open an\u202faccount ')).toBe('How can users open an account')
  expect(cleanTitle('如何從中銀國際轉倉到長橋證券\u00a0？')).toBe('如何從中銀國際轉倉到長橋證券 ？')
  expect(cleanTitle(undefined)).toBe('')
})

test('fmt picks the English plural suffix from count', () => {
  expect(fmt('Expand {count} more article{s}', { count: 1 })).toBe('Expand 1 more article')
  expect(fmt('Expand {count} more article{s}', { count: 9 })).toBe('Expand 9 more articles')
  expect(fmt('展開更多 {count} 篇', { count: 1 })).toBe('展開更多 1 篇')
})

describe('全量文章', () => {
  const XML = `<urlset>
  <url><loc>https://longbridge.com/hk/zh-HK/support/topics/28nggs8/16gwnlx</loc></url>
  <url><loc>https://longbridge.com/hk/en/support/topics/48l80xd/27b59wr</loc></url>
  <url><loc>https://longbridge.com/hk/support/topics/misc/account_qa</loc></url>
  <url><loc>https://longbridge.com/sg/zh-HK/support/topics/Other/privacy-policy</loc></url>
  <url><loc>https://longbridge.com/hk/zh-HK/support</loc></url>
</urlset>`

  test('parseSitemapTopics 只取本地区本语言的文章地址(默认语言段可省略)', () => {
    expect(parseSitemapTopics(XML, 'hk', 'zh-HK', 'zh-HK')).toEqual([
      { categorySlug: '28nggs8', slug: '16gwnlx' },
      { categorySlug: 'misc', slug: 'account_qa' },
    ])
    expect(parseSitemapTopics(XML, 'hk', 'en', 'zh-HK')).toEqual([{ categorySlug: '48l80xd', slug: '27b59wr' }])
    expect(parseSitemapTopics(XML, 'sg', 'en', 'en')).toEqual([])
  })

  test('demoteH1 把正文里的 h1 降成 h2,页面只留模板标题一个 H1', () => {
    expect(demoteH1('<H1 class="x">A</H1><p>b</p><h1>C</h1><h10>')).toBe('<h2 class="x">A</h2><p>b</p><h2>C</h2><h10>')
    expect(demoteH1('<h2>keep</h2>')).toBe('<h2>keep</h2>')
  })
})

describe('hreflang 只列有静态页的语言', () => {
  const HK = ['zh-HK', 'en', 'zh-CN']
  // 只有中文版的文章(CMS 没有英文版)
  const have: Record<string, Set<string>> = { 'zh-HK': new Set(['91xglo', 'a1']), 'en': new Set(['a1']), 'zh-CN': new Set(['91xglo', 'a1']) }
  const has = (l: string, s: string) => have[l].has(s)

  test('localesWithTopic 去掉没有这篇的语言，保持地区语言顺序', () => {
    expect(localesWithTopic(HK, '91xglo', has)).toEqual(['zh-HK', 'zh-CN'])
    expect(localesWithTopic(HK, 'a1', has)).toEqual(['zh-HK', 'en', 'zh-CN'])
  })

  test('distFileOf 把 hreflang 地址对到产物文件(默认语言不带语言段)', () => {
    const o = { origin: 'https://longbridge.com', region: 'hk', locales: HK, defaultLocale: 'zh-HK' }
    expect(distFileOf('https://longbridge.com/hk/support/topics/__lb_topic_cat__/91xglo', o)).toBe('support/topics/91xglo.html')
    expect(distFileOf('https://longbridge.com/hk/en/support/topics/misc/91xglo', o)).toBe('en/support/topics/91xglo.html')
    expect(distFileOf('https://longbridge.com/hk/zh-CN/support', o)).toBe('zh-CN/support.html')
    expect(distFileOf('https://longbridge.com/sg/en/support', o)).toBeNull()
    expect(distFileOf('https://longbridge.com/hk/zh-HK/support', o)).toBeNull()
  })
})
