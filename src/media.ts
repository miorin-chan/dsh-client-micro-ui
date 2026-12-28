export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export interface MediaQueryListLike {
  readonly matches: boolean
  addEventListener?(type: 'change', listener: () => void): void
  removeEventListener?(type: 'change', listener: () => void): void
}

export interface MediaQueryTargetLike {
  matchMedia?(query: string): MediaQueryListLike
}

function queryMedia(
  query: string,
  target?: MediaQueryTargetLike | null,
): MediaQueryListLike | undefined {
  const scope = target === undefined
    ? (globalThis as { window?: MediaQueryTargetLike }).window ?? globalThis
    : target ?? undefined
  if (typeof scope?.matchMedia !== 'function') return undefined
  try {
    return scope.matchMedia(query)
  } catch {
    return undefined
  }
}

export function matchesMedia(query: string, target?: MediaQueryTargetLike | null): boolean {
  return queryMedia(query, target)?.matches === true
}

export function prefersReducedMotion(target?: MediaQueryTargetLike | null): boolean {
  return matchesMedia(REDUCED_MOTION_QUERY, target)
}

export function observeMediaQuery(
  query: string,
  onChange: (matches: boolean) => void,
  target?: MediaQueryTargetLike | null,
): () => void {
  const mql = queryMedia(query, target)
  if (!mql || typeof mql.addEventListener !== 'function') return () => {}
  const listener = () => {
    onChange(mql.matches)
  }
  mql.addEventListener('change', listener)
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    mql.removeEventListener?.('change', listener)
  }
}
