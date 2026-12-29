# PushBridge

**Français** · [English](README.en.md)

Alternative auto-hébergée à Pushbullet : un relais Node.js, une application Android native et une extension pour Firefox, Chrome et Edge sur PC.

- **Flux temps réel** entre le téléphone et le PC : notes, liens, presse-papiers, fichiers (50 Mo par défaut) et notifications Android miroir.
- **SMS bidirectionnels** : lire et envoyer des SMS depuis le PC (Firefox, Chrome ou Edge) avec la carte SIM du téléphone Android.
- **Réponse directe** : répondre à un SMS ou à une notification (WhatsApp, Messenger…) directement depuis l’extension (Firefox, Chrome ou Edge ; fenêtre PushBridge ou onglet), sans ouvrir le téléphone.
- **Appareils** : liste, présence en ligne, ciblage d’un appareil précis, renommage, retrait et déconnexion.
- **Auto-hébergé** : les comptes, les envois et les fichiers restent sur votre serveur ; aucune donnée n’est envoyée à un service tiers.

## Architecture

| Dossier | Rôle |
| --- | --- |
| `server/` | Relais Node.js (Express 5, `ws`, SQLite intégré `node:sqlite`), API REST + WebSocket `/ws`. |
| `android/` | Application Android native Kotlin + Jetpack Compose (`minSdk 26`, `targetSdk 35`). |
| `extension/` | Sources communes de l’extension : popup, mode onglet, fond et alerte dans la page. Manifeste Firefox Manifest V2 (`manifest.json`, fond persistant pour le WebSocket) et manifeste Chrome / Edge Manifest V3 (`manifest.chrome.json`, service worker). |
| `dist/` | Paquets générés localement (non versionnés) : APK Android et archives des extensions Firefox et Chrome / Edge. Les paquets prêts à installer sont joints aux versions publiées dans les **Releases** GitHub. |
| `scripts/` | Génération des icônes et construction de l’extension Chrome / Edge. |

Le serveur écoute par défaut sur `127.0.0.1:8787`. Les données (base SQLite et fichiers) sont stockées dans `server/data/`.

## 1. Démarrer le serveur

Prérequis : **Node.js 22.13 ou plus récent** (Node 24/26 recommandé).

```bash
npm install
npm start
```

Le serveur affiche `[PushBridge] Serveur prêt sur http://127.0.0.1:8787`.

### Accès depuis le téléphone (réseau local)

Par défaut, seul le PC peut se connecter. Pour autoriser le réseau local :

```bash
# Git Bash / macOS / Linux
HOST=0.0.0.0 npm start

# PowerShell (Windows)
$env:HOST="0.0.0.0"; npm start
```

Autorisez le port TCP `8787` dans le pare-feu Windows (réseaux privés), puis utilisez l’adresse IP locale du PC dans l’application Android, par exemple `http://192.168.1.20:8787`.

### Variables d’environnement

| Variable | Défaut | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interface d’écoute (`0.0.0.0` pour le réseau local). |
| `PORT` | `8787` | Port HTTP et WebSocket. |
| `PUSHBridge_DATA_DIR` | `server/data` | Dossier de la base SQLite et des fichiers. Sauvegardez-le pour conserver vos données. |
| `MAX_FILE_MB` | `50` | Taille maximale d’un fichier (1 à 500 Mo). |

### Démarrage automatique sous Windows

Le dossier `scripts/windows/` permet de lancer PushBridge en arrière-plan sur `0.0.0.0:8787`, sans fenêtre ni terminal ouvert :

- `Demarrer-PushBridge.cmd` et `Arreter-PushBridge.cmd` : démarrer ou arrêter le serveur ;
- `pushbridge.ps1` : commandes `start`, `stop`, `restart` et `status` (utilisées par les fichiers `.cmd`) ;
- `pushbridge-autostart.vbs` : lancement caché au démarrage de la session Windows ;
- `install-autostart.ps1` : installe le raccourci `PushBridge` dans le dossier Démarrage de Windows (ouverture de session) et les raccourcis « PushBridge - Démarrer » et « PushBridge - Arrêter » sur le Bureau.

Le serveur démarre à l’ouverture de la session Windows de l’utilisateur (pas avant la connexion). Les raccourcis pointent vers le dossier actuel du projet : si vous déplacez le dossier, relancez `install-autostart.ps1` pour les recréer.

Les journaux sont écrits dans `server/data/pushbridge.log` et `server/data/pushbridge.err.log` ; le démarrage précédent est conservé dans `pushbridge.prev.log` et `pushbridge.prev.err.log`. Le PID courant est dans `server/data/pushbridge.pid`, et un échec de lancement caché est noté dans `server/data/pushbridge-start-error.log`. Pour désactiver le démarrage automatique, supprimez le raccourci `PushBridge` du dossier Démarrage (`Win+R`, puis `shell:startup`).

### Accès hors du réseau local

N’exposez pas directement le serveur HTTP sur Internet. Placez-le derrière un reverse proxy HTTPS (Caddy, Nginx, etc.) qui relaie aussi les WebSockets. Exemple Caddy :

```caddyfile
push.exemple.fr {
    reverse_proxy 127.0.0.1:8787
}
```

Saisissez ensuite `https://push.exemple.fr` comme adresse de serveur dans Android et dans l’extension. L’application Android n’accepte le HTTP en clair que pour `localhost`, les adresses privées (10.x, 172.16–31.x, 192.168.x, 100.64–127.x, lien-local) et les noms d’hôte locaux (`.local`, `.lan`, sans point) ; pour tout autre hôte, elle exige HTTPS. Les extensions (Firefox, Chrome, Edge), elles, acceptent HTTP et HTTPS : n’utilisez HTTP que sur votre réseau local.

### Accès HTTPS à distance avec Tailscale

Pour accéder à PushBridge hors de votre réseau local sans ouvrir de port sur la box, utilisez [Tailscale](https://tailscale.com/) :

1. Installez Tailscale sur le PC (Windows : `winget install --id Tailscale.Tailscale -e`, ou depuis [tailscale.com/download](https://tailscale.com/download)) et connectez-vous avec un compte Tailscale.
2. Sur le téléphone, installez l’application Tailscale (Play Store), connectez-vous avec le même compte, puis activez Tailscale et gardez-le actif.
3. Sur le PC, dans un terminal, lancez `tailscale serve --bg http://127.0.0.1:8787`. La première fois, Tailscale affiche un lien pour activer Tailscale Serve (HTTPS) : ouvrez-le, connectez-vous et approuvez. Tailscale délivre un certificat HTTPS reconnu et une adresse fixe de la forme `https://NOM-DU-PC.tailXXXX.ts.net` (visible avec `tailscale serve status`). Avec `--bg`, le partage reste actif après un redémarrage du PC.
4. Saisissez cette adresse comme adresse de serveur dans l’application Android et dans l’extension. Le PC doit rester allumé avec Tailscale actif, et Tailscale doit rester actif sur le téléphone. Pour arrêter le partage : `tailscale serve reset`.

Le serveur PushBridge continue d’écouter sur le port `8787` du PC ; Tailscale relaie les connexions du téléphone vers `127.0.0.1:8787`. L’adresse `ts.net` utilise un certificat public reconnu : le build release de l’application Android l’accepte sans réglage supplémentaire.

## 2. Installer l’application Android

Les paquets prêts à installer se trouvent dans l’onglet **Releases** du dépôt GitHub (APK release et archives des extensions). En local, deux builds distincts de l’APK sont produits dans `dist/` :

- **`dist/PushBridge-1.4.0-release.apk`** : build **release** signé avec la clé de release locale, prévu pour la distribution. Il n’est pas débogable et ne fait confiance qu’aux autorités système (pas aux CA installées par l’utilisateur).
- **`dist/PushBridge-1.4.0-debug.apk`** : build **debug** pour les tests locaux. Il est débogable et accepte les CA système et les CA utilisateur, ce qui permet de tester un reverse proxy HTTPS avec un certificat local ou auto-signé.

La version 1.1.0 ajoute la réponse directe aux notifications depuis l’extension sur le PC (Firefox, Chrome ou Edge) : installez-la sur le téléphone (par-dessus la 1.0.0, même clé de signature) pour pouvoir répondre aux notifications des applications comme WhatsApp ou Messenger. Sans cette mise à jour, la réponse directe fonctionne seulement pour les SMS.

La version 1.2.0 affiche les appareils Chrome / Edge avec le type « Chrome / Edge » et une icône ordinateur.

La version 1.3.0 ajoute le changement de mot de passe dans l’application (**Réglages → Changer le mot de passe** ; l’ancien mot de passe est demandé). Après un changement de mot de passe, les autres appareils sont déconnectés (leur session et leur connexion temps réel) ; seul l’appareil qui a fait le changement reste connecté.

La version 1.4.0 ajoute un bouton afficher/masquer à chaque champ du formulaire « Changer le mot de passe » (mot de passe actuel, nouveau mot de passe, confirmation). Elle contient aussi le changement de mot de passe et la déconnexion des autres appareils de la 1.3.0.

Les deux APK utilisent le même identifiant `com.pushbridge.app` mais des clés de signature différentes : désinstallez l’ancienne version (`adb uninstall com.pushbridge.app`) avant de passer de l’un à l’autre.

1. Copiez l’APK choisi sur le téléphone (câble USB, Bluetooth, cloud personnel) ou installez-le avec `adb install dist/PushBridge-1.4.0-release.apk` (ou `dist/PushBridge-1.4.0-debug.apk` pour les tests locaux).
2. Autorisez l’installation depuis une source inconnue si Android le demande.
3. Ouvrez **PushBridge**, saisissez l’adresse du serveur (`http://IP-DU-PC:8787` ou votre URL HTTPS), puis créez un compte ou connectez-vous avec le compte déjà utilisé dans l’extension.
4. Dans l’onglet **Réglages** de l’application :
   - autorisez les **notifications** (obligatoire pour le service de synchronisation au premier plan) ;
   - activez l’**accès aux notifications** pour relayer les notifications des autres applications vers le PC ; si Android coupe cet accès (par exemple après une mise à jour de l’application), PushBridge l’indique dans l’application (bandeau d’alerte et ligne **Accès aux notifications**) et dans la notification permanente, avec un bouton **Réactiver l’accès** (et **Ouvrir les réglages** en secours) ;
   - dans **Applications relayées**, choisissez de relayer toutes les applications ou seulement celles que vous cochez (recherche par nom) ; décocher une application retire aussi ses notifications déjà relayées sur le PC (la notification d’origine reste sur le téléphone) ;
   - autorisez les **SMS** pour recevoir et envoyer des SMS depuis le PC ;
   - changez votre mot de passe si besoin dans **Changer le mot de passe** : l’ancien mot de passe est demandé et le nouveau doit contenir au moins 8 caractères. Les autres appareils sont alors déconnectés (session et connexion temps réel) et doivent se reconnecter avec le nouveau mot de passe ; l’appareil qui a fait le changement reste connecté.
5. Pour un fonctionnement fiable en arrière-plan, désactivez l’optimisation de la batterie pour PushBridge dans les réglages Android (selon le constructeur : Batterie → Applications → PushBridge → Sans restriction).

Un service au premier plan (notification permanente « PushBridge est actif ») maintient la connexion WebSocket. Le téléphone et le PC doivent être connectés au même compte pour se voir.

### Recompiler l’APK

Prérequis : JDK 17 et Android SDK 35 (`platforms;android-35`, `build-tools;35.0.0`).

```bash
cd android
export JAVA_HOME=/chemin/vers/jdk-17
export ANDROID_HOME=/chemin/vers/android-sdk
./gradlew assembleDebug      # tests locaux (CA utilisateur acceptées)
./gradlew assembleRelease    # distribution (CA système uniquement)
```

Les APK sont produits dans :

- `android/app/build/outputs/apk/debug/app-debug.apk` pour le build debug ;
- `android/app/build/outputs/apk/release/app-release.apk` pour le build release signé avec `android/keystore.properties` (ou `app-release-unsigned.apk` si ce fichier est absent).

Le build release lit la configuration de signature dans `android/keystore.properties` (fichier local non versionné) et le keystore `android/pushbridge-release.jks` (également non versionné). Une clé de release locale a été générée pour ce projet : conservez ces deux fichiers en sécurité pour pouvoir publier des mises à jour. Pour utiliser votre propre clé, remplacez le keystore et les valeurs dans `android/keystore.properties`. Sans ce fichier, `assembleRelease` produit un APK non signé, à signer avant installation.

Les autorités de certification sont séparées par type de build :

- `android/app/src/release/res/xml/network_security_config.xml` : autorités système uniquement, sans confiance aux CA utilisateur ;
- `android/app/src/debug/res/xml/network_security_config.xml` : autorités système et CA utilisateur, réservé aux tests locaux.

Comme le build debug accepte les CA utilisateur, n’installez que des certificats de confiance pour vos tests : une CA utilisateur peut intercepter le trafic de l’application. En production, utilisez un certificat reconnu (Let’s Encrypt, etc.) ; un certificat local auto-signé ne sera accepté que par le build debug. Le HTTP local reste autorisé dans les deux builds, mais l’application exige HTTPS hors réseau local.

## 3. Installer les extensions (PC)

Les extensions Firefox, Chrome et Edge utilisent le même compte et la même adresse de serveur que l’application Android. Les paquets prêts à installer sont joints à chaque version publiée dans l’onglet **Releases** du dépôt GitHub. La version 1.3.0 des extensions ajoute le changement de mot de passe dans **Réglages** (ancien mot de passe demandé), avec un bouton afficher/masquer pour chaque champ. Comme dans l’application, les autres appareils sont déconnectés après le changement ; seul celui qui l’a fait reste connecté.

### Firefox

L’extension n’est pas signée par Mozilla. Elle s’installe dans Firefox (PC) comme module temporaire :

1. Ouvrez `about:debugging#/runtime/this-firefox` dans Firefox.
2. Cliquez sur **Charger un module temporaire…**.
3. Téléchargez **`pushbridge-1.3.0.zip`** depuis l’onglet **Releases** du dépôt GitHub (ou créez-le avec `npm run build:extension` : il apparaît dans `dist/`), puis choisissez ce fichier (ou `extension/manifest.json`).
4. Épinglez l’icône PushBridge dans la barre d’outils.

> Un module temporaire est retiré à la fermeture de Firefox : rechargez-le après chaque redémarrage. Pour une installation permanente, l’extension doit être signée (via Mozilla Add-ons, en version non listée) ou chargée dans Firefox Developer Edition / Nightly avec `xpinstall.signatures.required` désactivé.

### Chrome / Edge

L’extension Chrome / Edge n’est pas publiée sur le Chrome Web Store : elle s’installe en mode développeur. Le même dossier fonctionne dans Chrome et dans Edge (navigateurs Chromium, version 116 ou plus récente).

1. Téléchargez **`pushbridge-chrome-1.3.0.zip`** depuis l’onglet **Releases** du dépôt GitHub et extrayez-le dans un dossier (par exemple `pushbridge-chrome`). Vous pouvez aussi le générer avec `npm run build:extension:chrome` : le dossier prêt à charger est `dist/pushbridge-chrome/` et l’archive `dist/pushbridge-chrome-1.3.0.zip`.
2. Ouvrez `chrome://extensions` dans Chrome (ou `edge://extensions` dans Edge).
3. Activez le **mode développeur** (en haut à droite dans Chrome, en bas à gauche dans Edge).
4. Cliquez sur **Charger l’extension non empaquetée** (Chrome ; le libellé peut être « Charger le contenu décompressé » selon la version) ou **Charger décompressé** (Edge), puis choisissez le dossier extrait (celui qui contient `manifest.json`, pas l’archive).
5. Épinglez l’icône PushBridge dans la barre d’outils.

L’extension reste installée après le redémarrage du navigateur. Pour appliquer une mise à jour du dossier, cliquez sur l’icône de rechargement de la carte PushBridge dans la page des extensions. Chrome et Edge peuvent mettre le service worker en veille quand le navigateur est peu actif : la connexion se rétablit automatiquement et les envois manqués sont récupérés à la reconnexion.

Au premier lancement (dans l’un ou l’autre navigateur), indiquez la même adresse de serveur et les mêmes identifiants que sur Android. Raccourci clavier : `Alt+Shift+P` pour ouvrir le popup. Le bouton « Ouvrir dans un onglet » affiche la même interface en grand format.

### Fonctions de l’extension

- **Flux** : note ou lien (saisie libre), pièce jointe (bouton trombone), collage du presse-papiers, envoi vers tous les appareils ou vers un appareil précis.
- **SMS** : conversations, fil de discussion, nouveau message ; le SMS est envoyé par le téléphone Android sélectionné avec sa carte SIM. Les statuts « En attente du téléphone », « Envoyé » et « Échec » se mettent à jour en temps réel.
- **Appareils** : adresse du serveur (copiable), présence, renommage et retrait des autres appareils.
- **Réglages** : fenêtre d’alerte (avec un test), nom de l’appareil, changement du mot de passe (ancien mot de passe demandé), déconnexion.
- **Menu contextuel** (clic droit) : envoyer la sélection, un lien ou la page courante.
- **Alerte dans la page** : chaque envoi entrant affiche une fenêtre d’alerte (petite alerte discrète en haut à droite de la page web active), colorée selon l’application d’origine. Elle affiche le contenu, avec les boutons « Ouvrir dans PushBridge », « Ouvrir le lien », « Copier » et « Fermer » ; elle ne prend jamais le premier plan et reste visible devant la page. Elle disparaît automatiquement après 3 secondes. Si une nouvelle notification arrive pendant ce délai, l’alerte se met à jour et le délai de 3 secondes repart. Elle s’affiche sur les pages web (http et https), pas sur les pages internes du navigateur comme `about:addons` ou `chrome://extensions`, ni sur un nouvel onglet. Elle se règle dans **Réglages** (fenêtre d’alerte). L’extension n’utilise pas les notifications de bureau de Windows. Fermer un envoi dans l’extension ou sur le PC annule aussi la notification miroir sur Android.
- **Répondre à une notification** : dans l’onglet **Flux**, une notification dont l’application accepte une réponse (WhatsApp, Messenger, Signal…) affiche un champ de réponse sous la notification, avec le bouton « Envoyer ». Ce champ reste disponible sans limite de temps, contrairement à l’alerte de la page qui disparaît après 3 secondes (l’alerte reste ouverte tant que la souris la survole ou qu’un de ses boutons a le focus). La réponse part par le téléphone Android : SMS avec sa carte SIM depuis l’onglet **SMS**, ou réponse directe à la notification d’origine (le téléphone doit être en ligne, avoir l’application PushBridge 1.1.0 ou plus récente et la notification d’origine encore affichée). Pendant l’envoi, la notification indique « En attente du téléphone… », puis « Réponse transmise au téléphone. » ; en cas d’échec, elle affiche « Échec : … » et le champ reste disponible avec le texte déjà tapé pour réessayer. Si le téléphone ne répond pas dans les 15 secondes, elle affiche « Le téléphone n’a pas répondu. » avec deux boutons : « Réessayer » (renvoie le même texte) et « Abandonner » (le champ revient avec le texte déjà tapé pour le modifier ou renvoyer plus tard). La réponse annulée passe en échec côté serveur et le téléphone ne l’envoie plus s’il se reconnecte. Si le téléphone est hors ligne, un message le signale à la place du champ. Les réponses n’apparaissent pas comme cartes dans le flux de l’extension, ni dans celui de l’application Android : leur statut s’affiche seulement sous la notification d’origine, dans l’extension. Après la réponse, la mise à jour de la notification d’origine par l’application (qui affiche alors le message envoyé) n’est pas renvoyée au PC.

### Reconstruire les archives

```bash
npm run lint:extension
npm run build:extension
npm run build:extension:chrome
```

Les archives sont recréées dans `dist/pushbridge-1.3.0.zip` (Firefox) et `dist/pushbridge-chrome-1.3.0.zip` (Chrome / Edge) ; le dossier `dist/pushbridge-chrome/` contient la version Chrome / Edge non empaquetée.

## Limites connues

- **Pas de chiffrement de bout en bout** : les données sont chiffrées en transit uniquement si vous utilisez HTTPS. Le serveur (et son administrateur) peut lire les envois.
- **Extension non signée** : dans Firefox standard, le chargement est temporaire (ou signature auprès de Mozilla pour une installation permanente) ; dans Chrome et Edge, l’installation se fait en mode développeur (ou via une publication sur le Chrome Web Store ou les modules complémentaires Edge).
- **Signature release** : l’APK release est signé avec la clé locale `android/pushbridge-release.jks` (mot de passe dans `android/keystore.properties`, fichiers non versionnés). Sauvegardez-les pour les mises à jour ; pour une publication publique, utilisez votre propre clé de release conservée en lieu sûr.
- **PC éteint ou navigateur fermé** : aucune notification n’est affichée. Les envois restent sur le serveur et sont récupérés à la reconnexion. Le WebSocket suppose le navigateur ouvert. Sous Chrome et Edge, le service worker peut être mis en veille par le navigateur ; l’extension se reconnecte automatiquement (au plus tard à l’alarme de surveillance, une fois par minute) et les alertes en direct ne s’affichent que tant que la connexion temps réel est active.
- **SMS** : dépendent d’un téléphone Android allumé, connecté et autorisé pour les SMS, avec une carte SIM active et du réseau opérateur. Les SMS surtaxés et les services avancés (MMS, RCS) ne sont pas gérés.
- **Réponses aux notifications** : la réponse directe à une notification (hors SMS) demande l’application Android 1.1.0 ou plus récente, un téléphone en ligne et la notification d’origine encore présente sur le téléphone. Seules les applications qui proposent une action « Répondre » dans leur notification sont prises en charge ; les réponses envoyées plus de 90 secondes après la reconnexion du téléphone sont signalées en échec. Le texte de la réponse est choisi librement (pas de réponses suggérées par l’application).
- **Notifications miroir** : dépendent de l’accès aux notifications accordé à PushBridge et des restrictions d’économie de batterie propres à chaque constructeur. Certaines applications peuvent masquer le contenu de leurs notifications. Après une mise à jour de l’application, Android peut laisser l’accès autorisé sans relier le service : l’application et la notification permanente affichent alors un avertissement et proposent **Réactiver l’accès** (ou **Ouvrir les réglages** en secours). Le choix des applications relayées se fait dans l’application Android (**Réglages → Applications relayées**) ; par défaut, toutes les applications sont relayées. Décocher une application retire ses notifications déjà relayées du PC (elles disparaissent aussi du flux de l’application Android) sans fermer la notification d’origine sur le téléphone.
- **Fichiers** : 50 Mo par défaut (`MAX_FILE_MB` pour modifier), stockés sur le disque du serveur.
- **Historique** : l’extension et l’application affichent les 100 derniers envois ; les plus anciens restent sur le serveur (l’API accepte `before` et `limit`). Les SMS sortants encore en attente sont repris indépendamment de cette limite.
- **Un seul serveur personnel** : pas de comptes multi-utilisateurs avec rôles, pas de web UI autonome, pas d’application iOS.
- **Sécurité** : utilisez un mot de passe long et unique, gardez le serveur à jour et ne l’exposez qu’en HTTPS. Les jetons de session sont stockés dans les préférences privées de l’application Android et dans le stockage local de l’extension (`browser.storage.local` sous Firefox, `chrome.storage.local` sous Chrome et Edge).

## Vérifications

```bash
npm test                        # 9 tests d’intégration du serveur (API, WebSocket, fichiers, SMS, réponses, appareils, mot de passe, déconnexion des autres appareils)
npm run lint:extension          # validation web-ext (0 erreur)
npm run build:extension         # archive Firefox
npm run build:extension:chrome  # dossier + archive Chrome / Edge
cd android && ./gradlew lintDebug lintRelease assembleDebug assembleRelease
```

Le lint de l’extension signale uniquement des avertissements `UNSAFE_VAR_ASSIGNMENT` liés aux gabarits `innerHTML` (contenu utilisateur échappé via `esc()`), et un avertissement informatif `MISSING_DATA_COLLECTION_PERMISSIONS` destiné à la publication sur addons.mozilla.org.

## Licence

PushBridge est distribué sous licence MIT. Voir le fichier [LICENSE](LICENSE).
