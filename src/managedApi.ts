/**
 * MANAGED MODE: requests go through your own backend, using your keys.
 *
 * >>> This is the placeholder to replace when your backend is ready. <<<
 *
 * A finished version would usually:
 *   1. Get the signed-in user's token.
 *   2. POST { model, messages } to your server.
 *   3. Return the reply text.
 *
 * Never put your own provider API keys in this extension. Anyone who installs
 * it can read its files. Keep those keys on your server.
 */
import { ChatError } from "./providers/errors";
import type { ChatMessage } from "./providers/types";

/**
 * @param _model    Exact model ID, for example "claude-opus-5-5"
 * @param _messages The whole conversation, oldest message first
 * @param _signal   Pass this to fetch() so the Stop button works
 * @param _onText   Optional: call this with each piece of text as it arrives, so the
 *                  reply appears word by word. You can also just return the full text.
 * (Remove the leading underscores once you use these.)
 */
export async function callManagedAPI(
  _model: string,
  _messages: ChatMessage[],
  _signal?: AbortSignal,
  _onText?: (piece: string) => void
): Promise<string> {
  throw new ChatError(
    "managed-unavailable",
    'Managed billing is not available yet. Turn on "Use My Own Key" in Settings > CodeSwitch'
  );
}
