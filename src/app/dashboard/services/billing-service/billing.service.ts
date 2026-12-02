import { HttpClient, HttpParams } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { catchError, map, Observable, throwError } from 'rxjs'
import { environment } from '../../../../environments/environment'
import { formatApiError } from '../../../shared/utils/api-error'
import { BillingInvoiceSnapshot, BillingReport } from '../../interface/billing.interface'

export interface BillingReportFilters {
  from?: string
  to?: string
  patientIds?: string[]
  doctorId?: string
  station?: string
  status?: string
}

export interface ManualChargePayload {
  patientId: string
  patientName?: string
  encounterId?: string
  invoiceNumber?: string
  station?: string
  category?: string
  description: string
  quantity?: number
  unitPrice?: number
  occurredAt?: string
  status?: string
}

export interface MovementPayload {
  patientId: string
  patientName?: string
  fromStation?: string
  toStation: string
  occurredAt?: string
  reason?: string
  notes?: string
  charge?: {
    station?: string
    category?: string
    description?: string
    quantity?: number
    unitPrice?: number
    occurredAt?: string
    status?: string
  }
}

@Injectable({
  providedIn: 'root'
})
export class BillingService {
  private readonly baseUrl: string = environment.baseUrl
  private http = inject(HttpClient)
  public getReportDoctors(): Observable<Array<{ id: string; name: string }>> {
    return this.http.get<any>(`${this.baseUrl}/app/billing/report/doctors`).pipe(
      map(({ data }) => data), catchError(err => throwError(() => formatApiError(err))))
  }

  public getReport(filters: BillingReportFilters): Observable<BillingReport> {
    const url = `${this.baseUrl}/app/billing/report`
    let params = new HttpParams()

    if (filters.from) params = params.set('from', filters.from)
    if (filters.to) params = params.set('to', filters.to)
    if (filters.station) params = params.set('station', filters.station)
    if (filters.status) params = params.set('status', filters.status)
    if (filters.doctorId) params = params.set('doctorId', filters.doctorId)
    if (filters.patientIds && filters.patientIds.length > 0) {
      params = params.set('patients', filters.patientIds.join(','))
    }

    return this.http.get<any>(url, { params })
      .pipe(
        map(({ data }) => data as BillingReport),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public downloadReportPdf(filters: BillingReportFilters): Observable<Blob> {
    const url = `${this.baseUrl}/app/billing/report/pdf`
    let params = new HttpParams()
    if (filters.from) params = params.set('from', filters.from)
    if (filters.to) params = params.set('to', filters.to)
    if (filters.station) params = params.set('station', filters.station)
    if (filters.status) params = params.set('status', filters.status)
    if (filters.doctorId) params = params.set('doctorId', filters.doctorId)
    if (filters.patientIds && filters.patientIds.length > 0) {
      params = params.set('patients', filters.patientIds.join(','))
    }
    return this.http.get(url, { params, responseType: 'blob' })
      .pipe(
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public createManualCharge(payload: ManualChargePayload): Observable<any> {
    const url = `${this.baseUrl}/app/billing/ledger`
    return this.http.post<any>(url, payload, {})
      .pipe(
        map((resp) => resp.data),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public createMovement(payload: MovementPayload): Observable<any> {
    const url = `${this.baseUrl}/app/billing/movements`
    return this.http.post<any>(url, payload, {})
      .pipe(
        map((resp) => resp.data),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public deleteManualCharge(id: string): Observable<void> {
    const url = `${this.baseUrl}/app/billing/ledger/${id}`
    return this.http.delete<any>(url, {})
      .pipe(
        map(() => undefined),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }

  public getInvoiceSnapshot(invoiceNumber: string): Observable<BillingInvoiceSnapshot> {
    const url = `${this.baseUrl}/app/billing/invoice/${invoiceNumber}`
    return this.http.get<any>(url, {})
      .pipe(
        map(({ data }) => data as BillingInvoiceSnapshot),
        catchError((err) => throwError(() => formatApiError(err)))
      )
  }
}
