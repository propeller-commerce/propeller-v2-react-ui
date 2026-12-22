import type { Cart, CartBaseItem } from '@propeller-commerce/propeller-sdk-v2';

export interface LinePromotion {
  /** The promotion's name. */
  name: string;
  /** Pieces the promotion covers. */
  quantity: number;
  /** Discount per covered piece, in the VAT mode shown. */
  discountPerPiece: number;
  /** The line total before the promotion, in the VAT mode shown. */
  totalBefore: number;
}

/** The cart-line fields the promotion amounts come from (main or bonus line). */
export type PromotedLine = Pick<CartBaseItem, 'price' | 'priceNet' | 'totalSum' | 'totalSumNet' | 'incentive'>;

/** Incl./excl. VAT ratio of a line: line totals first (unit prices are rounded to cents), unit prices when the total is zero. */
function vatRatio(item: PromotedLine): number | null {
  const total = Number(item.totalSum || 0);
  if (total) return Number(item.totalSumNet || 0) / total;
  const price = Number(item.price || 0);
  return price ? Number(item.priceNet || 0) / price : null;
}

/** The promotion that discounted a cart line, with amounts in the VAT mode shown; null without one. */
export function linePromotion(item: PromotedLine | null | undefined, includeTax: boolean): LinePromotion | null {
  const incentive = item?.incentive;
  const price = Number(incentive?.price || 0);
  const quantity = Number(incentive?.quantity || 0);
  if (!item || !incentive || price >= 0 || quantity <= 0) return null;
  const ratio = includeTax ? vatRatio(item) : 1;
  if (!ratio || ratio <= 0) return null;
  const discountPerPiece = Math.abs(price) * ratio;
  const total = Number((includeTax ? item.totalSumNet : item.totalSum) || 0);
  return { name: incentive.name || '', quantity, discountPerPiece, totalBefore: total + discountPerPiece * quantity };
}

/** Names of the promotions that discount the order total, which the cart's total discount covers. */
export function orderTotalPromotionNames(cart: Cart | null | undefined): string[] {
  return (cart?.appliedIncentives ?? [])
    .filter((incentive) => incentive?.action === 'GIVE_DISCOUNT_TO_ORDER_TOTAL' && !!incentive.name)
    .map((incentive) => incentive.name);
}
