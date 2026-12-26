import type { NativeEntry, NativeLibrary } from '../render-library/seedManifest'
import { projectDesignToConfig } from '../domain/design'
import { encodeConfig } from '../lib/config'

/** The stored renders the demo shows: views that hold up full screen, in presentation order. */
export const DEMO_VIEWS = [
  { id: 'front-left-draft@1', name: 'Three-quarter', night: false },
  { id: 'front-draft@1', name: 'Front', night: false },
  { id: 'rear-left-draft@1', name: 'Rear', night: false },
  { id: 'entry-draft@1', name: 'Interior', night: false },
  { id: 'centre-draft@1', name: 'Training floor', night: false },
  { id: 'front-left-draft@1', name: 'After dark', night: true },
] as const
export type DemoView = (typeof DEMO_VIEWS)[number]

export const DEMO_MODELS = [
  { id: 'S-20', name: 'S-Series Studio', family: 'studio', length: 20 },
  { id: 'S-40', name: 'S-Series Studio', family: 'studio', length: 40 },
  { id: 'C-20', name: 'Container Gym', family: 'container', length: 20 },
  { id: 'C-40', name: 'Container Gym', family: 'container', length: 40 },
] as const
export type DemoModel = (typeof DEMO_MODELS)[number]

const isNight = (entry: NativeEntry) => entry.design.presentation.lookRef.startsWith('studio-night')

/** One rendered build of a model: each finish once, then the interiors rendered for it. */
export type DemoBuild = { id: string; views: { view: DemoView; entry: NativeEntry }[] }

export function demoBuilds(library: NativeLibrary, model: DemoModel): DemoBuild[] {
  const builds = new Map<string, NativeEntry[]>()
  for (const entry of library.entries) {
    const { product } = entry.design.config
    if (product.family !== model.family || product.lengthFt !== model.length) continue
    const views = builds.get(entry.configId)
    if (views) views.push(entry)
    else builds.set(entry.configId, [entry])
  }
  return [...builds].map(([id, entries]) => ({
    id,
    views: DEMO_VIEWS.flatMap((view) => {
      // A closed container at night is a dark box: the studios' glass is what the night view is for.
      if (view.night && model.family === 'container') return []
      const entry = entries.find(
        (candidate) =>
          candidate.design.presentation.cameraRef === view.id && isNight(candidate) === view.night,
      )
      return entry ? [{ view, entry }] : []
    }),
  }))
}

/** The rendered build as the configurator loads it. */
export const encodedBuild = (entry: NativeEntry) =>
  encodeConfig(projectDesignToConfig(entry.design))

/** The illustrated assembly sequences in public/builds. */
export const FILMS = [
  { id: 'studio-single', name: 'S-Series Studio', detail: '20 ft, single unit' },
  { id: 'studio-deck', name: 'Studio + deck', detail: 'With deck and gazebo' },
  { id: 'studio-roof', name: 'Studio + rooftop', detail: 'With rooftop deck and stairs' },
  { id: 'studio-full', name: 'Studio, every add-on', detail: 'Deck, gazebo, roof and stairs' },
  { id: 'studio-long', name: '40 ft Studio', detail: 'S-Series, full length' },
  { id: 'studio-double', name: 'Double-wide Studio', detail: 'Two units, one room' },
  { id: 'studio-stacked', name: 'Stacked Studios', detail: 'Two levels' },
  { id: 'container', name: 'Container Gym', detail: '20 ft, roll-up door' },
  { id: 'container-center', name: 'Center opening', detail: 'Container, wide center' },
  { id: 'container-partial', name: 'Partial open side', detail: 'Container, part open' },
  { id: 'container-full', name: 'Full open side', detail: 'Container, whole side open' },
  { id: 'container-40', name: '40 ft Container Gym', detail: 'Container, full length' },
  { id: 'no-excuses', name: 'No excuses', detail: 'Excuses, rebuilt as a gym' },
] as const
