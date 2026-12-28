export interface MountPluginStyleOptions {
  readonly doc?: Document | null
  readonly key?: string
  readonly attributes?: Readonly<Record<string, string>>
}

interface StyleEntry {
  readonly element: HTMLStyleElement
  count: number
}

const mountedByHead = new WeakMap<object, Map<string, StyleEntry>>()

function toDatasetKey(attr: string): string {
  return attr.slice(5).replace(/-([a-z])/gu, (_, ch: string) => ch.toUpperCase())
}

function createDispose(
  entries: Map<string, StyleEntry>,
  dedupeKey: string,
  entry: StyleEntry,
  head: HTMLHeadElement,
): () => void {
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    entry.count -= 1
    if (entry.count > 0) return
    if (entries.get(dedupeKey) === entry) {
      entries.delete(dedupeKey)
      if (entries.size === 0) mountedByHead.delete(head)
    }
    if (typeof entry.element.remove === 'function') {
      entry.element.remove()
    } else {
      head.removeChild?.(entry.element)
    }
  }
}

export function mountPluginStyle(
  pluginId: string,
  css: string,
  options?: MountPluginStyleOptions,
): () => void {
  const doc = options?.doc === undefined
    ? (typeof document !== 'undefined' ? document : undefined)
    : options.doc ?? undefined
  const head = doc?.head
  if (!doc || !head || typeof doc.createElement !== 'function') return () => {}

  const dedupeKey = options?.key ?? pluginId
  let entries = mountedByHead.get(head)
  if (!entries) {
    entries = new Map()
    mountedByHead.set(head, entries)
  }

  const existing = entries.get(dedupeKey)
  if (existing) {
    existing.count += 1
    existing.element.textContent = css
    return createDispose(entries, dedupeKey, existing, head)
  }

  const element = doc.createElement('style')
  if (element.dataset) {
    element.dataset.plugin = pluginId
  } else {
    element.setAttribute?.('data-plugin', pluginId)
  }
  if (options?.attributes) {
    for (const [attr, value] of Object.entries(options.attributes)) {
      if (typeof element.setAttribute === 'function') {
        element.setAttribute(attr, value)
      } else if (attr.startsWith('data-') && element.dataset) {
        element.dataset[toDatasetKey(attr)] = value
      }
    }
  }
  element.textContent = css
  if (typeof head.appendChild === 'function') {
    head.appendChild(element)
  } else {
    head.append(element)
  }

  const entry: StyleEntry = { element, count: 1 }
  entries.set(dedupeKey, entry)
  return createDispose(entries, dedupeKey, entry, head)
}
