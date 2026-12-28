import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  devicePlatform,
  homePlatform,
  isPhone,
  isPlatform,
  PLATFORMS,
  presetPlatforms,
  suits,
} from '../dist/device.js'
import { PlatformIcon } from '../dist/platform-icon.js'

test('isPlatform accepts only declared platforms', () => {
  assert.deepEqual(PLATFORMS, ['mobile', 'macos', 'windows', 'linux'])
  for (const platform of PLATFORMS) assert.equal(isPlatform(platform), true)
  for (const value of ['ios', 'android', 'darwin', '', null, undefined, 42]) {
    assert.equal(isPlatform(value), false)
  }
})

test('presetPlatforms intersects member platforms and returns undefined when empty or universal', () => {
  const map = new Map<string, readonly ('mobile' | 'macos' | 'windows' | 'linux')[]>([
    ['a', ['macos', 'windows']],
    ['b', ['windows', 'linux']],
    ['c', ['macos', 'linux']],
  ])
  const lookup = (id: string) => map.get(id)

  assert.deepEqual(presetPlatforms(['a', 'b'], lookup), ['windows'])
  assert.deepEqual(presetPlatforms(['a', 'b', 'c'], lookup), undefined)
  assert.deepEqual(presetPlatforms([], lookup), undefined)
  assert.deepEqual(presetPlatforms(['a', 'unknown'], lookup), undefined)
  assert.deepEqual(presetPlatforms(['unknown', 'a'], lookup), undefined)
})

test('suits and homePlatform resolve compatibility and preferred section', () => {
  assert.equal(suits(undefined, undefined), true)
  assert.equal(suits(undefined, 'linux'), true)
  assert.equal(suits(['macos', 'windows'], 'macos'), true)
  assert.equal(suits(['macos', 'windows'], 'linux'), false)
  assert.equal(suits(['macos', 'windows'], undefined), false)

  assert.equal(homePlatform(undefined, 'macos'), undefined)
  assert.equal(homePlatform(['macos', 'windows'], 'windows'), 'windows')
  assert.equal(homePlatform(['macos', 'windows'], 'linux'), 'macos')
  assert.equal(homePlatform(['linux'], undefined), 'linux')
  assert.equal(homePlatform([], 'macos'), undefined)
})

test('isPhone and devicePlatform classify phones, desktops, tablets, and unknown devices', () => {
  assert.equal(isPhone(undefined), false)
  assert.equal(isPhone(null), false)
  assert.equal(isPhone({ userAgentData: { mobile: true } }), true)
  assert.equal(isPhone({ userAgentData: { mobile: false }, userAgent: 'iPhone OS 18' }), true)
  assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (iPod touch)' }), true)
  assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' }), true)
  assert.equal(isPhone({ userAgent: 'Windows Phone 10.0' }), true)
  assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Tablet)' }), false)
  assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' }), false)

  assert.equal(devicePlatform(undefined), undefined)
  assert.equal(devicePlatform(null), undefined)
  assert.equal(devicePlatform({ userAgentData: { mobile: true, platform: 'Android' } }), 'mobile')
  assert.equal(devicePlatform({ userAgent: 'Linux; Android 14; Tablet', platform: 'Linux armv8l' }), undefined)
  assert.equal(devicePlatform({ userAgent: 'iPad; CPU OS 17_0', platform: 'iPad' }), undefined)
  assert.equal(devicePlatform({ platform: 'MacIntel', maxTouchPoints: 5 }), undefined)
  assert.equal(devicePlatform({ platform: 'MacIntel', maxTouchPoints: 1 }), 'macos')
  assert.equal(devicePlatform({ userAgent: 'Macintosh; Intel Mac OS X' }), 'macos')
  assert.equal(devicePlatform({ userAgentData: { platform: 'macOS' } }), 'macos')
  assert.equal(devicePlatform({ platform: 'Win32' }), 'windows')
  assert.equal(devicePlatform({ userAgent: 'Windows NT 10.0' }), 'windows')
  assert.equal(devicePlatform({ platform: 'Linux x86_64' }), 'linux')
  assert.equal(devicePlatform({ userAgent: 'X11; FreeBSD amd64' }), 'linux')
  assert.equal(devicePlatform({ userAgent: 'CustomBrowser/1.0' }), undefined)
})

test('PlatformIcon renders 24x24 currentColor aria-hidden svg with distinct glyphs per platform', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>')
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    actFlag: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT,
  }
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true })
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

  const container = dom.window.document.createElement('div')
  dom.window.document.body.appendChild(container)
  const root = createRoot(container)
  const paths = new Set<string>()
  try {
    for (const platform of PLATFORMS) {
      await act(async () => {
        root.render(React.createElement(PlatformIcon, { platform, size: 18 }))
      })
      const svg = container.querySelector('svg')
      assert.ok(svg !== null)
      assert.equal(svg.getAttribute('viewBox'), '0 0 24 24')
      assert.equal(svg.getAttribute('width'), '18')
      assert.equal(svg.getAttribute('height'), '18')
      assert.equal(svg.getAttribute('fill'), 'currentColor')
      assert.equal(svg.getAttribute('aria-hidden'), 'true')
      const path = svg.querySelector('path')
      assert.ok(path !== null)
      const d = path.getAttribute('d')
      assert.ok(d && d.length > 0)
      paths.add(d)
    }
    assert.equal(paths.size, PLATFORMS.length)
  } finally {
    await act(async () => { root.unmount() })
    Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
    dom.window.close()
  }
})
