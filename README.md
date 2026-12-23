# CodeSwitch

A VS Code extension that lets you chat with GPT, Claude and Gemini from one sidebar panel, using your own API keys.     

## Run it

You need [Node.js](https://nodejs.org) 20 or newer and VS Code 1.90 or newer.

1. Open this folder in VS Code.
2. In the terminal, run `npm install`.
3. Press **F5**. A second VS Code window opens with CodeSwitch loaded.
4. In that window, click the two-arrows icon in the left bar.
5. Click the gear at the top of the panel, paste an API key, click **Test Connection**, then **Save**.
6. Pick that model in the dropdown and send a message.

## How a message travels

```
Chat panel (views/chatView.ts)
  -> chatRouter.ts checks the "Use My Own Key" switch
       ON  -> providers/openai.ts, anthropic.ts or gemini.ts -> the provider
       OFF -> managedApi.ts -> your backend (placeholder for now)
```

## Files

| File | Purpose |
| --- | --- |
| `src/extension.ts` | Starting point. Connects everything. |
| `src/chatRouter.ts` | Chooses between your own key and managed billing. |
| `src/managedApi.ts` | `callManagedAPI(model, messages)`: plug your backend in here. |
| `src/settingsStore.ts` | Saves keys, Base URLs and switches. |
| `src/editorContext.ts` | Reads the open file or selected code. |
| `src/providers/` | One file per AI, all with the same `sendChat(messages, apiKey, baseUrl)`. |
| `src/views/` | The chat panel and the settings page. |
| `media/` | What those two screens look like and how they respond to clicks. | 

## Good to know

- API keys are kept in VS Code SecretStorage, never in `settings.json`.
- Base URLs must use `https://`, except for `localhost`. They work with or without `/v1`.
- To change model versions, search for `codeswitch` in VS Code's normal settings.
- Attached code and the whole conversation go to whichever AI is selected, including messages written while another AI was selected.
- Replies appear as they are written. **Stop** keeps the part that has already arrived.
- A custom Base URL must support streaming (server-sent events).
- The conversation is cleared when VS Code closes...
