import {
  BookOpenText,
  Eye,
  PanelRightClose,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  TrainFront,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CameraView, ESSAY, PlaceInfo } from '../data/journeyData';

interface HudOverlayProps {
  cameraView: CameraView;
  autoRide: boolean;
  atEnd: boolean;
  panelOpen: boolean;
  soundPlaying: boolean;
  place: PlaceInfo;
  placeVisible: boolean;
  liveAnnouncement: string;
  essayScrollElRef: React.RefObject<HTMLDivElement | null>;
  essayProgressBarRef: React.RefObject<HTMLDivElement | null>;
  onEssayScroll: () => void;
  onToggleView: (nextView: CameraView) => void;
  onToggleAutoRide: () => void;
  onTogglePanel: () => void;
  onToggleSound: () => void;
  onOpenIntro: () => void;
}

export function HudOverlay({
  cameraView,
  autoRide,
  atEnd,
  panelOpen,
  soundPlaying,
  place,
  placeVisible,
  liveAnnouncement,
  essayScrollElRef,
  essayProgressBarRef,
  onEssayScroll,
  onToggleView,
  onToggleAutoRide,
  onTogglePanel,
  onToggleSound,
  onOpenIntro,
}: HudOverlayProps) {
  return (
    <div className="hud-root">
      {/* Screenreader live announcements */}
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Top Header Bar */}
      <header className="hud-header">
        <div className="brand-block">
          <span className="brand-kicker">History 3</span>
          <h1 className="brand-title">{ESSAY.title}</h1>
        </div>

        <div className="hud-controls" role="toolbar" aria-label="Journey controls">
          {/* Outside / Inside Window-Seat Camera Toggle */}
          <div className="mode-switch" role="group" aria-label="Camera view">
            <button
              type="button"
              className={`mode-btn ${cameraView === 'outside' ? 'is-active' : ''}`}
              aria-pressed={cameraView === 'outside'}
              onClick={() => onToggleView('outside')}
            >
              <TrainFront size={14} aria-hidden="true" />
              <span>Outside</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${cameraView === 'inside' ? 'is-active' : ''}`}
              aria-pressed={cameraView === 'inside'}
              onClick={() => onToggleView('inside')}
            >
              <Eye size={14} aria-hidden="true" />
              <span>Window Seat</span>
            </button>
          </div>

          <button
            type="button"
            className={`action-btn ${autoRide ? 'is-active' : ''}`}
            onClick={onToggleAutoRide}
            aria-pressed={autoRide}
            aria-label={
              autoRide
                ? 'Pause auto-ride (shortcut Space)'
                : atEnd
                  ? 'Ride again from the beginning (shortcut Space)'
                  : 'Start auto-ride (shortcut Space)'
            }
          >
            {autoRide ? (
              <Pause size={14} aria-hidden="true" />
            ) : atEnd ? (
              <RotateCcw size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            <span>{autoRide ? 'Pause' : atEnd ? 'Ride Again' : 'Auto-Ride'}</span>
          </button>

          {!panelOpen && (
            <button
              type="button"
              className="action-btn"
              onClick={onTogglePanel}
              aria-label="Show reflection essay panel"
            >
              <BookOpenText size={15} aria-hidden="true" />
              <span>Essay</span>
            </button>
          )}

          <button
            type="button"
            className="action-btn action-btn--subtle"
            onClick={onToggleSound}
            aria-pressed={soundPlaying}
            aria-label={soundPlaying ? 'Mute soundtrack' : 'Play soundtrack'}
          >
            {soundPlaying ? (
              <Volume2 size={15} aria-hidden="true" />
            ) : (
              <VolumeX size={15} aria-hidden="true" />
            )}
            <span>{soundPlaying ? 'Sound' : 'Muted'}</span>
          </button>

          <button
            type="button"
            className="action-btn action-btn--subtle"
            onClick={onOpenIntro}
            aria-label="Open welcome scroll guide"
          >
            <ScrollText size={15} aria-hidden="true" />
            <span>Guide</span>
          </button>
        </div>
      </header>

      {/* Gentle cinematic town title on outside view when arriving at a new scenery */}
      <div
        className={`place-banner ${placeVisible ? 'is-visible' : ''} ${
          panelOpen ? 'with-panel' : ''
        }`}
        aria-hidden="true"
      >
        <div className="place-rule" />
        <span className="place-name">{place.name}</span>
        <span className="place-region">{place.region}</span>
      </div>

      {/* Scrollable Verbatim Essay Panel (Right on desktop, Bottom on small screens) */}
      {panelOpen && (
        <aside
          className="essay-panel"
          aria-label="Full reflection essay — scroll to move the train"
        >
          <div className="essay-progress-track" aria-hidden="true">
            <div ref={essayProgressBarRef} className="essay-progress-fill" />
          </div>

          <div className="essay-panel-header">
            <div className="essay-panel-titles">
              <h2 className="essay-heading">{ESSAY.title}</h2>
              <p className="essay-subheading">{ESSAY.subtitle}</p>
            </div>
            <button
              type="button"
              className="icon-close"
              onClick={onTogglePanel}
              aria-label="Hide essay panel"
              title="Hide essay panel"
            >
              <PanelRightClose size={15} aria-hidden="true" />
            </button>
          </div>

          <div
            ref={essayScrollElRef}
            className="essay-scroll-body"
            tabIndex={0}
            aria-label="Reflection essay text"
            onScroll={onEssayScroll}
          >
            <article className="essay-article">
              {ESSAY.paragraphs.map((paragraph, index) => (
                <p key={index} className="essay-paragraph">
                  {paragraph}
                </p>
              ))}
            </article>
          </div>
        </aside>
      )}

      {/* Subtle Bottom-Left Controls Hint */}
      <footer className="hud-footer">
        <div className="controls-hint" aria-hidden="true">
          <span>
            <kbd>Scroll</kbd> / <kbd>W</kbd> <kbd>S</kbd> move
          </span>
          <span>
            <kbd>Space</kbd> auto-ride
          </span>
          <span>
            <kbd>V</kbd> view
          </span>
          <span>
            <kbd>Drag</kbd> look
          </span>
        </div>
      </footer>
    </div>
  );
}
