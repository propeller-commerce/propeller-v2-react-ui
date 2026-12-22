// @vitest-environment happy-dom
/**
 * OrderList — clearing the filters refetches without them.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import OrderList from '../OrderList';

const { calls, paged } = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>>, paged: { on: false } }));

vi.mock('@propeller-commerce/propeller-v2-core-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@propeller-commerce/propeller-v2-core-ui')>();
  return {
    ...actual,
    createServices: () => ({
      order: {
        getOrders: async (args: Record<string, unknown>) => {
          calls.push(args);
          return paged.on
            ? { items: [{ id: 1 }], itemsFound: 30, pages: 3, page: args.page }
            : { items: [], itemsFound: 0, pages: 1, page: 1 };
        },
      },
    }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  calls.length = 0;
  paged.on = false;
});

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('OrderList clear filters', () => {
  it('refetches page 1 without the cleared term', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <OrderList graphqlClient={{} as never} user={{ contactId: 1 } as never} enableSearch onOrderClick={() => {}} />
      )
    );
    await flush();

    const input = host.querySelector('.propeller-order-list__search-input') as HTMLInputElement;
    typeInto(input, 'REF-42');
    act(() => (host!.querySelector('.propeller-order-list__search-btn') as HTMLButtonElement).click());
    await flush();
    expect(calls.at(-1)?.term).toBe('REF-42');

    act(() => (host!.querySelector('.propeller-order-list__clear-btn') as HTMLButtonElement).click());
    await flush();
    expect(input.value).toBe('');
    expect(calls.at(-1)?.term).toBe('');
  });
});

describe('OrderList search on Enter', () => {
  it('searches with the term just typed', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <OrderList graphqlClient={{} as never} user={{ contactId: 1 } as never} enableSearch onOrderClick={() => {}} />
      )
    );
    await flush();

    const input = host.querySelector('.propeller-order-list__search-input') as HTMLInputElement;
    typeInto(input, 'REF-7');
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await flush();
    expect(calls.at(-1)?.term).toBe('REF-7');
  });
});

describe('OrderList search from a later page', () => {
  it('shows page 1 of the new filter, fetched once, and reports an Enter search', async () => {
    paged.on = true;
    const applied: unknown[] = [];
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <OrderList
          graphqlClient={{} as never}
          user={{ contactId: 1 } as never}
          enableSearch
          onOrderClick={() => {}}
          onSearchApply={(form) => applied.push(form)}
        />
      )
    );
    await flush();
    const next = host.querySelectorAll('.propeller-order-list__pagination-mobile button')[1] as HTMLButtonElement;
    act(() => next.click());
    await flush();
    expect(calls.at(-1)?.page).toBe(2);

    const input = host.querySelector('.propeller-order-list__search-input') as HTMLInputElement;
    typeInto(input, 'REF-9');
    const before = calls.length;
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await flush();
    expect(calls.slice(before)).toEqual([expect.objectContaining({ page: 1, term: 'REF-9' })]);
    expect(host.querySelector('.propeller-order-list__pagination-summary')?.textContent).toMatch(/1\D+3/);
    expect(applied).toEqual([{ term: 'REF-9' }]);
  });
});

describe('OrderList paging with an unsearched sort', () => {
  it('pages with the applied sort, not the one picked without Search', async () => {
    paged.on = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <OrderList
          graphqlClient={{} as never}
          user={{ contactId: 1 } as never}
          enableSearch
          searchFields={['term', 'sortInput']}
          onOrderClick={() => {}}
        />
      )
    );
    await flush();

    const sortField = host.querySelector('.propeller-order-list__filter-fields select') as HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(sortField, sortField.options[1].value);
      sortField.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const next = () => host!.querySelectorAll('.propeller-order-list__pagination-mobile button')[1] as HTMLButtonElement;
    act(() => next().click());
    await flush();
    expect(calls.at(-1)?.page).toBe(2);
    expect(calls.at(-1)).not.toHaveProperty('sortInputs');

    act(() => (host!.querySelector('.propeller-order-list__search-btn') as HTMLButtonElement).click());
    await flush();
    act(() => next().click());
    await flush();
    expect(calls.at(-1)).toEqual(
      expect.objectContaining({ page: 2, sortInputs: [{ field: sortField.options[1].value, order: 'DESC' }] })
    );
  });
});
