import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import type { ClinicalProfileResponse } from '../../components/clinical-profile/clinical-profile.component'
import { computed, inject, Injectable, signal } from '@angular/core';
import { formatApiError } from '../../../shared/utils/api-error'
import { environment } from '../../../../environments/environment';
import { catchError, map, Observable, of, shareReplay, tap, throwError, timeout } from 'rxjs';
import { Doctor, FormVisit } from '../../interface/visits-response.interface';
import { ShortPatient } from '../../interface/patients-response.interface';
import { Histories, SimpleVisit, Visit, Stock, PrescriptionContext } from '../../interface/visits-service.interface'
import { MedicalSpecialty } from '../../interface/medical-specialty.interface'

interface Delimiters {
  limit: number,
  offset: number,
  term: string,
  ext: string
}
@Injectable({
  providedIn: 'root'
})
export class VisitsService {
  public getClinicalProfile(patientId: string): Observable<ClinicalProfileResponse> {
    return this.http.get<{ data: ClinicalProfileResponse }>(`${this.baseUrl}/app/patients/${patientId}/clinical-profile`).pipe(
      map(response => response.data), catchError(error => throwError(() => formatApiError(error))))
  }
  private readonly baseUrl: string = environment.baseUrl
  private http = inject( HttpClient )

  public getDoctorSpecialties(staffId: string): Observable<MedicalSpecialty[]> {
    return this.http.get<{ data: { specialties: MedicalSpecialty[] } }>(`${this.baseUrl}/app/visits/doctors/${staffId}/specialties`)
      .pipe(map(({ data }) => data.specialties), catchError((err) => throwError(() => formatApiError(err))))
  }
  private doctorsCatalog$?: Observable<Doctor[]>
  private _selectedVisit = signal<Visit | null>(null)
  readonly selectedVisit = this._selectedVisit.asReadonly()

  private _listOfVisits = signal<SimpleVisit[]>([])
  readonly listOfVisits = this._listOfVisits.asReadonly()

  private _listOfStockItems = signal<Stock[] | null>(null)
  readonly listOfStockItems = this._listOfStockItems.asReadonly()

  constructor() {
    // Warm the small doctors catalog as soon as the dashboard starts using
    // this service, so autocomplete filtering is local and immediate.
    this.getDoctorsCatalog().subscribe({ error: () => undefined })
  }

  public searchStockItems( term: string | number ): Observable<any> {
    const url: string = `${this.baseUrl}/app/visits/search/stock-items`
    const params = new HttpParams()
      .set('term', term)

    return this.http.get<any>(url, { params })
      .pipe(
        map(({ data }) => {
          this._listOfStockItems.set( data.stock )
        }),
        catchError(( err ) => {
          return throwError(() => formatApiError(err))
        })
      )
  }

  public searchDoctors(term: string): Observable<Doctor[]> {
    const normalizedTerm = this.normalizeSearchTerm(term)

    return this.getDoctorsCatalog().pipe(
      map((doctors) => doctors
        .filter((doctor) => {
          if (!normalizedTerm) return true
          return this.normalizeSearchTerm(doctor.name).includes(normalizedTerm)
        })
        .slice(0, 20)
      )
    )
  }

  private getDoctorsCatalog(): Observable<Doctor[]> {
    if (this.doctorsCatalog$) return this.doctorsCatalog$

    const url: string = `${this.baseUrl}/app/visits/search/doctors`
    const params = new HttpParams()
      .set('term', '')

    this.doctorsCatalog$ = this.http.get<any>(url, { params })
      .pipe(
        map(({ data })=> {
          const { doctors } = data
          return doctors as Doctor[]
        }),
        catchError(( err ) => {
          this.doctorsCatalog$ = undefined
          return throwError(() => formatApiError(err))
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      )

    return this.doctorsCatalog$
  }

  public searchPatients(term: string): Observable<ShortPatient[]> {
    const cleanTerm = term.trim()
    if (cleanTerm.length < 2) return of([])

    const url: string = `${this.baseUrl}/app/visits/search/patients`
    const traceId = this.createPatientSearchTraceId()
    const startedAt = performance.now()
    const params = new HttpParams()
      .set('term', cleanTerm)
    const headers = new HttpHeaders().set('X-Trace-Id', traceId)

    console.info('[patient-search]', {
      event: 'started',
      traceId,
      termLength: cleanTerm.length
    })

    return this.http.get<any>(url, { params, headers, observe: 'response' })
      .pipe(
        timeout(12000),
        tap((response) => console.info('[patient-search]', {
          event: 'completed',
          traceId,
          durationMs: Math.round(performance.now() - startedAt),
          serverTiming: response.headers.get('Server-Timing')
        })),
        map((response)=> {
          const { data } = response.body
          const { patients } = data
          return patients as ShortPatient[]
        }),
        catchError(( err ) => {
          console.error('[patient-search]', {
            event: 'failed',
            traceId,
            durationMs: Math.round(performance.now() - startedAt),
            status: err?.status ?? null,
            error: err?.name ?? 'unknown'
          })
          const message = err?.name === 'TimeoutError'
            ? 'La búsqueda de pacientes tardó demasiado.'
            : 'No se pudo completar la búsqueda de pacientes.'
          return throwError(() => `${message} Código de seguimiento: ${traceId}`)
        })
      )
  }

  private normalizeSearchTerm(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  }

  private createPatientSearchTraceId(): string {
    return `ps-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }

  public getAllVisits(args: Delimiters): Observable<any> {
    const url: string = `${this.baseUrl}/app/visits`
    const params = new HttpParams()
      .set('offset', args.offset)
      .set('limit', args.limit)
      .set('term', args.term)
      .set('ext', args.ext)

    return this.http.get<Histories>(url, { params })
      .pipe(
        map(({data}) => {
          this._listOfVisits.set(data.visits)
          return data
        }),
        catchError(( err ) => {
          return throwError(() => formatApiError(err))
        })
      )
  }

  public getVisit(id: string | number): Observable<Visit> {
    return this.peekVisit(id).pipe(tap(visit => this._selectedVisit.set(visit)))
  }

  // Background checks must not replace the form's currently loaded record.
  public peekVisit(id: string | number): Observable<Visit> {
    return this.http.get<{ data: { visit: Visit } }>(`${this.baseUrl}/app/visits/${id}`, {})
      .pipe(map(({ data }) => data.visit), catchError(err => throwError(() => formatApiError(err))))
  }

  public getPrescription(id: string | number): Observable<PrescriptionContext> {
    const url = `${this.baseUrl}/app/visits/${id}/prescription`
    return this.http.get<{ data: PrescriptionContext }>(url, {})
      .pipe(
        map(({ data }) => data),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public editVisit(id: string | number, visit: FormVisit, expectedRevision?: string): Observable<boolean> {
    const url: string = `${this.baseUrl}/app/visits/edit/${id}`
    const body = {...visit, expectedRevision}
    return this.http.patch<{ data: { visit: Visit } }>(url, body, {})
      .pipe(
        map(({ data }) => {
          this._selectedVisit.set(data.visit)
          return true
        }),
        catchError((err) => {
          return throwError(() => err.status === 409
            ? { conflict: true, code: err.error?.code, fields: err.error?.fields, message: formatApiError(err) } : formatApiError(err))
        })
      )
  }

  public createVisit(visit: FormVisit, origin: string): Observable<string | null> {
    const url: string = `${this.baseUrl}/app/visits/create`
    const body = {...visit, origin}
    return this.http.post<{ data?: { visit?: string } }>(url, body, {})
      .pipe(
        map(( resp ) => resp?.data?.visit ?? null),
        catchError(( err ) => {
          return throwError(() => formatApiError(err))
        })
      )
  }

  public deleteVisit(id: string | number): Observable<boolean> {
    const url: string = `${this.baseUrl}/app/visits/${id}`
    return this.http.delete(url, {})
      .pipe(
        map((data) => {
          return true
        }),
        catchError(( err ) => {
          return throwError(() => formatApiError(err))
        })
      )
  }
}
