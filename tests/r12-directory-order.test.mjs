import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeographicDirectory} from '../src/geographic-directory.js';

test('目录翻页与定位复用当前顺序，收藏或目录补充变动后依新顺序定位',async()=>{
  let values=[{id:'a',name:'甲',parentId:'navigation:root'},{id:'b',name:'乙',parentId:'navigation:root'}];
  const directory=createGeographicDirectory({index:{},read:async()=>({nodes:[]}),supplements:async()=>values});
  const root='navigation:root', opts={limit:1,rankContext:{version:1,favorites:['b']}};
  const first=await directory.page(root,opts);
  assert.equal(first.items[0].id,'b');
  first.items[0].name='客户修改返回对象';
  assert.equal((await directory.page(root,opts)).items[0].name,'乙');
  assert.equal((await directory.page(root,{...opts,offset:1})).items[0].id,'a');
  assert.equal((await directory.locate('a',{rankContext:opts.rankContext,pageSize:1})).offset,1);
  assert.equal((await directory.page(root,{limit:1,rankContext:{version:2,favorites:['a']}})).items[0].id,'a');
  values=[values[1]];await directory.refreshSupplements();
  const next=await directory.page(root,opts);assert.equal(next.total,1);assert.equal(next.items[0].id,'b');
});
