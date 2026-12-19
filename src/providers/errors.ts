/** Turns technical failures into messages a person can act on. */

export type ErrorKind =
  | "missing-key"
  | "invalid-key"
  | "billing"
  | "rate-limit"
  | "not-found"
  | "network"
  | "managed-unavailable"
  | "other";

/** An error whose message is safe and useful to show directly to the user. */
export class ChatError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string
  ) {
    super(message);
    this.name = "ChatError";
  }

  /** True when the fix lives on the settings page, so the UI can link to it. */
  get fixInSettings(): boolean {
    return ["missing-key", "invalid-key", "not-found", "network", "managed-unavailable"].includes(this.kind);
  }
}

export function missingKeyError(label: string): ChatError {
  return new ChatError("missing-key", `API Key missing for ${label}. Add it in Settings > CodeSwitch`);
}

/** Decides what went wrong from the provider's HTTP status and error text. */
export function errorFromResponse(label: string, status: number, detail: string): ChatError {
  const text = detail.toLowerCase();

  // Google reports a bad key as status 400, so the text matters as well as the status.
  if (text.includes("expired") && text.includes("key")) {
    return new ChatError("invalid-key", `API Key expired for ${label}. Replace it in Settings > CodeSwitch`);
  }
  if (status === 401 || text.includes("api key not valid")) {
    return new ChatError(
      "invalid-key",
      `API Key invalid or expired for ${label}. Update it in Settings > CodeSwitch`
    );
  }
  if (status === 402 || /insufficient_quota|credit balance|exceeded your current quota/.test(text)) {
    return new ChatError("billing", `${label} reports that this account is out of credit or quota. (${detail})`);
  }
  if (status === 403) {
    return new ChatError("invalid-key", `This API key is not allowed to make this ${label} request. (${detail})`);
  }
  if (status === 404) {
    return new ChatError("not-found", `${label} could not find that model or address. Check the model ID and Base URL. (${detail})`);
  }
  if (status === 429) {
    return new ChatError("rate-limit", `${label} is limiting requests right now. Wait a moment and try again. (${detail})`);
  }
  if (status >= 500) {
    return new ChatError("other", `${label} is having problems right now (status ${status}). Try again shortly.`);
  }
  return new ChatError("other", `${label} rejected the request (status ${status}): ${detail}`);
}
