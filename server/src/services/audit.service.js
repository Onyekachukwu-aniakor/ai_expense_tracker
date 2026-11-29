import { AuditLog } from '../models/index.js';

/** Keeps only these fields of a document (for the before/after snapshot). */
export const pick = (doc, fields) => {
  if (!doc) return null;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return Object.fromEntries(fields.filter((f) => o[f] !== undefined).map((f) => [f, o[f]]));
};

/**
 * Records a change in a company workspace's audit log (scope §14). Individual
 * workspaces have nobody to audit, so nothing is written for them.
 */
export async function audit(req, { action, entity, entityId = null, summary, before = null, after = null }) {
  if (req.workspace?.type !== 'company') return;
  await AuditLog.create({ workspaceId: req.workspace._id, userId: req.user._id, action, entity, entityId, summary, before, after });
}
