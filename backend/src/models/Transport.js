import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { TRANSPORT_STATES, PROVIDER_STATES } from '../utils/transportRules.js';
const {Schema}=mongoose;
const provider=new Schema({
  name:{type:String,required:true,maxlength:100}, phone:{type:String,required:true,maxlength:20},
  reference:{type:String,required:true,maxlength:120}, active:{type:Boolean,default:true},
  availability:{type:String,enum:PROVIDER_STATES,default:'unknown'}, availabilityAt:Date,
  updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true}, revision:{type:Number,default:0},
},{timestamps:true});
provider.plugin(tenantPlugin);
provider.index({organizationId:1,active:1,createdAt:-1});
const event=new Schema({status:{type:String,enum:TRANSPORT_STATES,required:true},at:{type:Date,required:true},by:{type:Schema.Types.ObjectId,ref:'User',required:true}},{_id:false});
const transport=new Schema({
  patientId:{type:Schema.Types.ObjectId,ref:'Patient',required:true,immutable:true},
  ownerUserId:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  clientRequestId:{type:String,required:true,immutable:true,maxlength:36},
  detailEnc:{type:String,required:true,select:false},
  status:{type:String,enum:TRANSPORT_STATES,default:'requested'},
  providerId:{type:Schema.Types.ObjectId,ref:'TransportProvider'},
  providerSnapshotEnc:{type:String,select:false},
  history:{type:[event],default:[]},
  revision:{type:Number,default:0}, expiresAt:{type:Date,required:true,immutable:true},
},{timestamps:true});
transport.plugin(tenantPlugin);
transport.index({organizationId:1,ownerUserId:1,clientRequestId:1},{unique:true});
transport.index({organizationId:1,status:1,createdAt:-1});
transport.index({expiresAt:1},{expireAfterSeconds:0});
export const TransportProvider=mongoose.models.TransportProvider||mongoose.model('TransportProvider',provider);
export const TransportRequest=mongoose.models.TransportRequest||mongoose.model('TransportRequest',transport);
