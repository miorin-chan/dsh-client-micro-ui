import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import * as deviceExports from '../dist/device.js'
import * as indexExports from '../dist/index.js'
import * as keyboardExports from '../dist/keyboard.js'
import * as mediaExports from '../dist/media.js'
import * as platformIconExports from '../dist/platform-icon.js'
import * as portalExports from '../dist/portal.js'
import * as slashCommandExports from '../dist/slash-command.js'
import * as styleExports from '../dist/style.js'
import * as useMediaExports from '../dist/use-media.js'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))

const ZERO_REACT_FILES = [
  'script-runs.js',
  'device.js',
  'media.js',
  'keyboard.js',
  'style.js',
  'slash-command.js',
]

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

test('dist declarations leak no @deepseek-ai references and cover all subpaths', async () => {
  const declarations = await collectDeclarations(distDir)
  assert.ok(declarations.length >= 14)
  for (const file of declarations) {
    const content = await readFile(file, 'utf8')
    assert.doesNotMatch(content, /@deepseek-ai\//, `${file} must not reference @deepseek-ai/`)
  }
})

test('index re-exports all 7 added subpaths identically', () => {
  assert.equal(indexExports.PLATFORMS, deviceExports.PLATFORMS)
  assert.equal(indexExports.isPlatform, deviceExports.isPlatform)
  assert.equal(indexExports.presetPlatforms, deviceExports.presetPlatforms)
  assert.equal(indexExports.suits, deviceExports.suits)
  assert.equal(indexExports.homePlatform, deviceExports.homePlatform)
  assert.equal(indexExports.isPhone, deviceExports.isPhone)
  assert.equal(indexExports.devicePlatform, deviceExports.devicePlatform)
  assert.equal(indexExports.PlatformIcon, platformIconExports.PlatformIcon)
  assert.equal(indexExports.REDUCED_MOTION_QUERY, mediaExports.REDUCED_MOTION_QUERY)
  assert.equal(indexExports.matchesMedia, mediaExports.matchesMedia)
  assert.equal(indexExports.prefersReducedMotion, mediaExports.prefersReducedMotion)
  assert.equal(indexExports.observeMediaQuery, mediaExports.observeMediaQuery)
  assert.equal(indexExports.useMediaQuery, useMediaExports.useMediaQuery)
  assert.equal(indexExports.usePrefersReducedMotion, useMediaExports.usePrefersReducedMotion)
  assert.equal(indexExports.isApplePlatform, keyboardExports.isApplePlatform)
  assert.equal(indexExports.isPrimaryModifier, keyboardExports.isPrimaryModifier)
  assert.equal(indexExports.isExclusiveModifier, keyboardExports.isExclusiveModifier)
  assert.equal(indexExports.hasAnyModifier, keyboardExports.hasAnyModifier)
  assert.equal(indexExports.hasNoModifiers, keyboardExports.hasNoModifiers)
  assert.equal(indexExports.isComposingEvent, keyboardExports.isComposingEvent)
  assert.equal(indexExports.observeModifier, keyboardExports.observeModifier)
  assert.equal(indexExports.observePrimaryModifier, keyboardExports.observePrimaryModifier)
  assert.equal(indexExports.createPortal, portalExports.createPortal)
  assert.equal(indexExports.mountPluginStyle, styleExports.mountPluginStyle)
  assert.equal(indexExports.createSlashCommandSource, slashCommandExports.createSlashCommandSource)
  assert.equal(indexExports.matchLeadingCommand, slashCommandExports.matchLeadingCommand)
  assert.equal(indexExports.stripLeadingCommand, slashCommandExports.stripLeadingCommand)
})
