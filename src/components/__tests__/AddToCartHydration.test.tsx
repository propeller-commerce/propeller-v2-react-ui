// @vitest-environment happy-dom
/**
 * React does not repair attributes that differ between the server's HTML and the first client render.
 * The server never sees the cart in localStorage, so a hold rendered there must not outlive hydration.
 */

import { afterEach, describe, it, expect, vi } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { GraphQLClient } from '@propeller-commerce/propeller-sdk-v2';
import { PropellerDepsProvider, PropellerProvider, createServices } from '../../index';
import AddToCart from '../AddToCart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const graphqlClient = new GraphQLClient({ endpoint: 'https://example.test/graphql' });
const services = createServices(graphqlClient);
const product = { productId: 1, minimumQuantity: 1, unit: 1 } as never;

const app = (user: unknown, cartId?: string) => (
  <PropellerDepsProvider value={{ graphqlClient, services, currency: '€', configuration: {} }}>
    <PropellerProvider
      value={{ user, isAuthenticated: true, companyId: undefined, language: 'EN', includeTax: false, portalMode: 'open' } as never}
    >
      <AddToCart product={product} createCart cartId={cartId} />
    </PropellerProvider>
  </PropellerDepsProvider>
);

let root: Root;
let box: HTMLDivElement;
const button = () => box.querySelector<HTMLButtonElement>('.propeller-add-to-cart__submit')!;

async function hydrate(user: unknown, cartId?: string) {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  box = document.createElement('div');
  document.body.append(box);
  box.innerHTML = renderToString(app(null));
  await act(async () => {
    root = hydrateRoot(box, app(user, cartId), { onRecoverableError: () => {} });
  });
}

afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe('AddToCart after a full page load by a signed-in shopper', () => {
  it('is enabled when the browser already knows the cart', async () => {
    await hydrate(null, 'cart-1');
    expect(button().disabled).toBe(false);
    await act(async () => root.render(app({ contactId: 7 }, 'cart-1')));
    expect(button().disabled).toBe(false);
    expect(button().hasAttribute('aria-busy')).toBe(false);
  });

  it('is enabled when the browser already knows the user', async () => {
    await hydrate({ contactId: 7 });
    expect(button().disabled).toBe(false);
  });

  it('still holds without a cart until the user has loaded', async () => {
    await hydrate(null);
    expect(button().disabled).toBe(true);
    await act(async () => root.render(app({ contactId: 7 })));
    expect(button().disabled).toBe(false);
  });
});
