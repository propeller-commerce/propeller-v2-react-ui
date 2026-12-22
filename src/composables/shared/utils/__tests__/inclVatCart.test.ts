import { describe, it, expect } from 'vitest';
import { inclVatCart } from '../inclVatCart';

describe('inclVatCart', () => {
  it('copies totalNet into totalGross and keeps the rest of the cart', () => {
    const cart = { cartId: 'c1', purchaseAuthorizationRequired: true, total: { totalNet: 545, totalGross: 450 } };
    expect(inclVatCart(cart)).toEqual({
      cartId: 'c1',
      purchaseAuthorizationRequired: true,
      total: { totalNet: 545, totalGross: 545 },
    });
    expect(cart.total.totalGross).toBe(450);
  });

  it('passes a missing cart or total through', () => {
    expect(inclVatCart(null)).toBeNull();
    expect(inclVatCart(undefined)).toBeUndefined();
    expect(inclVatCart({ cartId: 'c1' })).toEqual({ cartId: 'c1' });
  });
});
