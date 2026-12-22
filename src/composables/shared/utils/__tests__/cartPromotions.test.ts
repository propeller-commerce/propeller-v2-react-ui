import { describe, it, expect } from 'vitest';
import type { Cart, CartBaseItem } from '@propeller-commerce/propeller-sdk-v2';
import { linePromotion, orderTotalPromotionNames } from '../cartPromotions';

// 4 pieces at 10.00 excl. VAT (12.10 incl. 21% VAT); a promotion takes 2.50 off 2 of them.
const line = {
  price: 10,
  priceNet: 12.1,
  totalSum: 35,
  totalSumNet: 42.35,
  quantity: 4,
  incentive: { name: 'Two for less', quantity: 2, price: -2.5, code: 'D' },
} as unknown as CartBaseItem;

describe('linePromotion', () => {
  it('gives the discount per piece and the total before it, excl. VAT', () => {
    expect(linePromotion(line, false)).toEqual({ name: 'Two for less', quantity: 2, discountPerPiece: 2.5, totalBefore: 40 });
  });

  it('scales the amounts by the line VAT when prices include it', () => {
    const p = linePromotion(line, true)!;
    expect(p.discountPerPiece).toBeCloseTo(3.025, 6);
    expect(p.totalBefore).toBeCloseTo(48.4, 6);
  });

  it('is null for a line without a promotion or with a zero discount', () => {
    expect(linePromotion({ ...line, incentive: undefined } as CartBaseItem, false)).toBeNull();
    expect(linePromotion({ ...line, incentive: { ...line.incentive!, price: 0 } } as CartBaseItem, false)).toBeNull();
    expect(linePromotion(null, false)).toBeNull();
  });

  it('is null for a positive price or no covered pieces', () => {
    expect(linePromotion({ ...line, incentive: { ...line.incentive!, price: 2.5 } } as CartBaseItem, false)).toBeNull();
    expect(linePromotion({ ...line, incentive: { ...line.incentive!, quantity: 0 } } as CartBaseItem, false)).toBeNull();
  });

  // Unit prices are rounded to cents: 0.12 / 0.10 reads 20% VAT where the line totals say 21%.
  it('takes the VAT ratio from the line totals before the unit prices', () => {
    const cheap = { ...line, price: 0.1, priceNet: 0.12, totalSum: 100, totalSumNet: 121, incentive: { ...line.incentive!, price: -0.05 } } as CartBaseItem;
    expect(linePromotion(cheap, true)!.discountPerPiece).toBeCloseTo(0.0605, 6);
  });

  it('takes the VAT ratio from the unit prices when the line total is zero', () => {
    const p = linePromotion({ ...line, totalSum: 0, totalSumNet: 0 } as CartBaseItem, true)!;
    expect(p.discountPerPiece).toBeCloseTo(3.025, 6);
  });

  it('is null incl. VAT when the VAT ratio reads zero', () => {
    expect(linePromotion({ ...line, totalSum: 0, totalSumNet: 0, priceNet: 0 } as CartBaseItem, true)).toBeNull();
  });

  it('is null incl. VAT when no VAT ratio can be read', () => {
    const free = { ...line, price: 0, priceNet: 0, totalSum: 0, totalSumNet: 0 } as CartBaseItem;
    expect(linePromotion(free, true)).toBeNull();
    expect(linePromotion(free, false)).toEqual({ name: 'Two for less', quantity: 2, discountPerPiece: 2.5, totalBefore: 5 });
  });
});

describe('orderTotalPromotionNames', () => {
  it('names only the promotions on the order total', () => {
    const cart = {
      appliedIncentives: [
        { name: '+Event beurscode EVENT2027: 3% korting', action: 'GIVE_DISCOUNT_TO_ORDER_TOTAL' },
        { name: 'Two for less', action: 'GIVE_DISCOUNT_TO_ORDER_ITEM' },
        { name: 'Free sample', action: 'ADD_PRODUCT_TO_BONUS_ITEMS' },
        { name: '', action: 'GIVE_DISCOUNT_TO_ORDER_TOTAL' },
      ],
    } as unknown as Cart;
    expect(orderTotalPromotionNames(cart)).toEqual(['+Event beurscode EVENT2027: 3% korting']);
  });

  it('is empty without applied incentives', () => {
    expect(orderTotalPromotionNames({} as Cart)).toEqual([]);
    expect(orderTotalPromotionNames(null)).toEqual([]);
  });
});
