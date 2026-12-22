/**
 * Cart promotions: a discounted line shows its promotion and the total before
 * it; the summary names the promotions behind the order-total discount.
 */

import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import CartItem from '../CartItem';
import CartSummary from '../CartSummary';
import type { Cart, CartMainItem } from '@propeller-commerce/propeller-sdk-v2';

const render = (el: React.ReactElement) => renderToString(el).replace(/<!-- -->/g, '');

// 4 pieces at 10.00 excl. VAT; a promotion takes 2.50 off 2 of them.
const LINE = {
  itemId: 1,
  quantity: 4,
  price: 10,
  priceNet: 12.1,
  totalSum: 35,
  totalSumNet: 42.35,
  product: { productId: 7, sku: 'SKU-7', names: [{ language: 'NL', value: 'Pen' }] },
  incentive: { name: 'Two for less', quantity: 2, price: -2.5, code: 'D' },
} as unknown as CartMainItem;

describe('CartItem promotion', () => {
  it('shows the badge, name, discount per piece and the total before it', () => {
    const html = render(<CartItem cartId="c1" cartItem={LINE} includeTax={false} language="NL" />);
    expect(html).toContain('propeller-cart-item__promotion-badge');
    expect(html).toContain('Promotion');
    expect(html).toContain('Two for less');
    expect(html).toContain('€ 2,50 discount per piece on 2 pcs');
    expect(html).toMatch(/__price-before[^>]*>.*€ 40,00<\/s>/);
    expect(html).toMatch(/__price [^>]*>€ 35,00</);
  });

  it('uses the labels and the VAT mode shown', () => {
    const html = render(
      <CartItem
        cartId="c1"
        cartItem={LINE}
        includeTax
        language="NL"
        labels={{ promotion: 'Actie', promotionDiscountPerPiece: '{amount} korting per stuk op {quantity} st.' }}
      />
    );
    expect(html).toContain('Actie');
    expect(html).toContain('€ 3,03 korting per stuk op 2 st.');
    expect(html).toMatch(/__price-before[^>]*>.*€ 48,40<\/s>/);
  });

  it('renders no promotion markup for a line without one', () => {
    const html = render(<CartItem cartId="c1" cartItem={{ ...LINE, incentive: undefined } as CartMainItem} language="NL" />);
    expect(html).not.toContain('__promotion');
    expect(html).not.toContain('__price-before');
  });
});

const CART = {
  cartId: 'c1',
  total: { subTotal: 48.19, discount: 1.45, totalGross: 46.74, totalNet: 56.56 },
  taxLevels: [],
  appliedIncentives: [
    { name: '+Event beurscode EVENT2027: 3% korting', action: 'GIVE_DISCOUNT_TO_ORDER_TOTAL' },
    { name: 'Two for less', action: 'GIVE_DISCOUNT_TO_ORDER_ITEM' },
  ],
} as unknown as Cart;

describe('CartSummary promotions', () => {
  it('names the order-total promotions under the discount row', () => {
    const html = render(<CartSummary cart={CART} showCheckoutButton={false} />);
    expect(html).toMatch(/data-row="discount"[\s\S]*data-row="promotions"/);
    expect(html).toContain('+Event beurscode EVENT2027: 3% korting');
    expect(html).not.toContain('Two for less');
  });

  it('shows no list without an order-total promotion or without a discount', () => {
    const noOrderTotal = { ...CART, appliedIncentives: [CART.appliedIncentives![1]] } as Cart;
    expect(render(<CartSummary cart={noOrderTotal} showCheckoutButton={false} />)).not.toContain('data-row="promotions"');
    const noDiscount = { ...CART, total: { ...CART.total, discount: 0 } } as Cart;
    expect(render(<CartSummary cart={noDiscount} showCheckoutButton={false} />)).not.toContain('data-row="promotions"');
  });
});
