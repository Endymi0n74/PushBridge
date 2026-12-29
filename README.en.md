# PushBridge

[Français](README.md) · **English**

Self-hosted alternative to Pushbullet: a Node.js relay, a native Android app, and an extension for Firefox, Chrome, and Edge on PC.

- **Real-time feed** between phone and PC: notes, links, clipboard, files (50 MB by default), and mirrored Android notifications.
- **Two-way SMS**: read and send SMS from the PC (Firefox, Chrome, or Edge) using the Android phone’s SIM card.
- **Direct reply**: reply to an SMS or a notification (WhatsApp, Messenger…) directly from the extension (Firefox, Chrome, or Edge; PushBridge window or tab), without opening the phone.
- **Devices**: list, online presence, targeting a specific device, renaming, removal, and sign-out.
- **Self-hosted**: accounts, pushes, and files stay on your server; no data is sent to a third-party service.

## Architecture

| Folder | Role |
| --- | --- |
| `server/` | Node.js relay (Express 5, `ws`, built-in SQLite `node:sqlite`), REST API + WebSocket `/ws`. |
| `android/` | Native Android app in Kotlin + Jetpack Compose (`minSdk 26`, `targetSdk 35`). |
| `extension/` | Shared extension sources: popup, tab mode, background, and in-page alert. Firefox Manifest V2 manifest (`manifest.json`, persistent background for the WebSocket) and Chrome / Edge Manifest V3 manifest (`manifest.chrome.json`, service worker). |
| `dist/` | Locally generated packages (not versioned): Android APK and Firefox and Chrome / Edge extension archives. Ready-to-install packages are attached to published versions in the GitHub **Releases**. |
| `scripts/` | Icon generation and Chrome / Edge extension build. |

The server listens on `127.0.0.1:8787` by default. Data (SQLite database and files) is stored in `server/data/`.

## 1. Start the server

Prerequisites: **Node.js 22.13 or newer** (Node 24/26 recommended).

```bash
npm install
npm start
```

The server prints `[PushBridge] Serveur prêt sur http://127.0.0.1:8787`.

### Access from the phone (local network)

By default, only the PC can connect. To allow the local network:

```bash
# Git Bash / macOS / Linux
HOST=0.0.0.0 npm start

# PowerShell (Windows)
$env:HOST="0.0.0.0"; npm start
```

Allow TCP port `8787` in Windows Firewall (private networks), then use the PC’s local IP address in the Android app, for example `http://192.168.1.20:8787`.

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listening interface (`0.0.0.0` for the local network). |
| `PORT` | `8787` | HTTP and WebSocket port. |
| `PUSHBridge_DATA_DIR` | `server/data` | Folder for the SQLite database and files. Back it up to keep your data. |
| `MAX_FILE_MB` | `50` | Maximum file size (1 to 500 MB). |

### Automatic startup on Windows

The `scripts/windows/` folder starts PushBridge in the background on `0.0.0.0:8787`, with no window or open terminal:

- `Demarrer-PushBridge.cmd` and `Arreter-PushBridge.cmd`: start or stop the server;
- `pushbridge.ps1`: `start`, `stop`, `restart`, and `status` commands (used by the `.cmd` files);
- `pushbridge-autostart.vbs`: hidden startup when the Windows session starts;
- `install-autostart.ps1`: installs the `PushBridge` shortcut in the Windows Startup folder (logon) and the “PushBridge - Démarrer” (Start) and “PushBridge - Arrêter” (Stop) shortcuts on the Desktop.

The server starts when the user logs on to Windows (not before sign-in). The shortcuts point to the current project folder: if you move the folder, run `install-autostart.ps1` again to recreate them.

Logs are written to `server/data/pushbridge.log` and `server/data/pushbridge.err.log`; the previous start is kept in `pushbridge.prev.log` and `pushbridge.prev.err.log`. The current PID is in `server/data/pushbridge.pid`, and a hidden startup failure is recorded in `server/data/pushbridge-start-error.log`. To disable automatic startup, delete the `PushBridge` shortcut from the Startup folder (`Win+R`, then `shell:startup`).

### Access from outside the local network

Do not expose the HTTP server directly to the Internet. Put it behind an HTTPS reverse proxy (Caddy, Nginx, etc.) that also relays WebSockets. Caddy example:

```caddyfile
push.exemple.fr {
    reverse_proxy 127.0.0.1:8787
}
```

Then enter `https://push.exemple.fr` as the server address in Android and in the extension. The Android app accepts plain HTTP only for `localhost`, private addresses (10.x, 172.16–31.x, 192.168.x, 100.64–127.x, link-local) and local host names (`.local`, `.lan`, no dot); for any other host, it requires HTTPS. The extensions (Firefox, Chrome, Edge) accept both HTTP and HTTPS: use HTTP only on your local network.

### Remote HTTPS access with Tailscale

To reach PushBridge from outside your local network without opening a port on your router, use [Tailscale](https://tailscale.com/):

1. Install Tailscale on the PC (Windows: `winget install --id Tailscale.Tailscale -e`, or from [tailscale.com/download](https://tailscale.com/download)) and sign in with a Tailscale account.
2. On the phone, install the Tailscale app (Play Store), sign in with the same account, then turn Tailscale on and keep it on.
3. On the PC, in a terminal, run `tailscale serve --bg http://127.0.0.1:8787`. The first time, Tailscale shows a link to enable Tailscale Serve (HTTPS): open it, sign in, and approve. Tailscale provides a recognized HTTPS certificate and a fixed address of the form `https://PC-NAME.tailXXXX.ts.net` (shown by `tailscale serve status`). With `--bg`, sharing stays active after the PC restarts.
4. Enter this address as the server address in the Android app and in the extension. The PC must stay on with Tailscale active, and Tailscale must stay enabled on the phone. To stop sharing: `tailscale serve reset`.

The PushBridge server keeps listening on port `8787` of the PC; Tailscale relays phone connections to `127.0.0.1:8787`. The `ts.net` address uses a recognized public certificate: the Android release build accepts it without any extra setting.

## 2. Install the Android app

Ready-to-install packages are in the **Releases** tab of the GitHub repository (release APK and extension archives). Locally, two distinct APK builds are produced in `dist/`:

- **`dist/PushBridge-1.4.0-release.apk`**: **release** build signed with the local release key, intended for distribution. It is not debuggable and trusts only system authorities (not user-installed CAs).
- **`dist/PushBridge-1.4.0-debug.apk`**: **debug** build for local testing. It is debuggable and accepts both system CAs and user CAs, which lets you test an HTTPS reverse proxy with a local or self-signed certificate.

Version 1.1.0 adds direct replies to notifications from the PC extension (Firefox, Chrome, or Edge): install it on the phone (over 1.0.0, same signing key) to reply to notifications from apps such as WhatsApp or Messenger. Without this update, direct reply works only for SMS.

Version 1.2.0 shows Chrome / Edge devices with the type “Chrome / Edge” and a computer icon.

Version 1.3.0 adds password change in the app (**Réglages → Changer le mot de passe**; the current password is required). After a password change, the other devices are signed out (their session and real-time connection); only the device that made the change stays signed in.

Version 1.4.0 adds a show/hide button to each field of the “Changer le mot de passe” form (current password, new password, confirmation). It also includes the password change and the sign-out of other devices from 1.3.0.

Both APKs use the same package name `com.pushbridge.app` but different signing keys: uninstall the old version (`adb uninstall com.pushbridge.app`) before switching from one to the other.

1. Copy the chosen APK to the phone (USB cable, Bluetooth, personal cloud) or install it with `adb install dist/PushBridge-1.4.0-release.apk` (or `dist/PushBridge-1.4.0-debug.apk` for local tests).
2. Allow installation from an unknown source if Android asks.
3. Open **PushBridge**, enter the server address (`http://PC-IP:8787` or your HTTPS URL), then create an account or sign in with the account already used in the extension.
4. In the app’s **Réglages** (Settings) tab:
   - allow **notifications** (required for the foreground sync service);
   - enable **notification access** to relay notifications from other apps to the PC; if Android cuts off this access (for example after an app update), PushBridge shows it in the app (warning banner and **Accès aux notifications** (Notification access) row) and in the permanent notification, with a **Réactiver l’accès** (Re-enable access) button, and **Ouvrir les réglages** (Open settings) as a fallback;
   - in **Applications relayées** (Relayed apps), choose to relay all apps or only those you check (search by name); unchecking an app also removes its notifications already relayed to the PC (the original notification stays on the phone);
   - allow **SMS** to receive and send SMS from the PC;
   - change your password if needed in **Changer le mot de passe** (Change password): the current password is required and the new one must contain at least 8 characters. The other devices are then signed out (session and real-time connection) and must sign in again with the new password; the device that made the change stays signed in.
5. For reliable background operation, disable battery optimization for PushBridge in Android settings (depending on the manufacturer: Battery → Apps → PushBridge → Unrestricted).

A foreground service (permanent notification “PushBridge est actif”) keeps the WebSocket connection open. The phone and the PC must be signed in to the same account to see each other.

### Rebuild the APK

Prerequisites: JDK 17 and Android SDK 35 (`platforms;android-35`, `build-tools;35.0.0`).

```bash
cd android
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
./gradlew assembleDebug      # local tests (user CAs accepted)
./gradlew assembleRelease    # distribution (system CAs only)
```

The APKs are produced in:

- `android/app/build/outputs/apk/debug/app-debug.apk` for the debug build;
- `android/app/build/outputs/apk/release/app-release.apk` for the release build signed with `android/keystore.properties` (or `app-release-unsigned.apk` if this file is missing).

The release build reads the signing configuration from `android/keystore.properties` (local, unversioned file) and the `android/pushbridge-release.jks` keystore (also unversioned). A local release key was generated for this project: keep both files safe so you can publish updates. To use your own key, replace the keystore and the values in `android/keystore.properties`. Without this file, `assembleRelease` produces an unsigned APK, to be signed before installation.

Certificate authorities are separated by build type:

- `android/app/src/release/res/xml/network_security_config.xml`: system authorities only, no trust in user CAs;
- `android/app/src/debug/res/xml/network_security_config.xml`: system authorities and user CAs, reserved for local tests.

Because the debug build accepts user CAs, install only trusted certificates for your tests: a user CA can intercept the app’s traffic. In production, use a recognized certificate (Let’s Encrypt, etc.); a local self-signed certificate is accepted only by the debug build. Local HTTP remains allowed in both builds, but the app requires HTTPS outside the local network.

## 3. Install the extensions (PC)

The Firefox, Chrome and Edge extensions use the same account and server address as the Android app. Ready-to-install packages are attached to each published version in the **Releases** tab of the GitHub repository. Version 1.3.0 of the extensions adds password change in **Réglages** (Settings) (current password required), with a show/hide button for each field. As in the app, the other devices are signed out after the change; only the device that made it stays signed in.

### Firefox

The extension is not signed by Mozilla. Install it in Firefox (PC) as a temporary add-on:

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on…** (French UI: **Charger un module temporaire…**).
3. Download **`pushbridge-1.3.0.zip`** from the **Releases** tab of the GitHub repository (or build it with `npm run build:extension`: it appears in `dist/`), then choose this file (or `extension/manifest.json`).
4. Pin the PushBridge icon to the toolbar.

> A temporary add-on is removed when Firefox closes: load it again after each restart. For a permanent installation, the extension must be signed (through Mozilla Add-ons, unlisted version) or loaded in Firefox Developer Edition / Nightly with `xpinstall.signatures.required` disabled.

### Chrome / Edge

The Chrome / Edge extension is not published on the Chrome Web Store: it is installed in developer mode. The same folder works in Chrome and in Edge (Chromium browsers, version 116 or newer).

1. Download **`pushbridge-chrome-1.3.0.zip`** from the **Releases** tab of the GitHub repository and extract it to a folder (for example `pushbridge-chrome`). You can also build it with `npm run build:extension:chrome`: the ready-to-load folder is `dist/pushbridge-chrome/` and the archive is `dist/pushbridge-chrome-1.3.0.zip`.
2. Open `chrome://extensions` in Chrome (or `edge://extensions` in Edge).
3. Turn on **Developer mode** (top right in Chrome, bottom left in Edge).
4. Click **Load unpacked** (Chrome; the label may read “Load unpacked extension” depending on the version; French UI: **Charger l’extension non empaquetée** or **Charger le contenu décompressé**) or the equivalent **Load unpacked** button in Edge (French UI: **Charger décompressé**), then choose the extracted folder (the one containing `manifest.json`, not the archive).
5. Pin the PushBridge icon to the toolbar.

The extension stays installed after the browser restarts. To apply an update to the folder, click the reload icon on the PushBridge card in the extensions page. Chrome and Edge can put the service worker to sleep when the browser is mostly idle: the connection re-establishes automatically, and missed pushes are fetched at reconnection.

On first launch (in either browser), enter the same server address and credentials as on Android. Keyboard shortcut: `Alt+Shift+P` to open the popup. The “Ouvrir dans un onglet” (Open in a tab) button shows the same interface in a larger format.

### Extension features

- **Feed**: note or link (free text), attachment (paperclip button), paste clipboard, send to all devices or to a specific device.
- **SMS**: conversations, thread, new message; the SMS is sent by the selected Android phone with its SIM card. The statuses “En attente du téléphone” (Waiting for phone), “Envoyé” (Sent), and “Échec” (Failed) update in real time.
- **Devices**: server address (copyable), presence, renaming, and removal of other devices.
- **Settings**: alert window (with a test), device name, password change (current password required), sign-out.
- **Context menu** (right-click): send the selection, a link, or the current page.
- **In-page alert**: each incoming push shows an alert window (a small discreet alert at the top right of the active web page), colored according to the source app. It shows the content, with the buttons “Ouvrir dans PushBridge” (Open in PushBridge), “Ouvrir le lien” (Open link), “Copier” (Copy), and “Fermer” (Close); it never takes focus and stays visible in front of the page. It disappears automatically after 3 seconds. If a new notification arrives during this delay, the alert updates and the 3-second delay starts again. It appears on web pages (http and https), not on internal browser pages such as `about:addons` or `chrome://extensions`, nor on a new tab. It is configured in **Réglages** (Settings) (alert window). The extension does not use Windows desktop notifications. Closing a push in the extension or on the PC also cancels the mirrored notification on Android.
- **Reply to a notification**: in the **Flux** (Feed) tab, a notification whose app accepts a reply (WhatsApp, Messenger, Signal…) shows a reply field under the notification, with an “Envoyer” (Send) button. This field stays available with no time limit, unlike the page alert which disappears after 3 seconds (the alert stays open as long as the mouse hovers over it or one of its buttons has focus). The reply goes through the Android phone: SMS with its SIM card from the **SMS** tab, or direct reply to the original notification (the phone must be online, have the PushBridge 1.1.0 app or newer, and still show the original notification). During sending, the notification shows “En attente du téléphone…” (Waiting for phone…), then “Réponse transmise au téléphone.” (Reply forwarded to the phone.); on failure, it shows “Échec : …” (Failed: …) and the field stays available with the text already typed so you can try again. If the phone does not answer within 15 seconds, it shows “Le téléphone n’a pas répondu.” (The phone did not answer.) with two buttons: “Réessayer” (Retry, sends the same text again) and “Abandonner” (Give up; the field comes back with the text already typed so you can edit it or send it again later). A cancelled reply is marked as failed on the server and the phone no longer sends it if it reconnects. If the phone is offline, a message says so in place of the field. Replies do not appear as cards in the extension feed, nor in the Android app feed: their status shows only under the original notification, in the extension. After the reply, the update of the original notification by the app (which then shows the sent message) is not sent back to the PC.

### Rebuild the archives

```bash
npm run lint:extension
npm run build:extension
npm run build:extension:chrome
```

The archives are rebuilt in `dist/pushbridge-1.3.0.zip` (Firefox) and `dist/pushbridge-chrome-1.3.0.zip` (Chrome / Edge); the `dist/pushbridge-chrome/` folder contains the unpacked Chrome / Edge version.

## Known limitations

- **No end-to-end encryption**: data is encrypted in transit only if you use HTTPS. The server (and its administrator) can read pushes.
- **Unsigned extension**: in standard Firefox, loading is temporary (or sign with Mozilla for a permanent installation); in Chrome and Edge, installation is done in developer mode (or through a Chrome Web Store or Edge Add-ons publication).
- **Release signing**: the release APK is signed with the local key `android/pushbridge-release.jks` (password in `android/keystore.properties`, unversioned files). Back them up for updates; for a public release, use your own release key kept in a safe place.
- **PC off or browser closed**: no notification is shown. Pushes stay on the server and are fetched at reconnection. The WebSocket assumes the browser is open. Under Chrome and Edge, the service worker can be put to sleep by the browser; the extension reconnects automatically (at the latest on the keepalive alarm, once per minute), and live alerts only show while the real-time connection is active.
- **SMS**: depend on an Android phone that is on, connected, and allowed for SMS, with an active SIM card and carrier network. Premium-rate SMS and advanced services (MMS, RCS) are not supported.
- **Notification replies**: direct reply to a notification (other than SMS) requires the Android app 1.1.0 or newer, an online phone, and the original notification still present on the phone. Only apps that offer a “Reply” action in their notification are supported; replies sent more than 90 seconds after the phone reconnects are marked as failed. The reply text is chosen freely (no app-suggested replies).
- **Mirrored notifications**: depend on notification access granted to PushBridge and on manufacturer-specific battery-saving restrictions. Some apps may hide the content of their notifications. After an app update, Android may leave access granted without binding the service: the app and the permanent notification then show a warning and offer **Réactiver l’accès** (Re-enable access), or **Ouvrir les réglages** (Open settings) as a fallback. Relayed apps are chosen in the Android app (**Réglages → Applications relayées**); by default, all apps are relayed. Unchecking an app removes its notifications already relayed from the PC (they also disappear from the Android app feed) without closing the original notification on the phone.
- **Files**: 50 MB by default (`MAX_FILE_MB` to change), stored on the server disk.
- **History**: the extension and the app show the last 100 pushes; older ones stay on the server (the API accepts `before` and `limit`). Outgoing SMS still pending are resumed independently of this limit.
- **Single personal server**: no multi-user accounts with roles, no standalone web UI, no iOS app.
- **Security**: use a long, unique password, keep the server up to date, and expose it only over HTTPS. Session tokens are stored in the Android app’s private preferences and in the extension’s local storage (`browser.storage.local` in Firefox, `chrome.storage.local` in Chrome and Edge).

## Checks

```bash
npm test                        # 9 server integration tests (API, WebSocket, files, SMS, replies, devices, password, sign-out of other devices)
npm run lint:extension          # web-ext validation (0 errors)
npm run build:extension         # Firefox archive
npm run build:extension:chrome  # Chrome / Edge folder + archive
cd android && ./gradlew lintDebug lintRelease assembleDebug assembleRelease
```

Extension lint reports only `UNSAFE_VAR_ASSIGNMENT` warnings related to `innerHTML` templates (user content escaped via `esc()`), and an informative `MISSING_DATA_COLLECTION_PERMISSIONS` warning for publishing on addons.mozilla.org.

## License

PushBridge is released under the MIT License. See the [LICENSE](LICENSE) file.
