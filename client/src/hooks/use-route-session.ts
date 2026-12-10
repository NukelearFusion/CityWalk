import { useSyncExternalStore } from 'react';
import { getRouteSession, subscribeRouteSession } from '@/api/transport';

export function useRouteSession() {
  return useSyncExternalStore(subscribeRouteSession, getRouteSession, getRouteSession);
}
