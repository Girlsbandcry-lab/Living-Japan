import { componentKey, publicationVersionKey } from '../src/portable-components.js';

// LJ-OFFLINE-INTERFACE-MODE: all three layouts share a preference and preserve the current edit before switching.
export function interfaceMode(ui) {
  const stored = ui.bridge?.store?.read()?.extensionUi?.interfaceMode;
  return ui.bridge?.interfacePreferences?.getMode(stored) ?? (stored === 'simple' ? 'simple' : 'author');
}

export function showInterfaceMode(ui) {
  const mode = interfaceMode(ui);
  document.body.dataset.interfaceMode = mode;
  for (const button of document.querySelectorAll('[data-mode-switch]')) {
    const active = button.dataset.modeSwitch === mode;
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  }
  for (const button of document.querySelectorAll('[data-mode-cycle]')) {
    const isAuthor = mode === 'author';
    button.textContent = isAuthor ? '作者' : '用户';
    button.classList.toggle('on', isAuthor);
    button.classList.toggle('is-author', isAuthor);
    button.setAttribute('aria-pressed', String(isAuthor));
    button.title = isAuthor ? '当前：作者模式（点击切为用户模式）' : '当前：用户模式（点击切为作者模式）';
    button.setAttribute('aria-label', button.title);
  }
  ui.renderContextReturn?.();
}

export async function changeInterfaceMode(ui, mode, leaveSettings = async () => true) {
  if (!['simple', 'author'].includes(mode) || mode === interfaceMode(ui)) return true;
  if (await ui.leaveRailLineEditor?.() === false || await ui.reader?.leave?.() === false || await ui.placeEditor?.requestLeave?.() === false || await leaveSettings() === false) return false;
  if (ui.bridge.interfacePreferences) await ui.bridge.interfacePreferences.setMode(mode);
  else await ui.bridge.store.update(data => { (data.extensionUi ||= {}).interfaceMode = mode; return data; });
  ui.reader?.suspend?.();
  showInterfaceMode(ui);
  await ui.refresh?.();
  return true;
}

export async function loadLocalWork(ui) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json'; input.multiple = true; input.hidden = true;
  const files = await new Promise(resolve => {
    const finish = value => { input.remove(); resolve(value); };
    input.onchange = () => finish([...input.files]);
    input.oncancel = () => finish([]);
    document.body.append(input); input.click();
  });
  if (!files.length) return;
  const library = ui.bridge.localWorks;
  const incoming = await Promise.all(files.map(async file => {
    let work;
    try { work = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
    catch { throw new Error(file.name + ' 不是有效的 JSON，请重新选择。'); }
    const result = library.validate(work);
    if (!result.valid) throw new Error(result.errors.map(item => item.path + ' ' + item.message).join('\n'));
    return { name: file.name, work };
  }));

  const collection = incoming.find(entry => entry.work.format === 'living-japan-collection');
  let work = incoming[0].work;
  if (collection) {
    const others = incoming.filter(entry => entry.work.format !== 'living-japan-collection');
    if (others.length !== incoming.length - 1) throw new Error('一次请选择一份整合包及其组件。');
    const status = await library.preflightCollection(collection.work, others.map(entry => entry.work));
    const matches = new Map(status.map(ref => [componentKey(ref) + '@' + ref.version, ref]));
    const choices = others.filter(entry => {
      const ref = matches.get(publicationVersionKey(entry.work));
      return (ref?.type === 'map' || ref?.type === 'places') && (ref.available || ref.sameVersionModified);
    });
    if (!choices.length) throw new Error('请把整合包及其中指定版本的地图或地点作品一起选中。');
    const selected = await ui.ask({ title: '整合包预检',
      message: '请选择本次要载入的地图或地点作品。整合包的词条和配置从各自页面收取。',
      fields: [{ id:'file', label:'要载入的文件', value:'0', options: choices.map((entry, index) => {
        const ref = matches.get(publicationVersionKey(entry.work));
        return {value:String(index), label:entry.name + (ref.sameVersionModified ? ' · 同版本内容不同' : '')};
      }) }],
      choices: [{id:'cancel',label:'取消'},{id:'select',label:'继续载入',primary:true}],
    });
    if (selected?.id !== 'select') return;
    work = choices[Number(selected.values.file)]?.work;
    if (!work) return;
  } else if (incoming.length !== 1) throw new Error('请选择单个地图或地点作品，或一份整合包及其组件。');
  const isMap = work?.format === 'living-japan-map';
  if (!isMap && work?.format !== 'living-japan-author-places') throw new Error('请选择地图或地点作品 JSON。词条作品请在词条页收取。');

  let decision = await library.inspectInstall(work);
  if (decision.duplicate) return;
  if (!decision.sameVersionModified) {
    const choice = await ui.ask({title:isMap?'载入本地地图':'载入地点作品',
      message:[work.mapName || work.title,work.authorId+' · 第 '+work.version+' 版 · '+work.places.length+' 个地点','已采用的同一作品会随本次载入更新。'].join('\n'),
      choices:[{id:'cancel',label:'取消'},{id:'load',label:'载入此文件',primary:true}]});
    if (choice !== 'load') return;
    decision = await library.install(work);
  }
  while (decision?.sameVersionModified) {
    const confirmed = await ui.ask({
      title:'确认覆盖已装版本',
      message:'检测到同版本号（v'+decision.version+'）内容已更新，是否覆盖当前已装版本？',
      choices:[{id:'cancel',label:'取消'},{id:'overwrite',label:'覆盖当前版本',primary:true}],
    });
    if (confirmed !== 'overwrite') return;
    decision = await library.install(work, {allowOverwriteSameVersion:true, expectedSameVersionHash:decision.currentHash});
  }
  if (decision === true) ui.notify('文件已载入，可在“选择作品”中采用');
}

export async function chooseLocalWork(ui) {
  const library = ui.bridge.localWorks, index = await library.list();
  const options = [], choices = [], current = ui.bridge.board?.mapId || 'japan';
  let selected = '0';
  function add(map, authorId, workId, label, active) {
    const value = String(choices.length);
    if (active && map.mapId === current) selected = value;
    choices.push([map.mapId, authorId, workId]);
    options.push({value,label:(map.name || map.mapId)+' · '+label});
  }
  for (const map of index.maps) {
    if (!map.works?.length && !map.geometries?.length) continue;
    add(map,null,null,'只用地图',!map.selected);
    for (const geometry of map.geometries || []) add(map,geometry.authorId,null,'地图 '+geometry.authorId,
      !map.selected && map.mapSelection?.authorId===geometry.authorId);
    for (const work of map.works || []) add(map,work.authorId,work.workId,(work.title || work.workId)+' · '+work.authorId+' · 第 '+work.version+' 版',
      map.selected===JSON.stringify([work.authorId,work.workId]));
  }
  if (!choices.length) { ui.notify('尚未载入地图或地点作品，请先选择本地文件'); return; }
  const answer = await ui.ask({title:'选择本地作品',fields:[{id:'work',label:'地图或地点作品',value:selected,options}],
    choices:[{id:'cancel',label:'取消'},{id:'apply',label:'采用所选作品',primary:true}]});
  if (answer.id !== 'apply') return;
  const [mapId, authorId, workId] = choices[Number(answer.values.work)];
  await library.select(mapId,authorId,workId);
  if (mapId !== current) await library.selectBoard(mapId);
}
