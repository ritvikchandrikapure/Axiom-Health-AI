import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { TASK_KINDS, OUTCOMES } from '../utils/preventiveRules.js';
const { Schema }=mongoose;
const event=new Schema({day:{type:String,required:true},outcome:{type:String,enum:OUTCOMES,required:true},recordedAt:{type:Date,required:true}},{_id:false});
const schema=new Schema({
 patientId:{type:Schema.Types.ObjectId,ref:'Patient',required:true,immutable:true},
 kind:{type:String,enum:TASK_KINDS,required:true,immutable:true},
 labelEnc:{type:String,required:true,select:false},
 dueDate:{type:String,required:true},time:{type:String,required:true},
 repeat:{type:String,enum:['once','daily'],required:true,immutable:true},
 status:{type:String,enum:['active','done','skipped','archived'],default:'active'},
 history:{type:[event],default:[]},revision:{type:Number,default:0}
},{timestamps:true});
schema.plugin(tenantPlugin);
schema.index({organizationId:1,patientId:1,status:1,dueDate:1});
schema.index({organizationId:1,patientId:1,updatedAt:-1});
export const PreventiveTask=mongoose.models.PreventiveTask||mongoose.model('PreventiveTask',schema);
