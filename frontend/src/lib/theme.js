export const DEFAULT_BRAND_COLOR = '#0F6B66';
const LEGACY_DEFAULT_COLOR = '#0878C9'; // stored on organisations created before the teal theme; follows the new default
const DEFAULT_BRAND_VARIABLES = {
  '--brand-rgb': '15 107 102',
  '--brand-50-rgb': '232 244 242',
  '--brand-100-rgb': '206 230 226',
  '--brand-600-rgb': '12 92 88',
  '--brand-700-rgb': '9 74 71',
  '--brand-contrast-rgb': '255 255 255',
};
const SURFACE_DARK = [12, 31, 33];
const WHITE = [255, 255, 255];
const MIN_TEXT_CONTRAST = 4.5;

const parseHexColor = (color) => {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? '');
  if (!match) return null;
  return [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16));
};

const mixWithWhite = (rgb, strength) => rgb.map((channel) => Math.round(channel * strength + 255 * (1 - strength)));
const darken = (rgb, strength) => rgb.map((channel) => Math.round(channel * strength));
const cssRgb = (rgb) => rgb.join(' ');
const luminance = (rgb) => rgb
  .map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  })
  .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
const contrastRatio = (a, b) => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};

const ensureReadableBrandColor = (rgb) => {
  if (contrastRatio(rgb, WHITE) >= MIN_TEXT_CONTRAST) return rgb;

  let low = 0;
  let high = 1;
  for (let i = 0; i < 16; i += 1) {
    const scale = (low + high) / 2;
    const candidate = rgb.map((channel) => Math.round(channel * scale));
    if (contrastRatio(candidate, WHITE) >= MIN_TEXT_CONTRAST) low = scale;
    else high = scale;
  }
  return rgb.map((channel) => Math.round(channel * low));
};

export function brandColorVariables(color) {
  const parsedColor = parseHexColor(color);
  if (!parsedColor || [DEFAULT_BRAND_COLOR, LEGACY_DEFAULT_COLOR].includes(color.toUpperCase().replace(/^#([0-9A-F]{6})$/, '#$1'))) return { ...DEFAULT_BRAND_VARIABLES };
  const rgb = ensureReadableBrandColor(parsedColor);
  return {
    '--brand-rgb': cssRgb(rgb),
    '--brand-50-rgb': cssRgb(mixWithWhite(rgb, 0.08)),
    '--brand-100-rgb': cssRgb(mixWithWhite(rgb, 0.16)),
    '--brand-600-rgb': cssRgb(darken(rgb, 0.88)),
    '--brand-700-rgb': cssRgb(darken(rgb, 0.76)),
    '--brand-contrast-rgb': cssRgb(WHITE),
  };
}

export const isBrandColor = (color) => parseHexColor(color) !== null;

/* ------------------------------------------------------------------ *
 * Personal appearance: light / dark / system + accent colour.
 * The organisation brand colour stays the default accent; a person can
 * override it for themselves. Preferences live in this browser only.
 * ------------------------------------------------------------------ */

export const THEME_STORAGE_KEY = 'axiom.theme'; // UI preference only; nothing sensitive is stored in the browser
export const THEME_MODES = ['light', 'dark', 'system'];
export const ACCENTS = [
  { key: 'teal', label: 'Deep teal', color: '#0F6B66' },
  { key: 'ocean', label: 'Ocean', color: '#0878C9' },
  { key: 'emerald', label: 'Emerald', color: '#128A5A' },
  { key: 'violet', label: 'Violet', color: '#6A4BD0' },
  { key: 'rose', label: 'Rose', color: '#C0415F' },
  { key: 'sunset', label: 'Sunset', color: '#B8620A' },
];
export const ORG_ACCENT = 'org'; // follow the organisation's brand colour
export const DEFAULT_THEME_PREFS = { mode: 'light', accent: ORG_ACCENT };

const lighten = (rgb, amount) => rgb.map((channel) => Math.round(channel + (255 - channel) * amount));
const blend = (rgb, base, weight) => rgb.map((channel, i) => Math.round(channel * weight + base[i] * (1 - weight)));

export const accentColor = (key) => ACCENTS.find((a) => a.key === key)?.color ?? null;

export function sanitizeThemePrefs(value) {
  const mode = THEME_MODES.includes(value?.mode) ? value.mode : DEFAULT_THEME_PREFS.mode;
  const accent = value?.accent === ORG_ACCENT || ACCENTS.some((a) => a.key === value?.accent) ? value.accent : DEFAULT_THEME_PREFS.accent;
  return { mode, accent };
}

export function readThemePrefs() {
  try { return sanitizeThemePrefs(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY))); } catch { return { ...DEFAULT_THEME_PREFS }; }
}

export function writeThemePrefs(prefs) {
  try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(sanitizeThemePrefs(prefs))); } catch { /* ignore */ }
}

export const resolveMode = (mode, systemPrefersDark) => (mode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : mode === 'dark' ? 'dark' : 'light');

/** Full brand token set for a colour in a given mode. Dark mode lightens text/accent shades and tints fills toward the dark surface. */
export function brandThemeVariables(color, mode = 'light') {
  const light = brandColorVariables(color);
  const fill = light['--brand-rgb'].split(' ').map(Number); // already guaranteed readable with white text
  const shared = { '--brand-fill-rgb': cssRgb(fill), '--brand-fill-2-rgb': cssRgb(darken(fill, 0.74)), '--glow-rgb': cssRgb(lighten(fill, 0.32)) };
  if (mode !== 'dark') return { ...light, ...shared };

  let amount = 0.3;
  let accent = lighten(fill, amount);
  while (contrastRatio(accent, SURFACE_DARK) < MIN_TEXT_CONTRAST && amount < 0.9) { amount += 0.05; accent = lighten(fill, amount); }
  return {
    ...shared,
    '--brand-rgb': cssRgb(accent),
    '--brand-50-rgb': cssRgb(blend(fill, SURFACE_DARK, 0.16)),
    '--brand-100-rgb': cssRgb(blend(fill, SURFACE_DARK, 0.3)),
    '--brand-600-rgb': cssRgb(lighten(fill, amount * 0.6)),
    '--brand-700-rgb': cssRgb(lighten(fill, Math.min(amount + 0.25, 0.92))),
    '--brand-contrast-rgb': cssRgb(WHITE),
  };
}

const live = { mode: 'light', orgColor: undefined, accent: null };

function paintBrand(color) {
  if (typeof document === 'undefined') return;
  for (const [property, value] of Object.entries(brandThemeVariables(color, live.mode))) {
    document.documentElement.style.setProperty(property, value);
  }
}

/**
 * Applies the organisation brand colour. A personal accent, when chosen, wins.
 * `preview: true` shows a colour temporarily (organisation settings form) without changing what is saved.
 */
export function applyBrandColor(color, { preview = false } = {}) {
  if (!preview) live.orgColor = color;
  paintBrand(preview ? color : (live.accent ?? color));
}

/** Personal accent override; pass null to follow the organisation colour again. */
export function setAccentColor(color) {
  live.accent = isBrandColor(color) ? color : null;
  paintBrand(live.accent ?? live.orgColor);
}

/** Switches the whole UI between the light and dark token sets. */
export function setResolvedMode(mode) {
  live.mode = mode === 'dark' ? 'dark' : 'light';
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', live.mode === 'dark');
  root.style.colorScheme = live.mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', live.mode === 'dark' ? '#071415' : '#072426');
  paintBrand(live.accent ?? live.orgColor);
}
