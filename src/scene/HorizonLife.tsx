import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  getTerrainHeight,
  sampleTrackFrame,
  smoothstep,
  TrackFrame,
} from './journeySpline';

interface HorizonLifeProps {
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

/** Smooth winding center offset for the shimmering stream across the dreamy flower hills */
function streamLateralAt(u: number): number {
  return 10.6 + Math.sin((u - 0.64) * 18.5) * 4.2 + Math.cos((u - 0.64) * 9.0) * 1.4;
}

function buildStreamGeometry(): THREE.BufferGeometry {
  const segments = 76;
  const positions: number[] = [];
  const uvs: number[] = [];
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
    const u = THREE.MathUtils.lerp(0.645, 0.965, t);
    sampleTrackFrame(u, frame);
    const centerLat = streamLateralAt(u);
    // Gently taper stream width at both ends so it emerges and disappears softly in the hills
    const endTaper = smoothstep(0.0, 0.08, t) * (1 - smoothstep(0.92, 1.0, t));
    const halfW = (1.55 + Math.sin(t * Math.PI * 5.0) * 0.32) * (0.25 + 0.75 * endTaper);

    const lx = frame.position.x + frame.right.x * (centerLat - halfW);
    const lz = frame.position.z + frame.right.z * (centerLat - halfW);
    const rx = frame.position.x + frame.right.x * (centerLat + halfW);
    const rz = frame.position.z + frame.right.z * (centerLat + halfW);
    const cx = (lx + rx) * 0.5;
    const cz = (lz + rz) * 0.5;
    // Sample max of center & banks + small offset so water glides cleanly above low-poly terrain facets
    const waterY =
      Math.max(getTerrainHeight(cx, cz), (getTerrainHeight(lx, lz) + getTerrainHeight(rx, rz)) * 0.5) +
      0.14;

    positions.push(lx, waterY, lz, rx, waterY, rz);
    uvs.push(0, t * 24, 1, t * 24);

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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Soft cool violet-blue radial shadow texture for drifting cloud shadows on the flower hills */
function createCloudShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(66, 82, 156, 0.34)');
  grad.addColorStop(0.55, 'rgba(78, 96, 174, 0.19)');
  grad.addColorStop(1.0, 'rgba(78, 96, 174, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Soft luminous starlight/periwinkle halo texture for distant track lights (zero orange) */
function createGlowHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(240, 248, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(182, 214, 255, 0.52)');
  grad.addColorStop(0.7, 'rgba(176, 156, 255, 0.18)');
  grad.addColorStop(1.0, 'rgba(176, 156, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Build a terrain-conforming mesh patch for a soft moving cloud shadow */
function buildDrapedShadowGeometry(
  cx: number,
  cz: number,
  rx: number,
  rz: number
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2, 10, 10);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    const wy = getTerrainHeight(wx, wz) + 0.11;
    pos.setY(i, wy);
  }
  geo.computeVertexNormals();
  return geo;
}

interface ButterflyDef {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  ry: number;
  speed: number;
  flapSpeed: number;
  phase: number;
  scale: number;
  color: string;
}

interface PetalDef {
  cx: number;
  cy: number;
  cz: number;
  driftRange: number;
  speed: number;
  phase: number;
  tumbleSpeed: number;
  scale: number;
  color: string;
}

interface HorizonBirdDef {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

interface CloudShadowDef {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  cloudY: number;
  phase: number;
  speed: number;
  driftAmp: number;
  geo: THREE.BufferGeometry;
}

interface DistantLightDef {
  x: number;
  y: number;
  z: number;
  phase: number;
  pulseSpeed: number;
  baseScale: number;
  color: string;
}

/**
 * Dreamy, sunny, blue-and-purple Unknown Horizon life (u: 0.60..0.99, ZERO orange):
 * - Extra streamside & meadow flower clusters rippling in traveling wind waves
 * - Staggered fluttering blue/lavender/white butterflies
 * - Drifting petals carried lazily across the hills
 * - Slow-moving fluffy clouds paired with soft cool-violet cloud shadows gliding on the hills
 * - A shimmering blue-silver meadow stream with mossy pebbles
 * - Airy horizon birds soaring overhead
 * - Small cool-white / periwinkle / pale-lavender glowing lights leading farther down the track
 */
export function HorizonLife({ simTimeRef, reducedMotion }: HorizonLifeProps) {
  const bankFlowerStemRef = useRef<THREE.InstancedMesh>(null);
  const bankFlowerBloomRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);

  const bflyWingLRef = useRef<THREE.InstancedMesh>(null);
  const bflyWingRRef = useRef<THREE.InstancedMesh>(null);
  const petalRef = useRef<THREE.InstancedMesh>(null);

  const birdBodyRef = useRef<THREE.InstancedMesh>(null);
  const birdWingLRef = useRef<THREE.InstancedMesh>(null);
  const birdWingRRef = useRef<THREE.InstancedMesh>(null);

  const lightCoreRef = useRef<THREE.InstancedMesh>(null);
  const lightHaloRefs = useRef<(THREE.Sprite | null)[]>([]);

  const shadowMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const shadowCloudRefs = useRef<(THREE.Group | null)[]>([]);

  const BANK_FLOWER_COUNT = 340;
  const PEBBLE_COUNT = 78;

  const streamGeo = useMemo(() => buildStreamGeometry(), []);
  const cloudShadowTex = useMemo(() => createCloudShadowTexture(), []);
  const glowHaloTex = useMemo(() => createGlowHaloTexture(), []);

  // Custom GPU shimmering stream shader (cool sky-blue water + calm sunlit silver-cyan ripples, ZERO orange)
  const streamMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: 1 },
          uDeepColor: { value: new THREE.Color('#5a98e0') },
          uLightColor: { value: new THREE.Color('#9ad1fa') },
          uSparkleColor: { value: new THREE.Color('#eef7ff') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uAmp;
          uniform vec3 uDeepColor;
          uniform vec3 uLightColor;
          uniform vec3 uSparkleColor;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            float t = uTime * uAmp;
            // Edge fade for soft bank blending
            float bank = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
            float flow1 = sin(vUv.y * 4.2 - t * 1.4 + sin(vUv.x * 5.0) * 0.8) * 0.5 + 0.5;
            float flow2 = cos(vUv.y * 7.5 - t * 2.1 - vUv.x * 6.0) * 0.5 + 0.5;
            vec3 col = mix(uDeepColor, uLightColor, flow1 * 0.65 + (1.0 - bank) * 0.25);

            // Delicate sunlit shimmer glints traveling calmly downstream
            float glint = pow(flow1 * flow2, 3.6);
            float streak = smoothstep(0.52, 0.86, sin(vUv.y * 12.0 - t * 2.6 + vWorldPos.x * 0.6) * 0.5 + 0.5);
            col = mix(col, uSparkleColor, clamp(glint * 0.95 + streak * 0.22, 0.0, 0.88));

            gl_FragColor = vec4(col, 0.84 * (0.35 + 0.65 * bank));
          }
        `,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  // GPU wind-ripple materials for streamside & meadow flowers (traveling multi-wave gusts)
  const rippleUniforms = useMemo(() => ({ uTime: { value: 0 }, uAmp: { value: 1 } }), []);
  const rippleFlowerMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.66,
      metalness: 0.02,
    });
    mat.customProgramCacheKey = () => 'horizon-flower-ripple-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = rippleUniforms.uTime;
      shader.uniforms.uAmp = rippleUniforms.uAmp;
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
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float gust = sin(wp.x * 0.085 + wp.z * 0.07 - uTime * 1.35) * 0.5 + 0.5;
          float ripple = sin(uTime * 1.65 + wp.x * 0.32 - wp.z * 0.24) * 0.09 + gust * 0.18;
          transformed.x += ripple * uAmp;
          transformed.z += ripple * 0.45 * uAmp;
          `
        );
    };
    return mat;
  }, [rippleUniforms]);

  // Deterministic placement of butterflies, drifting petals, horizon birds, cloud shadows & distant lights
  const { butterflies, petals, birds, cloudShadows, distantLights } = useMemo(() => {
    const rng = mulberry32(9099);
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
      return { x, y, z, railY: f.position.y };
    };

    // 28 gentle staggered butterflies (periwinkle, lavender, sky-white, soft pastel pink)
    const bflyColors = ['#8cb8ff', '#b89cff', '#dcebff', '#9ea3ff', '#f0b6df', '#79a8fa'];
    const bflyList: ButterflyDef[] = Array.from({ length: 28 }, (_, i) => {
      const u = 0.635 + (i / 27) * 0.32 + (rng() - 0.5) * 0.015;
      const side = rng() > 0.36 ? 1 : -1;
      const sdist = side * (3.2 + rng() * 19);
      const pt = sampleAt(THREE.MathUtils.clamp(u, 0.62, 0.96), sdist);
      return {
        cx: pt.x,
        cy: pt.y + 0.85 + rng() * 2.1,
        cz: pt.z,
        rx: 1.4 + rng() * 2.8,
        rz: 1.3 + rng() * 2.6,
        ry: 0.28 + rng() * 0.48,
        speed: 0.26 + rng() * 0.24,
        flapSpeed: 6.2 + rng() * 4.2,
        phase: rng() * Math.PI * 2,
        scale: 0.82 + rng() * 0.52,
        color: bflyColors[Math.floor(rng() * bflyColors.length)],
      };
    });

    // 110 drifting blue, lavender & soft pink petals riding the breeze across the hills
    const petalColors = ['#93b8ff', '#b89cf7', '#d8e8ff', '#a288f0', '#f2b8df', '#7ea6fa'];
    const petalList: PetalDef[] = Array.from({ length: 110 }, () => {
      const u = 0.61 + rng() * 0.37;
      const sdist = (rng() - 0.45) * 48;
      const pt = sampleAt(u, sdist);
      return {
        cx: pt.x,
        cy: pt.y + 0.9 + rng() * 5.8,
        cz: pt.z,
        driftRange: 5.5 + rng() * 9.5,
        speed: 0.14 + rng() * 0.16,
        phase: rng() * Math.PI * 2,
        tumbleSpeed: 0.8 + rng() * 1.4,
        scale: 0.09 + rng() * 0.09,
        color: petalColors[Math.floor(rng() * petalColors.length)],
      };
    });

    // 10 serene horizon birds gliding lazily across the bright blue sky
    const birdList: HorizonBirdDef[] = Array.from({ length: 10 }, (_, idx) => {
      const u = 0.65 + (idx / 9) * 0.31;
      const pt = sampleAt(u, (idx % 2 === 0 ? 1 : -1) * (12 + rng() * 18));
      return {
        cx: pt.x,
        cy: pt.y + 12 + rng() * 8,
        cz: pt.z,
        rx: 10 + rng() * 11,
        rz: 9 + rng() * 9,
        speed: 0.14 + rng() * 0.11,
        phase: rng() * Math.PI * 2,
        flapSpeed: 3.1 + rng() * 1.8,
      };
    });

    // 8 slow-moving fluffy white clouds paired with soft cool-violet shadows gliding on the flower hills
    const shadowSpots: [number, number, number, number, number][] = [
      [0.67, 22, 13, 10, 31],
      [0.71, -24, 15, 11, 34],
      [0.75, 28, 16, 12, 32],
      [0.79, -18, 14, 10, 36],
      [0.83, 19, 17, 13, 33],
      [0.87, -28, 16, 12, 35],
      [0.91, 24, 18, 13, 32],
      [0.95, -16, 15, 11, 34],
    ];
    const shadowList: CloudShadowDef[] = shadowSpots.map(([u, sd, rx, rz, cy]) => {
      const pt = sampleAt(u, sd);
      return {
        cx: pt.x,
        cz: pt.z,
        rx,
        rz,
        cloudY: cy,
        phase: rng() * Math.PI * 2,
        speed: 0.032 + rng() * 0.022,
        driftAmp: 7.5 + rng() * 5.0,
        geo: buildDrapedShadowGeometry(pt.x, pt.z, rx, rz),
      };
    });

    // 24 small glowing cool-white / periwinkle / pale-lavender lights leading farther down the track (NO orange)
    const lightColors = ['#eef6ff', '#c9e0ff', '#d5c7ff', '#e2f0ff'];
    const lightList: DistantLightDef[] = Array.from({ length: 24 }, (_, idx) => {
      const t = idx / 23;
      const u = THREE.MathUtils.lerp(0.76, 0.992, t);
      const side = idx % 2 === 0 ? 1 : -1;
      const sdist = side * (2.5 + rng() * 4.4 + t * 2.2);
      const pt = sampleAt(u, sdist);
      return {
        x: pt.x,
        y: pt.railY + 0.95 + rng() * 2.3 + t * 0.8,
        z: pt.z,
        phase: rng() * Math.PI * 2,
        pulseSpeed: 1.0 + rng() * 0.9,
        baseScale: 0.13 + rng() * 0.08 + t * 0.05,
        color: lightColors[idx % lightColors.length],
      };
    });

    return {
      butterflies: bflyList,
      petals: petalList,
      birds: birdList,
      cloudShadows: shadowList,
      distantLights: lightList,
    };
  }, []);

  // Populate static streamside rippling flowers, stream pebbles, butterfly & petal colors once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rng = mulberry32(7731);
    const f: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };

    const blues = ['#5c92f5', '#76a8fa', '#8cb9fc', '#6382eb'];
    const purples = ['#9676ec', '#ad91f5', '#8267de', '#bfa5f9'];
    const pinks = ['#efa6d4', '#e899ca'];
    const stems = ['#5eb375', '#74c686', '#52a367'];

    // 340 extra rippling meadow & streamside flower clusters
    for (let i = 0; i < BANK_FLOWER_COUNT; i++) {
      const u = 0.63 + rng() * 0.35;
      const nearStream = i < 190;
      const sdist = nearStream
        ? streamLateralAt(u) + (rng() > 0.5 ? 1 : -1) * (2.0 + rng() * 5.2)
        : (rng() > 0.45 ? 1 : -1) * (3.0 + Math.pow(rng(), 0.72) * 32);

      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sdist;
      const z = f.position.z + f.right.z * sdist;
      const y = getTerrainHeight(x, z);
      const s = 0.6 + rng() * 0.85;
      const yaw = rng() * Math.PI * 2;

      dummy.position.set(x, y + 0.18 * s, z);
      dummy.rotation.set(0, yaw, (rng() - 0.5) * 0.16);
      dummy.scale.set(s * 0.85, s * 1.15, s * 0.85);
      dummy.updateMatrix();
      bankFlowerStemRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(stems[Math.floor(rng() * stems.length)]);
      bankFlowerStemRef.current?.setColorAt(i, color);

      dummy.position.set(x, y + 0.44 * s, z);
      dummy.rotation.set((rng() - 0.5) * 0.3, yaw, (rng() - 0.5) * 0.3);
      dummy.scale.set(s * 1.18, s * 0.72, s * 1.18);
      dummy.updateMatrix();
      bankFlowerBloomRef.current?.setMatrixAt(i, dummy.matrix);

      const pick = rng();
      if (pick < 0.46) color.set(blues[Math.floor(rng() * blues.length)]);
      else if (pick < 0.87) color.set(purples[Math.floor(rng() * purples.length)]);
      else if (pick < 0.96) color.set(pinks[Math.floor(rng() * pinks.length)]);
      else color.set('#e0eeff');
      bankFlowerBloomRef.current?.setColorAt(i, color);
    }

    // 78 smooth cool-slate & mossy pebbles lining the shimmering stream banks
    const pebbleCols = ['#7e8fa8', '#6e839e', '#8b99b5', '#688c7a'];
    for (let i = 0; i < PEBBLE_COUNT; i++) {
      const u = 0.655 + (i / (PEBBLE_COUNT - 1)) * 0.30;
      const side = i % 2 === 0 ? 1 : -1;
      const sdist = streamLateralAt(u) + side * (1.55 + rng() * 0.95);
      sampleTrackFrame(u, f);
      const x = f.position.x + f.right.x * sdist;
      const z = f.position.z + f.right.z * sdist;
      const y = getTerrainHeight(x, z);
      const s = 0.16 + rng() * 0.28;
      dummy.position.set(x, y + s * 0.3, z);
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      dummy.scale.set(s * 1.35, s * 0.62, s);
      dummy.updateMatrix();
      pebbleRef.current?.setMatrixAt(i, dummy.matrix);
      color.set(pebbleCols[Math.floor(rng() * pebbleCols.length)]);
      pebbleRef.current?.setColorAt(i, color);
    }

    // Butterfly, petal & distant light colors
    for (let i = 0; i < butterflies.length; i++) {
      color.set(butterflies[i].color);
      bflyWingLRef.current?.setColorAt(i, color);
      bflyWingRRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < petals.length; i++) {
      color.set(petals[i].color);
      petalRef.current?.setColorAt(i, color);
    }
    for (let i = 0; i < distantLights.length; i++) {
      color.set(distantLights[i].color);
      lightCoreRef.current?.setColorAt(i, color);
    }

    [
      bankFlowerStemRef.current,
      bankFlowerBloomRef.current,
      pebbleRef.current,
      bflyWingLRef.current,
      bflyWingRRef.current,
      petalRef.current,
      lightCoreRef.current,
    ].forEach((m) => {
      if (!m) return;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }, [butterflies, distantLights, petals]);

  useEffect(() => {
    return () => {
      streamGeo.dispose();
      streamMat.dispose();
      rippleFlowerMat.dispose();
      cloudShadowTex.dispose();
      glowHaloTex.dispose();
      cloudShadows.forEach((cs) => cs.geo.dispose());
    };
  }, [cloudShadowTex, cloudShadows, glowHaloTex, rippleFlowerMat, streamGeo, streamMat]);

  const _dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    const t = reducedMotion ? 0 : simTimeRef.current;
    streamMat.uniforms.uTime.value = t;
    streamMat.uniforms.uAmp.value = reducedMotion ? 0 : 1;
    rippleUniforms.uTime.value = t;
    rippleUniforms.uAmp.value = reducedMotion ? 0 : 1;

    // 1. Staggered gentle butterflies fluttering over the flower hills & stream
    for (let i = 0; i < butterflies.length; i++) {
      const b = butterflies[i];
      const ang = t * b.speed + b.phase;
      const x = b.cx + Math.sin(ang) * b.rx + Math.cos(ang * 0.55 + b.phase) * 0.7;
      const z = b.cz + Math.cos(ang * 0.85) * b.rz;
      const y = b.cy + Math.sin(ang * 2.1 + b.phase) * b.ry;
      const dx = Math.cos(ang) * b.rx;
      const dz = -Math.sin(ang * 0.85) * b.rz * 0.85;
      const yaw = Math.atan2(dx, dz);
      const flap = reducedMotion ? 0.35 : Math.sin(t * b.flapSpeed + b.phase) * 0.78 + 0.12;
      const s = b.scale;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      _dummy.position.set(x - rx * 0.08 * s, y, z - rz * 0.08 * s);
      _dummy.rotation.set(0.12, yaw, flap);
      _dummy.scale.set(0.17 * s, 0.015, 0.22 * s);
      _dummy.updateMatrix();
      bflyWingLRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(x + rx * 0.08 * s, y, z + rz * 0.08 * s);
      _dummy.rotation.set(0.12, yaw, -flap);
      _dummy.scale.set(0.17 * s, 0.015, 0.22 * s);
      _dummy.updateMatrix();
      bflyWingRRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (bflyWingLRef.current) bflyWingLRef.current.instanceMatrix.needsUpdate = true;
    if (bflyWingRRef.current) bflyWingRRef.current.instanceMatrix.needsUpdate = true;

    // 2. Drifting petals sailing lazily on staggered breeze arcs
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      const u = (t * p.speed + p.phase) % (Math.PI * 2);
      const x = p.cx + Math.sin(u) * p.driftRange;
      const z = p.cz + Math.cos(u * 0.7 + p.phase) * (p.driftRange * 0.65);
      const y = p.cy + Math.sin(u * 1.6 + p.phase) * 1.1;

      _dummy.position.set(x, y, z);
      _dummy.rotation.set(
        t * p.tumbleSpeed + p.phase,
        t * p.tumbleSpeed * 0.7 + p.phase,
        Math.sin(t * 1.1 + p.phase) * 0.8
      );
      _dummy.scale.set(p.scale * 1.3, p.scale * 0.18, p.scale);
      _dummy.updateMatrix();
      petalRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (petalRef.current) petalRef.current.instanceMatrix.needsUpdate = true;

    // 3. Slow-moving clouds & soft drifting cloud shadows across the rolling hills
    for (let i = 0; i < cloudShadows.length; i++) {
      const cs = cloudShadows[i];
      const driftX = reducedMotion ? 0 : Math.sin(t * cs.speed + cs.phase) * cs.driftAmp;
      const shadowMesh = shadowMeshRefs.current[i];
      if (shadowMesh) {
        shadowMesh.position.x = cs.cx + driftX;
      }
      const cloudGrp = shadowCloudRefs.current[i];
      if (cloudGrp) {
        // Offset cloud slightly toward the sun direction so its soft shadow falls naturally underneath
        cloudGrp.position.x = cs.cx + driftX - 8.5;
        cloudGrp.position.z = cs.cz - 11.0;
      }
    }

    // 4. Serene horizon birds soaring in staggered wide circles
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const ang = t * b.speed + b.phase;
      const bx = b.cx + Math.cos(ang) * b.rx;
      const bz = b.cz + Math.sin(ang) * b.rz;
      const by = b.cy + Math.sin(ang * 1.5 + b.phase) * 0.7;
      const yaw = Math.atan2(-Math.sin(ang) * b.rx, Math.cos(ang) * b.rz);
      const flap = reducedMotion ? 0.14 : Math.sin(t * b.flapSpeed + b.phase) * 0.36;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      _dummy.position.set(bx, by, bz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(0.14, 0.08, 0.36);
      _dummy.updateMatrix();
      birdBodyRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(bx - rx * 0.24, by, bz - rz * 0.24);
      _dummy.rotation.set(0, yaw, flap);
      _dummy.scale.set(0.46, 0.035, 0.14);
      _dummy.updateMatrix();
      birdWingLRef.current?.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(bx + rx * 0.24, by, bz + rz * 0.24);
      _dummy.rotation.set(0, yaw, -flap);
      _dummy.scale.set(0.46, 0.035, 0.14);
      _dummy.updateMatrix();
      birdWingRRef.current?.setMatrixAt(i, _dummy.matrix);
    }
    if (birdBodyRef.current) birdBodyRef.current.instanceMatrix.needsUpdate = true;
    if (birdWingLRef.current) birdWingLRef.current.instanceMatrix.needsUpdate = true;
    if (birdWingRRef.current) birdWingRRef.current.instanceMatrix.needsUpdate = true;

    // 5. Small glowing lights farther down the distant track (staggered gentle breathing)
    for (let i = 0; i < distantLights.length; i++) {
      const dl = distantLights[i];
      const bob = reducedMotion ? 0 : Math.sin(t * dl.pulseSpeed * 0.7 + dl.phase) * 0.26;
      const pulse = reducedMotion ? 1 : 0.82 + Math.sin(t * dl.pulseSpeed + dl.phase) * 0.26;
      const s = dl.baseScale * pulse;

      _dummy.position.set(dl.x, dl.y + bob, dl.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      lightCoreRef.current?.setMatrixAt(i, _dummy.matrix);

      const halo = lightHaloRefs.current[i];
      if (halo) {
        halo.position.set(dl.x, dl.y + bob, dl.z);
        const hs = dl.baseScale * 7.8 * pulse;
        halo.scale.set(hs, hs, 1);
      }
    }
    if (lightCoreRef.current) lightCoreRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* Shimmering blue-silver meadow stream curving through the flower hills */}
      <mesh geometry={streamGeo} material={streamMat} />

      {/* Smooth cool-slate & mossy stream bank pebbles */}
      <instancedMesh ref={pebbleRef} args={[undefined, undefined, PEBBLE_COUNT]} receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>

      {/* Extra rippling streamside & meadow flower clusters */}
      <instancedMesh
        ref={bankFlowerStemRef}
        args={[undefined, undefined, BANK_FLOWER_COUNT]}
        material={rippleFlowerMat}
      >
        <coneGeometry args={[0.15, 0.42, 4]} />
      </instancedMesh>
      <instancedMesh
        ref={bankFlowerBloomRef}
        args={[undefined, undefined, BANK_FLOWER_COUNT]}
        material={rippleFlowerMat}
      >
        <icosahedronGeometry args={[0.24, 0]} />
      </instancedMesh>

      {/* Soft cool-violet cloud shadows gliding gently over the hills + slow-moving paired fluffy clouds */}
      {cloudShadows.map((cs, idx) => (
        <group key={`cs-${idx}`}>
          <mesh
            ref={(el) => {
              shadowMeshRefs.current[idx] = el;
            }}
            position={[cs.cx, 0, cs.cz]}
            geometry={cs.geo}
          >
            <meshBasicMaterial
              map={cloudShadowTex}
              transparent
              opacity={0.78}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>
          <group
            ref={(el) => {
              shadowCloudRefs.current[idx] = el;
            }}
            position={[cs.cx - 8.5, cs.cloudY, cs.cz - 11.0]}
          >
            <mesh scale={[cs.rx * 0.78, 3.8, cs.rz * 0.65]}>
              <dodecahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color="#ffffff" roughness={0.92} />
            </mesh>
            <mesh position={[-cs.rx * 0.45, -0.8, 0.8]} scale={[cs.rx * 0.52, 2.7, cs.rz * 0.48]}>
              <dodecahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color="#f5faff" roughness={0.94} />
            </mesh>
            <mesh position={[cs.rx * 0.44, -0.6, -0.6]} scale={[cs.rx * 0.55, 2.9, cs.rz * 0.5]}>
              <dodecahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color="#f7fbff" roughness={0.94} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Staggered fluttering butterflies (periwinkle, lavender, ice-white, faint rose) */}
      <instancedMesh ref={bflyWingLRef} args={[undefined, undefined, butterflies.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={bflyWingRRef} args={[undefined, undefined, butterflies.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial flatShading roughness={0.55} />
      </instancedMesh>

      {/* Drifting breeze-carried flower petals */}
      <instancedMesh ref={petalRef} args={[undefined, undefined, petals.length]}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.62} />
      </instancedMesh>

      {/* Serene horizon birds soaring across the bright blue sky */}
      <instancedMesh ref={birdBodyRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#edf5ff" flatShading roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={birdWingLRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f6faff" flatShading roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={birdWingRRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f6faff" flatShading roughness={0.7} />
      </instancedMesh>

      {/* Small cool-white / periwinkle / pale-lavender glowing lights farther down the track */}
      <instancedMesh ref={lightCoreRef} args={[undefined, undefined, distantLights.length]}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>
      <group>
        {distantLights.map((dl, idx) => (
          <sprite
            key={`hlight-${idx}`}
            ref={(el) => {
              lightHaloRefs.current[idx] = el;
            }}
            position={[dl.x, dl.y, dl.z]}
            scale={[dl.baseScale * 7.8, dl.baseScale * 7.8, 1]}
          >
            <spriteMaterial
              map={glowHaloTex}
              color={dl.color}
              transparent
              opacity={0.72}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
    </group>
  );
}
