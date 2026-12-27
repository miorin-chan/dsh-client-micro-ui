import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act, type PointerEvent as ReactPointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  dragIntent,
  dragPlacement,
  rowOffset,
  usePointerListDrag,
  type PointerListDragHandle,
  type UsePointerListDragOptions,
} from '../dist/pointer-list-drag.js'

const heights = [54, 72, 54, 90]

test('dragIntent respects defaults, custom threshold/margin, and outside bounds', () => {
  const bounds = { left: 0, right: 400, top: 100, bottom: 500 }
  const defaultIntent = (clientX: number, clientY: number, lifted = false) =>
    dragIntent(473, lifted, { clientX, clientY }, bounds)
  assert.equal(defaultIntent(32, 473), 'wait')
  assert.equal(defaultIntent(33, 477), 'wait')
  assert.equal(defaultIntent(32, 478), 'move')
  assert.equal(defaultIntent(32, 468), 'move')
  assert.equal(defaultIntent(32, 473, true), 'move')
  assert.equal(defaultIntent(32, 501, true), 'outside')
  assert.equal(defaultIntent(-1, 478, true), 'outside')
  assert.equal(defaultIntent(-1, 473, false), 'outside')

  const customOpts = { thresholdPx: 4, outsideMarginPx: 56 }
  assert.equal(dragIntent(100, false, { clientX: 50, clientY: 103 }, bounds, customOpts), 'wait')
  assert.equal(dragIntent(100, false, { clientX: 50, clientY: 104 }, bounds, customOpts), 'move')
  assert.equal(dragIntent(100, true, { clientX: 456, clientY: 120 }, bounds, customOpts), 'move')
  assert.equal(dragIntent(100, true, { clientX: 457, clientY: 120 }, bounds, customOpts), 'outside')
})

test('dragPlacement crosses at exact half height and avoids negative zero snap', () => {
  assert.equal(dragPlacement(heights, 0, 35).to, 0)
  assert.equal(dragPlacement(heights, 0, 36).to, 1)
  assert.equal(dragPlacement(heights, 2, -35).to, 2)
  assert.equal(dragPlacement(heights, 2, -36).to, 1)
  assert.ok(Object.is(dragPlacement(heights, 2, -10).snap, 0))

  const quick = dragPlacement([40, 40, 40], 0, 50)
  assert.equal(quick.to, 1)
  assert.equal(quick.offset, 50)
  assert.deepEqual([0, 1, 2].map(i => rowOffset(quick, i)), [50, -40, 0])

  assert.deepEqual(dragPlacement([], 0, 20), { from: 0, to: 0, offset: 0, snap: 0, height: 0 })
})

test('moving across multiple rows displaces only crossed rows and clamps inside the list', () => {
  const down = dragPlacement(heights, 1, 103)
  assert.equal(down.to, 3)
  assert.equal(down.snap, 144)
  assert.deepEqual(heights.map((_, i) => rowOffset(down, i)), [0, 103, -72, -72])

  const up = dragPlacement(heights, 3, -100)
  assert.equal(up.to, 1)
  assert.equal(up.snap, -126)
  assert.deepEqual(heights.map((_, i) => rowOffset(up, i)), [0, 90, 90, -100])

  assert.equal(dragPlacement(heights, 1, -999).offset, -54)
  assert.equal(dragPlacement(heights, 1, 999).offset, 144)
  const back = dragPlacement(heights, 1, 0)
  assert.equal(back.to, 1)
  assert.deepEqual(heights.map((_, i) => rowOffset(back, i)), [0, 0, 0, 0])
})

interface DragHarness {
  dom: JSDOM
  grip: HTMLButtonElement
  scroll: HTMLDivElement
  handle: () => PointerListDragHandle
  rerender: (next: Partial<UsePointerListDragOptions>) => Promise<void>
  flushFrame: () => void
  queuedCount: () => number
  unmount: () => Promise<void>
}

async function mountDrag(initial: {
  enabled?: boolean
  revision?: number
  move?: UsePointerListDragOptions['move']
  withCapture?: boolean
}): Promise<DragHarness> {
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
  const raf = (cb: FrameRequestCallback): number => {
    const id = nextId++
    queue.set(id, cb)
    return id
  }
  const caf = (id: number): void => { queue.delete(id) }

  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true })
  Object.defineProperty(globalThis, 'requestAnimationFrame', { value: raf, configurable: true })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: caf, configurable: true })
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

  let captured: PointerListDragHandle | undefined
  let current: UsePointerListDragOptions = {
    enabled: initial.enabled ?? true,
    revision: initial.revision ?? 1,
    listSelector: '.rows',
    scrollSelector: '.scroll',
    rowSelector: '.row',
    move: initial.move ?? (async () => {}),
  }

  function Subject({ opts }: { opts: UsePointerListDragOptions }) {
    captured = usePointerListDrag(opts)
    return null
  }

  const mountNode = dom.window.document.createElement('div')
  const scroll = dom.window.document.createElement('div')
  scroll.className = 'scroll'
  const list = dom.window.document.createElement('div')
  list.className = 'rows'
  const rowHeights = [40, 40, 40]
  let grip: HTMLButtonElement | undefined
  for (const [index, height] of rowHeights.entries()) {
    const row = dom.window.document.createElement('div')
    row.className = 'row'
    row.getBoundingClientRect = () => ({
      left: 0, right: 200, top: index * height, bottom: (index + 1) * height,
      width: 200, height, x: 0, y: index * height, toJSON: () => ({}),
    }) as DOMRect
    if (index === 0) {
      grip = dom.window.document.createElement('button')
      row.appendChild(grip)
    }
    list.appendChild(row)
  }
  scroll.getBoundingClientRect = () => ({
    left: 0, right: 200, top: 0, bottom: 120,
    width: 200, height: 120, x: 0, y: 0, toJSON: () => ({}),
  }) as DOMRect
  scroll.appendChild(list)
  dom.window.document.body.appendChild(scroll)
  dom.window.document.body.appendChild(mountNode)
  assert.ok(grip !== undefined)

  if (!initial.withCapture) {
    Object.defineProperty(grip, 'setPointerCapture', { configurable: true, value: undefined })
    Object.defineProperty(grip, 'hasPointerCapture', { configurable: true, value: undefined })
    Object.defineProperty(grip, 'releasePointerCapture', { configurable: true, value: undefined })
  }

  const root = createRoot(mountNode)
  await act(async () => { root.render(React.createElement(Subject, { opts: current })) })

  return {
    dom,
    grip,
    scroll,
    handle: () => {
      assert.ok(captured !== undefined)
      return captured
    },
    rerender: async (next: Partial<UsePointerListDragOptions>) => {
      current = { ...current, ...next }
      await act(async () => { root.render(React.createElement(Subject, { opts: current })) })
    },
    flushFrame: () => {
      const first = queue.entries().next()
      if (first.done) throw new Error('No animation frame queued')
      const [id, cb] = first.value
      queue.delete(id)
      cb(16)
    },
    queuedCount: () => queue.size,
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

function makePointerEvent(
  currentTarget: HTMLElement,
  clientX: number,
  clientY: number,
  pointerId = 7,
): ReactPointerEvent<HTMLElement> {
  return {
    currentTarget,
    clientX,
    clientY,
    pointerId,
    isPrimary: true,
    button: 0,
    preventDefault() {},
  } as unknown as ReactPointerEvent<HTMLElement>
}

test('usePointerListDrag does not throw when pointer capture methods are missing', async () => {
  let resolveMove!: () => void
  const moves: Array<[number, number, number]> = []
  const h = await mountDrag({
    withCapture: false,
    move: (from, to, rev) => new Promise<void>(resolve => {
      moves.push([from, to, rev])
      resolveMove = resolve
    }),
  })
  try {
    // Cancel and unmount while active without hasPointerCapture.
    h.handle().start(makePointerEvent(h.grip, 20, 20), 0)
    assert.ok(h.dom.window.document.activeElement === h.grip)
    await act(async () => { h.handle().track(makePointerEvent(h.grip, 20, 70)) })
    assert.equal(h.queuedCount(), 1)
    await act(async () => { h.flushFrame() })
    assert.equal(h.handle().preview?.to, 1)
    assert.equal(h.handle().preview?.offset, 50)
    await act(async () => { assert.equal(h.handle().cancel(), true) })
    assert.equal(h.handle().preview, undefined)

    // Full drop holds snapped preview until move resolves.
    h.handle().start(makePointerEvent(h.grip, 20, 20), 0)
    await act(async () => { h.handle().track(makePointerEvent(h.grip, 20, 70)) })
    let dropPromise!: Promise<void>
    await act(async () => { dropPromise = h.handle().drop(makePointerEvent(h.grip, 20, 70)) })
    assert.deepEqual(moves, [[0, 1, 1]])
    assert.equal(h.handle().preview?.offset, 40)
    await act(async () => {
      resolveMove()
      await dropPromise
    })
    assert.equal(h.handle().preview, undefined)

    // Leaving active on unmount must not throw when hasPointerCapture is missing.
    h.handle().start(makePointerEvent(h.grip, 20, 20), 0)
  } finally {
    await h.unmount()
  }
})

test('usePointerListDrag releases capture when supported and cancels on blur or revision change', async () => {
  const capturedCalls: number[] = []
  const releasedCalls: number[] = []
  const h = await mountDrag({ withCapture: true })
  Object.defineProperty(h.grip, 'setPointerCapture', {
    configurable: true,
    value: (id: number) => { capturedCalls.push(id) },
  })
  Object.defineProperty(h.grip, 'hasPointerCapture', {
    configurable: true,
    value: (id: number) => capturedCalls.includes(id),
  })
  Object.defineProperty(h.grip, 'releasePointerCapture', {
    configurable: true,
    value: (id: number) => { releasedCalls.push(id) },
  })
  try {
    h.handle().start(makePointerEvent(h.grip, 20, 20, 11), 0)
    assert.deepEqual(capturedCalls, [11])
    await act(async () => { h.handle().track(makePointerEvent(h.grip, 20, 70, 11)) })
    await act(async () => { h.flushFrame() })
    assert.equal(h.handle().preview?.to, 1)

    await act(async () => { h.dom.window.dispatchEvent(new h.dom.window.Event('blur')) })
    assert.deepEqual(releasedCalls, [11])
    assert.equal(h.handle().preview, undefined)

    h.handle().start(makePointerEvent(h.grip, 20, 20, 12), 0)
    await act(async () => { h.handle().track(makePointerEvent(h.grip, 20, 70, 12)) })
    await h.rerender({ revision: 2 })
    assert.deepEqual(releasedCalls, [11, 12])
    assert.equal(h.handle().preview, undefined)
  } finally {
    await h.unmount()
  }
})
