/**
 * The shell seeds `react-dom` into the module table through the loader's
 * `require`, and the module exposes `createPortal` as a named export; a
 * CommonJS-shaped module may instead carry the callable on its `default`
 * (or a nested `default.default` interop wrapper). All three shapes are
 * accepted.
 *
 * Resolution happens per call, not at module load, so a module table that
 * exposes none of those shapes fails at the portal call rather than while
 * the plugin bundle registers.
 */

import type { ReactNode, ReactPortal } from 'react'
import * as ReactDOMModule from 'react-dom'

interface PortalCall {
  (children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactPortal
}

interface PortalModule {
  readonly createPortal?: PortalCall | undefined
  readonly default?: PortalModule | undefined
}

function resolveCreatePortal(module: PortalModule): PortalCall | undefined {
  if (typeof module.createPortal === 'function') return module.createPortal
  if (typeof module.default?.createPortal === 'function') return module.default.createPortal
  if (typeof module.default?.default?.createPortal === 'function') {
    return module.default.default.createPortal
  }
  return undefined
}

/**
 * Render `children` into `container` through the shell's `react-dom`.
 * @param children - React content to portal.
 * @param container - DOM container that receives it.
 * @param key - Optional portal key, forwarded only when defined.
 * @returns the portal element.
 */
export function createPortal(
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | null,
): ReactPortal {
  const call = resolveCreatePortal(ReactDOMModule as unknown as PortalModule)
  if (!call) throw new Error('the shell module table exposes no react-dom createPortal')
  return key !== undefined ? call(children, container, key) : call(children, container)
}
