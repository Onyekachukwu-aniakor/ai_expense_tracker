// File storage for receipts, company logos and profile photos (scope §9, §16).
// With Cloudinary keys: the browser uploads straight to Cloudinary using a
// signature from the API (the Vercel body limit is ~4.5 MB), files are
// "authenticated" (private) and are only viewed through signed URLs.
// Without keys (development): the browser sends the file to the API and the
// bytes are stored in MongoDB (max 4 MB), served only to people allowed to see them.
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { HttpError } from '../utils/HttpError.js';

if (env.cloudinaryEnabled) {
  cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true });
}

export const provider = () => (env.cloudinaryEnabled ? 'cloudinary' : 'local');

const IMAGE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' };
export const ALLOWED = {
  receipt: { ...IMAGE, 'application/pdf': 'pdf' },
  logo: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  avatar: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' },
};
export const MAX_BYTES = { local: 4 * 1024 * 1024, cloudinary: 10 * 1024 * 1024 };

/** Checks the type and size the browser says it will upload; returns the file extension. */
export function checkFile(kind, contentType, bytes) {
  const format = ALLOWED[kind]?.[contentType];
  if (!format) {
    throw new HttpError(400, kind === 'receipt' ? 'Receipts must be a photo (JPG, PNG, WebP, HEIC) or a PDF' : 'Use a JPG, PNG or WebP image', { code: 'BAD_FILE_TYPE' });
  }
  const max = MAX_BYTES[provider()];
  if (!bytes || bytes > max) throw new HttpError(400, `Files can be up to ${max / 1024 / 1024} MB`, { code: 'FILE_TOO_LARGE' });
  return format;
}

const folderFor = (kind, workspaceId) => `expense-tracker/${kind === 'avatar' ? 'avatars' : String(workspaceId)}/${kind}s`;

/** Signed parameters for a direct browser → Cloudinary upload (private "authenticated" delivery). */
export function cloudinarySignature(kind, workspaceId) {
  const timestamp = Math.round(Date.now() / 1000);
  const params = { folder: folderFor(kind, workspaceId), public_id: crypto.randomBytes(12).toString('hex'), timestamp, type: 'authenticated' };
  const signature = cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET);
  return {
    provider: 'cloudinary',
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    fields: { ...params, api_key: env.CLOUDINARY_API_KEY, signature },
    maxBytes: MAX_BYTES.cloudinary,
  };
}

/** Confirms a Cloudinary upload really exists in our folder and returns its details. */
export async function verifyCloudinaryUpload(publicId, kind, workspaceId) {
  if (!publicId.startsWith(folderFor(kind, workspaceId) + '/')) throw new HttpError(400, 'Upload is not in this workspace');
  try {
    const r = await cloudinary.api.resource(publicId, { type: 'authenticated', resource_type: 'image' });
    return { format: r.format, bytes: r.bytes };
  } catch {
    throw new HttpError(400, 'Upload not found in Cloudinary');
  }
}

/**
 * URLs to view a file. Cloudinary: a signed thumbnail URL and an expiring
 * (1 hour) download URL for the original. Local: API routes (cookie-authenticated).
 */
export function viewUrls(upload) {
  if (upload.provider === 'cloudinary') {
    const expiresAt = Math.round(Date.now() / 1000) + 3600;
    const url = cloudinary.utils.private_download_url(upload.publicId, upload.format, { type: 'authenticated', resource_type: 'image', expires_at: expiresAt });
    const thumbnailUrl = cloudinary.url(upload.publicId, {
      type: 'authenticated',
      sign_url: true,
      secure: true,
      format: 'jpg',
      transformation: [{ width: 360, height: 360, crop: 'fill', gravity: 'auto', page: 1 }],
    });
    return { url, thumbnailUrl, expiresAt: new Date(expiresAt * 1000) };
  }
  const base = `/api/uploads/${upload._id}/file`;
  return { url: base, thumbnailUrl: upload.format === 'pdf' ? null : base, expiresAt: null };
}

export async function deleteRemote(upload) {
  if (upload.provider !== 'cloudinary' || !env.cloudinaryEnabled) return;
  try {
    await cloudinary.uploader.destroy(upload.publicId, { type: 'authenticated', resource_type: 'image' });
  } catch (err) {
    console.error('Cloudinary delete failed:', err?.message);
  }
}
