import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CACHE_NAME, PUBLIC_ASSETS, classifyRequest, validPublicResponse } from '../../../frontend/public/pwa/policy.js';
const origin = 'https://clinic.example.com';
const request = (path, mode='cors', method='GET') => ({ url: new URL(path, origin).href, mode, method });
test('only exact public files are cached', () => {
  assert.ok(CACHE_NAME.startsWith('axiom-pwa-public-'));
  for(const path of PUBLIC_ASSETS) assert.equal(classifyRequest(request(path),origin),'public');
  for(const path of ['/patient','/patient/records','/api/v1/patients','/socket.io/','/assets/index.js','/emergency-offline/guide.js?private=1']) assert.equal(classifyRequest(request(path),origin),'pass');
});
test('API and sockets bypass even document navigation', () => {
  for(const path of ['/api','/api/v1/patients','/socket.io/?token=x']) assert.equal(classifyRequest(request(path,'navigate'),origin),'pass');
});
test('private navigations are network-only with static fallback', () => {
  for(const path of ['/patient/records','/reset-password?token=secret','/doctor/patients/123','/emergency','/']) assert.equal(classifyRequest(request(path,'navigate'),origin),'navigation');
});
test('non-GET and cross-origin requests never intercepted', () => {
  for(const method of ['POST','PUT','DELETE','HEAD']) assert.equal(classifyRequest(request(PUBLIC_ASSETS[0],'navigate',method),origin),'pass');
  assert.equal(classifyRequest(request('https://other.example.com/pwa/offline.html','navigate'),origin),'pass');
});
test('public fetches reject errors, redirects and unexpected MIME', () => {
  const response = (type,ok=true,redirected=false) => ({ok,redirected,headers:new Headers({'content-type':type})});
  assert.ok(validPublicResponse(response('text/html; charset=utf-8'),'/pwa/offline.html'));
  assert.ok(validPublicResponse(response('application/javascript'),'/emergency-offline/guide.js'));
  assert.ok(validPublicResponse(response('text/css'),'/pwa/offline.css'));
  assert.equal(validPublicResponse(response('text/html'),'/emergency-offline/guide.js'),false);
  assert.equal(validPublicResponse(response('text/html',false),'/pwa/offline.html'),false);
  assert.equal(validPublicResponse(response('text/html',true,true),'/pwa/offline.html'),false);
});
const pub = new URL('../../../frontend/public/',import.meta.url);
test('manifest has install icons and public emergency shortcuts', () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest',pub),'utf8'));
  assert.equal(manifest.display,'standalone'); assert.equal(manifest.scope,'/');
  assert.equal(manifest.start_url,'/');
  for(const icon of manifest.icons) {
    const png = readFileSync(new URL(icon.src.slice(1),pub));
    const [width,height] = icon.sizes.split('x').map(Number);
    assert.equal(png.readUInt32BE(16),width); assert.equal(png.readUInt32BE(20),height);
  }
  assert.deepEqual(manifest.shortcuts.map(s=>s.url),['/emergency','/emergency-offline/index.html']);
});
test('all cached assets exist and fallback has no private dynamic content', () => {
  for(const path of PUBLIC_ASSETS) assert.ok(existsSync(new URL(path.slice(1),pub)),path);
  const html = readFileSync(new URL('pwa/offline.html',pub),'utf8');
  assert.match(html,/href="tel:112"/); assert.match(html,/href="\/emergency-offline\/index.html"/); assert.doesNotMatch(html,/<script|<form|<iframe/i);
});
