# @miorin/dsh-client-micro-ui

Deferred panel chunk loading and leading slash-command primitives for DeepSeek Harness client plugins.

This package holds the two client helpers coupled to DeepSeek Harness protocols and plugin build conventions.
It ships zero runtime dependencies, marks `react` as an optional peer dependency, and never depends on `@deepseek-ai/*`.
Host-neutral primitives (`script-runs`, `balanced-text`, `title-marquee`, `pointer-list-drag`, `device`,
`platform-icon`, `media`, `use-media`, `keyboard`, `style`, and `portal`) now live in `@miorin/workbench-ui`.
See [DESIGN.md](DESIGN.md) for scope, invariants, and success criteria.

## Installation

Install as a build-time dependency; plugin bundlers inline only the imported subpaths while keeping `react` external.

```sh
pnpm add -D @miorin/dsh-client-micro-ui
```

```sh
npm install --save-dev @miorin/dsh-client-micro-ui
```

## Subpaths

| Subpath | Exports | React required |
| --- | --- | --- |
| `@miorin/dsh-client-micro-ui/lazy-panel` | `createLazyPart`, `LazyPanel`, `PanelFile`, `LazyPart`, `RetryButtonProps`, `LazyPanelProps` | Yes |
| `@miorin/dsh-client-micro-ui/slash-command` | `createSlashCommandSource`, `matchLeadingCommand`, `stripLeadingCommand`, and types | No |
| `@miorin/dsh-client-micro-ui` | Re-exports both subpaths above | Yes |

## Usage

### Deferred panel loading

Pairs with the lazy chunk (`client.panel.js` / `__DSH_LOAD_PANEL__`) emitted by `scripts/build.mts`.

```tsx
import type { ComponentType } from 'react'
import {
  createLazyPart,
  LazyPanel,
  type PanelFile,
  type RetryButtonProps,
} from '@miorin/dsh-client-micro-ui/lazy-panel'

declare const __DSH_LOAD_PANEL__: PanelFile<{ Panel: ComponentType }>

const part = createLazyPart(__DSH_LOAD_PANEL__, loaded => [loaded.Panel, () => {}])

function Entry({
  t,
  Button,
}: {
  t: (key: 'loading' | 'load.failed' | 'retry') => string
  Button: ComponentType<RetryButtonProps>
}) {
  return <LazyPanel part={part} t={t} Button={Button}>{Panel => <Panel />}</LazyPanel>
}
```

### Leading slash commands

```ts
import { createSlashCommandSource, stripLeadingCommand } from '@miorin/dsh-client-micro-ui/slash-command'

const source = createSlashCommandSource({
  name: 'my-plugin',
  commands: [{
    name: 'sideby-note',
    label: () => 'Send to Sideby Note',
    hint: () => 'Write a note',
    submit: ({ args }) => ({ kind: 'success', text: args }),
  }],
})

const stripped = stripLeadingCommand({ text: '/sideby-note hello', references: [] }, 'sideby-note')
```

## Development

```sh
pnpm install --frozen-lockfile
npm run check
npm pack --dry-run
```

See [README.zh.md](README.zh.md) for the Chinese overview.
