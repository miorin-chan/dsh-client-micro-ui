# Agent Guidelines

Package-specific rules for `@miorin/dsh-client-micro-ui`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, and `packages/AGENTS.md`.

## Scope

- This package is a build-time library of shared client micro-UI primitives, not a DSH plugin.
  Keep it within the scope and invariants recorded in [DESIGN.md](DESIGN.md).
- Keep zero runtime `dependencies`, zero `@deepseek-ai/*` imports or declaration leaks,
  and keep `dist/slash-command.js` free of any `react` imports.

## Project documentation

- `README.md` is for consumers in English; `README.zh.md` is its Chinese version.
- [DESIGN.md](DESIGN.md) owns scope, subpath boundaries, invariants, and observable success criteria in Chinese.
  Read it before changing public behavior or exported contracts.
- `CHANGELOG.md` records release-level changes.

## Verification

- Build, typecheck, test, and verify clean `dist/` output with `npm run check`.
- Confirm packaging contents with `npm pack --dry-run`.
- Verify notice scoping from the workspace root
  with `node tools/dsh-notices/cli.mts --check packages/dsh-client-micro-ui`.
- In tests, use `assert.ok(a === b)` instead of `assert.equal` when comparing DOM nodes.
