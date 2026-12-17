import { useEffect, useRef } from 'react';
import {
  BookOpenText,
  Compass,
  Eye,
  Play,
  TrainFront,
  X,
} from 'lucide-react';

interface IntroScrollProps {
  open: boolean;
  onClose: () => void;
}

function CornerFlourish({ className }: { className: string }) {
  return (
    <svg
      className={`scroll-corner ${className}`}
      viewBox="0 0 28 28"
      width="22"
      height="22"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 25V9C3 5.7 5.7 3 9 3H25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M7.5 19.5V11C7.5 9.1 9.1 7.5 11 7.5H19.5"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="7.5" cy="7.5" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function IntroScroll({ open, onClose }: IntroScrollProps) {
  const beginBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => beginBtnRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="scroll-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-scroll-title"
      aria-describedby="intro-scroll-desc"
      onClick={onClose}
    >
      <div className="scroll-vessel" onClick={(e) => e.stopPropagation()}>
        <div className="scroll-roller scroll-roller--top" aria-hidden="true">
          <span className="roller-finial roller-finial--left" />
          <span className="roller-collar roller-collar--left" />
          <span className="roller-rod" />
          <span className="roller-collar roller-collar--right" />
          <span className="roller-finial roller-finial--right" />
        </div>

        <div className="scroll-sheet">
          <div className="scroll-curl scroll-curl--top" aria-hidden="true" />

          <div className="scroll-inner-frame">
            <CornerFlourish className="scroll-corner--tl" />
            <CornerFlourish className="scroll-corner--tr" />
            <CornerFlourish className="scroll-corner--bl" />
            <CornerFlourish className="scroll-corner--br" />

            <button
              type="button"
              className="scroll-close-btn"
              onClick={onClose}
              aria-label="Close welcome scroll"
            >
              <X size={15} />
            </button>

            <h2 id="intro-scroll-title" className="scroll-title">
              Home, and Onward
            </h2>

            <div className="scroll-divider" aria-hidden="true">
              <span className="scroll-divider-line" />
              <svg viewBox="0 0 20 20" width="14" height="14" fill="currentColor">
                <path d="M10 1L12.1 7.9L19 10L12.1 12.1L10 19L7.9 12.1L1 10L7.9 7.9L10 1Z" />
              </svg>
              <span className="scroll-divider-line" />
            </div>

            <p className="scroll-lead">
              Since I didn't get to go to the field trip, I made my own!
            </p>

            <p id="intro-scroll-desc" className="scroll-lead">
              Ride one continuous train journey from the warm plains of Tarlac,
              through the misty pine mountains of Baguio and the Cordillera, out
              into sunny rolling flower hills, synced directly to my full
              reflection beside you.
            </p>

            <ul className="scroll-guide-list">
              <li>
                <span className="guide-icon" aria-hidden="true">
                  <BookOpenText size={14} />
                </span>
                <div>
                  <strong>Read &amp; travel together</strong>
                  <span>Scroll the essay panel to move the train forward or back</span>
                </div>
              </li>
              <li>
                <span className="guide-icon" aria-hidden="true">
                  <TrainFront size={14} />
                </span>
                <div>
                  <strong>Drive manually</strong>
                  <span>
                    Hold <kbd>W</kbd> / <kbd>S</kbd> or scroll over the scene
                  </span>
                </div>
              </li>
              <li>
                <span className="guide-icon" aria-hidden="true">
                  <Play size={13} />
                </span>
                <div>
                  <strong>Auto-ride</strong>
                  <span>
                    Press <kbd>Space</kbd> for a calm, hands-free ride
                  </span>
                </div>
              </li>
              <li>
                <span className="guide-icon" aria-hidden="true">
                  <Eye size={14} />
                </span>
                <div>
                  <strong>Switch view</strong>
                  <span>
                    Press <kbd>V</kbd> for Outside or Inside window seat
                  </span>
                </div>
              </li>
              <li>
                <span className="guide-icon" aria-hidden="true">
                  <Compass size={14} />
                </span>
                <div>
                  <strong>Look around</strong>
                  <span>
                    <kbd>Click + Drag</kbd> from either view
                  </span>
                </div>
              </li>
            </ul>

            <div className="scroll-footer">
              <button
                ref={beginBtnRef}
                type="button"
                className="wax-seal-btn"
                onClick={onClose}
              >
                <span className="wax-stamp" aria-hidden="true" />
                <span>Board the Train</span>
              </button>
              <span className="scroll-hint-note">
                Reopen this scroll anytime from the Guide button.
              </span>
            </div>
          </div>

          <div className="scroll-curl scroll-curl--bottom" aria-hidden="true" />
        </div>

        <div className="scroll-roller scroll-roller--bottom" aria-hidden="true">
          <span className="roller-finial roller-finial--left" />
          <span className="roller-collar roller-collar--left" />
          <span className="roller-rod" />
          <span className="roller-collar roller-collar--right" />
          <span className="roller-finial roller-finial--right" />
        </div>
      </div>
    </div>
  );
}
