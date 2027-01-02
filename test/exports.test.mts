import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import * as indexExports from '../dist/index.js'
import * as lazyPanelExports from '../dist/lazy-panel.js'
import * as slashCommandExports from '../dist/slash-command.js'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))

const ZERO_REACT_FILES = ['slash-command.js']

async function collectDeclarations(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const paths = await Promise.all(entries.map(async entry => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return collectDeclarations(full)
    return entry.name.endsWith('.d.ts') ? [full] : []
  }))
  return paths.flat()
}

test('zero-react subpaths contain no react or react-dom imports', async () => {
  for (const file of ZERO_REACT_FILES) {
    const source = await readFile(join(distDir, file), 'utf8')
    assert.doesNotMatch(
      source,
      /['"]react(?:-dom)?(?:\/[^'"]*)?['"]/,
      `dist/${file} must not import react or react-dom`,
    )
  }
})

test('dist declarations leak no @deepseek-ai references and cover only kept subpaths', async () => {
  const declarations = await collectDeclarations(distDir)
  assert.equal(declarations.length, 3)
  for (const file of declarations) {
    const content = await readFile(file, 'utf8')
    assert.doesNotMatch(content, /@deepseek-ai\//, `${file} must not reference @deepseek-ai/`)
  }
})

test('index re-exports only lazy-panel and slash-command identically', () => {
  assert.deepEqual(
    Object.keys(indexExports).sort(),
    ['LazyPanel', 'createLazyPart', 'createSlashCommandSource', 'matchLeadingCommand', 'stripLeadingCommand'],
  )
  assert.equal(indexExports.createLazyPart, lazyPanelExports.createLazyPart)
  assert.equal(indexExports.LazyPanel, lazyPanelExports.LazyPanel)
  assert.equal(indexExports.createSlashCommandSource, slashCommandExports.createSlashCommandSource)
  assert.equal(indexExports.matchLeadingCommand, slashCommandExports.matchLeadingCommand)
  assert.equal(indexExports.stripLeadingCommand, slashCommandExports.stripLeadingCommand)
})
