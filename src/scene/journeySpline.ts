import * as THREE from 'three';

/**
 * Single continuous C2-smooth railway curve:
 * - Tarlac warm plains (u: 0.00..0.165)
 * - River Bridge 1 into foothills (u: 0.165..0.214)
 * - Present-day Session Road, Baguio sloping tramway boulevard (u: 0.242..0.565)
 * - Dreamy sunny blue-and-purple flower hills (u: 0.59..1.00)
 */
export const RIDE_START_U = 0.04;
export const RIDE_END_U = 0.87;

export const SESSION_START_U = 0.242;
export const SESSION_END_U = 0.565;
export const FRIENDS_U = 0.415;

export const TRACK_GAUGE = 1.12;
export const HALF_GAUGE = TRACK_GAUGE * 0.5;

export interface BridgeSpan {
  id: string;
  startU: number;
  endU: number;
  style: 'river-arch';
  depth: number;
}

export const BRIDGES: BridgeSpan[] = [
  {
    id: 'bridge-foothills',
    startU: 0.165,
    endU: 0.214,
    style: 'river-arch',
    depth: 4.0,
  },
];

const CONTROL_POINTS = [
  // Tarlac warm flat plains with gentle sweeping curves
  new THREE.Vector3(-3, 0.9, 32),
  new THREE.Vector3(0, 0.9, 18),
  new THREE.Vector3(2.4, 0.95, 4),
  new THREE.Vector3(-2.8, 1.15, -10),
  // Bridge 1 — crossing river into Baguio foothills
  new THREE.Vector3(-5.2, 1.9, -24),
  new THREE.Vector3(-1.8, 2.85, -38),
  // Present-day Session Road, Baguio — broad sloping boulevard climbing steadily uphill
  new THREE.Vector3(1.2, 3.85, -52),
  new THREE.Vector3(3.4, 5.0, -66),
  new THREE.Vector3(4.2, 6.2, -80),
  new THREE.Vector3(3.2, 7.4, -94),
  new THREE.Vector3(1.0, 8.55, -108),
  new THREE.Vector3(-0.8, 9.6, -122),
  new THREE.Vector3(0.4, 10.45, -136),
  new THREE.Vector3(3.4, 11.0, -150),
  // Gradual emergence into bright sunny rolling blue-and-purple flower hills
  new THREE.Vector3(3.6, 11.25, -166),
  new THREE.Vector3(-1.2, 11.45, -182),
  new THREE.Vector3(-5.0, 11.6, -198),
  new THREE.Vector3(-2.2, 11.75, -214),
  new THREE.Vector3(2.8, 11.85, -230),
  new THREE.Vector3(4.2, 11.95, -248),
  new THREE.Vector3(1.5, 12.0, -270),
];

export const TRACK_CURVE = new THREE.CatmullRomCurve3(
  CONTROL_POINTS,
  false,
  'centripetal',
  0.5
);
TRACK_CURVE.arcLengthDivisions = 1200;

export const TRACK_TOTAL_LENGTH = TRACK_CURVE.getLength();
export const RIDE_LENGTH = TRACK_TOTAL_LENGTH * (RIDE_END_U - RIDE_START_U);

export function progressToU(progress: number): number {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  return RIDE_START_U + p * (RIDE_END_U - RIDE_START_U);
}

export function isOnSessionRoad(u: number): boolean {
  return u >= SESSION_START_U && u <= SESSION_END_U;
}

export interface TrackFrame {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  bank: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _tanPrev = new THREE.Vector3();
const _tanNext = new THREE.Vector3();

/** Exact arc-length orthonormal frame along the track with subtle curve banking */
export function sampleTrackFrame(u: number, out: TrackFrame): TrackFrame {
  const cu = THREE.MathUtils.clamp(u, 0, 1);
  TRACK_CURVE.getPointAt(cu, out.position);
  TRACK_CURVE.getTangentAt(cu, out.tangent);
  out.tangent.normalize();

  out.right.crossVectors(out.tangent, WORLD_UP);
  if (out.right.lengthSq() < 1e-6) {
    out.right.set(1, 0, 0);
  } else {
    out.right.normalize();
  }
  out.up.crossVectors(out.right, out.tangent).normalize();

  const eps = 0.008;
  TRACK_CURVE.getTangentAt(Math.max(0, cu - eps), _tanPrev);
  TRACK_CURVE.getTangentAt(Math.min(1, cu + eps), _tanNext);
  const turnCrossY = _tanPrev.z * _tanNext.x - _tanPrev.x * _tanNext.z;
  // Flatten banking on Session Road's urban street so the tram sits level on the asphalt
  const urbanFlat = isOnSessionRoad(cu) ? 0.2 : 1.0;
  out.bank = THREE.MathUtils.clamp(-turnCrossY * 0.42 * urbanFlat, -0.055, 0.055);
  return out;
}

export function isOnBridge(u: number): BridgeSpan | null {
  for (const b of BRIDGES) {
    if (u >= b.startU && u <= b.endU) return b;
  }
  return null;
}

const SAMPLE_COUNT = 260;
const sampleData = new Float32Array(SAMPLE_COUNT * 4);
const _tmpP = new THREE.Vector3();
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const u = i / (SAMPLE_COUNT - 1);
  TRACK_CURVE.getPointAt(u, _tmpP);
  sampleData[i * 4] = _tmpP.x;
  sampleData[i * 4 + 1] = _tmpP.y;
  sampleData[i * 4 + 2] = _tmpP.z;
  sampleData[i * 4 + 3] = u;
}

export interface NearestTrackSample {
  x: number;
  y: number;
  z: number;
  u: number;
  dist: number;
  signedDist: number;
}

export function findNearestTrack(x: number, z: number): NearestTrackSample {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const dx = x - sampleData[i * 4];
    const dz = z - sampleData[i * 4 + 2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  const tx = sampleData[bestIdx * 4];
  const ty = sampleData[bestIdx * 4 + 1];
  const tz = sampleData[bestIdx * 4 + 2];
  const tu = sampleData[bestIdx * 4 + 3];

  const nextIdx = Math.min(SAMPLE_COUNT - 1, bestIdx + 1);
  const prevIdx = Math.max(0, bestIdx - 1);
  const fx = sampleData[nextIdx * 4] - sampleData[prevIdx * 4];
  const fz = sampleData[nextIdx * 4 + 2] - sampleData[prevIdx * 4 + 2];
  const flen = Math.hypot(fx, fz) || 1;
  const rx = -fz / flen;
  const rz = fx / flen;
  const signedDist = (x - tx) * rx + (z - tz) * rz;

  return { x: tx, y: ty, z: tz, u: tu, dist: Math.sqrt(bestDistSq), signedDist };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Continuous heightfield:
 * 1. Flat golden Tarlac plains (u < 0.19)
 * 2. Baguio Session Road: wide level street shelf (|sdist| <= 14.5m) rising into
 *    house-and-pine-covered Baguio hills on both flanks (u: 0.21..0.58)
 * 3. Soft, sweeping rolling blue-and-purple flower hills (u > 0.58)
 */
export function getTerrainHeight(x: number, z: number): number {
  const near = findNearestTrack(x, z);
  const u = near.u;
  const dist = near.dist;
  const sdist = near.signedDist;

  const baguioWeight = smoothstep(0.19, 0.25, u) * (1 - smoothstep(0.55, 0.68, u));
  const meadowWeight = smoothstep(0.57, 0.72, u);
  const plainWeight = Math.max(0, 1 - baguioWeight - meadowWeight);

  const n1 = Math.sin(x * 0.048 + 0.4) * Math.cos(z * 0.042 - 0.7);
  const n2 = Math.sin(x * 0.11 - z * 0.09) * 0.42;
  const n3 = Math.cos(x * 0.23 + z * 0.19) * 0.14;
  const noise = n1 + n2 + n3;

  const shelfWidth = sdist > 0 ? 4.8 : 2.9;
  const outerBlend = smoothstep(shelfWidth, shelfWidth + 14.0, dist);
  const farBlend = smoothstep(18, 68, dist);

  // Tarlac warm flat plains
  const plainsRelief =
    plainWeight * (noise * 0.85 * outerBlend + farBlend * (2.2 + Math.abs(n1) * 3.8));

  // Baguio Session Road: keep a clean flat street + building footprint shelf out to ±14.5m,
  // then rise clearly into lush tiered Baguio hillside slopes packed with houses & pines visible above the roofs
  const urbanHillBlend = smoothstep(14.5, 38.0, dist);
  const urbanFarClimb = smoothstep(22.0, 74.0, dist);
  const baguioHills =
    baguioWeight *
    (urbanHillBlend * (11.5 + Math.abs(n1) * 5.8 + n2 * 1.6) +
      urbanFarClimb * (22.0 + Math.max(0, n1) * 11.5));

  // Final dreamy flower meadow: soft, broad, rolling sunlit hills
  const softRoll =
    Math.sin(x * 0.036 + 0.9) * Math.cos(z * 0.032 + 0.3) * 4.4 +
    Math.sin(x * 0.072 - z * 0.055) * 1.65;
  const sideSwell = smoothstep(5.5, 42, dist) * (5.2 + softRoll);
  const farGentleDip = smoothstep(55, 98, dist) * 2.4;
  const meadowRelief = meadowWeight * (outerBlend * (1.2 + sideSwell) - farGentleDip);

  // Sit slightly lower beneath the asphalt in the Session Road zone so terrain never Z-fights the street
  const baseOffset = THREE.MathUtils.lerp(0.36, 0.22, baguioWeight * (1 - urbanHillBlend));
  let y = near.y - baseOffset + plainsRelief + baguioHills + meadowRelief;

  // Carve river valley beneath Bridge 1
  for (const b of BRIDGES) {
    const mid = (b.startU + b.endU) * 0.5;
    const half = (b.endU - b.startU) * 0.5;
    const along = Math.abs(u - mid) / half;
    if (along < 1.35) {
      const carve = 1 - smoothstep(0.15, 1.25, along);
      const wideCarve = 1 - smoothstep(26, 72, dist) * 0.45;
      y -= b.depth * carve * wideCarve;
    }
  }

  return y;
}

const _b1Mid = new THREE.Vector3();
TRACK_CURVE.getPointAt((BRIDGES[0].startU + BRIDGES[0].endU) * 0.5, _b1Mid);
export const BRIDGE1_WATER_Y = _b1Mid.y - 2.45;
export const BRIDGE1_CENTER = _b1Mid.clone();

// Position of Barth's translucent boundary rings right as the train enters Baguio off Bridge 1
export const BOUNDARY_U = 0.226;
export const BOUNDARY_FRAME = sampleTrackFrame(BOUNDARY_U, {
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
  bank: 0,
});

export interface AtmosphereState {
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunGlow: THREE.Color;
  sunIntensity: number;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  meadowFactor: number;
  baguioFactor: number;
}

// 1. Tarlac — Warm sunlit plains
const P1_ZENITH = new THREE.Color('#6f9dc2');
const P1_MID = new THREE.Color('#d9be92');
const P1_HORIZON = new THREE.Color('#f7e2bc');
const P1_FOG = new THREE.Color('#ecd5ad');
const P1_SUN = new THREE.Color('#ffe4b5');
const P1_GLOW = new THREE.Color('#ffe0a3');
const P1_AMB = new THREE.Color('#f7dcb0');
const P1_HSKY = new THREE.Color('#fce5bd');
const P1_HGRD = new THREE.Color('#8e6e46');

// 2. Baguio Session Road — Cool, soft bright overcast/misty daylight with drifting fog
const P2_ZENITH = new THREE.Color('#6b95b8');
const P2_MID = new THREE.Color('#a7c2cf');
const P2_HORIZON = new THREE.Color('#dce8ec');
const P2_FOG = new THREE.Color('#cedce0');
const P2_SUN = new THREE.Color('#eef6fa');
const P2_GLOW = new THREE.Color('#e6f1f6');
const P2_AMB = new THREE.Color('#c2d4dc');
const P2_HSKY = new THREE.Color('#d8e8ef');
const P2_HGRD = new THREE.Color('#5a646b');

// 3. Final dreamy sunny flower hills — bright blue sky, crisp daylight, cool violet-blue shadows (NO orange)
const P3_ZENITH = new THREE.Color('#2778c8');
const P3_MID = new THREE.Color('#6bb3ea');
const P3_HORIZON = new THREE.Color('#d2ebfc');
const P3_FOG = new THREE.Color('#c7e3f7');
const P3_SUN = new THREE.Color('#fffef7');
const P3_GLOW = new THREE.Color('#eef7ff');
const P3_AMB = new THREE.Color('#cfe4fa');
const P3_HSKY = new THREE.Color('#b9dfff');
const P3_HGRD = new THREE.Color('#6671b3');

const SUN_DIR_1 = new THREE.Vector3(0.62, 0.44, -0.65).normalize();
const SUN_DIR_2 = new THREE.Vector3(0.32, 0.68, -0.66).normalize();
const SUN_DIR_3 = new THREE.Vector3(-0.48, 0.62, -0.62).normalize();

export function sampleAtmosphere(
  progress: number,
  out: AtmosphereState
): AtmosphereState {
  const t12 = smoothstep(0.14, 0.27, progress);
  const t23 = smoothstep(0.60, 0.78, progress);

  out.skyZenith.copy(P1_ZENITH).lerp(P2_ZENITH, t12).lerp(P3_ZENITH, t23);
  out.skyMid.copy(P1_MID).lerp(P2_MID, t12).lerp(P3_MID, t23);
  out.skyHorizon.copy(P1_HORIZON).lerp(P2_HORIZON, t12).lerp(P3_HORIZON, t23);
  out.fogColor.copy(P1_FOG).lerp(P2_FOG, t12).lerp(P3_FOG, t23);
  out.sunColor.copy(P1_SUN).lerp(P2_SUN, t12).lerp(P3_SUN, t23);
  out.sunGlow.copy(P1_GLOW).lerp(P2_GLOW, t12).lerp(P3_GLOW, t23);
  out.ambientColor.copy(P1_AMB).lerp(P2_AMB, t12).lerp(P3_AMB, t23);
  out.hemiSky.copy(P1_HSKY).lerp(P2_HSKY, t12).lerp(P3_HSKY, t23);
  out.hemiGround.copy(P1_HGRD).lerp(P2_HGRD, t12).lerp(P3_HGRD, t23);
  out.sunDir.copy(SUN_DIR_1).lerp(SUN_DIR_2, t12).lerp(SUN_DIR_3, t23).normalize();

  out.sunIntensity = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(2.0, 1.55, t12),
    2.25,
    t23
  );
  out.ambientIntensity = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.62, 0.88, t12),
    0.76,
    t23
  );
  // Soft cool Baguio drifting haze in the middle, clearing into crisp sunny flower hills
  out.fogDensity = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.0082, 0.0112, t12),
    0.0056,
    t23
  );
  out.baguioFactor = t12 * (1 - t23);
  out.meadowFactor = t23;

  return out;
}
