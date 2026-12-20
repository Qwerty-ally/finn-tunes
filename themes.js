// Finn Tunes themes: 8 dark + 8 light. Loaded in <head> so the page never flashes the wrong colors.
// Fans can pick their own (saved on their device); the admin sets the default for everyone else.
(() => {
  const T = (name, mode, c) => ({ name, mode, ...c });
  const THEMES = {
    // ---------- dark ----------
    'midnight-grape': T('Midnight Grape', 'dark', { bg: '#08080b', bg2: '#121218', card: '#17171f', card2: '#20202b', line: '#2a2a35', text: '#f4f4f7', muted: '#9d9dad', accent: '#8b5cf6', accent2: '#c4a8ff', pink: '#ec4899', player: '#000000' }),
    'neon-arcade': T('Neon Arcade', 'dark', { bg: '#05060a', bg2: '#0c0e16', card: '#111522', card2: '#181e30', line: '#222a40', text: '#eafcff', muted: '#8b9bb8', accent: '#00e5ff', accent2: '#5ff3ff', pink: '#ff2bd6', onAccent: '#001018', player: '#02030a' }),
    'deep-sea-dive': T('Deep Sea Dive', 'dark', { bg: '#03101a', bg2: '#071a28', card: '#0b2335', card2: '#102d44', line: '#163a55', text: '#e6f6ff', muted: '#86a9bf', accent: '#14b8a6', accent2: '#5eead4', pink: '#3b82f6', onAccent: '#00201c', player: '#020b12' }),
    'ember-glow': T('Ember Glow', 'dark', { bg: '#0f0806', bg2: '#1a0e0a', card: '#23130e', card2: '#2e1912', line: '#3d2219', text: '#fff1ea', muted: '#c09a8a', accent: '#ff6b2c', accent2: '#ffa071', pink: '#ff2d55', onAccent: '#1a0600', player: '#080403' }),
    'forest-rave': T('Forest Rave', 'dark', { bg: '#050c07', bg2: '#0a160d', card: '#0f1f13', card2: '#15291a', line: '#1e3824', text: '#ecfdf0', muted: '#8fb59a', accent: '#22c55e', accent2: '#86efac', pink: '#a3e635', onAccent: '#03140a', player: '#030805' }),
    'cherry-cola': T('Cherry Cola', 'dark', { bg: '#0e0607', bg2: '#19090c', card: '#220d11', card2: '#2d1217', line: '#3d1a20', text: '#fff0f2', muted: '#c2959c', accent: '#e11d48', accent2: '#fb7185', pink: '#f59e0b', player: '#070304' }),
    'galaxy-gold': T('Galaxy Gold', 'dark', { bg: '#070714', bg2: '#0e0e22', card: '#14142d', card2: '#1b1b3a', line: '#26264d', text: '#f5f3ff', muted: '#9f9cc9', accent: '#fbbf24', accent2: '#fcd34d', pink: '#6366f1', onAccent: '#1a1200', player: '#04040c' }),
    'vapor-dream': T('Vapor Dream', 'dark', { bg: '#12051c', bg2: '#1c0a2b', card: '#260f3a', card2: '#301449', line: '#401c5e', text: '#fff0fb', muted: '#c49cd6', accent: '#ff71ce', accent2: '#ffa6e3', pink: '#01cdfe', onAccent: '#2a0020', player: '#0b0312' }),
    // ---------- light ----------
    'cotton-candy': T('Cotton Candy', 'light', { bg: '#fdf2f8', bg2: '#ffffff', card: '#fce7f3', card2: '#fbd5ea', line: '#f5c2dc', text: '#3b0a2a', muted: '#9d6b88', accent: '#ec4899', accent2: '#be185d', pink: '#60a5fa', player: '#ffffff' }),
    'lemon-soda': T('Lemon Soda', 'light', { bg: '#fefce8', bg2: '#fffef5', card: '#fef9c3', card2: '#fdf08a', line: '#ece28a', text: '#2a2a05', muted: '#7c7a3a', accent: '#65a30d', accent2: '#3f6212', pink: '#eab308', player: '#fffef5' }),
    'peach-fuzz': T('Peach Fuzz', 'light', { bg: '#fff4ed', bg2: '#fffaf6', card: '#ffe7d9', card2: '#ffd9c2', line: '#f8c9ad', text: '#3d1608', muted: '#a06c55', accent: '#f97316', accent2: '#c2410c', pink: '#fb7185', player: '#fffaf6' }),
    'mint-chip': T('Mint Chip', 'light', { bg: '#effcf6', bg2: '#fbfffd', card: '#d9f7e9', card2: '#c4f0dc', line: '#a9e4c9', text: '#1f2a24', muted: '#5f7d6e', accent: '#10b981', accent2: '#047857', pink: '#78350f', player: '#fbfffd' }),
    'sky-splash': T('Sky Splash', 'light', { bg: '#eff6ff', bg2: '#fbfdff', card: '#dbeafe', card2: '#c9defc', line: '#b4cff7', text: '#0b1b3a', muted: '#5b7296', accent: '#2563eb', accent2: '#1d4ed8', pink: '#06b6d4', player: '#fbfdff' }),
    'lavender-haze': T('Lavender Haze', 'light', { bg: '#f5f3ff', bg2: '#fdfcff', card: '#ede9fe', card2: '#e0d9fd', line: '#d1c7fa', text: '#221447', muted: '#7a6ea6', accent: '#7c3aed', accent2: '#5b21b6', pink: '#f472b6', player: '#fdfcff' }),
    'paper-tape': T('Paper Tape', 'light', { bg: '#f4efe4', bg2: '#fbf8f1', card: '#ece4d3', card2: '#e2d7c1', line: '#d3c5aa', text: '#1c1917', muted: '#78706a', accent: '#1c1917', accent2: '#b91c1c', pink: '#b91c1c', onAccent: '#fbf8f1', player: '#fbf8f1' }),
    'sunset-sorbet': T('Sunset Sorbet', 'light', { bg: '#fff1f2', bg2: '#fffafa', card: '#ffe4e6', card2: '#fecdd3', line: '#fbb6bf', text: '#3f0d18', muted: '#a3646f', accent: '#f43f5e', accent2: '#be123c', pink: '#fb923c', player: '#fffafa' }),
  };
  const DEFAULT = 'midnight-grape';
  const MODE = {
    dark: { hover: '#ffffff12', track: '#ffffff33', shadow: '#0009', warn: '#fbbf24', ok: '#34d399', onAccent: '#ffffff' },
    light: { hover: '#0000000d', track: '#0000002a', shadow: '#0000002a', warn: '#b45309', ok: '#047857', onAccent: '#ffffff' },
  };
  let siteDefault = DEFAULT;
  let current = DEFAULT;

  function apply(id) {
    const t = THEMES[id] || THEMES[siteDefault] || THEMES[DEFAULT];
    current = THEMES[id] ? id : (THEMES[siteDefault] ? siteDefault : DEFAULT);
    const m = MODE[t.mode];
    const vars = {
      '--bg': t.bg, '--bg2': t.bg2, '--card': t.card, '--card2': t.card2, '--line': t.line, '--text': t.text,
      '--muted': t.muted, '--accent': t.accent, '--accent2': t.accent2, '--pink': t.pink, '--player': t.player,
      '--on-accent': t.onAccent || m.onAccent, '--hover': m.hover, '--track': m.track, '--shadow': m.shadow,
      '--warn': m.warn, '--ok': m.ok, '--scheme': t.mode,
    };
    const s = document.documentElement.style;
    for (const k in vars) s.setProperty(k, vars[k]);
    document.documentElement.dataset.theme = current;
    document.documentElement.dataset.mode = t.mode;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = t.bg;
    document.dispatchEvent(new CustomEvent('ft-theme', { detail: current }));
  }

  window.FTTheme = {
    THEMES,
    get current() { return current; },
    get siteDefault() { return siteDefault; },
    isLight: () => THEMES[current].mode === 'light',
    fanPick: () => localStorage.ftTheme || null,
    // a fan choosing a theme for themselves (null = go back to the site default)
    choose(id) { if (id) localStorage.ftTheme = id; else localStorage.removeItem('ftTheme'); apply(id || siteDefault); },
    // the default from albums.json (only used if this visitor hasn't picked one)
    setSiteDefault(id) { if (THEMES[id]) { siteDefault = id; localStorage.ftSiteTheme = id; } if (!localStorage.ftTheme) apply(siteDefault); },
    preview: apply,
    restore() { apply(localStorage.ftTheme || siteDefault); },
  };
  apply(localStorage.ftTheme || localStorage.ftSiteTheme || DEFAULT);
})();
