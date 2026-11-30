// LJ-FAVORITE-STAR-20261130: map markers and interface icons share the same ten vertices.
export const favoriteStarInnerRadius = 0.46;
export const favoriteStarPoints = Array.from({ length: 10 }, (_, index) => {
  const angle = -Math.PI / 2 + index * Math.PI / 5;
  const radius = index % 2 ? favoriteStarInnerRadius : 1;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});
const points = favoriteStarPoints.map(point => point.join(',')).join(' ');
export const bookmarkPoints = [[-.55,-.93],[.55,-.93],[.64,-.84],[.64,.94],[0,.51],[-.64,.94],[-.64,-.84]];
const bookmark = bookmarkPoints.map(point=>point.join(',')).join(' ');
export const bookmarkOffset = 1.65;
export const placeMarkColors={
  day:{favoriteFill:'#F6B728',favoriteStroke:'#7C4D08',bookFill:'#2B847E',bookStroke:'#11423F',bookFold:'#B8ECE7',markHalo:'#FBF9F4'},
  night:{favoriteFill:'#FFD147',favoriteStroke:'#4A2C02',bookFill:'#4FD6CA',bookStroke:'#093330',bookFold:'#0E4A45',markHalo:'#0F1B29'},
};
export function placeMarkGeometry(favorite,content,x,y,markerR){
  if(!favorite&&!content)return null;
  const radius=Math.min(5.3,3+markerR*.175),stroke=radius<4.5?.7:.85,reach=radius+stroke;
  const bx=x-markerR*.72,by=y-markerR*.72, bookX=bx-(favorite&&content?radius*bookmarkOffset:0);
  return {favorite,content,x:bx,y:by,bookX,radius,stroke,reach,left:Math.min(bx-reach,bookX-.64*radius-stroke),top:by-reach,right:bx+reach,bottom:by+reach};
}
export function placeMarkIcon(favorite,content) {
  if(!favorite && !content)return '';
  const kind=favorite ? content?'both':'favorite' : 'content';
  const shape=(name,coords)=>`<polygon class="lj-mark-halo" points="${coords}"/><polygon class="lj-mark-${name}" points="${coords}"/>`;
  const book=content?`<g transform="translate(${favorite?-bookmarkOffset:0} 0)">${shape('book',bookmark)}<path class="lj-mark-fold" d="M-.46,-.51 H.46"/></g>`:'';
  return `<svg class="lj-place-medal" data-place-mark="${kind}" viewBox="${kind==='both'?'-2.48 -1.2 3.68 2.4':'-1.2 -1.2 2.4 2.4'}" aria-hidden="true" focusable="false" stroke-linejoin="round">${book}${favorite?shape('star',points):''}</svg>`;
}
export function favoriteStarIcon(marked) {
  return `<svg class="lj-favorite-star${marked ? ' lj-map-pick-favorite' : ''}" viewBox="-1.4 -1.4 2.8 2.8" aria-hidden="true" focusable="false" stroke-linejoin="round"><polygon points="${points}"/></svg>`;
}
