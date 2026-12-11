/** Chart colours read the live theme tokens, so charts follow light/dark mode and the accent colour. */
export const chartTheme = {
  grid: 'rgb(var(--line-rgb))',
  tick: { fill: 'rgb(var(--ink-muted-rgb))', fontSize: 12 },
  bar: 'rgb(var(--brand-fill-rgb))',
  cursor: { fill: 'rgb(var(--brand-fill-rgb) / 0.08)' },
  tooltip: {
    contentStyle: { borderRadius: 12, border: '1px solid rgb(var(--line-rgb))', background: 'rgb(var(--surface-rgb))', color: 'rgb(var(--ink-rgb))', boxShadow: '0 12px 28px -10px rgb(var(--shadow-rgb) / 0.3)' },
    labelStyle: { color: 'rgb(var(--ink-soft-rgb))', fontWeight: 600 },
    itemStyle: { color: 'rgb(var(--ink-rgb))' },
  },
};
