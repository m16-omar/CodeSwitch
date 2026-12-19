/** Talks to Anthropic (Claude) through the Messages API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, postJson } from "./http";
import type { Provider } from "./types";

/** Anthropic requires an upper limit on reply length (this includes its thinking). */
const MAX_TOKENS = 16000;

interface AnthropicReply {
  stop_reason?: string;
  content?: { type: string; text?: string }[];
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

    const reply = await postJson<AnthropicReply>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1", "messages"),
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: {
        model: options.model || this.defaultModel,
        max_tokens: MAX_TOKENS,
        ...(system && { system }),
        messages: messages.filter((m) => m.role !== "system"),
      },
      apiKey,
      signal: options.signal,
    });

    if (reply.stop_reason === "refusal") {
      throw new ChatError("other", "Claude declined to answer this request. Try rephrasing it.");
    }

    // A reply is a list of blocks. Keep the text and skip others, such as thinking.
    const text = (reply.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("");
    const cutOff = reply.stop_reason === "max_tokens";
    if (!text && !cutOff) {
      throw new ChatError("other", "Claude returned an empty reply. Try again or rephrase.");
    }
    return cutOff ? text + CUT_OFF_NOTE : text;
  },
};
