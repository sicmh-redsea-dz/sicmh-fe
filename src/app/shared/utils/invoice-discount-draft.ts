export interface DiscountDraftValues {
  discountType: 'percentage' | 'amount'
  discount: number
  discountAmount: number
  elderlyDiscount: boolean
  elderlyDiscountPercent: number
  promCode: string
}

export function discountDraftValues(raw: Partial<DiscountDraftValues>): DiscountDraftValues {
  return { discountType: raw.discountType === 'amount' ? 'amount' : 'percentage',
    discount: Number(raw.discount ?? 0), discountAmount: Number(raw.discountAmount ?? 0),
    elderlyDiscount: !!raw.elderlyDiscount, elderlyDiscountPercent: Number(raw.elderlyDiscountPercent ?? 0),
    promCode: String(raw.promCode ?? '') }
}

export class InvoiceDiscountDraft {
  private base: string
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
    private key: string, baseline: DiscountDraftValues, private now = Date.now) {
    this.base = JSON.stringify(baseline)
  }
  restore(): { values?: DiscountDraftValues; conflict?: boolean } {
    try {
      const raw = this.storage.getItem(this.key)
      if (!raw) return {}
      const saved = JSON.parse(raw)
      if (saved.version !== 1 || !Number.isFinite(saved.savedAt) || saved.savedAt > this.now()
          || this.now() - saved.savedAt >= 24 * 60 * 60_000 || !saved.values) {
        this.clear(); return {}
      }
      const values = discountDraftValues(saved.values)
      if (JSON.stringify(values) === this.base) { this.clear(); return {} }
      // A server-side change must not be replaced silently by an older local draft.
      if (saved.base !== this.base) { this.clear(); return { conflict: true } }
      return { values }
    } catch { return {} }
  }
  remember(values: DiscountDraftValues): 'saved' | 'clear' | 'unavailable' {
    try {
      if (JSON.stringify(values) === this.base) { this.clear(); return 'clear' }
      this.storage.setItem(this.key, JSON.stringify({ version: 1, base: this.base, savedAt: this.now(), values }))
      return 'saved'
    } catch { return 'unavailable' }
  }
  acknowledge(values: DiscountDraftValues) {
    const previousBase = this.base
    this.base = JSON.stringify(values)
    try {
      const raw = this.storage.getItem(this.key)
      if (!raw) return
      const saved = JSON.parse(raw)
      if (JSON.stringify(discountDraftValues(saved.values ?? {})) === this.base) this.clear()
      else if (saved.base === previousBase) {
        saved.base = this.base
        this.storage.setItem(this.key, JSON.stringify(saved))
      }
    } catch { /* Keep a recoverable draft if storage is unavailable. */ }
  }
  clear() { try { this.storage.removeItem(this.key) } catch { /* Storage may be disabled. */ } }
}

export const invoiceDiscountDraftKey = (tenant: string, user: string, invoice: string) =>
  `invoiceDiscountDraft:v1:${encodeURIComponent(tenant)}:${encodeURIComponent(user)}:${encodeURIComponent(invoice)}`
