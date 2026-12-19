/**
 * Starting point. VS Code calls activate() when CodeSwitch is first used.
 * This file only connects the pieces. The real work happens in:
 *
 *   views/chatView.ts       the chat panel
 *   views/settingsPanel.ts  the settings page
 *   chatRouter.ts           chooses "own key" or "managed"
 *   providers/              talks to OpenAI, Anthropic and Google
 */
import * as vscode from "vscode";
import { SettingsStore } from "./settingsStore";
import { ChatView } from "./views/chatView";
import { SettingsPanel } from "./views/settingsPanel";

export function activate(context: vscode.ExtensionContext): void {
  const settings = new SettingsStore(context);
  const chat = new ChatView(context.extensionUri, settings);
  const settingsPanel = new SettingsPanel(context.extensionUri, settings);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ChatView.viewId, chat),
    vscode.commands.registerCommand("codeswitch.openSettings", () => settingsPanel.show()),
    vscode.commands.registerCommand("codeswitch.newChat", () => chat.newChat()),
    vscode.commands.registerCommand("codeswitch.addFile", () => chat.attach("file")),
    vscode.commands.registerCommand("codeswitch.addSelection", () => chat.attach("selection")),
    // When a setting changes, update both screens.
    settings.onDidChange(() => {
      chat.refresh();
      void settingsPanel.refresh();
    })
  );
}
