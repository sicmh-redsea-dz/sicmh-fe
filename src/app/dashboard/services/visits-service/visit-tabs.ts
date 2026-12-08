/** Coordination only. No patient names or clinical contents are broadcast or stored. */
export class VisitTabs {
  private channel?: BroadcastChannel
  private timer?: ReturnType<typeof setInterval>
  private peers = new Map<string, number>()
  private id = crypto.randomUUID()
  private closed = false
  constructor(scope: string, private changed: (count: number) => void) {
    if (typeof BroadcastChannel === 'undefined') return
    try { this.channel = new BroadcastChannel(`medit-edit:${scope}`) } catch { return }
    this.channel.onmessage = ({ data }) => {
      if (!data || typeof data.id !== 'string' || data.id === this.id) return
      if (data.type === 'leave') this.peers.delete(data.id)
      else if (['hello', 'present', 'saved'].includes(data.type)) {
        this.peers.set(data.id, Date.now())
        if (data.type === 'hello') this.send('present')
        if (data.type === 'saved') window.dispatchEvent(new Event('visit-saved'))
      }
      this.refresh()
    }
    this.send('hello')
    this.timer = setInterval(() => { this.send('present'); this.refresh() }, 4000)
    window.addEventListener('pagehide', this.leave)
  }
  private send(type: string) { if (!this.closed) this.channel?.postMessage({ id: this.id, type }) }
  private leave = () => this.send('leave')
  private refresh() {
    for (const [id, time] of this.peers) if (Date.now() - time > 16000) this.peers.delete(id)
    this.changed(this.peers.size)
  }
  saved() { this.send('saved') }
  close() {
    this.leave(); this.closed = true; clearInterval(this.timer); this.channel?.close()
    window.removeEventListener('pagehide', this.leave)
  }
}
