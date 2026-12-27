// YouTube Ad Punisher for Safari: content script.
// Ported from https://github.com/antonpictures/youtube-punisher (MIT); see README.md for changes.
(function () {
  'use strict';

  const LOG = (...a) => console.log('[YT-AdReloader]', ...a);

  // ---- Ad detection ----
  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
  }

  // YouTube "Ad Survey" — silent interactive overlay (checkboxes / Skip survey).
  // It does NOT set .ad-showing and has no skip-ad button, so it used to slip through.
  function surveyRoot() {
    const nodes = document.querySelectorAll(
      '.ytp-ad-survey, .ytp-ad-survey-questions, .ytp-ad-survey-question, .ytp-ad-survey-title, [class*="ytp-ad-survey"]'
    );
    for (const n of nodes) if (isVisible(n)) return n;
    return null;
  }

  function isSurveyAd() {
    return surveyRoot() !== null;
  }

  function findSurveySkipButton() {
    const direct = document.querySelector(
      '.ytp-ad-survey-skip-button, .ytp-ad-survey-skip, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button'
    );
    if (direct && isVisible(direct)) return direct;
    const buttons = document.querySelectorAll('button, [role="button"]');
    for (const b of buttons) {
      if (!isVisible(b)) continue;
      const txt = (b.textContent || '').trim().toLowerCase();
      if (txt === 'skip survey' || txt === 'skip ad' || txt === 'skip ads') return b;
    }
    return null;
  }

  // An ad that has taken over the player, as opposed to a banner over the video.
  function isVideoAd() {
    return !!document.querySelector('.html5-video-player.ad-showing');
  }

  function isAdPlaying() {
    const player = document.querySelector('.html5-video-player');
    if (!player) return false;
    if (player.classList.contains('ad-showing')) return true;
    if (isSurveyAd()) return true;
    const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
    if (skipBtn && isVisible(skipBtn)) return true;
    const adOverlay = document.querySelector('.ytp-ad-overlay-container .ytp-ad-text, .ytp-ad-player-overlay, .ytp-ad-preview-container, .ytp-ad-image-overlay, .ytp-ad-overlay-slot');
    if (adOverlay && isVisible(adOverlay)) return true;
    return false;
  }

  // ---- Track last known content position ----
  const currentVid = () => new URLSearchParams(location.search).get('v');
  let lastKnownVid = currentVid();
  let lastKnownTime = 0;
  let lastKnownDuration = 0;   // of the video itself, never of an ad
  let pendingRestore = 0;      // seconds to seek to once the ads are gone
  let restoreAttempts = 0;
  let lastSeekAt = 0;
  let cleanPlayback = 0;       // consecutive ticks of ad-free, moving playback
  let prevTime = -1;

  // What the <video> element holds. It can lag behind the URL (after a video
  // change) and run ahead of the ad-showing class (when an ad loads).
  const MEDIA_SETTLE = 1000;
  let mediaSrc = null;
  let mediaDuration = NaN;
  let mediaSince = 0;
  let staleMedia = false;      // still the previous video's media

  function mediaChanged(v) {
    mediaSrc = v.currentSrc;
    mediaDuration = v.duration;
    mediaSince = Date.now();
    staleMedia = false;
  }

  function checkMedia(v) {
    const sameLength = Object.is(v.duration, mediaDuration) || Math.abs(v.duration - mediaDuration) <= 1;
    if (v.currentSrc !== mediaSrc || !sameLength) mediaChanged(v);
  }

  // Never carry a position across videos. Runs before anything uses the position.
  function syncVideo() {
    const vid = currentVid();
    if (vid === lastKnownVid) return;
    const switchedVideo = lastKnownVid !== null;
    lastKnownVid = vid;
    lastKnownTime = 0;
    lastKnownDuration = 0;
    cleanPlayback = 0;
    prevTime = -1;
    staleMedia = true;
    if (pendingRestore) forgetRestore(); // the URL is the new video's: leave its t= alone
    if (switchedVideo) startBufferWatch('new video');
  }

  function recordPosition() {
    syncVideo();
    const v = getMainVideo();
    if (!v || isAdPlaying()) return;
    checkMedia(v);
    // While a restore is pending, the playhead is not where the viewer was yet.
    if (pendingRestore || staleMedia || Date.now() - mediaSince < MEDIA_SETTLE) return;
    if (v.currentTime > 0 && isFinite(v.currentTime)) {
      lastKnownTime = Math.floor(v.currentTime);
      lastKnownDuration = v.duration || 0;
    }
  }

  function trackPosition() {
    syncVideo();
    if (isAdPlaying()) { cleanPlayback = 0; prevTime = -1; return; }
    const v = getMainVideo();
    if (!v) return;

    if (!v.paused && prevTime >= 0 && v.currentTime > prevTime) cleanPlayback++;
    prevTime = v.currentTime;
    if (cleanPlayback === CLEAN_TICKS) {
      clearLoop();
      staleMedia = false; // it has been playing under this URL for a while
      if (pendingRestore) finishRestore();
    }

    tryRestore(v);
    recordPosition();
  }

  // Media events don't bubble, but they can be captured. 'seeking' matters most:
  // skipping past an ad marker starts the ad before the next timer tick.
  for (const type of ['seeking', 'timeupdate']) {
    document.addEventListener(type, (e) => { if (e.target === getMainVideo()) recordPosition(); }, true);
  }
  document.addEventListener('loadedmetadata', (e) => {
    if (e.target !== getMainVideo()) return;
    syncVideo();
    mediaChanged(e.target);
  }, true);

  function isAtEnd() {
    return !pendingRestore && lastKnownDuration > 0 && lastKnownTime > lastKnownDuration - 10;
  }

  // ---- Capture ad metadata ----
  function captureAdInfo() {
    const info = {
      ts: Date.now(),
      pageUrl: location.href,
      videoId: new URLSearchParams(location.search).get('v') || null,
      videoTitle: document.title.replace(' - YouTube', '').trim(),
      videoTime: null,
      adVideoSrc: null,
      advertiser: null,
      adDuration: null,
      skipAvailable: false,
      skipButtonText: null,
    };

    // While an ad plays, the <video> element's time and duration are the ad's.
    const contentTime = pendingRestore || lastKnownTime || null;

    const v = document.querySelector('video');
    if (v) {
      info.videoTime = contentTime;
      info.adVideoSrc = v.src || v.currentSrc || null;
      info.adDuration = v.duration && isFinite(v.duration) ? Math.floor(v.duration) : null;
    }

    const advSelectors = [
      '.ytp-ad-survey-title',
      '.ytp-ad-survey-question-title',
      '.ytp-ad-survey-question-text',
      '.ytp-ad-player-overlay-layout__advertiser',
      '.ytp-ad-text',
      '.ytp-ad-preview-text',
      '.ytp-ad-simple-ad-badge',
      '[class*="advertiser"]',
    ];
    for (const sel of advSelectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent.trim()) {
        info.advertiser = el.textContent.trim().slice(0, 100);
        break;
      }
    }

    if (isSurveyAd()) {
      info.adType = 'survey';
      const q = document.querySelector('.ytp-ad-survey-question-text, .ytp-ad-survey-question-title, .ytp-ad-survey-question');
      if (q && q.textContent.trim()) info.surveyQuestion = q.textContent.trim().slice(0, 200);
    }

    const skipBtn = findSurveySkipButton();
    if (skipBtn) {
      info.skipAvailable = true;
      info.skipButtonText = skipBtn.textContent.trim().slice(0, 50);
    }

    if (info.adVideoSrc) {
      try {
        const u = new URL(info.adVideoSrc);
        info.adId = u.searchParams.get('adurl') || u.searchParams.get('adid') || u.searchParams.get('id') || null;
        if (!info.adId) {
          const m = info.adVideoSrc.match(/\/([^/]+)\.mp4/);
          if (m) info.adId = m[1].slice(0, 40);
        }
      } catch (e) {}
    }

    return info;
  }

  // ---- Save to history (the background script does the writing) ----
  function saveAdEvent(event) {
    try {
      chrome.runtime.sendMessage({ type: 'ad-event', event }, () => void chrome.runtime.lastError);
    } catch (e) {
      LOG('History error:', e);
    }
  }

  // ---- Reload with timestamp preservation ----
  let reloadPending = false;
  let lastAdCheck = 0;
  const CHECK_INTERVAL = 150;
  const RELOAD_COOLDOWN = 1200;
  const MAX_RELOADS = 3;
  const CLEAN_TICKS = 10; // 5 s of playback at the 500 ms tracking interval

  // The loop state has to outlive the page, or every reload would look like the first.
  const LOOP_KEY = 'yt-ad-reloader-loop';
  const LOOP_MAX_AGE = 120000;
  const loopId = () => currentVid() || location.pathname;
  function getLoop() {
    try {
      const s = JSON.parse(sessionStorage.getItem(LOOP_KEY));
      if (s && s.id === loopId() && Date.now() - s.ts < LOOP_MAX_AGE) return s;
    } catch (e) {}
    return { id: loopId(), reloads: 0, switchedTab: false };
  }
  function setLoop(s) {
    try { sessionStorage.setItem(LOOP_KEY, JSON.stringify({ ...s, ts: Date.now() })); } catch (e) {}
  }
  function clearLoop() {
    try { sessionStorage.removeItem(LOOP_KEY); } catch (e) {}
  }

  const POST_RELOAD_GRACE = 2500;

  function recentlyReloaded() {
    try {
      const ts = sessionStorage.getItem('yt-ad-reloader-reloadts');
      if (ts && Date.now() - parseInt(ts, 10) < POST_RELOAD_GRACE) return true;
    } catch (e) {}
    return false;
  }

  function getMainVideo() {
    return document.querySelector('#movie_player video.html5-main-video')
      || document.querySelector('#movie_player video')
      || document.querySelector('video.html5-main-video');
  }

  function bufferedAhead(v) {
    const t = v.currentTime || 0;
    try {
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= t + 0.25 && v.buffered.end(i) > t) {
          return v.buffered.end(i) - t;
        }
      }
    } catch (e) {}
    return 0;
  }

  function hasEnoughToPlay(v) {
    if (!v) return false;
    if (v.readyState >= 3) return true; // HAVE_FUTURE_DATA: enough to start
    return bufferedAhead(v) >= 1;
  }

  function isUserPaused() {
    const p = document.querySelector('.html5-video-player');
    return !!(p && p.classList.contains('paused-mode'));
  }

  function isTryingToPlay() {
    const p = document.querySelector('.html5-video-player');
    if (!p) return false;
    if (p.classList.contains('ended-mode') || p.classList.contains('unstarted-mode')) return false;
    return p.classList.contains('playing-mode') || p.classList.contains('buffering-mode');
  }

  // Fake-buffer / anti-adblock: when YouTube detects an ad blocker it can leave
  // the video on a fake loading screen even though enough is cached to play.
  // Reloading bypasses that stall. Only watch right after the page loads or
  // navigates to a new video: once playback is confirmed this check turns off,
  // so seeking, paused frames, and real mid-video network buffers never trigger
  // it. Ad detection (above) stays on for the whole session.
  // Credit: Saduraku (https://github.com/Saduraku/youtube-punisher) proposed
  // this in issue #4 and shared the first implementation.
  const CACHED_PLAY_GRACE = 500;
  const CACHED_PLAY_GRACE_RESUMED = 4000;
  const TAB_WAKE_GRACE = 4000;
  let bufferWatchActive = false;
  let cacheStallArmed = false;
  let cacheStallSince = 0;
  let cacheStallTime = 0;
  let cacheStallGrace = CACHED_PLAY_GRACE;
  let tabWakeUntil = 0;

  function resetCacheStall() {
    cacheStallArmed = false;
    cacheStallSince = 0;
  }

  function startBufferWatch(why) {
    bufferWatchActive = true;
    resetCacheStall();
    LOG('Buffer watch on —', why);
  }

  function stopBufferWatch(why) {
    if (!bufferWatchActive && !cacheStallArmed) return;
    bufferWatchActive = false;
    resetCacheStall();
    LOG('Buffer watch off —', why);
  }

  function markTabWake(why) {
    tabWakeUntil = Date.now() + TAB_WAKE_GRACE;
    resetCacheStall();
    LOG('Wake grace', TAB_WAKE_GRACE, 'ms —', why);
  }

  function recentlyWoke() {
    return Date.now() < tabWakeUntil;
  }

  function isResumedPlayback(v) {
    if (lastKnownTime > 1) return true;
    if (v && v.currentTime > 1) return true;
    try {
      const tParam = new URLSearchParams(location.search).get('t');
      if (tParam && parseInt(tParam, 10) > 1) return true;
    } catch (e) {}
    return false;
  }

  function checkCachedButNotPlaying() {
    if (!bufferWatchActive) return;
    if (reloadPending || recentlyReloaded() || recentlyWoke()) { resetCacheStall(); return; }
    if (document.visibilityState !== 'visible') { resetCacheStall(); return; }
    if (isAdPlaying()) { resetCacheStall(); return; }
    if (isUserPaused() || !isTryingToPlay()) { resetCacheStall(); return; }

    const v = getMainVideo();
    if (!v || !hasEnoughToPlay(v)) { resetCacheStall(); return; }

    if (!cacheStallArmed) {
      cacheStallArmed = true;
      cacheStallSince = Date.now();
      cacheStallTime = v.currentTime;
      cacheStallGrace = isResumedPlayback(v) ? CACHED_PLAY_GRACE_RESUMED : CACHED_PLAY_GRACE;
      return;
    }

    if (v.currentTime > cacheStallTime + 0.05) {
      stopBufferWatch('playback confirmed');
      return;
    }

    if (Date.now() - cacheStallSince >= cacheStallGrace) {
      LOG('Video cached but not playing after', cacheStallGrace, 'ms — forcing reload');
      stopBufferWatch('reload');
      if (!v.paused) { handleAd('cached_not_playing'); return; }
      // Paused, though the player means to play. Ask for playback and see what happens.
      const stalledAt = v.currentTime;
      v.play().then(() => startBufferWatch('play accepted'), (e) => {
        if (e.name === 'NotAllowedError') {
          LOG('Safari blocked autoplay; press play'); // a reload cannot fix that
        } else if (e.name === 'AbortError') {
          startBufferWatch('play interrupted');       // by a pause or a new source
        } else if (v === getMainVideo() && v.currentTime === stalledAt && isTryingToPlay() && !isUserPaused()) {
          handleAd('cached_not_playing');
        }
      });
    }
  }

  function handleAd(trigger) {
    syncVideo();
    if (reloadPending) return;
    if (recentlyReloaded()) return;
    const now = Date.now();
    if (now - lastAdCheck < RELOAD_COOLDOWN) return;
    lastAdCheck = now;

    const adInfo = captureAdInfo();
    adInfo.trigger = trigger || 'ad';
    if (adInfo.trigger === 'cached_not_playing') {
      LOG('Cached but not playing', 'videoTime:', adInfo.videoTime);
    } else {
      LOG('Ad detected!', adInfo.adType || 'video', adInfo.advertiser, 'videoTime:', adInfo.videoTime);
    }

    // Silent survey ads: dismiss via "Skip survey" instead of reloading —
    // a reload just re-serves the survey and loses the playback position.
    if (isSurveyAd()) {
      const surveyBtn = findSurveySkipButton();
      if (surveyBtn) {
        LOG('Survey ad — clicking skip:', surveyBtn.textContent.trim());
        saveAdEvent({ ...adInfo, action: 'skipped_survey', reloadedAt: Date.now() });
        try { surveyBtn.click(); } catch (e) { LOG('survey skip click failed', e); }
        return;
      }
    }

    const t = adInfo.videoTime;
    const vid = adInfo.videoId;
    const loop = getLoop();

    // Reloading at the end would replay the video and hold up a playlist.
    if (isAtEnd()) {
      if (adInfo.trigger === 'ad') sitOut(adInfo);
      return;
    }

    if (loop.reloads < MAX_RELOADS) {
      loop.reloads++;
      setLoop(loop);
      saveAdEvent({ ...adInfo, action: 'reloaded', reloadedAt: Date.now(), attempt: loop.reloads });
      reloadPending = true;
      try { sessionStorage.setItem('yt-ad-reloader-reloadts', String(Date.now())); } catch (e) {}
      if (t > 0 && vid) {
        try {
          sessionStorage.setItem('yt-ad-reloader-time', String(t));
          sessionStorage.setItem('yt-ad-reloader-vid', vid);
        } catch (e) {}
        const url = new URL(location.href);
        url.searchParams.set('t', t + 's');
        url.hash = ''; // with a fragment, replacing a URL with itself does not reload
        LOG('Reloading at', t, 's (attempt', loop.reloads, ')');
        location.replace(url.toString());
      } else {
        LOG('No timestamp, plain reload (attempt', loop.reloads, ')');
        location.reload();
      }
    } else if (!loop.switchedTab) {
      loop.switchedTab = true;
      setLoop(loop);
      LOG('Max reloads reached, switching tabs briefly');
      reloadPending = true;
      const resume = () => {
        if (!reloadPending) return;
        reloadPending = false;
        markTabWake('tab-switch escape');
      };
      setTimeout(resume, 8000); // in case the background script never answers
      try {
        chrome.runtime.sendMessage({ type: 'escape-loop' }, (resp) => {
          void chrome.runtime.lastError;
          // Not ok when YouTube is in a background tab: the viewer is left where they are.
          if (resp && resp.ok) saveAdEvent({ ...adInfo, action: 'auto_tab_switch', reloadedAt: Date.now() });
          resume();
        });
      } catch (e) { resume(); }
    } else if (adInfo.trigger === 'ad') {
      sitOut(adInfo);
    }
  }

  // ---- Last resort: mute a video ad until it ends, hide a banner ----
  let mutedVideo = null;
  let wasMuted = false;
  function sitOut(adInfo) {
    let action = null;
    if (isVideoAd()) {
      mutedVideo = getMainVideo();
      if (!mutedVideo) return;
      wasMuted = mutedVideo.muted;
      keepMuting();
      action = 'muted';
    } else {
      // The real video is playing underneath, so leave its sound alone.
      for (const el of document.querySelectorAll('.ytp-ad-overlay-container, .ytp-ad-image-overlay, .ytp-ad-overlay-slot')) {
        if (!isVisible(el)) continue;
        el.style.setProperty('display', 'none', 'important');
        action = 'hid_banner';
      }
    }
    if (!action) return;
    LOG('Sitting the ad out:', action);
    saveAdEvent({ ...adInfo, action, reloadedAt: Date.now() });
  }
  function keepMuting() {
    mutedVideo.muted = true;
    const skip = findSurveySkipButton();
    if (skip) skip.click();
  }
  function stopMuting() {
    mutedVideo.muted = wasMuted;
    mutedVideo = null;
  }

  // When the tab regains focus after being backgrounded / hibernated, reset
  // the buffer watch and re-evaluate ads only. Cached-not-playing must wait
  // for the decoder to wake; a full buffer with a frozen playhead is normal
  // for a few seconds after tab restore.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      markTabWake('tab visible');
      startBufferWatch('page visit');
      setTimeout(() => {
        check();
      }, 500);
    }
  });

  window.addEventListener('pageshow', (e) => {
    if (e.persisted || document.wasDiscarded) {
      markTabWake('bfcache/discard restore');
      startBufferWatch('pageshow restore');
    }
  });

  document.addEventListener('yt-navigate-finish', () => {
    startBufferWatch('yt-navigate-finish');
  });

  window.addEventListener('popstate', () => {
    startBufferWatch('popstate');
  });

  // ---- Post-reload: seek to saved time ----
  const RESTORE_MAX_AGE = 60000;
  function loadPendingRestore() {
    try {
      const t = parseInt(sessionStorage.getItem('yt-ad-reloader-time'), 10);
      const vid = sessionStorage.getItem('yt-ad-reloader-vid');
      const age = Date.now() - parseInt(sessionStorage.getItem('yt-ad-reloader-reloadts'), 10);
      if (t > 0 && vid && vid === currentVid() && age < RESTORE_MAX_AGE) pendingRestore = t;
      else forgetRestore(); // left over from an earlier visit
    } catch (e) {}
  }

  // Only called when no ad is showing. If another ad follows the reload,
  // pendingRestore survives and is saved again for the next one.
  function tryRestore(v) {
    if (!pendingRestore || v.readyState < 1) return;
    if (v.duration === Infinity) { finishRestore(); return; } // live stream
    if (!(v.duration > pendingRestore)) return;               // not the real video yet
    if (Math.abs(v.currentTime - pendingRestore) <= 3 || restoreAttempts >= 5) {
      LOG('Restored to', Math.floor(v.currentTime), 's');
      finishRestore();
      return;
    }
    if (Date.now() - lastSeekAt < 1500) return;
    lastSeekAt = Date.now();
    restoreAttempts++;
    v.currentTime = pendingRestore;
    v.play().catch(() => {});
  }

  function forgetRestore() {
    pendingRestore = 0;
    restoreAttempts = 0;
    try {
      sessionStorage.removeItem('yt-ad-reloader-time');
      sessionStorage.removeItem('yt-ad-reloader-vid');
    } catch (e) {}
  }

  function finishRestore() {
    forgetRestore();
    try {
      // Leave no t= in the address bar: copied/reopened links start at 0.
      const clean = new URL(location.href);
      if (clean.searchParams.has('t')) {
        clean.searchParams.delete('t');
        history.replaceState(history.state, '', clean.toString());
      }
    } catch (e) {}
  }

  // ---- Main loop ----
  function check() {
    syncVideo();
    const ad = isAdPlaying();
    if (mutedVideo) {
      if (isVideoAd()) keepMuting(); else stopMuting();
    } else if (ad) {
      handleAd('ad');
    } else {
      checkCachedButNotPlaying();
    }
  }

  function init() {
    startBufferWatch('page load');
    loadPendingRestore();
    new MutationObserver(check)
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    setInterval(check, CHECK_INTERVAL);
    setInterval(trackPosition, 500);
    LOG('Watching for ads and stalls');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
