/** Upload validation that trusts bytes, not file names or client-declared types. */
export const ALLOWED_TYPES = Object.freeze({ pdf: 'application/pdf', png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' });

export function sniffFileType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** Heuristic only (NOT a malware scanner): PDFs with active content are refused. */
export function pdfHasActiveContent(buf) {
  const s = buf.toString('latin1');
  return /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|AA)\b/.test(s);
}

export function safeFileName(name) {
  const base = String(name ?? 'document').split(/[\\/]/).pop().normalize('NFKC');
  const cleaned = base.replace(/[^\w.\- ]+/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').trim().slice(0, 100);
  return cleaned || 'document';
}

/** Validates size BEFORE decoding, accepts raw base64 or a data: URL, returns { buffer, type } or { error }. */
export function decodeUpload(base64, maxBytes) {
  if (typeof base64 !== 'string' || !base64) return { error: 'No file received' };
  const raw = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) return { error: 'The file is not valid base64' };
  if (Math.floor((raw.length * 3) / 4) > maxBytes) return { error: `File is too large (limit ${(maxBytes / 1024 / 1024).toFixed(0)} MB)` };
  const buffer = Buffer.from(raw, 'base64');
  const type = sniffFileType(buffer);
  if (!type) return { error: 'Only PDF, PNG, JPEG or WebP files are accepted' };
  if (type === 'pdf' && pdfHasActiveContent(buffer)) return { error: 'This PDF contains active content and was refused' };
  return { buffer, type };
}
