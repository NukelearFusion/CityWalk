import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { Camera } from '@rnmapbox/maps';
import { StopMarker } from '@/components/route/stop-marker';
import { MapStatus } from '@/components/map/map-status';
import {
  mapboxTokenStatus, mapLoadingFailure, prepareRouteMap, splitPath,
  type PreparedRouteMap, type MapStatus as Status,
} from '@/lib/map';
import { useTheme } from '@/theme';
import type { RouteMapProps } from './map/types';

export type { MapPoint, RouteMapProps } from './map/types';
type MapboxSDK = typeof import('@rnmapbox/maps').default;
type ReadyMap = Extract<PreparedRouteMap, { status: 'ready' }>;
const EDGE = 48;
const PUBLIC_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();

export function RouteMap(props: RouteMapProps) {
  const data = useMemo(() => prepareRouteMap(props.points, props.geometry), [props.points, props.geometry]);
  const [attempt, setAttempt] = useState(0);
  const tokenStatus = mapboxTokenStatus(PUBLIC_TOKEN);
  return (
    <View style={[{ overflow: 'hidden' }, props.style]}>
      {data.status !== 'ready' ? <MapStatus status={data.status} />
        : Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? <MapStatus status="sdk-unavailable" />
        : tokenStatus ? <MapStatus status={tokenStatus} />
          : <NativeMap key={attempt} {...props} data={data} onRetry={() => setAttempt((value) => value + 1)} />}
    </View>
  );
}

/** Load native bindings only in a development/release build; Expo Go stays usable. */
function NativeMap(props: RouteMapProps & { data: ReadyMap; onRetry: () => void }) {
  const [sdk, setSDK] = useState<MapboxSDK | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState<Status | null>(null);
  useEffect(() => {
    let active = true;
    void import('@rnmapbox/maps').then(async ({ default: mapbox }) => {
      await mapbox.setAccessToken(PUBLIC_TOKEN!);
      if (active) setSDK(mapbox);
    }).catch(() => { if (active) setFailure('sdk-unavailable'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (loaded || failure) return;
    const timer = setTimeout(() => setFailure('load-error'), 20_000);
    return () => clearTimeout(timer);
  }, [loaded, failure]);

  if (failure) return <MapStatus status={failure} onRetry={props.onRetry} />;
  return (
    <View style={{ flex: 1 }}>
      {sdk ? (
        <MapBoundary onFailure={() => setFailure('sdk-unavailable')}>
          <MapboxCanvas {...props} sdk={sdk} onReady={() => setLoaded(true)}
            onFailure={(error) => setFailure(mapLoadingFailure(error))} />
        </MapBoundary>
      ) : null}
      {!loaded ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><MapStatus status="loading" /></View> : null}
    </View>
  );
}

function MapboxCanvas({
  sdk, data, interactive = true, focusedId = null, currentId = null, onSelect, inset, fitKey = 0, onReady, onFailure,
}: RouteMapProps & { sdk: MapboxSDK; data: ReadyMap; onReady: () => void; onFailure: (error: unknown) => void }) {
  const theme = useTheme();
  const camera = useRef<Camera>(null);
  const path = useMemo(
    () => splitPath(data.geometry.coordinates, data.points.find((point) => point.id === currentId)),
    [data, currentId],
  );
  const [styleReady, setStyleReady] = useState(false);
  const padding = useMemo(() => ({
    paddingTop: EDGE + (inset?.top ?? 0), paddingRight: EDGE + (inset?.right ?? 0),
    paddingBottom: EDGE + (inset?.bottom ?? 0), paddingLeft: EDGE + (inset?.left ?? 0),
  }), [inset?.top, inset?.right, inset?.bottom, inset?.left]);

  useEffect(() => {
    if (!styleReady) return;
    camera.current?.fitBounds(data.bounds.ne, data.bounds.sw,
      [padding.paddingTop, padding.paddingRight, padding.paddingBottom, padding.paddingLeft],
      fitKey > 0 ? theme.motion.slow : 0);
  }, [styleReady, data.bounds, padding, fitKey, theme.motion.slow]);
  useEffect(() => {
    const point = data.points.find((item) => item.id === focusedId);
    if (!styleReady || !point) return;
    camera.current?.setCamera({ centerCoordinate: [point.longitude, point.latitude], zoomLevel: 16,
      padding, animationDuration: theme.motion.slow, animationMode: 'easeTo' });
  }, [styleReady, focusedId, data.points, padding, theme.motion.slow]);

  return (
    <View style={{ flex: 1 }} pointerEvents={interactive ? 'auto' : 'none'}>
      <sdk.MapView
        style={StyleSheet.absoluteFill} styleURL={sdk.StyleURL.Light}
        scrollEnabled={interactive} zoomEnabled={interactive} rotateEnabled={false} pitchEnabled={false}
        scaleBarEnabled={false} attributionEnabled logoEnabled
        logoPosition={{ top: padding.paddingTop, left: 8 }}
        attributionPosition={{ top: padding.paddingTop, left: 96 }}
        onDidFinishLoadingStyle={() => setStyleReady(true)}
        onDidFinishLoadingMap={onReady} onMapLoadingError={onFailure}
      >
        <sdk.Camera ref={camera} defaultSettings={{ bounds: data.bounds, padding }} maxZoomLevel={18} />
        {path.walked.length > 1 ? (
          <sdk.ShapeSource id="walked-route"
            shape={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.walked } }}>
            <sdk.LineLayer id="walked-route-line" style={{ lineColor: theme.colors.text,
              lineWidth: 6, lineCap: 'round', lineJoin: 'round' }} />
          </sdk.ShapeSource>
        ) : null}
        <sdk.ShapeSource id="walking-route"
          shape={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.ahead } }}>
          <sdk.LineLayer id="walking-route-line" style={{ lineColor: theme.colors.text,
            lineWidth: 5, lineJoin: 'round', lineDasharray: [2, 1.5] }} />
        </sdk.ShapeSource>
        {data.points.map((point) => (
          <sdk.MarkerView key={point.id} coordinate={[point.longitude, point.latitude]}
            allowOverlap anchor={{ x: 0.5, y: 0.5 }} isSelected={point.id === focusedId}>
            <Pressable onPress={() => onSelect?.(point)} disabled={!interactive || !onSelect}
              accessibilityRole="button" accessibilityLabel={`${point.position}. ${point.name}`} hitSlop={8}>
              {point.id === currentId ? (
                <View style={{ padding: 10, borderRadius: 40, backgroundColor: `${point.color ?? theme.colors.text}40` }}>
                  <StopMarker position={point.position} color={point.color} size={46} />
                </View>
              ) : (
                <StopMarker position={point.position} color={point.color} />
              )}
            </Pressable>
          </sdk.MarkerView>
        ))}
      </sdk.MapView>
    </View>
  );
}

/** A missing/mismatched native view must not take down the route viewer. */
class MapBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}
