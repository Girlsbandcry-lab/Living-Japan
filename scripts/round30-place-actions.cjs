'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const h = require('./full-flow-map-check.cjs');

// Order is a closed trip. Each stop is appended, then used once at either end of a departure.
const stops = [
  ['0F081','东京·港区','独立街店'], ['04CL6','东京·中央区','有稿母楼'],
  ['04CK4','东京·中央区','小生活带'], ['0481J','东京·中央区','大生活带'], ['0EHVW','东京·中央区','与上层生活带同名的街坊'],
  ['06HNE','东京·江东区','综合体'], ['06HNI','东京·江东区','综合体内的母楼'],
  ['06HNJ','东京·江东区','两层母楼内的书店'], ['07TL8','东京·涩谷区','百货内的专门店'],
  ['03MD4','千叶·袖浦市','郊外景区'], ['03MD5','千叶·袖浦市','景区内的面包店'],
  ['02Y5Y','千叶·成田市','寺院'], ['02Y66','千叶·成田市','表面名自带寺院名称的总门'], ['00XXL','埼玉·饭能市','主题公园'],
  ['00XXM','埼玉·饭能市','园内小店'], ['0F0DL','埼玉·饭能市','独立街店'],
  ['0CEY1','神奈川·横滨市','小生活带'], ['0DUAX','神奈川·小田原市','商业母楼'],
  ['0DUB0','神奈川·小田原市','综合体嵌套子店'],
  ['02XG0','千叶·成田市','机场、航站楼、卫星楼与楼层内餐馆'],
  ['03XAM','东京·千代田区','塔楼、商场与美食区内的拉面店'],
  ['03JLX','千叶·浦安市','海洋乐园深层游乐设施'],
];
const dir = path.resolve('docs/轮次交接/assets/round30');
const only = process.env.LJ_ACTION_SAMPLE;
const output = only ? path.join(require('node:os').tmpdir(), 'lj30-sample.json') : path.join(dir,'多地区追加与出发.json');
const date = '2021年11月20日 下午5点 大雪';
const result = {host:'8964',date,places:[],routes:[],failures:[]};
const prompts = new Map();
const hash = text => createHash('sha256').update(text).digest('hex');
const cmd = id => '[data-lj-map="' + id + '"]';
function save() { fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(output, JSON.stringify(result,null,2)+'\n'); }
async function snapshot(id) {
  return h.page.evaluate(async id=>{
    const {catalog} = await window.LivingJapanReady;
    const row = await catalog.resolve(id);
    if (!row?.name) throw Error('正式目录缺少 '+id);
    const ancestors = [], seen = new Set([id]);
    let current = row;
    while(current) {
      const edges = (current.related||[]).filter(e=>e.kind==='within');
      const edge = edges.find(e=>e.membershipKind==='facility_member') || edges[0];
      if (!edge || seen.has(edge.id)) break;
      current = await catalog.resolve(edge.id);
      if (!current?.name) break;
      seen.add(current.id); ancestors.unshift({id:current.id,name:current.name});
      if (current.kind==='life_area') break;
    }
    const admin = [];
    for(const ref of row.adminPath||[]) {const item = await catalog.resolve(ref.id||ref); if(item?.name) admin.push(item.name);}
    return {id,name:row.name,kind:row.kind,admin,ancestors,children:Math.max(row.childCount||0,new Set((row.related||[]).filter(e=>e.kind==='contains').map(e=>e.id)).size)};
  },id);
}
async function rowFor(stop) {
  const query = h.f.locator('[data-map-query]:visible').first();
  await query.fill(stop.name);
  const row = h.f.locator('[data-map-search-row="'+stop.id+'"]:visible').first();
  await row.waitFor({timeout:35000});
  return row;
}
async function preview(stop, action) {
  const started=Date.now();
  const response = await h.page.evaluate(async()=>{
    const bridge=await window.LivingJapanReady;
    const r=await bridge.session.preview();
    if(!r) throw Error('草稿诊断被另一次刷新中断');
    return {prompt:r.prompt,packageIds:r.packageIds,direct:r.diagnostics.placeMatch?.directPlaceIds||[],
      previewInput:r.diagnostics.previewInput,
    };
  });
  const text=response.prompt, digest=hash(text);
  const summary={direct:response.direct,packageIds:response.packageIds,promptHash:digest,characters:text.length,
    layerNames:text.split('\n').filter(x=>x.startsWith('## ')),elapsedMs:Date.now()-started};
  if (!response.direct.includes(stop.id) || response.previewInput!=='draft' || !text.includes('<background_element>'))
    result.failures.push({action,id:stop.id,direct:response.direct,source:response.previewInput,chars:text.length});
  if(!prompts.has(digest)) prompts.set(digest,text);
  return summary;
}
async function clickAndRead(node) {
  const composer = h.page.locator('#send_textarea');
  await composer.fill(date+'\n');
  await node.click();
  await h.page.waitForFunction(before=>document.querySelector('#send_textarea').value.trim()!==before, date,{timeout:20000});
  return (await composer.inputValue()).slice(date.length).trim();
}
async function main() {
  await h.boot('desktop');
  const objects=[];
  for (const [id,region,level] of (only?stops.filter(x=>only.split(',').includes(x[0])):stops))
    objects.push({...await snapshot(id),region,level});
  for(const dest of objects){
    const entry={...dest}; result.places.push(entry);
    try {
      const row=await rowFor(dest);
      entry.append=await clickAndRead(row.locator(cmd('append')));
      assert.ok(entry.append.endsWith(dest.name), entry.append);
      for(const a of dest.ancestors)assert.ok(entry.append.includes(a.name),a.name+' 未进入 '+entry.append);
      if (dest.id==='02Y66') assert.equal(entry.append.split('成田山新胜寺').length,2,'寺院名应只出现一次');
      entry.activation=await preview(dest,'追加');
    } catch(e) {result.failures.push({action:'追加',id:dest.id,error:e.message.slice(0,480)});}
    save();console.log('追加',dest.id,dest.name,entry.append,JSON.stringify(entry.activation?.direct));
  }
  for(let i=0;i<objects.length;i++){
    const from=objects[i],to=objects[(i+1)%objects.length];
    const route={from:from.id,to:to.id,mode:'driving'}; result.routes.push(route);
    try {
      await (await rowFor(from)).locator(cmd('origin')).click();
      await (await rowFor(to)).locator(cmd('destination')).click();
      await h.f.locator('[data-map-query]:visible').first().fill('');
      const choices=h.f.locator(cmd('travel')+':visible');
      const ready = choices.filter({hasText:/约\s*\d+分|粗估\s*\d+分/}).first();
      try { await ready.waitFor({timeout:15000}); } catch {
        throw Error('该路线四种方式显示为 '+(await choices.allTextContents()).join(' / '));
      }
      route.alternatives=await choices.evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.mapTravel,n.innerText.replace(/\s+/g,' ').trim()])));
      const usable=['driving','public_transit','walking','bicycle'].find(mode=>/约\s*\d+分|粗估\s*\d+分/.test(route.alternatives[mode]||''));
      assert.ok(usable,'没有可用方式：'+JSON.stringify(route.alternatives));route.mode=usable;
      await h.f.locator(cmd('travel')+'[data-map-travel="'+usable+'"]:visible').first().click();
      route.draft=await clickAndRead(h.f.locator(cmd('depart')+':enabled:visible').first());
      const parsed=/^<!--traffic info： 从 (.+?)处出发 (?:驾车（或出租）|乘坐（[^）]+）|步行|骑自行车)(?:，将途经.*?)?，至 (.+?)（目的地），所需时间约(\d+)分钟(?:（含站间粗估）)? -->$/u.exec(route.draft);
      assert.ok(parsed,'路线草稿：'+route.draft);
      route.minutes=Number(parsed[3]);
      assert.equal(parsed[1], result.places.find(x=>x.id===from.id).append);
      assert.equal(parsed[2], result.places.find(x=>x.id===to.id).append);
      route.activation=await preview(to,'出发');
      if(from.id==='0F081' && to.id==='04CL6')assert.equal(route.minutes,7);
    } catch(e){result.failures.push({action:'出发',from:from.id,to:to.id,error:e.message.slice(0,480)});}
    save();console.log('出发',route.from,route.to,route.minutes,JSON.stringify(route.activation?.direct));
  }
  if(!only) fs.writeFileSync(path.join(dir,'实跑背景全文.json.gz'),require('node:zlib').gzipSync(Buffer.from(JSON.stringify(Object.fromEntries(prompts))),{level:9}));
  console.log('失败项',JSON.stringify(result.failures));assert.equal(result.failures.length,0);
}
async function timings(revision) {
  const historical=revision!=='current';
  const baseline='087ec479d392328d91bbdaeba3449d0be949a66f';
  const oldFiles=new Map();
  if(historical){
    const git=require('node:child_process').execFileSync;
    for(const name of git('git',['diff','--diff-filter=MTD','--name-only','-z',baseline,'--','src','ui','data/empty-runtime.json','manifest.json']).toString().split('\0').filter(Boolean)){
      oldFiles.set(name,git('git',['show',baseline+':'+name],{maxBuffer:32e6}));
    }
  }
  await h.boot('desktop',async context=>{
    if(!historical)return;
    await context.route(/\/Living-Japan\//i,async route=>{
      const name=decodeURIComponent(new URL(route.request().url()).pathname).split(/\/Living-Japan\//i).pop();
      const old=oldFiles.get(name); if(!old)return route.fallback();
      await route.fulfill({body:old,contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.json')?'application/json':name.endsWith('.css')?'text/css':'text/html'});
    });
  });
  const fixtures = ['0F081','04CL6','06HNJ','00XXL'];
  const samples=[];
  for(const id of fixtures){
    const stop=await snapshot(id);
    const target=await rowFor(stop);
    const appended=await clickAndRead(target.locator(cmd('append')));
    const values=await h.page.evaluate(async()=>{
      const b=await LivingJapanReady;
      const rows=[];
      const engine=b.session.engine, run=engine.runEngine, keys=['viewportRequests','viewportRecalculations','viewportSpatialFileReads','viewportCanonicalScans'];
      let runs=0;
      engine.runEngine=function(...args){runs++;return run.apply(this,args);};
      try{
        for(let repeat=0;repeat<4;repeat++){
          const before=await b.catalog.workerStats(), prior=runs, start=performance.now();
          const result=await b.session.preview();const elapsed=performance.now()-start;
          const after=await b.catalog.workerStats();
          rows.push({ms:Math.round(elapsed),engineRuns:runs-prior,chars:result.prompt.length,
            matched:result.diagnostics.placeMatch.directPlaceIds,worker:Object.fromEntries(keys.map(k=>[k,(after[k]||0)-(before[k]||0)]))});
        }
      }finally{engine.runEngine=run;}
      return {lead:engine.data.wrappers.background.top,rows};
    });
    assert.equal(values.lead.startsWith('下面是相关的'),!historical);
    samples.push({id,name:stop.name,appended,values:values.rows});
  }
  const file=path.join(dir,'提示词计时-'+(historical?'修前':'修后')+'.json');
  fs.writeFileSync(file,JSON.stringify({basis:'8964 单独浏览器会话，每处实点追加后连续诊断4次；第1次单列，后3次为热读。',revision:historical?baseline:'.10',samples},null,2)+'\n');
  console.log(file,samples.map(s=>s.values.map(x=>x.ms)));
}
(process.argv[2]==='--timing'?timings(process.argv[3]):main()).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>h.close());
