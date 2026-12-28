import assert from 'node:assert/strict'
import { test } from 'node:test'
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
