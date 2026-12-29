import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './auth.js';
import { createStore } from './store.js';
import {
  HttpError,
  cleanMeta,
  normalizeEmail,
  nowMs,
  optionalText,
  parsePositiveInt,
  requiredText,
  sanitizeFileName,
  toIso,
  validateDeviceKind,
  validateDeviceModel,
  validateDeviceName,
  validateHttpUrl,
  validateMime,
  validatePassword,
} from './util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERSION = '1.0.0';
const PUSH_TYPES = ['note', 'link', 'clipboard', 'file', 'notification', 'sms', 'reply'];
const CREATABLE_TYPES = ['note', 'link', 'clipboard', 'notification', 'sms', 'reply'];
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_IP_MAX_ATTEMPTS = 60;
const REGISTER_MAX_ATTEMPTS = 30;
const WS_AUTH_TIMEOUT_MS = 10_000;
const WS_HEARTBEAT_MS = 30_000;

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function queryString(value) {
  return typeof value === 'string' ? value : '';
}

function contentDisposition(fileName) {
  const fallback =
    fileName
      .normalize('NFKD')
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\]/g, '_')
      .trim() || 'fichier';
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function isPushVisibleTo(push, deviceId) {
  return (
    !push.targetDeviceId ||
    push.targetDeviceId === deviceId ||
    push.sourceDevice.id === deviceId
  );
}

export function createPushBridgeServer(options = {}) {
  const dataDir = options.dataDir || path.resolve(__dirname, '..', 'data');
  const maxFileSize = options.maxFileSize || 50 * 1024 * 1024;
  const logger = options.logger || console;

  const store = createStore({ dataDir });
  const app = express();
  app.disable('x-powered-by');

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const connections = new Set();
  const authAttempts = new Map();

  // ---------------------------------------------------------------------------
  // Rate limiting for authentication endpoints (in memory, per process).
  // ---------------------------------------------------------------------------
  function pruneAuthAttempts() {
    if (authAttempts.size < 5000) return;
    const timestamp = Date.now();
    for (const [key, entry] of authAttempts) {
      if (entry.resetAt <= timestamp) authAttempts.delete(key);
    }
  }

  function assertAuthRate(key, max) {
    pruneAuthAttempts();
    const timestamp = Date.now();
    const entry = authAttempts.get(key);
    if (!entry || entry.resetAt <= timestamp) return;
    if (entry.count >= max) {
      throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.', 'rate_limited');
    }
  }

  function recordAuthAttempt(key) {
    const timestamp = Date.now();
    const entry = authAttempts.get(key);
    if (!entry || entry.resetAt <= timestamp) {
      authAttempts.set(key, { count: 1, resetAt: timestamp + AUTH_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }

  function clearAuthAttempts(key) {
    authAttempts.delete(key);
  }

  // ---------------------------------------------------------------------------
  // WebSocket helpers.
  // ---------------------------------------------------------------------------
  function sendJson(ws, payload) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // The close handler cleans up dead sockets.
    }
  }

  function isDeviceOnline(deviceId) {
    for (const ws of connections) {
      if (ws.meta?.deviceId === deviceId) return true;
    }
    return false;
  }

  function onlineDeviceIds(userId) {
    const ids = new Set();
    for (const ws of connections) {
      if (ws.meta?.userId === userId) ids.add(ws.meta.deviceId);
    }
    return [...ids];
  }

  function broadcastToUser(userId, payload, predicate = null) {
    for (const ws of connections) {
      if (ws.meta?.userId !== userId) continue;
      if (predicate && !predicate(ws)) continue;
      sendJson(ws, payload);
    }
  }

  function broadcastPush(userId, push, eventType = 'push') {
    broadcastToUser(
      userId,
      { type: eventType, push },
      (ws) => isPushVisibleTo(push, ws.meta.deviceId),
    );
  }

  function closeSockets(predicate, code = 4001, reason = 'session_revoked') {
    for (const ws of [...connections]) {
      if (!predicate(ws)) continue;
      try {
        ws.close(code, reason);
      } catch {
        ws.terminate();
      }
    }
  }

  function presentDevice(device, currentDeviceId) {
    return {
      ...device,
      online: isDeviceOnline(device.id),
      current: device.id === currentDeviceId,
    };
  }

  function devicesFor(userId, currentDeviceId) {
    return store.listDevices(userId).map((device) => presentDevice(device, currentDeviceId));
  }

  // ---------------------------------------------------------------------------
  // HTTP middleware.
  // ---------------------------------------------------------------------------
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      next(new HttpError(401, 'Authentification requise.', 'unauthorized'));
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const session = store.findSession(token);
    if (!session) {
      next(new HttpError(401, 'Session expirée. Reconnectez-vous.', 'unauthorized'));
      return;
    }
    store.touchSession(session.tokenHash, session.device.id);
    req.auth = {
      tokenHash: session.tokenHash,
      user: session.user,
      device: session.device,
    };
    next();
  }

  // ---------------------------------------------------------------------------
  // Public routes.
  // ---------------------------------------------------------------------------
  app.get('/', (req, res) => {
    res.json({
      name: 'PushBridge',
      version: VERSION,
      api: '/api',
      health: '/api/health',
      websocket: '/ws',
    });
  });

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      name: 'PushBridge',
      version: VERSION,
      time: new Date().toISOString(),
    });
  });

  // Raw file upload must be registered before the JSON body parser.
  app.post(
    '/api/files',
    requireAuth,
    express.raw({ type: () => true, limit: maxFileSize }),
    async (req, res) => {
      const userId = req.auth.user.id;
      const sourceDeviceId = req.auth.device.id;

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new HttpError(400, 'Fichier vide.');
      }

      const name = sanitizeFileName(queryString(req.query.name) || 'fichier');
      const mime = validateMime(
        queryString(req.query.mime) || req.headers['content-type'] || 'application/octet-stream',
      );

      let targetDeviceId = queryString(req.query.target) || null;
      if (targetDeviceId) {
        const target = store.getDevice(userId, targetDeviceId);
        if (!target) throw new HttpError(400, 'Appareil destinataire introuvable.');
        if (targetDeviceId === sourceDeviceId) {
          throw new HttpError(400, "Impossible d'envoyer vers l'appareil source.");
        }
      } else {
        targetDeviceId = null;
      }

      const push = await store.createFilePush({
        userId,
        sourceDeviceId,
        targetDeviceId,
        name,
        mime,
        buffer: req.body,
      });
      broadcastPush(userId, push);
      res.status(201).json({ push });
    },
  );

  app.use(express.json({ limit: '64kb' }));

  // ---------------------------------------------------------------------------
  // Authentication routes.
  // ---------------------------------------------------------------------------
  app.post('/api/auth/register', (req, res) => {
    const ip = clientIp(req);
    const ipKey = `register:${ip}`;
    assertAuthRate(ipKey, REGISTER_MAX_ATTEMPTS);

    const email = normalizeEmail(req.body?.email);
    const password = validatePassword(req.body?.password);
    const deviceName = validateDeviceName(req.body?.deviceName);
    const deviceKind = validateDeviceKind(req.body?.deviceKind);
    const deviceModel = validateDeviceModel(req.body?.deviceModel);

    recordAuthAttempt(ipKey);
    const passwordHash = hashPassword(password);
    const result = store.createUser({
      email,
      passwordHash,
      deviceName,
      deviceKind,
      deviceModel,
    });
    res.status(201).json(result);
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = clientIp(req);
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (typeof password !== 'string' || !password) {
      throw new HttpError(400, 'Mot de passe requis.');
    }

    const deviceName = validateDeviceName(req.body?.deviceName);
    const deviceKind = validateDeviceKind(req.body?.deviceKind);
    const deviceModel = validateDeviceModel(req.body?.deviceModel);

    const emailKey = `login:${ip}:${email}`;
    const ipKey = `login-ip:${ip}`;
    assertAuthRate(emailKey, LOGIN_MAX_ATTEMPTS);
    assertAuthRate(ipKey, LOGIN_IP_MAX_ATTEMPTS);

    const user = store.findUserByEmail(email);
    const valid =
      password.length <= 200 &&
      (user
        ? verifyPassword(password, user.password_hash)
        : verifyPassword(password, DUMMY_PASSWORD_HASH) && false);

    if (!valid) {
      recordAuthAttempt(emailKey);
      recordAuthAttempt(ipKey);
      throw new HttpError(401, 'E-mail ou mot de passe incorrect.', 'invalid_credentials');
    }

    clearAuthAttempts(emailKey);
    const session = store.createDeviceSession(user.id, {
      deviceName,
      deviceKind,
      deviceModel,
    });
    broadcastToUser(user.id, { type: 'devices_changed' });
    res.json({
      token: session.token,
      user: { id: user.id, email: user.email },
      device: session.device,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    store.deleteSession(req.auth.tokenHash);
    closeSockets((ws) => ws.meta?.tokenHash === req.auth.tokenHash);
    res.status(204).end();
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const userId = req.auth.user.id;
    const rateKey = `change-password:${clientIp(req)}:${userId}`;
    assertAuthRate(rateKey, LOGIN_MAX_ATTEMPTS);

    const currentPassword = req.body?.currentPassword;
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new HttpError(400, 'Mot de passe actuel requis.', 'invalid_current_password');
    }
    const newPassword = validatePassword(req.body?.newPassword);

    const user = store.findUserByEmail(req.auth.user.email);
    const valid =
      Boolean(user) &&
      currentPassword.length <= 200 &&
      verifyPassword(currentPassword, user.password_hash);
    if (!valid) {
      recordAuthAttempt(rateKey);
      throw new HttpError(400, 'Mot de passe actuel incorrect.', 'invalid_current_password');
    }
    if (newPassword === currentPassword) {
      throw new HttpError(
        400,
        'Le nouveau mot de passe doit être différent de l’actuel.',
        'same_password',
      );
    }

    clearAuthAttempts(rateKey);
    // Change le mot de passe et supprime les sessions des autres appareils dans
    // la même transaction. L’appareil à l’origine du changement garde sa
    // session et ses connexions temps réel ; celles des autres sont fermées.
    store.changePassword(user.id, hashPassword(newPassword), req.auth.tokenHash);
    closeSockets(
      (ws) => ws.meta?.userId === userId && ws.meta?.tokenHash !== req.auth.tokenHash,
    );
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Account and devices routes.
  // ---------------------------------------------------------------------------
  app.get('/api/me', requireAuth, (req, res) => {
    res.json({
      user: req.auth.user,
      device: presentDevice(req.auth.device, req.auth.device.id),
      devices: devicesFor(req.auth.user.id, req.auth.device.id),
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/devices', requireAuth, (req, res) => {
    res.json({ devices: devicesFor(req.auth.user.id, req.auth.device.id) });
  });

  app.patch('/api/devices/:id', requireAuth, (req, res) => {
    const name = validateDeviceName(req.body?.name);
    const device = store.renameDevice(req.auth.user.id, req.params.id, name);
    if (!device) throw new HttpError(404, 'Appareil introuvable.', 'not_found');
    broadcastToUser(req.auth.user.id, { type: 'devices_changed' });
    res.json({ device: presentDevice(device, req.auth.device.id) });
  });

  app.delete('/api/devices/:id', requireAuth, (req, res) => {
    const userId = req.auth.user.id;
    const deviceId = req.params.id;
    const revoked = store.revokeDevice(userId, deviceId);
    if (!revoked) throw new HttpError(404, 'Appareil introuvable.', 'not_found');
    closeSockets((ws) => ws.meta?.deviceId === deviceId);
    broadcastToUser(userId, { type: 'devices_changed' });
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Push routes.
  // ---------------------------------------------------------------------------
  function buildPushInput(body, auth) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'Demande invalide.');
    }

    const type = body.type;
    if (!CREATABLE_TYPES.includes(type)) {
      throw new HttpError(400, "Type d'envoi invalide.");
    }

    let title = optionalText(body.title, { name: 'Titre', max: 300 });
    let text = optionalText(body.body, { name: 'Message', max: 20000 });
    let url = null;
    let meta = cleanMeta(body.meta);

    let targetDeviceId =
      body.targetDeviceId == null || body.targetDeviceId === ''
        ? null
        : String(body.targetDeviceId);
    let target = null;
    if (targetDeviceId) {
      target = store.getDevice(auth.user.id, targetDeviceId);
      if (!target) throw new HttpError(400, 'Appareil destinataire introuvable.');
      if (targetDeviceId === auth.device.id) {
        throw new HttpError(400, "Impossible d'envoyer vers l'appareil source.");
      }
    }

    if (type === 'note') {
      text = requiredText(body.body, { name: 'Message', max: 20000 });
    } else if (type === 'link') {
      url = validateHttpUrl(body.url);
    } else if (type === 'clipboard') {
      text = requiredText(body.body, { name: 'Texte', max: 20000 });
    } else if (type === 'notification') {
      text = optionalText(body.body, { name: 'Message', max: 4000 });
      if (!title && !text) {
        throw new HttpError(400, 'Une notification doit contenir un titre ou un message.');
      }
    } else if (type === 'sms') {
      const address = requiredText(meta.address, { name: 'Numéro', max: 40 });
      const direction = meta.direction === 'in' ? 'in' : 'out';
      text = requiredText(body.body, { name: 'Message', max: 5000 });

      if (direction === 'in') {
        if (auth.device.kind !== 'android') {
          throw new HttpError(403, 'Seul un appareil Android peut envoyer un SMS entrant.');
        }
        if (targetDeviceId) {
          throw new HttpError(400, 'Un SMS entrant est diffusé à tous vos appareils.');
        }
        meta = { address, direction: 'in' };
      } else {
        if (!targetDeviceId) {
          throw new HttpError(400, 'Choisissez un téléphone Android destinataire.');
        }
        if (target.kind !== 'android') {
          throw new HttpError(400, 'Le destinataire doit être un téléphone Android.');
        }
        meta = { address, direction: 'out', smsStatus: 'pending' };
      }
      title = title || address;
    } else if (type === 'reply') {
      // Réponse à une notification miroir : le téléphone Android destinataire
      // envoie le texte à l'application d'origine (réponse directe Android).
      text = requiredText(body.body, { name: 'Réponse', max: 4000 });
      const replyTo = requiredText(meta.replyTo, { name: 'Notification d’origine', max: 120 });
      const appName = optionalText(meta.appName, { name: 'Application', max: 120 }) || '';
      const notificationKey =
        optionalText(meta.notificationKey, { name: 'Clé de notification', max: 300 }) || '';
      if (!targetDeviceId) {
        throw new HttpError(400, 'Choisissez le téléphone Android qui doit envoyer la réponse.');
      }
      if (target.kind !== 'android') {
        throw new HttpError(400, 'Le destinataire doit être un téléphone Android.');
      }
      title = title || (appName ? `Réponse à ${appName}` : 'Réponse');
      meta = { replyTo, notificationKey, appName, replyStatus: 'pending' };
    }

    return {
      type,
      title,
      body: text,
      url,
      targetDeviceId,
      meta,
    };
  }

  app.get('/api/pushes', requireAuth, (req, res) => {
    const limit = parsePositiveInt(req.query.limit, { fallback: 100, min: 1, max: 200 });
    const type = queryString(req.query.type) || null;
    if (type && !PUSH_TYPES.includes(type)) {
      throw new HttpError(400, "Type d'envoi invalide.");
    }

    let before = null;
    if (req.query.before != null && req.query.before !== '') {
      before = Number.parseInt(queryString(req.query.before), 10);
      if (!Number.isFinite(before) || before <= 0) {
        throw new HttpError(400, 'Curseur de pagination invalide.');
      }
    }

    const result = store.listPushes(req.auth.user.id, req.auth.device.id, {
      limit,
      type,
      before,
    });
    res.json(result);
  });

  // Envois SMS sortants encore en attente pour cet appareil, sans limite d'historique.
  app.get('/api/sms/pending', requireAuth, (req, res) => {
    res.json({ pushes: store.listPendingOutgoingSms(req.auth.user.id, req.auth.device.id) });
  });

  app.post('/api/pushes', requireAuth, (req, res) => {
    const input = buildPushInput(req.body, req.auth);
    const push = store.createPush({
      userId: req.auth.user.id,
      sourceDeviceId: req.auth.device.id,
      ...input,
    });
    broadcastPush(req.auth.user.id, push);
    res.status(201).json({ push });
  });

  app.post('/api/pushes/:id/sms-status', requireAuth, (req, res) => {
    const status = req.body?.status;
    if (!['sent', 'failed'].includes(status)) {
      throw new HttpError(400, 'Statut SMS invalide.');
    }
    const error =
      req.body?.error == null ? null : String(req.body.error).slice(0, 300);
    const push = store.updateSmsStatus({
      userId: req.auth.user.id,
      deviceId: req.auth.device.id,
      pushId: req.params.id,
      status,
      error,
    });
    broadcastPush(req.auth.user.id, push, 'push_updated');
    res.json({ push });
  });

  app.post('/api/pushes/:id/reply-status', requireAuth, (req, res) => {
    const status = req.body?.status;
    if (!['sent', 'failed'].includes(status)) {
      throw new HttpError(400, 'Statut de réponse invalide.');
    }
    const error =
      req.body?.error == null ? null : String(req.body.error).slice(0, 300);
    const push = store.updateReplyStatus({
      userId: req.auth.user.id,
      deviceId: req.auth.device.id,
      pushId: req.params.id,
      status,
      error,
    });
    broadcastPush(req.auth.user.id, push, 'push_updated');
    res.json({ push });
  });

  app.delete('/api/pushes/:id', requireAuth, async (req, res) => {
    const userId = req.auth.user.id;
    const result = store.deletePush(userId, req.params.id);
    if (!result.found) throw new HttpError(404, 'Envoi introuvable.', 'not_found');

    if (!result.alreadyDeleted) {
      if (result.fileIdToUnlink) {
        await fs.promises.unlink(store.filePath(result.fileIdToUnlink)).catch(() => {});
      }
      broadcastToUser(userId, { type: 'push_deleted', id: req.params.id });
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // File download route.
  // ---------------------------------------------------------------------------
  app.get('/api/files/:id', requireAuth, async (req, res, next) => {
    const file = store.getFile(req.auth.user.id, req.params.id);
    if (!file) throw new HttpError(404, 'Fichier introuvable.', 'not_found');

    const filePath = store.filePath(file.id);
    let stat;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      throw new HttpError(404, 'Fichier introuvable.', 'not_found');
    }

    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', contentDisposition(file.name));
    res.setHeader('Cache-Control', 'private, max-age=3600');

    const stream = fs.createReadStream(filePath);
    stream.on('error', (error) => {
      if (!res.headersSent) next(error);
      else res.destroy(error);
    });
    stream.pipe(res);
  });

  // ---------------------------------------------------------------------------
  // 404 and error handling.
  // ---------------------------------------------------------------------------
  app.use((req, res) => {
    res.status(404).json({ error: 'Route introuvable.', code: 'not_found' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, code: error.code || 'error' });
      return;
    }
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      const limitMb = Math.round(maxFileSize / (1024 * 1024));
      res.status(413).json({
        error: `Fichier trop volumineux (${limitMb} Mo maximum).`,
        code: 'file_too_large',
      });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Corps JSON invalide.', code: 'invalid_json' });
      return;
    }
    logger.error?.('[PushBridge] Erreur serveur :', error);
    res.status(500).json({ error: 'Erreur interne du serveur.', code: 'internal_error' });
  });

  // ---------------------------------------------------------------------------
  // WebSocket endpoint.
  // ---------------------------------------------------------------------------
  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.meta = null;

    const authTimer = setTimeout(() => {
      if (!ws.meta) {
        sendJson(ws, { type: 'error', code: 'auth_timeout', message: 'Authentification expirée.' });
        ws.close(4001, 'auth_timeout');
      }
    }, WS_AUTH_TIMEOUT_MS);
    authTimer.unref?.();

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      let message;
      try {
        message = JSON.parse(data.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'error', code: 'invalid_json', message: 'Message invalide.' });
        return;
      }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;

      if (!ws.meta) {
        if (message.type !== 'auth' || typeof message.token !== 'string') {
          sendJson(ws, {
            type: 'error',
            code: 'auth_required',
            message: 'Authentification requise.',
          });
          return;
        }
        const session = store.findSession(message.token);
        if (!session) {
          sendJson(ws, {
            type: 'error',
            code: 'unauthorized',
            message: 'Session invalide ou expirée.',
          });
          ws.close(4001, 'unauthorized');
          return;
        }

        clearTimeout(authTimer);
        const wasOnline = isDeviceOnline(session.device.id);
        ws.meta = {
          userId: session.user.id,
          deviceId: session.device.id,
          tokenHash: session.tokenHash,
        };
        connections.add(ws);
        store.touchSession(session.tokenHash, session.device.id);

        sendJson(ws, {
          type: 'ready',
          deviceId: session.device.id,
          user: session.user,
          onlineDevices: onlineDeviceIds(session.user.id),
          serverTime: new Date().toISOString(),
        });

        if (!wasOnline) {
          broadcastToUser(session.user.id, {
            type: 'presence',
            deviceId: session.device.id,
            online: true,
          });
          broadcastToUser(session.user.id, { type: 'devices_changed' });
        }
        return;
      }

      if (message.type === 'ping') {
        sendJson(ws, { type: 'pong', t: nowMs() });
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (!ws.meta) return;
      const { userId, deviceId } = ws.meta;
      connections.delete(ws);
      if (!isDeviceOnline(deviceId)) {
        broadcastToUser(userId, { type: 'presence', deviceId, online: false });
      }
    });

    ws.on('error', () => {
      // 'close' follows and cleans up.
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.meta) continue;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, WS_HEARTBEAT_MS);
  heartbeat.unref?.();

  async function listen(port = 0, host = '127.0.0.1') {
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    });
    const address = server.address();
    return { port: address.port, host: address.address };
  }

  async function close() {
    clearInterval(heartbeat);
    for (const ws of wss.clients) {
      try {
        ws.terminate();
      } catch {
        // Ignore sockets already closed.
      }
    }
    await new Promise((resolve) => {
      try {
        wss.close(() => resolve());
      } catch {
        resolve();
      }
    });
    if (server.listening) {
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    }
    store.close();
  }

  return {
    app,
    server,
    wss,
    store,
    listen,
    close,
    version: VERSION,
    serverTime: () => toIso(nowMs()),
  };
}
