import { Component, Input } from '@angular/core'

@Component({
  selector: 'app-password-toggle',
  standalone: true,
  template: `<button type="button" (click)="toggle()" [attr.aria-controls]="input.id || null"
    [attr.aria-pressed]="visible" [attr.aria-label]="visible ? 'Ocultar ' + label : 'Mostrar ' + label">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path [attr.d]="visible ? 'M3 3l18 18' : null"/></svg>
  </button>`,
  styles: [`:host{position:absolute;right:4px;top:50%;transform:translateY(-50%);display:flex}button{display:grid;place-items:center;width:40px;height:40px;background:transparent;border:0;border-radius:6px;color:#0e7490;cursor:pointer}button:hover{background:#0e749010}button:focus-visible{outline:2px solid #0e7490;outline-offset:1px}`]
})
export class PasswordToggleComponent {
  @Input({ required: true }) input!: HTMLInputElement
  @Input() label = 'contraseña'
  get visible() { return this.input.type === 'text' }
  toggle() { this.input.type = this.visible ? 'password' : 'text' }
}
