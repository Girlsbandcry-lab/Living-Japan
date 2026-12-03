/* Double-click/double-tap and return on the real 8964 host. --view-back uses the same isolated session as the map audit. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

async function measure({out,page,f,aim,setFull,modules,layout}) {
  const mobile = layout === 'mobile';
  const visible = selector => f.locator(selector + ':visible').first();
  const back = visible('[data-lj-map="previous-view"]');
  const click = button => mobile ? button.tap() : button.click();
  const result = {layout,viewport:page.viewportSize(),modules,runs:[]};
  fs.mkdirSync(out,{recursive:true});
  await f.evaluate(() => {
    window.__backInputs=[];
    for(const type of ['pointerdown','pointerup','dblclick','click']){
      document.addEventListener(type,e=>window.__backInputs.push({
        type,t:performance.now(),pointer:e.pointerType || null,trusted:e.isTrusted,detail:e.detail,
        target:e.target.closest?.('[data-lj-map]')?.dataset.ljMap || e.target.nodeName
      }),true);
    }
  });
  async function info() {
    return f.evaluate(()=>{
      const v=__inspectView(),canvas=[...document.querySelectorAll('.lj-map-surface canvas')].find(n=>n.offsetWidth),
        b=[...document.querySelectorAll('[data-lj-map="previous-view"]')].find(n=>n.offsetWidth);
      const frame=__paintProbe.records.at(-1);
      const view={center:v.view.center,scale:v.view.scale,mode:v.view.mode,history:v.view.viewHistory};
      const common={view,canvas:{width:v.w,height:v.h},frame:{scale:frame.scale,mode:frame.mode,center:frame.center},masks:frame.returnMask};
      if(!b)return {...common,visible:false};
      const r=b.getBoundingClientRect(),s=getComputedStyle(b), x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
      const surface=canvas.closest('.lj-map-surface').getBoundingClientRect();
      const bounds={left:Math.max(0,(r.x-surface.x)*frame.width/surface.width),right:Math.min(frame.width,(r.right-surface.x)*frame.width/surface.width),top:Math.max(0,(r.y-surface.y)*frame.height/surface.height),bottom:Math.min(frame.height,(r.bottom-surface.y)*frame.height/surface.height)};
      const level=[...document.querySelectorAll('.density7,.level,.zoom,.zoom7')].filter(e=>e.offsetWidth && e.offsetHeight)
        .map(e=>{const t=e.getBoundingClientRect();return {type:e.className,left:t.left,right:t.right,top:t.top,bottom:t.bottom};});
      const overlappingNames=frame.labels.filter(t=>t.left<bounds.right&&t.right>bounds.left&&t.top<bounds.bottom&&t.bottom>bounds.top).map(t=>t.id);
      return {...common,visible:true,text:b.textContent,bounds,visibleNames:frame.labels.length,overlappingNames,css:{background:s.backgroundColor,ink:s.color,line:s.borderTopColor,physicalCssWidth:s.borderTopWidth,shadow:s.boxShadow},hit:document.elementFromPoint(x,y)===b,
        viewportContained:r.left>=0 && r.top>=0 && r.right<=innerWidth+.51 && r.bottom<=innerHeight+.51,
        levelOverlap:level.filter(t=>t.left<r.right&&t.right>r.left&&t.top<r.bottom&&t.bottom>r.top).length,
        controls:level,raw:{left:r.x,right:r.right,top:r.y,bottom:r.bottom},dpr:devicePixelRatio};
    });
  }
  const sameBounds=(a,b)=>a && b && ['left','right','top','bottom'].every(k=>Math.abs(a[k]-b[k])<.2);
  for (const theme of ['day','night']) {
    await setFull(false);
    if(await f.evaluate(()=>document.body.dataset.theme)!==theme){
      await click(f.locator('button[title="切换明暗配色"]:visible,#themeButton:visible').first());
    }
    await f.waitForFunction(t=>document.body.dataset.theme===t,theme);
    for(const full of [false,true]){
      await setFull(full);
      await aim({center:[613.5365,457.1977],scale:2.9,mode:'detail',viewHistory:[]});
      const prior=await info();
      assert.equal(prior.visible,false,'No preceding dive on initial view');
      const tap=await f.evaluate(()=>{
        const canvas=[...document.querySelectorAll('.lj-map-surface canvas')].find(n=>n.offsetWidth),r=canvas.getBoundingClientRect(),{w,h}=__inspectView();
        const ranks=[];for(let y=24;y<h-24;y+=11)for(let x=24;x<w-24;x+=11){
          if(![-5,0,5].every(dx=>[-5,0,5].every(dy=>document.elementFromPoint(r.x+x+dx,r.y+y+dy)===canvas && __returnHitEmpty(x+dx,y+dy))))continue;
          ranks.push({x,y,width:r.width,height:r.height,d:Math.hypot(x-w*.46,y-h*.35)});
        }
        return ranks.sort((a,b)=>a.d-b.d)[0];
      });
      assert.ok(tap,'Real map must expose an empty double-click target');
      const canvas=visible('.lj-map-surface canvas'),box=await canvas.boundingBox(),x=box.x+tap.x*box.width/tap.width,y=box.y+tap.y*box.height/tap.height;
      await f.evaluate(()=>{__backInputs.length=0;});
      if(mobile){await page.touchscreen.tap(x,y);await page.waitForTimeout(65);await page.touchscreen.tap(x,y);}
      else await page.mouse.dblclick(x,y,{delay:42});
      await back.waitFor({state:'visible',timeout:9000});
      await f.waitForFunction(()=>{const p=__paintProbe.records.at(-1),v=__inspectView();return v.ready && v.view.scale>2.9 && Math.abs(p.scale-v.view.scale)<.0001;});
      const open=await info(), matches=open.masks.filter(r=>sameBounds(r,open.bounds));
      assert.equal(matches.length,1,'Live paint must mask the protruding action exactly once '+JSON.stringify([open.bounds,open.masks]));
      assert.deepEqual(open.overlappingNames,[],'Painted map labels must clear the return button');
      assert.ok(open.hit && open.viewportContained && !open.levelOverlap,'Action is unobstructed and clear of map controls');
      assert.equal(open.css.background,theme==='day'?'rgb(251, 252, 254)':'rgb(19, 36, 56)');
      assert.equal(open.css.ink,theme==='day'?'rgb(21, 72, 128)':'rgb(191, 224, 255)');
      assert.equal(open.css.line,theme==='day'?'rgb(91, 130, 173)':'rgb(88, 153, 214)');
      assert.equal(open.text.trim(),'↶ 回上一视野');
      let file=null;
      if(layout==='desktop' || full === mobile){
        const name=layout==='desktop'?(full?'横版全图':'横版普通'):mobile?'手机全图':'电脑竖版普通';
        file='回上一视野-'+name+'-'+(theme==='day'?'日':'夜')+'.png';
        await page.screenshot({path:path.join(out,file)});
      }
      await click(back);
      await back.waitFor({state:'hidden',timeout:9000});
      await f.waitForFunction(v=>{const p=__paintProbe.records.at(-1),cam=__inspectView();return cam.ready && Math.abs(p.scale-v.scale)<.000001 && p.mode===v.mode&&Math.hypot(...p.center.map((n,i)=>n-v.center[i]))<.000001;},prior.view);
      const returned=await info();assert.deepEqual(returned.view,prior.view);
      assert.equal(returned.masks.some(r=>sameBounds(r,open.bounds)),false);
      const events=await f.evaluate(()=>__backInputs);
      assert.equal(events.filter(e=>e.type==='click'&&e.trusted&&e.target==='previous-view').length,1);
      result.runs.push({theme,full,file,tap,prior,open,returned,events});
      fs.writeFileSync(path.join(out,'回上一视野-'+layout+'.json'),JSON.stringify(result,null,2));
    }
  }
}
// Use the bounds passed into this actual completed render, rather than re-reading the DOM after it.
function instrument(source) {
  const begin='function render() {',end='paintedView = { center: [...center], scale };';
  if(!source.includes(begin)||!source.includes(end))throw Error('找不到真实地图绘制入口/完成处');
  return source.replace(begin,begin+`
    window.__returnHitEmpty=(x,y)=>!hit([x,y]);
    window.__inspectView=()=>({view:getView(),ready:readingView===null&&pendingRefresh===null,active:layoutActive,w:width,h:viewportHeight});
  `).replace(end,end+`
    const labels=labelHits.map(({entity,left,right,top,bottom})=>({id:entity.id,left,right,top,bottom}));
    window.__paintProbe.records.push({center:[...center],scale,mode,width,height,labels,returnMask:(controls||[]).map(r=>({...r}))});
    if(window.__paintProbe.records.length>120)window.__paintProbe.records.shift();
  `);
}
module.exports={measure,instrument};
