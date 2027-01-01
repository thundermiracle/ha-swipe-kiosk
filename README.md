# ha-swipe-kiosk

English | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

A plugin that makes Home Assistant dashboards easier to use on a tablet.

- **Swipe**: swipe sideways to change dashboard tabs. The page follows your finger. Works on phones too.
- **Full screen**: hides the side menu and the header, by default only on Android tablets. The name of the current tab moves to the top left, in the same row as the badges.

![The normal view and the full screen view](docs/overview.svg)

*Left: the normal view. Right: full screen, where only the tab name remains and a sideways swipe changes the tab.*

Requires Home Assistant 2026.1 or later.

<!-- ha-marketplace:exclude-start -->
## Install

### From the Marketplace (Home Assistant 2026.11 or later)

[![Open this repository in the Marketplace of your Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thundermiracle&repository=ha-swipe-kiosk&category=plugin)

1. Select the button above. Or go to **Settings** > **Marketplace**, select **Add from link** at the top right, and enter `https://github.com/thundermiracle/ha-swipe-kiosk`.
   The first time, Home Assistant asks you to connect GitHub.
2. Open **Swipe Kiosk**, install it, and reload your browser. The file and the dashboard resource are set up for you.
3. [Turn it on for a dashboard](#turn-it-on-for-a-dashboard).

On Home Assistant 2026.10 or earlier, replace step 1: in HACS, select ⋮ > **Custom repositories** and add this repository with the type **Dashboard**.

### By hand

1. Download `swipe-kiosk.js` from the [latest release](https://github.com/thundermiracle/ha-swipe-kiosk/releases/latest) and put it in `/config/www/swipe-kiosk/` in Home Assistant.
   If you just created the `www` folder, restart Home Assistant once.
2. Go to **Settings** > **Dashboards**, select ⋮ at the top right > **Resources** > **Add resource**, and add this URL as a **JavaScript module**:

   ```
   /local/swipe-kiosk/swipe-kiosk.js?v=1
   ```
3. [Turn it on for a dashboard](#turn-it-on-for-a-dashboard).

To switch to the Marketplace later, first delete the resource you added by hand.
<!-- ha-marketplace:exclude-end -->

## Turn it on for a dashboard

1. Open the dashboard and select the pencil to edit it, then ⋮ > **Raw configuration editor**. Add this line at the very top and save.

   ```yaml
   swipe_kiosk: true
   ```
2. Open Home Assistant again on your tablet or phone.

## Using full screen

Tap the tab name at the top left to open the list of tabs.

- Tap a tab in the list to go to it.
- **Show menu and header** brings back the normal view for editing and settings. To return, tap **Back to full screen** at the bottom right, or open Home Assistant again.

The menu and the header stay visible while you edit, in subviews, and on dashboards without `swipe_kiosk`.

## Settings

Anything you leave out uses its default.

```yaml
swipe_kiosk:
  swipe: true
  kiosk: android_tablet
```

| Option | Value | What it does |
|---|---|---|
| `swipe` | `true` (default) / `false` | Change tabs by swiping |
| `kiosk` | `android_tablet` (default) | Full screen on Android tablets only |
| | `tablet` | Full screen on Android tablets and iPads |
| | `all` | Full screen on every device |
| | `false` | Never full screen |
| `debug` | `true` / `false` (default) | Show the frame rate of your swipes at the bottom of the screen |

### Change one device only

In the browser of that device, open the dashboard once with one of these at the end of the URL. That browser remembers it.

- `?kiosk=on`: always full screen, except on dashboards with `kiosk: false` (for a tablet that isn't recognized, or to see how it looks on a PC)
- `?kiosk=off`: never full screen
- `?kiosk=auto`: follow the `kiosk` setting of the dashboard again

### Language

The buttons follow the language of your Home Assistant profile: English, Japanese, Simplified Chinese, or Traditional Chinese. In any other language, they are in English.

## Updates

- **Installed from the Marketplace**: a new release shows up at the top of **Settings**. Home Assistant checks for one when it starts and every 48 hours.
- **Installed by hand**: replace `swipe-kiosk.js` and change the number after `?v=` in the URL of the resource. If you don't, your devices keep using the old file they saved.

## Good to know

- The plugin relies on internal parts of Home Assistant, so a Home Assistant update can break it. If that happens, the plugin tries to fall back: swiping changes tabs without the animation, and full screen returns to the normal view.
- It doesn't hide the system bars of Android or the address bar of the browser.
- Right after you open a dashboard, you see the header for a moment, until the plugin has loaded.

<!-- ha-marketplace:exclude-start -->
## Development

Edit `dist/swipe-kiosk.js` directly. There is no build step and nothing else to install.

```bash
cp .githooks/pre-push .git/hooks/      # once after cloning: checks your commits before every push
python3 test/run.py                    # tests for the plugin (uses Chrome or Brave)
python3 -m unittest discover -s test   # tests for the scripts
```

Keep information about your home and yourself out of this repository. In examples, tests, and pictures, use made-up names instead of copying the screens or tab names of a real dashboard. The hook stops a push if a commit contains things like IP addresses, locations, email addresses, keys, or images. CI checks for them too, but only after the push, so all it can do is tell you. Neither of them recognizes the names of people or rooms, so read your changes yourself as well.

When you push to main, CI runs the tests, picks the version number, and creates a release with `swipe-kiosk.js`. The start of the commit message decides the number, so don't change it by hand.

| Commit | Version |
|---|---|
| `fix: …` / `perf: …` | 1.0.0 → 1.0.1 |
| `feat: …` | 1.0.0 → 1.1.0 |
| `feat!: …` / `BREAKING CHANGE: …` in the body | 1.0.0 → 2.0.0 |
| `docs:` / `test:` / `ci:` and others | No release |

Home Assistant shows the subjects of `feat`, `fix`, and `perf` commits as the release notes, so write those in English.

Test pull requests from others in CI, not on your own machine. Their commit messages (and the title, if you squash) decide the version number and the release notes, so read them before you merge.

The words on the screen are in `TEXT` at the top of `dist/swipe-kiosk.js`. When you change a README, change the other languages too.

## License

[MIT](LICENSE)
<!-- ha-marketplace:exclude-end -->
