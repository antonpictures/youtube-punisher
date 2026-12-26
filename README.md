# 🎯 YouTube Ad Punisher

> **Auto-reloads YouTube when an ad plays — and when YouTube fake-buffers to punish ad blockers — while keeping your place in the video.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-blue.svg)](https://chrome.google.com/webstore)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green.svg)](https://developer.chrome.com/docs/extensions/mv3/)

## What it does

Traditional ad blockers get detected by YouTube, and the skip button takes a few seconds to appear. YouTube Ad Punisher takes a simpler route: **reload the page**. It saves your timestamp, reloads, and puts you back where you were.

- **Video ads:** jumps the ad to its end and clicks Skip. If it survives 5 seconds, reloads with your timestamp saved.
- **Silent survey ads:** clicks **Skip survey** instead of reloading.
- **Fake buffer / anti-adblock stalls:** if YouTube leaves the spinner up even though the video is cached enough to play, auto-reloads to bypass the stall.
- **Fallbacks:** after 3 reloads it switches tabs briefly, then waits the ad out.
- **Local history:** logs ads and reloads with advertiser, video, time and action. Export JSON/CSV from the popup. Nothing leaves your machine.

## Install

### Chrome / Brave / Edge / Opera
1. `git clone https://github.com/antonpictures/youtube-punisher.git`
2. Open `chrome://extensions` → enable **Developer mode**
3. **Load unpacked** → choose the `youtube-punisher` folder
4. Open YouTube. That's it.

### Firefox
Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → choose `manifest.json`. Firefox removes it on quit unless the zip is signed through addons.mozilla.org.

### Safari (macOS)
`./build.sh safari` builds the app with only the Xcode Command Line Tools and installs it to `~/Applications`. Tick the extension in Safari → Settings → Extensions, then allow youtube.com under Websites. It signs with your Apple Development certificate if you have one; otherwise enable **Allow unsigned extensions** in the Developer tab (Safari resets that on quit).

The older AppleScript helper (`yt-ad-watch.sh`) still works too.

### Zip
`./build.sh zip`, or grab the latest release from [Releases](https://github.com/antonpictures/youtube-punisher/releases).

## Permissions

Only `storage`, plus access to YouTube domains (`youtube.com`, `m.youtube.com`). No background network calls.

## What's new in 1.9.0

- **Fake-buffer / anti-adblock stall recovery.** When YouTube detects an ad blocker it can hold the video on a fake loading screen even after the video is cached. The content script now watches only after page load, navigation or tab restore; once playback moves, buffer watching turns off so seeking and real network buffering are left alone.
- Credit: **Saduraku** proposed this in issue #4 and shared the first implementation in [their fork](https://github.com/Saduraku/youtube-punisher). Thank you.

## Tips

- **Ads after reload?** Switch tabs for a few seconds and back; Chrome throttles background tabs, which lets YouTube settle.
- **Incognito:** enable the extension in `chrome://extensions` → Details → Allow in Incognito.
- **History:** click the toolbar icon for stats, top advertisers and export.

## Why reloads work

YouTube serves ads as part of the page load. A reload makes YouTube re-evaluate ad serving for your session; after 1–2 cycles the ad slot is usually empty. It is a client-side, zero-cost workaround — no filter lists, no network blocking.

At scale this is a **passive protest**: every reload is a vote that says "I will not watch your ad."

> *"Every reload is a vote: I will not watch your ad."* — George Anton, creator

## License

MIT — see [LICENSE](LICENSE).
