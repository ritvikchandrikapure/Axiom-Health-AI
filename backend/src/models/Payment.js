import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { CURRENCY, OFFLINE_METHODS, PAYMENT_METHODS } from '../utils/consultationRules.js';

const { Schema } = mongoose;
export const PAYMENT_RECORD_STATUSES = ['pending', 'paid', 'refunded', 'void'];

/**
 * One payment per online consultation. The amount is calculated by the SERVER from the doctor's fee at booking time
 * and snapshotted here, so a later fee change cannot alter what a patient already agreed to pay.
 * provider "demo" means no money moves: swap payment.service.js for a real gateway to go live.
 */
const schema = new Schema({
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  description: { type: String, trim: true, maxlength: 200 },
  mode: { type: String, enum: ['in_person', 'chat', 'video'], required: true },
  amountMinor: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'amountMinor must be an integer' } },
  currency: { type: String, default: CURRENCY, enum: [CURRENCY] },
  status: { type: String, enum: PAYMENT_RECORD_STATUSES, default: 'pending' },
  provider: { type: String, enum: ['demo', 'offline'], default: 'demo' }, // demo = online gateway, offline = collected at the clinic
  method: { type: String, enum: [...new Set([...PAYMENT_METHODS, ...OFFLINE_METHODS])] },
  receiptNumber: { type: String, maxlength: 30 },
  transactionRef: { type: String, maxlength: 60 },
  paidAt: Date,
  refundedAt: Date,
  refundReason: { type: String, maxlength: 300 },
  voidedAt: Date,
  voidReason: { type: String, maxlength: 300 },
  failedAttempts: { type: Number, default: 0, min: 0 },
  lastFailureReason: { type: String, maxlength: 200 },
  lastAttemptAt: Date,
  paidBy: { type: Schema.Types.ObjectId, ref: 'User' }, // the patient (online) or the staff member who collected it (offline)
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, appointmentId: 1 }, { unique: true });
schema.index({ organizationId: 1, receiptNumber: 1 }, { unique: true, partialFilterExpression: { receiptNumber: { $type: 'string' } } });
schema.index({ organizationId: 1, patientId: 1, createdAt: -1 });

schema.index({ organizationId: 1, status: 1, paidAt: 1 });
schema.index({ organizationId: 1, status: 1, refundedAt: 1 });

export const Payment = mongoose.models.Payment || mongoose.model('Payment', schema);
