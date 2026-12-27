/** Vertical pointer-capture drag-to-reorder geometry and hook for list rows. */
import { useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

const DEFAULT_DRAG_THRESHOLD_PX = 5
const DEFAULT_DRAG_OUTSIDE_MARGIN_PX = 0

type Pointer = Pick<PointerEvent, 'clientX' | 'clientY'>
type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

export type DragIntent = 'wait' | 'move' | 'outside'

export interface DragIntentOptions {
  /** Minimum vertical travel in CSS pixels before lifting a row. Defaults to 5. */
  readonly thresholdPx?: number
  /** Extra margin outside `bounds` before treating the pointer as outside. Defaults to 0. */
  readonly outsideMarginPx?: number
}

export interface DragPlacement {
  readonly from: number
  readonly to: number
  readonly offset: number
  readonly snap: number
  readonly height: number
}

export interface DragPreview extends DragPlacement {
  readonly revision: number
}

export type PointerListMove = (from: number, to: number, revision: number) => Promise<void>

export interface UsePointerListDragOptions {
  readonly enabled: boolean
  readonly revision: number
  readonly listSelector: string
  readonly scrollSelector: string
  readonly rowSelector: string
  readonly thresholdPx?: number
  readonly outsideMarginPx?: number
  readonly move: PointerListMove
}

export interface PointerListDragHandle {
  readonly preview: DragPreview | undefined
  readonly start: (event: ReactPointerEvent<HTMLElement>, from: number) => void
  readonly track: (event: ReactPointerEvent) => void
  readonly drop: (event: ReactPointerEvent) => Promise<void>
  readonly cancel: () => boolean
}

/** Ignore taps and small vertical jitter, and detect when the pointer leaves the list bounds. */
export function dragIntent(
  startY: number,
  lifted: boolean,
  pointer: Pointer,
  bounds: Bounds,
  options?: DragIntentOptions,
): DragIntent {
  const thresholdPx = options?.thresholdPx ?? DEFAULT_DRAG_THRESHOLD_PX
  const margin = options?.outsideMarginPx ?? DEFAULT_DRAG_OUTSIDE_MARGIN_PX
  if (
    pointer.clientX < bounds.left - margin
    || pointer.clientX > bounds.right + margin
    || pointer.clientY < bounds.top - margin
    || pointer.clientY > bounds.bottom + margin
  ) return 'outside'
  return lifted || Math.abs(pointer.clientY - startY) >= thresholdPx ? 'move' : 'wait'
}

/**
 * Compute target index, clamped offset, and snap distance using original row heights.
 * Neighbors give way once the drag crosses half their height.
 */
export function dragPlacement(heights: readonly number[], from: number, distance: number): DragPlacement {
  const step = distance < 0 ? -1 : 1
  let to = from
  let travel = 0
  for (let i = from + step; i >= 0 && i < heights.length; i += step) {
    const neighbor = heights[i] ?? 0
    if (Math.abs(distance) < travel + neighbor / 2) break
    travel += neighbor
    to = i
  }
  const limit = heights.slice(0, from).reduce((sum, height) => sum + height, 0)
  const end = heights.slice(from + 1).reduce((sum, height) => sum + height, 0)
  return {
    from,
    to,
    offset: Math.max(-limit, Math.min(end, distance)),
    snap: travel === 0 ? 0 : step * travel,
    height: heights[from] ?? 0,
  }
}

/** Return the vertical CSS transform offset in pixels for row `index`. */
export function rowOffset({ from, to, offset, height }: DragPlacement, index: number): number {
  if (index === from) return offset
  if (index > from && index <= to) return -height
  if (index < from && index >= to) return height
  return 0
}

interface Gesture {
  grip: HTMLElement
  pointer: number
  from: number
  revision: number
  heights: number[]
  scroll: HTMLElement
  origin: number
  startY: number
  y: number
  lifted: boolean
  frame?: number
}

function placementFor(drag: Gesture): DragPlacement {
  return dragPlacement(drag.heights, drag.from, drag.y + drag.scroll.scrollTop - drag.origin)
}

/**
 * Manage 1D vertical pointer-capture drag-to-reorder state with edge auto-scrolling,
 * blur/revision/unmount cancellation, and an optimistic snap hold until `move` settles.
 */
export function usePointerListDrag(options: UsePointerListDragOptions): PointerListDragHandle {
  const { enabled, revision, listSelector, scrollSelector, rowSelector, thresholdPx, outsideMarginPx, move } = options
  const active = useRef<Gesture | null>(null)
  const [preview, setPreview] = useState<DragPreview>()

  function release(): void {
    const drag = active.current
    if (!drag) return
    active.current = null
    if (drag.frame !== undefined) cancelAnimationFrame(drag.frame)
    if (drag.grip.hasPointerCapture?.(drag.pointer)) drag.grip.releasePointerCapture?.(drag.pointer)
  }

  function cancel(): boolean {
    if (!active.current) return false
    release()
    setPreview(undefined)
    return true
  }

  useLayoutEffect(() => { cancel() }, [enabled, revision])
  useLayoutEffect(() => {
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      release()
    }
  }, [])

  function update(drag: Gesture): void {
    if (active.current !== drag) return
    drag.frame = undefined
    const { scroll, y } = drag
    const { top, bottom } = scroll.getBoundingClientRect()
    const edge = Math.min(36, (bottom - top) / 4)
    const delta = Math.min(0, y - top - edge) + Math.max(0, y - bottom + edge)
    const before = scroll.scrollTop
    if (delta) scroll.scrollTop += Math.sign(delta) * Math.min(12, Math.ceil(Math.abs(delta) / 3))
    if (before !== scroll.scrollTop) drag.frame = requestAnimationFrame(() => update(drag))
    setPreview({ ...placementFor(drag), revision: drag.revision })
  }

  function start(event: ReactPointerEvent<HTMLElement>, from: number): void {
    if (!enabled || active.current || !event.isPrimary || event.button !== 0) return
    const grip = event.currentTarget
    const list = grip.closest(listSelector)
    const scroll = list?.closest<HTMLElement>(scrollSelector)
    if (!list || !scroll) return
    const heights = Array.from(list.querySelectorAll(rowSelector), row => row.getBoundingClientRect().height)
    event.preventDefault()
    grip.focus({ preventScroll: true })
    grip.setPointerCapture?.(event.pointerId)
    active.current = {
      grip,
      from,
      heights,
      revision,
      scroll,
      pointer: event.pointerId,
      lifted: false,
      origin: event.clientY + scroll.scrollTop,
      startY: event.clientY,
      y: event.clientY,
    }
  }

  function track(event: ReactPointerEvent): void {
    const drag = active.current
    if (!drag || drag.pointer !== event.pointerId) return
    const intent = dragIntent(drag.startY, drag.lifted, event, drag.scroll.getBoundingClientRect(), {
      thresholdPx,
      outsideMarginPx,
    })
    if (intent === 'wait') return
    if (intent === 'outside') {
      if (drag.frame !== undefined) cancelAnimationFrame(drag.frame)
      drag.frame = undefined
      setPreview(undefined)
      return
    }
    drag.lifted = true
    drag.y = event.clientY
    if (drag.frame === undefined) drag.frame = requestAnimationFrame(() => update(drag))
  }

  async function drop(event: ReactPointerEvent): Promise<void> {
    const drag = active.current
    if (!drag || drag.pointer !== event.pointerId) return
    const intent = dragIntent(drag.startY, drag.lifted, event, drag.scroll.getBoundingClientRect(), {
      thresholdPx,
      outsideMarginPx,
    })
    if (!enabled || drag.revision !== revision || !drag.lifted || intent !== 'move') {
      cancel()
      return
    }
    drag.y = event.clientY
    const result = placementFor(drag)
    release()
    if (result.from === result.to) {
      setPreview(undefined)
      return
    }
    // Hold the target order until move acknowledges or rejects the write.
    setPreview({ ...result, offset: result.snap, revision })
    try {
      await move(result.from, result.to, drag.revision)
    } finally {
      setPreview(undefined)
    }
  }

  return {
    preview: preview?.revision === revision ? preview : undefined,
    start,
    track,
    drop,
    cancel,
  }
}
