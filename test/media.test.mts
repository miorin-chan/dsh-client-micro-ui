import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  matchesMedia,
  observeMediaQuery,
  prefersReducedMotion,
  REDUCED_MOTION_QUERY,
  type MediaQueryTargetLike,
} from '../dist/media.js'
import { useMediaQuery, usePrefersReducedMotion } from '../dist/use-media.js'

function createFakeMediaTarget(initial: Record<string, boolean> = {}) {
  const state = new Map(Object.entries(initial))
  const listeners = new Map<string, Set<() => void>>()
  let removed = 0
  const target: MediaQueryTargetLike = {
    matchMedia(query: string) {
      return {
        get matches() {
          return state.get(query) === true
        },
        addEventListener(type, listener) {
          assert.equal(type, 'change')
          let set = listeners.get(query)
          if (!set) {
            set = new Set()
            listeners.set(query, set)
          }
          set.add(listener)
        },
        removeEventListener(type, listener) {
          assert.equal(type, 'change')
          removed += 1
          listeners.get(query)?.delete(listener)
        },
      }
    },
  }
  return {
    target,
    set(query: string, value: boolean) {
      state.set(query, value)
      for (const listener of listeners.get(query) ?? []) listener()
    },
    listenerCount(query: string) {
      return listeners.get(query)?.size ?? 0
    },
    removedCount() {
      return removed
    },
  }
}

test('matchesMedia and prefersReducedMotion handle missing, throwing, and live targets', () => {
  assert.equal(REDUCED_MOTION_QUERY, '(prefers-reduced-motion: reduce)')
  assert.equal(matchesMedia('(min-width: 600px)', null), false)
  assert.equal(matchesMedia('(min-width: 600px)', {}), false)
  assert.equal(matchesMedia('(min-width: 600px)', {
    matchMedia() { throw new Error('blocked') },
  }), false)

  const fake = createFakeMediaTarget({ [REDUCED_MOTION_QUERY]: true })
  assert.equal(prefersReducedMotion(fake.target), true)
  assert.equal(matchesMedia('(min-width: 600px)', fake.target), false)
})

test('matchesMedia inspects global window first, then globalThis when target is omitted', t => {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const prevMatchMedia = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
  t.after(() => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow)
    else delete (globalThis as Record<string, unknown>).window
    if (prevMatchMedia) Object.defineProperty(globalThis, 'matchMedia', prevMatchMedia)
    else delete (globalThis as Record<string, unknown>).matchMedia
  })

  const winFake = createFakeMediaTarget({ '(max-width: 500px)': true })
  Object.defineProperty(globalThis, 'window', { value: winFake.target, configurable: true })
  assert.equal(matchesMedia('(max-width: 500px)'), true)

  const globalFake = createFakeMediaTarget({ '(max-width: 500px)': true })
  Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true })
  Object.defineProperty(globalThis, 'matchMedia', { value: globalFake.target.matchMedia, configurable: true })
  assert.equal(matchesMedia('(max-width: 500px)'), true)
})

test('observeMediaQuery delivers changes and returns an idempotent cleanup', () => {
  const fake = createFakeMediaTarget({ '(prefers-color-scheme: dark)': false })
  const seen: boolean[] = []
  const stop = observeMediaQuery('(prefers-color-scheme: dark)', value => { seen.push(value) }, fake.target)
  fake.set('(prefers-color-scheme: dark)', true)
  fake.set('(prefers-color-scheme: dark)', false)
  assert.deepEqual(seen, [true, false])
  assert.equal(fake.listenerCount('(prefers-color-scheme: dark)'), 1)

  stop()
  stop()
  assert.equal(fake.removedCount(), 1)
  assert.equal(fake.listenerCount('(prefers-color-scheme: dark)'), 0)
  fake.set('(prefers-color-scheme: dark)', true)
  assert.deepEqual(seen, [true, false])

  // Missing matchMedia, throwing matchMedia, and mql without addEventListener are no-ops.
  observeMediaQuery('(x)', () => { throw new Error('unexpected') }, null)()
  observeMediaQuery('(x)', () => { throw new Error('unexpected') }, {
    matchMedia() { throw new Error('boom') },
  })()
  observeMediaQuery('(x)', () => { throw new Error('unexpected') }, {
    matchMedia: () => ({ matches: true }),
  })()

  // Missing removeEventListener must not throw on cleanup.
  let listener: (() => void) | undefined
  const noRemoveStop = observeMediaQuery('(x)', value => { seen.push(value) }, {
    matchMedia: () => ({
      matches: true,
      addEventListener(_type, fn) { listener = fn },
    }),
  })
  listener?.()
  noRemoveStop()
  assert.deepEqual(seen, [true, false, true])
})

test('useMediaQuery and usePrefersReducedMotion sync with fallback, initial match, updates, and unmount', async () => {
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
  const observed: string[] = []

  function Probe({ query, fallback }: { query: string; fallback?: boolean }) {
    const matched = useMediaQuery(query, fallback)
    const reduced = usePrefersReducedMotion()
    observed.push(`${query}:${matched}:${reduced}`)
    return React.createElement('span', null, `${matched}:${reduced}`)
  }

  try {
    // jsdom lacks window.matchMedia by default -> fallback is used.
    await act(async () => {
      root.render(React.createElement(Probe, { query: '(min-width: 800px)', fallback: true }))
    })
    assert.equal(container.textContent, 'true:false')

    const fake = createFakeMediaTarget({
      '(min-width: 800px)': false,
      [REDUCED_MOTION_QUERY]: true,
    })
    Object.defineProperty(dom.window, 'matchMedia', {
      value: fake.target.matchMedia,
      configurable: true,
    })

    await act(async () => {
      root.render(React.createElement(Probe, { key: 'live', query: '(min-width: 600px)', fallback: true }))
    })
    assert.equal(container.textContent, 'false:true')

    await act(async () => {
      root.render(React.createElement(Probe, { key: 'live', query: '(min-width: 800px)', fallback: true }))
    })
    assert.equal(container.textContent, 'false:true')
    assert.equal(fake.listenerCount('(min-width: 600px)'), 0)
    assert.equal(fake.listenerCount('(min-width: 800px)'), 1)

    await act(async () => {
      fake.set('(min-width: 800px)', true)
    })
    assert.equal(container.textContent, 'true:true')

    await act(async () => {
      fake.set(REDUCED_MOTION_QUERY, false)
    })
    assert.equal(container.textContent, 'true:false')

    await act(async () => { root.unmount() })
    assert.equal(fake.listenerCount('(min-width: 800px)'), 0)
    assert.equal(fake.listenerCount(REDUCED_MOTION_QUERY), 0)
    assert.ok(observed.length > 0)
  } finally {
    Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
    dom.window.close()
  }
})
