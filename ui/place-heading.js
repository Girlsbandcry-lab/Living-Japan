import {placeMarkIcon} from '../src/favorite-star.js';
import {esc} from './dom.js';

// LJ-R8-PLACE-HEADINGS: each surface puts the name, category and mark where they are read.
export function focusHeading(name, favorite, hasContent) {
  const mark=placeMarkIcon(favorite,hasContent);
  return esc(name)+(mark ? `<span class="lj-title-medal">${mark}</span>` : '');
}

export function searchHeading(name, favorite, hasContent) {
  return placeMarkIcon(favorite,hasContent)+esc(name);
}

export function focusMetadata(entity, trails, links) {
  const type=entity.displayType || entity.type;
  if (!type || entity.isAdministrative && trails.some(trail=>{
    const leaf=trail.at(-1);
    return [leaf?.displayType,leaf?.type,leaf?.name,leaf?.label,leaf?.nameJa].includes(type);
  })) return links;
  const chip=`<span class="lj-place-chip">${esc(type)}</span>`;
  return links ? chip+'<span aria-hidden="true"> · </span>'+links : chip;
}

export function searchMetadata(type, location) {
  const chip=type ? `<i class="lj-place-chip">${esc(type)}</i>` : '';
  const area=location && location!==type ? `<i class="lj-search-location">${esc(location)}</i>` : '';
  return chip+area;
}

export function listHeading(type, name, favorite, hasContent, nameClass = '') {
  const mark=placeMarkIcon(favorite,hasContent);
  const nameMarkup=`<strong class="lj-place-label ${nameClass}">${esc(name)}</strong>`;
  if(!type)return mark+nameMarkup;
  if(!mark)return `<i class="lj-list-chip lj-place-chip">${esc(type)}</i>`+nameMarkup;
  const letters=Array.from(type),last=letters.pop();
  const state=favorite && hasContent ? 'both' : 'single';
  const tail=`<i class="lj-chip-end">${esc(last)}${mark}</i>`;
  return `<i class="lj-list-chip lj-place-chip is-marked" data-medal-width="${state}">${esc(letters.join(''))}${tail}</i>`+nameMarkup;
}
