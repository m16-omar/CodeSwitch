/** Talks to Google (Gemini) through the streamGenerateContent API. */
import { ChatError } from "./errors";
import { buildUrl, CUT_OFF_NOTE, streamJson } from "./http";
import type { Provider } from "./types";

/** One small piece of the reply. */
interface GeminiEvent {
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

    const events = streamJson<GeminiEvent>({
      label: this.label,
      url: buildUrl(baseUrl || this.defaultBaseUrl, "v1beta", `models/${model}:streamGenerateContent?alt=sse`),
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

    let text = "";
    let finishReason: string | undefined;
    for await (const event of events) {
      const candidate = event.candidates?.[0];
      const piece = (candidate?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("");
      if (piece) {
        text += piece;
        options.onText?.(piece);
      }
      finishReason = event.promptFeedback?.blockReason ?? candidate?.finishReason ?? finishReason;
    }

    const cutOff = finishReason === "MAX_TOKENS";
    if (!text && !cutOff) {
      const why = finishReason && finishReason !== "STOP" ? ` (reason: ${finishReason})` : "";
      throw new ChatError("other", `Gemini returned no answer${why}. Try again or rephrase.`);
    }
    return cutOff ? text + CUT_OFF_NOTE : text;
  },
};
