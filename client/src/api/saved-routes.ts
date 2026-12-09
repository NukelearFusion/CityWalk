import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createSavedRouteStore, SAVED_ROUTES_KEY, type ViewableRoute } from '@/lib/saved-routes';
import { readJson, writeJson } from '@/lib/storage';
import type { GenerateRouteRequest } from '@/types/api';

const store = createSavedRouteStore({
  read: () => readJson(SAVED_ROUTES_KEY, { strict: true }),
  write: (routes) => writeJson(SAVED_ROUTES_KEY, routes, { strict: true }),
});
const key = ['local', 'saved-routes', 1] as const;

export function useSavedRoutes() {
  return useQuery({ queryKey: key, queryFn: store.list, staleTime: 0, refetchOnWindowFocus: true });
}
export function useSaveRoute() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ route, request }: { route: ViewableRoute; request: GenerateRouteRequest | null }) => store.save(route, request),
    onSuccess: ({ routes }) => client.setQueryData(key, routes),
  });
}
export function useDeleteRoute() {
  const client = useQueryClient();
  return useMutation({ mutationFn: store.remove, onSuccess: (routes) => client.setQueryData(key, routes) });
}
