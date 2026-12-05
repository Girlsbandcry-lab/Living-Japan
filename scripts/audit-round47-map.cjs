// Usage: node scripts/audit-round47-map.cjs <installed-pack-directory> <output> <desktop|portrait|mobile> <day|night>
// Uses the 8964 installation; each browser context has its own unsaved profile and reads a fixed pack.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {startHostGate} = require('./host-readonly-gate.cjs');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(process.env.USERPROFILE,
  '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const [packDir, out, layout, theme, scenario = 'tokyo'] = process.argv.slice(2);
const sizes = {desktop:[1360,850], portrait:[760,1000], mobile:[360,844]};
const [width,height] = sizes[layout];
const scales = [.45,.85,1.6,2.9,4,5.2,9.5];
const origin = 'http://127.0.0.1:8964';
const excluded = ['00OP1','05AKI','05DNW','04HLC','04LPL','04LI9','02F3Z','088IH'];
const pref = layout+'-'+theme+'-'+scenario;
fs.mkdirSync(out,{recursive:true});

function observe(source) {
  const marker = 'function render() {';
  assert.ok(source.includes(marker));
  return source.replace(marker,marker+`
    window.__map47 = {
      position: async id => xy(await catalog.resolve(id)),
      align: (target,value) => capitalAlignedCenter(target,value,capitalViewportFrame()),
      focus: () => capitalViewportFrame(),
      view: () => ({...getView(),ready:!!paintedView && paintedView.mode===mode && paintedView.scale===scale &&
        readingView===null && pendingRefresh===null && !wheelActive && !dragPreview && !pinch && layoutActive}),
      sample: () => {
        const controls=getPickObstacles(width,height)||[];
        const labels=new Set(labelHits.map(l=>l.entity?.id));
        return {center:[...center],size:[width,viewportHeight],scale,mode,theme,
          controls:controls.map(({left,right,top,bottom})=>({left,right,top,bottom})),
          named:capitalMarkers.filter(m=>m.named && labels.has(m.entity.id)).map(m=>{
            const e=m.entity, p=quotaProfile(e);
            return {id:e.id,name:e.name,world:xy(e),x:m.x,y:m.y,...(m.edgeAnchor?{edgeAnchor:m.edgeAnchor}:{}),
              rank:m.quotaRank??p?.rank,layer:m.quotaLayer??p?.layer,
              star:!!favoriteOf(e),prose:identityHas(prosePlaceIds,e)};
          })};
      }
    };`);
}

function compare(a,b) {
  const named = new Set(b.named.map(m=>m.id));
  return a.named.filter(m=>m.rank>=300).map(m=>{
    const x=b.size[0]/2+(m.world[0]-b.center[0])*b.scale;
    const y=b.size[1]/2+(m.world[1]-b.center[1])*b.scale;
    const inFrame=x>=0 && y>=0 && x<b.size[0] && y<b.size[1];
    const covered=inFrame && b.controls.some(r=>x>=r.left && x<=r.right && y>=r.top && y<=r.bottom);
    return {id:m.id,name:m.name,rank:m.rank,inFrame,covered,named:named.has(m.id)};
  });
}

async function main() {
  const gate=await startHostGate(origin);
  let browser;
  const errs=[];
  try {
    browser=await chromium.launch({executablePath:path.join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
      headless:true,args:gate.chromeArgs});
    const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:layout==='mobile',
      hasTouch:layout==='mobile',locale:'zh-CN',serviceWorkers:'block'});
    const writes=new Map([['living-japan-board-selection.json',Buffer.from(JSON.stringify({boardId:'japan'}))]]);
    const installed=JSON.parse(fs.readFileSync(path.join(packDir,'living-japan-region-packs.json')));
    assert.equal(installed.packages.metro.installed.version,'SDQ20261206.1');
    await c.route('**/api/files/upload',r=>{
      const {name,data}=r.request().postDataJSON(); writes.set(name,Buffer.from(data,'base64'));
      return r.fulfill({json:{path:'/user/files/'+name}});
    });
    await c.route('**/api/settings/save',r=>r.fulfill({json:{ok:true}}));
    await c.route('**/user/files/**',r=>{
      const name=path.basename(new URL(r.request().url()).pathname);
      if(writes.has(name)) return r.fulfill({body:writes.get(name)});
      if(name==='living-japan-region-packs.json' || /^living-japan-pack-[0-9a-f]+\.json\.gz$/.test(name)) {
        const file=path.join(packDir,name);
        if(fs.existsSync(file)) return r.fulfill({path:file});
      }
      if(/^living-japan-/.test(name)) return r.fulfill({status:404,body:''});
      return r.continue();
    });
    await c.route('**/Living-Japan/src/national-map.js*',async r=>{
      const reply=await r.fetch({headers:{'cache-control':'no-cache'}});assert.equal(reply.status(),200);
      await r.fulfill({response:reply,body:observe(await reply.text())});
    });
    const page=await c.newPage();
    page.on('pageerror',e=>errs.push(e.message));
    page.setDefaultTimeout(20000);
    assert.equal((await (await page.goto(origin+'/__lj28_transport_check__')).json()).isolated,true);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('#living-japan-open').click({timeout:90000});
    const quit=page.locator('#living-japan-workflow-tour[open] [data-workflow-role-exit]');
    await quit.waitFor({state:'visible',timeout:20000});
    await quit.click();
    await page.locator('#living-japan-workflow-tour[open]').waitFor({state:'hidden'});
    await page.evaluate(async l=>{const b=await LivingJapanReady;await b.open({offerTour:false});await b.setLayout(l);},layout);
    await page.waitForFunction(()=>[...document.querySelectorAll('#living-japan-viewport iframe')].some(n=>n.offsetWidth && n.contentWindow?.LivingJapanView),null,{timeout:60000}).catch(async error=>{
      console.error(await page.locator('dialog[open],#living-japan-viewport').allInnerTexts(),errs);
      throw error;
    });
    const f=await (await page.locator('#living-japan-viewport iframe:visible').first().elementHandle()).contentFrame();
    await f.evaluate(async()=>{await LivingJapanView.ui.showPage('map');await LivingJapanView.modules.map.setFullMap(true);});
    const themeButton=f.locator('#themeButton:visible,button[title^="切换明暗"]:visible').first();
    if(await f.locator('body').getAttribute('data-theme')!==theme) await themeButton.click();
    const card=f.locator('[data-lj-map="collapse-card"]:visible,#dockToggle:visible').first();
    if(await card.count() && await card.getAttribute('aria-expanded')==='false') await card.click();
    const camera={center:[613.5365,457.1977],scale:.45,mode:'detail'};
    await f.waitForFunction(()=>window.__map47);
    if(scenario!=='tokyo') camera.center=await f.evaluate(id=>__map47.position(id),scenario);
    camera.center=await f.evaluate(cam=>__map47.align(cam.center,cam.scale),camera);
    await f.evaluate(async cam=>{const {ui,modules}=LivingJapanView;await modules.map.suspendLayout();
      ui.state.mapView={...ui.state.mapView,...cam,selectedId:null,outlineId:null,regionCode:'metro',viewHistory:[]};
      await modules.map.activateLayout();await modules.map.render();
    },camera);
    async function settle(scale,mode) {
      await f.waitForFunction(input=>{const v=window.__map47?.view();return v?.ready && v.mode===input.mode && Math.abs(v.scale-input.scale)<.007;},
        {scale,mode},{timeout:50000});
      await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    }
    await settle(.45,'detail');
    const version=await page.evaluate(async()=> (await (await fetch('/scripts/extensions/third-party/Living-Japan/manifest.json')).json()).version);
    const report={version,region:installed.packages.metro.installed.version,layout,theme,scenario,viewport:{width,height},
      panel:await card.count()?await card.getAttribute('aria-expanded'):null,frames:[],transitions:[],hierarchy:[],errors:errs};
    if(layout==='desktop') assert.equal(report.panel,'true','东京取景须打开地点面板');
    function save(){fs.writeFileSync(path.join(out,pref+'.json'),JSON.stringify(report,null,1)+'\n');}
    const plus=f.locator('[data-lj-map="zoom-in"]:visible').first();
    for(const scale of scales) {
      if(scale===4) {
        const rect=await f.locator('.lj-map-surface canvas:visible').first().boundingBox();
        const s=await f.evaluate(()=>__map47.sample());
        const focus=await f.evaluate(()=>__map47.focus());
        await page.mouse.move(rect.x+focus.x*rect.width/s.size[0],rect.y+focus.y*rect.height/s.size[1]);
        for(const target of [Math.sqrt(2.9*4),4]) {
          const prev=await f.evaluate(()=>__map47.view().scale);
          await page.mouse.wheel(0,-400*Math.log(target/prev));
          await f.waitForFunction(p=>Math.abs(__map47.view().scale-p)>.01,prev);
        }
      } else if(scale!==.45) await plus.click();
      await settle(scale,'detail');
      const snap=await f.evaluate(()=>__map47.sample());
      assert.equal(snap.theme,theme);
      assert.ok(snap.named.length,'画布必须有可点击且带名称的实际地点');
      if(report.frames.length) report.transitions.push(compare(report.frames.at(-1),snap));
      report.frames.push(snap);save();
      if(layout==='desktop' && theme==='day' && scenario==='tokyo') {
        await page.screenshot({path:path.join(out,'东京选材-'+scale+'x.png')});
      }
    }
    async function chooseMode(mode,scale) {
      const modeButton=f.locator('[data-map-mode="'+mode+'"]:visible').first();
      if(await modeButton.count()) await modeButton.click();
      else {
        const cycle=f.locator('[data-lj-map="mode-cycle"]:visible,[data-map-mode-cycle]:visible').first();
        for(let i=0;i<4 && (await f.evaluate(()=>__map47.view().mode))!==mode;i++) await cycle.click();
      }
      await settle(scale,mode);
    }
    report.inheritance=[[],[]];
    for(const cam of [...report.frames].reverse()) {
      if(cam!==report.frames.at(-1)) {
        await f.evaluate(async ({center,scale})=>{const {ui,modules}=LivingJapanView;await modules.map.suspendLayout();
          ui.state.mapView={...ui.state.mapView,mode:'map',center,scale,regionCode:'metro',selectedId:null,outlineId:null};
          await modules.map.activateLayout();await modules.map.render();
        },cam);
      }
      const layers=[];
      for(const mode of ['map','detail','ultra']) {
        await chooseMode(mode,cam.scale);
        const view=await f.evaluate(()=>__map47.sample());
        assert.ok(Math.hypot(view.center[0]-cam.center[0],view.center[1]-cam.center[1])<.02,'切档必须保持同一镜头');
        layers.push(view.named.filter(m=>m.rank!=null).map(m=>m.id));
      }
      report.hierarchy.push({scale:cam.scale,center:cam.center,stage:layers[0],selection:layers[1],survey:layers[2]});
      for(let i=0;i<2;i++) report.inheritance[i].push(...layers[i].filter(id=>!layers[i+1].includes(id)).map(id=>[cam.scale,id]));
      save();
    }
    report.illegal=report.frames.flatMap(s=>s.named.filter(m=>excluded.includes(m.id)).map(m=>[s.scale,m.name]));
    report.lost=report.transitions.map((rows,i)=>({scale:scales[i+1],items:rows.filter(m=>m.inFrame && !m.covered && !m.named)}));
    save();console.log(JSON.stringify({viewport:pref,marks:report.frames.map(s=>s.named.length),lost:report.lost.map(x=>x.items.length),inheritance:report.inheritance.map(x=>x.length),illegal:report.illegal.length,errors:errs}));
    if(version==='20261206.2') {
      assert.deepEqual(report.illegal,[],'禁入行业出现在选材地图');
      assert.deepEqual(report.inheritance,[[],[]],'同一视野从舞台到选材再到全览应保留已画地点');
      assert.deepEqual(errs,[],'酒馆页面发生未捕获的异常');
      const lostCore=report.lost.flatMap(f=>f.items.filter(m=>m.rank>=500).map(m=>[f.scale,m.id,m.name]));
      assert.deepEqual(lostCore,[],'放大后仍在可见地图中的有稿收藏地标必须保留');
    }
  } finally {await browser?.close();await gate.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
