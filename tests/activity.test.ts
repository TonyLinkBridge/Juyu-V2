import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityQuery,trackedPage,csvCell} from '../src/activity/model.ts';
import {ActiveClock} from '../src/activity/clock.ts';
test('activity reads reject unknown and duplicate filters and validate calendar days',()=>{
 assert.equal(activityQuery(new URLSearchParams('view=logins&employee=alice&from=2026-12-01&to=2026-12-07')).view,'logins');
 for(const value of ['employee=a&employee=b','role=super_admin','from=2026-02-30&to=2026-03-01','from=2026-13-01','from=2026-12-07&to=2026-12-01','limit=101','view=passwords'])assert.throws(()=>activityQuery(new URLSearchParams(value)),/INVALID_INPUT/);
});
test('tracking uses explicit pages and removes all query strings and fragments',()=>{
 assert.deepEqual(trackedPage('/help-centre/articles/中文?q=secret#token'),{path:'/help-centre/articles/%E4%B8%AD%E6%96%87',label:'知识文章'});
 assert.equal(trackedPage('/admin/editor?id=secret')?.path,'/admin/editor');assert.ok(trackedPage('/help-centre/articles/'+encodeURIComponent('测'.repeat(240))));
 for(const path of ['/sign-in','/api/admin/members','https://evil.test/admin','//evil.test/admin','/admin/unknown','/help-centre/articles/%2f..'])assert.equal(trackedPage(path),null);
});
test('CSV prevents spreadsheet formula execution and preserves commas and newlines',()=>{assert.equal(csvCell(' =SUM(A1)'), '"\' =SUM(A1)"');assert.equal(csvCell('a,"b"\nc'),'"a,""b""\nc"');});
test('effective time stops for hidden, unfocused, idle and denied lease; timer suspension is bounded',()=>{
 const c=new ActiveClock(30000);c.state(0,{visible:true,focused:true,lease:true});c.activity(0);for(let t=1000;t<=10000;t+=1000)c.tick(t);assert.equal(c.total,10000);
 c.state(10000,{visible:false});c.tick(20000);assert.equal(c.total,10000);
 c.state(20000,{visible:true});for(let t=21000;t<=40000;t+=1000)c.tick(t);assert.equal(c.total,20000);
 c.activity(40000);c.state(40000,{focused:false});c.tick(45000);assert.equal(c.total,20000);
 c.state(45000,{focused:true,lease:false});c.tick(50000);assert.equal(c.total,20000);
 c.state(50000,{lease:true});c.activity(50000);c.tick(3600000);assert.equal(c.total,20000);
});
