import { memo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { CameraView, PlaceInfo } from '../data/journeyData';
import { HeldKeys, JourneyRig, LookOffset } from './JourneyRig';
import { SkyDome, SkyDomeHandle } from './SkyDome';
import { TerrainAndScenery } from './TerrainAndScenery';
import { TrainTrack } from './TrainTrack';
import { Train, TrainHandle } from './Train';
import { BarthsBoundary } from './BarthsBoundary';
import { SessionRoad } from './SessionRoad';
import { SessionRoadFriends, SessionRoadFriendsHandle } from './SessionRoadFriends';
import { TarlacLife } from './TarlacLife';
import { HorizonLife } from './HorizonLife';

interface JourneySceneProps {
  progressRef: React.MutableRefObject<number>;
  targetProgressRef: React.MutableRefObject<number>;
  scrollDrivenRef: React.MutableRefObject<boolean>;
  ignoreEssayScrollUntilRef: React.MutableRefObject<number>;
  simTimeRef: React.MutableRefObject<number>;
  heldKeysRef: React.MutableRefObject<HeldKeys>;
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

export const JourneyScene = memo(function JourneyScene({
  progressRef,
  targetProgressRef,
  scrollDrivenRef,
  ignoreEssayScrollUntilRef,
  simTimeRef,
  heldKeysRef,
  essayScrollElRef,
  essayProgressBarRef,
  cameraView,
  autoRide,
  panelOpen,
  reducedMotion,
  onStopAutoRide,
  onAtEndChange,
  onPlaceChange,
}: JourneySceneProps) {
  const trainRef = useRef<TrainHandle | null>(null);
  const skyRef = useRef<SkyDomeHandle | null>(null);
  const friendsRef = useRef<SessionRoadFriendsHandle | null>(null);

  const lookOffsetRef = useRef<LookOffset>({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    isDragging: false,
  });

  const dragRef = useRef({ x: 0, y: 0, active: false, moved: false });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, .essay-panel')) return;
    dragRef.current = { x: e.clientX, y: e.clientY, active: true, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
      lookOffsetRef.current.isDragging = true;
      document.body.style.cursor = 'grabbing';
    }
    if (dragRef.current.moved) {
      const look = lookOffsetRef.current;
      const yawSens = cameraView === 'inside' ? 0.0044 : 0.0052;
      const pitchSens = cameraView === 'inside' ? 0.0036 : 0.004;
      look.targetYaw -= dx * yawSens;
      if (cameraView === 'inside') {
        look.targetYaw = THREE.MathUtils.clamp(look.targetYaw, -1.55, 1.35);
        look.targetPitch = THREE.MathUtils.clamp(look.targetPitch + dy * pitchSens, -0.58, 0.35);
      } else {
        look.targetPitch = THREE.MathUtils.clamp(look.targetPitch + dy * pitchSens, -0.32, 0.38);
      }
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current.moved) {
      document.body.style.cursor = 'auto';
    }
    dragRef.current.active = false;
    lookOffsetRef.current.isDragging = false;
  };

  return (
    <div
      className="canvas-shell"
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <Canvas
        shadows="soft"
        dpr={[1, 1.5]}
        camera={{ fov: 46, near: 0.15, far: 400, position: [5, 4.5, 34] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          outputColorSpace: THREE.SRGBColorSpace,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
        }}
      >
        <JourneyRig
          progressRef={progressRef}
          targetProgressRef={targetProgressRef}
          scrollDrivenRef={scrollDrivenRef}
          ignoreEssayScrollUntilRef={ignoreEssayScrollUntilRef}
          simTimeRef={simTimeRef}
          heldKeysRef={heldKeysRef}
          lookOffsetRef={lookOffsetRef}
          trainRef={trainRef}
          skyRef={skyRef}
          friendsRef={friendsRef}
          essayScrollElRef={essayScrollElRef}
          essayProgressBarRef={essayProgressBarRef}
          cameraView={cameraView}
          autoRide={autoRide}
          panelOpen={panelOpen}
          reducedMotion={reducedMotion}
          onStopAutoRide={onStopAutoRide}
          onAtEndChange={onAtEndChange}
          onPlaceChange={onPlaceChange}
        />

        <SkyDome ref={skyRef} />
        <Train ref={trainRef} />
        <TrainTrack />
        <BarthsBoundary simTimeRef={simTimeRef} reducedMotion={reducedMotion} />
        <SessionRoad simTimeRef={simTimeRef} reducedMotion={reducedMotion} />
        <SessionRoadFriends ref={friendsRef} />
        <TarlacLife simTimeRef={simTimeRef} reducedMotion={reducedMotion} />
        <HorizonLife simTimeRef={simTimeRef} reducedMotion={reducedMotion} />
        <TerrainAndScenery
          progressRef={progressRef}
          simTimeRef={simTimeRef}
          reducedMotion={reducedMotion}
        />
      </Canvas>
    </div>
  );
});
