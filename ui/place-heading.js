import {placeMarkIcon} from '../src/favorite-star.js';
import {esc} from './dom.js';

// LJ-R7-PLACE-HEADING: the medal sits in the gap without occupying a text column.
export function placeHeading(type, name, favorite, hasContent, nameClass = '') {
  const mark=placeMarkIcon(favorite,hasContent);
  const tag=type ? `<i class="lj-place-type"><i class="lj-place-chip">${esc(type)}</i>${mark}</i>` : mark;
  return `${tag}<strong class="lj-place-label ${nameClass}">${esc(name)}</strong>`;
}
