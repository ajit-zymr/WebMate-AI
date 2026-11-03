import { collectSnapshot } from './extract-page-content'

const MESSAGE_TYPE = 'WEBMATE_PAGE_EXTRACT'

try {
  chrome.runtime.sendMessage({
    type: MESSAGE_TYPE,
    ok: true,
    payload: collectSnapshot(document),
  })
} catch {
  chrome.runtime.sendMessage({
    type: MESSAGE_TYPE,
    ok: false,
    error: 'Could not read this page.',
  })
}
