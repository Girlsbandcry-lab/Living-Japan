// LJ-R33-SCENE-FIELDS: field values retain their positions so matching and diagnostics share scene boundaries.
const keys = {
  location: ['Location', 'Scene', 'Place', '地点', '地點', '所在地', '当前地点', '當前地點', '场景', '場景'],
  destination: ['Next Location', 'Next Scene', 'Next Place', 'Destination', '下一地点', '下一地點', '下一场景', '下一場景', '转场地点', '轉場地點', '目的地'],
  time: ['Time', 'Date', '时间', '時間', '日期', '当前时间', '當前時間'],
  weather: ['Weather', '天气', '天氣', '气象', '氣象'],
};
const kindByKey = new Map(Object.entries(keys).flatMap(([kind, names]) => names.map(name => [name.toLowerCase(), kind])));
const keyNames = [...kindByKey.keys()].map(name => name.replace(' ', '[ \\t]+')).join('|');
const heading = new RegExp(
  String.raw`(?:^|[\r\n|｜{]|[,，](?=[ \t]*["'“‘])|<[\w:.-]+(?:[ \t][^<>]*)?>)[ \t]*(?:[-*•●]|\d+[.)、])?[ \t]*(["'“‘]?(KEY)["'”’]?[ \t]*[:：])[ \t]*`.replace('KEY', keyNames), 'giu'
);

export function structuredSceneFields(value) {
  if (!value || !/[:：]/u.test(value)) return [];
  const text = String(value);
  const matches = [...text.matchAll(heading)];
  return matches.map((match, index) => {
    const start = match.index + match[0].indexOf(match[1]);
    let valueStart = match.index + match[0].length;
    let end = matches[index + 1]?.index ?? text.length;
    let raw = text.slice(valueStart, end).split(/[\r\n]|<\//u, 1)[0].trimEnd();
    const quoteEnd = {'"':'"', "'":"'", '“':'”', '‘':'’'}[raw[0]];
    if (quoteEnd) {
      let close = 1;
      while (close < raw.length && raw[close] !== quoteEnd) {
        close += raw[close] === '\\' && close + 1 < raw.length ? 2 : 1;
      }
      valueStart++;
      raw = raw.slice(1, close);
    } else {
      raw = raw.replace(/[ \t]*\}[ \t]*$/u, '');
    }
    const value = raw.trim();
    valueStart += raw.length - raw.trimStart().length;
    end = valueStart + value.length;
    return { kind: kindByKey.get(match[2].toLowerCase().replace(/[ \t]+/gu, ' ')), value, start, valueStart, end };
  });
}

// LJ-R42-PLACE-KEYS: only place values and prose participate in place matching; keep original offsets.
export function placeScanText(text, fields = structuredSceneFields(text)) {
  if (!fields.length) return text;
  let masked = '', cursor = 0;
  for (const field of fields) {
    const stop = field.kind === 'time' || field.kind === 'weather' ? field.end : field.valueStart;
    masked += text.slice(cursor, field.start) + ' '.repeat(stop - field.start);
    cursor = stop;
  }
  return masked + text.slice(cursor);
}
