import { useEffect, useState } from 'react'
import {
  matchesMedia,
  observeMediaQuery,
  REDUCED_MOTION_QUERY,
  type MediaQueryTargetLike,
} from './media.js'

function hasMatchMedia(): boolean {
  const scope = (globalThis as { window?: MediaQueryTargetLike }).window ?? globalThis
  return typeof scope?.matchMedia === 'function'
}

export function useMediaQuery(query: string, fallback = false): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    hasMatchMedia() ? matchesMedia(query) : fallback,
  )

  useEffect(() => {
    if (!hasMatchMedia()) {
      setMatches(fallback)
      return
    }
    setMatches(matchesMedia(query))
    return observeMediaQuery(query, setMatches)
  }, [query, fallback])

  return matches
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY, false)
}
