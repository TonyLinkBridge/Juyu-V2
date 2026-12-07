export type ReadingTarget={documentId:string;revision:number};
/** Reuse the existing rendered answers; only one visible entry owns reading time. */
export function watchReadingTargets(change:(target:ReadingTarget|null)=>void){
 let selected:ReadingTarget|null=null,preferred='',frame=0;
 const key=(t:ReadingTarget|null)=>t?t.documentId+':'+t.revision:'';
 function refresh(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
  if(document.visibilityState!=='visible'||!document.hasFocus())return;
  const entries=['/help-centre/qa','/help-centre/reference'].includes(location.pathname)?[...document.querySelectorAll<HTMLElement>('[data-activity-document][data-activity-ready="true"]')].flatMap(el=>{
   const documentId=el.dataset.activityDocument,revision=Number(el.dataset.activityRevision),rect=el.getBoundingClientRect();
   const height=Math.max(0,Math.min(rect.bottom,innerHeight)-Math.max(rect.top,0));if(!documentId||!Number.isInteger(revision)||revision<1||height<=0||rect.right<=0||rect.left>=innerWidth)return [];
   return [{documentId,revision,score:height*Math.min(rect.width,innerWidth)+(documentId===preferred?1e9:0)}];
  }):[];
  entries.sort((a,b)=>b.score-a.score||a.documentId.localeCompare(b.documentId));const target=entries[0]?{documentId:entries[0].documentId,revision:entries[0].revision}:null;
  if(key(target)!==key(selected)){selected=target;change(target);}
 });}
 const intent=(e:Event)=>{const el=e.target instanceof Element?e.target.closest<HTMLElement>('[data-activity-document]'):null;if(el?.dataset.activityDocument)preferred=el.dataset.activityDocument;refresh();};
 const observer=new MutationObserver(refresh);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-activity-document','data-activity-revision','data-activity-ready']});
 window.addEventListener('scroll',refresh,true);window.addEventListener('resize',refresh);window.addEventListener('focus',refresh);window.addEventListener('pointerdown',intent,true);window.addEventListener('keydown',intent,true);refresh();
 return {current:()=>selected,refresh,stop(){cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('scroll',refresh,true);window.removeEventListener('resize',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('pointerdown',intent,true);window.removeEventListener('keydown',intent,true);}};
}
