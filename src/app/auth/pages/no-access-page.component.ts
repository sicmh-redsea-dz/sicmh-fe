import { Component, inject } from '@angular/core'
import { Router } from '@angular/router'
import { AuthService } from '../services/auth.service'

@Component({
  standalone: true,
  selector: 'app-no-access-page',
  template: `<section style="padding: 2rem" aria-labelledby="no-access-title">
    <h1 id="no-access-title">Sin acceso</h1>
    <p>No tienes permisos para acceder a ninguna página. Contacta al administrador de tu empresa.</p>
    <button type="button" (click)="logout()">Cerrar sesión</button>
  </section>`,
})
export class NoAccessPageComponent {
  private auth = inject(AuthService)
  private router = inject(Router)

  logout(): void {
    this.auth.logout()
    void this.router.navigateByUrl('/auth/login')
  }
}
