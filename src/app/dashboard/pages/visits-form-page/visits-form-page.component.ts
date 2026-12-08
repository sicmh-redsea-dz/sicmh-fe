import { compareVisit, VisitComparisonRow } from '../../helpers/visits-form/visit-comparison'
import { buildVisitPatch } from '../../helpers/visits-form/visit-patch'
import { VisitTabs } from '../../services/visits-service/visit-tabs'
import { watchVisitUpdates } from '../../services/visits-service/visit-updates'
import { upgradeSpecialty } from '../../helpers/specialty-template-revisions'
import { specialtyPresentation, SpecialtyInputType } from '../../helpers/specialty-field-presentation'
import { GYNECOLOGY, PREGNANCY, LMP, DUE_DATE, estimatedDueDate } from '../../helpers/pregnancy'
import { FormDraftService } from '../../../shared/services/form-draft.service';
import { FormDraft } from '../../../shared/services/form-draft';
import { ageInYears } from '../../../shared/utils/age-in-years';
import { ClinicalProfileComponent, ClinicalProfileReview } from '../../components/clinical-profile/clinical-profile.component'
import { doctorSuggestions } from '../../helpers/visits-form/doctor-autocomplete'
import Swal from 'sweetalert2';
import { ActivatedRoute, Router } from '@angular/router';
import { Component, computed, DestroyRef, inject, OnInit, ViewChild } from '@angular/core';
import { FormArray, FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';

import { catchError, debounceTime, distinctUntilChanged, filter, map, merge, of, Subject, Subscription, switchMap, tap } from 'rxjs';
import { Doctor, FormVisit } from '../../interface/visits-response.interface';
import { VisitsService } from '../../services/visits-service/visits.service';
import { formatIncomingData, formatNewDate } from '../../../shared/utils/date-formatters';
import { Staff, Stock } from '../../interface/visits-service.interface';
import { ShortPatient } from '../../interface/patients-response.interface';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { pressureValidator } from '../../helpers/visits-form/visits-form-page.helper';
import { AttachmentListComponent } from '../../components/attachments/attachment-list/attachment-list.component';
import { trackById } from '../../../shared/utils/track-by';
import { AuthService } from '../../../auth/services/auth.service';
import { ConsentManagerComponent } from '../../components/consents/consent-manager/consent-manager.component';
import { MedicalSpecialty, SavedSpecialty, SpecialtyPayload } from '../../interface/medical-specialty.interface';

type FormVisitWithStock = FormVisit & {
  stockItems?: { id: string; qty: number }[]
}

const CONSULTA_SUBINVENTORY_ID = 'main'

@Component({
  selector: 'app-visits-form-page',
  templateUrl: './visits-form-page.component.html',
  styleUrls: ['./visits-form-page.component.css', './specialty-fields.css', '../../styles/clinical-form-theme.css']
})
export class VisitsFormPageComponent implements OnInit {
  @ViewChild(ClinicalProfileComponent) clinicalProfile?: ClinicalProfileComponent
  public recoveredProfile: any = null
  public onProfileReview(value: ClinicalProfileReview | null) {
    this.profileReview = value
    this.draft?.changed()
  }
  public profileReview: ClinicalProfileReview | null = null
  public profileSaveBlocked = false
  public trackById = trackById
  @ViewChild('attachmentList') attachmentList?: AttachmentListComponent
  @ViewChild('consentManager') consentManager?: ConsentManagerComponent

  public draft?: FormDraft
  private draftService = inject(FormDraftService)
  private saveCheckpoint?: string
  private visitRequest?: Subscription
  public loadedRevision?: string
  public remoteVisitChanged = false
  public remoteVisitMessage = 'Otra sesión guardó cambios. Tus ediciones se conservan. Puedes guardar campos distintos; revisa los campos en conflicto.'
  private loadedState = ''
  private loadedFields?: Record<string, string>
  private tabs?: VisitTabs
  public otherVisitTabs = 0
  private trackVisitTabs(id: string) {
    this.tabs?.close()
    this.otherVisitTabs = 0
    let tenant: string | null = null
    try { tenant = localStorage.getItem('codigoEmpresa') } catch { return }
    if (!tenant) return
    // Coordinate across users on the same browser without sharing clinical content.
    this.tabs = new VisitTabs(`${encodeURIComponent(tenant)}:${encodeURIComponent(id)}`, count => this.otherVisitTabs = count)
  }

  private currentEditState(): string {
    return JSON.stringify({ form: this.visitForm.getRawValue(), stock: this.selectedStockItems,
      specialty: this.selectedSpecialty?.code, specialtyValues: this.specialtyFields.getRawValue() })
  }

  public comparisonRows: VisitComparisonRow[] = []
  public conflictFields: string[] = []
  private reviewFieldRevisions?: Record<string, string>
  public resolveComparedField(row: VisitComparisonRow, useSaved: boolean) {
    if (!this.loadedFields || !this.reviewFieldRevisions || !this.conflictFields.includes(row.path)) return
    const token = this.reviewFieldRevisions[row.path] ?? this.reviewFieldRevisions['@empty']
    if (!token) return
    if (useSaved) {
      if (row.path.startsWith('specialty.values.')) {
        this.specialtyFields.get(row.path.slice('specialty.values.'.length))?.setValue(row.saved)
      } else if (row.path === 'date') this.visitForm.get(row.path)?.setValue(formatIncomingData(row.saved))
      else this.visitForm.get(row.path)?.setValue(row.saved)
      row.local = row.saved
    }
    // Acknowledge only the specific value the user has reviewed, never the whole record.
    this.loadedFields = { ...this.loadedFields, [row.path]: token }
    this.conflictFields = this.conflictFields.filter(path => path !== row.path)
    this.draft?.changed()
  }
  public comparisonVisible = false
  public reviewingLatest = false
  public async discardPrivateDraft() {
    const result = await Swal.fire({ title: '¿Descartar el borrador?',
      text: 'Se elimina la copia de recuperación. El formulario y la consulta guardada no cambian.',
      showCancelButton: true, confirmButtonText: 'Descartar borrador', cancelButtonText: 'Cancelar' })
    if (result.isConfirmed) this.draft?.discard()
  }
  public reviewLatestVisit() {
    const id = this.route.snapshot.paramMap.get('id')
    if (!id || this.isSaving || this.loadingVisit || this.reviewingLatest) return
    this.reviewingLatest = true
    this.visitsService.peekVisit(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: latest => {
        this.reviewingLatest = false
        if (latest.id !== this.route.snapshot.paramMap.get('id')) return
        this.comparisonVisible = true
        const local = this.visitForm.getRawValue()
        this.reviewFieldRevisions = latest.fieldRevisions
        this.comparisonRows = compareVisit(local, latest, this.selectedSpecialty, this.specialtyFields.getRawValue(), {
          patient: this.selectedPatient?.name, doctor: this.selectedDoctor?.name,
        })
        this.remoteVisitChanged = latest.revision !== this.loadedRevision
      },
      error: error => { this.reviewingLatest = false; Swal.fire('Error', error?.message ?? String(error), 'error') },
    })
  }

  public async reloadLatestVisit() {
    if (this.isSaving || this.loadingVisit) return
    const id = this.route.snapshot.paramMap.get('id')
    if (!id) return
    if (this.currentEditState() !== this.loadedState || this.draft?.hasPendingChanges) {
      const answer = await Swal.fire({ title: 'Cargar la version actual?',
        text: 'Se descartaran los cambios locales de este formulario. Puedes cancelar para conservarlos y copiarlos antes de recargar.',
        icon: 'warning', showCancelButton: true, confirmButtonText: 'Descartar y recargar', cancelButtonText: 'Conservar mis cambios' })
      if (!answer.isConfirmed) return
    }
    this.draft?.committed()
    this.draft?.dispose()
    this.draft = undefined
    this.comparisonVisible = false
    this.handleSelectedVisit(id)
  }

  private startDraft(id: string | null = null) {
    this.draft?.dispose(false)
    this.draft = this.draftService.open({
      scope: `visit:${'visits'}:${id ?? 'new'}`,
      requiredPermission: 'visits.outpatient.drafts',
      changes: this.visitForm.valueChanges,
      snapshot: () => ({ fieldRevisions: this.loadedFields, baselineState: this.loadedState, revision: this.loadedRevision, specialtyCode: this.selectedSpecialty?.code, specialtyValues: this.specialtyFields.getRawValue(), form: this.visitForm.getRawValue(), selectedPatient: this.selectedPatient,
        selectedDoctor: this.selectedDoctor, doctorSearch: this.doctorSearchControl.value,
        patientSearch: this.patientSearchControl.value, selectedStockItems: this.selectedStockItems, clinicalProfile: this.clinicalProfile?.draftState ?? this.recoveredProfile }),
      restore: data => {
        if (!data?.form) return
        if (id) {
          this.remoteVisitChanged = data.revision !== this.loadedRevision
          this.loadedRevision = data.revision ?? 'outdated-draft'
          this.loadedFields = typeof data.baselineState === 'string' ? data.fieldRevisions : undefined
          if (typeof data.baselineState === 'string') this.loadedState = data.baselineState
          if (!data.revision) this.remoteVisitMessage = 'Este borrador no tiene una version de referencia. Conserva tus cambios antes de cargar la version actual.'
        }
        this.visitForm.patchValue(data.form, { emitEvent: false })
        if (data.specialtyCode && (data.specialtyCode === this.savedSpecialty?.code
            || this.specialties.some(item => item.code === data.specialtyCode))) {
          this.selectSpecialty(data.specialtyCode)
          this.specialtyFields.patchValue(data.specialtyValues ?? {}, { emitEvent: false })
        }
        this.selectedPatient = data.selectedPatient ?? null; this.selectedDoctor = data.selectedDoctor ?? null
        this.doctorSearchControl.setValue(data.doctorSearch || '', { emitEvent: false })
        this.patientSearchControl.setValue(data.patientSearch || '', { emitEvent: false })
        this.selectedStockItems = data.selectedStockItems ?? []
        this.loadDataOfStockArray()
        this.recoveredProfile = data.clinicalProfile ?? null
      }, destroyRef: this.destroyRef,
    })
  }

  public title = ''
  public subtitle = ''
  public caller = ''
  public actionButtonText = ''
  private router = inject( Router )
  private fb = inject( FormBuilder )
  public visitsService = inject( VisitsService )
  private route = inject( ActivatedRoute )
  private destroyRef = inject( DestroyRef )
  private authService = inject( AuthService )

  public selectedVisit = computed(() => this.visitsService.selectedVisit())
  public listOfStockItems = computed(() => this.visitsService.listOfStockItems())
  public canManageInventory = computed(() =>
    this.authService.hasPermission('visits.inventory.manage')
  )
  public selectedStockItems: Stock[] = []
  public isSaving: boolean = false
  public specialties: MedicalSpecialty[] = []
  public selectedSpecialty: MedicalSpecialty | null = null
  public savedSpecialty: SavedSpecialty | null = null
  private specialtyDraftChanges?: Subscription
  public specialtyFields: FormGroup = this.fb.group({})
  public specialtiesLoading = false
  public specialtiesError = ''
  public loadingVisit = false
  public visitLoadError = ''

  public get specialtyHasSavedAnswers(): boolean {
    return !!this.savedSpecialty && Object.values(this.savedSpecialty.values).some((value) => !!value)
  }

  public get specialtyHasEnteredAnswers(): boolean {
    return Object.values(this.specialtyFields.getRawValue() as Record<string, string>).some((value) => !!value)
  }

  public get specialtySelectionLocked(): boolean {
    return this.specialtyHasSavedAnswers || this.specialtyHasEnteredAnswers
  }

  public selectSpecialty(code: string): void {
    let specialty = (this.savedSpecialty?.code === code ? this.savedSpecialty : null)
      ?? this.specialties.find((item) => item.code === code) ?? null
    if (specialty) specialty = upgradeSpecialty(specialty)
    this.selectedSpecialty = specialty
    const controls: Record<string, FormControl> = {}
    specialty?.sections.forEach((section) => section.fields.forEach((field) => {
      if (!controls[field.code]) {
        const value = specialty.code === this.savedSpecialty?.code ? this.savedSpecialty.values[field.code] ?? '' : ''
        controls[field.code] = new FormControl(value, Validators.maxLength(20000))
      }
    }))
    this.specialtyDraftChanges?.unsubscribe()
    this.specialtyFields = this.fb.group(controls)
    this.specialtyDraftChanges = this.specialtyFields.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.draft?.changed())
    if (specialty?.code === GYNECOLOGY) {
      const group = this.specialtyFields
      group.get(LMP)?.valueChanges.subscribe(() => {
        if (group.get(PREGNANCY)?.value === 'true') {
          group.get(DUE_DATE)?.setValue(estimatedDueDate(group.get(LMP)?.value ?? '') ?? '', { emitEvent: false })
        }
      })
    }
  }

  public get pregnancyApplicable(): boolean {
    return this.specialtyFields.get(PREGNANCY)?.value === 'true'
  }

  public togglePregnancy(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked
    this.specialtyFields.get(PREGNANCY)?.setValue(checked ? 'true' : 'false')
    this.specialtyFields.get(DUE_DATE)?.setValue(checked
      ? estimatedDueDate(this.specialtyFields.get(LMP)?.value ?? '') ?? '' : '')
  }

  public specialtyPresentation = specialtyPresentation

  public specialtyFieldType(code: string): SpecialtyInputType {
    const presentation = specialtyPresentation(code)
    const value = this.specialtyFields.get(code)?.value
    // Historical free-text answers must remain visible and editable without coercion.
    if (value && presentation.type === 'number' && !Number.isFinite(Number(value))) return 'text'
    if (value && presentation.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return 'text'
    return presentation.type
  }

  public retrySpecialties(): void {
    this.visitForm.get('doctor')?.updateValueAndValidity({ emitEvent: true })
  }

  private specialtyPayload(): SpecialtyPayload | null | undefined {
    if (!this.selectedSpecialty) return this.savedSpecialty ? null : undefined
    const current = this.specialtyFields.getRawValue() as Record<string, string>
    const sameSpecialty = this.selectedSpecialty.code === this.savedSpecialty?.code
    const values: Record<string, string | null> = {}
    Object.entries(current).forEach(([code, value]) => {
      const previous = sameSpecialty ? this.savedSpecialty?.values[code] ?? '' : ''
      const serialized = value === null || value === undefined ? '' : String(value)
      if (serialized !== previous) values[code] = serialized === '' ? null : serialized
    })
    if (sameSpecialty && !Object.keys(values).length) return undefined
    return { code: this.selectedSpecialty.code, values }
  }

  public visitForm: FormGroup = this.fb.group({
    ageAccordingToWeight: [''],
    BMI           : [''],
    date          : [''],
    diagnosis     : [''],
    doctor        : ['', [Validators.required]],
    fatPercentage : [''],
    glucometry    : [''],
    height        : [''],
    notes         : [''],
    oxygenation   : [''],
    patient       : ['', [Validators.required]],
    pressure      : ['', [pressureValidator()]],
    temperature   : [''],
    treatment     : [''],
    pathologicalHst: [''],
    familyHst     : [''],
    surgicalHst   : [''],
    backgroundHst : [''],
    visceralFat   : [''],
    weight        : [''],
    expediente    : this.fb.group({
      standard: this.fb.group({
        chiefComplaint: [''],
        currentIllness: [''],
        physicalExam: [''],
        allergies: [''],
        currentMeds: [''],
      }),
      module: this.fb.group({
        followUpPlan: [''],
        referrals: [''],
      })
    }),
    stockItems    : this.fb.array([])
  })

  public doctorSearchControl = new FormControl('')
  public patientSearchControl = new FormControl(this.caller !== 'nv' ? String(this.selectedVisit()?.patientName) : '')

  public selectedDoctor: Doctor | null = null
  public selectedPatient: ShortPatient | null = null
  public get patientAge(): number | null {
    return ageInYears(this.selectedPatient?.birthDate)
  }

  public searchDocResults: Doctor[] = []
  public searchPatResults: ShortPatient[] = []

  public isDocLoading: boolean = false
  public isPatLoading: boolean = false
  public patientSearchError = ''

  private readonly doctorFocus = new Subject<string>()
  private doctorFocused = false
  public doctorSearchError = ''
  public showDocDropdown: boolean = false
  public showPatDropdown: boolean = false

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.tabs?.close())
    watchVisitUpdates(() => {
      const id = this.route.snapshot.paramMap.get('id')
      return id && this.loadedRevision && !this.loadingVisit && !this.isSaving && (!this.draft || this.draft.isReady)
        ? this.visitsService.peekVisit(id) : null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(latest => {
      if (latest.id !== this.route.snapshot.paramMap.get('id') || !latest.revision
          || latest.revision === this.loadedRevision || this.isSaving || this.loadingVisit) return
      this.remoteVisitChanged = true
      if (this.currentEditState() === this.loadedState && !this.draft?.hasPendingChanges) {
        this.draft?.dispose(false)
        this.draft = undefined
        this.handleSelectedVisit(latest.id)
      }
    })
    this.visitForm.get('doctor')!.valueChanges.pipe(
      tap(() => { this.specialties = []; this.specialtiesError = '' }),
      switchMap((staffId: string) => {
        if (!staffId) { this.specialtiesLoading = false; return of([] as MedicalSpecialty[]) }
        this.specialtiesLoading = true
        return this.visitsService.getDoctorSpecialties(staffId).pipe(
          catchError((error) => { this.specialtiesError = String(error); return of([] as MedicalSpecialty[]) })
        )
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((specialties) => { this.specialties = specialties; this.specialtiesLoading = false })

    if ( this.canManageInventory() ) {
      this.visitsService.searchStockItems( CONSULTA_SUBINVENTORY_ID )
        .subscribe({
          error: ( err ) => {
            console.error('Error calling stock items', err)
          }
        })
    }

    doctorSuggestions(merge(
      this.doctorSearchControl.valueChanges.pipe(tap(() => {
        this.selectedDoctor = null
        if (!this.savedSpecialty) this.selectSpecialty('')
        this.visitForm.get('doctor')?.setValue('')
      })),
      this.doctorFocus,
    ), (term) => this.visitsService.searchDoctors(term))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ results, loading, error }) => {
        this.searchDocResults = results
        this.isDocLoading = loading
        this.doctorSearchError = error
        this.showDocDropdown = this.doctorFocused
      })

    this.patientSearchControl.valueChanges.pipe(
      tap(() => {
        this.selectedPatient = null
        this.profileReview = null
        this.profileSaveBlocked = false
        this.visitForm.get('patient')?.setValue('')
      }),
      debounceTime( 250 ),
      distinctUntilChanged(),
      filter((term): term is string => term !== null),
      tap(( term ) => {
        const cleanTerm = term.trim() || ''
        this.patientSearchError = ''
        if ( cleanTerm.length < 2 ) {
          this.searchPatResults = []
          this.showPatDropdown = false
          this.isPatLoading = false
          return
        }
        this.showPatDropdown = this.patientFocused
        this.searchPatResults = []
        this.isPatLoading = true
      }),
      switchMap(( term: string ) => {
        if (term.trim().length < 2) return of({ results: [] as ShortPatient[], error: '' })
        return this.visitsService.searchPatients(term.trim()).pipe(
          map((results) => ({ results, error: '' })),
          catchError((error) => of({ results: [] as ShortPatient[], error: String(error) }))
        )
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: ({ results, error }) => {
        this.searchPatResults = results
        this.patientSearchError = error
        this.isPatLoading = false
      }
    })

    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe( params => {
        this.visitRequest?.unsubscribe()
        this.draft?.dispose(); this.draft = undefined
        const id = params.get('id')
        if ( !id ) return
        this.handleSelectedVisit( id )
      })
    
    this.route.url
      .pipe(
        map((urlSegment) => urlSegment),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe( segments => {
        let urlSegment = segments[0].path === 'new-visit'
        if( urlSegment ) {
          this.caller = 'nv'
          this.title = 'Registro de consulta externa'
          this.subtitle = 'Agrega los detalles de la consulta externa.'
          this.actionButtonText = 'Guardar'
          this.loadingVisit = false
          this.visitLoadError = ''
          this.visitForm.reset();
          this.savedSpecialty = null
          this.selectSpecialty('')
          this.doctorSearchControl.reset();
          this.patientSearchControl.reset();
          this.selectedStockItems = []
          this.stockItemsArray.clear()
          this.visitForm.get('date')?.setValue(formatNewDate(new Date()))
          this.startDraft()
        } else {
          this.caller = 'ev'
          this.title = 'Editar consulta externa'
          this.subtitle = 'Actualiza los detalles de la consulta externa.'
          this.actionButtonText = 'Actualizar'
          this.visitForm.get('date')?.setValue(formatIncomingData(this.selectedVisit()?.lastVisitDate!))

          this.initializeAutocompleteValues();
        }
      })
  }

   private initializeAutocompleteValues(): void {
      if (this.caller !== 'nv' && this.selectedVisit()) {
        if (this.selectedVisit()?.docName)
          this.doctorSearchControl.setValue(String(this.selectedVisit()?.docName), { emitEvent: false })
        
        if (this.selectedVisit()?.patientName)
          this.patientSearchControl.setValue(String(this.selectedVisit()?.patientName), { emitEvent: false })
      }
    }

  public get doctorSelectionLocked(): boolean {
    return !!this.savedSpecialty || this.specialtyHasEnteredAnswers || this.isSaving || this.loadingVisit
  }

  public get patientSelectionLocked(): boolean {
    return !!this.savedSpecialty || this.isSaving || this.loadingVisit ||
      (this.caller !== 'nv' && !!this.selectedVisit()?.clinicalProfileSnapshot)
  }

  public selectDoctor( doctor: Doctor ) {
    if (this.doctorSelectionLocked) return
    this.doctorFocused = false
    if (this.visitForm.get('doctor')?.value !== doctor.id) this.selectSpecialty('')
    this.selectedDoctor = doctor
    this.doctorSearchControl.setValue( doctor.name, { emitEvent: false })
    this.visitForm.get('doctor')?.setValue( doctor.id )
    this.showDocDropdown = false
  }

  public selectPatient( patient: ShortPatient ) {
    if (this.patientSelectionLocked) return
    this.profileReview = null
    this.profileSaveBlocked = false
    this.selectedPatient = patient
    this.patientSearchControl.setValue( patient.name, { emitEvent: false })
    this.visitForm.get('patient')?.setValue( patient.id )
    this.showPatDropdown = false
  }

  public handleDocFocus() {
    if (this.doctorSelectionLocked) return
    this.doctorFocused = true
    this.showDocDropdown = true
    this.doctorFocus.next(this.doctorSearchControl.value ?? '')
  }

  public handleDocBlur() {
    this.doctorFocused = false
    setTimeout(() => {
      if (!this.doctorFocused) this.showDocDropdown = false
    }, 200)
  }

  private patientFocused = false

  public handlePatFocus() {
    this.patientFocused = true
    this.showPatDropdown = (this.patientSearchControl.value ?? '').trim().length >= 2
  }

  public handlePatBlur() {
    this.patientFocused = false
    setTimeout(() => {
      if (!this.patientFocused) this.showPatDropdown = false
    }, 200)
  }

  get stockItemsArray(): FormArray {
    return this.visitForm.get('stockItems') as FormArray
  }

  public get idTag() : string {
    return `# ${this.selectedVisit()?.id}`
  }

  public incrementQuantity(index: number) {
    const item = this.selectedStockItems[index];
    const maxQuantity = item.productQuantity + (item.reservedQuantity ?? 0)
    if (item.currentQuantity < maxQuantity) {
      item.currentQuantity += 1
      this.loadDataOfStockArray()
    }
  }

  public decrementQuantity(index: number) {
    const item = this.selectedStockItems[index];
    if (item.currentQuantity > 1) {
      item.currentQuantity -= 1
      this.loadDataOfStockArray()
    }
  }

  public addInventoryItem(item: Stock) {
    if (this.selectedStockItems.some((selected) => selected.id === item.id)) return
    this.selectedStockItems = [...this.selectedStockItems, { ...item, currentQuantity: 1 }]
    this.stockItemsArray.markAsTouched()
    this.loadDataOfStockArray()
  }

  public removeListItem(id: string, idx: number) {
    this.selectedStockItems = this.selectedStockItems.filter((item) => item.id !== id)
    this.stockItemsArray.removeAt(idx)
    this.stockItemsArray.markAsTouched()
    this.loadDataOfStockArray()
  }

  private loadDataOfStockArray() {
    this.stockItemsArray.clear()
    this.selectedStockItems.forEach((item) => {
      this.stockItemsArray.push(
        this.fb.control(
          {id: item.id, qty: item.currentQuantity}
        )
      )
    })
  }

  public onHandleSubmit() {
    if (this.isSaving || this.loadingVisit || this.visitLoadError) return
    if (this.caller === 'nv' && this.profileSaveBlocked) return
    if (this.visitForm.invalid || this.specialtyFields.invalid) {
      this.visitForm.markAllAsTouched()
      this.specialtyFields.markAllAsTouched()
      return
    }
    this.saveCheckpoint = this.draft?.checkpoint()
    const visit = this.visitForm.value as FormVisitWithStock
    const specialty = this.specialtyPayload()
    if (specialty !== undefined) visit.specialty = specialty
    if (this.caller === 'nv' && this.profileReview) visit.clinicalProfileReview = this.profileReview
    if (!this.canManageInventory()) delete visit.stockItems
    this.caller === 'nv'
    ? this.handleCreateVisit( visit )
    : this.handleEditVisit( visit )
  }

  public handleCreateVisit(visit: FormVisitWithStock) {
    const submittedDraft = this.draft
    this.isSaving = true
    this.visitsService.createVisit( visit, 'visits' )
      .subscribe({
        next: ( visitId ) => {
          if (!visitId) {
            this.isSaving = false
            Swal.fire('Error', 'La visita se guardó sin devolver un identificador válido.', 'error')
            return
          }
          submittedDraft?.committed()
          submittedDraft?.dispose()
          this.uploadPendingAttachments(visit.patient, visitId, () => {
            this.finalizePendingConsents(visitId, () => {
              Swal.fire('Success', 'New visit added!', 'success')
                .then(() => this.router.navigateByUrl(`/dashboard/visits/edit-visit/${visitId}`))
            })
          })
        },
        error: ( message ) => {
          this.isSaving = false
          Swal.fire('Error', message, 'error')
        }
      })
  }

  private finalizePendingConsents(visitId: string, done: () => void) {
    const manager = this.consentManager
    if (!manager?.hasQueuedConsents) { done(); return }
    manager.finalizeQueued(visitId).subscribe({
      next: () => done(),
      error: (message: string) => Swal.fire('Advertencia', `La visita se guardó, pero no se pudo adjuntar el consentimiento: ${message}`, 'warning').then(() => done())
    })
  }

  private uploadPendingAttachments(patientId: string, recordId: string | null, done: () => void) {
    const list = this.attachmentList
    if (!list || !list.hasQueuedFiles || !patientId) {
      done()
      return
    }
    list.uploadQueued(patientId, recordId).subscribe({
      next: () => done(),
      error: (message: string) => {
        Swal.fire('Advertencia', `La visita se guardó, pero algunos archivos no se pudieron adjuntar: ${message}`, 'warning')
          .then(() => done())
      }
    })
  }

  public handleSelectedVisit( id: string ) {
    this.visitRequest?.unsubscribe()
    this.draft?.dispose(this.currentEditState() !== this.loadedState || !!this.draft?.hasPendingChanges)
    this.draft = undefined
    this.trackVisitTabs(id)
    this.loadedRevision = undefined
    this.loadingVisit = true
    this.visitLoadError = ''
    this.visitRequest = this.visitsService.getVisit( id )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.loadingVisit = false
          const visit = this.selectedVisit()
          if ( !visit || this.route.snapshot.paramMap.get('id') !== id ) return
          this.selectedPatient = { id: visit.patientId, name: visit.patientName, birthDate: visit.patientBirthDate }

          this.savedSpecialty = visit.specialty ?? null
          this.selectSpecialty(this.savedSpecialty?.code ?? '')

          this.visitForm.patchValue({
            ageAccordingToWeight: visit.ageBasedOnWeight,
            BMI: visit.BMI,
            date: formatIncomingData(visit.lastVisitDate),
            diagnosis: visit.diagnosis,
            doctor: visit.staffId,
            fatPercentage: visit.bodyFatPercentage,
            glucometry: visit.glucoseLevel,
            height: visit.height,
            notes: visit.notes,
            oxygenation: visit.oxygenSaturation,
            patient: visit.patientId,
            pressure: visit.bloodPressure,
            temperature: visit.temperature,
            treatment: visit.treatment,
            pathologicalHst: visit.pathologicalHst,
            familyHst: visit.familyHst,
            surgicalHst: visit.surgicalHst,
            backgroundHst: visit.backgroundHst,
            visceralFat: visit.visceralFat,
            weight: visit.weight,
          })

          if (visit.expediente) {
            this.visitForm.get('expediente')?.patchValue(visit.expediente)
          }

          this.initializeAutocompleteValues()

          if ( this.canManageInventory() ) {
            this.selectedStockItems = []
            this.stockItemsArray.clear()

            if ( visit.usedInventory?.length > 0 ) {
              const stockItems = this.listOfStockItems() ?? []
              visit.usedInventory.forEach(( uv ) => {
                const matched = stockItems.find( i => i.id === uv.stockId )
                if ( matched ) {
                  this.selectedStockItems.push({
                    ...matched,
                    currentQuantity: uv.stockQty,
                    reservedQuantity: uv.stockQty
                  })
                }
              })
              this.loadDataOfStockArray()
            }
          }
          this.loadedRevision = visit.revision
          this.loadedFields = visit.fieldRevisions
          this.remoteVisitChanged = false
          this.conflictFields = []
          this.comparisonVisible = false
          this.loadedState = this.currentEditState()
          this.startDraft(id)
        },
        error: ( err ) => {
          this.loadingVisit = false
          this.visitLoadError = String(err)
          Swal.fire('Error', err, 'error')
        }
      })
  }

  public handleEditVisit( visit: FormVisitWithStock ) {
    const submittedState = this.currentEditState()
    const submittedDraft = this.draft
    const checkpoint = this.saveCheckpoint
    visit.date = (visit.date || formatNewDate(new Date())).split('T')[0]
    const payload = { ...visit, origin: 'visits' }
    const id = this.selectedVisit()!.id
    this.isSaving = true
    this.visitsService.editVisit(id, buildVisitPatch(payload, this.loadedState, this.loadedFields), this.loadedRevision )
      .subscribe({
        next: ( visit ) => {
          if( visit ) {
            this.isSaving = false
            this.loadedRevision = this.selectedVisit()?.revision
            this.remoteVisitChanged = false
            // The submitted checkpoint remains the baseline if typing continued during save.
            this.loadedState = submittedState
            const committedCheckpoint = checkpoint ? JSON.stringify({ ...JSON.parse(checkpoint), revision: this.loadedRevision, baselineState: submittedState }) : undefined
            submittedDraft?.committed(committedCheckpoint)
            if (this.currentEditState() === submittedState && this.route.snapshot.paramMap.get('id') === id) {
              this.draft?.dispose(false)
              this.draft = undefined
              this.handleSelectedVisit(id)
            }
            this.tabs?.saved()
            Swal.fire('Guardado', 'Consulta guardada.', 'success')
          } else {
            this.isSaving = false
          }
        },
        error: ( message ) => {
          this.isSaving = false
          if (message?.conflict) {
            this.remoteVisitChanged = true
            this.remoteVisitMessage = message.message
            this.conflictFields = Array.isArray(message.fields) ? message.fields : []
          }
          void Swal.fire('Error', message?.message ?? message, 'error').then(() => {
            if (message?.conflict) this.reviewLatestVisit()
          })
        }
      })
  }

  public updateValue(event: Event, change: number) {
    event.preventDefault()
    const caller = (event.target as HTMLButtonElement).getAttribute('data-caller')

    if( caller && this.visitForm.contains( caller ) ) {
      const currentVal = parseInt(this.visitForm.get(caller)?.value || '0')
      const valueToSet = currentVal + change
      if(valueToSet > 0 && valueToSet < 100) this.visitForm.get(caller)?.setValue(valueToSet.toString())
    }
  }

  public onArrowKey(event: KeyboardEvent, fieldName: string) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const change = event.key === 'ArrowUp' ? 1 : -1
      const currentVal = parseInt(this.visitForm.get(fieldName)?.value || '0')
      const valueToSet = currentVal + change
      if(valueToSet > 0 && valueToSet < 100) this.visitForm.get(fieldName)?.setValue(valueToSet.toString())
    }
  }

  compareDoctors = (a: Staff, b: Staff): boolean => {
    return a && b ? a.id === b.id : a === b;
  };

}
