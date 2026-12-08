import { EMPTY, Observable, catchError, exhaustMap, filter, fromEvent, interval, merge } from 'rxjs'
import { Visit } from '../../interface/visits-service.interface'

export function watchVisitUpdates(read: () => Observable<Visit> | null): Observable<Visit> {
  return merge(interval(15_000), fromEvent(window, 'focus'), fromEvent(window, 'visit-saved'), fromEvent(document, 'visibilitychange')).pipe(
    filter(() => !document.hidden),
    exhaustMap(() => (read() ?? EMPTY).pipe(catchError(() => EMPTY)))
  )
}
