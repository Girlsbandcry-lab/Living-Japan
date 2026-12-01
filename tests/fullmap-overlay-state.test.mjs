import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';

const source = await readFile(new URL('../ui/map.js',import.meta.url),'utf8');
function method(name) {
  const start = source.indexOf('  function ' + name + '(');
  assert.notEqual(start, -1);
  return source.slice(start, source.indexOf('\n  }',start) + 4);
}
function mapPanel(desktop = false) {
  const local = { full:true, query:'三鹰', searchFocusId:'station', fullMapDock:{portrait:{collapsed:false}} };
  const state = {placeEditor:null};
  const searchState = {queryId:'three',result:{page:2,items:[{id:'station'}]}};
  let pickList = false;
  const scope = {local,state,searchState,desktop,renderSelection(){},renderSearch(){},map:{
    closePickList() {
      const wasOpen = pickList;
      pickList = false;
      if (wasOpen && local.fullPickOpen) scope.setFullMapOverlay('none');
    },
  }};
  runInNewContext(method('setFullMapOverlay')+'\n'+method('closeMapPanel'), scope);
  return {scope,open(kind) { if(kind==='pick') pickList=true; scope.setFullMapOverlay(kind); },
    get pickList(){return pickList;}};
}
test('窄版大图四类面板可双向替换，收起保留搜索词、结果、页码、焦点与底卡偏好',() => {
  for (const from of ['search','related','pick','card']) {
    for (const to of ['search','related','pick','card']) {
      const panel=mapPanel(), {local,searchState}=panel.scope;
      const data = searchState.result;
      panel.open(from); panel.open(to);
      assert.deepEqual([local.fullSearchOpen,local.fullRelatedOpen,local.fullPickOpen],
        [to==='search',to==='related',to==='pick']);
      assert.equal(panel.pickList,to==='pick');
      assert.equal(panel.scope.closeMapPanel(),to==='related'||to==='search');
      assert.equal(local.query,'三鹰');
      assert.equal(local.searchFocusId,'station');
      assert.equal(searchState.result,data);
      assert.equal(searchState.result.page,2);
      assert.equal(local.fullMapDock.portrait.collapsed,false);
    }
  }
});
test('普通图与坐标选点不接管浮层，横版目录和搜索互切只占用左下角',() => {
  const panel=mapPanel(), {local,state}=panel.scope;
  local.full=false; panel.open('search'); assert.equal(local.fullSearchOpen,undefined);
  local.full=true; state.placeEditor={picker:{}}; panel.open('related');
  assert.equal(local.fullRelatedOpen,undefined); assert.equal(panel.scope.closeMapPanel(),false);
  const wide=mapPanel(true), mapUi=wide.scope.local;
  for (const target of ['search','related','search']) {
    wide.open(target);
    assert.equal(mapUi.fullRelatedOpen,target==='related'); assert.equal(mapUi.fullSearchOpen,target==='search');
  }
});
