import { describe, expect, test } from 'bun:test'
import { collectImageSrcs, optimizeArticleImages, parseImageHeader, type ImageMetaMap } from '../src/lib/article-images'

const PNG = 'https://pub.pbkrs.com/uploads/2025/aaa'
const JPG = 'https://pub.pbkrs.com/uploads/2025/bbb'
const GIF = 'https://pub.pbkrs.com/uploads/2025/ccc'
const META: ImageMetaMap = {
  [PNG]: { type: 'png', width: 1136, height: 532 },
  [JPG]: { type: 'jpeg', width: 800, height: 600 },
  [GIF]: { type: 'gif', width: 400, height: 300 },
}

describe('optimizeArticleImages', () => {
  test('pub.pbkrs.com 静态图加 !web,写宽高;第一张高优先级，其余懒加载', () => {
    const html = `<p>a</p><img src="${PNG}" alt="x"/><p>b</p><img src="${JPG}"/>`
    expect(optimizeArticleImages(html, META)).toBe(
      `<p>a</p><img src="${PNG}!web" alt="x" width="1136" height="532" fetchpriority="high"/>` +
        `<p>b</p><img src="${JPG}!web" width="800" height="600" loading="lazy" decoding="async"/>`,
    )
  })

  test('GIF 动图不加 !web(阿里云处理大动图会报错),仍写宽高和懒加载', () => {
    const out = optimizeArticleImages(`<img src="${PNG}"/><img src="${GIF}"/>`, META)
    expect(out).toContain(`<img src="${GIF}" width="400" height="300" loading="lazy" decoding="async"/>`)
  })

  test('已有 ! 样式后缀的、非 pbkrs.com 的、格式未知的都不改地址', () => {
    const html = [
      `<img src="${PNG}!w1200"/>`,
      `<img src="${JPG}!jpg"/>`,
      `<img src="https://assets.lbctrl.com/uploads/1.jpeg"/>`,
      `<img src="https://pub.pbkrs.com/uploads/2025/unknown"/>`,
      `<img src="https://pub.pbkrs.com.evil.com/uploads/x"/>`,
    ].join('')
    const out = optimizeArticleImages(html, {
      ...META,
      'https://assets.lbctrl.com/uploads/1.jpeg': { type: 'jpeg', width: 10, height: 20 },
    })
    expect(out).not.toContain('!web')
    // 非 pbkrs 图也能写宽高
    expect(out).toContain('<img src="https://assets.lbctrl.com/uploads/1.jpeg" width="10" height="20" loading="lazy" decoding="async"/>')
    // 拿不到尺寸就不写宽高
    expect(out).toContain('<img src="https://pub.pbkrs.com/uploads/2025/unknown" loading="lazy" decoding="async"/>')
  })

  test('协议相对地址和 http 地址也识别为 pbkrs', () => {
    const meta: ImageMetaMap = { '//pub.pbkrs.com/a': { type: 'png' }, 'http://pub.pbkrs.com/b': { type: 'webp' } }
    const out = optimizeArticleImages('<img src="//pub.pbkrs.com/a"><img src="http://pub.pbkrs.com/b">', meta)
    expect(out).toBe('<img src="//pub.pbkrs.com/a!web" fetchpriority="high"><img src="http://pub.pbkrs.com/b!web" loading="lazy" decoding="async">')
  })

  test('已有的 width/height/loading/decoding/fetchpriority 不覆盖', () => {
    const html = `<img loading="eager" src="${PNG}" width="100" HEIGHT="50"/><img decoding="sync" src="${JPG}">`
    expect(optimizeArticleImages(html, META)).toBe(
      `<img loading="eager" src="${PNG}!web" width="100" HEIGHT="50" fetchpriority="high"/><img decoding="sync" src="${JPG}!web" width="800" height="600" loading="lazy">`,
    )
  })

  test('没有图片或没有 src 的标签原样返回', () => {
    expect(optimizeArticleImages('<p>no image</p>', META)).toBe('<p>no image</p>')
    expect(optimizeArticleImages('<img alt="x">', META)).toBe('<img alt="x" fetchpriority="high">')
  })

  test('单引号 src 也能处理', () => {
    expect(optimizeArticleImages(`<img src='${PNG}'>`, META)).toBe(`<img src='${PNG}!web' width="1136" height="532" fetchpriority="high">`)
  })
})

test('collectImageSrcs 去重取出所有 img 地址', () => {
  expect(collectImageSrcs(`<img src="a"><p><IMG alt='' src='b'/></p><img src="a">`)).toEqual(['a', 'b'])
})

describe('parseImageHeader', () => {
  const bytes = (...parts: (number[] | string)[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))
  const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  const u16le = (n: number) => [n & 255, (n >>> 8) & 255]

  test('PNG', () => {
    const png = bytes([0x89], 'PNG\r\n', [0x1a, 0x0a], u32be(13), 'IHDR', u32be(1136), u32be(532))
    expect(parseImageHeader(png)).toEqual({ type: 'png', width: 1136, height: 532 })
  })

  test('GIF', () => {
    expect(parseImageHeader(bytes('GIF89a', u16le(400), u16le(300)))).toEqual({ type: 'gif', width: 400, height: 300 })
  })

  test('JPEG 跳过 APP 段找到 SOF', () => {
    const app1 = [0xff, 0xe1, 0x00, 0x06, 1, 2, 3, 4]
    const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20]
    expect(parseImageHeader(new Uint8Array([0xff, 0xd8, ...app1, ...sof0]))).toEqual({ type: 'jpeg', width: 800, height: 600 })
  })

  test('JPEG 的 EXIF 方向是 6(旋转 90°)时宽高对调', () => {
    // APP1: "Exif\0\0" + TIFF 头(MM,IFD0 偏移 8) + 1 个条目：0x0112 SHORT 1 = 6
    const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0]
    const exif = [...[...'Exif'].map((c) => c.charCodeAt(0)), 0, 0, ...tiff]
    const app1 = [0xff, 0xe1, 0x00, exif.length + 2, ...exif]
    const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20]
    expect(parseImageHeader(new Uint8Array([0xff, 0xd8, ...app1, ...sof0]))).toEqual({ type: 'jpeg', width: 600, height: 800 })
  })

  test('JPEG 头不完整时只给格式', () => {
    expect(parseImageHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00, 1, 2]))).toEqual({ type: 'jpeg' })
  })

  test('WebP VP8X / VP8L / VP8', () => {
    const vp8x = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0], [0, 0, 0, 0], [0x6f, 0x04, 0x00], [0x13, 0x02, 0x00])
    expect(parseImageHeader(vp8x)).toEqual({ type: 'webp', width: 1136, height: 532 })
    // VP8L:14 位宽 -1、14 位高 -1,小端打包
    const w = 1135, h = 531
    const bits = w | (h << 14)
    const vp8l = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8L', [0, 0, 0, 0], [0x2f], [bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255])
    expect(parseImageHeader(vp8l)).toEqual({ type: 'webp', width: 1136, height: 532 })
    const vp8 = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ', [0, 0, 0, 0], [0, 0, 0], [0x9d, 0x01, 0x2a], u16le(1136), u16le(532))
    expect(parseImageHeader(vp8)).toEqual({ type: 'webp', width: 1136, height: 532 })
  })

  test('SVG 和未知格式', () => {
    expect(parseImageHeader(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toEqual({ type: 'svg' })
    expect(parseImageHeader(bytes('<?xml version="1.0"?><svg>'))).toEqual({ type: 'svg' })
    expect(parseImageHeader(bytes('hello world'))).toBeNull()
  })
})
