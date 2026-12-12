import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapStatus } from '@/components/map/map-status';
import { useLayout } from '@/hooks/use-layout';
import { prepareRouteMap, type PreparedRouteMap } from '@/lib/map';
import { colors, categoryPalette, fonts, HIT_SLOP_SIZE } from '@/theme';
import type { MapPoint, RouteMapProps } from './map/types';

export type { MapPoint, RouteMapProps } from './map/types';
type ReadyMap = Extract<PreparedRouteMap, { status: 'ready' }>;
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const EDGE = 48;

function markerIcon(point: MapPoint, focused: boolean): L.DivIcon {
  const size = focused ? 40 : 32;
  const target = Math.max(size, HIT_SLOP_SIZE);
  return L.divIcon({
    className: '', iconSize: [target, target], iconAnchor: [target / 2, target / 2],
    // position has already passed the integer guard; no API text enters HTML.
    html: `<div style="width:${target}px;height:${target}px;display:flex;align-items:center;justify-content:center"><div style="width:${size}px;height:${size}px;border-radius:50%;background:${point.categoryIds?.[0] ? categoryPalette[point.categoryIds[0]].marker : colors.accent};
      border:2px solid ${colors.surface};box-sizing:border-box;display:flex;align-items:center;justify-content:center;
      font:600 ${Math.round(size * 0.44)}px ${fonts.semibold},system-ui,sans-serif;color:${colors.onAccent};
      box-shadow:0 4px 12px rgba(41,41,41,0.18)">${point.position}</div></div>`,
  });
}

/** Web deliberately keeps Leaflet; only backend geometry supplies the route line. */
export function RouteMap(props: RouteMapProps) {
  const data = useMemo(() => prepareRouteMap(props.points, props.geometry), [props.points, props.geometry]);
  const [attempt, setAttempt] = useState(0);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.surfaceMuted }, props.style]}>
      {data.status !== 'ready' ? <MapStatus status={data.status} />
        : <WebMap key={attempt} {...props} data={data} onRetry={() => setAttempt((value) => value + 1)} />}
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
      {!loaded ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><MapStatus status="loading" /></View> : null}
    </View>
  );
}

function LeafletCanvas({
  data, interactive = true, focusedId = null, onSelect, inset, fitKey = 0, onReady, onFailure,
}: RouteMapProps & { data: ReadyMap; onReady: () => void; onFailure: () => void }) {
  const showZoom = useLayout().isDesktop;
  const containerRef = useRef<ViewInstance>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fitRef = useRef<(animate: boolean) => void>(() => undefined);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    const element = containerRef.current as unknown as HTMLElement | null;
    if (!element) return;
    let map: L.Map | undefined;
    let observer: ResizeObserver | undefined;
    try {
      map = L.map(element, {
        zoomControl: false, zoomSnap: 0.25, zoomDelta: 0.5,
        dragging: interactive, scrollWheelZoom: interactive, doubleClickZoom: interactive,
        touchZoom: interactive, keyboard: interactive, attributionControl: true,
      });
      L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19, className: 'trasa-tiles' })
        .on('load', onReady).on('tileerror', onFailure).addTo(map);
      if (interactive && showZoom) L.control.zoom({ position: 'bottomright' }).addTo(map);
      map.attributionControl.setPrefix(false);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      let fitted = false;
      observer = new ResizeObserver(() => {
        map?.invalidateSize();
        if (!fitted && element.clientHeight > 0) { fitted = true; fitRef.current(false); }
      });
      observer.observe(element);
    } catch {
      onFailure();
    }
    return () => {
      observer?.disconnect(); map?.stop(); map?.remove(); mapRef.current = null; layerRef.current = null;
    };
    // Interactivity and zoom-control placement are fixed for this map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const path = data.geometry.coordinates.map(([longitude, latitude]) => L.latLng(latitude, longitude));
    L.polyline(path, { color: colors.accent, weight: 5, lineCap: 'round' }).addTo(layer);
    for (const point of data.points) {
      L.marker([point.latitude, point.longitude], {
        icon: markerIcon(point, point.id === focusedId), title: `${point.position}. ${point.name}`,
        keyboard: true, zIndexOffset: point.id === focusedId ? 1000 : 0,
      }).on('click', () => onSelectRef.current?.(point)).addTo(layer);
    }
  }, [data, focusedId]);

  useEffect(() => {
    fitRef.current = (animate) => {
      const map = mapRef.current;
      if (!map || !map.getContainer().clientWidth || !map.getContainer().clientHeight) return;
      const { ne, sw } = data.bounds;
      map.fitBounds([[sw[1], sw[0]], [ne[1], ne[0]]], {
        paddingTopLeft: L.point(EDGE + (inset?.left ?? 0), EDGE + (inset?.top ?? 0)),
        paddingBottomRight: L.point(EDGE + (inset?.right ?? 0), EDGE + (inset?.bottom ?? 0)),
        maxZoom: 16, animate,
      });
    };
  }, [data.bounds, inset?.top, inset?.right, inset?.bottom, inset?.left]);
  useEffect(() => {
    fitRef.current(fitKey > 0);
    // Keep provider credit above the active-route sheet, including long translations.
    const credit = mapRef.current?.attributionControl.getContainer();
    if (credit) credit.style.marginBottom = `${inset?.bottom ?? 0}px`;
  }, [fitKey, data.bounds, inset?.top, inset?.right, inset?.bottom, inset?.left]);
  useEffect(() => {
    const point = data.points.find((item) => item.id === focusedId);
    const map = mapRef.current;
    // A stack transition can hide the map while sheet layout updates are queued.
    // Leaflet cannot project an animated camera into a zero-sized viewport.
    if (map && point && map.getContainer().clientWidth > 0 && map.getContainer().clientHeight > 0 && Number.isFinite(map.getZoom())) {
      const zoom = Math.max(map.getZoom(), 16);
      const offset = L.point(((inset?.right ?? 0) - (inset?.left ?? 0)) / 2,
        ((inset?.bottom ?? 0) - (inset?.top ?? 0)) / 2);
      const center = map.unproject(map.project([point.latitude, point.longitude], zoom).add(offset), zoom);
      map.flyTo(center, zoom, { duration: 0.6 });
      return () => { map.stop(); };
    }
  }, [focusedId, data.points, inset?.top, inset?.right, inset?.bottom, inset?.left]);

  return <View ref={containerRef} style={{ flex: 1, backgroundColor: colors.surfaceMuted, zIndex: 0 }} />;
}
