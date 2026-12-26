import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Box,
  Eye,
  FileText,
  Map as PlanIcon,
  Move3d,
  RotateCcw,
  Share2,
  Tag,
} from 'lucide-react'
import { FINISHES, FLOORS, INTERIORS } from '../lib/config'
import { PRODUCT_FAMILIES } from '../lib/products'
import { getNativeLibrary, nativeImageUrl, nativeThumbUrl } from '../prototype/nativeLibrary'
import type { NativeLibrary } from '../render-library/seedManifest'
import { demoBuilds, DEMO_MODELS, encodedBuild, FILMS } from './collection'
import { demoLink, type DemoScreen } from './demoMode'
import './demo.css'

/** The 40 ft Obsidian studio after dark, named directly so it paints before the library loads. */
const HERO = '/native-library/6d20792faaec11ac1c47443b8b1604e4b9b95a21e887ddde972288ad5d2fda3e.webp'

const SCREENS: { id: DemoScreen; name: string; detail: string; icon: typeof Box }[] = [
  {
    id: 'design',
    name: 'Design studio',
    detail: 'Sizes, finishes, openings, equipment and setting',
    icon: Box,
  },
  { id: '360', name: '360° view', detail: 'Orbit the finished gym in live 3D', icon: Move3d },
  { id: 'interior', name: 'Interior', detail: 'Step inside and look around', icon: Eye },
  { id: 'plan', name: 'Floor plan', detail: 'Place equipment to scale', icon: PlanIcon },
  { id: 'estimate', name: 'Starting price', detail: 'What the published price covers', icon: Tag },
  { id: 'brief', name: 'Build brief', detail: 'The design as a PDF to send', icon: FileText },
  { id: 'share', name: 'Share', detail: 'One link that opens this exact design', icon: Share2 },
]

const price = (family: string) =>
  PRODUCT_FAMILIES.find((entry) => entry.id === family)!.startingPrice.toLocaleString('en-US')

function Collection({ library, failed }: { library: NativeLibrary | null; failed: boolean }) {
  const [model, setModel] = useState<(typeof DEMO_MODELS)[number]>(DEMO_MODELS[0])
  const [buildIndex, setBuildIndex] = useState(0)
  const [viewName, setViewName] = useState<string>('Three-quarter')
  const builds = useMemo(() => (library ? demoBuilds(library, model) : []), [library, model])
  const build = builds[buildIndex] ?? builds[0]
  const shown = build?.views.find(({ view }) => view.name === viewName) ?? build?.views[0]
  const appearance = shown?.entry.design.config.appearance
  const named = (list: readonly { id: string; name: string }[], id?: string) =>
    list.find((entry) => entry.id === id)?.name
  return (
    <section className="demo-section" id="collection" aria-labelledby="demo-collection">
      <div className="demo-heading">
        <h2 id="demo-collection">The collection</h2>
        <p>Four models, rendered in every finish. Pick one, then make it yours.</p>
      </div>
      <div className="demo-tabs" role="group" aria-label="Model">
        {DEMO_MODELS.map((entry) => (
          <button
            key={entry.id}
            aria-pressed={entry.id === model.id}
            onClick={() => {
              setModel(entry)
              setBuildIndex(0)
            }}
          >
            <strong>{entry.id}</strong>
            <span>{entry.name}</span>
          </button>
        ))}
      </div>
      <div className="demo-stage">
        {shown && appearance ? (
          <img
            key={shown.entry.id}
            src={nativeImageUrl(shown.entry)}
            width={1920}
            height={1200}
            alt={`${model.id} ${model.name} in ${named(FINISHES, appearance.finish)}, ${shown.view.name.toLowerCase()} view`}
          />
        ) : (
          <p role="status">
            {failed ? 'The renders could not be loaded. Reload to try again.' : 'Loading renders…'}
          </p>
        )}
      </div>
      {build && shown && appearance && (
        <>
          <div className="demo-views" role="group" aria-label="View">
            {build.views.map(({ view, entry }) => (
              <button
                key={view.name}
                aria-pressed={view.name === shown.view.name}
                onClick={() => setViewName(view.name)}
              >
                <img src={nativeThumbUrl(entry)} width={384} height={240} alt="" loading="lazy" />
                <span>{view.name}</span>
              </button>
            ))}
          </div>
          <div className="demo-build">
            <div>
              <h3>
                {model.id} in {named(FINISHES, appearance.finish)}
              </h3>
              <p>
                {named(INTERIORS, appearance.interior)} interior,{' '}
                {named(FLOORS, appearance.floor)?.toLowerCase()} floor
                {appearance.accent ? ', timber accent' : ''}. {model.name}s start at $
                {price(model.family)}.
              </p>
            </div>
            <div className="demo-swatches" role="group" aria-label="Finish and interior">
              {builds.map((entry, index) => {
                const look = entry.views[0].entry.design.config.appearance
                const label = [
                  named(FINISHES, look.finish),
                  named(INTERIORS, look.interior),
                  named(FLOORS, look.floor),
                  ...(look.accent ? ['Timber accent'] : []),
                ].join(', ')
                return (
                  <button
                    key={entry.id}
                    aria-label={label}
                    title={label}
                    aria-pressed={entry === build}
                    onClick={() => setBuildIndex(index)}
                    style={{
                      background: `linear-gradient(135deg, ${FINISHES.find((f) => f.id === look.finish)!.color} 50%, ${FLOORS.find((f) => f.id === look.floor)!.color} 50%)`,
                    }}
                  />
                )
              })}
            </div>
            <a className="demo-primary" href={demoLink('design', encodedBuild(shown.entry))}>
              Customize this build <ArrowRight size={17} />
            </a>
          </div>
        </>
      )}
    </section>
  )
}

function Films() {
  const [film, setFilm] = useState<(typeof FILMS)[number]>(FILMS[3])
  // A new key loads the sequence again, from its first stage.
  const [run, setRun] = useState(0)
  return (
    <section className="demo-section" id="films" aria-labelledby="demo-films">
      <div className="demo-heading">
        <h2 id="demo-films">See it come together</h2>
        <p>
          Thirteen build sequences, from bare site to finished gym. Move across a film to scrub it.
        </p>
      </div>
      <div className="demo-films">
        <div className="demo-screen">
          <iframe
            key={`${film.id}-${run}`}
            src={`/builds/${film.id}.html?theme=color&paper=%23f4f4f2`}
            title={`${film.name}: illustrated build sequence`}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
          />
          <div className="demo-screen-bar">
            <span>
              <strong>{film.name}</strong>
              {film.detail}
            </span>
            <button onClick={() => setRun(run + 1)}>
              <RotateCcw size={15} /> Replay
            </button>
          </div>
        </div>
        <ul>
          {FILMS.map((entry) => (
            <li key={entry.id}>
              <button aria-pressed={entry.id === film.id} onClick={() => setFilm(entry)}>
                <strong>{entry.name}</strong>
                <span>{entry.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function DemoExperience() {
  const [library, setLibrary] = useState<NativeLibrary | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    getNativeLibrary().then(
      (loaded) => active && setLibrary(loaded),
      () => active && setFailed(true),
    )
    return () => {
      active = false
    }
  }, [])
  return (
    <div className="demo">
      <header className="demo-header">
        <a className="demo-brand" href="#top" aria-label="Fury">
          <svg viewBox="0 0 30 30" aria-hidden="true">
            <path d="M3 5h24l-4 6H10v4h11l-4 6h-7v6H3z" />
          </svg>
          FURY
        </a>
        <nav aria-label="Demo">
          <a href="#collection">Collection</a>
          <a href="#films">Films</a>
          <a href="#screens">Configurator</a>
        </nav>
        <a className="demo-primary" href={demoLink('design')}>
          Start designing
        </a>
      </header>
      <main id="top">
        <section className="demo-hero">
          <img
            src={HERO}
            width={1920}
            height={1200}
            alt="A 40 ft Fury studio lit from inside at night"
            fetchPriority="high"
          />
          <div>
            <h1>Your space. Your way to train.</h1>
            <p>Portable gyms, designed around you.</p>
            <div>
              <a className="demo-primary" href={demoLink('design')}>
                Start designing <ArrowRight size={17} />
              </a>
              <a className="demo-secondary" href="#films">
                Watch it being built
              </a>
            </div>
          </div>
        </section>
        <Collection library={library} failed={failed} />
        <Films />
        <section className="demo-section" id="screens" aria-labelledby="demo-screens">
          <div className="demo-heading">
            <h2 id="demo-screens">The configurator</h2>
            <p>Open any screen. Your design carries over from one to the next.</p>
          </div>
          <ul className="demo-list">
            {SCREENS.map(({ id, name, detail, icon: Icon }) => (
              <li key={id}>
                <a href={demoLink(id)}>
                  <Icon size={22} aria-hidden="true" />
                  <strong>{name}</strong>
                  <span>{detail}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="demo-footer">
        Concept renderings and illustrated build sequences. Final options and price are confirmed
        with your quote.
      </footer>
    </div>
  )
}
