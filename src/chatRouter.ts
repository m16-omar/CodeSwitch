/**
 * Decides where each message goes:
 *
 *   "Use My Own Key" ON   -> straight to the provider, with the user's key
 *   "Use My Own Key" OFF  -> callManagedAPI (your backend)
 */
import { callManagedAPI } from "./managedApi";
import { providers } from "./providers";
import { missingKeyError } from "./providers/errors";
import type { ChatMessage, ProviderId } from "./providers/types";
import type { SettingsStore } from "./settingsStore";

export async function routeChat(
  settings: SettingsStore,
  id: ProviderId,
  messages: ChatMessage[],
  signal?: AbortSignal,
  onText?: (piece: string) => void
): Promise<string> {
  const model = settings.getModel(id);

  if (settings.getMode(id) === "managed") {
    return callManagedAPI(model, messages, signal, onText);
  }

  const provider = providers[id];
  const apiKey = await settings.getApiKey(id);
  if (!apiKey) {
    throw missingKeyError(provider.label);
  }
  return provider.sendChat(messages, apiKey, settings.getBaseUrl(id), { model, signal, onText });
}
