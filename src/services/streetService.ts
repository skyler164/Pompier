import type {
  LatLngLiteral,
  MasteryStatus,
  ProgressMap,
  StreetGeometry,
  StreetRecord,
} from '../types/streets';
import { computeNextStatusAfterQuiz, haversineMeters } from '../utils/streetLogic';

const STORAGE_KEY = 'rues_du_havre_progress_v1';
const STREAK_KEY = 'rues_du_havre_stats_v1';

export interface SavedQuizStats {
  bestStreak: number;
  totalAnswered: number;
  totalCorrect: number;
}

export function loadProgress(): ProgressMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ProgressMap;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveProgress(progress: ProgressMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function loadQuizStats(): SavedQuizStats {
  try {
    const raw = window.localStorage.getItem(STREAK_KEY);
    if (!raw) return { bestStreak: 0, totalAnswered: 0, totalCorrect: 0 };
    const parsed = JSON.parse(raw) as Partial<SavedQuizStats>;
    return {
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      totalAnswered: typeof parsed.totalAnswered === 'number' ? parsed.totalAnswered : 0,
      totalCorrect: typeof parsed.totalCorrect === 'number' ? parsed.totalCorrect : 0,
    };
  } catch {
    return { bestStreak: 0, totalAnswered: 0, totalCorrect: 0 };
  }
}

export function saveQuizStats(stats: SavedQuizStats): void {
  try {
    window.localStorage.setItem(STREAK_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

export function upsertMasteryStatus(
  progress: ProgressMap,
  street: StreetRecord,
  status: MasteryStatus
): ProgressMap {
  const existing = progress[street.id];
  return {
    ...progress,
    [street.id]: {
      street: { ...street, quartier: street.quartier ?? existing?.street.quartier ?? null },
      status,
      attempts: existing?.attempts ?? 0,
      correct: existing?.correct ?? 0,
      lastReviewedAt: new Date().toISOString(),
    },
  };
}

export function recordQuizOutcome(
  progress: ProgressMap,
  street: StreetRecord,
  isCorrect: boolean
): ProgressMap {
  const existing = progress[street.id];
  const nextStatus = computeNextStatusAfterQuiz(existing?.status, isCorrect);
  return {
    ...progress,
    [street.id]: {
      street: { ...street, quartier: street.quartier ?? existing?.street.quartier ?? null },
      status: nextStatus,
      attempts: (existing?.attempts ?? 0) + 1,
      correct: (existing?.correct ?? 0) + (isCorrect ? 1 : 0),
      lastReviewedAt: new Date().toISOString(),
    },
  };
}

const memoryGeoCache = new window.Map<string, StreetGeometry>();

export async function reverseLookupStreet(
  latLng: LatLngLiteral,
  offlineCatalog: StreetRecord[]
): Promise<{ street: StreetRecord | null; source: 'ban' | 'offline' | 'none' }> {
  // Primary: server proxy -> official French BAN (cached + unlimited + free)
  try {
    const res = await fetch(
      `/api/reverse-street?lat=${encodeURIComponent(String(latLng.lat))}&lng=${encodeURIComponent(String(latLng.lng))}`
    );
    if (res.ok) {
      const data = (await res.json()) as { found?: boolean; street?: StreetRecord | null };
      if (data.found && data.street) {
        return { street: data.street, source: 'ban' };
      }
      if (data.found === false) {
        return { street: null, source: 'none' };
      }
    }
  } catch {
    // Fall through to direct CORS-friendly BAN call or offline catalog
  }

  // Secondary: direct client call to official French BAN (supports CORS & Workbox offline cache)
  try {
    const banRes = await fetch(
      `https://api-adresse.data.gouv.fr/reverse/?lon=${encodeURIComponent(String(latLng.lng))}&lat=${encodeURIComponent(String(latLng.lat))}&type=street`
    );
    if (banRes.ok) {
      const data = (await banRes.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            id?: string;
            name?: string;
            postcode?: string;
            city?: string;
            distance?: number;
            importance?: number;
          };
        }>;
      };
      const f = data.features?.[0];
      if (f?.properties?.name && f.geometry?.coordinates) {
        return {
          street: {
            id: f.properties.id || `${f.properties.name}-${f.properties.postcode || ''}`,
            name: f.properties.name,
            postcode: f.properties.postcode || '76600',
            city: f.properties.city || 'Le Havre',
            lat: Number(f.geometry.coordinates[1].toFixed(6)),
            lng: Number(f.geometry.coordinates[0].toFixed(6)),
            distance: typeof f.properties.distance === 'number' ? Math.round(f.properties.distance) : null,
            importance: f.properties.importance ?? 0,
          },
          source: 'ban',
        };
      }
    }
  } catch {
    // Offline fallback below
  }

  // Tertiary: nearest street in bundled official Le Havre BAN catalog (100% offline!)
  let nearest: StreetRecord | null = null;
  let minDist = Infinity;
  for (const s of offlineCatalog) {
    const d = haversineMeters(latLng, { lat: s.lat, lng: s.lng });
    if (d < minDist) {
      minDist = d;
      nearest = s;
    }
  }
  if (nearest && minDist <= 500) {
    return { street: { ...nearest, distance: minDist }, source: 'offline' };
  }
  return { street: null, source: 'none' };
}

export async function fetchStreetGeometry(
  name: string,
  postcode: string,
  city = 'Le Havre'
): Promise<StreetGeometry> {
  const cleanCity = city.trim() || 'Le Havre';
  const key = `v2:${name.toLowerCase()}|${cleanCity.toLowerCase()}|${postcode}`;
  const cached = memoryGeoCache.get(key);
  if (cached) return cached;

  try {
    const res = await fetch(
      `/api/street-geometry?name=${encodeURIComponent(name)}&postcode=${encodeURIComponent(postcode)}&city=${encodeURIComponent(cleanCity)}`
    );
    if (res.ok) {
      const data = (await res.json()) as StreetGeometry;
      const clean: StreetGeometry = {
        paths: Array.isArray(data.paths) ? data.paths : [],
        quartier: typeof data.quartier === 'string' ? data.quartier : null,
      };
      memoryGeoCache.set(key, clean);
      return clean;
    }
  } catch {
    // Graceful fallback when offline
  }
  return { paths: [], quartier: null };
}
