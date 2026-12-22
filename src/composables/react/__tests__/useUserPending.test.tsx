// @vitest-environment happy-dom
/**
 * useUserPending — holds while a session's user loads, and never longer than the safety timeout.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useUserPending } from '../useUserPending';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let seen: boolean[] = [];

function Probe(props: { isAuthenticated?: boolean; user: unknown }) {
  seen.push(useUserPending(props.isAuthenticated, props.user, 1000));
  return null;
}

function render(props: { isAuthenticated?: boolean; user: unknown }): void {
  if (!root) root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe {...props} />));
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  seen = [];
  vi.useRealTimers();
});

describe('useUserPending', () => {
  it('is false for a guest and for a loaded user', () => {
    render({ isAuthenticated: false, user: null });
    expect(seen.at(-1)).toBe(false);
    render({ isAuthenticated: true, user: { contactId: 1 } });
    expect(seen.at(-1)).toBe(false);
  });

  it('holds while the user loads and releases when it arrives', () => {
    render({ isAuthenticated: true, user: null });
    expect(seen.at(-1)).toBe(true);
    render({ isAuthenticated: true, user: { contactId: 1 } });
    expect(seen.at(-1)).toBe(false);
  });

  it('gives up after the timeout when the user never loads', () => {
    vi.useFakeTimers();
    render({ isAuthenticated: true, user: null });
    expect(seen.at(-1)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(seen.at(-1)).toBe(false);
  });

  it('holds again for a new wait after an earlier one timed out', () => {
    vi.useFakeTimers();
    render({ isAuthenticated: false, user: null });
    render({ isAuthenticated: true, user: null });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(seen.at(-1)).toBe(false);
    render({ isAuthenticated: true, user: { contactId: 1 } });
    render({ isAuthenticated: true, user: null });
    expect(seen.at(-1)).toBe(true);
  });

  it('runs one limit per wait, not one per mounted component', () => {
    vi.useFakeTimers();
    render({ isAuthenticated: false, user: null });
    render({ isAuthenticated: true, user: null });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    // A control mounted later in the same wait (a page navigation) only gets what is left.
    act(() => root!.unmount());
    root = undefined;
    render({ isAuthenticated: true, user: null });
    expect(seen.at(-1)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(seen.at(-1)).toBe(false);
  });
});
