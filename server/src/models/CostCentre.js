import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

// Departments or projects in a company workspace (scope §4 "Cost centres").
const costCentreSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    name: { type: String, required: true, trim: true },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON },
);

costCentreSchema.index({ workspaceId: 1, name: 1 });

export const CostCentre = mongoose.model('CostCentre', costCentreSchema);
