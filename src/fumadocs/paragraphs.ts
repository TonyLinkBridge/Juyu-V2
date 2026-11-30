import type {EditorBlock,EditorInline} from '../editor/document';
import {inlineEmbed} from '../editor/inline-embed.ts';

/** A stored blank paragraph is an authored line, including inside nested content. */
export function isBlankParagraph(block:EditorBlock):boolean{
 return block.type==='paragraph'
  &&block.content.every(item=>item.type==='text'&&!item.text.trim()&&!/[\r\n]/.test(item.text));
}

/** Used only to distinguish readable content from empty callout/accordion placeholders. */
export function isEmptyPublishedParagraph(block:EditorBlock):boolean{
 return block.type==='paragraph'&&block.children.length===0
  &&block.content.every(item=>item.type==='text'&&!item.text.trim());
}

/** A block needs a final line box only when its last visible text ends in a break. */
export function hasTrailingLineBreak(content:EditorInline[]):boolean{
 for(let index=content.length-1;index>=0;index--){
  const inline=content[index];
  if(inline.type==='link'&&inlineEmbed(inline.href))return false;
  const value=inline.type==='text'?inline.text:inline.content.map(item=>item.text).join('');
  if(value.length)return /[\r\n]$/.test(value);
 }
 return false;
}

/** Display copies only: CRLF is one authored break, even across style/link runs. */
export const displayLineEndings=(text:string)=>text.replace(/\r\n?/g,'\n');
export function displayInlineLines(content:EditorInline[]):EditorInline[]{
 let afterCR=false;
 const text=(value:string)=>{
  if(!value)return value;
  const result=displayLineEndings(afterCR&&value.startsWith('\n')?value.slice(1):value);
  afterCR=value.endsWith('\r');return result;
 };
 return content.map(inline=>{
  if(inline.type==='text')return {...inline,text:text(inline.text)};
  if(inlineEmbed(inline.href)){afterCR=false;return inline;}
  return {...inline,content:inline.content.map(item=>({...item,text:text(item.text)}))};
 });
}
