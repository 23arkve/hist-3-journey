import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  HILLSIDE_HOUSE_ROOFS,
  HILLSIDE_HOUSE_WALLS,
  JEEPNEY_COLORS,
  PASSERBY_JACKETS,
  SESSION_BUILDING_PALETTES,
  UMBRELLA_COLORS,
} from '../data/sessionRoadData';
import {
  FRIENDS_U,
  getTerrainHeight,
  sampleTrackFrame,
  SESSION_END_U,
  SESSION_START_U,
  smoothstep,
  TRACK_TOTAL_LENGTH,
  TrackFrame,
} from './journeySpline';
import { buildJeepneyGeometries, buildTaxiGeometries } from './vehicleGeometries';

interface SessionRoadProps {
  simTimeRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build a sloping street or sidewalk ribbon smoothly aligned to the Session Road spline */
function buildStreetRibbon(
  uStart: number,
  uEnd: number,
  segments: number,
  leftOffset: number,
  rightOffset: number,
  heightOffset: number,
  skirtDepth = 0,
  widenFriendsPocket = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const frame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    bank: 0,
  };

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = THREE.MathUtils.lerp(uStart, uEnd, t);
    sampleTrackFrame(u, frame);

    // Subtle taper down at the very ends so the asphalt joins the gravel bed cleanly
    const endFade =
      smoothstep(0.0, 0.035, t) * (1 - smoothstep(0.965, 1.0, t));
    const yTop = frame.position.y + THREE.MathUtils.lerp(-0.18, heightOffset, endFade);

    let rOff = rightOffset;
    if (widenFriendsPocket) {
      const pocket = 1 - smoothstep(0.022, 0.044, Math.abs(u - FRIENDS_U));
      rOff += pocket * 1.45;
    }

    const lx = frame.position.x + frame.right.x * leftOffset;
    const lz = frame.position.z + frame.right.z * leftOffset;
    const rx = frame.position.x + frame.right.x * rOff;
    const rz = frame.position.z + frame.right.z * rOff;

    if (skirtDepth > 0) {
      // 4 verts per ring: left-bottom, left-top, right-top, right-bottom
      positions.push(
        lx, yTop - skirtDepth, lz,
        lx, yTop, lz,
        rx, yTop, rz,
        rx, yTop - skirtDepth, rz
      );
      if (i < segments) {
        const base = i * 4;
        const next = (i + 1) * 4;
        // Left curb face
        indices.push(base, base + 1, next, base + 1, next + 1, next);
        // Top surface
        indices.push(base + 1, base + 2, next + 1, base + 2, next + 2, next + 1);
        // Right curb face
        indices.push(base + 2, base + 3, next + 2, base + 3, next + 3, next + 2);
      }
    } else {
      positions.push(lx, yTop, lz, rx, yTop, rz);
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface VehicleSpec {
  laneOffset: number;
  baseU: number;
  dir: 1 | -1; // 1 = uphill, -1 = downhill
  speedU: number; // 0 = parked
  color: string;
}

interface PasserbySpec {
  side: 1 | -1;
  baseU: number;
  sdist: number;
  walking: boolean;
  dir: 1 | -1;
  speedU: number;
  phase: number;
  scale: number;
  jacketColor: string;
  pantsColor: string;
  skinColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
  chatYaw: number;
}

interface FogWispDef {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  phase: number;
  speed: number;
}

/**
 * Present-day Baguio Session Road in low-poly:
 * - Sloping asphalt boulevard with embedded tram rails, curbs, sidewalks, lane dashes & zebra crossings
 * - Iconic multi-storey terracotta-red & blue-trimmed white buildings with shops, cafés, awnings & signs
 * - Leafy curb planters & street trees (leaving her friends' café pocket wide open)
 * - Curved street lamps & overhead tram/utility wires
 * - Instanced white Baguio taxis & colorful jeepneys gliding gently along the opposite lane
 * - Instanced passersby in cozy jackets walking, chatting & holding umbrellas
 * - Hills packed with colorful low-poly Baguio houses & subtle distant twin-spire landmark silhouette
 * - Cool soft drifting Baguio fog wisps
 */
export function SessionRoad({ simTimeRef, reducedMotion }: SessionRoadProps) {
  // Static instanced refs
  const markingsRef = useRef<THREE.InstancedMesh>(null);
  const planterBoxRef = useRef<THREE.InstancedMesh>(null);
  const planterShrubRef = useRef<THREE.InstancedMesh>(null);
  const streetTreeTrunkRef = useRef<THREE.InstancedMesh>(null);
  const streetTreeCrownRef = useRef<THREE.InstancedMesh>(null);

  const bldgBodyRef = useRef<THREE.InstancedMesh>(null);
  const bldgRoofRef = useRef<THREE.InstancedMesh>(null);
  const bldgAwningRef = useRef<THREE.InstancedMesh>(null);
  const bldgSignRef = useRef<THREE.InstancedMesh>(null);
  const bldgShopGlowRef = useRef<THREE.InstancedMesh>(null);
  const bldgWinTrimRef = useRef<THREE.InstancedMesh>(null);
  const bldgWinPaneRef = useRef<THREE.InstancedMesh>(null);

  const lampPostRef = useRef<THREE.InstancedMesh>(null);
  const lampArmRef = useRef<THREE.InstancedMesh>(null);
  const lampGlobeRef = useRef<THREE.InstancedMesh>(null);

  const hillHouseWallRef = useRef<THREE.InstancedMesh>(null);
  const hillHouseRoofRef = useRef<THREE.InstancedMesh>(null);

  // Dynamic instanced refs (smoothly driven from simTimeRef)
  const taxiBodyRef = useRef<THREE.InstancedMesh>(null);
  const taxiGlassRef = useRef<THREE.InstancedMesh>(null);
  const taxiDarkRef = useRef<THREE.InstancedMesh>(null);
  const taxiChromeRef = useRef<THREE.InstancedMesh>(null);
  const taxiTailRef = useRef<THREE.InstancedMesh>(null);
  const taxiSignRef = useRef<THREE.InstancedMesh>(null);

  const jeepPaintRef = useRef<THREE.InstancedMesh>(null);
  const jeepRoofRef = useRef<THREE.InstancedMesh>(null);
  const jeepChromeRef = useRef<THREE.InstancedMesh>(null);
  const jeepDarkRef = useRef<THREE.InstancedMesh>(null);
  const jeepGlassRef = useRef<THREE.InstancedMesh>(null);
  const jeepTailRef = useRef<THREE.InstancedMesh>(null);

  const pedLegsRef = useRef<THREE.InstancedMesh>(null);
  const pedTorsoRef = useRef<THREE.InstancedMesh>(null);
  const pedHeadRef = useRef<THREE.InstancedMesh>(null);
  const pedUmbrellaRef = useRef<THREE.InstancedMesh>(null);

  const fogWispRefs = useRef<(THREE.Mesh | null)[]>([]);

  const taxiGeos = useMemo(() => buildTaxiGeometries(), []);
  const jeepGeos = useMemo(() => buildJeepneyGeometries(), []);

  // 1. Street asphalt, raised sidewalks, and overhead tram/utility wires
  const { asphaltGeo, leftWalkGeo, rightWalkGeo, wireGeo, cathedralAnchor } = useMemo(() => {
    const asphalt = buildStreetRibbon(
      SESSION_START_U,
      SESSION_END_U,
      68,
      -7.15,
      7.15,
      -0.016,
      0,
      false
    );
    const leftWalk = buildStreetRibbon(
      SESSION_START_U + 0.004,
      SESSION_END_U - 0.004,
      62,
      -10.6,
      -7.0,
      0.16,
      0.55,
      false
    );
    const rightWalk = buildStreetRibbon(
      SESSION_START_U + 0.004,
      SESSION_END_U - 0.004,
      62,
      7.0,
      10.6,
      0.16,
      0.55,
      true
    );

    // Overhead tram catenary wire + subtle cross-span support wires + side utility lines
    const wireVerts: number[] = [];
    const wireSegs = 46;
    const f0: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    const f1: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    for (let i = 0; i < wireSegs; i++) {
      const u0 = THREE.MathUtils.lerp(SESSION_START_U + 0.008, SESSION_END_U - 0.008, i / wireSegs);
      const u1 = THREE.MathUtils.lerp(
        SESSION_START_U + 0.008,
        SESSION_END_U - 0.008,
        (i + 1) / wireSegs
      );
      sampleTrackFrame(u0, f0);
      sampleTrackFrame(u1, f1);

      // Center tram contact wire + upper messenger wire
      const sag0 = Math.sin((i % 4) * (Math.PI / 4)) * 0.08;
      const sag1 = Math.sin(((i + 1) % 4) * (Math.PI / 4)) * 0.08;
      wireVerts.push(
        f0.position.x, f0.position.y + 4.45 - sag0, f0.position.z,
        f1.position.x, f1.position.y + 4.45 - sag1, f1.position.z
      );
      // Left-side utility wire along lamp poles
      wireVerts.push(
        f0.position.x - f0.right.x * 7.25, f0.position.y + 5.15 - sag0 * 1.4, f0.position.z - f0.right.z * 7.25,
        f1.position.x - f1.right.x * 7.25, f1.position.y + 5.15 - sag1 * 1.4, f1.position.z - f1.right.z * 7.25
      );
      // Right-side utility wire along lamp poles
      wireVerts.push(
        f0.position.x + f0.right.x * 7.25, f0.position.y + 5.15 - sag0 * 1.4, f0.position.z + f0.right.z * 7.25,
        f1.position.x + f1.right.x * 7.25, f1.position.y + 5.15 - sag1 * 1.4, f1.position.z + f1.right.z * 7.25
      );
      // Periodic cross-span wires supporting the center tram wire
      if (i % 5 === 0) {
        wireVerts.push(
          f0.position.x - f0.right.x * 7.25, f0.position.y + 4.85, f0.position.z - f0.right.z * 7.25,
          f0.position.x, f0.position.y + 4.45, f0.position.z,
          f0.position.x, f0.position.y + 4.45, f0.position.z,
          f0.position.x + f0.right.x * 7.25, f0.position.y + 4.85, f0.position.z + f0.right.z * 7.25
        );
      }
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));

    // Distant hilltop Baguio Cathedral twin-spire silhouette peeking above upper-right rooftops (like Photo 2)
    sampleTrackFrame(0.475, f0);
    const cathX = f0.position.x + f0.right.x * 27.5;
    const cathZ = f0.position.z + f0.right.z * 27.5;
    const cathY = getTerrainHeight(cathX, cathZ) - 0.6;
    const cathYaw = Math.atan2(-f0.right.x, -f0.right.z);

    return {
      asphaltGeo: asphalt,
      leftWalkGeo: leftWalk,
      rightWalkGeo: rightWalk,
      wireGeo: wGeo,
      cathedralAnchor: { pos: new THREE.Vector3(cathX, cathY, cathZ), yaw: cathYaw },
    };
  }, []);

  // Pre-compute counts & specs for vehicles, passersby, buildings, hillside houses, and fog wisps
  const {
    taxis,
    jeepneys,
    passersby,
    umbrellaCount,
    fogWisps,
    markingCount,
    planterCount,
    streetTreeCount,
    buildingCount,
    windowCount,
    lampCount,
    hillHouseCount,
  } = useMemo(() => {
    const rng = mulberry32(2600); // Baguio zip code 2600!

    // White Baguio taxis: 4 cruising calmly in the left lane + 5 parked neatly well clear of zebra crossings
    const taxiList: VehicleSpec[] = [
      { laneOffset: -4.15, baseU: 0.27, dir: -1, speedU: 0.0115, color: '#f3f5f6' },
      { laneOffset: -4.15, baseU: 0.36, dir: -1, speedU: 0.0115, color: '#edf0f2' },
      { laneOffset: -4.15, baseU: 0.45, dir: -1, speedU: 0.0115, color: '#f4f6f7' },
      { laneOffset: -4.15, baseU: 0.53, dir: -1, speedU: 0.0115, color: '#eef2f3' },
      { laneOffset: 4.55, baseU: 0.308, dir: 1, speedU: 0.0, color: '#f2f4f5' },
      { laneOffset: 4.55, baseU: 0.506, dir: 1, speedU: 0.0, color: '#f4f6f7' },
      { laneOffset: -5.85, baseU: 0.312, dir: -1, speedU: 0.0, color: '#eff2f4' },
      { laneOffset: -5.85, baseU: 0.495, dir: -1, speedU: 0.0, color: '#f3f5f6' },
    ];

    // Colorful Philippine jeepneys spaced cleanly between taxis in the left lane + 2 parked clear of crosswalks
    const jeepList: VehicleSpec[] = [
      { laneOffset: -4.15, baseU: 0.315, dir: -1, speedU: 0.0115, color: JEEPNEY_COLORS[0] },
      { laneOffset: -4.15, baseU: 0.405, dir: -1, speedU: 0.0115, color: JEEPNEY_COLORS[1] },
      { laneOffset: -4.15, baseU: 0.495, dir: -1, speedU: 0.0115, color: JEEPNEY_COLORS[2] },
      { laneOffset: 4.55, baseU: 0.255, dir: 1, speedU: 0.0, color: JEEPNEY_COLORS[3] },
      { laneOffset: 4.55, baseU: 0.554, dir: 1, speedU: 0.0, color: JEEPNEY_COLORS[4] },
    ];

    // 38 passersby in cozy jackets walking, chatting & carrying umbrellas
    const skins = ['#d8a67e', '#cc9872', '#dfb18b', '#c48f69'];
    const pants = ['#2b3340', '#38343a', '#46413b', '#262d38'];
    const pedList: PasserbySpec[] = [];
    let umbCount = 0;

    // 22 gentle walkers on both sidewalks
    for (let i = 0; i < 22; i++) {
      const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
      let baseU = SESSION_START_U + 0.015 + rng() * (SESSION_END_U - SESSION_START_U - 0.03);
      if (side === 1 && Math.abs(baseU - FRIENDS_U) < 0.032) {
        baseU = baseU < FRIENDS_U ? FRIENDS_U - 0.042 : FRIENDS_U + 0.042;
      }
      const hasUmbrella = i % 3 === 0;
      if (hasUmbrella) umbCount++;
      pedList.push({
        side,
        baseU,
        sdist: side * (8.15 + rng() * 1.45),
        walking: true,
        dir: rng() > 0.5 ? 1 : -1,
        speedU: 0.0024 + rng() * 0.0014,
        phase: rng() * Math.PI * 2,
        scale: 0.92 + rng() * 0.14,
        jacketColor: PASSERBY_JACKETS[Math.floor(rng() * PASSERBY_JACKETS.length)],
        pantsColor: pants[Math.floor(rng() * pants.length)],
        skinColor: skins[Math.floor(rng() * skins.length)],
        hasUmbrella,
        umbrellaColor: UMBRELLA_COLORS[Math.floor(rng() * UMBRELLA_COLORS.length)],
        chatYaw: 0,
      });
    }

    // 16 chatting passersby in cozy pairs outside shops & cafés
    const chatSpots: { side: 1 | -1; u: number }[] = [
      { side: 1, u: 0.285 },
      { side: 1, u: 0.345 },
      { side: 1, u: 0.485 },
      { side: 1, u: 0.535 },
      { side: -1, u: 0.295 },
      { side: -1, u: 0.375 },
      { side: -1, u: 0.445 },
      { side: -1, u: 0.515 },
    ];
    for (const spot of chatSpots) {
      const baseSdist = spot.side * (8.65 + rng() * 0.7);
      for (let pairIdx = 0; pairIdx < 2; pairIdx++) {
        const hasUmbrella = pairIdx === 0 && rng() > 0.55;
        if (hasUmbrella) umbCount++;
        pedList.push({
          side: spot.side,
          baseU: spot.u + (pairIdx === 0 ? -0.0028 : 0.0028),
          sdist: baseSdist + (pairIdx === 0 ? -0.12 : 0.12),
          walking: false,
          dir: pairIdx === 0 ? 1 : -1,
          speedU: 0,
          phase: rng() * Math.PI * 2,
          scale: 0.93 + rng() * 0.13,
          jacketColor: PASSERBY_JACKETS[Math.floor(rng() * PASSERBY_JACKETS.length)],
          pantsColor: pants[Math.floor(rng() * pants.length)],
          skinColor: skins[Math.floor(rng() * skins.length)],
          hasUmbrella,
          umbrellaColor: UMBRELLA_COLORS[Math.floor(rng() * UMBRELLA_COLORS.length)],
          chatYaw: pairIdx === 0 ? 0.15 : Math.PI - 0.15,
        });
      }
    }

    // Cool soft Baguio drifting fog wisps floating gently over the upper hills and rooflines
    const wisps: FogWispDef[] = [];
    const f: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    for (let i = 0; i < 12; i++) {
      const u = THREE.MathUtils.lerp(SESSION_START_U + 0.02, SESSION_END_U + 0.02, i / 11);
      sampleTrackFrame(u, f);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 16 + rng() * 28;
      wisps.push({
        x: f.position.x + f.right.x * side * dist,
        y: f.position.y + 8.5 + rng() * 9.5,
        z: f.position.z + f.right.z * side * dist,
        sx: 12 + rng() * 12,
        sy: 1.5 + rng() * 1.2,
        sz: 9 + rng() * 8,
        phase: rng() * Math.PI * 2,
        speed: 0.06 + rng() * 0.05,
      });
    }

    return {
      taxis: taxiList,
      jeepneys: jeepList,
      passersby: pedList,
      umbrellaCount: Math.max(1, umbCount),
      fogWisps: wisps,
      markingCount: 140,
      planterCount: 24,
      streetTreeCount: 20,
      buildingCount: 34,
      windowCount: 240,
      lampCount: 26,
      hillHouseCount: 224,
    };
  }, []);

  // Populate all static Session Road instances once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rng = mulberry32(8126);
    const mat = new THREE.Matrix4();
    const flatFwd = new THREE.Vector3();
    const flatRight = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const back = new THREE.Vector3();
    const frame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };

    const setTrackBasis = (f: TrackFrame) => {
      back.copy(f.tangent).negate();
      mat.makeBasis(f.right, f.up, back);
      dummy.quaternion.setFromRotationMatrix(mat);
    };

    const setVerticalTrackBasis = (f: TrackFrame) => {
      flatFwd.set(f.tangent.x, 0, f.tangent.z).normalize();
      flatRight.crossVectors(flatFwd, worldUp).normalize();
      back.copy(flatFwd).negate();
      mat.makeBasis(flatRight, worldUp, back);
      dummy.quaternion.setFromRotationMatrix(mat);
    };

    // --- 1. Lane dashes & 4 zebra pedestrian crossings ---
    let mIdx = 0;
    const zebraUs = [0.275, 0.355, 0.472, 0.538];
    // Zebra stripes (9 bars per crossing = 36 instances)
    for (const zu of zebraUs) {
      sampleTrackFrame(zu, frame);
      setTrackBasis(frame);
      for (let b = -4; b <= 4; b++) {
        if (mIdx >= markingCount) break;
        const lat = b * 1.42;
        dummy.position.set(
          frame.position.x + frame.right.x * lat,
          frame.position.y + 0.004,
          frame.position.z + frame.right.z * lat
        );
        dummy.scale.set(0.62, 0.012, 2.45);
        dummy.updateMatrix();
        markingsRef.current?.setMatrixAt(mIdx++, dummy.matrix);
      }
    }
    // Dashed lane dividers on both sides of the tram rails
    const dashSteps = 44;
    for (let i = 0; i < dashSteps && mIdx + 1 < markingCount; i++) {
      const u = THREE.MathUtils.lerp(SESSION_START_U + 0.012, SESSION_END_U - 0.012, i / (dashSteps - 1));
      if (zebraUs.some((zu) => Math.abs(u - zu) < 0.014)) continue;
      sampleTrackFrame(u, frame);
      setTrackBasis(frame);
      for (const lat of [-2.15, 2.15]) {
        if (mIdx >= markingCount) break;
        dummy.position.set(
          frame.position.x + frame.right.x * lat,
          frame.position.y + 0.002,
          frame.position.z + frame.right.z * lat
        );
        dummy.scale.set(0.14, 0.01, 1.45);
        dummy.updateMatrix();
        markingsRef.current?.setMatrixAt(mIdx++, dummy.matrix);
      }
    }
    while (mIdx < markingCount) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      markingsRef.current?.setMatrixAt(mIdx++, dummy.matrix);
    }

    // --- 2. Curbstone planters & leafy rounded Session Road street trees (matching Photo 1 & 2) ---
    let pIdx = 0;
    let tIdx = 0;
    const leafShades = ['#3d6e43', '#497d4d', '#34613b', '#528554'];
    const shrubShades = ['#4b7a45', '#5a8b4f', '#3d693c'];
    // Lush rhythmic row along the left sidewalk curb (-7.55m), like Photo 1's leafy green left side
    for (let i = 0; i < 16; i++) {
      const u = THREE.MathUtils.lerp(SESSION_START_U + 0.014, SESSION_END_U - 0.014, i / 15);
      sampleTrackFrame(u, frame);
      setVerticalTrackBasis(frame);
      const px = frame.position.x - frame.right.x * 7.65;
      const pz = frame.position.z - frame.right.z * 7.65;
      const py = frame.position.y + 0.16;

      if (pIdx < planterCount) {
        dummy.position.set(px, py + 0.24, pz);
        dummy.scale.set(1.15, 0.48, 2.4);
        dummy.updateMatrix();
        planterBoxRef.current?.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(px, py + 0.62, pz);
        dummy.scale.set(0.75, 0.45, 1.35);
        dummy.updateMatrix();
        planterShrubRef.current?.setMatrixAt(pIdx, dummy.matrix);
        color.set(shrubShades[i % shrubShades.length]);
        planterShrubRef.current?.setColorAt(pIdx, color);
        pIdx++;
      }

      if (tIdx < streetTreeCount && i % 1 === 0 && tIdx < 15) {
        const s = 0.92 + rng() * 0.28;
        dummy.position.set(px, py + 1.25 * s, pz);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        streetTreeTrunkRef.current?.setMatrixAt(tIdx, dummy.matrix);

        dummy.position.set(px, py + 2.85 * s, pz);
        dummy.scale.set(s * 1.48, s * 1.18, s * 1.48);
        dummy.updateMatrix();
        streetTreeCrownRef.current?.setMatrixAt(tIdx, dummy.matrix);
        color.set(leafShades[Math.floor(rng() * leafShades.length)]);
        streetTreeCrownRef.current?.setColorAt(tIdx, color);
        tIdx++;
      }
    }
    // Select right-curb planters STRICTLY outside the friends' clear spot
    const rightPlanterUs = [0.262, 0.305, 0.342, 0.488, 0.525, 0.552];
    for (let i = 0; i < rightPlanterUs.length; i++) {
      const u = rightPlanterUs[i];
      sampleTrackFrame(u, frame);
      setVerticalTrackBasis(frame);
      const px = frame.position.x + frame.right.x * 7.65;
      const pz = frame.position.z + frame.right.z * 7.65;
      const py = frame.position.y + 0.16;

      if (pIdx < planterCount) {
        dummy.position.set(px, py + 0.22, pz);
        dummy.scale.set(0.95, 0.44, 1.75);
        dummy.updateMatrix();
        planterBoxRef.current?.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(px, py + 0.58, pz);
        dummy.scale.set(0.62, 0.42, 0.95);
        dummy.updateMatrix();
        planterShrubRef.current?.setMatrixAt(pIdx, dummy.matrix);
        color.set(shrubShades[(i + 1) % shrubShades.length]);
        planterShrubRef.current?.setColorAt(pIdx, color);
        pIdx++;
      }
      if (tIdx < streetTreeCount && i % 2 === 0) {
        const s = 0.8 + rng() * 0.2;
        dummy.position.set(px, py + 1.15 * s, pz);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        streetTreeTrunkRef.current?.setMatrixAt(tIdx, dummy.matrix);

        dummy.position.set(px, py + 2.55 * s, pz);
        dummy.scale.set(s * 1.25, s * 1.05, s * 1.25);
        dummy.updateMatrix();
        streetTreeCrownRef.current?.setMatrixAt(tIdx, dummy.matrix);
        color.set(leafShades[Math.floor(rng() * leafShades.length)]);
        streetTreeCrownRef.current?.setColorAt(tIdx, color);
        tIdx++;
      }
    }
    while (pIdx < planterCount) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      planterBoxRef.current?.setMatrixAt(pIdx, dummy.matrix);
      planterShrubRef.current?.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
    while (tIdx < streetTreeCount) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      streetTreeTrunkRef.current?.setMatrixAt(tIdx, dummy.matrix);
      streetTreeCrownRef.current?.setMatrixAt(tIdx, dummy.matrix);
      tIdx++;
    }

    // --- 3. Multi-storey Session Road buildings with shops, cafés, awnings, signs & framed windows ---
    let bIdx = 0;
    let wIdx = 0;
    const perSide = 17;
    const stretchLen = (SESSION_END_U - SESSION_START_U - 0.022) * TRACK_TOTAL_LENGTH;
    const slotLen = stretchLen / perSide;

    for (const side of [1, -1] as const) {
      for (let i = 0; i < perSide && bIdx < buildingCount; i++) {
        const u = THREE.MathUtils.lerp(
          SESSION_START_U + 0.016,
          SESSION_END_U - 0.016,
          (i + 0.5) / perSide
        );
        sampleTrackFrame(u, frame);
        setVerticalTrackBasis(frame);

        const isFriendsCafe = side === 1 && Math.abs(u - FRIENDS_U) < 0.026;
        // Pick classic Session Road terracotta-red & crisp blue-trimmed white heritage palettes prominently
        const pal = isFriendsCafe
          ? SESSION_BUILDING_PALETTES[0] // Warm iconic terracotta-red heritage café behind her friends
          : SESSION_BUILDING_PALETTES[(i + (side === 1 ? 0 : 2)) % SESSION_BUILDING_PALETTES.length];

        const storeys = isFriendsCafe ? 3 : 2 + Math.floor(rng() * 3); // 2 to 4 storeys
        const height = storeys * 2.95 + 1.1;
        const depth = 5.6 + rng() * 1.1;
        const width = Math.max(4.6, slotLen * (0.88 + rng() * 0.1));
        const baseY = frame.position.y + 0.16;

        // Front facade line: ±10.35m normally, recessed slightly to +11.65m behind her friends' café pocket
        const frontOffset = side * (isFriendsCafe ? 11.65 : 10.35);
        const centerOffset = frontOffset + side * (depth * 0.5);
        const bx = frame.position.x + flatRight.x * centerOffset;
        const bz = frame.position.z + flatRight.z * centerOffset;

        // Main building mass (extends 2.0m below sidewalk so zero floating on the Baguio slope)
        const totalH = height + 2.0;
        dummy.position.set(bx, baseY + height * 0.5 - 1.0, bz);
        dummy.scale.set(depth, totalH, width);
        dummy.updateMatrix();
        bldgBodyRef.current?.setMatrixAt(bIdx, dummy.matrix);
        color.set(pal.body);
        bldgBodyRef.current?.setColorAt(bIdx, color);

        // Roof cornice / parapet cap
        dummy.position.set(bx, baseY + height + 0.22, bz);
        dummy.scale.set(depth + 0.35, 0.48, width + 0.2);
        dummy.updateMatrix();
        bldgRoofRef.current?.setMatrixAt(bIdx, dummy.matrix);
        color.set(pal.roof);
        bldgRoofRef.current?.setColorAt(bIdx, color);

        // Street-facing ground-floor warm shop/café glowing storefront window
        const fx = frame.position.x + flatRight.x * (frontOffset - side * 0.04);
        const fz = frame.position.z + flatRight.z * (frontOffset - side * 0.04);
        dummy.position.set(fx, baseY + 1.38, fz);
        dummy.scale.set(0.14, 2.25, width * 0.78);
        dummy.updateMatrix();
        bldgShopGlowRef.current?.setMatrixAt(bIdx, dummy.matrix);

        // Dark curved/sloped awning projecting gently over the sidewalk
        const awnOffset = frontOffset - side * 0.82;
        dummy.position.set(
          frame.position.x + flatRight.x * awnOffset,
          baseY + 2.86,
          frame.position.z + flatRight.z * awnOffset
        );
        dummy.scale.set(1.65, 0.24, width * 0.88);
        dummy.updateMatrix();
        bldgAwningRef.current?.setMatrixAt(bIdx, dummy.matrix);
        color.set(pal.awning);
        bldgAwningRef.current?.setColorAt(bIdx, color);

        // Simple colorful café/shop signboard above the awning (clean geometric color block, no brand logos)
        const signOffset = frontOffset - side * 0.14;
        dummy.position.set(
          frame.position.x + flatRight.x * signOffset,
          baseY + 3.42,
          frame.position.z + flatRight.z * signOffset
        );
        dummy.scale.set(0.18, 0.66, width * 0.54);
        dummy.updateMatrix();
        bldgSignRef.current?.setMatrixAt(bIdx, dummy.matrix);
        color.set(pal.sign);
        bldgSignRef.current?.setColorAt(bIdx, color);

        // Framed upper-storey heritage windows (white or slate-blue surrounds + recessed glass panes)
        const cols = width > 5.4 ? 3 : 2;
        const winRows = Math.min(3, storeys - 1);
        for (let r = 0; r < winRows; r++) {
          const wy = baseY + 4.95 + r * 2.85;
          for (let c = 0; c < cols; c++) {
            if (wIdx >= windowCount) break;
            const along = ((c + 0.5) / cols - 0.5) * (width * 0.72);
            const wx =
              frame.position.x +
              flatRight.x * (frontOffset - side * 0.06) +
              flatFwd.x * along;
            const wz =
              frame.position.z +
              flatRight.z * (frontOffset - side * 0.06) +
              flatFwd.z * along;

            // Trim surround (white on terracotta facades, slate-blue on white facades — just like the photos!)
            dummy.position.set(wx, wy, wz);
            dummy.scale.set(0.16, 1.55, 1.12);
            dummy.updateMatrix();
            bldgWinTrimRef.current?.setMatrixAt(wIdx, dummy.matrix);
            color.set(pal.trim);
            bldgWinTrimRef.current?.setColorAt(wIdx, color);

            // Recessed glazed window pane
            const px =
              frame.position.x +
              flatRight.x * (frontOffset - side * 0.12) +
              flatFwd.x * along;
            const pz =
              frame.position.z +
              flatRight.z * (frontOffset - side * 0.12) +
              flatFwd.z * along;
            dummy.position.set(px, wy, pz);
            dummy.scale.set(0.08, 1.24, 0.82);
            dummy.updateMatrix();
            bldgWinPaneRef.current?.setMatrixAt(wIdx, dummy.matrix);
            wIdx++;
          }
        }
        bIdx++;
      }
    }
    while (bIdx < buildingCount) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      bldgBodyRef.current?.setMatrixAt(bIdx, dummy.matrix);
      bldgRoofRef.current?.setMatrixAt(bIdx, dummy.matrix);
      bldgAwningRef.current?.setMatrixAt(bIdx, dummy.matrix);
      bldgSignRef.current?.setMatrixAt(bIdx, dummy.matrix);
      bldgShopGlowRef.current?.setMatrixAt(bIdx, dummy.matrix);
      bIdx++;
    }
    while (wIdx < windowCount) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      bldgWinTrimRef.current?.setMatrixAt(wIdx, dummy.matrix);
      bldgWinPaneRef.current?.setMatrixAt(wIdx, dummy.matrix);
      wIdx++;
    }

    // --- 4. Street lamps along both curbs ---
    let lIdx = 0;
    const lampPairs = 13;
    for (let i = 0; i < lampPairs; i++) {
      const u = THREE.MathUtils.lerp(SESSION_START_U + 0.015, SESSION_END_U - 0.015, i / (lampPairs - 1));
      sampleTrackFrame(u, frame);
      setVerticalTrackBasis(frame);
      for (const side of [-1, 1] as const) {
        if (lIdx >= lampCount) break;
        // Keep the immediate foreground in front of her friends completely unobstructed
        if (side === 1 && Math.abs(u - FRIENDS_U) < 0.022) {
          dummy.position.set(0, -300, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          lampPostRef.current?.setMatrixAt(lIdx, dummy.matrix);
          lampArmRef.current?.setMatrixAt(lIdx, dummy.matrix);
          lampGlobeRef.current?.setMatrixAt(lIdx, dummy.matrix);
          lIdx++;
          continue;
        }
        const lx = frame.position.x + flatRight.x * side * 7.25;
        const lz = frame.position.z + flatRight.z * side * 7.25;
        const ly = frame.position.y + 0.16;

        dummy.position.set(lx, ly + 2.75, lz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPostRef.current?.setMatrixAt(lIdx, dummy.matrix);

        // Overhanging bracket arm pointing inward over the street
        dummy.position.set(
          lx - flatRight.x * side * 0.58,
          ly + 5.38,
          lz - flatRight.z * side * 0.58
        );
        dummy.scale.set(1.2, 0.1, 0.1);
        dummy.updateMatrix();
        lampArmRef.current?.setMatrixAt(lIdx, dummy.matrix);

        // Warm soft lamp fixture
        dummy.position.set(
          lx - flatRight.x * side * 1.12,
          ly + 5.22,
          lz - flatRight.z * side * 1.12
        );
        dummy.scale.set(0.24, 0.18, 0.24);
        dummy.updateMatrix();
        lampGlobeRef.current?.setMatrixAt(lIdx, dummy.matrix);
        lIdx++;
      }
    }

    // --- 5. Hills packed with colorful low-poly Baguio houses behind Session Road ---
    for (let i = 0; i < hillHouseCount; i++) {
      // Distribute densely along both climbing Baguio flanks + upper hill ridge visible above Session Road
      const isBackdrop = i >= hillHouseCount - 56;
      const u = isBackdrop
        ? 0.48 + rng() * 0.11
        : SESSION_START_U + 0.005 + rng() * (SESSION_END_U - SESSION_START_U + 0.02);
      const side = rng() > 0.46 ? 1 : -1;
      const dist = isBackdrop ? 18 + rng() * 44 : 18.5 + Math.pow(rng(), 0.78) * 48;
      sampleTrackFrame(Math.min(0.96, u), frame);
      const hx = frame.position.x + frame.right.x * side * dist;
      const hz = frame.position.z + frame.right.z * side * dist;
      const hy = getTerrainHeight(hx, hz);

      const hw = 2.8 + rng() * 3.2;
      const hd = 2.6 + rng() * 2.8;
      const hh = 2.6 + rng() * 3.6;
      const yaw = Math.atan2(frame.right.x, frame.right.z) + (rng() - 0.5) * 0.45;

      // Deep foundation (-1.6m) so hillside houses hug steep Baguio slopes cleanly
      dummy.position.set(hx, hy + hh * 0.5 - 0.8, hz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(hw, hh + 1.6, hd);
      dummy.updateMatrix();
      hillHouseWallRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(HILLSIDE_HOUSE_WALLS[Math.floor(rng() * HILLSIDE_HOUSE_WALLS.length)]);
      hillHouseWallRef.current?.setColorAt(i, color);

      // Pitched corrugated low-poly roof cap
      dummy.position.set(hx, hy + hh + 0.35, hz);
      dummy.rotation.set(0, yaw + Math.PI / 4, 0);
      dummy.scale.set(Math.max(hw, hd) * 0.82, 0.95 + rng() * 0.5, Math.max(hw, hd) * 0.82);
      dummy.updateMatrix();
      hillHouseRoofRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(HILLSIDE_HOUSE_ROOFS[Math.floor(rng() * HILLSIDE_HOUSE_ROOFS.length)]);
      hillHouseRoofRef.current?.setColorAt(i, color);
    }

    // Initialize colors for dynamic taxis, jeepneys, and passersby
    for (let i = 0; i < taxis.length; i++) {
      color.set(taxis[i].color);
      taxiBodyRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < jeepneys.length; i++) {
      color.set(jeepneys[i].color);
      jeepPaintRef.current?.setColorAt(i, color);
    }
    let uColorIdx = 0;
    for (let i = 0; i < passersby.length; i++) {
      const p = passersby[i];
      color.set(p.pantsColor);
      pedLegsRef.current?.setColorAt(i, color);
      color.set(p.jacketColor);
      pedTorsoRef.current?.setColorAt(i, color);
      color.set(p.skinColor);
      pedHeadRef.current?.setColorAt(i, color);
      if (p.hasUmbrella && uColorIdx < umbrellaCount) {
        color.set(p.umbrellaColor);
        pedUmbrellaRef.current?.setColorAt(uColorIdx++, color);
      }
    }

    [
      markingsRef.current,
      planterBoxRef.current,
      planterShrubRef.current,
      streetTreeTrunkRef.current,
      streetTreeCrownRef.current,
      bldgBodyRef.current,
      bldgRoofRef.current,
      bldgAwningRef.current,
      bldgSignRef.current,
      bldgShopGlowRef.current,
      bldgWinTrimRef.current,
      bldgWinPaneRef.current,
      lampPostRef.current,
      lampArmRef.current,
      lampGlobeRef.current,
      hillHouseWallRef.current,
      hillHouseRoofRef.current,
      taxiBodyRef.current,
      jeepPaintRef.current,
      pedLegsRef.current,
      pedTorsoRef.current,
      pedHeadRef.current,
      pedUmbrellaRef.current,
    ].forEach((m) => {
      if (!m) return;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }, [
    buildingCount,
    hillHouseCount,
    jeepneys,
    lampCount,
    markingCount,
    passersby,
    planterCount,
    streetTreeCount,
    taxis,
    umbrellaCount,
    windowCount,
  ]);

  useEffect(() => {
    return () => {
      asphaltGeo.dispose();
      leftWalkGeo.dispose();
      rightWalkGeo.dispose();
      wireGeo.dispose();
      taxiGeos.dispose();
      jeepGeos.dispose();
    };
  }, [asphaltGeo, jeepGeos, leftWalkGeo, rightWalkGeo, taxiGeos, wireGeo]);

  // Pre-allocated scratch objects for zero-GC smooth per-frame animation
  const _dummy = useMemo(() => new THREE.Object3D(), []);
  const _mat = useMemo(() => new THREE.Matrix4(), []);
  const _back = useMemo(() => new THREE.Vector3(), []);
  const _flatFwd = useMemo(() => new THREE.Vector3(), []);
  const _flatRight = useMemo(() => new THREE.Vector3(), []);
  const _frame = useMemo<TrackFrame>(
    () => ({
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    }),
    []
  );

  // Subtle, smooth simTime-driven traffic (jeepneys & taxis), passersby & drifting Baguio fog
  useFrame(() => {
    const t = reducedMotion ? 0 : simTimeRef.current;
    const spanU = SESSION_END_U - SESSION_START_U - 0.024;
    const minU = SESSION_START_U + 0.012;

    const wrapU = (baseU: number, dir: number, speedU: number) => {
      if (speedU === 0) return baseU;
      const rel = (baseU - minU + dir * speedU * t) % spanU;
      return minU + (rel < 0 ? rel + spanU : rel);
    };

    const setVehiclePose = (u: number, laneOffset: number, dir: 1 | -1) => {
      sampleTrackFrame(u, _frame);
      // Smoothly shrink right at the street portals so traffic enters/exits gracefully without popping
      const edgeScale =
        smoothstep(minU, minU + 0.016, u) *
        (1 - smoothstep(minU + spanU - 0.016, minU + spanU, u));
      _back.copy(_frame.tangent).multiplyScalar(dir === 1 ? -1 : 1);
      if (dir === -1) {
        _flatRight.copy(_frame.right).negate();
      } else {
        _flatRight.copy(_frame.right);
      }
      _mat.makeBasis(_flatRight, _frame.up, _back);
      _dummy.quaternion.setFromRotationMatrix(_mat);
      return {
        x: _frame.position.x + _frame.right.x * laneOffset,
        y: _frame.position.y,
        z: _frame.position.z + _frame.right.z * laneOffset,
        edgeScale,
      };
    };

    // 1. Sculpted White Baguio Sedan Taxis
    for (let i = 0; i < taxis.length; i++) {
      const v = taxis[i];
      const u = wrapU(v.baseU, v.dir, v.speedU);
      const { x, y, z, edgeScale } = setVehiclePose(u, v.laneOffset, v.dir);
      const s = v.speedU === 0 ? 1 : edgeScale;

      _dummy.position.set(x, y - 0.01, z);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      taxiBodyRef.current?.setMatrixAt(i, _dummy.matrix);
      taxiGlassRef.current?.setMatrixAt(i, _dummy.matrix);
      taxiDarkRef.current?.setMatrixAt(i, _dummy.matrix);
      taxiChromeRef.current?.setMatrixAt(i, _dummy.matrix);
      taxiTailRef.current?.setMatrixAt(i, _dummy.matrix);
      taxiSignRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (taxiBodyRef.current) taxiBodyRef.current.instanceMatrix.needsUpdate = true;
    if (taxiGlassRef.current) taxiGlassRef.current.instanceMatrix.needsUpdate = true;
    if (taxiDarkRef.current) taxiDarkRef.current.instanceMatrix.needsUpdate = true;
    if (taxiChromeRef.current) taxiChromeRef.current.instanceMatrix.needsUpdate = true;
    if (taxiTailRef.current) taxiTailRef.current.instanceMatrix.needsUpdate = true;
    if (taxiSignRef.current) taxiSignRef.current.instanceMatrix.needsUpdate = true;

    // 2. Sculpted Colorful Philippine Jeepneys (extended chrome nose, flared fenders, open side windows, roof rack)
    for (let i = 0; i < jeepneys.length; i++) {
      const v = jeepneys[i];
      const u = wrapU(v.baseU, v.dir, v.speedU);
      const { x, y, z, edgeScale } = setVehiclePose(u, v.laneOffset, v.dir);
      const s = v.speedU === 0 ? 1 : edgeScale;

      _dummy.position.set(x, y - 0.01, z);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      jeepPaintRef.current?.setMatrixAt(i, _dummy.matrix);
      jeepRoofRef.current?.setMatrixAt(i, _dummy.matrix);
      jeepChromeRef.current?.setMatrixAt(i, _dummy.matrix);
      jeepDarkRef.current?.setMatrixAt(i, _dummy.matrix);
      jeepGlassRef.current?.setMatrixAt(i, _dummy.matrix);
      jeepTailRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (jeepPaintRef.current) jeepPaintRef.current.instanceMatrix.needsUpdate = true;
    if (jeepRoofRef.current) jeepRoofRef.current.instanceMatrix.needsUpdate = true;
    if (jeepChromeRef.current) jeepChromeRef.current.instanceMatrix.needsUpdate = true;
    if (jeepDarkRef.current) jeepDarkRef.current.instanceMatrix.needsUpdate = true;
    if (jeepGlassRef.current) jeepGlassRef.current.instanceMatrix.needsUpdate = true;
    if (jeepTailRef.current) jeepTailRef.current.instanceMatrix.needsUpdate = true;

    // 3. Passersby strolling calmly & chatting on sidewalks (with umbrellas & cozy jackets)
    let uIdx = 0;
    for (let i = 0; i < passersby.length; i++) {
      const p = passersby[i];
      let u = p.walking ? wrapU(p.baseU, p.dir, p.speedU) : p.baseU;
      // Keep right-side walkers politely outside the friends' exact café foreground
      let sdist = p.sdist;
      if (p.walking && p.side === 1 && Math.abs(u - FRIENDS_U) < 0.025) {
        const push = 1 - smoothstep(0.012, 0.025, Math.abs(u - FRIENDS_U));
        sdist += push * 1.35;
      }

      sampleTrackFrame(u, _frame);
      const px = _frame.position.x + _frame.right.x * sdist;
      const pz = _frame.position.z + _frame.right.z * sdist;
      const py = _frame.position.y + 0.16;

      const strideBob = p.walking && !reducedMotion ? Math.abs(Math.sin(t * 5.2 + p.phase)) * 0.045 : 0;
      const s = p.scale;

      _flatFwd.set(_frame.tangent.x, 0, _frame.tangent.z).normalize();
      const baseYaw = Math.atan2(_flatFwd.x, _flatFwd.z);
      const yaw = p.walking
        ? baseYaw + (p.dir === 1 ? 0 : Math.PI)
        : baseYaw + p.chatYaw + (reducedMotion ? 0 : Math.sin(t * 1.1 + p.phase) * 0.1);

      // Legs
      _dummy.position.set(px, py + 0.36 * s + strideBob * 0.3, pz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(0.28 * s, 0.72 * s, 0.22 * s);
      _dummy.updateMatrix();
      pedLegsRef.current?.setMatrixAt(i, _dummy.matrix);

      // Cozy jacket torso
      _dummy.position.set(px, py + 0.94 * s + strideBob, pz);
      _dummy.rotation.set(0, yaw, p.walking && !reducedMotion ? Math.sin(t * 5.2 + p.phase) * 0.03 : 0);
      _dummy.scale.set(0.38 * s, 0.56 * s, 0.28 * s);
      _dummy.updateMatrix();
      pedTorsoRef.current?.setMatrixAt(i, _dummy.matrix);

      // Head
      _dummy.position.set(px, py + 1.38 * s + strideBob, pz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(0.17 * s, 0.18 * s, 0.17 * s);
      _dummy.updateMatrix();
      pedHeadRef.current?.setMatrixAt(i, _dummy.matrix);

      // Colorful umbrella held calmly overhead
      if (p.hasUmbrella && uIdx < umbrellaCount) {
        _dummy.position.set(px, py + 1.84 * s + strideBob, pz);
        _dummy.rotation.set(0.08, yaw, -0.1);
        _dummy.scale.set(0.56 * s, 0.24 * s, 0.56 * s);
        _dummy.updateMatrix();
        pedUmbrellaRef.current?.setMatrixAt(uIdx++, _dummy.matrix);
      }
    }
    if (pedLegsRef.current) pedLegsRef.current.instanceMatrix.needsUpdate = true;
    if (pedTorsoRef.current) pedTorsoRef.current.instanceMatrix.needsUpdate = true;
    if (pedHeadRef.current) pedHeadRef.current.instanceMatrix.needsUpdate = true;
    if (pedUmbrellaRef.current) pedUmbrellaRef.current.instanceMatrix.needsUpdate = true;

    // 4. Cool drifting Baguio fog wisps floating lightly above the hillside & rooflines
    if (!reducedMotion) {
      for (let i = 0; i < fogWisps.length; i++) {
        const mesh = fogWispRefs.current[i];
        if (!mesh) continue;
        const w = fogWisps[i];
        mesh.position.x = w.x + Math.sin(t * w.speed + w.phase) * 6.5;
        mesh.position.y = w.y + Math.cos(t * w.speed * 0.7 + w.phase) * 0.8;
      }
    }
  });

  return (
    <group>
      {/* Sloping Session Road asphalt boulevard (rails sit cleanly flush on top!) */}
      <mesh geometry={asphaltGeo} receiveShadow>
        <meshStandardMaterial color="#4e5358" roughness={0.94} metalness={0.04} />
      </mesh>

      {/* Raised concrete curbs & paved sidewalks */}
      <mesh geometry={leftWalkGeo} receiveShadow>
        <meshStandardMaterial color="#a6a5a0" flatShading roughness={0.92} />
      </mesh>
      <mesh geometry={rightWalkGeo} receiveShadow>
        <meshStandardMaterial color="#aba8a1" flatShading roughness={0.92} />
      </mesh>

      {/* Overhead tram catenary & sidewalk utility wires */}
      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#343b42" transparent opacity={0.62} />
      </lineSegments>

      {/* White dashed lane markings & 4 zebra pedestrian crossings */}
      <instancedMesh ref={markingsRef} args={[undefined, undefined, markingCount]} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#e8ecee" roughness={0.86} />
      </instancedMesh>

      {/* Curbstone planter boxes, green shrubs & rounded leafy Session Road street trees */}
      <instancedMesh ref={planterBoxRef} args={[undefined, undefined, planterCount]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#7d8184" flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={planterShrubRef} args={[undefined, undefined, planterCount]} castShadow>
        <dodecahedronGeometry args={[0.75, 0]} />
        <meshStandardMaterial flatShading roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={streetTreeTrunkRef} args={[undefined, undefined, streetTreeCount]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 2.2, 6]} />
        <meshStandardMaterial color="#574436" flatShading roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={streetTreeCrownRef} args={[undefined, undefined, streetTreeCount]} castShadow>
        <dodecahedronGeometry args={[1.15, 1]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>

      {/* Multi-storey Session Road heritage buildings, rooflines, warm shopfronts, awnings, signs & framed windows */}
      <instancedMesh ref={bldgBodyRef} args={[undefined, undefined, buildingCount]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={bldgRoofRef} args={[undefined, undefined, buildingCount]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={bldgShopGlowRef} args={[undefined, undefined, buildingCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#f7dfb3"
          emissive="#ffcf82"
          emissiveIntensity={0.48}
          roughness={0.35}
        />
      </instancedMesh>
      <instancedMesh ref={bldgAwningRef} args={[undefined, undefined, buildingCount]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={bldgSignRef} args={[undefined, undefined, buildingCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.62} />
      </instancedMesh>
      <instancedMesh ref={bldgWinTrimRef} args={[undefined, undefined, windowCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={bldgWinPaneRef} args={[undefined, undefined, windowCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#425866" roughness={0.28} metalness={0.25} />
      </instancedMesh>

      {/* Subtle hilltop Baguio Cathedral twin-spire landmark silhouette above upper-right rooftops */}
      <group position={cathedralAnchor.pos} rotation={[0, cathedralAnchor.yaw, 0]}>
        <mesh position={[0, 4.5, 0]} castShadow>
          <boxGeometry args={[9.5, 9.0, 12.0]} />
          <meshStandardMaterial color="#e0c2c6" flatShading roughness={0.88} />
        </mesh>
        {[-3.1, 3.1].map((zOff) => (
          <group key={`spire-${zOff}`} position={[0, 9.0, zOff]}>
            <mesh position={[0, 2.2, 0]} castShadow>
              <boxGeometry args={[2.6, 4.4, 2.6]} />
              <meshStandardMaterial color="#e8cfd2" flatShading roughness={0.88} />
            </mesh>
            <mesh position={[0, 6.2, 0]} castShadow>
              <coneGeometry args={[1.65, 4.4, 4]} />
              <meshStandardMaterial color="#87484e" flatShading roughness={0.84} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Street lamps along both curbs */}
      <instancedMesh ref={lampPostRef} args={[undefined, undefined, lampCount]} castShadow>
        <cylinderGeometry args={[0.075, 0.11, 5.5, 6]} />
        <meshStandardMaterial color="#373e45" roughness={0.78} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={lampArmRef} args={[undefined, undefined, lampCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#373e45" roughness={0.78} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={lampGlobeRef} args={[undefined, undefined, lampCount]}>
        <sphereGeometry args={[0.6, 8, 6]} />
        <meshStandardMaterial
          color="#fff3d2"
          emissive="#ffd68a"
          emissiveIntensity={0.85}
          roughness={0.25}
        />
      </instancedMesh>

      {/* Baguio hills packed with colorful low-poly hillside houses */}
      <instancedMesh ref={hillHouseWallRef} args={[undefined, undefined, hillHouseCount]} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={hillHouseRoofRef} args={[undefined, undefined, hillHouseCount]}>
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial flatShading roughness={0.88} />
      </instancedMesh>

      {/* Sculpted Instanced White Baguio Sedan Taxis */}
      <instancedMesh
        ref={taxiBodyRef}
        args={[taxiGeos.body, undefined, taxis.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial flatShading roughness={0.44} metalness={0.08} />
      </instancedMesh>
      <instancedMesh ref={taxiGlassRef} args={[taxiGeos.glass, undefined, taxis.length]}>
        <meshStandardMaterial color="#3c505e" flatShading roughness={0.22} metalness={0.32} />
      </instancedMesh>
      <instancedMesh ref={taxiDarkRef} args={[taxiGeos.dark, undefined, taxis.length]} castShadow>
        <meshStandardMaterial color="#25292e" flatShading roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={taxiChromeRef} args={[taxiGeos.chromeLights, undefined, taxis.length]}>
        <meshStandardMaterial
          color="#edf4f8"
          emissive="#fff6d8"
          emissiveIntensity={0.35}
          roughness={0.25}
          metalness={0.62}
        />
      </instancedMesh>
      <instancedMesh ref={taxiTailRef} args={[taxiGeos.tailLights, undefined, taxis.length]}>
        <meshStandardMaterial
          color="#c93632"
          emissive="#d63a35"
          emissiveIntensity={0.45}
          roughness={0.32}
        />
      </instancedMesh>
      <instancedMesh ref={taxiSignRef} args={[taxiGeos.roofSign, undefined, taxis.length]}>
        <meshStandardMaterial
          color="#f5c946"
          emissive="#f0bc38"
          emissiveIntensity={0.52}
          roughness={0.38}
        />
      </instancedMesh>

      {/* Sculpted Instanced Colorful Philippine Jeepneys */}
      <instancedMesh
        ref={jeepPaintRef}
        args={[jeepGeos.paint, undefined, jeepneys.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial flatShading roughness={0.48} metalness={0.1} />
      </instancedMesh>
      <instancedMesh ref={jeepRoofRef} args={[jeepGeos.roof, undefined, jeepneys.length]} castShadow>
        <meshStandardMaterial color="#e8eef0" flatShading roughness={0.56} />
      </instancedMesh>
      <instancedMesh ref={jeepChromeRef} args={[jeepGeos.chrome, undefined, jeepneys.length]} castShadow>
        <meshStandardMaterial color="#d5dfe4" flatShading roughness={0.26} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={jeepDarkRef} args={[jeepGeos.dark, undefined, jeepneys.length]} castShadow>
        <meshStandardMaterial color="#25292e" flatShading roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={jeepGlassRef} args={[jeepGeos.glass, undefined, jeepneys.length]}>
        <meshStandardMaterial color="#425866" flatShading roughness={0.22} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={jeepTailRef} args={[jeepGeos.tailLights, undefined, jeepneys.length]}>
        <meshStandardMaterial
          color="#cc3632"
          emissive="#d93b36"
          emissiveIntensity={0.42}
          roughness={0.32}
        />
      </instancedMesh>

      {/* Instanced Passersby walking, chatting, in cozy jackets & holding umbrellas */}
      <instancedMesh ref={pedLegsRef} args={[undefined, undefined, passersby.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={pedTorsoRef} args={[undefined, undefined, passersby.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={pedHeadRef} args={[undefined, undefined, passersby.length]} castShadow>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={pedUmbrellaRef} args={[undefined, undefined, umbrellaCount]} castShadow>
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial flatShading roughness={0.68} />
      </instancedMesh>

      {/* Cool, soft drifting Baguio fog wisps */}
      <group>
        {fogWisps.map((w, idx) => (
          <mesh
            key={`bfog-${idx}`}
            ref={(el) => {
              fogWispRefs.current[idx] = el;
            }}
            position={[w.x, w.y, w.z]}
            scale={[w.sx, w.sy, w.sz]}
          >
            <dodecahedronGeometry args={[1, 1]} />
            <meshStandardMaterial
              color="#e3eef2"
              transparent
              opacity={0.22}
              roughness={1}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
