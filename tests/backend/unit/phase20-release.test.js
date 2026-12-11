import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrigin, smoke } from '../../../infrastructure/production/smoke.mjs';
const headers = { 'content-type':'application/json','cache-control':'no-store','referrer-policy':'no-referrer' };
function fake(url, options) {
  assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
  const path = url.pathname;
  const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers});
  if (url.search) return json({error:{code:'UNSAFE_INPUT'}},400);
  if (path === '/api/v1/health') return json({status:'ok',service:'axiom-healthai-api'});
  if (path === '/api/v1/health/ready') return json({status:'ready',database:'connected'});
  if (path === '/api/v1/auth/me') return json({success:false},401);
  if (path.startsWith('/api/')) return json({error:{code:'ROUTE_NOT_FOUND'}},404);
  if (path.endsWith('.webmanifest')) return json({name:'AXIOM HealthAI'});
  if (path.endsWith('.js')) return new Response('export {};',{headers:{'content-type':'text/javascript'}});
  if (path.endsWith('.css')) return new Response('body {}',{headers:{'content-type':'text/css'}});
  return new Response('<div id="root"></div>',{headers:{'content-type':'text/html','strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','x-frame-options':'DENY'}});
}
test('smoke only accepts explicit HTTPS or loopback HTTP origin',()=>{
  for (const s of ['http://example.com','https://example.com/','https://user:pass@example.com','https://example.com/path','file:///tmp/a']) assert.throws(()=>validateOrigin(s));
  assert.equal(validateOrigin('http://localhost:4173'),'http://localhost:4173');
});
test('healthy simulated deployment passes all read-only checks',async()=>{const r=await smoke('https://example.com',fake);assert.equal(r.length,18);assert.ok(r.every(x=>x.pass));});
test('readiness failure cannot pass',async()=>{const r=await smoke('http://localhost:4173',(u,o)=>u.pathname.endsWith('/ready')?new Response('{}',{status:503,headers}):fake(u,o));assert.equal(r.find(x=>x.label==='MongoDB readiness').pass,false);});
test('SPA fallback pretending to be an API or JS asset fails',async()=>{const r=await smoke('http://localhost:4173',(u,o)=>u.pathname==='/api/v1/auth/me'||u.pathname==='/pwa-sw.js'?new Response('<html>',{headers:{'content-type':'text/html'}}):fake(u,o));assert.equal(r.find(x=>x.label==='Anonymous private endpoint denied').pass,false);assert.equal(r.find(x=>x.label==='Public asset /pwa-sw.js').pass,false);});
test('missing private cache headers and network failures fail closed',async()=>{const r=await smoke('https://example.com',(u,o)=>{if(u.pathname==='/api/v1/health')return new Response(JSON.stringify({status:'ok',service:'axiom-healthai-api'}),{headers:{'content-type':'application/json'}});if(u.pathname==='/pwa/policy.js')throw Error('network');return fake(u,o);});assert.equal(r.find(x=>x.label==='API liveness').pass,false);assert.equal(r.find(x=>x.label==='Public asset /pwa/policy.js').pass,false);});
