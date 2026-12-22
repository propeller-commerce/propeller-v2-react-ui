/**
 * AddToCart's server HTML never holds: the browser may already know the cart, and React would keep
 * the server's `disabled`. The hold itself starts in the browser, see AddToCartHydration.test.tsx.
 */

import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { GraphQLClient } from '@propeller-commerce/propeller-sdk-v2';
import { PropellerDepsProvider, PropellerProvider, createServices } from '../../index';
import AddToCart from '../AddToCart';

const graphqlClient = new GraphQLClient({ endpoint: 'https://example.test/graphql' });
const services = createServices(graphqlClient);
const DISABLED = / disabled=""/;
const product = { productId: 1, minimumQuantity: 1, unit: 1 } as never;

function submitTag(scope: { user: unknown; isAuthenticated?: boolean }, cartId?: string): string {
  const html = renderToString(
    <PropellerDepsProvider value={{ graphqlClient, services, currency: '€', configuration: {} }}>
      <PropellerProvider
        value={{ companyId: undefined, language: 'EN', includeTax: false, portalMode: 'open', ...scope } as never}
      >
        <AddToCart product={product} createCart cartId={cartId} />
      </PropellerProvider>
    </PropellerDepsProvider>,
  );
  return html.match(/<button[^>]*propeller-add-to-cart__submit[^>]*>/)?.[0] ?? '';
}

describe('AddToCart server HTML while the user is loading', () => {
  it('is not disabled by the server when authenticated but the user has not loaded', () => {
    const tag = submitTag({ user: null, isAuthenticated: true });
    expect(tag).not.toBe('');
    expect(tag).not.toMatch(DISABLED);
    expect(tag).not.toContain('aria-busy');
  });

  it('is enabled for a guest', () => {
    expect(submitTag({ user: null, isAuthenticated: false })).not.toMatch(DISABLED);
    expect(submitTag({ user: null })).not.toMatch(DISABLED);
  });

  it('is enabled once the user has loaded', () => {
    expect(submitTag({ user: { contactId: 7 }, isAuthenticated: true })).not.toMatch(DISABLED);
  });
});

describe('AddToCart with a known cart', () => {
  it('does not hold when the cart already exists', () => {
    expect(submitTag({ user: null, isAuthenticated: true }, 'cart-1')).not.toMatch(DISABLED);
  });
});
