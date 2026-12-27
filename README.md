# @miorin/dsh-client-micro-ui

Shared cross-script title balancing, title marquee, and pointer-capture list drag primitives
for DeepSeek Harness client plugins.

This package bundles the small typography and pointer-interaction helpers that multiple plugins otherwise copy by hand.
It ships zero runtime dependencies, marks `react` as an optional peer dependency, and never depends on `@deepseek-ai/*`.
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
| `@miorin/dsh-client-micro-ui/script-runs` | `scriptRuns`, `SCRIPT_BALANCE_CSS`, `scriptBalanceCss`, `ScriptClass`, `ScriptRun` | No |
| `@miorin/dsh-client-micro-ui/balanced-text` | `BalancedText`, `BalancedTextProps` | Yes |
| `@miorin/dsh-client-micro-ui/title-marquee` | `useTitleMarquee`, `TitleMarqueeOptions`, `TitleMarqueeHandle` | Yes |
| `@miorin/dsh-client-micro-ui/pointer-list-drag` | `dragIntent`, `dragPlacement`, `rowOffset`, `usePointerListDrag`, and types | Yes |
| `@miorin/dsh-client-micro-ui` | Re-exports all of the above | Yes |

## Usage

### Cross-script title balancing

```tsx
import { BalancedText } from '@miorin/dsh-client-micro-ui/balanced-text'
import { scriptBalanceCss } from '@miorin/dsh-client-micro-ui/script-runs'

const css = scriptBalanceCss('.my-header')

function Header({ text }: { text: string }) {
  return (
    <h2 className="my-header">
      <style>{css}</style>
      <BalancedText text={text} />
    </h2>
  )
}
```

### Title marquee

```tsx
import { useRef } from 'react'
import { useTitleMarquee } from '@miorin/dsh-client-micro-ui/title-marquee'

function RowTitle({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const marquee = useTitleMarquee(ref, { minRevealPx: 8, pxPerMs: 0.03 })
  return (
    <div onPointerEnter={marquee.enter} onPointerLeave={marquee.leave}>
      <span ref={ref}>{text}</span>
    </div>
  )
}
```

`cancel()` stops the animation frame without resetting `scrollLeft`.
`leave()` cancels the frame and resets the title to its resting edge with fade-mask attributes cleared.
Pending frames are cancelled automatically on unmount.

### Pointer-capture list drag

```tsx
import { rowOffset, usePointerListDrag } from '@miorin/dsh-client-micro-ui/pointer-list-drag'

const drag = usePointerListDrag({
  enabled: true,
  revision,
  listSelector: '.rows',
  scrollSelector: '.scroll-body',
  rowSelector: '.row',
  thresholdPx: 5,
  outsideMarginPx: 0,
  move: async (from, to, rev) => saveOrder(from, to, rev),
})

// Inside each row:
const translateY = drag.preview ? rowOffset(drag.preview, index) : 0
```

## Development

```sh
pnpm install --frozen-lockfile
npm run check
npm pack --dry-run
```

See [README.zh.md](README.zh.md) for the Chinese overview.
