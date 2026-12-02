import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createBaselineEngine} from '../src/baseline.js';
import {storyDatesIn} from '../src/story-time-nodes.js';
import {createSharedMaterials} from '../src/shared-materials.js';
import {matchPlaceExclusiveEntry} from '../src/place-exclusive-entries.js';
import {materialCalendarPhase} from '../src/material-leaf-import.js';
import {calendarForecast,enabledCalendarEvents} from '../ui/story-calendar.js';
import {diagnosticWording} from '../ui/diagnostic-reasons.js';

const load=async file=>JSON.parse(await readFile(new URL('../data/'+file,import.meta.url),'utf8'));
const [base,places,events,rules]=await Promise.all([
  load('empty-runtime.json'),load('materials/japan-metro-places-SDQ20261130-v4.json'),
  load('materials/japan-ev-SDQ20261126.4.json'),load('../scripts/japan-event-review.json'),
]);
const terms=createSharedMaterials({mapId:'japan',bundledRelease:events,transportFor:()=>({read:async()=>null})});
await terms.load();
const engine=createBaselineEngine({...base,usesOfficialJapanEvents:true,sharedMaterials:terms.registration()});
const settings=engine.normalizeSettings({});

test('混写日期和多时点使用同一套年月日，交通注释只保留终点',()=>{
  for(const text of ['2013年十一月 18日','２０１３ 年 １１ 月 十八日','二零一三年十一月十八日','二千零一十三年11月18号']){
    const date=engine.parseDateState(text);
    assert.deepEqual([date.year,date.month,date.day,date.weekday],[2013,11,18,1],text);
    assert.deepEqual(storyDatesIn(text+'，十一月二十日')[0].slice(1,4),['2013','11','18']);
  }
  assert.equal(engine.parseDateState('路口有十一家店'),null);
  const messages=[{is_user:true,mes:'2013年十一月 18日 下午五点 <!--traffic info： 从 一月一日商店处出发 步行，至 上野恩赐公园（目的地），所需时间约31分钟 -->'}];
  for(const layer of ['TN','EX','IN','EV']){
    const text=engine.collectChannelEntries(messages,layer,4,'preview',settings)[0].text;
    assert.equal(text.includes('一月一日'),false);
    assert.equal(text.includes('31分钟'),false);
    assert.equal(text.includes('上野恩赐公园'),layer!=='TN');
  }
});

test('每月缘日只在签收日期匹配，普通时段和剧情关键词不会涂满月历',()=>{
  for(const [id,days] of [['06CF5',[1,15,28]],['08UAB',[4,14,24]],['0AWOT',[28]],['0BHMH',[20,21]],['0F0FU',[13]]]){
    const entry=places.places.find(p=>p.id===id).exclusiveEntries[0];
    const matches=Array.from({length:31},(_,i)=>i+1).filter(day=>matchPlaceExclusiveEntry(entry,{date:{year:2013,month:5,day},clockEndpoint:{hour:10,minute:0}}).matched);
    assert.deepEqual(matches,days);
  }
  const e=places.places.find(p=>p.id==='064DS');
  const month={year:2013,month:12,day:11},forecast=calendarForecast({month,anchor:month,events:enabledCalendarEvents(engine,settings,e),entries:e.exclusiveEntries,calendarSegments:engine.data.calendarSegments});
  assert.deepEqual(forecast.marks.get('2013-12-21'),['local']);
  assert.ok(forecast.marks.get('2013-12-22').includes('annual'));
  assert.ok(forecast.marks.get('2013-12-22').includes('local'));
  assert.deepEqual(forecast.marks.get('2013-12-20'),['notice']);
  assert.equal(forecast.marks.has('2013-12-11'),false);
});

test('国立天文台日本时历表约束已知年份；无年份与表外沿用原件范围',()=>{
  for(const [id,month,days] of [['F1JXY098B',3,[21,20,20]],['FIZVXVHOV',9,[24,23,23]],['FH4IB765Z',12,[23,22,22]]]){
    const calendar=events.fragments.find(f=>f.id===id).calendar;
    for(const [i,year] of [1951,2013,2050].entries()){
      const actual=[19,20,21,22,23,24].filter(day=>materialCalendarPhase(calendar,{date:{year,month,day}}));
      assert.deepEqual(actual,[days[i]]);
    }
    for(const year of [null,2090]){
      const actual=[19,20,21,22,23,24].filter(day=>materialCalendarPhase(calendar,{date:{year,month,day}}));
      assert.deepEqual(actual,[calendar.start.day,calendar.additionalDates[0].start.day]);
    }
  }
});

test('真实缘日诊断区分每月日期与时段，命中后注明两种条件',()=>{
  const place=places.places.find(p=>p.id==='06CF5'),entry=place.exclusiveEntries[0];
  const reason=(day,hour)=>{
    const match=matchPlaceExclusiveEntry(entry,{date:{year:2013,month:5,day},clockEndpoint:{hour,minute:0}});
    return diagnosticWording({status:match.matched?'injected':'unmet',kind:'exclusive',originName:place.name,
      evidence:{attached:true,conditions:entry.conditions,conditionReason:match.reason}}).reason;
  };
  assert.match(reason(2,12),/每月1、15、28日才会触发/);
  assert.match(reason(1,12),/日期与时段条件/);
  assert.doesNotMatch(reason(1,23),/每月/);
  assert.match(reason(1,23),/\d\d:\d\d–\d\d:\d\d才会触发/);
});

test('浅草羽子板市在没有未来天气预报时仍按12月17至19日列红点',()=>{
  const place={id:'test',name:'上野恩赐公园',adminPath:['东京都','台东区']},month={year:2013,month:12,day:11};
  const event=enabledCalendarEvents(engine,settings,place).find(row=>row.sourceId==='FTHULYVL5');
  assert.ok(event);
  const thirteen=enabledCalendarEvents(engine,settings,place).find(row=>row.title==='十三参拜');
  assert.ok(thirteen.annual && thirteen.priority===1);
  for(const story of [{},{weather:{type:'rain'}}]){
    const forecast=calendarForecast({month,anchor:month,story,events:[event]});
    assert.deepEqual([...forecast.dots],['2013-12-17','2013-12-18','2013-12-19']);
    assert.deepEqual(forecast.marks.get('2013-12-17'),['festival']);
  }
});

test('官方节庆原件与发布条件的预热、尾期及赛事新旧档一致',()=>{
  const byName=new Map(rules.map(r=>[r.name,r])), byId=new Map(events.categories.map(c=>[c.id,c.name]));
  const registered=new Map(Object.values(engine.data.materialLibrary.fragments).map(f=>[f.officialEventSourceId,f]));
  for(const f of events.fragments){
    const reviewed=byName.get(byId.get(f.categoryId));
    if(!f.calendar?.start || !reviewed)continue;
    assert.equal(f.calendar.leadDays || 0,reviewed.lead,f.title);
    assert.equal(f.calendar.tailDays || 0,0,f.title);
    assert.equal(registered.get(f.id).calendar.tailDays,0,f.title);
  }
  for(const id of ['FE3066SG2','FBGEI9UBB','F2M2OLQAM','F8V9XQ0GW']){
    assert.equal(events.fragments.find(f=>f.id===id).calendar.additionalDates?.length || 0,0);
    assert.deepEqual(registered.get(id).calendar.additionalDates,[]);
  }
});
