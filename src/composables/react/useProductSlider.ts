/**
 * useProductSlider (React) — Crossupsell/product fetch + scroll tracking.
 *
 * Responsibilities:
 * - fetchCrossupsells: CrossupsellService with priceCalculateProductInput + extract productTo/clusterTo
 * - fetchProducts: one `category.products` batch call over `baseCategoryId`
 *   (the flat `products` resolver ignores orderlist scoping), priced per user
 * - Scroll position tracking for responsive sliding
 */

import { useState, useRef } from 'react';
import { createServices } from '@propeller-commerce/propeller-v2-core-ui';
import { CrossupsellType, ProductStatus, YesNo } from '@propeller-commerce/propeller-sdk-v2';
import type {
  GraphQLClient,
  Product,
  Cluster,
  Contact,
  Customer,
  Crossupsell,
  CrossupsellsQueryVariables,
  CategoryQueryVariables,
  CategoryProductSearchInput,
  PriceCalculateProductInput,
  FilterAvailableAttributeInput,
  MediaImageProductSearchInput,
  TransformationsInput,
} from '@propeller-commerce/propeller-sdk-v2';
import { resolveListingUserId } from '../shared/utils/listingUserId';
import { itemRef, recentlyViewedRef } from '../shared/utils/recentlyViewed';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Arguments for {@link UseProductSliderReturn.fetchCrossupsells}. */
export interface FetchCrossupsellsInput {
  /** Source product id to fetch crossupsells for. */
  productId?: number;
  /** Source cluster id to fetch crossupsells for. */
  clusterId?: number;
  /** Crossupsell types to include. */
  types?: CrossupsellType[];
}

/** Options for {@link useProductSlider}. */
export interface UseProductSliderOptions {
  /** GraphQL client the hook derives its Services bundle from. */
  graphqlClient: GraphQLClient;
  /** Language for product/crossupsell queries. Defaults to `'NL'`. */
  language?: string;
  /** Tax zone for price calculation. Defaults to `'NL'`. */
  taxZone?: string;
  /** The signed-in user; supplies contactId/customerId for per-user pricing. */
  user?: Contact | Customer | null;
  /** Active company id for company-scoped pricing. */
  companyId?: number;
  /** Portal configuration: image search/variant filters. */
  configuration?: {
    /** The channel's anonymous user, seeded by the host. Scopes logged-out
     *  listings exactly like the SSR seed does. */
    anonymousUserId?: number;
    /** Catalog root. Required for orderlist-scoped fetching — see the remarks. */
    baseCategoryId?: number;
    imageSearchFiltersGrid?: MediaImageProductSearchInput;
    imageVariantFiltersMedium?: TransformationsInput;
  };
}

/** State and slider actions returned by {@link useProductSlider}. */
export interface UseProductSliderReturn {
  /** The products/clusters currently shown in the slider. */
  products: (Product | Cluster)[];
  /** `true` while a fetch is in flight. */
  loading: boolean;
  /** Last error message, or `null`. */
  error: string | null;
  /** `true` when the slider can scroll further left. */
  canScrollLeft: boolean;
  /** `true` when the slider can scroll further right. */
  canScrollRight: boolean;
  /** Fetches crossupsell products for a product/cluster and extracts their targets. */
  fetchCrossupsells: (input: FetchCrossupsellsInput) => Promise<void>;
  /** Batch-fetches products/clusters by id. */
  fetchProducts: (productIds: number[], clusterIds?: number[]) => Promise<void>;
  /** Scrolls the container left by one item width (default 280px). */
  scrollLeft: (containerEl: HTMLElement, itemWidth?: number) => void;
  /** Scrolls the container right by one item width (default 280px). */
  scrollRight: (containerEl: HTMLElement, itemWidth?: number) => void;
  /** Recomputes `canScrollLeft` / `canScrollRight` from the container's scroll position. */
  onScroll: (containerEl: HTMLElement) => void;
}

// ── Composable ────────────────────────────────────────────────────────────────

/**
 * useProductSlider — crossupsell / product fetch plus scroll tracking.
 *
 * @param options - see {@link UseProductSliderOptions}.
 * @returns slider product state and fetch/scroll actions — see {@link UseProductSliderReturn}.
 *
 * @remarks
 * GraphQL integration: services are built per-call via `createServices(graphqlClient)`.
 * `fetchCrossupsells` calls `services.crossupsell.getCrossupsells()`
 * (`CrossupsellService`) with `priceCalculateProductInput`, then unwraps each
 * `Crossupsell`'s `productTo` / `clusterTo` target. `fetchProducts` calls
 * `services.product.getProducts()` (`ProductService`) as a single batch query (never
 * a per-id `getProduct`), with a status filter and `filterAvailableAttributeInput`.
 * The `scrollLeft` / `scrollRight` / `onScroll` helpers are pure DOM operations and
 * make no API calls.
 */
export function useProductSlider(options: UseProductSliderOptions): UseProductSliderReturn {
  const { graphqlClient, configuration = {} } = options;
  const language = options.language ?? 'NL';
  const taxZone = options.taxZone ?? 'NL';

  const [products, setProducts] = useState<(Product | Cluster)[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  // Only the latest fetch may write: a slower, older response must not overwrite a newer one.
  const latestFetch = useRef(0);

  // ── Price input builder ───────────────────────────────────────────────────

  function buildPriceInput(): PriceCalculateProductInput {
    const input: PriceCalculateProductInput = { taxZone };
    if (options.companyId) input.companyId = options.companyId;
    if (options.user && 'contactId' in options.user) input.contactId = (options.user as Contact).contactId;
    if (options.user && 'customerId' in options.user) input.customerId = (options.user as Customer).customerId;
    return input;
  }

  // ── Assortment filter ───────────────────────────────────────────────────
  // Resolves crossupsell items against the user's assortment via the same
  // `getProducts` query the listings use, and returns only the items that come
  // back (preserving the input order). Products outside the contact's
  // assortment are dropped — the backend simply omits them, exactly as it does
  // on the catalog/search pages (which scope by userId/companyId). On a query
  // failure we return the input unchanged so the slider isn't blanked.

  const resolveCompanyId = (): number | undefined => {
    if (options.companyId) return options.companyId;
    if (options.user && 'contactId' in options.user) return (options.user as Contact).company?.companyId;
    return undefined;
  };

  async function filterToAssortment(items: (Product | Cluster)[]): Promise<(Product | Cluster)[]> {
    if (!items.length) return items;

    const productIds: number[] = [];
    const clusterIds: number[] = [];
    for (const item of items) {
      if ('productId' in item && (item as Product).productId !== undefined) {
        productIds.push((item as Product).productId);
      } else if ('clusterId' in item && (item as Cluster).clusterId !== undefined) {
        clusterIds.push((item as Cluster).clusterId);
      }
    }
    if (!productIds.length && !clusterIds.length) return items;
    const statuses = [ProductStatus.A, ProductStatus.P, ProductStatus.T, ProductStatus.S];

    // Orderlist scoping only happens on the `category.products` resolver, so
    // verifying through the flat one let out-of-assortment crossupsells pass.
    const catId = configuration.baseCategoryId;
    if (!catId) return items;
    const userId = resolveUserId();
    const companyId = resolveCompanyId();
    const categoryProductSearchInput = {
      ...(productIds.length && { productIds }),
      ...(clusterIds.length && { clusterIds }),
      language,
      page: 1,
      offset: 50,
      statuses,
      hidden: false,
      ...(userId !== undefined && { userId }),
      ...(companyId !== undefined && { companyId }),
    } as CategoryProductSearchInput;
    const filterAvailableAttributeInput: FilterAvailableAttributeInput = { isSearchable: true };
    const variables: CategoryQueryVariables = {
      categoryId: catId,
      language,
      categoryProductSearchInput,
      filterAvailableAttributeInput,
      imageSearchFilters: configuration.imageSearchFiltersGrid,
      imageVariantFilters: configuration.imageVariantFiltersMedium as TransformationsInput,
    };

    try {
      const response = await createServices(graphqlClient).category.getCategory(variables);
      const resolved = ((response?.products as { items?: unknown[] } | undefined)?.items ?? []) as (Product | Cluster)[];
      // By ref, so product 7 and cluster 7 stay apart. The search answers a
      // member's productId with its cluster row, whose `products` lists every
      // member: a member counts only when it was asked for and the row doesn't
      // mark it hidden or unlisted.
      // ponytail: a member an orderlist excludes still passes when a sibling brings
      // the row back; a second query with `class: PRODUCT` would check it exactly.
      const allowed = new Set<string>();
      for (const row of resolved) {
        const own = itemRef(row);
        if (own) allowed.add(own);
        for (const m of (row as Cluster).products ?? []) {
          const listed = m.hidden !== YesNo.Y && (m.status === undefined || statuses.includes(m.status));
          const ref = listed && productIds.includes(m.productId) ? recentlyViewedRef('product', m.productId) : null;
          if (ref) allowed.add(ref);
        }
      }
      // An item counts by its own ref: a cluster needs its own row back.
      return items.filter((item) => {
        const ref = itemRef(item);
        return ref !== null && allowed.has(ref);
      });
    } catch {
      // Verification failed — don't blank the slider; show the raw crossupsells.
      return items;
    }
  }

  function resolveUserId(): number | undefined {
    return resolveListingUserId(options.user, options.configuration);
  }

  // ── Fetch crossupsells ────────────────────────────────────────────────────
  // - includes priceCalculateProductInput
  // - extracts productTo / clusterTo from each Crossupsell

  // Plain functions, no useCallback (React Compiler rule): a hand-kept dependency
  // list went stale on user/company/taxZone. Their identity changes per render.
  async function fetchCrossupsells(input: FetchCrossupsellsInput): Promise<void> {
    const seq = ++latestFetch.current;
    setLoading(true);
    setError(null);
    try {
      const service = createServices(graphqlClient).crossupsell;
      const variables: CrossupsellsQueryVariables = {
        input: {
          page: 1,
          offset: 50,
          ...(input.types && input.types.length > 0 && { types: input.types }),
          ...(input.productId && { productIdsFrom: [input.productId] }),
          ...(input.clusterId && { clusterIdsFrom: [input.clusterId] }),
        },
        language,
        imageSearchFilters: configuration.imageSearchFiltersGrid,
        imageVariantFilters: configuration.imageVariantFiltersMedium as TransformationsInput,
        priceCalculateProductInput: buildPriceInput(),
      };

      const result = await service.getCrossupsells(variables);
      const crossupsells: Crossupsell[] = result?.items ?? [];

      const items: (Product | Cluster)[] = [];
      for (const cu of crossupsells) {
        if (cu.productTo) items.push(cu.productTo as Product);
        else if (cu.clusterTo) items.push(cu.clusterTo as Cluster);
      }

      // Crossupsell relationships are NOT scoped to the user's assortment —
      // they can reference products/clusters the signed-in contact may not
      // order or even open (the PDP returns "not found"). Re-resolve the
      // extracted ids through the assortment-aware `getProducts` query (the
      // same one `fetchProducts` uses, scoped by userId/companyId like the
      // catalog/search listings) and keep only the items that come back, in
      // the original crossupsell order. If this verification call fails we
      // fall back to the raw items so a transient error doesn't blank the
      // slider.
      const orderableItems = await filterToAssortment(items);
      if (seq !== latestFetch.current) return;
      setProducts(orderableItems);
    } catch (e: unknown) {
      if (seq !== latestFetch.current) return;
      setError(e instanceof Error ? e.message : 'Failed to fetch crossupsells');
      setProducts([]);
    } finally {
      if (seq === latestFetch.current) setLoading(false);
    }
  }

  // ── Fetch products (batch) ────────────────────────────────────────────────
  // - uses ProductService.getProducts() (batch), NOT per-item getProduct()
  // - includes statuses filter and filterAvailableAttributeInput

  async function fetchProducts(productIds: number[], clusterIds: number[] = []): Promise<void> {
    if (!productIds.length && !clusterIds.length) return;
    const seq = ++latestFetch.current;
    setLoading(true);
    setError(null);
    try {
      // Route through `category.products`, not the flat `products` resolver:
      // only the category path applies orderlist scoping, so the flat one
      // returned products outside the company's assortment, unpriced.
      const catId = configuration.baseCategoryId;
      if (!catId) {
        setProducts([]);
        return;
      }
      const service = createServices(graphqlClient).category;
      const userId = resolveUserId();
      const companyId = resolveCompanyId();

      const categoryProductSearchInput = {
        ...(productIds.length && { productIds }),
        ...(clusterIds.length && { clusterIds }),
        language,
        page: 1,
        offset: 50,
        statuses: [
          ProductStatus.A,
          ProductStatus.P,
          ProductStatus.T,
          ProductStatus.S,
        ],
        hidden: false,
        ...(userId !== undefined && { userId }),
        ...(companyId !== undefined && { companyId }),
      } as CategoryProductSearchInput;

      const filterAvailableAttributeInput: FilterAvailableAttributeInput = { isSearchable: true };

      const variables: CategoryQueryVariables = {
        categoryId: catId,
        language,
        categoryProductSearchInput,
        priceCalculateProductInput: buildPriceInput(),
        filterAvailableAttributeInput,
        imageSearchFilters: configuration.imageSearchFiltersGrid,
        imageVariantFilters: configuration.imageVariantFiltersMedium as TransformationsInput,
      };

      const response = await service.getCategory(variables);
      if (seq !== latestFetch.current) return;
      const productsResponse = response?.products as { items?: unknown[] } | undefined;
      setProducts((productsResponse?.items ?? []) as (Product | Cluster)[]);
    } catch (e: unknown) {
      if (seq !== latestFetch.current) return;
      setError(e instanceof Error ? e.message : 'Failed to fetch products');
      setProducts([]);
    } finally {
      if (seq === latestFetch.current) setLoading(false);
    }
  }

  // ── Scroll helpers ────────────────────────────────────────────────────────

  function onScroll(containerEl: HTMLElement): void {
    setCanScrollLeft(containerEl.scrollLeft > 0);
    setCanScrollRight(containerEl.scrollLeft + containerEl.clientWidth < containerEl.scrollWidth - 1);
  }

  function scrollLeft(containerEl: HTMLElement, itemWidth = 280): void {
    containerEl.scrollBy({ left: -itemWidth, behavior: 'smooth' });
  }

  function scrollRight(containerEl: HTMLElement, itemWidth = 280): void {
    containerEl.scrollBy({ left: itemWidth, behavior: 'smooth' });
  }

  return {
    products,
    loading,
    error,
    canScrollLeft,
    canScrollRight,
    fetchCrossupsells,
    fetchProducts,
    scrollLeft,
    scrollRight,
    onScroll,
  };
}
