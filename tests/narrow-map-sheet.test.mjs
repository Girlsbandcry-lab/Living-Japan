import test from 'node:test';
import assert from 'node:assert/strict';
import {nearestSheetStage, sheetHeights, mountMapBottomSheet} from '../ui/map-bottom-sheet.js';

test('薄卡固定一行，中高档给路线和底图留空间', () => {
  assert.deepEqual(sheetHeights(700), {thin:38,middle:303,high:520});
  for (const available of [260,340,480,600]) {
    const stops = sheetHeights(available);
    assert.equal(stops.thin,38);
    assert.ok(stops.middle > stops.thin && stops.high > stops.middle);
    assert.equal(available - stops.high,86);
    for (const [stage,h] of Object.entries(stops)) assert.equal(nearestSheetStage(h,stops),stage);
  }
});

test('拖动跟手、松开吸附，键盘能走三档，点快捷按钮不拖卡', () => {
  const listeners = new Map(), gripListeners = new Map(), pressed = new Set(), labels = new Map();
  const grip = {addEventListener:(key,fn) => gripListeners.set(key,fn), setAttribute:(k,v) => labels.set(k,v)};
  const header = {
    querySelector:() => grip, addEventListener:(key,fn) => listeners.set(key,fn),
    setPointerCapture:id => pressed.add(id), hasPointerCapture:id => pressed.has(id), releasePointerCapture:id => pressed.delete(id),
  };
  let stage = 'high', height = 0, redraw, disconnected = false;
  const page = {clientHeight:506}, footer = {offsetHeight:38};
  const view = {AbortController, getComputedStyle:() => ({marginTop:'0px',marginBottom:'2px'}),
    ResizeObserver:class {constructor(fn){redraw = fn;} observe(){} disconnect(){disconnected = true;}}};
  const dock = {ownerDocument:{defaultView:view}, querySelector:() => header, dataset:{},
    get offsetHeight(){return height;}, style:{setProperty:(key,value) => {assert.equal(key,'--lj-dock-height');height = parseInt(value);}}};
  const sheet = mountMapBottomSheet({page,dock,footer,readStage:() => stage,onStage:s => {stage = s;}});
  const send = (kind,y,button = false) => listeners.get(kind)({clientY:y,isPrimary:true,button:0,pointerId:7,target:{closest:() => button}});
  const key = key => gripListeners.get('keydown')({key,preventDefault(){}});
  assert.equal(height,378);
  send('pointerdown',40,true);
  send('pointermove',300);
  assert.equal(height,378);assert.equal(pressed.size,0);
  send('pointerdown',30);
  send('pointermove',160);
  assert.equal(height,248);assert.equal(stage,'high');
  send('pointerup',160);
  assert.equal(stage,'middle');assert.equal(height,225);
  send('pointerdown',20);send('pointermove',500);send('pointerup',500);
  assert.equal(stage,'thin');assert.equal(height,38);assert.equal(labels.get('aria-valuenow'),'0');
  send('pointerdown',180);send('pointermove',169);
  assert.equal(height,49);assert.equal(stage,'middle');
  send('pointerup',169);assert.equal(stage,'thin');
  key('ArrowUp');assert.equal(stage,'middle');
  key('End');assert.equal(stage,'high');assert.equal(height,378);
  footer.offsetHeight = 92;redraw();assert.equal(height,324);assert.equal(stage,'high');
  key('Home');assert.equal(height,38);
  const title = {setPointerCapture:id => pressed.add(id),hasPointerCapture:id => pressed.has(id),releasePointerCapture:id => pressed.delete(id)};
  listeners.get('pointerdown')({isPrimary:true,button:0,pointerId:7,clientY:80,target:{closest:s => s.includes('map-title') ? title : null}});
  assert.ok(pressed.has(7));
  send('pointerup',80);
  let stopped = false;
  listeners.get('dblclick')({stopPropagation:() => {stopped = true;}});
  assert.equal(stopped,false);
  send('pointerdown',210);send('pointermove',100);send('pointerup',100);
  listeners.get('dblclick')({stopPropagation:() => {stopped = true;}});
  assert.equal(stopped,true);
  key('Home');
  let activations = 0, cancelled = 0;
  const button = {disabled:false,click(){activations++;}};
  const hit = {closest:() => button}, finger = {identifier:3,clientX:5,clientY:7};
  dock.ownerDocument.elementFromPoint = () => hit;
  const start = (touches = [finger]) => listeners.get('touchstart')({target:hit,touches,timeStamp:100});
  const end = (timeStamp = 170) => listeners.get('touchend')({changedTouches:[finger],timeStamp,cancelable:true,preventDefault:() => cancelled++});
  start();end();assert.equal(activations,1);assert.equal(cancelled,1);
  start();listeners.get('touchmove')({touches:[{...finger,clientY:22}]});end();
  start();listeners.get('touchcancel')();end();
  start([finger,{...finger,identifier:4}]);end();start();end(650);
  start();dock.ownerDocument.elementFromPoint = () => null;end();
  key('End');start();end();assert.equal(activations,1);assert.equal(cancelled,1);
  sheet.destroy();assert.ok(disconnected);
});
