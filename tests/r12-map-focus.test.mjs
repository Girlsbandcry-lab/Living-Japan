import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const [map,renderer] = await Promise.all(['ui/map.js','src/national-map.js'].map(path =>
  readFile(new URL('../'+path,import.meta.url),'utf8')));
function method(source, name) {
  const start = source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));
  assert.ok(start >= 0, name);
  return source.slice(start,source.indexOf('\n  }',start)+4);
}
function selection(canClose=true) {
  const calls=[], local={query:'三鹰',history:[]};
  const choose=runInNewContext('('+method(map,'choose')+')',{
    local,ui:{reader:{close:async()=>canClose},selectEntity:(entity,options)=>calls.push({id:entity.id,...options})},
    focusCurrent:()=>true,remember:()=>{},renderControls:()=>{},setQuery:q=>{local.query=q}
  });
  return {calls,local,choose};
}
test('搜索结果主按钮保留查询并一次选中、定位和展开焦点卡，再点下一行能换目标',async()=>{
  const s=selection();
  for(const id of ['行政区','生活带','博物馆']){
    await s.choose({id},false,1,[],true);
    assert.equal(s.local.searchFocusId,id);
    assert.equal(s.local.query,'三鹰');
    assert.equal(s.calls.at(-1).locate,true);
    assert.equal(s.calls.at(-1).animate,true);
  }
});
test('取消未保存检查时选中卡及镜头不抢走当前阅读位置；普通选择不触发搜索飞图',async()=>{
  const cancelled=selection(false);
  assert.equal(await cancelled.choose({id:'station'},false,1,[],true),false);
  assert.equal(cancelled.calls.length,0);
  assert.equal(cancelled.local.searchFocusId,undefined);
  const regular=selection();
  await regular.choose({id:'station'},false,1);
  assert.equal(regular.calls[0].locate,false);
  assert.equal(regular.local.searchFocusId,null);
});
test('搜索飞图逐帧移向目标，并在用户接管视野时停止',async()=>{
  const sample=(interrupt)=>{
    const frames=[];
    const scope={center:[100,50],scale:2,viewEpoch:1,layoutActive:true,touches:new Set(),performance:{now:()=>time},constrainCamera:()=>{},schedule:()=>frames.push([...scope.center,scope.scale])};
    let time=0;
    scope.frameRequest=(resolve)=>{time+=45;if(interrupt&&time===90)scope.viewEpoch++;resolve()};
    const fly=runInNewContext('('+method(renderer,'flyFrom')+')',scope);
    return fly({center:[0,0],scale:1},()=>true).then(()=>frames);
  };
  const all=await sample(false),interrupted=await sample(true);
  assert.deepEqual(all[0],[0,0,1]);assert.deepEqual(all.at(-1),[100,50,2]);
  assert.ok(all[1][0]>0&&all[1][0]<100);
  assert.ok(interrupted.at(-1)[0]<100);
});
