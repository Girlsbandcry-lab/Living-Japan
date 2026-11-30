import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSearchResultItem} from '../src/search-result.js';
import {placeHeading} from '../ui/place-heading.js';
import {createRelatedPanel} from '../ui/related-panel.js';

const shop={id:'test-cafe',name:'店名很长的机场点心铺',displayType:'甜甜圈与华夫饼连锁店',adminNodes:[{id:'admin:jp',name:'日本'},{id:'ward',name:'大田区'}]};
test('a search row displays the whole category once and keeps its administrative subtitle',()=>{
  const item=createSearchResultItem(shop),title=placeHeading(item.type,item.name,true,true);
  assert.equal(item.metaText,'大田区');
  assert.equal(createSearchResultItem({...shop,adminNodes:[]}).metaText,'');
  assert.equal(title.split(item.type).length,2);
  assert.ok(title.indexOf(item.type)<title.indexOf('data-place-mark="both"'));
  assert.ok(title.indexOf('data-place-mark="both"')<title.indexOf(item.name));
});
test('the related list correctly projects all three marks while keeping its navigation and append actions',async()=>{
  const rows=['favorite','content','both','none'].map((type,i)=>({...shop,id:type,name:shop.name+i}));
  const host={firstElementChild:null,querySelector:()=>null};
  let done,fail;const painted=new Promise((resolve,reject)=>{done=resolve;fail=reject});
  const panel=createRelatedPanel({catalog:{relatedDisplay:async()=>rows},favoriteIds:()=>[],summary:()=>'',escape:String,
    mapListType:r=>r.displayType,placeMarks:()=>r=>({favorite:['favorite','both'].includes(r.id),hasContent:['content','both'].includes(r.id)}),
    redraw(){panel.render(host);done()},onError:fail});
  panel.select({id:'parent'},0);await painted;
  for(const kind of ['favorite','content','both'])assert.equal(host.innerHTML.split('data-place-mark="'+kind+'"').length,2);
  assert.equal(host.innerHTML.split(shop.displayType+'</i>').length,5);
  assert.equal(host.innerHTML.split('data-related-action="choose"').length,5);
  assert.equal(host.innerHTML.split('data-related-action="append"').length,5);
  panel.destroy();
});
test('the four title surfaces share the complete, wrapping chip and non-flow medal',async()=>{
  const modules=await Promise.all(['map.js','browse.js','related-panel.js','place-reading.css'].map(name=>readFile(new URL('../ui/'+name,import.meta.url),'utf8')));
  const [map,browse,related,css]=modules;
  assert.equal((map.match(/placeHeading\(/g)||[]).length,2);
  assert.match(browse,/placeHeading\(type,/);assert.match(related,/placeHeading\(typeTag,/);
  assert.doesNotMatch(css,/\.lj-reading-type/);
  assert.doesNotMatch(css.match(/\.lj-place-chip\s*\{[^}]+/)[0],/ellipsis|max-width:\s*[47]/);
  assert.match(css,/\.lj-place-type>\.lj-place-medal\s*\{\s*position:\s*absolute/);
});
