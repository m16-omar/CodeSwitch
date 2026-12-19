/**
 * The CodeSwitch settings page, opened as an editor tab.
 *
 * A saved API key is never sent back to the page. The page is only told
 * whether a key exists.
 */
import * as vscode from "vscode";
import { isProviderId, providerList, providers } from "../providers";
import { ChatError, missingKeyError } from "../providers/errors";
import { checkBaseUrl } from "../providers/http";
import type { ProviderId } from "../providers/types";
import type { SettingsStore } from "../settingsStore";
import { pageHtml, webviewOptions } from "./webviewHtml";

const TEST_TIMEOUT_MS = 60_000;

/** Messages the web page can send us. */
type PageMessage =
  | { type: "ready" }
  | { type: "openModelSettings" }
  | { type: "setMode"; id: unknown; ownKey: boolean }
  | { type: "save" | "test"; id: unknown; apiKey: string; baseUrl: string }
  | { type: "removeKey"; id: unknown };

export class SettingsPanel {
  private panel?: vscode.WebviewPanel;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly settings: SettingsStore
  ) {}

  /** Opens the page, or brings it to the front if it is already open. */
  show(): void {
    if (this.panel) {
      this.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "codeswitch.settings",
      "CodeSwitch Settings",
      vscode.ViewColumn.Active,
      // Keep half-typed values when the user looks at another tab.
      { ...webviewOptions(this.extensionUri), retainContextWhenHidden: true }
    );
    this.panel = panel;
    panel.onDidDispose(() => (this.panel = undefined));
    panel.webview.onDidReceiveMessage((message: PageMessage) => this.onPageMessage(message));
    panel.webview.html = pageHtml(panel.webview, this.extensionUri, "settings", PAGE);
  }

  /** Sends the saved settings to the page. */
  async refresh(): Promise<void> {
    const cards = await Promise.all(
      providerList.map(async (p) => ({
        id: p.id,
        label: p.label,
        company: p.company,
        defaultBaseUrl: p.defaultBaseUrl,
        baseUrl: this.settings.getBaseUrl(p.id),
        model: this.settings.getModel(p.id),
        ownKey: this.settings.getMode(p.id) === "own-key",
        hasKey: Boolean(await this.settings.getApiKey(p.id)),
      }))
    );
    void this.panel?.webview.postMessage({ type: "state", cards });
  }

  private async onPageMessage(message: PageMessage): Promise<void> {
    if (message.type === "ready") {
      return this.refresh();
    }
    if (message.type === "openModelSettings") {
      await vscode.commands.executeCommand("workbench.action.openSettings", "codeswitch.models");
      return;
    }
    if (!isProviderId(message.id)) {
      return;
    }
    const id = message.id;
    try {
      switch (message.type) {
        case "setMode":
          await this.settings.setMode(id, message.ownKey ? "own-key" : "managed");
          return;
        case "save":
          await this.save(id, message.apiKey.trim(), message.baseUrl.trim());
          return this.report(id, true, "Saved.", true);
        case "test":
          await this.test(id, message.apiKey.trim(), message.baseUrl.trim());
          return this.report(id, true, `Connected to ${providers[id].label}.`);
        case "removeKey":
          await this.settings.deleteApiKey(id);
          return this.report(id, true, "Key removed.");
      }
    } catch (error) {
      this.report(id, false, error instanceof ChatError ? error.message : String(error));
    }
  }

  private async save(id: ProviderId, apiKey: string, baseUrl: string): Promise<void> {
    this.requireValidUrl(baseUrl);
    // An empty key box means "keep the key I already saved".
    if (apiKey) {
      await this.settings.setApiKey(id, apiKey);
    }
    await this.settings.setBaseUrl(id, baseUrl);
  }

  /** Tries the values currently typed in the form by sending one very short message. */
  private async test(id: ProviderId, typedKey: string, baseUrl: string): Promise<void> {
    this.requireValidUrl(baseUrl);
    const provider = providers[id];
    const apiKey = typedKey || (await this.settings.getApiKey(id));
    if (!apiKey) {
      throw missingKeyError(provider.label);
    }
    const signal = AbortSignal.timeout(TEST_TIMEOUT_MS);
    try {
      await provider.sendChat([{ role: "user", content: "Reply with just: OK" }], apiKey, baseUrl, {
        model: this.settings.getModel(id),
        signal,
      });
    } catch (error) {
      throw signal.aborted ? new ChatError("network", `${provider.label} took too long to reply.`) : error;
    }
  }

  private requireValidUrl(baseUrl: string): void {
    const problem = baseUrl && checkBaseUrl(baseUrl);
    if (problem) {
      throw new ChatError("other", problem);
    }
  }

  private report(id: ProviderId, ok: boolean, text: string, saved = false): void {
    void this.panel?.webview.postMessage({ type: "result", id, ok, text, saved });
  }
}

const PAGE = `
<main>
  <h1>CodeSwitch Settings</h1>
  <p class="muted">API keys are stored in your system's secure storage, never in settings.json.
    Test Connection sends one very short message, which your provider may bill as normal usage.</p>
  <div id="cards"></div>
  <p><button id="models" class="link">Change which model versions are used</button></p>
</main>`;
