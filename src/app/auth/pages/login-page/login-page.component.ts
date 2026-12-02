import Swal from 'sweetalert2'
import { Router } from '@angular/router'
import { Component, inject } from '@angular/core'
import { FormBuilder, FormGroup, Validators } from '@angular/forms'
import { AuthService } from '../../services/auth.service'
import { formatApiError } from '../../../shared/utils/api-error'

@Component({
  selector: 'app-login-page',
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.css'
})
export class LoginPageComponent {
  private fb = inject(FormBuilder)
  private authService = inject(AuthService)
  private router = inject(Router)
  public isSubmitting = false

  public loginForm: FormGroup = this.fb.group({
    email        : ['', [Validators.required, Validators.email]],
    password     : ['', [Validators.required, Validators.minLength(6)]],
    codigoEmpresa: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(10), Validators.pattern(/^[a-zA-Z0-9]+$/)]]
  })

  submit() {
    if (this.isSubmitting) return
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched()
      return
    }
    const { email, password, codigoEmpresa } = this.loginForm.value
    this.isSubmitting = true

    this.authService.login(email, password, codigoEmpresa)
      .subscribe({
        next: async () => {
          try {
            await this.router.navigateByUrl(this.authService.resumeUrl())
          } finally {
            this.isSubmitting = false
          }
        },
        error: (err) => {
          this.isSubmitting = false
          void Swal.fire('Error', this.getErrorMessage(err), 'error')
        }
      })
  }

  private getErrorMessage(err: any): string {
    const message = formatApiError(err)
    if (Array.isArray(message)) {
      return message.map((item) => item.msg).join(', ')
    }
    return message || 'No se pudo iniciar sesión'
  }
}
