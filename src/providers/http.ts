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

/**
 * Sends JSON and hands back the reply piece by piece, as the AI writes it.
 *
 * All three providers stream with "server-sent events": a long text response
 * made of small "data: {...}" blocks separated by blank lines. Each block is
 * parsed and yielded. Any failure is thrown as a ChatError.
 */
export async function* streamJson<T>(request: PostRequest): AsyncGenerator<T> {
  const { label, url, headers, body, apiKey, signal } = request;
  // Make sure the key can never appear in an on-screen error.
  const hideKey = (text: string) => text.split(apiKey).join("[key hidden]");
  let connected = false;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      // Never follow a redirect: it could carry the API key to another site.
      redirect: "error",
      signal,
    });
    connected = true;

    if (!response.ok) {
      const raw = await response.text();
      throw errorFromResponse(label, response.status, hideKey(readErrorDetail(parse(raw), raw)));
    }
    if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
      throw new ChatError("not-found", `${label} sent back something unexpected. Check the Base URL.`);
    }

    for await (const data of readEvents(response.body)) {
      const event = parse(data);
      if (typeof event !== "object" || event === null) {
        continue; // For example OpenAI's closing "[DONE]" marker.
      }
      if ("error" in event && event.error) {
        // The provider can still fail after it has started answering.
        throw new ChatError("other", `${label} stopped with an error: ${hideKey(readErrorDetail(event, data))}`);
      }
      yield event as T;
    }
  } catch (error) {
    // Pass on our own errors, and let the caller handle the Stop button quietly.
    if (error instanceof ChatError || signal?.aborted) {
      throw error;
    }
    throw new ChatError(
      "network",
      connected
        ? `The connection to ${label} was lost before the reply finished. Try again.`
        : `Could not reach ${label} at ${new URL(url).origin}. Check your internet connection and Base URL.`
    );
  }
}

/** Splits the response into events and returns the "data:" text of each one. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];

  // Network chunks can end anywhere, even mid-word, so only whole lines are used.
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, "");
      if (line.startsWith("data:")) {
        data.push(line.slice(5).trimStart());
      } else if (line === "" && data.length > 0) {
        yield data.join("\n");
        data = [];
      }
    }
  }
  // Some servers leave out the final blank line.
  if (buffer.startsWith("data:")) {
    data.push(buffer.slice(5).trim());
  }
  if (data.length > 0) {
    yield data.join("\n");
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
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
