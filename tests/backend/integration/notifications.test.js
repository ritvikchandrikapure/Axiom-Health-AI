import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {api,bearer,loginAs,makeOrg,makePatient,makeUser,startTestApp,stopTestApp} from './helpers.js';
import {indiaDay} from '../../../backend/src/utils/preventiveRules.js';
let ctx,a,b;const tokens={},users={},patients={};
before(async()=>{ctx=await startTestApp();a=await makeOrg(ctx.models,'Notifications A');b=await makeOrg(ctx.models,'Notifications B');for(const [name,role,org] of [['owner','patient',a],['care','patient',a],['other','patient',a],['foreign','patient',b],['doctor','doctor',a]]){const {user}=await makeUser(ctx.models,{org,email:`${name}@notices.test`,roleKey:role});users[name]=user;if(role==='patient')patients[name]=await makePatient(ctx.models,org,name,'Patient',{userId:user._id});tokens[name]=(await loginAs(`${name}@notices.test`)).token;}});
after(async()=>{if(ctx)await stopTestApp(ctx.db);});
const call=(method,path,who,body)=>{const r=api()[method]('/api/v1'+path).set(bearer(tokens[who]));return body?r.send(body):r;};
const inbox=who=>call('get','/notifications',who);
test('own data only, persistent read status, preferences and no-store',async()=>{
 await ctx.models.FollowUp.create({organizationId:a._id,patientId:patients.owner._id,createdBy:users.doctor._id,title:'Synthetic confidential detail',dueDate:indiaDay()});
 const response=await inbox('owner');assert.equal(response.status,200,JSON.stringify(response.body));assert.match(response.headers['cache-control'],/no-store/);assert.equal(response.body.data.rows.length,1);assert.ok(!JSON.stringify(response.body).includes('Synthetic confidential detail'));
 const id=response.body.data.rows[0].id;
 for(const who of ['other','foreign']){assert.equal((await inbox(who)).body.data.rows.length,0);assert.equal((await call('patch',`/notifications/${id}/read`,who)).status,404);}
 assert.equal((await inbox('doctor')).status,403);
 assert.equal((await call('patch',`/notifications/${id}/read`,'owner')).status,200);assert.equal((await call('patch',`/notifications/${id}/read`,'owner')).status,200);assert.equal((await inbox('owner')).body.data.rows[0].read,true);
 assert.equal((await call('patch','/notifications/preferences','owner',{muted:['followup']})).status,200);assert.equal((await inbox('owner')).body.data.rows.length,0);
 assert.equal((await call('patch','/notifications/preferences','owner',{muted:['safety']})).status,400);
});
test('family notification requires consent, read does not acknowledge, revocation hides it',async()=>{
 const invite=await call('post','/preventive/shares','owner',{email:'care@notices.test',alias:'Private name',consent:true});assert.equal(invite.status,201,JSON.stringify(invite.body));
 const {id,token}=invite.body.data;assert.equal((await call('post','/preventive/shares/accept','care',{token})).status,200);
 assert.equal((await call('patch',`/family-safety/preferences/${id}`,'care',{enabled:true})).status,200);
 const check=await call('post','/family-safety/checks','owner',{grantId:id,minutes:0,clientRequestId:randomUUID(),consent:true,location:{lat:21,lng:79,accuracy:20}});assert.equal(check.status,201,JSON.stringify(check.body));
 const result=await inbox('care');assert.equal(result.status,200);const notice=result.body.data.rows.find(r=>r.kind==='safety');assert.ok(notice);assert.ok(!JSON.stringify(result.body).includes('Private name'));assert.equal((await inbox('other')).body.data.rows.length,0);
 assert.equal((await call('patch',`/notifications/${notice.id}/read`,'care')).status,200);
 const actual=await call('get','/family-safety/inbox','care');assert.equal(actual.body.data.rows[0].acknowledgedAt,null);
 assert.equal((await call('patch',`/preventive/shares/${id}/revoke`,'owner')).status,200);assert.equal((await inbox('care')).body.data.rows.length,0);
});
