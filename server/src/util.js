import { randomBytes } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function newId(prefix) {
  return `${prefix}_${randomBytes(9).toString('base64url')}`;
}

export function nowMs() {
  return Date.now();
}

export function toIso(ms) {
  return ms == null ? null : new Date(ms).toISOString();
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Adresse e-mail invalide.');
  }
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Adresse e-mail invalide.');
  }
  return email;
}

export function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 200) {
    throw new HttpError(400, 'Le mot de passe doit contenir entre 8 et 200 caractères.');
  }
  return value;
}

function stripControlChars(value) {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateDeviceName(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, "Le nom de l'appareil est requis.");
  }
  const name = stripControlChars(value);
  if (!name || name.length > 80) {
    throw new HttpError(400, "Le nom de l'appareil doit contenir entre 1 et 80 caractères.");
  }
  return name;
}

export function validateDeviceKind(value) {
  if (!['android', 'firefox', 'chrome', 'web'].includes(value)) {
    throw new HttpError(400, "Type d'appareil invalide.");
  }
  return value;
}

export function validateDeviceModel(value) {
  if (value == null) return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, "Modèle d'appareil invalide.");
  }
  const model = stripControlChars(value).slice(0, 80);
  return model || null;
}

export function optionalText(value, { name = 'Texte', max = 20000, trim = true } = {}) {
  if (value == null) return '';
  if (typeof value !== 'string') {
    throw new HttpError(400, `${name} invalide.`);
  }
  const text = trim ? value.trim() : value;
  if (text.length > max) {
    throw new HttpError(400, `${name} trop long (${max} caractères maximum).`);
  }
  return text;
}

export function requiredText(value, { name = 'Texte', max = 20000 } = {}) {
  const text = optionalText(value, { name, max });
  if (!text) {
    throw new HttpError(400, `${name} requis.`);
  }
  return text;
}

export function validateHttpUrl(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Lien invalide.');
  }
  const raw = value.trim();
  if (!raw || raw.length > 2048) {
    throw new HttpError(400, 'Lien invalide.');
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new HttpError(400, 'Lien invalide.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new HttpError(400, 'Seuls les liens http et https sont acceptés.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, 'Les liens avec identifiants intégrés ne sont pas acceptés.');
  }
  return parsed.href;
}

export function cleanMeta(value) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Métadonnées invalides.');
  }
  let json;
  try {
    json = JSON.stringify(value);
  } catch {
    throw new HttpError(400, 'Métadonnées invalides.');
  }
  if (json.length > 16384) {
    throw new HttpError(400, 'Métadonnées trop volumineuses.');
  }
  return JSON.parse(json);
}

export function sanitizeFileName(value) {
  let name = typeof value === 'string' ? value : '';
  name = name.replace(/\\/g, '/');
  name = name.slice(name.lastIndexOf('/') + 1);
  name = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[<>:"|?*]/g, '_').trim();
  name = name.replace(/^\.+/, '');
  if (!name) name = 'fichier';
  if (name.length > 180) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : '';
    name = name.slice(0, 180 - ext.length) + ext;
  }
  return name;
}

export function validateMime(value) {
  const fallback = 'application/octet-stream';
  if (typeof value !== 'string') return fallback;
  const mime = value.split(';')[0].trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(mime)) {
    return fallback;
  }
  return mime.slice(0, 120);
}

export function parsePositiveInt(value, { fallback, min = 1, max = 1000 } = {}) {
  if (value == null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}
