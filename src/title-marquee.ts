/**
 * Adapted from @deepseek-ai/dsh-client-ui-workspace 0.2.2-rc.5,
 * src/client/rows/Rows.tsx (useTitleMarquee, placeTitle, restTitle).
 * Copyright (c) 2026 DeepSeek. MIT License, see ../THIRD-PARTY-NOTICES.md.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'

const DEFAULT_MIN_TITLE_REVEAL_PX = 8
const DEFAULT_TITLE_MARQUEE_PX_PER_MS = 0.03

export interface TitleMarqueeOptions {
  /** Overflow in CSS pixels at or below which the title stays put. Defaults to 8. */
  readonly minRevealPx?: number
  /** Horizontal crawl speed in CSS pixels per millisecond. Defaults to 0.03. */
  readonly pxPerMs?: number
}

export interface TitleMarqueeHandle {
  readonly enter: (event?: Pick<PointerEvent, 'pointerType'>) => void
  readonly leave: () => void
  readonly cancel: () => void
}

/**
 * Place the title's scroll position and publish fade-mask hooks: `data-scrolled` while
 * away from the start edge and `data-clipped` while text remains beyond the right edge.
 */
function placeTitle(title: HTMLElement, left: number, range: number): void {
  if (typeof title.scrollTo === 'function') title.scrollTo({ left, behavior: 'instant' })
  else title.scrollLeft = left
  if (left > 0) title.dataset.scrolled = ''
  else delete title.dataset.scrolled
  if (left < range) title.dataset.clipped = ''
  else delete title.dataset.clipped
}

/** Return the title to its resting position with both fade masks cleared. */
function restTitle(title: HTMLElement): void {
  if (title.dataset.scrolled !== undefined || title.scrollLeft !== 0) {
    if (typeof title.scrollTo === 'function') title.scrollTo({ left: 0, behavior: 'instant' })
    else title.scrollLeft = 0
  }
  delete title.dataset.scrolled
  delete title.dataset.clipped
}

/**
 * Marquee a clipped one-line title while hovered, resting at the far edge until pointer
 * leave snaps it back to the start. Reduced motion jumps to the far edge directly, touch
 * input is ignored, and pending frames are cancelled on unmount.
 */
export function useTitleMarquee(
  title: RefObject<HTMLElement | null>,
  options?: TitleMarqueeOptions,
): TitleMarqueeHandle {
  const minRevealPx = options?.minRevealPx ?? DEFAULT_MIN_TITLE_REVEAL_PX
  const pxPerMs = options?.pxPerMs ?? DEFAULT_TITLE_MARQUEE_PX_PER_MS
  const frame = useRef<number | undefined>(undefined)
  const revealing = useRef(false)

  const cancel = useCallback(() => {
    revealing.current = false
    if (frame.current === undefined) return
    cancelAnimationFrame(frame.current)
    frame.current = undefined
  }, [])

  useEffect(() => () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current)
    frame.current = undefined
  }, [])

  return useMemo(() => ({
    enter: (event?: Pick<PointerEvent, 'pointerType'>): void => {
      if (event?.pointerType === 'touch' || title.current === null || revealing.current) return
      revealing.current = true
      const element = title.current
      const range = element.scrollWidth - element.clientWidth
      if (range <= minRevealPx) return
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        placeTitle(element, range, range)
        return
      }
      let previous: number | undefined
      let position = 0
      const step = (now: DOMHighResTimeStamp): void => {
        position += previous === undefined ? 0 : (now - previous) * pxPerMs
        previous = now
        placeTitle(element, Math.min(position, range), range)
        frame.current = position < range ? requestAnimationFrame(step) : undefined
      }
      frame.current = requestAnimationFrame(step)
    },
    leave: (): void => {
      cancel()
      if (title.current !== null && (
        title.current.dataset.scrolled !== undefined
        || title.current.dataset.clipped !== undefined
        || title.current.scrollLeft !== 0
      )) {
        restTitle(title.current)
      }
    },
    cancel,
  }), [cancel, minRevealPx, pxPerMs, title])
}
