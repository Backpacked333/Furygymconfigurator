import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { bakedStill, forgetBaked } from '../lib/bakedStills'
import { DEFAULT_CAMERA, type Config } from '../lib/config'
import { LoadingExperience } from './LoadingExperience'
import {
  GALLERY_ANGLES,
  angleKey,
  galleryAngle,
  type AngleId,
  type AspectClass,
} from '../render/gallery'
import { CUSTOMER_ANGLES } from '../render-library/views'
import type { StillsSnapshot } from '../render/stillStatus'
import type { Layer } from './stillStageState'
import { showsWanted } from './stillStageState'
import { bench } from '../render/bench'
import type { useStillStage } from './useStillStage'
import { StageFilmstrip, StageImageLayers } from './StagePresentation'

/**
 * A first still still loading after this long gets a quiet loading treatment under it, so a slow
 * connection never leaves the stage a blank box; sooner, it would only flicker.
 */
export const LOADING_SHOWN_MS = 300

/**
 * The stills on the stage: the one shown, the one it replaced fading out under it, and the next
 * one decoding out of sight. Each is one <img> from decoding to fading out (keyed by address), so
 * the swap paints an image the browser has already decoded. A baked still comes in several widths
 * for the browser to choose from; the page's first one is on the stage from the first render and
 * shows once it has decoded (`loading`), never a part of it. Entering the 360° view they stay over
 * the live canvas until it has settled, then lift off it together (`lifting`).
 */
export function StillLayers({
  stage,
  label,
  lifting = false,
  active = true,
  config,
}: {
  stage: ReturnType<typeof useStillStage>
  /** What the still shows, for its alternative text. */
  label: string
  lifting?: boolean
  active?: boolean
  config?: Config
}) {
  const { state, dispatch } = stage
  const current = showsWanted(state)
  const ready = active && current && !!state.shown && !state.loading
  const finished = ready && state.shown?.tier !== 'thumb' && !state.fading
  useEffect(() => {
    if (!finished) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => bench.mark('firstStillPresented'))
    })
    return () => cancelAnimationFrame(frame)
  }, [finished])
  // Decoded before it is seen: the still waiting to replace the one shown, or the first one.
  const decoding = state.pending ?? (state.loading ? state.shown : null)
  const refs = useRef(new Map<string, HTMLImageElement>())
  // The page's first still, preloaded by index.html, is usually in by the time the stage mounts:
  // shown before the browser paints at all (decoded as it is painted), so the first frame drawn
  // has it, not the empty stage for a frame while it decodes.
  const firstUrl = state.loading ? state.shown?.url : undefined
  useLayoutEffect(() => {
    if (!firstUrl) return
    const image = refs.current.get(firstUrl)
    if (image?.complete && image.naturalWidth > 0) dispatch({ type: 'decoded', url: firstUrl })
  }, [firstUrl, dispatch])
  useEffect(() => {
    if (!decoding) return
    const done = new AbortController()
    const { signal } = done
    const image = refs.current.get(decoding.url)
    const decodedNow = () => !signal.aborted && dispatch({ type: 'decoded', url: decoding.url })
    const failed = () => {
      if (signal.aborted) return
      // A baked still that cannot be loaded is rendered like any other from now on.
      if (decoding.srcset) forgetBaked(decoding.url)
      dispatch({ type: 'failed', url: decoding.url })
    }
    const decoded = image?.decode ? image.decode() : Promise.resolve()
    decoded.then(decodedNow, () => {
      if (signal.aborted) return
      if (image?.complete && image.naturalWidth > 0) return decodedNow()
      // Cut short while it loads (a resize chose another width of it): the image's own load, or
      // its error, says how it ends.
      if (image && !image.complete) {
        image.addEventListener('load', decodedNow, { once: true, signal })
        image.addEventListener('error', failed, { once: true, signal })
        return
      }
      failed()
    })
    return () => done.abort()
  }, [decoding, dispatch])
  // A first still slow to arrive: a quiet treatment shows the stage is on its way.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!firstUrl) return
    const timer = setTimeout(() => setSlow(true), LOADING_SHOWN_MS)
    return () => clearTimeout(timer)
  }, [firstUrl])
  const pending = state.pending
  const layers: [Layer, string][] = []
  if (state.leaving && state.leaving.url !== state.shown?.url)
    layers.push([state.leaving, 'is-leaving'])
  if (state.shown)
    layers.push([
      state.shown,
      state.loading ? 'is-shown is-loading' : state.fading ? 'is-shown is-entering' : 'is-shown',
    ])
  if (pending) layers.push([pending, 'is-pending'])
  return (
    <StageImageLayers
      lifting={lifting}
      busy={!ready}
      current={current}
      previous={
        active && stage.visible && !current
          ? 'Previous view shown · Your changes are not pictured yet'
          : undefined
      }
      loading={
        slow && firstUrl ? (
          <LoadingExperience
            config={config}
            title="Your view is on its way."
            description="Your design is ready. We’re loading the image at its best quality."
            label="Loading and preparing your image"
          />
        ) : undefined
      }
      layers={layers.map(([layer, role]) => ({
        key: layer.url,
        role,
        ref: (element) => {
          if (element) refs.current.set(layer.url, element)
          else refs.current.delete(layer.url)
        },
        tier: layer.tier,
        angle: layer.angle,
        baked: !!layer.srcset,
        image: {
          src: layer.url,
          srcSet: layer.srcset,
          sizes: layer.sizes,
          alt: role.startsWith('is-shown')
            ? current
              ? label
              : `Previous design: ${galleryAngle(layer.angle).phrase}`
            : '',
          'aria-hidden': role.startsWith('is-shown') ? undefined : true,
          decoding: role.startsWith('is-shown') ? 'sync' : 'async',
          fetchPriority: role.includes('is-loading') ? 'high' : undefined,
        },
      }))}
    />
  )
}

/**
 * The nine angles under the stage, as thumbnails of the design: a click puts that angle on the
 * stage. An angle whose still for the design is on its way keeps its last image, shimmering; one
 * baked ahead of time (bakedStills.ts) shows its baked image from the first render.
 */
export function Filmstrip({
  design,
  angle,
  aspect,
  hero = DEFAULT_CAMERA,
  snapshot,
  stagePending,
  onPick,
}: {
  design: string
  angle: AngleId
  aspect: AspectClass
  /** The direction of the front three-quarter view (gallery.ts angleKey). */
  hero?: [number, number, number]
  snapshot: StillsSnapshot
  /** The stage's angle is waiting for its still. */
  stagePending: boolean
  onPick: (angle: AngleId) => void
}) {
  const ready = snapshot.design === design && snapshot.aspect === aspect
  // The last image each angle showed, of this stage shape: held while the next one renders.
  const held = useRef<{ aspect: AspectClass; urls: Partial<Record<AngleId, string>> }>({
    aspect,
    urls: {},
  })
  if (held.current.aspect !== aspect) held.current = { aspect, urls: {} }
  return (
    <StageFilmstrip
      selected={angle}
      aspect={aspect}
      onPick={onPick}
      items={GALLERY_ANGLES.filter(({ id }) => CUSTOMER_ANGLES.some((angle) => angle === id)).map(
        ({ id, label, group }) => {
          const images = ready ? snapshot.images[id] : undefined
          const baked = bakedStill(design, angleKey(id, hero), aspect)
          const fresh = baked?.thumb ?? images?.thumb?.url ?? images?.still?.url
          if (fresh) held.current.urls[id] = fresh
          const url = fresh ?? held.current.urls[id]
          const waiting =
            id === angle
              ? stagePending
              : !baked && snapshot.source === 'cloud' && (!ready || snapshot.pending[id] === true)
          return {
            id,
            label,
            group,
            waiting,
            url,
            placeholder: <AngleSketch angle={id} />,
            accessibleLabel: `${label} ${group === 'interior' ? 'interior' : 'exterior'} view${waiting ? ', rendering' : ''}`,
          }
        },
      )}
    />
  )
}

/** What an angle shows, drawn as lines: a tile's picture until (or instead of) its rendered one. */
const ANGLE_SKETCHES: Partial<Record<AngleId, string>> = {
  'front-left': 'M3 9 25 13V27L3 21ZM3 9 15 5 37 8 25 13M37 8V20L25 27M7 13 19 15.3V22.4L7 19.2Z',
  front: 'M3 8H37V24H3ZM7 12H33V20.5H7ZM15.6 12V20.5M24.4 12V20.5',
  left: 'M12 7H28V25H12ZM12 10.5H28',
  'rear-left': 'M37 9 15 13V27L37 21ZM37 9 25 5 3 8 15 13M3 8V20L15 27',
  entry: 'M3 5H37V27H3ZM12 11H28V20H12ZM3 5 12 11M37 5 28 11M3 27 12 20M37 27 28 20',
}
function AngleSketch({ angle }: { angle: AngleId }) {
  return (
    <svg className="angle-sketch" viewBox="0 0 40 32" aria-hidden="true">
      <path d={ANGLE_SKETCHES[angle]} />
    </svg>
  )
}
