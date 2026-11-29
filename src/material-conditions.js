export const clock = value => { const m = String(value || '').match(/^(\d{2}):(\d{2})$/); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const monthDay = value => { const m = String(value || '').match(/^(\d{2})-(\d{2})$/); if (!m) return null; const date = new Date(Date.UTC(2000, Number(m[1]) - 1, Number(m[2]))); return date.getUTCMonth() + 1 === Number(m[1]) && date.getUTCDate() === Number(m[2]) ? Number(m[1]) * 100 + Number(m[2]) : null; };
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_SHORT_LABELS = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 0: '周日' };

export function normalizeWeekdays(raw) {
  if (!raw) return [];
  const tokens = Array.isArray(raw) ? raw : String(raw).split(/[,，、\s]+/).filter(Boolean);
  const set = new Set();
  for (const t of tokens) {
    const s = String(t).trim();
    if (!s) continue;
    if (/^[0-7]$/.test(s)) {
      const n = Number(s) === 7 ? 0 : Number(s);
      set.add(n);
    } else if (s === '平日' || s === '工作日' || s === '周一至周五') {
      [1, 2, 3, 4, 5].forEach(n => set.add(n));
    } else if (s === '周末' || s === '双休日' || s === '周六日') {
      [6, 0].forEach(n => set.add(n));
    } else {
      const m = /^(?:周|星期|礼拜)?([一二三四五六日天])$/.exec(s);
      if (m) set.add({ '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 }[m[1]]);
    }
  }
  return WEEKDAY_ORDER.filter(w => set.has(w));
}

export function formatWeekdaysLabel(weekdays) {
  const norm = normalizeWeekdays(weekdays);
  if (!norm.length) return '';
  if (norm.length === 7) return '每日';
  if (norm.length === 5 && [1, 2, 3, 4, 5].every(w => norm.includes(w))) return '周一至周五（平日）';
  if (norm.length === 2 && norm.includes(6) && norm.includes(0)) return '周末（周六、周日）';
  return norm.map(w => WEEKDAY_SHORT_LABELS[w]).join('、');
}

export function weekdayMatches(allowedWeekdays, state = {}) {
  const allowed = normalizeWeekdays(allowedWeekdays);
  if (!allowed.length || allowed.length === 7) return true;
  let candidates = null;
  if (Array.isArray(state?.weekday?.weekdays) && state.weekday.weekdays.length) {
    candidates = state.weekday.weekdays;
  } else if (Number.isInteger(state?.weekday?.exact)) {
    candidates = [state.weekday.exact];
  } else if (Number.isInteger(state?.weekday)) {
    candidates = [state.weekday];
  } else if (Array.isArray(state?.date?.weekdays) && state.date.weekdays.length) {
    candidates = state.date.weekdays;
  } else if (Number.isInteger(state?.date?.weekday)) {
    candidates = [state.date.weekday];
  } else if (Number.isInteger(state?.date?.year) && Number.isInteger(state?.date?.month) && Number.isInteger(state?.date?.day)) {
    const dt = new Date(Date.UTC(state.date.year, state.date.month - 1, state.date.day));
    if (dt.getUTCMonth() + 1 === state.date.month && dt.getUTCDate() === state.date.day) {
      candidates = [dt.getUTCDay()];
    }
  }
  if (!candidates || !candidates.length) return false;
  return candidates.every(w => allowed.includes(w));
}

export function validateConditions(c = {}) {
  if (!c || typeof c!=='object' || Array.isArray(c)) throw new Error('时间条件格式无效');
  if (c.months && (!Array.isArray(c.months) || c.months.some(m => !Number.isInteger(m) || m < 1 || m > 12))) throw new Error('月份应为1至12');
  if (c.monthParts !== undefined && (!Array.isArray(c.monthParts) || c.monthParts.some(part => !Number.isInteger(part) || part < 0 || part > 2))) throw new Error('旬应选择上旬、中旬或下旬');
  if (c.weekdays !== undefined && (!Array.isArray(c.weekdays) || c.weekdays.some(w => !Number.isInteger(w) || w < 0 || w > 6))) throw new Error('星期应为周日至周六（0至6）');
  if ((c.startDate || c.endDate) && (monthDay(c.startDate) === null || monthDay(c.endDate) === null)) throw new Error('请完整填写起止月日，例如12-20和01-10');
  if ((c.startTime || c.endTime) && (clock(c.startTime) === null || clock(c.endTime) === null)) throw new Error('请完整填写起止时刻，例如22:00和02:00');
  if (c.weatherTypes && (!Array.isArray(c.weatherTypes) || c.weatherTypes.some(x => typeof x !== 'string'))) throw new Error('天气条件格式无效');
}

// Shared by the place timeline and the author's named time windows.
export function localDayPeriods(anchors) {
  if (!anchors) return null;
  const read = value => clock(String(value || '').padStart(5,'0'));
  const dawn = read(anchors.dawn), sunrise = read(anchors.sunrise);
  const sunset = read(anchors.sunset), nightfall = read(anchors.nightfall);
  if ([dawn,sunrise,sunset,nightfall].some(n=>n===null)) return null;
  const dawnEnd = Math.min(11*60,sunrise+60), preSunset = Math.max(14*60,sunset-90);
  return {
    predawn:[0,dawn], dawn:[dawn,dawnEnd], morning:[dawnEnd,11*60],
    midday:[11*60,14*60], afternoon:[14*60,preSunset], pre_sunset:[preSunset,sunset],
    twilight:[sunset,nightfall], early_night:[nightfall,22*60+30], late_night:[22*60+30,1440],
    daylight:[sunrise,sunset], evening:[preSunset,nightfall], night:[sunset,1440]
  };
}
export const authorTimePeriods = ['predawn','dawn','morning','midday','afternoon','evening','night','late_night','daylight'];
