/* global browser, chrome */
(() => {
  'use strict';

  // env.js (chargé avant ce script) fournit l’espace de noms : `browser` sous
  // Firefox, `chrome` sous Chrome / Edge.
  const ext = globalThis.PushBridgeEnv?.ext || null;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_PATHS = {
    send: ['m22 2-7 20-4-9-9-4Z', 'M22 2 11 13'],
    x: ['M18 6 6 18', 'm6 6 12 12'],
    bell: [
      'M10.268 21a2 2 0 0 0 3.464 0',
      'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
    ],
    'arrow-right': ['M5 12h14', 'm12 5 7 7-7 7'],
    external: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
    copy: [
      'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
      'M8 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z',
    ],
    inbox: [
      'M22 12h-6l-2 3h-4l-2-3H2',
      'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    ],
    note: [
      'M12 20h9',
      'M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z',
    ],
    link: [
      'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
      'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    ],
    clipboard: [
      'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
      'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
    ],
    file: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4'],
    sms: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  };
  const TYPE_ICONS = {
    note: 'note',
    link: 'link',
    clipboard: 'clipboard',
    file: 'file',
    notification: 'bell',
    sms: 'sms',
  };

  const STYLE = `
    :host { all: initial; }
    .pb-root {
      position: relative;
      width: 360px;
      max-width: calc(100vw - 24px);
      overflow: hidden;
      border-radius: 16px;
      background: #f4f5fb;
      color: #111827;
      font-family: "Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      text-align: left;
      pointer-events: auto;
      box-shadow: 0 18px 50px rgba(15, 23, 42, 0.32), 0 2px 8px rgba(15, 23, 42, 0.18);
      animation: pb-in 0.18s ease-out both;
      --pb-header-from: #11142b;
      --pb-header-mid: #1e1b4b;
      --pb-header-to: #312e81;
      --pb-glow-a: rgba(34, 211, 238, 0.45);
      --pb-glow-b: rgba(139, 92, 246, 0.55);
      --pb-logo-from: #5b5bf7;
      --pb-logo-to: #06b6d4;
      --pb-type-bg: linear-gradient(135deg, #eef0ff, #e6f8ff);
      --pb-type-fg: #4f46e5;
      --pb-badge-bg: #eef0ff;
      --pb-badge-fg: #4f46e5;
      --pb-sub-fg: #c7d2fe;
      --pb-x-fg: #e0e7ff;
      --pb-primary-from: #5b5bf7;
      --pb-primary-to: #4f46e5;
      --pb-focus: #818cf8;
      --pb-card-edge: #e6e8f2;
    }
    @keyframes pb-in {
      from { opacity: 0; transform: translateY(-8px) scale(0.98); }
      to { opacity: 1; transform: none; }
    }
    .pb-top {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 12px;
      color: #ffffff;
      background:
        radial-gradient(200px 110px at 90% -30%, var(--pb-glow-a), transparent 70%),
        radial-gradient(200px 150px at -10% 120%, var(--pb-glow-b), transparent 70%),
        linear-gradient(135deg, var(--pb-header-from) 0%, var(--pb-header-mid) 55%, var(--pb-header-to) 100%);
    }
    .pb-brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .pb-logo {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 26px;
      height: 26px;
      border-radius: 8px;
      background: linear-gradient(135deg, var(--pb-logo-from), var(--pb-logo-to));
      color: #ffffff;
    }
    .pb-brand-text { display: flex; flex-direction: column; min-width: 0; }
    .pb-name { font-size: 13.5px; font-weight: 750; letter-spacing: -0.2px; line-height: 1.15; }
    .pb-sub {
      margin-top: 1px;
      color: var(--pb-sub-fg);
      font-size: 10.5px;
      font-weight: 550;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pb-x {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.08);
      color: var(--pb-x-fg);
      cursor: pointer;
    }
    .pb-x:hover { background: rgba(255, 255, 255, 0.18); color: #ffffff; }
    .pb-main { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 6px; }
    .pb-card {
      padding: 9px 11px;
      border: 1px solid var(--pb-card-edge);
      border-radius: 14px;
      background: #ffffff;
      box-shadow: 0 6px 16px rgba(30, 27, 75, 0.07);
    }
    .pb-card-top { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    .pb-type {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 28px;
      height: 28px;
      border-radius: 9px;
      background: var(--pb-type-bg);
      color: var(--pb-type-fg);
    }
    .pb-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .pb-badge {
      align-self: flex-start;
      max-width: 100%;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--pb-badge-bg);
      color: var(--pb-badge-fg);
      font-size: 10.5px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pb-source {
      color: #6b7280;
      font-size: 11.5px;
      font-weight: 550;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pb-title {
      margin: 0 0 3px;
      color: #111827;
      font-size: 14px;
      font-weight: 750;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .pb-msg {
      margin: 0;
      color: #2f3648;
      font-size: 12.5px;
      line-height: 1.42;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .pb-extra {
      margin: 6px 0 0;
      color: #6b7280;
      font-size: 12px;
      line-height: 1.45;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .pb-actions { display: flex; flex-direction: column; gap: 5px; }
    .pb-primary {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      width: 100%;
      height: 32px;
      padding: 0 10px;
      border: none;
      border-radius: 10px;
      background: linear-gradient(135deg, var(--pb-primary-from), var(--pb-primary-to));
      color: #ffffff;
      font: inherit;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .pb-primary:hover { filter: brightness(1.06); }
    .pb-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .pb-ghost {
      flex: 1 1 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 27px;
      padding: 0 8px;
      border: 1px solid #e6e8f2;
      border-radius: 9px;
      background: #ffffff;
      color: #374151;
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .pb-ghost:hover { background: #f8f9fe; border-color: #d8dbea; }
    .pb-ghost:disabled { opacity: 0.75; cursor: default; }
    .pb-foot {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 3px 12px 7px;
      color: #6b7280;
      font-size: 10.5px;
      font-weight: 550;
      text-align: center;
    }
    .pb-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; }
    .pb-dot.on { background: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.16); }
    .pb-root button:focus-visible { outline: 2px solid var(--pb-focus); outline-offset: 1px; }
  `;

  let hostEl = null;
  let hideTimer = null;
  let activeAlert = null;
  let activeCtx = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function icon(name, size) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.flex = 'none';
    for (const d of ICON_PATHS[name] || ICON_PATHS.bell) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function makeButton(className, action, label, iconName, iconSize) {
    const btn = el('button', className);
    btn.type = 'button';
    btn.setAttribute('data-act', action);
    if (iconName) btn.appendChild(icon(iconName, iconSize || 14));
    btn.appendChild(el('span', '', label));
    return btn;
  }

  function applyStyle(shadow) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      shadow.adoptedStyleSheets = [sheet];
      return;
    } catch {
      // Repli : élément style classique.
    }
    const style = document.createElement('style');
    style.textContent = STYLE;
    shadow.appendChild(style);
  }

  function applyAccent(root, accent) {
    if (!accent || typeof accent !== 'object') return;
    const hexPattern = /^#[0-9a-f]{6}$/i;
    const colorPattern = /^rgba?\([\d\s.,]+\)$/;
    const hexVars = {
      '--pb-header-from': accent.headerFrom,
      '--pb-header-mid': accent.headerMid,
      '--pb-header-to': accent.headerTo,
      '--pb-logo-from': accent.button,
      '--pb-logo-to': accent.buttonDark,
      '--pb-type-bg': accent.soft,
      '--pb-type-fg': accent.ink,
      '--pb-badge-bg': accent.soft,
      '--pb-badge-fg': accent.ink,
      '--pb-sub-fg': accent.headerText,
      '--pb-x-fg': accent.headerText,
      '--pb-primary-from': accent.button,
      '--pb-primary-to': accent.buttonDark,
      '--pb-focus': accent.ink,
      '--pb-card-edge': accent.edge,
    };
    for (const [name, value] of Object.entries(hexVars)) {
      if (typeof value === 'string' && hexPattern.test(value)) root.style.setProperty(name, value);
    }
    const colorVars = {
      '--pb-glow-a': accent.glowA,
      '--pb-glow-b': accent.glowB,
    };
    for (const [name, value] of Object.entries(colorVars)) {
      if (typeof value === 'string' && colorPattern.test(value)) root.style.setProperty(name, value);
    }
  }

  function build(alert) {
    const root = el('div', 'pb-root');
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Alerte PushBridge');
    applyAccent(root, alert.accent);

    const top = el('header', 'pb-top');
    const brand = el('div', 'pb-brand');
    const logo = el('span', 'pb-logo');
    logo.appendChild(icon('send', 16));
    const brandText = el('div', 'pb-brand-text');
    brandText.appendChild(el('span', 'pb-name', 'PushBridge'));
    brandText.appendChild(el('span', 'pb-sub', alert.subtitle || 'Alerte'));
    brand.appendChild(logo);
    brand.appendChild(brandText);
    const closeIconBtn = el('button', 'pb-x');
    closeIconBtn.type = 'button';
    closeIconBtn.setAttribute('data-act', 'close');
    closeIconBtn.setAttribute('aria-label', 'Fermer l’alerte');
    closeIconBtn.title = 'Fermer';
    closeIconBtn.appendChild(icon('x', 16));
    top.appendChild(brand);
    top.appendChild(closeIconBtn);
    root.appendChild(top);

    const main = el('main', 'pb-main');
    const card = el('article', 'pb-card');
    const cardTop = el('div', 'pb-card-top');
    const typeBox = el('span', 'pb-type');
    typeBox.appendChild(icon(TYPE_ICONS[alert.type] || 'bell', 17));
    const meta = el('div', 'pb-meta');
    if (alert.badge) meta.appendChild(el('span', 'pb-badge', alert.badge));
    const sourceLine = alert.timeText ? `${alert.source} · ${alert.timeText}` : alert.source || '';
    meta.appendChild(el('span', 'pb-source', sourceLine));
    cardTop.appendChild(typeBox);
    cardTop.appendChild(meta);
    card.appendChild(cardTop);
    if (alert.title) card.appendChild(el('h1', 'pb-title', alert.title));
    if (alert.message) card.appendChild(el('p', 'pb-msg', alert.message));
    if (alert.extra) card.appendChild(el('p', 'pb-extra', alert.extra));
    main.appendChild(card);

    const actions = el('div', 'pb-actions');
    const mainAction = alert.mainAction || 'open';
    const mainLabel =
      mainAction === 'link' ? 'Ouvrir le lien' : mainAction === 'feed' ? 'Ouvrir PushBridge' : 'Ouvrir dans PushBridge';
    const mainIcon = mainAction === 'link' ? 'external' : 'arrow-right';
    actions.appendChild(makeButton('pb-primary', mainAction, mainLabel, mainIcon, 15));

    const row = el('div', 'pb-row');
    if (!alert.demo && alert.copyText) {
      row.appendChild(makeButton('pb-ghost', 'copy', 'Copier', 'copy', 13));
    }
    if (!alert.demo) {
      row.appendChild(makeButton('pb-ghost', 'feed', 'Tout le flux', 'inbox', 13));
    }
    row.appendChild(makeButton('pb-ghost', 'close', 'Fermer', 'x', 13));
    actions.appendChild(row);
    main.appendChild(actions);
    root.appendChild(main);

    const foot = el('footer', 'pb-foot');
    foot.appendChild(el('span', 'pb-dot' + (alert.connected ? ' on' : '')));
    foot.appendChild(el('span', '', alert.footText || ''));
    root.appendChild(foot);
    return root;
  }

  function removeHost() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    activeAlert = null;
    activeCtx = null;
    if (hostEl) {
      try {
        hostEl.remove();
      } catch {
        // Déjà retirée.
      }
      hostEl = null;
    }
  }

  function sendMessage(message) {
    if (!ext?.runtime?.sendMessage) return;
    try {
      const pending = ext.runtime.sendMessage(message);
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {
      // Extension rechargée : l’alerte se ferme quand même.
    }
  }

  async function copyToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // On tente l’ancienne méthode ci-dessous.
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '-9999px';
      area.style.opacity = '0';
      const previous = document.activeElement;
      (document.documentElement || document.body).appendChild(area);
      area.focus();
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus({ preventScroll: true });
        } catch {
          // Le focus revient au mieux.
        }
      }
      return ok;
    } catch {
      return false;
    }
  }

  async function handleButton(action, btn) {
    if (!activeAlert) return;
    const alert = activeAlert;
    if (action === 'close') {
      removeHost();
      sendMessage({ type: 'alertAction', action: 'close' });
      return;
    }
    if (action === 'copy') {
      const ok = await copyToClipboard(alert.copyText || '');
      const label = btn.querySelector('span');
      if (label) label.textContent = ok ? 'Copié' : 'Copie impossible';
      btn.disabled = true;
      return;
    }
    if (action === 'feed' || action === 'open' || action === 'link') {
      removeHost();
      // L’alerte a pu survivre au minuteur du fond (survol, focus) : on renvoie
      // ce qu’il faut pour agir même si le fond l’a déjà oubliée.
      sendMessage({ type: 'alertAction', action, pushId: alert.id, pushType: alert.type, url: alert.url || '' });
    }
  }

  function showAlert(alert, durationMs) {
    if (!alert || typeof alert !== 'object') return;
    removeHost();
    const host = document.createElement('div');
    host.setAttribute('data-pushbridge-alert', '1');
    host.style.position = 'fixed';
    host.style.top = '12px';
    host.style.right = '12px';
    host.style.left = 'auto';
    host.style.bottom = 'auto';
    host.style.zIndex = '2147483647';
    host.style.pointerEvents = 'none';
    host.style.margin = '0';
    host.style.padding = '0';
    host.style.border = '0';
    host.style.background = 'transparent';
    host.style.width = 'auto';
    host.style.height = 'auto';
    const shadow = host.attachShadow({ mode: 'open' });
    applyStyle(shadow);
    const root = build(alert);
    const baseDuration = Math.max(500, Number(durationMs) || 3000);
    const ctx = {
      root,
      shadow,
      schedule(ms) {
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = setTimeout(removeHost, ms);
      },
      pause() {
        if (hideTimer) {
          clearTimeout(hideTimer);
          hideTimer = null;
        }
      },
      refresh() {
        if (!hostEl || activeCtx !== ctx) return;
        ctx.pause();
        if (!isHeld()) ctx.schedule(Math.min(baseDuration, 2200));
      },
    };
    root.addEventListener('click', (event) => {
      event.stopPropagation();
      const target = event.target && event.target.closest ? event.target.closest('button[data-act]') : null;
      if (!target) return;
      event.preventDefault();
      void handleButton(target.getAttribute('data-act'), target);
    });
    // Les touches appuyées sur un bouton de l’alerte ne doivent pas atteindre les raccourcis de la page.
    for (const type of ['keydown', 'keyup', 'keypress']) {
      root.addEventListener(type, (event) => event.stopPropagation());
    }
    root.addEventListener('mouseenter', () => ctx.pause());
    root.addEventListener('mouseleave', () => ctx.refresh());
    root.addEventListener('focusin', () => ctx.pause());
    root.addEventListener('focusout', () => setTimeout(() => ctx.refresh(), 0));
    shadow.appendChild(root);
    activeAlert = alert;
    activeCtx = ctx;
    hostEl = host;
    (document.documentElement || document.body).appendChild(host);
    ctx.schedule(baseDuration);
  }

  // Vrai tant que la souris survole l’alerte ou qu’un de ses boutons a le focus :
  // l’alerte reste ouverte au-delà des 3 secondes pour laisser le temps de cliquer.
  function isHeld() {
    const ctx = activeCtx;
    if (!ctx || !hostEl) return false;
    try {
      if (ctx.root.matches(':hover')) return true;
      if (ctx.shadow.activeElement) return true;
    } catch {
      // :hover ou activeElement indisponible : on se fie à ce qui est disponible.
    }
    return false;
  }

  if (ext && ext.runtime && ext.runtime.onMessage) {
    ext.runtime.onMessage.addListener((message) => {
      if (!message || message.type !== 'pushbridgeAlert') return undefined;
      if (message.action === 'show') {
        showAlert(message.alert, message.durationMs);
      } else if (message.action === 'hide') {
        // Le minuteur du fond se déclenche après 3 s : si l’utilisateur survole
        // l’alerte ou utilise un de ses boutons, elle reste affichée.
        if (!isHeld()) removeHost();
      }
      return undefined;
    });
  }
})();
