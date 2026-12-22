/** The cart with `totalGross` set to its incl.-VAT total, so any core-ui version compares the limit incl. VAT. */
export function inclVatCart<T>(cart: T): T {
  const total = (cart as { total?: { totalNet?: number | null } | null } | null | undefined)?.total;
  if (!cart || !total) return cart;
  return { ...cart, total: { ...total, totalGross: total.totalNet } } as T;
}
