/** Talks to Google (Gemini) through the generateContent API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, postJson } from "./http";
import type { Provider } from "./types";

interface GeminiReply {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
  promptFeedback?: { blockReason?: string };
}

export const gemini: Provider = {
  id: "gemini",
  label: "Gemini",
  company: "Google AI",
  defaultBaseUrl: "https://generativelanguage.googleapis.com",
  defaultModel: "gemini-helium",

  async sendChat(messages, apiKey, baseUrl, options = {}) {
    const model = encodeURIComponent(options.model || this.defaultModel);
    const system = messages.filter((m) => m.role === "system").map((m) => ({ text: m.content }));

    const reply = await postJson<GeminiReply>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1beta", `models/${model}:generateContent`),
      // The key goes in a header, not in the URL, because URLs often end up in logs.
      headers: { "x-goog-api-key": apiKey },
      body: {
        ...(system.length > 0 && { systemInstruction: { parts: system } }),
        // Google calls the assistant "model" and wraps text in "parts".
        contents: messages
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
      },
      apiKey,
      signal: options.signal,
    });

    const candidate = reply.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? "")
      .join("");
    const cutOff = candidate?.finishReason === "MAX_TOKENS";
    if (!text && !cutOff) {
      const reason = reply.promptFeedback?.blockReason ?? candidate?.finishReason;
      const why = reason && reason !== "STOP" ? ` (reason: ${reason})` : "";
      throw new ChatError("other", `Gemini returned no answer${why}. Try again or rephrase.`);
    }
    return cutOff ? text + CUT_OFF_NOTE : text;
  },
};
