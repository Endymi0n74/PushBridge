/* global globalThis */
(() => {
  'use strict';

  // Couleurs de base des applications connues (couleurs de marque).
  // Les variantes claires/foncées sont calculées ensuite pour rester lisibles.
  const KNOWN_APP_COLORS = [
    { names: ['gmail'], packages: ['com.google.android.gm'], color: '#EA4335' },
    { names: ['whatsapp'], packages: ['com.whatsapp', 'com.whatsapp.w4b'], color: '#25D366' },
    { names: ['messenger'], packages: ['com.facebook.orca'], color: '#0084FF' },
    {
      names: ['telegram'],
      packages: ['org.telegram.messenger', 'org.telegram.messenger.web', 'org.telegram.plus'],
      color: '#229ED9',
    },
    { names: ['signal'], packages: ['org.thoughtcrime.securesms'], color: '#3A76F0' },
    { names: ['discord'], packages: ['com.discord'], color: '#5865F2' },
    { names: ['slack'], packages: ['com.slack'], color: '#611F69' },
    { names: ['instagram'], packages: ['com.instagram.android'], color: '#E1306C' },
    { names: ['snapchat'], packages: ['com.snapchat.android'], color: '#E0B000' },
    {
      names: ['tiktok'],
      packages: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'],
      color: '#FE2C55',
    },
    { names: ['youtube'], packages: ['com.google.android.youtube'], color: '#FF0000' },
    { names: ['twitter', 'x'], packages: ['com.twitter.android'], color: '#1D9BF0' },
    { names: ['facebook'], packages: ['com.facebook.katana', 'com.facebook.lite'], color: '#1877F2' },
    { names: ['outlook'], packages: ['com.microsoft.office.outlook'], color: '#0F6CBD' },
    { names: ['teams'], packages: ['com.microsoft.teams', 'com.microsoft.teams2'], color: '#6264A7' },
    { names: ['linkedin'], packages: ['com.linkedin.android'], color: '#0A66C2' },
    { names: ['spotify'], packages: ['com.spotify.music'], color: '#1DB954' },
    { names: ['netflix'], packages: ['com.netflix.mediaclient'], color: '#E50914' },
    { names: ['reddit'], packages: ['com.reddit.frontpage'], color: '#FF4500' },
    { names: ['twitch'], packages: ['tv.twitch.android.app'], color: '#9146FF' },
    { names: ['leboncoin'], packages: ['fr.leboncoin'], color: '#FF6E14' },
    {
      names: ['amazon'],
      packages: [
        'com.amazon.mshop.android.shopping',
        'fr.amazon.mshop.android.shopping',
        'in.amazon.mshop.android.shopping',
        'uk.amazon.mshop.android.shopping',
      ],
      color: '#FF9900',
    },
    { names: ['google drive', 'drive'], packages: ['com.google.android.apps.docs'], color: '#1FA463' },
    { names: ['google'], packages: ['com.google.android.googlequicksearchbox'], color: '#4285F4' },
  ];

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Hachage mélangé (type xmur3) : de petites différences de nom donnent des
  // teintes bien différentes, sans motif répétitif entre applications voisines.
  function hashString(value) {
    let hash = 1779033703 ^ value.length;
    for (let index = 0; index < value.length; index += 1) {
      hash = Math.imul(hash ^ value.charCodeAt(index), 3432918353);
      hash = (hash << 13) | (hash >>> 19);
    }
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    return (hash ^ (hash >>> 16)) >>> 0;
  }

  function normalizeHex(value) {
    let hex = String(value || '').trim().replace(/^#/, '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    if (!/^[0-9a-f]{6}$/i.test(hex)) return '';
    return `#${hex.toLowerCase()}`;
  }

  function hexToRgb(hex) {
    const normalized = normalizeHex(hex);
    if (!normalized) return null;
    const value = normalized.slice(1);
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  }

  function rgbToHex(rgb) {
    return `#${rgb
      .map((part) => Math.max(0, Math.min(255, Math.round(part))).toString(16).padStart(2, '0'))
      .join('')}`;
  }

  function mixHex(colorA, colorB, weightA) {
    const rgbA = hexToRgb(colorA);
    const rgbB = hexToRgb(colorB);
    if (!rgbA || !rgbB) return normalizeHex(colorA) || '#000000';
    const weight = Math.max(0, Math.min(1, weightA));
    return rgbToHex(rgbA.map((part, index) => part * weight + rgbB[index] * (1 - weight)));
  }

  function luminance(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    const [red, green, blue] = rgb.map((part) => {
      const channel = part / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrastRatio(colorA, colorB) {
    const lumA = luminance(colorA);
    const lumB = luminance(colorB);
    return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
  }

  function hslToHex(hue, saturation, lightness) {
    const sat = Math.max(0, Math.min(100, saturation)) / 100;
    const light = Math.max(0, Math.min(100, lightness)) / 100;
    const chroma = (1 - Math.abs(2 * light - 1)) * sat;
    const sector = ((((hue % 360) + 360) % 360) / 60);
    const second = chroma * (1 - Math.abs((sector % 2) - 1));
    const offset = light - chroma / 2;
    let rgb;
    if (sector < 1) rgb = [chroma, second, 0];
    else if (sector < 2) rgb = [second, chroma, 0];
    else if (sector < 3) rgb = [0, chroma, second];
    else if (sector < 4) rgb = [0, second, chroma];
    else if (sector < 5) rgb = [second, 0, chroma];
    else rgb = [chroma, 0, second];
    return rgbToHex(rgb.map((part) => (part + offset) * 255));
  }

  // Couleur stable et presque unique pour une application inconnue :
  // la teinte, la saturation et la luminosité dérivent du nom du paquet ou de l'application.
  function fallbackColorFor(key) {
    const hash = hashString(key);
    const hue = hash % 360;
    const saturation = 60 + (Math.floor(hash / 360) % 21);
    const lightness = 42 + (Math.floor(hash / 7560) % 9);
    return hslToHex(hue, saturation, lightness);
  }

  // Assombrit une couleur jusqu'à obtenir un contraste suffisant sur un fond donné.
  function darkenUntilContrast(hex, backgroundHex, minRatio) {
    const base = normalizeHex(hex) || '#000000';
    for (let step = 0; step <= 20; step += 1) {
      const candidate = mixHex(base, '#000000', 1 - step / 20);
      if (contrastRatio(candidate, backgroundHex) >= minRatio) return candidate;
    }
    return '#000000';
  }

  function hexToRgba(hex, alpha) {
    const rgb = hexToRgb(hex) || [79, 70, 229];
    const value = Math.max(0, Math.min(1, Number(alpha) || 0));
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(value.toFixed(2))})`;
  }

  function nameMatches(appName, candidate) {
    if (appName === candidate) return true;
    // Les noms très courts (« X ») ne correspondent qu'à l'identique.
    if (candidate.length <= 2) return false;
    return appName.startsWith(`${candidate} `) || appName.endsWith(` ${candidate}`);
  }

  function appColorFor(meta) {
    const source = meta && typeof meta === 'object' ? meta : {};
    const packageName = normalizeText(source.packageName);
    const appName = normalizeText(source.appName);

    if (packageName) {
      const knownByPackage = KNOWN_APP_COLORS.find((app) => app.packages.includes(packageName));
      if (knownByPackage) return normalizeHex(knownByPackage.color);
    }
    if (appName) {
      const knownByName = KNOWN_APP_COLORS.find((app) =>
        app.names.some((candidate) => nameMatches(appName, candidate)),
      );
      if (knownByName) return normalizeHex(knownByName.color);
    }

    const key = packageName || appName;
    if (!key) return '';
    return fallbackColorFor(key);
  }

  // Variantes prêtes à l'emploi pour l'interface (texte blanc, fond clair, en-tête).
  function shadesForColor(baseHex) {
    const base = normalizeHex(baseHex) || '#4F46E5';
    const soft = mixHex(base, '#FFFFFF', 0.14);
    const ink = darkenUntilContrast(base, soft, 4.8);
    const button = darkenUntilContrast(base, '#FFFFFF', 4.6);
    const buttonDark = mixHex(button, '#000000', 0.82);
    const headerFrom = darkenUntilContrast(mixHex(base, '#0F1226', 0.42), '#FFFFFF', 6.5);
    const headerMid = darkenUntilContrast(mixHex(base, '#131734', 0.54), '#FFFFFF', 6);
    const headerTo = darkenUntilContrast(mixHex(base, '#191C44', 0.66), '#FFFFFF', 5.5);
    const glowA = hexToRgba(mixHex(base, '#FFFFFF', 0.45), 0.4);
    const glowB = hexToRgba(mixHex(base, '#FFFFFF', 0.15), 0.28);
    const edge = mixHex(base, '#FFFFFF', 0.6);
    return {
      base,
      soft,
      ink,
      button,
      buttonDark,
      headerFrom,
      headerMid,
      headerTo,
      headerText: '#ffffff',
      glowA,
      glowB,
      edge,
    };
  }

  // Accent d'un envoi : uniquement pour les notifications relayées depuis une
  // application (meta.appName ou meta.packageName). Sinon, aucun accent.
  function accentForPush(push) {
    if (!push || typeof push !== 'object' || push.type !== 'notification') return null;
    const meta = push.meta && typeof push.meta === 'object' ? push.meta : null;
    if (!meta) return null;
    const base = appColorFor(meta);
    return base ? shadesForColor(base) : null;
  }

  globalThis.PushBridgeColors = {
    appColorFor,
    accentForPush,
    shadesForColor,
  };
})();
