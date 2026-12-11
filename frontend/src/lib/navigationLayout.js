// Presentation only. The caller must first apply the existing role/organization filters.
const groups = [
  ['Care', ['', '/hospitals', '/my-care', '/appointments', '/consultation-requests', '/consultations', '/schedule', '/opd-queue', '/patients', '/doctors', '/records', '/payments', '/notifications']],
  ['Health & safety', ['/care-plan', '/preventive', '/anatomy', '/emergency', '/family-safety', '/transport', '/connected', '/assistant']],
  ['Clinic services', ['/operations', '/resources', '/feedback', '/laboratory', '/pharmacy', '/billing', '/beds']],
  ['Administration', ['/organizations', '/team', '/roles', '/audit-logs', '/ai-settings', '/settings', '/profile']],
];
export function groupNavigation(items, query = '') {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const result = groups.map(([label]) => ({ label, items: [] }));
  const other = { label: 'Other', items: [] };
  for (const item of items) {
    if (item.planned) continue;
    const index = groups.findIndex(([, paths]) => paths.includes(item.to));
    const group = index < 0 ? other : result[index];
    const haystack = `${item.label} ${group.label}`.toLowerCase();
    if (words.every(word => haystack.includes(word))) group.items.push(item);
  }
  return [...result, other].filter(group => group.items.length);
}
