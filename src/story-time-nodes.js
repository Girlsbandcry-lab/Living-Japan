const weekdayNames = ['周日','周一','周二','周三','周四','周五','周六'];
const weekdayNumber = {'日':0,'天':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6};
const marks = /(?:(\d{4})年\s*)?(\d{1,2})月\s*(\d{1,2})[日号]|(?:周|星期|礼拜)([一二三四五六日天])/gu;
export function storyDatesIn(text, limit = Infinity) {
  const records = [];
  for (const match of String(text || '').matchAll(marks)) {
    const previous=records.at(-1);
    if (match[4] && previous?.[3] && /^[\s（(]*$/u.test(text.slice(previous.index+previous[0].length,match.index))) continue;
    records.push(match);
    if (records.length >= limit) break;
  }
  return records;
}
function calendar(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(year, month-1, day);
  return date.getUTCMonth()===month-1 && date.getUTCDate()===day ? date : null;
}
function daypart(text, minutes) {
  if (Number.isInteger(minutes)) {
    const hour=Math.floor(minutes/60);
    return [hour<5?'凌晨':hour<9?'清晨':hour<12?'上午':hour<14?'中午':hour<17?'下午':hour<19?'傍晚':hour<22?'晚间':'深夜',hour];
  }
  const marked = text.match(/凌晨|清晨|早晨|上午|中午|正午|午后|下午|傍晚|深夜|晚间|晚上|夜里|今晚|今夜|夜赛|夜场|夜战|早|晚/u)?.[0];
  if (!marked) return ['白天',12];
  if (/凌晨/.test(marked)) return ['凌晨',2];
  if (/深夜|夜里/.test(marked)) return ['深夜',23];
  if (/晚|夜/.test(marked)) return ['傍晚'===marked?'傍晚':'晚间',marked==='傍晚'?18:20];
  if (/午后|下午/.test(marked)) return ['下午',15];
  if (/午/.test(marked)) return ['中午',12];
  return ['清晨',7];
}
export function storyTimeNodes(text, records, anchor, parseTimeRangeState, parseWeatherState) {
  if(records.length<2) return [];
  const input = records.slice(0,4), nodes=[];
  let year=anchor?.date?.year || null;
  let cursor=anchor?.date?.month && anchor.date.day ? calendar(year || 2001,anchor.date.month,anchor.date.day) : null;
  let lastWeekday=anchor?.effectiveWeekday ?? anchor?.weekday?.exact ?? (year&&cursor?cursor.getUTCDay():null);
  const middle=text.slice(input[0].index+input[0][0].length,input[1].index).trim();
  const range=input.length===2 && input.every(r=>r[3]) && /^(?:至|到|[-~～—–])$/u.test(middle);
  function add(date, weekday, clause, hasYear, monthDay) {
    const timeRange=parseTimeRangeState(clause), parsed=timeRange?.endPoint;
    const [period,hour]=daypart(clause,parsed?.minutes);
    const clockEndpoint=parsed||{minutes:hour*60,hour,minute:0};
    const day=date?.getUTCDate(),month=date?date.getUTCMonth()+1:null;
    const dayState=date?{year:hasYear?date.getUTCFullYear():null,month,day,monthPart:day<=10?0:day<=20?1:2,precision:'day',
      ...(Number.isInteger(weekday)?{weekday,weekdays:[weekday]}:{})}:null;
    const weekdayState=Number.isInteger(weekday)?{exact:weekday,weekdays:[weekday],label:weekdayNames[weekday]}:null;
    const key=date?(dayState.year||'')+'-'+month+'-'+day+'-'+clockEndpoint.minutes:weekday+'-'+clockEndpoint.minutes;
    if(nodes.some(n=>n.key===key))return;
    const label=(weekdayState?.label || monthDay || month+'月'+day+'日')+period;
    nodes.push({key,label,text:clause,state:{...anchor,date:dayState,weekday:weekdayState,scannedWeekday:monthDay?null:weekdayState,
      effectiveWeekday:weekday,weekdayCorrected:false,clockEndpoint,timeRange:timeRange||null,weather:parseWeatherState(clause)||anchor?.weather||null}});
  }
  for(const [i,mark] of input.entries()){
    const clause=text.slice(mark.index,records[i+1]?.index??text.length).trim();
    if(mark[3]){
      year=Number(mark[1])||year;
      let date=calendar(year||2001,Number(mark[2]),Number(mark[3]));
      if(!date)continue;
      if(!mark[1] && cursor && date<cursor && Number(mark[2])<cursor.getUTCMonth()+1)date.setUTCFullYear(date.getUTCFullYear()+1);
      if(range && i===1 && cursor && date>cursor){
        const start=cursor.getTime(),finish=date.getTime();
        for(let time=start+86400000;time<finish && nodes.length<3;time+=86400000) {
          const d=new Date(time);add(d,year?d.getUTCDay():null,text,year,mark[0]);
        }
      }
      cursor=date;lastWeekday=year?date.getUTCDay():null;
      add(date,lastWeekday,range?text:clause,year,mark[0]);
    } else {
      const weekday=weekdayNumber[mark[4]];
      if(cursor && Number.isInteger(lastWeekday))cursor.setUTCDate(cursor.getUTCDate()+((weekday-lastWeekday+7)%7));
      else cursor=null;
      lastWeekday=weekday;add(cursor,weekday,clause,year,null);
    }
  }
  return nodes.length>1?nodes:[];
}
