export interface ModifierEventLike {
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly type?: string
  readonly key?: string
  getModifierState?(keyArg: string): boolean
}

export interface ComposingEventLike {
  readonly isComposing?: boolean
  readonly keyCode?: number
  readonly nativeEvent?: {
    readonly isComposing?: boolean
    readonly keyCode?: number
  } | null
}

export interface PrimaryModifierOptions {
  readonly isDarwinDesktop?: () => boolean
  readonly doc?: {
    readonly documentElement?: {
      readonly dataset?: {
        readonly platform?: string
      }
    }
  } | null
  readonly nav?: {
    readonly platform?: string
    readonly userAgent?: string
  } | null
}

export interface ModifierObserver {
  reset(): void
  dispose(): void
}

interface ResolvedModifiers {
  readonly meta: boolean
  readonly ctrl: boolean
  readonly alt: boolean
  readonly shift: boolean
  readonly altGraph: boolean
}

function resolveModifiers(event: ModifierEventLike): ResolvedModifiers {
  // A modifier key's own keydown can omit its flag, and keyup can retain it on some inputs.
  const keyState = (key: string, flag: boolean) => (event.key === key ? event.type === 'keydown' : flag)
  return {
    meta: keyState('Meta', event.metaKey),
    ctrl: keyState('Control', event.ctrlKey),
    alt: keyState('Alt', event.altKey),
    shift: keyState('Shift', event.shiftKey),
    altGraph: event.key === 'AltGraph'
      ? event.type === 'keydown'
      : event.getModifierState?.('AltGraph') === true,
  }
}

export function isApplePlatform(options?: PrimaryModifierOptions): boolean {
  const doc = options?.doc === undefined
    ? (typeof document !== 'undefined' ? document : undefined)
    : options.doc ?? undefined
  const nav = options?.nav === undefined
    ? (typeof navigator !== 'undefined' ? navigator : undefined)
    : options.nav ?? undefined
  const desktop = doc?.documentElement?.dataset?.platform
  if (desktop !== undefined) {
    return options?.isDarwinDesktop ? options.isDarwinDesktop() : desktop === 'darwin'
  }
  return /mac|iphone|ipad/iu.test(nav?.platform || nav?.userAgent || '')
}

export function isPrimaryModifier(
  event: ModifierEventLike,
  options?: PrimaryModifierOptions,
): boolean {
  const { meta, ctrl, alt, shift, altGraph } = resolveModifiers(event)
  const mac = isApplePlatform(options)
  return (mac ? meta && !ctrl : ctrl && !meta) && !alt && !shift && !altGraph
}

export function isExclusiveModifier(event: ModifierEventLike): boolean {
  const { meta, ctrl, alt, shift, altGraph } = resolveModifiers(event)
  return meta !== ctrl && !alt && !shift && !altGraph
}

export function hasAnyModifier(event: ModifierEventLike): boolean {
  const { meta, ctrl, alt, shift, altGraph } = resolveModifiers(event)
  return Boolean(meta || ctrl || alt || shift || altGraph)
}

export function hasNoModifiers(event: ModifierEventLike): boolean {
  return !hasAnyModifier(event)
}

export function isComposingEvent(event: ComposingEventLike): boolean {
  return Boolean(
    event.isComposing ||
    event.nativeEvent?.isComposing ||
    event.keyCode === 229 ||
    event.nativeEvent?.keyCode === 229,
  )
}

export function observeModifier(
  predicate: (event: ModifierEventLike) => boolean,
  onChange: (held: boolean) => void,
  options?: { readonly win?: EventTarget | null; readonly doc?: EventTarget | null },
): ModifierObserver {
  const win = options?.win === undefined
    ? (typeof window !== 'undefined' ? window : undefined)
    : options.win ?? undefined
  const doc = options?.doc === undefined
    ? (typeof document !== 'undefined' ? document : undefined)
    : options.doc ?? undefined
  if (!win || typeof win.addEventListener !== 'function') {
    return { reset() {}, dispose() {} }
  }

  let held = false
  const set = (next: boolean) => {
    if (held === next) return
    held = next
    onChange(next)
  }
  const onKey = (event: Event) => set(predicate(event as unknown as ModifierEventLike))
  // Reconcile stuck modifier state (e.g. OS hotkey swallowed keyup without blurring) on pointer input.
  const onPointer = (event: Event) => {
    if (held && !predicate(event as unknown as ModifierEventLike)) set(false)
  }
  const reset = () => set(false)
  const captureOptions = { capture: true, passive: true }
  win.addEventListener('keydown', onKey, captureOptions)
  win.addEventListener('keyup', onKey, captureOptions)
  win.addEventListener('pointermove', onPointer, captureOptions)
  win.addEventListener('pointerdown', onPointer, captureOptions)
  win.addEventListener('mousedown', onPointer, captureOptions)
  win.addEventListener('blur', reset)
  win.addEventListener('focus', reset)
  const docTarget = doc && typeof doc.addEventListener === 'function' ? doc : undefined
  if (docTarget) {
    docTarget.addEventListener('visibilitychange', reset)
  }
  let disposed = false
  return {
    reset,
    dispose() {
      if (disposed) return
      disposed = true
      win.removeEventListener('keydown', onKey, captureOptions)
      win.removeEventListener('keyup', onKey, captureOptions)
      win.removeEventListener('pointermove', onPointer, captureOptions)
      win.removeEventListener('pointerdown', onPointer, captureOptions)
      win.removeEventListener('mousedown', onPointer, captureOptions)
      win.removeEventListener('blur', reset)
      win.removeEventListener('focus', reset)
      docTarget?.removeEventListener('visibilitychange', reset)
      held = false
    },
  }
}

function asEventTarget(value: unknown): EventTarget | null | undefined {
  if (value === undefined || value === null) return value
  return typeof (value as { addEventListener?: unknown }).addEventListener === 'function'
    ? (value as EventTarget)
    : null
}

export function observePrimaryModifier(
  onChange: (held: boolean) => void,
  options?: PrimaryModifierOptions & {
    readonly win?: EventTarget | null
    readonly eventDoc?: EventTarget | null
  },
): ModifierObserver {
  const doc = options?.eventDoc !== undefined ? options.eventDoc : asEventTarget(options?.doc)
  return observeModifier(event => isPrimaryModifier(event, options), onChange, {
    win: options?.win,
    doc,
  })
}
