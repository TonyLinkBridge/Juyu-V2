import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {editorBrowserBundle} from './editor-browser';
const require=createRequire(import.meta.url);
/** Exercise actual authoring/reading components; only HTTP and framework hosting are isolated. */
export async function whitespaceBrowserBundle(){
 const original=await editorBrowserBundle(),dir=resolve('output/verification/whitespace-fixture'),source=resolve('output/verification/editor-fixture');await mkdir(dir,{recursive:true});
 for(const file of ['components/fumadocs/FumadocsBlockNoteReaderClient.tsx','components/fumadocs/FumadocsBlockNoteStatic.tsx','components/fumadocs/FumadocsBlockNoteTocBridge.tsx','editor/print.ts']){
  const target=resolve(source,file.replace(/\.tsx?$/,'.js'));await mkdir(dirname(target),{recursive:true});await writeFile(target,ts.transpileModule((await readFile(`src/${file}`,'utf8')).replace(/^import ['"].*\.css['"];?$/gm,''),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,rewriteRelativeImportExtensions:true}}).outputText);
 }
 await writeFile(resolve(dir,'entry.js'),`import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider} from 'next-themes';import ArticleEditor from '../editor-fixture/components/editor/ArticleEditor';import {FumadocsBlockNoteReaderClient} from '../editor-fixture/components/fumadocs/FumadocsBlockNoteReaderClient';import {FumadocsBlockNoteStatic} from '../editor-fixture/components/fumadocs/FumadocsBlockNoteStatic';const p=JSON.parse(document.getElementById('data').textContent);const content=p.mode==='editor'?React.createElement(ArticleEditor,{initial:p.initial,recoveryOwner:'local-whitespace-fixture'}):p.mode==='published'?React.createElement(FumadocsBlockNoteReaderClient,{blocks:p.blocks,published:true,locale:'zh-CN',onReady:()=>document.body.dataset.ready='true'}):React.createElement(FumadocsBlockNoteStatic,{blocks:p.blocks,locale:'zh-CN'});createRoot(document.getElementById('editor')).render(React.createElement(ThemeProvider,{attribute:'class',defaultTheme:p.theme,enableSystem:false},content));`);
 await writeFile(resolve(dir,'ignore-css.cjs'),`module.exports=function(){return 'export default {}';};`);
 const {webpack}=require('next/dist/compiled/webpack/webpack');
 await new Promise<void>((done,reject)=>{const compiler=webpack({mode:'development',devtool:false,entry:resolve(dir,'entry.js'),output:{path:dir,filename:'bundle.js',publicPath:'/__whitespace_assets/'},resolve:{modules:['node_modules',resolve('node_modules')]},module:{rules:[{test:/\.css$/,use:resolve(dir,'ignore-css.cjs')},{test:/\.m?js$/,resolve:{fullySpecified:false}}]}});compiler.run((error:Error|null,stats:{hasErrors():boolean;toString(options?:unknown):string})=>compiler.close(()=>error||stats.hasErrors()?reject(error??new Error(stats.toString({all:false,errors:true}))):done()));});
 return {script:await readFile(resolve(dir,'bundle.js'),'utf8'),css:original.css};
}
