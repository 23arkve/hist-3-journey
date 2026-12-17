import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  BRIDGE1_CENTER,
  BRIDGE1_WATER_Y,
  BRIDGES,
  findNearestTrack,
  getTerrainHeight,
  sampleTrackFrame,
  SESSION_END_U,
  SESSION_START_U,
  smoothstep,
  TrackFrame,
} from './journeySpline';

interface TerrainAndSceneryProps {
  progressRef: React.MutableRefObject<number>;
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

interface CloudDef {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  speed: number;
  phase: number;
  fluffy: boolean;
}

interface BirdDef {
  cx: number;
  cy: number;
  cz: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

function isNearBridge(u: number, sdist: number): boolean {
  for (const b of BRIDGES) {
    if (u >= b.startU - 0.015 && u <= b.endU + 0.015 && Math.abs(sdist) < 9.5) {
      return true;
    }
  }
  return false;
}

/**
 * Continuous layered low-poly landscape flowing smoothly from:
 * - Warm golden Tarlac & varied trees
 * - Cool misty Cordillera pine mountains, gorge mist & stepped terraces
 * - Dreamy sunny rolling hills covered in mostly blue & purple flowers
 *   (small touches of pink and fresh green, no orange), crowned by solitary
 *   sculptural trees beneath big fluffy white clouds & bright blue sky.
 */
export function TerrainAndScenery({
  progressRef,
  simTimeRef,
  reducedMotion,
}: TerrainAndSceneryProps) {
  const acaciaTrunkRef = useRef<THREE.InstancedMesh>(null);
  const acaciaCrownRef = useRef<THREE.InstancedMesh>(null);
  const roundTrunkRef = useRef<THREE.InstancedMesh>(null);
  const roundCrownRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineTier1Ref = useRef<THREE.InstancedMesh>(null);
  const pineTier2Ref = useRef<THREE.InstancedMesh>(null);
  const pineTier3Ref = useRef<THREE.InstancedMesh>(null);
  const boulderRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerStemRef = useRef<THREE.InstancedMesh>(null);
  const flowerBloomRef = useRef<THREE.InstancedMesh>(null);
  const cloudRefs = useRef<(THREE.Group | null)[]>([]);
  const birdRefs = useRef<(THREE.Group | null)[]>([]);
  const birdLeftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const birdRightRefs = useRef<(THREE.Mesh | null)[]>([]);
  const motesRef = useRef<THREE.Points>(null);

  // 1. Continuous terrain mesh with gradual Tarlac -> Cordillera -> Blue/Purple Flower Hills blend
  const terrainGeo = useMemo(() => {
    const width = 220;
    const length = 345;
    const segX = 108;
    const segZ = 160;
    const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -122);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    // Tarlac palette
    const cPlainGold = new THREE.Color('#c9a667');
    const cPlainOlive = new THREE.Color('#8f9552');
    const cPlainCrop = new THREE.Color('#b69e57');
    // Cordillera palette
    const cMtnMoss = new THREE.Color('#3b5f49');
    const cMtnDeep = new THREE.Color('#284136');
    const cMtnRock = new THREE.Color('#5a6362');
    // Final dreamy sunny flower-hill palette (mostly blues & purples, small touches of pink & fresh green, ZERO orange)
    const cHillBlue = new THREE.Color('#6f8ce0');
    const cHillPeriwinkle = new THREE.Color('#869be8');
    const cHillLavender = new THREE.Color('#9c84e0');
    const cHillViolet = new THREE.Color('#7f6fd4');
    const cHillPinkTouch = new THREE.Color('#e2a5d1');
    const cHillFreshGreen = new THREE.Color('#6ec082');

    const cBallastEdge = new THREE.Color('#958c82');
    const cMeadowPathEdge = new THREE.Color('#7aa37f');
    const cRiverBed = new THREE.Color('#586b66');
    const tmp = new THREE.Color();
    const mtnTmp = new THREE.Color();
    const meadowTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const near = findNearestTrack(x, z);
      const u = near.u;

      const mtnWeight = smoothstep(0.16, 0.28, u) * (1 - smoothstep(0.55, 0.72, u));
      const meadowWeight = smoothstep(0.56, 0.73, u);

      // Tarlac
      const patch =
        Math.sin(Math.floor(x / 16) * 1.9 + Math.floor(z / 18) * 2.7) * 0.5 + 0.5;
      tmp.copy(cPlainGold).lerp(cPlainOlive, patch * 0.55);
      if (near.dist > 14 && patch > 0.65) {
        tmp.lerp(cPlainCrop, 0.35);
      }

      // Cordillera mountains
      const rockMix = smoothstep(11, 28, y);
      mtnTmp.copy(cMtnMoss).lerp(cMtnDeep, Math.sin(x * 0.09 + z * 0.07) * 0.5 + 0.5);
      mtnTmp.lerp(cMtnRock, rockMix * 0.48);
      tmp.lerp(mtnTmp, mtnWeight);

      // Dreamy sunny rolling hills: sweeping mostly blue & purple floral meadow with subtle pink & fresh green
      const waveA = Math.sin(x * 0.052 + z * 0.044) * 0.5 + 0.5;
      const waveB = Math.cos(x * 0.088 - z * 0.064 + 1.2) * 0.5 + 0.5;
      const speck = Math.sin(x * 0.27 + z * 0.23) * Math.cos(x * 0.19 - z * 0.31);

      meadowTmp.copy(cHillBlue).lerp(cHillLavender, waveA);
      meadowTmp.lerp(waveB > 0.5 ? cHillPeriwinkle : cHillViolet, 0.42);
      // Small fresh green grass touches in lower hollows & near the track edge
      const greenTouch = smoothstep(0.68, 0.94, waveB) * 0.38 + (near.dist < 10 ? 0.28 : 0);
      meadowTmp.lerp(cHillFreshGreen, Math.min(0.45, greenTouch));
      // Small delicate touches of pastel pink on sunlit flower crests
      if (speck > 0.48) {
        meadowTmp.lerp(cHillPinkTouch, (speck - 0.48) * 0.75);
      }
      tmp.lerp(meadowTmp, meadowWeight);

      // Riverbed under Bridge 1
      const b1Mid = (BRIDGES[0].startU + BRIDGES[0].endU) * 0.5;
      const riverTint = Math.exp(-Math.pow((u - b1Mid) / 0.032, 2));
      tmp.lerp(cRiverBed, riverTint * 0.55);

      // Subtle graded shoulder beside the railway
      if (near.dist < 3.4) {
        const edge = 1 - smoothstep(1.2, 3.4, near.dist);
        const edgeCol = cBallastEdge.clone().lerp(cMeadowPathEdge, meadowWeight * 0.5);
        tmp.lerp(edgeCol, edge * 0.62);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  // 2. Shared GPU-swaying material for foreground grass & rolling meadow flowers (0ms CPU cost)
  const swayUniforms = useMemo(() => ({ uTime: { value: 0 }, uAmp: { value: 1 } }), []);
  const grassMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.9,
    });
    mat.customProgramCacheKey = () => 'swaying-meadow-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = swayUniforms.uTime;
      shader.uniforms.uAmp = swayUniforms.uAmp;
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
          float tip = clamp(position.y + 0.24, 0.0, 0.7);
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 1.85 + instOrigin.x * 0.42 + instOrigin.z * 0.34) * 0.22 * tip * uAmp;
          transformed.x += sway;
          transformed.z += sway * 0.45;
          `
        );
    };
    return mat;
  }, [swayUniforms]);

  const flowerMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.68,
      metalness: 0.02,
    });
    mat.customProgramCacheKey = () => 'swaying-flowers-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = swayUniforms.uTime;
      shader.uniforms.uAmp = swayUniforms.uAmp;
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
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float gust = sin(instOrigin.x * 0.085 + instOrigin.z * 0.07 - uTime * 1.35) * 0.5 + 0.5;
          float sway = (sin(uTime * 1.65 + instOrigin.x * 0.32 - instOrigin.z * 0.24) * 0.09 + gust * 0.18) * uAmp;
          transformed.x += sway;
          transformed.z += sway * 0.45;
          `
        );
    };
    return mat;
  }, [swayUniforms]);

  const ACACIA_COUNT = 72;
  const ROUND_COUNT = 74;
  const PINE_COUNT = 155;
  const BOULDER_COUNT = 72;
  const GRASS_COUNT = 280;
  const FLOWER_COUNT = 760;

  // Populate all instanced trees, boulders, grass, and dreamy blue-and-purple flowers once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rng = mulberry32(4242);

    const placeCleared = (
      uMin: number,
      uMax: number,
      minDistLeft: number,
      minDistRight: number,
      maxDist: number,
      avoidTerrace = false
    ) => {
      for (let attempt = 0; attempt < 25; attempt++) {
        const u = uMin + rng() * (uMax - uMin);
        const side = rng() > 0.46 ? -1 : 1;
        const minD = side === 1 ? minDistRight : minDistLeft;
        const dist = minD + Math.pow(rng(), 0.85) * (maxDist - minD);
        const sdist = side * dist;
        if (isNearBridge(u, sdist)) continue;
        // Keep Tarlac barangay road, sari-sari store & provincial house frontage clear
        if (u < 0.165 && sdist > 8.2 && sdist < 18.2) continue;
        // Keep natural trees, boulders & wild grass cleanly outside the Session Road boulevard & storefronts
        if (
          u >= SESSION_START_U - 0.016 &&
          u <= SESSION_END_U + 0.016 &&
          Math.abs(sdist) < 17.5
        ) {
          continue;
        }
        if (avoidTerrace && u >= SESSION_START_U - 0.01 && u <= SESSION_END_U + 0.01 && dist < 19.0) {
          continue;
        }

        const frame: TrackFrame = {
          position: new THREE.Vector3(),
          tangent: new THREE.Vector3(),
          right: new THREE.Vector3(),
          up: new THREE.Vector3(),
          bank: 0,
        };
        sampleTrackFrame(u, frame);
        const x = frame.position.x + frame.right.x * sdist;
        const z = frame.position.z + frame.right.z * sdist;
        const y = getTerrainHeight(x, z);
        if (y < BRIDGE1_WATER_Y + 0.15 && u > 0.14 && u < 0.24) continue;
        return { x, y, z, u, sdist };
      }
      return null;
    };

    // Act-1 Tarlac wide-canopy acacias + 8 picturesque solitary fresh-green trees crowning the final flower hills!
    const acaciaTints = ['#6b7b3e', '#7c8a47', '#5d6e39', '#8a914c'];
    const loneMeadowTreeSpots: { u: number; sdist: number; scale: number }[] = [
      { u: 0.67, sdist: 24, scale: 1.55 },
      { u: 0.72, sdist: -28, scale: 1.35 },
      { u: 0.76, sdist: 34, scale: 1.8 },
      { u: 0.80, sdist: 17, scale: 1.45 },
      { u: 0.84, sdist: -24, scale: 1.6 },
      { u: 0.88, sdist: 29, scale: 1.9 },
      { u: 0.92, sdist: -36, scale: 1.5 },
      { u: 0.95, sdist: 22, scale: 1.65 },
    ];
    const meadowTreeTints = ['#3d7d52', '#498b5b', '#367149'];

    for (let i = 0; i < ACACIA_COUNT; i++) {
      const loneIdx = i - (ACACIA_COUNT - loneMeadowTreeSpots.length);
      if (loneIdx >= 0) {
        const spot = loneMeadowTreeSpots[loneIdx];
        const frame: TrackFrame = {
          position: new THREE.Vector3(),
          tangent: new THREE.Vector3(),
          right: new THREE.Vector3(),
          up: new THREE.Vector3(),
          bank: 0,
        };
        sampleTrackFrame(spot.u, frame);
        const x = frame.position.x + frame.right.x * spot.sdist;
        const z = frame.position.z + frame.right.z * spot.sdist;
        const y = getTerrainHeight(x, z);
        const s = spot.scale;
        dummy.position.set(x, y + 1.35 * s, z);
        dummy.rotation.set(0, loneIdx * 1.4, 0);
        dummy.scale.set(s * 0.95, s * 1.2, s * 0.95);
        dummy.updateMatrix();
        acaciaTrunkRef.current?.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 3.05 * s, z);
        dummy.scale.set(s * 1.95, s * 0.78, s * 1.8);
        dummy.updateMatrix();
        acaciaCrownRef.current?.setMatrixAt(i, dummy.matrix);
        color.set(meadowTreeTints[loneIdx % meadowTreeTints.length]);
        acaciaCrownRef.current?.setColorAt(i, color);
        continue;
      }

      const pt = placeCleared(0.02, 0.18, 8.0, 10.5, 58);
      if (!pt) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        acaciaTrunkRef.current?.setMatrixAt(i, dummy.matrix);
        acaciaCrownRef.current?.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = 0.85 + rng() * 0.78;
      dummy.position.set(pt.x, pt.y + 1.15 * s, pt.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      acaciaTrunkRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 2.55 * s, pt.z);
      dummy.scale.set(s * (1.7 + rng() * 0.45), s * 0.58, s * (1.6 + rng() * 0.4));
      dummy.updateMatrix();
      acaciaCrownRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(acaciaTints[Math.floor(rng() * acaciaTints.length)]);
      acaciaCrownRef.current?.setColorAt(i, color);
    }

    // Varied rounded broadleaf trees (Tarlac + Cordillera foothills)
    const roundPlain = ['#788844', '#8e944e', '#65783d'];
    const roundMtn = ['#3a6149', '#456d51', '#315340', '#4f7354'];
    for (let i = 0; i < ROUND_COUNT; i++) {
      const isMtn = i >= 30;
      const pt = placeCleared(isMtn ? 0.19 : 0.02, isMtn ? 0.59 : 0.2, 7.5, 11, 64, true);
      if (!pt) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        roundTrunkRef.current?.setMatrixAt(i, dummy.matrix);
        roundCrownRef.current?.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = 0.75 + rng() * 0.9;
      dummy.position.set(pt.x, pt.y + 1.0 * s, pt.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.09);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      roundTrunkRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 2.45 * s, pt.z);
      dummy.scale.set(
        s * (1.05 + rng() * 0.35),
        s * (1.1 + rng() * 0.38),
        s * (1.05 + rng() * 0.35)
      );
      dummy.updateMatrix();
      roundCrownRef.current?.setMatrixAt(i, dummy.matrix);
      const pal = isMtn ? roundMtn : roundPlain;
      color.set(pal[Math.floor(rng() * pal.length)]);
      roundCrownRef.current?.setColorAt(i, color);
    }

    // Cordillera tall Benguet-style tiered pine trees (thinning gently into the flower meadow transition)
    const pineTints = ['#234436', '#2c5140', '#1d392e', '#345c47', '#27493a'];
    for (let i = 0; i < PINE_COUNT; i++) {
      const isTransition = i >= 138;
      const pt = placeCleared(
        isTransition ? 0.57 : 0.19,
        isTransition ? 0.67 : 0.58,
        6.2,
        12.5,
        68,
        true
      );
      if (!pt) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        pineTrunkRef.current?.setMatrixAt(i, dummy.matrix);
        pineTier1Ref.current?.setMatrixAt(i, dummy.matrix);
        pineTier2Ref.current?.setMatrixAt(i, dummy.matrix);
        pineTier3Ref.current?.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = 0.72 + rng() * 1.15;
      const tall = 0.88 + rng() * 0.42;
      const yaw = rng() * Math.PI * 2;
      const tilt = (rng() - 0.5) * 0.06;
      color.set(pineTints[Math.floor(rng() * pineTints.length)]);

      dummy.position.set(pt.x, pt.y + 0.9 * s * tall, pt.z);
      dummy.rotation.set(0, yaw, tilt);
      dummy.scale.set(s, s * tall, s);
      dummy.updateMatrix();
      pineTrunkRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 2.2 * s * tall, pt.z);
      dummy.updateMatrix();
      pineTier1Ref.current?.setMatrixAt(i, dummy.matrix);
      pineTier1Ref.current?.setColorAt(i, color);

      dummy.position.set(pt.x, pt.y + 3.45 * s * tall, pt.z);
      dummy.scale.set(s * 0.78, s * tall * 0.92, s * 0.78);
      dummy.updateMatrix();
      pineTier2Ref.current?.setMatrixAt(i, dummy.matrix);
      pineTier2Ref.current?.setColorAt(i, color);

      dummy.position.set(pt.x, pt.y + 4.55 * s * tall, pt.z);
      dummy.scale.set(s * 0.52, s * tall * 0.82, s * 0.52);
      dummy.updateMatrix();
      pineTier3Ref.current?.setMatrixAt(i, dummy.matrix);
      pineTier3Ref.current?.setColorAt(i, color);
    }

    // Smooth foreground/midground boulders
    const rockTints = ['#7d776f', '#6b6f6e', '#8c8376', '#5c6466'];
    for (let i = 0; i < BOULDER_COUNT; i++) {
      const pt = placeCleared(0.03, 0.62, 3.6, 5.8, 36);
      if (!pt) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
      } else {
        const s = 0.28 + rng() * 0.8;
        dummy.position.set(pt.x, pt.y + s * 0.28, pt.z);
        dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
        dummy.scale.set(s * (1.0 + rng() * 0.55), s * (0.55 + rng() * 0.4), s);
        color.set(rockTints[Math.floor(rng() * rockTints.length)]);
        boulderRef.current?.setColorAt(i, color);
      }
      dummy.updateMatrix();
      boulderRef.current?.setMatrixAt(i, dummy.matrix);
    }

    // Foreground swaying grass tufts (warm gold in Tarlac, mossy green in Cordillera, fresh bright green touches in final hills)
    for (let i = 0; i < GRASS_COUNT; i++) {
      const pt = placeCleared(0.03, 0.97, 2.3, 4.6, 26);
      if (!pt) {
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
      } else {
        const s = 0.65 + rng() * 0.95;
        dummy.position.set(pt.x, pt.y + 0.16 * s, pt.z);
        dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
        dummy.scale.set(s, s * (0.85 + rng() * 0.65), s);
        if (pt.u < 0.2) {
          color.set(rng() > 0.4 ? '#b4a353' : '#d5bb6b');
        } else if (pt.u < 0.6) {
          color.set(rng() > 0.4 ? '#4c7557' : '#658c68');
        } else {
          color.set(rng() > 0.35 ? '#66bd7b' : '#85cf8f');
        }
        grassRef.current?.setColorAt(i, color);
      }
      dummy.updateMatrix();
      grassRef.current?.setMatrixAt(i, dummy.matrix);
    }

    // === Dreamy sunny flower hills: 760 low-poly instanced flower clusters ===
    // Mostly blues & purples (~82%), small touches of pastel pink (~12%) and fresh green (~6%). ZERO orange.
    const flowerBlues = ['#5a8ef2', '#73a6f8', '#89b6fc', '#5d7be8', '#6893ee'];
    const flowerPurples = ['#9374e8', '#ab8ef2', '#7c62d9', '#b89cf7', '#866de0'];
    const flowerPinks = ['#f0a2d0', '#e895c7'];
    const stemGreens = ['#5cb072', '#72c484', '#4fa165'];

    for (let i = 0; i < FLOWER_COUNT; i++) {
      // Gradual onset starting softly around u = 0.57, densest across 0.65..0.99
      const rawT = rng();
      const u = 0.57 + Math.pow(rawT, 0.72) * 0.42;
      const side = rng() > 0.42 ? 1 : -1;
      const minD = side === 1 ? 3.2 : 2.6;
      const dist = minD + Math.pow(rng(), 0.78) * 52;
      let sdist = side * dist;
      // Keep the shimmering meadow stream ribbon cleanly unobstructed by flower blooms
      if (u >= 0.64 && u <= 0.97 && side === 1) {
        const streamLat = 10.6 + Math.sin((u - 0.64) * 18.5) * 4.2 + Math.cos((u - 0.64) * 9.0) * 1.4;
        if (Math.abs(sdist - streamLat) < 2.0) {
          sdist = streamLat + (sdist >= streamLat ? 2.2 : -2.2);
        }
      }

      const frame: TrackFrame = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        bank: 0,
      };
      sampleTrackFrame(u, frame);
      const x = frame.position.x + frame.right.x * sdist;
      const z = frame.position.z + frame.right.z * sdist;
      const y = getTerrainHeight(x, z);

      // Gentle density fade-in during the transition band 0.57..0.67
      const edgeScale = smoothstep(0.57, 0.67, u);
      const s = (0.55 + rng() * 0.95) * (0.4 + 0.6 * edgeScale);
      const yaw = rng() * Math.PI * 2;

      // Fresh green stem base
      dummy.position.set(x, y + 0.18 * s, z);
      dummy.rotation.set(0, yaw, (rng() - 0.5) * 0.18);
      dummy.scale.set(s * 0.9, s * 1.15, s * 0.9);
      dummy.updateMatrix();
      flowerStemRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(stemGreens[Math.floor(rng() * stemGreens.length)]);
      flowerStemRef.current?.setColorAt(i, color);

      // Stylized low-poly flower bloom head
      dummy.position.set(x, y + 0.42 * s, z);
      dummy.rotation.set((rng() - 0.5) * 0.35, yaw, (rng() - 0.5) * 0.35);
      dummy.scale.set(s * 1.15, s * 0.72, s * 1.15);
      dummy.updateMatrix();
      flowerBloomRef.current?.setMatrixAt(i, dummy.matrix);

      const pick = rng();
      if (pick < 0.44) {
        color.set(flowerBlues[Math.floor(rng() * flowerBlues.length)]);
      } else if (pick < 0.86) {
        color.set(flowerPurples[Math.floor(rng() * flowerPurples.length)]);
      } else if (pick < 0.96) {
        color.set(flowerPinks[Math.floor(rng() * flowerPinks.length)]);
      } else {
        color.set('#d8e8ff'); // Tiny dreamy sunlit periwinkle-white highlights
      }
      flowerBloomRef.current?.setColorAt(i, color);
    }

    [
      acaciaTrunkRef.current,
      acaciaCrownRef.current,
      roundTrunkRef.current,
      roundCrownRef.current,
      pineTrunkRef.current,
      pineTier1Ref.current,
      pineTier2Ref.current,
      pineTier3Ref.current,
      boulderRef.current,
      grassRef.current,
      flowerStemRef.current,
      flowerBloomRef.current,
    ].forEach((m) => {
      if (!m) return;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }, []);

  // 3. Layered distant mountains (multi-plane parallax; soft pale sky-blue ridges behind the final flower hills)
  const { midMountains, farMountains } = useMemo(() => {
    const rng = mulberry32(7070);
    const mid: { x: number; y: number; z: number; r: number; h: number; rot: number; color: string }[] = [];
    const far: { x: number; y: number; z: number; r: number; h: number; rot: number; color: string }[] = [];

    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const z = 8 - (i / 23) * 165;
      const isPlain = z > -24;
      const isOverlook = z < -118 && z > -162 && side === 1;
      const dist = (isOverlook ? 84 : 76) + rng() * 34;
      const h = isPlain
        ? 14 + rng() * 14
        : isOverlook
          ? 34 + rng() * 24
          : 26 + rng() * 26;
      mid.push({
        x: side * dist,
        y: h * 0.42 - (isPlain ? 4 : 1),
        z,
        r: 20 + rng() * 18,
        h,
        rot: rng() * Math.PI,
        color: isPlain ? '#8fa196' : '#4a6864',
      });
    }

    // Far-distant hazy peaks along mountains + soft low pale-blue distant ranges behind the dreamy flower hills
    for (let i = 0; i < 24; i++) {
      const isFinalZone = i >= 16;
      if (isFinalZone) {
        const angle = ((i - 16) / 7 - 0.5) * Math.PI * 1.15;
        const dist = 118 + rng() * 36;
        const h = 24 + rng() * 22;
        far.push({
          x: Math.sin(angle) * dist,
          y: 12 + h * 0.32 - 8,
          z: -215 - Math.cos(angle) * dist * 0.72,
          r: 36 + rng() * 26,
          h,
          rot: rng() * Math.PI,
          color: '#7da8dc',
        });
      } else {
        const side = i < 10 ? 1 : -1;
        const z = -18 - rng() * 165;
        const dist = 132 + rng() * 48;
        const h = 44 + rng() * 40;
        far.push({
          x: side * dist,
          y: h * 0.4 - 4,
          z,
          r: 34 + rng() * 24,
          h,
          rot: rng() * Math.PI,
          color: '#658086',
        });
      }
    }

    return { midMountains: mid, farMountains: far };
  }, []);

  // 5. Drifting clouds — including BIG, lush, fluffy white cumulus clouds over the sunny flower hills!
  const clouds = useMemo<CloudDef[]>(() => {
    const rng = mulberry32(5511);
    const list: CloudDef[] = [];
    // Earlier sky clouds
    for (let i = 0; i < 14; i++) {
      list.push({
        x: (rng() - 0.5) * 180,
        y: 28 + rng() * 18,
        z: 10 - rng() * 175,
        sx: 6.5 + rng() * 7.5,
        sy: 1.8 + rng() * 1.4,
        sz: 4.5 + rng() * 4.5,
        speed: 0.45 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        fluffy: false,
      });
    }
    // Big fluffy white cumulus clouds framing the bright blue sky over the dreamy flower hills
    const heroClouds: [number, number, number, number][] = [
      [-42, 34, -185, 1.35],
      [36, 38, -196, 1.55],
      [-14, 42, -225, 1.7],
      [52, 33, -238, 1.45],
      [-56, 36, -252, 1.6],
      [18, 39, -274, 1.85],
      [-28, 35, -292, 1.65],
      [62, 40, -285, 1.5],
      [4, 34, -315, 1.9],
      [-68, 42, -215, 1.4],
      [78, 36, -210, 1.35],
      [0, 48, -255, 1.5],
    ];
    for (let i = 0; i < heroClouds.length; i++) {
      const [x, y, z, s] = heroClouds[i];
      list.push({
        x,
        y,
        z,
        sx: 8.5 * s,
        sy: 3.6 * s,
        sz: 6.2 * s,
        speed: 0.35 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
        fluffy: true,
      });
    }
    return list;
  }, []);

  // 5. Small flocks of gliding low-poly birds across all three stretches
  const birds = useMemo<BirdDef[]>(() => {
    const rng = mulberry32(3388);
    const flocks = [
      { cx: 22, cy: 13.5, cz: -6, count: 4 },
      { cx: 28, cy: 18.5, cz: -95, count: 4 },
      { cx: 16, cy: 22.5, cz: -215, count: 5 },
    ];
    const list: BirdDef[] = [];
    for (const f of flocks) {
      for (let i = 0; i < f.count; i++) {
        list.push({
          cx: f.cx + (rng() - 0.5) * 12,
          cy: f.cy + (rng() - 0.5) * 3.5,
          cz: f.cz + (rng() - 0.5) * 12,
          radiusX: 11 + rng() * 9,
          radiusZ: 9 + rng() * 8,
          speed: 0.24 + rng() * 0.14,
          phase: rng() * Math.PI * 2,
          flapSpeed: 4.8 + rng() * 2.0,
        });
      }
    }
    return list;
  }, []);

  // 7. Soft floating atmospheric motes (warm sunlit pollen -> cool mist -> dreamy pastel-blue/white petals)
  const motesGeo = useMemo(() => {
    const rng = mulberry32(9911);
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * 52;
      positions[i * 3 + 1] = (rng() - 0.35) * 18;
      positions[i * 3 + 2] = (rng() - 0.5) * 52;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  const motePlain = useMemo(() => new THREE.Color('#ffe5ad'), []);
  const moteMtn = useMemo(() => new THREE.Color('#d7ece5'), []);
  const moteFlower = useMemo(() => new THREE.Color('#e6f0ff'), []);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      motesGeo.dispose();
      grassMat.dispose();
      flowerMat.dispose();
    };
  }, [terrainGeo, motesGeo, grassMat, flowerMat]);

  useFrame(({ camera }) => {
    const t = simTimeRef.current;
    const p = progressRef.current;

    swayUniforms.uTime.value = t;
    swayUniforms.uAmp.value = reducedMotion ? 0 : 1;

    if (!reducedMotion) {
      for (let i = 0; i < clouds.length; i++) {
        const g = cloudRefs.current[i];
        if (!g) continue;
        const c = clouds[i];
        g.position.x = c.x + Math.sin(t * 0.04 * c.speed + c.phase) * 9.0;
      }
      for (let i = 0; i < birds.length; i++) {
        const bg = birdRefs.current[i];
        if (!bg) continue;
        const b = birds[i];
        const ang = t * b.speed + b.phase;
        const x = b.cx + Math.cos(ang) * b.radiusX;
        const z = b.cz + Math.sin(ang) * b.radiusZ;
        const y = b.cy + Math.sin(ang * 2.0 + b.phase) * 0.65;
        const dx = -Math.sin(ang) * b.radiusX;
        const dz = Math.cos(ang) * b.radiusZ;
        bg.position.set(x, y, z);
        bg.rotation.y = Math.atan2(dx, dz);
        const flap = Math.sin(t * b.flapSpeed + b.phase) * 0.42;
        const lw = birdLeftRefs.current[i];
        const rw = birdRightRefs.current[i];
        if (lw) lw.rotation.z = flap;
        if (rw) rw.rotation.z = -flap;
      }
    }

    if (motesRef.current) {
      motesRef.current.position.copy(camera.position);
      const mat = motesRef.current.material as THREE.PointsMaterial;
      const t12 = smoothstep(0.14, 0.29, p);
      const t23 = smoothstep(0.6, 0.8, p);
      mat.color.copy(motePlain).lerp(moteMtn, t12).lerp(moteFlower, t23);
    }
  });

  return (
    <group>
      {/* Continuous flat-shaded biome terrain */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors flatShading roughness={0.92} metalness={0.02} />
      </mesh>

      {/* Gentle river crossing beneath Bridge 1 */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0.12]}
        position={[BRIDGE1_CENTER.x, BRIDGE1_WATER_Y, BRIDGE1_CENTER.z]}
        receiveShadow
      >
        <planeGeometry args={[170, 13.5]} />
        <meshStandardMaterial
          color="#6c9a9e"
          roughness={0.18}
          metalness={0.38}
          transparent
          opacity={0.86}
        />
      </mesh>

      {/* Instanced Acacia trees (Tarlac) + solitary sculptural trees crowning the rolling flower hills */}
      <instancedMesh ref={acaciaTrunkRef} args={[undefined, undefined, ACACIA_COUNT]} castShadow>
        <cylinderGeometry args={[0.14, 0.28, 2.3, 6]} />
        <meshStandardMaterial color="#5c4330" flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={acaciaCrownRef} args={[undefined, undefined, ACACIA_COUNT]} castShadow>
        <dodecahedronGeometry args={[1.3, 0]} />
        <meshStandardMaterial flatShading roughness={0.86} />
      </instancedMesh>

      {/* Instanced varied rounded broadleaf trees */}
      <instancedMesh ref={roundTrunkRef} args={[undefined, undefined, ROUND_COUNT]} castShadow>
        <cylinderGeometry args={[0.13, 0.24, 2.0, 6]} />
        <meshStandardMaterial color="#5e4431" flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={roundCrownRef} args={[undefined, undefined, ROUND_COUNT]} castShadow>
        <icosahedronGeometry args={[1.15, 0]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>

      {/* Instanced Cordillera tiered pine trees */}
      <instancedMesh ref={pineTrunkRef} args={[undefined, undefined, PINE_COUNT]} castShadow>
        <cylinderGeometry args={[0.12, 0.22, 1.8, 5]} />
        <meshStandardMaterial color="#4c392d" flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={pineTier1Ref} args={[undefined, undefined, PINE_COUNT]} castShadow>
        <coneGeometry args={[1.22, 2.3, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={pineTier2Ref} args={[undefined, undefined, PINE_COUNT]} castShadow>
        <coneGeometry args={[0.98, 2.05, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={pineTier3Ref} args={[undefined, undefined, PINE_COUNT]} castShadow>
        <coneGeometry args={[0.72, 1.65, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>

      {/* Instanced boulders & swaying foreground grass */}
      <instancedMesh
        ref={boulderRef}
        args={[undefined, undefined, BOULDER_COUNT]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={grassRef} args={[undefined, undefined, GRASS_COUNT]} material={grassMat}>
        <coneGeometry args={[0.15, 0.48, 4]} />
      </instancedMesh>

      {/* Dreamy rolling-hill instanced blue & purple flowers (with small touches of pink & fresh green) */}
      <instancedMesh
        ref={flowerStemRef}
        args={[undefined, undefined, FLOWER_COUNT]}
        material={grassMat}
      >
        <coneGeometry args={[0.16, 0.42, 4]} />
      </instancedMesh>
      <instancedMesh
        ref={flowerBloomRef}
        args={[undefined, undefined, FLOWER_COUNT]}
        material={flowerMat}
      >
        <icosahedronGeometry args={[0.24, 0]} />
      </instancedMesh>

      {/* Mid-far mountain silhouette ring */}
      <group>
        {midMountains.map((m, idx) => (
          <mesh key={`mm-${idx}`} position={[m.x, m.y, m.z]} rotation={[0, m.rot, 0]}>
            <coneGeometry args={[m.r, m.h, 6]} />
            <meshStandardMaterial color={m.color} flatShading roughness={0.96} />
          </mesh>
        ))}
      </group>

      {/* Far-distant mountain peaks (hazy slate in Cordillera, airy sky-blue behind the flower hills) */}
      <group>
        {farMountains.map((m, idx) => (
          <mesh key={`fm-${idx}`} position={[m.x, m.y, m.z]} rotation={[0, m.rot, 0]}>
            <coneGeometry args={[m.r, m.h, 5]} />
            <meshStandardMaterial color={m.color} flatShading roughness={0.96} />
          </mesh>
        ))}
      </group>

      {/* Drifting low-poly clouds (with big, puffy multi-lobe bright white cumulus clouds over the flower hills!) */}
      <group>
        {clouds.map((c, idx) => (
          <group
            key={`cl-${idx}`}
            ref={(el) => {
              cloudRefs.current[idx] = el;
            }}
            position={[c.x, c.y, c.z]}
          >
            {c.fluffy ? (
              <>
                <mesh scale={[c.sx, c.sy, c.sz]}>
                  <dodecahedronGeometry args={[1, 1]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.92} />
                </mesh>
                <mesh
                  position={[-c.sx * 0.58, -c.sy * 0.22, c.sz * 0.14]}
                  scale={[c.sx * 0.66, c.sy * 0.72, c.sz * 0.74]}
                >
                  <dodecahedronGeometry args={[1, 1]} />
                  <meshStandardMaterial color="#f5faff" roughness={0.94} />
                </mesh>
                <mesh
                  position={[c.sx * 0.58, -c.sy * 0.18, -c.sz * 0.1]}
                  scale={[c.sx * 0.7, c.sy * 0.76, c.sz * 0.78]}
                >
                  <dodecahedronGeometry args={[1, 1]} />
                  <meshStandardMaterial color="#f7fbff" roughness={0.94} />
                </mesh>
                <mesh
                  position={[c.sx * 0.14, c.sy * 0.45, c.sz * 0.06]}
                  scale={[c.sx * 0.56, c.sy * 0.68, c.sz * 0.66]}
                >
                  <dodecahedronGeometry args={[1, 1]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.9} />
                </mesh>
              </>
            ) : (
              <>
                <mesh scale={[c.sx, c.sy, c.sz]}>
                  <dodecahedronGeometry args={[1, 0]} />
                  <meshStandardMaterial
                    color="#f8f5ef"
                    transparent
                    opacity={0.8}
                    roughness={1}
                    depthWrite={false}
                  />
                </mesh>
                <mesh
                  position={[c.sx * 0.55, -0.25, 0.4]}
                  scale={[c.sx * 0.62, c.sy * 0.78, c.sz * 0.76]}
                >
                  <dodecahedronGeometry args={[1, 0]} />
                  <meshStandardMaterial
                    color="#f8f5ef"
                    transparent
                    opacity={0.74}
                    roughness={1}
                    depthWrite={false}
                  />
                </mesh>
              </>
            )}
          </group>
        ))}
      </group>

      {/* Small flocks of soaring low-poly birds */}
      <group>
        {birds.map((b, idx) => (
          <group
            key={`bird-${idx}`}
            ref={(el) => {
              birdRefs.current[idx] = el;
            }}
            position={[b.cx, b.cy, b.cz]}
          >
            <mesh
              ref={(el) => {
                birdLeftRefs.current[idx] = el;
              }}
              position={[-0.22, 0, 0]}
            >
              <boxGeometry args={[0.42, 0.04, 0.14]} />
              <meshBasicMaterial color="#2b313a" />
            </mesh>
            <mesh
              ref={(el) => {
                birdRightRefs.current[idx] = el;
              }}
              position={[0.22, 0, 0]}
            >
              <boxGeometry args={[0.42, 0.04, 0.14]} />
              <meshBasicMaterial color="#2b313a" />
            </mesh>
          </group>
        ))}
      </group>

      {/* Soft floating atmospheric motes */}
      <points ref={motesRef} geometry={motesGeo} frustumCulled={false}>
        <pointsMaterial
          color="#ffe5ad"
          size={0.14}
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
