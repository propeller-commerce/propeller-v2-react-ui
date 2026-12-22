'use client';
/** @rsc-blocked — reads browser storage after mount. */
import * as React from 'react';

import { useEffect, useState } from 'react';
import type { Cluster, GraphQLClient, Product } from '@propeller-commerce/propeller-sdk-v2';
import { getLabel } from '@propeller-commerce/propeller-v2-core-ui';
import ProductSlider, { type ProductSliderProps } from './ProductSlider';
import { useProductSlider } from '../composables/react/useProductSlider';
import { useInfraProps } from '../composables/react/useInfraProps';
import { useUserPending } from '../composables/react/useUserPending';
import { cn } from '../composables/shared/utils/cn';
import {
  orderByRecentlyViewed,
  readRecentlyViewed,
  splitRecentlyViewed,
  RECENTLY_VIEWED_STORAGE_KEY,
  type RecentlyViewedRef,
} from '../composables/shared/utils/recentlyViewed';

export interface RecentlyViewedProps
  extends Omit<
    ProductSliderProps,
    'products' | 'productIds' | 'clusterIds' | 'crossUpsellTypes' | 'productId' | 'clusterId' | 'title' | 'taxZone'
  > {
  /** Current product, left out of the strip. */
  productId?: number;
  /** Current cluster, left out of the strip. */
  clusterId?: number;
  /** Most items shown. Defaults to 12, which is also how many views `recordRecentlyViewed` keeps: to show more, record with a higher `max`. */
  maxItems?: number;
  /** Browser storage key. Defaults to `propeller_recently_viewed`. */
  storageKey?: string;
  /** Tax zone for price calculation. Defaults to `'NL'`. */
  taxZone?: string;
  /** True when a session exists, even before `user` has loaded. Resolved from PropellerProvider when omitted. */
  isAuthenticated?: boolean;
  /** Labels. Keys: title, scrollLeft, scrollRight. */
  labels?: Record<string, string>;
}

/** Last viewed products/clusters, priced for the viewer; empty history renders nothing. */
function RecentlyViewed(rawProps: RecentlyViewedProps) {
  const props = useInfraProps(rawProps);
  const {
    productId,
    clusterId,
    maxItems,
    storageKey,
    taxZone,
    labels,
    containerClassName,
    ...sliderProps
  } = props;
  const [refs, setRefs] = useState<RecentlyViewedRef[]>([]);

  const { products, fetchProducts } = useProductSlider({
    graphqlClient: props.graphqlClient as GraphQLClient,
    language: props.language,
    taxZone,
    user: props.user,
    companyId: props.companyId,
    configuration: props.configuration,
  });

  const viewer = props.user as { contactId?: number; customerId?: number } | null | undefined;
  const viewerId = viewer?.contactId ?? viewer?.customerId;

  const readOptions = { excludeProductId: productId, excludeClusterId: clusterId, storageKey, max: maxItems };
  // Re-read when the viewer changes (logout clears the history) and when another
  // tab changes it (`key` is null after a `localStorage.clear()`).
  useEffect(() => {
    const read = () => setRefs(readRecentlyViewed(readOptions));
    read();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === (storageKey ?? RECENTLY_VIEWED_STORAGE_KEY)) read();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [productId, clusterId, storageKey, maxItems, viewerId, props.isAuthenticated]);

  // A session whose user is still loading would fetch anonymous prices; wait for the user.
  const userPending = useUserPending(props.isAuthenticated, props.user);
  useEffect(() => {
    if (userPending) return;
    // The history changed since it was read: logout cleared it, or the page recorded
    // its own view after this strip mounted (a same-tab write fires no storage event).
    // Take the current refs; this effect runs again with them.
    const current = readRecentlyViewed(readOptions);
    if (current.join(',') !== refs.join(',')) {
      setRefs(current);
      return;
    }
    if (!refs.length) return;
    const { productIds, clusterIds } = splitRecentlyViewed(refs);
    fetchProducts(productIds, clusterIds);
  }, [refs.join(','), props.language, props.companyId, viewerId, taxZone, userPending]);

  const items = refs.length
    ? orderByRecentlyViewed(products as (Product | Cluster)[], refs, { excludeProductId: productId, excludeClusterId: clusterId })
    : [];
  if (!items.length) return null;

  return (
    <section className={cn('propeller-recently-viewed', containerClassName)} data-count={items.length}>
      <ProductSlider
        {...sliderProps}
        taxZone={taxZone ?? 'NL'}
        products={items}
        title={getLabel(labels, 'title', 'Recently viewed')}
        labels={labels}
        containerClassName="propeller-recently-viewed__slider mb-12"
      />
    </section>
  );
}

export default RecentlyViewed;
