'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const [layout='mobile',phase='after',folder]=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const photos=process.argv.includes('--photos');
const out=path.resolve(folder||'docs/轮次交接/assets/round29');
const old=phase==='before',mobile=layout==='mobile';
// Replay the two intermediate Round 29 files from --before-dir=... or LJ_HEADING_BEFORE.
const saved=process.argv.find(a=>a.startsWith('--before-dir='))?.slice(13) || process.env.LJ_HEADING_BEFORE;
const summaryOnly=process.argv.includes('--summary');
if(old && !saved && !summaryOnly)throw Error('请用 --before-dir=目录 指向 Round 29 楼单改动前的 national-map.js 和 runtime.css。');
const read=n=>fs.readFileSync(path.resolve(saved,n));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const probe=require('./capital-member-picks.cjs'), original=probe.instrument;
process.env.LJ_PAINT_BASELINE_REF ||= '9854e2e';
process.argv=[process.execPath,path.resolve('scripts/audit-capital-paint.cjs'),'after',out,'--matrix='+layout,'--view-back','--map-members','--round29-matrix'];
probe.instrument=source=>original(old?read('national-map.js').toString('utf8'):source).replace('window.__memberXY=',`
  window.__dirHit=(x,y)=>{const h=hit([x,y]);return h?.id||h?.capitalPickList?.map(r=>r.id)};
  window.__dirState=()=>({selected:selected?.id||null,parent:pickState?.parent?.id,kind:pickState?.kind,ready:pickState?.status});
  window.__dirLong=async()=>{const candidates=new Map();for(const term of ['大楼','三井','购物中心','百货','酒店']){
    const pool=await catalog.search(term,{regionCode:'13',limit:140});
    for(const item of pool)if(item.kind==='facility' && item.name?.length>=12)candidates.set(item.id,item);
  } const out=[];for(const row of [...candidates.values()].sort((a,b)=>b.name.length-a.name.length).slice(0,35)){
    const record=await catalog.mapDirectChildren(row);if(record?.members.length)out.push([row.id,row.name,record.members.length]);if(out.length===4)break;
  }return out;};
  window.__dirReview=async id=>{const parent=await catalog.resolve(id);return showCapitalFacilityList(parent,[width/2,viewportHeight/2]);};
  window.__memberXY=`);
probe.measure=async({page,f,aim,setFull,modules})=>{
  const file=path.join(out,'楼内归属与实际画布.json');
  const run={layout,phase,method:old?'8964 正式资料与宿主，回放 Round 29 本轮调整目录标题前保存的两份对应文件，不代表 .8 整套版本':'8964 当前安装的正式地图与样式，Chromium 隔离存档',viewport:page.viewportSize(),map:old?hash(read('national-map.js')):modules['src/national-map.js'],css:old?hash(read('runtime.css')):modules['ui/runtime.css'],steps:[]};
  function save(){const r=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
    ((r.directoryHeading||={})[layout]||={})[phase]=run;fs.writeFileSync(file,JSON.stringify(r,null,1)+'\n');}
  if(old){
    await page.route('**/ui/runtime.css?heading-reference',route=>route.fulfill({contentType:'text/css',body:read('runtime.css')}));
    await f.evaluate(()=>new Promise((done,fail)=>{const link=[...document.querySelectorAll('link[rel=stylesheet]')].find(l=>l.href.includes('/runtime.css'));link.addEventListener('load',done,{once:true});link.addEventListener('error',fail,{once:true});link.href=link.href.split('?')[0]+'?heading-reference';}));
  }
  const sheet=f.locator('.lj-map-pick-list:visible').last(),cv=f.locator('.lj-map-surface canvas:visible').first();
  const click=n=>n[mobile?'tap':'click']({timeout:4000});
  async function ready(){await f.waitForFunction(()=>__dirState().ready==='ready'&&document.querySelector('.lj-map-pick-items'),{},{timeout:7500});}
  async function close(){if(await sheet.isVisible())await click(sheet.locator('.lj-map-pick-close'));}
  async function snap(label){
    const s=await sheet.evaluate(root=>{
      const title=root.querySelector('.lj-map-pick-title'),name=root.querySelector('.lj-map-pick-title-name'),count=root.querySelector('.lj-map-pick-title-count');
      const rect=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(x=>Math.round(x*100)/100);};
      const range=document.createRange();range.selectNodeContents(name);
      const head=rect(title),glyphs=[...range.getClientRects()].map(r=>[r.left,r.top,r.right,r.bottom]);
      const blocks=[name,title,...[root.querySelector('.lj-map-pick-head'),root]].filter(Boolean);
      const clippedX=blocks.filter(n=>getComputedStyle(n).display!=='inline'&&['hidden','clip','scroll','auto'].includes(getComputedStyle(n).overflowX))
        .some(n=>{const b=rect(n);return glyphs.some(r=>r[0]<b[0]-1||r[2]>b[2]+1);});
      const header=rect(root.querySelector('.lj-map-pick-head'));
      const actions=[...root.querySelectorAll('.lj-map-pick-head button')].map(e=>[e.dataset.focusKey,e.textContent.trim(),rect(e)]);
      return {state:__dirState(),kind:root.dataset.kind,title:name.textContent,count:count?.textContent||'',lines:glyphs.length,
        clipped:clippedX||glyphs.some(r=>r[1]<header[1]-1||r[3]>header[3]+1),glyphs,clippedX,
        nameStyle:getComputedStyle(name).fontFamily,heading:head,header:rect(root.querySelector('.lj-map-pick-head')),actions,
        current:[...root.querySelectorAll('[aria-current="true"]')].map(n=>n.closest('.lj-map-pick-row')?.dataset.id||'title'),
        ticks:[...root.querySelectorAll('.lj-map-pick-current')].map(n=>[n.textContent,n.closest('.lj-map-pick-row')?.dataset.id||'title']),
        focus:document.activeElement?.dataset.focusKey||document.activeElement?.tagName,
        rows:[...root.querySelectorAll('.lj-map-pick-row')].map(n=>({id:n.dataset.id,star:!!n.querySelector('[data-place-mark=favorite],[data-place-mark=both]'),children:n.querySelector('.lj-map-pick-members')?.textContent})),scroll:root.querySelector('.lj-map-pick-items')?.scrollTop};
    });
    run.steps.push({label,...s});save();return s;
  }
  async function tap(pos){
    const box=await cv.boundingBox(),w=await f.evaluate(()=>__memberMap().w);
    const factor=box.width/w,x=box.x+pos[0]*factor,y=box.y+pos[1]*factor;
    await(mobile?page.touchscreen.tap(x,y):page.mouse.click(x,y));
  }
  async function at(id){await close();const center=await f.evaluate(k=>__memberXY(k),id);await aim({mode:'ultra',center,scale:620,viewHistory:[]});
    return f.evaluate(id=>{const m=__memberMap().markers.find(r=>r.id===id);return m&&__dirHit(m.x,m.y)===id?[m.x,m.y]:null;},id);}
  async function openBuilding(id){const pos=await at(id);if(!pos)return false;await tap(pos);
    await page.waitForTimeout(350);
    if(old && !await sheet.isVisible()){
      await f.evaluate(id=>__dirReview(id),id);(run.previousHeadingSetup||=[]).push('实点母体后，通过旧正式渲染入口打开原清单 '+id);
    }
    await ready();return true;}
  async function children(id){await click(sheet.locator('[data-focus-key="members-'+id+'"]'));await ready();await f.waitForFunction(id=>__dirState().parent===id,id);}
  async function choose(id){await click(sheet.locator('[data-focus-key="entity-'+id+'"]'));await f.waitForFunction(id=>__memberMap().view.selectedId===id&&__inspectView().ready,id);await page.waitForTimeout(350);}
  async function members(){const pos=await f.evaluate(()=>{const g=__memberMap().groups.find(g=>g.chip&&g.ids.includes('04DV7')&&g.ids.includes('04H1C'));return [g.x,g.y];});await tap(pos);await ready();}
  try{
    await setFull(true);
    const history=JSON.parse(fs.readFileSync(path.join(out,'同址清单五时刻与焦点栏.json'),'utf8')).after;
    const example=history.find(x=>x.layout==='desktop' && x.full && x.form==='collapsed');
    if(photos) {
      assert.equal(layout,'desktop');assert.ok(!old);
      await aim({mode:'ultra',scale:620,center:example.camera.center,viewHistory:[]});
      await members();await choose('04H1C');
      const selected=await f.evaluate(()=>__memberMap().view);
      await page.screenshot({path:path.join(out,'银座-已选定店铺.png')});
      await members();
      const rows=await sheet.locator('.lj-map-pick-row').evaluateAll(ns=>ns.map(n=>[n.dataset.id,n.querySelector('.lj-map-pick-current')?.textContent||null]));
      assert.deepEqual(rows,[['04DV7',null],['04H1C','✓ 当前']]);
      await page.screenshot({path:path.join(out,'银座-正在挑店.png')});
      const r=JSON.parse(fs.readFileSync(file,'utf8'));
      r.directoryHeading.photos={map:run.map,css:run.css,viewport:run.viewport,source:example.camera,selected:{id:selected.selectedId,center:selected.center,scale:selected.scale},rows};
      fs.writeFileSync(file,JSON.stringify(r,null,1)+'\n');return;
    }
    assert.ok(await openBuilding('0484Z'),'银座三越应有真实可点母楼圆标');
    const top=await snap('实点银座三越：母楼已选');
    assert.equal(top.state.selected,'0484Z');
    if(!old){assert.deepEqual(top.current,['title']);assert.ok(top.count.includes('下辖'));assert.ok(!top.actions.some(a=>a[0]==='self'));}
    const child='04850';
    const target=sheet.locator('[data-focus-key="members-'+child+'"]');
    for(let i=0;i<12&&!await target.count();i++){await click(sheet.locator('[data-page-step="1"]'));await ready();}
    await children(child);const nested=await snap('真实下钻银座Terrace，焦点首行并非已选');
    assert.equal(nested.state.selected,'0484Z');
    if(!old){assert.equal(nested.current.length,0);assert.ok(nested.actions.some(a=>a[0]==='self'));assert.equal(nested.focus,'entity-'+nested.rows[0].id);}
    await click(sheet.locator('[data-focus-key="back"]'));await ready();await f.waitForFunction(()=>__dirState().parent==='0484Z');
    const returned=await snap('返回原母楼及上一级所在页');assert.ok(returned.rows.some(r=>r.id===child));
    await children(child);const leaf='04852';await choose(leaf);
    // Inspect the formal directory retaining the real child's selection; spatially reselecting its parent intentionally changes selection.
    await f.evaluate(id=>__dirReview(id),child);await ready();
    const active=await snap('实点子店后按原父目录查阅：保留子店选择的目录夹具');
    if(!old){assert.deepEqual(active.current,[leaf]);assert.equal(active.focus,'entity-'+leaf);assert.ok(active.ticks.some(r=>r[1]===leaf));}
    await click(sheet.locator('[data-focus-key="self"]'));await f.waitForFunction(id=>__memberMap().view.selectedId===id,child);
    run.selectedParent=await f.evaluate(()=>__memberMap().view.selectedId);save();
    const former=JSON.parse(fs.readFileSync(file,'utf8')).directoryHeading?.[layout]?.before;
    const long=old||!former?.longCandidates ? await f.evaluate(()=>__dirLong()) : former.longCandidates;
    run.longCandidates=long;save();
    for(const [id] of long){if(!await openBuilding(id))continue;await snap('实点长正式楼名');break;}
    if(!run.steps.some(s=>s.label==='实点长正式楼名')&&long.length){
      await close();await f.evaluate(id=>__dirReview(id),long[0][0]);await ready();await snap('正式长楼名：同一正式弹层视图夹具');
    }
    await close();
    const gpos=!mobile&&layout==='desktop' ? example.camera.center : await f.evaluate(()=>__memberXY('04DV7'));
    await aim({mode:'ultra',scale:620,center:gpos});
    await members();const plain=await snap('真实同址开单未选，键盘首行');if(!old)assert.deepEqual(plain.current,[]);
    await choose('04H1C');await page.waitForTimeout(350);
    await members();const picked=await snap('实际选择同址第二家再打开');
    assert.deepEqual(picked.current,['04H1C']);if(!old)assert.deepEqual(picked.ticks.map(t=>t[1]),['04H1C']);
    if(!old) {
      await choose('04DV7');
      const favorite=f.locator('[data-lj-map="toggle-favorite"]:visible').first();
      if(!await favorite.count()){
        const toggle=f.locator('[data-lj-map="collapse-card"]:visible,[data-lj-map="collapse-dock"]:visible').first();
        await click(toggle);
      }
      await click(favorite);await page.waitForTimeout(300);
      await members();await choose('04H1C');await members();const starred=await snap('收藏第一家，真实选择第二家');
      assert.deepEqual(starred.rows.filter(r=>r.star).map(r=>r.id),['04DV7']);assert.deepEqual(starred.current,['04H1C']);
      await close();
      const center=await f.evaluate(()=>__memberXY('06HNE'));
      await aim({mode:'ultra',scale:155,center,viewHistory:[]});
      const p=await f.evaluate(()=>{const m=__memberMap().markers.find(m=>m.id==='06HNE');return m&&[m.x,m.y];});
      assert.ok(p);await tap(p);await ready();
      const viewport=sheet.locator('.lj-map-pick-items');
      const geometry=await viewport.evaluate(n=>[...n.querySelectorAll('.lj-map-pick-row')].map(row=>{
        const name=row.querySelector('.lj-map-pick-name'),range=document.createRange(),t=name.lastChild;
        range.setStart(t,t.length-1);range.setEnd(t,t.length);
        const b=name.getBoundingClientRect(),suffix=range.getBoundingClientRect(),r=row.getBoundingClientRect();
        const tailSeen=suffix.left>=b.left-1 && suffix.right<=b.right+1 && suffix.top>=b.top-4 && suffix.bottom<=b.bottom+4;
        const action=row.querySelector('.lj-map-pick-members'),actionBox=action?.getBoundingClientRect();
        const top=actionBox&&document.elementFromPoint((actionBox.left+actionBox.right)/2,(actionBox.top+actionBox.bottom)/2);
        return {id:row.dataset.id,text:name.textContent,suffix:t.textContent.slice(-5),height:r.height,inkHeight:b.height,lineHeight:parseFloat(getComputedStyle(name).lineHeight),tailSeen,
          arrow:action?.textContent,arrowHit:!!action&&action.contains(top),overflow:name.scrollHeight-name.clientHeight};}));
      run.toyosuRows=geometry;save();
      assert.deepEqual(geometry.map(row=>row.id).sort(),['06HNF','06HNI']);assert.ok(geometry.every(row=>row.tailSeen && row.arrowHit));
      await children('06HNI');
      const lastRow=sheet.locator('.lj-map-pick-items .lj-map-pick-row').last(),lastId=await lastRow.getAttribute('data-id');
      await lastRow.scrollIntoViewIfNeeded();
      run.directoryEnd=await viewport.evaluate(n=>({scroll:n.scrollTop,total:n.scrollHeight,height:n.clientHeight,first:n.firstElementChild.dataset.id,last:n.lastElementChild.dataset.id}));
      await click(lastRow.locator('.lj-map-pick-choice'));
      await f.waitForFunction(id=>__memberMap().view.selectedId===id,lastId);
      run.lastRealChildSelected=await f.evaluate(()=>__memberMap().view.selectedId);save();
    }
    run.passed=true;save();
  }catch(e){run.failure=String(e.message).slice(0,1200);save();throw e;}
};
if(summaryOnly){
  const file=path.join(out,'楼内归属与实际画布.json'),r=JSON.parse(fs.readFileSync(file,'utf8')),h=r.directoryHeading;
  const old=h.mobile.before,results={};
  old.method='8964 正式资料与当次宿主，回放 Round 29 本轮调整楼目录之前的两份原样文件，不代表 .8 整套版本。';
  for(const layout of ['mobile','portrait','desktop']){
    const v=h[layout].after;assert.ok(v.passed);
    v.method='8964 正式程序与资料；浏览器隔离个人存档。手机用 Chromium 390×844 触控模拟。';
    const long=v.steps.find(s=>s.title.includes('Prince')),star=v.steps.find(s=>s.label.startsWith('收藏第一家'));
    assert.ok(long && !long.clipped);assert.deepEqual(star.current,['04H1C']);assert.deepEqual(star.rows.filter(r=>r.star).map(r=>r.id),['04DV7']);
    assert.ok(v.toyosuRows.every(row=>row.tailSeen&&row.arrowHit));assert.equal(v.lastRealChildSelected,'06HOC');
    results[layout]={selectedMother:v.steps[0].current,firstFocused:v.steps[0].focus,nestedCurrent:v.steps[1].current,
      secondChildCurrent:v.steps.find(s=>s.label.includes('实点子店')).current,star:star.rows.filter(row=>row.star).map(row=>row.id),checked:star.current,
      longName:long.title,longLabelClipped:long.clipped,memberRows:v.toyosuRows.map(row=>[row.id,row.height,row.tailSeen,row.arrowHit]),reachedLastMember:v.lastRealChildSelected};
  }
  h.summary={reference:{archive:'工程历史文件_旧_如非必要勿动/20261204_R29_楼单改动前对照',files:['national-map.js','runtime.css'],comparison:'同宿主程序回放轮中旧标题与样式，非 .8 整包。脚本 before 的 --before-dir 接受两个原件所在目录。',oldLongVenueClipped:old.steps.find(s=>s.title.includes('Prince')).clipped},results};
  fs.writeFileSync(file,JSON.stringify(r,null,1)+'\n');
}else require('./audit-capital-paint.cjs');
