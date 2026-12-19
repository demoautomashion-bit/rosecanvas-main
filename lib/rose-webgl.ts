import { buildPhraseAtlas } from '@/lib/rose-phrases'

export interface RoseSceneStats {
  phraseCount: number
  languageCount: number
}

export interface RoseViewState {
  bloom: number
  zoom: number
  panX: number
  panY: number
  yawOffset: number
  pitchOffset: number
  time: number
}

interface PetalDef {
  whorl: number
  azimuth: number
  baseRadius: number
  baseY: number
  height: number
  maxWidth: number
  cupDepth: number
  closedFlare: number
  openFlare: number
  lipCurl: number
  waveSeed: number
  phraseTarget: number
  whorlT: number
}

interface SingleLeafDef {
  stemT: number
  side: -1 | 1
  len: number
  maxWidth: number
  tipDx: number
  tipDy: number
  archHeight: number
  curveZ: number
  phase: number
  brightBoost: number
  phraseTarget: number
}

interface Vec3 {
  x: number
  y: number
  z: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Deterministic fast PRNG so the 22,000 phrases distribute organically with zero flicker */
function createRng(seed = 20261219) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

/** Graceful slender S-curved stem matching the classic long-stem rose silhouette */
function evaluateStemPos(t: number): Vec3 {
  return {
    x: Math.sin(t * Math.PI * 1.05) * -0.062 + Math.pow(t, 1.58) * 0.165,
    y: 0.21 - t * 1.46,
    z: Math.sin(t * Math.PI) * 0.032,
  }
}

function evaluateStemRadius(t: number): number {
  return lerp(0.034, 0.0055, Math.pow(t, 0.72))
}

function evaluateStemTangent(t: number): Vec3 {
  const eps = 0.002
  const a = evaluateStemPos(Math.max(0, t - eps))
  const b = evaluateStemPos(Math.min(1, t + eps))
  return normalize({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z })
}

/**
 * 28 overlapping 3D cupped rose petals in 5 staggered whorls.
 * Viewed in side-profile, whorls form a tall lush goblet bud at low bloom
 * and unfurl gracefully outward with curled blush-white rims at high bloom.
 */
function buildPetalDefs(): PetalDef[] {
  const whorls = [
    {
      count: 5,
      baseRadius: 0.055,
      baseY: 0.24,
      height: 0.78,
      maxWidth: 0.34,
      cupDepth: 0.12,
      closedFlare: -0.08,
      openFlare: 0.22,
      lipCurl: 0.10,
      phase: 0.2,
      phraseEach: 480,
      whorlT: 0.0,
    },
    {
      count: 5,
      baseRadius: 0.082,
      baseY: 0.23,
      height: 0.80,
      maxWidth: 0.44,
      cupDepth: 0.16,
      closedFlare: 0.02,
      openFlare: 0.42,
      lipCurl: 0.16,
      phase: 0.86,
      phraseEach: 560,
      whorlT: 0.22,
    },
    {
      count: 6,
      baseRadius: 0.108,
      baseY: 0.22,
      height: 0.79,
      maxWidth: 0.50,
      cupDepth: 0.18,
      closedFlare: 0.11,
      openFlare: 0.64,
      lipCurl: 0.22,
      phase: 0.44,
      phraseEach: 610,
      whorlT: 0.45,
    },
    {
      count: 6,
      baseRadius: 0.130,
      baseY: 0.21,
      height: 0.75,
      maxWidth: 0.55,
      cupDepth: 0.20,
      closedFlare: 0.20,
      openFlare: 0.86,
      lipCurl: 0.28,
      phase: 1.02,
      phraseEach: 640,
      whorlT: 0.68,
    },
    {
      count: 6,
      baseRadius: 0.145,
      baseY: 0.20,
      height: 0.69,
      maxWidth: 0.58,
      cupDepth: 0.20,
      closedFlare: 0.28,
      openFlare: 1.08,
      lipCurl: 0.34,
      phase: 0.12,
      phraseEach: 630,
      whorlT: 0.90,
    },
  ]

  const out: PetalDef[] = []
  let idx = 0
  for (let wi = 0; wi < whorls.length; wi++) {
    const w = whorls[wi]
    for (let i = 0; i < w.count; i++) {
      const jitter = Math.sin(i * 4.7 + wi * 2.9) * 0.08
      out.push({
        whorl: wi,
        azimuth: (i / w.count) * Math.PI * 2 + w.phase + jitter,
        baseRadius: w.baseRadius,
        baseY: w.baseY,
        height: w.height * (0.95 + Math.sin(i * 3.1 + wi) * 0.055),
        maxWidth: w.maxWidth * (0.94 + Math.cos(i * 2.7 + wi * 1.4) * 0.06),
        cupDepth: w.cupDepth,
        closedFlare: w.closedFlare,
        openFlare: w.openFlare,
        lipCurl: w.lipCurl,
        waveSeed: idx++ * 1.37,
        phraseTarget: w.phraseEach,
        whorlT: w.whorlT,
      })
    }
  }
  return out
}

/**
 * 3 STRICTLY SINGLE curved rose leaves (no compound/trifoliate weed clusters):
 *   1. Upper-right broad arched leaf pointing slightly down-right
 *   2. Mid-left broad arched leaf pointing slightly down-left
 *   3. Lower-right smaller sleek leaf sweeping smoothly upward-right
 */
const SINGLE_LEAF_DEFS: readonly SingleLeafDef[] = [
  {
    stemT: 0.19,
    side: 1,
    len: 0.64,
    maxWidth: 0.28,
    tipDx: 0.62,
    tipDy: -0.15,
    archHeight: 0.19,
    curveZ: 0.075,
    phase: 0.4,
    brightBoost: 1.0,
    phraseTarget: 1180,
  },
  {
    stemT: 0.46,
    side: -1,
    len: 0.60,
    maxWidth: 0.24,
    tipDx: -0.58,
    tipDy: -0.14,
    archHeight: 0.17,
    curveZ: 0.068,
    phase: 1.8,
    brightBoost: 0.96,
    phraseTarget: 1060,
  },
  {
    stemT: 0.72,
    side: 1,
    len: 0.34,
    maxWidth: 0.135,
    tipDx: 0.28,
    tipDy: 0.21,
    archHeight: 0.075,
    curveZ: 0.04,
    phase: 3.1,
    brightBoost: 1.24,
    phraseTarget: 540,
  },
]

/** Evaluate a point on a 3D cupped petal surface (u ∈ [-1,1], v ∈ [0,1]) in resting rosebud shape */
function evaluatePetalRest(p: PetalDef, u: number, v: number): Vec3 {
  const cosA = Math.cos(p.azimuth)
  const sinA = Math.sin(p.azimuth)

  // Rounded goblet profile: swells outward smoothly around v=0.45, hugs inward near top lip v=0.92
  const belly = Math.sin(Math.pow(v, 0.74) * Math.PI * 0.96)
  const shoulderWidth =
    p.maxWidth *
    Math.pow(Math.sin(Math.pow(v, 0.66) * Math.PI), 0.62) *
    (0.32 + 0.68 * smoothstep(0, 0.34, v))

  // Scalloped soft crest along the upper edge for organic rose silhouette
  const crestWave =
    Math.pow(v, 3.0) *
    (Math.cos(u * Math.PI * 0.5) * 0.045 + Math.sin(u * 4.5 + p.waveSeed) * 0.018)

  const localHeight = v * p.height + crestWave

  // Cupped cylindrical wrapping around the rose core + slight rolled rim lip
  const radialBase = p.baseRadius + belly * (0.14 + p.whorl * 0.036)
  const closedShift = Math.sin(p.closedFlare) * v * p.height * 0.42
  const rimCurve = v > 0.78 ? Math.pow((v - 0.78) / 0.22, 2) * 0.038 * (1 - 0.4 * u * u) : 0
  const cupIndent = -u * u * p.cupDepth * Math.sin(v * Math.PI * 0.9)

  // Slightly curve horizontally around the rose axis (makes overlapping petals hug cleanly)
  const wrapAngle = (u * 0.5 * shoulderWidth) / Math.max(0.18, radialBase + 0.08)
  const r = Math.max(0.02, radialBase + closedShift + rimCurve + cupIndent)
  const finalAz = p.azimuth + wrapAngle

  return {
    x: Math.cos(finalAz) * r,
    y: p.baseY + localHeight,
    z: Math.sin(finalAz) * r + (cosA - cosA + sinA - sinA),
  }
}

/**
 * Evaluate a point on a SINGLE curved arched rose leaf blade.
 *   u ∈ [0, 1]: base at stem -> sharp pointed tip
 *   w ∈ [-1, 1]: lower curved margin -> upper rounded arch crest
 */
function evaluateSingleLeaf(leaf: SingleLeafDef, u: number, w: number): Vec3 {
  const anchor = evaluateStemPos(leaf.stemT)
  const dirX = leaf.tipDx
  const dirY = leaf.tipDy

  // Smooth arched spine curve from stem attachment to tip
  const arch = Math.sin(u * Math.PI) * leaf.archHeight
  const midX = anchor.x + dirX * u
  const midY = anchor.y + dirY * u + arch * 0.45
  const midZ = anchor.z + Math.sin(u * Math.PI) * leaf.curveZ

  // Tangent perpendicular in XY for clean broad blade thickness
  const spineLen = Math.hypot(dirX, dirY) || 1
  const nx = (-dirY / spineLen) * leaf.side
  const ny = (dirX / spineLen) * leaf.side

  // Classic single rose-leaf width envelope: rounded swelling body -> sharp pointed tip
  const env = Math.pow(Math.sin(Math.pow(u, 0.72) * Math.PI), 0.74)
  // Upper side swells higher into a graceful arch; lower side stays tauter
  const asym = w > 0 ? 1.18 : 0.76
  const bladeOffset = w * leaf.maxWidth * 0.5 * env * asym

  // Subtle V-fold curvature along the center midrib
  const midribFold = (1 - Math.abs(w)) * env * 0.022

  return {
    x: midX + nx * bladeOffset,
    y: midY + ny * bladeOffset,
    z: midZ + midribFold - Math.abs(w) * env * 0.015,
  }
}

const BG_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`

const BG_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uResolution;
uniform float uTime;
void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 roseCenter = vec2(0.5, 0.64);
  vec2 dRose = (uv - roseCenter) * vec2(aspect, 1.0);
  float rRose = length(dRose);

  vec2 stemCenter = vec2(0.5, 0.34);
  vec2 dStem = (uv - stemCenter) * vec2(aspect, 1.0);
  float rStem = length(dStem);

  vec3 col = mix(vec3(0.012, 0.004, 0.020), vec3(0.042, 0.010, 0.056), smoothstep(0.0, 1.0, uv.y));
  // Subtle cosmic violet nebula glow
  float neb = exp(-pow(length((uv - vec2(0.56, 0.44)) * vec2(aspect * 0.72, 1.1)), 2.0) * 3.0);
  col += vec3(0.060, 0.016, 0.082) * neb * (0.88 + 0.12 * sin(uTime * 0.35));

  // Soft velvet aura behind the rose head
  col += vec3(0.18, 0.022, 0.095) * exp(-rRose * rRose * 7.5);
  col += vec3(0.02, 0.11, 0.065) * exp(-rStem * rStem * 9.0);

  // Delicate vignette
  float vig = smoothstep(1.15, 0.25, length((uv - 0.5) * vec2(aspect * 0.65, 1.0)));
  col *= mix(0.65, 1.0, vig);

  fragColor = vec4(col, 1.0);
}
`

const SHARED_TRANSFORM_GLSL = `
vec3 applyRoseMotion(vec3 p, vec4 meta, float bloom, float time, out float flareAmount) {
  float kind = meta.x;
  float az = meta.y;
  float v = meta.z;
  float whorlT = meta.w;

  flareAmount = 0.0;
  vec3 outP = p;

  if (kind < 0.5) {
    // 3D petal hinge unfolding outward around the rose collar
    float stagger = smoothstep(whorlT * 0.42, 1.0, bloom);
    float maxFlare = mix(0.18, 0.92, whorlT);
    float bend = stagger * maxFlare * pow(max(0.0, v), 0.88);
    flareAmount = stagger;

    vec2 radDir = vec2(cos(az), sin(az));
    vec3 pivot = vec3(radDir.x * 0.075, 0.22, radDir.y * 0.075);
    vec3 rel = p - pivot;
    float radial = dot(rel.xz, radDir);
    vec2 tangComp = rel.xz - radDir * radial;

    float c = cos(bend);
    float s = sin(bend);
    float newRadial = radial * c + rel.y * s;
    float newY = -radial * s + rel.y * c;

    // Gentle outward lip roll at full bloom
    float curl = max(0.0, v - 0.66) / 0.34;
    newRadial += curl * curl * stagger * (0.045 + 0.09 * whorlT);
    newY -= curl * curl * stagger * (0.025 + 0.045 * whorlT);

    // Subtle organic breathing
    float breath = sin(time * 0.95 + az * 1.5 + whorlT * 2.0) * 0.008 * v;
    newRadial += breath;

    outP = pivot + vec3(radDir.x * newRadial + tangComp.x, newY, radDir.y * newRadial + tangComp.y);
  } else if (kind < 1.5) {
    // Sepals flare gently wider as rose opens
    float droop = bloom * 0.20 * v;
    vec2 radDir = normalize(p.xz + vec2(0.0001));
    outP.xz += radDir * droop * 0.25;
    outP.y -= droop * 0.30;
  } else {
    // Stem (kind=2) and single leaves (kind=3) sway together smoothly
    float hFactor = smoothstep(-1.25, 0.22, p.y);
    float sway = sin(time * 0.78) * 0.018 * hFactor;
    float leafFlutter = (kind > 2.5) ? sin(time * 1.25 + az) * 0.012 * v : 0.0;
    outP.x += sway;
    outP.y += leafFlutter;
  }

  return outP;
}

vec3 rotateView(vec3 p, float yaw, float pitch) {
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 r = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);

  float cp = cos(pitch);
  float sp = sin(pitch);
  return vec3(r.x, r.y * cp - r.z * sp, r.y * sp + r.z * cp);
}
`

const BACKING_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aMeta;

uniform float uBloom;
uniform float uTime;
uniform float uZoom;
uniform vec2 uPan;
uniform float uYaw;
uniform float uPitch;
uniform float uAspect;

out vec4 vColor;
out float vEdge;

${SHARED_TRANSFORM_GLSL}

void main() {
  float flare = 0.0;
  vec3 world = applyRoseMotion(aPos, aMeta, uBloom, uTime, flare);
  // Tuck backing surface slightly behind phrase layer to eliminate z-fighting
  world -= aNormal * 0.0055;

  // Apply gentle whole-scene camera orbit
  vec3 v = rotateView(world - vec3(0.0, -0.08, 0.0), uYaw, uPitch);
  // Subtle perspective projection
  float zDist = 4.6 - v.z;
  float persp = 4.6 / max(1.0, zDist);

  vec2 ndc;
  ndc.y = (v.y * persp * 0.78 + uPan.y) * uZoom;
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x) * uZoom;

  // Convert eye depth to [0,1] NDC z
  float zNdc = clamp((-v.z) * 0.35 + 0.5, 0.01, 0.99);
  gl_Position = vec4(ndc, zNdc, 1.0);
  vColor = aColor;
  vEdge = aMeta.z;
}
`

const BACKING_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in float vEdge;
out vec4 fragColor;
void main() {
  fragColor = vColor;
}
`

const PHRASE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner; // [-0.5, 0.5] quad
layout(location = 1) in vec3 aAnchor;
layout(location = 2) in vec3 aRight;
layout(location = 3) in vec3 aUp;
layout(location = 4) in vec2 aSize;
layout(location = 5) in vec4 aUvRect;
layout(location = 6) in vec4 aColor;
layout(location = 7) in vec4 aMeta;

uniform float uBloom;
uniform float uTime;
uniform float uZoom;
uniform vec2 uPan;
uniform float uYaw;
uniform float uPitch;
uniform float uAspect;

out vec2 vUv;
out vec4 vColor;
out float vBoost;

${SHARED_TRANSFORM_GLSL}

void main() {
  float flare = 0.0;
  vec3 center = applyRoseMotion(aAnchor, aMeta, uBloom, uTime, flare);
  vec3 pR = applyRoseMotion(aAnchor + aRight * (aSize.x * 0.5), aMeta, uBloom, uTime, flare);
  vec3 pU = applyRoseMotion(aAnchor + aUp * (aSize.y * 0.5), aMeta, uBloom, uTime, flare);

  vec3 localOffset = (pR - center) * (aCorner.x * 2.0) + (pU - center) * (aCorner.y * 2.0);
  vec3 world = center + localOffset;

  vec3 v = rotateView(world - vec3(0.0, -0.08, 0.0), uYaw, uPitch);
  float zDist = 4.6 - v.z;
  float persp = 4.6 / max(1.0, zDist);

  vec2 ndc;
  ndc.y = (v.y * persp * 0.78 + uPan.y) * uZoom;
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x) * uZoom;

  // Keep phrase cleanly in front of its own backing depth without bleeding through nearer petals
  float zNdc = clamp((-v.z - 0.006) * 0.35 + 0.5, 0.005, 0.985);
  gl_Position = vec4(ndc, zNdc, 1.0);

  // Atlas UV mapping (flip Y for top-down canvas coordinates)
  vec2 qt = aCorner + 0.5;
  vUv = vec2(mix(aUvRect.x, aUvRect.z, qt.x), mix(aUvRect.w, aUvRect.y, qt.y));
  vColor = aColor;
  vBoost = 1.0 + 0.08 * sin(uTime * 1.4 + aMeta.y * 3.1 + aMeta.z * 7.2);
}
`

const PHRASE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
in float vBoost;

uniform sampler2D uAtlas;
uniform float uZoom;

out vec4 fragColor;

void main() {
  float texA = texture(uAtlas, vUv).a;
  // Slightly softer when zoomed out for luminous shimmer; razor crisp when zoomed in to read words
  float lo = mix(0.14, 0.30, smoothstep(1.2, 4.0, uZoom));
  float hi = mix(0.62, 0.56, smoothstep(1.2, 4.0, uZoom));
  float alpha = smoothstep(lo, hi, texA) * vColor.a;
  if (alpha < 0.05) discard;

  vec3 col = vColor.rgb * vBoost;
  fragColor = vec4(col, alpha);
}
`

const STAR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec3 aProps; // size, phase, kind (0=dust, 1=4-point diamond star)

uniform float uTime;
uniform float uZoom;
uniform vec2 uPan;
uniform float uYaw;
uniform float uPitch;
uniform float uAspect;
uniform float uDpr;

out vec4 vColor;
out float vKind;
out float vTwinkle;

vec3 rotateView(vec3 p, float yaw, float pitch) {
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 r = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
  float cp = cos(pitch);
  float sp = sin(pitch);
  return vec3(r.x, r.y * cp - r.z * sp, r.y * sp + r.z * cp);
}

void main() {
  vec3 p = aPos;
  if (aProps.z < 0.5) {
    // Gentle drift along the cosmic stardust ribbon
    p.x += sin(uTime * 0.25 + aProps.y) * 0.025;
    p.y += cos(uTime * 0.22 + aProps.y * 1.3) * 0.02;
  }

  vec3 v = rotateView(p - vec3(0.0, -0.08, 0.0), uYaw * 0.45, uPitch * 0.35);
  float zDist = 4.6 - v.z;
  float persp = 4.6 / max(1.0, zDist);

  vec2 ndc;
  ndc.y = (v.y * persp * 0.78 + uPan.y * 0.55) * mix(1.0, uZoom, 0.55);
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x * 0.55) * mix(1.0, uZoom, 0.55);

  gl_Position = vec4(ndc, 0.96, 1.0);
  float twinkle = 0.65 + 0.35 * sin(uTime * (aProps.z > 0.5 ? 2.1 : 1.1) + aProps.y * 6.283);
  gl_PointSize = aProps.x * uDpr * mix(0.85, 1.25, twinkle) * clamp(persp, 0.7, 1.4);
  vColor = aColor;
  vKind = aProps.z;
  vTwinkle = twinkle;
}
`

const STAR_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in float vKind;
in float vTwinkle;
out vec4 fragColor;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float alpha = 0.0;
  if (vKind > 0.5) {
    // Crisp 4-point diamond sparkle star matching the reference image
    float dist = length(p);
    float core = exp(-dist * dist * 16.0);
    float spikeX = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
    float spikeY = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6);
    alpha = clamp(core * 1.1 + max(spikeX, spikeY) * 0.95, 0.0, 1.0) * vTwinkle;
  } else {
    float r2 = dot(p, p);
    alpha = exp(-r2 * 4.5) * vTwinkle;
  }
  if (alpha < 0.02) discard;
  fragColor = vec4(vColor.rgb, vColor.a * alpha);
}
`

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Failed to create shader')
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader)
    gl.deleteShader(shader)
    throw new Error(`Shader compile error: ${info}`)
  }
  return shader
}

function linkProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc)
  const prog = gl.createProgram()
  if (!prog) throw new Error('Failed to create program')
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog)
    gl.deleteProgram(prog)
    throw new Error(`Program link error: ${info}`)
  }
  return prog
}

export class RoseWebGLEngine {
  private gl: WebGL2RenderingContext
  private bgProg: WebGLProgram
  private backingProg: WebGLProgram
  private phraseProg: WebGLProgram
  private starProg: WebGLProgram

  private bgVao: WebGLVertexArrayObject
  private backingVao: WebGLVertexArrayObject
  private backingVertexCount: number
  private phraseVao: WebGLVertexArrayObject
  private phraseInstanceCount: number
  private starVao: WebGLVertexArrayObject
  private starCount: number
  private atlasTex: WebGLTexture

  public readonly stats: RoseSceneStats

  // Uniform locations
  private uBgRes: WebGLUniformLocation | null
  private uBgTime: WebGLUniformLocation | null

  private uBackBloom: WebGLUniformLocation | null
  private uBackTime: WebGLUniformLocation | null
  private uBackZoom: WebGLUniformLocation | null
  private uBackPan: WebGLUniformLocation | null
  private uBackYaw: WebGLUniformLocation | null
  private uBackPitch: WebGLUniformLocation | null
  private uBackAspect: WebGLUniformLocation | null

  private uPhraseBloom: WebGLUniformLocation | null
  private uPhraseTime: WebGLUniformLocation | null
  private uPhraseZoom: WebGLUniformLocation | null
  private uPhrasePan: WebGLUniformLocation | null
  private uPhraseYaw: WebGLUniformLocation | null
  private uPhrasePitch: WebGLUniformLocation | null
  private uPhraseAspect: WebGLUniformLocation | null
  private uPhraseAtlas: WebGLUniformLocation | null

  private uStarTime: WebGLUniformLocation | null
  private uStarZoom: WebGLUniformLocation | null
  private uStarPan: WebGLUniformLocation | null
  private uStarYaw: WebGLUniformLocation | null
  private uStarPitch: WebGLUniformLocation | null
  private uStarAspect: WebGLUniformLocation | null
  private uStarDpr: WebGLUniformLocation | null

  private buffers: WebGLBuffer[] = []

  constructor(canvas: HTMLCanvasElement, fontFamily: string) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: 'high-performance',
    })
    if (!gl) {
      throw new Error('WebGL2 is not supported on this device.')
    }
    this.gl = gl

    // Compile shader programs
    this.bgProg = linkProgram(gl, BG_VERT, BG_FRAG)
    this.backingProg = linkProgram(gl, BACKING_VERT, BACKING_FRAG)
    this.phraseProg = linkProgram(gl, PHRASE_VERT, PHRASE_FRAG)
    this.starProg = linkProgram(gl, STAR_VERT, STAR_FRAG)

    // Uniform lookups
    this.uBgRes = gl.getUniformLocation(this.bgProg, 'uResolution')
    this.uBgTime = gl.getUniformLocation(this.bgProg, 'uTime')

    this.uBackBloom = gl.getUniformLocation(this.backingProg, 'uBloom')
    this.uBackTime = gl.getUniformLocation(this.backingProg, 'uTime')
    this.uBackZoom = gl.getUniformLocation(this.backingProg, 'uZoom')
    this.uBackPan = gl.getUniformLocation(this.backingProg, 'uPan')
    this.uBackYaw = gl.getUniformLocation(this.backingProg, 'uYaw')
    this.uBackPitch = gl.getUniformLocation(this.backingProg, 'uPitch')
    this.uBackAspect = gl.getUniformLocation(this.backingProg, 'uAspect')

    this.uPhraseBloom = gl.getUniformLocation(this.phraseProg, 'uBloom')
    this.uPhraseTime = gl.getUniformLocation(this.phraseProg, 'uTime')
    this.uPhraseZoom = gl.getUniformLocation(this.phraseProg, 'uZoom')
    this.uPhrasePan = gl.getUniformLocation(this.phraseProg, 'uPan')
    this.uPhraseYaw = gl.getUniformLocation(this.phraseProg, 'uYaw')
    this.uPhrasePitch = gl.getUniformLocation(this.phraseProg, 'uPitch')
    this.uPhraseAspect = gl.getUniformLocation(this.phraseProg, 'uAspect')
    this.uPhraseAtlas = gl.getUniformLocation(this.phraseProg, 'uAtlas')

    this.uStarTime = gl.getUniformLocation(this.starProg, 'uTime')
    this.uStarZoom = gl.getUniformLocation(this.starProg, 'uZoom')
    this.uStarPan = gl.getUniformLocation(this.starProg, 'uPan')
    this.uStarYaw = gl.getUniformLocation(this.starProg, 'uYaw')
    this.uStarPitch = gl.getUniformLocation(this.starProg, 'uPitch')
    this.uStarAspect = gl.getUniformLocation(this.starProg, 'uAspect')
    this.uStarDpr = gl.getUniformLocation(this.starProg, 'uDpr')

    // Build crisp 2048x2048 phrase atlas texture
    const atlas = buildPhraseAtlas(fontFamily)
    this.atlasTex = this.createAtlasTexture(atlas.canvas)

    // Background VAO (empty, uses gl_VertexID)
    this.bgVao = gl.createVertexArray()!

    // Build 3D rose geometry + 22,000 instanced phrases
    const petals = buildPetalDefs()
    const backing = this.buildBackingGeometry(petals)
    this.backingVao = backing.vao
    this.backingVertexCount = backing.count

    const phrases = this.buildPhraseInstances(petals, atlas.entries)
    this.phraseVao = phrases.vao
    this.phraseInstanceCount = phrases.count

    const stars = this.buildStarsAndDust()
    this.starVao = stars.vao
    this.starCount = stars.count

    this.stats = {
      phraseCount: this.phraseInstanceCount,
      languageCount: atlas.entries.length,
    }

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.BLEND)
  }

  private createAtlasTexture(canvas: HTMLCanvasElement): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    const aniso =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
    if (aniso) {
      const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso))
    }
    return tex
  }

  /** Build solid depth-writing dark velvet backing meshes behind petals, sepals, stem & 3 single leaves */
  private buildBackingGeometry(petals: PetalDef[]): { vao: WebGLVertexArrayObject; count: number } {
    const data: number[] = [] // pos(3), normal(3), color(4), meta(4) = 14 floats/vertex

    const pushVert = (
      p: Vec3,
      n: Vec3,
      r: number,
      g: number,
      b: number,
      a: number,
      kind: number,
      az: number,
      v: number,
      whorlT: number,
    ) => {
      data.push(p.x, p.y, p.z, n.x, n.y, n.z, r, g, b, a, kind, az, v, whorlT)
    }

    const pushQuad = (
      p00: Vec3,
      p10: Vec3,
      p11: Vec3,
      p01: Vec3,
      n: Vec3,
      c0: [number, number, number, number],
      c1: [number, number, number, number],
      meta0: [number, number, number, number],
      meta1: [number, number, number, number],
    ) => {
      pushVert(p00, n, c0[0], c0[1], c0[2], c0[3], meta0[0], meta0[1], meta0[2], meta0[3])
      pushVert(p10, n, c0[0], c0[1], c0[2], c0[3], meta0[0], meta0[1], meta0[2], meta0[3])
      pushVert(p11, n, c1[0], c1[1], c1[2], c1[3], meta1[0], meta1[1], meta1[2], meta1[3])

      pushVert(p00, n, c0[0], c0[1], c0[2], c0[3], meta0[0], meta0[1], meta0[2], meta0[3])
      pushVert(p11, n, c1[0], c1[1], c1[2], c1[3], meta1[0], meta1[1], meta1[2], meta1[3])
      pushVert(p01, n, c1[0], c1[1], c1[2], c1[3], meta1[0], meta1[1], meta1[2], meta1[3])
    }

    // Petals backing (deep velvety burgundy-magenta so rear petals occlude cleanly)
    const uSegs = 8
    const vSegs = 10
    for (const p of petals) {
      for (let iv = 0; iv < vSegs; iv++) {
        const v0 = iv / vSegs
        const v1 = (iv + 1) / vSegs
        const shade0 = lerp(0.10, 0.24 + p.whorlT * 0.08, v0)
        const shade1 = lerp(0.10, 0.24 + p.whorlT * 0.08, v1)
        const c0: [number, number, number, number] = [shade0 * 0.85, shade0 * 0.08, shade0 * 0.34, 0.96]
        const c1: [number, number, number, number] = [shade1 * 0.96, shade1 * 0.14, shade1 * 0.44, 0.96]
        for (let iu = 0; iu < uSegs; iu++) {
          const u0 = lerp(-1, 1, iu / uSegs)
          const u1 = lerp(-1, 1, (iu + 1) / uSegs)
          const p00 = evaluatePetalRest(p, u0, v0)
          const p10 = evaluatePetalRest(p, u1, v0)
          const p11 = evaluatePetalRest(p, u1, v1)
          const p01 = evaluatePetalRest(p, u0, v1)
          const n = normalize(
            cross(
              { x: p10.x - p00.x, y: p10.y - p00.y, z: p10.z - p00.z },
              { x: p01.x - p00.x, y: p01.y - p00.y, z: p01.z - p00.z },
            ),
          )
          // Ensure normal points outward from rose axis
          if (n.x * p00.x + n.z * p00.z < 0) {
            n.x = -n.x
            n.y = -n.y
            n.z = -n.z
          }
          pushQuad(
            p00,
            p10,
            p11,
            p01,
            n,
            c0,
            c1,
            [0, p.azimuth, v0, p.whorlT],
            [0, p.azimuth, v1, p.whorlT],
          )
        }
      }
    }

    // Stem dark emerald core tube
    const stemSegs = 28
    const radialSegs = 8
    for (let i = 0; i < stemSegs; i++) {
      const t0 = i / stemSegs
      const t1 = (i + 1) / stemSegs
      const c0 = evaluateStemPos(t0)
      const c1 = evaluateStemPos(t1)
      const r0 = evaluateStemRadius(t0) * 0.9
      const r1 = evaluateStemRadius(t1) * 0.9
      for (let j = 0; j < radialSegs; j++) {
        const a0 = (j / radialSegs) * Math.PI * 2
        const a1 = ((j + 1) / radialSegs) * Math.PI * 2
        const p00 = { x: c0.x + Math.cos(a0) * r0, y: c0.y, z: c0.z + Math.sin(a0) * r0 }
        const p10 = { x: c0.x + Math.cos(a1) * r0, y: c0.y, z: c0.z + Math.sin(a1) * r0 }
        const p11 = { x: c1.x + Math.cos(a1) * r1, y: c1.y, z: c1.z + Math.sin(a1) * r1 }
        const p01 = { x: c1.x + Math.cos(a0) * r1, y: c1.y, z: c1.z + Math.sin(a0) * r1 }
        const n = normalize({ x: Math.cos((a0 + a1) * 0.5), y: 0, z: Math.sin((a0 + a1) * 0.5) })
        pushQuad(
          p00,
          p10,
          p11,
          p01,
          n,
          [0.02, 0.14, 0.075, 0.96],
          [0.02, 0.18, 0.095, 0.96],
          [2, 0, t0, 0],
          [2, 0, t1, 0],
        )
      }
    }

    // 3 single leaves dark emerald backing blades
    const luSegs = 12
    const lwSegs = 6
    for (const leaf of SINGLE_LEAF_DEFS) {
      for (let iu = 0; iu < luSegs; iu++) {
        const u0 = iu / luSegs
        const u1 = (iu + 1) / luSegs
        for (let iw = 0; iw < lwSegs; iw++) {
          const w0 = lerp(-1, 1, iw / lwSegs)
          const w1 = lerp(-1, 1, (iw + 1) / lwSegs)
          const p00 = evaluateSingleLeaf(leaf, u0, w0)
          const p10 = evaluateSingleLeaf(leaf, u1, w0)
          const p11 = evaluateSingleLeaf(leaf, u1, w1)
          const p01 = evaluateSingleLeaf(leaf, u0, w1)
          const n: Vec3 = { x: 0, y: 0, z: 1 }
          const bright0 = 0.07 + smoothstep(-0.2, 1.0, w0) * 0.12
          const bright1 = 0.07 + smoothstep(-0.2, 1.0, w1) * 0.12
          pushQuad(
            p00,
            p10,
            p11,
            p01,
            n,
            [bright0 * 0.18, bright0 * 0.95, bright0 * 0.52, 0.94],
            [bright1 * 0.20, bright1 * 1.05, bright1 * 0.60, 0.94],
            [3, leaf.phase, u0, 0],
            [3, leaf.phase, u1, 0],
          )
        }
      }
    }

    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()!
    this.buffers.push(vbo)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)

    const stride = 14 * 4
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 6 * 4)
    gl.enableVertexAttribArray(3)
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 10 * 4)

    return { vao, count: data.length / 14 }
  }

  /** Build ~22,000 crisp GPU-instanced phrase quads across petals, calyx, sepals, stem & 3 single leaves */
  private buildPhraseInstances(
    petals: PetalDef[],
    atlasEntries: ReturnType<typeof buildPhraseAtlas>['entries'],
  ): { vao: WebGLVertexArrayObject; count: number } {
    const rng = createRng(424242)
    const instanceData: number[] = [] // 23 floats per instance
    let langCursor = 0

    const pushInstance = (
      anchor: Vec3,
      right: Vec3,
      up: Vec3,
      height: number,
      r: number,
      g: number,
      b: number,
      a: number,
      kind: number,
      az: number,
      vParam: number,
      whorlT: number,
    ) => {
      const entry = atlasEntries[langCursor++ % atlasEntries.length]
      const width = height * entry.aspect
      instanceData.push(
        anchor.x,
        anchor.y,
        anchor.z,
        right.x,
        right.y,
        right.z,
        up.x,
        up.y,
        up.z,
        width,
        height,
        entry.u0,
        entry.v0,
        entry.u1,
        entry.v1,
        r,
        g,
        b,
        a,
        kind,
        az,
        vParam,
        whorlT,
      )
    }

    // 1) ROSE PETALS (~16,400 phrase instances flowing vertically/curved up each cupped petal!)
    for (const p of petals) {
      const cols = 16
      const rows = Math.max(18, Math.round(p.phraseTarget / cols))
      for (let row = 0; row < rows; row++) {
        const vBase = (row + 0.5) / rows
        for (let col = 0; col < cols; col++) {
          const uBase = lerp(-0.94, 0.94, (col + 0.5) / cols)
          const u = clamp(uBase + (rng() - 0.5) * 0.08, -0.97, 0.97)
          const v = clamp(vBase + (rng() - 0.5) * 0.032, 0.02, 0.995)

          const pos = evaluatePetalRest(p, u, v)
          const pUp = evaluatePetalRest(p, u, Math.min(1, v + 0.025))
          const pSide = evaluatePetalRest(p, clamp(u + 0.03, -1, 1), v)

          // Phrases run gracefully along the vertical petal curve (matching reference shimmering texture)
          let rightDir = normalize({ x: pUp.x - pos.x, y: pUp.y - pos.y, z: pUp.z - pos.z })
          let sideDir = normalize({ x: pSide.x - pos.x, y: pSide.y - pos.y, z: pSide.z - pos.z })
          let normal = normalize(cross(rightDir, sideDir))
          // Ensure outward facing normal
          if (normal.x * pos.x + normal.z * pos.z < 0) {
            normal = { x: -normal.x, y: -normal.y, z: -normal.z }
            sideDir = { x: -sideDir.x, y: -sideDir.y, z: -sideDir.z }
          }
          // Slightly lift forward from backing surface
          pos.x += normal.x * 0.002
          pos.y += normal.y * 0.002
          pos.z += normal.z * 0.002

          // Rich magenta/crimson petal body -> bright luminous blush-white curled top lip!
          const rim = smoothstep(0.68, 0.99, v)
          const sideEdge = Math.pow(Math.abs(u), 2.2) * smoothstep(0.2, 0.9, v)
          const coreGlow = 0.52 + 0.48 * p.whorlT
          const sparkle = 0.85 + rng() * 0.30

          const r = clamp((lerp(0.62, 1.0, v * 0.85) * coreGlow + rim * 0.55 + sideEdge * 0.22) * sparkle, 0, 1.0)
          const g = clamp((lerp(0.08, 0.24, v) + rim * 0.72 + sideEdge * 0.24) * sparkle, 0, 1.0)
          const b = clamp((lerp(0.28, 0.52, v) + rim * 0.62 + sideEdge * 0.22) * sparkle, 0, 1.0)
          const alpha = clamp(0.72 + rim * 0.28 + rng() * 0.14, 0.55, 1.0)

          // Crisp readable phrase height (tiny from far away, super clear when zoomed 4x-8x!)
          const h = lerp(0.0085, 0.0115, rng()) * (0.9 + rim * 0.2)
          pushInstance(pos, rightDir, sideDir, h, r, g, b, alpha, 0, p.azimuth, v, p.whorlT)
        }
      }
    }

    // 2) CALYX COLLAR & 5 SLENDER POINTED SEPALS (~1,020 bright mint-white instances)
    for (let i = 0; i < 240; i++) {
      const a = (i / 240) * Math.PI * 2 + (rng() - 0.5) * 0.08
      const v = rng()
      const rad = lerp(0.042, 0.095, v)
      const pos: Vec3 = {
        x: Math.cos(a) * rad,
        y: lerp(0.18, 0.245, v),
        z: Math.sin(a) * rad,
      }
      const right = normalize({ x: -Math.sin(a), y: 0.08, z: Math.cos(a) })
      const up: Vec3 = { x: 0, y: 1, z: 0 }
      pushInstance(
        pos,
        right,
        up,
        0.011,
        lerp(0.55, 0.96, v),
        1.0,
        lerp(0.76, 0.96, v),
        0.95,
        1,
        a,
        v * 0.3,
        0,
      )
    }

    const sepalAngles = [Math.PI * 0.98, Math.PI * 0.68, Math.PI * 0.48, Math.PI * 0.28, 0.04]
    for (const sAz of sepalAngles) {
      const len = sAz > 0.2 && sAz < 2.9 ? 0.26 : 0.34
      const dirX = Math.cos(sAz)
      const dirZ = Math.sin(sAz) * 0.55
      const count = 156
      for (let i = 0; i < count; i++) {
        const t = i / count
        const archY = Math.sin(t * Math.PI) * 0.032 - t * t * 0.11
        const spread = (rng() - 0.5) * lerp(0.055, 0.008, t)
        const pos: Vec3 = {
          x: dirX * (0.045 + t * len),
          y: 0.21 + archY + spread * 0.45,
          z: dirZ * (0.045 + t * len) + spread,
        }
        const right = normalize({ x: dirX, y: -0.25 * t, z: dirZ })
        const up: Vec3 = { x: 0, y: 1, z: 0 }
        const tipGlow = smoothstep(0.3, 1.0, t)
        pushInstance(
          pos,
          right,
          up,
          lerp(0.010, 0.0075, t),
          lerp(0.42, 0.92, tipGlow),
          1.0,
          lerp(0.68, 0.94, tipGlow),
          0.92,
          1,
          sAz,
          t,
          0,
        )
      }
    }

    // 3) TAPERED S-CURVED STEM (~1,800 glowing emerald-mint-white phrase instances)
    const stemCount = 1800
    for (let i = 0; i < stemCount; i++) {
      const t = (i + rng() * 0.5) / stemCount
      const c = evaluateStemPos(t)
      const r = evaluateStemRadius(t)
      const a = rng() * Math.PI * 2
      const tan = evaluateStemTangent(t)
      const radial: Vec3 = { x: Math.cos(a), y: 0, z: Math.sin(a) }
      const around = normalize(cross(tan, radial))

      const pos: Vec3 = {
        x: c.x + radial.x * (r + 0.002),
        y: c.y,
        z: c.z + radial.z * (r + 0.002),
      }
      // Sunlit front/left edge glows pale mint-white; shaded side stays rich emerald
      const lit = 0.5 + 0.5 * Math.sin(a + 1.0)
      const bottomBright = smoothstep(0.68, 1.0, t) * 0.4
      pushInstance(
        pos,
        tan,
        around,
        lerp(0.0095, 0.0068, t),
        clamp(lerp(0.08, 0.72, lit) + bottomBright, 0, 1),
        clamp(lerp(0.58, 1.0, lit) + bottomBright * 0.4, 0, 1),
        clamp(lerp(0.32, 0.88, lit) + bottomBright * 0.5, 0, 1),
        0.92,
        2,
        a,
        t,
        0,
      )
    }

    // 4) 3 SINGLE ICONIC CURVED ROSE LEAVES (~2,780 curved row phrase instances)
    for (const leaf of SINGLE_LEAF_DEFS) {
      const rows = Math.round(Math.sqrt(leaf.phraseTarget * 0.65))
      const perRow = Math.round(leaf.phraseTarget / rows)
      for (let rw = 0; rw < rows; rw++) {
        const wBase = lerp(-0.96, 0.96, (rw + 0.5) / rows)
        for (let ci = 0; ci < perRow; ci++) {
          const u = clamp((ci + 0.5 + (rng() - 0.5) * 0.55) / perRow, 0.015, 0.992)
          const w = clamp(wBase + (rng() - 0.5) * 0.07, -0.98, 0.98)

          const pos = evaluateSingleLeaf(leaf, u, w)
          const pNext = evaluateSingleLeaf(leaf, Math.min(1, u + 0.03), w)
          const pUp = evaluateSingleLeaf(leaf, u, clamp(w + 0.08, -1, 1))

          const right = normalize({
            x: (pNext.x - pos.x) * leaf.side,
            y: (pNext.y - pos.y) * leaf.side,
            z: (pNext.z - pos.z) * leaf.side,
          })
          const up = normalize({ x: pUp.x - pos.x, y: pUp.y - pos.y, z: pUp.z - pos.z })
          // Push slightly forward toward camera above leaf backing mesh
          pos.z += 0.004

          // Lush shading: bright pure mint-white upper curved crest & tip, rich emerald lower body
          const crest = smoothstep(0.15, 0.98, w)
          const tip = smoothstep(0.55, 1.0, u)
          const shimmer = 0.85 + rng() * 0.28
          const boost = leaf.brightBoost

          const cr = clamp((lerp(0.12, 0.78, crest) + tip * 0.42) * boost * shimmer, 0, 1.0)
          const cg = clamp((lerp(0.66, 1.0, crest) + tip * 0.22) * boost * shimmer, 0, 1.0)
          const cb = clamp((lerp(0.36, 0.88, crest) + tip * 0.34) * boost * shimmer, 0, 1.0)
          const alpha = clamp(0.78 + crest * 0.22, 0.65, 1.0)

          const h = lerp(0.0085, 0.0115, rng()) * (leaf.len < 0.45 ? 0.88 : 1.0)
          pushInstance(pos, right, up, h, cr, cg, cb, alpha, 3, leaf.phase, u, 0)
        }
      }
    }

    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)

    // Base quad corners (two triangles)
    const quadVerts = new Float32Array([
      -0.5, -0.5,
       0.5, -0.5,
       0.5,  0.5,
      -0.5, -0.5,
       0.5,  0.5,
      -0.5,  0.5,
    ])
    const quadVbo = gl.createBuffer()!
    this.buffers.push(quadVbo)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo)
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    const instVbo = gl.createBuffer()!
    this.buffers.push(instVbo)
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(instanceData), gl.STATIC_DRAW)

    const stride = 23 * 4
    const bindInst = (loc: number, size: number, offsetFloats: number) => {
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offsetFloats * 4)
      gl.vertexAttribDivisor(loc, 1)
    }
    bindInst(1, 3, 0) // aAnchor
    bindInst(2, 3, 3) // aRight
    bindInst(3, 3, 6) // aUp
    bindInst(4, 2, 9) // aSize
    bindInst(5, 4, 11) // aUvRect
    bindInst(6, 4, 15) // aColor
    bindInst(7, 4, 19) // aMeta

    return { vao, count: instanceData.length / 23 }
  }

  /** Swirling pink-white cosmic stardust ribbon + crisp 4-point diamond stars */
  private buildStarsAndDust(): { vao: WebGLVertexArrayObject; count: number } {
    const rng = createRng(991177)
    const data: number[] = [] // pos(3), color(4), props(3) = 10 floats

    // Subtle S-curved stardust ribbon sweeping behind the rose (matching reference image!)
    const dustCount = 1900
    for (let i = 0; i < dustCount; i++) {
      const t = i / dustCount
      // Sweeping arc around the rose head & trailing downward-right
      const angle = t * Math.PI * 1.95 + 0.55
      const xBase = Math.cos(angle) * lerp(0.86, 1.35, t) * (t > 0.55 ? -0.9 : 0.72) + (t - 0.35) * 0.45
      const yBase = lerp(0.95, -0.58, t) + Math.sin(t * Math.PI * 2.2) * 0.14
      const spread = (rng() - 0.5) * (0.06 + 0.16 * Math.pow(rng(), 2))
      const x = xBase + spread
      const y = yBase + (rng() - 0.5) * 0.11
      const z = -0.35 - rng() * 0.35

      const pink = rng() < 0.55
      const r = pink ? 0.96 : 0.92
      const g = pink ? 0.68 : 0.88
      const b = pink ? 0.88 : 1.0
      const a = 0.20 + Math.pow(rng(), 2) * 0.65
      const size = 1.6 + Math.pow(rng(), 3) * 3.4
      data.push(x, y, z, r, g, b, a, size, rng() * 6.28, 0.0)
    }

    // Crisp background micro-stars
    for (let i = 0; i < 140; i++) {
      const x = (rng() - 0.5) * 4.4
      const y = (rng() - 0.5) * 2.8
      const z = -0.55 - rng() * 0.3
      const a = 0.25 + rng() * 0.6
      const size = 1.8 + rng() * 2.8
      data.push(x, y, z, 0.94, 0.92, 1.0, a, size, rng() * 6.28, 0.0)
    }

    // Iconic twinkling 4-point diamond stars framing the rose
    const diamondStars = [
      { x: 0.0, y: 1.06, s: 24 },
      { x: -0.78, y: 0.58, s: 20 },
      { x: 0.86, y: 0.72, s: 18 },
      { x: -0.62, y: -0.18, s: 26 },
      { x: -0.84, y: -0.32, s: 18 },
      { x: -0.22, y: -0.62, s: 22 },
      { x: 0.38, y: -0.96, s: 24 },
      { x: 0.14, y: -0.88, s: 19 },
      { x: -0.52, y: -0.98, s: 17 },
      { x: 0.96, y: -0.54, s: 18 },
      { x: -1.16, y: 0.14, s: 16 },
      { x: 1.18, y: 0.12, s: 16 },
    ]
    for (const st of diamondStars) {
      data.push(st.x, st.y, -0.15, 0.96, 0.95, 1.0, 0.96, st.s, rng() * 6.28, 1.0)
    }

    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()!
    this.buffers.push(vbo)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)

    const stride = 10 * 4
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 3 * 4)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 7 * 4)

    return { vao, count: data.length / 10 }
  }

  public resize(width: number, height: number, dpr: number): void {
    const gl = this.gl
    const pw = Math.max(1, Math.round(width * dpr))
    const ph = Math.max(1, Math.round(height * dpr))
    gl.canvas.width = pw
    gl.canvas.height = ph
    gl.viewport(0, 0, pw, ph)
  }

  public render(state: RoseViewState, width: number, height: number, dpr: number): void {
    const gl = this.gl
    const aspect = Math.max(0.2, width / Math.max(1, height))

    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    // 1) Cosmic velvet backdrop
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.blendFunc(gl.ONE, gl.ZERO)
    gl.useProgram(this.bgProg)
    gl.bindVertexArray(this.bgVao)
    gl.uniform2f(this.uBgRes, width * dpr, height * dpr)
    gl.uniform1f(this.uBgTime, state.time)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 2) Cosmic stardust ribbon & 4-point diamond stars behind rose
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.useProgram(this.starProg)
    gl.bindVertexArray(this.starVao)
    gl.uniform1f(this.uStarTime, state.time)
    gl.uniform1f(this.uStarZoom, state.zoom)
    gl.uniform2f(this.uStarPan, state.panX, state.panY)
    gl.uniform1f(this.uStarYaw, state.yawOffset)
    gl.uniform1f(this.uStarPitch, state.pitchOffset)
    gl.uniform1f(this.uStarAspect, aspect)
    gl.uniform1f(this.uStarDpr, dpr)
    gl.drawArrays(gl.POINTS, 0, this.starCount)

    // 3) Dark velvet sculptural backing meshes (depth-writing occludes rear petals cleanly)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.backingProg)
    gl.bindVertexArray(this.backingVao)
    gl.uniform1f(this.uBackBloom, state.bloom)
    gl.uniform1f(this.uBackTime, state.time)
    gl.uniform1f(this.uBackZoom, state.zoom)
    gl.uniform2f(this.uBackPan, state.panX, state.panY)
    gl.uniform1f(this.uBackYaw, state.yawOffset)
    gl.uniform1f(this.uBackPitch, state.pitchOffset)
    gl.uniform1f(this.uBackAspect, aspect)
    gl.drawArrays(gl.TRIANGLES, 0, this.backingVertexCount)

    // 4) ~22,000 crisp GPU-instanced multilingual phrase quads!
    gl.depthMask(false)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.phraseProg)
    gl.bindVertexArray(this.phraseVao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex)
    gl.uniform1i(this.uPhraseAtlas, 0)
    gl.uniform1f(this.uPhraseBloom, state.bloom)
    gl.uniform1f(this.uPhraseTime, state.time)
    gl.uniform1f(this.uPhraseZoom, state.zoom)
    gl.uniform2f(this.uPhrasePan, state.panX, state.panY)
    gl.uniform1f(this.uPhraseYaw, state.yawOffset)
    gl.uniform1f(this.uPhrasePitch, state.pitchOffset)
    gl.uniform1f(this.uPhraseAspect, aspect)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.phraseInstanceCount)

    gl.depthMask(true)
  }

  public dispose(): void {
    const gl = this.gl
    for (const b of this.buffers) gl.deleteBuffer(b)
    this.buffers = []
    gl.deleteVertexArray(this.bgVao)
    gl.deleteVertexArray(this.backingVao)
    gl.deleteVertexArray(this.phraseVao)
    gl.deleteVertexArray(this.starVao)
    gl.deleteTexture(this.atlasTex)
    gl.deleteProgram(this.bgProg)
    gl.deleteProgram(this.backingProg)
    gl.deleteProgram(this.phraseProg)
    gl.deleteProgram(this.starProg)
  }
}
