import { memo, useEffect, useMemo, useState } from 'react'
import { projectDesignToConfig, type DesignEnvelope } from '../domain/design'
import { resolveCamera } from '../domain/presentation'
import type { Unit } from '../lib/config'
import { skyLook } from '../lib/visuals'
import { useStagedScene } from '../lib/useStagedScene'
import { defaultQuality, type Quality } from '../render/quality'
import { onSafeGraphics } from '../render/safeMode'
import { requestedTrace } from '../render/traceStatus'
import { resolveNativeCamera } from '../render/nativeCamera'
import { SceneSurface } from '../components/SceneSurface'
import { ProgressiveRenderer, type ViewerStatus } from '../viewer/ProgressiveRenderer'

/**
 * This view has no frame-rate governor, so it starts a tier below the main page's Ultra unless
 * `?quality=` asks for it.
 */
function liveQuality(): Quality {
  const quality = defaultQuality()
  return quality === 'ultra' && !new URLSearchParams(window.location.search).has('quality')
    ? 'high'
    : quality
}

export default memo(function LiveDesignScene({
  design,
  active,
  unit,
  dimensions,
  autoRotate,
  reset,
  onReady,
  onStatus,
  onUnavailable,
}: {
  design: DesignEnvelope
  active: boolean
  unit: Unit
  dimensions: boolean
  autoRotate: boolean
  reset: number
  onReady: () => void
  onStatus: (status: ViewerStatus) => void
  onUnavailable: () => void
}) {
  const config = useMemo(() => projectDesignToConfig(design), [design])
  const [quality, setQuality] = useState(liveQuality)
  useEffect(() => onSafeGraphics(() => setQuality(liveQuality())), [])
  // Path tracing here can stall a laptop's GPU until the browser kills it, so it is asked for by
  // `?trace=1`, never started by opening the view.
  const [trace] = useState(() => requestedTrace() === true)
  const staged = useStagedScene(config, quality)
  const camera = resolveCamera(design.presentation.cameraRef)
  const pose = useMemo(() => resolveNativeCamera(design), [design])
  const look = useMemo(
    () => skyLook(staged.config.environment, staged.config.time),
    [staged.config.environment, staged.config.time],
  )
  return (
    <>
      <SceneSurface
        active={active}
        config={staged.config}
        quality={staged.quality}
        view={camera.group}
        angle={camera.previewAngle}
        pose={pose}
        mode="live"
        unit={unit}
        dimensions={dimensions}
        autoRotate={active && autoRotate}
        reset={reset}
        onFallback={onUnavailable}
        effects={
          <ProgressiveRenderer
            active={active}
            revision={JSON.stringify([staged.config, dimensions, unit])}
            look={look}
            quality={staged.quality}
            trace={trace}
            place={camera.group}
            onReady={onReady}
            onStatus={onStatus}
          />
        }
      />
      {staged.updating && (
        <div className="scene-activity" role="status">
          Updating the 3D view…
        </div>
      )}
    </>
  )
})
