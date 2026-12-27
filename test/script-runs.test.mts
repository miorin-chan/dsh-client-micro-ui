import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BalancedText } from '../dist/balanced-text.js'
import { SCRIPT_BALANCE_CSS, scriptBalanceCss, scriptRuns } from '../dist/script-runs.js'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))

test('scriptRuns splits CJK, alphabetic, neutral, and other scripts accurately', () => {
  assert.deepEqual(scriptRuns(''), [])
  assert.deepEqual(scriptRuns('my-app 前端'), [
    { text: 'my-app ', script: 'alphabetic' },
    { text: '前端', script: 'cjk' },
  ])
  assert.deepEqual(scriptRuns('123 中文'), [
    { text: '123 中文', script: 'cjk' },
  ])
  assert.deepEqual(scriptRuns('2026-12-27 / !'), [
    { text: '2026-12-27 / !', script: 'other' },
  ])
  assert.deepEqual(scriptRuns('αβγ日本語مرحبا'), [
    { text: 'αβγ', script: 'alphabetic' },
    { text: '日本語', script: 'cjk' },
    { text: 'مرحبا', script: 'other' },
  ])
  assert.deepEqual(scriptRuns('Кириллица 한글 カタカナ ㄅㄆ'), [
    { text: 'Кириллица ', script: 'alphabetic' },
    { text: '한글 カタカナ ㄅㄆ', script: 'cjk' },
  ])
  assert.deepEqual(scriptRuns('e\u0301中文'), [
    { text: 'e\u0301', script: 'alphabetic' },
    { text: '中文', script: 'cjk' },
  ])
})

test('scriptBalanceCss returns the base rule or scopes it when non-empty', () => {
  assert.equal(
    SCRIPT_BALANCE_CSS,
    "[data-script='alphabetic']:lang(zh) { font-size-adjust: ex-height 0.56; font-weight: 500; }",
  )
  assert.equal(scriptBalanceCss(), SCRIPT_BALANCE_CSS)
  assert.equal(scriptBalanceCss(''), SCRIPT_BALANCE_CSS)
  assert.equal(scriptBalanceCss('   '), SCRIPT_BALANCE_CSS)
  assert.equal(scriptBalanceCss('.my-header'), `.my-header ${SCRIPT_BALANCE_CSS}`)
  assert.equal(scriptBalanceCss('  [data-scope="x"]  '), `[data-scope="x"] ${SCRIPT_BALANCE_CSS}`)
})

test('BalancedText renders span elements with data-script attributes', async () => {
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
  try {
    await act(async () => {
      root.render(React.createElement(BalancedText, { text: 'my-app 前端' }))
    })
    const spans = Array.from(container.querySelectorAll('span'))
    assert.equal(spans.length, 2)
    assert.equal(spans[0]?.getAttribute('data-script'), 'alphabetic')
    assert.equal(spans[0]?.textContent, 'my-app ')
    assert.equal(spans[1]?.getAttribute('data-script'), 'cjk')
    assert.equal(spans[1]?.textContent, '前端')
  } finally {
    await act(async () => { root.unmount() })
    Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: prev.document, configurable: true })
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prev.actFlag
    dom.window.close()
  }
})

test('dist/script-runs.js has zero react imports and dist declarations leak no @deepseek-ai types', async () => {
  const scriptRunsJs = await readFile(join(distDir, 'script-runs.js'), 'utf8')
  assert.doesNotMatch(scriptRunsJs, /['"]react(?:\/[^'"]*)?['"]/)

  async function collectDeclarations(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true })
    const paths = await Promise.all(entries.map(async entry => {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) return collectDeclarations(full)
      return entry.name.endsWith('.d.ts') ? [full] : []
    }))
    return paths.flat()
  }

  const declarations = await collectDeclarations(distDir)
  assert.ok(declarations.length >= 5)
  for (const file of declarations) {
    const content = await readFile(file, 'utf8')
    assert.doesNotMatch(content, /@deepseek-ai\//, `${file} must not reference @deepseek-ai/`)
  }
})
