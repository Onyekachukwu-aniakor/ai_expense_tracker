import mongoose from 'mongoose';
import { Schema, ObjectId } from './_shared.js';

/**
 * A stored file: an expense receipt, a company logo or a profile photo.
 * provider 'cloudinary': the file lives in Cloudinary (private, signed URLs).
 * provider 'local': the bytes are stored here (development / no Cloudinary keys).
 */
const uploadSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', default: null }, // null for profile photos
    uploadedBy: { type: ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['receipt', 'logo', 'avatar'], required: true },
    provider: { type: String, enum: ['cloudinary', 'local'], required: true },
    publicId: { type: String, default: null }, // Cloudinary public_id
    resourceType: { type: String, default: 'image' }, // Cloudinary: image (PDFs are images too)
    format: { type: String, required: true }, // jpg, png, webp, heic, pdf
    contentType: { type: String, required: true },
    bytes: { type: Number, required: true },
    data: { type: Buffer, select: false }, // local provider only
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      versionKey: false,
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.data;
        return ret;
      },
    },
  },
);

uploadSchema.index({ workspaceId: 1, kind: 1 });

export const Upload = mongoose.model('Upload', uploadSchema);
