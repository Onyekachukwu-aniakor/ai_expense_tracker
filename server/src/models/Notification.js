import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

const notificationSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON },
);

notificationSchema.index({ workspaceId: 1, userId: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
