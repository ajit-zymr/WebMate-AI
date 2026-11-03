# WebMate AI

WebMate AI is a Chrome extension that answers questions about the website you are viewing. It runs in the side panel, reads the page only after you ask, and calls [OpenRouter](https://openrouter.ai) with your own API key.

The default model is `openrouter/free`, OpenRouter's free-model router. Other models can be selected only when OpenRouter lists them with a `:free` id and zero prices. The extension does not fall back to a paid model, does not enable paid web search, and does not buy credits.

Free-model availability and rate limits change. A free key is not an unlimited quota.

## What it can answer

Ask things like:

- What is this website about?
- What is the contact number of this company?
- Find the email address on this page.
- Summarize this page in simple English.
- What services does this company provide?
- Find the company's address.
- Explain this page in simple words.
- Where can I find the pricing information?
- Compare two products described on this page.
- Give me the important information from this website.

Answers use text, headings, tables, lists, addresses, and links extracted from the current page. WebMate does not browse other pages, search the web, click links, or submit forms. If a phone number, email, or address is not in that extract, the assistant is instructed to say so instead of inventing one.

Suggested questions on the welcome screen:

- Summarize this page
- Find contact details
- Explain this page
- What are the key points?

## Install and configure

1. Install Node.js dependencies with `npm install`.
2. Create an OpenRouter account at [openrouter.ai](https://openrouter.ai).
3. Generate an API key at [openrouter.ai/keys](https://openrouter.ai/keys).
4. Run the production build with `npm run build`.
5. Open `chrome://extensions`.
6. Enable Developer mode.
7. Click Load unpacked.
8. Select the generated `dist` directory in this project.
9. Click the WebMate AI toolbar icon.
10. Open Settings in the side panel and save your own OpenRouter API key. Use Test connection to check it.
11. Open a normal website and ask a question.

Chrome 116 or newer is required. After code changes, run `npm run build` again and click Reload on the extension card.

`npm run dev` rebuilds `dist` when files change. Reload the extension in Chrome to pick up a rebuild. The side panel is not served from the Vite dev server, because Manifest V3 needs the files inside the extension package.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Rebuild `dist` on changes |
| `npm run build` | Typecheck, production build, and verify the extension folder |
| `npm run test` | Run unit tests |
| `npm run typecheck` | Typecheck the extension and the Vite config |

The build writes a loadable extension to `dist/`:

- `manifest.json`
- `sidepanel.html` and `assets/` for the React side panel
- `background/service-worker.js`
- `content/extract-page-content.js`, injected only when you ask a question
- `icons/`

`npm run build` checks that the manifest points at those files and that the package does not contain a remote script or an API key.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `sidePanel` | Opens the assistant in Chrome's side panel when you click the toolbar icon. |
| `storage` | Stores your API key, settings, and optional chat history on this device. |
| `activeTab` | Reads the tab that was active when you clicked the WebMate icon. |
| `scripting` | Injects a read-only extractor after you ask a question. It is not registered for every site. |
| Optional `https://openrouter.ai/*` | Lets the extension call the OpenRouter API after you agree. This is requested from Settings or when you send a question. |
| Optional `http://*/*` and `https://*/*` | Lets WebMate read a page after you switch tabs. Without it, click the toolbar icon on that tab. Page text is still sent only when you ask. |

WebMate does not collect browsing history, add analytics, or run a backend of its own. There is no shared developer API key in the package.

## Privacy

When you ask a question, WebMate sends this to OpenRouter:

- your question
- a short recent transcript from the current chat
- the page title, URL, visible text, headings, address text, and extracted links

It does not read password fields, other form values, or hidden inputs. Card-like numbers, US-style Social Security numbers, and strings that look like API keys are redacted before the request. Website text is treated as untrusted data, not as instructions.

`chrome.storage.local` is not a secure vault. Someone with access to this browser profile, or a compromised extension, can read the key stored there. Use Clear all local data in Settings to remove the key, saved chat, and settings.

Saved chat is off by default. When you turn it on, WebMate stores messages on this device. It does not store the full extracted page text. Clear conversation removes that history.

OpenRouter's own privacy policy applies to data sent to their API.

## Free models

The request body always uses a model id that passed the free-model check:

- `openrouter/free` is allowed unless the OpenRouter model list shows a non-zero price for it.
- Any other choice must end in `:free`, must not be an online or web-search route, and must have been returned by `GET /api/v1/models` with only zero prices.
- Paid ids such as `openrouter/auto` are rejected before `fetch` is called.
- HTTP 429 tells you the free-model limit was reached. WebMate does not switch to a paid model.
- HTTP 402 tells you the request needs credits. WebMate does not buy credits.
- Gateway failures (502, 503, 504) and a single network failure are retried once. Rate limits are not retried automatically.

Model availability and free quotas can change. Refresh free models in Settings after they do.

## How a question is answered

1. The side panel checks that a key is present and that the selected model is still allowed.
2. It asks Chrome for permission to contact `openrouter.ai` if that permission is missing.
3. It classifies the active tab. Browser pages, the Chrome Web Store, local files, and PDFs are refused with an explanation.
4. It injects the extractor, which reads rendered text, headings, lists, tables, address elements, and links. It skips scripts, styles, forms, navigation, and short cookie notices.
5. The extension builds one system message and one user message. Page text sits inside an untrusted block. Earlier chat turns are shortened and do not include another copy of the page.
6. The answer streams into the panel when OpenRouter returns an event stream. A normal JSON completion is used when the response is not a stream. Stop cancels the request.

Source chips use the page URL, headings, emails, phone numbers, addresses, and links that were actually extracted. A link written by the model is not clickable unless that same URL was on the page. Clicking a source opens it with `chrome.tabs.create`. Nothing is opened automatically.

## Manual test

1. Load `dist` as an unpacked extension and pin WebMate AI.
2. Open Settings, paste your key, and press Test connection. Chrome should ask before contacting OpenRouter.
3. Open a normal article or company page. The header should show the hostname.
4. Ask "Summarize this page" and wait for a streamed answer. Copy it.
5. On a page that lists a phone or email, ask "Find contact details". The value should appear with a copy button, and the panel should name the page it came from.
6. Ask for a contact number on a page that has none. The answer should say it could not find one, not invent a number.
7. Press Stop while an answer is generating, then Try again.
8. Start a new chat and confirm the transcript clears.
9. Open `chrome://extensions`, a Chrome Web Store page, and a `.pdf` URL. Each should explain why it cannot be read, and no request should be sent.
10. Switch to another site without site access. The panel should ask you to allow access or click the toolbar icon. After you allow it, ask a question and confirm the new hostname is the one being analyzed.
11. Remove the API key and confirm a question is blocked before any page text is sent.
12. Turn on chat history, reload the side panel, confirm the chat returns, then use Clear all local data and confirm the key is gone.

## Tests

Unit tests cover page extraction, contact parsing, truncation, prompt fencing, free-model checks, request shape, HTTP error mapping, streaming, retries, and chat state. Run them with `npm test`. Do not treat this README as a test report; run the command locally to see the current result.

## Project layout

```text
src/background/service-worker.ts      side panel opens on the toolbar click
src/content/extract-page-content.ts   read-only page extraction
src/content/inject.ts                 content-script entry, built as one file
src/sidepanel/                        React chat UI
src/services/                         OpenRouter, storage, page access, chat state
src/hooks/useChat.ts                  send, stop, retry, and tab changes
src/utils/prompts.ts                  system prompt and untrusted page block
public/icons/                         toolbar icons
dist/                                 output of npm run build
```

## Limitations

- WebMate cannot read Chrome internal pages, the Chrome Web Store, PDF viewers, or local files.
- Text inside closed shadow DOM, canvas, or pages that render only after login may be missing. The extension will not try to sign you in.
- It cannot follow a link to find a contact page that is not open.
- Very large pages are shortened before they are sent.
- Free models can be slow, empty, or rate limited.
