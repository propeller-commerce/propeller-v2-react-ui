// @vitest-environment happy-dom
/**
 * useProductSlider — fetchProducts prices for the current viewer, and only the latest fetch writes.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useProductSlider, type UseProductSliderOptions, type UseProductSliderReturn } from '../useProductSlider';

const { pending, seen, crossupsells } = vi.hoisted(() => ({
  pending: [] as Array<(items: unknown[]) => void>,
  seen: [] as Array<Record<string, any>>,
  crossupsells: [] as unknown[],
}));

vi.mock('@propeller-commerce/propeller-v2-core-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@propeller-commerce/propeller-v2-core-ui')>();
  return {
    ...actual,
    createServices: () => ({
      crossupsell: { getCrossupsells: async () => ({ items: crossupsells }) },
      category: {
        getCategory: (variables: Record<string, any>) =>
          new Promise((resolve) => {
            seen.push(variables);
            pending.push((items) => resolve({ products: { items } }));
          }),
      },
    }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let api: UseProductSliderReturn;
const BASE = { graphqlClient: {} as never, configuration: { baseCategoryId: 100, anonymousUserId: 3 } };

function Probe(props: Partial<UseProductSliderOptions>) {
  api = useProductSlider({ ...BASE, ...props });
  return null;
}

function render(props: Partial<UseProductSliderOptions>): void {
  if (!root) root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe {...props} />));
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  pending.length = 0;
  seen.length = 0;
  crossupsells.length = 0;
});

describe('useProductSlider.fetchProducts', () => {
  it('uses the user, company and tax zone of the latest render', async () => {
    render({ user: { contactId: 1 } as never, companyId: 10, taxZone: 'NL' });
    render({ user: { contactId: 2 } as never, companyId: 20, taxZone: 'BE' });
    act(() => {
      void api.fetchProducts([5]);
    });
    expect(seen[0].priceCalculateProductInput).toEqual({ taxZone: 'BE', companyId: 20, contactId: 2 });
    expect(seen[0].categoryProductSearchInput).toMatchObject({ productIds: [5], userId: 2, companyId: 20 });
  });

  it('switches from the anonymous user to the signed-in one', async () => {
    render({});
    render({ user: { customerId: 8 } as never });
    act(() => {
      void api.fetchProducts([5]);
    });
    expect(seen[0].priceCalculateProductInput).toEqual({ taxZone: 'NL', customerId: 8 });
    expect(seen[0].categoryProductSearchInput.userId).toBe(8);
  });

  it('keeps the newest result when an older request answers last', async () => {
    render({});
    act(() => {
      void api.fetchProducts([1]);
    });
    render({ user: { contactId: 2 } as never });
    act(() => {
      void api.fetchProducts([1]);
    });
    await act(async () => pending[1]([{ productId: 1, price: { gross: 7 } }]));
    await act(async () => pending[0]([{ productId: 1, price: { gross: 10 } }]));
    expect(api.products).toEqual([{ productId: 1, price: { gross: 7 } }]);
    expect(api.loading).toBe(false);
  });
});

describe('useProductSlider.fetchCrossupsells', () => {
  it('checks the assortment by ref: a listed member answered by its cluster row stays, product 7 is not cluster 7', async () => {
    crossupsells.push(
      { productTo: { productId: 14910 } },
      { productTo: { productId: 14911 } },
      { productTo: { productId: 14912 } },
      { productTo: { productId: 7 } },
      { clusterTo: { clusterId: 7 } },
      // Its member 14910 is allowed, but cluster 50 itself doesn't come back.
      { clusterTo: { clusterId: 50, products: [{ productId: 14910 }] } },
    );
    render({});
    await act(async () => {
      void api.fetchCrossupsells({ productId: 1 });
    });
    expect(seen[0].categoryProductSearchInput).toMatchObject({ productIds: [14910, 14911, 14912, 7], clusterIds: [7, 50] });
    await act(async () => pending[0]([
      {
        clusterId: 48,
        // The row lists every member, hidden and unlisted ones too.
        products: [
          { productId: 14910, hidden: 'N', status: 'A' },
          { productId: 14911, hidden: 'Y', status: 'A' },
          { productId: 14912, hidden: 'N', status: 'N' },
        ],
      },
      { clusterId: 7 },
    ]));
    expect(api.products).toEqual([{ productId: 14910 }, { clusterId: 7 }]);
  });
});
