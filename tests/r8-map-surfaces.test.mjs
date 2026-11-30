import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import {focusHeading,focusMetadata,listHeading,searchHeading,searchMetadata} from '../ui/place-heading.js';
import {createSearchResultItem} from '../src/search-result.js';
import {mountMapSplitter} from '../ui/map-splitter.js';

const read=file=>readFile(new URL('../ui/'+file,import.meta.url),'utf8');
const [mapSource,styles,layout]=await Promise.all(['map.js','place-reading.css','runtime.css'].map(read));
const type='繁华街商业杂居大楼',name='川崎LA CITTADELLA',anchors='<button data-map-path="[]">川崎区</button>';

test('the focus name precedes its medal; the entire type shares the path with clickable ancestors',()=>{
  const title=focusHeading(name,true,true),path=focusMetadata({type},[],anchors);
  assert.ok(title.startsWith(name));assert.doesNotMatch(title,/lj-place-chip/);
  assert.match(title,/lj-title-medal.*data-place-mark="both"/);
  assert.equal(focusHeading(name,false,false),name);
  assert.equal(path,'<span class="lj-place-chip">'+type+'</span><span aria-hidden="true"> · </span>'+anchors);
  assert.equal(focusMetadata({},[],anchors),anchors);
  assert.equal(focusMetadata({isAdministrative:true,type:'行政区'},[[{type:'行政区',name:'川崎市'}]],anchors),anchors);
  assert.match(mapSource,/node\.innerHTML=focusHeading\(name,/);
});
test('all map searches put only the name and leading medal on the first line, and a full chip then location on the second',async()=>{
  const heading=searchHeading(name,true,true),metadata=searchMetadata(type,'川崎区');
  assert.doesNotMatch(heading,/lj-place-chip/);assert.ok(heading.endsWith(name));
  assert.match(heading,/data-place-mark="both"/);
  assert.match(metadata,/lj-place-chip.*繁华街商业杂居大楼.*lj-search-location.*川崎区/);
  for(const location of ['',type])assert.doesNotMatch(searchMetadata(type,location),/lj-search-location/);
  assert.equal(createSearchResultItem({name,displayType:type,adminNodes:[{name:type}]}).metaText,'');
  for(const template of await Promise.all(['portrait.html','mobile.html'].map(read))){
    assert.doesNotMatch(template,/\.map\s+svg\s*\{[^}]*position:\s*absolute/);
    assert.match(template,/\.map\s*>\s*svg\s*\{[^}]*position:\s*absolute/);
  }
});
test('the directory and region chips attach to the last letter and reserve separate single or double medal space',()=>{
  for(const [favorite,content,kind,w] of [[true,false,'favorite','single'],[false,true,'content','single'],[true,true,'both','both']]){
    const html=listHeading(type,name,favorite,content);
    assert.ok(html.includes('data-medal-width="'+w+'"'));
    assert.match(html,new RegExp('lj-chip-end">楼<svg[^>]+data-place-mark="'+kind+'"'));
    assert.ok(html.indexOf(type.slice(0,-1))<html.indexOf(name));
  }
  assert.doesNotMatch(listHeading(type,name,false,false),/is-marked|data-place-mark/);
  for(const n of [6,14,19])assert.match(styles,new RegExp('margin-inline-end:\\s*'+n+'px'));
  assert.match(styles,/height:13\.5px/);
});
test('the manuscript switch is a direct member of the correct right-edge tools',()=>{
  assert.doesNotMatch(mapSource+styles,/data-reading-filter-host/);
  assert.match(mapSource,/desktop\?'\.density7':'\.zoom'/);
  assert.match(mapSource,/desktop\?'beforeend':'afterbegin'/);
  assert.match(mapSource,/aria-label="只看有稿"[^>]+>有稿</);
  assert.match(layout,/top:calc\(var\(--lj-body-top\) \+ 154px\)/);
  assert.match(layout,/top:calc\(var\(--lj-body-top\) \+ 241px\)/);
});

test('the recorded search medals each occupy their own name line in all twelve browser views',async()=>{
  for(const layout of ['desktop','portrait','mobile'])for(const mode of ['normal','full'])for(const theme of ['day','night']){
    const scene=`8964-${layout}-${mode}-${theme}-search`;
    const data=JSON.parse(await readFile(new URL(`../docs/轮次交接/assets/round8/${scene}.json`,import.meta.url),'utf8'));
    assert.equal(data.installed_metro,'SDQ20261130.1',scene);
    assert.equal(data.search_complete,true,scene);
    const marked=data.rows.filter(row=>row.mark_rect);
    assert.ok(marked.length>1,scene);
    assert.equal(new Set(marked.map(row=>row.mark_rect[1])).size,marked.length,scene);
    for(const row of marked){
      const [x,y,width,height]=row.mark_rect,[charX,charY,,charHeight]=row.first_char,[hx,hy,hw,hh]=row.heading_rect;
      assert.ok(x>=hx-.15&&y>=hy-.15&&x+width<=hx+hw+.15&&y+height<=hy+hh+.15,scene+' '+row.id);
      assert.ok(Math.abs(charX-(x+width)-4)<=.2,scene+' '+row.id);
      assert.ok(Math.abs(y+height/2-(charY+charHeight/2))<=2.5,scene+' '+row.id);
    }
  }
});

test('a compact map leaves room for the expanded tools and restores the chosen height when they close',()=>{
  let resized;
  const handlers=new Map(),attrs=new Map(),observed=new Set();
  const view={addEventListener(){},removeEventListener(){},ResizeObserver:class{
    constructor(fn){resized=fn} observe(node){observed.add(node)} disconnect(){}
  }};
  const handle={style:{},setAttribute:(k,v)=>attrs.set(k,v),addEventListener:(k,v)=>handlers.set(k,v),removeEventListener(){},remove(){}};
  const page={ownerDocument:{defaultView:view,createElement:()=>handle},appendChild(){},clientHeight:820,
    getBoundingClientRect:()=>({height:820}),style:{gridTemplateRows:'',setProperty(){},removeProperty(){}}};
  const level={offsetTop:0,offsetHeight:35},zoom={offsetHeight:129};
  const map={querySelector:s=>s==='.zoom'?zoom:level,getBoundingClientRect:()=>({height:parseFloat(page.style.gridTemplateRows)||319})};
  const state={mobile:180},split=mountMapSplitter({page,map,feed:{classList:{contains:()=>false}},state,layout:'mobile'});
  assert.equal(parseFloat(page.style.gridTemplateRows),180);
  assert.ok(observed.has(level));
  level.offsetHeight=137;resized();
  assert.equal(parseFloat(page.style.gridTemplateRows),271);
  assert.equal(attrs.get('aria-valuemin'),'271');
  assert.equal(state.mobile,180);
  level.offsetHeight=35;resized();
  assert.equal(parseFloat(page.style.gridTemplateRows),180);
  handlers.get('keydown')({key:'Home',preventDefault(){},stopPropagation(){}});
  assert.equal(state.mobile,169);
  split.destroy();
});
