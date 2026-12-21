/** Talks to OpenAI (GPT) through the Chat Completions API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, streamJson } from "./http";
import type { Provider } from "./types";

/** One small piece of the reply. */
interface OpenAIEvent {
  choices?: {
    finish_reason?: string | null;
    delta?: { content?: string | null; refusal?: string | null };
  }[];
}

export const openai: Provider = {
  id: "openai",
  label: "GPT",
  company: "OpenAI",
  defaultBaseUrl: "https://api.openai.com/v1",
  defaultModel: "gpt-6.2-sol",

  async sendChat(messages, apiKey, baseUrl, options = {}) {
    const events = streamJson<OpenAIEvent>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1", "chat/completions"),
      headers: { Authorization: `Bearer ${apiKey}` },
      // OpenAI accepts our message format exactly as it is.
      body: { model: options.model || this.defaultModel, messages, stream: true },
      apiKey,
      signal: options.signal,
    });

    let text = "";
    let finishReason: string | null | undefined;
    for await (const event of events) {
      const choice = event.choices?.[0];
      const piece = choice?.delta?.content || choice?.delta?.refusal;
      if (piece) {
        text += piece;
        options.onText?.(piece);
      }
      finishReason = choice?.finish_reason ?? finishReason;
    }

    const cutOff = finishReason === "length";
    if (!text && !cutOff) {
      throw new ChatError("other", "GPT returned an empty reply. Try again or rephrase.");
    }
    return cutOff ? text + CUT_OFF_NOTE : text;
  },
};
