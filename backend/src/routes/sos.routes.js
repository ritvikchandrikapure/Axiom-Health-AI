import { Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { SosSession, User } from '../models/index.js';
import { deliverSos, sosChannels } from '../services/sosDelivery.service.js';
import { decryptField, encryptField, hashToken, randomToken } from '../utils/crypto.js';
import { emergencyCodePattern, validLocation } from '../utils/emergency.js';
import { asyncHandler, ok } from '../utils/http.js';
import { badRequest, conflict, forbidden, notFound, tooMany } from '../utils/httpErrors.js';

const requestId = z.string().uuid();
const location = z.object({ latitude: z.number(), longitude: z.number(), accuracy: z.number() })
  .strict().refine(validLocation, 'Invalid location');
const phone = z.string().trim().max(24).transform(value => value.replace(/[ ()-]/g, ''))
  .refine(value => /^(?:\+91)?[6-9]\d{9}$/.test(value), 'Enter a valid Indian mobile number')
  .transform(value => value.startsWith('+91') ? value : `+91${value}`);
const contactsSchema = z.object({
  contacts: z.array(z.object({ name: z.string().trim().min(1).max(80), phone }).strict()).max(5)
    .refine(contacts => new Set(contacts.map(c => c.phone)).size === contacts.length, 'Each phone number may appear once'),
  consent: z.literal(true),
}).strict();
const ownerFields = '+tokenEnc +alertsEnc';
const minutes = n => n * 60_000;
const enc = value => encryptField(JSON.stringify(value), getEnv().FIELD_ENCRYPTION_KEY);
const dec = value => JSON.parse(decryptField(value, getEnv().FIELD_ENCRYPTION_KEY));
const live = (now = new Date()) => ({ expiresAt: { $gt: now }, endedAt: null });
const managed = req => ({ _id: req.auth.userId, requestId: req.validated.params.requestId });
const shareUrl = token => new URL(`/emergency/live#${token}`, getEnv().CLIENT_URL).href;
const ownerView = row => ({
  id: row.requestId, expiresAt: row.expiresAt, link: shareUrl(dec(row.tokenEnc)),
  alerts: dec(row.alertsEnc).map(alert => {
    if (Date.now() - row.startedAt < 20_000) return alert;
    return { ...alert, sms: alert.sms === 'pending' ? 'unknown' : alert.sms, call: alert.call === 'pending' ? 'unknown' : alert.call };
  }),
});
const params = z.object({ requestId });
const patient = (req, _res, next) => {
  if (!(req.auth.roleKey === 'patient' || (req.auth.roleKey === null && req.auth.user.isPatientAccount))) {
    return next(forbidden('SOS setup is available to patient accounts'));
  }
  next();
};
const readContacts = async userId => {
  const account = await User.findById(userId).select('+sosContactsEnc').lean();
  return account?.sosContactsEnc ? dec(account.sosContactsEnc) : [];
};

export function sosRoutes() {
  const r = Router();
  const guard = [authenticate, patient];
  r.use('/emergency/sos', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  r.get('/emergency/sos/me', ...guard, asyncHandler(async (req, res) => {
    const [contacts, row] = await Promise.all([
      readContacts(req.auth.userId),
      SosSession.findOne({ _id: req.auth.userId, ...live() }).select(ownerFields).lean(),
    ]);
    ok(res, { contacts, channels: sosChannels(), verified: !!req.auth.user.emailVerifiedAt, session: row ? ownerView(row) : null });
  }));
  r.put('/emergency/sos/me/contacts', ...guard, validate({ body: contactsSchema }), asyncHandler(async (req, res) => {
    const { contacts } = req.validated.body;
    await User.updateOne({ _id: req.auth.userId }, contacts.length
      ? { $set: { sosContactsEnc: enc(contacts) } }
      : { $unset: { sosContactsEnc: '' } });
    ok(res, contacts);
  }));
  r.post('/emergency/sos/me/start', ...guard, validate({ body: z.object({ requestId }).strict() }), asyncHandler(async (req, res) => {
    const ownerUserId = req.auth.userId;
    const requestedId = req.validated.body.requestId;
    const now = new Date();
    const previous = await SosSession.findOne({ _id: ownerUserId }).select(ownerFields).lean();
    if (previous && !previous.endedAt && previous.expiresAt > now) return ok(res, ownerView(previous));
    if (previous?.requestId === requestedId) throw conflict('This SOS attempt has ended. Start a new session.');
    if (previous && now - previous.startedAt < minutes(2)) throw tooMany('Wait two minutes between SOS alerts. You can still call 112.');
    const sameDay = previous?.startedAt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
    const startsToday = sameDay ? previous.startsToday + 1 : 1;
    if (startsToday > 3) throw tooMany('Daily SOS alert limit reached. Call 112 or your contacts directly.');
    const contacts = await readContacts(ownerUserId);
    if (!contacts.length) throw badRequest('Save at least one family contact first');
    const token = randomToken();
    const channels = sosChannels();
    const verified = !!req.auth.user.emailVerifiedAt;
    const pending = enabled => !verified ? 'unverified' : enabled ? 'pending' : 'unconfigured';
    const initial = contacts.map(contact => ({ ...contact, sms: pending(channels.sms), call: pending(channels.call) }));
    const data = {
      requestId: requestedId, tokenHash: hashToken(token), tokenEnc: enc(token),
      alertsEnc: enc(initial), startedAt: now, expiresAt: new Date(+now + minutes(60)),
      deleteAt: new Date(+now + minutes(26 * 60)), startsToday,
    };
    let reserved;
    try {
      reserved = previous
        ? await SosSession.findOneAndUpdate({ _id: ownerUserId, requestId: previous.requestId }, {
          $set: data, $unset: { endedAt: '', locatedAt: '', locationEnc: '' },
        }, { new: true }).select(ownerFields).lean()
        : await SosSession.create({ _id: ownerUserId, ...data });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    if (!reserved) {
      const existing = await SosSession.findOne({ _id: ownerUserId, ...live() }).select(ownerFields).lean();
      if (existing) return ok(res, ownerView(existing));
      throw conflict('SOS changed. Reopen the page and check its status.');
    }
    if (!verified || (!channels.sms && !channels.call)) return ok(res, ownerView(reserved), undefined, 201);
    const results = await Promise.all(contacts.map(contact => deliverSos(contact, shareUrl(token))));
    const updated = await SosSession.findOneAndUpdate({ _id: ownerUserId, requestId: requestedId, ...live() }, {
      $set: { alertsEnc: enc(results) },
    }, { new: true }).select(ownerFields).lean();
    if (!updated) throw conflict('This SOS session has ended.');
    ok(res, ownerView(updated), undefined, 201);
  }));
  r.patch('/emergency/sos/me/:requestId/location', ...guard, validate({
    params, body: z.object({ location, capturedAt: z.number().int().positive() }).strict(),
  }), asyncHandler(async (req, res) => {
    const { location: fix, capturedAt } = req.validated.body;
    const now = new Date();
    if (capturedAt > +now + minutes(1) || capturedAt < +now - minutes(2)) {
      throw badRequest('Location is out of date. Wait for a fresh GPS fix.');
    }
    const filter = { ...managed(req), ...live(now) };
    const row = await SosSession.findOneAndUpdate({
      ...filter, $or: [{ locatedAt: { $exists: false } }, { locatedAt: { $lt: new Date(capturedAt) } }],
    }, { $set: { locationEnc: enc(fix), locatedAt: new Date(capturedAt) } }, { new: true }).select('locatedAt').lean();
    const existing = row ?? await SosSession.findOne(filter).select('locatedAt').lean();
    if (!existing) throw notFound('SOS has ended');
    ok(res, { locatedAt: existing.locatedAt });
  }));
  r.delete('/emergency/sos/me/:requestId', ...guard, validate({ params }), asyncHandler(async (req, res) => {
    await SosSession.updateOne({ ...managed(req), endedAt: null }, {
      $set: { endedAt: new Date() }, $unset: { locationEnc: '', locatedAt: '' },
    });
    ok(res, { stopped: true });
  }));
  // POST keeps the bearer code out of access log URLs and cache keys.
  r.post('/emergency/sos/live', validate({ body: z.object({
    token: z.string().regex(emergencyCodePattern),
  }).strict() }), asyncHandler(async (req, res) => {
    const row = await SosSession.findOne({ tokenHash: hashToken(req.validated.body.token), ...live() })
      .select('+locationEnc locatedAt expiresAt').lean();
    const owner = row && await User.findOne({
      _id: row._id, status: { $in: ['active', 'pending_verification'] }, deletionScheduledAt: null,
    }).select('_id').lean();
    if (!owner) throw notFound('This SOS location link has ended or is unavailable');
    ok(res, { location: row.locationEnc ? dec(row.locationEnc) : null, locatedAt: row.locatedAt, expiresAt: row.expiresAt });
  }));
  return r;
}
