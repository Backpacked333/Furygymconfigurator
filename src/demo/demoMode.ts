/**
 * The demo: a presentation page (`?experience=demo`) that opens the configurator at a named
 * screen. The configurator then shows a way back. Free of three.js imports, for the app shell.
 */
export const DEMO_SCREENS = [
  'design',
  '360',
  'interior',
  'plan',
  'brief',
  'estimate',
  'share',
] as const
export type DemoScreen = (typeof DEMO_SCREENS)[number]

export const DEMO_HOME = '/?experience=demo'

/** The screen a page opened from the demo starts on, or null when it was not. */
export function demoScreen(search = window.location.search): DemoScreen | null {
  const params = new URLSearchParams(search)
  if (params.get('demo') !== '1') return null
  const screen = params.get('screen')
  return DEMO_SCREENS.find((name) => name === screen) ?? 'design'
}

/**
 * The configurator at a screen, with a design when one is given. Path tracing on this device is
 * off: it can hold up a modest graphics card in the middle of a presentation.
 */
export function demoLink(screen: DemoScreen, encodedDesign?: string) {
  return `/?demo=1&screen=${screen}&trace=0${encodedDesign ? `#c=${encodedDesign}` : ''}`
}
