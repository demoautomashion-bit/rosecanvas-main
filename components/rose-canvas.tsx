'use client'

import { useEffect, useRef } from 'react'
import {
  MEASURE_FONT_SIZE,
  type MeasuredRosePhrase,
  type PhraseCatalog,
  measurePhraseCatalog,
} from '@/lib/rose-phrases'

/** Toggle to false for pure glowing typography without subtle dark backing fills. */
const ENABLE_BACKING_FILLS = true

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

const MAX_SAMPLES = 96
const MAX_PARTICLES = 72
const GLOW_SCALE = 0.34
const PARTICLE_SPRITE_SIZE = 32

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  kind: 0 | 1 | 2 // 0 = rose, 1 = gold, 2 = emerald
}

interface CurveBuffer {
  count: number
  xs: Float32Array
  ys: Float32Array
  angles: Float32Array
  cumLen: Float32Array
  totalLen: number
}

interface PetalSpec {
  whorl: number
  /** Azimuth around the rose cup in radians (0 = right, +PI/2 = front/bottom, -PI/2 = back/top) */
  angle: number
  /** Local petal dimensions relative to scale */
  width: number
  length: number
  /** Radial base attachment radius relative to scale */
  baseRadius: number
  /** Vertical offset relative to rose center */
  baseYOffset: number
  /** Outward tilt at closed bud vs full bloom */
  closedTilt: number
  openTilt: number
  /** Slight lip roll & asymmetry for organic feel */
  notch: number
  skew: number
  /** Layer shading colors */
  fillTop: string
  fillBottom: string
  rimColor: string
  midColor: string
  innerColor: string
  edgeStroke: string
  /** Bloom activation range so outer whorls unfold after inner movement */
  bloomStart: number
  bloomEnd: number
  /** Phrase offset seed for stable language distribution */
  seed: number
}

interface LeafSpec {
  stemT: number
  side: -1 | 1
  petioleLen: number
  angle: number
  mainLen: number
  mainWidth: number
  sideLen: number
  sideWidth: number
  phase: number
  seed: number
}

interface LeafletDraw {
  ax: number
  ay: number
  angle: number
  len: number
  width: number
  curveBend: number
  seed: number
  includeInnerText: boolean
}

function createCurveBuffer(maxSamples = MAX_SAMPLES): CurveBuffer {
  return {
    count: 0,
    xs: new Float32Array(maxSamples + 1),
    ys: new Float32Array(maxSamples + 1),
    angles: new Float32Array(maxSamples + 1),
    cumLen: new Float32Array(maxSamples + 1),
    totalLen: 0,
  }
}

function finalizeCurveBuffer(buf: CurveBuffer): void {
  const n = buf.count
  if (n <= 0) {
    buf.totalLen = 0
    return
  }
  buf.cumLen[0] = 0
  let total = 0
  for (let i = 1; i < n; i++) {
    const dx = buf.xs[i] - buf.xs[i - 1]
    const dy = buf.ys[i] - buf.ys[i - 1]
    total += Math.hypot(dx, dy)
    buf.cumLen[i] = total
    buf.angles[i] = Math.atan2(dy, dx)
  }
  if (n >= 2) {
    buf.angles[0] = buf.angles[1]
    // Light tangent smoothing to keep glyph rotation silky on discrete samples
    for (let i = 1; i < n - 1; i++) {
      const a0 = buf.angles[i - 1]
      const a1 = buf.angles[i + 1]
      const diff = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))
      buf.angles[i] = a0 + diff * 0.5
    }
  }
  buf.totalLen = total
}

function sampleBufferAt(
  buf: CurveBuffer,
  dist: number,
  out: { x: number; y: number; angle: number },
): void {
  const n = buf.count
  if (n === 0) return
  if (dist <= 0 || n === 1) {
    out.x = buf.xs[0]
    out.y = buf.ys[0]
    out.angle = buf.angles[0]
    return
  }
  if (dist >= buf.totalLen) {
    out.x = buf.xs[n - 1]
    out.y = buf.ys[n - 1]
    out.angle = buf.angles[n - 1]
    return
  }

  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (buf.cumLen[mid] <= dist) lo = mid
    else hi = mid
  }
  const segLen = buf.cumLen[hi] - buf.cumLen[lo]
  const t = segLen > 1e-5 ? (dist - buf.cumLen[lo]) / segLen : 0
  out.x = buf.xs[lo] + (buf.xs[hi] - buf.xs[lo]) * t
  out.y = buf.ys[lo] + (buf.ys[hi] - buf.ys[lo]) * t
  const a0 = buf.angles[lo]
  const a1 = buf.angles[hi]
  out.angle = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * t
}

function buildPetalSpecs(): PetalSpec[] {
  const whorls = [
    // Whorl 0: tight inner cupped petals hugging the spiral heart
    {
      count: 5,
      baseRadius: 0.10,
      baseYOffset: -0.04,
      width: 0.27,
      length: 0.32,
      closedTilt: 0.22,
      openTilt: 0.45,
      angleOffset: 0.15,
      notch: 0.04,
      fillTop: 'rgba(136, 19, 55, 0.72)',
      fillBottom: 'rgba(46, 5, 19, 0.90)',
      rimColor: '#fb7185',
      midColor: '#e11d48',
      innerColor: '#9f1239',
      edgeStroke: 'rgba(253, 164, 175, 0.42)',
      bloomStart: 0.0,
      bloomEnd: 0.72,
    },
    // Whorl 1: inner-mid goblet petals
    {
      count: 6,
      baseRadius: 0.16,
      baseYOffset: 0.0,
      width: 0.35,
      length: 0.43,
      closedTilt: 0.30,
      openTilt: 0.65,
      angleOffset: 0.78,
      notch: 0.06,
      fillTop: 'rgba(159, 18, 57, 0.68)',
      fillBottom: 'rgba(49, 4, 21, 0.90)',
      rimColor: '#fc8fa2',
      midColor: '#ed2348',
      innerColor: '#a8133a',
      edgeStroke: 'rgba(254, 205, 211, 0.38)',
      bloomStart: 0.05,
      bloomEnd: 0.85,
    },
    // Whorl 2: mid plush rose petals
    {
      count: 7,
      baseRadius: 0.22,
      baseYOffset: 0.04,
      width: 0.44,
      length: 0.54,
      closedTilt: 0.40,
      openTilt: 0.86,
      angleOffset: 0.42,
      notch: 0.08,
      fillTop: 'rgba(182, 22, 60, 0.62)',
      fillBottom: 'rgba(45, 5, 18, 0.88)',
      rimColor: '#fda4af',
      midColor: '#f43f5e',
      innerColor: '#b91c3c',
      edgeStroke: 'rgba(255, 214, 220, 0.36)',
      bloomStart: 0.12,
      bloomEnd: 0.95,
    },
    // Whorl 3: outer lush petals
    {
      count: 7,
      baseRadius: 0.28,
      baseYOffset: 0.09,
      width: 0.52,
      length: 0.64,
      closedTilt: 0.50,
      openTilt: 1.06,
      angleOffset: 1.08,
      notch: 0.09,
      fillTop: 'rgba(190, 24, 62, 0.54)',
      fillBottom: 'rgba(38, 4, 15, 0.86)',
      rimColor: '#fecdd3',
      midColor: '#fb5d7b',
      innerColor: '#be123c',
      edgeStroke: 'rgba(255, 228, 232, 0.32)',
      bloomStart: 0.2,
      bloomEnd: 1.0,
    },
    // Whorl 4: broad outer guard petals
    {
      count: 8,
      baseRadius: 0.33,
      baseYOffset: 0.14,
      width: 0.58,
      length: 0.72,
      closedTilt: 0.60,
      openTilt: 1.24,
      angleOffset: 0.22,
      notch: 0.10,
      fillTop: 'rgba(159, 18, 57, 0.44)',
      fillBottom: 'rgba(32, 4, 12, 0.84)',
      rimColor: '#fda4af',
      midColor: '#ef3356',
      innerColor: '#9f1239',
      edgeStroke: 'rgba(254, 205, 211, 0.26)',
      bloomStart: 0.28,
      bloomEnd: 1.0,
    },
  ]

  const specs: PetalSpec[] = []
  let seed = 0
  for (let wi = 0; wi < whorls.length; wi++) {
    const w = whorls[wi]
    for (let i = 0; i < w.count; i++) {
      const jitter = Math.sin(i * 4.3 + wi * 2.1) * 0.07
      specs.push({
        whorl: wi,
        angle: (i / w.count) * Math.PI * 2 + w.angleOffset + jitter,
        width: w.width * (0.94 + Math.cos(i * 3.1 + wi) * 0.07),
        length: w.length * (0.95 + Math.sin(i * 2.7 + wi * 1.5) * 0.06),
        baseRadius: w.baseRadius,
        baseYOffset: w.baseYOffset,
        closedTilt: w.closedTilt,
        openTilt: w.openTilt,
        notch: w.notch + Math.sin(i * 5.2 + wi) * 0.02,
        skew: Math.sin(i * 2.3 + wi * 1.7) * 0.08,
        fillTop: w.fillTop,
        fillBottom: w.fillBottom,
        rimColor: w.rimColor,
        midColor: w.midColor,
        innerColor: w.innerColor,
        edgeStroke: w.edgeStroke,
        bloomStart: w.bloomStart,
        bloomEnd: w.bloomEnd,
        seed: seed++ * 7,
      })
    }
  }
  return specs
}

const PETAL_SPECS = buildPetalSpecs()

const LEAF_SPECS: readonly LeafSpec[] = [
  {
    stemT: 0.28,
    side: -1,
    petioleLen: 0.24,
    angle: Math.PI + 0.30,
    mainLen: 0.62,
    mainWidth: 0.26,
    sideLen: 0.38,
    sideWidth: 0.17,
    phase: 0.6,
    seed: 11,
  },
  {
    stemT: 0.54,
    side: 1,
    petioleLen: 0.26,
    angle: -0.26,
    mainLen: 0.58,
    mainWidth: 0.25,
    sideLen: 0.35,
    sideWidth: 0.16,
    phase: 1.9,
    seed: 29,
  },
  {
    stemT: 0.75,
    side: -1,
    petioleLen: 0.20,
    angle: Math.PI + 0.18,
    mainLen: 0.48,
    mainWidth: 0.21,
    sideLen: 0.29,
    sideWidth: 0.14,
    phase: 3.2,
    seed: 47,
  },
]

const THORN_SPECS = [
  { t: 0.21, side: 1 as const, size: 0.062 },
  { t: 0.47, side: -1 as const, size: 0.056 },
  { t: 0.70, side: 1 as const, size: 0.050 },
]

function createParticleSprite(hue: number, lightness: number): HTMLCanvasElement {
  const sprite = document.createElement('canvas')
  sprite.width = PARTICLE_SPRITE_SIZE
  sprite.height = PARTICLE_SPRITE_SIZE
  const ctx = sprite.getContext('2d')
  if (ctx) {
    const c = PARTICLE_SPRITE_SIZE / 2
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c)
    grad.addColorStop(0, `hsla(${hue}, 95%, ${Math.min(95, lightness + 22)}%, 1)`)
    grad.addColorStop(0.28, `hsla(${hue}, 92%, ${lightness}%, 0.75)`)
    grad.addColorStop(1, `hsla(${hue}, 90%, ${lightness}%, 0)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, PARTICLE_SPRITE_SIZE, PARTICLE_SPRITE_SIZE)
  }
  return sprite
}

export function RoseCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hintRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const sceneCanvas = document.createElement('canvas')
    const sceneCtx = sceneCanvas.getContext('2d')
    const glowCanvas = document.createElement('canvas')
    const glowCtx = glowCanvas.getContext('2d')
    const bgCanvas = document.createElement('canvas')
    const bgCtx = bgCanvas.getContext('2d')
    if (!sceneCtx || !glowCtx || !bgCtx) return

    const supportsFilter = typeof glowCtx.filter === 'string'

    // Read resolved CSS font stack so canvas font caching matches loaded Noto Sans
    const computedFontFamily =
      getComputedStyle(document.body).fontFamily ||
      '"Noto Sans", "Noto Sans Arabic", "Noto Sans Devanagari", system-ui, sans-serif'
    const canvasFontFamily = `${computedFontFamily}, "Noto Sans Arabic", "Noto Sans Devanagari", "Noto Sans CJK SC", sans-serif`

    let catalog: PhraseCatalog = measurePhraseCatalog(sceneCtx, canvasFontFamily)
    let disposed = false

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!disposed) {
          catalog = measurePhraseCatalog(sceneCtx, canvasFontFamily)
        }
      })
    }

    const particleSprites = [
      createParticleSprite(348, 66), // rose
      createParticleSprite(42, 74), // warm gold
      createParticleSprite(142, 62), // emerald
    ]

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let prefersReducedMotion = reducedMotionQuery.matches
    const onMotionChange = (event: MediaQueryListEvent) => {
      prefersReducedMotion = event.matches
    }
    reducedMotionQuery.addEventListener('change', onMotionChange)

    let width = 0
    let height = 0
    let dpr = 1
    let currentBloom = 0.42
    let targetBloom = 0.48
    let pointerActive = false
    let rafId = 0
    let lastTime = 0
    let elapsed = 0
    let currentFontKey = ''
    let particleCount = 0
    let spawnAccumulator = 0

    const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 1,
      kind: 0,
    }))

    // Reusable scratch buffers & objects (zero per-frame heap allocations)
    const curveBuf = createCurveBuffer(MAX_SAMPLES)
    const auxBuf = createCurveBuffer(MAX_SAMPLES)
    const sampleOut = { x: 0, y: 0, angle: 0 }
    const ptOut = { x: 0, y: 0 }
    const sortedPetals: Array<{ spec: PetalSpec; depth: number; whorlBloom: number }> =
      PETAL_SPECS.map((spec) => ({ spec, depth: 0, whorlBloom: 0 }))

    // Reusable petal outline coordinates for backing fill & contours
    const outlineXs = new Float32Array(64)
    const outlineYs = new Float32Array(64)

    const setFont = (sizePx: number) => {
      const rounded = Math.max(4.5, Math.round(sizePx * 2) / 2)
      const key = `${rounded}`
      if (key !== currentFontKey) {
        currentFontKey = key
        sceneCtx.font = `600 ${rounded}px ${canvasFontFamily}`
      }
      return rounded
    }

    const rebuildBackdrop = () => {
      bgCanvas.width = Math.max(1, width)
      bgCanvas.height = Math.max(1, height)
      bgCtx.fillStyle = '#000000'
      bgCtx.fillRect(0, 0, width, height)

      const isPortrait = width < height
      const cx = width * 0.5
      const scale = Math.min(width * (isPortrait ? 0.34 : 0.20), height * 0.215)
      const cy = height * (isPortrait ? 0.31 : 0.32)

      const roseHalo = bgCtx.createRadialGradient(
        cx,
        cy,
        scale * 0.1,
        cx,
        cy,
        scale * 2.4,
      )
      roseHalo.addColorStop(0, 'rgba(136, 14, 48, 0.26)')
      roseHalo.addColorStop(0.42, 'rgba(72, 6, 26, 0.12)')
      roseHalo.addColorStop(1, 'rgba(0, 0, 0, 0)')
      bgCtx.fillStyle = roseHalo
      bgCtx.fillRect(0, 0, width, height)

      const stemHalo = bgCtx.createRadialGradient(
        cx,
        cy + scale * 1.35,
        scale * 0.1,
        cx,
        cy + scale * 1.35,
        scale * 1.45,
      )
      stemHalo.addColorStop(0, 'rgba(16, 110, 58, 0.11)')
      stemHalo.addColorStop(1, 'rgba(0, 0, 0, 0)')
      bgCtx.fillStyle = stemHalo
      bgCtx.fillRect(0, 0, width, height)
    }

    const resize = () => {
      width = Math.max(1, window.innerWidth)
      height = Math.max(1, window.innerHeight)
      dpr = Math.min(window.devicePixelRatio || 1, width * height > 1_600_000 ? 1.5 : 2)

      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`

      sceneCanvas.width = canvas.width
      sceneCanvas.height = canvas.height

      glowCanvas.width = Math.max(1, Math.round(width * GLOW_SCALE))
      glowCanvas.height = Math.max(1, Math.round(height * GLOW_SCALE))

      currentFontKey = ''
      sceneCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      sceneCtx.textAlign = 'center'
      sceneCtx.textBaseline = 'middle'

      rebuildBackdrop()
    }

    const setTarget = (clientX: number) => {
      if (!pointerActive) {
        pointerActive = true
        hintRef.current?.classList.add('rose-hint-hidden')
      }
      targetBloom = clamp(clientX / Math.max(1, width), 0.04, 1)
    }

    const onPointerMove = (event: PointerEvent) => setTarget(event.clientX)
    const onPointerDown = (event: PointerEvent) => setTarget(event.clientX)

    /**
     * Draw multilingual text smoothly along a finalized CurveBuffer.
     * - Wrappable scripts (Latin, Cyrillic, Greek, Hangul, Kana, CJK) wrap grapheme-by-grapheme.
     * - Connected/RTL scripts (Arabic, Hebrew, Indic, SE Asian) stay intact so ligatures never break.
     */
    const drawTextAlongBuffer = (
      buf: CurveBuffer,
      pool: MeasuredRosePhrase[],
      seedOffset: number,
      fontSize: number,
      color: string,
      alpha: number,
      gapMultiplier = 1.15,
      allowUprightFlip = false,
      startPadding = 4,
      endPadding = 4,
      maxShapedWidthRatio = 0.42,
    ) => {
      if (buf.totalLen < startPadding + endPadding + fontSize * 1.2) return
      const actualSize = setFont(fontSize)
      const widthScale = actualSize / MEASURE_FONT_SIZE
      const gap = actualSize * gapMultiplier

      sceneCtx.fillStyle = color
      sceneCtx.globalAlpha = alpha

      let d = startPadding
      const limit = buf.totalLen - endPadding
      let idx = seedOffset
      let placedAny = false

      while (d < limit) {
        const phrase = pool[idx++ % pool.length]
        const phraseW = phrase.baseWidth * widthScale

        // Skip overly wide intact phrases on tight curves so they don't spike off the edge
        if (phrase.preserveShaping) {
          if (phraseW > buf.totalLen * maxShapedWidthRatio || d + phraseW > limit) {
            if (placedAny && d + fontSize * 2 > limit) break
            // Fall back to a wrappable phrase from the same pool if available
            const fallbackPool = catalog.wrappableShort
            const alt = fallbackPool[(idx + 3) % fallbackPool.length]
            const altW = alt.baseWidth * widthScale
            if (d + altW > limit) break
            drawSinglePhraseOnBuffer(
              buf,
              alt,
              d,
              widthScale,
              allowUprightFlip,
            )
            d += altW + gap
            placedAny = true
            continue
          }
        } else if (d + phraseW > limit) {
          // If first item doesn't fit, try one shorter wrappable phrase
          if (!placedAny) {
            const shortItem = catalog.wrappableShort[idx % catalog.wrappableShort.length]
            const shortW = shortItem.baseWidth * widthScale
            if (d + shortW <= limit) {
              drawSinglePhraseOnBuffer(buf, shortItem, d, widthScale, allowUprightFlip)
              placedAny = true
            }
          }
          break
        }

        drawSinglePhraseOnBuffer(buf, phrase, d, widthScale, allowUprightFlip)
        d += phraseW + gap
        placedAny = true
      }
    }

    const drawSinglePhraseOnBuffer = (
      buf: CurveBuffer,
      phrase: MeasuredRosePhrase,
      startDist: number,
      widthScale: number,
      allowUprightFlip: boolean,
    ) => {
      if (phrase.preserveShaping) {
        const midDist = startDist + phrase.baseWidth * widthScale * 0.5
        sampleBufferAt(buf, midDist, sampleOut)
        let angle = sampleOut.angle
        if (allowUprightFlip && Math.cos(angle) < 0) angle += Math.PI
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        sceneCtx.setTransform(
          cos * dpr,
          sin * dpr,
          -sin * dpr,
          cos * dpr,
          sampleOut.x * dpr,
          sampleOut.y * dpr,
        )
        sceneCtx.fillText(phrase.text, 0, 0)
        return
      }

      const len = phrase.graphemes.length
      if (len === 0) return

      // Check average direction along the phrase span so flipped text stays in L→R reading order
      let shouldFlip = false
      if (allowUprightFlip) {
        const midDist = startDist + phrase.baseWidth * widthScale * 0.5
        sampleBufferAt(buf, midDist, sampleOut)
        shouldFlip = Math.cos(sampleOut.angle) < 0
      }

      if (!shouldFlip) {
        let cursor = startDist
        for (let i = 0; i < len; i++) {
          const gw = phrase.graphemeWidths[i] * widthScale
          sampleBufferAt(buf, cursor + gw * 0.5, sampleOut)
          const cos = Math.cos(sampleOut.angle)
          const sin = Math.sin(sampleOut.angle)
          sceneCtx.setTransform(
            cos * dpr,
            sin * dpr,
            -sin * dpr,
            cos * dpr,
            sampleOut.x * dpr,
            sampleOut.y * dpr,
          )
          sceneCtx.fillText(phrase.graphemes[i], 0, 0)
          cursor += gw
        }
      } else {
        let cursor = startDist + phrase.baseWidth * widthScale
        for (let i = 0; i < len; i++) {
          const gw = phrase.graphemeWidths[i] * widthScale
          sampleBufferAt(buf, cursor - gw * 0.5, sampleOut)
          const angle = sampleOut.angle + Math.PI
          const cos = Math.cos(angle)
          const sin = Math.sin(angle)
          sceneCtx.setTransform(
            cos * dpr,
            sin * dpr,
            -sin * dpr,
            cos * dpr,
            sampleOut.x * dpr,
            sampleOut.y * dpr,
          )
          sceneCtx.fillText(phrase.graphemes[i], 0, 0)
          cursor -= gw
        }
      }
    }

    const resetTransform = () => {
      sceneCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    /** Project a local cupped petal point (u ∈ [-1,1], v ∈ [0,1]) into canvas space */
    const projectPetalPoint = (
      spec: PetalSpec,
      whorlBloom: number,
      u: number,
      v: number,
      cx: number,
      cy: number,
      scale: number,
      windTilt: number,
      out: { x: number; y: number },
    ) => {
      const azimuth = spec.angle + windTilt * 0.08
      const cosA = Math.cos(azimuth)
      const sinA = Math.sin(azimuth)

      const tilt = lerp(spec.closedTilt, spec.openTilt, whorlBloom)
      const widthExpand = lerp(0.76, 1.08, whorlBloom)
      const lenExpand = lerp(0.74, 1.06, whorlBloom)

      // 3D cup coordinates: local radial outward (rad), tangent side (tan), height upward (up)
      const vCup = v * spec.length * lenExpand
      const spread = Math.sin(tilt)
      const rise = Math.cos(tilt)

      // Subtle lip curl at outer top edge when blooming
      const lipCurl = v > 0.72 ? (v - 0.72) * (v - 0.72) * whorlBloom * 1.1 : 0
      const cupIndent = (1 - u * u) * Math.sin(v * Math.PI) * 0.14 * spec.length

      const rad = spec.baseRadius + vCup * spread + lipCurl * spec.length * 0.35 - cupIndent * 0.35
      const up = vCup * rise - lipCurl * spec.length * 0.28 + cupIndent * 0.45
      const tan = (u * 0.5 * spec.width * widthExpand) + spec.skew * v * spec.width * 0.3

      // Slight three-quarter view projection looking down ~36 deg into the rose cup
      const worldX = cosA * rad - sinA * tan
      const worldZ = sinA * rad + cosA * tan // +Z is toward viewer (lower on screen)

      out.x = cx + worldX * scale
      out.y = cy + (spec.baseYOffset + worldZ * 0.74 - up * 0.62) * scale
    }

    /** Botanical rose-petal contour width at v ∈ [0, 1] */
    const petalHalfWidthProfile = (v: number) => {
      // Pinched base -> swelling broad shoulders -> smoothly rounded top
      return Math.pow(Math.sin(Math.PI * Math.pow(v, 0.78)), 0.72) * (0.28 + 0.72 * smoothstep(0, 0.48, v))
    }

    const drawPetal = (
      spec: PetalSpec,
      whorlBloom: number,
      cx: number,
      cy: number,
      scale: number,
      windTilt: number,
    ) => {
      const halfSteps = 18
      const totalPts = halfSteps * 2 + 1
      let minY = Infinity
      let maxY = -Infinity

      // Trace full closed petal silhouette: left edge (0→1) then right edge (1→0)
      for (let i = 0; i <= halfSteps; i++) {
        const s = i / halfSteps
        // Parameterize around the petal contour cleanly
        const v = Math.min(1, s * 1.06)
        const w = petalHalfWidthProfile(v)
        const topNotch = s > 0.88 ? Math.pow((s - 0.88) / 0.12, 2) * spec.notch : 0
        const u = -w * (1 - Math.pow(s, 7) * 0.98)
        projectPetalPoint(spec, whorlBloom, u, Math.max(0, v - topNotch), cx, cy, scale, windTilt, ptOut)
        outlineXs[i] = ptOut.x
        outlineYs[i] = ptOut.y
        if (ptOut.y < minY) minY = ptOut.y
        if (ptOut.y > maxY) maxY = ptOut.y
      }
      for (let i = 1; i <= halfSteps; i++) {
        const s = 1 - i / halfSteps
        const v = Math.min(1, s * 1.06)
        const w = petalHalfWidthProfile(v)
        const topNotch = s > 0.88 ? Math.pow((s - 0.88) / 0.12, 2) * spec.notch : 0
        const u = w * (1 - Math.pow(s, 7) * 0.98)
        projectPetalPoint(spec, whorlBloom, u, Math.max(0, v - topNotch), cx, cy, scale, windTilt, ptOut)
        const idx = halfSteps + i
        outlineXs[idx] = ptOut.x
        outlineYs[idx] = ptOut.y
        if (ptOut.y < minY) minY = ptOut.y
        if (ptOut.y > maxY) maxY = ptOut.y
      }

      // Subtle dark velvet petal fill for rich depth separation between overlapping layers
      if (ENABLE_BACKING_FILLS) {
        resetTransform()
        sceneCtx.beginPath()
        sceneCtx.moveTo(outlineXs[0], outlineYs[0])
        for (let i = 1; i < totalPts; i++) {
          sceneCtx.lineTo(outlineXs[i], outlineYs[i])
        }
        sceneCtx.closePath()
        const grad = sceneCtx.createLinearGradient(0, minY, 0, maxY)
        grad.addColorStop(0, spec.fillTop)
        grad.addColorStop(1, spec.fillBottom)
        sceneCtx.fillStyle = grad
        sceneCtx.globalAlpha = 0.88
        sceneCtx.fill()

        // Delicate rim highlight along the curved upper lip
        sceneCtx.beginPath()
        const lipStart = Math.floor(halfSteps * 0.42)
        const lipEnd = Math.ceil(halfSteps * 1.58)
        sceneCtx.moveTo(outlineXs[lipStart], outlineYs[lipStart])
        for (let i = lipStart + 1; i <= lipEnd; i++) {
          sceneCtx.lineTo(outlineXs[i], outlineYs[i])
        }
        sceneCtx.strokeStyle = spec.edgeStroke
        sceneCtx.lineWidth = Math.max(0.7, scale * 0.0042)
        sceneCtx.globalAlpha = 0.72
        sceneCtx.stroke()
      }

      // Front petals stay bright and crisp; rear petals soften subtly for 3D depth
      const depthBoost = 0.72 + 0.28 * smoothstep(-0.6, 0.75, Math.sin(spec.angle))
      const fontBase = Math.max(5, scale * lerp(0.036, 0.044, spec.whorl / 4))

      // 1) Outer rim text contour (sweeps around left shoulder -> rolled upper lip -> right shoulder)
      const rimSteps = 34
      curveBuf.count = rimSteps + 1
      for (let i = 0; i <= rimSteps; i++) {
        const theta = lerp(-0.92, 0.92, i / rimSteps) // -1 left side, 0 peak, +1 right side
        const absT = Math.abs(theta)
        const vBase = 0.96 - absT * absT * 0.56
        const topNotch = Math.exp(-theta * theta * 38) * spec.notch
        const u = Math.sin(theta * Math.PI * 0.52) * (0.48 + 0.48 * Math.sin(Math.PI * (1 - absT * 0.65)))
        projectPetalPoint(
          spec,
          whorlBloom,
          u,
          clamp(vBase - topNotch, 0.14, 1),
          cx,
          cy,
          scale,
          windTilt,
          ptOut,
        )
        curveBuf.xs[i] = ptOut.x
        curveBuf.ys[i] = ptOut.y
      }
      finalizeCurveBuffer(curveBuf)
      drawTextAlongBuffer(
        curveBuf,
        spec.whorl >= 3 ? catalog.medium : catalog.short,
        spec.seed,
        fontBase,
        spec.rimColor,
        0.96 * depthBoost,
        1.1,
        true,
        2,
        2,
        0.48,
      )

      // 2) Inner echo contour line (fills the petal body gracefully)
      const innerSteps = 26
      curveBuf.count = innerSteps + 1
      for (let i = 0; i <= innerSteps; i++) {
        const theta = lerp(-0.84, 0.84, i / innerSteps)
        const absT = Math.abs(theta)
        const vBase = 0.72 - absT * absT * 0.44
        const u = Math.sin(theta * Math.PI * 0.5) * 0.76 * (1 - absT * 0.12)
        projectPetalPoint(spec, whorlBloom, u, clamp(vBase, 0.14, 0.95), cx, cy, scale, windTilt, ptOut)
        curveBuf.xs[i] = ptOut.x
        curveBuf.ys[i] = ptOut.y
      }
      finalizeCurveBuffer(curveBuf)
      drawTextAlongBuffer(
        curveBuf,
        catalog.wrappableShort,
        spec.seed + 13,
        fontBase * 0.86,
        spec.midColor,
        0.74 * depthBoost,
        1.05,
        true,
        2,
        2,
        0.38,
      )

      // 3) Third deep contour on broader outer whorls so petals read as lush text-filled forms
      if (spec.whorl >= 2 && whorlBloom > 0.25) {
        const deepSteps = 20
        curveBuf.count = deepSteps + 1
        for (let i = 0; i <= deepSteps; i++) {
          const theta = lerp(-0.74, 0.74, i / deepSteps)
          const absT = Math.abs(theta)
          const vBase = 0.48 - absT * absT * 0.28
          const u = Math.sin(theta * Math.PI * 0.48) * 0.58
          projectPetalPoint(spec, whorlBloom, u, clamp(vBase, 0.12, 0.8), cx, cy, scale, windTilt, ptOut)
          curveBuf.xs[i] = ptOut.x
          curveBuf.ys[i] = ptOut.y
        }
        finalizeCurveBuffer(curveBuf)
        drawTextAlongBuffer(
          curveBuf,
          catalog.wrappableShort,
          spec.seed + 29,
          fontBase * 0.76,
          spec.innerColor,
          0.56 * depthBoost * smoothstep(0.2, 0.7, whorlBloom),
          1.0,
          true,
          2,
          2,
          0.35,
        )
      }
    }

    /** Tight swirling spiral heart at the center of the rose so there is never an empty hole */
    const drawCenterBud = (cx: number, cy: number, scale: number, bloom: number, time: number) => {
      const budY = cy - scale * 0.08
      const budScale = scale * (0.28 + bloom * 0.08)

      if (ENABLE_BACKING_FILLS) {
        resetTransform()
        const grad = sceneCtx.createRadialGradient(
          cx,
          budY - budScale * 0.1,
          budScale * 0.05,
          cx,
          budY,
          budScale * 1.15,
        )
        grad.addColorStop(0, 'rgba(65, 6, 25, 0.96)')
        grad.addColorStop(0.55, 'rgba(130, 14, 48, 0.84)')
        grad.addColorStop(1, 'rgba(42, 4, 16, 0)')
        sceneCtx.fillStyle = grad
        sceneCtx.globalAlpha = 1
        sceneCtx.beginPath()
        sceneCtx.ellipse(cx, budY, budScale * 1.18, budScale * 0.92, 0, 0, Math.PI * 2)
        sceneCtx.fill()
      }

      const turns = 2.65
      const steps = 82
      curveBuf.count = steps + 1
      const spin = Math.sin(time * 0.35) * 0.06
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const angle = spin - 0.8 + t * Math.PI * 2 * turns
        const r = Math.pow(t, 0.88) * budScale * (0.98 + 0.08 * Math.sin(t * Math.PI * 5))
        curveBuf.xs[i] = cx + Math.cos(angle) * r
        curveBuf.ys[i] = budY + Math.sin(angle) * r * 0.72
      }
      finalizeCurveBuffer(curveBuf)
      drawTextAlongBuffer(
        curveBuf,
        catalog.wrappableShort,
        3,
        Math.max(4.8, scale * 0.032),
        '#ff6b8a',
        0.95,
        0.85,
        false,
        0,
        0,
        0.18,
      )

      // Delicate crimson echo ribbon slightly offset inside the bud
      const echoSteps = 54
      curveBuf.count = echoSteps + 1
      for (let i = 0; i <= echoSteps; i++) {
        const t = i / echoSteps
        const angle = spin + 1.9 + t * Math.PI * 2 * 1.9
        const r = Math.pow(t, 0.92) * budScale * 0.78
        curveBuf.xs[i] = cx + Math.cos(angle) * r
        curveBuf.ys[i] = budY + Math.sin(angle) * r * 0.70
      }
      finalizeCurveBuffer(curveBuf)
      drawTextAlongBuffer(
        curveBuf,
        catalog.wrappableShort,
        21,
        Math.max(4.5, scale * 0.026),
        '#e11d48',
        0.78,
        0.85,
        false,
        0,
        0,
        0.16,
      )
    }

    /** Stem point evaluator returning position, tangent, normal, and tapered half-width */
    const evaluateStem = (
      t: number,
      cx: number,
      stemStart: number,
      stemEnd: number,
      scale: number,
      sway: number,
      out: { x: number; y: number; dx: number; dy: number; halfW: number },
    ) => {
      const length = stemEnd - stemStart
      const waveFreq = Math.PI * 1.15
      const amp = scale * 0.095
      const swayOffset = sway * (1 - t) * scale * 0.038

      out.x = cx + Math.sin(t * waveFreq) * amp + swayOffset
      out.y = stemStart + length * t
      out.dx = Math.cos(t * waveFreq) * amp * waveFreq - sway * scale * 0.038
      out.dy = length
      // Thicker collar beneath calyx (~0.062*scale), tapering steadily to ~0.038*scale
      out.halfW = scale * lerp(0.062, 0.038, Math.pow(t, 0.65))
    }

    const drawStem = (
      cx: number,
      stemStart: number,
      stemEnd: number,
      scale: number,
      sway: number,
    ) => {
      const steps = 38
      const stemOut = { x: 0, y: 0, dx: 0, dy: 0, halfW: 0 }
      const leftXs = outlineXs
      const leftYs = outlineYs

      if (ENABLE_BACKING_FILLS) {
        resetTransform()
        // Build closed tapered ribbon polygon (left edge down, right edge up)
        sceneCtx.beginPath()
        for (let i = 0; i <= steps; i++) {
          const t = i / steps
          evaluateStem(t, cx, stemStart, stemEnd, scale, sway, stemOut)
          const inv = 1 / Math.hypot(stemOut.dx, stemOut.dy)
          const nx = -stemOut.dy * inv
          const ny = stemOut.dx * inv
          const lx = stemOut.x + nx * stemOut.halfW
          const ly = stemOut.y + ny * stemOut.halfW
          leftXs[i] = stemOut.x - nx * stemOut.halfW
          leftYs[i] = stemOut.y - ny * stemOut.halfW
          if (i === 0) sceneCtx.moveTo(lx, ly)
          else sceneCtx.lineTo(lx, ly)
        }
        for (let i = steps; i >= 0; i--) {
          sceneCtx.lineTo(leftXs[i], leftYs[i])
        }
        sceneCtx.closePath()
        const grad = sceneCtx.createLinearGradient(
          cx - scale * 0.14,
          0,
          cx + scale * 0.14,
          0,
        )
        grad.addColorStop(0, 'rgba(20, 118, 60, 0.85)')
        grad.addColorStop(0.45, 'rgba(13, 82, 42, 0.90)')
        grad.addColorStop(1, 'rgba(4, 38, 20, 0.92)')
        sceneCtx.fillStyle = grad
        sceneCtx.globalAlpha = 0.95
        sceneCtx.fill()
      }

      // Draw 3 parallel braided text strands (lit left, rich mid, shaded right) for real thickness
      const strands = [
        { offset: -0.78, color: '#86efac', alpha: 0.90, size: 0.036, seed: 5 },
        { offset: 0.0, color: '#22c55e', alpha: 0.95, size: 0.040, seed: 19 },
        { offset: 0.78, color: '#15803d', alpha: 0.82, size: 0.034, seed: 33 },
      ]

      for (const strand of strands) {
        curveBuf.count = steps + 1
        for (let i = 0; i <= steps; i++) {
          const t = i / steps
          evaluateStem(t, cx, stemStart, stemEnd, scale, sway, stemOut)
          const inv = 1 / Math.hypot(stemOut.dx, stemOut.dy)
          const nx = -stemOut.dy * inv
          const ny = stemOut.dx * inv
          // Slight positive normal flips toward the sunlit left side
          curveBuf.xs[i] = stemOut.x - nx * stemOut.halfW * strand.offset
          curveBuf.ys[i] = stemOut.y - ny * stemOut.halfW * strand.offset
        }
        finalizeCurveBuffer(curveBuf)
        drawTextAlongBuffer(
          curveBuf,
          catalog.wrappableMedium,
          strand.seed,
          Math.max(4.8, scale * strand.size),
          strand.color,
          strand.alpha,
          1.15,
          false,
          3,
          3,
          0.35,
        )
      }

      // 3 subtle alternating rose thorns
      for (const thorn of THORN_SPECS) {
        evaluateStem(thorn.t, cx, stemStart, stemEnd, scale, sway, stemOut)
        const inv = 1 / Math.hypot(stemOut.dx, stemOut.dy)
        const nx = stemOut.dy * inv // +1 points right
        const ny = -stemOut.dx * inv
        const baseOffset = stemOut.halfW * 0.85 * thorn.side
        const bx = stemOut.x + nx * baseOffset
        const by = stemOut.y + ny * baseOffset
        const tSize = scale * thorn.size

        resetTransform()
        sceneCtx.beginPath()
        sceneCtx.moveTo(bx, by - tSize * 0.65)
        sceneCtx.quadraticCurveTo(
          bx + thorn.side * tSize * 0.85,
          by - tSize * 0.08,
          bx + thorn.side * tSize * 1.15,
          by + tSize * 0.42,
        )
        sceneCtx.quadraticCurveTo(
          bx + thorn.side * tSize * 0.42,
          by + tSize * 0.32,
          bx,
          by + tSize * 0.68,
        )
        sceneCtx.closePath()
        sceneCtx.fillStyle = thorn.side < 0 ? '#1b7a43' : '#114d2c'
        sceneCtx.globalAlpha = 0.94
        sceneCtx.fill()
        sceneCtx.strokeStyle = 'rgba(134, 239, 172, 0.52)'
        sceneCtx.lineWidth = Math.max(0.6, scale * 0.004)
        sceneCtx.stroke()
      }
    }

    /** Rounded green calyx cup + 5 lance-shaped sepals connecting petals to stem */
    const drawCalyx = (
      cx: number,
      stemStart: number,
      scale: number,
      bloom: number,
      sway: number,
    ) => {
      const topX = cx + sway * scale * 0.038
      const cupY = stemStart - scale * 0.03

      // Sepals fanning out beneath the flower head
      const sepalSpecs = [
        { angle: Math.PI - 0.12, len: 0.40, w: 0.09, bend: 0.24, seed: 4 },
        { angle: Math.PI - 0.52, len: 0.36, w: 0.085, bend: 0.28, seed: 17 },
        { angle: Math.PI * 0.5 + 0.02, len: 0.28, w: 0.09, bend: 0.05, seed: 28 },
        { angle: 0.52, len: 0.36, w: 0.085, bend: -0.28, seed: 41 },
        { angle: 0.12, len: 0.40, w: 0.09, bend: -0.24, seed: 53 },
      ]

      for (const sep of sepalSpecs) {
        const sAngle = sep.angle + (sep.angle > Math.PI * 0.5 ? -bloom * 0.22 : bloom * 0.22)
        const dirX = Math.cos(sAngle)
        const dirY = Math.sin(sAngle)
        const perpX = -dirY
        const perpY = dirX
        const len = scale * sep.len
        const w = scale * sep.w

        const steps = 16
        curveBuf.count = steps + 1

        if (ENABLE_BACKING_FILLS) {
          resetTransform()
          sceneCtx.beginPath()
          for (let i = 0; i <= steps; i++) {
            const t = i / steps
            const profile = Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - t * 0.18)
            const bendOffset = Math.sin(t * Math.PI) * sep.bend * len
            const sx = topX + dirX * len * t + perpX * (bendOffset + w * profile)
            const sy = cupY + dirY * len * t + perpY * (bendOffset + w * profile)
            outlineXs[i] = topX + dirX * len * t + perpX * (bendOffset - w * profile)
            outlineYs[i] = cupY + dirY * len * t + perpY * (bendOffset - w * profile)
            if (i === 0) sceneCtx.moveTo(sx, sy)
            else sceneCtx.lineTo(sx, sy)
          }
          for (let i = steps; i >= 0; i--) {
            sceneCtx.lineTo(outlineXs[i], outlineYs[i])
          }
          sceneCtx.closePath()
          const grad = sceneCtx.createLinearGradient(topX, cupY - w, topX, cupY + len * 0.7)
          grad.addColorStop(0, 'rgba(34, 155, 78, 0.88)')
          grad.addColorStop(1, 'rgba(6, 54, 28, 0.92)')
          sceneCtx.fillStyle = grad
          sceneCtx.globalAlpha = 0.94
          sceneCtx.fill()
          sceneCtx.strokeStyle = 'rgba(134, 239, 172, 0.48)'
          sceneCtx.lineWidth = Math.max(0.7, scale * 0.004)
          sceneCtx.stroke()
        }

        // Curved spine text on each sepal
        for (let i = 0; i <= steps; i++) {
          const t = i / steps
          const bendOffset = Math.sin(t * Math.PI) * sep.bend * len
          curveBuf.xs[i] = topX + dirX * len * t + perpX * bendOffset
          curveBuf.ys[i] = cupY + dirY * len * t + perpY * bendOffset
        }
        finalizeCurveBuffer(curveBuf)
        drawTextAlongBuffer(
          curveBuf,
          catalog.wrappableShort,
          sep.seed,
          Math.max(4.5, scale * 0.026),
          '#4ade80',
          0.9,
          1.0,
          true,
          2,
          2,
          0.45,
        )
      }

      // Swollen green receptacle cup blending smoothly into stem top
      if (ENABLE_BACKING_FILLS) {
        resetTransform()
        const cupW = scale * 0.135
        const cupH = scale * 0.165
        const grad = sceneCtx.createLinearGradient(topX - cupW, cupY, topX + cupW, cupY + cupH)
        grad.addColorStop(0, 'rgba(42, 168, 86, 0.96)')
        grad.addColorStop(0.55, 'rgba(18, 102, 52, 0.96)')
        grad.addColorStop(1, 'rgba(5, 46, 24, 0.98)')
        sceneCtx.fillStyle = grad
        sceneCtx.globalAlpha = 1
        sceneCtx.beginPath()
        sceneCtx.moveTo(topX - cupW * 0.95, cupY - cupH * 0.25)
        sceneCtx.bezierCurveTo(
          topX - cupW * 1.05,
          cupY + cupH * 0.65,
          topX - scale * 0.068,
          cupY + cupH * 0.85,
          topX - scale * 0.062,
          stemStart + scale * 0.03,
        )
        sceneCtx.lineTo(topX + scale * 0.062, stemStart + scale * 0.03)
        sceneCtx.bezierCurveTo(
          topX + scale * 0.068,
          cupY + cupH * 0.85,
          topX + cupW * 1.05,
          cupY + cupH * 0.65,
          topX + cupW * 0.95,
          cupY - cupH * 0.25,
        )
        sceneCtx.closePath()
        sceneCtx.fill()
      }
    }

    /** Dual-sided serrated rose leaflet with curved midrib, lateral veins, and edge words */
    const drawLeaflet = (d: LeafletDraw, scale: number) => {
      const steps = 22
      const cos = Math.cos(d.angle)
      const sin = Math.sin(d.angle)
      const nx = -sin
      const ny = cos

      const midX = (t: number) => {
        const bend = Math.sin(t * Math.PI) * d.curveBend * d.len
        return d.ax + cos * d.len * t + nx * bend
      }
      const midY = (t: number) => {
        const bend = Math.sin(t * Math.PI) * d.curveBend * d.len
        return d.ay + sin * d.len * t + ny * bend
      }
      const halfWidth = (t: number) => {
        // Tapered oval rose leaflet meeting at a crisp point
        const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.78)
        // Subtle rose-leaf marginal serration
        const serration =
          t > 0.14 && t < 0.94 ? 1 + Math.sin(t * Math.PI * 10) * 0.075 : 1
        return d.width * 0.5 * env * serration
      }

      // Upper edge -> curveBuf; lower edge -> auxBuf
      curveBuf.count = steps + 1
      auxBuf.count = steps + 1

      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const mx = midX(t)
        const my = midY(t)
        const w = halfWidth(t)
        curveBuf.xs[i] = mx + nx * w
        curveBuf.ys[i] = my + ny * w
        auxBuf.xs[i] = mx - nx * w
        auxBuf.ys[i] = my - ny * w
      }

      // Translucent emerald gradient leaf body
      if (ENABLE_BACKING_FILLS) {
        resetTransform()
        sceneCtx.beginPath()
        sceneCtx.moveTo(curveBuf.xs[0], curveBuf.ys[0])
        for (let i = 1; i <= steps; i++) {
          sceneCtx.lineTo(curveBuf.xs[i], curveBuf.ys[i])
        }
        for (let i = steps; i >= 0; i--) {
          sceneCtx.lineTo(auxBuf.xs[i], auxBuf.ys[i])
        }
        sceneCtx.closePath()

        const tipX = midX(1)
        const tipY = midY(1)
        const grad = sceneCtx.createLinearGradient(d.ax, d.ay, tipX, tipY)
        grad.addColorStop(0, 'rgba(18, 102, 52, 0.88)')
        grad.addColorStop(0.55, 'rgba(10, 74, 38, 0.84)')
        grad.addColorStop(1, 'rgba(22, 134, 68, 0.78)')
        sceneCtx.fillStyle = grad
        sceneCtx.globalAlpha = 0.92
        sceneCtx.fill()

        sceneCtx.strokeStyle = 'rgba(134, 239, 172, 0.42)'
        sceneCtx.lineWidth = Math.max(0.65, scale * 0.0038)
        sceneCtx.stroke()

        // Delicate lateral veins branching symmetrically from midrib
        sceneCtx.beginPath()
        const veinCount = d.includeInnerText ? 4 : 3
        for (let v = 1; v <= veinCount; v++) {
          const t0 = 0.16 + (v / (veinCount + 1)) * 0.68
          const t1 = Math.min(0.95, t0 + 0.13)
          const sx = midX(t0)
          const sy = midY(t0)
          const ex = midX(t1)
          const ey = midY(t1)
          const vw = halfWidth(t1) * 0.82
          sceneCtx.moveTo(sx, sy)
          sceneCtx.lineTo(ex + nx * vw, ey + ny * vw)
          sceneCtx.moveTo(sx, sy)
          sceneCtx.lineTo(ex - nx * vw, ey - ny * vw)
        }
        sceneCtx.strokeStyle = 'rgba(74, 222, 128, 0.28)'
        sceneCtx.lineWidth = Math.max(0.55, scale * 0.003)
        sceneCtx.stroke()
      }

      finalizeCurveBuffer(curveBuf)
      finalizeCurveBuffer(auxBuf)

      const edgeFont = Math.max(4.5, scale * (d.includeInnerText ? 0.032 : 0.025))
      // Determine which side faces upward visually so the sunlit margin gets brighter green
      const upperLit = ny < 0
      drawTextAlongBuffer(
        curveBuf,
        d.includeInnerText ? catalog.medium : catalog.wrappableShort,
        d.seed,
        edgeFont,
        upperLit ? '#86efac' : '#22c55e',
        upperLit ? 0.94 : 0.84,
        1.05,
        true,
        2,
        2,
        0.52,
      )
      drawTextAlongBuffer(
        auxBuf,
        d.includeInnerText ? catalog.medium : catalog.wrappableShort,
        d.seed + 11,
        edgeFont,
        upperLit ? '#16a34a' : '#86efac',
        upperLit ? 0.82 : 0.94,
        1.05,
        true,
        2,
        2,
        0.52,
      )

      // True curved midrib running continuously from base (t=0) to tip (t=1)
      const midSteps = 18
      curveBuf.count = midSteps + 1
      for (let i = 0; i <= midSteps; i++) {
        const t = i / midSteps
        curveBuf.xs[i] = midX(t)
        curveBuf.ys[i] = midY(t)
      }
      finalizeCurveBuffer(curveBuf)

      if (d.includeInnerText) {
        drawTextAlongBuffer(
          curveBuf,
          catalog.wrappableShort,
          d.seed + 23,
          Math.max(4.4, scale * 0.025),
          '#4ade80',
          0.78,
          1.15,
          true,
          4,
          4,
          0.42,
        )
      } else {
        resetTransform()
        sceneCtx.beginPath()
        sceneCtx.moveTo(curveBuf.xs[0], curveBuf.ys[0])
        for (let i = 1; i <= midSteps; i++) {
          sceneCtx.lineTo(curveBuf.xs[i], curveBuf.ys[i])
        }
        sceneCtx.strokeStyle = 'rgba(74, 222, 128, 0.55)'
        sceneCtx.lineWidth = Math.max(0.8, scale * 0.0048)
        sceneCtx.globalAlpha = 0.85
        sceneCtx.stroke()
      }
    }

    const drawLeaves = (
      cx: number,
      stemStart: number,
      stemEnd: number,
      scale: number,
      sway: number,
      time: number,
    ) => {
      const stemOut = { x: 0, y: 0, dx: 0, dy: 0, halfW: 0 }

      for (const leaf of LEAF_SPECS) {
        evaluateStem(leaf.stemT, cx, stemStart, stemEnd, scale, sway, stemOut)
        const inv = 1 / Math.hypot(stemOut.dx, stemOut.dy)
        const nx = stemOut.dy * inv
        const ny = -stemOut.dx * inv
        const anchorX = stemOut.x + nx * stemOut.halfW * 0.65 * leaf.side
        const anchorY = stemOut.y + ny * stemOut.halfW * 0.65 * leaf.side

        // Phase-lagged leaf breeze oscillation
        const breeze = prefersReducedMotion ? 0 : Math.sin(time * 1.15 + leaf.phase) * 0.055
        const baseAngle = leaf.angle + breeze
        const petioleLen = scale * leaf.petioleLen
        const junctionX = anchorX + Math.cos(baseAngle) * petioleLen
        const junctionY = anchorY + Math.sin(baseAngle) * petioleLen

        // Petiole twig connecting stem node to trifoliate leaf cluster
        resetTransform()
        sceneCtx.beginPath()
        sceneCtx.moveTo(anchorX, anchorY)
        const ctrlX = (anchorX + junctionX) * 0.5
        const ctrlY = (anchorY + junctionY) * 0.5 + scale * 0.03
        sceneCtx.quadraticCurveTo(ctrlX, ctrlY, junctionX, junctionY)
        sceneCtx.strokeStyle = '#22c55e'
        sceneCtx.lineWidth = Math.max(1.8, scale * 0.014)
        sceneCtx.lineCap = 'round'
        sceneCtx.globalAlpha = 0.92
        sceneCtx.stroke()

        // 2 smaller flanking side leaflets drawn behind the prominent terminal leaflet
        const splay = 0.92
        drawLeaflet(
          {
            ax: junctionX - Math.cos(baseAngle) * scale * 0.02,
            ay: junctionY - Math.sin(baseAngle) * scale * 0.02,
            angle: baseAngle - splay,
            len: scale * leaf.sideLen,
            width: scale * leaf.sideWidth,
            curveBend: -0.09,
            seed: leaf.seed + 5,
            includeInnerText: false,
          },
          scale,
        )
        drawLeaflet(
          {
            ax: junctionX - Math.cos(baseAngle) * scale * 0.02,
            ay: junctionY - Math.sin(baseAngle) * scale * 0.02,
            angle: baseAngle + splay,
            len: scale * leaf.sideLen,
            width: scale * leaf.sideWidth,
            curveBend: 0.09,
            seed: leaf.seed + 19,
            includeInnerText: false,
          },
          scale,
        )

        // Prominent primary terminal leaflet
        drawLeaflet(
          {
            ax: junctionX,
            ay: junctionY,
            angle: baseAngle + leaf.side * 0.08,
            len: scale * leaf.mainLen,
            width: scale * leaf.mainWidth,
            curveBend: leaf.side * 0.08,
            seed: leaf.seed,
            includeInnerText: true,
          },
          scale,
        )
      }
    }

    const updateAndDrawParticles = (
      dt: number,
      cx: number,
      cy: number,
      scale: number,
      bloom: number,
    ) => {
      if (prefersReducedMotion) return

      const spawnRate = 2.5 + bloom * 18 // particles per second
      spawnAccumulator += dt * spawnRate
      while (spawnAccumulator >= 1 && particleCount < MAX_PARTICLES) {
        spawnAccumulator -= 1
        const p = particles[particleCount++]
        const angle = Math.random() * Math.PI * 2
        const dist = scale * (0.42 + Math.random() * 0.65)
        const speed = scale * (0.04 + Math.random() * 0.14)
        p.x = cx + Math.cos(angle) * dist
        p.y = cy + Math.sin(angle) * dist * 0.78
        p.vx = Math.cos(angle) * speed
        p.vy = Math.sin(angle) * speed - scale * 0.03
        p.maxLife = 2.2 + Math.random() * 2.4
        p.life = p.maxLife
        p.size = 5 + Math.random() * 9
        const roll = Math.random()
        p.kind = roll < 0.68 ? 0 : roll < 0.87 ? 1 : 2
      }
      if (particleCount >= MAX_PARTICLES) spawnAccumulator = 0

      resetTransform()
      for (let i = particleCount - 1; i >= 0; i--) {
        const p = particles[i]
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.life -= dt
        if (p.life <= 0) {
          // Swap-remove to avoid array shifting overhead
          particleCount--
          if (i < particleCount) {
            const last = particles[particleCount]
            particles[particleCount] = p
            particles[i] = last
          }
          continue
        }
        const t = p.life / p.maxLife
        const fade = Math.sin(t * Math.PI)
        sceneCtx.globalAlpha = fade * (0.35 + bloom * 0.5)
        const half = p.size * 0.5
        sceneCtx.drawImage(particleSprites[p.kind], p.x - half, p.y - half, p.size, p.size)
      }
    }

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame)
      const dt = lastTime === 0 ? 1 / 60 : Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now

      if (!prefersReducedMotion) {
        elapsed += dt
        if (!pointerActive) {
          // Serene idle bloom breathing until user interacts
          targetBloom = 0.52 + Math.sin(elapsed * 0.42) * 0.22
        }
      }

      const damping = prefersReducedMotion ? 1 : 1 - Math.exp(-4.2 * dt)
      currentBloom = lerp(currentBloom, targetBloom, damping)
      const breath = prefersReducedMotion ? 0 : Math.sin(elapsed * 0.85) * 0.015
      const bloom = clamp(currentBloom + breath, 0.04, 1)
      const sway = prefersReducedMotion ? 0 : Math.sin(elapsed * 0.72)

      // Responsive long-stem rose framing (keeps clear above bottom hint on desktop & mobile)
      const isPortrait = width < height
      const scale = Math.min(width * (isPortrait ? 0.34 : 0.20), height * 0.215)
      const cx = width * 0.5
      const cy = height * (isPortrait ? 0.31 : 0.32)
      // Keep calyx base tucked smoothly beneath the front petals from tight bud to full bloom
      const stemStart = cy + scale * lerp(0.42, 0.70, bloom)
      const stemEnd = Math.min(height - 58, stemStart + scale * 2.55)

      // Clear offscreen scene canvas (transparent background for crisp glow compositing)
      resetTransform()
      sceneCtx.clearRect(0, 0, width, height)

      // 1) Stem, thorns, 3 lush compound rose leaves & calyx tucked behind the rose head
      drawStem(cx, stemStart, stemEnd, scale, sway)
      drawLeaves(cx, stemStart, stemEnd, scale, sway, elapsed)
      drawCalyx(cx, stemStart, scale, bloom, sway)

      // 2) Sort petals into back half (behind center bud) and front half (cradling center bud)
      for (let i = 0; i < sortedPetals.length; i++) {
        const entry = sortedPetals[i]
        const { spec } = entry
        entry.whorlBloom = smoothstep(spec.bloomStart, spec.bloomEnd, bloom)
        // Sort by depth: back petals (sin < 0) first, outer whorls further behind on back side
        const backFront = Math.sin(spec.angle)
        entry.depth = backFront * 10 - (backFront < 0 ? spec.whorl * 0.6 : -spec.whorl * 0.6)
      }
      sortedPetals.sort((a, b) => a.depth - b.depth)

      // Draw rear petals
      let splitIdx = 0
      while (splitIdx < sortedPetals.length && sortedPetals[splitIdx].depth < 0) {
        const { spec, whorlBloom } = sortedPetals[splitIdx++]
        drawPetal(spec, whorlBloom, cx, cy, scale, sway)
      }

      // Draw tight swirling spiral bud core inside the rose cup
      drawCenterBud(cx, cy, scale, bloom, elapsed)

      // Draw front cradling petals overlapping the bud base
      for (let i = splitIdx; i < sortedPetals.length; i++) {
        const { spec, whorlBloom } = sortedPetals[i]
        drawPetal(spec, whorlBloom, cx, cy, scale, sway)
      }

      // 3) Soft drifting glow particles
      updateAndDrawParticles(dt, cx, cy, scale, bloom)

      // 4) Single-pass downscaled glow composite (zero per-glyph shadowBlur!)
      glowCtx.setTransform(1, 0, 0, 1, 0, 0)
      glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height)
      if (supportsFilter) {
        glowCtx.filter = 'blur(5px)'
        glowCtx.drawImage(sceneCanvas, 0, 0, glowCanvas.width, glowCanvas.height)
        glowCtx.filter = 'none'
      } else {
        glowCtx.globalAlpha = 0.45
        glowCtx.drawImage(sceneCanvas, -1, 0, glowCanvas.width, glowCanvas.height)
        glowCtx.drawImage(sceneCanvas, 1, 0, glowCanvas.width, glowCanvas.height)
        glowCtx.drawImage(sceneCanvas, 0, -1, glowCanvas.width, glowCanvas.height)
        glowCtx.drawImage(sceneCanvas, 0, 1, glowCanvas.width, glowCanvas.height)
        glowCtx.globalAlpha = 1
      }

      // 5) Final composite onto visible canvas
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(bgCanvas, 0, 0, width, height)

      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.62
      ctx.drawImage(glowCanvas, 0, 0, width, height)

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(sceneCanvas, 0, 0, width, height)
    }

    resize()
    window.addEventListener('resize', resize)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerdown', onPointerDown)
    rafId = requestAnimationFrame(renderFrame)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerdown', onPointerDown)
      reducedMotionQuery.removeEventListener('change', onMotionChange)
    }
  }, [])

  return (
    <main
      className="rose-scene"
      aria-label="Interactive rose made from the words I love you in many languages"
    >
      <canvas ref={canvasRef} className="rose-canvas" aria-hidden="true" />
      <p ref={hintRef} className="rose-hint">
        Slide cursor or touch to bloom
      </p>
    </main>
  )
}
