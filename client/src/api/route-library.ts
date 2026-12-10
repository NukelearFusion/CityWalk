import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteSession } from './transport';
import { useRouteSession } from '@/hooks/use-route-session';
import { createRouteLibraryStore, type RouteCollection, type RouteEntry, type RouteLibrary } from '@/lib/route-library';
import { readJson, writeJson } from '@/lib/storage';
import type { RouteScope } from '@/lib/route-session';
import type { ViewableRoute } from '@/lib/route-snapshot';
import type { GenerateRouteRequest } from '@/types/api';

const store = createRouteLibraryStore({
  read: (key) => readJson(key, { strict: true }),
  write: (key, value) => writeJson(key, value, { strict: true }),
});
const queryKey = (scope: RouteScope | null) => ['local', 'route-library', 2, scope] as const;

export function useRouteLibrary() {
  const { scope } = useRouteSession();
  return useQuery({ queryKey: queryKey(scope), queryFn: () => store.list(scope!), enabled: scope !== null,
    staleTime: 0, refetchOnWindowFocus: true });
}

function useLibraryMutation<T>(operation: (scope: RouteScope, input: T) => Promise<RouteLibrary>) {
  const client = useQueryClient();
  const { scope } = useRouteSession();
  return useMutation({
    mutationFn: async (input: T) => {
      if (!scope || getRouteSession().scope !== scope) throw new Error('Account identity changed.');
      await client.cancelQueries({ queryKey: queryKey(scope) });
      return { scope, library: await operation(scope, input) };
    },
    onSuccess: ({ scope: owner, library }) => client.setQueryData(queryKey(owner), library),
  });
}
export function useAddRouteHistory() {
  return useLibraryMutation((scope, entry: RouteEntry) => store.addHistory(scope, entry));
}
export function useBookmarkRoute() {
  return useLibraryMutation((scope, input: { route: ViewableRoute; request: GenerateRouteRequest | null }) => store.bookmark(scope, input.route, input.request));
}
export function useRemoveRouteReference() {
  return useLibraryMutation((scope, input: { collection: RouteCollection; id: string }) => store.remove(scope, input.collection, input.id));
}
