import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

/** Who changed what in a company workspace (scope §14 auditLog). Written by services/audit.service.js. */
const auditLogSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    action: { type: String, required: true }, // e.g. transaction.reverse, member.role_changed
    entity: { type: String, required: true }, // transaction | member | budget | account | category | workspace | invite | costCentre | recurring
    entityId: { type: ObjectId, default: null },
    summary: { type: String, required: true },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON },
);

auditLogSchema.index({ workspaceId: 1, createdAt: -1 });
auditLogSchema.index({ workspaceId: 1, entity: 1, createdAt: -1 });

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
