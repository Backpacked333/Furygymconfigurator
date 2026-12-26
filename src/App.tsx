import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  CircleHelp,
  Info,
  RotateCcw,
  Share2,
} from 'lucide-react'
import ConfigPanel from './components/ConfigPanel'
import {
  ConfiguratorShell,
  ConfiguratorPanelToggle,
  ConfiguratorNotification,
  ConfiguratorSummary,
} from './components/ConfiguratorShell'
import { StageHeader } from './components/StageHeader'
import { StageFrame } from './components/StagePresentation'
import { useFitBox, useFullscreen, toggleFullscreen } from './components/StagePresentationHooks'
import FloorPlan from './components/FloorPlan'
import Modal from './components/Modal'
import { SceneLoadBoundary } from './components/SceneLoadBoundary'
import { SceneLoading } from './components/SceneLoading'
import { BriefDialog, EstimateDialog, LibraryDialog, ShareDialog } from './components/Dialogs'
import { PILL_DELAY_MS, RenderStatus } from './components/RenderStatus'
import { BuildAnimation, WorkProgress, LoadingExperience } from './components/LoadingExperience'
import { StageToolbar } from './components/StageToolbar'
import { customerAngle } from './render-library/views'
import { Filmstrip, StillLayers } from './components/StillStage'
import { pngOf } from './lib/image'
import { stillLabel, useReducedMotion, useStillStage } from './components/useStillStage'
import {
  DEFAULT_CAMERA,
  DEFAULT_CONFIG,
  FINISHES,
  SIGNATURES,
  area,
  decodeConfig,
  distance,
  estimate,
  money,
  productName,
  productHeight,
  type Config,
  type SignatureId,
  type Unit,
  type View,
} from './lib/config'
import { BAKE, heroOf } from './lib/bake'
import { describeChange, type Change } from './lib/describeChange'
import { configKey } from './lib/stillKey'
import { useConfig } from './lib/useConfig'
import { useShareFragment } from './lib/useShareFragment'
import { useStagedScene } from './lib/useStagedScene'
import { productFamily } from './lib/products'
import { defaultQuality, type Backend, type Quality } from './render/quality'
import { DEMO_HOME, demoScreen } from './demo/demoMode'
import { onSafeGraphics } from './render/safeMode'
import { cloudUrl, requestedTrace } from './render/traceStatus'
import {
  ASPECT_RATIO,
  DEFAULT_ANGLE,
  INTERIOR_ANGLE,
  TALL_MEDIA,
  galleryAngle,
  nearestAngle,
  type AngleId,
  type AspectClass,
} from './render/gallery'
import { freezeLiveView, settledRuns, useSettledRuns } from './render/liveView'
import { retryStill, setPendingChoice, useStills } from './render/stillStatus'
import { warmCloud } from './render/renderSession'
import { sceneProgress, textureProgress } from './render/progress'
import { benchEnabled, useBench } from './render/bench'

const Scene = lazy(() => import('./components/Scene'))
type Dialog = 'share' | 'brief' | 'estimate' | 'library' | 'help' | null
/** `?bench=1`: read once, as the panel is for a page opened to measure it. */
const BENCH = benchEnabled()
/** The screen the demo page asked for (src/demo), or null outside a demo. */
const DEMO = demoScreen()
/** The crossfade between a still and the 360° view, either way. */
const LIVE_FADE_MS = 300

export default function App() {
  const { config, encoded, setConfig, undo, redo, canUndo, canRedo, initialNotice } = useConfig()
  const [step, setStep] = useState(0),
    [view, setView] = useState<View>(DEMO === 'interior' || DEMO === 'plan' ? DEMO : 'exterior'),
    [unit, setUnit] = useState<Unit>('ft')
  const [dimensions, setDimensions] = useState(false),
    [quality, setQuality] = useState<Quality>(() => defaultQuality()),
    [backend, setBackend] = useState<Backend | null>(null),
    // A cloud renderer path traces on any device, so light devices get it too.
    [trace, setTrace] = useState(
      () => requestedTrace() ?? (cloudUrl() !== null || defaultQuality() !== 'lite'),
    )
  // An explicit choice (panel or ?quality=) is never overridden by the performance governor.
  const qualityChosen = useRef(new URLSearchParams(window.location.search).has('quality'))
  const [dialog, setDialog] = useState<Dialog>(
      DEMO === 'brief' || DEMO === 'estimate' || DEMO === 'share' ? DEMO : null,
    ),
    // `undoes`: the design the message is about, while one Undo still takes it back.
    [toast, setToast] = useState<{ message: string; undoes?: Config }>({ message: initialNotice }),
    [reset, setReset] = useState(0)
  const [autoRotate, setAutoRotate] = useState(false),
    [mobilePanel, setMobilePanel] = useState(true),
    [downloading, setDownloading] = useState(false)
  // The front three-quarter view's direction: a signature build's own, as it is baked, when the
  // page opens one (a share link, a draft) or one is applied; kept through later edits.
  const [camera, setCamera] = useState<[number, number, number]>(() => BAKE?.hero ?? heroOf(config))
  // The gallery of path-traced stills (the default), or the live 360° view.
  const [mode, setMode] = useState<'gallery' | 'live'>(DEMO === '360' ? 'live' : 'gallery')
  /**
   * Entering the 360° view, the still stays over the canvas until the live view has drawn a
   * settled frame, then fades ('lifting'). Leaving it, the live view's last frame is held as an
   * image ('hold') until the still of the nearest angle is on the stage under it, then fades.
   */
  const [curtain, setCurtain] = useState<'still' | 'lifting' | null>(null)
  const [freeze, setFreeze] = useState<'hold' | 'fading' | null>(null)
  const freezeCanvas = useRef<HTMLCanvasElement>(null)
  /** The live view's settle runs at the last switch of mode: the next one is of the new view. */
  const settledAt = useRef(0)
  const settled = useSettledRuns(curtain === 'still' || freeze === 'hold')
  const reduced = useReducedMotion()
  const [angle, setAngle] = useState<AngleId>(DEMO === 'interior' ? INTERIOR_ANGLE : DEFAULT_ANGLE)
  /** Where each view switch lands in the gallery: the angle last picked in it. */
  const lastAngles = useRef<Record<'exterior' | 'interior', AngleId>>({
    exterior: DEFAULT_ANGLE,
    interior: INTERIOR_ANGLE,
  })
  const aspect = useAspectClass()
  const design = useMemo(() => configKey(config), [config])
  const change = useChange(config)
  const stills = useStills()
  const scenePhase = useSyncExternalStore(sceneProgress.subscribe, sceneProgress.get)
  const sceneReady = scenePhase === 'ready'
  const [retryCount, setRetryCount] = useState(0)
  // Under a held frame of the 360° view the still swaps in at once: the frame's fade is the one.
  const stage = useStillStage({
    design,
    angle,
    aspect,
    hero: camera,
    snapshot: stills,
    instant: freeze === 'hold',
  })
  const gallery = mode === 'gallery'
  const needsScene =
    !!BAKE || ((!gallery || (!stage.baked && !stage.assetsLoading)) && view !== 'plan')
  const [sceneStarted, setSceneStarted] = useState(needsScene)
  if (needsScene && !sceneStarted) setSceneStarted(true)
  // The stage waits for a still of the visitor's design at their angle, which something renders.
  const renderUnavailable =
    stills.design === design &&
    stills.progress?.kind === 'stage' &&
    stills.progress.stage === 'unavailable'
  const stagePending =
    gallery && !stage.current && (stills.source !== null || stills.progress !== null)
  // The swatch's ring and the filmstrip's shimmer show with the pill, once the wait has lasted:
  // a still that swaps in sooner (a prefetched option, a cached design) shows no status at all.
  const statusShown = useHeldFor(stagePending, PILL_DELAY_MS)
  const covered = gallery && stage.covered
  // Nothing path traced on the stage yet (or nothing to trace with): the live view shows there.
  const livePreview = gallery && !stage.state.shown
  // The page's first still, baked, still loading: the stage says so, not that it is path traced.
  const stillLoading = gallery && !livePreview && !stage.visible
  /** What made the still on the stage: a baked one says its own samples. */
  const shownStill = stage.state.shown
  const stageCurrent = stage.current
  const stageVisible = stage.visible
  const stillSource = shownStill?.srcset
    ? 'Cycles'
    : stills.source === 'local'
      ? 'This device'
      : 'Cycles'
  // An angle turned to whose still is not in yet is named by the angle; anything else by the edit.
  const what =
    stage.state.shown?.design === `${design}|${aspect}` ? galleryAngle(angle).phrase : change.label
  const progress = stills.design === design ? stills.progress : null
  useEffect(() => {
    setPendingChoice(
      statusShown && change.field && change.value
        ? { field: change.field, value: change.value }
        : null,
    )
  }, [statusShown, change])
  // Never uncover a blank canvas just because a timer expired.
  useEffect(() => {
    if (mode !== 'live' || curtain !== 'still') return
    if (settled > settledAt.current) {
      setCurtain('lifting')
      return
    }
  }, [mode, curtain, settled])
  useEffect(() => {
    if (curtain !== 'lifting') return
    const timer = setTimeout(() => setCurtain(null), reduced ? 0 : LIVE_FADE_MS)
    return () => clearTimeout(timer)
  }, [curtain, reduced])
  // The held frame fades once the still of the angle is whole on the stage under it (or, with no
  // stills to wait for, once the live view under it has settled at the angle).
  const angleShown =
    stage.state.shown?.design === `${design}|${aspect}` &&
    stage.state.shown.angle === angle &&
    !stage.state.fading
  useEffect(() => {
    if (freeze !== 'hold') return
    if (angleShown || (stills.source === null && settled > settledAt.current)) setFreeze('fading')
  }, [freeze, angleShown, stills.source, settled])
  useEffect(() => {
    if (freeze !== 'fading') return
    const timer = setTimeout(() => setFreeze(null), reduced ? 0 : LIVE_FADE_MS)
    return () => clearTimeout(timer)
  }, [freeze, reduced])
  /** Opens the 360° view at the still's own pose; the still stays until the view has settled. */
  const enterLive = () => {
    if (view === 'plan' || mode === 'live') return
    settledAt.current = settledRuns()
    setCurtain(stage.state.shown && !freeze ? 'still' : null)
    setFreeze(null)
    setMode('live')
  }
  const leaving = useRef(false)
  /**
   * Back to the gallery, at `to` or the angle nearest where the 360° view's camera ended up. The
   * view's last frame is held over the stage until that angle's still is there, so nothing of
   * another angle, or a lesser image, shows meanwhile.
   */
  const leaveLive = async (to?: AngleId) => {
    if (mode !== 'live' || leaving.current) return
    leaving.current = true
    const pose = freezeCanvas.current ? await freezeLiveView(freezeCanvas.current) : null
    leaving.current = false
    const group = to ? galleryAngle(to).group : view === 'interior' ? 'interior' : 'exterior'
    const next = customerAngle(
      to ??
        (pose
          ? nearestAngle(staged.config, group, pose, aspect, camera)
          : lastAngles.current[group]),
    )
    settledAt.current = settledRuns()
    setFreeze(pose ? 'hold' : null)
    setCurtain(null)
    lastAngles.current[group] = next
    setAngle(next)
    setView(group)
    setAutoRotate(false)
    setMode('gallery')
  }
  /** Puts an angle on the stage, in the gallery. */
  const pickAngle = (requested: AngleId) => {
    const next = customerAngle(requested)
    if (mode === 'live') {
      void leaveLive(next)
      return
    }
    const group = galleryAngle(next).group
    lastAngles.current[group] = next
    setAngle(next)
    setView(group)
    setAutoRotate(false)
  }
  const frame = useRef<HTMLDivElement>(null)
  const box = useFitBox(frame, ASPECT_RATIO[aspect])
  const fullscreen = useFullscreen(frame)
  const captureRef = useRef<(() => Promise<string>) | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const notify = useCallback((message: string, undoes?: Config) => {
    setToast({ message, undoes })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast({ message: '' }), 6500)
  }, [])
  const chooseQuality = useCallback((next: Quality) => {
    qualityChosen.current = true
    setQuality(next)
  }, [])
  const onSlow = useCallback(() => {
    if (qualityChosen.current || quality === 'lite') return
    const next = quality === 'ultra' ? 'high' : 'lite'
    setQuality(next)
    notify(
      `Switched to ${next === 'high' ? 'High' : 'Lite'} quality for smoother interaction on this device. You can change it under Surroundings.`,
    )
  }, [quality, notify])
  // The graphics device was lost: the 3D view restarts on its own, lighter (safeMode.ts).
  useEffect(
    () =>
      onSafeGraphics(() => {
        if (!qualityChosen.current) setQuality('lite')
        notify('The 3D view restarted in a lighter mode for this device. Your design is unchanged.')
      }),
    [notify],
  )
  const onCaptureReady = useCallback((capture: (() => Promise<string>) | null) => {
    captureRef.current = capture
  }, [])
  const openPlan = useCallback(() => setView('plan'), [])
  const staged = useStagedScene(config, quality)
  // The 3D scene stays mounted, hidden and paused, under the floor plan, so returning keeps the
  // renderer, its compiled shaders, and the camera rather than starting cold. It keeps the last
  // 3D view meanwhile.
  const [sceneView, setSceneView] = useState<View>('exterior')
  if (view !== 'plan' && view !== sceneView) setSceneView(view)
  const capture = useCallback(async () => {
    if (view === 'plan') return null
    try {
      if (gallery && stageCurrent && stageVisible && shownStill?.tier === 'export')
        return await pngOf(shownStill.url)
      return (await captureRef.current?.()) || null
    } catch {
      return null
    }
  }, [view, gallery, stageCurrent, stageVisible, shownStill])
  const close = () => setDialog(null)
  const openShared = useCallback(
    (value: string) => {
      const shared = decodeConfig(value)
      if (!shared) {
        notify('This share link is invalid or unsupported. Your design is unchanged.')
        return false
      }
      setConfig(shared)
      setCamera(heroOf(shared))
      notify('Shared design loaded. Undo returns to your previous design.')
      return true
    },
    [setConfig, notify],
  )
  useShareFragment(encoded, openShared)
  // The visitor's cloud GPU boots while the scene chunk and the scanned materials load.
  useEffect(() => {
    const url = cloudUrl()
    if (url !== null && trace && sceneStarted) warmCloud(url)
  }, [trace, sceneStarted])
  useEffect(() => {
    if (initialNotice) timer.current = setTimeout(() => setToast({ message: '' }), 6500)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [initialNotice])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (dialog || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName))
        return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [dialog, undo, redo])
  const signature = (id: SignatureId) => {
    const build = SIGNATURES.find((s) => s.id === id)!
    const next = structuredClone(build.config)
    setConfig(next)
    setCamera(build.camera)
    setView('exterior')
    setAngle(DEFAULT_ANGLE)
    lastAngles.current.exterior = DEFAULT_ANGLE
    setReset((r) => r + 1)
    notify(
      `${build.name} applied. Every option stays editable; the build still requires a quote.`,
      next,
    )
  }
  const download = async () => {
    if (downloading) return
    setDownloading(true)
    // An export on the stage already (a baked still) is downloaded as it is, at once.
    if (
      gallery &&
      stills.source !== null &&
      !(stage.current && stage.state.shown?.tier === 'export')
    )
      notify('Rendering a full-resolution image of this view. It takes up to a minute.')
    const image = await capture()
    setDownloading(false)
    if (!image) {
      notify('Your scene is still getting ready. Try again in a moment.')
      return
    }
    const a = document.createElement('a')
    a.href = image
    a.download = `Fury-${config.family}-${config.length}-${config.finish}.png`
    a.click()
    notify('Your gym image is downloaded. Concept rendering, not manufacturer photography.')
  }
  const startingPrice = estimate(config).startingPrice,
    finish = FINISHES.find((f) => f.id === config.finish)!
  return (
    <ConfiguratorShell
      mobilePanel={mobilePanel}
      onBrand={() => setDialog('help')}
      headerActions={
        <nav className="header-actions" aria-label="Build actions">
          {DEMO && (
            <a className="demo-back" href={DEMO_HOME}>
              <ArrowLeft size={16} />
              <span>Demo</span>
            </a>
          )}
          <button onClick={() => setDialog('library')}>
            <Bookmark size={16} />
            <span>My builds</span>
          </button>
          <button onClick={() => setDialog('share')}>
            <Share2 size={16} />
            <span>Share</span>
          </button>
          <button
            className="help-button"
            aria-label="Help and information"
            onClick={() => setDialog('help')}
          >
            <CircleHelp size={18} />
          </button>
        </nav>
      }
      workspace={
        <>
          <section
            className={`stage is-${mode} ${view === 'plan' ? 'is-plan' : ''}`}
            aria-label="Gym visualization"
          >
            <StageHeader
              collection={config.family === 'studio' ? 'THE S-SERIES COLLECTION' : 'CONTAINER GYMS'}
              title={
                <>
                  {config.family === 'studio' ? 'S' : 'C'}-{config.length}
                </>
              }
              meta={
                <>
                  {area(config.length * 8, unit)}
                  <i />
                  {finish.name}
                  <i />
                  {distance(productHeight(config), unit)} high
                </>
              }
              note={
                config.studioLayout !== 'single'
                  ? 'Custom project requested · Single reference unit shown'
                  : undefined
              }
              view={view}
              onView={(v) => {
                setView(v)
                setAutoRotate(false)
                if (v === 'plan') setStep(2)
                else setAngle(lastAngles.current[v])
              }}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
              status={
                view !== 'plan' && (
                  <div className="scene-status">
                    <span className="status-dot" />
                    <strong>
                      {mode === 'live'
                        ? curtain === 'still' || scenePhase !== 'ready'
                          ? 'PREPARING 360°'
                          : 'LIVE 3D'
                        : livePreview
                          ? scenePhase === 'ready'
                            ? 'LIVE PREVIEW'
                            : 'PREPARING 3D'
                          : stillLoading
                            ? 'LOADING'
                            : 'PATH TRACED'}
                    </strong>
                    {BENCH && backend && (mode === 'live' || livePreview) && (
                      <span className="render-backend">
                        {backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'} · {quality}
                      </span>
                    )}
                    {gallery && !livePreview && !stillLoading && (
                      <span className="render-backend">
                        {stillSource}
                        {shownStill?.samples ? ` · up to ${shownStill.samples} samples` : ''}
                      </span>
                    )}
                    <span className="scene-note">
                      {mode === 'live'
                        ? view === 'interior'
                          ? 'Drag to look around'
                          : 'Drag to orbit · Scroll to zoom'
                        : 'Concept visualization · Not manufacturer CAD'}
                    </span>
                  </div>
                )
              }
            />
            <div className="stage-body">
              <StageFrame frameRef={frame} aspect={aspect} covered={covered} box={box}>
                <div className={`scene-layer ${view === 'plan' ? 'is-hidden' : ''}`}>
                  {sceneStarted && (
                    <SceneLoadBoundary onFallback={openPlan}>
                      <Suspense fallback={<SceneLoading phase="engine" />}>
                        <Scene
                          active={view !== 'plan'}
                          config={staged.config}
                          view={sceneView}
                          dimensions={dimensions && mode === 'live'}
                          unit={unit}
                          reset={reset}
                          camera={camera}
                          autoRotate={autoRotate}
                          quality={staged.quality}
                          trace={trace}
                          mode={mode}
                          angle={angle}
                          covered={covered}
                          onCaptureReady={onCaptureReady}
                          onFallback={openPlan}
                          onBackend={setBackend}
                          onSlow={onSlow}
                        />
                      </Suspense>
                    </SceneLoadBoundary>
                  )}
                </div>
                {(gallery || curtain) && (
                  <StillLayers
                    config={config}
                    stage={stage}
                    label={stillLabel(angle)}
                    lifting={curtain === 'lifting'}
                    active={view !== 'plan' && gallery && !freeze}
                  />
                )}
                <canvas
                  ref={freezeCanvas}
                  className={`live-freeze${freeze ? ` is-${freeze}` : ''}`}
                  aria-hidden="true"
                />
                {gallery && view !== 'plan' && !stillLoading && (!livePreview || sceneReady) && (
                  <RenderStatus
                    pending={stagePending}
                    swaps={stage.state.swaps}
                    what={what}
                    progress={progress}
                    config={config}
                    requestKey={`${design}:${angle}:${aspect}:${retryCount}`}
                    newCombination={
                      stage.state.shown?.design !== `${design}|${aspect}` &&
                      !stage.state.pending &&
                      !(progress?.kind === 'stage' && progress.stage === 'receiving')
                    }
                    decoding={stage.state.pending !== null}
                    unavailable={renderUnavailable}
                    onRetry={() => {
                      retryStill()
                      setRetryCount((count) => count + 1)
                    }}
                    onPlan={openPlan}
                  />
                )}
                {livePreview && scenePhase === 'ready' && !freeze && view !== 'plan' && (
                  <span className="live-preview-label">Live preview</span>
                )}
                {mode === 'live' && curtain === 'still' && view !== 'plan' && (
                  <div className="scene-activity" role="status">
                    Preparing the 360° view. Your finished image stays visible.
                  </div>
                )}
                {view !== 'plan' &&
                  !downloading &&
                  (mode === 'live' || (livePreview && !stagePending)) && (
                    <SceneActivity updating={staged.updating} config={config} />
                  )}
                {downloading && !stagePending && (
                  <div className="render-wait">
                    <LoadingExperience
                      config={config}
                      compact
                      title="Made to keep."
                      description="We’re preparing your image for download."
                      label="Preparing your download"
                    />
                  </div>
                )}
                <div className="sr-only" role="status" aria-live="polite">
                  {mode === 'live'
                    ? view === 'interior'
                      ? '360° View. Drag, or focus the view and use the arrow keys, to look around.'
                      : '360° View. Drag, or focus the view and use the arrow keys, to orbit.'
                    : ''}
                </div>
                {view !== 'plan' && (
                  <StageToolbar
                    live={mode === 'live'}
                    interior={view === 'interior'}
                    config={config}
                    onChange={setConfig}
                    onMoreSettings={() => {
                      setStep(3)
                      setMobilePanel(true)
                      requestAnimationFrame(() => document.getElementById('step-3')?.focus())
                    }}
                    onToggleLive={() => (mode === 'live' ? void leaveLive() : enterLive())}
                    dimensions={dimensions}
                    onDimensions={() => setDimensions(!dimensions)}
                    autoRotate={autoRotate}
                    onAutoRotate={() => setAutoRotate(!autoRotate)}
                    onReset={() => setReset((r) => r + 1)}
                    onDownload={download}
                    downloading={downloading}
                    fullscreen={fullscreen}
                    onFullscreen={() => toggleFullscreen(frame.current)}
                  />
                )}
              </StageFrame>
              {view !== 'plan' && (
                <Filmstrip
                  design={design}
                  angle={angle}
                  aspect={aspect}
                  hero={camera}
                  snapshot={stills}
                  stagePending={statusShown}
                  onPick={pickAngle}
                />
              )}
              <ConfiguratorPanelToggle
                open={mobilePanel}
                onToggle={() => setMobilePanel(!mobilePanel)}
              />
              {view === 'plan' && (
                <FloorPlan config={config} unit={unit} onChange={setConfig} notify={notify} />
              )}
            </div>
          </section>
          <div id="configuration" className="panel-wrapper">
            <ConfigPanel
              config={config}
              onChange={setConfig}
              step={step}
              setStep={setStep}
              unit={unit}
              setUnit={setUnit}
              quality={quality}
              setQuality={chooseQuality}
              trace={trace}
              setTrace={setTrace}
              traceSupported={backend === 'webgpu'}
              cloud={cloudUrl() !== null}
              notify={notify}
              onPlan={() => setView('plan')}
              onSignature={signature}
            />
          </div>
        </>
      }
    >
      <ConfiguratorSummary
        monogram={
          <>
            {config.family === 'studio' ? 'S' : 'C'}
            {config.length}
          </>
        }
        title={<>Your {productName(config)}</>}
        detail={
          <>
            {distance(config.length, unit)} × {distance(8, unit)} · {finish.name} ·{' '}
            {config.items.length} equipment items
          </>
        }
        estimate={
          <>
            <button onClick={() => setDialog('estimate')}>
              <span>
                {productFamily(config.family).shortName.toUpperCase()} FAMILY STARTING AT{' '}
                <InfoIcon />
              </span>
              <strong>
                {money(startingPrice)}
                <small>USD</small>
                <ChevronDown size={15} />
              </strong>
            </button>
            <small>Selected build: quote required</small>
          </>
        }
        action={
          <button className="primary brief-cta" onClick={() => setDialog('brief')}>
            <span>
              Create build brief<small>Your vision, in one beautiful PDF.</small>
            </span>
            <ArrowRight size={19} />
          </button>
        }
      />
      <ConfiguratorNotification
        message={toast.message}
        onDismiss={() => setToast({ message: '' })}
        onUndo={
          toast.undoes && toast.undoes === config && canUndo
            ? () => {
                undo()
                setToast({ message: '' })
              }
            : undefined
        }
        inDialog={dialog !== null}
      />
      {BENCH && <BenchPanel />}
      {dialog === 'estimate' && <EstimateDialog config={config} onClose={close} />}
      {dialog === 'share' && <ShareDialog config={config} onClose={close} notify={notify} />}
      {dialog === 'brief' && (
        <BriefDialog config={config} capture={capture} onClose={close} notify={notify} />
      )}
      {dialog === 'library' && (
        <LibraryDialog
          config={config}
          unit={unit}
          onLoad={(saved) => {
            setConfig(saved)
            setCamera(heroOf(saved))
          }}
          onClose={close}
          notify={notify}
        />
      )}
      {dialog === 'help' && (
        <Modal
          title="A clearer starting point."
          subtitle="Explore. Personalize. Bring your vision into focus."
          onClose={close}
        >
          <div className="help-grid">
            <div>
              <span>01</span>
              <strong>Shape your space</strong>
              <p>
                Choose your footprint, finishes, and outdoor additions. Size changes never silently
                reset your selections.
              </p>
            </div>
            <div>
              <span>02</span>
              <strong>Find your ritual</strong>
              <p>
                Start from an interior package. Drag items in the floor plan, use arrow keys to move
                them, R to rotate, or Delete to remove.
              </p>
            </div>
            <div>
              <span>03</span>
              <strong>Keep the possibilities</strong>
              <p>
                Save and compare builds locally. Share a complete configuration or download a PDF
                brief to discuss with your project team.
              </p>
            </div>
          </div>
          <div className="notice">
            <CircleHelp size={18} />
            <p>
              This is a concept design tool, not a purchasing or engineering system. Family starting
              prices are published; configured totals require a quote. Equipment, materials, and
              geometry are illustrative. No sales requests, deposits, or personal data are
              transmitted.
            </p>
          </div>
          <p className="muted small">
            Camera: drag / pinch / scroll, or focus the scene and use arrow keys and +/−. Undo:
            Ctrl/Cmd+Z. Redo: Ctrl/Cmd+Shift+Z. Floor plan: arrow keys move 3 inches; Shift moves 1
            foot.
          </p>
          <button
            className="secondary full"
            onClick={() => {
              const next = structuredClone(DEFAULT_CONFIG)
              setConfig(next)
              setCamera(DEFAULT_CAMERA)
              setView('exterior')
              setAngle(DEFAULT_ANGLE)
              lastAngles.current.exterior = DEFAULT_ANGLE
              setReset((r) => r + 1)
              close()
              notify('Back to the original Studio concept. Saved builds are kept.', next)
            }}
          >
            <RotateCcw size={16} /> Start fresh
          </button>
        </Modal>
      )}
    </ConfiguratorShell>
  )
}
/** The stage's shape: 4:5 on phones, 16:10 elsewhere (styles.css switches at the same width). */
function useAspectClass(): AspectClass {
  const query = useMemo(() => window.matchMedia(TALL_MEDIA), [])
  const tall = useSyncExternalStore(
    (listener) => {
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    () => query.matches,
  )
  return tall ? 'tall' : 'wide'
}

/** What the latest edit changed (describeChange.ts), kept until the next one. */
function useChange(config: Config): Change {
  const [seen, setSeen] = useState<{ config: Config; change: Change }>(() => ({
    config,
    change: describeChange(null, config),
  }))
  if (seen.config !== config) {
    const change = describeChange(seen.config, config)
    setSeen({ config, change })
    return change
  }
  return seen.change
}

/** Whether `on` has held for `ms` (false again the moment it is not). */
function useHeldFor(on: boolean, ms: number) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    setHeld(false)
    if (!on) return
    const timer = setTimeout(() => setHeld(true), ms)
    return () => clearTimeout(timer)
  }, [on, ms])
  return on && held
}

/**
 * The rendering benchmarks `?bench=1` shows (src/render/bench.ts, docs/benchmarks.md): a small
 * table of seconds from page load to each first, how the cloud answered and what its frames cost,
 * and the local tracer's times. Text only, so it is read off a screenshot as easily as the page.
 */
function BenchPanel() {
  const stats = useBench()
  const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`)
  const millis = (ms: number | null) => (ms === null ? '—' : `${Math.round(ms)} ms`)
  const { own, shared } = stats.renderer
  const renderer = own || shared ? ` · own ${own} / shared ${shared}` : ''
  const frames = stats.frames ? ` (${stats.frames} frames, ${stats.cached} cached)` : ''
  const rows: [string, string][] = [
    ['first raster frame', seconds(stats.marks.firstRaster)],
    ['textures settled', seconds(stats.marks.texturesSettled)],
    ['scene captured', seconds(stats.marks.sceneCaptured)],
    ['first request', seconds(stats.marks.firstRequest)],
    ['first thumbnail', seconds(stats.marks.firstThumb)],
    ['first image decoded', seconds(stats.marks.firstStill)],
    ['first still presentation', seconds(stats.marks.firstStillPresented)],
    ['first local trace', seconds(stats.marks.firstLocalTrace)],
    ['cloud', `${stats.cloud}${renderer}`],
    [
      'server frame',
      `render ${millis(stats.renderMs)} · finish ${millis(stats.finishMs)} · round trip ${millis(stats.totalMs)}${frames}`,
    ],
    [
      'local tracer',
      `first image ${seconds(stats.local.firstMs)} · settled ${seconds(stats.local.settledMs)}`,
    ],
    [
      'prefetch',
      `${stats.prefetch.sent} sent · ${stats.prefetch.landed} landed · ${stats.prefetch.hits} clicks found theirs`,
    ],
  ]
  return (
    <table className="bench-panel" aria-label="Rendering benchmarks">
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * What the 3D view is busy with once it has a picture: applying a change that rebuilds the scene,
 * or streaming the photo-scanned materials. Hidden while the start-up screen is showing.
 */
function SceneActivity({ updating, config }: { updating: boolean; config: Config }) {
  const phase = useSyncExternalStore(sceneProgress.subscribe, sceneProgress.get)
  const { requested, loaded } = useSyncExternalStore(textureProgress.subscribe, textureProgress.get)
  if (phase !== 'ready') return null
  if (updating)
    return (
      <div className="scene-activity is-updating" role="status">
        <BuildAnimation config={config} />
        Updating the 3D view…
      </div>
    )
  if (!requested || loaded >= requested) return null
  return (
    <div className="scene-activity" role="status">
      <BuildAnimation config={config} />
      <WorkProgress label="Loading photo-scanned materials" fraction={loaded / requested} />
    </div>
  )
}
function InfoIcon() {
  return <Info size={11} />
}
