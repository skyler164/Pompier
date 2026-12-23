import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  LatLngLiteral,
  MapLayerType,
  StreetGeometry,
  StreetRecord,
} from '../types/streets';
import {
  applyHavreAtlasStyling,
  OPENFREEMAP_STYLE_URL,
  SATELLITE_RASTER_STYLE,
  toggleRoadLabels,
} from '../utils/mapStyles';
import {
  getFarthestEndpoints,
  LE_HAVRE_CENTER,
  LE_HAVRE_DEFAULT_ZOOM,
  type PathBounds,
} from '../utils/streetLogic';

// Use explicit module worker URL served from /public so Vite pre-bundling never breaks workers
if (typeof window !== 'undefined') {
  maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
}

export interface MapFocusTarget {
  center: LatLngLiteral;
  zoom?: number;
  bounds?: PathBounds | null;
  maxZoom?: number;
  nonce: number;
}

interface HavreMapCanvasProps {
  hideLabels: boolean;
  mapLayer: MapLayerType;
  selectedStreet: StreetRecord | null;
  selectedGeometry: StreetGeometry | null;
  clickPoint: LatLngLiteral | null;
  guessPoint: LatLngLiteral | null;
  showPinAsMystery: boolean;
  showTargetPin: boolean;
  focusTarget: MapFocusTarget | null;
  isLocateWaiting: boolean;
  panelOpen: boolean;
  onMapClick: (latLng: LatLngLiteral) => void;
}

// MapLibre renders 512px vector tiles, so zoom level Z in Google Maps (256px) equals Z - 1 in MapLibre
const toMlZoom = (googleStyleZoom: number) => Math.max(9.5, googleStyleZoom - 1);

const EMPTY_FC = {
  type: 'FeatureCollection' as const,
  features: [],
};

function buildOverlaySources(map: maplibregl.Map) {
  const sourceIds = [
    'hl-street-lines',
    'hl-street-endpoints',
    'hl-target-point',
    'hl-guess-point',
    'hl-connector-line',
  ];
  for (const id of sourceIds) {
    if (!map.getSource(id)) {
      map.addSource(id, { type: 'geojson', data: EMPTY_FC });
    }
  }

  if (!map.getLayer('hl-street-glow')) {
    map.addLayer({
      id: 'hl-street-glow',
      type: 'line',
      source: 'hl-street-lines',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#b31814',
        'line-opacity': 0.24,
        'line-width': 18,
      },
    });
  }
  if (!map.getLayer('hl-street-casing')) {
    map.addLayer({
      id: 'hl-street-casing',
      type: 'line',
      source: 'hl-street-lines',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-opacity': 0.96,
        'line-width': 11,
      },
    });
  }
  if (!map.getLayer('hl-street-main')) {
    map.addLayer({
      id: 'hl-street-main',
      type: 'line',
      source: 'hl-street-lines',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#dc2626',
        'line-opacity': 1,
        'line-width': 6,
      },
    });
  }

  if (!map.getLayer('hl-connector-layer')) {
    map.addLayer({
      id: 'hl-connector-layer',
      type: 'line',
      source: 'hl-connector-line',
      paint: {
        'line-color': '#334155',
        'line-opacity': 0.8,
        'line-width': 2.5,
        'line-dasharray': [2, 2],
      },
    });
  }

  if (!map.getLayer('hl-target-circle')) {
    map.addLayer({
      id: 'hl-target-circle',
      type: 'circle',
      source: 'hl-target-point',
      paint: {
        'circle-radius': ['get', 'radius'],
        'circle-color': '#b31814',
        'circle-opacity': ['get', 'fillOpacity'],
        'circle-stroke-color': '#b31814',
        'circle-stroke-width': 3,
        'circle-stroke-opacity': 0.95,
      },
    });
  }

  if (!map.getLayer('hl-endpoints-circle')) {
    map.addLayer({
      id: 'hl-endpoints-circle',
      type: 'circle',
      source: 'hl-street-endpoints',
      paint: {
        'circle-radius': 5.5,
        'circle-color': '#b31814',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2.5,
      },
    });
  }

  if (!map.getLayer('hl-guess-circle')) {
    map.addLayer({
      id: 'hl-guess-circle',
      type: 'circle',
      source: 'hl-guess-point',
      paint: {
        'circle-radius': 8,
        'circle-color': '#3b82f6',
        'circle-opacity': 0.55,
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 2.5,
      },
    });
  }
}

function syncOverlayData(
  map: maplibregl.Map,
  selectedStreet: StreetRecord | null,
  selectedGeometry: StreetGeometry | null,
  clickPoint: LatLngLiteral | null,
  guessPoint: LatLngLiteral | null,
  showPinAsMystery: boolean,
  showTargetPin: boolean
) {
  const streetSource = map.getSource('hl-street-lines') as maplibregl.GeoJSONSource | undefined;
  const endpointsSource = map.getSource('hl-street-endpoints') as
    | maplibregl.GeoJSONSource
    | undefined;
  const targetSource = map.getSource('hl-target-point') as maplibregl.GeoJSONSource | undefined;
  const guessSource = map.getSource('hl-guess-point') as maplibregl.GeoJSONSource | undefined;
  const connectorSource = map.getSource('hl-connector-line') as
    | maplibregl.GeoJSONSource
    | undefined;

  if (!streetSource || !endpointsSource || !targetSource || !guessSource || !connectorSource) {
    return;
  }

  const hasFullPath =
    showTargetPin && !!selectedGeometry && selectedGeometry.paths.length > 0;

  if (hasFullPath && selectedGeometry) {
    const validPaths = selectedGeometry.paths.filter((p) => p.length >= 2);
    streetSource.setData({
      type: 'FeatureCollection',
      features: validPaths.map((p) => ({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: p.map((pt) => [pt.lng, pt.lat]),
        },
      })),
    });

    const endpoints = getFarthestEndpoints(validPaths);
    endpointsSource.setData({
      type: 'FeatureCollection',
      features: endpoints
        ? endpoints.map((pt) => ({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [pt.lng, pt.lat],
            },
          }))
        : [],
    });
  } else {
    streetSource.setData(EMPTY_FC);
    endpointsSource.setData(EMPTY_FC);
  }

  const targetPos = showTargetPin
    ? selectedStreet
      ? { lat: selectedStreet.lat, lng: selectedStreet.lng }
      : clickPoint
    : null;

  if (targetPos) {
    targetSource.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            radius: showPinAsMystery ? (hasFullPath ? 8 : 11) : hasFullPath ? 6 : 9,
            fillOpacity: hasFullPath ? 0.16 : 0.25,
          },
          geometry: {
            type: 'Point',
            coordinates: [targetPos.lng, targetPos.lat],
          },
        },
      ],
    });
  } else {
    targetSource.setData(EMPTY_FC);
  }

  if (guessPoint) {
    guessSource.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Point',
            coordinates: [guessPoint.lng, guessPoint.lat],
          },
        },
      ],
    });
  } else {
    guessSource.setData(EMPTY_FC);
  }

  if (guessPoint && showTargetPin && selectedStreet) {
    connectorSource.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [guessPoint.lng, guessPoint.lat],
              [selectedStreet.lng, selectedStreet.lat],
            ],
          },
        },
      ],
    });
  } else {
    connectorSource.setData(EMPTY_FC);
  }
}

export const HavreMapCanvas: React.FC<HavreMapCanvasProps> = ({
  hideLabels,
  mapLayer,
  selectedStreet,
  selectedGeometry,
  clickPoint,
  guessPoint,
  showPinAsMystery,
  showTargetPin,
  focusTarget,
  isLocateWaiting,
  panelOpen,
  onMapClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const lastNonceRef = useRef<number>(-1);
  const currentLayerRef = useRef<MapLayerType>(mapLayer);

  // Keep latest props in refs for style.load callbacks and click handlers
  const propsRef = useRef({
    hideLabels,
    mapLayer,
    selectedStreet,
    selectedGeometry,
    clickPoint,
    guessPoint,
    showPinAsMystery,
    showTargetPin,
    onMapClick,
  });
  propsRef.current = {
    hideLabels,
    mapLayer,
    selectedStreet,
    selectedGeometry,
    clickPoint,
    guessPoint,
    showPinAsMystery,
    showTargetPin,
    onMapClick,
  };

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: mapLayer === 'hybrid' ? SATELLITE_RASTER_STYLE : OPENFREEMAP_STYLE_URL,
      center: [LE_HAVRE_CENTER.lng, LE_HAVRE_CENTER.lat],
      zoom: toMlZoom(LE_HAVRE_DEFAULT_ZOOM),
      minZoom: 10,
      maxZoom: 19,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: 'OpenStreetMap · OpenFreeMap',
      }),
      'bottom-right'
    );

    const setupStyle = () => {
      const p = propsRef.current;
      if (p.mapLayer === 'roadmap') {
        applyHavreAtlasStyling(map, p.hideLabels);
      }
      buildOverlaySources(map);
      syncOverlayData(
        map,
        p.selectedStreet,
        p.selectedGeometry,
        p.clickPoint,
        p.guessPoint,
        p.showPinAsMystery,
        p.showTargetPin
      );
    };

    map.on('style.load', setupStyle);

    map.on('click', (e) => {
      propsRef.current.onMapClick({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });

    mapRef.current = map;

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update cursor style when waiting for a locate-quiz click
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = isLocateWaiting ? 'crosshair' : 'pointer';
  }, [isLocateWaiting]);

  // Switch between roadmap (OpenFreeMap vector) and satellite (Esri World Imagery)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (currentLayerRef.current === mapLayer) return;
    currentLayerRef.current = mapLayer;
    map.setStyle(mapLayer === 'hybrid' ? SATELLITE_RASTER_STYLE : OPENFREEMAP_STYLE_URL);
  }, [mapLayer]);

  // Instant blind/explore road-label toggle (zero tile reload!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapLayer !== 'roadmap') return;
    if (!map.isStyleLoaded()) return;
    toggleRoadLabels(map, hideLabels);
  }, [hideLabels, mapLayer]);

  // Sync GeoJSON highlight layers whenever selection or geometry updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    buildOverlaySources(map);
    syncOverlayData(
      map,
      selectedStreet,
      selectedGeometry,
      clickPoint,
      guessPoint,
      showPinAsMystery,
      showTargetPin
    );
  }, [
    selectedStreet,
    selectedGeometry,
    clickPoint,
    guessPoint,
    showPinAsMystery,
    showTargetPin,
  ]);

  // Custom HTML street plaque / mystery '?' marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (!showTargetPin || !selectedStreet) return;

    const clickIsNearStreet =
      !!clickPoint &&
      (typeof selectedStreet.distance === 'number' ? selectedStreet.distance <= 35 : true);
    const anchorPos =
      clickIsNearStreet && !showPinAsMystery
        ? clickPoint!
        : { lat: selectedStreet.lat, lng: selectedStreet.lng };
    const text = showPinAsMystery ? '?' : selectedStreet.name;

    const wrapper = document.createElement('div');
    wrapper.style.pointerEvents = 'none';
    wrapper.style.transform = 'translateY(-10px)';

    const card = document.createElement('div');
    if (showPinAsMystery) {
      card.className =
        'animate-mystery-pulse flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#dc2626] to-[#991b1b] font-display text-lg font-bold text-white shadow-xl';
      card.textContent = text;
    } else {
      card.className =
        'whitespace-nowrap rounded-lg border border-white/30 bg-gradient-to-br from-[#0c1d3a] to-[#17325e] px-3 py-1.5 font-display text-xs font-bold tracking-tight text-white shadow-[0_10px_28px_-6px_rgba(12,29,58,0.55)] ring-2 ring-[#0c1d3a]';
      const accent = document.createElement('span');
      accent.className = 'mr-1.5 inline-block h-2 w-2 rounded-full bg-[#f87171] align-middle shadow-[0_0_6px_rgba(248,113,113,0.9)]';
      card.appendChild(accent);
      const span = document.createElement('span');
      span.textContent = text;
      card.appendChild(span);
    }

    const tail = document.createElement('div');
    tail.className = 'mx-auto h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent';
    tail.style.borderTopColor = showPinAsMystery ? '#991b1b' : '#0c1d3a';

    wrapper.appendChild(card);
    wrapper.appendChild(tail);

    markerRef.current = new maplibregl.Marker({
      element: wrapper,
      anchor: 'bottom',
    })
      .setLngLat([anchorPos.lng, anchorPos.lat])
      .addTo(map);

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
    };
  }, [selectedStreet, clickPoint, showPinAsMystery, showTargetPin]);

  // Smooth camera framing when focusTarget changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    if (lastNonceRef.current === focusTarget.nonce) return;
    lastNonceRef.current = focusTarget.nonce;

    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;

    if (focusTarget.bounds) {
      const padding = isDesktop
        ? {
            top: 90,
            right: 90,
            bottom: 90,
            left: panelOpen ? 440 : 90,
          }
        : {
            top: 96,
            right: 68,
            bottom: 290,
            left: 52,
          };
      map.fitBounds(
        [
          [focusTarget.bounds.west, focusTarget.bounds.south],
          [focusTarget.bounds.east, focusTarget.bounds.north],
        ],
        {
          padding,
          maxZoom: toMlZoom(focusTarget.maxZoom ?? 16),
          duration: 500,
        }
      );
      return;
    }

    const offset: [number, number] = isDesktop
      ? panelOpen
        ? [170, 0]
        : [0, 0]
      : [0, -110];

    map.easeTo({
      center: [focusTarget.center.lng, focusTarget.center.lat],
      zoom:
        typeof focusTarget.zoom === 'number'
          ? toMlZoom(focusTarget.zoom)
          : map.getZoom(),
      offset,
      duration: 450,
    });
  }, [focusTarget, panelOpen]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full bg-[#f4f1ea]"
      data-testid="havre-map-container"
      data-blind-mode={hideLabels ? 'true' : 'false'}
      data-map-engine="openstreetmap-maplibre"
    />
  );
};
