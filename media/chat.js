// Draws the chat panel. It holds no conversation data of its own: the extension
// (src/views/chatView.ts) sends the full state and this file displays it.
(function () {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const input = $("input");
  let pending = false;
  let pendingShown = false; // whether the screen currently shows a waiting reply
  let live = null; // the element showing the reply that is still being written

  // Bring back a half-typed message after the sidebar was hidden.
  input.value = vscode.getState()?.draft ?? "";
  const saveDraft = () => vscode.setState({ draft: input.value });

  /** Creates an element. Text is always set as plain text, never as HTML. */
  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function makeButton(className, text, onClick) {
    const button = make("button", className, text);
    button.addEventListener("click", onClick);
    return button;
  }

  /** Shows text, turning ``` fenced sections into code blocks with a Copy button. */
  function renderText(text) {
    const box = make("div", "text");
    let prose = [];
    let code = null; // { fence, language, lines } while inside a code block

    const flushProse = () => {
      const joined = prose.join("\n").trim();
      if (joined) box.append(make("p", "", joined));
      prose = [];
    };
    const flushCode = () => {
      const content = code.lines.join("\n");
      const block = make("div", "code");
      const bar = make("div", "code-bar");
      const copy = makeButton("link", "Copy", async () => {
        await navigator.clipboard.writeText(content);
        copy.textContent = "Copied";
        setTimeout(() => (copy.textContent = "Copy"), 1500);
      });
      bar.append(make("span", "", code.language), copy);
      block.append(bar, make("pre", "", content));
      box.append(block);
      code = null;
    };

    for (const line of text.split("\n")) {
      const fence = line.match(/^\s*(`{3,})\s*([^`]*)$/);
      if (!code && fence) {
        flushProse();
        code = { fence: fence[1], language: fence[2].trim(), lines: [] };
      } else if (code && fence && !fence[2].trim() && fence[1].length >= code.fence.length) {
        flushCode();
      } else {
        (code ? code.lines : prose).push(line);
      }
    }
    if (code) flushCode();
    flushProse();
    return box;
  }

  /** Runs a change, then scrolls down only if the reader was already at the bottom. */
  function keepAtBottom(change, force = false) {
    const box = $("messages");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const before = box.scrollTop;
    change();
    box.scrollTop = force || atBottom ? box.scrollHeight : before;
  }

  function renderPartial(text) {
    if (!live || !text) return;
    keepAtBottom(() => live.replaceChildren(renderText(text)));
  }

  function render(state) {
    const justSent = Boolean(state.pending) && !pendingShown;
    pendingShown = Boolean(state.pending);
    pending = Boolean(state.pending);

    $("provider").replaceChildren(
      ...state.providers.map((p) => new Option(p.label, p.id, false, p.id === state.selected))
    );
    $("provider").title = `Model: ${state.model}`;

    const ownKey = state.mode === "own-key";
    $("badge").textContent = ownKey ? "Using Your Key" : "Managed";
    $("badge").classList.toggle("managed", !ownKey);

    const items = state.entries.map((entry) => {
      const item = make("section", `message ${entry.role}`);
      const who = entry.role === "user" ? "You" : entry.caption;
      item.append(make("div", "who", who), renderText(entry.text));
      if (entry.role === "user" && entry.caption) {
        item.append(make("div", "muted", `Attached: ${entry.caption}`));
      }
      return item;
    });
    if (!items.length && !state.error) {
      items.push(make("p", "muted", "Pick a model and ask a question. You can switch models at any point and keep the conversation."));
    }
    live = null;
    if (pending) {
      const item = make("section", "message assistant");
      live = make("div");
      live.append(make("p", "muted", "Thinking..."));
      item.append(make("div", "who", state.pending.label), live);
      items.push(item);
    }
    if (state.error) {
      const box = make("div", "error", state.error.text);
      box.setAttribute("role", "alert");
      if (state.error.fixInSettings) {
        box.append(makeButton("primary", "Open Settings", () => vscode.postMessage({ type: "openSettings" })));
      }
      items.push(box);
    }
    // Always jump down for a new question, an error, or when the panel first opens.
    const firstDraw = !$("messages").hasChildNodes();
    keepAtBottom(() => $("messages").replaceChildren(...items), firstDraw || justSent || Boolean(state.error));
    if (pending) renderPartial(state.pending.partial);

    $("attachments").replaceChildren(
      ...state.attachments.map((label, index) => {
        const chip = make("span", "chip", label);
        const remove = makeButton("link", "×", () => vscode.postMessage({ type: "removeAttachment", index }));
        remove.setAttribute("aria-label", `Remove ${label}`);
        chip.append(remove);
        return chip;
      })
    );

    $("send").textContent = pending ? "Stop" : "Send";

    // A failed message comes back here so it can be sent again.
    if (state.restoreText && !input.value.trim()) {
      input.value = state.restoreText;
      saveDraft();
    }
  }

  function send() {
    const text = input.value.trim();
    if (!text || pending) return;
    pending = true; // Blocks a double send until the next state arrives.
    vscode.postMessage({ type: "send", text });
    input.value = "";
    saveDraft();
  }

  input.addEventListener("input", saveDraft);
  input.addEventListener("keydown", (event) => {
    // isComposing: Enter is confirming a character in e.g. Japanese or Chinese input.
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  });
  $("send").addEventListener("click", () => (pending ? vscode.postMessage({ type: "stop" }) : send()));
  $("provider").addEventListener("change", (e) => vscode.postMessage({ type: "selectProvider", id: e.target.value }));
  $("badge").addEventListener("click", () => vscode.postMessage({ type: "openSettings" }));
  $("attach-file").addEventListener("click", () => vscode.postMessage({ type: "attach", what: "file" }));
  $("attach-selection").addEventListener("click", () => vscode.postMessage({ type: "attach", what: "selection" }));

  window.addEventListener("message", (event) => {
    if (event.data.type === "state") render(event.data);
    if (event.data.type === "partial") renderPartial(event.data.text);
  });
  vscode.postMessage({ type: "ready" });
})();
