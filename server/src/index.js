import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPushBridgeServer } from './server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parsePort(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : fallback;
}

function parseMaxFileSize() {
  const mb = Number.parseInt(process.env.MAX_FILE_MB ?? '', 10);
  if (!Number.isFinite(mb) || mb < 1 || mb > 500) return 50 * 1024 * 1024;
  return mb * 1024 * 1024;
}

const port = parsePort(process.env.PORT, 8787);
const host = process.env.HOST || '127.0.0.1';
const dataDir = process.env.PUSHBridge_DATA_DIR
  ? path.resolve(process.env.PUSHBridge_DATA_DIR)
  : path.resolve(__dirname, '..', 'data');

const instance = createPushBridgeServer({
  dataDir,
  maxFileSize: parseMaxFileSize(),
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[PushBridge] Arrêt (${signal})…`);
  try {
    await instance.close();
  } catch (error) {
    console.error('[PushBridge] Erreur pendant l’arrêt :', error);
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

try {
  const info = await instance.listen(port, host);
  const shownHost = info.host === '0.0.0.0' || info.host === '::' ? 'localhost' : info.host;
  console.log(`[PushBridge] Serveur prêt sur http://${shownHost}:${info.port}`);
  console.log(`[PushBridge] Dossier de données : ${dataDir}`);
  if (host === '127.0.0.1' || host === 'localhost') {
    console.log('[PushBridge] Pour un accès depuis un téléphone, relancez avec HOST=0.0.0.0.');
  }
} catch (error) {
  console.error('[PushBridge] Impossible de démarrer le serveur :', error.message);
  await instance.close().catch(() => {});
  process.exit(1);
}
