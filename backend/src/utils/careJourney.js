// The OPD queue uses actual arrival order, not the scheduled appointment time.
export function queuePositions(rows) {
  const ordered = [...rows].sort((a, b) => new Date(a.checkedInAt) - new Date(b.checkedInAt) || String(a._id).localeCompare(String(b._id)));
  const counters = new Map();
  return ordered.map((a) => {
    const doctor = String(a.doctorUserId);
    const position = (counters.get(doctor) ?? 0) + 1;
    counters.set(doctor, position);
    return { ...a, position, ahead: position - 1 };
  });
}
export const followUpState = (task, today) => task.status === 'pending' && task.dueDate < today ? 'overdue' : task.status;
