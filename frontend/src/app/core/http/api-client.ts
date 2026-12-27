import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, throwError } from 'rxjs';
import { paths } from '../contracts/api.generated';
import { ApiError } from './api-error';

interface JsonContent<T> {
  readonly content: { readonly 'application/json': T };
}
interface JsonGet<T> {
  readonly get: { readonly responses: { readonly 200: JsonContent<T> } };
}

export type GetPath = {
  [P in keyof paths]: paths[P] extends JsonGet<unknown> ? P : never;
}[keyof paths];

export type GetResponse<P extends GetPath> = paths[P] extends JsonGet<infer T> ? T : never;

type PathParameters<P extends GetPath> = paths[P] extends {
  get: { parameters: { path: infer T } };
}
  ? T
  : never;
type QueryParameters<P extends GetPath> = paths[P] extends {
  get: { parameters: { query?: infer T } };
}
  ? Exclude<T, undefined>
  : never;

type GetOptions<P extends GetPath> = ([PathParameters<P>] extends [never]
  ? { readonly path?: never }
  : { readonly path: PathParameters<P> }) &
  ([QueryParameters<P>] extends [never]
    ? { readonly query?: never }
    : Partial<QueryParameters<P>> extends QueryParameters<P>
      ? { readonly query?: QueryParameters<P> }
      : { readonly query: QueryParameters<P> });

type GetArguments<P extends GetPath> = [PathParameters<P>] extends [never]
  ? [options?: GetOptions<P>]
  : [options: GetOptions<P>];

type Parameter = string | number | readonly string[];
type Parameters = Readonly<Record<string, Parameter | null | undefined>>;

export const API_BASE = '/api/v1';

/** Typed access to the endpoints in contracts/openapi. Failures are always ApiError. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);

  get<P extends GetPath>(path: P, ...[options]: GetArguments<P>): Observable<GetResponse<P>> {
    const { path: pathParameters, query } = (options ?? {}) as {
      path?: Parameters;
      query?: Parameters;
    };
    const url = path.replace(/\{(\w+)\}/g, (_match, name: string) =>
      encodeURIComponent(String(pathParameters?.[name])),
    );
    return this.http
      .get<GetResponse<P>>(API_BASE + url, { params: definedOnly(query) })
      .pipe(catchError(rethrowAsApiError));
  }

  /** Downloads a protected file from an address that the API supplied. */
  download(url: string): Observable<ArrayBuffer> {
    return this.http.get(url, { responseType: 'arraybuffer' }).pipe(catchError(rethrowAsApiError));
  }

  login(username: string, password: string): Observable<GetResponse<'/auth/me'>> {
    const form = new HttpParams().set('username', username).set('password', password);
    return this.http
      .post<GetResponse<'/auth/me'>>(`${API_BASE}/auth/login`, form)
      .pipe(catchError(rethrowAsApiError));
  }

  logout(): Observable<unknown> {
    return this.http.post(`${API_BASE}/auth/logout`, null).pipe(catchError(rethrowAsApiError));
  }
}

function definedOnly(query: Parameters = {}): Record<string, Parameter> {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, Parameter] => entry[1] != null),
  );
}

function rethrowAsApiError(error: unknown): Observable<never> {
  return throwError(() => ApiError.from(error));
}
