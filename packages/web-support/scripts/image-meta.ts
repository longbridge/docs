/**
 * 帮助中心正文图片的格式和尺寸：读 docs/{locale}/topics/*.md 里所有 img 地址，用 Range 请求只取文件头，
 * 解析出格式和像素宽高，写到 docs/_images.json(地址 → { type, width, height })。
 * 构建时 TopicPage 据此给图片写 width/height,并且只给静态图加 !web(GIF 加了会裂，见 src/lib/article-images.ts)。
 *
 * - 上传地址按内容哈希命名、内容不变，已记录的地址直接复用，只探测新出现的图片。
 * - 尽力而为(整轮最多 60 秒):探测失败只告警、不写这一条(下次同步重试),也不让同步失败。没有记录的图片照常显示，只是不加 !web、不写宽高。
 *
 * 单独运行(在 app 目录):bun run ../../packages/web-support/scripts/image-meta.ts
 * 同步脚本 fetch-support.ts 结束时会自动调用。
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectImageSrcs, parseImageHeader, type ImageMeta, type ImageMetaMap } from '../src/lib/article-images'

export const IMAGE_META_FILE = '_images.json'
const CONCURRENCY = 8
const TIMEOUT_MS = 15_000
/** 整轮探测的时间上限：生产构建前也会同步，连不上图片服务器时不拖住构建，剩下的下次再探 */
const BUDGET_MS = 60_000
const HEAD_BYTES = 64 * 1024
/** JPEG 的 EXIF 段可能很长，64 KB 内找不到尺寸时再多读一些 */
const JPEG_RETRY_BYTES = 512 * 1024

async function readHead(url: string, maxBytes: number): Promise<Uint8Array> {
  const res = await fetch(url, {
    headers: { range: `bytes=0-${maxBytes - 1}`, 'user-agent': 'lb-docs-support-sync' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  // 服务端不支持 Range 时会回整张图，读够就停
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < maxBytes) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  await reader.cancel().catch(() => {})
  const out = new Uint8Array(Math.min(size, maxBytes))
  let off = 0
  for (const c of chunks) {
    const part = c.subarray(0, out.length - off)
    out.set(part, off)
    off += part.length
    if (off >= out.length) break
  }
  return out
}

export async function probeImage(src: string): Promise<ImageMeta | null> {
  const url = src.startsWith('//') ? `https:${src}` : src
  let meta = parseImageHeader(await readHead(url, HEAD_BYTES))
  if (meta?.type === 'jpeg' && !meta.width) meta = parseImageHeader(await readHead(url, JPEG_RETRY_BYTES)) ?? meta
  return meta
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback
  } catch {
    return fallback
  }
}

/** docs/ 下所有语言文章里的远程图片地址 */
export function collectDocsImageSrcs(docsDir: string): string[] {
  const out = new Set<string>()
  if (!existsSync(docsDir)) return []
  for (const d of readdirSync(docsDir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    const topicsDir = join(docsDir, d.name, 'topics')
    if (!existsSync(topicsDir)) continue
    for (const f of readdirSync(topicsDir)) {
      if (!f.endsWith('.md')) continue
      for (const src of collectImageSrcs(readFileSync(join(topicsDir, f), 'utf8'))) {
        if (/^(?:https?:)?\/\//i.test(src)) out.add(src)
      }
    }
  }
  return [...out]
}

export async function updateImageMeta(docsDir: string): Promise<void> {
  const file = join(docsDir, IMAGE_META_FILE)
  const cache = readJson<ImageMetaMap>(file, {})
  const srcs = collectDocsImageSrcs(docsDir)
  const todo = srcs.filter((s) => !cache[s])
  let failed = 0
  let next = 0
  const deadline = Date.now() + BUDGET_MS
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, todo.length) }, async () => {
      while (next < todo.length && Date.now() < deadline) {
        const src = todo[next++]
        try {
          const meta = await probeImage(src)
          if (meta) cache[src] = meta
          else failed++
        } catch {
          failed++
        }
      }
    }),
  )
  // 只保留正文仍在用的图片，按地址排序，内容不变时文件也不变
  // 一张图一行，diff 好读
  const lines = [...srcs].sort().filter((s) => cache[s]).map((s) => `${JSON.stringify(s)}: ${JSON.stringify(cache[s])}`)
  writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`)
  console.log(`[images] ${srcs.length} images, ${todo.length} new: probed ${next}, ${failed} failed → ${file}`)
}

if (import.meta.main) {
  try {
    await updateImageMeta(join(process.cwd(), 'docs'))
  } catch (err) {
    console.warn('[images] skipped:', err)
  }
}
