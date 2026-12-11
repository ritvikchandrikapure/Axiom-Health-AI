import test from 'node:test';
import assert from 'node:assert/strict';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';
test('facility closure, patient history isolation, demo retirement and platform restoration',async()=>{
  const ctx=await startTestApp();
  try{
    const m=ctx.models, a=await makeOrg(m,'Lifecycle Clinic'), b=await makeOrg(m,'Other Lifecycle Clinic');
    const admin=await makeUser(m,{org:a,email:'owner@lifecycle.test',roleKey:'org_admin'}), doc=await makeUser(m,{org:a,email:'doctor@lifecycle.test',roleKey:'doctor'});
    const p=await makeUser(m,{org:a,email:'patient@lifecycle.test',roleKey:'patient'}), q=await makeUser(m,{org:b,email:'other@lifecycle.test',roleKey:'patient'});
    const root=await makeUser(m,{email:'root@lifecycle.test',platformRole:'super_admin'});
    const chart=await makePatient(m,a,'Synthetic','Patient',{userId:p.user._id});await makePatient(m,b,'Other','Patient',{userId:q.user._id});
    const otherChart=await makePatient(m,a,'Unlinked','Patient');
    await m.Encounter.create({organizationId:a._id,patientId:chart._id,doctorUserId:doc.user._id,chiefComplaint:'own signed history',status:'signed'});
    await m.Encounter.create({organizationId:a._id,patientId:chart._id,doctorUserId:doc.user._id,chiefComplaint:'private draft',status:'draft'});
    await m.Encounter.create({organizationId:a._id,patientId:otherChart._id,doctorUserId:doc.user._id,chiefComplaint:'someone else',status:'signed'});
    const login=async u=>(await loginAs(u.user.email)).token;
    let at=await login(admin), pt=await login(p);const qt=await login(q), rt=await login(root);
    const patch=(token,body)=>api().patch('/api/v1/organization/lifecycle').set(bearer(token)).send(body);
    const body={status:'deactivated',reason:'Synthetic closure test',confirmName:a.name};
    assert.equal((await patch(pt,body)).status,403);assert.equal((await patch(at,{...body,confirmName:'Wrong name'})).status,400);
    const open=await m.Appointment.create({organizationId:a._id,patientId:chart._id,doctorUserId:doc.user._id,start:new Date(Date.now()+7200000),end:new Date(Date.now()+8100000)});
    assert.equal((await patch(at,body)).status,409);
    await m.Appointment.updateOne({organizationId:a._id,_id:open._id},{$set:{status:'cancelled',active:false}});
    assert.equal((await patch(at,body)).status,200);
    assert.equal((await api().get('/api/v1/organization').set(bearer(at))).status,403);
    pt=await login(p); // patient can sign in even when no live organization remains
    const history=await api().get(`/api/v1/patient-history/${a._id}`).set(bearer(pt));assert.equal(history.status,200,JSON.stringify(history.body));assert.deepEqual(history.body.data.visits.map(v=>v.chiefComplaint),['own signed history']);assert.equal(history.body.data.appointments.length,1);
    assert.equal((await api().get(`/api/v1/patient-history/${a._id}`).set(bearer(qt))).status,404);
    assert.equal((await api().get(`/api/v1/patient-history/${a._id}`).set(bearer(rt))).status,403);
    assert.equal((await api().post('/api/v1/auth/booking-context').set(bearer(pt)).send({organizationId:String(a._id),consent:true})).status,404);
    const change=(status,reason)=>api().patch(`/api/v1/platform/organizations/${a._id}/status`).set(bearer(rt)).send({status,...(reason?{reason}:{})});
    assert.equal((await change('active')).status,200);at=await login(admin);assert.equal((await change('suspended','Platform test')).status,200);assert.equal((await change('active')).status,200);at=await login(admin);
    assert.equal((await patch(at,{...body,status:'closed'})).status,200);assert.equal((await change('active')).status,409);assert.equal(await m.Encounter.countDocuments({organizationId:a._id}),3);
    const demo=await m.Organization.create({name:'Axiom Demo Hospital',slug:'axiom-demo-hospital',type:'hospital',status:'active',contactEmail:'contact@axiom-demo-hospital.example'});
    const {retireAxiomDemo}=await import('../../../backend/src/services/organizationLifecycle.service.js');assert.equal(await retireAxiomDemo(),true);assert.equal(await retireAxiomDemo(),false);assert.equal((await m.Organization.findById(demo._id)).status,'closed');
    const directory=await api().get('/api/v1/auth/booking-organizations').set(bearer(pt));assert.equal(directory.status,200);assert.ok(!directory.body.data.some(o=>o.id===String(demo._id)||o.id===String(a._id)));
  }finally{await stopTestApp(ctx.db);}
});
