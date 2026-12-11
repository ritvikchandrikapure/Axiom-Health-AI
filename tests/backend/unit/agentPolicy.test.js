import test from 'node:test';
import assert from 'node:assert/strict';
import {canRunAgentTool, ownPatientFilter, followupSummary} from '../../../backend/src/utils/agentPolicy.js';
test('agent requires AI and task-specific permissions',()=>{assert.equal(canRunAgentTool(new Set(['self:ai:use']),'reports'),false);assert.equal(canRunAgentTool(new Set(['self:records:read']),'reports'),false);assert.equal(canRunAgentTool(new Set(['self:ai:use','self:records:read']),'reports'),true);});
test('agent never recognizes arbitrary URLs, inherited keys or mutation tools',()=>{const p=new Set(['self:ai:use','self:appointments:manage','self:records:read']);for(const tool of ['__proto__','constructor','cancel','/patients','https://example.com',null,{}])assert.equal(canRunAgentTool(p,tool),false);});
test('patient filter uses identity only',()=>assert.deepEqual(ownPatientFilter('signed-in-user'),{userId:'signed-in-user'}));
test('followup summary omits instructions and IDs and marks overdue',()=>assert.deepEqual(followupSummary([{title:'Review',dueDate:'2026-12-01',instructions:'private',_id:'a'},{title:'Visit',dueDate:'2026-12-08'}],'2026-12-08'),[{title:'Review',dueDate:'2026-12-01',status:'overdue'},{title:'Visit',dueDate:'2026-12-08',status:'pending'}]));
import {parseAgentIntent} from '../../../backend/src/utils/agentPolicy.js';
test('AI suggestion parser only accepts exact allowlisted labels',()=>{assert.equal(parseAgentIntent(' appointments\n'),'appointments');for(const x of ['unknown','Appointments','appointments and cancel','{"tool":"appointments"}','/api/v1/me/records','__proto__',null])assert.equal(parseAgentIntent(x),null);});
