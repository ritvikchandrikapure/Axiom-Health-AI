import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { TICKET_KINDS,TICKET_CATEGORIES,TICKET_STATES } from '../utils/adminRules.js';
const {Schema}=mongoose;
const schema=new Schema({
  patientId:{type:Schema.Types.ObjectId,ref:'Patient',required:true,immutable:true},
  submittedBy:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  clientRequestId:{type:String,required:true,immutable:true},
  kind:{type:String,enum:TICKET_KINDS,required:true,immutable:true},
  category:{type:String,enum:TICKET_CATEGORIES,required:true,immutable:true},
  rating:{type:Number,min:1,max:5,validate:Number.isInteger,immutable:true},
  messageEnc:{type:String,required:true,select:false,immutable:true},
  replyEnc:{type:String,select:false},
  status:{type:String,enum:TICKET_STATES,default:'submitted'},
  revision:{type:Number,default:0},
  updatedBy:{type:Schema.Types.ObjectId,ref:'User'},
  resolvedAt:Date,
},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,submittedBy:1,clientRequestId:1},{unique:true});
schema.index({organizationId:1,patientId:1,createdAt:-1});
schema.index({organizationId:1,status:1,createdAt:-1});
schema.index({organizationId:1,kind:1,createdAt:1});
export const ServiceFeedback=mongoose.models.ServiceFeedback||mongoose.model('ServiceFeedback',schema);
