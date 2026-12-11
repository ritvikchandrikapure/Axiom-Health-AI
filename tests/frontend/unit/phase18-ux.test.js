import test from 'node:test';
import assert from 'node:assert/strict';
import { groupNavigation } from '../../../frontend/src/lib/navigationLayout.js';
import { startVisiblePolling } from '../../../frontend/src/lib/visiblePolling.js';
const items = [{label:'Home',to:''},{label:'Appointments',to:'/appointments'},{label:'Emergency',to:'/emergency'},{label:'AI assistant',to:'/assistant'},{label:'New module',planned:20},{label:'Custom',to:'/custom'}];
test('all allowed live items are grouped once without introducing pages',()=>{
 const grouped=groupNavigation(items);assert.deepEqual(grouped.flatMap(g=>g.items).map(x=>x.label),['Home','Appointments','Emergency','AI assistant','Custom']);
});
test('navigation search is insensitive to case and whitespace',()=>assert.deepEqual(groupNavigation(items,'  AI ASSISTANT ').flatMap(g=>g.items),[items[3]]));
test('group search and no matches',()=>{assert.deepEqual(groupNavigation(items,'safety').flatMap(g=>g.items),[items[2],items[3]]);assert.deepEqual(groupNavigation(items,'missing'),[]);});
test('grouping never resurrects filtered out or planned links',()=>{assert.deepEqual(groupNavigation([items[4]],''),[]);assert.deepEqual(groupNavigation([items[0]],'emergency'),[]);});
function setup(task,canPoll){const doc=new EventTarget(),win=new EventTarget(),nav={onLine:true};doc.visibilityState='visible';let tick,cleared=false;const stop=startVisiblePolling({task,interval:1000,documentRef:doc,windowRef:win,navigatorRef:nav,canPoll,setTimer:fn=>{tick=fn;return 7;},clearTimer:id=>{assert.equal(id,7);cleared=true;}});return {doc,win,nav,tick:()=>tick(),stop,cleared:()=>cleared};}
test('polling skips hidden and offline tabs',async()=>{let n=0;const p=setup(()=>n++);p.doc.visibilityState='hidden';await p.tick();p.doc.visibilityState='visible';p.nav.onLine=false;await p.tick();assert.equal(n,0);p.nav.onLine=true;await p.tick();assert.equal(n,1);p.stop();});
test('resume and online events refresh visible pages',async()=>{let n=0;const p=setup(()=>n++);p.doc.dispatchEvent(new Event('visibilitychange'));await Promise.resolve();p.win.dispatchEvent(new Event('online'));await Promise.resolve();assert.equal(n,2);p.stop();});
test('slow polls cannot overlap and pending mutations can suppress polling',async()=>{let n=0,release,allowed=false;const p=setup(()=>{n++;return new Promise(r=>release=r);},()=>allowed);await p.tick();allowed=true;const first=p.tick();await p.tick();assert.equal(n,1);release();await first;p.stop();});
test('cleanup removes timers and listeners and ignores late ticks',async()=>{let n=0;const p=setup(()=>n++);p.stop();p.doc.dispatchEvent(new Event('visibilitychange'));p.win.dispatchEvent(new Event('online'));await p.tick();assert.equal(n,0);assert.ok(p.cleared());});
test('failed polling does not permanently block a later retry',async()=>{let n=0;const p=setup(()=>{n++;throw Error('offline');});await p.tick();await p.tick();assert.equal(n,2);p.stop();});
