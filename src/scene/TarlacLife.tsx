import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  getTerrainHeight,
  sampleTrackFrame,
  smoothstep,
  TrackFrame,
} from './journeySpline';
import { buildTricycleGeometries } from './vehicleGeometries';

interface TarlacLifeProps {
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

const ROAD_START_U = 0.008;
const ROAD_END_U = 0.158;
const ROAD_CENTER_SDIST = 11.4;

/** Flat rural barangay road running beside the Tarlac track on the right-hand side */
function buildRuralRoadGeometry(): THREE.BufferGeometry {
  const segments = 36;
  const halfWidth = 2.2;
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
    const u = THREE.MathUtils.lerp(ROAD_START_U, ROAD_END_U, t);
    sampleTrackFrame(u, frame);

    const lx = frame.position.x + frame.right.x * (ROAD_CENTER_SDIST - halfWidth);
    const lz = frame.position.z + frame.right.z * (ROAD_CENTER_SDIST - halfWidth);
    const rx = frame.position.x + frame.right.x * (ROAD_CENTER_SDIST + halfWidth);
    const rz = frame.position.z + frame.right.z * (ROAD_CENTER_SDIST + halfWidth);
    const ly = getTerrainHeight(lx, lz) + 0.045;
    const ry = getTerrainHeight(rx, rz) + 0.045;

    positions.push(lx, ly, lz, rx, ry, rz);
    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface CarabaoDef {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  phase: number;
  grazeSpeed: number;
}

interface TricycleDef {
  baseU: number;
  laneOffset: number;
  dir: 1 | -1;
  speedU: number;
  color: string;
  phase: number;
}

interface VillagerDef {
  x: number;
  y: number;
  z: number;
  yaw: number;
  role: 'farmer' | 'chat' | 'wave' | 'kite-kid';
  scale: number;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  hasHat: boolean;
  phase: number;
  speed: number;
}

interface KiteDef {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  baseOffsetX: number;
  baseOffsetY: number;
  baseOffsetZ: number;
  color: string;
  phase: number;
  speed: number;
}

interface TarlacBirdDef {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

/**
 * Living Tarlac countryside along the opening stretch (u: 0.01..0.16):
 * - Swaying rice paddies & tall sugarcane rows (GPU traveling-wind vertex shaders)
 * - Grazing carabaos with staggered gentle head dips
 * - Provincial barangay road with gliding low-poly tricycles
 * - Provincial houses, cozy sari-sari store, and lush mango trees
 * - Farmers tending fields, neighbors chatting, villagers waving, kids flying kites
 * - Overhead field birds circling with staggered wingbeats
 */
export function TarlacLife({ simTimeRef, reducedMotion }: TarlacLifeProps) {
  // Static & GPU-swayed instanced meshes
  const riceRef = useRef<THREE.InstancedMesh>(null);
  const caneStalkRef = useRef<THREE.InstancedMesh>(null);
  const canePlumeRef = useRef<THREE.InstancedMesh>(null);

  const mangoTrunkRef = useRef<THREE.InstancedMesh>(null);
  const mangoCrownRef = useRef<THREE.InstancedMesh>(null);
  const mangoFruitRef = useRef<THREE.InstancedMesh>(null);

  const houseWallRef = useRef<THREE.InstancedMesh>(null);
  const houseRoofRef = useRef<THREE.InstancedMesh>(null);
  const houseWindowRef = useRef<THREE.InstancedMesh>(null);

  // Gently animated instanced meshes (staggered phases, paused on reducedMotion)
  const carabaoBodyRef = useRef<THREE.InstancedMesh>(null);
  const carabaoLegsFrontRef = useRef<THREE.InstancedMesh>(null);
  const carabaoLegsRearRef = useRef<THREE.InstancedMesh>(null);
  const carabaoHeadRef = useRef<THREE.InstancedMesh>(null);
  const carabaoHornLRef = useRef<THREE.InstancedMesh>(null);
  const carabaoHornRRef = useRef<THREE.InstancedMesh>(null);

  const trikePaintRef = useRef<THREE.InstancedMesh>(null);
  const trikeRoofRef = useRef<THREE.InstancedMesh>(null);
  const trikeDarkRef = useRef<THREE.InstancedMesh>(null);
  const trikeChromeRef = useRef<THREE.InstancedMesh>(null);
  const trikeGlassRef = useRef<THREE.InstancedMesh>(null);

  const vilLegsRef = useRef<THREE.InstancedMesh>(null);
  const vilTorsoRef = useRef<THREE.InstancedMesh>(null);
  const vilHeadRef = useRef<THREE.InstancedMesh>(null);
  const vilHatRef = useRef<THREE.InstancedMesh>(null);
  const vilWaveArmRef = useRef<THREE.InstancedMesh>(null);

  const kiteBodyRef = useRef<THREE.InstancedMesh>(null);
  const kiteTailRef = useRef<THREE.InstancedMesh>(null);
  const kiteLinesRef = useRef<THREE.LineSegments>(null);

  const birdBodyRef = useRef<THREE.InstancedMesh>(null);
  const birdWingLRef = useRef<THREE.InstancedMesh>(null);
  const birdWingRRef = useRef<THREE.InstancedMesh>(null);

  const RICE_COUNT = 420;
  const CANE_COUNT = 260;
  const MANGO_COUNT = 14;
  const MANGO_FRUIT_COUNT = 56;
  const HOUSE_COUNT = 8;

  // GPU traveling-wind shaders for rice paddies & tall sugarcane (staggered spatial wave, 0ms CPU)
  const windUniforms = useMemo(() => ({ uTime: { value: 0 }, uAmp: { value: 1 } }), []);

  const riceMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.88,
    });
    mat.customProgramCacheKey = () => 'tarlac-rice-wind-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uAmp = windUniforms.uAmp;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform float uAmp;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float tip = clamp(position.y + 0.35, 0.0, 0.85);
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float w1 = sin(uTime * 1.45 - wp.x * 0.22 - wp.z * 0.18);
          float w2 = sin(uTime * 0.88 + wp.x * 0.15 - wp.z * 0.27) * 0.45;
          float sway = (w1 + w2) * 0.16 * tip * uAmp;
          transformed.x += sway;
          transformed.z += sway * 0.55;
          `
        );
    };
    return mat;
  }, [windUniforms]);

  const caneMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.86,
    });
    mat.customProgramCacheKey = () => 'tarlac-cane-wind-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uAmp = windUniforms.uAmp;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform float uAmp;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float tip = clamp((position.y + 0.95) * 0.52, 0.0, 1.0);
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float w1 = sin(uTime * 1.08 - wp.x * 0.17 - wp.z * 0.14);
          float w2 = cos(uTime * 0.67 + wp.x * 0.21 + wp.z * 0.12) * 0.5;
          float sway = (w1 + w2) * 0.21 * tip * tip * uAmp;
          transformed.x += sway;
          transformed.z += sway * 0.42;
          `
        );
    };
    return mat;
  }, [windUniforms]);

  const roadGeo = useMemo(() => buildRuralRoadGeometry(), []);
  const trikeGeos = useMemo(() => buildTricycleGeometries(), []);

  // Deterministic placement of sari-sari store, carabaos, tricycles, villagers, kites & birds
  const {
    sariStoreAnchor,
    carabaos,
    tricycles,
    villagers,
    wavingIndices,
    hatCount,
    kites,
    kiteLineGeo,
    birds,
  } = useMemo(() => {
    const rng = mulberry32(2300); // Tarlac postal code 2300
    const f: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };

    const sampleAt = (u: number, sdist: number) => {
      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sdist;
      const z = f.position.z + f.right.z * sdist;
      const y = getTerrainHeight(x, z);
      const yawToTrack = Math.atan2(-f.right.x, -f.right.z);
      return { x, y, z, yawToTrack, frameRight: f.right.clone(), frameTan: f.tangent.clone() };
    };

    // Sari-sari store perched warmly along the rural road at u = 0.092
    const storePt = sampleAt(0.092, 15.2);
    const storeAnchor = {
      pos: new THREE.Vector3(storePt.x, storePt.y, storePt.z),
      yaw: storePt.yawToTrack,
    };

    // 7 carabaos grazing peacefully across left & right Tarlac fields
    const carabaoSpots: [number, number, number][] = [
      [0.068, -9.5, 0.4],
      [0.084, -14.8, 2.2],
      [0.122, -11.2, -0.7],
      [0.138, -16.5, 1.4],
      [0.072, 22.8, -1.6],
      [0.118, 21.5, 0.9],
      [0.136, 7.2, -2.3],
    ];
    const carabaoList: CarabaoDef[] = carabaoSpots.map(([u, sd, yawOff]) => {
      const pt = sampleAt(u, sd);
      return {
        x: pt.x,
        y: pt.y,
        z: pt.z,
        yaw: pt.yawToTrack + yawOff,
        scale: 0.92 + rng() * 0.22,
        phase: rng() * Math.PI * 2,
        grazeSpeed: 0.34 + rng() * 0.22,
      };
    });

    // 5 colorful Philippine tricycles gliding gently along the barangay road beside the track
    const trikeList: TricycleDef[] = [
      { baseU: 0.025, laneOffset: -0.92, dir: 1, speedU: 0.0082, color: '#c94c42', phase: 0.2 },
      { baseU: 0.095, laneOffset: -0.92, dir: 1, speedU: 0.0074, color: '#3974a8', phase: 1.7 },
      { baseU: 0.055, laneOffset: 0.92, dir: -1, speedU: 0.0079, color: '#d49a38', phase: 2.9 },
      { baseU: 0.128, laneOffset: 0.92, dir: -1, speedU: 0.0071, color: '#3d8263', phase: 4.1 },
      { baseU: 0.145, laneOffset: -0.92, dir: 1, speedU: 0.0068, color: '#7a528c', phase: 5.3 },
    ];

    // Villagers: farmers in rice/cane fields, chatting neighbors at sari-sari store & verandas,
    // waving neighbors beside the road/track, and kids flying kites
    const shirts = ['#e6dcc8', '#528099', '#c96b54', '#6d8f5e', '#d6a449', '#7d6994', '#cf5c5c', '#4a6b82'];
    const pants = ['#384354', '#4d4338', '#2f3845', '#5c4e3e'];
    const skins = ['#d49e76', '#c78f68', '#dea982', '#bd865e'];
    const vilList: VillagerDef[] = [];
    const kiteList: KiteDef[] = [];
    const kiteColors = ['#e0584d', '#4b86c4', '#e8ba40', '#5ca672'];

    const addVillager = (
      u: number,
      sdist: number,
      role: VillagerDef['role'],
      yawOff: number,
      hasHat: boolean
    ) => {
      const pt = sampleAt(u, sdist);
      const isKid = role === 'kite-kid';
      const idx = vilList.length;
      vilList.push({
        x: pt.x,
        y: pt.y,
        z: pt.z,
        yaw: pt.yawToTrack + yawOff,
        role,
        scale: isKid ? 0.72 + rng() * 0.08 : 0.94 + rng() * 0.12,
        shirtColor: shirts[Math.floor(rng() * shirts.length)],
        pantsColor: pants[Math.floor(rng() * pants.length)],
        skinColor: skins[Math.floor(rng() * skins.length)],
        hasHat,
        phase: rng() * Math.PI * 2,
        speed: 0.9 + rng() * 0.65,
      });
      if (isKid) {
        const kIdx = kiteList.length;
        const sideSign = sdist >= 0 ? 1 : -1;
        kiteList.push({
          anchorX: pt.x,
          anchorY: pt.y + 0.92,
          anchorZ: pt.z,
          baseOffsetX: sideSign * (2.4 + rng() * 2.2),
          baseOffsetY: 4.4 + rng() * 2.2,
          baseOffsetZ: (rng() - 0.5) * 3.4,
          color: kiteColors[kIdx % kiteColors.length],
          phase: rng() * Math.PI * 2,
          speed: 0.42 + rng() * 0.24,
        });
      }
      return idx;
    };

    // 7 farmers tending rice & sugarcane fields (simple plain straw sun hats)
    addVillager(0.062, -7.8, 'farmer', 0.6, true);
    addVillager(0.075, -12.4, 'farmer', -0.9, true);
    addVillager(0.106, -9.2, 'farmer', 1.2, true);
    addVillager(0.132, -13.6, 'farmer', -0.4, true);
    addVillager(0.108, 20.5, 'farmer', 0.5, true);
    addVillager(0.126, 23.4, 'farmer', -1.1, true);
    addVillager(0.144, 17.8, 'farmer', 0.8, true);

    // 6 neighbors chatting outside the sari-sari store & provincial houses
    addVillager(0.088, 13.9, 'chat', -1.2, false);
    addVillager(0.095, 13.9, 'chat', 1.4, false);
    addVillager(0.056, 14.3, 'chat', -1.1, false);
    addVillager(0.061, 14.4, 'chat', 1.5, false);
    addVillager(0.124, 14.2, 'chat', -1.3, false);
    addVillager(0.129, 14.3, 'chat', 1.3, false);

    // 5 friendly neighbors waving toward the passing train from beside the track & roadside
    const waveIdxs: number[] = [];
    waveIdxs.push(addVillager(0.066, 6.8, 'wave', 0.1, false));
    waveIdxs.push(addVillager(0.086, 7.3, 'wave', -0.08, true));
    waveIdxs.push(addVillager(0.104, 7.1, 'wave', 0.12, false));
    waveIdxs.push(addVillager(0.122, -6.2, 'wave', Math.PI - 0.1, true));
    waveIdxs.push(addVillager(0.141, 6.9, 'wave', -0.14, false));

    // 4 kids flying colorful kites in the open Tarlac breeze
    addVillager(0.076, 8.0, 'kite-kid', 0.4, false);
    addVillager(0.082, 8.5, 'kite-kid', -0.35, false);
    addVillager(0.114, -7.8, 'kite-kid', Math.PI + 0.3, false);
    addVillager(0.135, 8.2, 'kite-kid', 0.25, false);

    const hCount = vilList.filter((v) => v.hasHat).length;

    // Kite strings LineSegments buffer (2 vertices per kite)
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(kiteList.length * 6), 3)
    );

    // 10 Tarlac field birds / white egrets gliding overhead at staggered rhythms
    const birdList: TarlacBirdDef[] = Array.from({ length: 10 }, (_, idx) => {
      const u = 0.03 + (idx / 9) * 0.125;
      const pt = sampleAt(u, (idx % 2 === 0 ? 1 : -1) * (8 + rng() * 14));
      return {
        cx: pt.x,
        cy: pt.y + 8.5 + rng() * 6.5,
        cz: pt.z,
        rx: 7 + rng() * 8,
        rz: 6 + rng() * 7,
        speed: 0.18 + rng() * 0.14,
        phase: rng() * Math.PI * 2,
        flapSpeed: 3.8 + rng() * 2.4,
      };
    });

    return {
      sariStoreAnchor: storeAnchor,
      carabaos: carabaoList,
      tricycles: trikeList,
      villagers: vilList,
      wavingIndices: waveIdxs,
      hatCount: Math.max(1, hCount),
      kites: kiteList,
      kiteLineGeo: lineGeo,
      birds: birdList,
    };
  }, []);

  // Populate static & GPU-swaying instances once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rng = mulberry32(4321);
    const f: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };

    const isClearForField = (u: number, sdist: number) => {
      // Keep railway corridor, Tarlac station platform, barangay road, and sari-sari store clear
      if (Math.abs(sdist) < 5.6) return false;
      if (u < 0.064 && sdist > 0 && sdist < 14.5) return false;
      if (sdist > 8.4 && sdist < 17.6) return false; // rural road + frontage houses
      return true;
    };

    // 1. Swaying Rice Paddies (420 golden-green clusters, including close right/left paddies beside the track)
    const riceColors = ['#a8b347', '#c5ba54', '#8ea346', '#d6c260', '#9ab049'];
    for (let i = 0; i < RICE_COUNT; i++) {
      let placed = false;
      for (let tries = 0; tries < 20; tries++) {
        const u = 0.018 + rng() * 0.138;
        const closeRightStrip = i < 95 && u > 0.066 && u < 0.15;
        let sdist: number;
        if (closeRightStrip) {
          sdist = 4.6 + rng() * 3.5;
        } else {
          const side = rng() > 0.44 ? 1 : -1;
          const dist = side === 1 ? 18.2 + rng() * 24 : 5.2 + rng() * 26;
          sdist = side * dist;
          if (!isClearForField(u, sdist)) continue;
        }
        sampleTrackFrame(u, f);
        const x = f.position.x + f.right.x * sdist;
        const z = f.position.z + f.right.z * sdist;
        const y = getTerrainHeight(x, z);
        const s = 0.78 + rng() * 0.62;
        dummy.position.set(x, y + 0.28 * s, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
        dummy.scale.set(s * 1.15, s * (0.95 + rng() * 0.4), s * 1.15);
        dummy.updateMatrix();
        riceRef.current?.setMatrixAt(i, dummy.matrix);
        color.set(riceColors[Math.floor(rng() * riceColors.length)]);
        riceRef.current?.setColorAt(i, color);
        placed = true;
        break;
      }
      if (!placed) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        riceRef.current?.setMatrixAt(i, dummy.matrix);
      }
    }

    // 2. Tall Swaying Sugarcane Rows (260 segmented stalks + feathery leaf plumes)
    const caneStalkColors = ['#7c9c46', '#6b8e3e', '#8aa64e', '#93a854'];
    const canePlumeColors = ['#9cb858', '#83a349', '#b5c466'];
    for (let i = 0; i < CANE_COUNT; i++) {
      // Cluster sugarcane into tidy agricultural strips on left & far-right plains
      const patch = i % 3;
      const u =
        patch === 0
          ? 0.02 + rng() * 0.058
          : patch === 1
            ? 0.092 + rng() * 0.06
            : 0.045 + rng() * 0.06;
      const sdist =
        patch === 0
          ? -(7.5 + rng() * 14)
          : patch === 1
            ? -(13.5 + rng() * 17)
            : 24.5 + rng() * 16;
      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sdist;
      const z = f.position.z + f.right.z * sdist;
      const y = getTerrainHeight(x, z);
      const h = 1.45 + rng() * 0.85;
      const yaw = rng() * Math.PI * 2;

      dummy.position.set(x, y + h * 0.5, z);
      dummy.rotation.set(0, yaw, (rng() - 0.5) * 0.08);
      dummy.scale.set(0.08, h, 0.08);
      dummy.updateMatrix();
      caneStalkRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(caneStalkColors[Math.floor(rng() * caneStalkColors.length)]);
      caneStalkRef.current?.setColorAt(i, color);

      dummy.position.set(x, y + h + 0.16, z);
      dummy.rotation.set((rng() - 0.5) * 0.2, yaw, (rng() - 0.5) * 0.2);
      dummy.scale.set(0.42, 0.48, 0.42);
      dummy.updateMatrix();
      canePlumeRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(canePlumeColors[Math.floor(rng() * canePlumeColors.length)]);
      canePlumeRef.current?.setColorAt(i, color);
    }

    // 3. Lush Wide-Domed Mango Trees with subtle hanging mangoes
    const mangoSpots: [number, number, number][] = [
      [0.026, 17.5, 1.15],
      [0.048, -11.5, 1.25],
      [0.064, 18.8, 1.08],
      [0.086, 19.6, 1.28], // shading behind the sari-sari store
      [0.104, 17.8, 1.12],
      [0.128, 18.6, 1.2],
      [0.148, 16.4, 1.05],
      [0.036, -19.2, 1.3],
      [0.074, -17.5, 1.18],
      [0.098, -15.4, 1.24],
      [0.118, -21.2, 1.32],
      [0.142, -12.8, 1.15],
      [0.056, 26.5, 1.25],
      [0.132, 27.5, 1.22],
    ];
    const mangoGreens = ['#3a6432', '#447039', '#325a2d', '#4c783d'];
    let fruitIdx = 0;
    for (let i = 0; i < MANGO_COUNT; i++) {
      const [u, sd, sc] = mangoSpots[i];
      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sd;
      const z = f.position.z + f.right.z * sd;
      const y = getTerrainHeight(x, z);

      dummy.position.set(x, y + 1.35 * sc, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.1, sc * 1.15, sc * 1.1);
      dummy.updateMatrix();
      mangoTrunkRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + 3.45 * sc, z);
      dummy.scale.set(sc * 2.15, sc * 1.48, sc * 2.05);
      dummy.updateMatrix();
      mangoCrownRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(mangoGreens[i % mangoGreens.length]);
      mangoCrownRef.current?.setColorAt(i, color);

      // 4 tiny sunlit mangoes peeking beneath each mango canopy
      for (let m = 0; m < 4 && fruitIdx < MANGO_FRUIT_COUNT; m++) {
        const ang = (m / 4) * Math.PI * 2 + i * 0.7;
        const r = 1.25 * sc;
        dummy.position.set(
          x + Math.cos(ang) * r,
          y + 2.55 * sc + (m % 2) * 0.25,
          z + Math.sin(ang) * r
        );
        dummy.rotation.set(0, ang, 0.2);
        dummy.scale.set(0.14, 0.19, 0.13);
        dummy.updateMatrix();
        mangoFruitRef.current?.setMatrixAt(fruitIdx, dummy.matrix);
        color.set(m % 2 === 0 ? '#e3bd42' : '#94b545');
        mangoFruitRef.current?.setColorAt(fruitIdx, color);
        fruitIdx++;
      }
    }

    // 4. Provincial Tarlac Houses lining the rural road & far field edge
    const houseSpecs: [number, number, number, string, string][] = [
      [0.036, 16.4, 1.0, '#ebd9be', '#994b3e'],
      [0.058, 16.8, 1.08, '#dbe3dc', '#4a6b5d'],
      [0.076, 17.0, 0.96, '#e8d0b8', '#8a553c'],
      [0.114, 16.5, 1.05, '#e5dfcf', '#4c6278'],
      [0.132, 16.8, 0.98, '#eddac2', '#9c5244'],
      [0.148, 17.6, 0.92, '#d8e0d8', '#56695d'],
      [0.052, -16.8, 1.02, '#e6d6bc', '#8f4f3f'],
      [0.118, -17.5, 0.98, '#dfd8c8', '#52685e'],
    ];
    for (let i = 0; i < HOUSE_COUNT; i++) {
      const [u, sd, sc, wallCol, roofCol] = houseSpecs[i];
      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sd;
      const z = f.position.z + f.right.z * sd;
      const y = getTerrainHeight(x, z);
      const yaw = Math.atan2(-f.right.x, -f.right.z) + (sd < 0 ? Math.PI : 0);

      const hw = 4.2 * sc;
      const hh = 2.6 * sc;
      const hd = 3.4 * sc;

      dummy.position.set(x, y + hh * 0.5 - 0.3, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(hw, hh + 0.6, hd);
      dummy.updateMatrix();
      houseWallRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(wallCol);
      houseWallRef.current?.setColorAt(i, color);

      dummy.position.set(x, y + hh + 0.65 * sc, z);
      dummy.rotation.set(0, yaw + Math.PI / 4, 0);
      dummy.scale.set(hw * 0.84, 1.45 * sc, hd * 0.92);
      dummy.updateMatrix();
      houseRoofRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(roofCol);
      houseRoofRef.current?.setColorAt(i, color);

      // Warm house window facing the road/track
      const dirSign = sd >= 0 ? -1 : 1;
      dummy.position.set(
        x + f.right.x * dirSign * (hd * 0.51),
        y + hh * 0.54,
        z + f.right.z * dirSign * (hd * 0.51)
      );
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(hw * 0.45, 0.72 * sc, 0.14);
      dummy.updateMatrix();
      houseWindowRef.current?.setMatrixAt(i, dummy.matrix);
    }

    // Initialize colors for tricycles, villagers, kites
    for (let i = 0; i < tricycles.length; i++) {
      color.set(tricycles[i].color);
      trikePaintRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      color.set(v.pantsColor);
      vilLegsRef.current?.setColorAt(i, color);
      color.set(v.shirtColor);
      vilTorsoRef.current?.setColorAt(i, color);
      color.set(v.skinColor);
      vilHeadRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < wavingIndices.length; i++) {
      const v = villagers[wavingIndices[i]];
      color.set(v.shirtColor);
      vilWaveArmRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < kites.length; i++) {
      color.set(kites[i].color);
      kiteBodyRef.current?.setColorAt(i, color);
    }

    [
      riceRef.current,
      caneStalkRef.current,
      canePlumeRef.current,
      mangoTrunkRef.current,
      mangoCrownRef.current,
      mangoFruitRef.current,
      houseWallRef.current,
      houseRoofRef.current,
      houseWindowRef.current,
      trikePaintRef.current,
      vilLegsRef.current,
      vilTorsoRef.current,
      vilHeadRef.current,
      vilWaveArmRef.current,
      kiteBodyRef.current,
    ].forEach((m) => {
      if (!m) return;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }, [kites, tricycles, villagers, wavingIndices]);

  useEffect(() => {
    return () => {
      roadGeo.dispose();
      kiteLineGeo.dispose();
      riceMat.dispose();
      caneMat.dispose();
      trikeGeos.dispose();
    };
  }, [caneMat, kiteLineGeo, riceMat, roadGeo, trikeGeos]);

  // Pre-allocated scratch helpers for zero-GC staggered animations
  const _dummy = useMemo(() => new THREE.Object3D(), []);
  const _mat = useMemo(() => new THREE.Matrix4(), []);
  const _back = useMemo(() => new THREE.Vector3(), []);
  const _right = useMemo(() => new THREE.Vector3(), []);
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

  useFrame(() => {
    const t = reducedMotion ? 0 : simTimeRef.current;
    windUniforms.uTime.value = t;
    windUniforms.uAmp.value = reducedMotion ? 0 : 1;

    // 1. Grazing Carabaos (staggered slow head-dip grazing)
    for (let i = 0; i < carabaos.length; i++) {
      const c = carabaos[i];
      const s = c.scale;
      const graze = reducedMotion ? 0.45 : Math.sin(t * c.grazeSpeed + c.phase) * 0.5 + 0.5;
      const headDip = THREE.MathUtils.lerp(0.08, -0.34, graze);
      const headTurn = reducedMotion ? 0 : Math.sin(t * 0.28 + c.phase * 1.7) * 0.14;
      const fwdX = Math.sin(c.yaw);
      const fwdZ = Math.cos(c.yaw);
      const rightX = Math.cos(c.yaw);
      const rightZ = -Math.sin(c.yaw);

      // Barrel body
      _dummy.position.set(c.x, c.y + 0.92 * s, c.z);
      _dummy.rotation.set(0, c.yaw, 0);
      _dummy.scale.set(0.78 * s, 0.72 * s, 1.52 * s);
      _dummy.updateMatrix();
      carabaoBodyRef.current?.setMatrixAt(i, _dummy.matrix);

      // Distinct front & rear leg pairs so there's a clear belly silhouette
      _dummy.position.set(c.x + fwdX * 0.44 * s, c.y + 0.34 * s, c.z + fwdZ * 0.44 * s);
      _dummy.rotation.set(0, c.yaw, 0);
      _dummy.scale.set(0.56 * s, 0.68 * s, 0.24 * s);
      _dummy.updateMatrix();
      carabaoLegsFrontRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(c.x - fwdX * 0.46 * s, c.y + 0.34 * s, c.z - fwdZ * 0.46 * s);
      _dummy.rotation.set(0, c.yaw, 0);
      _dummy.scale.set(0.56 * s, 0.68 * s, 0.24 * s);
      _dummy.updateMatrix();
      carabaoLegsRearRef.current?.setMatrixAt(i, _dummy.matrix);

      // Dipping grazing head
      const hx = c.x + fwdX * 0.92 * s;
      const hy = c.y + (0.96 + headDip * 0.75) * s;
      const hz = c.z + fwdZ * 0.92 * s;
      _dummy.position.set(hx, hy, hz);
      _dummy.rotation.set(0.38 - headDip * 0.9, c.yaw + headTurn, 0);
      _dummy.scale.set(0.42 * s, 0.4 * s, 0.58 * s);
      _dummy.updateMatrix();
      carabaoHeadRef.current?.setMatrixAt(i, _dummy.matrix);

      // Swept curved carabao horns
      for (const side of [-1, 1] as const) {
        _dummy.position.set(
          hx + rightX * side * 0.28 * s - fwdX * 0.08 * s,
          hy + 0.2 * s,
          hz + rightZ * side * 0.28 * s - fwdZ * 0.08 * s
        );
        _dummy.rotation.set(0.25, c.yaw + headTurn, side * 0.72);
        _dummy.scale.set(0.065 * s, 0.42 * s, 0.065 * s);
        _dummy.updateMatrix();
        if (side === -1) carabaoHornLRef.current?.setMatrixAt(i, _dummy.matrix);
        else carabaoHornRRef.current?.setMatrixAt(i, _dummy.matrix);
      }
    }
    if (carabaoBodyRef.current) carabaoBodyRef.current.instanceMatrix.needsUpdate = true;
    if (carabaoLegsFrontRef.current) carabaoLegsFrontRef.current.instanceMatrix.needsUpdate = true;
    if (carabaoLegsRearRef.current) carabaoLegsRearRef.current.instanceMatrix.needsUpdate = true;
    if (carabaoHeadRef.current) carabaoHeadRef.current.instanceMatrix.needsUpdate = true;
    if (carabaoHornLRef.current) carabaoHornLRef.current.instanceMatrix.needsUpdate = true;
    if (carabaoHornRRef.current) carabaoHornRRef.current.instanceMatrix.needsUpdate = true;

    // 2. Philippine Tricycles gliding calmly along the Tarlac barangay road
    const roadSpan = ROAD_END_U - ROAD_START_U - 0.012;
    const roadMin = ROAD_START_U + 0.006;
    for (let i = 0; i < tricycles.length; i++) {
      const tr = tricycles[i];
      const rel = (tr.baseU - roadMin + tr.dir * tr.speedU * t) % roadSpan;
      const u = roadMin + (rel < 0 ? rel + roadSpan : rel);
      sampleTrackFrame(u, _frame);

      const edgeFade =
        smoothstep(roadMin, roadMin + 0.014, u) *
        (1 - smoothstep(roadMin + roadSpan - 0.014, roadMin + roadSpan, u));
      const lat = ROAD_CENTER_SDIST + tr.laneOffset;
      const x = _frame.position.x + _frame.right.x * lat;
      const z = _frame.position.z + _frame.right.z * lat;
      const y = getTerrainHeight(x, z) + 0.05;
      const s = edgeFade;

      _back.copy(_frame.tangent).multiplyScalar(tr.dir === 1 ? -1 : 1);
      _right.copy(_frame.right).multiplyScalar(tr.dir);
      _mat.makeBasis(_right, _frame.up, _back);
      _dummy.quaternion.setFromRotationMatrix(_mat);

      const bob = reducedMotion ? 0 : Math.sin(t * 7.5 + tr.phase) * 0.012;
      _dummy.position.set(x, y + bob, z);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      trikePaintRef.current?.setMatrixAt(i, _dummy.matrix);
      trikeRoofRef.current?.setMatrixAt(i, _dummy.matrix);
      trikeDarkRef.current?.setMatrixAt(i, _dummy.matrix);
      trikeChromeRef.current?.setMatrixAt(i, _dummy.matrix);
      trikeGlassRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (trikePaintRef.current) trikePaintRef.current.instanceMatrix.needsUpdate = true;
    if (trikeRoofRef.current) trikeRoofRef.current.instanceMatrix.needsUpdate = true;
    if (trikeDarkRef.current) trikeDarkRef.current.instanceMatrix.needsUpdate = true;
    if (trikeChromeRef.current) trikeChromeRef.current.instanceMatrix.needsUpdate = true;
    if (trikeGlassRef.current) trikeGlassRef.current.instanceMatrix.needsUpdate = true;

    // 3. People farming, chatting, waving, and kids flying kites (all staggered!)
    let hIdx = 0;
    let wIdx = 0;
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      const s = v.scale;
      const farmBend =
        v.role === 'farmer'
          ? 0.28 + (reducedMotion ? 0 : Math.sin(t * v.speed + v.phase) * 0.16)
          : 0;
      const chatYaw =
        v.role === 'chat' && !reducedMotion
          ? Math.sin(t * 0.85 * v.speed + v.phase) * 0.18
          : 0;
      const kidLook =
        v.role === 'kite-kid' && !reducedMotion
          ? Math.sin(t * 0.55 + v.phase) * 0.14
          : 0;

      // Legs
      _dummy.position.set(v.x, v.y + 0.36 * s, v.z);
      _dummy.rotation.set(0, v.yaw, 0);
      _dummy.scale.set(0.28 * s, 0.72 * s, 0.22 * s);
      _dummy.updateMatrix();
      vilLegsRef.current?.setMatrixAt(i, _dummy.matrix);

      // Torso (gently leaning forward when farming)
      const leanFwdX = Math.sin(v.yaw) * farmBend * 0.18;
      const leanFwdZ = Math.cos(v.yaw) * farmBend * 0.18;
      _dummy.position.set(v.x + leanFwdX, v.y + (0.94 - farmBend * 0.14) * s, v.z + leanFwdZ);
      _dummy.rotation.set(farmBend, v.yaw + chatYaw * 0.4, 0);
      _dummy.scale.set(0.36 * s, 0.54 * s, 0.26 * s);
      _dummy.updateMatrix();
      vilTorsoRef.current?.setMatrixAt(i, _dummy.matrix);

      // Head
      const headX = v.x + leanFwdX * 1.45;
      const headY = v.y + (1.36 - farmBend * 0.28) * s;
      const headZ = v.z + leanFwdZ * 1.45;
      _dummy.position.set(headX, headY, headZ);
      _dummy.rotation.set(v.role === 'kite-kid' ? -0.35 : farmBend * 0.5, v.yaw + chatYaw + kidLook, 0);
      _dummy.scale.set(0.165 * s, 0.175 * s, 0.165 * s);
      _dummy.updateMatrix();
      vilHeadRef.current?.setMatrixAt(i, _dummy.matrix);

      // Simple plain straw sun hat
      if (v.hasHat && hIdx < hatCount) {
        _dummy.position.set(headX, headY + 0.16 * s, headZ);
        _dummy.rotation.set(farmBend * 0.45, v.yaw, 0);
        _dummy.scale.set(0.42 * s, 0.2 * s, 0.42 * s);
        _dummy.updateMatrix();
        vilHatRef.current?.setMatrixAt(hIdx++, _dummy.matrix);
      }

      // Waving arm for friendly roadside villagers (staggered gentle greeting!)
      if (v.role === 'wave' && wIdx < wavingIndices.length) {
        const waveOsc = reducedMotion ? 0 : Math.sin(t * (3.6 + v.speed * 0.8) + v.phase) * 0.26;
        const armSideX = Math.cos(v.yaw) * 0.24 * s;
        const armSideZ = -Math.sin(v.yaw) * 0.24 * s;
        _dummy.position.set(v.x + armSideX, v.y + 1.28 * s, v.z + armSideZ);
        _dummy.rotation.set(0, v.yaw, -0.45 + waveOsc);
        _dummy.scale.set(0.1 * s, 0.42 * s, 0.1 * s);
        _dummy.updateMatrix();
        vilWaveArmRef.current?.setMatrixAt(wIdx++, _dummy.matrix);
      }
    }
    if (vilLegsRef.current) vilLegsRef.current.instanceMatrix.needsUpdate = true;
    if (vilTorsoRef.current) vilTorsoRef.current.instanceMatrix.needsUpdate = true;
    if (vilHeadRef.current) vilHeadRef.current.instanceMatrix.needsUpdate = true;
    if (vilHatRef.current) vilHatRef.current.instanceMatrix.needsUpdate = true;
    if (vilWaveArmRef.current) vilWaveArmRef.current.instanceMatrix.needsUpdate = true;

    // 4. Kids' colorful diamond kites drifting lazily with taut strings
    const linePos = kiteLineGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < kites.length; i++) {
      const k = kites[i];
      const driftX = reducedMotion ? 0 : Math.sin(t * k.speed + k.phase) * 1.45;
      const driftY = reducedMotion ? 0 : Math.cos(t * k.speed * 1.35 + k.phase * 1.4) * 0.75;
      const driftZ = reducedMotion ? 0 : Math.cos(t * k.speed * 0.82 + k.phase) * 1.1;

      const kx = k.anchorX + k.baseOffsetX + driftX;
      const ky = k.anchorY + k.baseOffsetY + driftY;
      const kz = k.anchorZ + k.baseOffsetZ + driftZ;

      const bank = reducedMotion ? 0.15 : Math.sin(t * k.speed * 1.6 + k.phase) * 0.22;
      _dummy.position.set(kx, ky, kz);
      _dummy.rotation.set(0.32, Math.PI * 0.25 + bank * 0.4, Math.PI * 0.25 + bank);
      _dummy.scale.set(0.62, 0.62, 0.04);
      _dummy.updateMatrix();
      kiteBodyRef.current?.setMatrixAt(i, _dummy.matrix);

      // Fluttering kite tail ribbon below diamond
      _dummy.position.set(kx - 0.18, ky - 0.85, kz - 0.12);
      _dummy.rotation.set(0.18, 0.2, -0.35 + bank * 1.4);
      _dummy.scale.set(0.08, 0.95, 0.04);
      _dummy.updateMatrix();
      kiteTailRef.current?.setMatrixAt(i, _dummy.matrix);

      linePos.setXYZ(i * 2, k.anchorX, k.anchorY, k.anchorZ);
      linePos.setXYZ(i * 2 + 1, kx, ky - 0.25, kz);
    }
    linePos.needsUpdate = true;
    if (kiteBodyRef.current) kiteBodyRef.current.instanceMatrix.needsUpdate = true;
    if (kiteTailRef.current) kiteTailRef.current.instanceMatrix.needsUpdate = true;

    // 5. Tarlac overhead birds circling peacefully with staggered wingbeats
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const ang = t * b.speed + b.phase;
      const bx = b.cx + Math.cos(ang) * b.rx;
      const bz = b.cz + Math.sin(ang) * b.rz;
      const by = b.cy + Math.sin(ang * 1.7 + b.phase) * 0.55;
      const yaw = Math.atan2(-Math.sin(ang) * b.rx, Math.cos(ang) * b.rz);
      const flap = reducedMotion ? 0.18 : Math.sin(t * b.flapSpeed + b.phase) * 0.45;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      _dummy.position.set(bx, by, bz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(0.14, 0.08, 0.34);
      _dummy.updateMatrix();
      birdBodyRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(bx - rx * 0.22, by, bz - rz * 0.22);
      _dummy.rotation.set(0, yaw, flap);
      _dummy.scale.set(0.42, 0.035, 0.14);
      _dummy.updateMatrix();
      birdWingLRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(bx + rx * 0.22, by, bz + rz * 0.22);
      _dummy.rotation.set(0, yaw, -flap);
      _dummy.scale.set(0.42, 0.035, 0.14);
      _dummy.updateMatrix();
      birdWingRRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (birdBodyRef.current) birdBodyRef.current.instanceMatrix.needsUpdate = true;
    if (birdWingLRef.current) birdWingLRef.current.instanceMatrix.needsUpdate = true;
    if (birdWingRRef.current) birdWingRRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* Provincial barangay road beside the Tarlac track */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial color="#877f72" roughness={0.95} />
      </mesh>

      {/* Swaying golden-green rice paddies (GPU wind ripple) */}
      <instancedMesh ref={riceRef} args={[undefined, undefined, RICE_COUNT]} material={riceMat}>
        <coneGeometry args={[0.22, 0.72, 4]} />
      </instancedMesh>

      {/* Swaying tall sugarcane stalks + leafy plumes (GPU wind ripple) */}
      <instancedMesh ref={caneStalkRef} args={[undefined, undefined, CANE_COUNT]} material={caneMat}>
        <cylinderGeometry args={[0.7, 1.0, 1.0, 5]} />
      </instancedMesh>
      <instancedMesh ref={canePlumeRef} args={[undefined, undefined, CANE_COUNT]} material={caneMat}>
        <coneGeometry args={[1, 1, 5]} />
      </instancedMesh>

      {/* Lush Tarlac mango trees + subtle hanging mangoes */}
      <instancedMesh ref={mangoTrunkRef} args={[undefined, undefined, MANGO_COUNT]} castShadow>
        <cylinderGeometry args={[0.18, 0.34, 2.5, 6]} />
        <meshStandardMaterial color="#59402d" flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={mangoCrownRef} args={[undefined, undefined, MANGO_COUNT]} castShadow>
        <dodecahedronGeometry args={[1.25, 1]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={mangoFruitRef} args={[undefined, undefined, MANGO_FRUIT_COUNT]}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.55} />
      </instancedMesh>

      {/* Provincial houses along the barangay road */}
      <instancedMesh ref={houseWallRef} args={[undefined, undefined, HOUSE_COUNT]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={houseRoofRef} args={[undefined, undefined, HOUSE_COUNT]} castShadow>
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial flatShading roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={houseWindowRef} args={[undefined, undefined, HOUSE_COUNT]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#f7e3bb"
          emissive="#ffd282"
          emissiveIntensity={0.35}
          roughness={0.4}
        />
      </instancedMesh>

      {/* Cozy roadside Sari-Sari Store (zero copyrighted brand logos) */}
      <group position={sariStoreAnchor.pos} rotation={[0, sariStoreAnchor.yaw, 0]}>
        {/* Main store walls */}
        <mesh position={[0, 1.35, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.6, 2.7, 3.1]} />
          <meshStandardMaterial color="#cfe0d0" flatShading roughness={0.88} />
        </mesh>
        {/* Lower painted dado trim */}
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[3.66, 1.1, 3.16]} />
          <meshStandardMaterial color="#5a8569" flatShading roughness={0.88} />
        </mesh>
        {/* Sloped corrugated overhang roof */}
        <mesh position={[0, 2.86, 0.25]} rotation={[0.16, 0, 0]} castShadow>
          <boxGeometry args={[4.25, 0.16, 4.15]} />
          <meshStandardMaterial color="#9e4d3e" flatShading roughness={0.82} />
        </mesh>
        {/* Open counter window with warm interior & colorful goods shelves */}
        <mesh position={[0, 1.62, 1.54]}>
          <boxGeometry args={[2.1, 1.05, 0.12]} />
          <meshStandardMaterial color="#4a3829" roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.12, 1.72]} castShadow>
          <boxGeometry args={[2.35, 0.12, 0.44]} />
          <meshStandardMaterial color="#916843" flatShading roughness={0.85} />
        </mesh>
        {/* Colorful jars / bottles on counter shelf */}
        {[-0.72, -0.36, 0.0, 0.36, 0.72].map((gx, idx) => (
          <mesh key={`good-${idx}`} position={[gx, 1.32, 1.62]}>
            <cylinderGeometry args={[0.075, 0.075, 0.24, 6]} />
            <meshStandardMaterial
              color={['#d95f52', '#e8b948', '#4d8bb8', '#6da86b', '#d98a54'][idx]}
              roughness={0.45}
            />
          </mesh>
        ))}
        {/* Painted wooden shop awning signboard */}
        <mesh position={[0, 2.38, 1.64]} castShadow>
          <boxGeometry args={[2.55, 0.42, 0.12]} />
          <meshStandardMaterial color="#e6b74c" flatShading roughness={0.65} />
        </mesh>
        {/* Wooden bench outside for chatting neighbors */}
        <mesh position={[0, 0.44, 2.28]} castShadow>
          <boxGeometry args={[2.2, 0.1, 0.44]} />
          <meshStandardMaterial color="#875f3d" flatShading roughness={0.9} />
        </mesh>
        {[-0.85, 0.85].map((bx) => (
          <mesh key={`bleg-${bx}`} position={[bx, 0.22, 2.28]}>
            <boxGeometry args={[0.14, 0.44, 0.38]} />
            <meshStandardMaterial color="#6e4b30" flatShading roughness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Grazing Carabaos */}
      <instancedMesh ref={carabaoBodyRef} args={[undefined, undefined, carabaos.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#4a4d52" flatShading roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={carabaoLegsFrontRef} args={[undefined, undefined, carabaos.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#3c3f44" flatShading roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={carabaoLegsRearRef} args={[undefined, undefined, carabaos.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#3c3f44" flatShading roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={carabaoHeadRef} args={[undefined, undefined, carabaos.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#46494e" flatShading roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={carabaoHornLRef} args={[undefined, undefined, carabaos.length]}>
        <cylinderGeometry args={[0.5, 1.0, 1.0, 5]} />
        <meshStandardMaterial color="#2c2a28" flatShading roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={carabaoHornRRef} args={[undefined, undefined, carabaos.length]}>
        <cylinderGeometry args={[0.5, 1.0, 1.0, 5]} />
        <meshStandardMaterial color="#2c2a28" flatShading roughness={0.85} />
      </instancedMesh>

      {/* Sculpted Gliding Philippine Tricycles (motorcycle + curved sidecar + 3 wheels + windshield + canopy) */}
      <instancedMesh
        ref={trikePaintRef}
        args={[trikeGeos.paint, undefined, tricycles.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial flatShading roughness={0.52} metalness={0.08} />
      </instancedMesh>
      <instancedMesh
        ref={trikeRoofRef}
        args={[trikeGeos.roof, undefined, tricycles.length]}
        castShadow
      >
        <meshStandardMaterial color="#e6eaec" flatShading roughness={0.6} />
      </instancedMesh>
      <instancedMesh
        ref={trikeDarkRef}
        args={[trikeGeos.dark, undefined, tricycles.length]}
        castShadow
      >
        <meshStandardMaterial color="#272b30" flatShading roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={trikeChromeRef} args={[trikeGeos.chrome, undefined, tricycles.length]}>
        <meshStandardMaterial color="#d2dbe0" flatShading roughness={0.28} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={trikeGlassRef} args={[trikeGeos.glass, undefined, tricycles.length]}>
        <meshStandardMaterial
          color="#a8cde0"
          roughness={0.18}
          metalness={0.22}
          transparent
          opacity={0.74}
        />
      </instancedMesh>

      {/* Farmers, chatting neighbors, waving villagers, and kids flying kites */}
      <instancedMesh ref={vilLegsRef} args={[undefined, undefined, villagers.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={vilTorsoRef} args={[undefined, undefined, villagers.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={vilHeadRef} args={[undefined, undefined, villagers.length]} castShadow>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={vilHatRef} args={[undefined, undefined, hatCount]} castShadow>
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial color="#d9c082" flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={vilWaveArmRef} args={[undefined, undefined, wavingIndices.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>

      {/* Colorful drifting kites & taut kite strings */}
      <instancedMesh ref={kiteBodyRef} args={[undefined, undefined, kites.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={kiteTailRef} args={[undefined, undefined, kites.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f5ebd4" flatShading roughness={0.7} />
      </instancedMesh>
      <lineSegments ref={kiteLinesRef} geometry={kiteLineGeo} frustumCulled={false}>
        <lineBasicMaterial color="#e8e2d5" transparent opacity={0.52} />
      </lineSegments>

      {/* Overhead Tarlac field birds / egrets */}
      <instancedMesh ref={birdBodyRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f5f2ea" flatShading roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={birdWingLRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#faf7f0" flatShading roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={birdWingRRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#faf7f0" flatShading roughness={0.75} />
      </instancedMesh>
    </group>
  );
}
