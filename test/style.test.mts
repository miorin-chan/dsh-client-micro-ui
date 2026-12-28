import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { mountPluginStyle } from '../dist/style.js'

interface StubStyleElement {
  dataset?: Record<string, string>
  textContent: string | null
  attrs?: Record<string, string>
  setAttribute?(name: string, value: string): void
  remove?(): void
}

function createMinimalDoc(options: {
  useDataset?: boolean
  useSetAttribute?: boolean
  useAppendChild?: boolean
  useRemove?: boolean
} = {}) {
  const {
    useDataset = true,
    useSetAttribute = false,
    useAppendChild = true,
    useRemove = true,
  } = options
  const children: StubStyleElement[] = []
  const head: Record<string, unknown> = {}
  if (useAppendChild) {
    head.appendChild = (el: StubStyleElement) => { children.push(el) }
  } else {
    head.append = (el: StubStyleElement) => { children.push(el) }
  }
  head.removeChild = (el: StubStyleElement) => {
    const idx = children.indexOf(el)
    if (idx >= 0) children.splice(idx, 1)
  }
  // Explicitly omit querySelector to ensure mountPluginStyle never calls it.
  const doc = {
    head,
    createElement(tag: string): StubStyleElement {
      assert.equal(tag, 'style')
      const el: StubStyleElement = { textContent: '' }
      if (useDataset) el.dataset = {}
      if (useSetAttribute) {
        el.attrs = {}
        el.setAttribute = (name: string, value: string) => {
          el.attrs![name] = value
        }
      }
      if (useRemove) {
        el.remove = () => {
          const idx = children.indexOf(el)
          if (idx >= 0) children.splice(idx, 1)
        }
      }
      return el
    },
  }
  return { doc: doc as unknown as Document, children }
}

test('mountPluginStyle ref-counts per (head, key), updates css, and disposes idempotently without querySelector', () => {
  const { doc, children } = createMinimalDoc()

  const d1 = mountPluginStyle('plugin-a', '.a { color: red; }', {
    doc,
    attributes: { 'data-scope-name': 'panel', ignored: 'no-set-attr' },
  })
  assert.equal(children.length, 1)
  assert.equal(children[0]?.dataset?.plugin, 'plugin-a')
  assert.equal(children[0]?.dataset?.scopeName, 'panel')
  assert.equal(children[0]?.textContent, '.a { color: red; }')

  const d2 = mountPluginStyle('plugin-a', '.a { color: blue; }', { doc })
  assert.equal(children.length, 1)
  assert.equal(children[0]?.textContent, '.a { color: blue; }')

  // First disposer called twice decrements count only once.
  d1()
  d1()
  assert.equal(children.length, 1)

  d2()
  assert.equal(children.length, 0)

  // Remount after dropping to zero creates a new element.
  const d3 = mountPluginStyle('plugin-a', '.a { color: green; }', { doc })
  assert.equal(children.length, 1)
  assert.equal(children[0]?.textContent, '.a { color: green; }')
  d3()
  assert.equal(children.length, 0)
})

test('mountPluginStyle isolates by key and head, supports fallback DOM methods, and no-ops when doc is missing', () => {
  const a = createMinimalDoc({
    useDataset: false,
    useSetAttribute: true,
    useAppendChild: false,
    useRemove: false,
  })
  const b = createMinimalDoc()

  const da1 = mountPluginStyle('plugin-a', '.k1 {}', {
    doc: a.doc,
    key: 'k1',
    attributes: { nonce: 'abc123' },
  })
  const da2 = mountPluginStyle('plugin-a', '.k2 {}', { doc: a.doc, key: 'k2' })
  const db1 = mountPluginStyle('plugin-a', '.k1 {}', { doc: b.doc, key: 'k1' })

  assert.equal(a.children.length, 2)
  assert.equal(a.children[0]?.attrs?.['data-plugin'], 'plugin-a')
  assert.equal(a.children[0]?.attrs?.nonce, 'abc123')
  assert.equal(b.children.length, 1)

  da1()
  assert.equal(a.children.length, 1)
  assert.equal(b.children.length, 1)
  da2()
  db1()
  assert.equal(a.children.length, 0)
  assert.equal(b.children.length, 0)

  // Missing doc, head, or createElement returns a safe no-op.
  mountPluginStyle('p', '.x {}', { doc: null })()
  mountPluginStyle('p', '.x {}', { doc: {} as Document })()
  mountPluginStyle('p', '.x {}', { doc: { head: {} } as unknown as Document })()
})

test('mountPluginStyle works with a real JSDOM document', () => {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>')
  try {
    const dispose = mountPluginStyle('demo', '.demo { display: block; }', {
      doc: dom.window.document,
      attributes: { media: 'screen', 'data-layer': 'base' },
    })
    const style = dom.window.document.head.querySelector('style')
    assert.ok(style !== null)
    assert.equal(style.dataset.plugin, 'demo')
    assert.equal(style.dataset.layer, 'base')
    assert.equal(style.getAttribute('media'), 'screen')
    assert.equal(style.textContent, '.demo { display: block; }')
    dispose()
    assert.equal(dom.window.document.head.querySelector('style'), null)
  } finally {
    dom.window.close()
  }
})
