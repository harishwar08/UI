export type Answer = { ok: boolean; data: Record<string, unknown> | null };

/** Calls one of the app's API routes and never throws: a network failure reads as an error answer. */
export async function send(url: string, method: string, body?: unknown): Promise<Answer> {
  try {
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    const res = await fetch(url, {
      method,
      headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    const data: unknown = await res.json().catch(() => null);
    return { ok: res.ok, data: data && typeof data === "object" ? (data as Record<string, unknown>) : null };
  } catch {
    return { ok: false, data: { error: "Could not reach the server. Try again." } };
  }
}

/** The server's message from an error answer, or a fallback. */
export function errorOf(answer: Answer, fallback: string): string {
  const error = answer.data?.error;
  return typeof error === "string" && error ? error : fallback;
}
