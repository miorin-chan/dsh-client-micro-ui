import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  hasAnyModifier,
  hasNoModifiers,
  isApplePlatform,
  isComposingEvent,
  isExclusiveModifier,
  isPrimaryModifier,
  observeModifier,
  observePrimaryModifier,
  type ModifierEventLike,
} from '../dist/keyboard.js'

const event = (overrides: Partial<ModifierEventLike> = {}): ModifierEventLike => ({
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
})

test('isApplePlatform prefers document dataset platform and falls back to navigator hints', () => {
  assert.equal(
    isApplePlatform({
      doc: { documentElement: { dataset: { platform: 'darwin' } } },
      nav: { platform: 'Win32' },
    }),
    true,
  )
  assert.equal(
    isApplePlatform({
      doc: { documentElement: { dataset: { platform: 'linux' } } },
      nav: { platform: 'MacIntel' },
    }),
    false,
  )
  assert.equal(
    isApplePlatform({
      doc: { documentElement: { dataset: { platform: 'linux' } } },
      isDarwinDesktop: () => true,
    }),
    true,
  )
  assert.equal(isApplePlatform({ doc: null, nav: { platform: 'MacIntel' } }), true)
  assert.equal(isApplePlatform({ doc: null, nav: { platform: '', userAgent: 'Mozilla/5.0 (iPad)' } }), true)
  assert.equal(isApplePlatform({ doc: null, nav: { platform: 'Win32' } }), false)
  assert.equal(isApplePlatform({ doc: null, nav: null }), false)
})

test('modifier predicates reconcile self keydown/keyup flags and AltGraph', () => {
  const mac = { doc: null, nav: { platform: 'MacIntel' } }
  const win = { doc: null, nav: { platform: 'Win32' } }

  // Keydown of Meta may omit metaKey flag; keyup may retain it.
  assert.equal(isPrimaryModifier(event({ type: 'keydown', key: 'Meta', metaKey: false }), mac), true)
  assert.equal(isPrimaryModifier(event({ type: 'keyup', key: 'Meta', metaKey: true }), mac), false)
  assert.equal(isPrimaryModifier(event({ type: 'keydown', key: 'Control', ctrlKey: false }), win), true)
  assert.equal(isPrimaryModifier(event({ type: 'keyup', key: 'Control', ctrlKey: true }), win), false)

  // Both Meta and Control, or Alt / Shift / AltGraph, disqualify primary and exclusive checks.
  assert.equal(isPrimaryModifier(event({ metaKey: true, ctrlKey: true }), mac), false)
  assert.equal(isPrimaryModifier(event({ metaKey: true, altKey: true }), mac), false)
  assert.equal(isPrimaryModifier(event({ metaKey: true, shiftKey: true }), mac), false)
  assert.equal(isPrimaryModifier(event({
    metaKey: true,
    getModifierState: key => key === 'AltGraph',
  }), mac), false)
  assert.equal(isPrimaryModifier(event({ type: 'keydown', key: 'AltGraph', metaKey: true }), mac), false)
  assert.equal(isPrimaryModifier(event({ type: 'keyup', key: 'AltGraph', metaKey: true }), mac), true)

  assert.equal(isExclusiveModifier(event({ metaKey: true })), true)
  assert.equal(isExclusiveModifier(event({ ctrlKey: true })), true)
  assert.equal(isExclusiveModifier(event({ metaKey: true, ctrlKey: true })), false)
  assert.equal(isExclusiveModifier(event({ metaKey: true, shiftKey: true })), false)

  assert.equal(hasAnyModifier(event()), false)
  assert.equal(hasNoModifiers(event()), true)
  assert.equal(hasAnyModifier(event({ type: 'keyup', key: 'Shift', shiftKey: true })), false)
  assert.equal(hasAnyModifier(event({ type: 'keydown', key: 'Alt', altKey: false })), true)
  assert.equal(hasAnyModifier(event({ getModifierState: key => key === 'AltGraph' })), true)
  assert.equal(hasNoModifiers(event({ type: 'keydown', key: 'AltGraph' })), false)
})

test('isComposingEvent detects direct, native, and keyCode 229 IME states', () => {
  assert.equal(isComposingEvent({}), false)
  assert.equal(isComposingEvent({ isComposing: true }), true)
  assert.equal(isComposingEvent({ nativeEvent: { isComposing: true } }), true)
  assert.equal(isComposingEvent({ keyCode: 229 }), true)
  assert.equal(isComposingEvent({ nativeEvent: { keyCode: 229 } }), true)
  assert.equal(isComposingEvent({ isComposing: false, keyCode: 13, nativeEvent: null }), false)
})

function makeKeyEvent(type: string, overrides: Partial<ModifierEventLike> = {}): Event {
  return Object.assign(new Event(type), {
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  })
}

test('observeModifier deduplicates transitions, reconciles stuck keys on pointer input, and disposes cleanly', () => {
  const win = new EventTarget()
  const doc = new EventTarget()
  const seen: boolean[] = []
  const observer = observeModifier(e => e.metaKey && !e.ctrlKey, value => { seen.push(value) }, { win, doc })

  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  assert.deepEqual(seen, [true])

  // Pointer event without modifier clears stuck held state.
  win.dispatchEvent(makeKeyEvent('pointermove', { metaKey: false }))
  assert.deepEqual(seen, [true, false])

  // Pointer event while held and modifier still present keeps held state.
  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  win.dispatchEvent(makeKeyEvent('pointerdown', { metaKey: true }))
  assert.deepEqual(seen, [true, false, true])

  doc.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(seen, [true, false, true, false])

  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  win.dispatchEvent(makeKeyEvent('blur'))
  assert.deepEqual(seen, [true, false, true, false, true, false])

  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  observer.reset()
  assert.deepEqual(seen, [true, false, true, false, true, false, true, false])

  observer.dispose()
  win.dispatchEvent(makeKeyEvent('keydown', { metaKey: true }))
  assert.deepEqual(seen, [true, false, true, false, true, false, true, false])

  // Missing window returns a safe no-op observer.
  const noop = observeModifier(() => true, () => { throw new Error('unexpected') }, { win: null, doc: null })
  noop.reset()
  noop.dispose()
})

test('observePrimaryModifier supports structural doc stubs and explicit eventDoc targets', () => {
  const win = new EventTarget()
  const eventDoc = new EventTarget()
  const seen: boolean[] = []
  const observer = observePrimaryModifier(value => { seen.push(value) }, {
    win,
    doc: { documentElement: { dataset: { platform: 'darwin' } } },
    eventDoc,
  })

  win.dispatchEvent(makeKeyEvent('keydown', { key: 'Meta', metaKey: false }))
  assert.deepEqual(seen, [true])

  eventDoc.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(seen, [true, false])
  observer.dispose()

  // Non-EventTarget doc without eventDoc must not throw.
  const seen2: boolean[] = []
  const observer2 = observePrimaryModifier(value => { seen2.push(value) }, {
    win,
    doc: { documentElement: { dataset: { platform: 'linux' } } },
  })
  win.dispatchEvent(makeKeyEvent('keydown', { ctrlKey: true }))
  assert.deepEqual(seen2, [true])
  observer2.dispose()
})

test('observeModifier works across realms with JSDOM window and document', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>')
  try {
    const { window: win } = dom
    const doc = win.document
    assert.notEqual(globalThis.AbortController, win.AbortController)

    const removedWin: Array<[string, EventListenerOptions | boolean | undefined]> = []
    const removedDoc: Array<[string, EventListenerOptions | boolean | undefined]> = []
    const origWinRemove = win.removeEventListener.bind(win)
    const origDocRemove = doc.removeEventListener.bind(doc)
    win.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: EventListenerOptions | boolean,
    ) => {
      removedWin.push([type, options])
      origWinRemove(type, listener, options)
    }) as typeof win.removeEventListener
    doc.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: EventListenerOptions | boolean,
    ) => {
      removedDoc.push([type, options])
      origDocRemove(type, listener, options)
    }) as typeof doc.removeEventListener

    const makeDomPointer = (type: string, metaKey: boolean) =>
      Object.assign(new win.Event(type), {
        metaKey,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      })

    const seen: boolean[] = []
    const observer = observeModifier(e => e.metaKey && !e.ctrlKey, value => { seen.push(value) }, { win, doc })

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(new win.KeyboardEvent('keyup', { metaKey: false }))
    assert.deepEqual(seen, [true, false])

    // Pointer reconciliation clears stuck state only when predicate turns false.
    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(makeDomPointer('pointermove', true))
    assert.deepEqual(seen, [true, false, true])
    win.dispatchEvent(makeDomPointer('pointermove', false))
    assert.deepEqual(seen, [true, false, true, false])

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(makeDomPointer('pointerdown', false))
    assert.deepEqual(seen, [true, false, true, false, true, false])

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(new win.MouseEvent('mousedown', { metaKey: false }))
    assert.deepEqual(seen, [true, false, true, false, true, false, true, false])

    // Window blur, window focus, and document visibilitychange all reset held state.
    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(new win.Event('blur'))
    assert.deepEqual(seen, [true, false, true, false, true, false, true, false, true, false])

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    win.dispatchEvent(new win.Event('focus'))
    assert.deepEqual(seen, [true, false, true, false, true, false, true, false, true, false, true, false])

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    doc.dispatchEvent(new win.Event('visibilitychange'))
    assert.deepEqual(seen, [true, false, true, false, true, false, true, false, true, false, true, false, true, false])

    // Disposing while held clears internal state without notifying, removes every listener once, and is idempotent.
    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    const countAfterHold = seen.length
    observer.dispose()
    observer.dispose()
    observer.reset()
    assert.equal(seen.length, countAfterHold)
    const captureOptions = { capture: true, passive: true }
    assert.deepEqual(removedWin, [
      ['keydown', captureOptions],
      ['keyup', captureOptions],
      ['pointermove', captureOptions],
      ['pointerdown', captureOptions],
      ['mousedown', captureOptions],
      ['blur', undefined],
      ['focus', undefined],
    ])
    assert.deepEqual(removedDoc, [['visibilitychange', undefined]])

    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: false }))
    win.dispatchEvent(new win.KeyboardEvent('keydown', { metaKey: true }))
    doc.dispatchEvent(new win.Event('visibilitychange'))
    assert.equal(seen.length, countAfterHold)
  } finally {
    dom.window.close()
  }
})
