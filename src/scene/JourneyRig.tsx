import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraView, getPlaceForProgress, PlaceInfo } from '../data/journeyData';
import {
  AtmosphereState,
  FRIENDS_U,
  getTerrainHeight,
  progressToU,
  RIDE_LENGTH,
  sampleAtmosphere,
  smoothstep,
  TrackFrame,
} from './journeySpline';
import { INSIDE_CAM_LOCAL, INSIDE_LOOK_LOCAL, TrainHandle } from './Train';
import type { SkyDomeHandle } from './SkyDome';
import type { SessionRoadFriendsHandle } from './SessionRoadFriends';

export interface HeldKeys {
  forward: boolean;
  backward: boolean;
}

export interface LookOffset {
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  isDragging: boolean;
}

export interface JourneyRigProps {
  progressRef: React.MutableRefObject<number>;
  targetProgressRef: React.MutableRefObject<number>;
  scrollDrivenRef: React.MutableRefObject<boolean>;
  ignoreEssayScrollUntilRef: React.MutableRefObject<number>;
  simTimeRef: React.MutableRefObject<number>;
  heldKeysRef: React.MutableRefObject<HeldKeys>;
  lookOffsetRef: React.MutableRefObject<LookOffset>;
  trainRef: React.RefObject<TrainHandle | null>;
  skyRef: React.RefObject<SkyDomeHandle | null>;
  friendsRef: React.RefObject<SessionRoadFriendsHandle | null>;
  essayScrollElRef: React.RefObject<HTMLDivElement | null>;
  essayProgressBarRef: React.RefObject<HTMLDivElement | null>;
  cameraView: CameraView;
  autoRide: boolean;
  panelOpen: boolean;
  reducedMotion: boolean;
  onStopAutoRide: () => void;
  onAtEndChange: (atEnd: boolean) => void;
  onPlaceChange: (place: PlaceInfo) => void;
}

const MAX_MANUAL_SPEED = 0.045; // ~11.6 m/s
const AUTO_CRUISE_SPEED = 0.015; // calm reading pace
const SCROLL_TRACK_MAX_SPEED = 0.58; // responsive yet silky catch-up when scrolling the essay
const SHADOW_FRUSTUM_HALF = 32;
const SHADOW_MAP_SIZE = 2048;
const SHADOW_TEXEL_SIZE = (SHADOW_FRUSTUM_HALF * 2) / SHADOW_MAP_SIZE;

/**
 * Single-authority jitter-free simulation & camera controller.
 * - Syncs smoothly with the scrollable essay panel in both directions with zero feedback loops.
 * - Updates train, girl, camera, sky dome, and texel-snapped soft shadows in strict order inside one useFrame.
 * - Steady across both 60 Hz and 120 Hz displays with zero per-frame React re-renders.
 */
export function JourneyRig({
  progressRef,
  targetProgressRef,
  scrollDrivenRef,
  ignoreEssayScrollUntilRef,
  simTimeRef,
  heldKeysRef,
  lookOffsetRef,
  trainRef,
  skyRef,
  friendsRef,
  essayScrollElRef,
  essayProgressBarRef,
  cameraView,
  autoRide,
  panelOpen,
  reducedMotion,
  onStopAutoRide,
  onAtEndChange,
  onPlaceChange,
}: JourneyRigProps) {
  const { camera, scene, size } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const ambLightRef = useRef<THREE.AmbientLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.FogExp2>(null);
  const lightTarget = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    scene.add(lightTarget);
    if (dirLightRef.current) {
      dirLightRef.current.target = lightTarget;
    }
    return () => {
      scene.remove(lightTarget);
    };
  }, [lightTarget, scene]);

  const velocityRef = useRef(0);
  const viewBlendRef = useRef(cameraView === 'inside' ? 1 : 0);
  const smoothedDtRef = useRef(1 / 60);
  const smoothForwardRef = useRef(new THREE.Vector3(0, 0, -1));
  const smoothCameraYBiasRef = useRef(0);
  const camInitRef = useRef(false);
  const lastAtEndRef = useRef(false);
  const lastPlaceIdRef = useRef<PlaceInfo['id']>('tarlac');
  const lastBarPctRef = useRef(-1);
  const lastOffsetKeyRef = useRef('');

  const _coachPos = useMemo(() => new THREE.Vector3(), []);
  const _coachQuat = useMemo(() => new THREE.Quaternion(), []);
  const _coachFrame = useMemo<TrackFrame>(
    () => ({
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      bank: 0,
    }),
    []
  );
  const _flatFwd = useMemo(() => new THREE.Vector3(), []);
  const _outPos = useMemo(() => new THREE.Vector3(), []);
  const _outLook = useMemo(() => new THREE.Vector3(), []);
  const _inPos = useMemo(() => new THREE.Vector3(), []);
  const _inLook = useMemo(() => new THREE.Vector3(), []);
  const _inDir = useMemo(() => new THREE.Vector3(), []);
  const _inYawQuat = useMemo(() => new THREE.Quaternion(), []);
  const _inPitchQuat = useMemo(() => new THREE.Quaternion(), []);
  const _upAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const _rightAxis = useMemo(() => new THREE.Vector3(), []);
  const _finalPos = useMemo(() => new THREE.Vector3(), []);
  const _finalLook = useMemo(() => new THREE.Vector3(), []);
  const _snapRight = useMemo(() => new THREE.Vector3(), []);
  const _snapUp = useMemo(() => new THREE.Vector3(), []);
  const _snapFwd = useMemo(() => new THREE.Vector3(), []);
  const _snapCenter = useMemo(() => new THREE.Vector3(), []);

  const atmosphere = useMemo<AtmosphereState>(
    () => ({
      skyZenith: new THREE.Color(),
      skyMid: new THREE.Color(),
      skyHorizon: new THREE.Color(),
      fogColor: new THREE.Color(),
      fogDensity: 0.0082,
      sunDir: new THREE.Vector3(0.62, 0.44, -0.65).normalize(),
      sunColor: new THREE.Color(),
      sunGlow: new THREE.Color(),
      sunIntensity: 2.0,
      ambientColor: new THREE.Color(),
      ambientIntensity: 0.62,
      hemiSky: new THREE.Color(),
      hemiGround: new THREE.Color(),
      meadowFactor: 0,
      baguioFactor: 0,
    }),
    []
  );

  const prevViewRef = useRef<CameraView>(cameraView);
  useEffect(() => {
    if (prevViewRef.current !== cameraView) {
      prevViewRef.current = cameraView;
      lookOffsetRef.current.targetYaw = 0;
      lookOffsetRef.current.targetPitch = 0;
    }
  }, [cameraView, lookOffsetRef]);

  useFrame((_, rawDelta) => {
    // 1. Lightly filtered clamped dt for 60 Hz & 120 Hz steadiness
    const clampedDt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    smoothedDtRef.current = THREE.MathUtils.lerp(smoothedDtRef.current, clampedDt, 0.25);
    const dt = smoothedDtRef.current;
    simTimeRef.current += dt;
    const simTime = simTimeRef.current;

    // 2. Smoothly blend camera view (outside <-> inside)
    const targetViewBlend = cameraView === 'inside' ? 1 : 0;
    viewBlendRef.current = THREE.MathUtils.damp(
      viewBlendRef.current,
      targetViewBlend,
      reducedMotion ? 28 : 9.5,
      dt
    );
    const vb = viewBlendRef.current;
    const smoothVb = vb * vb * (3 - 2 * vb);

    // 3. Drive train smoothly from essay scroll, W/S keys, or Auto-Ride
    const keys = heldKeysRef.current;
    let s = progressRef.current;
    const manualKey = keys.forward || keys.backward;

    if (manualKey) {
      scrollDrivenRef.current = false;
    }

    let desiredSpeed = 0;
    let accelLambda = 3.8;

    if (manualKey) {
      desiredSpeed = keys.forward ? MAX_MANUAL_SPEED : -MAX_MANUAL_SPEED;
      if (keys.forward && s > 0.94) {
        desiredSpeed *= Math.max(0, (1 - s) / 0.06);
      } else if (keys.backward && s < 0.04) {
        desiredSpeed *= Math.max(0, s / 0.04);
      }
      accelLambda = 3.4;
    } else if (autoRide) {
      scrollDrivenRef.current = false;
      if (s >= 0.999) {
        desiredSpeed = 0;
        onStopAutoRide();
      } else {
        // Gently slow down as the tram passes her waving friends along Session Road
        const nearFriends = smoothstep(0.056, 0.015, Math.abs(progressToU(s) - FRIENDS_U));
        const friendsSlow = 1 - nearFriends * 0.56;
        desiredSpeed = AUTO_CRUISE_SPEED * friendsSlow * Math.min(1, (1 - s) / 0.035);
        accelLambda = 2.6;
      }
    } else if (scrollDrivenRef.current) {
      // Track the essay panel's scroll position with smooth inertia (no teleporting or jerk)
      const diff = targetProgressRef.current - s;
      const absDiff = Math.abs(diff);
      if (absDiff < 0.00018 && Math.abs(velocityRef.current) < 0.0008) {
        s = targetProgressRef.current;
        velocityRef.current = 0;
        desiredSpeed = 0;
      } else {
        const gain = reducedMotion ? 18 : 6.8;
        desiredSpeed = THREE.MathUtils.clamp(
          diff * gain,
          -SCROLL_TRACK_MAX_SPEED,
          SCROLL_TRACK_MAX_SPEED
        );
        accelLambda = reducedMotion ? 24 : 10.5;
      }
    } else {
      desiredSpeed = 0;
      accelLambda = 3.4;
    }

    velocityRef.current = THREE.MathUtils.damp(
      velocityRef.current,
      desiredSpeed,
      accelLambda,
      dt
    );
    if (Math.abs(velocityRef.current) < 0.00001 && desiredSpeed === 0) {
      velocityRef.current = 0;
    }

    s = THREE.MathUtils.clamp(s + velocityRef.current * dt, 0, 1);
    if (s <= 0 || s >= 1) {
      velocityRef.current = 0;
    }
    progressRef.current = s;

    // When NOT driven by essay scroll (e.g. W/S or Auto-Ride), keep the essay scrollbar in sync
    if (!scrollDrivenRef.current && essayScrollElRef.current) {
      const el = essayScrollElRef.current;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll > 1) {
        const desiredTop = s * maxScroll;
        if (Math.abs(el.scrollTop - desiredTop) > 0.4) {
          ignoreEssayScrollUntilRef.current = performance.now() + 90;
          el.scrollTop = desiredTop;
        }
      }
      targetProgressRef.current = s;
    }

    // 4. Advance atmosphere, train, seated girl & Session Road friends FIRST in this exact frame
    sampleAtmosphere(s, atmosphere);
    const coachU = progressToU(s);
    const velocityMps = velocityRef.current * RIDE_LENGTH;
    const waveFactor = smoothstep(0.062, 0.02, Math.abs(coachU - FRIENDS_U));

    trainRef.current?.step(
      coachU,
      velocityMps,
      dt,
      simTime,
      reducedMotion,
      waveFactor,
      _coachPos,
      _coachQuat,
      _coachFrame
    );

    friendsRef.current?.step(dt, simTime, coachU, reducedMotion);

    // 5. Damp user look-around drag offsets
    const look = lookOffsetRef.current;
    const isMoving = Math.abs(velocityMps) > 0.65;
    if (!look.isDragging && cameraView === 'outside' && isMoving) {
      look.targetYaw = THREE.MathUtils.damp(look.targetYaw, 0, 0.85, dt);
      look.targetPitch = THREE.MathUtils.damp(look.targetPitch, 0, 0.85, dt);
    }
    const lookLambda = look.isDragging ? 18 : 7.5;
    look.yaw = THREE.MathUtils.damp(look.yaw, look.targetYaw, lookLambda, dt);
    look.pitch = THREE.MathUtils.damp(look.pitch, look.targetPitch, lookLambda, dt);

    // 6. Compute OUTSIDE camera rigidly synced to _coachPos (no double-damping)
    _flatFwd.set(_coachFrame.tangent.x, 0, _coachFrame.tangent.z).normalize();
    if (!camInitRef.current) {
      smoothForwardRef.current.copy(_flatFwd);
      camInitRef.current = true;
    } else {
      smoothForwardRef.current.lerp(_flatFwd, 1 - Math.exp(-3.2 * dt)).normalize();
    }

    const baseYaw = Math.atan2(smoothForwardRef.current.x, smoothForwardRef.current.z);
    const meadowMix = atmosphere.meadowFactor;
    const baguioMix = atmosphere.baguioFactor;
    // Tuck side angle cleanly inside the Session Road avenue so buildings never clip the outside camera
    const defaultSideAngle = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.46, 0.28, baguioMix),
      0.34,
      meadowMix
    );
    const outYaw = baseYaw + Math.PI + defaultSideAngle + look.yaw;
    const defaultOutPitch = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.24, 0.21, baguioMix),
      0.16,
      meadowMix
    );
    const outPitch = THREE.MathUtils.clamp(defaultOutPitch + look.pitch, -0.06, 0.58);
    const outDist = THREE.MathUtils.lerp(10.8, 10.0, baguioMix) + meadowMix * 1.1;

    const hDist = Math.cos(outPitch) * outDist;
    const vDist = Math.sin(outPitch) * outDist + 1.85;
    _outPos.set(
      _coachPos.x + Math.sin(outYaw) * hDist + smoothForwardRef.current.x * 1.8,
      _coachPos.y + vDist,
      _coachPos.z + Math.cos(outYaw) * hDist + smoothForwardRef.current.z * 1.8
    );

    const groundY = getTerrainHeight(_outPos.x, _outPos.z);
    const clearance = _outPos.y - (groundY + 1.45);
    const desiredBias = clearance < 2.2 ? Math.max(0, 2.2 - clearance) * 0.85 : 0;
    smoothCameraYBiasRef.current = THREE.MathUtils.damp(
      smoothCameraYBiasRef.current,
      desiredBias,
      8.0,
      dt
    );
    _outPos.y = Math.max(_outPos.y + smoothCameraYBiasRef.current, groundY + 1.15);

    _outLook.set(
      _coachPos.x + smoothForwardRef.current.x * (3.6 + meadowMix * 2.0),
      _coachPos.y + 1.9 + meadowMix * 0.9,
      _coachPos.z + smoothForwardRef.current.z * (3.6 + meadowMix * 2.0)
    );

    // 7. Compute INSIDE window-seat camera directly in the coach's updated quaternion frame
    _inPos.copy(INSIDE_CAM_LOCAL).applyQuaternion(_coachQuat).add(_coachPos);
    _inDir
      .copy(INSIDE_LOOK_LOCAL)
      .sub(INSIDE_CAM_LOCAL)
      .normalize()
      .applyQuaternion(_coachQuat);

    const inYaw = THREE.MathUtils.clamp(look.yaw, -1.55, 1.35);
    const inPitch = THREE.MathUtils.clamp(-look.pitch, -0.35, 0.58);
    _inYawQuat.setFromAxisAngle(_upAxis, inYaw);
    _inDir.applyQuaternion(_inYawQuat).normalize();
    _rightAxis.crossVectors(_inDir, _upAxis).normalize();
    _inPitchQuat.setFromAxisAngle(_rightAxis, inPitch);
    _inDir.applyQuaternion(_inPitchQuat).normalize();
    _inLook.copy(_inPos).addScaledVector(_inDir, 10);

    _finalPos.copy(_outPos).lerp(_inPos, smoothVb);
    // Keep camera height aligned cleanly with the open panoramic window during Outside <-> Window Seat transition (no roof clipping)
    const transitionArc = Math.sin(smoothVb * Math.PI);
    if (transitionArc > 0.001) {
      const windowLevelY = _coachPos.y + 1.98;
      _finalPos.y = THREE.MathUtils.lerp(_finalPos.y, windowLevelY, transitionArc * 0.85);
    }
    _finalLook.copy(_outLook).lerp(_inLook, smoothVb);
    camera.position.copy(_finalPos);
    camera.lookAt(_finalLook);
    camera.updateMatrixWorld();

    // Frame the train gracefully in the unobstructed viewport beside (or above) the essay panel
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = THREE.MathUtils.lerp(46, 56, smoothVb);
      const isDesktop = size.width > 860;
      const offsetX = panelOpen && isDesktop ? Math.round(Math.min(430, size.width * 0.34) * 0.44) : 0;
      const offsetY = panelOpen && !isDesktop ? Math.round(size.height * 0.16) : 0;
      const offsetKey = `${size.width}x${size.height}:${offsetX}:${offsetY}:${Math.round(targetFov * 10)}`;
      if (offsetKey !== lastOffsetKeyRef.current) {
        lastOffsetKeyRef.current = offsetKey;
        camera.fov = targetFov;
        if (offsetX !== 0 || offsetY !== 0) {
          camera.setViewOffset(size.width, size.height, offsetX, offsetY, size.width, size.height);
        } else {
          camera.clearViewOffset();
        }
        camera.updateProjectionMatrix();
      }
    }

    // 8. Sync gradient sky dome, fog, and texel-snapped directional soft shadows
    skyRef.current?.step(camera.position, atmosphere);

    if (fogRef.current) {
      fogRef.current.color.copy(atmosphere.fogColor);
      fogRef.current.density = atmosphere.fogDensity;
    }
    if (ambLightRef.current) {
      ambLightRef.current.color.copy(atmosphere.ambientColor);
      ambLightRef.current.intensity = atmosphere.ambientIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(atmosphere.hemiSky);
      hemiLightRef.current.groundColor.copy(atmosphere.hemiGround);
    }

    if (dirLightRef.current) {
      dirLightRef.current.color.copy(atmosphere.sunColor);
      dirLightRef.current.intensity = atmosphere.sunIntensity;

      _snapFwd.copy(atmosphere.sunDir).normalize();
      _snapRight.crossVectors(_upAxis, _snapFwd).normalize();
      _snapUp.crossVectors(_snapFwd, _snapRight).normalize();

      _snapCenter.set(
        _coachPos.x + smoothForwardRef.current.x * 3.0,
        _coachPos.y + 1.5,
        _coachPos.z + smoothForwardRef.current.z * 3.0
      );

      const rx = Math.round(_snapCenter.dot(_snapRight) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      const ry = Math.round(_snapCenter.dot(_snapUp) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      const rz = _snapCenter.dot(_snapFwd);

      lightTarget.position
        .set(0, 0, 0)
        .addScaledVector(_snapRight, rx)
        .addScaledVector(_snapUp, ry)
        .addScaledVector(_snapFwd, rz);
      lightTarget.updateMatrixWorld();

      dirLightRef.current.position
        .copy(lightTarget.position)
        .addScaledVector(_snapFwd, 48);
    }

    // 9. Update essay header progress hairline via GPU scaleX (zero React re-renders)
    const pct = Math.round(s * 1000) / 1000;
    if (essayProgressBarRef.current && pct !== lastBarPctRef.current) {
      lastBarPctRef.current = pct;
      essayProgressBarRef.current.style.transform = `scaleX(${Math.max(0.005, pct)})`;
    }

    const atEnd = s >= 0.99;
    if (atEnd !== lastAtEndRef.current) {
      lastAtEndRef.current = atEnd;
      onAtEndChange(atEnd);
    }

    const place = getPlaceForProgress(s);
    if (place.id !== lastPlaceIdRef.current) {
      lastPlaceIdRef.current = place.id;
      onPlaceChange(place);
    }
  });

  return (
    <>
      <color attach="background" args={['#ecd5ad']} />
      <fogExp2 ref={fogRef} attach="fog" args={['#ecd5ad', 0.0082]} />

      <ambientLight ref={ambLightRef} intensity={0.62} color="#f7dcb0" />
      <hemisphereLight ref={hemiLightRef} args={['#fce5bd', '#8e6e46', 0.58]} />
      <directionalLight
        ref={dirLightRef}
        position={[24, 30, 8]}
        intensity={2.0}
        color="#ffe4b5"
        castShadow
        shadow-mapSize-width={SHADOW_MAP_SIZE}
        shadow-mapSize-height={SHADOW_MAP_SIZE}
        shadow-bias={-0.00035}
        shadow-normalBias={0.04}
        shadow-radius={3}
        shadow-camera-near={4}
        shadow-camera-far={120}
        shadow-camera-left={-SHADOW_FRUSTUM_HALF}
        shadow-camera-right={SHADOW_FRUSTUM_HALF}
        shadow-camera-top={SHADOW_FRUSTUM_HALF}
        shadow-camera-bottom={-SHADOW_FRUSTUM_HALF}
      />
    </>
  );
}
