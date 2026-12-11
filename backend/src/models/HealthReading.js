import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
const { Schema }=mongoose;
const schema=new Schema({patientId:{type:Schema.Types.ObjectId,ref:'Patient',required:true,immutable:true},kind:{type:String,enum:['bp','glucose','weight','steps'],required:true,immutable:true},day:{type:String,required:true,immutable:true},detailEnc:{type:String,required:true,select:false,immutable:true}},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,patientId:1,kind:1,day:-1,createdAt:-1});
export const HealthReading=mongoose.models.HealthReading||mongoose.model('HealthReading',schema);
