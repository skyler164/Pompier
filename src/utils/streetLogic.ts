import type {
  LatLngLiteral,
  MasteryStatus,
  ProgressMap,
  QuizMode,
  QuizQuestion,
  SectorFilter,
  StreetRecord,
} from '../types/streets';

export const LE_HAVRE_CENTER: LatLngLiteral = {
  lat: 49.4944,
  lng: 0.1079,
};

export const LE_HAVRE_DEFAULT_ZOOM = 14;
export const LE_HAVRE_CITY_OVERVIEW_ZOOM = 13;

export const SECTOR_OPTIONS: Array<{ id: SectorFilter; label: string; shortLabel: string }> = [
  { id: 'all', label: 'Tout Le Havre', shortLabel: 'Tout' },
  { id: '76600', label: 'Centre & Sud · 76600', shortLabel: '76600' },
  { id: '76610', label: 'Aplemont · 76610', shortLabel: '76610' },
  { id: '76620', label: 'Sanvic & Nord · 76620', shortLabel: '76620' },
  { id: 'review', label: 'Mes rues à revoir', shortLabel: 'À revoir' },
];

export function getSectorLabel(postcode: string): string {
  switch (postcode) {
    case '76600':
      return 'Centre · Sud · Port';
    case '76610':
      return 'Aplemont · Caucriauville';
    case '76620':
      return 'Sanvic · Bléville · Nord';
    default:
      return 'Le Havre';
  }
}

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function haversineMeters(a: LatLngLiteral, b: LatLngLiteral): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const tenths = Math.round(meters / 100) / 10;
  return `${tenths.toFixed(1).replace('.', ',')} km`;
}

export function searchStreets(
  streets: StreetRecord[],
  query: string,
  postcodeFilter: string = 'all',
  limit = 20
): StreetRecord[] {
  const q = normalizeText(query);
  const filtered = streets.filter((s) => {
    if (postcodeFilter !== 'all' && s.postcode !== postcodeFilter) return false;
    if (!q) return true;
    return normalizeText(s.name).includes(q) || s.postcode.includes(q);
  });

  if (!q) {
    return filtered.slice(0, limit);
  }

  return filtered
    .sort((a, b) => {
      const na = normalizeText(a.name);
      const nb = normalizeText(b.name);
      const aStarts = na.startsWith(q) ? 1 : 0;
      const bStarts = nb.startsWith(q) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
      return (b.importance || 0) - (a.importance || 0);
    })
    .slice(0, limit);
}

export function filterPoolForQuiz(
  streets: StreetRecord[],
  progress: ProgressMap,
  sector: SectorFilter
): StreetRecord[] {
  if (sector === 'review') {
    return Object.values(progress)
      .filter((entry) => entry.status !== 'mastered')
      .map((entry) => entry.street);
  }
  if (sector === 'all') {
    return streets;
  }
  return streets.filter((s) => s.postcode === sector);
}

export function pickQuizQuestion(
  pool: StreetRecord[],
  allStreets: StreetRecord[],
  mode: QuizMode,
  previousId: string | null = null,
  rng: () => number = Math.random
): QuizQuestion | null {
  if (pool.length === 0) return null;

  const candidates =
    pool.length > 1 && previousId ? pool.filter((s) => s.id !== previousId) : pool;
  const target = candidates[Math.floor(rng() * candidates.length)];

  if (mode === 'locate') {
    return { target, options: [target], mode };
  }

  // Prefer realistic distractors from the same postcode
  const sameSector = allStreets.filter(
    (s) => s.id !== target.id && s.name.toLowerCase() !== target.name.toLowerCase() && s.postcode === target.postcode
  );
  const fallbackPool = allStreets.filter(
    (s) => s.id !== target.id && s.name.toLowerCase() !== target.name.toLowerCase()
  );
  const distractorSource = sameSector.length >= 3 ? sameSector : fallbackPool;

  const chosen: StreetRecord[] = [];
  const usedNames = new Set<string>([normalizeText(target.name)]);

  // Shuffle slice via Fisher-Yates copy
  const bag = [...distractorSource];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  for (const s of bag) {
    const key = normalizeText(s.name);
    if (!usedNames.has(key)) {
      usedNames.add(key);
      chosen.push(s);
    }
    if (chosen.length === 3) break;
  }

  const options = [target, ...chosen];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }

  return { target, options, mode };
}

export function evaluateLocateGuess(
  target: StreetRecord,
  guessPoint: LatLngLiteral,
  matchedStreetName?: string | null
): { isCorrect: boolean; isClose: boolean; distanceMeters: number } {
  const distanceMeters = haversineMeters(
    { lat: target.lat, lng: target.lng },
    guessPoint
  );
  const exactNameMatch =
    !!matchedStreetName &&
    normalizeText(matchedStreetName) === normalizeText(target.name);

  if (exactNameMatch || distanceMeters <= 110) {
    return { isCorrect: true, isClose: false, distanceMeters };
  }
  if (distanceMeters <= 260) {
    return { isCorrect: false, isClose: true, distanceMeters };
  }
  return { isCorrect: false, isClose: false, distanceMeters };
}

export function computeProgressStats(streets: StreetRecord[], progress: ProgressMap) {
  const entries = Object.values(progress);
  let mastered = 0;
  let learning = 0;
  let toReview = 0;
  for (const e of entries) {
    if (e.status === 'mastered') mastered++;
    else if (e.status === 'learning') learning++;
    else toReview++;
  }
  const totalCatalog = streets.length;
  const discovered = entries.length;
  const masteryPct = totalCatalog > 0 ? Math.round((mastered / totalCatalog) * 100) : 0;
  return { totalCatalog, discovered, mastered, learning, toReview, masteryPct };
}

export function getMasteryLabel(status: MasteryStatus | undefined): string {
  switch (status) {
    case 'mastered':
      return 'Maîtrisée';
    case 'learning':
      return 'En cours';
    case 'to_review':
      return 'À revoir';
    default:
      return 'Non suivie';
  }
}

export function computeNextStatusAfterQuiz(
  current: MasteryStatus | undefined,
  isCorrect: boolean
): MasteryStatus {
  if (isCorrect) {
    if (current === 'learning' || current === 'mastered') return 'mastered';
    return 'learning';
  }
  return 'to_review';
}

export interface TrainingRank {
  title: string;
  xp: number;
  nextXp: number | null;
  progressPct: number;
}

const RANK_TIERS: Array<{ minXp: number; title: string }> = [
  { minXp: 0, title: 'Jeune Sapeur' },
  { minXp: 50, title: 'Sapeur' },
  { minXp: 150, title: 'Caporal' },
  { minXp: 320, title: 'Caporal-Chef' },
  { minXp: 550, title: 'Sergent' },
  { minXp: 900, title: 'Adjudant' },
  { minXp: 1400, title: 'Lieutenant' },
  { minXp: 2100, title: 'Capitaine' },
];

export function computeTrainingRank(mastered: number, totalCorrect: number): TrainingRank {
  const xp = Math.max(0, mastered * 20 + totalCorrect * 10);
  let currentIdx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (xp >= RANK_TIERS[i].minXp) currentIdx = i;
  }
  const current = RANK_TIERS[currentIdx];
  const next = RANK_TIERS[currentIdx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.round(((xp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;
  return {
    title: current.title,
    xp,
    nextXp: next ? next.minXp : null,
    progressPct,
  };
}

export interface PathBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function getPathsBounds(paths: LatLngLiteral[][]): PathBounds | null {
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  let count = 0;

  for (const path of paths) {
    for (const pt of path) {
      if (pt.lat < south) south = pt.lat;
      if (pt.lat > north) north = pt.lat;
      if (pt.lng < west) west = pt.lng;
      if (pt.lng > east) east = pt.lng;
      count++;
    }
  }

  return count >= 2 ? { south, west, north, east } : null;
}

export function computePathsLengthMeters(paths: LatLngLiteral[][]): number {
  let total = 0;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      total += haversineMeters(path[i - 1], path[i]);
    }
  }
  return Math.round(total);
}

export function getFarthestEndpoints(
  paths: LatLngLiteral[][]
): [LatLngLiteral, LatLngLiteral] | null {
  const endpoints: LatLngLiteral[] = [];
  for (const path of paths) {
    if (path.length >= 2) {
      endpoints.push(path[0], path[path.length - 1]);
    }
  }
  if (endpoints.length < 2) return null;

  let bestA = endpoints[0];
  let bestB = endpoints[1];
  let bestDist = -1;

  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      const d = haversineMeters(endpoints[i], endpoints[j]);
      if (d > bestDist) {
        bestDist = d;
        bestA = endpoints[i];
        bestB = endpoints[j];
      }
    }
  }
  return bestDist > 15 ? [bestA, bestB] : null;
}

