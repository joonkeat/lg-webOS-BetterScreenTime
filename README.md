# Better Screen time

A gentler kind of screen-time limit for rooted LG TVs (webOS 6).

Most screen-time tools just switch the TV off when time runs out, and then you get tears. Better Screen time doesn't. Every so often during kids' shows it pauses the video and asks a few quick questions: some maths, a spelling, something about animals or the planets. Get them right and the show carries on. If your child would rather not do a quiz, you can make it a short screen break with a countdown instead.

Grown-ups don't get interrupted. The app tries to tell a cartoon from the evening news, and a PIN skips anything it gets wrong.

<p align="center">
  <img src="docs/screenshots/tv-quiz.png" width="49%" alt="A quiz question on the TV">
  <img src="docs/screenshots/tv-screen-break.png" width="49%" alt="A screen-break countdown on the TV">
</p>

> **Heads-up:** this only runs on a **rooted** LG TV with [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel). The background service needs root to see which app is in front, pause playback and grab a small snapshot of the screen. It won't work on a stock TV, and it isn't in the LG Content Store.

## What it does

- **Counts only kids' viewing.** Time goes up while a kids' show is on. Grown-up shows, the home screen and a switched-off TV don't count.
- **Pauses for a brain break** after 15, 30, 45 or 60 minutes. You choose how many questions (1–10), and every one has to be answered correctly.
- **Questions that fit the child.** There are about 90 kinds of question across maths, English, science, general knowledge and logic, pitched at four levels for ages 3 to 14. That works out to tens of thousands of different questions. Recent ones aren't repeated, and the kinds a child gets wrong come back more often.
- **Three ways to unlock:**
  - **Quiz**: answer the questions.
  - **Quiz or wait**: answer them, or let a 1–10 minute timer run out, whichever comes first.
  - **Wait only**: no questions, just a screen break with a countdown.
- **Random tapping doesn't work** if you switch on *Lose a star*. A wrong answer then takes back a star the child already earned, so guessing loses more than it gains.
- **Schedules**, for example weekends only or after school, plus an on/off switch and a "pause for grown-ups" button.
- **A phone page.** Every setting is also on a web page that the TV serves on your home network. Scan the QR code on the TV to open it. From there you can see what's playing, correct the detector, unlock the TV, and read live logs if something misbehaves.
- **Starts at boot**, runs quietly in the background, and restarts itself if it crashes.

<p align="center">
  <img src="docs/screenshots/phone-home.png" width="30%" alt="Phone page: home">
  <img src="docs/screenshots/phone-schedule.png" width="30%" alt="Phone page: adding a schedule">
  <img src="docs/screenshots/phone-detection.png" width="30%" alt="Phone page: detection settings">
</p>

## How it tells kids' shows apart

Every 15 seconds or so the service takes a tiny snapshot of the screen and looks at things like flat colour areas, outlines and how many colours there are. Cartoons are quite different from live action on those measures. You can teach it with the **Kids show / Grown-up show** buttons on the phone page, and after a handful of examples it learns what your family actually watches. Each app can also be set to *always count* or *never count*.

**Netflix, Disney+ and other streaming apps** encrypt their video, so a snapshot of the picture comes back black. That's deliberate copy protection, and this project doesn't try to get around it. Their menus aren't protected, though. When the app opens, the service takes faster snapshots for a minute and recognises the profile you picked from the browse screen (the Kids profile looks different from a grown-up one), then keeps that decision through the show. If it still isn't sure, it can ask "Who's watching?" on the TV.

It isn't perfect. Live-action kids' shows, anime watched by grown-ups and nature documentaries can all fool it. That's what the corrections, the per-app rules and the PIN are for.

## Install

You need a rooted webOS 6 TV with Homebrew Channel and SSH enabled. It's tested on 2021 OLEDs (A1 and C1 series) running Node 8 and Node 12. Other webOS 6 models should work too.

1. **Install the app.** Download the `.ipk` from the [releases](../../releases) page and install it with Homebrew Channel, or over SSH:
   ```sh
   scp com.betterscreentime.tv_*.ipk root@<tv-ip>:/tmp/
   ssh root@<tv-ip>
   luna-send -n 1 luna://com.webos.appInstallService/dev/install \
     '{"id":"com.betterscreentime.tv","ipkUrl":"/tmp/com.betterscreentime.tv_1.8.0_all.ipk","subscribe":true}'
   ```
2. **Start the background service.** Open **Better Screen time** on the TV and press **Install & start service**. It uses Homebrew Channel's root access to add a boot hook and start the service. If that doesn't work, run this over SSH:
   ```sh
   sh /media/developer/apps/usr/palm/applications/com.betterscreentime.tv/scripts/install.sh
   ```
3. **Set it up.** Open the app again, create a parent PIN (6 digits by default), enter your child's name and age, and pick how often the brain breaks come. That's it.

### Updating

Install the new `.ipk`, then restart the service so it picks up the new code:

```sh
sh /media/developer/apps/usr/palm/applications/com.betterscreentime.tv/scripts/restart.sh
```

Turning the TV fully off and on again (not just standby) does the same. If you forget, the phone page notices that the versions don't match and reminds you.

### Uninstalling

```sh
sh /media/developer/apps/usr/palm/applications/com.betterscreentime.tv/scripts/uninstall.sh
```

This stops the service and removes the boot hook. Then remove the app as usual. Settings live in `/home/root/.screentime/`; delete that folder if you want a clean slate.

## Privacy and security

- **Nothing leaves your TV.** There's no account, no cloud and no analytics. Snapshots are scaled down, analysed in memory and thrown away. The only thing kept from them is a tiny 32×18 thumbnail of the frames *you* label, so the detector can learn. Taught examples are capped at about 1.3 MB in total.
- **The PIN is never stored.** The service keeps a random salt and a PBKDF2-SHA256 hash. After five wrong tries, PIN entry locks for five minutes. Keep in mind that someone with root on the TV could still brute-force a short PIN from the config file. A 6-digit PIN makes that a thousand times more work than 4 digits.
- **The phone page is plain HTTP** on your local network (default port 8686, never 8080). TVs can't easily get a trusted certificate. Without the PIN the page can only ask for it, and the endpoints that would end a quiz can't be reached from the network at all.

## Building from source

The TV app is plain HTML, CSS and JavaScript, with no build step. The service is a single Node script that runs on Node 8 and up and has no npm dependencies.

```sh
npm install -g @webos-tools/cli   # for ares-package
ares-package --no-minify app -o dist
```

Everything has to run on what webOS 6 ships with: Chromium 79 for the app and Node 8 or 12 for the service. So the code avoids anything newer than ES2019 (no `?.`, no `??`, no flex `gap`). `test/syntax.js` checks this.

### Tests

The service tests run the real service against a fake `luna-send` that pretends to be a TV, with apps switching, snapshots that look like cartoons, protected black frames and so on.

```sh
npm install                  # only needed for the syntax check (acorn)
npm test                     # syntax, question library, service (~100 checks), PIN storage
DAEMON_NODE=/path/to/node8 node test/daemon.test.js   # try it on the TV's Node version
```

There are also browser tests (Python + Playwright) that click through every TV screen and the phone page and check that nothing spills off the 1920×1080 screen. Run `node test/daemon.test.js` once first, because it creates the sample frames they use:

```sh
pip install playwright && python3 -m playwright install chromium
CHROME=/path/to/chrome python3 test/ui.py
python3 test/overflow.py
python3 test/web_shots.py
```

### What's where

```
app/
  appinfo.json       webOS app manifest
  index.html, js/    the TV app (screens, remote navigation, quiz)
  js/q/              the question library and engine
  daemon/            the background service (Node 8+)
  scripts/           install, restart, stop, uninstall, diagnostics
  web/               the phone and browser page, served by the service
test/                tests, a fake luna-send, screenshot scripts
docs/screenshots/
```

## Known limitations

- **Rooted webOS 6 only.** Other webOS versions might work but haven't been tried.
- **Protected streaming apps** can only be recognised from their menus. If someone starts a show straight from the TV's home screen, the app has to guess or ask.
- **One child profile at a time.** The data model already allows more, but there's no "who's watching?" picker for children yet.
- **Questions are in English only.**

## Contributing

Bug reports and pull requests are welcome, especially new kinds of question. Each one is a small generator in `app/js/q/` and `test/questions.test.js` checks it automatically. Reports of which TV models it does or doesn't work on are also very useful. If something goes wrong on your TV, the **Logs** tab on the phone page and `scripts/diag.sh` usually show why.

## Support

<p align="center">
  If Better Screen time made screen time a little calmer in your home, you can buy me a coffee. It's never expected, but always appreciated.
</p>

<p align="center">
  <a href="https://www.buymeacoffee.com/joonkeat"><img src="https://img.buymeacoffee.com/button-api/?text=Buy me a coffee&emoji=&slug=joonkeat&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff" alt="Buy me a coffee" height="48"></a>
</p>

## Licence

MIT, see [LICENSE](LICENSE). Bundled third-party code (a JPEG decoder, a QR code generator and Lucide icons) keeps its own licence; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This project isn't affiliated with or endorsed by LG Electronics. Rooting a TV may void its warranty; you do so at your own risk.
