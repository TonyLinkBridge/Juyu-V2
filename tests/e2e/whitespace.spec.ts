import {readFile,mkdir} from 'node:fs/promises';
import {test,expect,type Page} from '@playwright/test';
import {whitespaceBrowserBundle} from '../helpers/whitespace-browser';
import {editorFixture} from '../helpers/editor-browser';
import {encodeEditorBody,type EditorBlock} from '../../src/editor/document';
import {decodeTabBody,encodeTabBody} from '../../src/media/tab-body';
let bundle:Awaited<ReturnType<typeof whitespaceBrowserBundle>>;
test.beforeAll(async()=>{test.setTimeout(60000);bundle=await whitespaceBrowserBundle();});
const props={textColor:'default',backgroundColor:'default',textAlignment:'left' as const};
const text=(value:string)=>[{type:'text' as const,text:value,styles:{}}];
const paragraph=(id:string,value:string)=>({id,type:'paragraph' as const,props,content:text(value),children:[] as EditorBlock[]});
const kinds=['paragraph','quote','bulletListItem','numberedListItem','checkListItem','toggleListItem','table'] as const;
const originalHref='/help-centre/articles/original-article?lang=zh#section';
const samples:EditorBlock[]=[];
for(const kind of kinds)for(const [variant,suffix] of [['base',''],['one','\n'],['two','\n\n'],['middle','\n\nsecond'],['single',' X Y'],['double',' X  Y']] as const){
 const id=`${kind}-${variant}`,content=text(id+suffix);
 samples.push(kind==='table'?{id,type:'table',props:{textColor:'default'},content:{type:'tableContent',columnWidths:[240],headerRows:0,rows:[{cells:[{type:'tableCell',props,content}]}]},children:[]}:{id,type:kind,props:{...props,...(kind==='checkListItem'?{checked:false}:{})},content,children:[]} as EditorBlock);
}
samples.push(paragraph('blank-before','blank-before'),{...paragraph('explicit-blank',''),content:[]},paragraph('blank-after','blank-after'));
samples.push({...paragraph('styled-middle',''),content:[{type:'text',text:'styled-middle\n',styles:{bold:true}},{type:'text',text:'second',styles:{}}]});
samples.push({...paragraph('link-one',''),content:[{type:'link',href:originalHref,content:text('link-one\n')}]});
samples.push({...paragraph('escaped',''),content:text('escaped <script>not executable</script>  & safe')});
samples.push({id:'fold-control',type:'toggleListItem',props,content:text('fold-control'),children:[paragraph('fold-child','fold-child')]});
for(const kind of ['tabs','steps','columns','accordion'] as const){
 const body=encodeTabBody([paragraph(`${kind}-base`,`${kind}-base`),paragraph(`${kind}-one`,`${kind}-one\n`),paragraph(`${kind}-two`,`${kind}-two\n\n`),paragraph(`${kind}-middle`,`${kind}-middle\n\nsecond`),{...paragraph(`${kind}-blank`,''),content:[]},paragraph(`${kind}-after`,`${kind}-after`)]);
 const item={id:`${kind}-item`,title:`Test ${kind}`,body};
 const media={id:`media-${kind}`,type:kind,...(kind==='tabs'?{tabs:[item]}:kind==='steps'?{steps:[item]}:kind==='columns'?{columns:[item,{id:'other-column',title:'Other',body:'Other'}]}:{items:[item]})};
 samples.push({id:media.id,type:'juyu',props:{payload:JSON.stringify(media)},children:[]});
}
// Legacy containers, custom links and platform line endings exercise separate renderer paths.
for(const kind of ['paragraph','quote','bulletListItem','numberedListItem','checkListItem','toggleListItem'] as const)for(const variant of ['single','double'] as const){
 const id=`linked-${kind}-${variant}`;samples.push({id,type:kind,props:{...props,...(kind==='checkListItem'?{checked:false}:{})},content:[{type:'link',href:originalHref,content:text(`${id} X${variant==='single'?' ':'  '}Y`)}],children:[]} as EditorBlock);
}
for(const kind of ['tabs','steps','columns','accordion'] as const){
 const rich=encodeTabBody([paragraph(`${kind}-crlf-base`,`${kind}-crlf-base`),paragraph(`${kind}-crlf-one`,`${kind}-crlf-one\r\n`),{...paragraph(`${kind}-crlf-split`,''),content:[{type:'text',text:`${kind}-crlf-split\r`,styles:{bold:true}},{type:'text',text:'\n',styles:{}}]},{...paragraph(`${kind}-linked-single`,''),content:[{type:'link',href:originalHref,content:text(`${kind}-linked-single X Y`)}]},{...paragraph(`${kind}-linked-double`,''),content:[{type:'link',href:originalHref,content:text(`${kind}-linked-double X  Y`)}]}]);
 for(const [variant,body] of [['legacy',`${kind}-legacy X  Y\n\nsecond\n`],['crlf',rich]] as const){
  const item={id:`${kind}-${variant}-item`,title:`${kind} ${variant}`,body};const media={id:`media-${kind}-${variant}`,type:kind,...(kind==='tabs'?{tabs:[item]}:kind==='steps'?{steps:[item]}:kind==='columns'?{columns:[item,{id:'other',title:'Other',body:'Other'}]}:{items:[item]})};samples.push({id:media.id,type:'juyu',props:{payload:JSON.stringify(media)},children:[]});
 }
}
for(const prefix of ['', 'tabs-', 'steps-', 'columns-', 'accordion-'])for(const variant of ['lf','split']){
 const id=`${prefix}table-platform-${variant}`,content=variant==='lf'?text(`${id}\n`):[{type:'text' as const,text:`${id}\r`,styles:{bold:true}},{type:'text' as const,text:'\n',styles:{}}];
 const table:EditorBlock={id,type:'table',props:{textColor:'default'},content:{type:'tableContent',columnWidths:[240],headerRows:0,rows:[{cells:[{type:'tableCell',props,content}]}]},children:[]};
 if(!prefix)samples.push(table);else{const kind=prefix.slice(0,-1),container=samples.find(item=>item.id===`media-${kind}-crlf`)!;if(container.type!=='juyu')throw Error('container');const media=JSON.parse(container.props.payload),items=media.tabs||media.steps||media.columns||media.items;items[0].body=encodeTabBody([...(decodeTabBody(items[0].body)??[]),table]);container.props.payload=JSON.stringify(media);}
}
for(const value of ['lf','crlf','cr','split'])samples.push({...paragraph(`platform-${value}`,''),content:value==='split'?[{type:'text',text:'platform-split\r',styles:{bold:true}},{type:'text',text:'\n',styles:{}}]:text(`platform-${value}`+(value==='lf'?'\n':value==='crlf'?'\r\n':'\r'))});
for(const view of ['grid','cards'] as const){const media={id:`advanced-${view}`,type:'table',view,headers:['Label','Value'],rows:[['base',`advanced-${view}-base`],['one',`advanced-${view}-one\n`],['four',`advanced-${view}-four X  Y\n\nsecond\n`]]};samples.push({id:media.id,type:'juyu',props:{payload:JSON.stringify(media)},children:[]});}
async function mount(page:Page,mode:'editor'|'published'|'static',theme:string,kind='article'){
 let writes=0;const failures:string[]=[];page.on('pageerror',e=>failures.push(e.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.startsWith('/__whitespace_assets/')){const name=url.pathname.split('/').pop()!;if(!/^[a-zA-Z0-9_.-]+\.js$/.test(name))return route.abort();return route.fulfill({contentType:'application/javascript',body:await readFile('output/verification/whitespace-fixture/'+name,'utf8')});}
  if(url.pathname==='/__whitespace_fixture'){
   const data={mode,theme,blocks:samples,initial:{...editorFixture,kind,body:encodeEditorBody(samples)}};
   const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${bundle.css}</style></head><body><script type="application/json" id="data">${JSON.stringify(data).replace(/</g,'\\u003c')}</script><div id="editor"></div><script>${bundle.script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
   return route.fulfill({contentType:'text/html',body:html});
  }
  if(!['GET','HEAD'].includes(route.request().method()))writes++;return route.fulfill({status:404,body:''});
 });
 await page.goto('/__whitespace_fixture');
 if(mode==='editor')await expect(page.locator('.editor-canvas .bn-editor')).toBeVisible();
 if(mode==='published')await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 if(mode==='static')await expect(page.locator('.fumadocs-blocknote-server')).toBeVisible();
 return ()=>{expect(writes).toBe(0);expect(failures).toEqual([]);};
}
async function metrics(page:Page,mode:'edit'|'preview'|'published'|'static',marker:string){
 return page.evaluate(({mode,marker})=>{
  const scope=document.querySelector(mode==='edit'?'.editor-canvas':mode==='preview'?'.editor-preview .native-document':mode==='published'?'[data-fumadocs-blocknote-reader]':'.fumadocs-blocknote-server');
  if(!scope)throw new Error('MISSING_RENDERER');
  let element:Element|null=null;
  if(mode==='edit'||mode==='published'){
   const block=scope.querySelector(`[data-id="${marker}"] .bn-block-content`);element=block?.querySelector('td')||block?.querySelector('.bn-inline-content')||block||null;
  }
  if(!element){
   const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){if((node.textContent||'').startsWith(marker)&&/^(?:\s|$)/.test((node.textContent||'').slice(marker.length))){const candidate=node.parentElement?.closest('.native-check')||node.parentElement?.closest('td,dd,p,li,summary,blockquote')||null;if(candidate?.getClientRects().length){element=candidate;break;}}}
  }
  if(!element)throw new Error('MISSING_TEXT:'+marker);
  const style=getComputedStyle(element);let spaceWidth:number|null=null;
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){const match=/X( +)Y/.exec(node.textContent||'');if(match){const range=document.createRange();range.setStart(node,match.index+1);range.setEnd(node,match.index+1+match[1].length);spaceWidth=range.getBoundingClientRect().width;break;}}
  return {height:element.getBoundingClientRect().height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-parseFloat(style.borderTopWidth)-parseFloat(style.borderBottomWidth),lineHeight:parseFloat(style.lineHeight),spaceWidth,text:element.textContent};
 },{mode,marker});
}
async function checkLines(page:Page,mode:'edit'|'preview'|'published'|'static',kind:string){
 const base=await metrics(page,mode,`${kind}-base`);
 for(const [variant,lines] of [['one',1],['two',2],['middle',2]] as const){const item=await metrics(page,mode,`${kind}-${variant}`);expect(item.height-base.height,`${mode} ${kind} ${variant} authored line count`).toBeCloseTo(base.lineHeight*lines,0);}
}
for(const theme of ['light','dark']){
 for(const kind of ['article','ops','reference','qa'])test(`draft ${kind} preserves lines and spaces in ${theme}`,async({page},info)=>{
  const clean=await mount(page,'editor',theme,kind);
  for(const block of kinds)await checkLines(page,'edit',block);
  await page.getByRole('button',{name:'预览草稿',exact:true}).click();
  for(const block of kinds){await checkLines(page,'preview',block);const a=await metrics(page,'preview',`${block}-single`),b=await metrics(page,'preview',`${block}-double`);expect(b.spaceWidth!,'two literal spaces stay wider than one').toBeGreaterThan(a.spaceWidth!*1.8);}
  const summary=page.locator('.editor-preview summary').filter({hasText:'fold-control'});await summary.click();await expect(page.locator('.editor-preview').getByText('fold-child',{exact:true})).toBeVisible();await summary.click();await expect(page.locator('.editor-preview').getByText('fold-child',{exact:true})).toBeHidden();
  await expect(page.locator('.editor-preview a').filter({hasText:'link-one'})).toHaveAttribute('href',originalHref);
  expect((await metrics(page,'preview','styled-middle')).height).toBeCloseTo(56,0);expect((await metrics(page,'preview','link-one')).height).toBeCloseTo(56,0);
  for(const trigger of await page.locator('.editor-preview [data-fumadocs-accordion] button[aria-expanded]').all())await trigger.click();
  const blanks=page.locator('.editor-preview [data-reader-empty-paragraph]');expect(await blanks.count()).toBeGreaterThanOrEqual(5);for(const blank of await blanks.all())expect((await blank.boundingBox())?.height).toBe(28);
  await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toBeDisabled();clean();
  await mkdir('output/verification',{recursive:true});await page.screenshot({path:`output/verification/whitespace-${kind}-${theme}-${info.project.name}.png`,fullPage:false});
 });
 test(`published tables and rich nested content preserve whitespace in ${theme}`,async({page})=>{
  const clean=await mount(page,'published',theme);
  for(const kind of ['paragraph','quote','table','tabs','steps','columns'])await checkLines(page,'published',kind);
  for(const trigger of await page.locator('[data-fumadocs-accordion] button[aria-expanded]').all())await trigger.click();
  await checkLines(page,'published','accordion');
  const a=await metrics(page,'published','table-single'),b=await metrics(page,'published','table-double');expect(b.spaceWidth!).toBeGreaterThan(a.spaceWidth!*1.8);
  for(const blank of await page.locator('[data-reader-empty-paragraph]').all())expect((await blank.boundingBox())?.height).toBe(28);
  await expect(page.locator('a').filter({hasText:'link-one'})).toHaveAttribute('href',originalHref);clean();
 });
 test(`initial server copy preserves the same text and line counts in ${theme}`,async({page})=>{
  const clean=await mount(page,'static',theme);
  for(const kind of ['paragraph','quote','bulletListItem','numberedListItem','table','tabs','steps','columns','accordion'])await checkLines(page,'static',kind);
  const a=await metrics(page,'static','paragraph-single'),b=await metrics(page,'static','paragraph-double');expect(b.spaceWidth!).toBeGreaterThan(a.spaceWidth!*1.8);
  await expect(page.getByText('escaped <script>not executable</script>  & safe',{exact:true})).toBeVisible();await expect(page.locator('a').filter({hasText:'link-one'})).toHaveAttribute('href',originalHref);clean();
 });
}

for(const mode of ['editor','published','static'] as const)test(`extended whitespace paths: ${mode}`,async({page})=>{
 const clean=await mount(page,mode,'light');const surface=mode==='editor'?'preview':mode;
 if(mode==='editor')await page.getByRole('button',{name:'预览草稿',exact:true}).click();
 const scope=page.locator(mode==='editor'?'.editor-preview':'body');
 for(const trigger of await scope.locator('[data-fumadocs-accordion] button[aria-expanded]').all())await trigger.click();
 for(const kind of ['paragraph','quote','bulletListItem','numberedListItem','checkListItem','toggleListItem']){
  const a=await metrics(page,surface,`linked-${kind}-single`),b=await metrics(page,surface,`linked-${kind}-double`);expect(b.spaceWidth!,`${surface} ${kind} linked double spaces`).toBeGreaterThan(a.spaceWidth!*1.8);
 }
 for(const kind of ['tabs','steps','columns','accordion']){
  const legacy=await metrics(page,surface,`${kind}-legacy`);expect(legacy.height,`${surface} ${kind} legacy four lines`).toBeCloseTo(legacy.lineHeight*4,0);
  const base=await metrics(page,surface,`${kind}-crlf-base`);for(const variant of ['one','split']){const item=await metrics(page,surface,`${kind}-crlf-${variant}`);expect(item.height-base.height,`${surface} ${kind} CRLF ${variant}`).toBeCloseTo(base.lineHeight,0);}
  const a=await metrics(page,surface,`${kind}-linked-single`),b=await metrics(page,surface,`${kind}-linked-double`);expect(b.spaceWidth!,`${surface} ${kind} linked spaces`).toBeGreaterThan(a.spaceWidth!*1.8);
 }
 for(const prefix of ['', 'tabs-', 'steps-', 'columns-', 'accordion-'])expect((await metrics(page,surface,`${prefix}table-platform-split`)).height,`${surface} ${prefix}table cross-style CRLF`).toBeCloseTo((await metrics(page,surface,`${prefix}table-platform-lf`)).height,0);
 for(const view of ['grid','cards']){const base=await metrics(page,surface,`advanced-${view}-base`),one=await metrics(page,surface,`advanced-${view}-one`),four=await metrics(page,surface,`advanced-${view}-four`);expect(one.height-base.height,`${surface} advanced ${view} terminal break`).toBeCloseTo(base.lineHeight,0);expect(four.height-base.height,`${surface} advanced ${view} four lines`).toBeCloseTo(base.lineHeight*3,0);}
 const lf=await metrics(page,surface,'platform-lf');for(const variant of ['crlf','cr','split'])expect((await metrics(page,surface,`platform-${variant}`)).height,`${surface} platform ${variant}`).toBeCloseTo(lf.height,0);
 clean();
});
