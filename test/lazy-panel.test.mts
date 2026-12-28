import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import * as indexExports from '../dist/index.js'
import {
  createLazyPart,
  LazyPanel,
  type PanelFile,
  type RetryButtonProps,
} from '../dist/lazy-panel.js'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))

/** A panel's file whose requests the test answers. Fetching it ahead always fails. */
function pendingFile() {
  const requests: { resolve(part: string): void, reject(error: Error): void }[] = []
  const calls = { prefetch: 0 }
  const file: PanelFile<string> = Object.assign(
    () => new Promise<string>((resolve, reject) => { requests.push({ resolve, reject }) }),
    { prefetch: () => { calls.prefetch += 1; return Promise.reject(new Error('offline')) } },
  )
  return { file, requests, calls }
}

const keep = (part: string) => [part, () => {}] as const

function RetryButton({ variant, size, onClick, children }: RetryButtonProps) {
  return React.createElement('button', {
    type: 'button',
    'data-variant': variant,
    'data-size': size,
    onClick,
  }, children)
}

test('the file is fetched when the page has started, or at the first sign of use', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = new EventTarget()
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'addEventListener')
  Object.defineProperty(globalThis, 'addEventListener', {
    configurable: true,
    writable: true,
    value: page.addEventListener.bind(page),
  })
  t.after(() => {
    if (prevDescriptor) Object.defineProperty(globalThis, 'addEventListener', prevDescriptor)
    else delete (globalThis as { addEventListener?: unknown }).addEventListener
  })

  const waiting = pendingFile()
  const waitingPart = createLazyPart(waiting.file, keep)
  t.after(() => { waitingPart.dispose() })
  t.mock.timers.tick(4999)
  assert.equal(waiting.calls.prefetch, 0)
  t.mock.timers.tick(1)
  assert.equal(waiting.calls.prefetch, 1)

  const used = pendingFile()
  const usedPart = createLazyPart(used.file, keep)
  t.after(() => { usedPart.dispose() })
  page.dispatchEvent(new Event('pointerdown'))
  assert.equal(used.calls.prefetch, 1)
  page.dispatchEvent(new Event('keydown'))
  t.mock.timers.tick(5000)
  assert.deepEqual([waiting.calls.prefetch, used.calls.prefetch], [1, 1])

  const stopped = pendingFile()
  createLazyPart(stopped.file, keep).dispose()
  page.dispatchEvent(new Event('keydown'))
  t.mock.timers.tick(5000)
  assert.equal(stopped.calls.prefetch, 0)
})

test('an opened panel shows a long wait, a failure and a second try, then its content', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(console, 'warn', () => {})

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
  const { file, requests } = pendingFile()
  const installed: string[] = []
  const part = createLazyPart(file, (name: string) => {
    installed.push(`+${name}`)
    return [name, () => { installed.push(`-${name}`) }]
  })

  try {
    const show = () => React.createElement(LazyPanel<string>, {
      part,
      t: key => key,
      Button: RetryButton,
      children: name => name,
    })
    const texts = () => Array.from(container.querySelectorAll('[role="status"], [role="alert"], button'))
      .map(node => node.textContent ?? '')
      .filter(text => text !== '')

    await act(async () => { root.render(React.createElement(React.Fragment, null, show(), show())) })
    assert.equal(requests.length, 1, 'both places share one request')
    assert.deepEqual(texts(), [])

    await act(async () => { t.mock.timers.tick(300) })
    assert.deepEqual(texts(), ['loading', 'loading'])

    await act(async () => { requests[0]!.reject(new Error('offline')) })
    assert.deepEqual(texts(), ['load.failed', 'retry', 'load.failed', 'retry'])

    const retryButton = container.querySelector('button')
    assert.ok(retryButton !== null)
    assert.equal(retryButton.getAttribute('data-variant'), 'outline')
    assert.equal(retryButton.getAttribute('data-size'), 'sm')
    await act(async () => { retryButton.click() })
    assert.equal(requests.length, 2)
    assert.deepEqual(texts(), [])

    await act(async () => { requests[1]!.resolve('panel') })
    assert.deepEqual([container.textContent, installed], ['panelpanel', ['+panel']])
    part.dispose()
    part.dispose()
    assert.deepEqual(installed, ['+panel', '-panel'])
  } finally {
    part.dispose()
    await act(async () => { root.unmount() })
    Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
    dom.window.close()
  }
})

test('a stopped plugin installs no file that arrives late, and requests none', async () => {
  const { file, requests } = pendingFile()
  const installed: string[] = []
  const install = (name: string) => {
    installed.push(name)
    return keep(name)
  }
  const part = createLazyPart(file, install)
  const loading = part.load()
  part.dispose()
  requests[0]!.resolve('panel')
  await loading
  assert.deepEqual([installed, part.getSnapshot().status], [[], 'loading'])

  const unopened = createLazyPart(file, install)
  unopened.dispose()
  await unopened.load()
  assert.equal(requests.length, 1)
})

test('lazy-panel declarations leak no @deepseek-ai types and index re-exports it cleanly', async () => {
  assert.equal(indexExports.createLazyPart, createLazyPart)
  assert.equal(indexExports.LazyPanel, LazyPanel)

  const [lazyDts, indexDts, scriptRunsJs] = await Promise.all([
    readFile(join(distDir, 'lazy-panel.d.ts'), 'utf8'),
    readFile(join(distDir, 'index.d.ts'), 'utf8'),
    readFile(join(distDir, 'script-runs.js'), 'utf8'),
  ])
  assert.doesNotMatch(lazyDts, /@deepseek-ai\//)
  assert.doesNotMatch(indexDts, /@deepseek-ai\//)
  assert.doesNotMatch(scriptRunsJs, /['"]react(?:\/[^'"]*)?['"]/)
})
