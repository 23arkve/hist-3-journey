import reflectionRaw from '../../reflection-final.md?raw';

export type CameraView = 'outside' | 'inside';

export interface EssayDocument {
  title: string;
  subtitle: string;
  paragraphs: string[];
}

export interface TrackWaypoint {
  id: string;
  label: string;
  /** Rideable progress position along the continuous railway (0..1) */
  progress: number;
}

export interface PlaceInfo {
  id: 'tarlac' | 'baguio' | 'unknown';
  name: string;
  region: string;
}

export const PLACES: PlaceInfo[] = [
  { id: 'tarlac', name: 'Tarlac', region: 'Central Luzon' },
  { id: 'baguio', name: 'Baguio', region: 'Session Road' },
  { id: 'unknown', name: 'The Unknown', region: 'Open Horizon' },
];

export function getPlaceForProgress(progress: number): PlaceInfo {
  if (progress < 0.21) return PLACES[0];
  if (progress < 0.66) return PLACES[1];
  return PLACES[2];
}

/**
 * Parse reflection-final.md verbatim — preserving every word and character of the author's essay.
 */
function parseVerbatimEssay(raw: string): EssayDocument {
  const normalized = raw.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const nonEmpty = lines.map((l) => l.trim()).filter((l) => l.length > 0);
  const title = nonEmpty[0] ?? 'Home, and Onward';
  const subtitle = nonEmpty[1] ?? 'A reflection on History 3';
  const paragraphs = nonEmpty.slice(2);
  return { title, subtitle, paragraphs };
}

export const ESSAY: EssayDocument = parseVerbatimEssay(reflectionRaw);

/**
 * Quiet scenic railway stops along the single continuous line (no "Act" labels).
 * Positioned so scrolling the essay aligns each theme with its matching landscape.
 */
export const WAYPOINTS: TrackWaypoint[] = [
  { id: 'tarlac', label: 'Tarlac', progress: 0.04 },
  { id: 'horizon', label: 'To the Unknown', progress: 0.88 },
];
