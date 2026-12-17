import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { WAYPOINTS, TrackWaypoint } from '../data/journeyData';
import {
  BRIDGES,
  getTerrainHeight,
  HALF_GAUGE,
  isOnBridge,
  isOnSessionRoad,
  progressToU,
  sampleTrackFrame,
  TRACK_CURVE,
  TRACK_TOTAL_LENGTH,
  TrackFrame,
} from './journeySpline';

/** Plain weathered-wood platform signboard texture (zero Act labels, zero invented symbols) */
function createSignTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f3e7cf';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#5a3d24';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  ctx.strokeStyle = 'rgba(90, 61, 36, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  ctx.fillStyle = '#25170b';
  ctx.font = '700 40px "Archivo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildTrackRibbon(
  segments: number,
  halfWidth: number,
  lateralOffset: number,
  heightOffset: number,
  skipBridges = false
): THREE.BufferGeometry {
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
    const u = i / segments;
    sampleTrackFrame(u, frame);
    const bridge = skipBridges ? isOnBridge(u) : null;
    const urban = skipBridges ? isOnSessionRoad(u) : false;
    const drop = bridge || urban ? -0.9 : 0;
    const cx = frame.position.x + frame.right.x * lateralOffset;
    const cy = frame.position.y + heightOffset + drop;
    const cz = frame.position.z + frame.right.z * lateralOffset;

    positions.push(
      cx - frame.right.x * halfWidth,
      cy,
      cz - frame.right.z * halfWidth,
      cx + frame.right.x * halfWidth,
      cy,
      cz + frame.right.z * halfWidth
    );
    uvs.push(0, u * 40, 1, u * 40);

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

function buildRailGeometry(segments: number, lateralOffset: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const frame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    bank: 0,
  };
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    sampleTrackFrame(u, frame);
    pts.push(
      new THREE.Vector3(
        frame.position.x + frame.right.x * lateralOffset,
        frame.position.y + 0.05,
        frame.position.z + frame.right.z * lateralOffset
      )
    );
  }
  const railCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  return new THREE.TubeGeometry(railCurve, segments * 2, 0.048, 5, false);
}

interface WaypointPlacement {
  waypoint: TrackWaypoint;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

function WaypointPlatform({ placement }: { placement: WaypointPlacement }) {
  const { waypoint, position, quaternion } = placement;
  const signTex = useMemo(() => createSignTexture(waypoint.label), [waypoint.label]);

  useEffect(() => {
    return () => {
      signTex.dispose();
    };
  }, [signTex]);

  return (
    <group position={position} quaternion={quaternion}>
      {/* Plain timber platform deck on the right-hand window side */}
      <mesh position={[2.68, 0.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.25, 0.62, 9.2]} />
        <meshStandardMaterial color="#7b593c" flatShading roughness={0.92} />
      </mesh>
      <mesh position={[2.68, 0.44, 0]} receiveShadow>
        <boxGeometry args={[2.32, 0.09, 9.35]} />
        <meshStandardMaterial color="#947457" flatShading roughness={0.9} />
      </mesh>
      <mesh position={[1.6, 0.495, 0]}>
        <boxGeometry args={[0.14, 0.015, 9.3]} />
        <meshStandardMaterial color="#d8cab0" roughness={0.88} />
      </mesh>

      {/* Plain timber shelter & wooden bench */}
      <group position={[3.15, 0.48, 0]}>
        {[-2.1, 2.1].map((z) => (
          <group key={`post-${z}`}>
            <mesh position={[-0.45, 1.35, z]} castShadow>
              <cylinderGeometry args={[0.075, 0.09, 2.7, 6]} />
              <meshStandardMaterial color="#7b593c" flatShading roughness={0.92} />
            </mesh>
            <mesh position={[0.52, 1.18, z]} castShadow>
              <cylinderGeometry args={[0.075, 0.09, 2.36, 6]} />
              <meshStandardMaterial color="#7b593c" flatShading roughness={0.92} />
            </mesh>
          </group>
        ))}
        <mesh position={[0.04, 2.66, 0]} rotation={[0, 0, -0.24]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.14, 5.2]} />
          <meshStandardMaterial color="#4a545e" flatShading roughness={0.88} />
        </mesh>
        <mesh position={[0.52, 0.95, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 1.85, 4.2]} />
          <meshStandardMaterial color="#6c4d33" flatShading roughness={0.94} />
        </mesh>
        <mesh position={[0.12, 0.46, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.48, 0.08, 2.7]} />
          <meshStandardMaterial color="#947457" flatShading roughness={0.9} />
        </mesh>
        {[-1.0, 1.0].map((z) => (
          <mesh key={`leg-${z}`} position={[0.12, 0.22, z]} castShadow>
            <boxGeometry args={[0.38, 0.44, 0.1]} />
            <meshStandardMaterial color="#7b593c" flatShading roughness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Signboard facing the train window */}
      <group position={[3.05, 2.25, 0]}>
        <mesh rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[2.5, 0.64]} />
          <meshStandardMaterial map={signTex} roughness={0.72} />
        </mesh>
      </group>

      {/* Soft platform lamp posts */}
      {[-3.9, 3.9].map((z) => (
        <group key={`lamp-${z}`} position={[2.25, 0.48, z]}>
          <mesh position={[0, 1.55, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.075, 3.1, 6]} />
            <meshStandardMaterial color="#3d3834" roughness={0.85} />
          </mesh>
          <mesh position={[-0.22, 3.0, 0]}>
            <boxGeometry args={[0.48, 0.06, 0.06]} />
            <meshStandardMaterial color="#3d3834" roughness={0.85} />
          </mesh>
          <mesh position={[-0.42, 2.8, 0]}>
            <octahedronGeometry args={[0.14, 0]} />
            <meshStandardMaterial
              color="#fff1cc"
              emissive="#ffe09e"
              emissiveIntensity={0.65}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function TrainTrack() {
  const sleepersRef = useRef<THREE.InstancedMesh>(null);
  const polesRef = useRef<THREE.InstancedMesh>(null);

  const sleeperCount = Math.floor(TRACK_TOTAL_LENGTH / 0.78);
  const poleCount = 34;

  const { ballastGeo, leftRailGeo, rightRailGeo } = useMemo(() => {
    return {
      ballastGeo: buildTrackRibbon(220, 1.28, 0, -0.09, true),
      leftRailGeo: buildRailGeometry(160, -HALF_GAUGE),
      rightRailGeo: buildRailGeometry(160, HALF_GAUGE),
    };
  }, []);

  useEffect(() => {
    const mesh = sleepersRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const frame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    const mat = new THREE.Matrix4();
    const back = new THREE.Vector3();

    for (let i = 0; i < sleeperCount; i++) {
      const u = i / (sleeperCount - 1);
      if (isOnSessionRoad(u)) {
        dummy.position.set(0, -200, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      sampleTrackFrame(u, frame);
      dummy.position.set(frame.position.x, frame.position.y - 0.03, frame.position.z);
      back.copy(frame.tangent).negate();
      mat.makeBasis(frame.right, frame.up, back);
      dummy.quaternion.setFromRotationMatrix(mat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [sleeperCount]);

  useEffect(() => {
    const mesh = polesRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const frame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    for (let i = 0; i < poleCount; i++) {
      const u = 0.05 + (i / (poleCount - 1)) * 0.86;
      if (isOnBridge(u) || isOnSessionRoad(u)) {
        dummy.position.set(0, -200, 0);
        dummy.scale.setScalar(0.001);
      } else {
        sampleTrackFrame(u, frame);
        const px = frame.position.x - frame.right.x * 3.1;
        const pz = frame.position.z - frame.right.z * 3.1;
        const py = getTerrainHeight(px, pz);
        dummy.position.set(px, py + 2.1, pz);
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [poleCount]);

  const bridgeStructures = useMemo(() => {
    const frame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    const nextFrame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    const mat = new THREE.Matrix4();

    return BRIDGES.map((bridge) => {
      const spans = 12;
      const decks: { pos: THREE.Vector3; quat: THREE.Quaternion; len: number }[] = [];
      const piers: { pos: THREE.Vector3; quat: THREE.Quaternion; height: number }[] = [];

      for (let i = 0; i < spans; i++) {
        const u0 = THREE.MathUtils.lerp(bridge.startU, bridge.endU, i / spans);
        const u1 = THREE.MathUtils.lerp(bridge.startU, bridge.endU, (i + 1) / spans);
        sampleTrackFrame(u0, frame);
        sampleTrackFrame(u1, nextFrame);
        const mid = frame.position.clone().add(nextFrame.position).multiplyScalar(0.5);
        const dir = nextFrame.position.clone().sub(frame.position);
        const len = dir.length() + 0.14;
        dir.normalize();
        const right = new THREE.Vector3()
          .crossVectors(dir, new THREE.Vector3(0, 1, 0))
          .normalize();
        const up = new THREE.Vector3().crossVectors(right, dir).normalize();
        mat.makeBasis(right, up, dir.clone().negate());
        decks.push({ pos: mid, quat: new THREE.Quaternion().setFromRotationMatrix(mat), len });

        if (i % 2 === 1 && i < spans - 1) {
          const groundY = getTerrainHeight(mid.x, mid.z) - 2.2;
          const height = Math.max(2.0, mid.y - 0.35 - groundY);
          const pierPos = new THREE.Vector3(mid.x, groundY + height * 0.5, mid.z);
          const flatDir = new THREE.Vector3(dir.x, 0, dir.z).normalize();
          const flatRight = new THREE.Vector3()
            .crossVectors(flatDir, new THREE.Vector3(0, 1, 0))
            .normalize();
          mat.makeBasis(flatRight, new THREE.Vector3(0, 1, 0), flatDir.clone().negate());
          piers.push({ pos: pierPos, quat: new THREE.Quaternion().setFromRotationMatrix(mat), height });
        }
      }
      return { bridge, decks, piers };
    });
  }, []);

  const waypointPlacements = useMemo<WaypointPlacement[]>(() => {
    const frame: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    };
    const mat = new THREE.Matrix4();
    return WAYPOINTS.map((waypoint) => {
      const u = progressToU(waypoint.progress);
      sampleTrackFrame(u, frame);
      const flatForward = new THREE.Vector3(frame.tangent.x, 0, frame.tangent.z).normalize();
      const flatRight = new THREE.Vector3()
        .crossVectors(flatForward, new THREE.Vector3(0, 1, 0))
        .normalize();
      mat.makeBasis(flatRight, new THREE.Vector3(0, 1, 0), flatForward.clone().negate());
      return {
        waypoint,
        position: TRACK_CURVE.getPointAt(u),
        quaternion: new THREE.Quaternion().setFromRotationMatrix(mat),
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      ballastGeo.dispose();
      leftRailGeo.dispose();
      rightRailGeo.dispose();
    };
  }, [ballastGeo, leftRailGeo, rightRailGeo]);

  return (
    <group>
      <mesh geometry={ballastGeo} receiveShadow>
        <meshStandardMaterial color="#7c7369" flatShading roughness={0.96} />
      </mesh>
      <mesh geometry={leftRailGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#58606a" metalness={0.72} roughness={0.34} />
      </mesh>
      <mesh geometry={rightRailGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#58606a" metalness={0.72} roughness={0.34} />
      </mesh>

      <instancedMesh ref={sleepersRef} args={[undefined, undefined, sleeperCount]} receiveShadow>
        <boxGeometry args={[1.92, 0.1, 0.22]} />
        <meshStandardMaterial color="#5c412d" flatShading roughness={0.94} />
      </instancedMesh>

      <instancedMesh ref={polesRef} args={[undefined, undefined, poleCount]} castShadow>
        <cylinderGeometry args={[0.06, 0.09, 4.2, 5]} />
        <meshStandardMaterial color="#5f4632" flatShading roughness={0.94} />
      </instancedMesh>

      {bridgeStructures.map(({ bridge, decks, piers }) => {
        const deckColor = '#745339';
        const pierColor = '#857c70';
        return (
          <group key={bridge.id}>
            {decks.map((d, i) => (
              <group key={`deck-${i}`} position={d.pos} quaternion={d.quat}>
                <mesh position={[0, -0.26, 0]} castShadow receiveShadow>
                  <boxGeometry args={[2.55, 0.34, d.len]} />
                  <meshStandardMaterial color={deckColor} flatShading roughness={0.88} />
                </mesh>
                {[-1.24, 1.24].map((side) => (
                  <group key={`guard-${side}`}>
                    <mesh position={[side, 0.16, 0]} castShadow>
                      <boxGeometry args={[0.1, 0.1, d.len]} />
                      <meshStandardMaterial color={deckColor} flatShading roughness={0.86} />
                    </mesh>
                    <mesh position={[side, -0.02, d.len * 0.36]} castShadow>
                      <boxGeometry args={[0.1, 0.38, 0.12]} />
                      <meshStandardMaterial color={deckColor} flatShading roughness={0.88} />
                    </mesh>
                  </group>
                ))}
              </group>
            ))}

            {piers.map((p, i) => (
              <group key={`pier-${i}`} position={p.pos} quaternion={p.quat}>
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[2.1, p.height, 0.95]} />
                  <meshStandardMaterial color={pierColor} flatShading roughness={0.94} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {waypointPlacements.map((placement) => (
        <WaypointPlatform key={placement.waypoint.id} placement={placement} />
      ))}
    </group>
  );
}
