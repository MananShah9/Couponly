# Couponly

Couponly is a mobile-first coupon wallet for a trusted local network. It runs on Python 3.10+ and SQLite, with the font, artwork and JavaScript bundled locally.

## Use the wallet

Paste a coupon message or import a WhatsApp text export. Review the detected codes, individual amounts, expiry dates and redemption methods before saving. Split values and estimated dates are flagged for review. For a period such as “valid for one year”, Couponly keeps the duration in Notes and estimates expiry from the issue date or WhatsApp timestamp when available. Without a start date, the expiry stays blank. You can also add a voucher manually.

- Search by code, brand or tag. **Expiring soon** covers today and the next 30 days.
- Tap a code to copy it or the channel link to open the brand website.
- Use **Mark used** and **Restore** to move coupons between lists.
- In **Brands** and **Tags**, choose colours, icons and shared categories. Individual coupons can have additional tags.
- **About** shows who made Couponly, the full commit SHA you can copy and the commit time in your device’s time zone. Offline copies retain the version they were created with.

## Phones and tablets

Tap **Install app** in the phone navigation bar or the cloud menu. Supported browsers display their native installation prompt. Other browsers show instructions specific to your device.

- [Safari on iPhone](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios) — Share → Add to Home Screen → Open as Web App → Add.
- [Chrome on Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) — Menu → Add to Home screen. Choose Install if available or Create shortcut.

The default LAN address uses plain HTTP. [Chrome’s native installation prompt requires HTTPS](https://web.dev/articles/install-criteria). Offline viewing works in an open tab using locally cached data. For a separate read-only file, tap the cloud icon and **Download offline copy**. This file contains the coupon codes and does not update automatically. The service worker caches the application for offline restarts on secure origins and localhost.

## Local development

Run `python3 server.py` and visit http://127.0.0.1:8737/. Local data stays in the ignored data directory. To prepare an optional preview before the first launch, run `node import.cjs /path/to/messages.txt`. Existing databases are never reseeded.

### Optional AI extraction

Copy .env.example to .env. The default router uses Gemini 4 Carbon with medium thinking. Set GEMINI_API_KEY to enable fallback. Leave the key blank for entirely local processing.

Couponly checks the brand, code, value, expiry and redemption channel locally. It also looks for a website for online offers. Mobile-linked cards can omit the code.

When AI is enabled and any of these details are missing or uncertain, the provider receives the **entire pasted message or imported text**, including personal information and voucher codes. AI can correct any field. Blank answers and provider failures leave local details available for review. Uncheck the AI option to keep a message on your device.

For an OpenAI-compatible chat completions endpoint, set AI_PROVIDER to openai and configure AI_MODEL, OPENAI_BASE_URL and OPENAI_API_KEY. Clear AI_THINKING if the model does not accept reasoning_effort. The provider must support JSON responses.

The deployed configuration lives in `/opt/couponly/.env`. It is read on each request. The optional Mac shortcut **Update AI settings.command** copies the local .env over SSH. Set COUPONLY_HOST or put the local IPv4 address in data/host before using it.

## DietPi deployment

**This is a shared wallet without a login.** Every device on the configured subnet can see and edit coupons and use configured AI services. Use a trusted home network. Keep this service off the public internet.

The installer uses systemd, Git, Python 3, and Node.js 20+ at /usr/local/bin/node for tests. Review deploy/update.py and change SOURCE before installing a fork. As root on the Pi, run the following with the Pi’s LAN address and trusted subnet.

```sh
HOST='your-pi-ip' LAN='your-network-cidr' sh install.sh
```

Open the Pi’s LAN address on port 8737. Network settings are in /etc/couponly/network. Wallet data stays in /var/lib/couponly/wallet.sqlite. Use SQLite’s backup facility for a consistent backup.

### Automatic updates

The Pi checks the public GitHub repository’s main branch about once per minute using outbound HTTPS. Multiple pushes within a minute are combined into the newest revision. No inbound webhook or GitHub credentials are required. Anyone who can change main can change the deployed application.

After the Pi finishes testing and activating a push, refresh the browser or reopen the app to load it. If the server switches releases while the app is open, **About** offers to reload after the next wallet sync. The displayed SHA always belongs to the open app. Git fills in `public/release.txt` during `git archive` using the rule in `.gitattributes`. Local development uses the checkout’s HEAD at server startup.

The installed update helper retrieves the application and tests, runs tests as a separate build account, swaps the current release symlink and restarts the service. A failed startup or version check restores the previous release. The updater never installs service definitions or runs install.sh from a fetched commit. Review changes to these infrastructure files separately and rerun the installer to apply them. The timer does not change the server .env or database.

```sh
systemctl status couponly couponly-update.timer
journalctl -u couponly-update.service -n 50
systemctl start couponly-update.service
cat /opt/couponly/current/VERSION
```

Stop automatic deployment with `systemctl disable --now couponly-update.timer`. To roll back a functional change, revert it on main.

## Tests

Run `node --test tests/parse.cjs` and `python3 -m unittest discover -s tests`. Browser tests require the Playwright package and Chrome. Run `node tests/inference.cjs` for the paste dialog with simulated AI responses and no network access. Set WALLET_URL to the server origin and run `node tests/live.cjs` for read-only checks. The visual and editing suites use a disposable seeded test server at 127.0.0.1 on port 18737. Never point the editing suite at real wallet data.

DM Sans and Lucide licenses are bundled in public.
