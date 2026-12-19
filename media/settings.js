// Draws the settings page: one card per provider. Saving and testing happen in
// the extension (src/views/settingsPanel.ts).
(function () {
  const vscode = acquireVsCodeApi();
  const cards = new Map(); // provider id -> the parts of its card

  function make(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
  }

  function createCard(data) {
    const { id } = data;
    const ownKey = make("input", { type: "checkbox", id: `${id}-own` });
    const modeText = make("span");
    const status = make("span", { className: "muted" });
    const key = make("input", { type: "password", id: `${id}-key`, autocomplete: "off", spellcheck: false });
    const url = make("input", {
      type: "text",
      id: `${id}-url`,
      placeholder: data.defaultBaseUrl,
      spellcheck: false,
      value: data.baseUrl,
    });
    const save = make("button", { className: "primary", textContent: "Save" });
    const test = make("button", { textContent: "Test Connection" });
    const remove = make("button", { className: "link", textContent: "Remove key" });
    const result = make("p", { className: "result" });
    result.setAttribute("role", "status");
    const model = make("span", { className: "muted" });

    const parts = { ownKey, modeText, status, key, url, save, test, remove, result, model };

    // Every button reports its outcome in the line under it.
    const ask = (type, busyText) => {
      result.className = "result";
      result.textContent = busyText;
      save.disabled = test.disabled = remove.disabled = true;
      vscode.postMessage({ type, id, apiKey: key.value, baseUrl: url.value });
    };
    ownKey.addEventListener("change", () => vscode.postMessage({ type: "setMode", id, ownKey: ownKey.checked }));
    save.addEventListener("click", () => ask("save", "Saving..."));
    test.addEventListener("click", () => ask("test", "Testing..."));
    remove.addEventListener("click", () => ask("removeKey", "Removing..."));

    document.getElementById("cards").append(
      make(
        "section",
        { className: "card" },
        make("h2", { textContent: `${data.company} (${data.label})` }),
        model,
        make("label", { className: "toggle", htmlFor: ownKey.id }, ownKey, modeText),
        make("label", { htmlFor: key.id, textContent: `${data.company} API Key ` }, status),
        key,
        make("label", { htmlFor: url.id, textContent: `${data.company} Base URL / Origin (optional)` }),
        url,
        make("div", { className: "buttons" }, save, test, remove),
        result
      )
    );
    cards.set(id, parts);
    return parts;
  }

  function render(data) {
    // Existing cards are updated in place so half-typed values are not lost.
    const card = cards.get(data.id) ?? createCard(data);
    card.ownKey.checked = data.ownKey;
    card.modeText.textContent = data.ownKey ? "Use My Own Key" : "Use Managed Billing";
    card.model.textContent = `Model: ${data.model}`;
    card.status.textContent = data.hasKey ? "(saved)" : "(not set)";
    card.key.placeholder = data.hasKey ? "Key saved. Type a new one to replace it." : "Paste your API key";
    card.remove.hidden = !data.hasKey;
  }

  function showResult(message) {
    const card = cards.get(message.id);
    card.save.disabled = card.test.disabled = card.remove.disabled = false;
    card.result.textContent = message.text;
    card.result.className = `result ${message.ok ? "ok" : "bad"}`;
    if (message.saved) card.key.value = ""; // Don't keep the key on the page.
  }

  document.getElementById("models").addEventListener("click", () => vscode.postMessage({ type: "openModelSettings" }));
  window.addEventListener("message", ({ data }) => {
    if (data.type === "state") data.cards.forEach(render);
    if (data.type === "result") showResult(data);
  });
  vscode.postMessage({ type: "ready" });
})();
