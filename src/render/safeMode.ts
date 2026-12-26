/**
 * Safe graphics: once this tab's GPU device or the tab itself has crashed under the 3D view, the
 * rest of the visit renders on WebGL 2 at the Lite tier, never path traced, so the same work is
 * not started again. Free of three.js imports, like quality.ts.
 *
 * A crashed tab cannot say so. While a WebGPU view is up in a visible tab a marker is kept in
 * session storage; leaving or hiding the page removes it, so finding it at load means the last
 * page ended without either.
 */
const SAFE = 'fury-graphics-safe'
const RUNNING = 'fury-graphics-running'

const storage = {
  get(key: string) {
    try {
      return sessionStorage.getItem(key) !== null
    } catch {
      return false
    }
  },
  set(key: string, on: boolean) {
    try {
      if (on) sessionStorage.setItem(key, '1')
      else sessionStorage.removeItem(key)
    } catch {
      // Storage is blocked: the visit is still covered until it reloads.
    }
  },
}

let safe: boolean | null = null
const listeners = new Set<() => void>()

/** Whether this visit has already lost its graphics device or its tab to the 3D view. */
export function graphicsSafe() {
  if (safe === null) {
    safe = storage.get(SAFE) || storage.get(RUNNING)
    storage.set(RUNNING, false)
    if (safe) storage.set(SAFE, true)
  }
  return safe
}

/** The 3D view has just lost its device: everything after renders safely. */
export function enterSafeGraphics() {
  if (graphicsSafe()) return
  safe = true
  storage.set(SAFE, true)
  listeners.forEach((listener) => listener())
}

export function onSafeGraphics(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Keeps the marker while a WebGPU view is up. Returns what takes it down. */
export function watchForCrash() {
  graphicsSafe()
  const mark = () => storage.set(RUNNING, document.visibilityState === 'visible')
  const clear = () => storage.set(RUNNING, false)
  mark()
  document.addEventListener('visibilitychange', mark)
  window.addEventListener('pagehide', clear)
  window.addEventListener('pageshow', mark)
  return () => {
    clear()
    document.removeEventListener('visibilitychange', mark)
    window.removeEventListener('pagehide', clear)
    window.removeEventListener('pageshow', mark)
  }
}
