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
  openAngle: number
  lipCurl: number
  waveSeed: number
  phraseTarget: number
  whorlT: number
  doubleFace: boolean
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
  return lerp(0.035, 0.0055, Math.pow(t, 0.72))
}

function evaluateStemTangent(t: number): Vec3 {
  const eps = 0.002
  const a = evaluateStemPos(Math.max(0, t - eps))
  const b = evaluateStemPos(Math.min(1, t + eps))
  return normalize({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z })
}

/**
 * 33 overlapping 3D cupped rose petals across 6 golden-angle whorls:
 *   - Tight coiled spiral heart (whorl 0) so top-down view looks lush & authentic
 *   - Mid cupped petals (whorls 1-3) forming a tall goblet bud and layered open rose
 *   - Broad outer guard petals (whorls 4-5) unfolding wide with curled blush-white rims
 */
function buildPetalDefs(): PetalDef[] {
  const whorls = [
    // Tight coiled heart petals (visible right down inside the rose when opened or viewed from above)
    {
      count: 5,
      baseRadius: 0.028,
      baseY: 0.26,
      height: 0.64,
      maxWidth: 0.24,
      cupDepth: 0.11,
      closedFlare: -0.18,
      openAngle: 0.24,
      lipCurl: 0.14,
      phase: 0.0,
      phraseEach: 260,
      whorlT: 0.0,
      doubleFace: true,
    },
    {
      count: 5,
      baseRadius: 0.056,
      baseY: 0.25,
      height: 0.75,
      maxWidth: 0.35,
      cupDepth: 0.14,
      closedFlare: -0.08,
      openAngle: 0.48,
      lipCurl: 0.22,
      phase: 0.62,
      phraseEach: 390,
      whorlT: 0.18,
      doubleFace: true,
    },
    {
      count: 5,
      baseRadius: 0.084,
      baseY: 0.235,
      height: 0.79,
      maxWidth: 0.46,
      cupDepth: 0.17,
      closedFlare: 0.02,
      openAngle: 0.74,
      lipCurl: 0.30,
      phase: 1.24,
      phraseEach: 480,
      whorlT: 0.38,
      doubleFace: true,
    },
    {
      count: 6,
      baseRadius: 0.112,
      baseY: 0.22,
      height: 0.80,
      maxWidth: 0.54,
      cupDepth: 0.19,
      closedFlare: 0.10,
      openAngle: 1.00,
      lipCurl: 0.38,
      phase: 0.42,
      phraseEach: 520,
      whorlT: 0.58,
      doubleFace: false,
    },
    {
      count: 6,
      baseRadius: 0.134,
      baseY: 0.21,
      height: 0.77,
      maxWidth: 0.61,
      cupDepth: 0.21,
      closedFlare: 0.17,
      openAngle: 1.24,
      lipCurl: 0.44,
      phase: 1.02,
      phraseEach: 560,
      whorlT: 0.78,
      doubleFace: false,
    },
    {
      count: 6,
      baseRadius: 0.150,
      baseY: 0.20,
      height: 0.72,
      maxWidth: 0.66,
      cupDepth: 0.22,
      closedFlare: 0.24,
      openAngle: 1.46,
      lipCurl: 0.48,
      phase: 0.14,
      phraseEach: 560,
      whorlT: 1.0,
      doubleFace: false,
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
        height: w.height * (0.95 + Math.sin(i * 3.1 + wi) * 0.05),
        maxWidth: w.maxWidth * (0.94 + Math.cos(i * 2.7 + wi * 1.4) * 0.06),
        cupDepth: w.cupDepth,
        closedFlare: w.closedFlare,
        openAngle: w.openAngle,
        lipCurl: w.lipCurl,
        waveSeed: idx++ * 1.37,
        phraseTarget: w.phraseEach,
        whorlT: w.whorlT,
        doubleFace: w.doubleFace,
      })
    }
  }
  return out
}

/**
 * 3 STRICTLY SINGLE curved rose leaves (no compound/trifoliate weed clusters).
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
    brightBoost: 1.02,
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
    brightBoost: 0.98,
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
  const belly = Math.sin(Math.pow(v, 0.76) * Math.PI * 0.96)
  // Rounded broad heart-like rose petal shoulders
  const shoulderWidth =
    p.maxWidth *
    Math.pow(Math.sin(Math.pow(v, 0.66) * Math.PI), 0.58) *
    (0.32 + 0.68 * smoothstep(0, 0.34, v))

  // Organic 2-3 lobe ruffled crest along the upper petal margin (matching reference top-down silhouette)
  const ruffleFade = smoothstep(0.42, 0.98, v)
  const crestWave =
  Math.pow(v, 2.4) *
    (Math.cos(u * Math.PI * 0.5) * 0.048 +
      Math.sin(u * Math.PI * 2.5 + p.waveSeed) * 0.022 * ruffleFade)

  const localHeight = v * p.height + crestWave

  // Cupped cylindrical wrapping + gentle radial ruffle waves along the curled upper lip
  const radialBase = p.baseRadius + belly * (0.115 + p.whorl * 0.032)
  const closedShift = Math.sin(p.closedFlare) * v * p.height * 0.38
  const rimCurve = v > 0.74 ? Math.pow((v - 0.74) / 0.26, 2) * 0.042 * (1 - 0.28 * u * u) : 0
  const radialRuffle =
    ruffleFade * Math.cos(u * Math.PI * 2.2 + p.waveSeed * 1.3) * (0.014 + p.whorlT * 0.018)
  const cupIndent = -u * u * p.cupDepth * Math.sin(v * Math.PI * 0.92)

  // Tighter spiral curl on the innermost heart petals
  const spiralTwist = p.whorl <= 1 ? (1 - v) * 0.16 + Math.sin(v * Math.PI) * 0.10 : 0
  const wrapAngle = (u * 0.5 * shoulderWidth) / Math.max(0.15, radialBase + 0.07)
  const r = Math.max(0.014, radialBase + closedShift + rimCurve + radialRuffle + cupIndent)
  const finalAz = p.azimuth + wrapAngle + spiralTwist

  return {
    x: Math.cos(finalAz) * r,
    y: p.baseY + localHeight,
    z: Math.sin(finalAz) * r,
  }
}

function evaluateSingleLeaf(leaf: SingleLeafDef, u: number, w: number): Vec3 {
  const anchor = evaluateStemPos(leaf.stemT)
  const dirX = leaf.tipDx
  const dirY = leaf.tipDy

  const arch = Math.sin(u * Math.PI) * leaf.archHeight
  const midX = anchor.x + dirX * u
  const midY = anchor.y + dirY * u + arch * 0.45
  const midZ = anchor.z + Math.sin(u * Math.PI) * leaf.curveZ

  const spineLen = Math.hypot(dirX, dirY) || 1
  const nx = (-dirY / spineLen) * leaf.side
  const ny = (dirX / spineLen) * leaf.side

  const env = Math.pow(Math.sin(Math.pow(u, 0.72) * Math.PI), 0.74)
  const asym = w > 0 ? 1.18 : 0.76
  const bladeOffset = w * leaf.maxWidth * 0.5 * env * asym
  const midribFold = (1 - Math.abs(w)) * env * 0.022

  return {
    x: midX + nx * bladeOffset,
    y: midY + ny * bladeOffset,
    z: midZ + midribFold - Math.abs(w) * env * 0.015,
  }
}

// ───────────────────────────── SHADERS ─────────────────────────────

const FULLSCREEN_VERT = `#version 300 es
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
uniform float uBloom;
void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 roseCenter = vec2(0.5, 0.62);
  float rRose = length((uv - roseCenter) * vec2(aspect, 1.0));
  vec2 stemCenter = vec2(0.5, 0.34);
  float rStem = length((uv - stemCenter) * vec2(aspect, 1.0));

  vec3 col = mix(vec3(0.014, 0.004, 0.024), vec3(0.048, 0.012, 0.068), smoothstep(0.0, 1.0, uv.y));

  // Gently swirling cosmic nebula haze behind the rose
  vec2 nebPos = vec2(0.52 + sin(uTime * 0.25) * 0.06, 0.45 + cos(uTime * 0.19) * 0.04);
  float neb = exp(-pow(length((uv - nebPos) * vec2(aspect * 0.72, 1.1)), 2.0) * 2.8);
  col += vec3(0.075, 0.018, 0.105) * neb * (0.85 + 0.15 * sin(uTime * 0.45));

  // Luminous breathing aura behind the rose head (brightens slightly as rose blooms)
  float pulse = 0.88 + 0.12 * sin(uTime * 0.85);
  col += vec3(0.24, 0.028, 0.13) * exp(-rRose * rRose * 6.5) * pulse * (0.85 + 0.35 * uBloom);
  col += vec3(0.025, 0.13, 0.08) * exp(-rStem * rStem * 8.5) * pulse;

  // Soft cinematic vignette
  float vig = smoothstep(1.22, 0.24, length((uv - 0.5) * vec2(aspect * 0.65, 1.0)));
  col *= mix(0.60, 1.0, vig);

  fragColor = vec4(col, 1.0);
}
`

const SHARED_TRANSFORM_GLSL = `
/**
 * Botanical hinge-based blooming:
 * Each petal rotates smoothly outward around its base pivot on the receptacle
 * like a real rigid-cupped rose petal, plus a delicate backward lip curl at high bloom.
 */
vec3 applyRoseMotion(vec3 p, vec4 meta, float bloom, float time, out float flareAmount) {
  float kind = meta.x;
  float az = meta.y;
  float v = meta.z;
  float whorlT = meta.w;

  flareAmount = 0.0;
  vec3 outP = p;

  if (kind < 0.5) {
    // Smooth staggered whorl opening: outer petals unfurl gracefully before inner heart
    float startB = mix(0.24, 0.0, whorlT);
    float endB = mix(1.0, 0.86, whorlT);
    float stagger = smoothstep(startB, endB, bloom);
    flareAmount = stagger;

    // Exact per-whorl rigid hinge angle (rad)
    float maxAngle = mix(0.22, 1.28, pow(whorlT, 0.88));
    float hingeAngle = stagger * maxAngle;

    vec2 radDir = vec2(cos(az), sin(az));
    float rPivot = mix(0.032, 0.125, whorlT);
    vec3 pivot = vec3(radDir.x * rPivot, 0.22, radDir.y * rPivot);
    vec3 rel = p - pivot;

    float radial = dot(rel.xz, radDir);
    vec2 tangComp = rel.xz - radDir * radial;

    // True rigid hinge rotation around the tangential axis -> zero ugly skewing!
    float c = cos(hingeAngle);
    float s = sin(hingeAngle);
    float newRadial = radial * c + rel.y * s;
    float newY = -radial * s + rel.y * c;

    // Graceful outward lip curl ONLY along the rolled top margin as petal opens
    float curl = max(0.0, (v - 0.62) / 0.38);
    float curlAmp = curl * curl * stagger * (0.055 + 0.115 * whorlT);
    newRadial += curlAmp;
    newY -= curlAmp * 0.58;

    // Subtle living breeze breathing
    float breath = sin(time * 0.9 + az * 1.4 + whorlT * 1.8) * 0.007 * v;
    newRadial += breath;

    outP = pivot + vec3(radDir.x * newRadial + tangComp.x, newY, radDir.y * newRadial + tangComp.y);
  } else if (kind < 1.5) {
    // Slender sepals flare smoothly outward & slightly down under opening petals
    float droop = smoothstep(0.0, 1.0, bloom) * 0.32 * v;
    vec2 radDir = normalize(p.xz + vec2(0.0001));
    outP.xz += radDir * droop * 0.32;
    outP.y -= droop * 0.36;
  } else {
    // Stem (kind=2) and 3 single leaves (kind=3) sway gently together
    float hFactor = smoothstep(-1.25, 0.22, p.y);
    float sway = sin(time * 0.72) * 0.018 * hFactor;
    float leafFlutter = (kind > 2.5) ? sin(time * 1.15 + az) * 0.014 * v : 0.0;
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
out float vRim;

${SHARED_TRANSFORM_GLSL}

void main() {
  float flare = 0.0;
  vec3 world = applyRoseMotion(aPos, aMeta, uBloom, uTime, flare);
  // Subtle recessed velvet shell behind phrase text
  world -= aNormal * 0.0035;

  vec3 v = rotateView(world - vec3(0.0, -0.06, 0.0), uYaw, uPitch);
  float zDist = 4.5 - v.z;
  float persp = 4.5 / max(0.85, zDist);

  vec2 ndc;
  ndc.y = (v.y * persp * 0.78 + uPan.y) * uZoom;
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x) * uZoom;

  float zNdc = clamp((-v.z) * 0.32 + 0.5, 0.01, 0.99);
  gl_Position = vec4(ndc, zNdc, 1.0);
  vColor = aColor;
  vRim = smoothstep(0.65, 1.0, aMeta.z) * (aMeta.x < 0.5 ? 1.0 : 0.45);
}
`

const BACKING_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in float vRim;
out vec4 fragColor;
void main() {
  // Subtle velvet edge luminescence along outer petal rims
  vec3 col = vColor.rgb + vec3(0.18, 0.03, 0.10) * vRim;
  fragColor = vec4(col, vColor.a);
}
`

const PHRASE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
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

  vec3 v = rotateView(world - vec3(0.0, -0.06, 0.0), uYaw, uPitch);
  float zDist = 4.5 - v.z;
  float persp = 4.5 / max(0.85, zDist);

  vec2 ndc;
  ndc.y = (v.y * persp * 0.78 + uPan.y) * uZoom;
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x) * uZoom;

  float zNdc = clamp((-v.z - 0.006) * 0.32 + 0.5, 0.005, 0.985);
  gl_Position = vec4(ndc, zNdc, 1.0);

  vec2 qt = aCorner + 0.5;
  vUv = vec2(mix(aUvRect.x, aUvRect.z, qt.x), mix(aUvRect.w, aUvRect.y, qt.y));
  vColor = aColor;
  // Soft traveling luminous shimmer along the rose petals & leaves
  vBoost = 1.0 + 0.14 * sin(uTime * 1.9 + aMeta.y * 3.2 - aMeta.z * 6.5);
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
  float lo = mix(0.14, 0.30, smoothstep(1.2, 4.0, uZoom));
  float hi = mix(0.60, 0.56, smoothstep(1.2, 4.0, uZoom));
  float alpha = smoothstep(lo, hi, texA) * vColor.a;
  if (alpha < 0.05) discard;

  fragColor = vec4(vColor.rgb * vBoost, alpha);
}
`

const STAR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aOrb;   // radius, yBase, phase, speed/lane
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec3 aProps; // size, twinklePhase, kind (0=twirl dust, 1=bg dust, 2=4-point star)

uniform float uTime;
uniform float uZoom;
uniform vec2 uPan;
uniform float uYaw;
uniform float uPitch;
uniform float uAspect;
uniform float uDpr;
uniform float uBloom;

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
  float kind = aProps.z;
  vec3 p;
  float depthTestBias = 0.0;

  if (kind < 0.5) {
    // TRUE 3D spiraling glittery twirl ribbon orbiting continuously around the rose!
    float baseAngle = aOrb.z;
    float speed = aOrb.w;
    float theta = baseAngle + uTime * speed;
    float lane = fract(aProps.y * 7.13) - 0.5;
    float rad = aOrb.x * (0.94 + 0.14 * uBloom) + sin(uTime * 0.9 + baseAngle * 2.0) * 0.05;
    float yWave = aOrb.y + sin(theta * 1.5 + uTime * 0.55) * 0.12 + lane * 0.10;
    // Slight rising spiral drift
    p = vec3(cos(theta) * rad, yWave, sin(theta) * rad);
  } else if (kind < 1.5) {
    // Gently floating ambient glitter specks
    float drift = uTime * aOrb.w * 0.45;
    p = vec3(
      aOrb.x + sin(drift + aOrb.z) * 0.06,
      aOrb.y + cos(drift * 0.8 + aOrb.z * 1.4) * 0.05,
      sin(aOrb.z * 2.3) * 0.9 - 0.25
    );
  } else {
    // Crisp 4-point diamond stars slowly orbiting gently around the rose
    float theta = aOrb.z + uTime * aOrb.w * 0.35;
    p = vec3(
      cos(theta) * aOrb.x,
      aOrb.y + sin(uTime * 0.65 + aProps.y) * 0.03,
      sin(theta) * aOrb.x * 0.65
    );
    depthTestBias = -0.02;
  }

  vec3 v = rotateView(p - vec3(0.0, -0.06, 0.0), uYaw, uPitch);
  float zDist = 4.5 - v.z;
  float persp = 4.5 / max(0.85, zDist);

  vec2 ndc;
  float zScale = (kind > 0.5 && kind < 1.5) ? mix(1.0, uZoom, 0.45) : uZoom;
  float pScale = (kind > 0.5 && kind < 1.5) ? 0.45 : 1.0;
  ndc.y = (v.y * persp * 0.78 + uPan.y * pScale) * zScale;
  ndc.x = (v.x * persp * 0.78 / uAspect + uPan.x * pScale) * zScale;

  float zNdc = (kind > 0.5 && kind < 1.5)
    ? 0.97
    : clamp((-v.z + depthTestBias) * 0.32 + 0.5, 0.005, 0.985);
  gl_Position = vec4(ndc, zNdc, 1.0);

  float twinkleSpeed = (kind > 1.5) ? 2.6 : (kind < 0.5) ? 3.4 : 1.5;
  float twinkle = 0.52 + 0.48 * sin(uTime * twinkleSpeed + aProps.y * 6.28318);
  gl_PointSize = aProps.x * uDpr * mix(0.72, 1.38, twinkle) * clamp(persp, 0.65, 1.55);
  vColor = aColor;
  vKind = kind;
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
  if (vKind > 1.5) {
    // Crisp 4-point diamond sparkle star
    float d = length(p);
    float core = exp(-d * d * 15.0);
    float spikeX = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.4);
    float spikeY = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.4);
    alpha = clamp(core * 1.15 + max(spikeX, spikeY) * 1.0, 0.0, 1.0) * vTwinkle;
  } else {
    float r2 = dot(p, p);
    float soft = exp(-r2 * 4.2);
    float hot = exp(-r2 * 18.0);
    alpha = clamp(soft * 0.72 + hot * 0.65, 0.0, 1.0) * vTwinkle;
  }
  if (alpha < 0.02) discard;
  fragColor = vec4(vColor.rgb, vColor.a * alpha);
}
`

// ─────────── Post-Processing Separable Gaussian Bloom Shaders ───────────

const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
out vec4 fragColor;
void main() {
  vec3 col = texture(uScene, vUv).rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  // Extract luminous petal rims, bright leaves, collar, stars & glittery twirl
  float mask = smoothstep(0.18, 0.85, lum);
  fragColor = vec4(col * mask, 1.0);
}
`

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // (1/w, 0) or (0, 1/h)
out vec4 fragColor;
void main() {
  // 9-tap separable Gaussian kernel
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloomTex;
uniform float uTime;
uniform float uBloomStrength;
out vec4 fragColor;
void main() {
  vec3 base = texture(uScene, vUv).rgb;
  vec3 glow = texture(uBloomTex, vUv).rgb;
  // Soft pulsing glow strength (reduces slightly when deeply zoomed so tiny letters stay super crisp)
  float pulse = 0.90 + 0.10 * sin(uTime * 0.95);
  vec3 col = base + glow * uBloomStrength * pulse;
  // Gentle filmlike highlight roll-off to keep bright blush-white petals silky
  col = col / (vec3(1.0) + col * 0.14);
  fragColor = vec4(col, 1.0);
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

interface RenderTarget {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  depth?: WebGLRenderbuffer
  width: number
  height: number
}

function createRenderTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  withDepth: boolean,
): RenderTarget {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const fbo = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)

  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)

  let depth: WebGLRenderbuffer | undefined
  if (withDepth) {
    depth = gl.createRenderbuffer()!
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { fbo, tex, depth, width: w, height: h }
}

function destroyRenderTarget(gl: WebGL2RenderingContext, rt: RenderTarget | null): void {
  if (!rt) return
  gl.deleteFramebuffer(rt.fbo)
  gl.deleteTexture(rt.tex)
  if (rt.depth) gl.deleteRenderbuffer(rt.depth)
}

export class RoseWebGLEngine {
  private gl: WebGL2RenderingContext
  private bgProg: WebGLProgram
  private backingProg: WebGLProgram
  private phraseProg: WebGLProgram
  private starProg: WebGLProgram
  private brightProg: WebGLProgram
  private blurProg: WebGLProgram
  private compositeProg: WebGLProgram

  private fullscreenVao: WebGLVertexArrayObject
  private backingVao: WebGLVertexArrayObject
  private backingVertexCount: number
  private phraseVao: WebGLVertexArrayObject
  private phraseInstanceCount: number
  private starVao: WebGLVertexArrayObject
  private starCount: number
  private atlasTex: WebGLTexture

  // Bloom post-processing FBOs
  private sceneRT: RenderTarget | null = null
  private bloomRT0: RenderTarget | null = null
  private bloomRT1: RenderTarget | null = null

  public readonly stats: RoseSceneStats

  // Uniform locations
  private uBgRes: WebGLUniformLocation | null
  private uBgTime: WebGLUniformLocation | null
  private uBgBloom: WebGLUniformLocation | null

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
  private uStarBloom: WebGLUniformLocation | null

  private uBrightScene: WebGLUniformLocation | null
  private uBlurTex: WebGLUniformLocation | null
  private uBlurDir: WebGLUniformLocation | null
  private uCompScene: WebGLUniformLocation | null
  private uCompBloom: WebGLUniformLocation | null
  private uCompTime: WebGLUniformLocation | null
  private uCompStrength: WebGLUniformLocation | null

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

    this.bgProg = linkProgram(gl, FULLSCREEN_VERT, BG_FRAG)
    this.backingProg = linkProgram(gl, BACKING_VERT, BACKING_FRAG)
    this.phraseProg = linkProgram(gl, PHRASE_VERT, PHRASE_FRAG)
    this.starProg = linkProgram(gl, STAR_VERT, STAR_FRAG)
    this.brightProg = linkProgram(gl, FULLSCREEN_VERT, BRIGHT_FRAG)
    this.blurProg = linkProgram(gl, FULLSCREEN_VERT, BLUR_FRAG)
    this.compositeProg = linkProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG)

    this.uBgRes = gl.getUniformLocation(this.bgProg, 'uResolution')
    this.uBgTime = gl.getUniformLocation(this.bgProg, 'uTime')
    this.uBgBloom = gl.getUniformLocation(this.bgProg, 'uBloom')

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
    this.uStarBloom = gl.getUniformLocation(this.starProg, 'uBloom')

    this.uBrightScene = gl.getUniformLocation(this.brightProg, 'uScene')
    this.uBlurTex = gl.getUniformLocation(this.blurProg, 'uTex')
    this.uBlurDir = gl.getUniformLocation(this.blurProg, 'uDir')
    this.uCompScene = gl.getUniformLocation(this.compositeProg, 'uScene')
    this.uCompBloom = gl.getUniformLocation(this.compositeProg, 'uBloomTex')
    this.uCompTime = gl.getUniformLocation(this.compositeProg, 'uTime')
    this.uCompStrength = gl.getUniformLocation(this.compositeProg, 'uBloomStrength')

    const atlas = buildPhraseAtlas(fontFamily)
    this.atlasTex = this.createAtlasTexture(atlas.canvas)

    this.fullscreenVao = gl.createVertexArray()!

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

  private buildBackingGeometry(petals: PetalDef[]): { vao: WebGLVertexArrayObject; count: number } {
    const data: number[] = []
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

    const uSegs = 10
    const vSegs = 10
    for (const p of petals) {
      for (let iv = 0; iv < vSegs; iv++) {
        const v0 = iv / vSegs
        const v1 = (iv + 1) / vSegs
        // Deep dark plum-burgundy in petal crevices -> warm rose-magenta near ruffled upper rim
        const shade0 = lerp(0.055, 0.24 + p.whorlT * 0.07, Math.pow(v0, 1.35))
        const shade1 = lerp(0.055, 0.24 + p.whorlT * 0.07, Math.pow(v1, 1.35))
        const c0: [number, number, number, number] = [shade0 * 0.92, shade0 * 0.08, shade0 * 0.38, 0.98]
        const c1: [number, number, number, number] = [shade1 * 1.02, shade1 * 0.14, shade1 * 0.48, 0.98]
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
          [0.03, 0.16, 0.085, 0.96],
          [0.03, 0.21, 0.11, 0.96],
          [2, 0, t0, 0],
          [2, 0, t1, 0],
        )
      }
    }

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
          const bright0 = 0.08 + smoothstep(-0.2, 1.0, w0) * 0.13
          const bright1 = 0.08 + smoothstep(-0.2, 1.0, w1) * 0.13
          pushQuad(
            p00,
            p10,
            p11,
            p01,
            n,
            [bright0 * 0.18, bright0 * 0.95, bright0 * 0.52, 0.94],
            [bright1 * 0.20, bright1 * 1.08, bright1 * 0.62, 0.94],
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

  private buildPhraseInstances(
    petals: PetalDef[],
    atlasEntries: ReturnType<typeof buildPhraseAtlas>['entries'],
  ): { vao: WebGLVertexArrayObject; count: number } {
    const rng = createRng(424242)
    const instanceData: number[] = []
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

    // 1) 33 cupped rose petals: horizontal concentric contour rows (alternating large & micro serif rows)
    const arcSamples = 28
    const arcPts: Vec3[] = Array.from({ length: arcSamples + 1 }, () => ({ x: 0, y: 0, z: 0 }))
    const arcCum = new Float32Array(arcSamples + 1)
    const arcUs = new Float32Array(arcSamples + 1)

    for (const p of petals) {
          const rowCount = p.whorl <= 1 ? 30 : p.whorl <= 3 ? 38 : 42
          for (let row = 0; row < rowCount; row++) {
            const isRim = row === rowCount - 1
            const isMajor = !isRim && row % 2 === 0
            const v = isRim ? 0.982 : lerp(0.14, 0.955, row / (rowCount - 1))

            // Sample horizontal arc length across this petal's width at height v
            let totalArc = 0
            arcCum[0] = 0
            for (let k = 0; k <= arcSamples; k++) {
              const u = lerp(-0.93, 0.93, k / arcSamples)
              arcUs[k] = u
              const pt = evaluatePetalRest(p, u, v)
              arcPts[k] = pt
              if (k > 0) {
                const prev = arcPts[k - 1]
                totalArc += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z)
                arcCum[k] = totalArc
              }
            }
            if (totalArc < 0.025) continue

            const sizeScale = 0.84 + p.whorlT * 0.24
            const hBase = isRim
              ? 0.0068 * sizeScale
              : isMajor
                ? 0.0112 * sizeScale
                : 0.0056 * sizeScale

            // Shade from deep plum-crimson in lower cup to luminous blush-white on ruffled upper lip
            const rimGlow = smoothstep(0.68, 0.985, v)
            const rowBright = isRim ? 1.24 : isMajor ? 1.05 : 0.78
            const coreBoost = 0.56 + 0.44 * p.whorlT

            let s = hBase * 0.45
            while (s < totalArc - hBase * 0.4) {
              const entry = atlasEntries[langCursor % atlasEntries.length]
              const h = hBase * (0.94 + rng() * 0.12)
              const phraseW = h * entry.aspect
              const centerS = s + phraseW * 0.5
              if (centerS + phraseW * 0.42 > totalArc) break

              // Find uMid at centerS
              let lo = 0
              let hi = arcSamples
              while (hi - lo > 1) {
                const mid = (lo + hi) >> 1
                if (arcCum[mid] <= centerS) lo = mid
                else hi = mid
              }
              const seg = arcCum[hi] - arcCum[lo]
              const frac = seg > 1e-5 ? (centerS - arcCum[lo]) / seg : 0
              const uMid = lerp(arcUs[lo], arcUs[hi], frac)

              const pos = evaluatePetalRest(p, uMid, v)
              const pRight = evaluatePetalRest(p, clamp(uMid + 0.03, -1, 1), v)
              const pUp = evaluatePetalRest(p, uMid, Math.min(1, v + 0.025))

              const rightDir = normalize({ x: pRight.x - pos.x, y: pRight.y - pos.y, z: pRight.z - pos.z })
              const upDir = normalize({ x: pUp.x - pos.x, y: pUp.y - pos.y, z: pUp.z - pos.z })
              // Cross(up, right) points outward on front-facing petal parameterization; verify against radial axis
              let normal = normalize(cross(upDir, rightDir))
              if (normal.x * pos.x + normal.z * pos.z < 0) {
                normal = { x: -normal.x, y: -normal.y, z: -normal.z }
              }

              const sideFade = 1.0 - Math.pow(Math.abs(uMid), 3.0) * 0.18
              const r = clamp((lerp(0.68, 1.0, v * 0.9) * coreBoost + rimGlow * 0.52) * rowBright, 0, 1.0)
              const g = clamp((lerp(0.11, 0.30, v) + rimGlow * 0.72 + (isMajor ? 0.12 : 0.0)) * rowBright, 0, 1.0)
              const b = clamp((lerp(0.32, 0.62, v) + rimGlow * 0.64 + (isMajor ? 0.08 : 0.0)) * rowBright, 0, 1.0)
              const alpha = clamp((isRim ? 0.96 : isMajor ? 0.92 : 0.78) * sideFade, 0.55, 1.0)

              // Outer face phrase (horizontal along ruffled contour)
              pushInstance(
                {
                  x: pos.x + normal.x * 0.0024,
                  y: pos.y + normal.y * 0.0024,
                  z: pos.z + normal.z * 0.0024,
                },
                rightDir,
                upDir,
                h,
                r,
                g,
                b,
                alpha,
                0,
                p.azimuth,
                v,
                p.whorlT,
              )

                // Inner cup face phrase (horizontal & left-to-right when looking into the rose from above!)
                if (v >= 0.28 && (p.doubleFace || v >= 0.44)) {
                  pushInstance(
                    {
                      x: pos.x - normal.x * 0.0058,
                      y: pos.y - normal.y * 0.0058,
                      z: pos.z - normal.z * 0.0058,
                    },
                    { x: -rightDir.x, y: -rightDir.y, z: -rightDir.z },
                    upDir,
                    h,
                    clamp(r * 1.04, 0, 1.0),
                    clamp(g * 0.95, 0, 1.0),
                    clamp(b * 1.02, 0, 1.0),
                    alpha * 0.94,
                    0,
                    p.azimuth,
                    v,
                    p.whorlT,
                  )
                }

                s += phraseW + h * 0.45
              }
            }
          }

          // 2) Calyx collar & 5 slender pointed sepals
          for (let i = 0; i < 240; i++) {
            const a = (i / 240) * Math.PI * 2 + (rng() - 0.5) * 0.08
            const v = rng()
            const rad = lerp(0.042, 0.10, v)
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
              lerp(0.58, 0.98, v),
              1.0,
              lerp(0.78, 0.98, v),
              0.96,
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
                lerp(0.45, 0.95, tipGlow),
                1.0,
                lerp(0.70, 0.96, tipGlow),
                0.94,
                1,
                sAz,
                t,
                0,
              )
            }
          }

          // 3) Tapered S-curved stem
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
            const lit = 0.5 + 0.5 * Math.sin(a + 1.0)
            const bottomBright = smoothstep(0.66, 1.0, t) * 0.42
            pushInstance(
              pos,
              tan,
              around,
              lerp(0.0095, 0.0068, t),
              clamp(lerp(0.10, 0.78, lit) + bottomBright, 0, 1),
              clamp(lerp(0.62, 1.0, lit) + bottomBright * 0.4, 0, 1),
              clamp(lerp(0.35, 0.92, lit) + bottomBright * 0.5, 0, 1),
              0.94,
              2,
              a,
              t,
              0,
            )
          }

          // 4) 3 SINGLE iconic curved rose leaves (both faces subtly legible from all 360°!)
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

                const crest = smoothstep(0.15, 0.98, w)
                const tip = smoothstep(0.52, 1.0, u)
                const shimmer = 0.86 + rng() * 0.28
                const boost = leaf.brightBoost

                const cr = clamp((lerp(0.14, 0.84, crest) + tip * 0.42) * boost * shimmer, 0, 1.0)
                const cg = clamp((lerp(0.68, 1.0, crest) + tip * 0.22) * boost * shimmer, 0, 1.0)
                const cb = clamp((lerp(0.38, 0.92, crest) + tip * 0.34) * boost * shimmer, 0, 1.0)
                const alpha = clamp(0.80 + crest * 0.20, 0.65, 1.0)
                const h = lerp(0.0085, 0.0115, rng()) * (leaf.len < 0.45 ? 0.88 : 1.0)

                pushInstance(
                  { x: pos.x, y: pos.y, z: pos.z + 0.004 },
                  right,
                  up,
                  h,
                  cr,
                  cg,
                  cb,
                  alpha,
                  3,
                  leaf.phase,
                  u,
                  0,
                )

                // Rear side of single leaves so orbiting behind the rose stays equally lush!
                if ((rw + ci) % 3 === 0) {
                  pushInstance(
                    { x: pos.x, y: pos.y, z: pos.z - 0.0095 },
                    { x: -right.x, y: right.y, z: -right.z },
                    up,
                    h,
                    cr * 0.9,
                    cg * 0.92,
                    cb * 0.9,
                    alpha * 0.85,
                    3,
                    leaf.phase,
                    u,
                    0,
                  )
                }
              }
            }
          }

          const gl = this.gl
          const vao = gl.createVertexArray()!
          gl.bindVertexArray(vao)

          const quadVerts = new Float32Array([
            -0.5, -0.5,
            0.5, -0.5,
            0.5, 0.5,
            -0.5, -0.5,
            0.5, 0.5,
            -0.5, 0.5,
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
          bindInst(1, 3, 0)
          bindInst(2, 3, 3)
          bindInst(3, 3, 6)
          bindInst(4, 2, 9)
          bindInst(5, 4, 11)
          bindInst(6, 4, 15)
          bindInst(7, 4, 19)

          return { vao, count: instanceData.length / 23 }
        }

  /** True 3D orbiting glittery twirl ribbons + ambient sparkles + 4-point diamond stars */
  private buildStarsAndDust(): { vao: WebGLVertexArrayObject; count: number } {
    const rng = createRng(991177)
    const data: number[] = [] // orb(4), color(4), props(3) = 11 floats

    // Primary & secondary 3D helical glittery twirl ribbons orbiting gracefully around the rose
    const ribbonCount = 2400
    for (let i = 0; i < ribbonCount; i++) {
      const t = i / ribbonCount
      const secondStrand = i % 3 === 0
      const baseAngle = t * Math.PI * 2 * (secondStrand ? 1.5 : 2.1) + (secondStrand ? Math.PI : 0)
      const radius = lerp(0.62, 1.05, Math.sin(t * Math.PI)) + (rng() - 0.5) * (secondStrand ? 0.14 : 0.18)
      const yBase = lerp(1.02, -0.92, t) + (rng() - 0.5) * 0.12
      const speed = (secondStrand ? 0.36 : 0.28) * (0.85 + rng() * 0.3)

      const roll = rng()
      // Pearl-white, rose-pink, faint champagne-gold & soft emerald sparks
      const r = roll < 0.45 ? 1.0 : roll < 0.78 ? 1.0 : roll < 0.90 ? 1.0 : 0.65
      const g = roll < 0.45 ? 0.72 : roll < 0.78 ? 0.92 : roll < 0.90 ? 0.88 : 1.0
      const b = roll < 0.45 ? 0.90 : roll < 0.78 ? 1.0 : roll < 0.90 ? 0.66 : 0.86
      const a = 0.25 + Math.pow(rng(), 1.8) * 0.72
      const size = 2.0 + Math.pow(rng(), 2.8) * 4.6

      data.push(radius, yBase, baseAngle, speed, r, g, b, a, size, rng(), 0.0)
    }

    // Background floating dust specks
    for (let i = 0; i < 160; i++) {
      const x = (rng() - 0.5) * 4.2
      const y = (rng() - 0.5) * 2.8
      const phase = rng() * Math.PI * 2
      const speed = 0.3 + rng() * 0.5
      data.push(x, y, phase, speed, 0.95, 0.92, 1.0, 0.28 + rng() * 0.58, 1.8 + rng() * 2.8, rng(), 1.0)
    }

    // Orbiting twinkling 4-point diamond stars framing the rose in 3D space
    const diamondStars = [
      { r: 0.55, y: 1.06, a: 0.4, sp: 0.14, s: 24 },
      { r: 0.86, y: 0.64, a: 2.5, sp: 0.18, s: 22 },
      { r: 0.92, y: 0.72, a: 5.8, sp: 0.16, s: 20 },
      { r: 0.78, y: -0.14, a: 3.3, sp: 0.22, s: 26 },
      { r: 0.96, y: -0.32, a: 1.1, sp: 0.17, s: 18 },
      { r: 0.68, y: -0.60, a: 4.5, sp: 0.20, s: 22 },
      { r: 0.84, y: -0.88, a: 0.8, sp: 0.19, s: 24 },
      { r: 1.12, y: 0.18, a: 2.1, sp: 0.15, s: 18 },
      { r: 1.08, y: 0.22, a: 4.9, sp: 0.16, s: 19 },
      { r: 0.72, y: 0.90, a: 3.8, sp: 0.13, s: 17 },
      { r: 0.62, y: -1.04, a: 2.9, sp: 0.21, s: 18 },
      { r: 1.04, y: -0.52, a: 5.4, sp: 0.18, s: 20 },
    ]
    for (const st of diamondStars) {
      data.push(st.r, st.y, st.a, st.sp, 0.98, 0.95, 1.0, 0.98, st.s, rng(), 2.0)
    }

    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()!
    this.buffers.push(vbo)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)

    const stride = 11 * 4
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 4 * 4)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 8 * 4)

    return { vao, count: data.length / 11 }
  }

  public resize(width: number, height: number, dpr: number): void {
    const gl = this.gl
    const pw = Math.max(1, Math.round(width * dpr))
    const ph = Math.max(1, Math.round(height * dpr))
    gl.canvas.width = pw
    gl.canvas.height = ph

    destroyRenderTarget(gl, this.sceneRT)
    destroyRenderTarget(gl, this.bloomRT0)
    destroyRenderTarget(gl, this.bloomRT1)

    this.sceneRT = createRenderTarget(gl, pw, ph, true)
    // Quarter-res bloom FBOs give a lush silky glow radius at almost zero GPU cost
    const bw = Math.max(1, Math.round(pw * 0.32))
    const bh = Math.max(1, Math.round(ph * 0.32))
    this.bloomRT0 = createRenderTarget(gl, bw, bh, false)
    this.bloomRT1 = createRenderTarget(gl, bw, bh, false)
  }

  public render(state: RoseViewState, width: number, height: number, dpr: number): void {
    const gl = this.gl
    const sceneRT = this.sceneRT
    const bloomRT0 = this.bloomRT0
    const bloomRT1 = this.bloomRT1
    if (!sceneRT || !bloomRT0 || !bloomRT1) return

    const aspect = Math.max(0.2, width / Math.max(1, height))
    const pw = sceneRT.width
    const ph = sceneRT.height

    // ── Pass 1: Render crisp 3D scene into offscreen sceneRT ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fbo)
    gl.viewport(0, 0, pw, ph)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    // 1a) Cosmic violet backdrop
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.blendFunc(gl.ONE, gl.ZERO)
    gl.useProgram(this.bgProg)
    gl.bindVertexArray(this.fullscreenVao)
    gl.uniform2f(this.uBgRes, pw, ph)
    gl.uniform1f(this.uBgTime, state.time)
    gl.uniform1f(this.uBgBloom, state.bloom)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 1b) Dark velvet sculptural backing meshes (depth-writing occludes rear petals cleanly)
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

    // 1c) Crisp GPU-instanced multilingual phrase quads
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

    // 1d) 3D spiraling glittery twirl ribbon & 4-point diamond stars (wraps in front & behind rose!)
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
    gl.uniform1f(this.uStarBloom, state.bloom)
    gl.drawArrays(gl.POINTS, 0, this.starCount)

    // ── Pass 2: Extract luminous highlights into bloomRT0 ──
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.blendFunc(gl.ONE, gl.ZERO)
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT0.fbo)
    gl.viewport(0, 0, bloomRT0.width, bloomRT0.height)
    gl.useProgram(this.brightProg)
    gl.bindVertexArray(this.fullscreenVao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex)
    gl.uniform1i(this.uBrightScene, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // ── Pass 3: Two-iteration separable Gaussian blur for silky wide glow ──
    gl.useProgram(this.blurProg)
    for (let pass = 0; pass < 2; pass++) {
      // Horizontal
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo)
      gl.bindTexture(gl.TEXTURE_2D, bloomRT0.tex)
      gl.uniform1i(this.uBlurTex, 0)
      gl.uniform2f(this.uBlurDir, (1.15 + pass * 0.9) / bloomRT0.width, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      // Vertical
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT0.fbo)
      gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex)
      gl.uniform1i(this.uBlurTex, 0)
      gl.uniform2f(this.uBlurDir, 0, (1.15 + pass * 0.9) / bloomRT0.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    // ── Pass 4: Composite crisp scene + glowing bloom onto screen ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, pw, ph)
    gl.useProgram(this.compositeProg)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex)
    gl.uniform1i(this.uCompScene, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, bloomRT0.tex)
    gl.uniform1i(this.uCompBloom, 1)
    gl.uniform1f(this.uCompTime, state.time)
    // Dial glow slightly gentler at extreme zoom so tiny phrases remain ultra crisp
    const bloomStrength = lerp(0.95, 0.42, smoothstep(1.8, 5.5, state.zoom))
    gl.uniform1f(this.uCompStrength, bloomStrength)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.depthMask(true)
  }

  public dispose(): void {
    const gl = this.gl
    destroyRenderTarget(gl, this.sceneRT)
    destroyRenderTarget(gl, this.bloomRT0)
    destroyRenderTarget(gl, this.bloomRT1)
    for (const b of this.buffers) gl.deleteBuffer(b)
    this.buffers = []
    gl.deleteVertexArray(this.fullscreenVao)
    gl.deleteVertexArray(this.backingVao)
    gl.deleteVertexArray(this.phraseVao)
    gl.deleteVertexArray(this.starVao)
    gl.deleteTexture(this.atlasTex)
    gl.deleteProgram(this.bgProg)
    gl.deleteProgram(this.backingProg)
    gl.deleteProgram(this.phraseProg)
    gl.deleteProgram(this.starProg)
    gl.deleteProgram(this.brightProg)
    gl.deleteProgram(this.blurProg)
    gl.deleteProgram(this.compositeProg)
  }
}
