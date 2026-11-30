import {createExtension,defaultBlockSpecs} from '@blocknote/core';
import {Plugin,PluginKey} from '@tiptap/pm/state';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import {hasTrailingLineBreak,isBlankParagraph} from '../fumadocs/paragraphs';
import type {EditorBlock} from './document';

// Presentation-only decorations follow document changes without changing saved
// block props or content. A soft break in real text is never an empty paragraph.
const paragraphLines=createExtension({key:'juyu-paragraph-lines',prosemirrorPlugins:[new Plugin({
 key:new PluginKey('juyuParagraphLines'),
 props:{decorations(state){
  const decorations:Decoration[]=[];
  state.doc.descendants((node,position)=>{
   if(node.type.name!=='paragraph')return;
   let blank=true;
   node.forEach(child=>{if(!child.isText||child.text?.trim()||child.marks.some(mark=>mark.type.name==='link'))blank=false;});
   if(blank)decorations.push(Decoration.node(position,position+node.nodeSize,{'data-reader-empty-paragraph':''}));
  });
  return DecorationSet.create(state.doc,decorations);
 }},
})]});
const nativeParagraph=defaultBlockSpecs.paragraph;
export const paragraphLineSpec={...nativeParagraph,extensions:[...(nativeParagraph.extensions??[]),paragraphLines]};

// Full HTML export does not execute ProseMirror decorations. Apply the same
// presentation marker to the detached export, never to stored article data.
export function exportedParagraphLines(html:string,blocks:EditorBlock[]):string{
 const byId=new Map<string,EditorBlock>();
 const visit=(nodes:EditorBlock[])=>{for(const block of nodes){byId.set(block.id,block);visit(block.children);}};
 visit(blocks);
 const root=document.createElement('div');root.innerHTML=html;
 for(const container of root.querySelectorAll<HTMLElement>('.bn-block-content')){
  const id=container.closest('[data-id]')?.getAttribute('data-id');
  const block=id?byId.get(id):undefined;
  if(!block)continue;
  if(isBlankParagraph(block))container.setAttribute('data-reader-empty-paragraph','');
  if(block.type==='codeBlock'||!('content' in block)||!Array.isArray(block.content)||!hasTrailingLineBreak(block.content))continue;
  const inline=container.querySelector('.bn-inline-content');
  if(inline&&!inline.querySelector('[data-reader-trailing-break]')){
   const line=document.createElement('br');line.setAttribute('data-reader-trailing-break','');inline.append(line);
  }
 }
 return root.innerHTML;
}
