import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { zipEntries, parseOBJ, groupElements } from '../../../scripts/anatomy-assets.mjs';
import { desiredGroups, validateManifest, frameBounds, motionScale } from '../../../frontend/src/components/anatomy/reference.js';
const obj='v 0 0 0\nv 2 0 0\nv 0 0 3\nf 1 2 3\n';
function zipFixture(name,text){const filename=Buffer.from(name),raw=Buffer.from(text),compressed=deflateRawSync(raw),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(8,8);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(filename.length,26);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(8,10);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(filename.length,28);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+filename.length,12);end.writeUInt32LE(local.length+filename.length+compressed.length,16);return Buffer.concat([local,filename,compressed,central,filename,end]);}
test('ZIP central directory reads compressed named element only',()=>assert.equal(zipEntries(zipFixture('some/FJ42.obj',obj)).get('FJ42')(),obj));
test('non-element entries ignored',()=>assert.equal(zipEntries(zipFixture('readme.txt','x')).size,0));
test('invalid archive rejected',()=>assert.throws(()=>zipEntries(Buffer.from('not zip'))));
test('group map deduplicates element IDs and uses explicit concepts',()=>assert.deepEqual(groupElements('FMA1\theart\tFJ1\nFMA1\theart\tFJ1\nFMA2\tother\tFJ2',['FMA1']),['FJ1']));
test('OBJ axes converted and normals calculated',()=>{const m=parseOBJ(obj);assert.deepEqual(m.min,[0,0,-0]);assert.deepEqual(m.max,[2,3,-0]);assert.equal(m.data.length,18);assert.equal(m.data[5],1);});
test('OBJ polygons triangulate and support negative indices',()=>assert.equal(parseOBJ('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf -4 -3 -2 -1').data.length,36));
test('out-of-range face rejected',()=>assert.throws(()=>parseOBJ(obj.replace('1 2 3','1 2 9'))));
test('isolated organ skips skin and other groups',()=>assert.deepEqual(desiredGroups('organs','heart',true,true),['heart']));
test('combined circulatory view includes heart and optional skin',()=>assert.deepEqual(desiredGroups('circulatory','heart',false,true),['circulatory','heart','skin']));
const group={id:'heart',file:'heart.bin',bytes:72,min:[0,0,0],max:[2,4,6]};const manifest={version:1,source:'BodyParts3D 4.0 PART-OF',groups:[group]};
test('valid manifest passes and paths are constrained',()=>{assert.equal(validateManifest(manifest),manifest);assert.throws(()=>validateManifest({...manifest,groups:[{...group,file:'../private.bin'}]}));});
test('duplicate group and invalid byte counts rejected',()=>{assert.throws(()=>validateManifest({...manifest,groups:[group,group]}));assert.throws(()=>validateManifest({...manifest,groups:[{...group,bytes:13}]}));});
test('view frame uses shared bounds',()=>{assert.deepEqual(frameBounds([group]).center,[1,2,3]);assert.ok(frameBounds([group]).radius>=3);});
test('motion disabled is static; heart/lung motion bounded',()=>{assert.equal(motionScale('heart',.2,false),1);assert.ok(motionScale('heart',.2,true)>1);assert.ok(motionScale('lungs',1,true)<1.05);assert.equal(motionScale('brain',.2,true),1);});

test('mirrored source IDs are retained in archive and concept mappings',()=>{assert.equal(zipEntries(zipFixture('some/FJ42M.obj',obj)).get('FJ42M')(),obj);assert.deepEqual(groupElements('FMA1\theart\tFJ42M\nFMA1\theart\tFJ42',['FMA1']),['FJ42M','FJ42']);});
