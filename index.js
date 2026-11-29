// LJ-EXT-ENTRY: one deferred extension owner, with a separately loaded work surface.
import { startLivingJapan } from './src/bootstrap.js';

function start() {
  return startLivingJapan({ baseUrl: new URL('./', import.meta.url) }).catch(error => {
    console.error('[Living Japan] 启动失败', error);
    const retry = document.createElement('button');
    retry.type = 'button'; retry.id = 'living-japan-retry';
    retry.textContent = 'Living Japan · 重新打开';
    retry.title = error.message;
    retry.addEventListener('click', () => { retry.remove(); globalThis.LivingJapanReady = start(); }, {once:true});
    document.body.append(retry);
    throw error;
  });
}
if (!globalThis.LivingJapanReady) globalThis.LivingJapanReady = start();
