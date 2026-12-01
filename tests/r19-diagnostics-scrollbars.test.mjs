import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';

const root = new URL('../', import.meta.url);
const exec = promisify(execFile);
const browser = [
  process.env.CHROME_BIN,
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(dir => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map(name => join(dir,name))),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...(process.env.PATH || '').split(delimiter).flatMap(dir => ['chromium', 'chromium-browser', 'google-chrome'].map(name => join(dir,name))),
].find(path => path && existsSync(path));

// Executed in the real layout template. Only the chat/engine data comes from this fixture.
function checkDiagnostics(mountDiagnostics) {
  const layout = new URLSearchParams(location.search).get('layout');
  const desktop = layout === 'desktop';
  const page = document.querySelector(desktop ? '#ljDiagnosticsPage' : '[data-page-root="diagnostic"]');
  const shell = page.closest('.v7, .device');
  const find = selector => page.querySelector(selector);
  const record = {status:'expanded', prompt:'测试提示词', packageIds:['sent'],
    diagnostics:{matchedBeforeLinks:['weather'], blockedPackages:[{id:'paused',blocker:'package_off'}]}};
  const api = mountDiagnostics({
    layout, esc:String, engine:{data:{packages:[],places:[]}, normalizeSettings:() => ({})},
    bridge:{catalog:{}, store:{read:() => ({})}, session:{runtime:{readDiagnosticRecord:() => record}}},
  });
  page.hidden = false;
  document.body.dataset.layout = layout;
  function equal(actual, expected, what) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(layout+' '+what+' '+JSON.stringify({actual,expected}));
  }
  const buttons = () => [...page.querySelectorAll('[data-lj-diag-filter]')];
  function checkFilters(kind) {
    equal(buttons().map(b => b.dataset.ljDiagFilter), ['injected','closed','empty','all'], kind+' 顺序');
    equal(buttons().map(b => b.textContent.trim()), [kind==='actual'?'已带出 (1)':'会带出 (1)','被关掉 (1)','没写正文 (0)','全部 (3)'], kind+' 数量与名称');
    equal(find('[data-lj-diag-filter].on')?.dataset.ljDiagFilter, 'all', kind+' 当前筛选');
    equal(find('.is-status-unmet .check11-status, .is-status-unmet .lj-diag-side-col .tag')?.textContent, '条件未到', kind+' 行徽章');
  }
  checkFilters('actual');
  find('[data-lj-diag-metric="closed"]').click();
  equal(find('[data-lj-diag-filter].on')?.dataset.ljDiagFilter, 'closed', '统计卡');
  find('[data-lj-diag-record="preview"]').click();
  checkFilters('preview');
  api.openCalendarTrial(record);
  checkFilters('calendar');

  const probes = document.createElement('section');
  probes.innerHTML = '<div class="lj-map-pick-items"></div><div id="mapFeed"></div><div class="related-list7"><div class="lj-related-page-list"></div></div><div class="check11-channel"></div><div class="check11-reading"><pre></pre></div>';
  shell.append(probes);
  for (const theme of ['day','night']) {
    document.body.dataset.theme = shell.dataset.theme = theme;
    shell.classList.toggle('night', theme === 'night');
    for (const selector of ['.lj-map-pick-items','#mapFeed','.related-list7 .lj-related-page-list','.check11-channel','.check11-reading pre']) {
      const node = probes.querySelector(selector);
      node.style.cssText = 'height:30px;width:65px;overflow:scroll';
      node.textContent = '地点\n'.repeat(50);
      const style = pseudo => getComputedStyle(node,'::-webkit-scrollbar'+pseudo);
      equal([style('').width,style('').height], ['5px','5px'], theme+' '+selector+' 滚动条尺寸');
      equal(style('-thumb').backgroundColor, theme==='day'?'rgba(58, 82, 106, 0.4)':'rgba(142, 174, 208, 0.4)', theme+' '+selector+' 滑块色');
      equal([style('-button').display,style('-button').width,style('-button').height], ['none','0px','0px'], theme+' '+selector+' 箭头');
    }
    if (desktop) {
      equal(!!find('#check11Content .check11-filterbar > .check11-filters + .check11-search'), true, '横版搜索栏结构');
      const bar = getComputedStyle(find('.check11-filterbar')), button = getComputedStyle(buttons()[0]);
      const input = getComputedStyle(find('.check11-search'));
      equal([bar.height,bar.gap,bar.padding], ['36px','8px','0px 12px'], '原横版工具栏');
      equal([button.height,button.padding,button.fontSize,button.borderRadius], ['32px','6px 9px','13px','5px'], '原横版筛选按钮');
      equal([input.height,input.padding,input.fontSize,input.borderRadius,input.minWidth], ['28px','0px 10px','12.5px','5px','110px'], '原横版搜索');
      equal(input.backgroundColor, theme==='day'?'rgb(255, 254, 251)':'rgb(21, 37, 58)', theme+' 原横版搜索底色');
    } else {
      const bar = find('.mobile-diag-search'), input = find('[data-lj-diag-query]'), clear = find('[data-lj-diag-clear]');
      equal([bar.firstElementChild.textContent,input.parentElement===bar,clear.parentElement===bar], ['⌕',true,true], '一体输入框');
      equal([getComputedStyle(bar).borderTopWidth,getComputedStyle(input).borderTopWidth,getComputedStyle(input).backgroundColor], ['1px','0px','rgba(0, 0, 0, 0)'], theme+' 搜索边框');
      const panel = getComputedStyle(find('.mobile-diag-find')).backgroundColor;
      for (const button of buttons()) {
        const style = getComputedStyle(button);
        equal([style.borderTopWidth,style.backgroundColor!==panel,style.backgroundColor!=='rgba(0, 0, 0, 0)'], ['1px',true,true], theme+' 按钮底色与边界');
      }
      input.value = '没有此结果';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      equal(clear.hidden,false,'输入后可清除');
      clear.click();
      equal([input.value,clear.hidden],['',true],'清除后恢复');
    }
  }
}

test('第十九轮：三种真实窗口的诊断筛选、搜索栏和日夜滚动条', {skip: browser ? false : '需要 Chrome / Chromium / Edge，可设置 CHROME_BIN'}, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'living-japan-r19-'));
  t.after(() => rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150}));
  const layouts = ['desktop','portrait','mobile'];
  const server = createServer(async (req,res) => {
    const {pathname} = new URL(req.url,'http://localhost');
    try {
      if (pathname === '/') {
        res.setHeader('Content-Type','text/html; charset=utf-8');
        const frames = layouts.map(layout => '<iframe width="'+(layout==='desktop'?1100:340)+'" src="/ui/'+(layout==='desktop'?'desktop':'portrait')+'.html?layout='+layout+'"></iframe>');
        res.end('<!doctype html><body>'+frames.join('')+'<script>onload=()=>{document.body.textContent=JSON.stringify(Array.from(frames,w=>w.document.body.dataset.testResult||"fixture did not finish"))}</script>');
        return;
      }
      if (!/^\/(?:src|ui)\/[\w./-]+\.(?:js|css|html)$/.test(pathname)) { res.writeHead(404).end(); return; }
      let source = await readFile(new URL('.'+pathname,root),'utf8');
      if (pathname.endsWith('.html')) {
        const script = '<script type="module">import {mountDiagnostics} from "./diagnostics.js"; window.addEventListener("load",()=>{try{('+checkDiagnostics.toString()+')(mountDiagnostics);document.body.dataset.testResult="ok"}catch(e){document.body.dataset.testResult=String(e)}})</script>';
        source = source.replace('<script type="module" src="./controller.js"></script>', () => script);
      }
      res.setHeader('Content-Type', (pathname.endsWith('.html')?'text/html':pathname.endsWith('.css')?'text/css':'text/javascript')+';charset=utf-8');
      res.end(source);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => {server.closeAllConnections(); server.close();});
  const {stdout} = await exec(browser, ['--headless','--no-first-run','--disable-extensions',
    '--user-data-dir='+profile,'--dump-dom','http://127.0.0.1:'+server.address().port], {timeout:30000,maxBuffer:2**20});
  const output = stdout.match(/<body>(\[.*?\])<\/body>/s)?.[1];
  assert.ok(output,'Missing diagnostics browser result');
  assert.deepEqual(JSON.parse(output),layouts.map(() => 'ok'));
});
