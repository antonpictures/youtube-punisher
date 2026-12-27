// Background script: writes the ad history and does the tab switch that breaks reload loops.
const MAX_HISTORY = 1000;

// History is written here, not in the content script, because the content script
// reloads its page straight after logging and could lose an unfinished write.
let writes = Promise.resolve();
function saveAdEvent(event) {
  writes = writes.then(async () => {
    const { ad_history = [] } = await chrome.storage.local.get('ad_history');
    ad_history.unshift(event);
    await chrome.storage.local.set({ ad_history: ad_history.slice(0, MAX_HISTORY) });
  }).catch((e) => console.log('[YT-AdReloader] history write failed:', e));
  return writes;
}

async function escapeLoop(tab) {
  // Never pull the viewer out of another tab.
  if (!tab.active) throw new Error('YouTube is not the active tab');
  const helper = await chrome.tabs.create({ url: 'about:blank', active: true, windowId: tab.windowId });
  await new Promise((r) => setTimeout(r, 4000));
  const current = await chrome.tabs.get(helper.id).catch(() => null);
  if (!current) return; // the viewer closed it
  try {
    // Go back only if the viewer hasn't moved to another tab meanwhile.
    if (current.active) await chrome.tabs.update(tab.id, { active: true });
  } finally {
    await chrome.tabs.remove(helper.id);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  let job;
  if (msg?.type === 'ad-event') job = saveAdEvent(msg.event);
  else if (msg?.type === 'escape-loop' && sender.tab) job = escapeLoop(sender.tab);
  else return false;
  job.then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
  return true; // responds asynchronously
});
