import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { validateManifest } from '../frontend/src/components/anatomy/reference.js';
const compress=promisify(gzip);
// Keep original binaries: old browsers and viewers can still use them.
export async function optimizeAnatomy(dir, log=console.log){
 const manifestPath=path.join(dir,'manifest.json');
 const manifest=validateManifest(JSON.parse(await fs.readFile(manifestPath,'utf8')));
 let original=0, transferred=0;
 for(const g of manifest.groups){
  const file=path.join(dir,g.file);const data=await fs.readFile(file);
  if(data.length!==g.bytes)throw Error(`Invalid mesh size: ${g.file}`);
  const packed=await compress(data,{level:6});original+=data.length;
  if(packed.length<data.length){const name=g.file+'.gz';await fs.writeFile(path.join(dir,name+'.tmp'),packed);await fs.rename(path.join(dir,name+'.tmp'),path.join(dir,name));g.compressed={file:name,encoding:'gzip',bytes:packed.length};transferred+=packed.length;}
  else{delete g.compressed;transferred+=data.length;}
  log(`${g.label}: ${(data.length/1048576).toFixed(2)} MB → ${((g.compressed?.bytes||data.length)/1048576).toFixed(2)} MB`);
 }
 await fs.writeFile(manifestPath+'.tmp',JSON.stringify(manifest,null,2));await fs.rename(manifestPath+'.tmp',manifestPath);
 log(`Optimization complete: ${((1-transferred/original)*100).toFixed(1)}% smaller asset transfer (gzip-capable browser).`);
 return {original,transferred};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../frontend/public/anatomy');
 optimizeAnatomy(dir).catch(e=>{console.error('Anatomy optimization failed:',e.message,'Install reference meshes first with npm run anatomy:setup.');process.exitCode=1;});
}
