'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

/** How long a cart action waits for a signed-in user to load before acting without one. */
export const USER_PENDING_MAX_MS = 8000;

// When the current wait began. Shared by every cart control, so the limit runs once per wait, not
// once per mounted component: controls mounted later in the same wait (a navigation) don't hold anew.
let pendingSince: number | null = null;

const neverChanges = () => () => {};

/**
 * True while a session exists but its user has not loaded, so a cart action must not start an
 * anonymous cart yet. Gives up after `maxMs`, so a user that never loads can't disable cart actions for good.
 * False on the server and while hydrating: the server can't see a cart in localStorage, and React keeps a
 * `disabled` from the server's HTML when the browser's first render differs.
 */
export function useUserPending(
  isAuthenticated: boolean | undefined,
  user: unknown,
  maxMs: number = USER_PENDING_MAX_MS,
): boolean {
  const waiting = !!isAuthenticated && !user;
  const hydrated = useSyncExternalStore(neverChanges, () => true, () => false);
  const [expired, setExpired] = useState(false);
  // The wait ended (user loaded, or logged out): a later wait holds again.
  if (!waiting && expired) setExpired(false);

  useEffect(() => {
    if (!waiting) {
      pendingSince = null;
      return;
    }
    pendingSince ??= Date.now();
    const timer = setTimeout(() => setExpired(true), Math.max(0, pendingSince + maxMs - Date.now()));
    return () => clearTimeout(timer);
  }, [waiting, maxMs]);

  return hydrated && waiting && !expired;
}
