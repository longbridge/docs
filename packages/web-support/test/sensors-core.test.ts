import { describe, expect, test } from 'bun:test'
import {
  commonProperties,
  cookieDomain,
  deviceIdCookieString,
  isProductionHost,
  pickCachedDeviceId,
  readCookieFrom,
  sensorsServerUrl,
  stripDeviceIdDomainSuffix,
  withDeviceIdDomainSuffix,
} from '../src/lib/sensors-core'

describe('sensorsServerUrl', () => {
  test('正式域名报 production', () => {
    expect(isProductionHost('longbridge.com')).toBe(true)
    expect(isProductionHost('www.longbridge.com')).toBe(true)
    expect(sensorsServerUrl('longbridge.com')).toBe('https://event-tracking.lbkrs.com/sa?project=production')
  })
  test('canary 和本地报 default', () => {
    expect(isProductionHost('longbridge.xyz')).toBe(false)
    expect(isProductionHost('notlongbridge.com')).toBe(false)
    expect(sensorsServerUrl('longbridge.xyz')).toBe('https://event-forward.longbridge.xyz/sa?project=default')
    expect(sensorsServerUrl('localhost')).toBe('https://event-forward.longbridge.xyz/sa?project=default')
  })
})

describe('stripDeviceIdDomainSuffix', () => {
  test('去掉域名后两段后缀', () => {
    expect(stripDeviceIdDomainSuffix('abc123-longbridge.com', 'longbridge.com')).toBe('abc123')
    expect(stripDeviceIdDomainSuffix('abc123-longbridge.xyz', 'www.longbridge.xyz')).toBe('abc123')
  })
  test('没有后缀原样返回', () => {
    expect(stripDeviceIdDomainSuffix('abc123', 'longbridge.com')).toBe('abc123')
    expect(stripDeviceIdDomainSuffix('abc123-longbridge.com', '')).toBe('abc123-longbridge.com')
  })
})

describe('readCookieFrom', () => {
  test('读取和解码', () => {
    expect(readCookieFrom('a=1; device_id=x%2Dy; b=2', 'device_id')).toBe('x-y')
    expect(readCookieFrom('my_device_id=1', 'device_id')).toBeUndefined()
    expect(readCookieFrom('device_id=%E0%A4%A', 'device_id')).toBeUndefined()
  })
})

describe('commonProperties', () => {
  test('有主站设备号时带 web_deviceId', () => {
    expect(commonProperties({ cookie: 'device_id=abc-longbridge.com', hostname: 'longbridge.com', userAgent: 'UA' })).toEqual({
      platform_type: 'web',
      user_agent: 'UA',
      site: 'longbridge.com',
      web_deviceId: 'abc',
    })
  })
  test('没有设备号时不带该字段', () => {
    expect(commonProperties({ cookie: '', hostname: 'longbridge.com', userAgent: 'UA' })).toEqual({
      platform_type: 'web',
      user_agent: 'UA',
      site: 'longbridge.com',
    })
  })
})

describe('设备号补生成', () => {
  test('加域名后缀，与 stripDeviceIdDomainSuffix 互逆', () => {
    expect(withDeviceIdDomainSuffix('fp123', 'longbridge.com')).toBe('fp123-longbridge.com')
    expect(stripDeviceIdDomainSuffix(withDeviceIdDomainSuffix('fp123', 'www.longbridge.com'), 'www.longbridge.com')).toBe('fp123')
    expect(withDeviceIdDomainSuffix('fp123', '')).toBe('fp123')
  })
  test('一级域，本地不写 domain', () => {
    expect(cookieDomain('longbridge.com')).toBe('.longbridge.com')
    expect(cookieDomain('www.longbridge.xyz')).toBe('.longbridge.xyz')
    expect(cookieDomain('localhost')).toBeUndefined()
    expect(cookieDomain('127.0.0.1')).toBeUndefined()
  })
  test('cookie 字符串与主站默认属性一致', () => {
    expect(deviceIdCookieString('fp123-longbridge.com', { hostname: 'longbridge.com', https: true })).toBe(
      'device_id=fp123-longbridge.com; path=/; max-age=2592000; samesite=lax; domain=.longbridge.com; secure',
    )
    expect(deviceIdCookieString('a b', { hostname: 'localhost', https: false })).toBe('device_id=a%20b; path=/; max-age=2592000; samesite=lax')
  })
  test('先用 cookie,再用 localStorage,都没有返回 undefined', () => {
    expect(pickCachedDeviceId({ cookie: 'device_id=c1', stored: 's1' })).toEqual({ id: 'c1', fromStorage: false })
    expect(pickCachedDeviceId({ cookie: 'x=1', stored: 's1' })).toEqual({ id: 's1', fromStorage: true })
    expect(pickCachedDeviceId({ cookie: '', stored: null })).toBeUndefined()
    expect(pickCachedDeviceId({ cookie: '', stored: '' })).toBeUndefined()
  })
  test('写入的 cookie 能被 commonProperties 读到并去后缀', () => {
    const cookie = deviceIdCookieString('fp123-longbridge.com', { hostname: 'longbridge.com', https: true }).split('; ')[0]
    expect(commonProperties({ cookie, hostname: 'longbridge.com', userAgent: 'UA' }).web_deviceId).toBe('fp123')
  })
})
