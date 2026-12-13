// Reading what the browser sent, without letting bad input turn into a server error.
// Each reader answers null for an empty, unreadable or wrong-looking input; the route
// then answers 400 ("you sent something wrong") instead of 500 ("we broke").

/** A whole number from 1 up, given as a number or as digits only; anything else is null. */
export function positiveId(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,15}$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

/** The `id` of a JSON body such as {"id": 4}; null if the body is empty, not JSON, or has no good id. */
export async function readJsonId(request: Request): Promise<number | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? positiveId((body as { id?: unknown }).id) : null;
  } catch {
    return null;
  }
}

/** The `id` of a query string; null if it is missing or not a whole number from 1 up. */
export const idFromQuery = (search: URLSearchParams): number | null => positiveId(search.get('id'));

/** The form fields of a request; null if the body is empty or is not a form. */
export async function readFormData(request: Request): Promise<FormData | null> {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

/** A form field that is plain text (a file or a missing field is null). */
export function formText(form: FormData, name: string): string | null {
  const value = form.get(name);
  return typeof value === 'string' ? value : null;
}
