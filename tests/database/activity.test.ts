import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {temporaryDatabase} from './fixture.ts';
import {migrate} from '../../src/server/database/migrate.ts';
import {ScopedDatabase} from '../../src/server/database/scoped.ts';
import {DocumentRepository} from '../../src/server/database/repository.ts';
import {readActivity,recordSession,captureVisit} from '../../src/server/activity/repository.ts';
import {AuthorizationService} from '../../src/server/authorization/service.ts';
import {activityQuery} from '../../src/activity/model.ts';
import type {Pool} from 'pg';
import type {Viewer} from '../../src/domain/model.ts';
let fixture:Awaited<ReturnType<typeof temporaryDatabase>>,db:ScopedDatabase,repo:DocumentRepository,issuer:Pool;
const root:Viewer={id:'root',role:'super_admin',companyVerified:true},admin:Viewer={id:'admin',role:'admin',companyVerified:true},staff:Viewer={id:'staff',role:'support',companyVerified:true};
const query=(s='')=>activityQuery(new URLSearchParams(s));
before(async()=>{fixture=await temporaryDatabase();await migrate(fixture.pool);for(const v of [root,admin,staff])await fixture.pool.query('INSERT INTO juyu.members(clerk_user_id,display_name,observed_role,verified_email,observed_at) VALUES($1,$1,$2,$3,now())',[v.id,v.role,v.id+'@example.test']);const rp=randomBytes(24).toString('hex'),ip=randomBytes(24).toString('hex');await fixture.pool.query(`CREATE ROLE activity_runtime LOGIN PASSWORD '${rp}' IN ROLE juyu_runtime; CREATE ROLE activity_issuer LOGIN PASSWORD '${ip}' IN ROLE juyu_context_issuer`);issuer=fixture.connectAs('activity_issuer',ip);db=new ScopedDatabase(fixture.connectAs('activity_runtime',rp),issuer);repo=new DocumentRepository(db);});
after(async()=>{await fixture?.close();});
test('real document create and edit appear once with before/after and right content updates',async()=>{
 const id=randomUUID();await repo.create({id,kind:'qa',title:'Activity example',audience:'staff',body:'Before'},admin);
 const p=await db.run(root,c=>readActivity(c,query('q=Activity example')),true);assert.equal(p.total,1);assert.equal(p.updates.length,1);assert.ok(p.items[0].changes.every(x=>x.before!=='—'||x.after!=='—'));assert.equal(p.items[0].actor.id,'admin');assert.ok(p.items[0].changes.some(x=>x.after==='Before'));
 let d=(await repo.getForManagement(id,admin))!;d=await repo.execute(id,{type:'edit',title:'Activity example',body:'After',audience:'staff'},admin,{expectedSequence:d.sequence});
 const edited=await db.run(root,c=>readActivity(c,query('q=Activity example')),true);assert.equal(edited.total,2);assert.ok(edited.items[0].changes.some(x=>x.field==='正文'&&x.before==='Before'&&x.after==='After'));
 for(const type of ['submit','approve','queue','publish'] as const)d=await repo.execute(id,{type},type==='approve'?root:admin,{expectedSequence:d.sequence,reviewer:root});
 const service=new AuthorizationService(db,async()=>admin);await service.lifecycle(id,{action:'trash',expectedSequence:d.sequence});await service.lifecycle(id,{action:'purge',expectedSequence:d.sequence+1,confirmation:'Activity example'});
 const purged=await db.run(root,c=>readActivity(c,query('q=Activity example')),true);assert.equal(purged.total,8);assert.ok(!JSON.stringify(purged).includes('After'));assert.ok(!JSON.stringify(purged).includes('Before'));assert.ok(JSON.stringify(purged).includes('资料已永久删除，仅保留操作元数据。'));assert.ok(purged.items.some(x=>x.action==='document.permanent-delete'));assert.equal((await fixture.pool.query('SELECT count(*)::int n FROM juyu.documents WHERE id=$1',[id])).rows[0].n,0);
});
test('ordinary Admin and employees cannot read logs or access rows directly',async()=>{
 for(const v of [admin,staff]){await assert.rejects(db.run(v,c=>readActivity(c,query()),true),/FORBIDDEN/);assert.equal((await db.run(v,c=>c.query('SELECT * FROM juyu.activity_sessions'),true)).rows.length,0);}
 await assert.rejects(db.run(null,c=>readActivity(c,query())),/FORBIDDEN/);
});
test('activity read authorization is planned once per statement rather than once per historical row',async()=>{
 for(const table of ['activity_operations','activity_sessions','activity_visits']){
  const result=await db.run(root,c=>c.query(`EXPLAIN (FORMAT JSON,COSTS OFF) SELECT count(*) FROM juyu.${table}`),true);
  assert.match(JSON.stringify(result.rows),/InitPlan/,table+' must not recheck the same session for every row');
 }
});
test('session confirmation is deduplicated and cannot cross employee identities',async()=>{
 const session='a'.repeat(64);for(let i=0;i<2;i++)await recordSession(issuer,{key:session,memberId:staff.id,createdAt:new Date().toISOString(),result:'success',ip:null,client:'Test browser'});
 const p=await db.run(root,c=>readActivity(c,query('view=logins&employee=staff')),true);assert.equal(p.total,1);assert.equal(p.updates.length,0);await assert.rejects(db.run(staff,c=>recordSession(c,{key:'9'.repeat(64),memberId:staff.id,createdAt:new Date().toISOString(),result:'success',ip:null,client:null})),{code:'42501'});
 await assert.rejects(recordSession(issuer,{key:session,memberId:admin.id,createdAt:new Date().toISOString(),result:'success',ip:null,client:'Other browser'}),/CONFLICT/);
});
test('visits deduplicate sequence, bind session and identity, reject untracked pages and forged fields',async()=>{
 const session='b'.repeat(64),id=randomUUID();const input={id,sequence:0,path:'/admin?token=secret',total:0,active:true,end:false,documentId:null,revision:null,session};
 const first=await db.run(admin,c=>captureVisit(c,input,session));await db.run(admin,c=>captureVisit(c,input,session));assert.equal(first.id,id);
 for(const x of [{...input,employeeId:'root'},{...input,path:'/sign-in'},{...input,session:'c'.repeat(64)}])await assert.rejects(db.run(admin,c=>captureVisit(c,x,session)),/INVALID_INPUT|CONFLICT/);
 await assert.rejects(db.run(staff,c=>captureVisit(c,input,session)),/CONFLICT/);
 const p=await db.run(root,c=>readActivity(c,query('view=visits&employee=admin')),true);assert.equal(p.total,1);assert.equal(p.items[0].target.path,'/admin');assert.ok(JSON.stringify(p).includes('有效浏览时长（估算）'));assert.ok(!JSON.stringify(p).includes('token=secret'));
});
test('checkpoint replay, two tabs and unfinished visits never yield duplicate wall time',async()=>{
 const key='d'.repeat(64),ids=[randomUUID(),randomUUID()];
 for(const id of ids)await db.run(staff,c=>captureVisit(c,{id,sequence:0,path:'/help-centre',total:0,active:true,end:false,documentId:null,revision:null,session:key},key));
 await fixture.pool.query("UPDATE juyu.activity_visits SET last_at=clock_timestamp()-interval '10 seconds' WHERE id=ANY($1::uuid[])",[ids]);await fixture.pool.query("UPDATE juyu.activity_presence SET credited_at=clock_timestamp()-interval '10 seconds' WHERE member_id='staff'");
 for(const id of ids)await db.run(staff,c=>captureVisit(c,{id,sequence:1,path:'/help-centre',total:10000,active:true,end:false,documentId:null,revision:null,session:key},key));
 const sum=(await fixture.pool.query('SELECT sum(effective_ms)::int AS n FROM juyu.activity_visits WHERE id=ANY($1::uuid[])',[ids])).rows[0].n;assert.ok(sum<=10200);assert.ok(sum>=9900);
 const id=ids[0],input={id,sequence:2,path:'/help-centre',total:10000,active:false,end:true,documentId:null,revision:null,session:key};await db.run(staff,c=>captureVisit(c,input,key));await db.run(staff,c=>captureVisit(c,input,key));assert.equal((await fixture.pool.query('SELECT effective_ms FROM juyu.activity_visits WHERE id=$1',[id])).rows[0].effective_ms,10000);
});
test('Reference and Q&A entry visits use the published title and reject forged or inaccessible targets',async()=>{
 const key='1'.repeat(64);for(const kind of ['qa','reference'] as const){const d=await repo.create({id:randomUUID(),kind,title:'可核对的'+kind,body:'Published entry',audience:'staff'},root);await new AuthorizationService(db,async()=>root).changePublication(d.id,{action:'direct_publish',expectedSequence:d.sequence});
 const x={id:randomUUID(),sequence:0,path:kind==='qa'?'/help-centre/qa':'/help-centre/reference',total:0,active:true,end:false,session:key,documentId:d.id,revision:1};await db.run(staff,c=>captureVisit(c,x,key));
 const data=await db.run(root,c=>readActivity(c,query('view=visits&q=可核对的')),true);assert.ok(data.items.some(e=>e.target.label==='可核对的'+kind));
 await assert.rejects(db.run(staff,c=>captureVisit(c,{...x,id:randomUUID(),revision:99},key)),/NOT_FOUND/);await assert.rejects(db.run(staff,c=>captureVisit(c,{...x,id:randomUUID(),path:'/admin'},key)),/INVALID_INPUT/);
 }
});
