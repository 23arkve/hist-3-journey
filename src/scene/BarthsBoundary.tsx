import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BOUNDARY_FRAME } from './journeySpline';

interface BarthsBoundaryProps {
  simTimeRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

interface ContactParticle {
  angle: number;
  radius: number;
  speed: number;
  phase: number;
  direction: 1 | -1;
}

/**
 * Purely geometric translucent rings arching over the railway where the essay
 * discusses Fredrik Barth's boundary maintenance (no fabricated symbols).
 */
export function BarthsBoundary({ simTimeRef, reducedMotion }: BarthsBoundaryProps) {
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const particleRefs = useRef<(THREE.Mesh | null)[]>([]);

  const { position, quaternion } = useMemo(() => {
    const flatFwd = new THREE.Vector3(
      BOUNDARY_FRAME.tangent.x,
      0,
      BOUNDARY_FRAME.tangent.z
    ).normalize();
    const flatRight = new THREE.Vector3()
      .crossVectors(flatFwd, new THREE.Vector3(0, 1, 0))
      .normalize();
    const mat = new THREE.Matrix4().makeBasis(
      flatRight,
      new THREE.Vector3(0, 1, 0),
      flatFwd.clone().negate()
    );
    return {
      position: new THREE.Vector3(
        BOUNDARY_FRAME.position.x,
        BOUNDARY_FRAME.position.y + 3.0,
        BOUNDARY_FRAME.position.z
      ),
      quaternion: new THREE.Quaternion().setFromRotationMatrix(mat),
    };
  }, []);

  const particles = useMemo<ContactParticle[]>(() => {
    return Array.from({ length: 24 }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radius: 2.2 + (((i * 37) % 100) / 100) * 4.4,
      speed: 0.34 + (((i * 19) % 100) / 100) * 0.4,
      phase: (((i * 53) % 100) / 100) * Math.PI * 2,
      direction: i % 2 === 0 ? 1 : -1,
    }));
  }, []);

  const pBase = useMemo(() => new THREE.Color('#8cd3c1'), []);
  const pCross = useMemo(() => new THREE.Color('#ffe09e'), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const t = simTimeRef.current;

    if (outerRingRef.current && !reducedMotion) {
      outerRingRef.current.rotation.z = t * 0.14;
      const breathe = 1 + Math.sin(t * 1.05) * 0.022;
      outerRingRef.current.scale.setScalar(breathe);
    }

    if (innerRingRef.current && !reducedMotion) {
      innerRingRef.current.rotation.z = -t * 0.2;
      innerRingRef.current.rotation.x = Math.sin(t * 0.45) * 0.1;
    }

    for (let i = 0; i < particles.length; i++) {
      const mesh = particleRefs.current[i];
      if (!mesh) continue;
      const p = particles[i];
      const cycle =
        (((reducedMotion ? 0.5 : t * p.speed + p.phase) % (Math.PI * 2)) / (Math.PI * 2));
      const z = (cycle * 2 - 1) * 7.8 * p.direction;
      const swirl = p.angle + (reducedMotion ? 0 : t * 0.16);
      mesh.position.set(Math.cos(swirl) * p.radius, Math.sin(swirl) * p.radius * 0.72, z);

      const crossing = Math.exp(-(z * z) / 2.2);
      mesh.scale.setScalar(0.13 + crossing * 0.14);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      tmpColor.copy(pBase).lerp(pCross, crossing);
      mat.color.copy(tmpColor);
    }
  });

  return (
    <group position={position} quaternion={quaternion}>
      <mesh ref={outerRingRef}>
        <torusGeometry args={[6.5, 0.08, 14, 68]} />
        <meshStandardMaterial
          color="#efd08d"
          emissive="#efd08d"
          emissiveIntensity={0.75}
          transparent
          opacity={0.76}
          roughness={0.28}
        />
      </mesh>
      <mesh ref={innerRingRef}>
        <torusGeometry args={[6.0, 0.038, 12, 60]} />
        <meshStandardMaterial
          color="#8cd3c1"
          emissive="#8cd3c1"
          emissiveIntensity={0.55}
          transparent
          opacity={0.5}
        />
      </mesh>
      <mesh>
        <ringGeometry args={[5.5, 6.55, 60]} />
        <meshBasicMaterial
          color="#e8d29c"
          transparent
          opacity={0.06}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {particles.map((_, idx) => (
        <mesh
          key={`bp-${idx}`}
          ref={(el) => {
            particleRefs.current[idx] = el;
          }}
        >
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color="#8cd3c1" transparent opacity={0.82} />
        </mesh>
      ))}
    </group>
  );
}
