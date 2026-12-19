/** Networking helpers shared by all three providers. */
import { ChatError, errorFromResponse } from "./errors";

/**
 * Builds the full request address.
 *
 * People paste base URLs both with and without the version part, so both
 * "https://api.openai.com" and "https://api.openai.com/v1" are accepted.
 */
export function buildUrl(baseUrl: string, version: string, path: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  const alreadyVersioned = /\/v\d+[a-z0-9]*$/i.test(base);
  return `${alreadyVersioned ? base : `${base}/${version}`}/${path}`;
}

/** Returns an explanation if the Base URL is unusable, or undefined if it is fine. */
export function checkBaseUrl(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Base URL must be a full address, such as https://api.example.com";
  }
  if (url.username || url.password || url.search || url.hash) {
    return "Base URL must not contain a login, a ? or a #";
  }
  // The API key travels with every request, so plain http is only OK on this computer.
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    return "Base URL must start with https:// (http:// is only allowed for localhost)";
  }
  return undefined;
}

interface PostRequest {
  label: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  apiKey: string;
  signal?: AbortSignal;
}

/** Sends JSON, returns the parsed JSON reply, and throws a ChatError on failure. */
export async function postJson<T>({ label, url, headers, body, apiKey, signal }: PostRequest): Promise<T> {
  let status: number;
  let ok: boolean;
  let raw: string;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      // Never follow a redirect: it could carry the API key to another site.
      redirect: "error",
      signal,
    });
    status = response.status;
    ok = response.ok;
    raw = await response.text();
  } catch (error) {
    if (signal?.aborted) {
      throw error; // The user pressed Stop. The caller handles this quietly.
    }
    throw new ChatError(
      "network",
      `Could not reach ${label} at ${new URL(url).origin}. Check your internet connection and Base URL.`
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    data = undefined;
  }

  if (!ok) {
    // Make sure the key can never appear in an on-screen error.
    const detail = readErrorDetail(data, raw).split(apiKey).join("[key hidden]");
    throw errorFromResponse(label, status, detail);
  }
  if (typeof data !== "object" || data === null) {
    throw new ChatError("not-found", `${label} sent back something unexpected. Check the Base URL.`);
  }
  return data as T;
}

/** All three providers describe errors as { error: { message, code } }. */
function readErrorDetail(data: unknown, raw: string): string {
  const error = (data as { error?: { message?: unknown; code?: unknown } } | undefined)?.error;
  if (typeof error?.message === "string") {
    const code = typeof error.code === "string" ? ` [${error.code}]` : "";
    return (error.message + code).slice(0, 500);
  }
  return raw.trim().slice(0, 200) || "no details given";
}

/** Added to a reply that stopped because it hit the length limit. */
export const CUT_OFF_NOTE = "\n\n[Reply cut off: the model reached its length limit.]";
