/**
 * 神策(sensors)页面浏览上报。11-11 帮助中心从官网前端搬到本 Astro 站后没有接神策，
 * 数仓里帮助中心浏览几乎归零；这里补回，写法同开发者平台(longbridge/developers src/lib/sensors.ts)。
 *
 * - SDK 由 BaseLayout 的 <script defer> 加载，挂在 window.sensorsDataAnalytic201505。
 * - 首次加载上报 $pageview;文章页之间的无刷新切换(client-router.ts 用 pushState)由
 *   is_track_single_page 自动补报。
 * - 点击自动记 $WebClick,停留和滚动记 $WebStay,与开发者平台一致。
 * - 设备号：访客没去过主站时没有 device_id cookie,搬家后七成浏览因此不带 web_deviceId。
 *   这里照主站 packages/request/src/device-id.ts 的办法补：先读 cookie、再读 localStorage,
 *   都没有才用 FingerprintJS 生成(失败用随机 UUID),加域名后缀写回 localStorage 和一级域 cookie,
 *   主站之后读到同一个值，两边设备号一致。最多等 1.5 秒，超时先不带设备号上报，不阻塞统计。
 * - 任何异常都吞掉，统计不能影响页面。
 */
import {
  DEVICE_ID_STORAGE_KEY,
  commonProperties,
  deviceIdCookieString,
  pickCachedDeviceId,
  sensorsServerUrl,
  withDeviceIdDomainSuffix,
} from '../lib/sensors-core'

type SensorsSdk = {
  init: (config: Record<string, unknown>) => void
  quick: (name: string, ...args: unknown[]) => void
  registerPage: (properties: Record<string, unknown>) => void
}

const GLOBAL_KEY = 'sensorsDataAnalytic201505'
const POLL_MS = 100
const POLL_MAX_TRIES = 50 // 最多等 5 秒
const DEVICE_ID_WAIT_MS = 1500

const w = window as unknown as Record<string, unknown> & { __lbSupportSensors?: boolean }

function start(sdk: SensorsSdk): void {
  if (w.__lbSupportSensors) return
  w.__lbSupportSensors = true
  try {
    sdk.init({
      server_url: sensorsServerUrl(location.hostname),
      is_track_single_page: true,
      use_client_time: true,
      send_type: 'beacon',
      heatmap: { clickmap: 'default', scroll_notice_map: 'default', get_vtrack_config: false },
      show_log: false,
    })
    sdk.registerPage(commonProperties({ cookie: document.cookie, hostname: location.hostname, userAgent: navigator.userAgent }))
    sdk.quick('autoTrack')
  } catch {
    // ignore
  }
}

function saveDeviceId(id: string, toStorage: boolean): void {
  if (toStorage) {
    try {
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, id)
    } catch {
      // 隐私模式等写不进 localStorage,只写 cookie
    }
  }
  try {
    document.cookie = deviceIdCookieString(id, { hostname: location.hostname, https: location.protocol === 'https:' })
  } catch {
    // ignore
  }
}

async function generateDeviceId(): Promise<string> {
  try {
    const FingerprintJS = await import('@fingerprintjs/fingerprintjs')
    const fp = await FingerprintJS.load()
    const { visitorId } = await fp.get()
    return withDeviceIdDomainSuffix(visitorId, location.hostname)
  } catch {
    return withDeviceIdDomainSuffix(crypto.randomUUID(), location.hostname)
  }
}

/** 保证一级域 cookie 里有设备号(与主站同名同格式) */
async function ensureDeviceId(): Promise<void> {
  try {
    let stored: string | null = null
    try {
      stored = localStorage.getItem(DEVICE_ID_STORAGE_KEY)
    } catch {
      // ignore
    }
    const cached = pickCachedDeviceId({ cookie: document.cookie, stored })
    if (cached) {
      if (cached.fromStorage) saveDeviceId(cached.id, false)
      return
    }
    saveDeviceId(await generateDeviceId(), true)
  } catch {
    // ignore
  }
}

function waitForSdk(): Promise<SensorsSdk | undefined> {
  return new Promise((resolve) => {
    let tries = 0
    const tick = () => {
      const sdk = w[GLOBAL_KEY] as SensorsSdk | undefined
      if (sdk) return resolve(sdk)
      if (++tries < POLL_MAX_TRIES) setTimeout(tick, POLL_MS)
      else resolve(undefined)
    }
    tick()
  })
}

async function boot(): Promise<void> {
  const ensured = ensureDeviceId()
  const deviceReady = Promise.race([ensured, new Promise<void>((r) => setTimeout(r, DEVICE_ID_WAIT_MS))])
  const [sdk] = await Promise.all([waitForSdk(), deviceReady])
  if (!sdk) return
  start(sdk)
  // 设备号超时后才生成好的，补进公共属性，之后的浏览和点击带上
  void ensured.then(() => {
    try {
      sdk.registerPage(commonProperties({ cookie: document.cookie, hostname: location.hostname, userAgent: navigator.userAgent }))
    } catch {
      // ignore
    }
  })
}

void boot()
