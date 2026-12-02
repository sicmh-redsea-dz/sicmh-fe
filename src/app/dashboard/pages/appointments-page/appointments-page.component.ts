import { formatNewDate } from '../../../shared/utils/date-formatters'
import { Component, inject, ViewChild, AfterViewInit, OnInit } from '@angular/core'
import { FormBuilder, FormGroup, Validators } from '@angular/forms'
import { CalendarOptions } from '@fullcalendar/core'
import { FullCalendarComponent } from '@fullcalendar/angular'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import Swal from 'sweetalert2'

import { SchedulingService } from '../../services/scheduling-service/scheduling.service'
import { toAppointmentLocalInput, toAppointmentInstant } from '../../services/scheduling-service/appointment-datetime'
import { Cita, CitaTipo, CitaEstado, Doctor, TIPO_COLORS, TIPO_LABELS, ESTADO_LABELS, SOURCE_LABELS } from '../../interface/cita.interface'
import { AuthService } from '../../../auth/services/auth.service'
import { formatApiError } from '../../../shared/utils/api-error'
import { trackById, trackBySelf } from '../../../shared/utils/track-by'

@Component({
  selector: 'app-appointments-page',
  templateUrl: './appointments-page.component.html',
  styleUrl: './appointments-page.component.css'
})
export class AppointmentsPageComponent implements OnInit, AfterViewInit {
  public trackById = trackById
  public trackBySelf = trackBySelf
  public trackByCitaId = (_: number, c: Cita) => c.CitaID
  @ViewChild('calendarRef') calendarRef!: FullCalendarComponent

  private fb                = inject(FormBuilder)
  private schedulingService = inject(SchedulingService)
  private authService       = inject(AuthService)

  // ── Selected-day appointments ────────────────────────────────────────
  selectedDate: string | null = null
  selectedCitas: Cita[] = []

  doctorFilter = ''

  get doctorFilterOptions(): { id: string; nombre: string }[] {
    const options = new Map(this.doctors.map(doctor => [doctor.id, doctor.nombre]))
    for (const cita of this.selectedCitas) {
      if (cita.PersonalID && !options.has(cita.PersonalID)) {
        options.set(cita.PersonalID, cita.NombreDoctor || 'Doctor no disponible')
      }
    }
    return Array.from(options, ([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }

  get filteredCitas(): Cita[] {
    if (!this.doctorFilter) return this.selectedCitas
    return this.selectedCitas.filter(cita => this.doctorFilter === 'unassigned'
      ? !cita.PersonalID : cita.PersonalID === this.doctorFilter)
  }

  // ── Scheduling modal ─────────────────────────────────────────────────
  showModal    = false
  isSaving     = false
  editingCita: Cita | null = null
  doctors:     Doctor[] = []

  readonly TIPO_LABELS   = TIPO_LABELS
  readonly ESTADO_LABELS = ESTADO_LABELS
  readonly SOURCE_LABELS = SOURCE_LABELS
  readonly tipoOptions   = Object.keys(TIPO_LABELS)   as CitaTipo[]
  readonly estadoOptions = Object.keys(ESTADO_LABELS) as CitaEstado[]
  sources: string[] = []

  citaForm: FormGroup = this.fb.group({
    titulo:                   ['', Validators.required],
    tipo:                     ['consulta', Validators.required],
    estado:                   ['pendiente', Validators.required],
    source:                   [null, Validators.required],
    personalId:               [null],
    pacienteIdentificacion:   [null],
    nombrePaciente:           [null],
    inicio:                   ['', Validators.required],
    fin:                      ['', Validators.required],
    recursoTipo:              [null],
    recursoId:                [null],
    descripcion:              [''],
    notas:                    [''],
  })

  // ── Calendar ─────────────────────────────────────────────────────────
  get canCreate() { return this.authService.hasPermission('schedule.create') }
  get canUpdate() { return this.authService.hasPermission('schedule.update') }
  get canDelete() { return this.authService.hasPermission('schedule.delete') }

  calendarOptions: CalendarOptions = {
    plugins:        [dayGridPlugin, interactionPlugin],
    initialView:    'dayGridMonth',
    locale:         'es',
    timeZone:       'local',
    contentHeight:  'auto',
    fixedWeekCount: false,
    headerToolbar:  { left: 'prev', center: 'title', right: 'next' },
    events: (info, successCallback, failureCallback) => {
      this.schedulingService.getEvents(info.startStr, info.endStr).subscribe({
        next:  events => successCallback(events.map(e => ({ ...e, display: 'none' }))),
        error: ()     => failureCallback(new Error('Error al cargar citas')),
      })
    },
    eventsSet: (events) => {
      const counts: { [date: string]: { [tipo: string]: number } } = {}
      events.forEach(e => {
        const d    = e.startStr.slice(0, 10)
        const tipo = (e.extendedProps['cita'] as Cita)?.Tipo ?? 'otro'
        if (!counts[d]) counts[d] = {}
        counts[d][tipo] = (counts[d][tipo] || 0) + 1
      })

      document.querySelectorAll('.cita-badge-row').forEach(b => b.remove())
      document.querySelectorAll<HTMLElement>('.fc-daygrid-day[data-date]').forEach(cell => {
        const date = cell.dataset['date'] ?? ''
        const dayTipos = counts[date]
        if (!dayTipos) return
        const top = cell.querySelector('.fc-daygrid-day-top')
        if (!top) return
        const row = document.createElement('div')
        row.className = 'cita-badge-row'
        Object.entries(dayTipos).forEach(([tipo, count]) => {
          const badge = document.createElement('span')
          badge.className = 'cita-day-badge'
          badge.style.background = TIPO_COLORS[tipo as CitaTipo] ?? '#6B7280'
          badge.textContent = String(count)
          row.appendChild(badge)
        })
        top.after(row)
      })
    },
    dateClick: (info) => {
      this.selectedDate = info.dateStr
      this.loadCitasForDate(info.dateStr)
    },
  }


  ngOnInit(): void {
    this.selectedDate = formatNewDate(new Date())
    this.loadCitasForDate(this.selectedDate)
  }

  ngAfterViewInit() {
    this.schedulingService.getDoctors().subscribe({ next: docs => this.doctors = docs })
    this.schedulingService.getSources().subscribe({
      next: srcs => {
        this.sources = srcs
        const sourceControl = this.citaForm.get('source')
        const current = sourceControl?.value
        if (!current || !srcs.includes(current)) sourceControl?.setValue(srcs[0] ?? null)
      },
      error: err => Swal.fire('Error', formatApiError(err), 'error'),
    })
  }

  loadCitasForDate(date: string) {
    this.schedulingService.getCitasForDate(date).subscribe({
      next:  (citas: Cita[]) => this.selectedCitas = citas,
      error: (err: any)      => Swal.fire('Error', formatApiError(err), 'error'),
    })
  }

  // ── Modal: open / close ───────────────────────────────────────────────
  openCreateModal() {
    if (!this.canCreate) return
    this.citaForm.enable()
    this.editingCita = null
    this.citaForm.reset({ tipo: 'consulta', estado: 'pendiente', source: this.sources[0] ?? null })
    this.showModal = true
  }

  onCitaRowClick(cita: Cita) {
    if (this.canUpdate) this.citaForm.enable()
    else this.citaForm.disable()
    this.editingCita = cita
    this.citaForm.patchValue({
      titulo:                 cita.Titulo,
      tipo:                   cita.Tipo,
      estado:                 cita.Estado,
      source:                 cita.Source ?? 'manual',
      personalId:             cita.PersonalID              ?? null,
      pacienteIdentificacion: cita.PacienteIdentificacion  ?? null,
      nombrePaciente:         cita.NombrePaciente          ?? null,
      inicio:                 this.toLocal(cita.Inicio),
      fin:                    this.toLocal(cita.Fin),
      recursoTipo:            cita.RecursoTipo ?? null,
      recursoId:              cita.RecursoID   ?? null,
      descripcion:            cita.Descripcion ?? '',
      notas:                  cita.Notas       ?? '',
    })
    this.showModal = true
  }

  closeModal() { this.showModal = false; this.editingCita = null }

  // ── CRUD ──────────────────────────────────────────────────────────────
  saveCita() {
    if (this.editingCita ? !this.canUpdate : !this.canCreate) return
    if (this.citaForm.invalid) { this.citaForm.markAllAsTouched(); return }
    this.isSaving = true
    const raw = this.citaForm.value
    const payload = { ...raw, inicio: this.fromLocal(raw.inicio), fin: this.fromLocal(raw.fin) }

    const op$ = this.editingCita
      ? this.schedulingService.update(this.editingCita.CitaID, payload)
      : this.schedulingService.create(payload)

    op$.subscribe({
      next: () => {
        this.isSaving = false
        this.closeModal()
        this.refetch()
      },
      error: err => {
        this.isSaving = false
        Swal.fire('Error', formatApiError(err), 'error')
      },
    })
  }

  deleteCita() {
    if (!this.editingCita || !this.canDelete) return
    Swal.fire({
      title: '¿Eliminar cita?', text: 'Esta acción no se puede deshacer.',
      icon: 'warning', showCancelButton: true,
      confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar',
    }).then(result => {
      if (!result.isConfirmed || !this.editingCita) return
      this.schedulingService.delete(this.editingCita.CitaID).subscribe({
        next: () => { this.closeModal(); this.refetch() },
        error: () => Swal.fire('Error', 'No se pudo eliminar la cita', 'error'),
      })
    })
  }

  private refetch() {
    if (this.calendarRef) this.calendarRef.getApi().refetchEvents()
    if (this.selectedDate) this.loadCitasForDate(this.selectedDate)
  }

  // ── Datetime helpers ─────────────────────────────────────────────────
  fmtDt(dt: string): string {
    if (!dt) return ''
    const d   = new Date(dt.replace(' ', 'T'))
    const dd  = String(d.getDate()).padStart(2, '0')
    const mm  = String(d.getMonth() + 1).padStart(2, '0')
    const hh  = String(d.getHours()).padStart(2, '0')
    const min = String(d.getMinutes()).padStart(2, '0')
    return `${dd}/${mm} ${hh}:${min}`
  }

  private toLocal(dt: string): string {
    return toAppointmentLocalInput(dt)
  }

  private fromLocal(dt: string): string {
    return toAppointmentInstant(dt)
  }
}
