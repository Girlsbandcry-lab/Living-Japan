import { clampPlaceCount, expansionCountLimits, normalizePlaceExpansion, summaryLimits } from '../src/place-expansion-options.js';

const choices = {
  currentSummary: [['withoutBody','仅无独立正文时显示（默认）'],['always','始终显示'],['off','不显示']],
  members: [['all','列出下属场所与点位（默认）'],['areas','仅街区与园区列出，车站与商场不展开'],['off','不列出下属地点']],
};
export function syncExpansionCount(input, content, current, commit = false) {
  const field = input.dataset.placeExpansion;
  if (!(field in expansionCountLimits)) return;
  if (!commit && input.value === '') return;
  const values = normalizePlaceExpansion({...current, [field]: clampPlaceCount(input.value, expansionCountLimits[field], current[field])});
  input.value = String(values[field]);
  for (const [summary, limit] of Object.entries(summaryLimits)) {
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
    const limit=v[summaryLimits[key]] ?? Infinity;
    const label=title==='同级最多'?'<span class="lj-expand-wide-word">同级</span>最多':
      title==='其中附介绍'?'<span class="lj-expand-wide-word">其中</span>附介绍':title;
    return `<label><span>${label}</span><input type="number" aria-label="${title}" min="0" max="${Math.min(expansionCountLimits[key],limit)}" step="1" inputmode="numeric" data-place-expansion="${key}" value="${v[key]}">处</label>`;
  };
  const check=(key,title,checked,tone='scope')=>`<label class="lj-expand-toggle" data-expansion-tone="${tone}"><input type="checkbox" role="switch" data-place-expansion="${key}" ${checked?'checked':''}><span>${title}</span></label>`;
  const line=(title,...groups)=>row(title,`<div class="lj-expand-fields">${groups.map(group=>`<div>${group}</div>`).join('')}</div>`,'');
  const upper=(key,title,extra='')=>line(title,
    check(key+'Enabled','显示本层',v[key+'Enabled'])+check(key+'Summary','附本层介绍',v[key+'Summary'],'intro')+extra,
    check(key+'PeersEnabled','列出同级',v[key+'PeersEnabled'],'peers')+
      num(key+'PeerLimit','同级最多')+num(key+'PeerSummaries','其中附介绍'));
  return `<details class="lj-settings-fold-card lj-expansion-card" data-settings-card="expansion" ${open?'open':''}><summary class="lj-settings-fold-summary"><span class="lj-fold-title"><strong>周边与上下级地点展开</strong></span><span class="lj-fold-badge">邻近 ${v.peers?v.peerLimit:0} · 下属 ${v.members==='off'?0:v.memberLimit}</span></summary>`+
    upper('grandparent','上级区域及其相邻片区',check('outerAreaEnabled','附周边大圈',v.outerAreaEnabled))+
    upper('parent','所属片区及其邻近场所')+
    line('命中地点及其同级','<label>本级介绍'+select('currentSummary','本级一句话介绍')+'</label>',
      check('peers','列出同级',v.peers,'peers')+num('peerLimit','同级最多')+num('peerSummaries','其中附介绍')+
      check('containerPeers','街区、车站和商场也列同级',v.containerPeers,'peers'))+
    line('下属地点',select('members','列出下属地点')+check('memberSceneQuotas','按当前场景分配名额',v.memberSceneQuotas,'peers'),
      num('memberPerCategory','每类最多')+num('memberLimit','总数')+num('memberSummaries','其中附介绍'))+
    line('名录筛选范围',check('onlyIntroducedOrFavorite','只列有介绍或已收藏的对象',v.onlyIntroducedOrFavorite,'intro')+
      check('showOmitted','提示还有未列出的地点',v.showOmitted,'peers')+check('includeAdultPlaces','计入成人场所',settings.adultPlacesMode!=='hidden'))+
    '<div class="lj-expand-preview"><button type="button" class="lj-quota-quiet" data-expansion-preview>查看当前聊天预览 →</button></div></details>';
}
