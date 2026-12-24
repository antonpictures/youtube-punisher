# 🎯 YouTube Ad Punisher

> **Auto-reloads YouTube when an ad plays — and when YouTube fake-buffers to punish ad blockers — while keeping your place in the video.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-blue.svg)](https://chrome.google.com/webstore)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green.svg)](https://developer.chrome.com/docs/extensions/mv3/)

## What it does

Traditional ad blockers get detected by YouTube, and the skip button takes a few seconds to appear. YouTube Ad Punisher takes a simpler route: **reload the page**. It saves your timestamp, reloads, and puts you back where you were.

- **Video ads:** detects `.ad-showing` / ad overlays and reloads with your timestamp saved.
- **Silent survey ads:** clicks **Skip survey** instead of reloading.
- **Fake buffer / anti-adblock stalls:** if YouTube leaves the spinner up even though the video is cached enough to play, auto-reloads to bypass the stall.
- **Fallbacks:** after 3 reloads it switches tabs briefly, then redirects to `yout-ube.com` if needed.
- **Local history:** logs ads and reloads with advertiser, video, time and action. Export JSON/CSV from the popup. Nothing leaves your machine.

## Install

### Chrome / Brave / Edge / Opera
1. `git clone https://github.com/antonpictures/youtube-punisher.git`
2. Open `chrome://extensions` → enable **Developer mode**
3. **Load unpacked** → choose the `youtube-punisher` folder
4. Open YouTube. That's it.

### Safari (experimental)
Safari needs the AppleScript overlay helper:
1. Safari → Settings → Advanced → **Show Develop menu**
2. On a YouTube page, run `./yt-ad-watch.sh` in Terminal

### Zip
Grab the latest release from [Releases](https://github.com/antonpictures/youtube-punisher/releases), unzip, and load it unpacked.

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
