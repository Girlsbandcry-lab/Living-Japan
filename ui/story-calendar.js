import { esc } from './dom.js';
import { eventPlanningWindow, materialCalendarPhase, supersededCalendarEvents } from '../src/material-leaf-import.js';
import { evaluateConditionWindow } from '../src/material-conditions.js';
import { listPlaceExclusiveEntries } from '../src/place-exclusive-entries.js';
import { placeAdministrativeIdentity } from '../src/place-admin-context.js';
import { foldSmartKey } from '../src/smart-name-folding.js';

// LJ-R2-STORY-CALENDAR: the calendar's trial belongs only to its visible window.
const WEEK = ['周日','周一','周二','周三','周四','周五','周六'];
const PERIODS = [['清晨','06:00'],['上午','09:30'],['正午','12:00'],['下午','15:00'],['傍晚','18:00'],['深夜','23:00'],['凌晨','02:00']];
const COMMON_YEAR = 2001;
const pad = n => String(n).padStart(2,'0');
const key = d => `${d.year || ''}-${d.month}-${d.day}`;
function utc(d){
  const date=new Date(0), year=d.year || COMMON_YEAR;
  // Years beyond Date's range keep the same weekday and leap-year pattern every 400 years.
  date.setUTCFullYear(year<=270000?year:2000+year%400,d.month-1,d.day || 1);
  return date;
}
const clock = minutes => ({minutes,hour:Math.floor(minutes/60),minute:minutes%60});
const stamp = text => {const [h,m]=text.split(':').map(Number);return clock(h*60+m);};
export function shiftCalendarDate(date, days=0, months=0) {
  const value=utc(date);
  const baseYear=value.getUTCFullYear();
  if(months){value.setUTCDate(1);value.setUTCMonth(value.getUTCMonth()+months);}
  value.setUTCDate(value.getUTCDate()+days);
  return {year:date.year?date.year+value.getUTCFullYear()-baseYear:null,month:value.getUTCMonth()+1,day:value.getUTCDate()};
}
export function calendarMonth(year,month,weekdayShift=0){
  const first={year,month,day:1}, offset=(utc(first).getUTCDay()+weekdayShift+6)%7;
  const days=shiftCalendarDate(first,-1,1).day;
  return {offset,days:Array.from({length:days},(_,i)=>({...first,day:i+1}))};
}
function weekdayShift(state){
  const day=state.date;
  return !day?.year && day?.day && Number.isInteger(state.weekday?.exact)
    ? (state.weekday.exact-utc(day).getUTCDay()+7)%7 : 0;
}
function datedState(date, base, at, shift){
  const weekday=(utc(date).getUTCDay()+shift)%7;
  return {...base,date:{...date,precision:'day',monthPart:Math.min(2,Math.floor((date.day-1)/10))},
    weekday:{exact:weekday,weekdays:[weekday],label:WEEK[weekday]},effectiveWeekday:weekday,
    clockEndpoint:at};
}
const periodic = entry => entry.enabled!==false && !entry.withdrawn && entry.body?.trim() &&
  !entry.activationKeywords?.length && ['months','monthParts','weekdays','daysOfMonth','startDate','endDate'].some(key=>entry.conditions?.[key]?.length);

const markLabels={annual:'年中行事',festival:'节庆活动',local:'本地点活动',notice:'节前预告'};
function ongoingPlaceWindow(c,year) {
  if(c.weekdays?.length || c.daysOfMonth?.length)return false;
  if(!c.startDate || !c.endDate)return Boolean(c.months?.length || c.monthParts?.length);
  const point=(text,y)=>{const [month,day]=text.split('-').map(Number);return utc({year:y,month,day});};
  return (point(c.endDate,year+(c.endDate<c.startDate?1:0))-point(c.startDate,year))/86400000+1>7;
}

function forecastDates(event, start, end, upcoming, story, shift, startsAfterAnchor) {
  const schedule=event.eventPreview?.planning;
  const conditions=Object.fromEntries(['months','monthParts','weekdays','startDate','endDate']
    .filter(k=>event.dayConditions?.[k]?.length).map(k=>[k,event.dayConditions[k]]));
  if (!schedule?.weekdays?.length && !Object.keys(conditions).length) return null;
  const within=new Set(upcoming.map(key)), visible=[], nextRun=[];
  let restricted=false, firstFutureEnded=false, inFuture=startsAfterAnchor;
  for(let offset=0;offset<=366;offset++){
    const day=shiftCalendarDate(start,offset);
    const id=key(day),state=datedState(day,story,clock(720),shift);
    if(within.has(id))inFuture=true;
    const valid=(!schedule || eventPlanningWindow(schedule,{calendar:event.dateWindow,conditions},state)) &&
      evaluateConditionWindow(conditions,state,{leadMinutes:0}).matched;
    if(valid && within.has(id))visible.push(day);
    if(valid && inFuture && !firstFutureEnded)nextRun.push(day);
    if(!valid){restricted=true;if(nextRun.length)firstFutureEnded=true;}
    if(id===key(end))break;
  }
  return restricted ? (visible.length?visible:nextRun) : null;
}
export function calendarForecast({month,anchor,story={},events=[],entries=[],calendarSegments=[],byDay=new Map()}){
  const shift=weekdayShift(story),grid=calendarMonth(month.year,month.month,shift),dots=new Set(),marks=new Map(),ongoing=new Map(),list=[];
  const dates=new Map(grid.days.map(d=>[key(d),d]));
  const upcoming=anchor?.day?Array.from({length:8},(_,i)=>shiftCalendarDate(anchor,i)):[];
  for(const d of upcoming)dates.set(key(d),d);
  const locals=entries.filter(periodic);
  for(const [id,day] of dates){
    const saved=byDay.get(id);
    if(saved)continue;
    const state=datedState(day,story,clock(720),shift),rows=[];
    for(const f of events){
      if(f.eventPreview?.requiresYear&&!day.year)continue;
      // A day in the calendar includes the evening as well as the morning.
      const schedule=f.eventPreview?.planning;
      const planning=schedule && eventPlanningWindow(schedule,{calendar:f.dateWindow,conditions:f.dayConditions},state,true);
      if(schedule && !planning)continue;
      const window={...f.dateWindow,event:true};
      let phase=materialCalendarPhase(window,state,calendarSegments,f.title,Boolean(f.eventPreview),true);
      if(!phase && planning) {
        phase=materialCalendarPhase({...window,leadDays:366,tailDays:0},state,calendarSegments,f.title,true,true);
      }
      if(!phase || phase.stage==='after')continue;
      const preview=phase.stage==='before';
      if(!preview && !evaluateConditionWindow(f.dayConditions,state,{leadMinutes:0}).matched)continue;
      const start=shiftCalendarDate(day,phase.startOffset),end=shiftCalendarDate(day,phase.endOffset);
      const span=planning?.endOffset-planning?.startOffset+1 || phase.endOffset-phase.startOffset+1;
      const isOngoing=span>7 && (Boolean(schedule) || !f.dayConditions?.weekdays?.length);
      const color=preview?'notice':f.annual?'annual':'festival';
      rows.push({id:f.id,title:f.title,location:f.location,priority:f.priority ?? 2,preview,start,end,startOffset:phase.startOffset,event:f,
        ongoing:isOngoing,color,kind:markLabels[color]});
    }
    for(const entry of locals){
      const {startTime,endTime,...c}=entry.conditions;
      if(evaluateConditionWindow(c,state,{leadMinutes:0}).matched)
        rows.push({id:entry.id,title:entry.title,supersededEventIds:entry.supersededEventIds,priority:0,kind:'本地点活动',color:'local',ongoing:ongoingPlaceWindow(c,day.year || COMMON_YEAR),hours:startTime && endTime?startTime+'–'+endTime:''});
    }
    const muted=supersededCalendarEvents(new Set(rows.map(r=>r.event?.sourceId)),day,rows.flatMap(r=>r.supersededEventIds || []));
    byDay.set(id,rows.filter(r=>!muted.has(r.event?.sourceId)));
  }
  for(const [id,day] of dates){
    const rows=byDay.get(id), colors=new Set();
    for(const row of rows){
      if(row.ongoing){if(day.month===month.month && !row.preview)ongoing.set(row.id,row);continue;}
      if(!row.preview)colors.add(row.color);
    }
    if(colors.size)dots.add(id);
    else if(rows.some(row=>!row.ongoing && row.preview && row.startOffset>=1 && row.startOffset<=5))colors.add('notice');
    if(colors.size)marks.set(id,[...colors]);
  }
  const scheduled=new Map();
  for(const date of upcoming){
    for(const item of byDay.get(key(date)) || []){
      if(item.ongoing)continue;
      const id=JSON.stringify([item.start?key(item.start):'local',item.end && key(item.end),item.title,item.location]);
      const existing=scheduled.get(id);
      if(existing){
        if(!item.preview && item.start){existing.kind=item.kind;existing.color=item.color;}
        if(!item.start && key(existing.dates.at(-1))!==key(date))existing.dates.push(date);
        continue;
      }
      const specific=item.start && forecastDates(item.event,item.start,item.end,upcoming,story,shift,
        item.startOffset+upcoming.indexOf(date)>=0);
      if(specific && !specific.length)continue;
      const {event,startOffset,...display}=item;
      const row={...display,specific:Boolean(specific),date:specific?.[0] || item.start || date,dates:specific || [item.start || date]};
      list.push(row);scheduled.set(id,row);
    }
  }
  list.sort((a,b)=>a.priority-b.priority);
  return {grid,dots,marks,ongoing:[...ongoing.values()],list};
}

export function enabledCalendarEvents(engine,settings,place){
  const library=engine.data.materialLibrary;
  if(!library||settings.masterEnabled===false||settings.layers?.EV===false)return [];
  const admin=placeAdministrativeIdentity(place,engine.data);
  const area=new Set([...(admin?.path || []).map(node=>node.name || node.label),
    ...(place?.adminNodes || []).map(node=>node.name || node.label),
    ...(place?.adminPath || []).filter(node=>typeof node==='string'),
    ...(place?.isAdministrative?String(place.name || '').split(/\s+/):[])].filter(Boolean).map(name=>foldSmartKey(name)));
  const names=new Set([place?.name,...(place?.searchAliases || []),...(place?.activationAliases || []),...(place?.aliases || []),...area].filter(Boolean).map(name=>foldSmartKey(name)));
  const rows=[];
  for(const item of engine.data.packages){
    if(item.layer!=='EV'||!item.materialFragmentId||!engine.packageEnabled(item,settings))continue;
    const f=library.fragments[item.materialFragmentId];
    if(!f?.calendar?.start||f.pendingCondition||(!f.dateTrigger&&!f.eventPreview))continue;
    const scopes=f.eventPreview?.venueScopes || [], venues=f.eventPreview?.placeNames || [];
    const regionName=library.regions?.[f.regionId]?.name;
    const national=f.dateTrigger && !scopes.length && !venues.length && (!f.regionId || f.regionId==='@any');
    let location=national?'全国':null;
    if(!national){
      if(!place)continue;
      for(const scope of scopes){
        const region=(scope.area || []).map(name=>foldSmartKey(name));
        const sameArea=region.length && region.every(part=>area.has(part));
        const anchored=(scope.anchors || []).find(name=>names.has(foldSmartKey(name)));
        const named=sameArea && (scope.names || []).find(name=>names.has(foldSmartKey(name)));
        if(anchored && (!region.length || !area.size || area.has(region[0])) || named){location=anchored || named;break;}
        if(sameArea && !location)location=scope.area.at(-1);
      }
      if(!scopes.length)location=venues.find(name=>names.has(foldSmartKey(name))) || (!venues.length && regionName && area.has(foldSmartKey(regionName))?regionName:null);
      if(!location)continue;
    }
    const {dayPart,timeWindows,...dateWindow}=f.calendar;
    const {startTime,endTime,weatherTypes,...dayConditions}=f.conditions || {};
    let category=library.categories?.[f.categoryId];
    while(category?.parentId)category=library.categories[category.parentId];
    const annual=national || category?.name==='年中行事';
    rows.push({id:f.id,sourceId:f.officialEventSourceId,title:f.title,location,annual,priority:national?2:1,eventPreview:f.eventPreview,dateWindow,dayConditions});
  }
  return rows;
}

export function createStoryCalendar(ui,weatherLabels,redraw){
  let trial=null, result=null, page=null, serial=0, cache=null, eventCache=null, request=null, full=null, expanded=false;
  let scope={}, planReady=null, pending=null, preferMap=false, warmKey;
  const shared=ui.bridge.state || ui.state;
  const reset=({keepParams=false}={})=>{if(!keepParams && shared.diagnosticUi)shared.diagnosticUi.calendarParams=null;serial++;trial=result=page=cache=eventCache=request=full=planReady=pending=null;expanded=preferMap=false;scope={};};
  let live={},activePlace=null,chatPlace=null;
  // LJ-R22-CALENDAR-RESUME: hand off only the selected sandbox, including work still finishing.
  function suspendLayout(){
    shared.storyCalendar={trial,result,page,request,full,expanded,preferMap,scope,planReady};
    ++serial;pending=null;
  }
  function activateLayout(){
    if(!shared.storyCalendar)return;
    ({trial,result,page,request,full,expanded,preferMap,scope,planReady}=shared.storyCalendar);
    cache=eventCache=warmKey=pending=null;
    const token=++serial;
    if(trial && !result && planReady)planReady.then(value=>{if(token===serial){result=value;redraw();}}).catch(()=>{});
  }
  async function refreshTrial(){
    if(!trial || !request)return null;
    const token=++serial, wasExpanded=expanded;
    request={...request,includeBodies:false};full=pending=null;
    planReady=ui.bridge.session.preview(undefined,{calendarTrial:request});
    const plan=await planReady;
    if(token!==serial)return null;
    result=plan;
    if(wasExpanded)await resolveFullTrial();
    redraw();return result;
  }
  function location(diag={}){
    const match=diag.placeMatch, id=match?.directPlaceIds?.[0] || diag.livingAreaExpansion?.directPlaceIds?.[0];
    const evidence=match?.matches?.find(row=>row.id===id);
    chatPlace=diag.focusPlace || (id && (ui.engine.data.canonicalPlaceContexts?.rows?.[id] || ui.bridge.catalog?.get?.(id) ||
      {id,name:evidence?.displayName || id})) || match?.activeAdministrativeContext || null;
    const mapPlace=ui.state.selected, alternate=chatPlace && mapPlace && chatPlace.id!==mapPlace.id;
    activePlace=(preferMap && alternate ? mapPlace : chatPlace) || mapPlace || null;
    return {place:activePlace,alternative:alternate?(preferMap?chatPlace:mapPlace):null,usingMap:preferMap && alternate};
  }
  function showChatPreview(record){
    if(!record)return;
    full=result=record;
    expanded=false;
  }
  function current(){return trial || {date:live.date || {},clockEndpoint:live.clockEndpoint || live.timeRange?.endPoint,weather:live.weather};}
  function month(){return page || {year:current().date?.year || null,month:current().date?.month || new Date().getMonth()+1,day:1};}
  function entries(){return activePlace?listPlaceExclusiveEntries(ui,activePlace):[];}
  function correction(state){
    return state.weekdayCorrected ? `<p class="lj-cal-note" data-calendar-correction>文内字面：${esc(WEEK[state.scannedWeekday?.exact])} → 实际采用：${esc(WEEK[state.effectiveWeekday])}（${esc(state.date?.year)}公历）</p>` : '';
  }
  function overnight(state,local,diag){
    const conditions=local.filter(periodic).map(x=>x.conditions);
    for(const row of diag?.materialPipeline?.selected || []){
      const f=ui.engine.data.materialLibrary?.fragments?.[row.id];if(f?.conditions)conditions.push(f.conditions);
    }
    const w=state.effectiveWeekday ?? state.weekday?.exact;
    const recorded=[...(diag?.materialPipeline?.selected || []),...(diag?.placeExclusiveEntries?.selected || [])].some(row=>row.overnightFromPreviousDay);
    const matchesPrevious=c=>{if(!(c.startTime>c.endTime))return false;const match=evaluateConditionWindow(c,state,{leadMinutes:0});return match.matched&&match.overnightFromPreviousDay;};
    if(!Number.isInteger(w)||!state.clockEndpoint||!(recorded||conditions.some(matchesPrevious)))return '';
    const at=state.clockEndpoint;
    return `<p class="lj-cal-note" data-calendar-overnight>${WEEK[w]} ${pad(at.hour)}:${pad(at.minute)} · 夜场归属前夜${WEEK[(w+6)%7]}</p>`;
  }
  function markup(state,settings,diag){
    live=state || {};
    location(diag);
    const now=current(), d=now.date || {}, visibleMonth=month(), active=trial?{...live,...trial,weekdayCorrected:false,weekday:null,...(d.day?datedState(d,{},trial.clockEndpoint,weekdayShift(live)):{})}:live;
    const revision=ui.bridge.viewRevision,context=ui.engine.data.materialLibrary;
    if(!eventCache || eventCache.library!==context || eventCache.revision!==revision || eventCache.place!==activePlace?.id){
      const placeName=activePlace?[placeAdministrativeIdentity(activePlace,ui.engine.data)?.label,activePlace.name].filter(Boolean).join(' '):'';
      const events=enabledCalendarEvents(ui.engine,settings,activePlace),local=entries();
      const weatherDependent=local.some(row=>periodic(row) && row.conditions?.weatherTypes?.length);
      eventCache={library:context,revision,place:activePlace?.id,placeName,events,entries:local,weatherDependent};
    }
    if (activePlace?.id && (diag?.placeMatch || diag?.restoredStoryState) && warmKey!==eventCache && ui.bridge.session?.prepareCalendarLocation) {
      const batch=warmKey=eventCache,windowScope=scope,id=activePlace.id;
      const current=()=>windowScope===scope && batch===eventCache && activePlace?.id===id;
      setTimeout(()=>{
        if(current())ui.bridge.session.prepareCalendarLocation(windowScope,id,current).catch(()=>{}); // The requested trial retries a failed background read.
      },0);
    }
    const local=eventCache.entries,range=JSON.stringify([visibleMonth.year,visibleMonth.month,eventCache.weatherDependent?now.weather?.type:null,weekdayShift(active)]);
    const signature=JSON.stringify([range,d.year,d.month,d.day]);
    if(!cache||cache.signature!==signature||cache.source!==eventCache){
      const byDay=cache?.range===range && cache.source===eventCache?cache.byDay:new Map();
      cache={signature,range,source:eventCache,byDay,value:calendarForecast({month:visibleMonth,anchor:d,story:active,events:eventCache.events,entries:settings.masterEnabled===false?[]:local,calendarSegments:ui.engine.data.calendarSegments,byDay})};
    }
    const {grid,marks,ongoing,list}=cache.value;
    const label=visibleMonth.year?`${visibleMonth.year}年${visibleMonth.month}月`:`${visibleMonth.month}月`;
    const days=grid.days.map(date=>{
      const colors=marks.get(key(date)) || [], notice=colors.includes('notice');
      const labels=colors.map(c=>markLabels[c]).join('、');
      const icons=notice?'':colors.map(c=>`<i class="lj-cal-mark" data-tone="${c}"></i>`).join('');
      return `<button type="button" data-cal-day="${date.day}" aria-label="${date.month}月${date.day}日${labels?'，'+labels:''}" aria-pressed="${date.day===d.day&&date.month===d.month&&date.year==d.year}" class="${notice?'has-notice':colors.length?'has-event':''}"><span>${date.day}</span><b aria-hidden="true">${icons}</b></button>`;
    }).join('');
    const legend=Object.entries(markLabels).map(([tone,name])=>`<span><i class="lj-cal-mark" data-tone="${tone}"></i>${name}</span>`).join('');
    const sustained=ongoing.length?`<details class="lj-cal-season"><summary>当季持续 / 会期参考 · ${ongoing.length}</summary>${ongoing.map(r=>`<div>${esc(r.title)}${r.hours?' · '+esc(r.hours):''}</div>`).join('')}</details>`:'';
    const when=now.clockEndpoint, hour=when?`${pad(when.hour)}:${pad(when.minute)}`:'';
    const controls=PERIODS.map(([word,time])=>`<button type="button" class="lj-button" data-cal-time="${time}" aria-pressed="${time===hour}">${word} ${time}</button>`).join('');
    const weatherOptions=Object.entries(weatherLabels).map(([id,name])=>`<option value="${id}" ${now.weather?.type===id?'selected':''}>${esc(name)}</option>`).join('');
    const weekdays=['一','二','三','四','五','六','日'].map(t=>`<span>${t}</span>`).join('');
    const rows=list.map(row=>{
      const label=date=>`${date.month}月${date.day}日`;
      const range=(start,end)=>key(start)===key(end)?label(start):label(start)+'–'+(start.month===end.month?end.day+'日':label(end));
      const consecutive=row.dates.every((date,i)=>!i||key(shiftCalendarDate(row.dates[i-1],1))===key(date));
      const shown=row.start&&!row.specific?range(row.start,row.end):consecutive?range(row.date,row.dates.at(-1)):row.dates.map(label).join('、');
      return `<div><small data-tone="${row.color}">${row.kind}</small><span>${esc(row.title)}${row.location?`<small>（${esc(row.location)}）</small>`:''}</span><time>${shown}</time></div>`;
    }).join('');
    const empty=d.day?'这几天没有已启用的活动':d.month?`已读到故事月份（${d.year?d.year+'年':''}${d.month}月），点选上方日期即可试算当日词条`:'尚未读到故事日期，点选日期可试算';
    const titles=(result?.titles || []).slice(0,3).map(esc).join('、');
    let trialPreview='<p class="lj-cal-trial-info">正在试算…</p>';
    if(result){
      const count=(full || result).packageIds.length;
      const label=count?`这次试算带出 ${count} 项资料`:'这次试算带出地点信息';
      const tooltip=label+' · '+(expanded?'点击收起全文':'点击展开全文')+(titles?'（'+titles+'）':'');
      const copy=full?.prompt?'<button type="button" class="lj-button lj-cal-copy" data-story-peek-action="copy-trial">复制试算全文</button>':'';
      trialPreview=count || (full?Boolean(full.prompt):result.hasPlaceStructure)?`<details class="lj-cal-output" ${expanded?'open':''}><summary class="lj-cal-trial-info" title="${tooltip}">${label} · ${expanded?'点击收起快览':'点击快速预览正文'}</summary>${copy}<pre tabindex="0" aria-label="试算全文">${full?esc(full.prompt || '这次没有资料输出。'):'正在提取正文…'}</pre></details>`:'<p class="lj-cal-trial-info">这次没有资料输出。</p>';
    }
    return `<section class="lj-calendar" aria-label="故事小日历">
      ${correction(active)}${settings.masterEnabled===false?'':overnight(active,local,trial?result?.diagnostics:diag)}
      <div class="lj-cal-controls"><div aria-label="试算时段">${controls}</div><label>时刻<input type="time" class="lj-cal-clock" data-cal-clock value="${hour}"></label><label>天气<select data-cal-weather><option value="">未指定</option>${weatherOptions}</select></label></div>
      <div class="lj-cal-month"><button type="button" class="lj-button" data-cal-month="-1" aria-label="上个月">‹</button><strong>${label}</strong>${visibleMonth.year?'':'<small>平年日历基准</small>'}<button type="button" class="lj-button" data-cal-month="1" aria-label="下个月">›</button></div>
      <div class="lj-cal-grid"><div class="lj-cal-week">${weekdays}</div>${'<i></i>'.repeat(grid.offset)}${days}</div>
      <div class="lj-cal-legend">${legend}</div>${sustained}
      <div class="lj-cal-forecast"><strong>当日及未来 7 天</strong>${activePlace?.name?`<small>本地点：${esc(activePlace.name)}</small>`:''}</div>
      <div class="lj-cal-list" tabindex="0" aria-label="近期活动预告">${rows || `<p>${empty}</p>`}</div>
      ${trial || result?trialPreview:''}</section>`;
  }
  async function choose({day,time,weather,preserveUnknown=false}){
    const previous=current(), visible=month();
    const date=day?{...visible,day:Number(day)}:previous.date?.month?previous.date:preserveUnknown?{}:{...visible,day:1};
    const at=time?stamp(time):previous.clockEndpoint || (preserveUnknown?null:clock(720));
    const weatherId=weather===undefined?previous.weather?.type:weather;
    trial={date,clockEndpoint:at,weather:weatherId?{type:weatherId}:null};
    result=page=full=pending=null;expanded=false;
    const token=++serial;
    const place=activePlace,placeName=eventCache?.place===place?.id?eventCache?.placeName || '':place?[placeAdministrativeIdentity(place,ui.engine.data)?.label,place.name].filter(Boolean).join(' '):'';
    const weatherText=weatherId==='not_raining'?'雨停了':weatherLabels[weatherId] || '';
    const text=[date.year?date.year+'年':'',date.month?date.month+'月':'',date.day?date.day+'日':''].join('')+
      ' '+(at?pad(at.hour)+':'+pad(at.minute):'')+' '+weatherText+' '+placeName;
    request={text,placeId:place?.id,includeBodies:false,scope};
    planReady=ui.bridge.session.preview(undefined,{calendarTrial:request});
    redraw();
    const next=await planReady;
    if(token===serial){result=next;redraw();}
  }
  async function action(target){
    // LJ-R11-CALENDAR-READER: copy only the full result of this calendar's current trial.
    if(target.dataset.storyPeekAction==='copy-trial'){
      if(!full?.prompt)return true;
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(full.prompt);
      else{
        const input=document.createElement('textarea');input.value=full.prompt;
        document.body.append(input);input.select();
        let copied;
        try{copied=document.execCommand('copy');}finally{input.remove();target.focus();}
        if(!copied)throw new Error('浏览器未允许复制，请选中试算全文后复制');
      }
      ui.notify('已复制试算全文');return true;
    }
    if(target.hasAttribute('data-cal-place-switch')){
      preferMap=!preferMap;activePlace=preferMap?ui.state.selected:chatPlace;
      await choose({preserveUnknown:true});return true;
    }
    if(target.hasAttribute('data-cal-return')){reset();redraw();return true;}
    if(target.dataset.calMonth){page=shiftCalendarDate(month(),0,Number(target.dataset.calMonth));redraw();return true;}
    if(target.dataset.calDay||target.dataset.calTime){await choose({day:target.dataset.calDay,time:target.dataset.calTime});return true;}
    return false;
  }
  // LJ-R16-CALENDAR-DIAG: quick reading and diagnostics share the chosen sandbox run.
  async function resolveFullTrial({forceRefresh=false}={}) {
    if(!trial || !request)return null;
    if(!forceRefresh && (full || pending))return full || pending;
    const token=serial,source=request;
    const job=(async()=>{
      await planReady;
      if(token!==serial)return null;
      const input=forceRefresh?{...source}:source;
      input.includeBodies=true;
      const record=await ui.bridge.session.preview(undefined,{calendarTrial:input});
      if(token!==serial || pending!==job)return null;
      full=record;
      return record;
    })();
    pending=job;
    try{return await job;}finally{if(pending===job)pending=null;}
  }
  async function toggleOutput(details){
    expanded=details.open;
    const summary=details.querySelector?.('summary');
    if(summary){
      summary.textContent=summary.textContent.replace(/点击(?:快速预览正文|收起快览)$/,expanded?'点击收起快览':'点击快速预览正文');
      summary.title=summary.title.replace(/点击(?:展开|收起)全文/,expanded?'点击收起全文':'点击展开全文');
    }
    if(expanded && !full && await resolveFullTrial())redraw();
  }
  return {get trial(){return trial;},get result(){return full || result;},get params(){return request;},suspendLayout,activateLayout,refreshTrial,changeClock:time=>choose({time}),location,showChatPreview,reset,markup,action,toggleOutput,resolveFullTrial,
    needsFocusedPreview:diag=>Boolean(activePlace && (!chatPlace || (diag.placeMatch?.directPlaceIds?.length||0)>1)),
    previewLocation:()=>choose({preserveUnknown:true}),changeWeather:value=>choose({weather:value})};
}
