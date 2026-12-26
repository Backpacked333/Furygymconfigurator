import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeConfig } from '../lib/config'
import { nativeLibrarySchema } from '../render-library/seedManifest'
import { demoBuilds, DEMO_MODELS, encodedBuild, FILMS } from './collection'
import { demoLink, demoScreen, DEMO_SCREENS } from './demoMode'

const library = nativeLibrarySchema.parse(
  JSON.parse(readFileSync('public/native-library/manifest.json', 'utf8')),
)

describe('the demo', () => {
  it('opens each screen by its own link, and nothing outside a demo', () => {
    for (const screen of DEMO_SCREENS) expect(demoScreen(demoLink(screen).slice(1))).toBe(screen)
    expect(demoScreen('?demo=1&screen=nothing')).toBe('design')
    expect(demoScreen('?screen=360')).toBeNull()
    expect(demoScreen('')).toBeNull()
  })

  it.each(DEMO_MODELS)('shows $id in every finish, with every view stored', (model) => {
    const builds = demoBuilds(library, model)
    expect(
      new Set(builds.map(({ views }) => views[0].entry.design.config.appearance.finish)).size,
    ).toBe(7)
    for (const { views } of builds) {
      expect(views.length).toBe(model.family === 'studio' ? 6 : 5)
      for (const { entry } of views)
        for (const size of ['', '-thumb'])
          expect(existsSync(`public/native-library/${entry.imageSha256}${size}.webp`)).toBe(true)
    }
  })

  it('hands every rendered build to the configurator as a design it accepts', () => {
    for (const model of DEMO_MODELS)
      for (const { views } of demoBuilds(library, model)) {
        const { product, appearance } = views[0].entry.design.config
        expect(decodeConfig(encodedBuild(views[0].entry))).toMatchObject({
          family: product.family,
          length: product.lengthFt,
          finish: appearance.finish,
          flooring: appearance.floor,
        })
      }
  })

  it('names files that exist', () => {
    for (const { id } of FILMS) expect(existsSync(`public/builds/${id}.html`)).toBe(true)
    const page = readFileSync('src/demo/DemoExperience.tsx', 'utf8')
    const hero = /HERO = '([^']+)'/.exec(page)![1]
    expect(existsSync(`public${hero}`)).toBe(true)
  })
})
