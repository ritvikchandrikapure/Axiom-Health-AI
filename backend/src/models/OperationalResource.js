import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { RESOURCE_TYPES,RESOURCE_STATES } from '../utils/adminRules.js';
const {Schema}=mongoose;
const schema=new Schema({
  assetCode:{type:String,required:true,immutable:true,maxlength:40},
  name:{type:String,required:true,maxlength:100},
  kind:{type:String,enum:RESOURCE_TYPES,required:true,immutable:true},
  branchId:{type:Schema.Types.ObjectId,ref:'OrganizationBranch',immutable:true},
  department:{type:String,required:true,maxlength:80},
  status:{type:String,enum:RESOURCE_STATES,default:'available'},
  revision:{type:Number,default:0},
  updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,assetCode:1},{unique:true});
schema.index({organizationId:1,status:1,createdAt:-1});
export const OperationalResource=mongoose.models.OperationalResource||mongoose.model('OperationalResource',schema);
