'use client'

import { useEffect, useRef, useState } from 'react'
import { RoseWebGLEngine } from '@/lib/rose-webgl'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function RoseCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hintRef = useRef<HTMLParagraphElement>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statsLabel, setStatsLabel] = useState<string>('')
  const [bloomUi, setBloomUi] = useState<number>(35)
  const [autoBloom, setAutoBloom] = useState<boolean>(true)

  const targetBloomRef = useRef<number>(0.35)
  const autoBloomRef = useRef<boolean>(true)
  const resetViewRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const computedFont =
      getComputedStyle(document.body).fontFamily ||
      '"Noto Sans", system-ui, sans-serif'

    let engine: RoseWebGLEngine
    try {
      engine = new RoseWebGLEngine(canvas, computedFont)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initialize WebGL2.')
      return
    }

    setStatsLabel(
      `${engine.stats.phraseCount.toLocaleString()} phrases · ${engine.stats.languageCount} languages`,
    )

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let prefersReducedMotion = reducedMotionQuery.matches
    const onMotionChange = (event: MediaQueryListEvent) => {
      prefersReducedMotion = event.matches
    }
    reducedMotionQuery.addEventListener('change', onMotionChange)

    let width = 1
    let height = 1
    let dpr = 1

    // Camera & animation state
    let currentBloom = 0.35
    let currentZoom = 1.0
    let targetZoom = 1.0
    let currentPanX = 0
    let currentPanY = 0
    let targetPanX = 0
    let targetPanY = 0

    // Base orbit (dragged 360°) + hover parallax offset
    let baseYaw = 0
    let basePitch = 0.14
    let hoverYaw = 0
    let hoverPitch = 0
    let currentYaw = 0
    let currentPitch = 0.14

    let hasInteracted = false
    let dragMode: 'none' | 'orbit' | 'pan' = 'none'
    let lastDragX = 0
    let lastDragY = 0
    let activeTouchDist: number | null = null
    let lastTouchCenterX = 0
    let lastTouchCenterY = 0
    let rafId = 0
    let lastTime = 0
    let elapsed = 0

    const hideHint = () => {
        if (!hasInteracted) {
          hasInteracted = true
          hintRef.current?.classList.add('rose-hint-hidden')
        }
      }

      const clampPan = () => {
        const maxPan = Math.max(0.25, (targetZoom - 0.65) * 0.85)
        targetPanX = clamp(targetPanX, -maxPan, maxPan)
        targetPanY = clamp(targetPanY, -maxPan, maxPan)
      }

      resetViewRef.current = () => {
        targetZoom = 1.0
        targetPanX = 0
        targetPanY = 0
        baseYaw = 0
        basePitch = 0.14
        hoverYaw = 0
        hoverPitch = 0
      }

      const resize = () => {
        width = Math.max(1, window.innerWidth)
        height = Math.max(1, window.innerHeight)
        dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.style.width = `${width}px`
        canvas.style.height = `${height}px`
        engine.resize(width, height, dpr)
      }

      const onPointerMove = (event: PointerEvent) => {
          if (dragMode !== 'none') {
            const dx = event.clientX - lastDragX
            const dy = event.clientY - lastDragY
            lastDragX = event.clientX
            lastDragY = event.clientY

              if (dragMode === 'pan') {
                targetPanX += (dx / width) * (2.0 / Math.max(0.5, targetZoom))
                targetPanY -= (dy / height) * (2.0 / Math.max(0.5, targetZoom))
                clampPan()
              } else {
                // Full 360° free orbit from any angle (side, top-down into open petals, or underside)
                baseYaw += dx * (Math.PI * 2 / Math.max(360, width * 0.85))
                basePitch = clamp(basePitch + dy * (Math.PI / Math.max(360, height * 0.85)), -0.95, 1.38)
              }
              return
            }

            if (event.pointerType === 'mouse') {
              // Effortless cursor-look: sweep cursor across screen to view from left, right, above, or below
              const nx = clamp(event.clientX / width, 0, 1) * 2 - 1
              const ny = clamp(event.clientY / height, 0, 1) * 2 - 1
              hoverYaw = nx * 1.15
              hoverPitch = ny * 0.72
            }
          }

          const onPointerDown = (event: PointerEvent) => {
            hideHint()
            lastDragX = event.clientX
            lastDragY = event.clientY
            // Right-click or Shift+drag pans when zoomed; primary drag / touch always orbits 360°
            if (event.button === 2 || event.shiftKey) {
              dragMode = 'pan'
            } else {
              dragMode = 'orbit'
            }
            canvas.setPointerCapture?.(event.pointerId)
          }

          const onPointerUp = (event: PointerEvent) => {
            dragMode = 'none'
            if (canvas.hasPointerCapture?.(event.pointerId)) {
              canvas.releasePointerCapture(event.pointerId)
            }
          }

          const onContextMenu = (event: MouseEvent) => {
            event.preventDefault()
          }

          const onWheel = (event: WheelEvent) => {
            event.preventDefault()
            hideHint()
            const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18
            const nextZoom = clamp(targetZoom * factor, 0.75, 8.5)
            const ndcX = (event.clientX / width) * 2 - 1
            const ndcY = 1 - (event.clientY / height) * 2
            const invDelta = 1 / nextZoom - 1 / targetZoom
            targetPanX += ndcX * invDelta
            targetPanY += ndcY * invDelta
            targetZoom = nextZoom
            clampPan()
          }

          const onDoubleClick = () => {
            resetViewRef.current?.()
          }

          const onTouchStart = (event: TouchEvent) => {
            if (event.touches.length === 2) {
              const dx = event.touches[0].clientX - event.touches[1].clientX
              const dy = event.touches[0].clientY - event.touches[1].clientY
              activeTouchDist = Math.hypot(dx, dy)
              lastTouchCenterX = (event.touches[0].clientX + event.touches[1].clientX) * 0.5
              lastTouchCenterY = (event.touches[0].clientY + event.touches[1].clientY) * 0.5
              dragMode = 'none'
            }
          }

          const onTouchMove = (event: TouchEvent) => {
            if (event.touches.length === 2 && activeTouchDist !== null) {
              event.preventDefault()
              hideHint()
              const dx = event.touches[0].clientX - event.touches[1].clientX
              const dy = event.touches[0].clientY - event.touches[1].clientY
              const nextDist = Math.hypot(dx, dy)
              const scaleChange = nextDist / Math.max(10, activeTouchDist)
              activeTouchDist = nextDist
              targetZoom = clamp(targetZoom * scaleChange, 0.75, 8.5)

              const cx = (event.touches[0].clientX + event.touches[1].clientX) * 0.5
              const cy = (event.touches[0].clientY + event.touches[1].clientY) * 0.5
              targetPanX += ((cx - lastTouchCenterX) / width) * (2.0 / Math.max(0.5, targetZoom))
              targetPanY -= ((cy - lastTouchCenterY) / height) * (2.0 / Math.max(0.5, targetZoom))
              lastTouchCenterX = cx
              lastTouchCenterY = cy
              clampPan()
            }
          }

          const onTouchEnd = () => {
            activeTouchDist = null
          }

          const renderLoop = (now: number) => {
            rafId = requestAnimationFrame(renderLoop)
            const dt = lastTime === 0 ? 1 / 60 : Math.min((now - lastTime) / 1000, 0.05)
            lastTime = now

            if (!prefersReducedMotion) {
              elapsed += dt
                if (autoBloomRef.current) {
                  // Graceful continuous bud <-> full bloom breathing cycle
                  const autoVal = 0.50 - 0.42 * Math.cos(elapsed * 0.52)
                  targetBloomRef.current = autoVal
                  setBloomUi(Math.round(autoVal * 100))
                }
              }

              const ease = prefersReducedMotion ? 1 : 1 - Math.exp(-5.5 * dt)
              const camEase = prefersReducedMotion ? 1 : 1 - Math.exp(-8.5 * dt)

              currentBloom = lerp(currentBloom, targetBloomRef.current, ease)
              currentZoom = lerp(currentZoom, targetZoom, camEase)
              currentPanX = lerp(currentPanX, targetPanX, camEase)
              currentPanY = lerp(currentPanY, targetPanY, camEase)

              const desiredYaw = baseYaw + hoverYaw + (!hasInteracted && !prefersReducedMotion ? Math.sin(elapsed * 0.32) * 0.22 : 0)
              const desiredPitch = clamp(basePitch + hoverPitch, -1.05, 1.42)
              currentYaw = lerp(currentYaw, desiredYaw, camEase)
              currentPitch = lerp(currentPitch, desiredPitch, camEase)

              engine.render(
                {
                  bloom: clamp(currentBloom, 0, 1),
                  zoom: currentZoom,
                  panX: currentPanX,
                  panY: currentPanY,
                  yawOffset: currentYaw,
                  pitchOffset: currentPitch,
                  time: elapsed,
                },
                width,
                height,
                dpr,
              )
            }

            resize()
            window.addEventListener('resize', resize)
            canvas.addEventListener('pointermove', onPointerMove)
            canvas.addEventListener('pointerdown', onPointerDown)
            canvas.addEventListener('pointerup', onPointerUp)
            canvas.addEventListener('pointercancel', onPointerUp)
            canvas.addEventListener('contextmenu', onContextMenu)
            canvas.addEventListener('wheel', onWheel, { passive: false })
            canvas.addEventListener('dblclick', onDoubleClick)
            canvas.addEventListener('touchstart', onTouchStart, { passive: true })
            canvas.addEventListener('touchmove', onTouchMove, { passive: false })
            canvas.addEventListener('touchend', onTouchEnd)
            rafId = requestAnimationFrame(renderLoop)

            return () => {
              cancelAnimationFrame(rafId)
              window.removeEventListener('resize', resize)
              canvas.removeEventListener('pointermove', onPointerMove)
              canvas.removeEventListener('pointerdown', onPointerDown)
              canvas.removeEventListener('pointerup', onPointerUp)
              canvas.removeEventListener('pointercancel', onPointerUp)
              canvas.removeEventListener('contextmenu', onContextMenu)
              canvas.removeEventListener('wheel', onWheel)
              canvas.removeEventListener('dblclick', onDoubleClick)
              canvas.removeEventListener('touchstart', onTouchStart)
              canvas.removeEventListener('touchmove', onTouchMove)
              canvas.removeEventListener('touchend', onTouchEnd)
              reducedMotionQuery.removeEventListener('change', onMotionChange)
              engine.dispose()
            }
          }, [])

  const handleSliderChange = (value: number) => {
    autoBloomRef.current = false
    setAutoBloom(false)
    setBloomUi(value)
    targetBloomRef.current = value / 100
    hintRef.current?.classList.add('rose-hint-hidden')
  }

  const toggleAutoBloom = () => {
    const next = !autoBloomRef.current
    autoBloomRef.current = next
    setAutoBloom(next)
    hintRef.current?.classList.add('rose-hint-hidden')
  }

  const toggleQuickBloom = () => {
    autoBloomRef.current = false
    setAutoBloom(false)
    const nextVal = bloomUi >= 55 ? 8 : 96
    setBloomUi(nextVal)
    targetBloomRef.current = nextVal / 100
    hintRef.current?.classList.add('rose-hint-hidden')
  }

  return (
    <main
      className="rose-scene"
      aria-label="Interactive 3D rose composed of I love you in 117 languages"
    >
      <canvas ref={canvasRef} className="rose-canvas" aria-hidden="true" />
      {errorMsg && (
        <p className="rose-hint" role="alert">
          {errorMsg}
        </p>
      )}
      {!errorMsg && statsLabel && <p className="rose-meta">{statsLabel}</p>}

      {!errorMsg && (
        <div className="rose-controls" role="region" aria-label="Rose bloom and view controls">
          <button
            type="button"
            className="rose-pill-btn"
            onClick={toggleQuickBloom}
            title="Toggle between closed bud and full bloom"
          >
            {bloomUi >= 55 ? 'Close' : 'Open'}
          </button>

          <label className="rose-slider-wrap">
            <span className="sr-only">Bloom openness</span>
            <input
              type="range"
              min={0}
              max={100}
              value={bloomUi}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              className="rose-slider"
            />
          </label>

          <button
            type="button"
            className={`rose-pill-btn ${autoBloom ? 'rose-pill-active' : ''}`}
            onClick={toggleAutoBloom}
            title="Toggle gentle breathing bloom"
          >
            Auto
          </button>

          <button
            type="button"
            className="rose-pill-btn"
            onClick={() => resetViewRef.current?.()}
            title="Reset camera angle and zoom"
          >
            Reset
          </button>
        </div>
      )}

      <p ref={hintRef} className="rose-hint">
        Move or drag to orbit 360° · Scroll or pinch to zoom · Right-drag to pan
      </p>
    </main>
  )
}
