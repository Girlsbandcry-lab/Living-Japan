import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mapPalette,capitalMapPalette} from '../src/map-palette.js';
import {searchNumber} from '../ui/place-heading.js';

const css=readFileSync(new URL('../ui/runtime.css',import.meta.url),'utf8');
const controller=readFileSync(new URL('../ui/controller.js',import.meta.url),'utf8');
const block=(selector,sheet=css)=>sheet.slice(sheet.indexOf(selector+'{')).split('}')[0];

test('琉璃靛青搜索针在全国与首都圈共用日夜外边、内环与光晕，列表角标可与三位数并存',()=>{
  for(const [theme,expected] of Object.entries({
    day:['#234B82','#C84B31','#FBF9F4','#FFFDF8','rgba(255, 255, 255, 0.26)','rgba(35, 75, 130, 0.14)'],
    night:['#3B78C8','#E05A3F','#0B1421','#0B1421','rgba(195, 224, 255, 0.38)','rgba(59, 120, 200, 0.22)']
  })){
    for(const palette of [mapPalette(theme),capitalMapPalette(theme)]){
      assert.deepEqual([palette.searchPin,palette.searchPinActive,palette.searchPinRim,palette.searchPinActiveRim,palette.searchPinInnerRim,palette.searchClusterAura],expected);
    }
    assert.ok(css.includes('--search-pin-solid: '+expected[1]));
  }
  for(const n of [1,12,123]){
    const html=searchNumber(n,true,true);
    assert.equal(html.includes('lj-search-three-digits'),n===123);
    assert.ok(html.includes('>'+n+'</span>') && html.includes('data-place-mark="both"'));
  }
});

test('页目少于五页随页数分栏，普通、悬停、选中与键盘焦点都有自身样式',()=>{
  const drawer='body[data-layout] .lj-map-page-drawer';
  const defaults=block(drawer);
  assert.ok(defaults.includes('--lj-page-columns:5'));
  assert.ok(defaults.includes('repeat(var(--lj-page-columns),minmax(0,1fr))'));
  for(const n of [2,3,4])assert.ok(block(drawer+':has(>:nth-child('+n+'):last-child)').includes('--lj-page-columns:'+n));
  for(const setting of ['appearance:none','border-radius:5px','background:transparent','border:1px solid transparent'])assert.ok(block(drawer+'>button').includes(setting));
  assert.ok(block(drawer+'>button:hover').includes('border-color:var(--control-line)'));
  assert.ok(block(drawer+'>button[aria-current="page"]').includes('border-color:var(--accent)'));
  assert.ok(block(drawer+'>button:focus-visible').includes('outline:1px solid'));
});

test('小日历以当次宽度下的真实高度在首开、长地名和阅读切换时夹进视口',()=>{
  const code=controller.match(/function positionStoryPeek\([^]*?\n\}/)[0];
  for(const [layout,winWidth,winHeight,bodyHeight,reading] of [
    ['desktop',1150,760,180,false],['desktop',1150,760,580,false],
    ['portrait',700,550,710,false],['mobile',320,465,920,false],['desktop',1150,760,800,true]
  ]){
    const width=Math.min(reading?540:460,winWidth-16);
    const heightCap=reading?Math.min(680,winHeight-20):winHeight-16;
    const storyPeekNode={style:{},querySelector:()=>reading,get offsetHeight(){
      assert.equal(this.style.width,width+'px');
      assert.equal(this.style.maxHeight,heightCap+'px');
      return Math.min(bodyHeight,heightCap);
    }};
    const scope={layout,isStoryPeekOpen:()=>true,storyPeekNode,peekAnchorRect:{width:30,height:24,left:winWidth-35,bottom:winHeight-35},
      window:{innerWidth:winWidth,innerHeight:winHeight}};
    runInNewContext(code+'\npositionStoryPeek()',scope);
    const {left,top}=storyPeekNode.style;
    assert.ok(parseFloat(left)>=8 && parseFloat(left)+width<=winWidth-8);
    assert.equal(parseFloat(top),winHeight-storyPeekNode.offsetHeight-8);
  }
});
