// @vitest-environment happy-dom
/**
 * useOrders — a slower, older order fetch never overwrites a newer one.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useOrders, type UseOrdersReturn } from '../useOrders';

const { pending, sent } = vi.hoisted(() => ({
  pending: new Map<string, (items: unknown[]) => void>(),
  sent: [] as Array<Record<string, unknown>>,
}));

vi.mock('@propeller-commerce/propeller-v2-core-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@propeller-commerce/propeller-v2-core-ui')>();
  return {
    ...actual,
    createServices: () => ({
      order: {
        getOrders: (args: { term: string }) =>
          new Promise((resolve) => {
            sent.push(args);
            pending.set(args.term, (items) => resolve({ items, itemsFound: items.length, pages: 1, page: 1 }));
          }),
      },
    }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let api: UseOrdersReturn;
const USER = { contactId: 1 } as never;

function Probe() {
  api = useOrders({ graphqlClient: {} as never, user: USER });
  return null;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  pending.clear();
});

describe('useOrders out-of-order responses', () => {
  it('keeps the newest result when an older request answers last', async () => {
    root = createRoot(document.createElement('div'));
    act(() => root!.render(<Probe />));
    await act(async () => pending.get('')?.([]));

    act(() => {
      void api.fetchOrders(1, { term: 'SLOW' });
    });
    act(() => {
      void api.fetchOrders(1, {});
    });
    await act(async () => pending.get('')?.([{ id: 2 }, { id: 3 }]));
    await act(async () => pending.get('SLOW')?.([{ id: 1 }]));

    expect(api.orders.map((o) => o.id)).toEqual([2, 3]);
    expect(api.loading).toBe(false);
  });
});

describe('useOrders sort input', () => {
  it('sends a sort only with a field, and defaults the direction to DESC', async () => {
    root = createRoot(document.createElement('div'));
    act(() => root!.render(<Probe />));
    await act(async () => pending.get('')?.([]));

    act(() => {
      void api.fetchOrders(1, { term: 'A', sortInput: { order: 'ASC' } as never });
    });
    act(() => {
      void api.fetchOrders(1, { term: 'B', sortInput: { field: 'TOTAL_GROSS' } as never });
    });
    // The direction dropdown's placeholder writes ''.
    act(() => {
      void api.fetchOrders(1, { term: 'C', sortInput: { field: 'TOTAL_GROSS', order: '' } as never });
    });
    expect(sent.find((a) => a.term === 'A')).not.toHaveProperty('sortInputs');
    expect(sent.find((a) => a.term === 'B')?.sortInputs).toEqual([{ field: 'TOTAL_GROSS', order: 'DESC' }]);
    expect(sent.find((a) => a.term === 'C')?.sortInputs).toEqual([{ field: 'TOTAL_GROSS', order: 'DESC' }]);
  });
});

describe('useOrders applied search form', () => {
  it('pages with the searched form, not unsearched edits', async () => {
    root = createRoot(document.createElement('div'));
    act(() => root!.render(<Probe />));
    await act(async () => pending.get('')?.([]));

    act(() => api.applySearch({ term: 'APPLIED' }));
    act(() => api.setSearchForm({ term: 'DRAFT', sortInput: { field: 'TOTAL_GROSS' } as never }));
    act(() => api.goToPage(2));
    expect(sent.at(-1)).toEqual(expect.objectContaining({ page: 2, term: 'APPLIED' }));
    expect(sent.at(-1)).not.toHaveProperty('sortInputs');
  });
});
