/**
 * The shared "contract" every AI provider follows.
 *
 * Because OpenAI, Anthropic and Google all look the same from the outside,
 * the rest of the extension never needs to know which one it is talking to.
 */

export type ProviderId = "openai" | "anthropic" | "gemini";

/** One message in a conversation. "system" holds background instructions for the AI. */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface SendOptions {
  /** Exact model ID to use. Falls back to the provider's default. */
  model?: string;
  /** Lets the caller cancel a request (the Stop button). */
  signal?: AbortSignal;
}

export interface Provider {
  id: ProviderId;
  /** Name shown in the model dropdown and in error messages, e.g. "Claude". */
  label: string;
  /** Name shown on the settings page, e.g. "Anthropic". */
  company: string;
  /** Where requests go when the user leaves the Base URL empty. */
  defaultBaseUrl: string;
  defaultModel: string;
  /** Sends the conversation and returns the AI's reply as text. */
  sendChat(
    messages: ChatMessage[],
    apiKey: string,
    baseUrl?: string,
    options?: SendOptions
  ): Promise<string>;
}
