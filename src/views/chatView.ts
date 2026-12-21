/**
 * The sidebar chat panel.
 *
 * This class owns the conversation. The web page (media/chat.js) only draws what
 * it is given and reports clicks, so nothing is lost when the sidebar is hidden.
 */
import * as vscode from "vscode";
import { routeChat } from "../chatRouter";
import { buildPrompt, readEditor, type Attachment } from "../editorContext";
import { isProviderId, providerList, providers } from "../providers";
import { ChatError } from "../providers/errors";
import type { ChatMessage } from "../providers/types";
import type { SettingsStore } from "../settingsStore";
import { pageHtml, webviewOptions } from "./webviewHtml";

const SYSTEM_PROMPT =
  "You are CodeSwitch, a coding assistant inside a code editor. " +
  "Be accurate and concise. Put code in fenced code blocks with the language name.";

/** How often the panel is redrawn while a reply is arriving. */
const REDRAW_MS = 60;

/** A message as shown on screen. */
interface Entry {
  role: "user" | "assistant";
  /** What the person sees. */
  text: string;
  /** What the AI sees. For user messages this includes the attached code. */
  prompt: string;
  /** Which AI replied, or the names of attached files. */
  caption: string;
}

/** Messages the web page can send us. */
type PageMessage =
  | { type: "ready" | "stop" | "openSettings" }
  | { type: "send"; text: string }
  | { type: "selectProvider"; id: unknown }
  | { type: "attach"; what: "file" | "selection" }
  | { type: "removeAttachment"; index: number };

export class ChatView implements vscode.WebviewViewProvider {
  static readonly viewId = "codeswitch.chat";

  private view?: vscode.WebviewView;
  private entries: Entry[] = [];
  private attachments: Attachment[] = [];
  private error?: { text: string; fixInSettings: boolean };
  /** Set while waiting for a reply. */
  private pending?: { controller: AbortController; label: string; partial: string };
  /** A message that failed, waiting to be put back in the input box. */
  private restoreText?: string;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly settings: SettingsStore
  ) {}

  /** VS Code calls this when the panel needs to be drawn. */
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = webviewOptions(this.extensionUri);
    view.webview.onDidReceiveMessage((message: PageMessage) => this.onPageMessage(message));
    view.onDidDispose(() => (this.view = undefined));
    view.webview.html = pageHtml(view.webview, this.extensionUri, "chat", PAGE);
  }

  newChat(): void {
    this.pending?.controller.abort();
    this.pending = undefined;
    this.entries = [];
    this.attachments = [];
    this.error = undefined;
    this.restoreText = undefined;
    this.refresh();
  }

  async attach(what: "file" | "selection"): Promise<void> {
    const result = readEditor(what);
    if (typeof result === "string") {
      void vscode.window.showInformationMessage(`CodeSwitch: ${result}`);
      return;
    }
    // Attaching the same thing twice replaces the older copy.
    this.attachments = [...this.attachments.filter((a) => a.label !== result.label), result];
    this.refresh();
    await vscode.commands.executeCommand(`${ChatView.viewId}.focus`);
  }

  /** Sends the full current state to the page, which redraws itself. */
  refresh(): void {
    if (!this.view?.visible) {
      return; // The page asks for the state again when it reappears.
    }
    const selected = this.settings.getSelected();
    void this.view.webview.postMessage({
      type: "state",
      providers: providerList.map((p) => ({ id: p.id, label: p.label })),
      selected,
      model: this.settings.getModel(selected),
      mode: this.settings.getMode(selected),
      entries: this.entries.map(({ role, text, caption }) => ({ role, text, caption })),
      attachments: this.attachments.map((a) => a.label),
      pending: this.pending && { label: this.pending.label, partial: this.pending.partial },
      error: this.error,
      restoreText: this.restoreText,
    });
    this.restoreText = undefined;
  }

  /** Sends only the reply so far. Much lighter than a full refresh. */
  private refreshPartial(): void {
    if (this.pending && this.view?.visible) {
      void this.view.webview.postMessage({ type: "partial", text: this.pending.partial });
    }
  }

  private async onPageMessage(message: PageMessage): Promise<void> {
    switch (message.type) {
      case "ready":
        return this.refresh();
      case "send":
        return this.send(message.text);
      case "stop":
        return this.pending?.controller.abort();
      case "openSettings":
        await vscode.commands.executeCommand("codeswitch.openSettings");
        return;
      case "selectProvider":
        if (isProviderId(message.id)) {
          await this.settings.setSelected(message.id);
        }
        return;
      case "attach":
        return this.attach(message.what);
      case "removeAttachment":
        this.attachments.splice(message.index, 1);
        return this.refresh();
    }
  }

  private async send(rawText: string): Promise<void> {
    const text = rawText.trim();
    if (!text || this.pending) {
      return;
    }

    const id = this.settings.getSelected();
    const { label } = providers[id];
    const sentAttachments = this.attachments;
    const entry: Entry = {
      role: "user",
      text,
      prompt: buildPrompt(text, sentAttachments),
      caption: sentAttachments.map((a) => a.label).join(", "),
    };
    const request = { controller: new AbortController(), label, partial: "" };

    this.pending = request;
    this.error = undefined;
    this.attachments = [];
    this.entries.push(entry);
    this.refresh();

    // Text can arrive many times a second, so group it into fewer redraws.
    let redraw: NodeJS.Timeout | undefined;
    const onText = (piece: string) => {
      request.partial += piece;
      redraw ??= setTimeout(() => {
        redraw = undefined;
        if (this.pending === request) {
          this.refreshPartial();
        }
      }, REDRAW_MS);
    };

    try {
      // The whole conversation is sent each time, so switching AI keeps the context.
      const messages: ChatMessage[] = [
        { role: "system", content: SYSTEM_PROMPT },
        ...this.entries.map((e) => ({ role: e.role, content: e.prompt })),
      ];
      const reply = await routeChat(this.settings, id, messages, request.controller.signal, onText);
      if (this.pending !== request) {
        return; // "New Chat" was pressed while we were waiting.
      }
      this.entries.push({ role: "assistant", text: reply, prompt: reply, caption: label });
    } catch (error) {
      if (this.pending !== request) {
        return;
      }
      const stopped = request.controller.signal.aborted;
      if (stopped && request.partial) {
        // The user pressed Stop partway through: keep what has arrived.
        const text = `${request.partial}\n\n[Stopped]`;
        this.entries.push({ role: "assistant", text, prompt: request.partial, caption: label });
        this.pending = undefined;
        return this.refresh();
      }
      // Undo the send and give the text back, so the user can fix the problem or
      // pick another AI and simply press Send again.
      this.entries = this.entries.filter((e) => e !== entry);
      this.attachments = [...sentAttachments, ...this.attachments];
      this.restoreText = text;
      if (!stopped) {
        this.error =
          error instanceof ChatError
            ? { text: error.message, fixInSettings: error.fixInSettings }
            : { text: `Something went wrong: ${String(error)}`, fixInSettings: false };
      }
    }
    this.pending = undefined;
    this.refresh();
  }
}

/** The fixed parts of the page. media/chat.js fills in the rest. */
const PAGE = `
<header>
  <select id="provider" aria-label="AI model"></select>
  <button id="badge" class="badge" title="Change billing mode in settings"></button>
</header>
<main id="messages"></main>
<footer>
  <div id="attachments"></div>
  <div class="attach-buttons">
    <button id="attach-file" class="link">+ Current file</button>
    <button id="attach-selection" class="link">+ Selection</button>
  </div>
  <textarea id="input" rows="3" aria-label="Message" placeholder="Ask about your code. Shift+Enter for a new line."></textarea>
  <button id="send" class="primary">Send</button>
</footer>`;
