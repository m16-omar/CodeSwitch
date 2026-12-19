/**
 * The one place that reads and writes the user's choices.
 *
 *   API keys          -> SecretStorage (encrypted by the operating system's keychain)
 *   Base URL, toggle  -> globalState (VS Code's private storage for this extension)
 *   Model IDs         -> normal VS Code settings, because they are not sensitive
 *
 * Base URLs are deliberately NOT in settings.json. A project you download can
 * include its own settings.json, and could otherwise send your key elsewhere.
 */
import * as vscode from "vscode";
import { isProviderId, providers } from "./providers";
import type { ProviderId } from "./providers/types";

export type BillingMode = "own-key" | "managed";

export class SettingsStore {
  private readonly changed = new vscode.EventEmitter<void>();
  /** Fires after any change, so open screens can refresh themselves. */
  readonly onDidChange = this.changed.event;

  constructor(private readonly context: vscode.ExtensionContext) {
    context.subscriptions.push(
      this.changed,
      context.secrets.onDidChange(() => this.changed.fire()),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration("codeswitch")) {
          this.changed.fire();
        }
      })
    );
  }

  // --- API keys ---
  getApiKey(id: ProviderId): Thenable<string | undefined> {
    return this.context.secrets.get(`codeswitch.apiKey.${id}`);
  }
  setApiKey(id: ProviderId, key: string): Thenable<void> {
    return this.context.secrets.store(`codeswitch.apiKey.${id}`, key);
  }
  deleteApiKey(id: ProviderId): Thenable<void> {
    return this.context.secrets.delete(`codeswitch.apiKey.${id}`);
  }

  // --- Base URL (an empty string means "use the provider's normal address") ---
  getBaseUrl(id: ProviderId): string {
    return this.context.globalState.get(`baseUrl.${id}`, "");
  }
  async setBaseUrl(id: ProviderId, url: string): Promise<void> {
    await this.context.globalState.update(`baseUrl.${id}`, url || undefined);
    this.changed.fire();
  }

  // --- "Use My Own Key" or "Use Managed Billing" ---
  getMode(id: ProviderId): BillingMode {
    return this.context.globalState.get<BillingMode>(`mode.${id}`, "own-key");
  }
  async setMode(id: ProviderId, mode: BillingMode): Promise<void> {
    await this.context.globalState.update(`mode.${id}`, mode);
    this.changed.fire();
  }

  // --- Which AI is picked in the dropdown ---
  getSelected(): ProviderId {
    const saved = this.context.globalState.get("selectedProvider");
    return isProviderId(saved) ? saved : "openai";
  }
  async setSelected(id: ProviderId): Promise<void> {
    await this.context.globalState.update("selectedProvider", id);
    this.changed.fire();
  }

  getModel(id: ProviderId): string {
    const model = vscode.workspace.getConfiguration("codeswitch.models").get<string>(id, "");
    return model.trim() || providers[id].defaultModel;
  }
}
