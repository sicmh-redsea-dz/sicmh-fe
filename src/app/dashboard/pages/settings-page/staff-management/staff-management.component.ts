import { Component, OnInit, inject } from '@angular/core'
import { FormBuilder, Validators } from '@angular/forms'
import Swal from 'sweetalert2'
import { SettingsService } from '../../../services/settings-service/settings.service'
import { RoleOption, SettingsUser } from '../../../interface/settings.interface'
import { trackById } from '../../../../shared/utils/track-by'
import { AuthService } from '../../../../auth/services/auth.service'
import { finalize, forkJoin } from 'rxjs'

@Component({
  selector: 'app-staff-management',
  templateUrl: './staff-management.component.html',
  styleUrl: './staff-management.component.css'
})
export class StaffManagementComponent implements OnInit {
  public trackById = trackById
  private fb = inject(FormBuilder)
  private settingsService = inject(SettingsService)
  private authService = inject(AuthService)
  public canUpdateStaff = this.authService.hasPermission('settings.staff.update')

  public roles: RoleOption[] = []
  public users: SettingsUser[] = []
  public submitting = false
  public loadingSpecialties = false

  public isDoctor(user: SettingsUser): boolean {
    const role = this.roles.find((item) => item.id === user.roleId)
    return [role?.key, role?.name, user.roleName].some((value) => {
      const normalized = (value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      return normalized.includes('doctor') || normalized.includes('medic')
    })
  }

  public manageSpecialties(user: SettingsUser): void {
    if (!this.canUpdateStaff || this.loadingSpecialties) return
    this.loadingSpecialties = true
    forkJoin({ catalog: this.settingsService.getSpecialties(), assigned: this.settingsService.getUserSpecialties(user.id) })
      .pipe(finalize(() => this.loadingSpecialties = false))
      .subscribe({
        next: ({ catalog, assigned }) => {
          const options = [...catalog, ...assigned.filter((item) => !catalog.some((entry) => entry.code === item.code))]
          const selected = new Set(assigned.map((item) => item.code))
          const container = document.createElement('div')
          container.style.textAlign = 'left'
          const description = document.createElement('p')
          description.textContent = `Selecciona las especialidades de ${user.name}.`
          container.appendChild(description)
          options.forEach((specialty) => {
            const label = document.createElement('label')
            label.style.display = 'block'
            label.style.padding = '0.4rem'
            const checkbox = document.createElement('input')
            checkbox.type = 'checkbox'
            checkbox.value = specialty.code
            checkbox.checked = selected.has(specialty.code)
            checkbox.style.marginRight = '0.6rem'
            label.append(checkbox, document.createTextNode(`${specialty.name}${specialty.isActive === false ? ' (inactiva)' : ''}`))
            container.appendChild(label)
          })
          Swal.fire({
            title: 'Especialidades médicas',
            html: container,
            showCancelButton: true,
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            showLoaderOnConfirm: true,
            allowOutsideClick: () => !Swal.isLoading(),
            preConfirm: () => {
              const codes = Array.from(container.querySelectorAll<HTMLInputElement>('input:checked')).map((input) => input.value)
              return new Promise<boolean>((resolve) => {
                this.settingsService.updateUserSpecialties(user.id, codes).subscribe({
                  next: () => resolve(true),
                  error: (error) => { Swal.showValidationMessage(String(error)); resolve(false) }
                })
              })
            }
          }).then((result) => {
            if (result.isConfirmed && result.value) Swal.fire('Listo', 'Especialidades actualizadas.', 'success')
          })
        },
        error: (error) => Swal.fire('Error', error, 'error')
      })
  }

  public staffForm = this.fb.group({
    name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    roleId: ['', [Validators.required]],
    phone: [''],
    identification: [''],
    department: [''],
    position: ['']
  })

  ngOnInit(): void {
    this.loadRoles()
    this.loadUsers()
  }

  public submit() {
    if (!this.canUpdateStaff) return
    if (this.staffForm.invalid) {
      this.staffForm.markAllAsTouched()
      return
    }

    const payload = {
      name: this.staffForm.get('name')?.value || '',
      email: this.staffForm.get('email')?.value || '',
      roleId: String(this.staffForm.get('roleId')?.value || ''),
      profile: {
        phone: this.staffForm.get('phone')?.value || '',
        identification: this.staffForm.get('identification')?.value || '',
        department: this.staffForm.get('department')?.value || '',
        position: this.staffForm.get('position')?.value || ''
      }
    }

    this.submitting = true
    this.settingsService.createUser(payload)
      .pipe(finalize(() => {
        this.submitting = false
      }))
      .subscribe({
        next: (result) => {
          const extra = result.tempPassword
            ? `Contraseña temporal: ${result.tempPassword}`
            : 'Correo enviado con contraseña temporal.'
          Swal.fire('Usuario creado', extra, 'success')
          this.staffForm.reset()
          this.loadUsers()
        },
        error: (err) => Swal.fire('Error', err, 'error')
      })
  }

  private loadRoles() {
    this.settingsService.getRoles()
      .subscribe({
        next: (roles) => {
          this.roles = roles
        }
      })
  }

  public deleteUser(user: SettingsUser) {
    if (!this.canUpdateStaff) return
    Swal.fire({
      title: '¿Eliminar usuario?',
      html: `Se eliminará <strong>${user.name}</strong> del sistema. Esta acción no se puede deshacer.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#ef4444'
    }).then((result) => {
      if (!result.isConfirmed) return
      this.settingsService.deleteUser(user.id)
        .subscribe({
          next: () => {
            Swal.fire('Eliminado', `${user.name} fue eliminado.`, 'success')
            this.loadUsers()
          },
          error: (err) => Swal.fire('Error', err, 'error')
        })
    })
  }

  public changePassword(user: SettingsUser) {
    if (!this.canUpdateStaff) return
    Swal.fire({
      title: 'Cambiar contraseña',
      html: `
        <p>Nueva contraseña para <strong>${user.name}</strong></p>
        <input id="swal-new-password" type="password" class="swal2-input"
          placeholder="Nueva contraseña (mín. 6 caracteres)" autocomplete="new-password">
        <input id="swal-confirm-password" type="password" class="swal2-input"
          placeholder="Confirmar contraseña" autocomplete="new-password">
      `,
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      focusConfirm: false,
      preConfirm: () => {
        const popup = Swal.getPopup()!
        const password = (popup.querySelector('#swal-new-password') as HTMLInputElement).value
        const confirmation = (popup.querySelector('#swal-confirm-password') as HTMLInputElement).value
        if (!password || password.length < 6) {
          Swal.showValidationMessage('La contraseña debe tener al menos 6 caracteres.')
          return
        }
        if (password !== confirmation) {
          Swal.showValidationMessage('Las contraseñas no coinciden.')
          return
        }
        return password
      }
    }).then((result) => {
      if (!result.isConfirmed || !result.value) return
      this.settingsService.changeUserPassword(user.id, result.value)
        .subscribe({
          next: () => Swal.fire('Actualizada', 'La contraseña fue cambiada exitosamente.', 'success'),
          error: (err) => Swal.fire('Error', err, 'error')
        })
    })
  }

  private loadUsers() {
    this.settingsService.getUsers()
      .subscribe({
        next: (users) => {
          this.users = users
        }
      })
  }
}
