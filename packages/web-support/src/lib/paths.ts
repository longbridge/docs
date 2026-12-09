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
