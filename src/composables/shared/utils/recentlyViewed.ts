/** Recently viewed products/clusters in browser storage; no-ops on the server. */

/** Default storage key. */
export const RECENTLY_VIEWED_STORAGE_KEY = 'propeller_recently_viewed';

/** Default number of refs kept. */
export const RECENTLY_VIEWED_MAX = 12;

/** What was viewed. */
export type RecentlyViewedKind = 'product' | 'cluster';

/** A stored ref, e.g. `PRODUCT-42` or `CLUSTER-7`. */
export type RecentlyViewedRef = `PRODUCT-${number}` | `CLUSTER-${number}`;

/** Options shared by the read and record helpers. */
export interface RecentlyViewedOptions {
  /** Storage key. Defaults to {@link RECENTLY_VIEWED_STORAGE_KEY}. */
  storageKey?: string;
  /** Maximum refs kept or returned. Defaults to {@link RECENTLY_VIEWED_MAX}. */
  max?: number;
  /** Storage to use. Defaults to `window.localStorage` when available. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}

/** Options for {@link readRecentlyViewed}. */
export interface ReadRecentlyViewedOptions extends RecentlyViewedOptions {
  /** Current product id, left out of the result. */
  excludeProductId?: number;
  /** Current cluster id, left out of the result. */
  excludeClusterId?: number;
}

const REF_PATTERN = /^(PRODUCT|CLUSTER)-([1-9]\d*)$/;

/** Builds the ref for a product or cluster id, or `null` for an invalid id. */
export function recentlyViewedRef(kind: RecentlyViewedKind, id: number | null | undefined): RecentlyViewedRef | null {
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null;
  return `${kind === 'cluster' ? 'CLUSTER' : 'PRODUCT'}-${id}` as RecentlyViewedRef;
}

/** Puts `ref` first, drops its older copy and caps the list. Returns a new list. */
export function pushRecentlyViewed(
  list: RecentlyViewedRef[],
  ref: RecentlyViewedRef,
  max: number = RECENTLY_VIEWED_MAX
): RecentlyViewedRef[] {
  return [ref, ...list.filter((r) => r !== ref)].slice(0, Math.max(0, max));
}

/** Parses a stored value, tolerating absent, corrupt or foreign data. */
export function parseRecentlyViewed(raw: string | null | undefined): RecentlyViewedRef[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: RecentlyViewedRef[] = [];
    for (const r of parsed) {
      if (typeof r !== 'string' || !REF_PATTERN.test(r) || seen.has(r)) continue;
      seen.add(r);
      out.push(r as RecentlyViewedRef);
    }
    return out;
  } catch {
    return [];
  }
}

/** Splits refs into product and cluster ids, keeping their order. */
export function splitRecentlyViewed(refs: RecentlyViewedRef[]): { productIds: number[]; clusterIds: number[] } {
  const productIds: number[] = [];
  const clusterIds: number[] = [];
  for (const r of refs) {
    const m = REF_PATTERN.exec(r);
    if (!m) continue;
    (m[1] === 'CLUSTER' ? clusterIds : productIds).push(Number(m[2]));
  }
  return { productIds, clusterIds };
}

/** A fetched product or cluster row; a cluster row lists its member products. */
export interface RecentlyViewedItem {
  productId?: number;
  clusterId?: number;
  products?: readonly ({ productId?: number } | null | undefined)[] | null;
}

function isClusterRow(item: RecentlyViewedItem): boolean {
  return item.clusterId !== undefined && item.productId === undefined;
}

/** The ref of a fetched row itself: `CLUSTER-<id>` for a cluster row, else `PRODUCT-<id>`. */
export function itemRef(item: RecentlyViewedItem): RecentlyViewedRef | null {
  return isClusterRow(item) ? recentlyViewedRef('cluster', item.clusterId) : recentlyViewedRef('product', item.productId);
}

/**
 * The refs an item stands for. A cluster row also stands for its members: the
 * search answers a member's productId with the member's cluster row.
 */
function itemRefs(item: RecentlyViewedItem): RecentlyViewedRef[] {
  const members = isClusterRow(item) ? (item.products ?? []).map((p) => recentlyViewedRef('product', p?.productId)) : [];
  return [itemRef(item), ...members].filter((r): r is RecentlyViewedRef => r !== null);
}

/**
 * Orders fetched items by their refs, each item once; items without a ref are
 * dropped, and so is an item that stands for the excluded (current) product or
 * cluster, e.g. the cluster row of the cluster page you are on.
 */
export function orderByRecentlyViewed<T extends RecentlyViewedItem>(
  items: T[],
  refs: RecentlyViewedRef[],
  exclude?: Pick<ReadRecentlyViewedOptions, 'excludeProductId' | 'excludeClusterId'>
): T[] {
  const skip = new Set([
    recentlyViewedRef('product', exclude?.excludeProductId),
    recentlyViewedRef('cluster', exclude?.excludeClusterId),
  ]);
  const byRef = new Map<string, T>();
  for (const item of items) {
    const own = itemRefs(item);
    if (own.some((r) => skip.has(r))) continue;
    for (const r of own) if (!byRef.has(r)) byRef.set(r, item);
  }
  const out: T[] = [];
  for (const r of refs) {
    const item = byRef.get(r);
    if (item && !out.includes(item)) out.push(item);
  }
  return out;
}

function resolveStorage(options?: RecentlyViewedOptions): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (options?.storage !== undefined) return options.storage;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Reads the refs, newest first, without the current item. `[]` on the server. */
export function readRecentlyViewed(options?: ReadRecentlyViewedOptions): RecentlyViewedRef[] {
  const storage = resolveStorage(options);
  if (!storage) return [];
  let raw: string | null = null;
  try {
    raw = storage.getItem(options?.storageKey ?? RECENTLY_VIEWED_STORAGE_KEY);
  } catch {
    return [];
  }
  const exclude = new Set<string>();
  const p = recentlyViewedRef('product', options?.excludeProductId);
  const c = recentlyViewedRef('cluster', options?.excludeClusterId);
  if (p) exclude.add(p);
  if (c) exclude.add(c);
  return parseRecentlyViewed(raw)
    .filter((r) => !exclude.has(r))
    .slice(0, Math.max(0, options?.max ?? RECENTLY_VIEWED_MAX));
}

/** Records a page view and returns the new list. No-op (`[]`) on the server. */
export function recordRecentlyViewed(
  kind: RecentlyViewedKind,
  id: number | null | undefined,
  options?: RecentlyViewedOptions
): RecentlyViewedRef[] {
  const ref = recentlyViewedRef(kind, id);
  const storage = resolveStorage(options);
  if (!ref || !storage) return [];
  const key = options?.storageKey ?? RECENTLY_VIEWED_STORAGE_KEY;
  try {
    const next = pushRecentlyViewed(parseRecentlyViewed(storage.getItem(key)), ref, options?.max ?? RECENTLY_VIEWED_MAX);
    storage.setItem(key, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
