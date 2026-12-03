import assert from 'node:assert/strict';
import test from 'node:test';
import {createNationalMap} from '../src/national-map.js';
import {CAPITAL_FULL_BOUNDS, capitalFitScale} from '../src/map-levels.js';

function camera(t,cameraStations=[],roadRows=[],getLivingAreaFrame) {
  let size={width:800,height:500}, serial=0;
  const frames=new Map(), handlers=new Map();
  const saved=[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame,globalThis.matchMedia];
  globalThis.requestAnimationFrame=cb=>{frames.set(++serial,cb);return serial;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  globalThis.matchMedia=query=>({matches:query.includes('reduced-motion')});
  const ctx=new Proxy({measureText:()=>({width:10})},{get:(target,key)=>target[key]??(()=>{})});
  const canvas={style:{},dataset:{},setAttribute(){},remove(){},removeEventListener(){},getContext:()=>ctx,
    getBoundingClientRect:()=>({left:0,top:0,...size}),addEventListener:(name,cb)=>handlers.set(name,cb)};
  const host={style:{},ownerDocument:{createElement:()=>canvas},getBoundingClientRect:canvas.getBoundingClientRect,appendChild(){}};
  const land=[{n:'本土',code:'13101',b:[-1200,-700,1700,1600],d:'M-1200,-700L1700,-500L1250,1600L-700,1420Z'},
    {n:'离岛',code:'13361',b:[1980,3980,2020,4020],d:'M1980,3980L2020,3980L2020,4020L1980,4020Z'}];
  const renderer=createNationalMap(host,{getLivingAreaFrame,catalog:{
    projection:()=>({}),landOverview:async()=>[],loadRegion:async()=>({map:{capitalRailVersion:1,land,cameraStations,railways:[],labels:[]}}),
    viewport:async()=>({entities:[],anchors:[],roads:roadRows}),
  }});
  t.after(()=>{renderer.destroy();[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame,globalThis.matchMedia]=saved;});
  const render=()=>{const batch=[...frames.values()];frames.clear();for(const cb of batch)cb(performance.now());};
  const fire=(type,x,y,extra={})=>handlers.get(type)({type,clientX:x,clientY:y,timeStamp:performance.now(),
    pointerId:1,pointerType:'mouse',button:0,preventDefault(){},...extra});
  return {renderer,render,fire,resize:(width,height)=>{size={width,height};renderer.paintLayout({measure:true});},
    restore:(center,scale)=>renderer.setView({regionCode:'metro',center,scale,mode:'detail'})};
}

test('单帧高速滚轮限幅且保持合法鼠标锚点，边角连续缩放不会留在空海',async t=>{
  const h=camera(t);await h.restore([500,500],2);h.render();
  for(let i=0;i<60;i++) h.fire('wheel',470,240,{deltaY:-1200});
  assert.equal(h.renderer.getView().scale,2);
  h.render();
  const v=h.renderer.getView();
  assert.ok(Math.abs(v.scale-2*Math.exp(.25))<1e-10);
  assert.ok(Math.abs(v.center[0]+70/v.scale-535)<1e-10);
  for(let i=0;i<32;i++){h.fire('wheel',798,498,{deltaY:-4000});h.render();}
  assert.equal(h.renderer.getView().scale,620);
  for(let i=0;i<66;i++){h.fire('wheel',2,2,{deltaY:4000});h.render();}
  assert.equal(h.renderer.getView().scale,capitalFitScale(800,500));
  assert.deepEqual(h.renderer.getView().center,[890,735]);
});

test('越界拖动、异常旧视野、大幅改尺寸与离岛定位共用相机边界',async t=>{
  const h=camera(t);await h.restore([500,500],620);
  h.fire('pointerdown',400,250);h.fire('pointermove',-1e7,-1e7);h.fire('pointerup',-1e7,-1e7);
  const [w,n,e,s]=CAPITAL_FULL_BOUNDS;
  assert.deepEqual(h.renderer.getView().center,[e,s]);
  await h.restore([1e8,1e8],1000);
  assert.equal(h.renderer.getView().scale,620);
  assert.deepEqual(h.renderer.getView().center,[e,s]);
  await h.restore([2000,4000],155);
  assert.deepEqual(h.renderer.getView().center,[2000,4000]);
  await h.restore([500,500],620);
  await h.renderer.locate({id:'coast',name:'海岸栈桥',kind:'poi',regionCode:'13',coordinates:{x:2020.6,y:4000}},{showAreaOutline:false});
  assert.deepEqual(h.renderer.getView().center,[2020.6,4000]);
  await h.restore([500,500],.001);
  h.resize(300,260);
  await h.restore([1e8,-1e8],.001);
  const small=h.renderer.getView();
  assert.equal(small.scale,capitalFitScale(300,260));
  assert.deepEqual(small.center,[e,n]);
  h.fire('pointerdown',150,130);h.fire('pointermove',175,110);h.fire('pointerup',175,110);
  assert.deepEqual(h.renderer.getView().center,[e-25/small.scale,n+20/small.scale]);
});

test('捏合与双击下潜都受边界约束，返回恢复合法旧视野并取消排队滚轮',async t=>{
  const h=camera(t);
  await h.restore([600,600],2);
  h.fire('pointerdown',300,250,{pointerType:'touch',pointerId:1});
  h.fire('pointerdown',500,250,{pointerType:'touch',pointerId:2});
  h.fire('pointermove',700,250,{pointerType:'touch',pointerId:2});
  assert.equal(h.renderer.getView().scale,4);
  h.fire('pointercancel',300,250,{pointerType:'touch',pointerId:1});
  h.fire('pointercancel',700,250,{pointerType:'touch',pointerId:2});
  const before=h.renderer.getView();
  h.fire('dblclick',402,258);
  assert.ok(h.renderer.getView().scale>before.scale);
  h.fire('wheel',40,25,{deltaY:-1600});
  h.renderer.previousView();
  h.render();
  assert.deepEqual(h.renderer.getView(),before);
});

test('越界中心停在边界，继续拖动可离开边界，附近车站不会吸走镜头',async t=>{
  const rural={name:'近岸支线站',x:1210,y:1540,railLineCount:1};
  const major={name:'可读交通站',x:890,y:1120,railLineCount:8};
  const h=camera(t,[rural,major]);
  const [, ,east,south]=CAPITAL_FULL_BOUNDS;
  await h.restore([1e7,1e7],45);
  assert.deepEqual(h.renderer.getView().center,[east,south]);
  await h.restore([1e7,1e7],1);
  assert.deepEqual(h.renderer.getView().center,[east,south]);
  await h.restore([1000,1100],45);
  assert.deepEqual(h.renderer.getView().center,[1000,1100]);
  h.fire('pointerdown',400,250);h.fire('pointermove',-1e7,-1e7);h.fire('pointerup',-1e7,-1e7);
  assert.deepEqual(h.renderer.getView().center,[east,south]);
  h.fire('pointerdown',400,250);h.fire('pointermove',445,295);h.fire('pointerup',445,295);
  assert.deepEqual(h.renderer.getView().center,[east-1,south-1]);
  await h.restore([1250,1600],45);
  assert.deepEqual(h.renderer.getView().center,[1250,1600]);
  await h.restore([2000,4000],45);
  assert.deepEqual(h.renderer.getView().center,[2000,4000]);
});

test('全境下限与中近景都按鼠标位移连续平移，最低档重复后退保留人工视野',async t=>{
  const h=camera(t), minimum=capitalFitScale(800,500);
  for (const scale of [minimum,0.45,4.5,45]) {
    await h.restore([890,735],scale);
    h.fire('pointerdown',250,180); h.fire('pointermove',285,230); h.fire('pointerup',285,230);
    const target=[890-35/scale,735-50/scale];
    assert.deepEqual(h.renderer.getView().center,target);
    if (scale===minimum) {
      h.fire('wheel',200,200,{deltaY:1200});h.render();
      assert.equal(h.renderer.getView().scale,minimum);
      assert.deepEqual(h.renderer.getView().center,target);
    }
  }
});

test('工具栏偏在右侧时，四个边缘站都能拖到实际画布中央',async t=>{
  const frame={x:300,y:220,width:560,height:420};
  const h=camera(t,[],[],()=>frame), scale=capitalFitScale(frame.width,frame.height);
  for (const target of [[-430,-1143],[3562,259],[881,2766],[-1224,1955]]) {
    const dx=32,dy=20;
    await h.restore([target[0]+dx/scale,target[1]+dy/scale],scale);
    // Start inside the boundary even for a station near its eastern edge.
    const start=h.renderer.getView().center;
    h.fire('pointerdown',300,200);
    h.fire('pointermove',300+(start[0]-target[0])*scale,200+(start[1]-target[1])*scale);
    h.fire('pointerup',300+(start[0]-target[0])*scale,200+(start[1]-target[1])*scale);
    const end=h.renderer.getView().center;
    assert.ok(Math.hypot(end[0]-target[0],end[1]-target[1])<1e-6);
  }
});

async function zoomStreet(h,x=400,y=250) {
  for (let i=0;i<16;i++) { h.fire('wheel',x,y,{deltaY:-1200}); h.render(); }
  await new Promise(resolve=>setTimeout(resolve,120));
  for (let i=0;i<32;i++) { h.render(); await new Promise(resolve=>setTimeout(resolve,1)); }
}

test('合法内陆偏心快滚就近找回可辨道路交叉口，明确定位与新视野不会被旧滚轮夺回', async t=>{
  const trunk={b:[506,480,506,520],d:'M506,480L506,500L506,508L506,520'};
  const branches={b:[506,500,510,508],d:'M506,500L510,500M506,508L510,508'};
  const h=camera(t,[],[trunk,branches]);
  await h.restore([500,500],45);h.render();
  await zoomStreet(h);
  assert.equal(h.renderer.getView().scale,620);
  assert.deepEqual(h.renderer.getView().center,[506,500]);
  await h.restore([506,508],45);h.render();
  await zoomStreet(h);
  assert.equal(h.renderer.getView().scale,620);
  assert.deepEqual(h.renderer.getView().center,[506,508]);
  await h.restore([500,500],45);
  await h.renderer.locate({id:'valley',name:'山间空地',kind:'poi',regionCode:'13',coordinates:{x:500,y:500}});
  h.render();await zoomStreet(h);
  assert.deepEqual(h.renderer.getView().center,[500,500]);
  await h.restore([500,500],45);h.render();
  for (let i=0;i<16;i++) { h.fire('wheel',400,250,{deltaY:-1200}); h.render(); }
  await h.restore([604,540],155);
  await new Promise(resolve=>setTimeout(resolve,120));h.render();
  assert.deepEqual(h.renderer.getView().center,[604,540]);
});

test('微距只剩一条无名道路时退回鼠标原处附近可辨路口，再次原地滚动可保持，指向路口仍可到620倍',async t=>{
  const road={b:[450,500,550,500],d:'M450,500L503.85,500L550,500'};
  const branch={b:[503.85,480,503.85,520],d:'M503.85,480L503.85,500L503.85,520'};
  const h=camera(t,[],[road,branch]);
  await h.restore([500,500],45);h.render();
  await zoomStreet(h);
  const limited=h.renderer.getView();
  assert.ok(limited.scale>45 && limited.scale<67, '保留最接近鼠标、仍看得见路口的放大视野');
  assert.deepEqual(limited.center,[503.85,500], '退回可辨倍率后，实际路口对准工作区中央');
  await zoomStreet(h);
  assert.deepEqual(h.renderer.getView(),limited);
  await h.restore([500,500],limited.scale);h.render();
  await zoomStreet(h,400+3.85*limited.scale,250);
  assert.equal(h.renderer.getView().scale,620);
});
