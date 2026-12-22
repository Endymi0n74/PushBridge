/* global browser, chrome */
(() => {
  'use strict';

  // Firefox et Chromium 148+ exposent tous deux `browser` ; on reconnaît
  // Firefox à son schéma d’URL (moz-extension:) ou à son agent utilisateur.
  function detectFirefox() {
    try {
      const base = chrome.runtime.getURL('');
      if (base.startsWith('moz-extension:')) return true;
      if (base.startsWith('chrome-extension:')) return false;
    } catch {
      // Repli sur l’agent utilisateur.
    }
    const agent = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
    return /\bFirefox\//.test(agent);
  }

  const isFirefox = detectFirefox();
  const hasChromeRuntime = typeof chrome !== 'undefined' && Boolean(chrome?.runtime?.id);
  const hasBrowserRuntime = typeof browser !== 'undefined' && Boolean(browser?.runtime?.id);
  // Firefox : espace de noms `browser` (promesses). Chrome / Edge : `chrome`
  // (les méthodes renvoient aussi des promesses en Manifest V3). Le mock de
  // test (page autonome) est prioritaire.
  const ext =
    globalThis.__PUSHBridge_MOCK__ ||
    (isFirefox ? (hasBrowserRuntime ? browser : null) : hasChromeRuntime ? chrome : null) ||
    null;
  const isChromium = !isFirefox && hasChromeRuntime;
  const actionApi = ext ? ext.action || ext.browserAction || null : null;

  // Nom du navigateur pour le nom de l’appareil et le libellé de type.
  function browserFamily() {
    if (isFirefox) return 'Firefox';
    let agent = '';
    try {
      agent = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
    } catch {
      // Nom générique.
    }
    if (/\bEdg\//.test(agent)) return 'Edge';
    return 'Chrome';
  }

  function selfKind() {
    return isFirefox ? 'firefox' : 'chrome';
  }

  function sanitizeDownloadName(name) {
    const cleaned = String(name || 'fichier')
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
      .replace(/^\.+/, '')
      .trim();
    return cleaned.slice(0, 180) || 'fichier';
  }

  // Récupère un fichier protégé par le jeton de session et renvoie son blob.
  // Utilisé par le fond Firefox et par la page de l’extension Chrome / Edge.
  async function fetchFileBlob({ serverUrl, token, fileId }) {
    const base = String(serverUrl || '').replace(/\/+$/, '');
    let response;
    try {
      response = await fetch(`${base}/api/files/${encodeURIComponent(fileId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new Error('Serveur injoignable. Vérifiez votre connexion.');
    }
    if (!response.ok) {
      let message = `Téléchargement impossible (${response.status}).`;
      try {
        const data = await response.json();
        if (data?.error) message = data.error;
      } catch {
        // Conserver le message générique.
      }
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return response.blob();
  }

  globalThis.PushBridgeEnv = {
    isFirefox,
    isChromium,
    ext,
    actionApi,
    browserFamily,
    selfKind,
    sanitizeDownloadName,
    fetchFileBlob,
  };
})();
