/** The list of available providers. To add a new one, write its file and list it here. */
import { anthropic } from "./anthropic";
import { gemini } from "./gemini";
import { openai } from "./openai";
import type { Provider, ProviderId } from "./types";

export const providers: Record<ProviderId, Provider> = { openai, anthropic, gemini };
export const providerList: Provider[] = Object.values(providers);

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && Object.hasOwn(providers, value);
}
