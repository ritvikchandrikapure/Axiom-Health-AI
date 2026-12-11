import mongoose from 'mongoose';

const { Schema } = mongoose;

// SOS belongs to the patient account, even before it joins a clinic.
const schema = new Schema({
  _id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  requestId: { type: String, required: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  tokenEnc: { type: String, required: true, select: false },
  locationEnc: { type: String, select: false },
  locatedAt: Date,
  alertsEnc: { type: String, required: true, select: false },
  startedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  endedAt: Date,
  startsToday: { type: Number, required: true },
  deleteAt: { type: Date, required: true },
});
schema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

export const SosSession = mongoose.models.SosSession || mongoose.model('SosSession', schema);
