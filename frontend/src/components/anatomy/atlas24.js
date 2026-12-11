// Section plane is defined in model space, not camera space. This is an open
// surface cutaway, not a reconstructed medical cross-section or scan.
export function sectionPlane(bounds, axis, percent) {
  const i = ['sagittal', 'axial', 'coronal'].indexOf(axis);
  // Reference OBJ conversion: X left/right, Y vertical, Z front/back.
  const normal = [0, 0, 0];
  if (i < 0 || !bounds) return { normal, offset: 0, enabled: false };
  const ratio = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 50)) / 100;
  normal[i] = 1;
  return { normal, offset: bounds.min[i] + (bounds.max[i] - bounds.min[i]) * ratio, enabled: true };
}
export function combineBounds(groups) {
  if (!groups.length) return null;
  return {min: [0,1,2].map(i => Math.min(...groups.map(g=>g.min[i]))), max: [0,1,2].map(i => Math.max(...groups.map(g=>g.max[i])))};
}
export function compressedAsset(group) {
  const c = group.compressed;
  return c && c.encoding === 'gzip' && c.file === `${group.file}.gz` && Number.isSafeInteger(c.bytes) && c.bytes > 0 && c.bytes < group.bytes ? c : null;
}
// Prefer names from the source index. Do not invent structure identities.
export function structureMaterial(group, label, fallback) {
  const name = String(label).toLowerCase();
  if (group === 'circulatory' || group === 'heart') {
    if (/\b(vein|veins|venous|vena)\b/.test(name)) return [.34,.43,.69];
    if (/\b(artery|arteries|arterial|aorta)\b/.test(name)) return [.76,.25,.28];
  }
  if (group === 'digestive' && /\bliver\b/.test(name)) return [.52,.24,.19];
  if (group === 'digestive' && /\b(stomach|gastric)\b/.test(name)) return [.82,.49,.40];
  return fallback;
}
// Coalesce adjacent runs to avoid issuing hundreds of redundant draw calls.
export function materialRuns(parts, materialFor, focus) {
  const runs=[];
  for(const part of parts){const color=materialFor(part), highlight=part.key===focus?1:0, last=runs.at(-1);
    if(last&&last.start+last.count===part.start&&last.highlight===highlight&&last.color.every((v,i)=>v===color[i]))last.count+=part.count;
    else runs.push({start:part.start,count:part.count,color,highlight});}
  return runs;
}
