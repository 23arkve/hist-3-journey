import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraView, PlaceInfo, PLACES } from './data/journeyData';
import { JourneyScene } from './scene/JourneyScene';
import type { HeldKeys } from './scene/JourneyRig';
import { HudOverlay } from './components/HudOverlay';
import { IntroScroll } from './components/IntroScroll';

export default function App() {
  // Mutable refs for 60/120 Hz simulation & scroll sync (zero per-frame React re-renders)
  const progressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const scrollDrivenRef = useRef(true);
  const ignoreEssayScrollUntilRef = useRef(0);
  const simTimeRef = useRef(0);
  const heldKeysRef = useRef<HeldKeys>({ forward: false, backward: false });
  const essayScrollElRef = useRef<HTMLDivElement | null>(null);
  const essayProgressBarRef = useRef<HTMLDivElement | null>(null);

  const [cameraView, setCameraView] = useState<CameraView>('outside');
  const [autoRide, setAutoRide] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [introOpen, setIntroOpen] = useState(true);
  const [currentPlace, setCurrentPlace] = useState<PlaceInfo>(PLACES[0]);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);
  const hasShownInitialBannerRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFadeRafRef = useRef<number | null>(null);
  const userMutedRef = useRef(false);

  const TARGET_VOLUME = 0.38;

  const fadeAudioTo = useCallback((targetVolume: number, durationMs: number, pauseWhenZero = false) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audioFadeRafRef.current !== null) {
      window.cancelAnimationFrame(audioFadeRafRef.current);
      audioFadeRafRef.current = null;
    }
    const startVol = audio.volume;
    const startTime = performance.now();
    if (durationMs <= 0) {
      audio.volume = targetVolume;
      if (pauseWhenZero && targetVolume === 0) audio.pause();
      return;
    }
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      audio.volume = startVol + (targetVolume - startVol) * t;
      if (t < 1) {
        audioFadeRafRef.current = window.requestAnimationFrame(tick);
      } else {
        audioFadeRafRef.current = null;
        if (pauseWhenZero && targetVolume === 0) {
          audio.pause();
        }
      }
    };
    audioFadeRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    const audio = new Audio(`${import.meta.env.BASE_URL}soundtrack.mp3`);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audioRef.current = audio;

    return () => {
      if (audioFadeRafRef.current !== null) {
        window.cancelAnimationFrame(audioFadeRafRef.current);
        audioFadeRafRef.current = null;
      }
      audio.pause();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Keep essay scroll position synced if user reopens a hidden panel mid-ride
  useEffect(() => {
    if (!panelOpen) return;
    const el = essayScrollElRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 1) {
      ignoreEssayScrollUntilRef.current = performance.now() + 90;
      el.scrollTop = progressRef.current * maxScroll;
    }
  }, [panelOpen]);

  const handleEssayScroll = useCallback(() => {
    if (performance.now() < ignoreEssayScrollUntilRef.current) return;
    const el = essayScrollElRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 1) return;
    const frac = Math.max(0, Math.min(1, el.scrollTop / maxScroll));
    setAutoRide(false);
    scrollDrivenRef.current = true;
    targetProgressRef.current = frac;
  }, []);

  const triggerPlaceBanner = useCallback((place: PlaceInfo) => {
    setCurrentPlace(place);
    setBannerVisible(true);
    setLiveAnnouncement(`Arriving in ${place.name}, ${place.region}.`);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerVisible(false);
      bannerTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Show the first town title gently right after dismissing the welcome scroll (in outside view)
  useEffect(() => {
    if (!introOpen && !hasShownInitialBannerRef.current) {
      hasShownInitialBannerRef.current = true;
      if (cameraView === 'outside') {
        triggerPlaceBanner(currentPlace);
      }
    }
  }, [cameraView, currentPlace, introOpen, triggerPlaceBanner]);

  // Hide the town banner whenever entering Window Seat (inside) view
  useEffect(() => {
    if (cameraView === 'inside') {
      setBannerVisible(false);
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    }
  }, [cameraView]);

  const handlePlaceChange = useCallback(
    (nextPlace: PlaceInfo) => {
      setCurrentPlace(nextPlace);
      if (!introOpen && cameraView === 'outside') {
        triggerPlaceBanner(nextPlace);
      }
    },
    [cameraView, introOpen, triggerPlaceBanner]
  );

  const handleStopAutoRide = useCallback(() => {
    setAutoRide(false);
  }, []);

  const handleToggleView = useCallback((nextView: CameraView) => {
    setCameraView(nextView);
    setLiveAnnouncement(
      nextView === 'inside'
        ? 'Switched to inside window-seat view.'
        : 'Switched to outside train view.'
    );
  }, []);

  const handleToggleAutoRide = useCallback(() => {
    setAutoRide((prev) => {
      const next = !prev;
      if (next) {
        if (progressRef.current >= 0.99) {
          progressRef.current = 0;
          targetProgressRef.current = 0;
          setAtEnd(false);
          const el = essayScrollElRef.current;
          if (el) {
            ignoreEssayScrollUntilRef.current = performance.now() + 90;
            el.scrollTop = 0;
          }
        }
        scrollDrivenRef.current = false;
        setLiveAnnouncement('Auto-ride started.');
      } else {
        targetProgressRef.current = progressRef.current;
        setLiveAnnouncement('Auto-ride paused.');
      }
      return next;
    });
  }, []);

  const handleTogglePanel = useCallback(() => {
    setPanelOpen((prev) => !prev);
  }, []);

  const handleOpenIntro = useCallback(() => {
    setAutoRide(false);
    setIntroOpen(true);
  }, []);

  const handleToggleSound = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (soundPlaying) {
      userMutedRef.current = true;
      setSoundPlaying(false);
      fadeAudioTo(0, 350, true);
      setLiveAnnouncement('Soundtrack muted.');
    } else {
      userMutedRef.current = false;
      audio
        .play()
        .then(() => {
          setSoundPlaying(true);
          fadeAudioTo(TARGET_VOLUME, 700, false);
          setLiveAnnouncement('Soundtrack playing.');
        })
        .catch(() => {
          setSoundPlaying(false);
        });
    }
  }, [fadeAudioTo, soundPlaying]);

  const handleCloseIntro = useCallback(() => {
    setIntroOpen(false);
    const audio = audioRef.current;
    if (audio && !userMutedRef.current && audio.paused) {
      audio
        .play()
        .then(() => {
          setSoundPlaying(true);
          fadeAudioTo(TARGET_VOLUME, 1400, false);
        })
        .catch(() => {
          setSoundPlaying(false);
        });
    }
  }, [fadeAudioTo]);

  // Scrolling over the 3D canvas forwards smoothly into the essay scroll (unified scroll truth)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (introOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.essay-scroll-body, .scroll-sheet')) return;
      e.preventDefault();

      let deltaPx = e.deltaY;
      if (e.deltaMode === 1) deltaPx *= 32;
      else if (e.deltaMode === 2) deltaPx *= 480;
      const clamped = Math.max(-180, Math.min(180, deltaPx));
      if (Math.abs(clamped) < 0.5) return;

      setAutoRide(false);
      scrollDrivenRef.current = true;

      const el = essayScrollElRef.current;
      if (panelOpen && el) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 1) {
          const nextTop = Math.max(0, Math.min(maxScroll, el.scrollTop + clamped * 0.9));
          ignoreEssayScrollUntilRef.current = performance.now() + 60;
          el.scrollTop = nextTop;
          targetProgressRef.current = nextTop / maxScroll;
          return;
        }
      }

      targetProgressRef.current = Math.max(
        0,
        Math.min(1, targetProgressRef.current + clamped * 0.00055)
      );
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [introOpen, panelOpen]);

  // Keyboard shortcuts: W/S move train, Space auto-ride, V switch view, Esc closes scroll guide
  useEffect(() => {
    const clearHeld = () => {
      heldKeysRef.current.forward = false;
      heldKeysRef.current.backward = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (introOpen) setIntroOpen(false);
        return;
      }
      if (introOpen) return;

      const target = e.target as HTMLElement | null;
      const isControl =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isControl) return;

      if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        heldKeysRef.current.forward = true;
        scrollDrivenRef.current = false;
        setAutoRide(false);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        heldKeysRef.current.backward = true;
        scrollDrivenRef.current = false;
        setAutoRide(false);
      } else if (e.key === ' ' && !target?.closest('button')) {
        e.preventDefault();
        handleToggleAutoRide();
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        handleToggleView(cameraView === 'outside' ? 'inside' : 'outside');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'w' || e.key === 'W') heldKeysRef.current.forward = false;
      else if (e.key === 's' || e.key === 'S') heldKeysRef.current.backward = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
    };
  }, [cameraView, handleToggleAutoRide, handleToggleView, introOpen]);

  return (
    <main className="app-viewport">
      <JourneyScene
        progressRef={progressRef}
        targetProgressRef={targetProgressRef}
        scrollDrivenRef={scrollDrivenRef}
        ignoreEssayScrollUntilRef={ignoreEssayScrollUntilRef}
        simTimeRef={simTimeRef}
        heldKeysRef={heldKeysRef}
        essayScrollElRef={essayScrollElRef}
        essayProgressBarRef={essayProgressBarRef}
        cameraView={cameraView}
        autoRide={autoRide && !introOpen}
        panelOpen={panelOpen}
        reducedMotion={reducedMotion}
        onStopAutoRide={handleStopAutoRide}
        onAtEndChange={setAtEnd}
        onPlaceChange={handlePlaceChange}
      />

      <HudOverlay
        cameraView={cameraView}
        autoRide={autoRide}
        atEnd={atEnd}
        panelOpen={panelOpen}
        soundPlaying={soundPlaying}
        place={currentPlace}
        placeVisible={bannerVisible && cameraView === 'outside' && !introOpen}
        liveAnnouncement={liveAnnouncement}
        essayScrollElRef={essayScrollElRef}
        essayProgressBarRef={essayProgressBarRef}
        onEssayScroll={handleEssayScroll}
        onToggleView={handleToggleView}
        onToggleAutoRide={handleToggleAutoRide}
        onTogglePanel={handleTogglePanel}
        onToggleSound={handleToggleSound}
        onOpenIntro={handleOpenIntro}
      />

      <IntroScroll open={introOpen} onClose={handleCloseIntro} />
    </main>
  );
}
