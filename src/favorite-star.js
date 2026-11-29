// LJ-FAVORITE-STAR-20261130: map markers and interface icons share the same ten vertices.
export const favoriteStarInnerRadius = 0.44;
export const favoriteStarPoints = Array.from({ length: 10 }, (_, index) => {
  const angle = -Math.PI / 2 + index * Math.PI / 5;
  const radius = index % 2 ? favoriteStarInnerRadius : 1;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});
const points = favoriteStarPoints.map(point => point.join(',')).join(' ');
export const bookmarkPoints = [[-.65,-.88],[.65,-.88],[.65,.9],[0,.46],[-.65,.9]];
const bookmark = bookmarkPoints.map(point=>point.join(',')).join(' ');
export function placeMarkIcon(favorite,content) {
  if(!favorite && !content)return '';
  const kind=favorite ? content?'both':'favorite' : 'content';
  return `<svg class="lj-place-medal" data-place-mark="${kind}" viewBox="-1.35 -1.35 2.8 2.8" aria-hidden="true" focusable="false" stroke-linejoin="round">${favorite?`<polygon class="lj-mark-star" points="${points}"/>`:''}${content?`<polygon class="lj-mark-book" points="${bookmark}" ${favorite?'transform="translate(.66 .64) scale(.69)"':''}/>`:''}</svg>`;
}
export function favoriteStarIcon(marked) {
  return `<svg class="lj-favorite-star${marked ? ' lj-map-pick-favorite' : ''}" viewBox="-1.4 -1.4 2.8 2.8" aria-hidden="true" focusable="false" stroke-linejoin="round"><polygon points="${points}"/></svg>`;
}
