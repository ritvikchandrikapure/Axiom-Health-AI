import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
const { Schema }=mongoose;
const schema=new Schema({
 ownerPatientId:{type:Schema.Types.ObjectId,ref:'Patient',required:true,immutable:true},ownerUserId:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 recipientUserId:{type:Schema.Types.ObjectId,ref:'User'},recipientEmailEnc:{type:String,required:true,select:false},aliasEnc:{type:String,required:true,select:false},
 safetyOptIn:{type:Boolean,default:false},tokenHash:{type:String,select:false},status:{type:String,enum:['pending','active','revoked'],default:'pending'},expiresAt:{type:Date,required:true},acceptedAt:Date,revokedAt:Date
},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,tokenHash:1},{unique:true,partialFilterExpression:{tokenHash:{$type:'string'}}});
schema.index({organizationId:1,ownerUserId:1,createdAt:-1});
schema.index({organizationId:1,recipientUserId:1,status:1,expiresAt:1});
export const CaregiverGrant=mongoose.models.CaregiverGrant||mongoose.model('CaregiverGrant',schema);
