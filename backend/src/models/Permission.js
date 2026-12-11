import mongoose from 'mongoose';

const { Schema } = mongoose;

/** Mirror of constants/permissions.js, synced at startup, so admin UIs can list the catalog. */
const schema = new Schema({
  key: { type: String, required: true, unique: true },
  group: { type: String, required: true, index: true },
  platformOnly: { type: Boolean, default: false },
  clinical: { type: Boolean, default: false },
}, { timestamps: true });

export const Permission = mongoose.models.Permission || mongoose.model('Permission', schema);
