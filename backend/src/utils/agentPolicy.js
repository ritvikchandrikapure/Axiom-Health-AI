// Fixed tool registry. No model output, user-supplied URLs, IDs or filters are executed.
export const AGENT_TOOLS = Object.freeze({
  appointments: 'self:appointments:manage',
  doctors: 'self:appointments:manage',
  followups: 'self:records:read',
  reports: 'self:records:read',
});
export function canRunAgentTool(permissions, tool) {
  return typeof tool === 'string' && Object.hasOwn(AGENT_TOOLS, tool) && permissions.has('self:ai:use') && permissions.has(AGENT_TOOLS[tool]);
}
export const ownPatientFilter = (userId) => ({ userId });
export function followupSummary(rows, today) {
  return rows.map(row => ({ title: row.title, dueDate: row.dueDate, status: row.dueDate < today ? 'overdue' : 'pending' }));
}

export const AGENT_INTENTS = Object.freeze(['appointments','doctors','followups','reports','booking','report_help','preventive','family','connected']);
export function parseAgentIntent(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  return AGENT_INTENTS.includes(value) ? value : null;
}
