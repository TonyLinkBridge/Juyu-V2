import {createServer,type IncomingMessage} from 'node:http';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {discardDatabase} from './discard-database.ts';
import {arcBrowserBundle} from './arc-browser.ts';
import {activityCsv,activityResponse,activityQuery} from '../../src/server/activity/http.ts';
import {readActivity,captureVisit,recordSession} from '../../src/server/activity/repository.ts';
import {requireMediaOrigin} from '../../src/server/media/upload.ts';
/** Real components and SQL, fixture identities only. Never loads env files or cloud clients. */
export async function activityPreview(port=0){
 const h=await discardDatabase();
 try{
 const docs:string[]=[];for(const [i,kind] of (['article','ops','reference','qa'] as const).entries()){
 let d=await h.repo.create({id:randomUUID(),kind,title:['测试 · 会员操作指引','测试 · OPS 交接说明','测试 · Reference 速查','测试 · Q&A 转入问题'][i],body:'初始测试内容',audience:kind==='ops'?'ops':'staff'},h.superAdmin);
 d=await h.repo.execute(d.id,{type:'edit',title:d.revisions.at(-1)!.title,body:'更新后的测试内容',audience:kind==='ops'?'ops':'staff'},h.superAdmin,{expectedSequence:d.sequence});
 await h.service(h.superAdmin).changePublication(d.id,{action:'direct_publish',expectedSequence:d.sequence});docs.push(d.id);
 }
 const bundle=await arcBrowserBundle('activity',`import React from 'react';import {createRoot} from 'react-dom/client';import ActivityPage from ${JSON.stringify(resolve('src/components/activity/ActivityPage.tsx'))};import {QaAnswer} from ${JSON.stringify(resolve('src/components/qa/QaAnswer.tsx'))};import {ReferenceView} from ${JSON.stringify(resolve('src/components/reference/ReferenceView.tsx'))};import {startActivityTracking} from ${JSON.stringify(resolve('src/activity/browser.ts'))};window.fixtureTracker=startActivityTracking();window.fixtureTracker.navigate(location.pathname);const data=JSON.parse(document.getElementById('fixture-data').textContent);const content=location.pathname==='/help-centre/qa'&&data.qa?React.createElement(QaAnswer,{id:data.qa.id,title:data.qa.title,revision:data.qa.revision,initial:data.qa,initiallyOpen:false}):location.pathname==='/help-centre/reference'&&data.reference?React.createElement(ReferenceView,{...data.reference,state:'ready',detailState:'ready'}):React.createElement(ActivityPage);createRoot(document.getElementById('app')).render(content);`);
 const sessions=new Map([['super',{viewer:h.superAdmin,key:'e'.repeat(64)}],['admin',{viewer:h.author,key:'f'.repeat(64)}],['staff',{viewer:h.staff,key:'a'.repeat(64)}]]);
 const session=(req:IncomingMessage)=>sessions.get(req.headers.cookie?.match(/(?:^|;\s*)activity_fixture=(super|admin|staff)/)?.[1]??'');
 let origin='';
 const server=createServer(async(req,res)=>{try{
  const url=new URL(req.url??'/',origin);
  if(url.pathname==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.script);return;}
  if(/^\/brand\/arc-activity-[a-z0-9.-]+$/.test(url.pathname)){res.setHeader('Content-Type',url.pathname.endsWith('.svg')?'image/svg+xml':'font/woff2');res.end(await readFile(resolve('public'+url.pathname)));return;}
  if(url.pathname.startsWith('/__fixture/as/')){const user=url.pathname.split('/').at(-1)!;if(!sessions.has(user)){res.statusCode=400;res.end();return;}res.writeHead(302,{'Set-Cookie':`activity_fixture=${user}; HttpOnly; SameSite=Strict; Path=/`,Location:'/admin/activity'});res.end();return;}
  const s=session(req);
  if(url.pathname.startsWith('/api/')){
   const response=await activityResponse(async()=>{
    if(!s)throw Error('UNAUTHENTICATED');
    if(req.method==='POST'){
     const request=new Request(url,{method:'POST',headers:req.headers as Record<string,string>});requireMediaOrigin(request,origin);
     if(url.pathname==='/api/activity/session'){await recordSession(h.issuer,{key:s.key,memberId:s.viewer.id,createdAt:new Date().toISOString(),result:'success',ip:'127.0.0.1',client:'Local automated fixture'});return {session:s.key};}
     let data='';for await(const chunk of req){data+=chunk;if(data.length>24000)throw Error('INVALID_INPUT');}
     if(url.pathname==='/api/activity/visits')return h.db.run(s.viewer,c=>captureVisit(c,JSON.parse(data),s.key));
     if(url.pathname==='/api/__fixture/create'){const d=await h.repo.create({id:randomUUID(),kind:'qa',title:'新增测试动态',body:'临时测试内容',audience:'staff'},s.viewer);return {id:d.id};}
    }
    if(url.pathname.startsWith('/api/qa/'))return h.service(s.viewer).qaAnswer(decodeURIComponent(url.pathname.slice('/api/qa/'.length)));
    if(url.pathname==='/api/admin/audit'||url.pathname==='/api/admin/audit/export'){
     if(s.viewer.role!=='super_admin')throw Error('FORBIDDEN');const q=activityQuery(url.searchParams);
     if(url.pathname.endsWith('/export')){const items=[];for(let offset=0;;offset+=100){const p=await h.db.run(s.viewer,c=>readActivity(c,{...q,limit:100,offset}),true);items.push(...p.items);if(!p.hasMore)break;}return new Response(activityCsv(items),{headers:{'Content-Type':'text/csv;charset=utf-8','Content-Disposition':'attachment; filename="activity-test.csv"'}});}
     return h.db.run(s.viewer,c=>readActivity(c,q),true);
    }
    throw Error('INVALID_INPUT');
   },true);res.statusCode=response.status;response.headers.forEach((value,key)=>res.setHeader(key,value));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  const readerData=s&&url.pathname==='/help-centre/qa'?{qa:await h.service(s.viewer).qaAnswer(docs[3])}:s&&url.pathname==='/help-centre/reference'?{reference:await h.service(s.viewer).referencePage(1,docs[2])}:{};
  res.setHeader('Content-Type','text/html;charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Juyu 活动日志 · 隔离界面测试</title><style>${bundle.css}body{background:var(--surface,#f7f8fa);margin:0}main{max-width:1440px;padding:32px;margin:auto}.fixture-notice{font:14px system-ui;padding:14px 32px;background:#fff2cc;color:#453b11}nav{color:var(--ink);display:flex;gap:16px;padding:12px 32px;font:14px system-ui}</style></head><body><div class="fixture-notice">仅本机的临时数据与测试身份。这是界面／自动化验收预览；不是公司真实登录，也没有连接正式数据库。</div><nav><a href="/admin/activity">操作记录</a><a href="/help-centre">测试首页</a><a href="/help-centre/articles/${docs[0]}">测试文章</a><a href="/help-centre/qa">测试问答</a><a href="/help-centre/reference">测试速查</a><button id="theme">切换深浅色</button></nav><main class="admin-data-main"><div id="app"></div></main><script>document.getElementById('theme').onclick=()=>document.documentElement.classList.toggle('dark');</script><script id="fixture-data" type="application/json">${JSON.stringify(readerData).replace(/</g,'\\u003c')}</script><script src="/bundle.js"></script></body></html>`);
 }catch{res.statusCode=500;res.end('LOCAL_FIXTURE_UNAVAILABLE');}});
 await new Promise<void>(r=>server.listen(port,'127.0.0.1',r));const address=server.address();if(!address||typeof address==='string')throw Error('NO_LOCAL_PORT');origin=`http://127.0.0.1:${address.port}`;
 return {origin,h,docs,close:async()=>{await new Promise<void>((r,reject)=>server.close(e=>e?reject(e):r()));await h.close();}};
 }catch(e){await h.close();throw e;}
}
