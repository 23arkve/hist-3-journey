import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FriendSpec, SESSION_ROAD_FRIENDS } from '../data/sessionRoadData';
import {
  FRIENDS_U,
  sampleTrackFrame,
  smoothstep,
  TRACK_TOTAL_LENGTH,
  TrackFrame,
} from './journeySpline';

export interface SessionRoadFriendsHandle {
  step: (dt: number, simTime: number, coachU: number, reducedMotion: boolean) => void;
}

interface PlacedFriend {
  spec: FriendSpec;
  position: THREE.Vector3;
  baseYaw: number;
}

function FriendCharacter({
  spec,
  position,
  baseYaw,
  rootRef,
  rightArmRef,
  headRef,
}: {
  spec: FriendSpec;
  position: THREE.Vector3;
  baseYaw: number;
  rootRef: (el: THREE.Group | null) => void;
  rightArmRef: (el: THREE.Group | null) => void;
  headRef: (el: THREE.Group | null) => void;
}) {
  const mats = useMemo(
    () => ({
      top: new THREE.MeshStandardMaterial({
        color: spec.topColor,
        roughness: 0.84,
        flatShading: true,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: spec.jacketAccentColor ?? '#ece6dc',
        roughness: 0.86,
        flatShading: true,
      }),
      pants: new THREE.MeshStandardMaterial({
        color: spec.pantsColor,
        roughness: 0.9,
        flatShading: true,
      }),
      shoes: new THREE.MeshStandardMaterial({
        color: spec.shoeColor,
        roughness: 0.84,
        flatShading: true,
      }),
      skin: new THREE.MeshStandardMaterial({
        color: spec.skinColor,
        roughness: 0.78,
      }),
      hair: new THREE.MeshStandardMaterial({
        color: spec.hairColor,
        roughness: 0.84,
        flatShading: true,
      }),
      beanie: new THREE.MeshStandardMaterial({
        color: spec.beanieColor ?? '#efe5d1',
        roughness: 0.92,
        flatShading: true,
      }),
      item: new THREE.MeshStandardMaterial({
        color: spec.itemColor,
        roughness: 0.58,
        metalness: spec.itemType === 'camera' ? 0.35 : 0.05,
        flatShading: true,
      }),
      dark: new THREE.MeshStandardMaterial({
        color: '#201b1a',
        roughness: 0.5,
      }),
      silver: new THREE.MeshStandardMaterial({
        color: '#c9d2d8',
        roughness: 0.32,
        metalness: 0.72,
      }),
      cupClear: new THREE.MeshStandardMaterial({
        color: '#eef4f7',
        transparent: true,
        opacity: 0.58,
        roughness: 0.2,
      }),
      straw: new THREE.MeshStandardMaterial({
        color: '#468a5d',
        roughness: 0.6,
      }),
    }),
    [spec]
  );

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const s = spec.heightScale;

  return (
    <group
      ref={rootRef}
      position={[position.x, position.y, position.z]}
      rotation={[0, baseYaw, 0]}
      scale={[s, s, s]}
    >
      {/* Standing legs & shoes */}
      {[-0.095, 0.095].map((x) => (
        <group key={`leg-${x}`} position={[x, 0, 0]}>
          <mesh position={[0, 0.38, 0]} material={mats.pants} castShadow>
            <capsuleGeometry args={[0.062, 0.56, 6, 8]} />
          </mesh>
          <mesh position={[0, 0.055, 0.04]} scale={[0.92, 0.62, 1.4]} material={mats.shoes} castShadow>
            <sphereGeometry args={[0.072, 8, 8]} />
          </mesh>
        </group>
      ))}

      {/* Cozy jacket / hoodie / cardigan torso */}
      <mesh position={[0, 0.94, 0]} material={mats.top} castShadow>
        <cylinderGeometry args={[0.175, 0.195, 0.52, 10]} />
      </mesh>
      {/* Open jacket front shirt layer */}
      <mesh position={[0, 0.95, 0.125]} material={mats.accent}>
        <boxGeometry args={[0.12, 0.44, 0.08]} />
      </mesh>
      {/* Shoulders */}
      <mesh position={[0, 1.18, 0]} scale={[1.38, 0.55, 0.85]} material={mats.top} castShadow>
        <sphereGeometry args={[0.155, 10, 8]} />
      </mesh>

      {/* Left arm (+X) carrying signature item */}
      <group position={[0.21, 1.14, 0]}>
        {spec.itemType === 'iced-coffee' ? (
          <>
            <mesh position={[0.02, -0.14, 0.04]} rotation={[-0.28, 0, -0.14]} material={mats.top} castShadow>
              <capsuleGeometry args={[0.048, 0.2, 6, 8]} />
            </mesh>
            <mesh position={[0.03, -0.22, 0.19]} rotation={[-1.28, 0, -0.08]} material={mats.top} castShadow>
              <capsuleGeometry args={[0.044, 0.18, 6, 8]} />
            </mesh>
            <mesh position={[0.03, -0.21, 0.31]} material={mats.skin}>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
            {/* Iced coffee cup with dome lid & straw */}
            <group position={[0.03, -0.13, 0.33]}>
              <mesh material={mats.item} castShadow>
                <cylinderGeometry args={[0.056, 0.042, 0.16, 10]} />
              </mesh>
              <mesh position={[0, 0.01, 0]} material={mats.cupClear}>
                <cylinderGeometry args={[0.06, 0.046, 0.17, 10]} />
              </mesh>
              <mesh position={[0, 0.095, 0]} material={mats.accent}>
                <sphereGeometry args={[0.058, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
              </mesh>
              <mesh position={[0.012, 0.155, 0]} rotation={[0, 0, -0.12]} material={mats.straw}>
                <cylinderGeometry args={[0.008, 0.008, 0.14, 6]} />
              </mesh>
            </group>
          </>
        ) : spec.itemType === 'yellow-umbrella' ? (
          <>
            <mesh position={[0.04, -0.12, 0.06]} rotation={[-0.45, 0, -0.22]} material={mats.top} castShadow>
              <capsuleGeometry args={[0.046, 0.2, 6, 8]} />
            </mesh>
            <mesh position={[0.07, -0.15, 0.2]} rotation={[-1.4, 0, -0.1]} material={mats.top} castShadow>
              <capsuleGeometry args={[0.042, 0.18, 6, 8]} />
            </mesh>
            <mesh position={[0.08, -0.14, 0.3]} material={mats.skin}>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
            {/* Bright yellow umbrella tilted casually outward over her left shoulder so both faces stay clear */}
            <group position={[0.08, -0.14, 0.28]} rotation={[-0.24, -0.08, 0.24]}>
              <mesh position={[0, 0.44, 0]} material={mats.dark}>
                <cylinderGeometry args={[0.012, 0.012, 0.96, 6]} />
              </mesh>
              <mesh position={[0, 0.9, 0]} material={mats.item} castShadow>
                <coneGeometry args={[0.58, 0.24, 8]} />
              </mesh>
            </group>
          </>
        ) : (
          <>
            <mesh position={[0.03, -0.18, 0.02]} rotation={[0, 0, -0.12]} material={mats.top} castShadow>
              <capsuleGeometry args={[0.048, 0.36, 6, 8]} />
            </mesh>
            <mesh position={[0.06, -0.4, 0.03]} material={mats.skin}>
              <sphereGeometry args={[0.046, 8, 8]} />
            </mesh>
            {/* Canvas tote bag hanging cleanly from left shoulder */}
            {spec.itemType === 'tote-bag' && (
              <group position={[0.1, -0.34, 0.02]}>
                <mesh material={mats.item} castShadow>
                  <boxGeometry args={[0.11, 0.34, 0.28]} />
                </mesh>
                <mesh position={[-0.03, 0.24, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.item}>
                  <torusGeometry args={[0.11, 0.014, 6, 12, Math.PI]} />
                </mesh>
              </group>
            )}
          </>
        )}
      </group>

      {/* Camera hanging on crossbody strap (Friend 1 signature item) */}
      {spec.itemType === 'camera' && (
        <group position={[0.02, 0.9, 0.195]}>
          <mesh material={mats.item} castShadow>
            <boxGeometry args={[0.17, 0.115, 0.085]} />
          </mesh>
          <mesh position={[0.01, -0.005, 0.055]} rotation={[Math.PI / 2, 0, 0]} material={mats.silver}>
            <cylinderGeometry args={[0.042, 0.046, 0.06, 10]} />
          </mesh>
          <mesh position={[-0.045, 0.072, 0]} material={mats.dark}>
            <boxGeometry args={[0.045, 0.028, 0.05]} />
          </mesh>
          {/* Strap */}
          <mesh position={[0, 0.17, -0.02]} rotation={[0.35, 0, 0.42]} material={mats.dark}>
            <boxGeometry args={[0.022, 0.36, 0.012]} />
          </mesh>
        </group>
      )}

      {/* Right arm (-X) animated to raise and wave warmly at the passing train */}
      <group ref={rightArmRef} position={[-0.21, 1.15, 0.02]}>
        <mesh position={[-0.04, -0.16, 0.02]} rotation={[-0.1, 0, 0.16]} material={mats.top} castShadow>
          <capsuleGeometry args={[0.048, 0.34, 6, 8]} />
        </mesh>
        <mesh position={[-0.08, -0.37, 0.04]} material={mats.skin} castShadow>
          <sphereGeometry args={[0.05, 8, 8]} />
        </mesh>
      </group>

      {/* Head & distinct hairstyle */}
      <group ref={headRef} position={[0, 1.24, 0.01]}>
        <mesh position={[0, 0.04, 0]} material={mats.skin}>
          <cylinderGeometry args={[0.056, 0.066, 0.1, 8]} />
        </mesh>
        <mesh position={[0, 0.19, 0.01]} scale={[0.94, 1.0, 0.94]} material={mats.skin} castShadow>
          <sphereGeometry args={[0.175, 12, 10]} />
        </mesh>

        {/* Eyes & warm smile */}
        <mesh position={[0.058, 0.195, 0.154]} material={mats.dark}>
          <sphereGeometry args={[0.018, 6, 6]} />
        </mesh>
        <mesh position={[-0.058, 0.195, 0.154]} material={mats.dark}>
          <sphereGeometry args={[0.018, 6, 6]} />
        </mesh>
        <mesh position={[0, 0.132, 0.16]} rotation={[0.12, 0, Math.PI]} material={mats.dark}>
          <torusGeometry args={[0.026, 0.005, 6, 10, Math.PI]} />
        </mesh>

        {/* Hair styles */}
        {spec.hairStyle === 'wavy-bob' && (
          <>
            <mesh position={[0, 0.24, -0.02]} scale={[1.08, 1.02, 1.08]} material={mats.hair} castShadow>
              <sphereGeometry args={[0.184, 12, 10]} />
            </mesh>
            <mesh position={[-0.15, 0.11, -0.01]} rotation={[0, 0, 0.16]} scale={[0.75, 1.15, 0.9]} material={mats.hair} castShadow>
              <capsuleGeometry args={[0.075, 0.1, 6, 8]} />
            </mesh>
            <mesh position={[0.15, 0.11, -0.01]} rotation={[0, 0, -0.16]} scale={[0.75, 1.15, 0.9]} material={mats.hair} castShadow>
              <capsuleGeometry args={[0.075, 0.1, 6, 8]} />
            </mesh>
            <mesh position={[0, 0.09, -0.12]} scale={[1.25, 0.95, 0.72]} material={mats.hair} castShadow>
              <sphereGeometry args={[0.145, 10, 8]} />
            </mesh>
          </>
        )}

        {spec.hairStyle === 'high-bun' && (
          <>
            <mesh position={[0, 0.24, -0.02]} scale={[1.04, 0.98, 1.04]} material={mats.hair} castShadow>
              <sphereGeometry args={[0.18, 12, 10]} />
            </mesh>
            <mesh position={[0, 0.42, -0.05]} material={mats.hair} castShadow>
              <sphereGeometry args={[0.105, 10, 8]} />
            </mesh>
            <mesh position={[0, 0.36, -0.05]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent}>
              <torusGeometry args={[0.088, 0.018, 6, 12]} />
            </mesh>
          </>
        )}

        {spec.hairStyle === 'short-glasses' && (
          <>
            <mesh position={[0, 0.26, -0.01]} scale={[1.06, 0.85, 1.05]} material={mats.hair} castShadow>
              <sphereGeometry args={[0.182, 12, 10]} />
            </mesh>
            {/* Neat round dark-rimmed glasses */}
            <mesh position={[0.06, 0.195, 0.166]} material={mats.dark}>
              <torusGeometry args={[0.04, 0.007, 6, 12]} />
            </mesh>
            <mesh position={[-0.06, 0.195, 0.166]} material={mats.dark}>
              <torusGeometry args={[0.04, 0.007, 6, 12]} />
            </mesh>
            <mesh position={[0, 0.198, 0.166]} material={mats.dark}>
              <boxGeometry args={[0.042, 0.008, 0.008]} />
            </mesh>
          </>
        )}

        {spec.hairStyle === 'long-beanie' && (
          <>
            {/* Cream knit beanie */}
            <mesh position={[0, 0.275, -0.01]} scale={[1.08, 0.95, 1.08]} material={mats.beanie} castShadow>
              <sphereGeometry args={[0.182, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            </mesh>
            <mesh position={[0, 0.26, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={mats.beanie}>
              <torusGeometry args={[0.18, 0.032, 6, 16]} />
            </mesh>
            <mesh position={[0, 0.44, -0.02]} material={mats.beanie}>
              <sphereGeometry args={[0.052, 8, 8]} />
            </mesh>
            {/* Long flowing hair below beanie */}
            <mesh position={[-0.145, 0.04, -0.02]} scale={[0.7, 1.55, 0.82]} material={mats.hair} castShadow>
              <capsuleGeometry args={[0.072, 0.14, 6, 8]} />
            </mesh>
            <mesh position={[0.145, 0.04, -0.02]} scale={[0.7, 1.55, 0.82]} material={mats.hair} castShadow>
              <capsuleGeometry args={[0.072, 0.14, 6, 8]} />
            </mesh>
            <mesh position={[0, 0.02, -0.12]} scale={[1.25, 1.45, 0.68]} material={mats.hair} castShadow>
              <capsuleGeometry args={[0.095, 0.16, 6, 8]} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
}

/**
 * Unobstructed warm café sidewalk pocket along Session Road where the author's four distinct
 * friends gather and wave warmly as the train slows past FRIENDS_U.
 */
export const SessionRoadFriends = forwardRef<SessionRoadFriendsHandle>(
  function SessionRoadFriends(_, ref) {
    const friendRootRefs = useRef<(THREE.Group | null)[]>([]);
    const friendArmRefs = useRef<(THREE.Group | null)[]>([]);
    const friendHeadRefs = useRef<(THREE.Group | null)[]>([]);
    const waveBlendRef = useRef(0);

    const { placedFriends, cafeAnchor } = useMemo(() => {
      const frame: TrackFrame = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        bank: 0,
      };

      const placed: PlacedFriend[] = SESSION_ROAD_FRIENDS.map((spec) => {
        const u = THREE.MathUtils.clamp(
          FRIENDS_U + spec.offsetAlong / TRACK_TOTAL_LENGTH,
          0.05,
          0.95
        );
        sampleTrackFrame(u, frame);
        const pos = new THREE.Vector3(
          frame.position.x + frame.right.x * spec.offsetRight,
          frame.position.y + 0.16,
          frame.position.z + frame.right.z * spec.offsetRight
        );
        // Face cleanly toward the passing tramway (-frame.right)
        const faceYaw = Math.atan2(-frame.right.x, -frame.right.z) + spec.baseYaw;
        return { spec, position: pos, baseYaw: faceYaw };
      });

      // Café bistro pocket anchor centered at FRIENDS_U
      sampleTrackFrame(FRIENDS_U, frame);
      const flatFwd = new THREE.Vector3(frame.tangent.x, 0, frame.tangent.z).normalize();
      const flatRight = new THREE.Vector3()
        .crossVectors(flatFwd, new THREE.Vector3(0, 1, 0))
        .normalize();
      const mat = new THREE.Matrix4().makeBasis(
        flatRight,
        new THREE.Vector3(0, 1, 0),
        flatFwd.clone().negate()
      );
      const anchor = {
        position: new THREE.Vector3(
          frame.position.x,
          frame.position.y + 0.16,
          frame.position.z
        ),
        quaternion: new THREE.Quaternion().setFromRotationMatrix(mat),
      };

      return { placedFriends: placed, cafeAnchor: anchor };
    }, []);

    const propMats = useMemo(
      () => ({
        wood: new THREE.MeshStandardMaterial({
          color: '#7d5638',
          roughness: 0.86,
          flatShading: true,
        }),
        iron: new THREE.MeshStandardMaterial({
          color: '#2e3338',
          roughness: 0.72,
          metalness: 0.35,
        }),
        planter: new THREE.MeshStandardMaterial({
          color: '#767a7e',
          roughness: 0.94,
          flatShading: true,
        }),
        foliage: new THREE.MeshStandardMaterial({
          color: '#426e4e',
          roughness: 0.88,
          flatShading: true,
        }),
        cup: new THREE.MeshStandardMaterial({
          color: '#f5efe4',
          roughness: 0.45,
        }),
        bulb: new THREE.MeshStandardMaterial({
          color: '#fff1c8',
          emissive: '#ffcf76',
          emissiveIntensity: 1.35,
          roughness: 0.2,
        }),
      }),
      []
    );

    useEffect(() => {
      return () => {
        Object.values(propMats).forEach((m) => m.dispose());
      };
    }, [propMats]);

    useImperativeHandle(
      ref,
      () => ({
        step(dt, simTime, coachU, reducedMotion) {
          const distU = Math.abs(coachU - FRIENDS_U);
          const targetWave = smoothstep(0.068, 0.022, distU);
          waveBlendRef.current = THREE.MathUtils.damp(
            waveBlendRef.current,
            targetWave,
            reducedMotion ? 16 : 4.5,
            dt
          );
          const w = waveBlendRef.current;

          // Signed train position relative to friends so their heads gently track the approaching/passing coach
          const trackLook = THREE.MathUtils.clamp((coachU - FRIENDS_U) * 8.5, -0.45, 0.45);

          for (let i = 0; i < placedFriends.length; i++) {
            const p = placedFriends[i];
            const arm = friendArmRefs.current[i];
            const head = friendHeadRefs.current[i];
            const root = friendRootRefs.current[i];

            if (arm) {
              if (reducedMotion) {
                // Calm steady raised-hand greeting with zero oscillation
                arm.rotation.z = THREE.MathUtils.lerp(0.06, -2.35, w);
                arm.rotation.x = THREE.MathUtils.lerp(0, -0.18, w);
              } else {
                const waveOsc = Math.sin(simTime * p.spec.waveSpeed + p.spec.wavePhase) * 0.34;
                const idleSway = Math.sin(simTime * 1.4 + p.spec.wavePhase) * 0.04;
                arm.rotation.z = THREE.MathUtils.lerp(idleSway, -2.42 + waveOsc, w);
                arm.rotation.x = THREE.MathUtils.lerp(0, -0.22, w);
              }
            }

            if (head) {
              const idleNod = reducedMotion
                ? 0
                : Math.sin(simTime * 1.2 + p.spec.wavePhase) * 0.05;
              const targetHeadY = trackLook * w + idleNod * (1 - w * 0.6);
              head.rotation.y = THREE.MathUtils.damp(head.rotation.y, targetHeadY, 4.5, dt);
              head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.08 * w, 4.5, dt);
            }

            if (root) {
              // Tiny cheerful settle when waving (subtle so essay reading stays calm)
              const bounce = reducedMotion
                ? 0
                : Math.abs(Math.sin(simTime * (p.spec.waveSpeed * 0.5) + p.spec.wavePhase)) *
                  0.032 *
                  w;
              root.position.y = p.position.y + bounce;
            }
          }
        },
      }),
      [placedFriends]
    );

    return (
      <group>
        {/* Four distinct friends waving from the clear café sidewalk spot */}
        {placedFriends.map((pf, idx) => (
          <FriendCharacter
            key={pf.spec.id}
            spec={pf.spec}
            position={pf.position}
            baseYaw={pf.baseYaw}
            rootRef={(el) => {
              friendRootRefs.current[idx] = el;
            }}
            rightArmRef={(el) => {
              friendArmRefs.current[idx] = el;
            }}
            headRef={(el) => {
              friendHeadRefs.current[idx] = el;
            }}
          />
        ))}

        {/* Warm cozy café terrace behind the friends (keeping the sidewalk front completely clear) */}
        <group position={cafeAnchor.position} quaternion={cafeAnchor.quaternion}>
          {/* Two small round wooden bistro tables & warm coffee mugs behind them */}
          {[-2.35, 2.35].map((zOff) => (
            <group key={`bistro-${zOff}`} position={[9.65, 0, zOff]}>
              <mesh position={[0, 0.36, 0]} material={propMats.iron} castShadow>
                <cylinderGeometry args={[0.045, 0.16, 0.72, 8]} />
              </mesh>
              <mesh position={[0, 0.74, 0]} material={propMats.wood} castShadow receiveShadow>
                <cylinderGeometry args={[0.42, 0.42, 0.06, 10]} />
              </mesh>
              <mesh position={[-0.1, 0.82, 0.06]} material={propMats.cup}>
                <cylinderGeometry args={[0.045, 0.038, 0.1, 8]} />
              </mesh>
              <mesh position={[0.14, 0.82, -0.08]} material={propMats.cup}>
                <cylinderGeometry args={[0.045, 0.038, 0.1, 8]} />
              </mesh>
              {/* Small low café stools */}
              {[-0.58, 0.58].map((sz) => (
                <group key={`stool-${sz}`} position={[0.15, 0, sz]}>
                  <mesh position={[0, 0.24, 0]} material={propMats.iron}>
                    <cylinderGeometry args={[0.035, 0.12, 0.48, 6]} />
                  </mesh>
                  <mesh position={[0, 0.5, 0]} material={propMats.wood} castShadow>
                    <cylinderGeometry args={[0.19, 0.19, 0.05, 8]} />
                  </mesh>
                </group>
              ))}
            </group>
          ))}

          {/* Low flanking planter boxes framing the warm café spot cleanly */}
          {[-4.35, 4.35].map((zOff) => (
            <group key={`flank-${zOff}`} position={[9.3, 0, zOff]}>
              <mesh position={[0, 0.28, 0]} material={propMats.planter} castShadow receiveShadow>
                <boxGeometry args={[0.72, 0.56, 0.95]} />
              </mesh>
              <mesh position={[0, 0.78, 0]} scale={[1.05, 0.88, 1.15]} material={propMats.foliage} castShadow>
                <dodecahedronGeometry args={[0.46, 0]} />
              </mesh>
            </group>
          ))}

          {/* Warm string of café fairy bulbs glowing gently overhead along the recessed café porch */}
          {[-3.4, -2.0, -0.6, 0.8, 2.2, 3.6].map((zOff, idx) => (
            <mesh
              key={`bulb-${idx}`}
              position={[10.35, 3.15 - Math.abs(idx - 2.5) * 0.05, zOff]}
              material={propMats.bulb}
            >
              <sphereGeometry args={[0.075, 8, 6]} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }
);
