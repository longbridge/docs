/**
 * 文章正文图片优化(构建时处理 CMS 原始 HTML):
 * 1. pub.pbkrs.com 的静态图(PNG / JPEG / WebP)地址没有 `!` 样式后缀时加 `!web`,由阿里云 OSS 转成 webp(像素尺寸不变)。
 *    GIF 不加：大动图经 `!web` 处理会返回 400(MemLimitExceeded)或超时，图会裂;格式未知的也不加。
 * 2. 有尺寸数据的图片写 width / height,浏览器据此预留位置，图片加载后不再把下文顶下去(CLS)。
 * 3. 第一张图 fetchpriority="high",其余 loading="lazy" decoding="async"。
 * 已有的同名属性一律不覆盖。尺寸和格式来自同步时读取的图片文件头(docs/_images.json,见 scripts/image-meta.ts)。
 */

export type ImageType = 'png' | 'jpeg' | 'gif' | 'webp' | 'svg'
export interface ImageMeta {
  type: ImageType
  width?: number
  height?: number
}
export type ImageMetaMap = Record<string, ImageMeta>

/** 能安全加 !web 的格式 */
const WEB_STYLE_TYPES = new Set<ImageType>(['png', 'jpeg', 'webp'])
const PBKRS_RE = /^(?:https?:)?\/\/pub\.pbkrs\.com\//i
const IMG_TAG_RE = /<img\b([^>]*?)(\s*\/)?>/gi
const SRC_RE = /(\ssrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i

const hasAttr = (attrs: string, name: string) => new RegExp(`(?:^|\\s)${name}(?:\\s*=|\\s|$)`, 'i').test(attrs)

function readSrc(attrs: string): string | undefined {
  const m = attrs.match(SRC_RE)
  return m ? (m[2] ?? m[3] ?? m[4]) : undefined
}

/** 正文里所有 img 的地址(去重，按出现顺序) */
export function collectImageSrcs(html: string): string[] {
  const out = new Set<string>()
  for (const m of html.matchAll(IMG_TAG_RE)) {
    const src = readSrc(m[1])
    if (src) out.add(src)
  }
  return [...out]
}

/** pub.pbkrs.com 静态图加 !web;已有 ! 后缀、非 pbkrs、GIF、格式未知的原样返回 */
export function withWebStyle(src: string, meta?: ImageMeta): string {
  if (!PBKRS_RE.test(src) || !meta || !WEB_STYLE_TYPES.has(meta.type)) return src
  const m = src.match(/^([^?#]*)(.*)$/)!
  if (m[1].includes('!')) return src
  return `${m[1]}!web${m[2]}`
}

export function optimizeArticleImages(html: string, meta: ImageMetaMap): string {
  let index = 0
  return html.replace(IMG_TAG_RE, (_tag, rawAttrs: string, slash: string | undefined) => {
    const first = index++ === 0
    let attrs = rawAttrs
    const src = readSrc(attrs)
    const info = src ? meta[src] : undefined
    if (src) {
      const next = withWebStyle(src, info)
      if (next !== src) {
        attrs = attrs.replace(SRC_RE, (_m, pre: string, dq?: string, sq?: string) =>
          dq !== undefined ? `${pre}"${next}"` : sq !== undefined ? `${pre}'${next}'` : `${pre}${next}`,
        )
      }
    }
    const add: string[] = []
    if (info?.width && info.height && !hasAttr(attrs, 'width') && !hasAttr(attrs, 'height')) {
      add.push(`width="${info.width}"`, `height="${info.height}"`)
    }
    if (first) {
      if (!hasAttr(attrs, 'fetchpriority')) add.push('fetchpriority="high"')
    } else {
      if (!hasAttr(attrs, 'loading')) add.push('loading="lazy"')
      if (!hasAttr(attrs, 'decoding')) add.push('decoding="async"')
    }
    return `<img${attrs}${add.map((a) => ` ${a}`).join('')}${slash ? '/' : ''}>`
  })
}

// ---------- 图片文件头解析(同步脚本用 Range 只取前几十 KB) ----------

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.subarray(start, start + len))
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1]
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3])

/** EXIF 方向 5～8 表示显示时旋转 90°,宽高要对调 */
function exifOrientation(b: Uint8Array, start: number, end: number): number | undefined {
  if (end - start < 14 || ascii(b, start, 6) !== 'Exif\0\0') return undefined
  const t = start + 6
  const le = ascii(b, t, 2) === 'II'
  const r16 = (i: number) => (le ? u16le(b, i) : u16be(b, i))
  const r32 = (i: number) => (le ? (u16le(b, i) | (u16le(b, i + 2) << 16)) >>> 0 : u32be(b, i))
  const ifd = t + r32(t + 4)
  if (ifd + 2 > end) return undefined
  const n = r16(ifd)
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12
    if (e + 12 > end) return undefined
    if (r16(e) === 0x0112) return r16(e + 8)
  }
  return undefined
}

function parseJpeg(b: Uint8Array): ImageMeta {
  let i = 2
  let orientation: number | undefined
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return { type: 'jpeg' }
    const marker = b[i + 1]
    if (marker === 0xff) { i++; continue }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue }
    const len = u16be(b, i + 2)
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isSof) {
      if (i + 9 > b.length) return { type: 'jpeg' }
      const height = u16be(b, i + 5)
      const width = u16be(b, i + 7)
      if (!width || !height) return { type: 'jpeg' }
      return orientation && orientation >= 5 ? { type: 'jpeg', width: height, height: width } : { type: 'jpeg', width, height }
    }
    if (marker === 0xe1 && orientation === undefined) orientation = exifOrientation(b, i + 4, Math.min(b.length, i + 2 + len))
    i += 2 + len
  }
  return { type: 'jpeg' }
}

/** 根据文件头判断格式和像素尺寸;认不出返回 null,尺寸读不到时只给格式 */
export function parseImageHeader(b: Uint8Array): ImageMeta | null {
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && ascii(b, 12, 4) === 'IHDR') {
    return { type: 'png', width: u32be(b, 16), height: u32be(b, 20) }
  }
  if (b.length >= 10 && ascii(b, 0, 3) === 'GIF') return { type: 'gif', width: u16le(b, 6), height: u16le(b, 8) }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return parseJpeg(b)
  if (b.length >= 16 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const chunk = ascii(b, 12, 4)
    if (chunk === 'VP8X' && b.length >= 30) return { type: 'webp', width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 }
    if (chunk === 'VP8L' && b.length >= 25 && b[20] === 0x2f) {
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0
      return { type: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
    if (chunk === 'VP8 ' && b.length >= 30 && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { type: 'webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
    }
    return { type: 'webp' }
  }
  const head = ascii(b, 0, Math.min(b.length, 512)).trimStart()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return { type: 'svg' }
  return null
}
