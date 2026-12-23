import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Simple bounded LRU-ish memory caches to stay fast & polite to free open-data APIs
const reverseCache = new Map<string, { data: unknown; expiresAt: number }>();
const geometryCache = new Map<string, { data: unknown; expiresAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const MAX_CACHE_ENTRIES = 600;

function setBoundedCache(
  cache: Map<string, { data: unknown; expiresAt: number }>,
  key: string,
  data: unknown
) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getCached(
  cache: Map<string, { data: unknown; expiresAt: number }>,
  key: string
): unknown | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

// Strict coordinate sanity check (Le Havre metro bounding box)
function parseCoord(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

// Rate limiter for Nominatim (max ~1 request every 1.1s)
let lastNominatimCall = 0;

function extractPathsFromGeoJson(geojson: unknown): Array<Array<{ lat: number; lng: number }>> {
  if (!geojson || typeof geojson !== 'object') return [];
  const g = geojson as { type?: string; coordinates?: unknown };
  if (g.type === 'LineString' && Array.isArray(g.coordinates)) {
    const pts = g.coordinates
      .filter((c): c is [number, number] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
      .map(([lng, lat]) => ({ lat, lng }));
    return pts.length >= 2 ? [pts] : [];
  }
  if (g.type === 'MultiLineString' && Array.isArray(g.coordinates)) {
    const paths: Array<Array<{ lat: number; lng: number }>> = [];
    for (const line of g.coordinates) {
      if (!Array.isArray(line)) continue;
      const pts = line
        .filter((c): c is [number, number] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
        .map(([lng, lat]) => ({ lat, lng }));
      if (pts.length >= 2) paths.push(pts);
    }
    return paths;
  }
  return [];
}

function extractQuartier(displayName: string | undefined): string | null {
  if (!displayName) return null;
  const parts = displayName.split(',').map((p) => p.trim());
  // Typical format: "Rue de Paris, Notre Dame, Le Havre, Seine-Maritime, Normandie, France métropolitaine"
  const leHavreIndex = parts.findIndex((p) => p.toLowerCase() === 'le havre');
  if (leHavreIndex > 1) {
    const candidate = parts[leHavreIndex - 1];
    if (candidate && candidate.length > 1 && candidate.length < 48) {
      return candidate;
    }
  }
  return null;
}

async function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Free & unlimited official French Government Base Adresse Nationale (BAN) reverse geocoding
  app.get('/api/reverse-street', async (req, res) => {
    const lat = parseCoord(req.query.lat);
    const lng = parseCoord(req.query.lng);
    if (lat === null || lng === null || lat < 49.0 || lat > 50.0 || lng < -0.5 || lng > 0.8) {
      res.status(400).json({ error: 'Coordonnées invalides ou hors secteur du Havre.' });
      return;
    }

    const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = getCached(reverseCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const banUrl = new URL('https://api-adresse.data.gouv.fr/reverse/');
      banUrl.searchParams.set('lon', String(lng));
      banUrl.searchParams.set('lat', String(lat));
      banUrl.searchParams.set('type', 'street');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(banUrl.toString(), { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) {
        res.status(502).json({ error: 'Service adresse temporairement indisponible.' });
        return;
      }

      const data = (await response.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            id?: string;
            name?: string;
            postcode?: string;
            citycode?: string;
            city?: string;
            distance?: number;
            importance?: number;
          };
        }>;
      };

      const feature = data.features?.[0];
      if (!feature?.properties?.name || !feature.geometry?.coordinates) {
        const emptyResult = { found: false, street: null };
        setBoundedCache(reverseCache, cacheKey, emptyResult);
        res.json(emptyResult);
        return;
      }

      const props = feature.properties;
      const [lon, sLat] = feature.geometry.coordinates;
      const payload = {
        found: true,
        street: {
          id: props.id || `${props.name}-${props.postcode || ''}`,
          name: props.name,
          postcode: props.postcode || '76600',
          city: props.city || 'Le Havre',
          citycode: props.citycode || '',
          lat: Number(sLat.toFixed(6)),
          lng: Number(lon.toFixed(6)),
          distance: typeof props.distance === 'number' ? Math.round(props.distance) : null,
          importance: typeof props.importance === 'number' ? Number(props.importance.toFixed(4)) : 0,
        },
      };

      setBoundedCache(reverseCache, cacheKey, payload);
      res.json(payload);
    } catch {
      res.status(504).json({ error: 'Impossible de contacter le service d’adresses.' });
    }
  });

  // Helper to normalize French street names for accurate multi-segment matching
  function normalizeStreetName(raw: string): string {
    return raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Free street line geometry & quartier lookup via OpenStreetMap Nominatim (cached + rate-limited)
  app.get('/api/street-geometry', async (req, res) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    const rawPostcode = typeof req.query.postcode === 'string' ? req.query.postcode.trim() : '';
    const rawCity =
      typeof req.query.city === 'string' && req.query.city.trim().length > 0
        ? req.query.city.trim().slice(0, 80)
        : 'Le Havre';
    if (!rawName || rawName.length > 120) {
      res.status(400).json({ error: 'Nom de rue manquant.' });
      return;
    }

    const cacheKey = `v2:${rawName.toLowerCase()}|${rawCity.toLowerCase()}|${rawPostcode}`;
    const cached = getCached(geometryCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const now = Date.now();
    const waitMs = Math.max(0, 1050 - (now - lastNominatimCall));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimCall = Date.now();

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('street', rawName);
      url.searchParams.set('city', rawCity);
      url.searchParams.set('country', 'France');
      url.searchParams.set('format', 'json');
      url.searchParams.set('polygon_geojson', '1');
      url.searchParams.set('dedupe', '0');
      url.searchParams.set('limit', '50');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6500);
      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'RuesDuHavreApp/1.0 (outil pedagogique pompiers)',
          'Accept-Language': 'fr',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        res.json({ paths: [], quartier: null });
        return;
      }

      const results = (await response.json()) as Array<{
        class?: string;
        name?: string;
        display_name?: string;
        geojson?: unknown;
      }>;

      const targetNorm = normalizeStreetName(rawName);
      const isInMetro = (pt: { lat: number; lng: number }) =>
        pt.lat >= 49.44 && pt.lat <= 49.57 && pt.lng >= 0.04 && pt.lng <= 0.28;

      const collect = (requireExactName: boolean) => {
        const collected: Array<Array<{ lat: number; lng: number }>> = [];
        const seen = new Set<string>();
        let foundQuartier: string | null = null;

        for (const item of results) {
          if (item.class && item.class !== 'highway') continue;
          if (requireExactName && item.name) {
            const itemNorm = normalizeStreetName(item.name);
            if (itemNorm !== targetNorm) continue;
          }
          if (!foundQuartier) foundQuartier = extractQuartier(item.display_name);
          const extracted = extractPathsFromGeoJson(item.geojson);
          for (const p of extracted) {
            if (!p.some(isInMetro)) continue;
            const first = p[0];
            const last = p[p.length - 1];
            const sig = `${first.lat.toFixed(5)},${first.lng.toFixed(5)}-${last.lat.toFixed(5)},${last.lng.toFixed(5)}-${p.length}`;
            const revSig = `${last.lat.toFixed(5)},${last.lng.toFixed(5)}-${first.lat.toFixed(5)},${first.lng.toFixed(5)}-${p.length}`;
            if (seen.has(sig) || seen.has(revSig)) continue;
            seen.add(sig);
            collected.push(p);
          }
        }
        return { collected, foundQuartier };
      };

      let { collected: paths, foundQuartier: quartier } = collect(true);
      if (paths.length === 0) {
        ({ collected: paths, foundQuartier: quartier } = collect(false));
      }

      const payload = { paths: paths.slice(0, 80), quartier };
      setBoundedCache(geometryCache, cacheKey, payload);
      res.json(payload);
    } catch {
      res.json({ paths: [], quartier: null });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-ws',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs') || id.endsWith('/@vite/client')) {
              return code
                .replace(
                  'await wsTransport.connect(handlers);',
                  'return; /* HMR WebSocket disabled behind HTTPS proxy */'
                )
                .replace('wsTransport.send(data);', 'return;')
                .replace('await wsTransport.disconnect();', 'return;');
            }
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rues du Havre server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
