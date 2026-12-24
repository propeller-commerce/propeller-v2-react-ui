// @vitest-environment happy-dom
/**
 * useCheckout.placeOrder — an over-limit purchaser cannot place an order, by any caller.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useCheckout, type UseCheckoutReturn } from '../useCheckout';

const { calls, cartTotal, legacy, unfinished } = vi.hoisted(() => ({
  calls: [] as string[],
  cartTotal: { value: 0, gross: undefined as number | undefined },
  legacy: { on: false },
  unfinished: { on: false },
}));

vi.mock('@propeller-commerce/propeller-v2-core-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@propeller-commerce/propeller-v2-core-ui')>();
  return {
    ...actual,
    // core-ui 0.13.2 compared totalGross; `legacy.on` replays that.
    isCheckoutAllowed: (user: never, companyId: never, cart: { total?: { totalGross?: number } } | null) => {
      if (!legacy.on) return actual.isCheckoutAllowed(user, companyId, cart as never);
      const pac = actual.findPurchaserPac(user, companyId);
      return !pac || (cart?.total?.totalGross ?? 0) <= (pac.authorizationLimit ?? 0);
    },
    createServices: () => ({
      cart: {
        getCart: async () => {
          calls.push('getCart');
          return {
            cartId: 'c1',
            orderStatus: unfinished.on ? 'UNFINISHED' : 'NEW',
            items: [{ itemId: 'i1', quantity: 3 }],
            total: { totalNet: cartTotal.value, totalGross: cartTotal.gross ?? cartTotal.value },
          };
        },
        updateCart: async () => ({}),
        updateCartItem: async ({ itemId, input }: { itemId: string; input: { quantity: number } }) => {
          calls.push(`updateCartItem ${itemId} x${input.quantity}`);
          return {};
        },
        processCart: async () => {
          calls.push('processCart');
          return { cartOrderId: 77 };
        },
      },
      order: { setOrderStatus: async () => ({}), triggerQuoteSendRequest: async () => ({}) },
    }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const purchaser = {
  contactId: 5,
  company: { companyId: 11 },
  purchaseAuthorizationConfigs: { items: [{ purchaseRole: 'PURCHASER', authorizationLimit: 500, company: { companyId: 11 } }] },
} as never;

let root: Root | undefined;
let api: UseCheckoutReturn;

const client = {} as never;
const configuration = {};

function Probe({ user }: { user: unknown }) {
  api = useCheckout({ graphqlClient: client, user: user as never, configuration });
  return null;
}

function mount(user: unknown): void {
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe user={user} />));
}

afterEach(() => {
  act(() => root?.unmount());
  calls.length = 0;
  cartTotal.gross = undefined;
  legacy.on = false;
  unfinished.on = false;
});

describe('placeOrder and the purchase-authorization limit', () => {
  it('refuses an over-limit order for a purchaser, before processing the cart', async () => {
    cartTotal.value = 600;
    mount(purchaser);
    let result: unknown;
    await act(async () => {
      result = await api.placeOrder({ cartId: 'c1', orderStatus: 'NEW' });
    });
    expect(result).toMatchObject({ ok: false });
    expect(calls).not.toContain('processCart');
  });

  it('places an order within the limit', async () => {
    cartTotal.value = 400;
    mount(purchaser);
    let result: unknown;
    await act(async () => {
      result = await api.placeOrder({ cartId: 'c1', orderStatus: 'NEW' });
    });
    expect(result).toMatchObject({ ok: true });
  });

  it('does not check for someone without a limit, or for a quote request', async () => {
    cartTotal.value = 9999;
    mount({ contactId: 6, company: { companyId: 11 } });
    await act(async () => {
      await api.placeOrder({ cartId: 'c1', orderStatus: 'NEW' });
    });
    mount(purchaser);
    await act(async () => {
      await api.placeOrder({ cartId: 'c1', orderStatus: 'REQUEST', isQuoteMode: true });
    });
    expect(calls.filter((c) => c === 'processCart')).toHaveLength(2);
  });

  it('sees a user that loads after mount', async () => {
    cartTotal.value = 600;
    mount(null);
    act(() => root!.render(<Probe user={purchaser} />));
    let result: unknown;
    await act(async () => {
      result = await api.placeOrder({ cartId: 'c1', orderStatus: 'NEW' });
    });
    expect(result).toMatchObject({ ok: false });
    expect(calls).not.toContain('processCart');
  });

  it('compares incl. VAT with a core-ui that reads totalGross', async () => {
    legacy.on = true;
    cartTotal.value = 545;
    cartTotal.gross = 450;
    mount(purchaser);
    let result: unknown;
    await act(async () => {
      result = await api.placeOrder({ cartId: 'c1', orderStatus: 'NEW' });
    });
    expect(result).toMatchObject({ ok: false });
    expect(calls).not.toContain('processCart');
  });
});

describe('placeOrder with an order still waiting for its payment', () => {
  it('saves a line, quantity unchanged, first: the API then places a new order', async () => {
    unfinished.on = true;
    mount(null);
    await act(async () => {
      await api.placeOrder({ cartId: 'c1', orderStatus: 'UNFINISHED', finalizeOrder: false });
    });
    expect(calls).toEqual(['getCart', 'updateCartItem i1 x3', 'processCart']);
  });

  it('leaves the lines of any other cart alone', async () => {
    mount(null);
    await act(async () => {
      await api.placeOrder({ cartId: 'c1', orderStatus: 'UNFINISHED', finalizeOrder: false });
    });
    expect(calls).toEqual(['getCart', 'processCart']);
  });
});
