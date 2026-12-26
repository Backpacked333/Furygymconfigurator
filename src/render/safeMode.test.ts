// @vitest-environment jsdom
import type { WebGPURenderer } from 'three/webgpu'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A fresh page load in the same tab: module state is new, session storage is kept. */
const load = async () => {
  vi.resetModules()
  return import('./safeMode')
}
const visibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('safe graphics', () => {
  beforeEach(() => {
    sessionStorage.clear()
    visibility('visible')
  })
  // A page that died keeps no listeners; in one test process its have to be taken down by hand.
  const dead: (() => void)[] = []
  afterEach(() => dead.splice(0).forEach((stop) => stop()))

  it('is off until a device is lost, then stays on through reloads and tells listeners once', async () => {
    const page = await load()
    const listener = vi.fn()
    page.onSafeGraphics(listener)
    expect(page.graphicsSafe()).toBe(false)
    page.enterSafeGraphics()
    page.enterSafeGraphics()
    expect(page.graphicsSafe()).toBe(true)
    expect(listener).toHaveBeenCalledOnce()
    expect((await load()).graphicsSafe()).toBe(true)
  })

  it('turns on after a tab that died under the 3D view', async () => {
    const page = await load()
    dead.push(page.watchForCrash())
    expect((await load()).graphicsSafe()).toBe(true)
  })

  it('stays off after leaving, hiding, or closing the view normally', async () => {
    let page = await load()
    let stop = page.watchForCrash()
    window.dispatchEvent(new Event('pagehide'))
    page = await load()
    expect(page.graphicsSafe()).toBe(false)
    stop()
    stop = page.watchForCrash()
    visibility('hidden')
    page = await load()
    expect(page.graphicsSafe()).toBe(false)
    stop()
    visibility('visible')
    page.watchForCrash()()
    expect((await load()).graphicsSafe()).toBe(false)
  })

  it('starts on Lite when safe, unless the address asks for a tier', async () => {
    const page = await load()
    const { defaultQuality } = await import('./quality')
    expect(defaultQuality(1440, '')).toBe('ultra')
    page.enterSafeGraphics()
    expect(defaultQuality(1440, '')).toBe('lite')
    expect(defaultQuality(1440, '?quality=high')).toBe('high')
  })
})

describe('device loss', () => {
  afterEach(() => vi.useRealTimers())
  const fake = (reason: string) => {
    const report = vi.fn()
    const renderer = {
      onDeviceLost: report,
      backend: { device: { lost: Promise.resolve({ reason }) } },
    }
    return { report, renderer: renderer as unknown as WebGPURenderer }
  }

  it("hears a crashed GPU process, which three's own report leaves out", async () => {
    const { watchDevice } = await import('./renderer')
    const lost = vi.fn()
    const { renderer, report } = fake('destroyed')
    watchDevice(renderer, lost)
    await Promise.resolve()
    expect(lost).toHaveBeenCalledOnce()
    expect(report).not.toHaveBeenCalled()
  })

  it("passes on three's own report, once, and copes with no WebGPU device", async () => {
    const { watchDevice } = await import('./renderer')
    const lost = vi.fn()
    const { renderer, report } = fake('unknown')
    watchDevice(renderer, lost)
    await Promise.resolve()
    expect(lost).not.toHaveBeenCalled()
    renderer.onDeviceLost({ api: 'WebGPU', message: 'gone', reason: 'unknown', originalEvent: {} })
    expect(report).toHaveBeenCalledOnce()
    expect(lost).toHaveBeenCalledOnce()
    const webgl = { onDeviceLost: vi.fn(), backend: {} } as unknown as WebGPURenderer
    expect(() => watchDevice(webgl, lost)).not.toThrow()
  })

  it('waits for the browser to hand out WebGL again, and gives up in the end', async () => {
    const { webglRecovered } = await import('./renderer')
    vi.useFakeTimers()
    const refusals = [false, false, true]
    const attempt = vi.fn(() => refusals.shift()!)
    const recovered = webglRecovered(attempt)
    await vi.advanceTimersByTimeAsync(1000)
    await recovered
    expect(attempt).toHaveBeenCalledTimes(3)
    const never = webglRecovered(() => false)
    await vi.advanceTimersByTimeAsync(20_000)
    await expect(never).resolves.toBeUndefined()
  })
})
