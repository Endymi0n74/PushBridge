/* global browser, chrome */
'use strict';

// env.js (chargé avant ce script) fournit l’espace de noms et le type de
// navigateur : `browser` sous Firefox, `chrome` sous Chrome / Edge.
const env = globalThis.PushBridgeEnv || null;
const ext = env?.ext || null;
const IS_FIREFOX_EXT = Boolean(env?.isFirefox);
// Firefox : le fond (page persistante) télécharge les fichiers. Chrome / Edge :
// le service worker n’a pas URL.createObjectURL, le téléchargement se fait ici.
const IS_CHROMIUM = Boolean(env?.isChromium);
const root = document.getElementById('root');
const toastEl = document.getElementById('toast');
const appEl = document.getElementById('app');

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const params = new URLSearchParams(location.search);
const IS_TAB_MODE = params.has('tab');

const ICON_PATHS = {
  send: '<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/>',
  refresh:
    '<path d="M21 12a9 9 0 0 0-15.5-6.3L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.3L21 16"/><path d="M16 16v5h5"/>',
  external:
    '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  paperclip:
    '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  clipboard:
    '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h4"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  smartphone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  'file-text':
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  image:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  video:
    '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  archive:
    '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  'log-out':
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':
    '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  bell:
    '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  server:
    '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  'wifi-off':
    '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  inbox:
    '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
};

function icon(name, size = 18, className = '') {
  const cls = className ? ` class="${className}"` : '';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.circle}</svg>`;
}

function logoMark(extra = '') {
  return `<span class="logo ${extra}" aria-hidden="true">${icon('send', extra === 'large' ? 22 : 18)}</span>`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const esc = escapeHtml;

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} o`;
  if (value < 1024 * 1024) return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value / 1024)} Ko`;
  if (value < 1024 * 1024 * 1024) {
    return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value / (1024 * 1024))} Mo`;
  }
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value / (1024 * 1024 * 1024))} Go`;
}

function toDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function dayKey(iso) {
  const date = toDate(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(iso) {
  const date = toDate(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return 'Hier';
  const options = { weekday: 'long', day: 'numeric', month: 'long' };
  if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
  const label = new Intl.DateTimeFormat('fr-FR', options).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatTime(iso) {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(toDate(iso));
}

function formatShortDate(iso) {
  const date = toDate(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return formatTime(iso);
  if (diffDays === 1) return 'Hier';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() !== now.getFullYear() ? { year: '2-digit' } : {}),
  }).format(date);
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url || '';
  }
}

function displayUrl(url) {
  return String(url || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function kindLabel(kind) {
  if (kind === 'android') return 'Android';
  if (kind === 'firefox') return 'Firefox';
  if (kind === 'chrome') return 'Chrome / Edge';
  return 'Web';
}

function browserLabel() {
  if (env?.browserFamily) return env.browserFamily();
  return IS_FIREFOX_EXT ? 'Firefox' : 'Chrome';
}

function pushKindLabel(push) {
  const labels = {
    note: 'Note',
    link: 'Lien',
    clipboard: 'Presse-papiers',
    file: 'Fichier',
    notification: push.meta?.appName ? `Notification · ${push.meta.appName}` : 'Notification',
    sms: 'SMS',
  };
  return labels[push.type] || 'Envoi';
}

function pushIconName(push) {
  const map = {
    note: 'edit',
    link: 'link',
    clipboard: 'clipboard',
    file: 'file',
    notification: 'bell',
    sms: 'message',
  };
  return map[push.type] || 'inbox';
}

function appAccentFor(push) {
  try {
    return globalThis.PushBridgeColors ? globalThis.PushBridgeColors.accentForPush(push) : null;
  } catch {
    return null;
  }
}

function fileIconName(mime, name = '') {
  const type = String(mime || '').toLowerCase();
  const lower = String(name || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'music';
  if (type.startsWith('video/')) return 'video';
  if (type === 'application/pdf' || type.startsWith('text/') || /\.(pdf|txt|md|csv|docx?|xlsx?|pptx?)$/.test(lower)) {
    return 'file-text';
  }
  if (/zip|rar|7z|tar|gzip|compressed/.test(type) || /\.(zip|rar|7z|tar|gz)$/.test(lower)) return 'archive';
  return 'file';
}

function isPreviewableImage(mime) {
  return ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'].includes(
    String(mime || '').toLowerCase(),
  );
}

function avatarClass(text) {
  let hash = 0;
  for (const char of String(text || '')) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return `avatar-c${(hash % 5) + 1}`;
}

function initials(address) {
  const value = String(address || '').trim();
  if (!value) return '?';
  if (/^\+?[\d\s().-]+$/.test(value)) {
    const digits = value.replace(/\D/g, '');
    return digits.slice(-2) || '#';
  }
  const words = value.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function firstInitial(email) {
  return String(email || '?').trim().charAt(0).toUpperCase() || '?';
}

function connectionLabel(status) {
  if (status === 'connected') return 'Connecté';
  if (status === 'connecting') return 'Connexion…';
  if (status === 'offline') return 'Hors ligne';
  return 'Déconnecté';
}

function isEmptyPreview() {
  return `<svg class="empty-illustration" width="156" height="98" viewBox="0 0 156 98" fill="none" aria-hidden="true">
    <rect x="10" y="14" width="136" height="70" rx="18" fill="url(#pbEmptyGrad)" opacity=".12"/>
    <rect x="31" y="10" width="34" height="64" rx="9" fill="#fff" stroke="#CBD2E8" stroke-width="2"/>
    <rect x="37" y="21" width="22" height="4" rx="2" fill="#DDE2F2"/>
    <rect x="37" y="30" width="16" height="4" rx="2" fill="#E8EBF6"/>
    <circle cx="48" cy="63" r="2.5" fill="#CBD2E8"/>
    <rect x="88" y="18" width="46" height="50" rx="10" fill="#fff" stroke="#CBD2E8" stroke-width="2"/>
    <rect x="96" y="29" width="22" height="4" rx="2" fill="#C7D2FE"/>
    <rect x="96" y="37" width="30" height="4" rx="2" fill="#E2E7F5"/>
    <rect x="96" y="45" width="18" height="4" rx="2" fill="#E2E7F5"/>
    <path d="M68 41c9-8 16-8 22 0" stroke="#6366F1" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="3 6"/>
    <circle cx="68" cy="41" r="4" fill="#6366F1"/>
    <circle cx="90" cy="41" r="4" fill="#22D3EE"/>
    <path d="m113 57 10-5-2.2 9-2.9-2.8L113 57Z" fill="#6366F1"/>
    <circle cx="126" cy="12" r="3" fill="#22D3EE" opacity=".7"/>
    <circle cx="23" cy="78" r="2.5" fill="#8B5CF6" opacity=".5"/>
    <defs>
      <linearGradient id="pbEmptyGrad" x1="10" y1="14" x2="146" y2="84" gradientUnits="userSpaceOnUse">
        <stop stop-color="#6366F1"/><stop offset="1" stop-color="#22D3EE"/>
      </linearGradient>
    </defs>
  </svg>`;
}

function spinnerMarkup(dark = false, small = true) {
  return `<span class="spinner${dark ? ' dark' : ''}${small ? ' small' : ''}" aria-hidden="true"></span>`;
}

// -----------------------------------------------------------------------------
// État local
// -----------------------------------------------------------------------------
let appState = null;
let toastTimer = null;
let refreshBusy = false;
let port = null;
let renderGeneration = 0;
let objectUrls = [];
let pendingFocusId = null;
let initialDeepLinkApplied = false;
let focusScrollDone = false;

const ui = {
  loading: true,
  fatalError: null,
  tab: params.get('view') === 'sms' ? 'sms' : 'flux',
  focusPushId: params.get('focus') || null,
  auth: {
    mode: 'login',
    serverUrl: 'http://localhost:8787',
    email: '',
    password: '',
    showPassword: false,
    busy: false,
    error: null,
  },
  composer: {
    text: '',
    target: '',
    file: null,
    sending: false,
    progress: 0,
  },
  sms: {
    mode: 'list',
    address: null,
    draft: '',
    addressDraft: '',
    target: '',
    sending: false,
  },
  replies: {},
  devices: {
    renamingId: null,
    draft: '',
  },
  settingsOpen: false,
  deviceNameDraft: '',
  passwordForm: defaultPasswordForm(),
  confirm: null,
};

function applyState(next) {
  if (!next || typeof next !== 'object') return;
  appState = next;
  if (!next.config.hasToken) {
    if (next.config.serverUrl) ui.auth.serverUrl = next.config.serverUrl;
  }
  if (next.settings && typeof next.settings.popup !== 'boolean') {
    next.settings.popup = true;
  }
}

function showToast(message, kind = 'info') {
  toastEl.textContent = message;
  toastEl.className = `toast show${kind === 'error' ? ' toast-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = 'toast';
  }, 3000);
}

async function request(message) {
  const response = await ext.runtime.sendMessage(message);
  if (!response) throw new Error('Aucune réponse du module PushBridge.');
  if (!response.ok) throw new Error(response.error || 'Une erreur est survenue.');
  if (response.state) applyState(response.state);
  return response;
}

async function saveServerUrl(serverUrl = ui.auth.serverUrl) {
  const value = String(serverUrl ?? '').trim();
  if (!value) return;
  try {
    await ext.runtime.sendMessage({ type: 'saveServerUrl', serverUrl: value });
  } catch {
    // L'adresse sera enregistrée lors de la prochaine modification ou connexion.
  }
}

function currentAndroidDevices() {
  return (appState?.devices || []).filter((device) => device.kind === 'android');
}

// Réponse directe possible depuis le flux : une notification miroir dont
// l’application d’origine accepte une réponse et dont le téléphone est en ligne.
function replyTargetForPush(push) {
  if (!push || push.id === 'demo') return null;
  if (push.type !== 'notification' || push.meta?.canReply !== true) return null;
  const source = push.sourceDevice || {};
  if (source.kind !== 'android' || !source.id) return null;
  const device = (appState?.devices || []).find((item) => item.id === source.id);
  if (device && device.online === false) return null;
  const appName = String(push.meta?.appName || '').trim();
  return {
    kind: 'notification',
    targetDeviceId: source.id,
    appName,
    label: appName ? `Répondre à ${appName}…` : 'Répondre…',
  };
}

// Vrai si la notification vient d’un téléphone Android qui n’est plus en ligne.
function isAndroidSourceOffline(push) {
  const source = push.sourceDevice || {};
  if (source.kind !== 'android' || !source.id) return false;
  const device = (appState?.devices || []).find((item) => item.id === source.id);
  return Boolean(device && device.online === false);
}

function renderReplyOffline() {
  return `<p class="reply-feedback offline" role="status">${icon('clock', 12)}<span>Téléphone hors ligne : la réponse sera possible dès sa reconnexion.</span></p>`;
}

// Délai d’attente d’une réponse avant de proposer « Réessayer » ou « Abandonner ».
const REPLY_PENDING_TIMEOUT_MS = 15000;
const REPLY_CANCEL_REASON = 'Réponse annulée depuis le PC.';
const replyTimeoutTimers = new Map();

function latestReplyFor(pushId) {
  const replies = (appState?.pushes || []).filter(
    (item) => item.type === 'reply' && item.meta?.replyTo === pushId,
  );
  replies.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return replies[0] || null;
}

function ensureReply(pushId) {
  if (!ui.replies[pushId]) {
    ui.replies[pushId] = {
      text: '',
      sending: false,
      error: null,
      notice: null,
      dismissedReplyId: null,
    };
  }
  return ui.replies[pushId];
}

// Redessine seulement le champ de réponse quand le délai d’attente expire, pour
// ne pas déplacer le curseur dans un autre champ en cours de saisie.
function refreshReplyBox(pushId) {
  if (!appState) return;
  const box = [...document.querySelectorAll('.reply-box')].find(
    (node) => node.dataset.replyFor === pushId,
  );
  if (!box) return;
  const push = (appState.pushes || []).find((item) => item.id === pushId);
  const target = push ? replyTargetForPush(push) : null;
  if (!target) return;
  const holder = document.createElement('div');
  holder.innerHTML = renderReplyBox(push, target);
  const next = holder.firstElementChild;
  if (next) box.replaceWith(next);
}

function scheduleReplyTimeout(pushId, reply) {
  const created = Date.parse(reply.createdAt);
  if (!Number.isFinite(created)) return;
  const key = `${pushId}:${reply.id}`;
  if (replyTimeoutTimers.has(key)) return;
  const remaining = created + REPLY_PENDING_TIMEOUT_MS - Date.now();
  if (remaining <= 0) return;
  const timer = setTimeout(() => {
    replyTimeoutTimers.delete(key);
    refreshReplyBox(pushId);
  }, remaining + 100);
  replyTimeoutTimers.set(key, timer);
}

function buildConversations(pushes) {
  const map = new Map();
  for (const push of pushes) {
    const address = String(push.meta?.address || 'Numéro inconnu').trim() || 'Numéro inconnu';
    let conversation = map.get(address);
    if (!conversation) {
      conversation = { address, messages: [] };
      map.set(address, conversation);
    }
    conversation.messages.push(push);
  }
  const list = [...map.values()];
  for (const conversation of list) {
    conversation.messages.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    conversation.last = conversation.messages[conversation.messages.length - 1];
  }
  list.sort((a, b) => Date.parse(b.last.createdAt) - Date.parse(a.last.createdAt));
  return list;
}

function preferredAndroidId(androidDevices, address, conversations) {
  const conversation = conversations?.find((item) => item.address === address);
  if (conversation) {
    const lastIncoming = [...conversation.messages]
      .reverse()
      .find((message) => message.meta?.direction === 'in' && message.sourceDevice?.id);
    if (lastIncoming && androidDevices.some((device) => device.id === lastIncoming.sourceDevice.id)) {
      return lastIncoming.sourceDevice.id;
    }
  }
  if (ui.sms.target && androidDevices.some((device) => device.id === ui.sms.target)) {
    return ui.sms.target;
  }
  return androidDevices[0]?.id || '';
}

function revokeObjectUrls() {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls = [];
}

// -----------------------------------------------------------------------------
// Rendu : chargement, authentification
// -----------------------------------------------------------------------------
function renderLoading() {
  return `<div class="loading-screen">${logoMark('large')}${spinnerMarkup(true, false)}<p>Ouverture de PushBridge…</p></div>`;
}

function renderFatal() {
  return `<div class="fatal-screen">
    ${logoMark('large')}
    <strong>PushBridge n’a pas pu démarrer</strong>
    <p>${esc(ui.fatalError || 'Erreur inconnue.')}</p>
    <button type="button" class="primary-btn" data-action="reload">Réessayer</button>
  </div>`;
}

function renderLogin() {
  const auth = ui.auth;
  const isRegister = auth.mode === 'register';
  return `<div class="auth-screen">
    <section class="auth-hero">
      <div class="hero-top">
        ${logoMark('large')}
        <span class="hero-pill">Auto-hébergé</span>
      </div>
      <h1>Votre téléphone et votre PC, enfin reliés.</h1>
      <p>Notifications, SMS, liens, notes et fichiers en temps réel. Vos données restent sur votre propre serveur.</p>
      <div class="hero-features">
        <span class="hero-chip">${icon('bell', 12)} Notifications</span>
        <span class="hero-chip">${icon('message', 12)} SMS</span>
        <span class="hero-chip">${icon('paperclip', 12)} Fichiers</span>
        <span class="hero-chip">${icon('clipboard', 12)} Presse-papiers</span>
      </div>
    </section>
    <section class="auth-card" aria-label="Connexion à PushBridge">
      <div class="auth-mode-tabs" role="tablist" aria-label="Mode de connexion">
        <button type="button" role="tab" aria-selected="${!isRegister}" class="${!isRegister ? 'active' : ''}" data-action="auth-mode" data-mode="login">Connexion</button>
        <button type="button" role="tab" aria-selected="${isRegister}" class="${isRegister ? 'active' : ''}" data-action="auth-mode" data-mode="register">Créer un compte</button>
      </div>
      <form id="auth-form" novalidate>
        <label for="auth-server">Adresse du serveur</label>
        <input id="auth-server" name="server" type="url" inputmode="url" autocomplete="url" spellcheck="false" placeholder="http://192.168.1.20:8787" value="${esc(auth.serverUrl)}" ${auth.busy ? 'disabled' : ''} required />
        <p class="field-hint">L’adresse du relais PushBridge que vous hébergez, ou sa version HTTPS.</p>

        <label for="auth-email">Adresse e-mail</label>
        <input id="auth-email" name="email" type="email" inputmode="email" autocomplete="username" spellcheck="false" placeholder="vous@exemple.fr" value="${esc(auth.email)}" ${auth.busy ? 'disabled' : ''} required />

        <label for="auth-password">Mot de passe</label>
        <div class="password-wrap">
          <input id="auth-password" name="password" type="${auth.showPassword ? 'text' : 'password'}" autocomplete="${isRegister ? 'new-password' : 'current-password'}" placeholder="${isRegister ? '8 caractères minimum' : 'Votre mot de passe'}" value="${esc(auth.password)}" ${auth.busy ? 'disabled' : ''} required />
          <button type="button" class="icon-btn small" data-action="toggle-password" aria-label="${auth.showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}" title="${auth.showPassword ? 'Masquer' : 'Afficher'}">${icon(auth.showPassword ? 'eye-off' : 'eye', 16)}</button>
        </div>

        ${auth.error ? `<div class="form-error" role="alert">${icon('alert', 15)}<span>${esc(auth.error)}</span></div>` : ''}
        <button type="submit" class="primary-btn full auth-submit" ${auth.busy ? 'disabled' : ''}>
          ${auth.busy ? `${spinnerMarkup()}${isRegister ? 'Création…' : 'Connexion…'}` : `${icon('arrow-right', 16)}${isRegister ? 'Créer mon compte' : 'Se connecter'}`}
        </button>
      </form>
      <p class="auth-foot">${isRegister ? 'Un seul compte pour tous vos appareils.' : 'Première utilisation ? Créez un compte, puis connectez l’application Android avec les mêmes identifiants.'}</p>
    </section>
  </div>`;
}

// -----------------------------------------------------------------------------
// Rendu : en-tête, onglets, bannière
// -----------------------------------------------------------------------------
function renderHeader() {
  const status = appState.connection?.status || 'disconnected';
  return `<header class="topbar">
    <div class="brand">
      ${logoMark()}
      <div class="brand-text">
        <div class="brand-name">PushBridge</div>
        <div class="brand-connection ${esc(status)}"><span class="status-dot"></span><span>${connectionLabel(status)}</span></div>
      </div>
    </div>
    <div class="topbar-actions">
      <button type="button" class="icon-btn" data-action="refresh" title="Actualiser" aria-label="Actualiser">${icon('refresh', 17)}</button>
      <button type="button" class="icon-btn" data-action="open-tab" title="Ouvrir dans un onglet" aria-label="Ouvrir dans un onglet">${icon('external', 17)}</button>
      <button type="button" class="icon-btn" data-action="open-settings" title="Réglages" aria-label="Réglages">${icon('settings', 17)}</button>
    </div>
  </header>`;
}

function renderTabs() {
  const smsCount = (appState.pushes || []).filter((push) => push.type === 'sms').length;
  const deviceCount = (appState.devices || []).length;
  const unread = appState.unreadCount || 0;
  return `<nav class="tabs" role="tablist" aria-label="Sections">
    <button type="button" role="tab" aria-selected="${ui.tab === 'flux'}" class="tab ${ui.tab === 'flux' ? 'active' : ''}" data-action="set-tab" data-tab="flux">
      Flux${unread > 0 && ui.tab !== 'flux' ? `<span class="tab-count unread">${unread > 99 ? '99+' : unread}</span>` : ''}
    </button>
    <button type="button" role="tab" aria-selected="${ui.tab === 'sms'}" class="tab ${ui.tab === 'sms' ? 'active' : ''}" data-action="set-tab" data-tab="sms">
      SMS${smsCount > 0 ? `<span class="tab-count">${smsCount > 99 ? '99+' : smsCount}</span>` : ''}
    </button>
    <button type="button" role="tab" aria-selected="${ui.tab === 'devices'}" class="tab ${ui.tab === 'devices' ? 'active' : ''}" data-action="set-tab" data-tab="devices">
      Appareils${deviceCount > 0 ? `<span class="tab-count">${deviceCount}</span>` : ''}
    </button>
  </nav>`;
}

function renderBanner() {
  const connection = appState.connection || {};
  if (connection.status !== 'offline') return '';
  return `<div class="offline-banner" role="status">
    ${icon('wifi-off', 15)}
    <span>${esc(connection.error || 'Connexion interrompue. Reconnexion en cours…')}</span>
    <button type="button" data-action="refresh">Réessayer</button>
  </div>`;
}

// -----------------------------------------------------------------------------
// Rendu : composer et flux
// -----------------------------------------------------------------------------
function renderComposer() {
  const myDeviceId = appState.config.device?.id;
  const otherDevices = (appState.devices || []).filter((device) => device.id !== myDeviceId);
  if (ui.composer.target && !otherDevices.some((device) => device.id === ui.composer.target)) {
    ui.composer.target = '';
  }
  const options = [
    `<option value="" ${ui.composer.target === '' ? 'selected' : ''}>Tous mes appareils</option>`,
    ...otherDevices.map(
      (device) =>
        `<option value="${esc(device.id)}" ${ui.composer.target === device.id ? 'selected' : ''}>${esc(device.name)}${device.online ? '' : ' (hors ligne)'}</option>`,
    ),
  ].join('');

  const file = ui.composer.file;
  const sending = ui.composer.sending;
  const sendLabel = sending
    ? file
      ? `Envoi ${ui.composer.progress}%`
      : 'Envoi…'
    : 'Envoyer';

  return `<section class="composer-card" aria-label="Nouvel envoi">
    <textarea id="composer-text" class="composer-text" rows="2" maxlength="20000" placeholder="Écrire une note ou coller un lien…" ${sending ? 'readonly' : ''}>${esc(ui.composer.text)}</textarea>
    ${
      file
        ? `<div class="file-chip">
            ${icon('file', 15)}
            <span class="file-chip-name" title="${esc(file.name)}">${esc(file.name)}</span>
            <span class="file-chip-size">${formatBytes(file.size)}</span>
            <button type="button" class="icon-btn small" data-action="remove-file" aria-label="Retirer le fichier" title="Retirer" ${sending ? 'disabled' : ''}>${icon('x', 14)}</button>
          </div>`
        : ''
    }
    <div class="composer-bar">
      <div class="composer-tools">
        <button type="button" class="tool-btn" data-action="pick-file" title="Joindre un fichier (50 Mo max.)" aria-label="Joindre un fichier" ${sending ? 'disabled' : ''}>${icon('paperclip', 17)}</button>
        <button type="button" class="tool-btn" data-action="paste-clipboard" title="Coller le presse-papiers" aria-label="Coller le presse-papiers" ${sending ? 'disabled' : ''}>${icon('clipboard', 17)}</button>
      </div>
      <div class="select-wrap" title="Destinataire">
        <select id="composer-target" aria-label="Destinataire" ${sending ? 'disabled' : ''}>${options}</select>
        ${icon('chevron-down', 13)}
      </div>
      <button type="button" id="composer-send" class="primary-btn composer-send" data-action="send-composer" aria-label="Envoyer" ${sending ? 'disabled' : ''}>
        ${sending ? spinnerMarkup() : icon(file ? 'upload' : 'send', 15)}
        <span class="send-label">${sendLabel}</span>
      </button>
    </div>
    ${
      sending && file
        ? `<div class="upload-progress" id="upload-progress" aria-hidden="true"><span style="width:${ui.composer.progress}%"></span></div>`
        : ''
    }
    <input type="file" id="file-input" class="visually-hidden" tabindex="-1" aria-hidden="true" />
  </section>`;
}

function renderGhostButton(action, label, iconName, { id = '', url = '', extra = '' } = {}) {
  const attrs = [
    `data-action="${action}"`,
    id ? `data-id="${esc(id)}"` : '',
    url ? `data-url="${esc(url)}"` : '',
    extra,
  ]
    .filter(Boolean)
    .join(' ');
  return `<button type="button" class="ghost-btn small" ${attrs}>${icon(iconName, 14)}<span>${esc(label)}</span></button>`;
}

function renderPushBody(push) {
  if (push.type === 'link') {
    const title = push.title || hostnameOf(push.url);
    return `${title ? `<h3 class="push-title">${esc(title)}</h3>` : ''}
      ${push.body ? `<p class="push-text">${esc(push.body)}</p>` : ''}
      <button type="button" class="link-chip" data-action="open-link" data-url="${esc(push.url)}" title="${esc(push.url)}">
        ${icon('link', 15)}
        <span>${esc(displayUrl(push.url))}</span>
        ${icon('external', 14, 'link-open-icon')}
      </button>`;
  }

  if (push.type === 'clipboard') {
    return `<div class="clipboard-box">
      <p class="push-text">${esc(push.body)}</p>
      <button type="button" class="mini-btn" data-action="copy-text" data-id="${esc(push.id)}">${icon('copy', 13)}<span>Copier</span></button>
    </div>`;
  }

  if (push.type === 'file') {
    const file = push.file;
    if (!file) {
      return `<p class="push-text">Fichier indisponible.</p>`;
    }
    return `${
      isPreviewableImage(file.mime)
        ? `<div class="image-preview"><img data-file-id="${esc(file.id)}" alt="Aperçu de ${esc(file.name)}" /></div>`
        : ''
    }
    <div class="file-box">
      <div class="file-avatar">${icon(fileIconName(file.mime, file.name), 19)}</div>
      <div class="file-info">
        <div class="file-name" title="${esc(file.name)}">${esc(file.name)}</div>
        <div class="file-sub">${formatBytes(file.size)} · ${esc(String(file.mime || 'fichier').split(';')[0])}</div>
      </div>
      <button type="button" class="primary-mini" data-action="download-file" data-id="${esc(push.id)}">${icon('download', 14)}<span>Télécharger</span></button>
    </div>`;
  }

  if (push.type === 'notification') {
    const appName = push.meta?.appName || '';
    const accent = appAccentFor(push);
    const badgeStyle = accent
      ? ` style="background:${esc(accent.soft)};color:${esc(accent.ink)}"`
      : '';
    const target = replyTargetForPush(push);
    return `${appName ? `<span class="app-badge"${badgeStyle}>${icon('bell', 11)} ${esc(appName)}</span>` : ''}
      ${push.title ? `<h3 class="push-title">${esc(push.title)}</h3>` : ''}
      ${push.body ? `<p class="push-text">${esc(push.body)}</p>` : ''}
      ${target ? renderReplyBox(push, target) : push.meta?.canReply === true && isAndroidSourceOffline(push) ? renderReplyOffline() : ''}`;
  }

  return `${push.title ? `<h3 class="push-title">${esc(push.title)}</h3>` : ''}
    <p class="push-text">${esc(push.body)}</p>`;
}

// Champ de réponse sous une notification, dans la liste Flux : contrairement à
// l’alerte de la page, il reste affiché sans limite de temps.
function renderReplyBox(push, target) {
  const draft = ui.replies[push.id] || { text: '', sending: false, error: null };
  const latest = latestReplyFor(push.id);
  // Une réponse abandonnée (ou remplacée par une nouvelle tentative) n’occupe
  // plus la carte, sauf si le téléphone l’a finalement envoyée.
  const dismissed = Boolean(latest && draft.dismissedReplyId === latest.id);
  const reply = dismissed && latest.meta?.replyStatus !== 'sent' ? null : latest;
  const rawStatus = reply?.meta?.replyStatus || '';
  const pendingSince = rawStatus === 'pending' ? Date.parse(reply.createdAt) : NaN;
  const timedOut =
    Number.isFinite(pendingSince) && Date.now() - pendingSince >= REPLY_PENDING_TIMEOUT_MS;
  const status = timedOut ? 'timeout' : rawStatus;
  const label = target.label || 'Répondre…';
  let feedback = '';
  let showForm = true;
  if (draft.sending) {
    feedback = `<p class="reply-feedback pending" role="status">${icon('clock', 12)}<span>Envoi de la réponse…</span></p>`;
    showForm = false;
  } else if (status === 'sent') {
    feedback = `<p class="reply-feedback sent" role="status">${icon('check', 12)}<span>Réponse transmise au téléphone.</span></p>`;
    showForm = false;
  } else if (status === 'pending') {
    scheduleReplyTimeout(push.id, reply);
    feedback = `<p class="reply-feedback pending" role="status">${icon('clock', 12)}<span>En attente du téléphone…</span></p>`;
    showForm = false;
  } else if (status === 'timeout') {
    feedback = `<p class="reply-feedback error" role="status">${icon('alert', 12)}<span>Le téléphone n’a pas répondu.</span></p>
      <div class="reply-form reply-retry">
        <button type="button" class="reply-send" data-action="reply-retry" data-id="${esc(push.id)}" aria-label="Réessayer d’envoyer la réponse">${icon('send', 13)}<span>Réessayer</span></button>
        <button type="button" class="reply-abandon" data-action="reply-abandon" data-id="${esc(push.id)}" aria-label="Abandonner cette réponse">${icon('x', 13)}<span>Abandonner</span></button>
      </div>`;
    showForm = false;
  } else if (status === 'failed') {
    const reason = reply?.meta?.replyError || '';
    const text = reason ? `Échec : ${reason}` : 'Échec de l’envoi. Vous pouvez réessayer.';
    feedback = `<p class="reply-feedback error" role="status">${icon('alert', 12)}<span>${esc(text)}</span></p>`;
  } else if (draft.error) {
    feedback = `<p class="reply-feedback error" role="status">${icon('alert', 12)}<span>${esc(draft.error)}</span></p>`;
  } else if (draft.notice) {
    feedback = `<p class="reply-feedback offline" role="status">${icon('info', 12)}<span>${esc(draft.notice)}</span></p>`;
  }
  // Après un échec signalé par le téléphone, le texte déjà tapé est réaffiché
  // (ou repris de la réponse refusée si le brouillon a été perdu).
  const prefill = draft.text || (status === 'failed' ? reply?.body || '' : '');
  const inputId = `reply-input-${push.id}`;
  const form = showForm
    ? `<div class="reply-form">
        <input id="${esc(inputId)}" class="reply-input" type="text" maxlength="4000" autocomplete="off" enterkeyhint="send" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(prefill)}" data-reply-id="${esc(push.id)}" />
        <button type="button" class="reply-send" data-action="reply-send" data-id="${esc(push.id)}" aria-label="Envoyer la réponse">${icon('send', 13)}<span>Envoyer</span></button>
      </div>`
    : '';
  return `<div class="reply-box" data-reply-for="${esc(push.id)}">${form}${feedback}</div>`;
}

function renderPushActions(push) {
  const buttons = [];
  if (push.type === 'note') {
    buttons.push(renderGhostButton('copy-text', 'Copier', 'copy', { id: push.id }));
  } else if (push.type === 'link') {
    buttons.push(renderGhostButton('open-link', 'Ouvrir', 'external', { url: push.url }));
    buttons.push(renderGhostButton('copy-link', 'Copier le lien', 'copy', { id: push.id }));
  } else if (push.type === 'notification') {
    const text = [push.title, push.body].filter(Boolean).join('\n');
    if (text) buttons.push(renderGhostButton('copy-notification', 'Copier', 'copy', { id: push.id }));
  }
  return buttons.length ? `<div class="push-actions">${buttons.join('')}</div>` : '';
}

function renderPushCard(push) {
  const focused = ui.focusPushId && ui.focusPushId === push.id;
  const accent = appAccentFor(push);
  const accentStyle = accent
    ? ` style="background:${esc(accent.soft)};color:${esc(accent.ink)}"`
    : '';
  return `<article class="push-card${focused ? ' is-focus' : ''}" data-push-id="${esc(push.id)}">
    <div class="push-head">
      <div class="push-type-icon type-${esc(push.type)}"${accentStyle}>${icon(pushIconName(push), 17)}</div>
      <div class="push-meta">
        <span class="push-source">${esc(push.sourceDevice?.name || 'Appareil')}</span>
        <span aria-hidden="true">·</span>
        <span class="push-kind">${esc(pushKindLabel(push))}</span>
      </div>
      <time class="push-time" datetime="${esc(push.createdAt)}" title="${esc(new Date(push.createdAt).toLocaleString('fr-FR'))}">${formatTime(push.createdAt)}</time>
      <button type="button" class="icon-btn small push-delete" data-action="delete-push" data-id="${esc(push.id)}" title="Supprimer" aria-label="Supprimer cet envoi">${icon('trash', 15)}</button>
    </div>
    <div class="push-body">${renderPushBody(push)}</div>
    ${renderPushActions(push)}
  </article>`;
}

function renderFeed() {
  // Les SMS ont leur onglet. Les réponses envoyées depuis le PC restent sous
  // leur notification d’origine : elles n’apparaissent pas comme cartes.
  const pushes = (appState.pushes || []).filter(
    (push) => push.type !== 'sms' && push.type !== 'reply',
  );
  if (!pushes.length) {
    return `${renderComposer()}
      <div class="empty-state">
        ${isEmptyPreview()}
        <h3 class="empty-title">Aucun envoi pour l’instant</h3>
        <p class="empty-text">Envoyez une note, un lien, un fichier ou votre presse-papiers depuis votre téléphone ou depuis cet ordinateur.</p>
        <div class="empty-actions">
          <button type="button" class="ghost-btn small" data-action="pick-file">${icon('paperclip', 14)} Envoyer un fichier</button>
        </div>
      </div>`;
  }

  let html = renderComposer();
  let lastDay = null;
  for (const push of pushes) {
    const key = dayKey(push.createdAt);
    if (key !== lastDay) {
      html += `<div class="day-label"><span>${esc(dayLabel(push.createdAt))}</span></div>`;
      lastDay = key;
    }
    html += renderPushCard(push);
  }
  return html;
}

// -----------------------------------------------------------------------------
// Rendu : SMS
// -----------------------------------------------------------------------------
function bubbleStatusMarkup(push) {
  const status = push.meta?.smsStatus || 'sent';
  if (status === 'pending') return `${icon('clock', 11)}<span>En attente du téléphone</span>`;
  if (status === 'failed') return `${icon('alert', 11)}<span>Échec</span>`;
  return `${icon('check', 11)}<span>Envoyé</span>`;
}

function renderBubbles(messages) {
  if (!messages.length) {
    return `<div class="thread-empty">${icon('message', 30)}<p>Écrivez votre premier message ci-dessous.</p></div>`;
  }
  let html = '';
  let lastDay = null;
  for (const push of messages) {
    const key = dayKey(push.createdAt);
    if (key !== lastDay) {
      html += `<div class="bubble-day">${esc(dayLabel(push.createdAt))}</div>`;
      lastDay = key;
    }
    const direction = push.meta?.direction === 'in' ? 'in' : 'out';
    const status = direction === 'out' ? push.meta?.smsStatus || 'sent' : '';
    const classes = ['bubble', direction];
    if (status) classes.push(status);
    const failureReason =
      direction === 'out' && status === 'failed'
        ? push.meta?.smsError || 'Le téléphone n’a pas pu envoyer ce message.'
        : '';
    html += `<div class="${classes.join(' ')}" title="${esc(new Date(push.createdAt).toLocaleString('fr-FR'))}">
      <div class="bubble-text">${esc(push.body)}</div>
      ${failureReason ? `<div class="bubble-failed-reason">${esc(failureReason)}</div>` : ''}
      <div class="bubble-meta">
        <time datetime="${esc(push.createdAt)}">${formatTime(push.createdAt)}</time>
        ${direction === 'out' ? bubbleStatusMarkup(push) : ''}
      </div>
    </div>`;
  }
  return html;
}

function renderSmsList(conversations, androidDevices) {
  const head = `<div class="section-head">
    <div>
      <h2>Messages SMS</h2>
      <p>${androidDevices.length ? `${androidDevices.length} téléphone${androidDevices.length > 1 ? 's' : ''} Android associé${androidDevices.length > 1 ? 's' : ''}` : 'Aucun téléphone Android associé'}</p>
    </div>
    <button type="button" class="primary-btn small" data-action="sms-new">${icon('edit', 14)}<span>Nouveau</span></button>
  </div>`;

  if (!conversations.length) {
    const noPhone = androidDevices.length === 0;
    return `${head}
      <div class="empty-state">
        ${icon('message', 38, 'soft-icon')}
        <h3 class="empty-title">${noPhone ? 'Aucun téléphone Android' : 'Aucune conversation SMS'}</h3>
        <p class="empty-text">${
          noPhone
            ? 'Installez l’application PushBridge sur Android, connectez-la à ce compte puis autorisez les SMS. Vos conversations apparaîtront ici.'
            : 'Envoyez un SMS depuis cet ordinateur ou recevez-en un sur votre téléphone pour démarrer une conversation.'
        }</p>
      </div>`;
  }

  const rows = conversations
    .map((conversation) => {
      const last = conversation.last;
      const outgoing = last.meta?.direction !== 'in';
      let preview = outgoing ? `<strong>Vous :</strong> ${esc(last.body)}` : esc(last.body);
      if (outgoing && last.meta?.smsStatus === 'pending') preview = `<strong>En attente :</strong> ${esc(last.body)}`;
      if (outgoing && last.meta?.smsStatus === 'failed') preview = `<strong>Échec :</strong> ${esc(last.body)}`;
      return `<button type="button" class="conversation" data-action="sms-open" data-address="${esc(conversation.address)}">
        <span class="conv-avatar ${avatarClass(conversation.address)}">${esc(initials(conversation.address))}</span>
        <span class="conv-main">
          <span class="conv-top">
            <span class="conv-address">${esc(conversation.address)}</span>
            <span class="conv-time">${formatShortDate(last.createdAt)}</span>
          </span>
          <span class="conv-preview">${preview}</span>
        </span>
      </button>`;
    })
    .join('');

  return `${head}<div class="conversation-list">${rows}</div>`;
}

function renderSmsThread(address, conversations, androidDevices) {
  const conversation = conversations.find((item) => item.address === address);
  const messages = conversation?.messages || [];
  const targetId = preferredAndroidId(androidDevices, address, conversations);
  ui.sms.target = targetId;
  const activeDevice = androidDevices.find((device) => device.id === targetId) || null;
  const canSend = androidDevices.length > 0;

  let html = `<section class="thread-view" aria-label="Conversation avec ${esc(address)}">
    <div class="thread-head">
      <button type="button" class="icon-btn small" data-action="sms-back" aria-label="Retour aux conversations" title="Retour">${icon('arrow-left', 17)}</button>
      <span class="thread-avatar ${avatarClass(address)}">${esc(initials(address))}</span>
      <div class="thread-heading">
        <div class="thread-title">${esc(address)}</div>
        <div class="thread-sub">${
          activeDevice
            ? `${icon('smartphone', 12)}<span>${esc(activeDevice.name)}${activeDevice.online ? '' : ' · hors ligne'}</span>`
            : 'Aucun téléphone Android'
        }</div>
      </div>
    </div>`;

  if (androidDevices.length > 1) {
    html += `<div class="thread-target-row">
      <label for="sms-thread-target">Depuis</label>
      <div class="select-wrap small">
        <select id="sms-thread-target" aria-label="Téléphone Android expéditeur">
          ${androidDevices
            .map(
              (device) =>
                `<option value="${esc(device.id)}" ${device.id === targetId ? 'selected' : ''}>${esc(device.name)}${device.online ? '' : ' (hors ligne)'}</option>`,
            )
            .join('')}
        </select>
        ${icon('chevron-down', 12)}
      </div>
    </div>`;
  }

  html += `<div class="thread-messages" id="thread-messages">${renderBubbles(messages)}</div>`;

  if (!canSend) {
    html += `<div class="inline-warning">${icon('alert', 14)}<span>Connectez l’application Android à ce compte pour répondre à ce SMS.</span></div>`;
  }

  html += `<div class="thread-composer">
    <textarea id="sms-draft" rows="1" maxlength="5000" placeholder="${canSend ? 'Écrire un SMS…' : 'Réponse indisponible'}" aria-label="Votre message" ${!canSend || ui.sms.sending ? 'disabled' : ''}>${esc(ui.sms.draft)}</textarea>
    <button type="button" class="send-round" data-action="sms-send" aria-label="Envoyer le SMS" title="Envoyer" ${!canSend || ui.sms.sending ? 'disabled' : ''}>${ui.sms.sending ? spinnerMarkup() : icon('send', 16)}</button>
  </div>
  </section>`;
  return html;
}

function renderNewSms(androidDevices) {
  if (!ui.sms.target || !androidDevices.some((device) => device.id === ui.sms.target)) {
    ui.sms.target = androidDevices[0]?.id || '';
  }
  const targetId = ui.sms.target;
  const activeDevice = androidDevices.find((device) => device.id === targetId) || null;
  const canSend = androidDevices.length > 0;

  let html = `<section class="new-sms-view" aria-label="Nouveau SMS">
    <div class="thread-head">
      <button type="button" class="icon-btn small" data-action="sms-back" aria-label="Retour aux conversations" title="Retour">${icon('arrow-left', 17)}</button>
      <div class="thread-heading">
        <div class="thread-title">Nouveau SMS</div>
        <div class="thread-sub">${activeDevice ? `Envoyé depuis ${esc(activeDevice.name)}` : 'Aucun téléphone Android associé'}</div>
      </div>
    </div>
    <div class="form-card">
      <label for="sms-address">Numéro du destinataire</label>
      <input id="sms-address" type="tel" inputmode="tel" autocomplete="tel" placeholder="+33 6 12 34 56 78" value="${esc(ui.sms.addressDraft)}" ${ui.sms.sending ? 'disabled' : ''} />
      ${
        androidDevices.length > 1
          ? `<label for="sms-target">Téléphone Android</label>
             <div class="select-wrap">
               <select id="sms-target" aria-label="Téléphone Android expéditeur">
                 ${androidDevices
                   .map(
                     (device) =>
                       `<option value="${esc(device.id)}" ${device.id === targetId ? 'selected' : ''}>${esc(device.name)}${device.online ? '' : ' (hors ligne)'}</option>`,
                   )
                   .join('')}
               </select>
               ${icon('chevron-down', 13)}
             </div>`
          : ''
      }
      ${
        !canSend
          ? `<div class="inline-warning">${icon('alert', 14)}<span>Installez l’application PushBridge sur votre téléphone Android et connectez-la à ce compte pour envoyer des SMS.</span></div>`
          : activeDevice && !activeDevice.online
            ? `<p class="field-hint">${esc(activeDevice.name)} est hors ligne : le SMS partira dès sa reconnexion.</p>`
            : `<p class="field-hint">Le SMS sera envoyé par ${esc(activeDevice?.name || 'votre téléphone')} avec sa carte SIM.</p>`
      }
    </div>
    <div class="thread-messages thread-messages-empty" id="thread-messages">
      <div class="thread-empty">${icon('message', 28)}<p>Écrivez le destinataire et votre message. La réponse arrivera ici.</p></div>
    </div>
    <div class="thread-composer">
      <textarea id="sms-draft" rows="1" maxlength="5000" placeholder="Écrire un SMS…" aria-label="Votre message" ${!canSend || ui.sms.sending ? 'disabled' : ''}>${esc(ui.sms.draft)}</textarea>
      <button type="button" class="send-round" data-action="sms-send" aria-label="Envoyer le SMS" title="Envoyer" ${!canSend || ui.sms.sending ? 'disabled' : ''}>${ui.sms.sending ? spinnerMarkup() : icon('send', 16)}</button>
    </div>
  </section>`;
  return html;
}

function renderSmsTab() {
  const androidDevices = currentAndroidDevices();
  const smsPushes = (appState.pushes || []).filter((push) => push.type === 'sms');
  const conversations = buildConversations(smsPushes);

  if (ui.sms.mode === 'new') return renderNewSms(androidDevices);
  if (ui.sms.mode === 'thread' && ui.sms.address != null) {
    return renderSmsThread(ui.sms.address, conversations, androidDevices);
  }
  return renderSmsList(conversations, androidDevices);
}

// -----------------------------------------------------------------------------
// Rendu : appareils
// -----------------------------------------------------------------------------
function renderDeviceCard(device) {
  const renaming = ui.devices.renamingId === device.id;
  const isCurrent = Boolean(device.current) || device.id === appState.config.device?.id;
  const avatarIcon =
    device.kind === 'android'
      ? 'smartphone'
      : device.kind === 'firefox' || device.kind === 'chrome'
        ? 'monitor'
        : 'globe';
  const model =
    device.kind === 'android' &&
    device.model &&
    device.model !== device.name &&
    !String(device.model).startsWith(`${device.name} `)
      ? ` · ${esc(device.model)}`
      : '';

  return `<div class="device-card${isCurrent ? ' current' : ''}">
    <span class="device-avatar ${esc(device.kind)}">${icon(avatarIcon, 19)}</span>
    <div class="device-info">
      ${
        renaming
          ? `<div class="rename-row">
              <input id="rename-input" class="rename-input" type="text" maxlength="80" value="${esc(ui.devices.draft)}" aria-label="Nouveau nom de l’appareil" />
              <button type="button" class="primary-btn small" data-action="rename-save" aria-label="Enregistrer le nom" title="Enregistrer">${icon('check', 14)}</button>
              <button type="button" class="icon-btn small" data-action="rename-cancel" aria-label="Annuler" title="Annuler">${icon('x', 14)}</button>
            </div>`
          : `<div class="device-name"><span class="device-name-text">${esc(device.name)}</span>${isCurrent ? '<span class="badge">Cet appareil</span>' : ''}</div>
             <div class="device-sub"><span class="presence-dot ${device.online ? 'online' : ''}"></span>${device.online ? 'En ligne' : 'Hors ligne'} · ${kindLabel(device.kind)}${model}</div>`
      }
    </div>
    ${
      renaming
        ? ''
        : `<div class="device-actions">
            <button type="button" class="icon-btn small" data-action="rename-device" data-id="${esc(device.id)}" title="Renommer" aria-label="Renommer ${esc(device.name)}">${icon('edit', 15)}</button>
            ${isCurrent ? '' : `<button type="button" class="icon-btn small danger" data-action="ask-delete-device" data-id="${esc(device.id)}" title="Retirer cet appareil" aria-label="Retirer ${esc(device.name)}">${icon('trash', 15)}</button>`}
          </div>`
    }
  </div>`;
}

function renderDevices() {
  const devices = appState.devices || [];
  const url = appState.config.serverUrl || '';
  return `<section class="devices-view" aria-label="Appareils">
    <div class="section-head">
      <div>
        <h2>Appareils</h2>
        <p>${devices.length} appareil${devices.length > 1 ? 's' : ''} sur ce compte</p>
      </div>
      <button type="button" class="ghost-btn small" data-action="refresh">${icon('refresh', 14)} Actualiser</button>
    </div>
    <div class="server-card">
      <div class="server-info">
        <div class="server-label">Votre serveur PushBridge</div>
        <div class="server-url" title="${esc(url)}">${esc(url || 'Non configuré')}</div>
      </div>
      <button type="button" class="icon-btn" data-action="copy-server" title="Copier l’adresse du serveur" aria-label="Copier l’adresse du serveur">${icon('copy', 16)}</button>
    </div>
    <div class="device-list">${devices.map(renderDeviceCard).join('')}</div>
    <div class="hint-card">${icon('smartphone', 16)}<span>Pour ajouter un téléphone, ouvrez l’application Android PushBridge, puis connectez-vous avec le même serveur et le même compte.</span></div>
    <div class="hint-card">${icon('shield', 16)}<span>Vos données passent uniquement par votre serveur. Utilisez HTTPS pour y accéder hors de votre réseau local.</span></div>
  </section>`;
}

// -----------------------------------------------------------------------------
// Rendu : modales
// -----------------------------------------------------------------------------
function renderPasswordForm() {
  const form = ui.passwordForm;
  const busy = Boolean(form.busy);
  const show = form.show;
  const eyeButton = (field, inputId, visible, description) =>
    `<button type="button" class="icon-btn small" data-action="toggle-password-field" data-field="${field}" data-input="${inputId}" data-description="${description}" aria-label="${visible ? 'Masquer' : 'Afficher'} ${description}" title="${visible ? 'Masquer' : 'Afficher'}" ${busy ? 'disabled' : ''}>${icon(visible ? 'eye-off' : 'eye', 16)}</button>`;
  return `<form id="password-form" class="password-form" novalidate>
    <div class="field-block">
      <label for="password-current">Mot de passe actuel</label>
      <div class="password-wrap">
        <input id="password-current" name="current-password" type="${show.current ? 'text' : 'password'}" autocomplete="current-password" value="${esc(form.current)}" placeholder="Votre mot de passe actuel" ${busy ? 'disabled' : ''} required />
        ${eyeButton('current', 'password-current', show.current, 'le mot de passe actuel')}
      </div>
    </div>
    <div class="field-block">
      <label for="password-new">Nouveau mot de passe</label>
      <div class="password-wrap">
        <input id="password-new" name="new-password" type="${show.next ? 'text' : 'password'}" autocomplete="new-password" value="${esc(form.next)}" placeholder="8 caractères minimum" ${busy ? 'disabled' : ''} required />
        ${eyeButton('next', 'password-new', show.next, 'le nouveau mot de passe')}
      </div>
    </div>
    <div class="field-block">
      <label for="password-confirm">Confirmer le nouveau mot de passe</label>
      <div class="password-wrap">
        <input id="password-confirm" name="confirm-password" type="${show.confirm ? 'text' : 'password'}" autocomplete="new-password" value="${esc(form.confirm)}" placeholder="Répétez le nouveau mot de passe" ${busy ? 'disabled' : ''} required />
        ${eyeButton('confirm', 'password-confirm', show.confirm, 'la confirmation du mot de passe')}
      </div>
    </div>
    ${form.error ? `<div class="form-error" role="alert">${icon('alert', 15)}<span>${esc(form.error)}</span></div>` : ''}
    <div class="password-form-actions">
      <button type="button" class="ghost-btn" data-action="password-cancel" ${busy ? 'disabled' : ''}>Annuler</button>
      <button type="submit" class="primary-btn password-submit" ${busy ? 'disabled' : ''}>${busy ? `${spinnerMarkup()}Modification…` : 'Changer le mot de passe'}</button>
    </div>
  </form>`;
}

function renderSettingsModal() {
  const device = appState.config.device || {};
  const settings = appState.settings || { popup: true };
  return `<div class="modal-backdrop" data-backdrop="settings">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div class="modal-head">
        <h2 id="settings-title">Réglages</h2>
        <button type="button" id="settings-close" class="icon-btn small" data-action="close-settings" aria-label="Fermer les réglages" title="Fermer">${icon('x', 16)}</button>
      </div>

      <div class="setting-row">
        <div>
          <strong>Fenêtre d’alerte</strong>
          <p>Afficher une petite alerte dans le coin droit de la page pendant 3 secondes pour chaque envoi entrant, sans prendre le focus.</p>
        </div>
        <button type="button" class="switch ${settings.popup ? 'on' : ''}" data-action="toggle-popup" role="switch" aria-checked="${settings.popup}" aria-label="Fenêtre d’alerte"><span></span></button>
      </div>
      <div class="test-buttons">
        <button type="button" class="ghost-btn small" data-action="test-popup">${icon('external', 14)} Tester la fenêtre d’alerte</button>
      </div>

      <div class="divider"></div>

      <div class="field-block">
        <label>Serveur</label>
        <div class="readonly-value"><span title="${esc(appState.config.serverUrl)}">${esc(appState.config.serverUrl)}</span><button type="button" class="icon-btn small" data-action="copy-server" aria-label="Copier l’adresse du serveur" title="Copier">${icon('copy', 14)}</button></div>
      </div>

      <div class="field-block">
        <label for="device-name-input">Nom de cet appareil</label>
        <div class="inline-field">
          <input id="device-name-input" type="text" maxlength="80" value="${esc(ui.deviceNameDraft || device.name || '')}" placeholder="${browserLabel()} sur Windows" />
          <button type="button" class="ghost-btn" data-action="save-device-name">Renommer</button>
        </div>
      </div>

      <div class="divider"></div>

      <div class="account-row">
        <span class="account-avatar">${esc(firstInitial(appState.config.user?.email))}</span>
        <div>
          <strong title="${esc(appState.config.user?.email || '')}">${esc(appState.config.user?.email || 'Compte')}</strong>
          <p>Connecté sur ce navigateur</p>
        </div>
      </div>

      <div class="divider"></div>

      ${ui.passwordForm.open ? renderPasswordForm() : `<button type="button" class="ghost-btn full" data-action="password-open">${icon('lock', 15)} Changer le mot de passe</button>`}

      <div class="divider"></div>

      <button type="button" class="danger-btn" data-action="ask-logout">${icon('log-out', 16)} Se déconnecter</button>
    </div>
  </div>`;
}

function renderConfirmModal() {
  if (!ui.confirm) return '';
  let title = '';
  let text = '';
  let confirmLabel = 'Confirmer';
  if (ui.confirm.kind === 'logout') {
    title = 'Se déconnecter ?';
    text = 'Cet appareil sera déconnecté de PushBridge. Vos envois restent sur le serveur et vous pourrez vous reconnecter à tout moment.';
    confirmLabel = 'Se déconnecter';
  } else if (ui.confirm.kind === 'delete-device') {
    const device = (appState.devices || []).find((item) => item.id === ui.confirm.deviceId);
    title = 'Retirer cet appareil ?';
    text = `${device ? `« ${device.name} »` : 'Cet appareil'} sera déconnecté et ne recevra plus aucun envoi. Vous pourrez le reconnecter avec le même compte.`;
    confirmLabel = 'Retirer';
  }
  return `<div class="modal-backdrop" data-backdrop="confirm">
    <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">
      <h2 class="confirm-title" id="confirm-title">${esc(title)}</h2>
      <p class="confirm-text" id="confirm-text">${esc(text)}</p>
      <div class="modal-actions">
        <button type="button" id="confirm-cancel" class="ghost-btn" data-action="confirm-cancel">Annuler</button>
        <button type="button" class="danger-btn" data-action="confirm-ok">${esc(confirmLabel)}</button>
      </div>
    </div>
  </div>`;
}

function renderModals() {
  let html = '';
  if (ui.settingsOpen) html += renderSettingsModal();
  if (ui.confirm) html += renderConfirmModal();
  return html;
}

// -----------------------------------------------------------------------------
// Orchestration du rendu
// -----------------------------------------------------------------------------
function captureFocus() {
  const active = document.activeElement;
  if (!active || !root.contains(active) || !active.id) return null;
  let start = null;
  let end = null;
  try {
    start = active.selectionStart;
    end = active.selectionEnd;
  } catch {
    // Inputs like file or select do not expose selection.
  }
  return { id: active.id, start, end };
}

function restoreFocus(activeInfo) {
  if (pendingFocusId) {
    const target = document.getElementById(pendingFocusId);
    pendingFocusId = null;
    if (target) {
      target.focus({ preventScroll: true });
      return;
    }
  }
  if (activeInfo?.id) {
    const target = document.getElementById(activeInfo.id);
    if (target) {
      target.focus({ preventScroll: true });
      if (activeInfo.start != null && typeof target.setSelectionRange === 'function') {
        try {
          target.setSelectionRange(activeInfo.start, activeInfo.end ?? activeInfo.start);
        } catch {
          // Ignore inputs without a text selection.
        }
      }
    }
  }
}

function autoGrow(textarea, maxHeight) {
  if (!textarea) return;
  textarea.style.height = 'auto';
  const next = Math.min(textarea.scrollHeight, maxHeight);
  textarea.style.height = `${Math.max(next, 34)}px`;
}

async function loadImagePreviews(generation) {
  const images = root.querySelectorAll('img[data-file-id]');
  if (!images.length) return;
  let config = null;
  try {
    const stored = await ext.storage.local.get('config');
    config = stored?.config || null;
  } catch {
    config = null;
  }
  for (const img of images) {
    if (generation !== renderGeneration || !img.isConnected) return;
    const fileId = img.dataset.fileId;
    try {
      if (!config?.serverUrl || !config?.token) throw new Error('no config');
      const base = String(config.serverUrl).replace(/\/+$/, '');
      const response = await fetch(`${base}/api/files/${encodeURIComponent(fileId)}`, {
        headers: { Authorization: `Bearer ${config.token}` },
      });
      if (!response.ok) throw new Error('download failed');
      const blob = await response.blob();
      if (generation !== renderGeneration || !img.isConnected) return;
      const objectUrl = URL.createObjectURL(blob);
      objectUrls.push(objectUrl);
      img.addEventListener(
        'load',
        () => {
          img.classList.add('loaded');
          img.closest('.image-preview')?.classList.add('loaded');
        },
        { once: true },
      );
      img.src = objectUrl;
    } catch {
      if (generation !== renderGeneration || !img.isConnected) return;
      const wrapper = img.closest('.image-preview');
      if (wrapper) wrapper.classList.add('failed');
      img.remove();
    }
  }
}

function afterRender(activeInfo) {
  restoreFocus(activeInfo);
  root.querySelectorAll('#composer-text').forEach((el) => autoGrow(el, 140));
  root.querySelectorAll('#sms-draft').forEach((el) => autoGrow(el, 110));
  const thread = document.getElementById('thread-messages');
  if (thread) thread.scrollTop = thread.scrollHeight;

  if (ui.focusPushId && !focusScrollDone) {
    const selector = `[data-push-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(ui.focusPushId) : ui.focusPushId}"]`;
    const card = root.querySelector(selector);
    if (card) {
      focusScrollDone = true;
      requestAnimationFrame(() => {
        if (card.isConnected) card.scrollIntoView({ block: 'center' });
      });
    }
  }
  void loadImagePreviews(renderGeneration);
}

let lastRenderedTab = null;
let lastRenderedSmsMode = null;

function render() {
  if (!ext) return;
  revokeObjectUrls();
  renderGeneration += 1;
  const activeInfo = captureFocus();
  const previousContent = root.querySelector('.content');
  const previousScrollTop = previousContent ? previousContent.scrollTop : 0;
  // ui.tab peut déjà avoir changé (action set-tab) : on se fie au dernier rendu réel.
  const previousTab = lastRenderedTab;
  const previousSmsMode = lastRenderedSmsMode;
  const hadFocusPush = Boolean(ui.focusPushId) && !focusScrollDone;

  if (ui.loading) {
    appEl.classList.remove('auth-mode');
    root.innerHTML = renderLoading();
    return;
  }
  if (ui.fatalError) {
    appEl.classList.remove('auth-mode');
    root.innerHTML = renderFatal();
    return;
  }
  if (!appState || !appState.config.hasToken) {
    appEl.classList.add('auth-mode');
    root.innerHTML = renderLogin();
    afterRender(activeInfo);
    return;
  }

  appEl.classList.remove('auth-mode');
  let tabContent = '';
  if (ui.tab === 'sms') tabContent = renderSmsTab();
  else if (ui.tab === 'devices') tabContent = renderDevices();
  else tabContent = renderFeed();

  root.innerHTML = `<div class="app-screen">
    ${renderHeader()}
    ${renderTabs()}
    ${renderBanner()}
    <main class="content" id="main-content">${tabContent}</main>
  </div>${renderModals()}`;
  afterRender(activeInfo);

  // Conserve la position de lecture lors d'une mise à jour temps réel, sauf changement de vue.
  if (previousContent && !hadFocusPush) {
    const nextContent = root.querySelector('.content');
    const sameView =
      previousTab === ui.tab &&
      (ui.tab !== 'sms' || (ui.sms.mode === 'list' && previousSmsMode === 'list'));
    if (nextContent && sameView) nextContent.scrollTop = previousScrollTop;
  }
  lastRenderedTab = ui.tab;
  lastRenderedSmsMode = ui.sms.mode;
}

// -----------------------------------------------------------------------------
// Actions
// -----------------------------------------------------------------------------
function applyInitialDeepLink() {
  if (initialDeepLinkApplied || !appState?.config?.hasToken) return;
  initialDeepLinkApplied = true;
  const view = params.get('view');
  const focus = params.get('focus');
  if (view === 'sms') ui.tab = 'sms';
  if (!focus) return;
  const push = (appState.pushes || []).find((item) => item.id === focus);
  if (!push) return;
  if (push.type === 'sms') {
    ui.tab = 'sms';
    ui.focusPushId = null;
    focusScrollDone = true;
    const address = String(push.meta?.address || 'Numéro inconnu');
    ui.sms.mode = 'thread';
    ui.sms.address = address;
    ui.sms.draft = '';
    ui.sms.addressDraft = '';
    ui.sms.sending = false;
  } else if (push.type === 'reply') {
    // Une réponse n’apparaît pas comme carte dans le Flux : rien à cibler.
    ui.focusPushId = null;
    focusScrollDone = true;
  } else {
    ui.tab = 'flux';
    ui.focusPushId = focus;
    focusScrollDone = false;
  }
}

function defaultPasswordForm() {
  return {
    open: false,
    current: '',
    next: '',
    confirm: '',
    show: { current: false, next: false, confirm: false },
    busy: false,
    error: null,
  };
}

function resetPasswordForm() {
  ui.passwordForm = defaultPasswordForm();
}

function resetUiAfterLogout() {
  initialDeepLinkApplied = false;
  ui.tab = 'flux';
  ui.focusPushId = null;
  focusScrollDone = false;
  ui.composer = { text: '', target: '', file: null, sending: false, progress: 0 };
  ui.sms = { mode: 'list', address: null, draft: '', addressDraft: '', target: '', sending: false };
  ui.replies = {};
  ui.devices = { renamingId: null, draft: '' };
  ui.settingsOpen = false;
  resetPasswordForm();
  ui.confirm = null;
  ui.deviceNameDraft = '';
  ui.auth = {
    mode: 'login',
    serverUrl: appState?.config?.serverUrl || ui.auth.serverUrl,
    email: ui.auth.email,
    password: '',
    showPassword: false,
    busy: false,
    error: null,
  };
}

async function handlePasswordSubmit() {
  if (ui.passwordForm.busy) return;
  const form = ui.passwordForm;
  const currentEl = document.getElementById('password-current');
  const newEl = document.getElementById('password-new');
  const confirmEl = document.getElementById('password-confirm');
  form.current = currentEl ? currentEl.value : form.current;
  form.next = newEl ? newEl.value : form.next;
  form.confirm = confirmEl ? confirmEl.value : form.confirm;
  const current = String(form.current || '');
  const next = String(form.next || '');
  const confirm = String(form.confirm || '');

  let problem = null;
  if (!current) {
    problem = 'Indiquez votre mot de passe actuel.';
    pendingFocusId = 'password-current';
  } else if (next.length < 8 || next.length > 200) {
    problem = 'Le nouveau mot de passe doit contenir entre 8 et 200 caractères.';
    pendingFocusId = 'password-new';
  } else if (next === current) {
    problem = 'Le nouveau mot de passe doit être différent de l’actuel.';
    pendingFocusId = 'password-new';
  } else if (next !== confirm) {
    problem = 'Les deux nouveaux mots de passe ne correspondent pas.';
    pendingFocusId = 'password-confirm';
  }
  if (problem) {
    form.error = problem;
    render();
    return;
  }

  form.busy = true;
  form.error = null;
  render();

  try {
    await request({ type: 'changePassword', currentPassword: current, newPassword: next });
    resetPasswordForm();
    pendingFocusId = 'settings-close';
    render();
    showToast('Mot de passe modifié.');
  } catch (error) {
    form.busy = false;
    form.error = error.message || 'Modification du mot de passe impossible.';
    pendingFocusId = 'password-current';
    render();
  }
}

async function handleAuthSubmit() {
  if (ui.auth.busy) return;
  const serverUrl = document.getElementById('auth-server')?.value ?? ui.auth.serverUrl;
  const email = document.getElementById('auth-email')?.value ?? ui.auth.email;
  const password = document.getElementById('auth-password')?.value ?? ui.auth.password;
  ui.auth.serverUrl = serverUrl;
  ui.auth.email = email;
  ui.auth.password = password;
  await saveServerUrl(serverUrl);

  if (!String(serverUrl).trim()) {
    ui.auth.error = 'Indiquez l’adresse de votre serveur PushBridge.';
    render();
    return;
  }
  if (!String(email).trim()) {
    ui.auth.error = 'Indiquez votre adresse e-mail.';
    render();
    return;
  }
  if (String(password).length < 8) {
    ui.auth.error = 'Le mot de passe doit contenir au moins 8 caractères.';
    render();
    return;
  }

  const mode = ui.auth.mode;
  ui.auth.busy = true;
  ui.auth.error = null;
  render();

  try {
    const response = await request({ type: 'auth', mode, serverUrl, email, password });
    if (response.state) applyState(response.state);
    initialDeepLinkApplied = false;
    ui.auth.busy = false;
    ui.auth.error = null;
    ui.auth.mode = 'login';
    ui.auth.password = '';
    ui.auth.showPassword = false;
    ui.tab = 'flux';
    ui.sms = { mode: 'list', address: null, draft: '', addressDraft: '', target: '', sending: false };
    initialDeepLinkApplied = false;
    applyInitialDeepLink();
    pendingFocusId = 'composer-text';
    render();
    showToast(mode === 'register' ? 'Compte créé. Bienvenue sur PushBridge !' : 'Connexion réussie.');
    void markSeenQuietly();
  } catch (error) {
    ui.auth.busy = false;
    ui.auth.error = error.message || 'Connexion impossible.';
    pendingFocusId = 'auth-password';
    render();
  }
}

async function markSeenQuietly() {
  try {
    const response = await request({ type: 'markSeen' });
    if (response.state) {
      applyState(response.state);
      if (!ui.loading) render();
    }
  } catch {
    // Non-blocking.
  }
}

async function handleRefresh(button) {
  if (refreshBusy) return;
  refreshBusy = true;
  button?.classList.add('spinning');
  try {
    await request({ type: 'refresh' });
    render();
    showToast('Actualisé.');
  } catch (error) {
    showToast(error.message || 'Actualisation impossible.', 'error');
  } finally {
    refreshBusy = false;
    button?.classList.remove('spinning');
  }
}

async function copyText(value) {
  const text = String(value ?? '');
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function readClipboardIntoComposer() {
  try {
    const text = await navigator.clipboard.readText();
    if (!text || !text.trim()) {
      showToast('Le presse-papiers est vide.');
      return;
    }
    ui.composer.text = text;
    ui.composer.file = null;
    const textarea = document.getElementById('composer-text');
    if (textarea) {
      textarea.value = text;
      autoGrow(textarea, 140);
      textarea.focus();
      textarea.setSelectionRange(text.length, text.length);
    }
    showToast('Texte collé. Vérifiez puis envoyez.');
  } catch {
    showToast('Impossible de lire le presse-papiers. Collez le texte manuellement.', 'error');
  }
}

function updateUploadProgressDom() {
  const button = document.getElementById('composer-send');
  if (!button) return;
  const label = button.querySelector('.send-label');
  if (label) label.textContent = `Envoi ${ui.composer.progress}%`;
  const bar = document.querySelector('#upload-progress > span');
  if (bar) bar.style.width = `${ui.composer.progress}%`;
}

function uploadFile(file, targetDeviceId) {
  return new Promise((resolve, reject) => {
    const start = async () => {
      let config;
      try {
        const stored = await ext.storage.local.get('config');
        config = stored?.config || null;
      } catch {
        config = null;
      }
      if (!config?.serverUrl || !config?.token) {
        reject(new Error('Session expirée. Reconnectez-vous.'));
        return;
      }
      const base = String(config.serverUrl).replace(/\/+$/, '');
      const query = new URLSearchParams({ name: file.name || 'fichier', mime: file.type || 'application/octet-stream' });
      if (targetDeviceId) query.set('target', targetDeviceId);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${base}/api/files?${query.toString()}`);
      xhr.setRequestHeader('Authorization', `Bearer ${config.token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.responseType = 'text';

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !event.total) return;
        ui.composer.progress = Math.max(0, Math.min(99, Math.round((event.loaded / event.total) * 100)));
        updateUploadProgressDom();
      };
      xhr.onerror = () => reject(new Error('Serveur injoignable. Vérifiez votre connexion.'));
      xhr.ontimeout = () => reject(new Error('Le téléversement a expiré. Réessayez.'));
      xhr.onload = () => {
        let data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          data = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && data?.push) {
          ui.composer.progress = 100;
          updateUploadProgressDom();
          resolve(data.push);
        } else {
          reject(new Error(data?.error || `Téléversement impossible (${xhr.status}).`));
        }
      };
      xhr.send(file);
    };
    void start();
  });
}

async function handleComposerSend() {
  if (ui.composer.sending) return;
  const textarea = document.getElementById('composer-text');
  const text = (textarea ? textarea.value : ui.composer.text).trim();
  ui.composer.text = text;
  const file = ui.composer.file;

  if (!file && !text) {
    showToast('Écrivez un message ou choisissez un fichier.');
    pendingFocusId = 'composer-text';
    const el = document.getElementById('composer-text');
    el?.focus();
    return;
  }

  const select = document.getElementById('composer-target');
  const targetDeviceId = (select ? select.value : ui.composer.target) || '';
  ui.composer.target = targetDeviceId;
  ui.composer.sending = true;
  ui.composer.progress = 0;
  pendingFocusId = 'composer-text';
  render();

  try {
    if (file) {
      await uploadFile(file, targetDeviceId || null);
      ui.composer.file = null;
      ui.composer.sending = false;
      ui.composer.progress = 0;
      await request({ type: 'refresh' }).catch(() => {});
      render();
      showToast('Fichier envoyé.');
      return;
    }

    const isLink = isHttpUrl(text) && !/\s/.test(text);
    const payload = isLink
      ? { type: 'link', url: text, title: '', ...(targetDeviceId ? { targetDeviceId } : {}) }
      : { type: 'note', body: text, ...(targetDeviceId ? { targetDeviceId } : {}) };
    await request({ type: 'sendPush', payload });
    ui.composer.text = '';
    ui.composer.sending = false;
    render();
    showToast(isLink ? 'Lien envoyé.' : 'Note envoyée.');
  } catch (error) {
    ui.composer.sending = false;
    render();
    showToast(error.message || 'Envoi impossible.', 'error');
  }
}

// Envoie la réponse. Le drapeau « sending » est déjà posé par l’appelant, ce
// qui empêche un double-clic de lancer deux envois.
async function sendReply(pushId, text) {
  const reply = ensureReply(pushId);
  reply.error = null;
  reply.notice = null;
  reply.text = text;
  pendingFocusId = `reply-input-${pushId}`;
  render();
  try {
    await request({ type: 'replyPush', pushId, text });
    const current = ensureReply(pushId);
    current.sending = false;
    // Le texte est gardé : s’il n’y a pas de réponse ou en cas d’échec, il est
    // réutilisé par « Réessayer » ou réaffiché dans le champ.
    current.error = null;
    render();
    showToast('Réponse envoyée. En attente du téléphone…');
  } catch (error) {
    const current = ensureReply(pushId);
    current.sending = false;
    current.error = error.message || 'Envoi impossible.';
    render();
    document.getElementById(`reply-input-${pushId}`)?.focus();
  }
}

async function handleReplySend(pushId) {
  if (!pushId) return;
  const push = (appState.pushes || []).find((item) => item.id === pushId);
  if (!push) return;
  const draft = ensureReply(pushId);
  if (draft.sending) return;
  const input = document.getElementById(`reply-input-${pushId}`);
  const text = (input ? input.value : draft.text || '').trim();
  draft.text = text;
  if (!text) {
    showToast('Écrivez une réponse.');
    input?.focus();
    return;
  }
  draft.sending = true;
  await sendReply(pushId, text);
}

// Réponse la plus récente encore en attente d’une notification (celle que
// « Réessayer » ou « Abandonner » peuvent annuler).
function staleReplyFor(pushId) {
  const draft = ui.replies[pushId];
  const latest = latestReplyFor(pushId);
  if (!latest || draft?.dismissedReplyId === latest.id) return null;
  return (latest.meta?.replyStatus || 'pending') === 'pending' ? latest : null;
}

// Demande au serveur d’annuler la réponse bloquée pour que le téléphone ne
// l’envoie pas plus tard s’il se reconnecte.
async function cancelStaleReply(replyId) {
  try {
    await request({ type: 'cancelReply', pushId: replyId, error: REPLY_CANCEL_REASON });
  } catch {
    // L’abandon ou la nouvelle tentative reste effectif même si l’annulation échoue.
  }
}

async function handleReplyRetry(pushId) {
  if (!pushId) return;
  const push = (appState.pushes || []).find((item) => item.id === pushId);
  if (!push) return;
  const draft = ensureReply(pushId);
  if (draft.sending) return;
  const stale = staleReplyFor(pushId);
  const text = String(stale?.body || draft.text || '').trim();
  if (!text) return;
  // Le bouton disparaît tout de suite (« Envoi de la réponse… ») : un second
  // clic pendant l’annulation de l’ancien essai est ignoré.
  draft.sending = true;
  draft.error = null;
  draft.notice = null;
  draft.text = text;
  if (stale) draft.dismissedReplyId = stale.id;
  render();
  if (stale) await cancelStaleReply(stale.id);
  await sendReply(pushId, text);
}

async function handleReplyAbandon(pushId) {
  if (!pushId) return;
  const push = (appState.pushes || []).find((item) => item.id === pushId);
  if (!push) return;
  const draft = ensureReply(pushId);
  if (draft.sending) return;
  const stale = staleReplyFor(pushId);
  if (!stale) return;
  draft.dismissedReplyId = stale.id;
  draft.text = draft.text || stale.body || '';
  draft.error = null;
  draft.notice = 'Réponse abandonnée. Vous pouvez modifier le texte et renvoyer.';
  render();
  await cancelStaleReply(stale.id);
}

async function handleDeletePush(pushId) {
  try {
    await request({ type: 'deletePush', pushId });
    if (ui.tab === 'sms' && ui.sms.mode === 'thread') {
      const conversations = buildConversations((appState.pushes || []).filter((p) => p.type === 'sms'));
      if (!conversations.some((item) => item.address === ui.sms.address)) {
        ui.sms.mode = 'list';
        ui.sms.address = null;
      }
    }
    render();
    showToast('Envoi supprimé.');
  } catch (error) {
    showToast(error.message || 'Suppression impossible.', 'error');
  }
}

// Chrome / Edge : le service worker n’a pas URL.createObjectURL ; le fichier
// est récupéré puis enregistré depuis la page de l’extension (popup ou onglet).
async function downloadFileInPage(push) {
  let config = null;
  try {
    const stored = await ext.storage.local.get('config');
    config = stored?.config || null;
  } catch {
    config = null;
  }
  if (!config?.serverUrl || !config?.token) {
    throw new Error('Session expirée. Reconnectez-vous.');
  }
  const blob = await env.fetchFileBlob({
    serverUrl: config.serverUrl,
    token: config.token,
    fileId: push.file.id,
  });
  const objectUrl = URL.createObjectURL(blob);
  try {
    await ext.downloads.download({
      url: objectUrl,
      filename: env.sanitizeDownloadName(push.file.name),
      saveAs: false,
      conflictAction: 'uniquify',
    });
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw new Error(`Téléchargement impossible : ${error.message || 'erreur inconnue'}`);
  }
}

async function handleDownload(push, button) {
  if (!push?.file) return;
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `${spinnerMarkup()}<span>Téléchargement…</span>`;
  try {
    if (IS_CHROMIUM) {
      await downloadFileInPage(push);
    } else {
      await request({ type: 'downloadFile', fileId: push.file.id, name: push.file.name });
    }
    showToast('Téléchargement lancé.');
  } catch (error) {
    showToast(error.message || 'Téléchargement impossible.', 'error');
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = original;
    }
  }
}

async function handleConfirmOk(button) {
  if (!ui.confirm) return;
  const confirm = ui.confirm;
  button.disabled = true;
  try {
    if (confirm.kind === 'logout') {
      await request({ type: 'logout' });
      resetUiAfterLogout();
      render();
      showToast('Déconnecté.');
    } else if (confirm.kind === 'delete-device') {
      const wasCurrent = appState.config.device?.id === confirm.deviceId;
      await request({ type: 'deleteDevice', deviceId: confirm.deviceId });
      ui.confirm = null;
      if (wasCurrent) {
        resetUiAfterLogout();
      }
      render();
      showToast(wasCurrent ? 'Appareil déconnecté.' : 'Appareil retiré.');
    }
  } catch (error) {
    button.disabled = false;
    showToast(error.message || 'Action impossible.', 'error');
  }
}

async function handleRenameCurrent() {
  const input = document.getElementById('device-name-input');
  const name = (input ? input.value : ui.deviceNameDraft).trim();
  ui.deviceNameDraft = name;
  if (!name) {
    showToast('Le nom de l’appareil est requis.', 'error');
    return;
  }
  const deviceId = appState.config.device?.id;
  if (!deviceId) return;
  try {
    await request({ type: 'renameDevice', deviceId, name });
    render();
    showToast('Appareil renommé.');
  } catch (error) {
    showToast(error.message || 'Renommage impossible.', 'error');
  }
}

async function handleRenameSave() {
  if (!ui.devices.renamingId) return;
  const input = document.getElementById('rename-input');
  const name = (input ? input.value : ui.devices.draft).trim();
  ui.devices.draft = name;
  if (!name) {
    showToast('Le nom de l’appareil est requis.', 'error');
    return;
  }
  try {
    await request({ type: 'renameDevice', deviceId: ui.devices.renamingId, name });
    ui.devices.renamingId = null;
    ui.devices.draft = '';
    render();
    showToast('Appareil renommé.');
  } catch (error) {
    showToast(error.message || 'Renommage impossible.', 'error');
  }
}

function openThread(address) {
  const androidDevices = currentAndroidDevices();
  const conversations = buildConversations((appState.pushes || []).filter((push) => push.type === 'sms'));
  ui.sms.mode = 'thread';
  ui.sms.address = address;
  ui.sms.draft = '';
  ui.sms.addressDraft = '';
  ui.sms.sending = false;
  ui.sms.target = preferredAndroidId(androidDevices, address, conversations);
  pendingFocusId = androidDevices.length ? 'sms-draft' : null;
  render();
}

async function handleSmsSend() {
  if (ui.sms.sending) return;
  const androidDevices = currentAndroidDevices();
  const textarea = document.getElementById('sms-draft');
  const draft = textarea ? textarea.value : ui.sms.draft;
  ui.sms.draft = draft;
  const trimmed = draft.trim();

  let address = ui.sms.address || '';
  if (ui.sms.mode === 'new') {
    const addressInput = document.getElementById('sms-address');
    address = (addressInput ? addressInput.value : ui.sms.addressDraft).trim();
    ui.sms.addressDraft = address;
  }
  const targetSelect = document.getElementById(
    ui.sms.mode === 'new' ? 'sms-target' : 'sms-thread-target',
  );
  const targetDeviceId = (targetSelect ? targetSelect.value : ui.sms.target) || '';
  ui.sms.target = targetDeviceId;

  if (!address) {
    showToast('Indiquez le numéro du destinataire.');
    pendingFocusId = 'sms-address';
    render();
    return;
  }
  if (!trimmed) {
    showToast('Écrivez un message.');
    document.getElementById('sms-draft')?.focus();
    return;
  }
  if (!targetDeviceId || !androidDevices.some((device) => device.id === targetDeviceId)) {
    showToast('Aucun téléphone Android disponible pour envoyer ce SMS.', 'error');
    return;
  }

  ui.sms.sending = true;
  pendingFocusId = 'sms-draft';
  render();
  try {
    await request({
      type: 'sendPush',
      payload: {
        type: 'sms',
        title: address,
        body: trimmed,
        targetDeviceId,
        meta: { address, direction: 'out' },
      },
    });
    ui.sms.sending = false;
    ui.sms.mode = 'thread';
    ui.sms.address = address;
    ui.sms.draft = '';
    ui.sms.addressDraft = '';
    pendingFocusId = 'sms-draft';
    render();
  } catch (error) {
    ui.sms.sending = false;
    render();
    showToast(error.message || 'Envoi du SMS impossible.', 'error');
  }
}

// -----------------------------------------------------------------------------
// Événements
// -----------------------------------------------------------------------------
async function handleActionClick(action, target) {
  switch (action) {
    case 'reload':
      location.reload();
      break;
    case 'auth-mode':
      ui.auth.mode = target.dataset.mode === 'register' ? 'register' : 'login';
      ui.auth.error = null;
      render();
      break;
    case 'toggle-password':
      ui.auth.showPassword = !ui.auth.showPassword;
      pendingFocusId = 'auth-password';
      render();
      break;
    case 'toggle-password-field': {
      // Bascule le champ en place pour ne pas recréer la modale (le défilement
      // et la saisie en cours sont conservés).
      const form = ui.passwordForm;
      const field = target.dataset.field;
      const input = document.getElementById(target.dataset.input || '');
      if (!form.open || form.busy || !input || !form.show || !(field in form.show)) break;
      form.show[field] = !form.show[field];
      const visible = form.show[field];
      const description = target.dataset.description || 'le mot de passe';
      input.type = visible ? 'text' : 'password';
      target.innerHTML = icon(visible ? 'eye-off' : 'eye', 16);
      target.setAttribute('aria-label', `${visible ? 'Masquer' : 'Afficher'} ${description}`);
      target.title = visible ? 'Masquer' : 'Afficher';
      input.focus({ preventScroll: true });
      break;
    }
    case 'set-tab':
      ui.tab = target.dataset.tab || 'flux';
      render();
      break;
    case 'refresh':
      await handleRefresh(target);
      break;
    case 'open-tab':
      try {
        await request({ type: 'openTab' });
        if (!IS_TAB_MODE) window.close();
      } catch (error) {
        showToast(error.message || 'Ouverture impossible.', 'error');
      }
      break;
    case 'open-settings':
      resetPasswordForm();
      ui.settingsOpen = true;
      ui.deviceNameDraft = appState.config.device?.name || '';
      pendingFocusId = 'settings-close';
      render();
      break;
    case 'password-open':
      resetPasswordForm();
      ui.passwordForm.open = true;
      pendingFocusId = 'password-current';
      render();
      break;
    case 'password-cancel':
      resetPasswordForm();
      pendingFocusId = 'settings-close';
      render();
      break;
    case 'close-settings':
      resetPasswordForm();
      ui.settingsOpen = false;
      render();
      break;
    case 'ask-logout':
      resetPasswordForm();
      ui.settingsOpen = false;
      ui.confirm = { kind: 'logout' };
      pendingFocusId = 'confirm-cancel';
      render();
      break;
    case 'confirm-cancel':
      ui.confirm = null;
      render();
      break;
    case 'confirm-ok':
      await handleConfirmOk(target);
      break;
    case 'toggle-popup': {
      try {
        await request({
          type: 'updateSettings',
          patch: { popup: !appState.settings.popup },
        });
        render();
      } catch (error) {
        showToast(error.message || 'Réglage impossible.', 'error');
      }
      break;
    }
    case 'test-popup':
      try {
        await request({ type: 'testPopup' });
        showToast('Alerte affichée 3 secondes dans la page.');
      } catch (error) {
        showToast(error.message || 'Fenêtre d’alerte impossible.', 'error');
      }
      break;
    case 'copy-server': {
      const ok = await copyText(appState.config.serverUrl || '');
      showToast(ok ? 'Adresse du serveur copiée.' : 'Copie impossible.', ok ? 'info' : 'error');
      break;
    }
    case 'save-device-name':
      await handleRenameCurrent();
      break;
    case 'pick-file': {
      const input = document.getElementById('file-input');
      if (input) input.click();
      break;
    }
    case 'remove-file':
      ui.composer.file = null;
      pendingFocusId = 'composer-text';
      render();
      break;
    case 'paste-clipboard':
      await readClipboardIntoComposer();
      break;
    case 'send-composer':
      await handleComposerSend();
      break;
    case 'delete-push':
      await handleDeletePush(target.dataset.id);
      break;
    case 'reply-send':
      await handleReplySend(target.dataset.id);
      break;
    case 'reply-retry':
      await handleReplyRetry(target.dataset.id);
      break;
    case 'reply-abandon':
      await handleReplyAbandon(target.dataset.id);
      break;
    case 'copy-text': {
      const push = (appState.pushes || []).find((item) => item.id === target.dataset.id);
      if (!push) break;
      const ok = await copyText(push.body);
      showToast(ok ? 'Texte copié.' : 'Copie impossible.', ok ? 'info' : 'error');
      break;
    }
    case 'copy-notification': {
      const push = (appState.pushes || []).find((item) => item.id === target.dataset.id);
      if (!push) break;
      const ok = await copyText([push.title, push.body].filter(Boolean).join('\n'));
      showToast(ok ? 'Notification copiée.' : 'Copie impossible.', ok ? 'info' : 'error');
      break;
    }
    case 'copy-link': {
      const push = (appState.pushes || []).find((item) => item.id === target.dataset.id);
      if (!push) break;
      const ok = await copyText(push.url || '');
      showToast(ok ? 'Lien copié.' : 'Copie impossible.', ok ? 'info' : 'error');
      break;
    }
    case 'open-link': {
      const url = target.dataset.url;
      if (!isHttpUrl(url)) {
        showToast('Lien invalide.', 'error');
        break;
      }
      try {
        await ext.tabs.create({ url });
      } catch {
        showToast('Impossible d’ouvrir ce lien.', 'error');
      }
      break;
    }
    case 'download-file': {
      const push = (appState.pushes || []).find((item) => item.id === target.dataset.id);
      await handleDownload(push, target);
      break;
    }
    case 'sms-open':
      openThread(target.dataset.address || '');
      break;
    case 'sms-new': {
      const androidDevices = currentAndroidDevices();
      ui.sms.mode = 'new';
      ui.sms.address = null;
      ui.sms.draft = '';
      ui.sms.addressDraft = '';
      ui.sms.target = androidDevices[0]?.id || '';
      ui.sms.sending = false;
      pendingFocusId = 'sms-address';
      render();
      break;
    }
    case 'sms-back':
      ui.sms.mode = 'list';
      ui.sms.address = null;
      ui.sms.draft = '';
      ui.sms.addressDraft = '';
      ui.sms.sending = false;
      render();
      break;
    case 'sms-send':
      await handleSmsSend();
      break;
    case 'rename-device': {
      const device = (appState.devices || []).find((item) => item.id === target.dataset.id);
      if (!device) break;
      ui.devices.renamingId = device.id;
      ui.devices.draft = device.name;
      pendingFocusId = 'rename-input';
      render();
      break;
    }
    case 'rename-cancel':
      ui.devices.renamingId = null;
      ui.devices.draft = '';
      render();
      break;
    case 'rename-save':
      await handleRenameSave();
      break;
    case 'ask-delete-device':
      ui.confirm = { kind: 'delete-device', deviceId: target.dataset.id };
      pendingFocusId = 'confirm-cancel';
      render();
      break;
    default:
      break;
  }
}

function onRootClick(event) {
  const backdrop = event.target.closest('.modal-backdrop');
  if (backdrop && event.target === backdrop) {
    if (backdrop.dataset.backdrop === 'confirm') {
      ui.confirm = null;
    } else {
      resetPasswordForm();
      ui.settingsOpen = false;
    }
    render();
    return;
  }
  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  const action = target.dataset.action;
  if (action !== 'open-link') event.preventDefault();
  void handleActionClick(action, target);
}

function onRootSubmit(event) {
  if (event.target.id === 'auth-form') {
    event.preventDefault();
    void handleAuthSubmit();
  } else if (event.target.id === 'password-form') {
    event.preventDefault();
    void handlePasswordSubmit();
  }
}

function onRootInput(event) {
  const target = event.target;
  const id = target.id;
  if (id === 'auth-server') {
    ui.auth.serverUrl = target.value;
    void saveServerUrl(target.value);
  } else if (id === 'auth-email') ui.auth.email = target.value;
  else if (id === 'auth-password') ui.auth.password = target.value;
  else if (id === 'composer-text') {
    ui.composer.text = target.value;
    autoGrow(target, 140);
  } else if (id === 'sms-draft') {
    ui.sms.draft = target.value;
    autoGrow(target, 110);
  }   else if (id === 'sms-address') ui.sms.addressDraft = target.value;
  else if (id && id.startsWith('reply-input-')) {
    const reply = ensureReply(target.dataset.replyId);
    reply.text = target.value;
    if (reply.error) {
      reply.error = null;
      target.closest('.reply-box')?.querySelector('.reply-feedback.error')?.remove();
    }
  } else if (id === 'password-current' || id === 'password-new' || id === 'password-confirm') {
    const form = ui.passwordForm;
    if (id === 'password-current') form.current = target.value;
    else if (id === 'password-new') form.next = target.value;
    else form.confirm = target.value;
    if (form.error) {
      form.error = null;
      target.closest('.password-form')?.querySelector('.form-error')?.remove();
    }
  } else if (id === 'rename-input') ui.devices.draft = target.value;
  else if (id === 'device-name-input') ui.deviceNameDraft = target.value;
}

function onRootChange(event) {
  const target = event.target;
  const id = target.id;
  if (id === 'auth-server') {
    ui.auth.serverUrl = target.value;
    void saveServerUrl(target.value);
  } else if (id === 'composer-target') {
    ui.composer.target = target.value;
  } else if (id === 'file-input') {
    const file = target.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      showToast('Ce fichier est vide.', 'error');
      target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('Fichier trop volumineux (50 Mo maximum).', 'error');
      target.value = '';
      return;
    }
    ui.composer.file = file;
    pendingFocusId = 'composer-text';
    render();
  } else if (id === 'sms-target' || id === 'sms-thread-target') {
    ui.sms.target = target.value;
    render();
  }
}

function onRootKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  const id = event.target.id;
  if (id === 'composer-text') {
    event.preventDefault();
    void handleComposerSend();
  } else if (id === 'sms-draft') {
    event.preventDefault();
    void handleSmsSend();
  } else if (id === 'sms-address') {
    event.preventDefault();
    document.getElementById('sms-draft')?.focus();
  } else if (id && id.startsWith('reply-input-')) {
    event.preventDefault();
    void handleReplySend(event.target.dataset.replyId);
  } else if (id === 'rename-input') {
    event.preventDefault();
    void handleRenameSave();
  } else if (id === 'device-name-input') {
    event.preventDefault();
    void handleRenameCurrent();
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (ui.confirm) {
    ui.confirm = null;
    render();
  } else if (ui.settingsOpen) {
    resetPasswordForm();
    ui.settingsOpen = false;
    render();
  } else if (ui.devices.renamingId) {
    ui.devices.renamingId = null;
    render();
  }
});

// -----------------------------------------------------------------------------
// Initialisation
// -----------------------------------------------------------------------------
function bindEvents() {
  root.addEventListener('click', onRootClick);
  root.addEventListener('submit', onRootSubmit);
  root.addEventListener('input', onRootInput);
  root.addEventListener('change', onRootChange);
  root.addEventListener('keydown', onRootKeydown);
}

async function init() {
  if (!ext) {
    appEl.classList.add('auth-mode');
    root.innerHTML = `<div class="fatal-screen">${logoMark('large')}<strong>Extension requise</strong><p>Ouvrez cette page depuis l’extension PushBridge dans votre navigateur.</p></div>`;
    return;
  }
  document.body.classList.toggle('tab-mode', IS_TAB_MODE);
  bindEvents();

  if (ext.runtime.onMessage?.addListener) {
    ext.runtime.onMessage.addListener((message) => {
      if (message?.type === 'state' && message.state) {
        const hadToken = Boolean(appState?.config?.hasToken);
        applyState(message.state);
        if (hadToken && !message.state.config.hasToken) {
          resetUiAfterLogout();
        }
        if (!ui.loading) render();
      }
      return undefined;
    });
  }

  if (ext.runtime.connect) {
    try {
      port = ext.runtime.connect({ name: 'popup' });
      if (port?.onDisconnect?.addListener) {
        port.onDisconnect.addListener(() => {
          port = null;
        });
      }
    } catch {
      port = null;
    }
  }

  try {
    const response = await request({ type: 'getState' });
    if (response.state) applyState(response.state);
    ui.loading = false;
    if (appState?.config?.hasToken) {
      applyInitialDeepLink();
    } else if (appState?.config?.serverUrl) {
      ui.auth.serverUrl = appState.config.serverUrl;
    }
    render();
    if (appState?.config?.hasToken) void markSeenQuietly();
  } catch (error) {
    ui.loading = false;
    ui.fatalError = error.message || 'Impossible de contacter le module PushBridge.';
    render();
  }
}

void init();
