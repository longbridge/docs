/** 站内页面路径(不含地区 / 语言前缀),与现网 /support 路由一一对应 */
export const HOME_PATH = '/support'
export const topicPath = (categorySlug: string, slug: string) => `/support/topics/${categorySlug}/${slug}`

/**
 * 兜底页 SEO 地址里的分类段占位符。兜底页构建时不知道是哪篇文章，由 nginx sub_filter
 * 在响应时替换成请求里的分类段(websites-nginx _hk_sg_support_docs_body.conf)。
 * 有静态产物的文章页直接写直属分类，不用它。只能出现在 HTML 里，nginx 只对 text/html 做替换。
 */
export const TOPIC_CAT_TOKEN = '__lb_topic_cat__'

/** 同上，文章 slug 的占位符。只用在兜底页(静态产物里没有的文章由它运行时拉详情) */
export const TOPIC_SLUG_TOKEN = '__lb_topic_slug__'

/**
 * 文章页 hreflang 只列有这篇静态页的语言(按地区配置的语言顺序)。CMS 里有的文章只有部分语言版本，
 * 给没有的语言也声明 hreflang 会让搜索引擎去抓一个不存在的地址。
 */
export function localesWithTopic(locales: readonly string[], slug: string, hasTopic: (locale: string, slug: string) => boolean): string[] {
  return locales.filter((l) => hasTopic(l, slug))
}

/**
 * hreflang / canonical 地址 → 构建产物里的文件(相对 dist),供构建后检查用。
 * 对外路径规则同 site.ts localePath:默认语言不带语言段；文章按 slug 只存一份，分类段任意。
 * 不是本地区帮助中心首页或文章地址的返回 null。
 */
export function distFileOf(href: string, o: { origin: string; region: string; locales: readonly string[]; defaultLocale: string }): string | null {
  if (!href.startsWith(`${o.origin}/${o.region}/`)) return null
  let rest = href.slice(o.origin.length + o.region.length + 2)
  let prefix = ''
  const seg = rest.split('/')[0]
  if (o.locales.includes(seg)) {
    if (seg === o.defaultLocale) return null
    prefix = `${seg}/`
    rest = rest.slice(seg.length + 1)
  }
  if (rest === 'support') return `${prefix}support.html`
  const m = rest.match(/^support\/topics\/[^/?#]+\/([^/?#]+)$/)
  return m ? `${prefix}support/topics/${m[1]}.html` : null
}
