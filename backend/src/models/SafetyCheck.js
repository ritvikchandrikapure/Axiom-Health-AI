import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
const { Schema } = mongoose;
const schema = new Schema({
  ownerUserId:{type:Schema.Types.ObjectId,required:true,immutable:true},
  recipientUserId:{type:Schema.Types.ObjectId,required:true,immutable:true},
  grantId:{type:Schema.Types.ObjectId,required:true,immutable:true},
  clientRequestId:{type:String,required:true,immutable:true},
  dueAt:{type:Date,required:true,immutable:true},expiresAt:{type:Date,required:true,immutable:true},
  locationEnc:{type:String,select:false},closedAt:Date,acknowledgedAt:Date,
},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,ownerUserId:1,clientRequestId:1},{unique:true});
schema.index({organizationId:1,ownerUserId:1,dueAt:-1});
schema.index({organizationId:1,recipientUserId:1,dueAt:-1});
schema.index({expiresAt:1},{expireAfterSeconds:0});
export const SafetyCheck=mongoose.models.SafetyCheck||mongoose.model('SafetyCheck',schema);
