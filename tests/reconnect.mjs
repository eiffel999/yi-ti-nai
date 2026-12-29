// node tests/reconnect.mjs
// Isolated in-memory room, ephemeral loopback listener and an empty Chrome profile.
// Reads static files only. Does not launch server.mjs, write saves or join any live room.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { strict as assert } from 'node:assert';
import puppeteer from 'puppeteer-core';
import { WebSocket, WebSocketServer } from 'ws';
import { Room } from '../server/room.mjs';
import { serveStatic } from '../server/static.mjs';
import level from '../shared/level1.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const records = [];
const report = (...xs) => { records.push(xs.join(' ')); console.log(...xs); };
const room = new Room(level, {log: report, addresses:()=>[{url:'http://127.0.0.1:12345',label:'test'}]});
const http = createServer((req,res) => {
  if (req.url === '/report') {
    let data = '';
    req.on('data', b => data += b);
    req.on('end', () => { report('client',data.split(' | ')[0]); res.writeHead(204).end(); });
    return;
  }
  return serveStatic(root, req, res);
});
const wss = new WebSocketServer({server:http, path:'/ws'});
wss.on('connection', c => room.connect(c));
http.listen(0,'127.0.0.1');
await once(http,'listening');
const address = '127.0.0.1:' + http.address().port;
const url = 'http://' + address + '/?q=low&nolock';
console.log('v2', address);
let browser;
const waitFor = async (name,fn,timeout=15000) => {
  const t = performance.now();
  while (!await fn()) {
    if (performance.now()-t > timeout) throw Error('timed out: '+name);
    await delay(65);
  }
  console.log('OK',name);
};
try {
  for (let i=0;i<3;i++) {
    const w = new WebSocket('ws://'+address+'/ws');
    await once(w,'open');
    w.send(JSON.stringify({t:'join',name:'bot'+i,slot:i}));
    await once(w,'message');
  }
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true, args:['--no-proxy-server','--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding'],
    defaultViewport:{width:760,height:440}
  });
  console.log(await browser.version());
  const errors=[];
  const open = async (target = url) => {
    const p = await browser.newPage();
    p.on('pageerror',e=>{ errors.push(e.message);console.log('error',e.message); });
    p.on('requestfailed',r=>console.log('request failed',r.url(),r.failure()?.errorText));
    await p.goto(target,{waitUntil:'domcontentloaded',timeout:30000});
    await p.waitForFunction(()=>window.__ready,{timeout:45000});
    return p;
  };
  const page=await open();
  const screen= p=>p.evaluate(()=>document.getElementById('ui').dataset.screen);
  const expired = await page.evaluate(async () => {
    const guard = await import('/guard.js');
    guard.local.set('ytn-rejoin', { t: Date.now() - 61000, name:'expired' });
    return guard.takeRejoin();
  });
  assert.equal(expired, null);
  assert.ok(await page.$$eval('.pick',els=>els.length)>=4);
  await page.click('.f-name input');
  await page.keyboard.type('Tester');
  await page.keyboard.press('Enter');
  await waitFor('lobby', async()=>await screen(page)==='lobby');
  assert.equal(await page.$eval('.addr b',e=>e.textContent),'http://127.0.0.1:12345');
  const slot=room.seats.findIndex(q=>q?.name==='Tester');
  assert.equal(slot,3);
  assert.equal(await page.$$eval('.lb-art .carton',els=>els.length),4);
  const initial=room.seats[slot].conn;
  room.start(7);
  await waitFor('zone 5: 4 players',async()=>await screen(page)==='game' && room.online().length===4 && room.s.cp===7);
  const hasAlive=()=>page.evaluate(()=>!!localStorage.getItem('ytn-alive'));
  await waitFor('armed',hasAlive);
  const duplicate = await open(url);
  assert.equal(duplicate.url(),url);
  assert.equal(await screen(duplicate),'title');
  assert.equal(room.seats[slot].conn,initial);
  await duplicate.close();
  await page.bringToFront();
  assert(await hasAlive());
  console.log('OK legacy URL, query and duplicate tab');
  const k=page.keyboard;
  const anchored=()=>!!(room.seats[slot].last.b&2);
  const keys=()=>page.evaluate(()=>document.querySelector('.nf-t').rows[4].innerText);
  assert.match(await keys(),/C.*Shift/);
  for(const key of ['KeyC','ShiftLeft','ControlLeft']){
    await k.down(key);
    if (key==='ControlLeft') {
      await delay(800);
      assert.equal(anchored(),false);
      console.log('OK Ctrl no longer anchors');
    } else {
      await waitFor(key+' anchor',anchored);
    }
    await k.up(key);
    await waitFor(key+' up',()=>!anchored());
  }
  const prompt=async (accept) => {
    await k.down('ControlLeft');
    await delay(180);
    const shown = new Promise((resolve,reject)=>{
      const t=setTimeout(()=>reject(Error('no dialog')),7000);
      page.once('dialog',async d=>{
        clearTimeout(t);
        console.log('dialog',d.type(),accept?'leave':'cancel');
        try { await (accept?d.accept():d.dismiss()); resolve(); } catch(e){reject(e);}
      });
    });
    // DevTools keyboard events bypass Chrome's shortcut manager. Ask Chrome to
    // actually close this page, with beforeunload enabled, while Ctrl is held.
    await page.close({runBeforeUnload:true});
    await shown;
  };
  await k.down('ShiftLeft');
  await waitFor('held key before cancel',anchored);
  await prompt(false);
  await delay(550);
  console.log('cancel: anchor after dialog',anchored(),'same connection',room.seats[slot].conn===initial);
  await waitFor('no stuck key',()=>!anchored());
  assert.equal(await page.evaluate(()=>localStorage.getItem('ytn-rejoin')),null);
  await k.up('ShiftLeft');
  await k.up('ControlLeft');
  assert.equal(room.seats[slot].conn,initial);
  await k.down('KeyC');
  await k.down('KeyW');
  await waitFor('C+W movement',()=>anchored()&&room.seats[slot].last.mz<0);
  console.log('C+W',room.seats[slot].last,'connections',room.online().length);
  await k.up('KeyW');await k.up('KeyC');
  await delay(350);
  await waitFor('release C+W',()=>!anchored());
  initial.terminate();
  await waitFor('connection replaced on same seat',()=>room.online().length===4 && room.seats[slot].conn!==initial);
  await waitFor('back in game',async()=>await screen(page)==='game');
  await delay(800);
  await prompt(true);
  await waitFor('page actually closed',()=>page.isClosed() && room.online().length===3);
  const reopened=await open();
  await delay(1600);
  console.log('reopened page',await screen(reopened),'on seat',room.seats[slot]?.conn!=null,'total',room.online().length);
  assert.equal(await screen(reopened),'title');
  assert.equal(room.online().length,3);
  assert.equal(await reopened.$eval('.pk-form [type=submit] b',el=>el.textContent),'继续上一局');
  await reopened.click('.pick[data-slot="0"]');
  await reopened.click('.pk-form [type=submit]');
  await waitFor('manual resume with new model on same seat',async()=>await screen(reopened)==='game'&&room.seats[slot]?.name==='Tester'&&room.online().length===4);
  assert.equal(room.seats[slot].model,'carton');
  assert.equal(await reopened.evaluate(()=>localStorage.getItem('ytn-rejoin')),null);
  assert(records.some(r=>r.includes('代码 1001')));
  assert(records.some(r=>r.includes('代码 1006')));
  assert(!records.some(r=>r.includes('上次对局未正常结束')));
  await reopened.keyboard.press('Escape');
  await waitFor('pause menu',async()=>await screen(reopened)==='pause');
  await reopened.evaluate(()=>{
    const b=document.querySelector('[data-scr="pause"] [data-act="leave"]');
    b.click(); b.click();
  });
  await waitFor('explicit leave',async()=>await screen(reopened)==='title'&&room.online().length===3&&!room.seats[slot]);
  const saved=await reopened.evaluate(()=>['ytn-token','ytn-alive','ytn-rejoin'].map(k=>localStorage.getItem(k)));
  assert.deepEqual(saved,[null,null,null]);
  await reopened.reload({waitUntil:'domcontentloaded'});
  await reopened.waitForFunction(()=>window.__ready,{timeout:45000});
  await delay(500);
  assert.equal(await screen(reopened),'title');
  assert.equal(room.online().length,3);
  console.log('OK manual quit stays out on reload');
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close().catch(()=>{});
  clearInterval(room.beat); room.stop();
  for (const c of wss.clients) c.terminate();
  wss.close();http.closeAllConnections();http.close();
}
