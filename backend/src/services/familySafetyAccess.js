import { Patient, User, Membership, CaregiverGrant } from '../models/index.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { getEnv } from '../config/env.js';
import { decryptField } from '../utils/crypto.js';
import { adultOn,indiaDay } from '../utils/preventiveRules.js';
import { grantCoversCheck } from '../utils/familySafetyRules.js';
const repo=(req,model)=>tenantRepo(model,req.auth.organizationId);
const dec=x=>decryptField(x,getEnv().FIELD_ENCRYPTION_KEY);
export async function eligible(req,userId){
 const [u,m,p]=await Promise.all([User.findOne({_id:userId,status:'active',emailVerifiedAt:{$type:'date'},deletionScheduledAt:{$exists:false}}).select('email'),repo(req,Membership).findOne({userId,roleKey:'patient',status:'active'}),repo(req,Patient).findOne({userId,status:'active'},{select:'dateOfBirth'})]);
 return u&&m&&p&&adultOn(p.dateOfBirth,indiaDay())?u:null;
}
export async function grantFor(req,row,now){
 const g=await repo(req,CaregiverGrant).findOne({_id:row.grantId,status:'active',expiresAt:{$gt:now}},{select:'+recipientEmailEnc +aliasEnc'});
 if(!grantCoversCheck(g,row.ownerUserId,row.recipientUserId,row.expiresAt,now))return null;
 const [owner,recipient]=await Promise.all([eligible(req,row.ownerUserId),eligible(req,row.recipientUserId)]);
 return owner&&recipient&&dec(g.recipientEmailEnc)===recipient.email?g:null;
}
