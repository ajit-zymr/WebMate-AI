function configureSidePanel(): void {
  const pending = chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  void pending.catch(() => undefined)
}

configureSidePanel()
chrome.runtime.onInstalled.addListener(() => {
  configureSidePanel()
})
chrome.runtime.onStartup.addListener(() => {
  configureSidePanel()
})
