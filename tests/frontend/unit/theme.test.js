import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCENTS, brandColorVariables, brandThemeVariables, isBrandColor, resolveMode, sanitizeThemePrefs } from '../../../frontend/src/lib/theme.js';

const luminance = (rgb) => rgb.map((channel) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
const contrastRatio = (a, b) => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};

test('brand color creates Tailwind-compatible dynamic palette tokens', () => {
  const palette = brandColorVariables('#6C4AB6');
  assert.equal(palette['--brand-rgb'], '108 74 182');
  assert.equal(palette['--brand-contrast-rgb'], '255 255 255');
  assert.notEqual(palette['--brand-50-rgb'], palette['--brand-rgb']);
  assert.notEqual(palette['--brand-700-rgb'], palette['--brand-rgb']);
});

test('light brand colors are darkened enough to keep white text readable', () => {
  const palette = brandColorVariables('#F5E642');
  const background = palette['--brand-rgb'].split(' ').map(Number);
  assert.equal(palette['--brand-contrast-rgb'], '255 255 255');
  assert.ok(contrastRatio(background, [255, 255, 255]) >= 4.5);
});

test('brand color validation and invalid-color fallback', () => {
  assert.equal(isBrandColor('#6C4AB6'), true);
  assert.equal(isBrandColor('6C4AB6'), false);
  assert.deepEqual(brandColorVariables('invalid'), brandColorVariables('#0878C9'));
  assert.equal(brandColorVariables('#0878C9')['--brand-50-rgb'], '232 244 242');
});

const DARK_SURFACE = [17, 26, 40];
const rgb = (value) => value.split(' ').map(Number);

test('every accent keeps white text readable on solid brand fills in both modes', () => {
  for (const { color } of ACCENTS) {
    for (const mode of ['light', 'dark']) {
      const vars = brandThemeVariables(color, mode);
      assert.ok(contrastRatio(rgb(vars['--brand-fill-rgb']), [255, 255, 255]) >= 4.5, `${color} fill ${mode}`);
      assert.ok(contrastRatio(rgb(vars['--brand-fill-2-rgb']), [255, 255, 255]) >= 4.5, `${color} fill-2 ${mode}`);
    }
  }
});

test('dark mode accent text is readable on the dark surface', () => {
  for (const { color } of ACCENTS) {
    const vars = brandThemeVariables(color, 'dark');
    assert.ok(contrastRatio(rgb(vars['--brand-rgb']), DARK_SURFACE) >= 4.5, color);
    assert.notEqual(vars['--brand-50-rgb'], brandThemeVariables(color, 'light')['--brand-50-rgb']);
  }
});

test('light brand variables are unchanged and still include the fill tokens', () => {
  const light = brandThemeVariables('#0878C9', 'light');
  assert.equal(light['--brand-rgb'], '15 107 102');
  assert.equal(light['--brand-fill-rgb'], '15 107 102');
});

test('theme preferences are sanitised and system mode resolves from the OS setting', () => {
  assert.deepEqual(sanitizeThemePrefs({ mode: 'neon', accent: 'nope' }), { mode: 'light', accent: 'org' });
  assert.deepEqual(sanitizeThemePrefs({ mode: 'dark', accent: 'violet' }), { mode: 'dark', accent: 'violet' });
  assert.deepEqual(sanitizeThemePrefs(null), { mode: 'light', accent: 'org' });
  assert.equal(resolveMode('system', true), 'dark');
  assert.equal(resolveMode('system', false), 'light');
  assert.equal(resolveMode('dark', false), 'dark');
});
