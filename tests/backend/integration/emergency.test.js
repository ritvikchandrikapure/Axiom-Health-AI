import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';
let ctx, a, b, patient; const tokens={};
const route='/api/v1/emergency';
before(async()=>{
  ctx=await startTestApp(); const {models}=ctx; a=await makeOrg(models,'Emergency Clinic A');b=await makeOrg(models,'Emergency Clinic B');
  for(const [name,roleKey,org] of [['p','patient',a],['p2','patient',a],['d','doctor',a],['d2','doctor',b],['admin','org_admin',a]]){
    const {user}=await makeUser(models,{org,email:`${name}@emergency.test`,roleKey});
    if(roleKey==='patient'){const record=await makePatient(models,org,name,'Patient',{userId:user._id,bloodGroup:'O+'});if(name==='p')patient=record;}
    tokens[name]=(await loginAs(`${name}@emergency.test`)).token;
  }
});
after(async()=>{if(ctx)await stopTestApp(ctx.db);});
const post=(path,who,body)=>api().post(route+path).set(bearer(tokens[who])).send(body);
const get=(path,who)=>api().get(route+path).set(bearer(tokens[who]));
const lookup=(who,code)=>post('/identify',who,{code,emergencyPurpose:true});
test('ID requires explicit consent, authenticated same-clinic clinical access, rotation and revocation',async()=>{
  assert.equal((await post('/me/id','p',{consent:false})).status,400);
  const issued=await post('/me/id','p',{consent:true});assert.equal(issued.status,201,JSON.stringify(issued.body));const code=issued.body.data.code;
  assert.equal((await api().post(route+'/identify').send({code,emergencyPurpose:true})).status,401);
  for(const who of ['p2','admin']) assert.equal((await lookup(who,code)).status,403);
  assert.equal((await lookup('d2',code)).status,404);
  assert.equal((await post('/identify','d',{code,emergencyPurpose:false})).status,400);
  const found=await lookup('d',code);assert.equal(found.status,200,JSON.stringify(found.body));assert.equal(found.body.data.bloodGroup,'O+');assert.equal(found.body.data.userId,undefined);
  const status=await get('/me/id','p');assert.equal(status.body.data.active,true);assert.equal(status.body.data.code,undefined);
  const stored=await ctx.models.Patient.findOne({organizationId:a._id,_id:patient._id}).select('+emergencyIdHash').lean();assert.notEqual(stored.emergencyIdHash,code);
  const rotated=await post('/me/id','p',{consent:true});assert.equal(rotated.status,201);assert.equal((await lookup('d',code)).status,404);
  assert.equal((await api().delete(route+'/me/id').set(bearer(tokens.p))).status,200);assert.equal((await lookup('d',rotated.body.data.code)).status,404);
});
test('incident reporting validates consent and location, scopes access and permits only valid status transitions',async()=>{
  const body={clientRequestId:randomUUID(),subject:'other',kind:'accident',landmark:'Test landmark',notes:'Example only',consent:true};
  assert.equal((await post('/me/incidents','p',{...body,consent:false})).status,400);
  assert.equal((await post('/me/incidents','p',{...body,location:{latitude:91,longitude:10,accuracy:3}})).status,400);
  const first=await post('/me/incidents','p',body);assert.equal(first.status,201,JSON.stringify(first.body));const id=first.body.data.id;assert.equal(first.body.data.status,'recorded');
  assert.equal((await post('/me/incidents','p',body)).body.data.id,id);
  assert.equal((await get('/me/incidents','p2')).body.data.length,0);assert.equal((await get('/incidents','p')).status,403);assert.equal((await get('/incidents','d2')).body.data.length,0);
  const stored=await ctx.models.EmergencyIncident.findOne({organizationId:a._id,_id:id}).select('+detailEnc').lean();assert.ok(!stored.detailEnc.includes('Test landmark'));
  const update=(who,status)=>api().patch(`${route}/incidents/${id}/status`).set(bearer(tokens[who])).send({status});
  assert.equal((await update('d2','acknowledged')).status,404);assert.equal((await update('d','closed')).status,409);assert.equal((await update('d','acknowledged')).status,200);assert.equal((await update('d','closed')).status,200);
  assert.equal((await get('/me/incidents','p')).body.data[0].status,'closed');assert.equal((await get('/incidents','d')).body.data.length,0);
});

test('a new intake QR discloses saved intake only to the issuing clinic after consent', async () => {
  const issue = await post('/me/id', 'p', { consent: true, includeIntake: true });
  const { code } = issue.body.data;
  assert.equal((await lookup('d2', code)).status, 404);
  const found = await lookup('d', code);
  assert.equal(found.status, 200);
  assert.equal(found.body.data.intake.mrn, patient.mrn);
  assert.equal(found.body.data.intake.dateOfBirth, '1990-01-01');
  const rotate = await post('/me/id', 'p', { consent: true });
  assert.equal((await lookup('d', rotate.body.data.code)).body.data.intake, undefined);
});

test('SOS saves contacts, sends one provider request per channel and revokes live location on stop', async (t) => {
  const { resetEnvCache } = await import('../../../backend/src/config/env.js');
  const testEnv = {
    CLIENT_URL: 'https://axiom-sos.example',
    SOS_TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32),
    SOS_TWILIO_AUTH_TOKEN: 'mock-token',
    SOS_TWILIO_MESSAGING_SERVICE_SID: 'MG' + '0'.repeat(32),
    SOS_TWILIO_VOICE_FROM: '+15005550006',
  };
  const previous = Object.fromEntries(Object.keys(testEnv).map(key => [key, process.env[key]]));
  Object.assign(process.env, testEnv);
  resetEnvCache();
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetEnvCache();
  });
  const deliveries = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /^https:\/\/api\.twilio\.com\//);
    deliveries.push({ url, body: options.body });
    return new Response(JSON.stringify({ status: 'queued', sid: 'test-receipt' }));
  });
  const family = [{ name: 'Family one', phone: '98765 43210' }, { name: 'Family two', phone: '+919876543211' }];
  const save = (who, contacts, consent = true) => api().put(route + '/sos/me/contacts').set(bearer(tokens[who])).send({ contacts, consent });
  assert.equal((await save('p', family, false)).status, 400);
  assert.equal((await save('p', [family[0], { ...family[0], phone: '+919876543210' }])).status, 400);
  assert.equal((await save('d', family)).status, 403);
  const saved = await save('p', family);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data[0].phone, '+919876543210');
  assert.deepEqual((await get('/sos/me', 'p2')).body.data.contacts, []);
  const requestId = randomUUID();
  const [one, two] = await Promise.all([
    post('/sos/me/start', 'p', { requestId }),
    post('/sos/me/start', 'p', { requestId }),
  ]);
  assert.deepEqual([one.status, two.status].sort(), [200, 201]);
  const active = (await get('/sos/me', 'p')).body.data.session;
  assert.equal(active.id, requestId);
  assert.deepEqual(active.alerts.map(alert => [alert.sms, alert.call]), [['accepted', 'accepted'], ['accepted', 'accepted']]);
  assert.equal(deliveries.length, 4);
  assert.ok(deliveries.filter(item => item.url.endsWith('/Messages.json')).every(item => item.body.get('Body').endsWith(active.link)));
  assert.ok(deliveries.every(item => item.body.get('To') !== '112'));
  const token = new URL(active.link).hash.slice(1);
  const fetchLocation = () => api().post(route + '/sos/live').send({ token });
  assert.equal((await fetchLocation()).body.data.location, null);
  const location = { latitude: 21.14, longitude: 79.08, accuracy: 10 };
  const upload = (who, fix, capturedAt) => api().patch(`${route}/sos/me/${requestId}/location`).set(bearer(tokens[who])).send({ location: fix, capturedAt });
  const capturedAt = Date.now();
  assert.equal((await upload('p2', location, capturedAt)).status, 404);
  assert.equal((await upload('p', location, capturedAt)).status, 200);
  await upload('p', { ...location, latitude: 20 }, capturedAt - 1000);
  const live = await fetchLocation();
  assert.deepEqual(live.body.data.location, location);
  assert.equal(live.body.data.alerts, undefined);
  assert.equal(live.headers['cache-control'], 'no-store');
  const stop = await api().delete(`${route}/sos/me/${requestId}`).set(bearer(tokens.p));
  assert.equal(stop.status, 200);
  assert.equal((await fetchLocation()).status, 404);
  assert.equal((await upload('p', location, Date.now())).status, 404);
  assert.equal((await post('/sos/me/start', 'p', { requestId: randomUUID() })).status, 429);
  assert.equal(deliveries.length, 4);
});
