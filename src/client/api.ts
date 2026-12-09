import type { ClientResponse } from "hono/client";
import {
  createFamilyBudgetClient,
  type ErrorResponse,
  type ValidationIssue,
} from "@arthurzakharov/family-budget-be-client";

// The typed family-budget-be client. Requests go to this site's /api, which the Bun server
// forwards to the backend, so the session cookie is first-party and sent automatically.
export const api = createFamilyBudgetClient(`${location.origin}/api`);

// A finished request: the response body, or an error code (a translation key) with the
// validation issues behind it, when there are any.
export type Result<T> = { ok: true; data: T } | { ok: false; error: string; issues?: ValidationIssue[] };

// Any response of `api`.
type AnyResponse = { ok: boolean; status: number; json(): Promise<unknown> };

// A request made with `api` whose successful answer is JSON of type T.
export type JsonRequest<T> = Promise<ClientResponse<T, number, "json">>;

// What a successful response holds; `null` for 204 No Content.
// (Inferred from json() alone: ClientResponse's own type parameter also shows up in text().)
type Data<R> = R extends { status: 204 } ? null : R extends { json(): Promise<infer T> } ? T : never;

// Sends a request made with `api` and reads its answer. Errors carry the backend's code;
// an unreachable backend gives errors.unavailable, anything else errors.unknown.
export async function call<R extends AnyResponse>(request: Promise<R>): Promise<Result<Data<R>>> {
  let res: R;
  try {
    res = await request;
  } catch {
    return { ok: false, error: "errors.unavailable" };
  }
  if (res.ok) {
    const data = res.status === 204 ? null : await res.json();
    return { ok: true, data: data as Data<R> };
  }
  const body = (await res.json().catch(() => null)) as Partial<ErrorResponse> | null;
  return { ok: false, error: body?.code ?? "errors.unknown", issues: body?.issues };
}

// Like `call`, but throws an ApiError instead of returning a failure. TanStack Query and
// TanStack Form expect failures to be thrown.
export async function request<R extends AnyResponse>(req: Promise<R>): Promise<Data<R>> {
  const result = await call(req);
  if (!result.ok) throw new ApiError(result.error, result.issues);
  return result.data;
}

// A failed request; `code` is the translation key of the reason, `issues` what was wrong with
// which field (e.g. "form.rows.<key>.groupId": "errors.group").
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(code);
  }
}

// The translation key to show for a failed query or mutation, or null when there is none.
export const errorCode = (error: unknown) =>
  error == null ? null : error instanceof ApiError ? error.code : "errors.unknown";

// Euros typed into a form, as whole cents.
export const toCents = (euros: string) => Math.round(Number(euros) * 100);
