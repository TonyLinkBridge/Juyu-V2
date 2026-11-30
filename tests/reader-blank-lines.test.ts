import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeEditorBlocks} from '../src/editor/document.ts';
import {displayInlineLines,hasTrailingLineBreak,isBlankParagraph} from '../src/fumadocs/paragraphs.ts';
import {printEditor} from '../src/editor/print.ts';
test('server reading copy and print preserve empty paragraphs as visible lines without rewriting quoted content',()=>{
 const blocks=normalizeEditorBlocks([
  {id:'quote',type:'quote',content:[{type:'text',text:'温馨提示：',styles:{bold:true,textColor:'pink'}},{type:'text',text:'保留  两个空格。',styles:{}}]},
  {id:'blank-one',type:'paragraph',content:[]},
  {id:'blank-two',type:'paragraph',content:[],children:[{id:'nested-blank',type:'paragraph',content:[]}]},
  {id:'number-four',type:'numberedListItem',props:{start:4},content:[{type:'text',text:'第四条',styles:{}}]},
 ]);
 const before=structuredClone(blocks),html=printEditor(blocks,()=>{throw Error('NO_MEDIA');});
 assert.equal((html.match(/data-reader-empty-paragraph/g)??[]).length,3);
 assert.equal((html.match(/<br>/g)??[]).length,3);
 assert.match(html,/保留  两个空格。/);assert.match(html,/<strong>温馨提示：<\/strong>/);assert.match(html,/<ol start="4">/);assert.deepEqual(blocks,before);
});

test('soft line breaks remain content while a spaces-only paragraph is an authored blank',()=>{
 const blocks=normalizeEditorBlocks([{id:'soft',type:'paragraph',content:[{type:'text',text:'\n',styles:{}}]},{id:'spaces',type:'paragraph',content:[{type:'text',text:'   ',styles:{}}]}]);
 assert.equal(isBlankParagraph(blocks[0]),false);assert.equal(isBlankParagraph(blocks[1]),true);
 const html=printEditor(blocks,()=>{throw Error('NO_MEDIA');});
 assert.equal((html.match(/data-reader-empty-paragraph/g)??[]).length,1);assert.match(html,/>\n<\/p>/);
});


test('server whitespace display preserves terminal lines and links without changing print defaults or stored content',()=>{
 const blocks=normalizeEditorBlocks([{id:'linked',type:'paragraph',content:[{type:'text',text:'先核对  资料\n',styles:{bold:true}},{type:'link',href:'/help-centre/articles/original#details',content:[{type:'text',text:'原有链接\n\n',styles:{}}]}]}]);
 const before=structuredClone(blocks);
 const screen=printEditor(blocks,()=>'',undefined,true);
 assert.match(screen,/href="\/help-centre\/articles\/original#details"/);
 assert.match(screen,/原有链接\n\n<\/a><br data-reader-trailing-break=""><\/p>/);
 assert.equal((screen.match(/data-reader-trailing-break/g)??[]).length,1);
 assert.doesNotMatch(printEditor(blocks,()=>''),/data-reader-trailing-break/);
 assert.deepEqual(blocks,before);
});


test('terminal line detection follows visible block text across styles and links without mutating it',()=>{
 const cases=[
  {content:[{type:'text',text:'first\n',styles:{bold:true}},{type:'text',text:'second',styles:{}}],expected:false},
  {content:[{type:'text',text:'first',styles:{}},{type:'link',href:'/original',content:[{type:'text',text:'second\n\n',styles:{underline:true}}]}],expected:true},
  {content:[{type:'text',text:'first\n',styles:{}},{type:'text',text:'',styles:{}}],expected:true},
  {content:[{type:'text',text:'first\r\n',styles:{}}],expected:true},
  {content:[{type:'text',text:'first  ',styles:{}}],expected:false},
 ];
 for(const sample of cases){const block=normalizeEditorBlocks([{id:'sample',type:'paragraph',content:sample.content}])[0];if(block.type!=='paragraph')throw Error('paragraph');const before=structuredClone(block.content);assert.equal(hasTrailingLineBreak(block.content),sample.expected);assert.deepEqual(block.content,before);}
});

test('reading copies normalize platform breaks across styled runs and links while retaining original data and print',()=>{
 const blocks=normalizeEditorBlocks([{id:'platform',type:'paragraph',content:[{type:'text',text:'A  B\r',styles:{bold:true}},{type:'link',href:'/original',content:[{type:'text',text:'\nC\r\nD\r',styles:{underline:true}}]},{type:'text',text:'\n',styles:{}}]}]);
 const block=blocks[0];if(block.type!=='paragraph')throw Error('paragraph');const before=structuredClone(blocks),display=displayInlineLines(block.content);
 assert.deepEqual(display,[{type:'text',text:'A  B\n',styles:{bold:true}},{type:'link',href:'/original',content:[{type:'text',text:'C\nD\n',styles:{underline:true}}]},{type:'text',text:'',styles:{}}]);
 assert.doesNotMatch(printEditor(blocks,()=>'',undefined,true),/\r/);assert.match(printEditor(blocks,()=>''),/\r/);assert.deepEqual(blocks,before);
});
