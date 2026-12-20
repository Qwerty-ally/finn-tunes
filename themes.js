// Finn Tunes themes: 8 dark + 8 light. Loaded in <head> so the page never flashes the wrong colors.
// Fans can pick their own (saved on their device); the admin sets the default for everyone else.
(() => {
  const T = (name, mode, c) => ({ name, mode, ...c });
  const THEMES = {
    'pink-noir': T('Pink Noir', 'dark', { bg: '#000000', bg2: '#0c090b', card: '#151013', card2: '#1f171c', line: '#2e2029', text: '#fff0f7', muted: '#b88ca5', accent: '#ff2d95', accent2: '#ff7ac0', pink: '#ffb3d9', player: '#000000' }),
    'vintage-vinyl': T('Vintage Vinyl', 'light', { bg: '#efe4cf', bg2: '#f7efe0', card: '#e8d9bc', card2: '#dfcba7', line: '#cdb68d', text: '#3b2a1a', muted: '#7d6650', accent: '#9c4a2f', accent2: '#7a3a22', pink: '#c9a227', player: '#f7efe0' }),
    'cotton-candy': T('Cotton Candy', 'light', { bg: '#fdf2f8', bg2: '#ffffff', card: '#fce7f3', card2: '#fbd5ea', line: '#f5c2dc', text: '#3b0a2a', muted: '#9d6b88', accent: '#ec4899', accent2: '#be185d', pink: '#60a5fa', player: '#ffffff' }),
    'lemon-soda': T('Lemon Soda', 'light', { bg: '#fefce8', bg2: '#fffef5', card: '#fef9c3', card2: '#fdf08a', line: '#ece28a', text: '#2a2a05', muted: '#7c7a3a', accent: '#65a30d', accent2: '#3f6212', pink: '#eab308', player: '#fffef5' }),
    'peach-fuzz': T('Peach Fuzz', 'light', { bg: '#fff4ed', bg2: '#fffaf6', card: '#ffe7d9', card2: '#ffd9c2', line: '#f8c9ad', text: '#3d1608', muted: '#a06c55', accent: '#f97316', accent2: '#c2410c', pink: '#fb7185', player: '#fffaf6' }),
    'mint-chip': T('Mint Chip', 'light', { bg: '#effcf6', bg2: '#fbfffd', card: '#d9f7e9', card2: '#c4f0dc', line: '#a9e4c9', text: '#1f2a24', muted: '#5f7d6e', accent: '#10b981', accent2: '#047857', pink: '#78350f', player: '#fbfffd' }),
    'sky-splash': T('Sky Splash', 'light', { bg: '#eff6ff', bg2: '#fbfdff', card: '#dbeafe', card2: '#c9defc', line: '#b4cff7', text: '#0b1b3a', muted: '#5b7296', accent: '#2563eb', accent2: '#1d4ed8', pink: '#06b6d4', player: '#fbfdff' }),
    'lavender-haze': T('Lavender Haze', 'light', { bg: '#f5f3ff', bg2: '#fdfcff', card: '#ede9fe', card2: '#e0d9fd', line: '#d1c7fa', text: '#221447', muted: '#7a6ea6', accent: '#7c3aed', accent2: '#5b21b6', pink: '#f472b6', player: '#fdfcff' }),
    'paper-tape': T('Paper Tape', 'light', { bg: '#f4efe4', bg2: '#fbf8f1', card: '#ece4d3', card2: '#e2d7c1', line: '#d3c5aa', text: '#1c1917', muted: '#78706a', accent: '#1c1917', accent2: '#b91c1c', pink: '#b91c1c', onAccent: '#fbf8f1', player: '#fbf8f1' }),
    'sunset-sorbet': T('Sunset Sorbet', 'light', { bg: '#fff1f2', bg2: '#fffafa', card: '#ffe4e6', card2: '#fecdd3', line: '#fbb6bf', text: '#3f0d18', muted: '#a3646f', accent: '#f43f5e', accent2: '#be123c', pink: '#fb923c', player: '#fffafa' }),
  };
  const DEFAULT = 'pink-noir';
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
