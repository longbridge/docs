/**
 * 神策上报的纯函数部分(无 DOM 依赖，便于单测)。运行时见 scripts/sensors.ts。
 * 写法与开发者平台 longbridge/developers src/lib/sensors.ts 一致，上报到同一套神策项目、同一张浏览表。
 */

/** 上报地址：正式域名报 production 项目，其余(canary longbridge.xyz、本地)报 default 测试项目 */
const SERVER_URL = {
  production: 'https://event-tracking.lbkrs.com/sa?project=production',
  default: 'https://event-forward.longbridge.xyz/sa?project=default',
} as const

export function isProductionHost(hostname: string): boolean {
  return hostname === 'longbridge.com' || hostname.endsWith('.longbridge.com')
}

export function sensorsServerUrl(hostname: string): string {
  return isProductionHost(hostname) ? SERVER_URL.production : SERVER_URL.default
}

/**
 * 去掉主站给设备号加的「-域名后两段」后缀(如 abc123-longbridge.com → abc123)。
 * 同 longbridge-websites packages/request/src/device-id.ts stripDeviceIdDomainSuffix,
 * 主站上报 web_deviceId 前也这样处理。
 */
export function stripDeviceIdDomainSuffix(id: string, hostname: string): string {
  if (!hostname) return id
  const suffix = `-${hostname.split('.').slice(-2).join('.')}`
  return id.endsWith(suffix) ? id.slice(0, -suffix.length) : id
}

/** 从 document.cookie 字符串读取某个 cookie;没有或解码失败返回 undefined */
export function readCookieFrom(cookie: string, name: string): string | undefined {
  const m = cookie.match(new RegExp(`(?:^|; )${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=([^;]*)`))
  if (!m) return undefined
  try {
    return decodeURIComponent(m[1])
  } catch {
    return undefined
  }
}

/**
 * 公共属性，与官网主站 packages/sensors 同名同值，便于和主站浏览记录拼在一起：
 * 小写 platform_type、驼峰 web_deviceId(一级域 cookie device_id,主站或 scripts/sensors.ts 写入;没有就不带)。
 */
export function commonProperties(opts: { cookie: string; hostname: string; userAgent: string }): Record<string, string> {
  const raw = readCookieFrom(opts.cookie, DEVICE_ID_COOKIE)
  const deviceId = raw ? stripDeviceIdDomainSuffix(raw, opts.hostname) : ''
  return {
    platform_type: 'web',
    user_agent: opts.userAgent,
    site: opts.hostname,
    ...(deviceId ? { web_deviceId: deviceId } : {}),
  }
}

/**
 * 设备号 cookie 的名字、localStorage 键、有效期，与官网主站一致:
 * longbridge-websites packages/constants(COOKIE_KEY.DEVICE_ID / STORAGE_KEY.DEVICE_ID)、
 * packages/cookie(DEFAULT_COOKIE_EXPIRES_DAYS = 30,path=/,sameSite=lax,一级域)。
 */
export const DEVICE_ID_COOKIE = 'device_id'
export const DEVICE_ID_STORAGE_KEY = 'lb_device_id'
const DEVICE_ID_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

/** 主站给设备号加的「-域名后两段」后缀(abc123 → abc123-longbridge.com),同主站 withDomainSuffix */
export function withDeviceIdDomainSuffix(id: string, hostname: string): string {
  if (!hostname) return id
  return `${id}-${hostname.split('.').slice(-2).join('.')}`
}

/** 一级域(.longbridge.com),本地返回 undefined;同主站 packages/cookie getCookieDomain */
export function cookieDomain(hostname: string): string | undefined {
  if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1') return undefined
  const parts = hostname.split('.')
  return parts.length >= 2 ? `.${parts.slice(-2).join('.')}` : undefined
}

/** 拼写入 document.cookie 的设备号 cookie,属性与主站 setCookie 默认值一致 */
export function deviceIdCookieString(id: string, opts: { hostname: string; https: boolean }): string {
  const domain = cookieDomain(opts.hostname)
  return [
    `${DEVICE_ID_COOKIE}=${encodeURIComponent(id)}`,
    'path=/',
    `max-age=${DEVICE_ID_MAX_AGE_SECONDS}`,
    'samesite=lax',
    ...(domain ? [`domain=${domain}`] : []),
    ...(opts.https ? ['secure'] : []),
  ].join('; ')
}

/**
 * 已有的设备号：先看 cookie,再看 localStorage(主站两处都写)。
 * fromStorage 为 true 表示只在 localStorage 里有，调用方要把它回写 cookie。
 */
export function pickCachedDeviceId(opts: { cookie: string; stored: string | null | undefined }): { id: string; fromStorage: boolean } | undefined {
  const fromCookie = readCookieFrom(opts.cookie, DEVICE_ID_COOKIE)
  if (fromCookie) return { id: fromCookie, fromStorage: false }
  if (opts.stored) return { id: opts.stored, fromStorage: true }
  return undefined
}
