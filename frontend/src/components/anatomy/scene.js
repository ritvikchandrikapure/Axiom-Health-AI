import { BONES, RIBS, MUSCLES, NERVES, VESSELS, DIGESTION, motionPoint } from './layers.js';
// Original, deliberately schematic 3D educational geometry. Not a clinical anatomy model.
export const ORGANS = [
 { id:'brain', label:'Brain', system:'Nervous system', color:'#b8a5f5', detail:'Coordinates movement, sensation, thinking and many body functions.', specialist:'Neurology' },
 { id:'lungs', label:'Lungs', system:'Respiratory system', color:'#75d7e8', detail:'Exchange oxygen and carbon dioxide as you breathe.', specialist:'Pulmonology' },
 { id:'heart', label:'Heart', system:'Circulatory system', color:'#f98399', detail:'Pumps blood through the body to deliver oxygen and nutrients.', specialist:'Cardiology' },
 { id:'liver', label:'Liver', system:'Digestive system', color:'#d9a66d', detail:'Processes nutrients, produces bile and helps metabolize substances.', specialist:'Gastroenterology' },
 { id:'stomach', label:'Stomach', system:'Digestive system', color:'#efb698', detail:'Mixes food with digestive juices before it enters the intestines.', specialist:'Gastroenterology' },
 { id:'kidneys', label:'Kidneys', system:'Urinary system', color:'#d69bbd', detail:'Filter blood and help regulate fluid and mineral balance.', specialist:'Nephrology' },
 { id:'intestines', label:'Intestines', system:'Digestive system', color:'#e4b28a', detail:'Absorb nutrients and water and move digestive waste onward.', specialist:'Gastroenterology' },
];
// Coordinates in arbitrary units, positive Y upward. Z faces viewer.
const body = [
 [0,2.48,0,.39,.47,.32], [0,1.99,0,.17,.25,.17], [0,1.38,0,.66,.66,.33], [0,.65,0,.43,.60,.27], [0,.03,0,.55,.40,.31],
 ...[-1,1].flatMap(s=>[[s*.69,1.52,0,.23,.30,.24],[s*.81,1.05,0,.18,.49,.18],[s*.92,.29,0,.15,.46,.15],[s*.98,-.24,0,.14,.23,.11],[s*.28,-.62,0,.26,.70,.25],[s*.27,-1.55,0,.19,.61,.19],[s*.28,-2.20,.09,.19,.16,.35]])
];
const organs = {
 brain:[[-.13,2.52,.04,.19,.25,.24],[.13,2.52,.04,.19,.25,.24]],
 lungs:[[-.31,1.39,.09,.24,.46,.21],[.31,1.39,.09,.24,.46,.21]],
 heart:[[.06,1.15,.33,.17,.25,.16],[-.04,1.30,.32,.14,.16,.13],[.15,1.31,.32,.14,.14,.13]],
 liver:[[-.18,.75,.20,.33,.18,.19]], stomach:[[.24,.61,.21,.20,.27,.17]],
 kidneys:[[-.30,.42,-.14,.15,.24,.13],[.30,.42,-.14,.15,.24,.13]],
 intestines:Array.from({length:7},(_,i)=>[(i%2?1:-1)*.10,.26-Math.floor(i/2)*.12,.18,.29,.075,.11])
};
const mesh=[];
for(let a=0;a<10;a++)for(let b=0;b<16;b++){
 const v=(i,j)=>{const p=i*Math.PI/10,t=j*Math.PI*2/16;return [Math.sin(p)*Math.cos(t),Math.cos(p),Math.sin(p)*Math.sin(t)]};
 mesh.push([v(a,b),v(a+1,b),v(a+1,b+1),v(a,b+1)]);
}
export function drawAnatomy(ctx,w,h,{angle=0,zoom=1,selected='heart',time=0,animated=false,layer='organs'}={}){
 ctx.clearRect(0,0,w,h); const scale=Math.min(w/3.8,h/5.7)*zoom, cx=w/2,cy=h*.53, c=Math.cos(angle),s=Math.sin(angle);
 const project=(x,y,z)=>{const X=x*c+z*s,Z=z*c-x*s;const p=7/(7-Z);return [cx+X*scale*p,cy-y*scale*p,Z]};
 // stage grid and soft foot shadow
 ctx.strokeStyle='rgba(111,210,241,.13)';ctx.lineWidth=1;
 for(let i=1;i<=3;i++){ctx.beginPath();ctx.ellipse(cx,cy+2.42*scale,i*scale*.38,i*scale*.09,0,0,Math.PI*2);ctx.stroke()}
 const faces=[];
 const add=(shape,color,alpha,id,wire=false)=>{let [x,y,z,rx,ry,rz]=shape;const pulse=animated?(id==='heart'?1+.095*Math.pow(Math.max(0,Math.sin(time*6.5)),3):id==='lungs'?1+.055*Math.sin(time*2.1):id==='stomach'?1+.025*Math.sin(time*2.4):id==='intestines'?1+.03*Math.sin(time*2.4+y*12):1):1;
 for(const quad of mesh){const p=quad.map(([a,b,d])=>{const contour=id==='heart'?1+.12*b:id==='brain'?1+.05*Math.sin(a*22)*Math.cos(b*19):id==='lungs'?1-.16*b:id==='body'?1+.045*b:1;return project(x+a*rx*pulse*contour,y+b*ry*pulse,z+d*rz*pulse*contour);});const depth=p.reduce((n,v)=>n+v[2],0)/4;const normal=quad.reduce((n,v)=>n+v[2]*c-v[0]*s,0)/4; if(!wire && normal<-.08)continue;faces.push({p,depth,color,alpha,light:.54+.46*Math.max(0,normal),wire});}}
 body.forEach(v=>add(v,'#7cc6e3',layer==='organs'?.055:.035,'body',true));
 const paths=[];
 if(layer==='skeletal'){BONES.forEach(v=>add(v,'#e7ddc5',.98,'bone'));paths.push(...RIBS);}
 if(layer==='muscular')MUSCLES.forEach(v=>add(v,'#ed9188',.97,'muscle'));
 if(layer==='nervous')paths.push(...NERVES);
 if(layer==='circulatory')paths.push(...VESSELS);
 if(layer==='digestive')paths.push(...DIGESTION);
 const visibleOrgans=layer==='organs'?ORGANS:ORGANS.filter(o=>layer==='nervous'?o.id==='brain':layer==='circulatory'?o.id==='heart':layer==='digestive'?['liver','stomach','intestines'].includes(o.id):false);
 for(const organ of visibleOrgans)organs[organ.id].forEach(v=>add(v,organ.color,(layer!=='organs'||organ.id===selected?.id||organ.id===selected) ? .98 : .58,organ.id));
 // Convert projected tube segments into depth-sorted quads, so they rotate with the body.
 for(const path of paths){const points=path.points.map(p=>project(...p));for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy)||1,r=Math.max(.6,scale*path.width*.5),ox=-dy/n*r,oy=dx/n*r;faces.push({p:[[a[0]+ox,a[1]+oy],[a[0]-ox,a[1]-oy],[b[0]-ox,b[1]-oy],[b[0]+ox,b[1]+oy]],depth:(a[2]+b[2])/2,color:path.color,alpha:.97,light:.95,wire:false});}}

 faces.sort((a,b)=>a.depth-b.depth);
 for(const f of faces){ctx.beginPath();f.p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.globalAlpha=f.alpha*f.light;ctx.fillStyle=f.color;ctx.fill();if(f.wire){ctx.globalAlpha=.12;ctx.strokeStyle=f.color;ctx.lineWidth=.45;ctx.stroke();}}
 ctx.globalAlpha=1;
 if(animated&&['nervous','circulatory','digestive'].includes(layer)){ctx.fillStyle='#f7f8ff';for(const [i,path] of paths.entries()){const [x,y]=project(...motionPoint(path.points,(time*.32+i*.137)%1));ctx.beginPath();ctx.arc(x,y,Math.max(1.8,scale*.023),0,Math.PI*2);ctx.fill();}}
 const focus=layer==='organs'&&organs[typeof selected==='string'?selected:selected?.id]?.[0];if(focus){const [x,y]=project(...focus.slice(0,3));ctx.strokeStyle='#f0fbff';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,Math.max(11,scale*.28),0,Math.PI*2);ctx.stroke();ctx.fillStyle='#f0fbff';ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.fill();}
}
