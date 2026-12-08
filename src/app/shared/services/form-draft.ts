import { Observable, Subscription } from 'rxjs'

export interface DraftOptions {
  key: string
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  changes: Observable<unknown>
  snapshot: () => unknown
  restore: (data: any) => void
  confirmRestore: (savedAt: number, outdated?: boolean) => Promise<boolean>
  canPersist?: () => boolean
  autoSave?: boolean
  onAutoSaveChange?: (enabled: boolean) => void
  now?: () => number
  idleMs?: number
  maxWaitMs?: number
}

/** Recovery only: never submits a patient, encounter, inventory movement or consent. */
export class FormDraft {
  public hasPendingChanges = false
  public status = 'Sin cambios pendientes.'
  private baseline = ''
  private lastStored = ''
  private discardedSnapshot = ''
  private idle?: ReturnType<typeof setTimeout>
  private maximum?: ReturnType<typeof setTimeout>
  private subscription?: Subscription
  private disposed = false
  private ready = false
  private now: () => number
  constructor(private options: DraftOptions) { this.now = options.now ?? Date.now }
  public get autoSave() { return this.options.autoSave !== false }
  public setAutoSave(enabled: boolean) {
    this.options.autoSave = enabled
    this.options.onAutoSaveChange?.(enabled)
    this.cancelTimers()
    this.changed()
  }
  public discard() {
    this.cancelTimers()
    try {
      this.options.storage.removeItem(this.options.key)
      this.lastStored = ''
      this.discardedSnapshot = this.checkpoint()
      this.status = 'Borrador descartado. Los cambios del formulario siguen pendientes.'
    } catch { this.status = 'No se pudo descartar el borrador.' }
  }
  get isReady() { return this.ready }
  async start() {
    if (this.options.canPersist?.() === false) return
    this.baseline = JSON.stringify(this.options.snapshot())
    try {
      const raw = this.options.storage.getItem(this.options.key)
      const saved = raw ? JSON.parse(raw) : null
      if (saved && saved.version === 1 && Number.isFinite(saved.savedAt)
        && this.now() - saved.savedAt < 24 * 60 * 60_000 && saved.savedAt <= this.now()) {
        const current = this.options.snapshot() as any
        const outdated = !!current?.revision && saved.data?.revision !== current.revision
        const accepted = await this.options.confirmRestore(saved.savedAt, outdated)
        if (this.disposed) return
        if (accepted) {
          this.options.restore(saved.data)
          this.lastStored = JSON.stringify(this.options.snapshot())
          this.hasPendingChanges = this.lastStored !== this.baseline
          this.status = 'Borrador recuperado. Guarda el formulario para confirmar los datos.'
        } else this.options.storage.removeItem(this.options.key)
      } else if (raw) this.options.storage.removeItem(this.options.key)
    } catch {
      try { this.options.storage.removeItem(this.options.key) } catch { /* Storage may be unavailable. */ }
      this.status = 'No se pudo recuperar el borrador de esta pestaña.'
    }
    if (this.disposed) return
    this.ready = true
    this.subscription = this.options.changes.subscribe(() => this.changed())
  }
  private cancelTimers() {
    clearTimeout(this.idle); clearTimeout(this.maximum)
    this.idle = undefined; this.maximum = undefined
  }
  changed() {
    if (!this.ready || this.disposed || this.options.canPersist?.() === false) return
    const value = JSON.stringify(this.options.snapshot())
    this.hasPendingChanges = value !== this.baseline
    if (value === this.baseline) {
      this.cancelTimers()
      try { this.options.storage.removeItem(this.options.key) } catch { /* Status stays accurate below. */ }
      this.lastStored = ''; this.status = 'Sin cambios pendientes.'; return
    }
    if (value === this.discardedSnapshot) { this.cancelTimers(); return }
    if (value === this.lastStored) { this.cancelTimers(); this.status = 'Borrador protegido en esta pestaña.'; return }
    this.status = 'Cambios pendientes de proteger…'
    if (!this.autoSave) { this.cancelTimers(); this.status = 'Cambios pendientes. Puedes guardar un borrador o guardar la consulta.'; return }
    clearTimeout(this.idle)
    this.idle = setTimeout(() => this.flush(), this.options.idleMs ?? 30_000)
    if (!this.maximum) {
      this.maximum = setTimeout(() => this.flush(), this.options.maxWaitMs ?? 120_000)
    }
  }
  flush(manual = false) {
    if (!manual && !this.autoSave) return
    if (!this.ready || this.disposed || this.options.canPersist?.() === false) return
    this.cancelTimers()
    try {
      const data = this.options.snapshot()
      const value = JSON.stringify(data)
      this.hasPendingChanges = value !== this.baseline
      if (!manual && value === this.discardedSnapshot) return
      if (value === this.baseline || value === this.lastStored) return
      if (value.length > 500_000) throw new Error('Draft too large')
      const savedAt = this.now()
      this.options.storage.setItem(this.options.key, JSON.stringify({ version: 1, savedAt, data }))
      this.lastStored = value
      this.status = `Borrador protegido en esta pestaña (${new Date(savedAt).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}).`
    } catch { this.status = 'No se pudo proteger el borrador. Guarda el formulario antes de salir.' }
  }
  checkpoint() { return JSON.stringify(this.options.snapshot()) }
  committed(checkpoint = this.checkpoint()) {
    this.baseline = checkpoint; this.lastStored = ''; this.cancelTimers()
    this.hasPendingChanges = false
    try { this.options.storage.removeItem(this.options.key) } catch { /* A later recovery still asks the user. */ }
    this.status = 'Datos guardados.'
    if (this.checkpoint() !== checkpoint) this.changed()
  }
  dispose(flushPending = true) {
    if (flushPending) this.flush()
    this.disposed = true
    this.cancelTimers()
    this.subscription?.unsubscribe()
  }
}
