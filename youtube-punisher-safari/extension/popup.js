// Popup logic for YouTube Ad Reloader
document.addEventListener('DOMContentLoaded', () => {
  const listEl = document.getElementById('list');
  const countEl = document.getElementById('count');
  const statsEl = document.getElementById('stats');

  function load() {
    chrome.storage.local.get('ad_history', (data) => {
      const history = current = data.ad_history || [];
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
            : e.action === 'muted'
              ? '<span class="badge skip">muted</span>'
              : e.action === 'hid_banner'
                ? '<span class="badge skip">banner hidden</span>'
                : '<span class="badge skip">tab switch</span>';
        const meta = [];
        if (e.videoTime != null) meta.push(`at ${e.videoTime}s`);
        if (e.adDuration) meta.push(`${e.adDuration}s ad`);
        if (e.skipAvailable) meta.push(`skip: ${esc(e.skipButtonText || 'yes')}`);
        return `<div class="entry">
          <div class="row1"><span class="adv">${esc(adv)}${badge}</span><span class="time">${timeStr}</span></div>
          <div class="video">${esc(videoTitle)}</div>
          <div class="meta">${meta.join(' · ')}</div>
        </div>`;
      }).join('');
    });
  }

  function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // Safari does not support file downloads from an extension popup, so copy instead.
  async function copy(button, text) {
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch (e) {
      button.textContent = 'Copy failed';
    }
    setTimeout(() => { button.textContent = label; }, 1500);
  }

  // Safari needs the clipboard write to happen inside the click, so the history is read up front.
  let current = [];
  document.getElementById('export').addEventListener('click', (ev) => {
    copy(ev.currentTarget, JSON.stringify(current, null, 2));
  });

  document.getElementById('exportCsv').addEventListener('click', (ev) => {
    const headers = ['timestamp', 'advertiser', 'videoTitle', 'videoId', 'videoTime', 'adDuration', 'action', 'trigger', 'pageUrl'];
    const quote = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = current.map(e => headers.map(h =>
      quote(h === 'timestamp' ? new Date(e.ts).toISOString() : e[h])).join(','));
    copy(ev.currentTarget, [headers.join(','), ...rows].join('\n'));
  });

  // Click twice to clear: confirm() is unreliable in Safari popups.
  let armed = false;
  const clearBtn = document.getElementById('clear');
  clearBtn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      clearBtn.textContent = 'Really clear?';
      setTimeout(() => { armed = false; clearBtn.textContent = 'Clear All'; }, 3000);
      return;
    }
    armed = false;
    clearBtn.textContent = 'Clear All';
    chrome.storage.local.set({ ad_history: [] }, load);
  });

  load();
});
