// @vitest-environment happy-dom
/**
 * RecentlyViewed — reads browser storage after mount, fetches the refs for the
 * viewer and renders them newest first, never the current item.
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GraphQLClient } from '@propeller-commerce/propeller-sdk-v2';
import RecentlyViewed from '../RecentlyViewed';
import { PropellerDepsProvider, PropellerProvider, createServices } from '../../index';
import { recordRecentlyViewed, RECENTLY_VIEWED_STORAGE_KEY } from '../../composables/shared/utils/recentlyViewed';

const { CATALOG, calls } = vi.hoisted(() => ({
  CATALOG: [
    { productId: 1, names: [{ language: 'NL', value: 'Hamer' }], price: { gross: 10, net: 12.1 } },
    { productId: 2, names: [{ language: 'NL', value: 'Zaag' }], price: { gross: 20, net: 24.2 } },
    { clusterId: 9, names: [{ language: 'NL', value: 'Boorset' }] },
  ],
  calls: [] as Array<{ productIds: number[]; clusterIds: number[]; user: unknown; companyId: unknown; taxZone?: unknown }>,
}));

vi.mock('../../composables/react/useProductSlider', async () => {
  const { useState } = await import('react');
  return {
    useProductSlider: (opts: { user?: unknown; companyId?: unknown; taxZone?: unknown }) => {
      const [products, setProducts] = useState<unknown[]>([]);
      return {
        products,
        loading: false,
        error: null,
        canScrollLeft: false,
        canScrollRight: false,
        fetchCrossupsells: async () => {},
        fetchProducts: async (productIds: number[], clusterIds: number[] = []) => {
          calls.push({ productIds, clusterIds, user: opts.user, companyId: opts.companyId, ...(opts.taxZone !== undefined && { taxZone: opts.taxZone }) });
          setProducts(
            CATALOG.filter((i) =>
              'productId' in i ? productIds.includes(i.productId as number) : clusterIds.includes(i.clusterId as number)
            )
          );
        },
        scrollLeft: () => {},
        scrollRight: () => {},
        onScroll: () => {},
      };
    },
  };
});

const CONFIG = { urls: { getProductUrl: () => '/p', getClusterUrl: () => '/c' } };
const graphqlClient = new GraphQLClient({ endpoint: 'https://example.test/graphql' });
const deps = { graphqlClient, services: createServices(graphqlClient), currency: '€', configuration: CONFIG };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

async function mount(element: React.ReactElement): Promise<HTMLElement> {
  if (!host) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => root!.render(<PropellerDepsProvider value={deps as never}><PropellerProvider value={{ language: 'NL', includeTax: false, portalMode: 'open' } as never}>{element}</PropellerProvider></PropellerDepsProvider>));
  return host;
}

function names(el: HTMLElement): string {
  return el.querySelector('.propeller-recently-viewed')?.textContent ?? '';
}

describe('RecentlyViewed', () => {
  it('renders nothing and queries nothing for a new visitor', async () => {
    const el = await mount(<RecentlyViewed productId={1} language="NL" />);
    expect(el.querySelector('.propeller-recently-viewed')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('shows the earlier item on the next product page, not the current one', async () => {
    recordRecentlyViewed('product', 1);
    recordRecentlyViewed('product', 2);
    const el = await mount(<RecentlyViewed productId={2} language="NL" />);
    expect(calls).toEqual([{ productIds: [1], clusterIds: [], user: undefined, companyId: undefined }]);
    expect(names(el)).toContain('Hamer');
    expect(names(el)).not.toContain('Zaag');
  });

  it('orders newest first and includes clusters', async () => {
    recordRecentlyViewed('product', 1);
    recordRecentlyViewed('cluster', 9);
    recordRecentlyViewed('product', 2);
    const el = await mount(<RecentlyViewed productId={5} language="NL" />);
    const text = names(el);
    expect(text.indexOf('Zaag')).toBeLessThan(text.indexOf('Boorset'));
    expect(text.indexOf('Boorset')).toBeLessThan(text.indexOf('Hamer'));
  });

  it('titles the strip through labels', async () => {
    recordRecentlyViewed('product', 1);
    const el = await mount(<RecentlyViewed productId={2} language="NL" labels={{ title: 'Laatst bekeken' }} />);
    expect(el.querySelector('.propeller-product-slider__title')?.textContent).toBe('Laatst bekeken');
  });

  it('defaults the title', async () => {
    recordRecentlyViewed('product', 1);
    const el = await mount(<RecentlyViewed language="NL" />);
    expect(el.querySelector('.propeller-product-slider__title')?.textContent).toBe('Recently viewed');
  });

  it('fetches with the viewer and company so prices are theirs', async () => {
    recordRecentlyViewed('product', 1);
    const user = { contactId: 77 } as never;
    await mount(<RecentlyViewed productId={2} language="NL" user={user} companyId={5} />);
    expect(calls[0]).toMatchObject({ productIds: [1], user, companyId: 5 });
  });

  it('waits for a signed-in user before fetching', async () => {
    recordRecentlyViewed('product', 1);
    await mount(<RecentlyViewed productId={2} language="NL" isAuthenticated />);
    expect(calls).toHaveLength(0);
    const user = { contactId: 77 } as never;
    await mount(<RecentlyViewed productId={2} language="NL" isAuthenticated user={user} />);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ productIds: [1], user });
  });

  it('fetches as a guest once the user wait times out', async () => {
    vi.useFakeTimers();
    try {
      recordRecentlyViewed('product', 1);
      await mount(<RecentlyViewed productId={2} language="NL" isAuthenticated />);
      expect(calls).toHaveLength(0);
      await act(async () => vi.advanceTimersByTime(8000));
      expect(calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refetches when the tax zone changes', async () => {
    recordRecentlyViewed('product', 1);
    await mount(<RecentlyViewed productId={2} language="NL" taxZone="NL" />);
    await mount(<RecentlyViewed productId={2} language="NL" taxZone="BE" />);
    expect(calls.map((c) => c.taxZone)).toEqual(['NL', 'BE']);
  });

  it('empties when logout clears the history under a mounted strip', async () => {
    recordRecentlyViewed('product', 1);
    const user = { contactId: 77 } as never;
    const el = await mount(<RecentlyViewed productId={2} language="NL" isAuthenticated user={user} />);
    expect(names(el)).toContain('Hamer');
    localStorage.removeItem(RECENTLY_VIEWED_STORAGE_KEY);
    await mount(<RecentlyViewed productId={2} language="NL" isAuthenticated={false} user={null} />);
    expect(el.querySelector('.propeller-recently-viewed')).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('follows another tab clearing the history', async () => {
    recordRecentlyViewed('product', 1);
    const el = await mount(<RecentlyViewed productId={2} language="NL" />);
    expect(names(el)).toContain('Hamer');
    localStorage.clear();
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    expect(el.querySelector('.propeller-recently-viewed')).toBeNull();
  });

  it('fetches when the page records its own view after the strip mounted, with a full history', async () => {
    for (let id = 1; id <= 12; id++) recordRecentlyViewed('product', id);
    // Like the SSR product page: the parent's effect runs after the strip's mount effect.
    function Page() {
      React.useEffect(() => {
        recordRecentlyViewed('product', 99);
      }, []);
      return <RecentlyViewed productId={99} language="NL" />;
    }
    const el = await mount(<Page />);
    // Recording 99 pushed product 1 out of the 12 kept.
    expect(calls.at(-1)?.productIds).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    expect(names(el)).toContain('Zaag');
    expect(names(el)).not.toContain('Hamer');
  });

  it('ignores corrupt storage', async () => {
    localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, '{not json');
    const el = await mount(<RecentlyViewed language="NL" />);
    expect(el.querySelector('.propeller-recently-viewed')).toBeNull();
  });
});
