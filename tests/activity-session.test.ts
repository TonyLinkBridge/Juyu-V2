import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionKey,sessionReceipt,readSessionReceipt,verifiedSession} from '../src/server/activity/session-evidence.ts';
test('session receipts reject tampering and wrong secrets without granting authentication',()=>{
 const secret='test-only-secret',value=sessionReceipt({id:'session-test',user:'employee-test'},secret);
 assert.deepEqual(readSessionReceipt(value,secret),{id:'session-test',user:'employee-test'});
 for(const bad of [value+'x','garbage','a.b','',value.replace('test','other')+'x'])assert.equal(readSessionReceipt(bad,secret),null);
 assert.equal(readSessionReceipt(value,'different-secret'),null);assert.equal(sessionKey('session-test').length,64);
});
test('provider session evidence must match both server-verified identifiers and an active session',()=>{
 const identity={userId:'staff',sessionId:'sess'},remote={id:'sess',userId:'staff',status:'active',createdAt:Date.now(),latestActivity:{ipAddress:'127.0.0.1',browserName:'Chrome',browserVersion:'130',deviceType:'Macintosh'}};
 assert.equal(verifiedSession(identity,remote).ip,'127.0.0.1');
 for(const bad of [{...remote,userId:'other'},{...remote,id:'other'},{...remote,status:'ended'},{...remote,createdAt:Infinity}])assert.throws(()=>verifiedSession(identity,bad),/UNAUTHENTICATED/);
 assert.equal(verifiedSession(identity,{...remote,latestActivity:{ipAddress:'forged forwarded header'}}).ip,null);
});
