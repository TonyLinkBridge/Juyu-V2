import {test,expect} from '@playwright/test';
import {activityPreview} from '../helpers/activity-preview';
let fixture:Awaited<ReturnType<typeof activityPreview>>;
test.beforeAll(async()=>{fixture=await activityPreview();});
test.afterAll(async()=>{await fixture?.close();});
const open=async(page:import('@playwright/test').Page,who='super')=>{await page.goto(fixture.origin+'/__fixture/as/'+who);await expect(page.getByRole('heading',{name:'操作记录',exact:true})).toBeVisible();await expect(page.locator('ol[aria-label="操作记录列表"] > li')).toHaveCount(8);};
test('original source interactions: details, copy, filters, load more, CSV, themes and live content-only timeline',async({page},info)=>{
 await open(page);const rows=page.locator('ol[aria-label="操作记录列表"] > li');await expect(page.getByRole('button',{name:/^文档/})).toHaveCSS('border-radius','9999px');
 await rows.first().getByRole('button').first().click();await expect(page.getByRole('region').filter({hasText:'记录编号'}).first()).toBeVisible();await page.getByRole('button',{name:'复制记录编号',exact:true}).click();
 await page.getByRole('button',{name:/还有 \d+ 条/}).click();await expect(rows).toHaveCount(12);
 await page.getByPlaceholder('搜索人员、资料、页面或 IP').fill('不存在的测试资料');await expect(page.getByText('没有匹配的操作记录',{exact:true})).toBeVisible();await page.getByRole('button',{name:'清除筛选',exact:true}).click();await expect(rows).toHaveCount(8);
 await page.getByRole('combobox',{name:'员工',exact:true}).click();await page.getByRole('option',{name:'Staff',exact:true}).click();await expect(page.getByText('所选时间内还没有操作记录',{exact:true})).toBeVisible();await page.getByRole('combobox',{name:'员工',exact:true}).click();await page.getByRole('option',{name:'全部员工',exact:true}).click();await expect(rows).toHaveCount(8);
 await page.getByLabel('开始日期',{exact:true}).fill('2000-01-01');await page.getByLabel('结束日期',{exact:true}).fill('2000-01-02');await expect(page.getByRole('button',{name:'7 天',exact:true})).toHaveAttribute('aria-pressed','false');await expect(page.getByText('所选时间内还没有操作记录',{exact:true})).toBeVisible();await page.getByRole('button',{name:'清除日期与员工',exact:true}).click();await expect(rows).toHaveCount(8);
 await page.screenshot({path:`output/verification/activity-${info.project.name}-light.png`,fullPage:true,animations:'disabled'});const bg=await page.locator('section[aria-busy]').evaluate(el=>getComputedStyle(el).backgroundColor);
 await page.getByRole('button',{name:'切换深浅色'}).click();await expect.poll(()=>page.locator('section[aria-busy]').evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(bg);await expect.poll(()=>page.getByRole('button',{name:'操作记录',exact:true}).evaluate(el=>getComputedStyle(el).color)).toMatch(/0\.9[0-9]|96%|rgb\(24[0-9]/);await page.screenshot({path:`output/verification/activity-${info.project.name}-dark.png`,fullPage:true,animations:'disabled'});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出 CSV',exact:true}).click();const file=await download;expect(file.suggestedFilename()).toContain('juyu-activity');
 await page.getByRole('switch',{name:'自动刷新',exact:true}).click();await expect(page.getByRole('switch',{name:'自动刷新',exact:true})).toBeChecked();await page.request.post(fixture.origin+'/api/__fixture/create',{headers:{Origin:fixture.origin}});await expect(rows.first()).toContainText('新增测试动态',{timeout:10000});
 await page.getByRole('button',{name:'登录日志',exact:true}).click();await expect(page.locator('article').filter({hasText:'内容动态'})).not.toContainText('登录成功');
 await page.getByRole('button',{name:'浏览记录',exact:true}).click();await expect(page.getByText(/有效浏览时长（估算）：/)).toBeVisible();
});
test('HTTP and RLS reject unauthenticated, ordinary Admin and staff reads and exports',async({browser})=>{
 const context=await browser.newContext(),page=await context.newPage();
 for(const path of ['/api/admin/audit','/api/admin/audit/export'])expect((await context.request.get(fixture.origin+path)).status()).toBe(401);
 for(const who of ['admin','staff']){await page.goto(fixture.origin+'/__fixture/as/'+who);for(const path of ['/api/admin/audit','/api/admin/audit/export']){const response=await context.request.get(fixture.origin+path);expect(response.status()).toBe(403);expect(await response.text()).not.toContain('测试 ·');}}
 await context.close();
});
test('real browser navigation, back-forward, refresh and two tabs retain unique visits and bounded time',async({page,context},info)=>{
 test.skip(info.project.name==='mobile','Desktop exercises browser tab focus; mobile UI is covered separately.');
 const count=async()=>Number((await fixture.h.fixture.pool.query("SELECT count(*) n FROM juyu.activity_visits WHERE member_id='staff'")).rows[0].n);const before=await count();
 await page.goto(fixture.origin+'/__fixture/as/staff');await page.bringToFront();await page.mouse.click(600,240);await expect.poll(count).toBe(before+1);
 const initial=Number((await fixture.h.fixture.pool.query("SELECT count(*) n FROM juyu.activity_visits WHERE member_id='staff'")).rows[0].n);
 await page.getByRole('link',{name:'测试首页',exact:true}).click();await expect.poll(count).toBe(initial+1);await page.getByRole('link',{name:'测试文章',exact:true}).click();await expect.poll(count).toBe(initial+2);await page.goBack();await expect.poll(count).toBe(initial+3);await page.goForward();await expect.poll(count).toBe(initial+4);await page.reload();
 await expect.poll(async()=>Number((await fixture.h.fixture.pool.query("SELECT count(*) n FROM juyu.activity_visits WHERE member_id='staff'")).rows[0].n)).toBe(initial+5);
 const other=await context.newPage();await other.goto(fixture.origin+'/help-centre');await other.bringToFront();await other.mouse.click(600,240);await new Promise(r=>setTimeout(r,1800));await page.bringToFront();await page.mouse.click(600,240);await new Promise(r=>setTimeout(r,1800));await other.close();
 await context.setOffline(true);await page.mouse.move(610,240);await new Promise(r=>setTimeout(r,16000));expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('juyu-activity-pending-v1:')))).toBeTruthy();await context.setOffline(false);
 await expect.poll(async()=>Number((await fixture.h.fixture.pool.query("SELECT sum(effective_ms)::int n FROM juyu.activity_visits WHERE member_id='staff'")).rows[0].n),{timeout:10000}).toBeGreaterThan(0);
 const rows=(await fixture.h.fixture.pool.query("SELECT * FROM juyu.activity_visits WHERE member_id='staff'")).rows;expect(new Set(rows.map(r=>r.id)).size).toBe(rows.length);expect(rows.reduce((sum,r)=>sum+r.effective_ms,0)).toBeLessThan(24000);expect(rows.every(r=>!r.path.includes('?'))).toBeTruthy();
});
test('controlled visibility events, real idle wait and renderer crash keep time bounded and end unconfirmed',async({page,context},info)=>{
 test.skip(info.project.name==='mobile','Real desktop tab focus and crash are tested in the desktop project.');test.setTimeout(120000);
 let writes=0;page.on('request',r=>{if(r.url().endsWith('/api/activity/visits'))writes++;});
 const start=page.waitForResponse(r=>r.url().endsWith('/api/activity/visits')&&r.request().postDataJSON()?.sequence===0);
 await page.goto(fixture.origin+'/__fixture/as/staff');const id=(await(await start).json()).id as string;
 const row=async()=>(await fixture.h.fixture.pool.query('SELECT * FROM juyu.activity_visits WHERE id=$1',[id])).rows[0];
 await page.bringToFront();await page.mouse.click(600,240);await new Promise(r=>setTimeout(r,1800));
 // Headless Chromium exposes all tabs as visible; exercise the browser listeners with an explicit hidden signal.
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});document.dispatchEvent(new Event('visibilitychange'));});
 await new Promise(r=>setTimeout(r,500));const hidden=(await row()).effective_ms;await new Promise(r=>setTimeout(r,2000));expect((await row()).effective_ms).toBe(hidden);
 await page.evaluate(()=>{Reflect.deleteProperty(document,'visibilityState');Reflect.deleteProperty(document,'hasFocus');window.dispatchEvent(new Event('focus'));});await page.mouse.click(600,240);await new Promise(r=>setTimeout(r,65000));await expect.poll(async()=>(await row()).client_total,{timeout:16000}).toBeGreaterThan(60000);const idle=(await row()).effective_ms;expect(idle).toBeGreaterThan(50000);expect(idle).toBeLessThan(66000);
 const savedWrites=writes;await new Promise(r=>setTimeout(r,16000));expect((await row()).effective_ms).toBe(idle);expect(writes).toBe(savedWrites);
 const crash=await context.newCDPSession(page),crashed=page.waitForEvent('crash');void crash.send('Page.crash').catch(()=>{});await crashed;expect((await row()).ended_at).toBeNull();
});
test('real Q&A and Reference components report page plus entry and share one time budget',async({page},info)=>{
 test.skip(info.project.name==='mobile','Entry accounting uses the desktop viewport; shared controls are covered on mobile.');
 await page.goto(fixture.origin+'/__fixture/as/staff');await page.getByRole('link',{name:'测试问答',exact:true}).click();
 const opened=page.waitForResponse(r=>r.url().endsWith('/api/activity/visits')&&r.request().postDataJSON()?.documentId===fixture.docs[3]&&r.request().postDataJSON()?.sequence===0);
 await page.getByRole('button',{name:'测试 · Q&A 转入问题',exact:true}).click();await opened;await new Promise(r=>setTimeout(r,2200));
 await page.getByRole('button',{name:'测试 · Q&A 转入问题',exact:true}).click();
 const qa=async()=>(await fixture.h.fixture.pool.query("SELECT * FROM juyu.activity_visits WHERE member_id='staff' AND path='/help-centre/qa' ORDER BY started_at")).rows;
 await expect.poll(async()=>(await qa()).filter(r=>r.document_id===fixture.docs[3]&&r.ended_at).length).toBe(1);
 const rows=await qa();expect(rows.filter(r=>!r.document_id)).toHaveLength(1);expect(rows.find(r=>r.document_id===fixture.docs[3])?.label).toBe('测试 · Q&A 转入问题');expect(rows.reduce((sum,r)=>sum+r.effective_ms,0)).toBeLessThan(5000);
 const refOpen=page.waitForResponse(r=>r.url().endsWith('/api/activity/visits')&&r.request().postDataJSON()?.documentId===fixture.docs[2]&&r.request().postDataJSON()?.sequence===0);
 await page.getByRole('link',{name:'测试速查',exact:true}).click();await page.locator('#reference-detail').scrollIntoViewIfNeeded();await refOpen;
 const ref=(await fixture.h.fixture.pool.query("SELECT * FROM juyu.activity_visits WHERE member_id='staff' AND path='/help-centre/reference'")).rows;expect(ref.filter(r=>r.document_id===fixture.docs[2])).toHaveLength(1);expect(ref.filter(r=>!r.document_id)).toHaveLength(1);expect(ref.find(r=>r.document_id===fixture.docs[2])?.label).toBe('测试 · Reference 速查');
});
