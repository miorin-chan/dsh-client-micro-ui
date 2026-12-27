import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { useTitleMarquee, type TitleMarqueeHandle, type TitleMarqueeOptions } from '../dist/title-marquee.js'

interface Harness {
  dom: JSDOM
  element: HTMLSpanElement
  handle: () => TitleMarqueeHandle
  flushFrame: (now: number) => void
  queuedCount: () => number
  cancelledIds: number[]
  scrollCalls: Array<{ left: number; behavior?: ScrollBehavior }>
  setReducedMotion: (matches: boolean) => void
  setOverflow: (scrollWidth: number, clientWidth: number) => void
  unmount: () => Promise<void>
}

async function mountMarquee(options?: TitleMarqueeOptions & { withScrollTo?: boolean }): Promise<Harness> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>')
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    raf: globalThis.requestAnimationFrame,
    caf: globalThis.cancelAnimationFrame,
    actFlag: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT,
  }

  let nextId = 1
  const queue = new Map<number, FrameRequestCallback>()
  const cancelledIds: number[] = []
  let reducedMotion = false

  const raf = (callback: FrameRequestCallback): number => {
    const id = nextId++
    queue.set(id, callback)
    return id
  }
  const caf = (id: number): void => {
    cancelledIds.push(id)
    queue.delete(id)
  }

  Object.defineProperty(dom.window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: reducedMotion }),
  })
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true })
  Object.defineProperty(globalThis, 'requestAnimationFrame', { value: raf, configurable: true })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: caf, configurable: true })
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

  let captured: TitleMarqueeHandle | undefined
  let capturedEl: HTMLSpanElement | null = null
  const hookOpts = options ? { minRevealPx: options.minRevealPx, pxPerMs: options.pxPerMs } : undefined

  function Subject() {
    const ref = useRef<HTMLSpanElement | null>(null)
    captured = useTitleMarquee(ref, hookOpts)
    return React.createElement('span', {
      ref: (node: HTMLSpanElement | null) => {
        ref.current = node
        capturedEl = node
      },
    }, 'A very long clipped title')
  }

  const container = dom.window.document.createElement('div')
  dom.window.document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(React.createElement(Subject)) })
  assert.ok(capturedEl !== null)
  const element: HTMLSpanElement = capturedEl
  const scrollCalls: Array<{ left: number; behavior?: ScrollBehavior }> = []

  if (options?.withScrollTo) {
    Object.defineProperty(element, 'scrollTo', {
      configurable: true,
      value: (arg: ScrollToOptions) => {
        const left = arg.left ?? 0
        scrollCalls.push({ left, behavior: arg.behavior })
        element.scrollLeft = left
      },
    })
  } else {
    Object.defineProperty(element, 'scrollTo', { configurable: true, value: undefined })
  }

  const setOverflow = (scrollWidth: number, clientWidth: number): void => {
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth })
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: clientWidth })
  }
  setOverflow(220, 100)

  return {
    dom,
    element,
    handle: () => {
      assert.ok(captured !== undefined)
      return captured
    },
    flushFrame: (now: number) => {
      const first = queue.entries().next()
      if (first.done) throw new Error('No animation frame queued')
      const [id, cb] = first.value
      queue.delete(id)
      cb(now)
    },
    queuedCount: () => queue.size,
    cancelledIds,
    scrollCalls,
    setReducedMotion: (matches: boolean) => { reducedMotion = matches },
    setOverflow,
    unmount: async () => {
      await act(async () => { root.unmount() })
      Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
      Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
      Object.defineProperty(globalThis, 'requestAnimationFrame', { value: prev.raf, configurable: true })
      Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: prev.caf, configurable: true })
      ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
      dom.window.close()
    },
  }
}

test('useTitleMarquee crawls across overflow with RAF and resets on leave', async () => {
  const h = await mountMarquee({ withScrollTo: true })
  try {
    h.handle().enter({ pointerType: 'mouse' })
    assert.equal(h.queuedCount(), 1)

    h.flushFrame(100)
    assert.equal(h.element.scrollLeft, 0)
    assert.equal(h.element.dataset.scrolled, undefined)
    assert.equal(h.element.dataset.clipped, '')
    assert.equal(h.queuedCount(), 1)

    h.flushFrame(1100)
    assert.equal(h.element.scrollLeft, 30)
    assert.equal(h.element.dataset.scrolled, '')
    assert.equal(h.element.dataset.clipped, '')
    assert.equal(h.queuedCount(), 1)

    // Duplicate enter while already revealing is ignored.
    h.handle().enter({ pointerType: 'mouse' })
    assert.equal(h.queuedCount(), 1)

    h.flushFrame(5100)
    assert.equal(h.element.scrollLeft, 120)
    assert.equal(h.element.dataset.scrolled, '')
    assert.equal(h.element.dataset.clipped, undefined)
    assert.equal(h.queuedCount(), 0)

    h.handle().leave()
    assert.equal(h.element.scrollLeft, 0)
    assert.equal(h.element.dataset.scrolled, undefined)
    assert.equal(h.element.dataset.clipped, undefined)
    assert.deepEqual(h.scrollCalls.at(-1), { left: 0, behavior: 'instant' })

    // A second leave when already at rest skips redundant scrollTo(0).
    const callCount = h.scrollCalls.length
    h.handle().leave()
    assert.equal(h.scrollCalls.length, callCount)
  } finally {
    await h.unmount()
  }
})

test('useTitleMarquee respects minRevealPx, pxPerMs, touch ignore, and reduced motion', async () => {
  const h = await mountMarquee({ minRevealPx: 10, pxPerMs: 0.1 })
  try {
    h.setOverflow(110, 100)
    h.handle().enter()
    assert.equal(h.queuedCount(), 0)
    h.handle().leave()

    h.setOverflow(200, 100)
    h.handle().enter({ pointerType: 'touch' })
    assert.equal(h.queuedCount(), 0)
    assert.equal(h.element.scrollLeft, 0)

    h.handle().enter({ pointerType: 'mouse' })
    h.flushFrame(0)
    h.flushFrame(500)
    assert.equal(h.element.scrollLeft, 50)
    h.handle().leave()
    assert.equal(h.element.scrollLeft, 0)

    h.setReducedMotion(true)
    h.handle().enter()
    assert.equal(h.queuedCount(), 0)
    assert.equal(h.element.scrollLeft, 100)
    assert.equal(h.element.dataset.scrolled, '')
    assert.equal(h.element.dataset.clipped, undefined)
  } finally {
    await h.unmount()
  }
})

test('cancel stops the frame without resetting scrollLeft, and unmount cancels pending frames', async () => {
  const h = await mountMarquee()
  try {
    h.handle().enter()
    h.flushFrame(0)
    h.flushFrame(1000)
    assert.equal(h.element.scrollLeft, 30)
    assert.equal(h.queuedCount(), 1)

    h.handle().cancel()
    assert.equal(h.cancelledIds.length, 1)
    assert.equal(h.queuedCount(), 0)
    assert.equal(h.element.scrollLeft, 30)
    assert.equal(h.element.dataset.scrolled, '')

    // After cancel(), enter() can start a new reveal and unmount must cancel its pending frame.
    h.handle().enter()
    assert.equal(h.queuedCount(), 1)
  } finally {
    await h.unmount()
  }
  assert.equal(h.cancelledIds.length, 2)
  assert.equal(h.queuedCount(), 0)
})
