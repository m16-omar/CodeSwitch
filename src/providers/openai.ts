/** Talks to OpenAI (GPT) through the Chat Completions API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, postJson } from "./http";
import type { Provider } from "./types";

interface OpenAIReply {
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; refusal?: string | null };
  }[];
}

export const openai: Provider = {
  id: "openai",
  label: "GPT",
  company: "OpenAI",
  defaultBaseUrl: "https://api.openai.com/v1",
  defaultModel: "gpt-6.2-sol",

  async sendChat(messages, apiKey, baseUrl, options = {}) {
    const reply = await postJson<OpenAIReply>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1", "chat/completions"),
      headers: { Authorization: `Bearer ${apiKey}` },
      // OpenAI accepts our message format exactly as it is.
      body: { model: options.model || this.defaultModel, messages },
      apiKey,
      signal: options.signal,
    });

    const choice = reply.choices?.[0];
    const text = choice?.message?.content || choice?.message?.refusal;
    if (!text) {
      throw new ChatError("other", "GPT returned an empty reply. Try again or rephrase.");
    }
    return choice?.finish_reason === "length" ? text + CUT_OFF_NOTE : text;
  },
};
