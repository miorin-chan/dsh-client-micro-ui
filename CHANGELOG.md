# Changelog

All notable changes to this project will be documented in this file.

## 0.1.3

- Remove the 11 host-neutral subpaths migrated to `@miorin/workbench-ui@0.1.1` without compatibility shims:
  `./script-runs`, `./balanced-text`, `./title-marquee`, `./pointer-list-drag`, `./device`, `./platform-icon`,
  `./media`, `./use-media`, `./keyboard`, `./portal`, and `./style`.
- Remove `THIRD-PARTY-NOTICES.md` because no adapted third-party sources remain in this package.
- Keep only `./lazy-panel`, `./slash-command`, and root `.` re-exporting both.

## 0.1.2 — 2026-12-29

- Add `./slash-command` subpath with `createSlashCommandSource`, `matchLeadingCommand`,
  and `stripLeadingCommand` for leading content-bearing slash commands.

## 0.1.1 — 2026-12-28

- Add `./lazy-panel` subpath for deferred client chunks.
- Add `./device`, `./platform-icon`, `./media`, `./use-media`, `./keyboard`, `./portal`, and `./style` subpath exports.
- Replace `AbortSignal` with an explicit cleanup callback in `observeModifier`.

## 0.1.0

- Initial release extracting shared client micro-UI primitives into subpath exports:
  - `./script-runs`: `scriptRuns`, `SCRIPT_BALANCE_CSS`, `scriptBalanceCss`, `ScriptClass`,
    `ScriptRun` (zero React imports).
  - `./balanced-text`: `BalancedText`, `BalancedTextProps`.
  - `./title-marquee`: `useTitleMarquee`, `TitleMarqueeOptions`, `TitleMarqueeHandle`
    (including unmount `cancelAnimationFrame` cleanup).
  - `./pointer-list-drag`: `dragIntent`, `dragPlacement`, `rowOffset`, `usePointerListDrag`,
    and types (with optional-chained pointer capture guards).
