import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createPushBridgeServer } from '../src/server.js';

const silentLogger = { info() {}, warn() {}, error() {} };

async function startServer() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushbridge-test-'));
  const instance = createPushBridgeServer({
    dataDir,
    maxFileSize: 1024 * 1024,
    logger: silentLogger,
  });
  const { port } = await instance.listen(0, '127.0.0.1');
  return {
    dataDir,
    instance,
    base: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
  };
}

async function stopServer(ctx) {
  await ctx.instance.close();
  fs.rmSync(ctx.dataDir, { recursive: true, force: true });
}

async function api(base, method, route, { token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    if (Buffer.isBuffer(body) || typeof body === 'string') {
      payload = body;
    } else {
      finalHeaders['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const response = await fetch(base + route, {
    method,
    headers: finalHeaders,
    body: payload,
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, data, headers: response.headers };
}

async function register(base, overrides = {}) {
  const payload = {
    email: 'alice@example.com',
    password: 'motdepasse1',
    deviceName: 'Pixel 9',
    deviceKind: 'android',
    ...overrides,
  };
  const response = await api(base, 'POST', '/api/auth/register', { body: payload });
  assert.equal(response.status, 201, JSON.stringify(response.data));
  return response.data;
}

async function login(base, overrides = {}) {
  const payload = {
    email: 'alice@example.com',
    password: 'motdepasse1',
    deviceName: 'Firefox sur Windows',
    deviceKind: 'firefox',
    ...overrides,
  };
  const response = await api(base, 'POST', '/api/auth/login', { body: payload });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

function connectWs(url, token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];
    let settled = false;
    let closeInfo = null;
    ws.on('close', (code, reason) => {
      closeInfo = { code, reason: reason.toString() };
    });

    const client = {
      ws,
      messages,
      send(message) {
        ws.send(JSON.stringify(message));
      },
      waitFor(predicate, timeout = 2500) {
        const existing = messages.find(predicate);
        if (existing) return Promise.resolve(existing);
        return new Promise((resolveWait, rejectWait) => {
          const waiter = { predicate, resolve: resolveWait };
          waiters.push(waiter);
          const timer = setTimeout(() => {
            const index = waiters.indexOf(waiter);
            if (index >= 0) waiters.splice(index, 1);
            rejectWait(new Error('WebSocket timeout'));
          }, timeout);
          waiter.resolve = (message) => {
            clearTimeout(timer);
            resolveWait(message);
          };
        });
      },
      waitForClose(timeout = 2500) {
        if (closeInfo) return Promise.resolve(closeInfo);
        if (ws.readyState === WebSocket.CLOSED) return Promise.resolve(closeInfo);
        return new Promise((resolveClose, rejectClose) => {
          const timer = setTimeout(() => rejectClose(new Error('Close timeout')), timeout);
          ws.once('close', (code, reason) => {
            clearTimeout(timer);
            resolveClose({ code, reason: reason.toString() });
          });
        });
      },
      close() {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      },
    };

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('WebSocket ready timeout'));
      }
    }, 2500);

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    });

    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      messages.push(message);
      for (const waiter of [...waiters]) {
        if (waiter.predicate(message)) {
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
      if (!settled) {
        if (message.type === 'ready') {
          settled = true;
          clearTimeout(timer);
          resolve(client);
        } else if (message.type === 'error') {
          settled = true;
          clearTimeout(timer);
          reject(new Error(message.message));
        }
      }
    });

    ws.on('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    });
  });
}

test('santé, inscription, connexion et déconnexion', async () => {
  const ctx = await startServer();
  try {
    const health = await api(ctx.base, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.name, 'PushBridge');

    const badEmail = await api(ctx.base, 'POST', '/api/auth/register', {
      body: {
        email: 'pas-un-email',
        password: 'motdepasse1',
        deviceName: 'Pixel',
        deviceKind: 'android',
      },
    });
    assert.equal(badEmail.status, 400);

    const shortPassword = await api(ctx.base, 'POST', '/api/auth/register', {
      body: {
        email: 'alice@example.com',
        password: 'court',
        deviceName: 'Pixel',
        deviceKind: 'android',
      },
    });
    assert.equal(shortPassword.status, 400);

    const phone = await register(ctx.base);
    assert.ok(phone.token);
    assert.equal(phone.user.email, 'alice@example.com');
    assert.equal(phone.device.kind, 'android');

    const duplicate = await api(ctx.base, 'POST', '/api/auth/register', {
      body: {
        email: 'ALICE@example.com',
        password: 'motdepasse1',
        deviceName: 'Autre',
        deviceKind: 'android',
      },
    });
    assert.equal(duplicate.status, 409);

    const noAuth = await api(ctx.base, 'GET', '/api/me');
    assert.equal(noAuth.status, 401);
    const bogusAuth = await api(ctx.base, 'GET', '/api/me', { token: 'faux' });
    assert.equal(bogusAuth.status, 401);

    const wrongPassword = await api(ctx.base, 'POST', '/api/auth/login', {
      body: {
        email: 'alice@example.com',
        password: 'mauvais-mot-de-passe',
        deviceName: 'Firefox',
        deviceKind: 'firefox',
      },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.data.code, 'invalid_credentials');

    const desktop = await login(ctx.base);
    assert.equal(desktop.device.kind, 'firefox');
    assert.notEqual(desktop.token, phone.token);

    const me = await api(ctx.base, 'GET', '/api/me', { token: desktop.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.devices.length, 2);
    assert.equal(me.data.device.current, true);

    // Extension Chrome / Edge : type d’appareil dédié.
    const chromeExt = await login(ctx.base, { deviceName: 'Chrome sur Windows', deviceKind: 'chrome' });
    assert.equal(chromeExt.device.kind, 'chrome');
    const invalidKind = await api(ctx.base, 'POST', '/api/auth/login', {
      body: {
        email: 'alice@example.com',
        password: 'motdepasse1',
        deviceName: 'Navigateur inconnu',
        deviceKind: 'inconnu',
      },
    });
    assert.equal(invalidKind.status, 400);
    assert.equal(invalidKind.data.error, "Type d'appareil invalide.");

    const logout = await api(ctx.base, 'POST', '/api/auth/logout', { token: desktop.token });
    assert.equal(logout.status, 204);

    const afterLogout = await api(ctx.base, 'GET', '/api/me', { token: desktop.token });
    assert.equal(afterLogout.status, 401);
    const phoneStillValid = await api(ctx.base, 'GET', '/api/me', { token: phone.token });
    assert.equal(phoneStillValid.status, 200);
  } finally {
    await stopServer(ctx);
  }
});

test('mot de passe : changement avec vérification de l’ancien', async () => {
  const ctx = await startServer();
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);

    const noAuth = await api(ctx.base, 'POST', '/api/auth/change-password', {
      body: { currentPassword: 'motdepasse1', newPassword: 'nouveaumdp1' },
    });
    assert.equal(noAuth.status, 401);

    const missingCurrent = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { newPassword: 'nouveaumdp1' },
    });
    assert.equal(missingCurrent.status, 400);
    assert.equal(missingCurrent.data.code, 'invalid_current_password');

    const wrongCurrent = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { currentPassword: 'mauvais-mot-de-passe', newPassword: 'nouveaumdp1' },
    });
    assert.equal(wrongCurrent.status, 400);
    assert.equal(wrongCurrent.data.code, 'invalid_current_password');
    assert.equal(wrongCurrent.data.error, 'Mot de passe actuel incorrect.');

    const shortNew = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { currentPassword: 'motdepasse1', newPassword: 'court' },
    });
    assert.equal(shortNew.status, 400);

    const samePassword = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { currentPassword: 'motdepasse1', newPassword: 'motdepasse1' },
    });
    assert.equal(samePassword.status, 400);
    assert.equal(samePassword.data.code, 'same_password');

    const changed = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { currentPassword: 'motdepasse1', newPassword: 'nouveaumdp1' },
    });
    assert.equal(changed.status, 204);

    const oldLogin = await api(ctx.base, 'POST', '/api/auth/login', {
      body: {
        email: 'alice@example.com',
        password: 'motdepasse1',
        deviceName: 'Firefox',
        deviceKind: 'firefox',
      },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await login(ctx.base, { password: 'nouveaumdp1' });
    assert.ok(newLogin.token);

    // La session de l’appareil qui a fait le changement reste valide ;
    // celles des autres appareils sont révoquées.
    const phoneStillValid = await api(ctx.base, 'GET', '/api/me', { token: phone.token });
    assert.equal(phoneStillValid.status, 200);
    const desktopRevoked = await api(ctx.base, 'GET', '/api/me', { token: desktop.token });
    assert.equal(desktopRevoked.status, 401);

    // Trop de mauvais mots de passe actuels : limitation des tentatives.
    let lastAttempt = null;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      lastAttempt = await api(ctx.base, 'POST', '/api/auth/change-password', {
        token: phone.token,
        body: { currentPassword: 'mauvais-mot-de-passe', newPassword: 'autremdp123' },
      });
      if (attempt < 10) assert.equal(lastAttempt.status, 400);
    }
    assert.equal(lastAttempt.status, 429);
    assert.equal(lastAttempt.data.code, 'rate_limited');

    // Le mot de passe n’a pas changé malgré les tentatives.
    const stillNewLogin = await login(ctx.base, { password: 'nouveaumdp1' });
    assert.ok(stillNewLogin.token);
  } finally {
    await stopServer(ctx);
  }
});

test('mot de passe : changement déconnecte les autres appareils', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);
    const web = await login(ctx.base, { deviceName: 'Onglet web', deviceKind: 'web' });
    const bob = await register(ctx.base, {
      email: 'bob@example.com',
      deviceName: 'Pixel de Bob',
      deviceKind: 'android',
    });

    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    const wsDesktop = await connectWs(ctx.wsUrl, desktop.token);
    const wsWeb = await connectWs(ctx.wsUrl, web.token);
    const wsBob = await connectWs(ctx.wsUrl, bob.token);
    sockets.push(wsPhone, wsDesktop, wsWeb, wsBob);

    const changed = await api(ctx.base, 'POST', '/api/auth/change-password', {
      token: phone.token,
      body: { currentPassword: 'motdepasse1', newPassword: 'nouveaumdp1' },
    });
    assert.equal(changed.status, 204);

    // Les autres appareils sont déconnectés : connexions temps réel fermées…
    const desktopClose = await wsDesktop.waitForClose();
    assert.equal(desktopClose.code, 4001);
    assert.equal(desktopClose.reason, 'session_revoked');
    const webClose = await wsWeb.waitForClose();
    assert.equal(webClose.code, 4001);
    assert.equal(webClose.reason, 'session_revoked');

    // … et leurs sessions ne sont plus valides.
    const desktopAfter = await api(ctx.base, 'GET', '/api/me', { token: desktop.token });
    assert.equal(desktopAfter.status, 401);
    const webAfter = await api(ctx.base, 'GET', '/api/me', { token: web.token });
    assert.equal(webAfter.status, 401);

    // L’appareil qui a fait le changement reste connecté (session et WebSocket).
    const phoneAfter = await api(ctx.base, 'GET', '/api/me', { token: phone.token });
    assert.equal(phoneAfter.status, 200);
    wsPhone.send({ type: 'ping' });
    await wsPhone.waitFor((m) => m.type === 'pong');

    // Il reçoit toujours les envois en temps réel.
    const note = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: { type: 'note', body: 'Toujours connecté' },
    });
    assert.equal(note.status, 201);
    await wsPhone.waitFor((m) => m.type === 'push' && m.push.id === note.data.push.id);

    // Une connexion temps réel avec l’ancien jeton est refusée.
    await assert.rejects(connectWs(ctx.wsUrl, desktop.token), /Session invalide/);

    // Un autre compte n’est pas déconnecté par ce changement.
    const bobAfter = await api(ctx.base, 'GET', '/api/me', { token: bob.token });
    assert.equal(bobAfter.status, 200);
    wsBob.send({ type: 'ping' });
    await wsBob.waitFor((m) => m.type === 'pong');
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('envois, ciblage par appareil, suppression et diffusion WebSocket', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);
    const web = await login(ctx.base, { deviceName: 'Onglet web', deviceKind: 'web' });

    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    const wsDesktop = await connectWs(ctx.wsUrl, desktop.token);
    const wsWeb = await connectWs(ctx.wsUrl, web.token);
    sockets.push(wsPhone, wsDesktop, wsWeb);

    const note = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: { type: 'note', title: '  Courses  ', body: '  Lait, pain  ' },
    });
    assert.equal(note.status, 201);
    assert.equal(note.data.push.type, 'note');
    assert.equal(note.data.push.title, 'Courses');
    assert.equal(note.data.push.body, 'Lait, pain');
    assert.equal(note.data.push.targetDeviceId, null);

    const desktopNote = await wsDesktop.waitFor(
      (m) => m.type === 'push' && m.push.id === note.data.push.id,
    );
    assert.equal(desktopNote.push.body, 'Lait, pain');
    await wsWeb.waitFor((m) => m.type === 'push' && m.push.id === note.data.push.id);

    const visibleToDesktop = await api(ctx.base, 'GET', '/api/pushes', { token: desktop.token });
    assert.equal(visibleToDesktop.status, 200);
    assert.ok(visibleToDesktop.data.pushes.some((p) => p.id === note.data.push.id));
    assert.equal(visibleToDesktop.data.hasMore, false);

    const link = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: {
        type: 'link',
        url: 'https://example.com/article',
        title: 'Un article',
        targetDeviceId: phone.device.id,
      },
    });
    assert.equal(link.status, 201);
    const phoneLink = await wsPhone.waitFor(
      (m) => m.type === 'push' && m.push.id === link.data.push.id,
    );
    assert.equal(phoneLink.push.url, 'https://example.com/article');

    await wsDesktop.waitFor((m) => m.type === 'push' && m.push.id === link.data.push.id);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(
      wsWeb.messages.some((m) => m.type === 'push' && m.push.id === link.data.push.id),
      false,
      'un envoi ciblé ne doit pas parvenir à un troisième appareil',
    );

    const webPushes = await api(ctx.base, 'GET', '/api/pushes', { token: web.token });
    assert.equal(webPushes.data.pushes.some((p) => p.id === link.data.push.id), false);
    const desktopPushes = await api(ctx.base, 'GET', '/api/pushes?type=link', {
      token: desktop.token,
    });
    assert.equal(desktopPushes.data.pushes.length, 1);
    assert.equal(desktopPushes.data.pushes[0].id, link.data.push.id);

    const deleted = await api(ctx.base, 'DELETE', `/api/pushes/${link.data.push.id}`, {
      token: desktop.token,
    });
    assert.equal(deleted.status, 204);
    await wsDesktop.waitFor((m) => m.type === 'push_deleted' && m.id === link.data.push.id);
    await wsPhone.waitFor((m) => m.type === 'push_deleted' && m.id === link.data.push.id);

    const afterDelete = await api(ctx.base, 'GET', '/api/pushes', { token: phone.token });
    assert.equal(afterDelete.data.pushes.some((p) => p.id === link.data.push.id), false);

    const badUrl = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'link', url: 'javascript:alert(1)' },
    });
    assert.equal(badUrl.status, 400);

    const emptyNote = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'note', body: '   ' },
    });
    assert.equal(emptyNote.status, 400);

    const selfTarget = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'note', body: 'Test', targetDeviceId: desktop.device.id },
    });
    assert.equal(selfTarget.status, 400);

    const unknownTarget = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'note', body: 'Test', targetDeviceId: 'dev_inconnu' },
    });
    assert.equal(unknownTarget.status, 400);

    const forbiddenDelete = await api(ctx.base, 'DELETE', `/api/pushes/${note.data.push.id}`, {
      token: (await register(ctx.base, { email: 'bob@example.com' })).token,
    });
    assert.equal(forbiddenDelete.status, 404);
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('fichiers : envoi brut, téléchargement authentifié, nettoyage et limite de taille', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);
    const bob = await register(ctx.base, {
      email: 'bob@example.com',
      deviceName: 'Pixel de Bob',
      deviceKind: 'android',
    });
    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    sockets.push(wsPhone);

    const content = Buffer.from('Bonjour depuis Firefox — été 2026', 'utf8');
    const upload = await api(
      ctx.base,
      'POST',
      `/api/files?name=${encodeURIComponent('photo été.txt')}&mime=${encodeURIComponent('text/plain')}&target=${phone.device.id}`,
      {
        token: desktop.token,
        headers: { 'Content-Type': 'application/octet-stream' },
        body: content,
      },
    );
    assert.equal(upload.status, 201, JSON.stringify(upload.data));
    const push = upload.data.push;
    assert.equal(push.type, 'file');
    assert.equal(push.file.name, 'photo été.txt');
    assert.equal(push.file.mime, 'text/plain');
    assert.equal(push.file.size, content.length);
    assert.equal(push.targetDeviceId, phone.device.id);

    await wsPhone.waitFor((m) => m.type === 'push' && m.push.id === push.id);

    const download = await fetch(`${ctx.base}/api/files/${push.file.id}`, {
      headers: { Authorization: `Bearer ${phone.token}` },
    });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'text/plain');
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
    assert.match(download.headers.get('content-disposition'), /filename\*=UTF-8''photo%20%C3%A9t%C3%A9\.txt/);
    assert.equal(Buffer.from(await download.arrayBuffer()).toString('utf8'), content.toString('utf8'));

    const noAuthDownload = await fetch(`${ctx.base}/api/files/${push.file.id}`);
    assert.equal(noAuthDownload.status, 401);
    const bobDownload = await fetch(`${ctx.base}/api/files/${push.file.id}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobDownload.status, 404);

    const traversal = await api(
      ctx.base,
      'POST',
      `/api/files?name=${encodeURIComponent('../../secret.txt')}`,
      {
        token: desktop.token,
        headers: { 'Content-Type': 'text/plain' },
        body: Buffer.from('ok'),
      },
    );
    assert.equal(traversal.status, 201);
    assert.equal(traversal.data.push.file.name, 'secret.txt');

    const deleted = await api(ctx.base, 'DELETE', `/api/pushes/${push.id}`, {
      token: desktop.token,
    });
    assert.equal(deleted.status, 204);
    await wsPhone.waitFor((m) => m.type === 'push_deleted' && m.id === push.id);

    const afterDelete = await fetch(`${ctx.base}/api/files/${push.file.id}`, {
      headers: { Authorization: `Bearer ${phone.token}` },
    });
    assert.equal(afterDelete.status, 404);
    assert.equal(fs.existsSync(ctx.instance.store.filePath(push.file.id)), false);

    const empty = await api(ctx.base, 'POST', '/api/files?name=vide.txt', {
      token: desktop.token,
      headers: { 'Content-Type': 'text/plain' },
      body: Buffer.alloc(0),
    });
    assert.equal(empty.status, 400);

    const tooBig = await api(ctx.base, 'POST', '/api/files?name=grand.bin', {
      token: desktop.token,
      headers: { 'Content-Type': 'application/octet-stream' },
      body: Buffer.alloc(1024 * 1024 + 1, 1),
    });
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.data.code, 'file_too_large');
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('SMS : envoi depuis Firefox, statut mis à jour par Android, SMS entrant', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);
    const web = await login(ctx.base, { deviceName: 'Web', deviceKind: 'web' });

    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    const wsDesktop = await connectWs(ctx.wsUrl, desktop.token);
    sockets.push(wsPhone, wsDesktop);

    const outgoing = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: {
        type: 'sms',
        body: 'Rendez-vous à 18 h ?',
        targetDeviceId: phone.device.id,
        meta: { address: '+33 6 12 34 56 78', direction: 'out' },
      },
    });
    assert.equal(outgoing.status, 201, JSON.stringify(outgoing.data));
    const sms = outgoing.data.push;
    assert.equal(sms.type, 'sms');
    assert.equal(sms.meta.address, '+33 6 12 34 56 78');
    assert.equal(sms.meta.direction, 'out');
    assert.equal(sms.meta.smsStatus, 'pending');
    assert.equal(sms.targetDeviceId, phone.device.id);
    assert.equal(sms.title, '+33 6 12 34 56 78');

    await wsPhone.waitFor((m) => m.type === 'push' && m.push.id === sms.id);
    await wsDesktop.waitFor((m) => m.type === 'push' && m.push.id === sms.id);

    const statusUpdate = await api(ctx.base, 'POST', `/api/pushes/${sms.id}/sms-status`, {
      token: phone.token,
      body: { status: 'sent' },
    });
    assert.equal(statusUpdate.status, 200);
    assert.equal(statusUpdate.data.push.meta.smsStatus, 'sent');

    const updated = await wsDesktop.waitFor(
      (m) => m.type === 'push_updated' && m.push.id === sms.id && m.push.meta.smsStatus === 'sent',
    );
    assert.equal(updated.push.meta.smsStatus, 'sent');

    const webUpdate = await api(ctx.base, 'POST', `/api/pushes/${sms.id}/sms-status`, {
      token: web.token,
      body: { status: 'failed' },
    });
    assert.equal(webUpdate.status, 403);

    const incoming = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: {
        type: 'sms',
        body: 'Oui, parfait.',
        meta: { address: '+33 6 12 34 56 78', direction: 'in' },
      },
    });
    assert.equal(incoming.status, 201);
    assert.equal(incoming.data.push.meta.direction, 'in');
    assert.equal(incoming.data.push.targetDeviceId, null);
    await wsDesktop.waitFor((m) => m.type === 'push' && m.push.id === incoming.data.push.id);

    const filtered = await api(ctx.base, 'GET', '/api/pushes?type=sms', { token: desktop.token });
    assert.equal(filtered.data.pushes.length, 2);
    assert.equal(filtered.data.pushes[0].id, incoming.data.push.id);

    const smsWithoutTarget = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'sms', body: 'Test', meta: { address: '+33600000000' } },
    });
    assert.equal(smsWithoutTarget.status, 400);

    const smsToDesktop = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: {
        type: 'sms',
        body: 'Test',
        targetDeviceId: desktop.device.id,
        meta: { address: '+33600000000' },
      },
    });
    assert.equal(smsToDesktop.status, 400);

    const fakeIncoming = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: {
        type: 'sms',
        body: 'Test',
        meta: { address: '+33600000000', direction: 'in' },
      },
    });
    assert.equal(fakeIncoming.status, 403);

    const failedStatus = await api(ctx.base, 'POST', `/api/pushes/${sms.id}/sms-status`, {
      token: phone.token,
      body: { status: 'failed', error: 'Crédit épuisé' },
    });
    assert.equal(failedStatus.status, 200);
    assert.equal(failedStatus.data.push.meta.smsStatus, 'failed');
    assert.equal(failedStatus.data.push.meta.smsError, 'Crédit épuisé');
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('réponses : envoi depuis Firefox vers Android, statut mis à jour par le téléphone', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);

    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    const wsDesktop = await connectWs(ctx.wsUrl, desktop.token);
    sockets.push(wsPhone, wsDesktop);

    const created = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: {
        type: 'reply',
        body: 'Oui, je regarde ça.',
        targetDeviceId: phone.device.id,
        meta: { replyTo: 'push_abc', notificationKey: '0|com.whatsapp|1|null', appName: 'WhatsApp' },
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const reply = created.data.push;
    assert.equal(reply.type, 'reply');
    assert.equal(reply.title, 'Réponse à WhatsApp');
    assert.equal(reply.meta.replyTo, 'push_abc');
    assert.equal(reply.meta.replyStatus, 'pending');
    assert.equal(reply.targetDeviceId, phone.device.id);

    await wsPhone.waitFor((m) => m.type === 'push' && m.push.id === reply.id);
    await wsDesktop.waitFor((m) => m.type === 'push' && m.push.id === reply.id);

    const statusUpdate = await api(ctx.base, 'POST', `/api/pushes/${reply.id}/reply-status`, {
      token: phone.token,
      body: { status: 'sent' },
    });
    assert.equal(statusUpdate.status, 200);
    assert.equal(statusUpdate.data.push.meta.replyStatus, 'sent');
    await wsDesktop.waitFor(
      (m) => m.type === 'push_updated' && m.push.id === reply.id && m.push.meta.replyStatus === 'sent',
    );

    const notPhone = await api(ctx.base, 'POST', `/api/pushes/${reply.id}/reply-status`, {
      token: desktop.token,
      body: { status: 'failed' },
    });
    assert.equal(notPhone.status, 403);

    // L’appareil expéditeur peut annuler une réponse encore en attente…
    const pendingReply = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: {
        type: 'reply',
        body: 'Tu es là ?',
        targetDeviceId: phone.device.id,
        meta: { replyTo: 'push_abc', notificationKey: '0|com.whatsapp|1|null', appName: 'WhatsApp' },
      },
    });
    assert.equal(pendingReply.status, 201, JSON.stringify(pendingReply.data));
    const pendingId = pendingReply.data.push.id;
    await wsPhone.waitFor((m) => m.type === 'push' && m.push.id === pendingId);
    const cancelled = await api(ctx.base, 'POST', `/api/pushes/${pendingId}/reply-status`, {
      token: desktop.token,
      body: { status: 'failed', error: 'Le téléphone n’a pas répondu.' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.push.meta.replyStatus, 'failed');
    assert.equal(cancelled.data.push.meta.replyError, 'Le téléphone n’a pas répondu.');
    await wsPhone.waitFor(
      (m) => m.type === 'push_updated' && m.push.id === pendingId && m.push.meta.replyStatus === 'failed',
    );

    // …mais pas annuler une réponse déjà fixée (ici annulée), ni modifier un statut.
    const senderAfterCancel = await api(ctx.base, 'POST', `/api/pushes/${pendingId}/reply-status`, {
      token: desktop.token,
      body: { status: 'failed', error: 'Trop tard.' },
    });
    assert.equal(senderAfterCancel.status, 403);

    // Si le téléphone avait déjà traité la réponse, son statut « envoyée » reste accepté.
    const lateSent = await api(ctx.base, 'POST', `/api/pushes/${pendingId}/reply-status`, {
      token: phone.token,
      body: { status: 'sent' },
    });
    assert.equal(lateSent.status, 200);
    assert.equal(lateSent.data.push.meta.replyStatus, 'sent');
    assert.equal(lateSent.data.push.meta.replyError, undefined);

    const missingTarget = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'reply', body: 'Test', meta: { replyTo: 'push_abc' } },
    });
    assert.equal(missingTarget.status, 400);

    const toFirefox = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: { type: 'reply', body: 'Test', targetDeviceId: desktop.device.id, meta: { replyTo: 'push_abc' } },
    });
    assert.equal(toFirefox.status, 400);

    const emptyText = await api(ctx.base, 'POST', '/api/pushes', {
      token: desktop.token,
      body: { type: 'reply', body: '   ', targetDeviceId: phone.device.id, meta: { replyTo: 'push_abc' } },
    });
    assert.equal(emptyText.status, 400);

    const wrongType = await api(ctx.base, 'POST', `/api/pushes/${reply.id}/sms-status`, {
      token: phone.token,
      body: { status: 'sent' },
    });
    assert.equal(wrongType.status, 400);
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('appareils : présence, renommage, révocation et authentification WebSocket', async () => {
  const ctx = await startServer();
  const sockets = [];
  try {
    const phone = await register(ctx.base);
    const desktop = await login(ctx.base);

    const wsPhone = await connectWs(ctx.wsUrl, phone.token);
    sockets.push(wsPhone);

    const devicesBefore = await api(ctx.base, 'GET', '/api/devices', { token: phone.token });
    assert.equal(devicesBefore.data.devices.find((d) => d.id === phone.device.id).online, true);
    assert.equal(devicesBefore.data.devices.find((d) => d.id === desktop.device.id).online, false);

    const wsDesktop = await connectWs(ctx.wsUrl, desktop.token);
    sockets.push(wsDesktop);
    const presence = await wsPhone.waitFor(
      (m) => m.type === 'presence' && m.deviceId === desktop.device.id && m.online === true,
    );
    assert.equal(presence.online, true);

    const devicesAfter = await api(ctx.base, 'GET', '/api/devices', { token: phone.token });
    assert.equal(devicesAfter.data.devices.find((d) => d.id === desktop.device.id).online, true);

    const renamed = await api(ctx.base, 'PATCH', `/api/devices/${desktop.device.id}`, {
      token: phone.token,
      body: { name: 'Firefox du salon' },
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.data.device.name, 'Firefox du salon');
    await wsDesktop.waitFor((m) => m.type === 'devices_changed');

    const emptyName = await api(ctx.base, 'PATCH', `/api/devices/${desktop.device.id}`, {
      token: phone.token,
      body: { name: '   ' },
    });
    assert.equal(emptyName.status, 400);

    const deleted = await api(ctx.base, 'DELETE', `/api/devices/${desktop.device.id}`, {
      token: phone.token,
    });
    assert.equal(deleted.status, 204);
    await wsDesktop.waitForClose();

    const revokedSession = await api(ctx.base, 'GET', '/api/me', { token: desktop.token });
    assert.equal(revokedSession.status, 401);

    const listAfter = await api(ctx.base, 'GET', '/api/devices', { token: phone.token });
    assert.equal(listAfter.data.devices.some((d) => d.id === desktop.device.id), false);

    const invalidWs = new WebSocket(ctx.wsUrl);
    const closePromise = new Promise((resolve) => invalidWs.once('close', resolve));
    const errorPromise = new Promise((resolve) => {
      invalidWs.on('message', (raw) => resolve(JSON.parse(raw.toString())));
    });
    invalidWs.on('open', () => invalidWs.send(JSON.stringify({ type: 'auth', token: 'invalide' })));
    const wsError = await errorPromise;
    assert.equal(wsError.code, 'unauthorized');
    const closeCode = await closePromise;
    assert.equal(closeCode, 4001);

    const unauthorizedWs = new WebSocket(ctx.wsUrl);
    unauthorizedWs.on('open', () => unauthorizedWs.send(JSON.stringify({ type: 'ping' })));
    const requiredError = await new Promise((resolve) => {
      unauthorizedWs.on('message', (raw) => resolve(JSON.parse(raw.toString())));
    });
    assert.equal(requiredError.code, 'auth_required');
    unauthorizedWs.close();
  } finally {
    for (const socket of sockets) socket.close();
    await stopServer(ctx);
  }
});

test('erreurs HTTP : JSON invalide, route inconnue et exploring des paramètres', async () => {
  const ctx = await startServer();
  try {
    const invalidJson = await api(ctx.base, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":',
    });
    assert.equal(invalidJson.status, 400);
    assert.equal(invalidJson.data.code, 'invalid_json');

    const unknown = await api(ctx.base, 'GET', '/api/inconnu');
    assert.equal(unknown.status, 404);

    const phone = await register(ctx.base);
    const badType = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: { type: 'file', body: 'non' },
    });
    assert.equal(badType.status, 400);

    const badFilter = await api(ctx.base, 'GET', '/api/pushes?type=inconnu', {
      token: phone.token,
    });
    assert.equal(badFilter.status, 400);

    const badMeta = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: { type: 'note', body: 'Test', meta: ['pas', 'objet'] },
    });
    assert.equal(badMeta.status, 400);

    const oversizedJson = await api(ctx.base, 'POST', '/api/pushes', {
      token: phone.token,
      body: JSON.stringify({ type: 'note', body: 'x'.repeat(70 * 1024) }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(oversizedJson.status, 413);

    const preflight = await fetch(`${ctx.base}/api/pushes`, {
      method: 'OPTIONS',
      headers: { Origin: 'moz-extension://test', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');

    const notFoundId = await api(ctx.base, 'DELETE', '/api/pushes/push_inconnu', {
      token: phone.token,
    });
    assert.equal(notFoundId.status, 404);
  } finally {
    await stopServer(ctx);
  }
});
