export type DiscountType = 'percentage' | 'amount'

export function invoiceTotals(subtotal: number, elderlyPercent = 0, discount = 0, discountType: DiscountType = 'percentage') {
  const cents = Math.max(0, Math.round((subtotal + Number.EPSILON) * 100))
  const discountCents = discountType === 'amount'
    ? Math.round(cents * elderlyPercent / 100) + Math.round((discount + Number.EPSILON) * 100)
    : Math.round(cents * Math.min(100, elderlyPercent + discount) / 100)
  const applied = Math.min(cents, Math.max(0, discountCents))
  return { subtotal: cents / 100, discountAmount: applied / 100, total: (cents - applied) / 100 }
}
