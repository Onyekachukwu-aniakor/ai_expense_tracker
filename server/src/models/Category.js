import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

const categorySchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['income', 'expense'], required: true },
    parentId: { type: ObjectId, ref: 'Category', default: null },
    color: { type: String, default: '#64748b' },
    icon: { type: String, default: 'tag' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON },
);

export const Category = mongoose.model('Category', categorySchema);
