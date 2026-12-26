// Background script — YouTube Ad Reloader
// Runs as a service worker (Chrome, Edge, Safari) or event page (Firefox).
// Handles automatic tab-switching to break ad-reload loops.
const api = globalThis.browser ?? globalThis.chrome;

api.runtime.onInstalled.addListener(() => {
  console.log('[YT-AdReloader] Installed');
});

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'escape-loop' && sender.tab) {
    const originalTabId = sender.tab.id;
    const originalWindowId = sender.tab.windowId;
    (async () => {
      try {
        // Open a lightweight tab to switch focus away
        const helper = await api.tabs.create({ url: 'about:blank', active: true });
        // Wait for the browser to throttle the original (ad-playing) tab
        await new Promise(r => setTimeout(r, 4000));
        // Switch back to the original tab
        await api.tabs.update(originalTabId, { active: true });
        // Focus the window too (no windows API on Firefox for Android or iOS Safari)
        if (api.windows && originalWindowId !== undefined) {
          await api.windows.update(originalWindowId, { focused: true }).catch(() => {});
        }
        // Close the helper tab
        await api.tabs.remove(helper.id);
        sendResponse({ ok: true });
      } catch (e) {
        console.log('[YT-AdReloader] escape-loop error:', e);
        sendResponse({ ok: false, error: String(e) });
      }
    })();
    return true; // async response
  }
  return false;
});
