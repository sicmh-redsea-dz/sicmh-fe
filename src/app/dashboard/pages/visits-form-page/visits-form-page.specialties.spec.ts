import { signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { FormBuilder } from '@angular/forms'
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router'
import { NEVER, Subject, of } from 'rxjs'
import { AuthService } from '../../../auth/services/auth.service'
import { MedicalSpecialty, SavedSpecialty } from '../../interface/medical-specialty.interface'
import { VisitsService } from '../../services/visits-service/visits.service'
import { VisitsFormPageComponent } from './visits-form-page.component'

describe('Especialidades en consulta externa', () => {
  let component: VisitsFormPageComponent
  let visits: jasmine.SpyObj<VisitsService>
  const cardiology: MedicalSpecialty = {
    code: 'cardiologia', name: 'Cardiología', sections: [
      { code: 'symptoms', name: 'Síntomas', fields: [{ code: 'pain', label: 'Dolor' }, { code: 'dyspnea', label: 'Disnea' }] }
    ]
  }

  beforeEach(() => {
    visits = jasmine.createSpyObj<VisitsService>('VisitsService', ['createVisit', 'editVisit', 'getDoctorSpecialties', 'searchDoctors'])
    Object.defineProperty(visits, 'selectedVisit', { value: signal(null) })
    Object.defineProperty(visits, 'listOfStockItems', { value: signal(null) })
    visits.createVisit.and.returnValue(NEVER)
    visits.editVisit.and.returnValue(NEVER)
    visits.getDoctorSpecialties.and.returnValue(of([]))
    visits.searchDoctors.and.returnValue(of([]))
    TestBed.configureTestingModule({
      declarations: [VisitsFormPageComponent],
      providers: [
        FormBuilder,
        { provide: VisitsService, useValue: visits },
        { provide: AuthService, useValue: { hasPermission: () => false, currentUser: () => null } },
        { provide: Router, useValue: {} },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})), url: of([{ path: 'new-visit' }]) } }
      ]
    }).overrideComponent(VisitsFormPageComponent, { set: { template: '' } })
    component = TestBed.createComponent(VisitsFormPageComponent).componentInstance
    component.ngOnInit()
    component.visitForm.patchValue({ doctor: 'doctor-1', patient: 'patient-1' })
  })

  it('conserva el formulario habitual cuando el médico no tiene especialidades', () => {
    component.onHandleSubmit()
    const payload = visits.createVisit.calls.mostRecent().args[0]
    expect(payload.specialty).toBeUndefined()
  })

  it('guarda únicamente las respuestas ingresadas al crear una consulta', () => {
    component.specialties = [cardiology]
    component.selectSpecialty(cardiology.code)
    component.specialtyFields.get('pain')!.setValue('Intermitente')
    component.onHandleSubmit()
    const payload = visits.createVisit.calls.mostRecent().args[0]
    expect(payload.specialty).toEqual({ code: 'cardiologia', values: { pain: 'Intermitente' } })
  })

  it('usa la definición histórica y solo envía campos editados o borrados', () => {
    const historical: SavedSpecialty = {
      ...cardiology, name: 'Nombre histórico', values: { pain: 'Anterior', dyspnea: 'Guardada' }
    }
    component.savedSpecialty = historical
    component.specialties = [{ ...cardiology, name: 'Nombre actual', sections: [] }]
    component.selectSpecialty('cardiologia')
    expect(component.selectedSpecialty?.name).toBe('Nombre histórico')
    expect(component.specialtySelectionLocked).toBeTrue()
    component.specialtyFields.get('pain')!.setValue('')
    component.caller = 'ev'
    component.handleEditVisit = jasmine.createSpy('handleEditVisit')
    component.onHandleSubmit()
    expect((component.handleEditVisit as jasmine.Spy).calls.mostRecent().args[0].specialty)
      .toEqual({ code: 'cardiologia', values: { pain: null } })
    expect(component.specialtySelectionLocked).toBeTrue()
  })

  it('descarta las respuestas tardías de un médico seleccionado anteriormente', () => {
    const first = new Subject<MedicalSpecialty[]>()
    const second = new Subject<MedicalSpecialty[]>()
    visits.getDoctorSpecialties.and.callFake((id) => id === 'first' ? first : second)
    component.visitForm.get('doctor')!.setValue('first')
    component.visitForm.get('doctor')!.setValue('second')
    first.next([cardiology])
    expect(component.specialties).toEqual([])
    second.next([{ ...cardiology, code: 'otra' }])
    expect(component.specialties[0].code).toBe('otra')
  })

  it('impide cambiar médico o paciente mientras exista una especialidad guardada', () => {
    component.savedSpecialty = { ...cardiology, values: {} }
    component.selectDoctor({ id: 'other-doctor', name: 'Otro doctor' })
    component.selectPatient({ id: 'other-patient', name: 'Otro paciente' } as any)
    expect(component.visitForm.get('doctor')!.value).toBe('doctor-1')
    expect(component.visitForm.get('patient')!.value).toBe('patient-1')
  })

  it('permite retirar una especialidad guardada sin respuestas', () => {
    component.savedSpecialty = { ...cardiology, values: {} }
    component.selectSpecialty('')
    component.caller = 'ev'
    component.handleEditVisit = jasmine.createSpy('handleEditVisit')
    component.onHandleSubmit()
    expect((component.handleEditVisit as jasmine.Spy).calls.mostRecent().args[0].specialty).toBeNull()
  })
})
