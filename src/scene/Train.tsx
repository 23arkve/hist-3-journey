import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  HALF_GAUGE,
  sampleTrackFrame,
  TRACK_TOTAL_LENGTH,
  TrackFrame,
} from './journeySpline';
import { PassengerGirl, PassengerGirlHandle } from './PassengerGirl';

export const CAR_SPACING_METERS = 7.45;
export const WHEEL_RADIUS = 0.34;

/** Camera anchor inside the passenger coach (right-handed coach space: -Z forward, +X right window) */
export const INSIDE_CAM_LOCAL = new THREE.Vector3(-0.34, 1.94, 0.88);
export const INSIDE_LOOK_LOCAL = new THREE.Vector3(4.6, 1.9, -1.15);

export interface TrainHandle {
  step: (
    coachU: number,
    velocityMps: number,
    dt: number,
    simTime: number,
    reducedMotion: boolean,
    waveFactor: number,
    outCoachPos: THREE.Vector3,
    outCoachQuat: THREE.Quaternion,
    outCoachFrame: TrackFrame
  ) => void;
}

interface SteamPuff {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  baseScale: number;
}

const STEAM_POOL = 20;

export const Train = forwardRef<TrainHandle>(function Train(_, ref) {
  const coachRef = useRef<THREE.Group>(null);
  const locoRef = useRef<THREE.Group>(null);
  const couplerRef = useRef<THREE.Mesh>(null);
  const girlRef = useRef<PassengerGirlHandle>(null);
  const cabinLightRef = useRef<THREE.PointLight>(null);
  const headlampLightRef = useRef<THREE.PointLight>(null);
  const stackTipRef = useRef<THREE.Object3D>(null);
  const wheelRefs = useRef<(THREE.Group | null)[]>([]);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);

  const materials = useMemo(
    () => ({
      teal: new THREE.MeshStandardMaterial({
        color: '#2f595b',
        roughness: 0.72,
        metalness: 0.14,
        flatShading: true,
      }),
      tealDark: new THREE.MeshStandardMaterial({
        color: '#213f41',
        roughness: 0.78,
        metalness: 0.18,
        flatShading: true,
      }),
      cream: new THREE.MeshStandardMaterial({
        color: '#f0e4cc',
        roughness: 0.76,
        metalness: 0.04,
        flatShading: true,
      }),
      roof: new THREE.MeshStandardMaterial({
        color: '#343c44',
        roughness: 0.86,
        metalness: 0.16,
        flatShading: true,
      }),
      iron: new THREE.MeshStandardMaterial({
        color: '#262b31',
        roughness: 0.62,
        metalness: 0.48,
        flatShading: true,
      }),
      brass: new THREE.MeshStandardMaterial({
        color: '#d4a853',
        roughness: 0.36,
        metalness: 0.72,
      }),
      woodFloor: new THREE.MeshStandardMaterial({
        color: '#6e4e34',
        roughness: 0.9,
        flatShading: true,
      }),
      woodPanel: new THREE.MeshStandardMaterial({
        color: '#5a3e28',
        roughness: 0.88,
        flatShading: true,
      }),
      woodSill: new THREE.MeshStandardMaterial({
        color: '#825d3e',
        roughness: 0.82,
      }),
      seatFabric: new THREE.MeshStandardMaterial({
        color: '#466162',
        roughness: 0.92,
        flatShading: true,
      }),
      notebook: new THREE.MeshStandardMaterial({
        color: '#8c6244',
        roughness: 0.88,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: '#d9edf2',
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
      lampGlow: new THREE.MeshStandardMaterial({
        color: '#fff0c4',
        emissive: '#ffcb70',
        emissiveIntensity: 1.35,
        roughness: 0.2,
      }),
      steam: new THREE.MeshBasicMaterial({
        color: '#f5efe6',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    }),
    []
  );

  const steamPool = useMemo<SteamPuff[]>(
    () =>
      Array.from({ length: STEAM_POOL }, () => ({
        active: false,
        age: 0,
        life: 1.8,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        baseScale: 0.24,
      })),
    []
  );

  const steamCursorRef = useRef(0);
  const steamTimerRef = useRef(0);
  const wheelAngleRef = useRef(0);

  const _coachFrame = useMemo<TrackFrame>(
    () => ({
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    }),
    []
  );
  const _locoFrame = useMemo<TrackFrame>(
    () => ({
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
    }),
    []
  );
  const _basisMat = useMemo(() => new THREE.Matrix4(), []);
  const _bankQuat = useMemo(() => new THREE.Quaternion(), []);
  const _zAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const _back = useMemo(() => new THREE.Vector3(), []);
  const _stackWorld = useMemo(() => new THREE.Vector3(), []);
  const _couplerMid = useMemo(() => new THREE.Vector3(), []);
  const _couplerDir = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useImperativeHandle(
    ref,
    () => ({
      step(
        coachU,
        velocityMps,
        dt,
        simTime,
        reducedMotion,
        waveFactor,
        outCoachPos,
        outCoachQuat,
        outCoachFrame
      ) {
        const locoU = Math.min(0.992, coachU + CAR_SPACING_METERS / TRACK_TOTAL_LENGTH);
        sampleTrackFrame(coachU, _coachFrame);
        sampleTrackFrame(locoU, _locoFrame);

        const absSpeed = Math.abs(velocityMps);
        const speedNorm = THREE.MathUtils.clamp(absSpeed / 12, 0, 1.2);
        const alive = reducedMotion ? 0 : 1;

        const railBob =
          (Math.sin(simTime * 3.1) * 0.012 + Math.sin(simTime * 6.4) * 0.005) *
          Math.min(1, speedNorm * 1.1) *
          alive;

        _back.copy(_coachFrame.tangent).negate();
        _basisMat.makeBasis(_coachFrame.right, _coachFrame.up, _back);
        outCoachQuat.setFromRotationMatrix(_basisMat);
        _bankQuat.setFromAxisAngle(_zAxis, _coachFrame.bank);
        outCoachQuat.multiply(_bankQuat);
        outCoachPos.copy(_coachFrame.position);
        outCoachPos.y += railBob;

        outCoachFrame.position.copy(_coachFrame.position);
        outCoachFrame.tangent.copy(_coachFrame.tangent);
        outCoachFrame.right.copy(_coachFrame.right);
        outCoachFrame.up.copy(_coachFrame.up);
        outCoachFrame.bank = _coachFrame.bank;

        if (coachRef.current) {
          coachRef.current.position.copy(outCoachPos);
          coachRef.current.quaternion.copy(outCoachQuat);
          coachRef.current.updateMatrixWorld();
        }

        if (locoRef.current) {
          _back.copy(_locoFrame.tangent).negate();
          _basisMat.makeBasis(_locoFrame.right, _locoFrame.up, _back);
          locoRef.current.quaternion.setFromRotationMatrix(_basisMat);
          _bankQuat.setFromAxisAngle(_zAxis, _locoFrame.bank);
          locoRef.current.quaternion.multiply(_bankQuat);
          locoRef.current.position.copy(_locoFrame.position);
          locoRef.current.position.y += railBob * 0.9;
          locoRef.current.updateMatrixWorld();
        }

        if (couplerRef.current) {
          _couplerMid.copy(_coachFrame.position).lerp(_locoFrame.position, 0.52);
          _couplerMid.y += 0.58;
          _couplerDir.copy(_locoFrame.position).sub(_coachFrame.position).normalize();
          couplerRef.current.position.copy(_couplerMid);
          couplerRef.current.lookAt(
            _locoFrame.position.x,
            _locoFrame.position.y + 0.58,
            _locoFrame.position.z
          );
        }

        wheelAngleRef.current -= (velocityMps * dt) / WHEEL_RADIUS;
        for (let i = 0; i < wheelRefs.current.length; i++) {
          const w = wheelRefs.current[i];
          if (w) w.rotation.x = wheelAngleRef.current;
        }

        girlRef.current?.step(
          dt,
          simTime,
          speedNorm,
          _coachFrame.bank,
          reducedMotion,
          waveFactor
        );

        if (cabinLightRef.current) {
          cabinLightRef.current.intensity = 1.65;
        }
        if (headlampLightRef.current) {
          headlampLightRef.current.intensity = 1.25;
        }

        const spawnInterval = reducedMotion
          ? 999
          : THREE.MathUtils.lerp(0.55, 0.16, Math.min(1, speedNorm));
        if (!reducedMotion && stackTipRef.current) {
          steamTimerRef.current += dt;
          if (steamTimerRef.current >= spawnInterval) {
            steamTimerRef.current -= spawnInterval;
            const puff = steamPool[steamCursorRef.current % STEAM_POOL];
            steamCursorRef.current += 1;
            stackTipRef.current.getWorldPosition(_stackWorld);
            puff.active = true;
            puff.age = 0;
            puff.life = 1.6 + Math.random() * 0.6;
            puff.baseScale = 0.22 + Math.random() * 0.16 + speedNorm * 0.08;
            puff.pos.copy(_stackWorld);
            puff.vel
              .copy(_locoFrame.tangent)
              .multiplyScalar(-1.4 - absSpeed * 0.25)
              .addScaledVector(_locoFrame.right, (Math.random() - 0.5) * 0.5);
            puff.vel.y = 1.85 + Math.random() * 0.6;
          }
        }

        const drag = Math.exp(-1.15 * dt);
        for (let i = 0; i < STEAM_POOL; i++) {
          const mesh = steamRefs.current[i];
          const puff = steamPool[i];
          if (!mesh) continue;
          if (!puff.active) {
            mesh.visible = false;
            continue;
          }
          puff.age += dt;
          if (puff.age >= puff.life) {
            puff.active = false;
            mesh.visible = false;
            continue;
          }
          const u = puff.age / puff.life;
          puff.pos.addScaledVector(puff.vel, dt);
          puff.vel.x *= drag;
          puff.vel.z *= drag;
          puff.vel.y *= Math.exp(-0.55 * dt);
          mesh.visible = true;
          mesh.position.copy(puff.pos);
          const scale = puff.baseScale * (0.45 + Math.sin(u * Math.PI) * 1.45);
          mesh.scale.setScalar(Math.max(0.001, scale));
        }
      },
    }),
    [
      _back,
      _bankQuat,
      _basisMat,
      _coachFrame,
      _couplerDir,
      _couplerMid,
      _locoFrame,
      _stackWorld,
      _zAxis,
      steamPool,
    ]
  );

  const registerWheel = (idx: number) => (el: THREE.Group | null) => {
    wheelRefs.current[idx] = el;
  };

  const renderWheelAxle = (z: number, idx: number, radius = WHEEL_RADIUS) => (
    <group key={`axle-${idx}`} ref={registerWheel(idx)} position={[0, radius, z]}>
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.iron}>
        <cylinderGeometry args={[0.055, 0.055, HALF_GAUGE * 2 + 0.14, 6]} />
      </mesh>
      {[-HALF_GAUGE, HALF_GAUGE].map((x) => (
        <mesh
          key={`wh-${x}`}
          position={[x, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.iron}
          castShadow
        >
          <cylinderGeometry args={[radius, radius, 0.12, 12]} />
        </mesh>
      ))}
    </group>
  );

  return (
    <>
      {/* =====================================================
          PASSENGER COACH (hollow panoramic interior + the girl)
         ===================================================== */}
      <group ref={coachRef}>
        {/* Undercarriage chassis */}
        <mesh position={[0, 0.44, 0]} material={materials.iron} castShadow receiveShadow>
          <boxGeometry args={[2.22, 0.24, 7.25]} />
        </mesh>
        {renderWheelAxle(-2.55, 0)}
        {renderWheelAxle(-1.55, 1)}
        {renderWheelAxle(1.55, 2)}
        {renderWheelAxle(2.55, 3)}

        {/* Warm wooden interior floor */}
        <mesh position={[0, 0.56, 0]} material={materials.woodFloor} receiveShadow>
          <boxGeometry args={[2.16, 0.06, 7.2]} />
        </mesh>

        {/* Left & Right lower side walls (outer teal, inner wood wainscoting, wide window sill) */}
        {[-1, 1].map((side) => (
          <group key={`wall-${side}`}>
            <mesh position={[side * 1.11, 0.96, 0]} material={materials.teal} castShadow receiveShadow>
              <boxGeometry args={[0.09, 0.8, 7.3]} />
            </mesh>
            <mesh position={[side * 1.05, 0.96, 0]} material={materials.woodPanel} receiveShadow>
              <boxGeometry args={[0.05, 0.78, 7.16]} />
            </mesh>
            {/* Cream belt-line stripe along exterior */}
            <mesh position={[side * 1.16, 1.32, 0]} material={materials.brass}>
              <boxGeometry args={[0.025, 0.065, 7.32]} />
            </mesh>
            {/* Cozy wide inner wooden window ledge */}
            <mesh position={[side * 0.96, 1.37, 0]} material={materials.woodSill} receiveShadow>
              <boxGeometry args={[0.24, 0.06, 7.14]} />
            </mesh>

            {/* Slim vertical window pillars dividing 3 huge panoramic windows */}
            {[-3.48, -1.32, 1.32, 3.48].map((pz) => (
              <group key={`pil-${side}-${pz}`}>
                <mesh position={[side * 1.1, 2.0, pz]} material={materials.cream} castShadow>
                  <boxGeometry args={[0.11, 1.24, pz === -3.48 || pz === 3.48 ? 0.34 : 0.16]} />
                </mesh>
                <mesh position={[side * 1.04, 2.0, pz]} material={materials.woodPanel}>
                  <boxGeometry args={[0.05, 1.22, pz === -3.48 || pz === 3.48 ? 0.28 : 0.12]} />
                </mesh>
              </group>
            ))}

            {/* Upper header fascia */}
            <mesh position={[side * 1.09, 2.74, 0]} material={materials.cream} castShadow>
              <boxGeometry args={[0.13, 0.3, 7.34]} />
            </mesh>

            {/* Subtle panoramic glass panes */}
            <mesh position={[side * 1.09, 1.99, 0]} material={materials.glass}>
              <boxGeometry args={[0.02, 1.2, 6.7]} />
            </mesh>

            {/* Thin brass interior grab rail */}
            <mesh position={[side * 0.72, 2.58, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.brass}>
              <cylinderGeometry args={[0.018, 0.018, 6.8, 6]} />
            </mesh>
          </group>
        ))}

        {/* Gently vaulted roof + warm cream interior ceiling */}
        <mesh position={[0, 2.9, 0]} material={materials.cream}>
          <boxGeometry args={[2.14, 0.06, 7.22]} />
        </mesh>
        <mesh position={[0, 3.04, 0]} material={materials.roof} castShadow receiveShadow>
          <boxGeometry args={[2.38, 0.2, 7.56]} />
        </mesh>
        <mesh position={[0, 3.19, 0]} material={materials.roof} castShadow>
          <boxGeometry args={[1.65, 0.13, 7.2]} />
        </mesh>

        {/* Front & Rear end bulkheads with wide doorway glass so you see the loco ahead */}
        {[-3.62, 3.62].map((ez) => (
          <group key={`end-${ez}`} position={[0, 0, ez]}>
            <mesh position={[-0.78, 1.72, 0]} material={materials.teal} castShadow>
              <boxGeometry args={[0.66, 2.28, 0.1]} />
            </mesh>
            <mesh position={[0.78, 1.72, 0]} material={materials.teal} castShadow>
              <boxGeometry args={[0.66, 2.28, 0.1]} />
            </mesh>
            <mesh position={[0, 0.96, 0]} material={materials.teal}>
              <boxGeometry args={[0.92, 0.78, 0.1]} />
            </mesh>
            <mesh position={[0, 2.68, 0]} material={materials.cream}>
              <boxGeometry args={[0.92, 0.36, 0.1]} />
            </mesh>
            <mesh position={[0, 1.92, 0]} material={materials.glass}>
              <boxGeometry args={[0.88, 1.18, 0.02]} />
            </mesh>
          </group>
        ))}

        {/* Interior warm bench seats */}
        {[
          { x: 0.64, z: -0.52, backZ: -0.15 }, // Her forward-facing window seat
          { x: 0.64, z: -2.35, backZ: -1.98 }, // Front right seat
          { x: 0.64, z: 2.15, backZ: 2.52 },   // Rear right seat (well behind inside camera)
          { x: -0.64, z: -0.52, backZ: -0.15 },
          { x: -0.64, z: -2.35, backZ: -1.98 },
          { x: -0.64, z: 2.15, backZ: 2.52 },
        ].map((s, idx) => (
          <group key={`seat-${idx}`}>
            <mesh position={[s.x, 0.98, s.z]} material={materials.seatFabric} castShadow receiveShadow>
              <boxGeometry args={[0.66, 0.12, 0.62]} />
            </mesh>
            <mesh position={[s.x, 0.76, s.z]} material={materials.woodPanel}>
              <boxGeometry args={[0.56, 0.36, 0.5]} />
            </mesh>
            <mesh position={[s.x, 1.13, s.backZ]} material={materials.seatFabric} castShadow receiveShadow>
              <boxGeometry args={[0.66, 0.36, 0.11]} />
            </mesh>
          </group>
        ))}

        {/* Plain tiny closed notebook resting quietly on the window ledge beside her */}
        <mesh position={[0.96, 1.415, -0.84]} rotation={[0, 0.18, 0]} material={materials.notebook} castShadow>
          <boxGeometry args={[0.16, 0.032, 0.22]} />
        </mesh>

        {/* Overhead warm glowing cabin lamps */}
        {[-1.6, 0, 1.6].map((lz) => (
          <mesh key={`clamp-${lz}`} position={[0, 2.81, lz]} material={materials.lampGlow}>
            <sphereGeometry args={[0.11, 10, 8]} />
          </mesh>
        ))}
        <pointLight
          ref={cabinLightRef}
          position={[0.15, 2.45, -0.15]}
          color="#ffd088"
          intensity={1.8}
          distance={8}
          decay={1.8}
        />

        {/* The girl seated by the right panoramic window (shoulder-length dark hair & red top clearly visible) */}
        <PassengerGirl
          ref={girlRef}
          position={[0.64, 0.64, -0.36]}
          rotation={[0, Math.PI - 0.24, 0]}
        />
      </group>

      {/* =====================================================
          LOCOMOTIVE (coupled ahead, curves independently!)
         ===================================================== */}
      <group ref={locoRef}>
        <mesh position={[0, 0.46, 0]} material={materials.iron} castShadow receiveShadow>
          <boxGeometry args={[2.26, 0.28, 6.2]} />
        </mesh>
        {renderWheelAxle(-2.05, 4, 0.36)}
        {renderWheelAxle(-0.95, 5, 0.42)}
        {renderWheelAxle(0.35, 6, 0.42)}
        {renderWheelAxle(1.95, 7, 0.36)}

        {/* Engineer's cab (rear half of locomotive, z ~ +1.55) */}
        <mesh position={[0, 1.68, 1.62]} material={materials.teal} castShadow receiveShadow>
          <boxGeometry args={[2.24, 2.2, 2.4]} />
        </mesh>
        <mesh position={[0, 2.08, 1.62]} material={materials.cream}>
          <boxGeometry args={[2.28, 0.72, 1.45]} />
        </mesh>
        <mesh position={[0, 2.08, 1.62]} material={materials.glass}>
          <boxGeometry args={[2.32, 0.56, 1.18]} />
        </mesh>
        <mesh position={[0, 2.88, 1.62]} material={materials.roof} castShadow>
          <boxGeometry args={[2.5, 0.2, 2.75]} />
        </mesh>

        {/* Rounded cylindrical boiler (front half, z ~ -0.95) */}
        <mesh position={[0, 1.46, -0.95]} rotation={[Math.PI / 2, 0, 0]} material={materials.tealDark} castShadow>
          <cylinderGeometry args={[0.88, 0.9, 3.2, 14]} />
        </mesh>
        {/* Brass boiler bands */}
        {[-1.9, -0.8, 0.2].map((bz) => (
          <mesh key={`band-${bz}`} position={[0, 1.46, bz]} rotation={[Math.PI / 2, 0, 0]} material={materials.brass}>
            <torusGeometry args={[0.895, 0.032, 6, 18]} />
          </mesh>
        ))}
        {/* Steam dome */}
        <mesh position={[0, 2.42, -0.45]} material={materials.brass} castShadow>
          <cylinderGeometry args={[0.3, 0.36, 0.42, 10]} />
        </mesh>
        <mesh position={[0, 2.63, -0.45]} material={materials.brass}>
          <sphereGeometry args={[0.3, 10, 8]} />
        </mesh>

        {/* Tapered smokestack */}
        <mesh position={[0, 2.62, -1.92]} material={materials.iron} castShadow>
          <cylinderGeometry args={[0.28, 0.2, 0.85, 10]} />
        </mesh>
        <mesh position={[0, 3.04, -1.92]} material={materials.brass}>
          <cylinderGeometry args={[0.32, 0.28, 0.12, 10]} />
        </mesh>
        <object3D ref={stackTipRef} position={[0, 3.16, -1.92]} />

        {/* Smokebox nose cap + warm round headlamp */}
        <mesh position={[0, 1.46, -2.56]} rotation={[Math.PI / 2, 0, 0]} material={materials.iron} castShadow>
          <cylinderGeometry args={[0.78, 0.88, 0.18, 14]} />
        </mesh>
        <mesh position={[0, 1.88, -2.68]} rotation={[Math.PI / 2, 0, 0]} material={materials.brass}>
          <cylinderGeometry args={[0.22, 0.22, 0.16, 12]} />
        </mesh>
        <mesh position={[0, 1.88, -2.76]} material={materials.lampGlow}>
          <sphereGeometry args={[0.17, 10, 8]} />
        </mesh>
        <pointLight
          ref={headlampLightRef}
          position={[0, 1.88, -3.4]}
          color="#ffe0a3"
          intensity={1.5}
          distance={14}
          decay={1.8}
        />

        {/* Sloped front cowcatcher */}
        <mesh position={[0, 0.42, -3.32]} rotation={[0.45, Math.PI / 4, 0]} material={materials.iron} castShadow>
          <coneGeometry args={[1.18, 0.72, 4]} />
        </mesh>
      </group>

      {/* Coupling bar connecting coach and locomotive */}
      <mesh ref={couplerRef} material={materials.iron}>
        <boxGeometry args={[0.24, 0.14, 1.3]} />
      </mesh>

      {/* World-space dt-integrated steam puffs */}
      <group>
        {steamPool.map((_, idx) => (
          <mesh
            key={`steam-${idx}`}
            ref={(el) => {
              steamRefs.current[idx] = el;
            }}
            material={materials.steam}
            visible={false}
          >
            <dodecahedronGeometry args={[1, 0]} />
          </mesh>
        ))}
      </group>
    </>
  );
});
