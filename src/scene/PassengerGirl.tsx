import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';

export interface PassengerGirlHandle {
  step: (
    dt: number,
    simTime: number,
    speedNorm: number,
    bank: number,
    reducedMotion: boolean,
    waveFactor?: number
  ) => void;
}

interface PassengerGirlProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
}

/**
 * Low-poly seated girl passenger with shoulder-length dark hair and a plain red top.
 * Local origin y = 0 sits flush on the carriage floor; +Z points forward (knees/face).
 * No fabricated cultural patterns or symbols.
 */
export const PassengerGirl = forwardRef<PassengerGirlHandle, PassengerGirlProps>(
  function PassengerGirl({ position = [0, 0, 0], rotation = [0, 0, 0] }, ref) {
    const torsoRef = useRef<THREE.Group>(null);
    const headRef = useRef<THREE.Group>(null);
    const hairBackRef = useRef<THREE.Group>(null);
    const rightArmRef = useRef<THREE.Group>(null);
    const leftEyeRef = useRef<THREE.Group>(null);
    const rightEyeRef = useRef<THREE.Group>(null);
    const waveBlendRef = useRef(0);

    const materials = useMemo(
      () => ({
        redTop: new THREE.MeshStandardMaterial({
          color: '#c83e37',
          roughness: 0.82,
          metalness: 0.03,
          flatShading: true,
        }),
        redTrim: new THREE.MeshStandardMaterial({
          color: '#a32e28',
          roughness: 0.86,
          flatShading: true,
        }),
        pants: new THREE.MeshStandardMaterial({
          color: '#2c3442',
          roughness: 0.9,
          flatShading: true,
        }),
        shoes: new THREE.MeshStandardMaterial({
          color: '#3a2c26',
          roughness: 0.84,
          flatShading: true,
        }),
        skin: new THREE.MeshStandardMaterial({
          color: '#d8a67e',
          roughness: 0.78,
        }),
        hair: new THREE.MeshStandardMaterial({
          color: '#211917',
          roughness: 0.84,
          flatShading: true,
        }),
        eye: new THREE.MeshStandardMaterial({
          color: '#181210',
          roughness: 0.35,
        }),
        blush: new THREE.MeshBasicMaterial({
          color: '#d98276',
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      }),
      []
    );

    useEffect(() => {
      return () => {
        Object.values(materials).forEach((m) => m.dispose());
      };
    }, [materials]);

    useImperativeHandle(
      ref,
      () => ({
        step(dt, simTime, speedNorm, bank, reducedMotion, waveFactor = 0) {
          const alive = reducedMotion ? 0 : 1;

          waveBlendRef.current = THREE.MathUtils.damp(
            waveBlendRef.current,
            waveFactor,
            reducedMotion ? 16 : 5.2,
            dt
          );
          const w = waveBlendRef.current;

          // Gentle calm breathing & subtle response to train curve banking
          if (torsoRef.current) {
            const breath = Math.sin(simTime * 1.9) * 0.012 * alive;
            torsoRef.current.position.y = 0.5 + breath;
            const targetSwayZ =
              (-bank * 0.35 + Math.sin(simTime * 1.2) * 0.015 * speedNorm) * alive - w * 0.06;
            torsoRef.current.rotation.z = THREE.MathUtils.damp(
              torsoRef.current.rotation.z,
              targetSwayZ,
              6,
              dt
            );
          }

          // Raise window-side right arm and wave back warmly to friends on Session Road
          if (rightArmRef.current) {
            const waveOsc = reducedMotion ? 0 : Math.sin(simTime * 5.6) * 0.22;
            const targetArmZ = THREE.MathUtils.lerp(0, -1.36 + waveOsc, w);
            const targetArmY = THREE.MathUtils.lerp(0, -0.24, w);
            const targetArmX = THREE.MathUtils.lerp(0, -0.18, w);
            rightArmRef.current.rotation.z = THREE.MathUtils.damp(
              rightArmRef.current.rotation.z,
              targetArmZ,
              7.5,
              dt
            );
            rightArmRef.current.rotation.y = THREE.MathUtils.damp(
              rightArmRef.current.rotation.y,
              targetArmY,
              7.5,
              dt
            );
            rightArmRef.current.rotation.x = THREE.MathUtils.damp(
              rightArmRef.current.rotation.x,
              targetArmX,
              7.5,
              dt
            );
          }

          // Thoughtful soft gaze turning warmly toward her friends outside the right window
          if (headRef.current) {
            const baseYaw =
              (-0.36 +
                Math.sin(simTime * 0.42) * 0.16 +
                Math.sin(simTime * 0.19 + 1.1) * 0.08) *
              alive;
            const targetYaw = THREE.MathUtils.lerp(baseYaw, -0.78, w);
            const targetPitch =
              (0.04 + Math.sin(simTime * 0.31 + 0.5) * 0.05) * alive * (1 - w * 0.5);
            headRef.current.rotation.y = THREE.MathUtils.damp(
              headRef.current.rotation.y,
              targetYaw,
              4.2,
              dt
            );
            headRef.current.rotation.x = THREE.MathUtils.damp(
              headRef.current.rotation.x,
              targetPitch,
              4.2,
              dt
            );
          }

          // Soft subtle movement in shoulder-length hair ends when the train glides/curves
          if (hairBackRef.current) {
            const hairSway =
              (-bank * 0.55 + Math.sin(simTime * 2.4) * (0.018 + speedNorm * 0.02)) * alive;
            hairBackRef.current.rotation.z = THREE.MathUtils.damp(
              hairBackRef.current.rotation.z,
              hairSway,
              7,
              dt
            );
          }

          // Gentle natural blink every ~4.6 seconds
          const blinkPhase = simTime % 4.6;
          const blinkScale =
            alive > 0.2 && blinkPhase > 4.44
              ? 1 - Math.sin(((blinkPhase - 4.44) / 0.16) * Math.PI) * 0.88
              : 1;
          if (leftEyeRef.current) leftEyeRef.current.scale.y = blinkScale;
          if (rightEyeRef.current) rightEyeRef.current.scale.y = blinkScale;
        },
      }),
      []
    );

    return (
      <group position={position} rotation={rotation}>
        {/* Seated hips / thighs */}
        <mesh position={[0, 0.49, 0.02]} scale={[1.18, 0.72, 0.95]} material={materials.pants} castShadow>
          <sphereGeometry args={[0.145, 10, 8]} />
        </mesh>
        {[-0.088, 0.088].map((x) => (
          <group key={`leg-${x}`} position={[x, 0, 0]}>
            {/* Thigh resting on bench */}
            <mesh position={[0, 0.485, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={materials.pants} castShadow>
              <capsuleGeometry args={[0.064, 0.2, 6, 8]} />
            </mesh>
            {/* Calf angled gently down to floor */}
            <mesh position={[0, 0.27, 0.29]} rotation={[0.12, 0, 0]} material={materials.pants} castShadow>
              <capsuleGeometry args={[0.056, 0.28, 6, 8]} />
            </mesh>
            {/* Simple everyday flat shoe */}
            <mesh position={[0, 0.055, 0.34]} scale={[0.92, 0.65, 1.35]} material={materials.shoes} castShadow>
              <sphereGeometry args={[0.072, 8, 8]} />
            </mesh>
          </group>
        ))}

        {/* Upper body: plain cozy red top + shoulders + head + shoulder-length hair */}
        <group ref={torsoRef} position={[0, 0.5, -0.01]}>
          {/* Tapered waist & lower hem of red top */}
          <mesh position={[0, 0.08, 0]} material={materials.redTop} castShadow>
            <cylinderGeometry args={[0.128, 0.168, 0.18, 12]} />
          </mesh>
          {/* Soft upper torso */}
          <mesh position={[0, 0.26, 0.005]} material={materials.redTop} castShadow>
            <cylinderGeometry args={[0.158, 0.128, 0.22, 12]} />
          </mesh>
          {/* Subtle rounded front contour */}
          <mesh position={[0, 0.27, 0.075]} scale={[1.05, 0.72, 0.72]} material={materials.redTop}>
            <sphereGeometry args={[0.125, 10, 8]} />
          </mesh>
          {/* Rounded shoulder yoke */}
          <mesh position={[0, 0.365, 0]} scale={[1.38, 0.52, 0.85]} material={materials.redTop} castShadow>
            <sphereGeometry args={[0.145, 10, 8]} />
          </mesh>
          {/* Simple plain crew collar trim */}
          <mesh position={[0, 0.415, 0.005]} rotation={[Math.PI / 2, 0, 0]} material={materials.redTrim}>
            <torusGeometry args={[0.086, 0.022, 8, 16]} />
          </mesh>

          {/* Left arm (aisle side) resting gently on her lap */}
          <group position={[0.185, 0.35, 0.01]}>
            <mesh position={[0.015, -0.11, 0.05]} rotation={[-0.42, 0, -0.18]} material={materials.redTop} castShadow>
              <capsuleGeometry args={[0.046, 0.16, 6, 8]} />
            </mesh>
            <mesh position={[-0.03, -0.22, 0.16]} rotation={[-1.08, 0.35, -0.28]} material={materials.redTop} castShadow>
              <capsuleGeometry args={[0.042, 0.16, 6, 8]} />
            </mesh>
            <mesh position={[-0.09, -0.28, 0.24]} material={materials.skin} castShadow>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
          </group>

          {/* Right arm (window side) poised gently toward the wooden sill, raises to wave back at friends */}
          <group ref={rightArmRef} position={[-0.185, 0.35, 0.01]}>
            <mesh position={[-0.042, -0.082, 0.036]} rotation={[-0.36, 0, 0.42]} material={materials.redTop} castShadow>
              <capsuleGeometry args={[0.047, 0.16, 6, 8]} />
            </mesh>
            {/* Seamless elbow joint */}
            <mesh position={[-0.088, -0.155, 0.08]} material={materials.redTop}>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
            <mesh position={[-0.135, -0.14, 0.155]} rotation={[-1.08, -0.44, 0.56]} material={materials.redTop} castShadow>
              <capsuleGeometry args={[0.043, 0.16, 6, 8]} />
            </mesh>
            {/* Hand connected flush to sleeve cuff */}
            <mesh position={[-0.182, -0.122, 0.228]} material={materials.skin} castShadow>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
          </group>

          {/* Head & Shoulder-Length Dark Hair */}
          <group ref={headRef} position={[0, 0.44, 0.005]}>
            {/* Slender neck */}
            <mesh position={[0, 0.045, 0]} material={materials.skin}>
              <cylinderGeometry args={[0.054, 0.066, 0.1, 8]} />
            </mesh>

            {/* Soft rounded face */}
            <mesh position={[0, 0.195, 0.005]} scale={[0.93, 1.0, 0.95]} material={materials.skin} castShadow>
              <sphereGeometry args={[0.18, 14, 12]} />
            </mesh>

            {/* Subtle delicate nose */}
            <mesh position={[0, 0.175, 0.172]} scale={[0.75, 0.85, 0.8]} material={materials.skin}>
              <sphereGeometry args={[0.018, 6, 6]} />
            </mesh>

            {/* Eyes with tiny soft eyelash wings */}
            <group ref={leftEyeRef} position={[0.062, 0.198, 0.156]}>
              <mesh material={materials.eye}>
                <sphereGeometry args={[0.019, 8, 8]} />
              </mesh>
              <mesh position={[0.018, 0.009, -0.004]} rotation={[0, 0.25, 0.35]} material={materials.eye}>
                <boxGeometry args={[0.022, 0.007, 0.007]} />
              </mesh>
            </group>
            <group ref={rightEyeRef} position={[-0.062, 0.198, 0.156]}>
              <mesh material={materials.eye}>
                <sphereGeometry args={[0.019, 8, 8]} />
              </mesh>
              <mesh position={[-0.018, 0.009, -0.004]} rotation={[0, -0.25, -0.35]} material={materials.eye}>
                <boxGeometry args={[0.022, 0.007, 0.007]} />
              </mesh>
            </group>

            {/* Soft arched eyebrows */}
            <mesh position={[0.062, 0.238, 0.15]} rotation={[0, 0.18, -0.08]} material={materials.hair}>
              <boxGeometry args={[0.048, 0.008, 0.008]} />
            </mesh>
            <mesh position={[-0.062, 0.238, 0.15]} rotation={[0, -0.18, 0.08]} material={materials.hair}>
              <boxGeometry args={[0.048, 0.008, 0.008]} />
            </mesh>

            {/* Subtle warm blush cheeks */}
            <mesh position={[0.098, 0.156, 0.14]} rotation={[0, 0.45, 0]} scale={[1.35, 0.78, 1]} material={materials.blush}>
              <circleGeometry args={[0.022, 10]} />
            </mesh>
            <mesh position={[-0.098, 0.156, 0.14]} rotation={[0, -0.45, 0]} scale={[1.35, 0.78, 1]} material={materials.blush}>
              <circleGeometry args={[0.022, 10]} />
            </mesh>

            {/* Subtle warm closed smile */}
            <mesh position={[0, 0.132, 0.163]} rotation={[0.12, 0, Math.PI]} material={materials.redTrim}>
              <torusGeometry args={[0.024, 0.005, 6, 12, Math.PI]} />
            </mesh>

            {/* === Shoulder-Length Dark Hair === */}
            {/* Full smooth rounded crown */}
            <mesh position={[0, 0.245, -0.02]} scale={[1.06, 1.02, 1.08]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.186, 14, 12]} />
            </mesh>

            {/* Soft side-swept curtain bangs framing forehead */}
            <mesh position={[-0.072, 0.295, 0.115]} rotation={[0.38, -0.35, 0.48]} scale={[1.25, 0.58, 0.65]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.092, 10, 8]} />
            </mesh>
            <mesh position={[0.088, 0.298, 0.105]} rotation={[0.32, 0.42, -0.52]} scale={[1.08, 0.56, 0.65]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.082, 10, 8]} />
            </mesh>

            {/* Left & right cheek-framing shoulder-length hair curtains */}
            <mesh position={[-0.158, 0.115, 0.025]} rotation={[0.08, 0.1, 0.12]} scale={[0.72, 1.48, 0.92]} material={materials.hair} castShadow>
              <capsuleGeometry args={[0.072, 0.12, 6, 10]} />
            </mesh>
            <mesh position={[0.158, 0.115, 0.025]} rotation={[0.08, -0.1, -0.12]} scale={[0.72, 1.48, 0.92]} material={materials.hair} castShadow>
              <capsuleGeometry args={[0.072, 0.12, 6, 10]} />
            </mesh>

            {/* Layered shoulder-length back hair mass resting around collarbone/shoulders */}
            <group ref={hairBackRef} position={[0, 0.2, -0.07]}>
              {/* Center back lobe */}
              <mesh position={[0, -0.125, -0.08]} rotation={[0.14, 0, 0]} scale={[1.28, 1.25, 0.72]} material={materials.hair} castShadow>
                <capsuleGeometry args={[0.095, 0.14, 6, 10]} />
              </mesh>
              {/* Left-back tapered lobe */}
              <mesh position={[0.118, -0.115, -0.045]} rotation={[0.08, 0.25, -0.16]} scale={[0.88, 1.22, 0.78]} material={materials.hair} castShadow>
                <capsuleGeometry args={[0.082, 0.13, 6, 10]} />
              </mesh>
              {/* Right-back tapered lobe */}
              <mesh position={[-0.118, -0.115, -0.045]} rotation={[0.08, -0.25, 0.16]} scale={[0.88, 1.22, 0.78]} material={materials.hair} castShadow>
                <capsuleGeometry args={[0.082, 0.13, 6, 10]} />
              </mesh>
              {/* Gentle soft inward-curled shoulder hem */}
              <mesh position={[0, -0.225, -0.055]} scale={[1.38, 0.42, 0.68]} material={materials.hair} castShadow>
                <sphereGeometry args={[0.145, 10, 8]} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    );
  }
);
