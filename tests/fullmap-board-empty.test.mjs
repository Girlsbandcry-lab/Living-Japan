import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMap} from '../src/board-map.js';

test('板块图只在一次真实空白点击时通知目录；点标记、拖动、取消和选坐标互不干扰', () => {
  const children = new Map();
  let releasedOn, emptyClicks = 0, picked;
  const doc = {
    defaultView:{ResizeObserver:class {observe(){} disconnect(){}}, requestAnimationFrame:()=>1, cancelAnimationFrame(){}},
    elementFromPoint:()=>releasedOn,
    createElement(tag) {
      return {
        ownerDocument:doc, style:{}, tag, parentElement:null, clientWidth:500, clientHeight:350,
        append(...items){children.set(this,[...(children.get(this)||[]),...items]);for(const child of items)child.parentElement=this;},
        contains(el){return el===this || !!el?.parentElement && this.contains(el.parentElement);},
        closest(){return ['button','a'].includes(this.tag)?this:this.parentElement?.closest()||null;},
        getBoundingClientRect:()=>({width:500,height:350,left:0,top:0}),
        setAttribute(){},setPointerCapture(){},addEventListener(){},replaceChildren(){children.set(this,[]);},remove(){}
      };
    }
  };
  const surface=doc.createElement('div');
  const map=createBoardMap(surface,{
    board:{id:'example',maps:[{id:'sheet'}]},catalog:{mapPlaces:()=>[{id:'pin',coordinates:{mapId:'sheet',mapX:.5,mapY:.5}}]},
    onEmptyClick:()=>++emptyClicks,onPickPosition:value=>{picked=value;}
  });
  const [layer]=children.get(surface), [,marks,link]=children.get(layer), [marker]=children.get(marks);
  const event=(target,x=250,y=175)=>({button:0,pointerId:1,clientX:x,clientY:y,target});
  function tap(start, end) {
    releasedOn=end;
    layer.onpointerdown(event(start));layer.onpointerup(event(layer));
  }
  tap(layer,layer);
  assert.equal(emptyClicks,1);
  tap(marker,marker);tap(link,link);tap(layer,marker);tap(layer,link);tap(layer,surface);
  assert.equal(emptyClicks,1);
  releasedOn=layer;layer.onpointerdown(event(layer));layer.onpointermove(event(layer,260));layer.onpointerup(event(layer,260));
  layer.onpointerdown(event(layer));layer.onpointercancel();layer.onpointerup(event(layer));
  layer.onpointerdown({...event(layer),button:2});layer.onpointerup(event(layer));
  assert.equal(emptyClicks,1);
  map.setPositionPick(true);tap(layer,layer);
  assert.equal(picked.mapId,'sheet');assert.equal(emptyClicks,1);
  map.destroy();
});
