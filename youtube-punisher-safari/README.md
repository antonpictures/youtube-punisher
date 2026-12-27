# YouTube Ad Punisher for Safari

A local Safari port of [youtube-punisher](https://github.com/antonpictures/youtube-punisher) 1.9.0 (MIT).
When an ad plays, it reloads the page and returns you to your place. History stays on this Mac.

## Install

1. Run `./build.sh` (needs Xcode). It builds the app and opens it once, which registers the extension.
2. Safari → Settings → Advanced → turn on **Show features for web developers**.
3. Safari → Settings → Developer → turn on **Allow unsigned extensions**.
4. Safari → Settings → Extensions → turn on **YouTube Ad Punisher** and allow it on youtube.com.
5. Safari → Settings → Websites → Auto-Play → set youtube.com to **Allow All Auto-Play**.
   Otherwise Safari may leave the video paused after each reload.

Safari turns off **Allow unsigned extensions** when it quits, so step 3 has to be repeated. To avoid
that, add your Apple ID in Xcode → Settings → Accounts, then build with your team's ID:
`TEAM_ID=XXXXXXXXXX ./build.sh`.

Keep the `build` folder: Safari runs the extension from the app inside it.
After editing anything in `extension/`, run `./build.sh` again.

## What it does about an ad

1. Reloads at your saved position, up to 3 times.
2. Switches to a blank tab for 4 seconds and back, unless you're using another tab.
3. Mutes the ad, tries the Skip button, and unmutes when the ad ends. Banners are hidden instead.

An ad at the end of a video goes straight to step 3, so a playlist can move on.

Survey ads get their Skip button clicked. Fake buffering stalls are reloaded.

## Differences from the original

- Your place survives mid-roll ads and several ads in a row. The original compared it with the ad's length and dropped it.
- The 3-reload limit works. The original's counter restarted on every reload.
- The last resort is muting, not a redirect to the third-party site yout-ube.com.
- If Safari blocked autoplay, the page is not mistaken for a stall and reloaded.
- The popup copies JSON or CSV to the clipboard, because Safari popups can't download files.
