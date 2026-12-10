export type RouteScope = 'guest' | `account:${string}`;
export interface RouteSession {
  scope: RouteScope | null;
  status: 'ready' | 'pending' | 'error';
  revision: number;
}

/** A token is never an identity. Hide local data until the API verifies its user. */
export function createRouteSession(resolveUser: (token: string) => Promise<{ id: string }>) {
  let token: string | null = null;
  let state: RouteSession = { scope: 'guest', status: 'ready', revision: 0 };
  const listeners = new Set<() => void>();
  const publish = (next: RouteSession) => { state = next; listeners.forEach((listener) => listener()); };
  const setToken = async (next: string | null) => {
    token = next;
    const revision = state.revision + 1;
    publish({ scope: next ? null : 'guest', status: next ? 'pending' : 'ready', revision });
    if (!next) return;
    try {
      const user = await resolveUser(next);
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(user.id)) throw new Error('Invalid account identity.');
      if (state.revision === revision) publish({ scope: `account:${user.id}`, status: 'ready', revision });
    } catch {
      if (state.revision === revision) publish({ scope: null, status: 'error', revision });
    }
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setToken,
    retry: () => setToken(token),
  };
}

/** Preserve existing guest drafts; account drafts/active viewers use separate keys. */
export const scopedStorageKey = (key: string, scope: RouteScope) => scope === 'guest' ? key : `${key}.${encodeURIComponent(scope)}`;
