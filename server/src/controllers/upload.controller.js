import mongoose from 'mongoose';
import { Membership, Upload, Workspace } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { checkFile, cloudinarySignature, provider, verifyCloudinaryUpload, viewUrls } from '../services/storage.service.js';

const SEES_EVERYTHING = ['owner', 'admin', 'finance', 'auditor'];

/** Checks the user may upload this kind of file to this workspace. */
async function assertCanUpload(req, kind, workspaceId) {
  if (kind === 'avatar') return null;
  if (!workspaceId || !mongoose.isValidObjectId(workspaceId)) throw new HttpError(400, 'workspaceId is required');
  const m = await Membership.findOne({ workspaceId, userId: req.user._id });
  if (!m) throw new HttpError(404, 'Workspace not found');
  if (kind === 'receipt' && m.role === 'auditor') throw new HttpError(403, 'Auditors cannot upload receipts');
  if (kind === 'logo' && !['owner', 'admin'].includes(m.role)) throw new HttpError(403, 'Only the Owner or an Admin can change the logo');
  return workspaceId;
}

/**
 * Who can see a file: profile photos — anyone signed in; logos — workspace members;
 * receipts — the uploader, Owner/Admin/Finance/Auditor, and the uploader's line manager.
 */
export async function assertCanView(req, upload) {
  if (upload.kind === 'avatar') return;
  const m = await Membership.findOne({ workspaceId: upload.workspaceId, userId: req.user._id });
  if (!m) throw notFound('File');
  if (upload.kind === 'logo') return;
  if (String(upload.uploadedBy) === String(req.user._id)) return;
  const ws = await Workspace.findById(upload.workspaceId, { type: 1 }).lean();
  if (ws?.type === 'individual' || SEES_EVERYTHING.includes(m.role)) return;
  const uploader = await Membership.findOne({ workspaceId: upload.workspaceId, userId: upload.uploadedBy }, { lineManagerId: 1 }).lean();
  if (uploader && String(uploader.lineManagerId) === String(req.user._id)) return;
  throw notFound('File');
}

// POST /api/uploads/signature   body: { kind, workspaceId?, contentType, bytes }
// → Cloudinary: signed fields to POST the file to Cloudinary. Local: { provider: 'local' }.
export async function getSignature(req, res) {
  const { kind, workspaceId, contentType, bytes } = req.body;
  checkFile(kind, contentType, bytes);
  const wsId = await assertCanUpload(req, kind, workspaceId);
  if (provider() === 'cloudinary') return res.json(cloudinarySignature(kind, wsId));
  res.json({ provider: 'local', uploadUrl: `/api/uploads?kind=${kind}${wsId ? `&workspaceId=${wsId}` : ''}`, maxBytes: 4 * 1024 * 1024 });
}

// POST /api/uploads?kind=receipt&workspaceId=…   (local provider; raw file body)
export async function uploadLocal(req, res) {
  if (provider() !== 'local') throw new HttpError(400, 'Upload directly to Cloudinary');
  const { kind, workspaceId } = req.valid.query;
  const contentType = (req.get('content-type') ?? '').split(';')[0].trim();
  const body = req.body;
  if (!Buffer.isBuffer(body) || !body.length) throw new HttpError(400, 'No file received');
  const format = checkFile(kind, contentType, body.length);
  const wsId = await assertCanUpload(req, kind, workspaceId);
  const upload = await Upload.create({ workspaceId: wsId, uploadedBy: req.user._id, kind, provider: 'local', format, contentType, bytes: body.length, data: body });
  res.status(201).json({ upload, ...viewUrls(upload) });
}

// POST /api/uploads/confirm   body: { kind, workspaceId?, publicId }   (after a Cloudinary upload)
export async function confirmCloudinary(req, res) {
  if (provider() !== 'cloudinary') throw new HttpError(400, 'Cloudinary is not configured');
  const { kind, workspaceId, publicId } = req.body;
  const wsId = await assertCanUpload(req, kind, workspaceId);
  const { format, bytes } = await verifyCloudinaryUpload(publicId, kind, wsId);
  const contentType = format === 'pdf' ? 'application/pdf' : `image/${format === 'jpg' ? 'jpeg' : format}`;
  const upload = await Upload.create({ workspaceId: wsId, uploadedBy: req.user._id, kind, provider: 'cloudinary', publicId, format, contentType, bytes });
  res.status(201).json({ upload, ...viewUrls(upload) });
}

// GET /api/uploads/:uploadId   → details + view URLs
export async function getUpload(req, res) {
  const upload = await Upload.findById(req.params.uploadId);
  if (!upload) throw notFound('File');
  await assertCanView(req, upload);
  res.json({ upload, ...viewUrls(upload) });
}

// GET /api/uploads/:uploadId/file   → the file itself (local), or a redirect to a signed URL (Cloudinary)
export async function getFile(req, res) {
  const upload = await Upload.findById(req.params.uploadId).select('+data');
  if (!upload) throw notFound('File');
  await assertCanView(req, upload);
  if (upload.provider === 'cloudinary') return res.redirect(302, viewUrls(upload).url);
  res.setHeader('Content-Type', upload.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${upload.kind}-${upload._id}.${upload.format}"`);
  res.send(upload.data);
}
