import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityResponse,activityInput,activityCsv} from '../src/server/activity/http.ts';
import {activityEnabled} from '../src/config/activity.ts';
test('activity activation is explicit and does not treat false-like strings as enabled',()=>{
 for(const value of [undefined,'','false','0','TRUE'])assert.equal(activityEnabled({JUYU_ACTIVITY_ENABLED:value}),false);
 assert.equal(activityEnabled({JUYU_ACTIVITY_ENABLED:'true'}),true);
});
test('disabled activity refuses requests before invoking authentication or database work',async()=>{
 let called=false;const previous=process.env.JUYU_ACTIVITY_ENABLED;delete process.env.JUYU_ACTIVITY_ENABLED;
 try{const response=await activityResponse(async()=>{called=true;return {private:true};});assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'ACTIVITY_UNAVAILABLE'});assert.equal(called,false);assert.equal(response.headers.get('Cache-Control'),'private, no-store');}
 finally{if(previous===undefined)delete process.env.JUYU_ACTIVITY_ENABLED;else process.env.JUYU_ACTIVITY_ENABLED=previous;}
});
test('activity failures do not leak vendor messages and responses are private',async()=>{
 for(const [message,status] of [['UNAUTHENTICATED',401],['FORBIDDEN',403],['INVALID_INPUT',400],['CONFLICT',409],['database password=private',503]] as const){const r=await activityResponse(async()=>{throw Error(message);},true);assert.equal(r.status,status);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.ok(!(await r.text()).includes('private'));}
});
test('visit writes reject foreign origins and unexpected payload sizes',async()=>{
 const old=process.env.APP_ORIGIN;process.env.APP_ORIGIN='http://127.0.0.1:3226';
 try{assert.throws(()=>activityInput(new Request('http://127.0.0.1:3226/api/activity/visits',{method:'POST',headers:{origin:'https://evil.test','content-type':'application/json'},body:'{}'})),/FORBIDDEN/);
 await assert.rejects(activityInput(new Request('http://127.0.0.1:3226/api/activity/visits',{method:'POST',headers:{origin:process.env.APP_ORIGIN,'content-type':'application/json'},body:JSON.stringify({value:'x'.repeat(24001)})})),/INVALID_INPUT/);
 }finally{if(old===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=old;}
});
test('CSV serializes changes and protects actor/object formulas',()=>{const csv=activityCsv([{id:'test',actor:{id:'s',name:'=1+1',email:null},action:'document.save',actionLabel:'修改',category:'documents',categoryLabel:'资料',target:{id:'d',label:'@formula',path:null},createdAt:'2026-12-07T00:00:00Z',ip:null,userAgent:null,hasSnapshot:true,changes:[{field:'正文',before:'a',after:'b'}],detail:{}}]);assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes("'=1+1"));assert.ok(csv.includes("'@formula"));assert.ok(csv.includes('正文'));});
