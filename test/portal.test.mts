import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from '../dist/portal.js'

const portalUrl = new URL('../dist/portal.js', import.meta.url).href

const MOCK_SOURCES: Record<string, string> = {
  esm: `
    export function createPortal(...args) {
      globalThis.__dshPortalCalls.push(args)
      return { shape: 'esm', args }
    }
  `,
  cjs: `
    export default {
      createPortal(...args) {
        globalThis.__dshPortalCalls.push(args)
        return { shape: 'cjs', args }
      },
    }
  `,
  nested: `
    export default {
      default: {
        createPortal(...args) {
          globalThis.__dshPortalCalls.push(args)
          return { shape: 'nested', args }
        },
      },
    }
  `,
  missing: `
    export const notCreatePortal = 1
  `,
}

test('createPortal resolves ESM, CJS, and nested default shapes, forwards key only when defined, and throws when missing', async t => {
  const calls: unknown[][] = []
  const globals = globalThis as { __dshPortalCalls?: unknown[][] }
  const prevCalls = globals.__dshPortalCalls
  globals.__dshPortalCalls = calls
  t.after(() => {
    if (prevCalls === undefined) delete globals.__dshPortalCalls
    else globals.__dshPortalCalls = prevCalls
  })

  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'react-dom' && context.parentURL?.startsWith(`${portalUrl}?portal-shape=`)) {
        const shape = new URL(context.parentURL).searchParams.get('portal-shape') ?? ''
        return { url: `data:text/javascript;charset=utf-8,${encodeURIComponent(MOCK_SOURCES[shape] ?? '')}`, shortCircuit: true }
      }
      return nextResolve(specifier, context)
    },
  })
  t.after(() => { hooks.deregister() })

  const container = {} as Element
  for (const shape of ['esm', 'cjs', 'nested'] as const) {
    calls.length = 0
    const mod = await import(`${portalUrl}?portal-shape=${shape}`) as { createPortal: typeof createPortal }
    const omitted = mod.createPortal('a', container) as unknown as { shape: string; args: unknown[] }
    const undef = mod.createPortal('b', container, undefined) as unknown as { shape: string; args: unknown[] }
    const nul = mod.createPortal('c', container, null) as unknown as { shape: string; args: unknown[] }
    const keyed = mod.createPortal('d', container, 'k') as unknown as { shape: string; args: unknown[] }
    assert.equal(omitted.shape, shape)
    assert.equal(undef.shape, shape)
    assert.equal(nul.shape, shape)
    assert.equal(keyed.shape, shape)
    assert.deepEqual(calls.map(args => args.length), [2, 2, 3, 3])
    assert.equal(calls[2]?.[2], null)
    assert.equal(calls[3]?.[2], 'k')
  }

  const missing = await import(`${portalUrl}?portal-shape=missing`) as { createPortal: typeof createPortal }
  assert.throws(
    () => missing.createPortal('x', container),
    new Error('the shell module table exposes no react-dom createPortal'),
  )
})

test('createPortal renders into a real DOM container via react-dom', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>')
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    actFlag: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT,
  }
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true })
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

  const host = dom.window.document.createElement('div')
  const target = dom.window.document.createElement('section')
  dom.window.document.body.append(host, target)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(createPortal(React.createElement('span', null, 'teleported'), target, 'p1'))
    })
    assert.equal(host.textContent, '')
    assert.equal(target.textContent, 'teleported')

    await act(async () => {
      root.render(createPortal(React.createElement('span', null, 'no-key'), target))
    })
    assert.equal(target.textContent, 'no-key')
  } finally {
    await act(async () => { root.unmount() })
    Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
    dom.window.close()
  }
})
