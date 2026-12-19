/** Reads code from the editor so it can be attached to a message. */
import * as vscode from "vscode";

export interface Attachment {
  /** Shown in the chat panel, e.g. "src/app.ts (lines 3-9)". */
  label: string;
  language: string;
  code: string;
}

/** Roughly 50,000 tokens. Keeps a huge file from causing a surprise bill. */
const MAX_CHARACTERS = 200_000;

/** Returns the attachment, or a sentence explaining why there isn't one. */
export function readEditor(what: "file" | "selection"): Attachment | string {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return "Open a file first, then try again.";
  }
  const { document, selection } = editor;
  if (what === "selection" && selection.isEmpty) {
    return "Select some code in the editor first, then try again.";
  }

  const code = document.getText(what === "selection" ? selection : undefined);
  if (!code.trim()) {
    return "There is no text to add.";
  }
  if (code.length > MAX_CHARACTERS) {
    return "That is too large to attach. Select a smaller part of the file instead.";
  }

  const name = vscode.workspace.asRelativePath(document.uri);
  const lines = `(lines ${selection.start.line + 1}-${selection.end.line + 1})`;
  return {
    label: what === "selection" ? `${name} ${lines}` : name,
    language: document.languageId,
    code,
  };
}

/** Combines the user's question and the attached code into one message for the AI. */
export function buildPrompt(text: string, attachments: Attachment[]): string {
  const blocks = attachments.map((a) => {
    // Use a longer fence than any inside the code, so the code can't end it early.
    const longest = Math.max(2, ...(a.code.match(/`+/g) ?? []).map((run) => run.length));
    const fence = "`".repeat(longest + 1);
    return `File: ${a.label}\n${fence}${a.language}\n${a.code}\n${fence}`;
  });
  return [...blocks, text].join("\n\n");
}
