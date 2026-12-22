import { describe, expect, it } from 'vitest';
import {
  RECENTLY_VIEWED_MAX,
  RECENTLY_VIEWED_STORAGE_KEY,
  orderByRecentlyViewed,
  parseRecentlyViewed,
  pushRecentlyViewed,
  readRecentlyViewed,
  recentlyViewedRef,
  recordRecentlyViewed,
  splitRecentlyViewed,
  type RecentlyViewedRef,
} from '../recentlyViewed';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe('recentlyViewedRef', () => {
  it('builds product and cluster refs', () => {
    expect(recentlyViewedRef('product', 42)).toBe('PRODUCT-42');
    expect(recentlyViewedRef('cluster', 7)).toBe('CLUSTER-7');
  });

  it('rejects missing or invalid ids', () => {
    expect(recentlyViewedRef('product', undefined)).toBeNull();
    expect(recentlyViewedRef('product', 0)).toBeNull();
    expect(recentlyViewedRef('product', -1)).toBeNull();
    expect(recentlyViewedRef('product', 1.5)).toBeNull();
  });
});

describe('pushRecentlyViewed', () => {
  it('puts the newest first', () => {
    expect(pushRecentlyViewed(['PRODUCT-1'], 'PRODUCT-2')).toEqual(['PRODUCT-2', 'PRODUCT-1']);
  });

  it('moves a revisited item to the front without duplicating it', () => {
    const list: RecentlyViewedRef[] = ['PRODUCT-3', 'CLUSTER-2', 'PRODUCT-1'];
    expect(pushRecentlyViewed(list, 'PRODUCT-1')).toEqual(['PRODUCT-1', 'PRODUCT-3', 'CLUSTER-2']);
  });

  it('keeps at most 12 by default', () => {
    let list: RecentlyViewedRef[] = [];
    for (let i = 1; i <= 20; i++) list = pushRecentlyViewed(list, `PRODUCT-${i}`);
    expect(list).toHaveLength(RECENTLY_VIEWED_MAX);
    expect(list[0]).toBe('PRODUCT-20');
    expect(list[11]).toBe('PRODUCT-9');
  });

  it('does not mutate the input', () => {
    const list: RecentlyViewedRef[] = ['PRODUCT-1'];
    pushRecentlyViewed(list, 'PRODUCT-2');
    expect(list).toEqual(['PRODUCT-1']);
  });
});

describe('parseRecentlyViewed', () => {
  it('tolerates absent and corrupt values', () => {
    expect(parseRecentlyViewed(null)).toEqual([]);
    expect(parseRecentlyViewed('not json')).toEqual([]);
    expect(parseRecentlyViewed('{"a":1}')).toEqual([]);
  });

  it('drops foreign entries and duplicates', () => {
    expect(parseRecentlyViewed('["PRODUCT-1",5,"FOO-2","PRODUCT-1","CLUSTER-3","PRODUCT-0"]')).toEqual([
      'PRODUCT-1',
      'CLUSTER-3',
    ]);
  });
});

describe('splitRecentlyViewed', () => {
  it('splits into product and cluster ids in order', () => {
    expect(splitRecentlyViewed(['CLUSTER-9', 'PRODUCT-2', 'PRODUCT-1'])).toEqual({
      productIds: [2, 1],
      clusterIds: [9],
    });
  });
});

describe('orderByRecentlyViewed', () => {
  it('orders items by ref and drops unknown ones', () => {
    const items = [{ productId: 1 }, { clusterId: 9 }, { productId: 5 }, { productId: 2, clusterId: 9 }];
    expect(orderByRecentlyViewed(items, ['PRODUCT-2', 'CLUSTER-9', 'PRODUCT-1'])).toEqual([
      { productId: 2, clusterId: 9 },
      { clusterId: 9 },
      { productId: 1 },
    ]);
  });

  // The search answers a cluster member's productId with the cluster row.
  const cluster = { clusterId: 48, products: [{ productId: 14910 }, { productId: 14916 }] };

  it('shows a viewed cluster member as its cluster row, once', () => {
    expect(orderByRecentlyViewed([cluster], ['PRODUCT-14910'])).toEqual([cluster]);
    expect(orderByRecentlyViewed([{ productId: 1 }, cluster], ['PRODUCT-14916', 'PRODUCT-1', 'CLUSTER-48', 'PRODUCT-14910'])).toEqual([
      cluster,
      { productId: 1 },
    ]);
  });

  it('drops the current cluster, also when a member ref brought it', () => {
    expect(orderByRecentlyViewed([cluster], ['PRODUCT-14910'], { excludeClusterId: 48 })).toEqual([]);
    expect(orderByRecentlyViewed([cluster], ['CLUSTER-48'], { excludeProductId: 14916 })).toEqual([]);
    expect(orderByRecentlyViewed([cluster], ['CLUSTER-48'], { excludeClusterId: 7, excludeProductId: 1 })).toEqual([cluster]);
  });
});

describe('recordRecentlyViewed / readRecentlyViewed', () => {
  it('records newest first under the default key', () => {
    const storage = memoryStorage();
    recordRecentlyViewed('product', 1, { storage });
    recordRecentlyViewed('cluster', 2, { storage });
    expect(JSON.parse(storage.data[RECENTLY_VIEWED_STORAGE_KEY])).toEqual(['CLUSTER-2', 'PRODUCT-1']);
  });

  it('reads without the current item', () => {
    const storage = memoryStorage();
    recordRecentlyViewed('product', 1, { storage });
    recordRecentlyViewed('product', 2, { storage });
    expect(readRecentlyViewed({ storage, excludeProductId: 2 })).toEqual(['PRODUCT-1']);
    expect(readRecentlyViewed({ storage, excludeClusterId: 1 })).toEqual(['PRODUCT-2', 'PRODUCT-1']);
  });

  it('returns nothing for a new visitor', () => {
    expect(readRecentlyViewed({ storage: memoryStorage() })).toEqual([]);
  });

  it('honours a custom key and max', () => {
    const storage = memoryStorage();
    for (let i = 1; i <= 5; i++) recordRecentlyViewed('product', i, { storage, storageKey: 'rv', max: 3 });
    expect(JSON.parse(storage.data.rv)).toEqual(['PRODUCT-5', 'PRODUCT-4', 'PRODUCT-3']);
    expect(readRecentlyViewed({ storage, storageKey: 'rv', max: 2 })).toEqual(['PRODUCT-5', 'PRODUCT-4']);
  });

  it('ignores an invalid id', () => {
    const storage = memoryStorage();
    expect(recordRecentlyViewed('product', undefined, { storage })).toEqual([]);
    expect(storage.data).toEqual({});
  });

  it('is a no-op without storage (server)', () => {
    expect(typeof window).toBe('undefined');
    expect(recordRecentlyViewed('product', 1)).toEqual([]);
    expect(readRecentlyViewed()).toEqual([]);
  });

  it('survives a throwing storage', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(recordRecentlyViewed('product', 1, { storage })).toEqual([]);
    expect(readRecentlyViewed({ storage })).toEqual([]);
  });
});
