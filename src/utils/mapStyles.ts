import type { StyleSpecification, Map as MapLibreMap, FilterSpecification } from 'maplibre-gl';

// 100% free, unlimited, no-key vector map powered by OpenStreetMap via OpenFreeMap
export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

// Free, no-key satellite imagery powered by Esri World Imagery
export const SATELLITE_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    {
      id: 'esri-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      minzoom: 0,
      maxzoom: 22,
    },
  ],
};

// All OpenFreeMap street/road name & shield layers hidden in blind training mode
export const ROAD_LABEL_LAYER_IDS = [
  'highway-name-path',
  'highway-name-minor',
  'highway-name-major',
  'highway-shield-non-us',
  'highway-shield-us-interstate',
  'road_shield_us',
];

// Helpful real-world orientation landmarks kept visible while hiding commercial shops
const LANDMARK_POI_CLASSES = [
  'park',
  'hospital',
  'clinic',
  'fire_station',
  'police',
  'town_hall',
  'place_of_worship',
  'museum',
  'attraction',
  'monument',
  'castle',
  'library',
  'stadium',
  'harbor',
  'beach',
  'swimming_pool',
  'garden',
  'cemetery',
];

function safeSetPaint(
  map: MapLibreMap,
  layerId: string,
  prop: Parameters<MapLibreMap['setPaintProperty']>[1],
  value: unknown
) {
  if (map.getLayer(layerId)) {
    try {
      map.setPaintProperty(layerId, prop, value as never);
    } catch {
      // Ignore incompatible style property variations across tile versions
    }
  }
}

function safeSetLayout(
  map: MapLibreMap,
  layerId: string,
  prop: Parameters<MapLibreMap['setLayoutProperty']>[1],
  value: unknown
) {
  if (map.getLayer(layerId)) {
    try {
      map.setLayoutProperty(layerId, prop, value as never);
    } catch {
      // Ignore incompatible layout property variations
    }
  }
}

/**
 * Applies crisp firefighter-atlas styling on top of the OpenFreeMap vector style:
 * - High-contrast road hierarchy (white local streets w/ slate casing, golden avenues, orange trunks)
 * - Slate city blocks & flat buildings so every street corridor stands out clearly
 * - Keeps cities, towns, quartiers, parks, hospitals, and major landmarks visible
 * - Strictly hides road/street names when hideLabels is true
 */
export function applyHavreAtlasStyling(map: MapLibreMap, hideLabels: boolean): void {
  // Disable 3D building extrusions so streets stay legible and mobile/CPU rendering is silky smooth
  safeSetLayout(map, 'building-3d', 'visibility', 'none');

  // Warm French maritime atlas palette (ivory paper, limestone architecture, Normandy greens, Atlantic azure)
  safeSetPaint(map, 'background', 'background-color', '#f4f1ea');
  safeSetPaint(map, 'landuse_residential', 'fill-color', '#ebe6dc');
  safeSetPaint(map, 'landuse_hospital', 'fill-color', '#fce7e7');
  safeSetPaint(map, 'landuse_school', 'fill-color', '#f0eadf');
  safeSetPaint(map, 'landuse_cemetery', 'fill-color', '#d8ead2');
  safeSetPaint(map, 'landcover_sand', 'fill-color', '#f3e3be');
  safeSetPaint(map, 'building', 'fill-color', '#ded7c8');
  safeSetPaint(map, 'building', 'fill-outline-color', '#cbc2b0');
  safeSetPaint(map, 'park', 'fill-color', '#cdebd3');
  safeSetPaint(map, 'park_outline', 'line-color', '#9cd4aa');
  safeSetPaint(map, 'landcover_wood', 'fill-color', '#b7e4c7');
  safeSetPaint(map, 'landcover_grass', 'fill-color', '#dcf2dc');
  safeSetPaint(map, 'water', 'fill-color', '#8ecae6');
  safeSetPaint(map, 'waterway_river', 'line-color', '#6fb8dc');

  // Muted railways so tracks never compete with streets
  for (const id of ['road_major_rail', 'road_transit_rail', 'bridge_major_rail', 'bridge_transit_rail']) {
    safeSetPaint(map, id, 'line-color', '#a3a8ae');
  }

  // Pedestrian streets & plazas
  for (const id of ['road_path_pedestrian', 'bridge_path_pedestrian']) {
    safeSetPaint(map, id, 'line-color', '#fbf9f3');
  }

  // Local / minor streets: crisp pure white with refined slate casing
  for (const id of ['road_minor_casing', 'bridge_street_casing', 'tunnel_street_casing']) {
    safeSetPaint(map, id, 'line-color', '#9aa5b1');
  }
  for (const id of ['road_minor', 'bridge_street', 'tunnel_minor']) {
    safeSetPaint(map, id, 'line-color', '#ffffff');
  }
  safeSetPaint(map, 'road_service_track_casing', 'line-color', '#b8c1cb');
  safeSetPaint(map, 'road_service_track', 'line-color', '#f8fafc');
  safeSetPaint(map, 'road_link_casing', 'line-color', '#9aa5b1');
  safeSetPaint(map, 'road_link', 'line-color', '#fde68a');

  // Boulevards & avenues (secondary / tertiary): rich sunny amber with warm ochre border
  for (const id of [
    'road_secondary_tertiary_casing',
    'bridge_secondary_tertiary_casing',
    'tunnel_secondary_tertiary_casing',
  ]) {
    safeSetPaint(map, id, 'line-color', '#c99313');
  }
  for (const id of [
    'road_secondary_tertiary',
    'bridge_secondary_tertiary',
    'tunnel_secondary_tertiary',
  ]) {
    safeSetPaint(map, id, 'line-color', '#fcd34d');
  }

  // Trunk & primary roads: vivid warm coral-tangerine with crisp rust border
  for (const id of [
    'road_trunk_primary_casing',
    'bridge_trunk_primary_casing',
    'tunnel_trunk_primary_casing',
  ]) {
    safeSetPaint(map, id, 'line-color', '#c2410c');
  }
  for (const id of [
    'road_trunk_primary',
    'bridge_trunk_primary',
    'tunnel_trunk_primary',
  ]) {
    safeSetPaint(map, id, 'line-color', '#fb923c');
  }

  // Motorways
  for (const id of ['road_motorway_casing', 'bridge_motorway_casing', 'tunnel_motorway_casing']) {
    safeSetPaint(map, id, 'line-color', '#9a3412');
  }
  for (const id of ['road_motorway', 'bridge_motorway', 'tunnel_motorway']) {
    safeSetPaint(map, id, 'line-color', '#f97316');
  }

  // City, town & quartier labels in deep maritime navy ink with soft ivory halo
  for (const id of ['label_city', 'label_city_capital', 'label_town', 'label_village', 'label_other']) {
    safeSetLayout(map, id, 'visibility', 'visible');
    safeSetPaint(map, id, 'text-color', '#0c1d3a');
    safeSetPaint(map, id, 'text-halo-color', 'rgba(255,255,255,0.95)');
    safeSetPaint(map, id, 'text-halo-width', 1.8);
  }

  // Water labels in calm deep cerulean
  for (const id of ['water_name_point_label', 'water_name_line_label', 'waterway_line_label']) {
    safeSetPaint(map, id, 'text-color', '#1e4e6e');
    safeSetPaint(map, id, 'text-halo-color', 'rgba(255,255,255,0.65)');
  }

  // Apply blind/explore visibility for road names and POIs
  toggleRoadLabels(map, hideLabels);
}

/**
 * Instantly toggles ONLY street/road names and noisy commercial POIs (zero tile reload!).
 */
export function toggleRoadLabels(map: MapLibreMap, hideLabels: boolean): void {
  const vis = hideLabels ? 'none' : 'visible';
  for (const id of [...ROAD_LABEL_LAYER_IDS, 'poi_transit']) {
    safeSetLayout(map, id, 'visibility', vis);
  }

  // Keep major orientation landmarks visible, hide noisy shops in blind training mode
  if (hideLabels) {
    safeSetLayout(map, 'poi_r20', 'visibility', 'none');
    const landmarkFilter = (minRank: number, maxRank?: number): FilterSpecification => {
      const conds: FilterSpecification[] = [
        ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
        ['>=', ['get', 'rank'], minRank],
        ['match', ['get', 'class'], LANDMARK_POI_CLASSES, true, false],
      ];
      if (typeof maxRank === 'number') {
        conds.splice(2, 0, ['<', ['get', 'rank'], maxRank]);
      }
      return ['all', ...conds] as FilterSpecification;
    };
    if (map.getLayer('poi_r1')) {
      try {
        map.setFilter('poi_r1', landmarkFilter(1, 7));
      } catch {
        // Ignore if layer schema changed
      }
    }
    if (map.getLayer('poi_r7')) {
      try {
        map.setFilter('poi_r7', landmarkFilter(7, 20));
      } catch {
        // Ignore if layer schema changed
      }
    }
  } else {
    safeSetLayout(map, 'poi_r20', 'visibility', 'visible');
    if (map.getLayer('poi_r1')) {
      try {
        map.setFilter('poi_r1', [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['>=', ['get', 'rank'], 1],
          ['<', ['get', 'rank'], 7],
        ]);
      } catch {
        // Ignore
      }
    }
    if (map.getLayer('poi_r7')) {
      try {
        map.setFilter('poi_r7', [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['>=', ['get', 'rank'], 7],
          ['<', ['get', 'rank'], 20],
        ]);
      } catch {
        // Ignore
      }
    }
  }
}
