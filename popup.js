// Popup logic for YouTube Ad Reloader
const api = globalThis.browser ?? globalThis.chrome;

document.addEventListener('DOMContentLoaded', () => {
  const listEl = document.getElementById('list');
  const countEl = document.getElementById('count');
  const statsEl = document.getElementById('stats');

  const getHistory = () => api.storage.local.get('ad_history').then(d => d.ad_history || []);

  async function load() {
    const history = await getHistory();
    countEl.textContent = history.length + ' ads';
    if (history.length === 0) {
      listEl.innerHTML = '<div class="empty">No ads recorded yet.</div>';
      statsEl.textContent = '';
      return;
    }

    // Stats
    const advertisers = {};
    let totalReloads = 0;
    history.forEach(e => {
      const a = e.advertiser || 'Unknown';
      advertisers[a] = (advertisers[a] || 0) + 1;
      if (e.action === 'reloaded') totalReloads++;
    });
    const topAdv = Object.entries(advertisers).sort((a,b) => b[1]-a[1]).slice(0,3).map(([k,v]) => `${k} (${v})`).join(', ');
    statsEl.textContent = `Reloads: ${totalReloads} | Top advertisers: ${topAdv}`;

    // Render list
    listEl.innerHTML = history.map(e => {
      const d = new Date(e.ts);
      const timeStr = d.toLocaleString();
      const videoTitle = (e.videoTitle || 'Unknown video').slice(0, 60);
      const adv = e.advertiser || 'Unknown advertiser';
      const badge = e.action === 'reloaded'
        ? (e.trigger === 'cached_not_playing'
          ? '<span class="badge reload">buffer reload</span>'
          : '<span class="badge reload">reloaded</span>')
        : e.action === 'skipped_survey'
          ? '<span class="badge skip">survey skipped</span>'
          : '<span class="badge skip">skipped</span>';
      const meta = [];
      if (e.videoTime !== null) meta.push(`at ${e.videoTime}s`);
      if (e.adDuration) meta.push(`${e.adDuration}s ad`);
      if (e.skipAvailable) meta.push(`skip: ${e.skipButtonText || 'yes'}`);
      return `<div class="entry">
        <div class="row1"><span class="adv">${esc(adv)}${badge}</span><span class="time">${timeStr}</span></div>
        <div class="video">${esc(videoTitle)}</div>
        <div class="meta">${esc(meta.join(' · '))}</div>
      </div>`;
    }).join('');
  }

  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // The link must be in the DOM for Firefox, and revoking the blob URL right
  // after click() cancels the download in Firefox and Safari.
  function download(ext, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'yt-ad-history-' + new Date().toISOString().slice(0,10) + '.' + ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // Export JSON
  document.getElementById('export').addEventListener('click', async () => {
    const history = await getHistory();
    download('json', JSON.stringify(history, null, 2), 'application/json');
  });

  // Export CSV
  document.getElementById('exportCsv').addEventListener('click', async () => {
    const history = await getHistory();
    const headers = ['timestamp', 'advertiser', 'videoTitle', 'videoId', 'videoTime', 'adDuration', 'action', 'trigger', 'pageUrl'];
    const rows = history.map(e => headers.map(h => {
      const v = h === 'timestamp' ? new Date(e.ts).toISOString() : (e[h] !== undefined && e[h] !== null ? e[h] : '');
      return '"' + String(v).replace(/"/g, '""') + '"';
    }).join(','));
    download('csv', headers.join(',') + '\n' + rows.join('\n'), 'text/csv');
  });

  // Clear all. confirm() is blocked in Firefox and Safari popups, so ask with
  // a second click instead.
  const clearBtn = document.getElementById('clear');
  let armed = null;
  clearBtn.addEventListener('click', async () => {
    if (!armed) {
      clearBtn.textContent = 'Click again to clear';
      armed = setTimeout(() => { armed = null; clearBtn.textContent = 'Clear All'; }, 3000);
      return;
    }
    clearTimeout(armed);
    armed = null;
    clearBtn.textContent = 'Clear All';
    await api.storage.local.set({ ad_history: [] });
    load();
  });

  load();
});
