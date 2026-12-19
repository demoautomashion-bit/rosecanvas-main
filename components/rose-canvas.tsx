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

    // Animation & camera states
    let currentBloom = 0.22
    let targetBloom = 0.26
    let currentZoom = 1.0
    let targetZoom = 1.0
    let currentPanX = 0
    let currentPanY = 0
    let targetPanX = 0
    let targetPanY = 0
    let currentYaw = 0
    let targetYaw = 0
    let currentPitch = 0.08
    let targetPitch = 0.08

    let pointerActive = false
    let isDragging = false
    let lastDragX = 0
    let lastDragY = 0
    let activeTouchDist: number | null = null
    let rafId = 0
    let lastTime = 0
    let elapsed = 0

    const hideHint = () => {
      if (!pointerActive) {
        pointerActive = true
        hintRef.current?.classList.add('rose-hint-hidden')
      }
    }

    const clampPan = () => {
      const maxPan = Math.max(0, (targetZoom - 0.85) * 0.72)
      targetPanX = clamp(targetPanX, -maxPan, maxPan)
      targetPanY = clamp(targetPanY, -maxPan, maxPan)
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
      if (isDragging) {
        const dx = event.clientX - lastDragX
        const dy = event.clientY - lastDragY
        lastDragX = event.clientX
        lastDragY = event.clientY

        if (targetZoom > 1.12) {
          // Smooth pan across zoomed rose to inspect readable phrases
          targetPanX += (dx / width) * (2.0 / Math.max(0.5, targetZoom))
          targetPanY -= (dy / height) * (2.0 / Math.max(0.5, targetZoom))
          clampPan()
        } else {
          // Subtle 3D tilt when dragging unzoomed
          targetYaw = clamp(targetYaw + dx * 0.006, -0.85, 0.85)
          targetPitch = clamp(targetPitch + dy * 0.004, -0.15, 0.55)
        }
        return
      }

      if (event.pointerType === 'mouse') {
        hideHint()
        const nx = clamp(event.clientX / width, 0, 1)
        const ny = clamp(event.clientY / height, 0, 1)
        targetBloom = nx
        // Gentle subtle 3D parallax tilt following mouse
        targetYaw = (nx - 0.5) * 0.24
        targetPitch = lerp(0.06, 0.26, nx) + (ny - 0.5) * 0.14
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      hideHint()
      isDragging = true
      lastDragX = event.clientX
      lastDragY = event.clientY
      canvas.setPointerCapture?.(event.pointerId)
      if (event.pointerType === 'touch' && targetZoom <= 1.12) {
        targetBloom = clamp(event.clientX / width, 0.02, 1)
      }
    }

    const onPointerUp = (event: PointerEvent) => {
      isDragging = false
      if (canvas.hasPointerCapture?.(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      hideHint()
      const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18
      const nextZoom = clamp(targetZoom * factor, 0.78, 8.5)
      // Zoom smoothly toward cursor position: ndc = (view + pan) * zoom
      const ndcX = (event.clientX / width) * 2 - 1
      const ndcY = 1 - (event.clientY / height) * 2
      const invDelta = 1 / nextZoom - 1 / targetZoom
      targetPanX += ndcX * invDelta
      targetPanY += ndcY * invDelta
      targetZoom = nextZoom
      clampPan()
    }

    const onDoubleClick = () => {
      targetZoom = 1.0
      targetPanX = 0
      targetPanY = 0
      targetYaw = 0
      targetPitch = 0.08
    }

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        const dx = event.touches[0].clientX - event.touches[1].clientX
        const dy = event.touches[0].clientY - event.touches[1].clientY
        activeTouchDist = Math.hypot(dx, dy)
        isDragging = false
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
        targetZoom = clamp(targetZoom * scaleChange, 0.78, 8.5)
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
        if (!pointerActive) {
          // Serene upright rosebud breathing gently until user slides/zooms
          targetBloom = 0.24 + Math.sin(elapsed * 0.42) * 0.14
          targetYaw = Math.sin(elapsed * 0.28) * 0.14
          targetPitch = 0.08 + Math.sin(elapsed * 0.35) * 0.03
        }
      }

      const ease = prefersReducedMotion ? 1 : 1 - Math.exp(-5.0 * dt)
      const camEase = prefersReducedMotion ? 1 : 1 - Math.exp(-8.5 * dt)

      currentBloom = lerp(currentBloom, targetBloom, ease)
      currentZoom = lerp(currentZoom, targetZoom, camEase)
      currentPanX = lerp(currentPanX, targetPanX, camEase)
      currentPanY = lerp(currentPanY, targetPanY, camEase)
      currentYaw = lerp(currentYaw, targetYaw, ease)
      currentPitch = lerp(currentPitch, targetPitch, ease)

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
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDoubleClick)
      canvas.removeEventListener('touchstart', onTouchStart)
      canvas.removeEventListener('touchmove', onTouchMove)
      canvas.removeEventListener('touchend', onTouchEnd)
      reducedMotionQuery.removeEventListener('change', onMotionChange)
      engine.dispose()
    }
  }, [])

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
      <p ref={hintRef} className="rose-hint">
        Move to bloom · Scroll or pinch to zoom · Drag to pan · Double-click to reset
      </p>
    </main>
  )
}
