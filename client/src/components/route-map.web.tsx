import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import L from 'leaflet';
import { ensureLeafletStyles } from './map/leaflet-styles.web';
import { MapStatus } from '@/components/map/map-status';
import { useLayout } from '@/hooks/use-layout';
import { prepareRouteMap, safeColor, splitPath, type PreparedRouteMap } from '@/lib/map';
import { colors, fonts, mapColors } from '@/theme';
import type { MapPoint, RouteMapProps } from './map/types';

export type { MapPoint, RouteMapProps } from './map/types';
type ReadyMap = Extract<PreparedRouteMap, { status: 'ready' }>;
// OpenStreetMap raster tiles, tinted towards the design's map palette (land,
// parks, water, white streets) by the `.trasa-tiles` filter. Raster tiles
// cannot be recoloured exactly; a vector style would be needed for that.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const EDGE = 48;
const MARKER = 36;
const CURRENT = 46;
const HALO = 12;

function markerIcon(point: MapPoint, current: boolean): L.DivIcon {
  const fill = safeColor(point.color, colors.text);
  const size = current ? CURRENT : MARKER;
  const outer = current ? size + HALO * 2 : size;
  // position has already passed the integer guard and the colour the hex
  // guard; no API text enters HTML.
  const disc = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${fill};
    border:3px solid ${colors.text};box-sizing:border-box;display:flex;align-items:center;justify-content:center;
    font:700 ${current ? 17 : 14}px ${fonts.bold},system-ui,sans-serif;color:#fff">${point.position}</div>`;
  return L.divIcon({
    className: '',
    iconSize: [outer, outer],
    iconAnchor: [outer / 2, outer / 2],
    html: current
      ? `<div style="width:${outer}px;height:${outer}px;border-radius:50%;background:${fill}40;
          display:flex;align-items:center;justify-content:center">${disc}</div>`
      : disc,
  });
}

/** Web deliberately keeps Leaflet; only backend geometry supplies the route line. */
export function RouteMap(props: RouteMapProps) {
  const data = useMemo(
    () => prepareRouteMap(props.points, props.geometry),
    [props.points, props.geometry],
  );
  const [attempt, setAttempt] = useState(0);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: mapColors.land }, props.style]}>
      {data.status !== 'ready' ? (
        <MapStatus status={data.status} />
      ) : (
        <WebMap
          key={attempt}
          {...props}
          data={data}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      )}
    </View>
  );
}

function WebMap(props: RouteMapProps & { data: ReadyMap; onRetry: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setLoaded(true), []);
  const onFailure = useCallback(() => setFailed(true), []);
  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(onFailure, 20_000);
    return () => clearTimeout(timer);
  }, [loaded, failed, onFailure]);
  if (failed) return <MapStatus status="load-error" onRetry={props.onRetry} />;
  return (
    <View style={{ flex: 1 }}>
      <LeafletCanvas {...props} onReady={onReady} onFailure={onFailure} />
      {!loaded ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <MapStatus status="loading" />
        </View>
      ) : null}
    </View>
  );
}

function LeafletCanvas({
  data,
  interactive = true,
  focusedId = null,
  currentId = null,
  onSelect,
  inset,
  fitKey = 0,
  onReady,
  onFailure,
}: RouteMapProps & { data: ReadyMap; onReady: () => void; onFailure: () => void }) {
  const showZoom = useLayout().isDesktop;
  const [mapReady, setMapReady] = useState(false);
  const containerRef = useRef<ViewInstance>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fitRef = useRef<(animate: boolean) => void>(() => undefined);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const element = containerRef.current as unknown as HTMLElement | null;
    if (!element) return;
    let map: L.Map | undefined;
    let observer: ResizeObserver | undefined;
    let cancelled = false;
    void ensureLeafletStyles()
      .then(() => {
        if (cancelled) return;
        try {
          map = L.map(element, {
            zoomControl: false,
            zoomSnap: 0.25,
            zoomDelta: 0.5,
            dragging: interactive,
            scrollWheelZoom: interactive,
            doubleClickZoom: interactive,
            touchZoom: interactive,
            keyboard: interactive,
            attributionControl: true,
          });
          L.tileLayer(TILE_URL, {
            attribution: ATTRIBUTION,
            maxZoom: 19,
            className: 'trasa-tiles',
          })
            .on('load', onReady)
            .on('tileerror', onFailure)
            .addTo(map);
          if (interactive && showZoom) L.control.zoom({ position: 'bottomright' }).addTo(map);
          map.attributionControl.setPrefix(false);
          layerRef.current = L.layerGroup().addTo(map);
          mapRef.current = map;
          let fitted = false;
          observer = new ResizeObserver(() => {
            map?.invalidateSize();
            if (!fitted && element.clientHeight > 0) {
              fitted = true;
              fitRef.current(false);
            }
          });
          observer.observe(element);
          setMapReady(true);
        } catch {
          onFailure();
        }
      })
      .catch(onFailure);
    return () => {
      cancelled = true;
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // Interactivity and zoom-control placement are fixed for this map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const toLatLngs = (coordinates: [number, number][]) =>
      coordinates.map(([longitude, latitude]) => L.latLng(latitude, longitude));
    const { walked, ahead } = splitPath(
      data.geometry.coordinates,
      data.points.find((point) => point.id === currentId),
    );
    if (walked.length > 1) {
      L.polyline(toLatLngs(walked), { color: colors.text, weight: 6, lineJoin: 'round' }).addTo(layer);
    }
    L.polyline(toLatLngs(ahead), {
      color: colors.text,
      weight: 5,
      lineCap: 'butt',
      dashArray: '12 9',
    }).addTo(layer);
    for (const point of data.points) {
      const current = point.id === currentId;
      L.marker([point.latitude, point.longitude], {
        icon: markerIcon(point, current),
        title: `${point.position}. ${point.name}`,
        keyboard: true,
        zIndexOffset: current ? 1000 : 0,
      })
        .on('click', () => onSelectRef.current?.(point))
        .addTo(layer);
    }
  }, [data, currentId, mapReady]);

  useEffect(() => {
    fitRef.current = (animate) => {
      const map = mapRef.current;
      if (!map) return;
      const { ne, sw } = data.bounds;
      map.fitBounds(
        [
          [sw[1], sw[0]],
          [ne[1], ne[0]],
        ],
        {
          paddingTopLeft: L.point(EDGE + (inset?.left ?? 0), EDGE + (inset?.top ?? 0)),
          paddingBottomRight: L.point(EDGE + (inset?.right ?? 0), EDGE + (inset?.bottom ?? 0)),
          maxZoom: 16,
          animate,
        },
      );
    };
  }, [mapReady, data.bounds, inset?.top, inset?.right, inset?.bottom, inset?.left]);
  useEffect(() => {
    fitRef.current(fitKey > 0);
  }, [mapReady, fitKey, data.bounds]);
  useEffect(() => {
    const point = data.points.find((item) => item.id === focusedId);
    const map = mapRef.current;
    if (map && point)
      map.flyTo([point.latitude, point.longitude], Math.max(map.getZoom(), 16), { duration: 0.6 });
  }, [mapReady, focusedId, data.points]);

  return (
    <View ref={containerRef} style={{ flex: 1, backgroundColor: mapColors.land, zIndex: 0 }} />
  );
}
