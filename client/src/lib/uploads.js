import { api } from './api';

const TYPES_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };

/** Some phones give HEIC photos an empty type; fall back to the extension. */
function typeOf(file) {
  if (file.type) return file.type;
  return TYPES_BY_EXT[file.name.split('.').pop()?.toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Phone photos are often 4–8 MB. Large JPEG/PNG/WebP images are scaled to at
 * most 2000 px and re-encoded as JPEG, which keeps receipts readable at a fraction
 * of the size. PDFs and HEIC (which browsers can't draw) are sent as they are.
 */
async function shrink(file) {
  const type = typeOf(file);
  if (!/^image\/(jpeg|png|webp)$/.test(type) || file.size < 1_500_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

/**
 * Uploads a receipt, logo or profile photo. Asks the API how (signature):
 * Cloudinary → straight from the browser to Cloudinary, then confirmed with the API;
 * local (no Cloudinary keys) → sent to the API, which stores it in MongoDB.
 * Resolves to { upload, url, thumbnailUrl }.
 */
export async function uploadFile(original, { kind, workspaceId }) {
  const file = await shrink(original);
  const contentType = typeOf(file);
  const { data: sig } = await api.post('/uploads/signature', { kind, workspaceId, contentType, bytes: file.size });

  if (sig.provider === 'local') {
    const { data } = await api.post(sig.uploadUrl.replace(/^\/api/, ''), file, { headers: { 'Content-Type': contentType }, timeout: 60_000 });
    return data;
  }

  const form = new FormData();
  for (const [k, v] of Object.entries(sig.fields)) form.append(k, v);
  form.append('file', file);
  const res = await fetch(sig.uploadUrl, { method: 'POST', body: form });
  if (!res.ok) throw new Error('The upload to Cloudinary failed. Try again.');
  const uploaded = await res.json();
  const { data } = await api.post('/uploads/confirm', { kind, workspaceId, publicId: uploaded.public_id });
  return data;
}

/** URL of a stored file that an <img> can load directly (cookie-authenticated, same origin). */
export const fileUrl = (uploadId) => (uploadId ? `${api.defaults.baseURL}/uploads/${uploadId}/file` : null);
