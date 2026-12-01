import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createRelatedPanel} from '../ui/related-panel.js';

test('独立目录追加不选中，父级原地展开并可返回，末级才选中',async()=>{
  const child={id:'shop',name:'小店'}, floor={id:'floor',name:'商场',hasChildren:true}, peer={id:'peer',name:'同级'};
  const chosen=[],appended=[],requests=[];
  let ready, notify;
  const panel=createRelatedPanel({
    catalog:{async browsePage(id){requests.push(id);return id==='root'?{items:[floor],total:25}:{items:[child],total:1}},
      async relatedPage(){return {items:[peer],total:1}}},favoriteIds:()=>[],escape:String,summary:()=>'',
    preferOwnChildren:true,selectOnChildren:true,redraw(){notify?.()},onError:e=>{throw e},
  });
  ready=new Promise(resolve=>{notify=resolve});panel.select({id:'root',name:'地点'},1);await ready;
  assert.deepEqual(panel.directory(),{total:25,own:true});
  const act=(action,id,drawer=true)=>panel.act({dataset:{relatedAction:action,relatedId:id},closest:()=>null},
    row=>chosen.push(row.id),row=>appended.push(row.id),{drillContainers:drawer});
  await act('append','floor');assert.deepEqual(appended,['floor']);assert.deepEqual(chosen,[]);
  await act('choose','floor');assert.equal(requests.at(-1),'floor');assert.deepEqual(chosen,[]);
  assert.deepEqual(panel.directory(),{total:25,own:true});
  await act('choose','shop');assert.deepEqual(chosen,['shop']);
  await act('back');assert.equal(requests.at(-1),'root');await act('children','floor');assert.equal(requests.at(-1),'floor');
  await act('back');await act('peers');assert.deepEqual(panel.directory(true),{total:1,own:false});await act('choose','peer');assert.deepEqual(chosen,['shop','peer']);
  await act('own');await act('children','floor',false);assert.equal(chosen.at(-1),'floor');
  panel.select(null,1);assert.equal(panel.directory(),null);panel.destroy();
});

test('横版目录显示当前真实数量，搜索与地点目录页签反映左下槽所选的一项',async()=>{
  const text=await readFile(new URL('../ui/map.js',import.meta.url),'utf8'),start=text.indexOf('  function renderRelated()');
  const method=text.slice(start,text.indexOf('\n  }',start)+4);
  const button=slot=>({dataset:{mapSlot:slot},setAttribute(k,v){this[k]=v;},focus(){this.focused=true;}});
  const tabPairs=Array.from({length:2},()=>({buttons:[button('search'),button('related')],querySelectorAll(){return this.buttons;}}));
  const title={},heading={},detail=button(''),list={replaceChildren(){}},content={};
  const drawer={hidden:true,contains:()=>false,querySelector:s=>s==='.map-compact-title'?title:content};
  const nodes={'.related-list7':list,'#mapFullRelated7':drawer,'#mapCompact7 [data-lj-map="details"]':detail,'#mapFullSearch7 .map-compact-title':heading};
  const local={full:true,fullRelatedOpen:false,query:'中野'}, scopes=[];
  const render=runInNewContext('('+method+')',{desktop:true,local,state:{},document:{activeElement:null},
    current:()=>({name:'中野百老汇'}),$:s=>nodes[s],$$:()=>tabPairs,relatedSelection:{
      directory:opened=>opened?{own:false,total:28}:{own:true,total:128},render:host=>scopes.push(host),
    }});
  render();assert.equal(drawer.hidden,true);assert.equal(detail.textContent,'下属 128');assert.equal(tabPairs[0].buttons[0]['aria-pressed'],'true');
  local.fullRelatedOpen=true;render();assert.equal(drawer.hidden,false);assert.equal(detail['aria-expanded'],'true');
  assert.equal(detail.textContent,'同级 28');assert.equal(title.textContent,'中野百老汇 · 目录');assert.deepEqual(scopes,[content]);
  for(const tabs of tabPairs){assert.equal(tabs.hidden,false);assert.equal(tabs.buttons[0]['aria-pressed'],'false');assert.equal(tabs.buttons[1]['aria-pressed'],'true');}
  local.query='';local.fullRelatedOpen=false;render();assert.ok(tabPairs.every(tabs=>tabs.hidden));assert.equal(drawer.hidden,true);
});
