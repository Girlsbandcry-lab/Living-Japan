import {exclusiveEntryConditionText} from '../src/place-exclusive-entries.js';
import {materialPackageId} from '../src/material-library.js';
import {esc} from './dom.js';

export function placeReaderSections(entity,stats,body,author) {
  const command=(id,text,entry='')=>`<button class="lj-reader-chip-btn" data-reader="${id}" data-entry-id="${esc(entry)}">${text}</button>`;
  const card=(id,title,action,content)=>`<section data-place-reading-section="${id}"><header><h3>${title}</h3>${action}</header>${content}</section>`;
  const sections=[];
  if(body.trim() || author)sections.push(card('body','地点正文',author?command('edit',body.trim()?'编辑':'撰写正文'):'',body.trim()?`<p>${esc(body)}</p>`:''));
  if(stats.entries.length || author){
    const rows=stats.entries.map(e=>`<div class="lj-reading-entry"><div><b>${esc(e.title)}</b>${e.enabled===false?' <small>已暂停</small>':''}${author?command('exclusive-edit','编辑',e.id)+command('exclusive-duplicate','复制',e.id)+command('exclusive-toggle',e.enabled===false?'恢复':'暂停',e.id):''}</div><small>${esc(exclusiveEntryConditionText(e)||'适用于这个地点')}</small><p>${esc(e.body||'')}</p></div>`).join('');
    sections.push(card('exclusive','本地点专属词条',author?command('exclusive-new','＋新增'):'',rows));
  }
  if(stats.fragments.length || author || stats.boundCount){
    const rows=stats.fragments.map(f=>`<details class="lj-reading-generic" data-reading-fragment="${esc(materialPackageId(f.id))}"><summary>${esc(f.title)}</summary><p></p></details>`).join('');
    sections.push(card('generic','通用词条',author?command('place-bindings','管理挂接'):'',rows));
  }
  return `<article class="lj-place-reading" tabindex="0" aria-label="${esc(entity.name||'地点资料')}">${sections.join('') || '<p>暂无可读正文。</p>'}</article>`;
}
