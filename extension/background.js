/* global browser, chrome, importScripts */
'use strict';

// Le service worker Chrome / Edge charge env.js et app-colors.js ici ; la page
// de fond Firefox les charge déjà avant ce fichier (voir manifest.json).
if (typeof importScripts === 'function') {
  importScripts('env.js', 'app-colors.js');
}

// env.js fournit l’espace de noms et le type de navigateur : `browser` sous
// Firefox, `chrome` sous Chrome / Edge.
const env = globalThis.PushBridgeEnv;
const IS_FIREFOX = env.isFirefox;
const ext = env.ext;
const actionApi = env.actionApi;
const VERSION = '1.1.0';
const MAX_CACHED_PUSHES = 100;
const DEFAULT_SETTINGS = { popup: true };
const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 30000;
// Inférieur à 30 s : chaque ping maintient le service worker Chrome / Edge éveillé.
const HEARTBEAT_MS = 20000;
const HEARTBEAT_TIMEOUT_MS = 65000;
const ALERT_DURATION_MS = 3000;

function appAccentFor(push) {
  try {
    return globalThis.PushBridgeColors ? globalThis.PushBridgeColors.accentForPush(push) : null;
  } catch {
    return null;
  }
}

const state = {
  config: { serverUrl: '', token: '', user: null, device: null },
  devices: [],
  pushes: [],
  settings: { ...DEFAULT_SETTINGS },
  lastSeenAt: 0,
  connection: { status: 'disconnected', error: null },
};

let socket = null;
let reconnectTimer = null;
let reconnectDelay = RECONNECT_MIN_MS;
let heartbeatTimer = null;
let lastPongAt = 0;
let lastSyncAt = 0;
let notifAlert = null;
let alertQueue = Promise.resolve();
const openPopups = new Set();
let initPromise = Promise.resolve();

// -----------------------------------------------------------------------------
// Persistance et état public
// -----------------------------------------------------------------------------
async function loadState() {
  const stored = await ext.storage.local.get([
    'config',
    'devices',
    'pushes',
    'settings',
    'lastSeenAt',
  ]);
  if (stored.config && typeof stored.config === 'object') {
    state.config = {
      serverUrl: typeof stored.config.serverUrl === 'string' ? stored.config.serverUrl : '',
      token: typeof stored.config.token === 'string' ? stored.config.token : '',
      user: stored.config.user || null,
      device: stored.config.device || null,
    };
  }
  state.devices = Array.isArray(stored.devices) ? stored.devices : [];
  state.pushes = Array.isArray(stored.pushes) ? stored.pushes : [];
  state.settings = { popup: stored.settings?.popup !== false };
  state.lastSeenAt = Number.isFinite(stored.lastSeenAt) ? stored.lastSeenAt : 0;
  state.connection = {
    status: state.config.token ? 'connecting' : 'disconnected',
    error: null,
  };
}

async function persist(keys) {
  const payload = {};
  for (const key of keys) payload[key] = state[key];
  try {
    await ext.storage.local.set(payload);
  } catch (error) {
    console.warn('[PushBridge] Sauvegarde locale impossible :', error);
  }
}

function computeUnread() {
  const myDeviceId = state.config.device?.id || null;
  return state.pushes.filter((push) => {
    // Les réponses ne s’affichent pas comme cartes dans le Flux : elles ne
    // comptent pas comme non lues.
    if (push.type === 'reply') return false;
    if (push.sourceDevice?.id === myDeviceId) return false;
    return Date.parse(push.createdAt) > state.lastSeenAt;
  }).length;
}

function publicState() {
  return {
    version: VERSION,
    config: {
      serverUrl: state.config.serverUrl,
      user: state.config.user,
      device: state.config.device,
      hasToken: Boolean(state.config.token),
    },
    connection: { ...state.connection },
    devices: state.devices,
    pushes: state.pushes,
    settings: { ...state.settings },
    lastSeenAt: state.lastSeenAt,
    unreadCount: computeUnread(),
  };
}

function broadcastState() {
  ext.runtime.sendMessage({ type: 'state', state: publicState() }).catch(() => {});
}

function setConnection(status, error = null) {
  if (state.connection.status === status && state.connection.error === error) return;
  state.connection = { status, error };
  broadcastState();
}

async function updateBadge() {
  const unread = computeUnread();
  try {
    await actionApi.setBadgeBackgroundColor({ color: '#5B5BF7' });
    await actionApi.setBadgeText({
      text: !state.config.token ? '' : unread > 99 ? '99+' : unread > 0 ? String(unread) : '',
    });
  } catch {
    // Badge is cosmetic.
  }
}

function newestPushTimestamp() {
  return state.pushes.reduce((max, push) => {
    const time = Date.parse(push.createdAt);
    return Number.isFinite(time) ? Math.max(max, time) : max;
  }, 0);
}

async function markSeen({ broadcast = true } = {}) {
  // Include the newest push so that a small clock skew cannot leave items unread.
  state.lastSeenAt = Math.max(Date.now(), newestPushTimestamp());
  await persist(['lastSeenAt']);
  await updateBadge();
  if (broadcast) broadcastState();
}

// -----------------------------------------------------------------------------
// Utilitaires réseau
// -----------------------------------------------------------------------------
function normalizeServerUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) throw new Error("L'adresse du serveur est requise.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `http://${raw}`;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("L'adresse du serveur est invalide.");
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Le serveur doit utiliser http:// ou https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error("L'adresse du serveur ne doit pas contenir d'identifiants.");
  }
  const pathname = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${pathname}`;
}

function wsUrlFor(serverUrl) {
  const parsed = new URL(serverUrl);
  parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/ws`;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function api(
  route,
  { method = 'GET', body, token = state.config.token, serverUrl = state.config.serverUrl } = {},
) {
  const base = normalizeServerUrl(serverUrl);
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const options = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${base}${route}`, options);
  } catch {
    const error = new Error('Serveur injoignable. Vérifiez l’adresse et votre connexion.');
    error.code = 'network';
    throw error;
  }

  if (response.status === 204) return null;
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = new Error(data?.error || `Erreur du serveur (${response.status}).`);
    error.status = response.status;
    error.code = data?.code || null;
    if (response.status === 401 && token && token === state.config.token) {
      void handleSessionExpired();
    }
    throw error;
  }
  return data;
}

// -----------------------------------------------------------------------------
// Texte des envois
// -----------------------------------------------------------------------------
// Types d’envoi dont le titre et le message suivent un format propre.
const PUSH_TEXT_TYPES = ['link', 'clipboard', 'file', 'sms', 'note', 'notification', 'reply'];

// Titre et message d’un envoi, selon son type, pour l’alerte dans la page.
// Pour un type inconnu, `fallbackType` choisit le format de repli (« note » ou
// « notification »).
function pushTitleMessage(push, fallbackType = 'note') {
  const source = push.sourceDevice?.name || 'Appareil';
  const appName = push.meta?.appName || '';
  let type = push.type;
  if (!PUSH_TEXT_TYPES.includes(type)) type = fallbackType;
  switch (type) {
    case 'link':
      return {
        title: push.title || `Lien · ${source}`,
        message: push.url || push.body || 'Nouveau lien',
      };
    case 'clipboard':
      return { title: `Presse-papiers · ${source}`, message: push.body || 'Texte copié' };
    case 'file':
      return {
        title: `Fichier · ${source}`,
        message: push.file?.name || 'Nouveau fichier',
      };
    case 'sms':
      return {
        title: `SMS de ${push.meta?.address || source}`,
        message: push.body || 'Nouveau message',
      };
    case 'notification':
      return {
        title: push.title || appName || `Notification · ${source}`,
        message: push.body || (appName ? `Depuis ${appName}` : 'Nouvelle notification'),
      };
    case 'reply':
      return {
        title: push.title || 'Réponse',
        message: push.body || 'Réponse envoyée',
      };
    case 'note':
    default:
      return {
        title: push.title || `Note · ${source}`,
        message: push.body || 'Nouvelle note',
      };
  }
}

// Alerte à l’écran : une petite alerte s’affiche dans le coin droit de la page
// web active pendant 3 secondes. Elle est dessinée dans la page par un script
// de contenu : elle ne prend jamais le premier plan et reste devant la page.
// La réponse directe ne se fait pas dans l’alerte (trop courte) mais dans la
// liste Flux de l’extension (fenêtre ou onglet), sans limite de temps.
// Toutes les opérations passent par une file unique pour ne jamais en afficher deux.
function alertQueueRun(fn) {
  const task = alertQueue.then(fn);
  alertQueue = task.catch(() => {});
  return task;
}

function alertTime(iso) {
  const date = new Date(iso);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  try {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(safe);
  } catch {
    return '';
  }
}

function alertIsHttpUrl(value) {
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function alertKindLabel(push) {
  const labels = {
    note: 'Note',
    link: 'Lien',
    clipboard: 'Presse-papiers',
    file: 'Fichier',
    notification: push.meta?.appName ? `Notification · ${push.meta.appName}` : 'Notification',
    sms: 'SMS',
    reply: push.meta?.appName ? `Réponse · ${push.meta.appName}` : 'Réponse',
  };
  return labels[push.type] || 'Envoi';
}

function alertTextFor(push) {
  const lines = [];
  if (push.title) lines.push(push.title);
  if (push.type === 'link' && push.url && push.url !== push.body) lines.push(push.url);
  if (push.body) lines.push(push.body);
  return lines.join('\n').trim();
}

// Réponse directe possible depuis le Flux de l’extension : une notification
// miroir dont l’application d’origine accepte une réponse (téléphone Android en
// ligne). Les SMS se répondent dans l’onglet SMS, pas par ce chemin.
function replyTarget(push) {
  if (!push || push.id === 'demo') return null;
  const source = push.sourceDevice || {};
  if (source.kind !== 'android' || !source.id) return null;
  if (push.type === 'notification' && push.meta?.canReply === true) {
    const device = state.devices.find((item) => item.id === source.id);
    if (device && device.online === false) return null;
    const appName = String(push.meta?.appName || '').trim();
    return {
      kind: 'notification',
      targetDeviceId: source.id,
      appName,
      label: appName ? `Répondre à ${appName}…` : 'Répondre…',
    };
  }
  return null;
}

function alertPayload(push) {
  const source = push.sourceDevice?.name || 'Appareil';
  const appName = push.meta?.appName || '';
  const { title, message } = pushTitleMessage(push, 'notification');
  const isDemo = push.id === 'demo';
  const timeText = isDemo ? '' : alertTime(push.createdAt);
  const isLink = push.type === 'link' && alertIsHttpUrl(push.url);
  const connected = state.connection?.status === 'connected';
  return {
    id: push.id,
    demo: isDemo,
    type: push.type || 'note',
    subtitle: isDemo ? 'Aperçu' : `Alerte · ${timeText}`,
    badge: push.type === 'notification' && appName ? appName : alertKindLabel(push),
    accent: isDemo ? null : appAccentFor(push),
    source,
    timeText,
    title,
    message,
    extra: push.type === 'link' && push.body && push.body !== message ? push.body : '',
    mainAction: isDemo ? 'feed' : isLink ? 'link' : 'open',
    url: isLink ? push.url : '',
    copyText: alertTextFor(push),
    connected,
    footText: isDemo
      ? 'Ceci est un aperçu de la fenêtre d’alerte.'
      : connected
        ? 'Connecté à votre serveur'
        : 'Hors ligne — reconnexion en cours',
  };
}

function demoAlertPush() {
  return {
    id: 'demo',
    type: 'notification',
    title: 'PushBridge',
    body: 'Les fenêtres d’alerte fonctionnent. Chaque notification entrante s’affichera ici.',
    meta: { appName: 'Aperçu' },
    sourceDevice: { id: 'demo', name: 'PushBridge', kind: env.selfKind() },
    createdAt: new Date().toISOString(),
  };
}

async function alertActiveTab() {
  try {
    const win = await ext.windows.getLastFocused({ windowTypes: ['normal'] });
    if (!win || win.id == null) return null;
    const tabs = await ext.tabs.query({ active: true, windowId: win.id });
    return tabs && tabs[0] ? tabs[0] : null;
  } catch {
    return null;
  }
}

async function alertSend(tabId, message) {
  if (tabId == null) return false;
  try {
    await ext.tabs.sendMessage(tabId, message);
    return true;
  } catch {
    return false;
  }
}

async function closeNotificationWindowNow() {
  const current = notifAlert;
  notifAlert = null;
  if (current?.timer) clearTimeout(current.timer);
  if (current?.tabId != null) {
    await alertSend(current.tabId, { type: 'pushbridgeAlert', action: 'hide' });
  }
}

function closeNotificationWindow() {
  return alertQueueRun(() => closeNotificationWindowNow());
}

// À appeler uniquement depuis une tâche déjà placée dans la file (alertQueueRun).
async function presentAlertNow(alert, tabId, duration) {
  if (tabId == null) return false;
  const shown = await alertSend(tabId, {
    type: 'pushbridgeAlert',
    action: 'show',
    alert,
    durationMs: duration,
  });
  if (!shown) return false;
  const previous = notifAlert;
  if (previous?.timer) clearTimeout(previous.timer);
  if (previous && previous.tabId !== tabId) {
    await alertSend(previous.tabId, { type: 'pushbridgeAlert', action: 'hide' });
  }
  const entry = { tabId, pushId: alert.id, alert, expiresAt: Date.now() + duration, timer: null };
  entry.timer = setTimeout(() => {
    if (notifAlert !== entry) return;
    void alertQueueRun(() => closeNotificationWindowNow());
  }, duration);
  notifAlert = entry;
  return true;
}

function showAlertNow(push) {
  return alertQueueRun(async () => {
    const tab = await alertActiveTab();
    return presentAlertNow(alertPayload(push), tab?.id ?? null, ALERT_DURATION_MS);
  });
}

function moveAlertToActiveTab() {
  return alertQueueRun(async () => {
    const current = notifAlert;
    if (!current) return;
    const remaining = current.expiresAt - Date.now();
    if (remaining < 80) return;
    const tab = await alertActiveTab();
    if (!tab || tab.id == null || tab.id === current.tabId) return;
    await presentAlertNow(current.alert, tab.id, remaining);
  });
}

async function handleAlertAction(message) {
  const action = typeof message.action === 'string' ? message.action : '';
  if (action === 'close') {
    await closeNotificationWindow();
    return { ok: true };
  }
  // L’alerte peut rester affichée dans la page après le minuteur du fond (survol
  // ou focus) : ses boutons marchent encore grâce aux informations envoyées par
  // l’overlay quand notifAlert a déjà été oublié.
  const alert = notifAlert?.alert || null;
  const pushId = alert?.id || (typeof message.pushId === 'string' ? message.pushId : '');
  const pushType = alert?.type || (typeof message.pushType === 'string' ? message.pushType : '');
  if (!pushId) {
    await closeNotificationWindow();
    return { ok: false, error: 'Alerte déjà fermée.' };
  }
  if (action === 'feed') {
    await closeNotificationWindow();
    await ext.tabs.create({ url: ext.runtime.getURL('popup.html?tab=1') });
    return { ok: true };
  }
  if (action === 'open') {
    const params = new URLSearchParams({ tab: '1', focus: pushId });
    if (pushType === 'sms') params.set('view', 'sms');
    await closeNotificationWindow();
    await ext.tabs.create({ url: ext.runtime.getURL(`popup.html?${params.toString()}`) });
    return { ok: true };
  }
  if (action === 'link') {
    const url = alert?.url || (typeof message.url === 'string' ? message.url : '');
    if (!alertIsHttpUrl(url)) return { ok: false, error: 'Lien invalide.' };
    await closeNotificationWindow();
    await ext.tabs.create({ url });
    return { ok: true };
  }
  return { ok: false, error: 'Action inconnue.' };
}

async function showPushPopup(push) {
  if (!state.settings.popup) return;
  if (!push || push.type === 'reply') return;
  if (push.sourceDevice?.id === state.config.device?.id) return;
  try {
    await showAlertNow(push);
  } catch (error) {
    console.warn('[PushBridge] Alerte impossible :', error);
  }
}

async function handleTestPopup() {
  const shown = await showAlertNow(demoAlertPush());
  if (!shown) {
    throw new Error('Ouvrez une page web (http ou https) pour voir l’alerte.');
  }
}

// Retour visuel court (menu contextuel) : affiché dans l’alerte de la page.
async function showFeedback(title, message) {
  if (!state.settings.popup) return;
  try {
    await showAlertNow({
      id: 'feedback',
      type: 'note',
      title,
      body: message,
      sourceDevice: { id: 'local', name: 'PushBridge', kind: env.selfKind() },
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Le retour visuel est facultatif.
  }
}

// -----------------------------------------------------------------------------
// Cache des envois
// -----------------------------------------------------------------------------
function sortPushes(pushes) {
  return pushes.sort((a, b) => {
    const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (diff !== 0) return diff;
    return String(b.id).localeCompare(String(a.id));
  });
}

async function upsertPush(push, { notify = false } = {}) {
  if (!push || !push.id) return;
  const index = state.pushes.findIndex((item) => item.id === push.id);
  if (index >= 0) {
    state.pushes[index] = push;
  } else {
    state.pushes.unshift(push);
  }
  sortPushes(state.pushes);
  if (state.pushes.length > MAX_CACHED_PUSHES) {
    state.pushes.length = MAX_CACHED_PUSHES;
  }
  await persist(['pushes']);
  await updateBadge();
  broadcastState();
  if (notify) await showPushPopup(push);
}

async function removePush(pushId) {
  const before = state.pushes.length;
  state.pushes = state.pushes.filter((push) => push.id !== pushId);
  if (state.pushes.length === before) return;
  await persist(['pushes']);
  await updateBadge();
  if (notifAlert?.pushId === pushId) {
    await closeNotificationWindow();
  }
  broadcastState();
}

async function refreshAll({ silent = false } = {}) {
  if (!state.config.token) return;
  try {
    const [me, history] = await Promise.all([
      api('/api/me'),
      api('/api/pushes?limit=100'),
    ]);
    state.config.user = me.user;
    state.config.device = me.device;
    state.devices = me.devices || [];
    const previousPushIds = new Set(state.pushes.map((push) => push.id));
    state.pushes = sortPushes(history.pushes || []).slice(0, MAX_CACHED_PUSHES);
    const alertPushId = notifAlert?.pushId || null;
    if (
      alertPushId &&
      previousPushIds.has(alertPushId) &&
      !state.pushes.some((push) => push.id === alertPushId)
    ) {
      await closeNotificationWindow();
    }
    lastSyncAt = Date.now();
    await persist(['config', 'devices', 'pushes']);
    await updateBadge();
    broadcastState();
  } catch (error) {
    if (!silent) throw error;
  }
}

async function refreshDevices() {
  if (!state.config.token) return;
  const result = await api('/api/devices');
  state.devices = result.devices || [];
  await persist(['devices']);
  broadcastState();
}

// -----------------------------------------------------------------------------
// WebSocket
// -----------------------------------------------------------------------------
function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function startHeartbeat(ws) {
  stopHeartbeat();
  lastPongAt = Date.now();
  heartbeatTimer = setInterval(() => {
    if (socket !== ws || ws.readyState !== WebSocket.OPEN) return;
    if (Date.now() - lastPongAt > HEARTBEAT_TIMEOUT_MS) {
      try {
        ws.close();
      } catch {
        // onclose handles reconnection.
      }
      return;
    }
    try {
      ws.send(JSON.stringify({ type: 'ping' }));
    } catch {
      // onclose handles reconnection.
    }
  }, HEARTBEAT_MS);
}

function scheduleReconnect() {
  if (reconnectTimer || !state.config.token) return;
  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSocket();
  }, delay);
}

function disconnectSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  stopHeartbeat();
  if (socket) {
    const old = socket;
    socket = null;
    old.onopen = null;
    old.onmessage = null;
    old.onclose = null;
    old.onerror = null;
    try {
      old.close();
    } catch {
      // Ignore.
    }
  }
}

function connectSocket() {
  if (!state.config.token || !state.config.serverUrl) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  let ws;
  try {
    ws = new WebSocket(wsUrlFor(state.config.serverUrl));
  } catch {
    setConnection('offline', 'Adresse du serveur invalide.');
    return;
  }
  socket = ws;
  setConnection('connecting');

  ws.onopen = () => {
    if (socket !== ws) return;
    try {
      ws.send(JSON.stringify({ type: 'auth', token: state.config.token }));
    } catch {
      // onclose handles reconnection.
    }
  };

  ws.onmessage = (event) => {
    if (socket !== ws) return;
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;

    switch (message.type) {
      case 'ready':
        reconnectDelay = RECONNECT_MIN_MS;
        setConnection('connected');
        startHeartbeat(ws);
        refreshAll({ silent: true }).catch(() => {});
        break;
      case 'pong':
        lastPongAt = Date.now();
        break;
      case 'push':
        if (openPopups.size > 0) {
          const pushTime = Date.parse(message.push?.createdAt);
          state.lastSeenAt = Math.max(Date.now(), Number.isFinite(pushTime) ? pushTime : 0);
          void persist(['lastSeenAt']);
        }
        void upsertPush(message.push, { notify: true });
        break;
      case 'push_updated':
        void upsertPush(message.push, { notify: false });
        break;
      case 'push_deleted':
        void removePush(message.id);
        break;
      case 'devices_changed':
        refreshDevices().catch(() => {});
        break;
      case 'presence': {
        const device = state.devices.find((item) => item.id === message.deviceId);
        if (device) {
          device.online = Boolean(message.online);
          void persist(['devices']);
          broadcastState();
        } else {
          // Appareil inconnu (nouvel appareil connecté) : rafraîchir la liste.
          refreshDevices().catch(() => {});
        }
        break;
      }
      case 'error':
        if (message.code === 'unauthorized' || message.code === 'auth_timeout') {
          void handleSessionExpired();
        }
        break;
      default:
        break;
    }
  };

  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    stopHeartbeat();
    if (state.config.token) {
      setConnection('offline', 'Connexion interrompue. Reconnexion…');
      scheduleReconnect();
    } else {
      setConnection('disconnected');
    }
  };

  ws.onerror = () => {
    // onclose handles reconnection.
  };
}

// -----------------------------------------------------------------------------
// Session et actions
// -----------------------------------------------------------------------------
async function getDeviceName() {
  let os = 'PC';
  try {
    const info = await ext.runtime.getPlatformInfo();
    const names = {
      win: 'Windows',
      mac: 'macOS',
      linux: 'Linux',
      android: 'Android',
      cros: 'ChromeOS',
      openbsd: 'BSD',
      fuchsia: 'Fuchsia',
    };
    os = names[info.os] || info.os || 'PC';
  } catch {
    // Keep the generic name.
  }
  return `${env.browserFamily()} sur ${os}`;
}

async function resetLocalSession(errorMessage = null) {
  disconnectSocket();
  state.config = {
    serverUrl: state.config.serverUrl,
    token: '',
    user: null,
    device: null,
  };
  state.devices = [];
  state.pushes = [];
  state.lastSeenAt = 0;
  state.connection = { status: 'disconnected', error: errorMessage };
  await persist(['config', 'devices', 'pushes', 'lastSeenAt']);
  await updateBadge();
  broadcastState();
}

async function handleSessionExpired() {
  if (!state.config.token) return;
  await resetLocalSession('Session expirée. Reconnectez-vous.');
}

async function handleAuth({ mode, serverUrl, email, password }) {
  const normalizedUrl = normalizeServerUrl(serverUrl);
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error("L'adresse e-mail est requise.");
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
  }

  const deviceName = await getDeviceName();
  const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
  const result = await api(endpoint, {
    method: 'POST',
    token: null,
    serverUrl: normalizedUrl,
    body: {
      email: cleanEmail,
      password,
      deviceName,
      deviceKind: env.selfKind(),
      deviceModel: navigator.userAgent.slice(0, 80),
    },
  });

  disconnectSocket();
  state.config = {
    serverUrl: normalizedUrl,
    token: result.token,
    user: result.user,
    device: result.device,
  };
  state.devices = [];
  state.pushes = [];
  state.lastSeenAt = Date.now();
  state.connection = { status: 'connecting', error: null };
  reconnectDelay = RECONNECT_MIN_MS;
  await persist(['config', 'devices', 'pushes', 'lastSeenAt']);
  await updateBadge();
  broadcastState();
  connectSocket();
  refreshAll({ silent: true }).catch(() => {});
  return publicState();
}

async function handleLogout() {
  if (state.config.token) {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // Local logout still proceeds if the server is unreachable.
    }
  }
  await resetLocalSession();
  return publicState();
}

async function handleChangePassword({ currentPassword, newPassword } = {}) {
  if (!state.config.token) throw new Error('Connectez-vous pour changer votre mot de passe.');
  const current = typeof currentPassword === 'string' ? currentPassword : '';
  const next = typeof newPassword === 'string' ? newPassword : '';
  if (!current) throw new Error('Indiquez votre mot de passe actuel.');
  if (next.length < 8 || next.length > 200) {
    throw new Error('Le nouveau mot de passe doit contenir entre 8 et 200 caractères.');
  }
  if (next === current) throw new Error('Le nouveau mot de passe doit être différent de l’actuel.');
  await api('/api/auth/change-password', {
    method: 'POST',
    body: { currentPassword: current, newPassword: next },
  });
  return publicState();
}

async function handleSendPush(payload) {
  if (!state.config.token) throw new Error('Connectez-vous pour envoyer un élément.');
  const body = { ...payload };
  if (body.type === 'link' && !isHttpUrl(body.url)) {
    throw new Error('Seuls les liens http et https sont acceptés.');
  }
  const result = await api('/api/pushes', { method: 'POST', body });
  if (openPopups.size > 0) {
    state.lastSeenAt = Date.now();
    await persist(['lastSeenAt']);
  }
  await upsertPush(result.push, { notify: false });
  return result.push;
}

// Réponse envoyée directement depuis la liste Flux de l’extension.
async function handlePushReply({ pushId, text } = {}) {
  if (!state.config.token) throw new Error('Connectez-vous pour répondre.');
  const clean = String(text ?? '').trim();
  if (!clean) throw new Error('Écrivez une réponse.');
  if (clean.length > 4000) throw new Error('Réponse trop longue (4000 caractères maximum).');
  const source = state.pushes.find((push) => push.id === pushId);
  if (!source) throw new Error('Notification introuvable.');
  const target = replyTarget(source);
  if (!target) {
    if (source.type === 'notification' && source.meta?.canReply === true) {
      throw new Error('Téléphone hors ligne : réessayez dans un instant.');
    }
    throw new Error('Cet envoi ne peut pas recevoir de réponse.');
  }

  const payload = {
    type: 'reply',
    body: clean,
    targetDeviceId: target.targetDeviceId,
    meta: {
      replyTo: source.id,
      notificationKey: String(source.meta?.notificationKey || ''),
      appName: target.appName,
    },
  };
  const result = await api('/api/pushes', { method: 'POST', body: payload });
  if (openPopups.size > 0) {
    state.lastSeenAt = Date.now();
    await persist(['lastSeenAt']);
  }
  await upsertPush(result.push, { notify: false });
  return { push: result.push, kind: target.kind };
}

// Annule une réponse encore en attente (abandon ou nouvelle tentative depuis le
// Flux) : le téléphone ne l’enverra pas s’il se reconnecte plus tard.
async function handlePushReplyCancel({ pushId, error } = {}) {
  if (!state.config.token) throw new Error('Connectez-vous pour gérer les réponses.');
  const push = state.pushes.find((item) => item.id === pushId);
  if (!push) throw new Error('Réponse introuvable.');
  if (push.type !== 'reply') throw new Error('Cet envoi n’est pas une réponse.');
  if ((push.meta?.replyStatus || 'pending') !== 'pending') return { push };
  // Même texte par défaut que REPLY_CANCEL_REASON dans popup.js.
  const reason = String(error || '').trim().slice(0, 300) || 'Réponse annulée depuis le PC.';
  const result = await api(`/api/pushes/${encodeURIComponent(pushId)}/reply-status`, {
    method: 'POST',
    body: { status: 'failed', error: reason },
  });
  await upsertPush(result.push, { notify: false });
  return { push: result.push };
}

async function handleDeletePush(pushId) {
  if (!state.config.token) throw new Error('Connectez-vous pour gérer les envois.');
  await api(`/api/pushes/${encodeURIComponent(pushId)}`, { method: 'DELETE' });
  await removePush(pushId);
}

async function handleDownloadFile({ fileId, name }) {
  if (!state.config.token) throw new Error('Connectez-vous pour télécharger un fichier.');
  // Chrome / Edge : le service worker n’a pas URL.createObjectURL ; le popup
  // télécharge lui-même le fichier (downloadFileInPage dans popup.js).
  if (typeof URL.createObjectURL !== 'function') {
    throw new Error('Téléchargement à effectuer depuis la fenêtre de l’extension.');
  }
  let blob;
  try {
    blob = await env.fetchFileBlob({
      serverUrl: normalizeServerUrl(state.config.serverUrl),
      token: state.config.token,
      fileId,
    });
  } catch (error) {
    if (error.status === 401) void handleSessionExpired();
    throw error;
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const downloadId = await ext.downloads.download({
      url: objectUrl,
      filename: env.sanitizeDownloadName(name),
      saveAs: false,
      conflictAction: 'uniquify',
    });
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    return { downloadId };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw new Error(`Téléchargement impossible : ${error.message || 'erreur inconnue'}`);
  }
}

async function handleRenameDevice({ deviceId, name }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error("Le nom de l'appareil est requis.");
  const result = await api(`/api/devices/${encodeURIComponent(deviceId)}`, {
    method: 'PATCH',
    body: { name: cleanName },
  });
  const index = state.devices.findIndex((device) => device.id === deviceId);
  if (index >= 0) state.devices[index] = result.device;
  if (state.config.device?.id === deviceId) {
    state.config.device = { ...state.config.device, ...result.device };
  }
  await persist(['devices', 'config']);
  broadcastState();
  return publicState();
}

async function handleDeleteDevice({ deviceId }) {
  await api(`/api/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
  if (state.config.device?.id === deviceId) {
    await resetLocalSession();
    return publicState();
  }
  await refreshDevices();
  return publicState();
}

async function handleUpdateSettings(patch) {
  const next = { ...state.settings };
  if (typeof patch?.popup === 'boolean') next.popup = patch.popup;
  state.settings = next;
  await persist(['settings']);
  broadcastState();
  return publicState();
}

let serverUrlSaveChain = Promise.resolve();

function handleSaveServerUrl({ serverUrl } = {}) {
  if (state.config.token) return Promise.resolve(publicState());
  let next;
  try {
    next = normalizeServerUrl(serverUrl);
  } catch {
    return Promise.resolve(publicState());
  }
  if (state.config.serverUrl === next) return Promise.resolve(publicState());
  state.config = { ...state.config, serverUrl: next };
  serverUrlSaveChain = serverUrlSaveChain.then(() => persist(['config']));
  return serverUrlSaveChain.then(() => publicState());
}

// -----------------------------------------------------------------------------
// Messages venant du popup
// -----------------------------------------------------------------------------
async function handleMessage(message) {
  try {
    await initPromise;
    switch (message.type) {
      case 'getState':
        return { ok: true, state: publicState() };
      case 'saveServerUrl': {
        const next = await handleSaveServerUrl(message);
        return { ok: true, state: next };
      }
      case 'auth': {
        const next = await handleAuth(message);
        return { ok: true, state: next };
      }
      case 'logout': {
        const next = await handleLogout();
        return { ok: true, state: next };
      }
      case 'changePassword': {
        const next = await handleChangePassword(message);
        return { ok: true, state: next };
      }
      case 'refresh': {
        await refreshAll();
        return { ok: true, state: publicState() };
      }
      case 'markSeen': {
        await markSeen();
        return { ok: true, state: publicState() };
      }
      case 'sendPush': {
        const push = await handleSendPush(message.payload || {});
        return { ok: true, push, state: publicState() };
      }
      case 'deletePush': {
        await handleDeletePush(message.pushId);
        return { ok: true, state: publicState() };
      }
      case 'replyPush': {
        const result = await handlePushReply(message);
        return { ok: true, ...result, state: publicState() };
      }
      case 'cancelReply': {
        const result = await handlePushReplyCancel(message);
        return { ok: true, ...result, state: publicState() };
      }
      case 'downloadFile': {
        const result = await handleDownloadFile(message);
        return { ok: true, ...result };
      }
      case 'updateSettings': {
        const next = await handleUpdateSettings(message.patch || {});
        return { ok: true, state: next };
      }
      case 'renameDevice': {
        const next = await handleRenameDevice(message);
        return { ok: true, state: next };
      }
      case 'deleteDevice': {
        const next = await handleDeleteDevice(message);
        return { ok: true, state: next };
      }
      case 'testPopup': {
        await handleTestPopup();
        return { ok: true };
      }
      case 'alertAction': {
        return await handleAlertAction(message);
      }
      case 'openTab': {
        await ext.tabs.create({ url: ext.runtime.getURL('popup.html?tab=1') });
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Action inconnue.' };
    }
  } catch (error) {
    return {
      ok: false,
      error: error?.message || 'Une erreur est survenue.',
      status: error?.status || null,
      code: error?.code || null,
    };
  }
}

ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
    return undefined;
  }
  if (IS_FIREFOX) return handleMessage(message);
  // Chrome / Edge : réponse asynchrone par sendResponse, compatible avec toutes
  // les versions qui prennent en charge le service worker (Chrome 116+).
  handleMessage(message).then(
    (response) => {
      try {
        sendResponse(response);
      } catch {
        // Canal déjà fermé par l’appelant.
      }
    },
    (error) => {
      try {
        sendResponse({ ok: false, error: error?.message || 'Une erreur est survenue.' });
      } catch {
        // Canal déjà fermé par l’appelant.
      }
    },
  );
  return true;
});

ext.runtime.onConnect.addListener((port) => {
  if (port.name !== 'popup') return;
  openPopups.add(port);
  void initPromise.then(() => markSeen());
  port.onDisconnect.addListener(() => {
    openPopups.delete(port);
  });
});

ext.tabs.onActivated.addListener(() => {
  void moveAlertToActiveTab();
});
ext.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== ext.windows.WINDOW_ID_NONE) void moveAlertToActiveTab();
});

// -----------------------------------------------------------------------------
// Menu contextuel
// -----------------------------------------------------------------------------
function removeAllContextMenus() {
  if (IS_FIREFOX) {
    return Promise.resolve(ext.contextMenus.removeAll()).catch(() => {});
  }
  // Chrome 116–122 ne renvoie pas de promesse pour removeAll : le rappel
  // fonctionne sur toutes les versions.
  return new Promise((resolve) => {
    try {
      ext.contextMenus.removeAll(() => resolve());
    } catch {
      resolve();
    }
  });
}

function createContextMenu(options) {
  try {
    if (IS_FIREFOX) {
      ext.contextMenus.create(options);
    } else {
      ext.contextMenus.create(options, () => {
        // Lire lastError évite un avertissement si le menu existe déjà.
        void ext.runtime.lastError;
      });
    }
  } catch (error) {
    console.warn('[PushBridge] Menu contextuel impossible :', error);
  }
}

// Les appels sont enchaînés : init, onInstalled et onStartup peuvent se suivre
// de près sans créer deux fois le même menu.
let menuSetupChain = Promise.resolve();

function setupContextMenus() {
  const run = async () => {
    try {
      await removeAllContextMenus();
      createContextMenu({
        id: 'pb-selection',
        title: 'Envoyer la sélection à PushBridge',
        contexts: ['selection'],
      });
      createContextMenu({
        id: 'pb-link',
        title: 'Envoyer le lien à PushBridge',
        contexts: ['link'],
      });
      createContextMenu({
        id: 'pb-page',
        title: 'Envoyer la page à PushBridge',
        contexts: ['page'],
      });
    } catch (error) {
      console.warn('[PushBridge] Menus contextuels indisponibles :', error);
    }
  };
  menuSetupChain = menuSetupChain.then(run, run);
  return menuSetupChain;
}

async function handleContextMenuClick(info, tab) {
  if (!state.config.token) {
    await showFeedback('PushBridge', 'Connectez-vous pour envoyer des éléments.');
    await ext.tabs.create({ url: ext.runtime.getURL('popup.html?tab=1') });
    return;
  }

  let payload = null;
  if (info.menuItemId === 'pb-selection') {
    const selection = String(info.selectionText || '').trim();
    if (!selection) return;
    const pageTitle = String(tab?.title || '').trim();
    payload = {
      type: 'note',
      title: pageTitle ? `Sélection — ${pageTitle}`.slice(0, 300) : 'Sélection',
      body: selection.slice(0, 20000),
    };
  } else if (info.menuItemId === 'pb-link') {
    if (!isHttpUrl(info.linkUrl)) {
      await showFeedback('PushBridge', 'Seuls les liens http et https sont acceptés.');
      return;
    }
    payload = {
      type: 'link',
      url: info.linkUrl,
      title: String(tab?.title || '').slice(0, 300),
    };
  } else if (info.menuItemId === 'pb-page') {
    const url = info.pageUrl || tab?.url;
    if (!isHttpUrl(url)) {
      await showFeedback('PushBridge', 'Cette page ne peut pas être envoyée.');
      return;
    }
    payload = {
      type: 'link',
      url,
      title: String(tab?.title || '').slice(0, 300),
    };
  }

  if (!payload) return;
  try {
    await handleSendPush(payload);
    await showFeedback('PushBridge', 'Envoyé sur vos appareils.');
  } catch (error) {
    await showFeedback('PushBridge', error.message || 'Envoi impossible.');
  }
}

ext.contextMenus.onClicked.addListener((info, tab) => {
  void initPromise.then(() => handleContextMenuClick(info, tab));
});

// -----------------------------------------------------------------------------
// Cycle de vie
// -----------------------------------------------------------------------------
function handleAlarm(alarm) {
  if (alarm.name !== 'pushbridge-watchdog') return;
  if (!state.config.token) return;
  if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
    connectSocket();
  }
  if (Date.now() - lastSyncAt > 120000) {
    refreshAll({ silent: true }).catch(() => {});
  }
}

ext.alarms.onAlarm.addListener((alarm) => {
  void initPromise.then(() => handleAlarm(alarm));
});

ext.runtime.onInstalled.addListener((details) => {
  void setupContextMenus();
  if (details.reason === 'install') {
    ext.tabs
      .create({ url: ext.runtime.getURL('popup.html?tab=1') })
      .catch(() => {});
  }
});

ext.runtime.onStartup.addListener(() => {
  void setupContextMenus();
  void initPromise.then(() => {
    if (state.config.token) connectSocket();
  });
});

async function init() {
  await loadState();
  await updateBadge();
  void setupContextMenus();
  try {
    await ext.alarms.create('pushbridge-watchdog', { periodInMinutes: 1 });
  } catch {
    // Alarms are a fallback; the persistent WebSocket is the main channel.
  }
  if (state.config.token) {
    connectSocket();
    refreshAll({ silent: true }).catch(() => {});
  }
}

initPromise = init().catch((error) => {
  console.error('[PushBridge] Initialisation impossible :', error);
});
