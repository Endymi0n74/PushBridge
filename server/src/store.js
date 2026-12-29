import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createToken, hashToken } from './auth.js';
import { HttpError, newId, nowMs, toIso } from './util.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  model TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_device ON sessions(device_id);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pushes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_device_id TEXT NOT NULL REFERENCES devices(id),
  target_device_id TEXT REFERENCES devices(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_pushes_user_created ON pushes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pushes_file ON pushes(file_id);
`;

const PUSH_SELECT = `
SELECT p.*, d.name AS source_name, d.kind AS source_kind,
       f.name AS file_name, f.mime AS file_mime, f.size AS file_size
FROM pushes p
JOIN devices d ON d.id = p.source_device_id
LEFT JOIN files f ON f.id = p.file_id
`;

function serializeDevice(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    model: row.model ?? null,
    createdAt: toIso(row.created_at),
    lastSeenAt: toIso(row.last_seen_at),
  };
}

function parseMeta(raw) {
  try {
    const value = JSON.parse(raw || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function serializePushRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    title: row.title || '',
    body: row.body || '',
    url: row.url || null,
    file: row.file_id
      ? {
          id: row.file_id,
          name: row.file_name || 'fichier',
          mime: row.file_mime || 'application/octet-stream',
          size: row.file_size ?? 0,
          url: `/api/files/${row.file_id}`,
        }
      : null,
    meta: parseMeta(row.meta),
    targetDeviceId: row.target_device_id || null,
    sourceDevice: {
      id: row.source_device_id,
      name: row.source_name || 'Appareil',
      kind: row.source_kind || 'web',
    },
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function createStore({ dataDir }) {
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = new DatabaseSync(path.join(dataDir, 'pushbridge.db'));
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors.
      }
      throw error;
    }
  }

  function insertSession(userId, deviceId, timestamp) {
    const token = createToken();
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, device_id, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(hashToken(token), userId, deviceId, timestamp, timestamp);
    return token;
  }

  function getDeviceRow(userId, deviceId) {
    return db
      .prepare('SELECT * FROM devices WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
      .get(deviceId, userId);
  }

  function getPushRow(id) {
    return db.prepare(`${PUSH_SELECT} WHERE p.id = ?`).get(id);
  }

  function createUser({ email, passwordHash, deviceName, deviceKind, deviceModel }) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.', 'email_taken');
    }

    const timestamp = nowMs();
    const userId = newId('usr');
    const deviceId = newId('dev');

    try {
      return transaction(() => {
        db.prepare(
          'INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)',
        ).run(userId, email, passwordHash, timestamp);
        db.prepare(
          `INSERT INTO devices (id, user_id, name, kind, model, created_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(deviceId, userId, deviceName, deviceKind, deviceModel, timestamp, timestamp);
        const token = insertSession(userId, deviceId, timestamp);
        return {
          token,
          user: { id: userId, email },
          device: serializeDevice(getDeviceRow(userId, deviceId)),
        };
      });
    } catch (error) {
      if (String(error?.message || '').includes('UNIQUE constraint failed: users.email')) {
        throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.', 'email_taken');
      }
      throw error;
    }
  }

  function findUserByEmail(email) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  }

  function changePassword(userId, passwordHash, keepTokenHash) {
    transaction(() => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(
        userId,
        keepTokenHash,
      );
    });
  }

  function createDeviceSession(userId, { deviceName, deviceKind, deviceModel }) {
    const timestamp = nowMs();
    const deviceId = newId('dev');
    return transaction(() => {
      db.prepare(
        `INSERT INTO devices (id, user_id, name, kind, model, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(deviceId, userId, deviceName, deviceKind, deviceModel, timestamp, timestamp);
      const token = insertSession(userId, deviceId, timestamp);
      return {
        token,
        device: serializeDevice(getDeviceRow(userId, deviceId)),
      };
    });
  }

  function findSession(token) {
    if (typeof token !== 'string' || !token) return null;
    const tokenHash = hashToken(token);
    const row = db
      .prepare(
        `SELECT s.token_hash, s.created_at AS session_created_at,
                u.id AS user_id, u.email,
                d.id AS device_id, d.name AS device_name, d.kind AS device_kind,
                d.model AS device_model, d.created_at AS device_created_at,
                d.last_seen_at AS device_last_seen_at, d.revoked_at AS device_revoked_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN devices d ON d.id = s.device_id
         WHERE s.token_hash = ? AND d.revoked_at IS NULL`,
      )
      .get(tokenHash);
    if (!row) return null;
    return {
      tokenHash,
      user: { id: row.user_id, email: row.email },
      device: serializeDevice({
        id: row.device_id,
        name: row.device_name,
        kind: row.device_kind,
        model: row.device_model,
        created_at: row.device_created_at,
        last_seen_at: row.device_last_seen_at,
      }),
    };
  }

  function touchSession(tokenHash, deviceId) {
    const timestamp = nowMs();
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(timestamp, tokenHash);
    db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(timestamp, deviceId);
  }

  function deleteSession(tokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  function listDevices(userId) {
    return db
      .prepare(
        `SELECT * FROM devices
         WHERE user_id = ? AND revoked_at IS NULL
         ORDER BY created_at ASC, id ASC`,
      )
      .all(userId)
      .map(serializeDevice);
  }

  function getDevice(userId, deviceId) {
    const row = getDeviceRow(userId, deviceId);
    return row ? serializeDevice(row) : null;
  }

  function renameDevice(userId, deviceId, name) {
    const result = db
      .prepare(
        `UPDATE devices SET name = ?
         WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .run(name, deviceId, userId);
    if (result.changes === 0) return null;
    return getDevice(userId, deviceId);
  }

  function revokeDevice(userId, deviceId) {
    const timestamp = nowMs();
    return transaction(() => {
      const result = db
        .prepare(
          `UPDATE devices SET revoked_at = ?
           WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
        )
        .run(timestamp, deviceId, userId);
      if (result.changes === 0) return false;
      db.prepare('DELETE FROM sessions WHERE device_id = ?').run(deviceId);
      return true;
    });
  }

  function createPush({
    userId,
    sourceDeviceId,
    targetDeviceId = null,
    type,
    title = '',
    body = '',
    url = null,
    fileId = null,
    meta = {},
  }) {
    const id = newId('push');
    const timestamp = nowMs();
    db.prepare(
      `INSERT INTO pushes
       (id, user_id, source_device_id, target_device_id, type, title, body, url, file_id, meta, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      userId,
      sourceDeviceId,
      targetDeviceId,
      type,
      title,
      body,
      url,
      fileId,
      JSON.stringify(meta),
      timestamp,
      timestamp,
    );
    return serializePushRow(getPushRow(id));
  }

  function listPushes(userId, deviceId, { limit = 100, type = null, before = null } = {}) {
    const clauses = [
      'p.user_id = ?',
      'p.deleted_at IS NULL',
      '(p.target_device_id IS NULL OR p.target_device_id = ? OR p.source_device_id = ?)',
    ];
    const params = [userId, deviceId, deviceId];

    if (type) {
      clauses.push('p.type = ?');
      params.push(type);
    }
    if (before) {
      clauses.push('p.created_at < ?');
      params.push(before);
    }

    const rows = db
      .prepare(
        `${PUSH_SELECT}
         WHERE ${clauses.join(' AND ')}
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`,
      )
      .all(...params, limit + 1);

    const hasMore = rows.length > limit;
    return {
      pushes: rows.slice(0, limit).map(serializePushRow),
      hasMore,
    };
  }

  function listPendingOutgoingSms(userId, deviceId) {
    const rows = db
      .prepare(
        `${PUSH_SELECT}
         WHERE p.user_id = ? AND p.deleted_at IS NULL AND p.type = 'sms' AND p.target_device_id = ?
         ORDER BY p.created_at ASC, p.id ASC`,
      )
      .all(userId, deviceId);
    return rows
      .map(serializePushRow)
      .filter((push) => push.meta?.direction === 'out' && push.meta?.smsStatus === 'pending');
  }

  function getVisiblePush(userId, deviceId, pushId) {
    const row = db
      .prepare(
        `${PUSH_SELECT}
         WHERE p.id = ? AND p.user_id = ? AND p.deleted_at IS NULL
           AND (p.target_device_id IS NULL OR p.target_device_id = ? OR p.source_device_id = ?)`,
      )
      .get(pushId, userId, deviceId, deviceId);
    return serializePushRow(row);
  }

  function updateSmsStatus({ userId, deviceId, pushId, status, error = null }) {
    const row = db.prepare('SELECT * FROM pushes WHERE id = ? AND user_id = ? AND deleted_at IS NULL').get(
      pushId,
      userId,
    );
    if (!row) {
      throw new HttpError(404, 'Envoi introuvable.', 'not_found');
    }
    if (row.type !== 'sms') {
      throw new HttpError(400, "Cet envoi n'est pas un SMS.");
    }
    if (row.target_device_id !== deviceId) {
      throw new HttpError(403, 'Seul le téléphone destinataire peut modifier ce statut.');
    }

    const meta = parseMeta(row.meta);
    meta.smsStatus = status;
    if (status === 'failed' && error) {
      meta.smsError = String(error).slice(0, 300);
    } else {
      delete meta.smsError;
    }

    db.prepare('UPDATE pushes SET meta = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(meta),
      nowMs(),
      pushId,
    );
    return serializePushRow(getPushRow(pushId));
  }

  function updateReplyStatus({ userId, deviceId, pushId, status, error = null }) {
    const row = db.prepare('SELECT * FROM pushes WHERE id = ? AND user_id = ? AND deleted_at IS NULL').get(
      pushId,
      userId,
    );
    if (!row) {
      throw new HttpError(404, 'Envoi introuvable.', 'not_found');
    }
    if (row.type !== 'reply') {
      throw new HttpError(400, "Cet envoi n'est pas une réponse.");
    }
    const meta = parseMeta(row.meta);
    const fromTarget = row.target_device_id === deviceId;
    // L’appareil qui a envoyé la réponse peut l’annuler tant que le téléphone
    // ne l’a pas traitée (statut encore « pending »). Le téléphone ignore alors
    // cette réponse s’il se reconnecte plus tard : pas d’envoi en double après
    // un abandon ou une nouvelle tentative depuis le PC.
    const cancelBySender =
      row.source_device_id === deviceId &&
      (meta.replyStatus || 'pending') === 'pending' &&
      status === 'failed';
    if (!fromTarget && !cancelBySender) {
      throw new HttpError(403, 'Seul le téléphone destinataire peut modifier ce statut.');
    }

    meta.replyStatus = status;
    if (status === 'failed' && error) {
      meta.replyError = String(error).slice(0, 300);
    } else {
      delete meta.replyError;
    }

    db.prepare('UPDATE pushes SET meta = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(meta),
      nowMs(),
      pushId,
    );
    return serializePushRow(getPushRow(pushId));
  }

  function deletePush(userId, pushId) {
    return transaction(() => {
      const row = db.prepare('SELECT * FROM pushes WHERE id = ? AND user_id = ?').get(pushId, userId);
      if (!row) return { found: false };
      if (row.deleted_at) return { found: true, alreadyDeleted: true, pushId };

      const timestamp = nowMs();
      db.prepare('UPDATE pushes SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
        timestamp,
        timestamp,
        pushId,
      );

      let fileIdToUnlink = null;
      if (row.file_id) {
        const remaining = db
          .prepare('SELECT COUNT(*) AS count FROM pushes WHERE file_id = ? AND deleted_at IS NULL')
          .get(row.file_id);
        if (!remaining || remaining.count === 0) {
          db.prepare('DELETE FROM files WHERE id = ?').run(row.file_id);
          fileIdToUnlink = row.file_id;
        }
      }
      return { found: true, alreadyDeleted: false, pushId, fileIdToUnlink };
    });
  }

  function filePath(fileId) {
    return path.join(uploadsDir, fileId);
  }

  async function createFilePush({
    userId,
    sourceDeviceId,
    targetDeviceId = null,
    name,
    mime,
    buffer,
  }) {
    const fileId = newId('file');
    const pushId = newId('push');
    const timestamp = nowMs();
    const destination = filePath(fileId);

    await fs.promises.writeFile(destination, buffer, { flag: 'wx' });

    try {
      transaction(() => {
        db.prepare(
          'INSERT INTO files (id, user_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(fileId, userId, name, mime, buffer.length, timestamp);
        db.prepare(
          `INSERT INTO pushes
           (id, user_id, source_device_id, target_device_id, type, title, body, url, file_id, meta, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'file', ?, '', NULL, ?, '{}', ?, ?)`,
        ).run(pushId, userId, sourceDeviceId, targetDeviceId, name, fileId, timestamp, timestamp);
      });
    } catch (error) {
      await fs.promises.unlink(destination).catch(() => {});
      throw error;
    }

    return serializePushRow(getPushRow(pushId));
  }

  function getFile(userId, fileId) {
    return db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(fileId, userId) || null;
  }

  function close() {
    db.close();
  }

  return {
    uploadsDir,
    filePath,
    createUser,
    findUserByEmail,
    changePassword,
    createDeviceSession,
    findSession,
    touchSession,
    deleteSession,
    listDevices,
    getDevice,
    renameDevice,
    revokeDevice,
    createPush,
    listPushes,
    listPendingOutgoingSms,
    getVisiblePush,
    updateSmsStatus,
    updateReplyStatus,
    deletePush,
    createFilePush,
    getFile,
    close,
  };
}
