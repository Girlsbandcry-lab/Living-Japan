import { clampPlaceCount, expansionCountLimits, normalizePlaceExpansion } from '../src/place-expansion-options.js';

const choices = {
  currentSummary: [['always','始终显示（默认）'],['withoutBody','仅无详细正文时显示'],['off','不显示']],
  parentScope: [['off','不附带'],['building','仅所在建筑或车站'],['street','到周边街圈（默认）'],['area','到整个大片区']],
  members: [['all','列出里面的店铺与场所（默认）'],['areas','仅街区列出，车站与商场不展开'],['off','不列出内部场所']],
  listStyle: [['grouped','按「分类：店名、店名」合并（默认）'],['introduced','仅保留有简介或收藏的店铺'],['lines','逐行显示「店名（分类）」']],
};
export function syncExpansionCount(input, content, current, commit = false) {
  const field = input.dataset.placeExpansion;
  if (!(field in expansionCountLimits)) return;
  if (!commit && input.value === '') return;
  const values = normalizePlaceExpansion({...current, [field]: clampPlaceCount(input.value, expansionCountLimits[field], current[field])});
  input.value = String(values[field]);
  for (const [limit, summary] of [['memberLimit','memberSummaries'], ['peerLimit','peerSummaries']]) {
    if (field !== limit) continue;
    const linked = content.querySelector('[data-place-expansion="' + summary + '"]');
    linked.max = String(Math.min(expansionCountLimits[summary],values[limit]));
    linked.value = String(values[summary]);
  }
  return values;
}

export function placeExpansionCard(settings,row,open) {
  const v=normalizePlaceExpansion(settings.placeExpansion);
  const select=(key,title)=>`<select data-place-expansion="${key}" aria-label="${title}">${choices[key].map(([id,label])=>`<option value="${id}" ${id===v[key]?'selected':''}>${label}</option>`).join('')}</select>`;
  const num=(key,title)=>{
    const limit={memberSummaries:v.memberLimit,peerSummaries:v.peerLimit}[key] ?? Infinity;
    return `<label>${title}<input type="number" min="0" max="${Math.min(expansionCountLimits[key],limit)}" step="1" inputmode="numeric" data-place-expansion="${key}" value="${v[key]}">处</label>`;
  };
  const check=(key,title,checked)=>`<label><input type="checkbox" data-place-expansion="${key}" ${checked?'checked':''}>${title}</label>`;
  const scope={off:'仅当前地点',building:'楼站范围',street:'街圈范围',area:'大片区范围'}[v.parentScope];
  const line=(title,note,controls,checks='')=>row(title,`<div class="lj-expand-fields"><div>${controls}</div>${checks?'<div class="lj-expand-checks">'+checks+'</div>':''}</div>`,note);
  return `<details class="lj-settings-fold-card lj-expansion-card" data-settings-card="expansion" ${open?'open':''}><summary class="lj-settings-fold-summary"><span class="lj-fold-title"><strong>周边与上下级地点展开</strong><small>控制命中地点时顺带附上的所属街区、内部店铺与周边名录</small></span><span class="lj-fold-badge">${scope} · 内部${v.members==='off'?0:v.memberLimit} · 邻店${v.peers?v.peerLimit:0}</span></summary>`+
    line('当前地点的一句话简介','跟在地点名称后面，和标题排在同一行。',select('currentSummary','当前地点的一句话简介'))+
    line('顺带介绍所属街区与建筑','沿所在楼宇、车站与周边街圈补充背景。',select('parentScope','上级范围')+num('parentSummaries','附摘要'),check('expandPeerLivingAreas','含相邻大片区',settings.expandPeerLivingAreas))+
    line('提到街区、车站或商场时','控制里面的店铺与场所。',select('members','内部店铺与场所')+num('memberPerCategory','每类')+num('memberLimit','总上限')+num('memberSummaries','附摘要'),check('memberSceneQuotas','按当前场景微调名额',v.memberSceneQuotas))+
    line('提到具体单店时','各类邻店的名额可在下方调整。',num('peerLimit','总上限')+num('peerSummaries','附摘要'),check('peers','附带附近店铺',v.peers)+check('containerPeers','车站或商场也附带外部邻店',v.containerPeers))+
    line('名单展示','适用于内部场所和附近店铺。',select('listStyle','无简介店铺的展示方式'),check('showOmitted','超出时提示还有未列地点',v.showOmitted)+check('includeAdultPlaces','计入成人场所',settings.adultPlacesMode!=='hidden'))+
    '<div class="lj-expand-preview"><button type="button" class="lj-quota-quiet" data-expansion-preview>查看当前聊天预览 →</button></div></details>';
}
