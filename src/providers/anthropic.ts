/** Talks to Anthropic (Claude) through the Messages API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, streamJson } from "./http";
import type { Provider } from "./types";

/** Anthropic requires an upper limit on reply length (this includes its thinking). */
const MAX_TOKENS = 32000;

/** One small piece of the reply. */
interface AnthropicEvent {
  type: string;
  delta?: { type?: string; text?: string; stop_reason?: string | null };
}

export const anthropic: Provider = {
  id: "anthropic",
  label: "Claude",
  company: "Anthropic",
  defaultBaseUrl: "https://api.anthropic.com",
  defaultModel: "claude-opus-5-5",

  async sendChat(messages, apiKey, baseUrl, options = {}) {
    // Anthropic wants system instructions in their own field, not in the message list.
    const system = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const events = streamJson<AnthropicEvent>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1", "messages"),
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: {
        model: options.model || this.defaultModel,
        max_tokens: MAX_TOKENS,
        stream: true,
        ...(system && { system }),
        messages: messages.filter((m) => m.role !== "system"),
      },
      apiKey,
      signal: options.signal,
    });

    let text = "";
    let stopReason: string | null | undefined;
    for await (const event of events) {
      // Only "text_delta" is the answer. Other kinds, such as thinking, are skipped.
      if (event.type === "content_block_delta" && event.delta?.type === "text_delta") {
        const piece = event.delta.text ?? "";
        text += piece;
        options.onText?.(piece);
      } else if (event.type === "message_delta") {
        stopReason = event.delta?.stop_reason ?? stopReason;
      }
    }

    if (stopReason === "refusal") {
      throw new ChatError("other", "Claude declined to answer this request. Try rephrasing it.");
    }

    const cutOff = stopReason === "max_tokens";
    if (!text && !cutOff) {
      throw new ChatError("other", "Claude returned an empty reply. Try again or rephrase.");
    }
    return cutOff ? text + CUT_OFF_NOTE : text;
  },
};
