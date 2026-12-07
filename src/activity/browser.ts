import {ActiveClock} from './clock.ts';
import {trackedPage} from './model.ts';
import {watchReadingTargets,type ReadingTarget} from './reading-targets.ts';
type Checkpoint={id:string;sequence:number;path:string;total:number;active:boolean;end:boolean;session:string;documentId:string|null;revision:number|null};
type Visit={id:string;path:string;clock:ActiveClock;sequence:number;session:string;documentId:string|null;revision:number|null;lastQueued?:string};
const storageKey='juyu-activity-pending-v1:';
/** Only sanitized visit metadata is persisted; no URL query, token or employee ID. */
export function startActivityTracking(){
 let visit:Visit|null=null,pageVisit:Visit|null=null,session='',generation=0,stopped=false,inFlight=false,release:(()=>void)|null=null,claiming=false,ticks=0;
 try{const cached=sessionStorage.getItem('juyu-activity-session-key');if(cached&&/^[a-f0-9]{64}$/.test(cached))session=cached;}catch{}
 const memory=new Map<string,Checkpoint>();
 function loadPending(){try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(storageKey))continue;const x=JSON.parse(localStorage.getItem(k)??'null');if(x&&typeof x.id==='string'&&typeof x.path==='string'&&trackedPage(x.path)&&(!memory.has(x.id)||memory.get(x.id)!.sequence<x.sequence))memory.set(x.id,x);}}catch{}}
 loadPending();
 function persist(){try{for(const x of memory.values())localStorage.setItem(storageKey+x.id,JSON.stringify(x));}catch{/* A denied or full local store limits recovery to the current tab. */}}
 function remove(x:Checkpoint){memory.delete(x.id);try{const saved=JSON.parse(localStorage.getItem(storageKey+x.id)??'null');if(saved?.sequence===x.sequence)localStorage.removeItem(storageKey+x.id);}catch{}}
 function enqueue(end=false,target=visit){if(!target)return;target.clock.tick(performance.now());const total=Math.min(43200000,Math.floor(target.clock.total)),active=!end&&target===visit&&target.clock.active(performance.now()),signature=total+':'+active+':'+end;if(target.lastQueued===signature)return;target.lastQueued=signature;const x:Checkpoint={id:target.id,path:target.path,total,sequence:++target.sequence,active,end,session:target.session,documentId:target.documentId,revision:target.revision};memory.set(x.id,x);persist();}
 async function flush(){if(inFlight||!session)return;inFlight=true;loadPending();const owner=session;let delivered=true;try{for(const x of [...memory.values()].filter(v=>v.session===owner)){
  const r=await fetch('/api/activity/visits',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(x),keepalive:true,signal:AbortSignal.timeout(8000)});
  if(r.ok){const ack=await r.json();if(ack.id!==x.id){delivered=false;break;}if(memory.get(x.id)?.sequence===x.sequence)remove(x);}
  else if([400,401,403,404,409].includes(r.status)){remove(x);if([401,403].includes(r.status)&&session===owner){session='';releaseLease();}}
  else{delivered=false;break;}persist();
 }}catch{delivered=false;/* Keep the same sequence and visit ID for a safe retry. */}finally{inFlight=false;if(delivered&&session&&[...memory.values()].some(x=>x.session===session))queueMicrotask(()=>{void flush();});}}
 function releaseLease(){release?.();release=null;if(visit)visit.clock.state(performance.now(),{lease:false});}
 function claim(){const v=visit;if(!v||!v.clock.active(performance.now())){releaseLease();return;}if(release||claiming)return;
  if(!navigator.locks){v.clock.state(performance.now(),{lease:true});return;}
  claiming=true;void navigator.locks.request('juyu-reading:'+v.session,{ifAvailable:true},async lock=>{claiming=false;if(!lock||visit!==v||!v.clock.active(performance.now()))return;v.clock.state(performance.now(),{lease:true});await new Promise<void>(resolve=>{release=resolve;});v.clock.state(performance.now(),{lease:false});}).catch(()=>{claiming=false;});
 }
 function state(){const now=performance.now();for(const v of new Set([visit,pageVisit]))v?.clock.state(now,{visible:document.visibilityState==='visible',focused:document.hasFocus()});claim();enqueue();if(pageVisit!==visit)enqueue(false,pageVisit);void flush();}
 function activity(){const now=performance.now();for(const v of new Set([visit,pageVisit]))v?.clock.activity(now);claim();}
 function finish(){if(visit!==pageVisit)enqueue(true);enqueue(true,pageVisit);releaseLease();visit=null;pageVisit=null;void flush();}
 function createVisit(path:string,target:ReadingTarget|null):Visit{const clock=new ActiveClock();clock.state(performance.now(),{visible:document.visibilityState==='visible',focused:document.hasFocus()});clock.activity(performance.now());return {id:crypto.randomUUID(),path,clock,sequence:-1,session,documentId:target?.documentId??null,revision:target?.revision??null};}
 function targetChanged(target:ReadingTarget|null){
  if(!pageVisit)return;const child=visit!==pageVisit?visit:null;
  if(target&&child?.documentId===target.documentId&&child.revision===target.revision||!target&&!child)return;
  enqueue(!!child);releaseLease();visit=target?createVisit(pageVisit.path,target):pageVisit;claim();enqueue();void flush();
 }
 const targets=watchReadingTargets(targetChanged);
 function begin(path:string){visit=pageVisit=createVisit(path,null);claim();enqueue();void flush();targetChanged(targets.current());targets.refresh();}
 async function navigate(path:string){const turn=++generation;finish();const page=trackedPage(path);if(page&&session)begin(page.path);
  try{const response=await fetch('/api/activity/session',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(10000)});const value=await response.json();if(stopped||turn!==generation)return;
   if(!response.ok||typeof value.session!=='string'){releaseLease();visit=null;pageVisit=null;session='';try{sessionStorage.removeItem('juyu-activity-session-key');}catch{}return;}
   const previous=session;session=value.session;try{sessionStorage.setItem('juyu-activity-session-key',session);}catch{}if(previous!==session)finish();
   for(const x of memory.values())if(x.session!==session)remove(x);persist();
   if(!page){void flush();return;}if(!visit)begin(page.path);
  }catch{/* Authentication or network failure never invents a verified identity. */}
 }
 const hidden=()=>state(),focus=()=>{state();activity();},blur=()=>state(),pagehide=()=>{generation++;finish();},pageshow=(e:PageTransitionEvent)=>{if(e.persisted)void navigate(location.pathname);},online=()=>{void flush();},clear=()=>{generation++;finish();session='';try{sessionStorage.removeItem('juyu-activity-session-key');}catch{}for(const x of memory.values())remove(x);};
 document.addEventListener('visibilitychange',hidden);window.addEventListener('focus',focus);window.addEventListener('blur',blur);window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow);window.addEventListener('online',online);window.addEventListener('juyu-clear-recovery',clear);
 const actions=['pointerdown','keydown','scroll','touchstart','pointermove'] as const;for(const type of actions)window.addEventListener(type,activity,{passive:true});
 const timer=setInterval(()=>{visit?.clock.tick(performance.now());claim();if(++ticks%15===0){enqueue();if(pageVisit!==visit)enqueue(false,pageVisit);void flush();}},1000);
 return {navigate,stop(){stopped=true;generation++;finish();targets.stop();clearInterval(timer);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('focus',focus);window.removeEventListener('blur',blur);window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow);window.removeEventListener('online',online);window.removeEventListener('juyu-clear-recovery',clear);for(const type of actions)window.removeEventListener(type,activity);}};
}
