/** Builds the HTML page shell used by both the chat panel and the settings page. */
import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

/** Loads media/<name>.css and media/<name>.js around the given page body. */
export function pageHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  name: "chat" | "settings",
  body: string
): string {
  const file = (filename: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", filename));
  const nonce = randomBytes(16).toString("hex");

  // The security policy blocks everything except our own stylesheet and script.
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <link rel="stylesheet" href="${file(`${name}.css`)}">
  <title>CodeSwitch</title>
</head>
<body>
${body}
<script nonce="${nonce}" src="${file(`${name}.js`)}"></script>
</body>
</html>`;
}

export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.joinPath(extensionUri, "media")],
  };
}
