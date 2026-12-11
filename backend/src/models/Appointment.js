import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { APPOINTMENT_STATUSES } from '../utils/appointmentRules.js';
import { PAYMENT_MODES, PAYMENT_STATUSES } from '../utils/consultationRules.js';

const { Schema } = mongoose;
// in_person, chat and video are bookable. 'audio' stays reserved (video calls can switch the camera off).
export const APPOINTMENT_MODES = ['in_person', 'video', 'audio', 'chat'];

const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  start: { type: Date, required: true },
  end: { type: Date, required: true },
  mode: { type: String, enum: APPOINTMENT_MODES, default: 'in_person' },
  reason: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: APPOINTMENT_STATUSES, default: 'scheduled' },
  /** true only while the appointment occupies the doctor's calendar (scheduled / checked_in). Backs the unique index below. */
  active: { type: Boolean, default: true },
  bookedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  bookedVia: { type: String, enum: ['patient', 'staff'], default: 'staff' },
  checkedInAt: Date,
  completedAt: Date,
  cancelledAt: Date,
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelReason: { type: String, trim: true, maxlength: 300 },
  /** Consultation fee tracking (online consultations always; in-person when the doctor has a fee). The amount itself lives in the Payment document; this mirror keeps lists cheap. */
  paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'not_required' },
  paymentMode: { type: String, enum: PAYMENT_MODES }, // online (pay now) | offline (pay at the clinic)
  amountMinor: { type: Number, min: 0 },
  paymentDueAt: Date,
  online: {
    _id: false,
    requestStatus: { type: String, enum: ['pending', 'accepted', 'declined'] },
    respondedAt: Date,
    respondedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    declineReason: { type: String, trim: true, maxlength: 300 },
    startedAt: Date, // both participants were in the room together
    endedAt: Date,
  },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// Concurrency guard: two people booking the same doctor/start at the same instant cannot both succeed.
schema.index({ organizationId: 1, doctorUserId: 1, start: 1 }, { unique: true, partialFilterExpression: { active: true }, name: 'one_active_booking_per_doctor_start' });
schema.index({ organizationId: 1, doctorUserId: 1, start: 1, end: 1 });
schema.index({ organizationId: 1, patientId: 1, start: -1 });
schema.index({ organizationId: 1, start: 1, status: 1 });
schema.index({ organizationId: 1, doctorUserId: 1, mode: 1, 'online.requestStatus': 1, start: 1 });
// Cross-tenant sweeper (releases unpaid online bookings): tiny partial index, only unpaid rows are in it.
schema.index({ paymentStatus: 1, paymentDueAt: 1 }, { partialFilterExpression: { paymentStatus: 'pending' }, name: 'unpaid_online_due' });

export const Appointment = mongoose.models.Appointment || mongoose.model('Appointment', schema);
