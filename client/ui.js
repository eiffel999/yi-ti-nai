// 界面层：标题 / 大厅 / HUD / 暂停 / 通关 / 断线。只管 DOM，不碰联机和渲染。
import { FLAVORS } from '/shared/constants.js';
import * as art from './ui-art.js'; import skins from './skins/list.js';
const skinOf = id => skins.find(s => s.id === id), skinImg = (s, seat) => `<img class="skin-img" src="${s.art(seat)}" alt="${s.name}" draggable="false">`;
import { EMOTES, CONTROLS, CONTROLS_NOTE, ALLERGEN, NAMES, TAUNTS, giveAwards } from './ui-text.js';
export { EMOTES };

const SAVE = 'yitinai.settings', WHO = 'yitinai.me';
const DEFAULTS = { quality: 'mid', master: .8, music: .6, sfx: .9, sens: 1, invertY: false };
// 主程序没传 zones 时，用手册里的高度顶着
const ZONES0 = [['冷库', 18], ['灌装线', 22], ['搅拌塔', 24], ['码垛仓', 24], ['屋顶', 22]];

const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 无痕模式等：不存也能玩 */ } };
const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const pad = v => (v < 10 ? '0' : '') + v;
const clock = ms => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return (h ? h + ':' : '') + pad(m) + ':' + pad(t % 60); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const keycaps = s => s.replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>');
const today = () => { const d = new Date(); return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()); };

const controlsHTML = () => `<table class="nf-t"><thead><tr><th>项目</th><th>键鼠</th><th>手柄</th></tr></thead><tbody>${CONTROLS.map(([a, b, c]) => `<tr><th>${a}</th><td>${keycaps(b)}</td><td>${keycaps(c) || '<i class="nil"></i>'}</td></tr>`).join('')}</tbody></table><p class="nf-n">${CONTROLS_NOTE}</p>`;
const slider = (k, name, min, max, step) => `<label class="set-r"><span>${name}</span><input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}"><output data-out="${k}"></output></label>`;
const settingsHTML = () => `<div class="set"><div class="set-r"><span>画质</span><div class="seg" data-seg="quality"><button type="button" value="low">省电</button><button type="button" value="mid">标准</button><button type="button" value="high">拉满</button></div></div>
${slider('master', '总音量', 0, 1, .05)}${slider('music', '音乐', 0, 1, .05)}${slider('sfx', '音效', 0, 1, .05)}${slider('sens', '视角速度', .2, 3, .1)}
<label class="set-r"><span>上下反转</span><input type="checkbox" data-set="invertY"><b class="box"></b></label></div><p class="nf-n">卡就选“省电”。选了还卡，就怪队友。</p>`;

/** on 里的回调都可以不给；createUI 执行期间不会调用任何回调 */
export function createUI({ on = {}, root = document.getElementById('ui') } = {}) {
  const call = (k, ...a) => { if (on[k]) on[k](...a); };
  const settings = load(SAVE, DEFAULTS), me = load(WHO, { name: '', slot: null });
  let screen = '', isHost = false, you = -1, opts = { checkpoints: true, sour: false, from: -1 }, chatOpen = false, zones = [], zonesRef = null;

  root.innerHTML = art.dotSprites() + `
<section class="scr s-title" data-scr="title">
  <div class="pk">
    <div class="pk-fin"><span>此处开启</span></div>
    <div class="pk-top"><p class="pk-spec">净含量：4 盒 × 1 条命<br>配料：铁链、手滑、塑料友情</p>${art.logo()}<p class="pk-slogan">四盒奶，一条链，谁也别想先走</p></div>
    ${art.milkWave()}
    <form class="pk-form" autocomplete="off">
      <label class="f-name"><span>奶名</span><input name="name" maxlength="8" spellcheck="false" autocomplete="off"></label>
      <div class="f-slot"><span>口味</span><div class="slots" style="--n:${FLAVORS.length + skins.length}">${FLAVORS.map((f, i) => `<button type="button" class="pick" data-slot="${i}" aria-pressed="false" title="${f.flavor}">${art.miniCarton(i)}<b>${f.name}</b></button>`).join('')}${skins.map(s => `<button type="button" class="pick" data-skin="${s.id}" aria-pressed="false" title="${s.name}">${skinImg(s, 0)}<b>${s.name}</b></button>`).join('')}</div></div>
      <button class="tear big" type="submit"><b>撕开，进厂</b></button>
    </form>
    <div class="pk-foot"><div class="date"><span>生产日期</span><i class="dm-day"></i><span>保质期至</span><em>摔下去为止</em></div>${art.boxMarks()}${art.barcode('一提奶-第一关-越库', 110, 34)}</div>
  </div>
  <div class="pk-side"><span>第一关　越库</span></div>
  <aside class="nf tabs"><header><button type="button" class="on" data-tab="0">操作成分表</button><button type="button" data-tab="1">设置</button></header><div data-pane="0">${controlsHTML()}<p class="allergen">${ALLERGEN}</p></div><div data-pane="1" hidden>${settingsHTML()}</div></aside>
</section>

<section class="scr s-lobby" data-scr="lobby">
  <header class="lb-h"><i class="lg">${art.logoSmall()}</i><h1 class="hv lb-count"></h1><button type="button" class="plain" data-act="leave">不玩了，退出</button></header>
  <div class="lb-row"><i class="lb-belt"></i>${FLAVORS.map((f, i) => `<div class="lb-slot" data-slot="${i}"><div class="lb-art"></div><div class="lb-tag"><b class="nm"></b><span class="sub"></span></div></div>`).join('')}<svg class="lb-chain" viewBox="0 0 1200 120" aria-hidden="true"></svg></div>
  <div class="lb-doc">
    <div class="lb-addr"><h2>收货地址</h2><p>发给室友，浏览器打开就能进。点一下就复制。</p><div class="addrs"></div></div>
    <div class="lb-opts"><h2>包装要求</h2>
      <div class="opt"><span>存档点</span><div class="seg" data-lseg="checkpoints"><button type="button" value="1">有</button><button type="button" value="0">没有，我们硬核</button></div></div>
      <div class="opt"><span>过期酸奶</span><div class="seg" data-lseg="sour"><button type="button" value="0">不加</button><button type="button" value="1">加，从楼底涨上来</button></div></div>
      <div class="opt"><span>从哪爬</span><select data-from></select></div>
      <p class="lb-wait"></p></div>
    <div class="lb-go"><button type="button" class="tear big" data-act="start"><b>锁上链子，发货</b></button><p class="lb-tip"></p></div>
  </div>
</section>

<section class="hud" data-hud>
  <div class="bar"><div class="b-body"><div class="b-lay b-base"></div><div class="b-lay b-fill"></div><div class="b-lay b-sour"></div></div><i class="b-best"></i><svg class="b-leads" aria-hidden="true">${FLAVORS.map(() => '<g><path/><path/></g>').join('')}</svg><div class="b-tags">${FLAVORS.map((f, i) => `<div class="b-tag" data-slot="${i}" hidden><span class="nm"></span><b class="st"></b></div>`).join('')}</div></div>
  <div class="meter"><div class="m-time"></div><div class="m-h"><b></b><span></span></div><div class="m-x"><span class="m-cp"></span><span class="m-falls"></span></div><div class="m-net"><i></i><span></span></div></div>
  <div class="tape" hidden><div><small></small><b class="hv"></b><span></span></div></div>
  <div class="stamp" hidden><div class="in"><b class="hv"></b><span></span></div></div>
  <div class="hint" hidden><b>小贴士</b><span></span></div>
  <div class="tens" data-lv="0"><svg viewBox="0 0 232 24" aria-hidden="true">${art.chain(4, 12, 228, 12, 0, .95)}</svg><span>链子绷紧了，蹲住！</span></div>
  <div class="hold" hidden><span>按住别松，全队回存档点</span><i></i></div>
  <div class="sour" hidden>${art.sourWave()}<p></p></div>
  <div class="wheel" hidden>${EMOTES.map((e, i) => `<button type="button" data-emote="${e.id}" class="w${i}">${art.emoteFace(e.id)}<span><kbd>${i + 1}</kbd>${e.label}</span></button>`).join('')}</div>
  <div class="chat"><div class="log"></div><input class="say" maxlength="60" autocomplete="off" placeholder="说点什么，回车发送" hidden></div>
</section>
<div class="lost" hidden><b>主机没声了</b><span>正在重新拴链子……</span></div>

<section class="scr s-pause" data-scr="pause">
  <div class="ps-menu"><h1 class="hv">歇一口</h1><p>没有真的暂停。你在这儿歇着，队友还拴在你身上。进度每 2 秒自动保存。</p>
    <button type="button" class="tear big" data-act="resume"><b>回去接着爬</b></button>
    <div class="host-only"><button type="button" class="tear alt" data-act="restart" data-ask="真重来？再点一下"><b>全队从头再来</b></button>
    <button type="button" class="tear alt" data-act="toLobby" data-ask="都带走？再点一下"><b>全队回大厅</b></button></div>
    <button type="button" class="tear alt" data-act="leave" data-ask="真走？再点一下"><b>剪断链子，走人</b></button></div>
  <div class="nf"><header><b>操作成分表</b></header>${controlsHTML()}</div>
  <div class="nf"><header><b>设置</b></header>${settingsHTML()}<div class="nf-end">${art.boxMarks()}${art.barcode('歇一口-队友还拴着', 110, 34)}</div></div>
</section>

<section class="scr s-finish" data-scr="finish">
  <div class="fn-doc"><header><div><h1 class="hv">越库成功</h1><p>本批次检验完毕，准予出厂</p></div><div class="fn-seal"><b class="hv">合格</b></div></header>
    <div class="fn-sum"><div><span>全程用时</span><i class="fn-time"></i></div><div><span>全队重来</span><i class="fn-falls"></i><span>次</span></div></div>
    <div class="fn-list"></div>
    <footer><div class="host-only"><button type="button" class="tear" data-act="restart"><b>再来一提</b></button><button type="button" class="plain" data-act="toLobby">全队回大厅</button></div><p class="fn-wait">等房主再开一车</p><button type="button" class="plain" data-act="leave">下班走人</button>${art.barcode('越库成功-一提奶-4盒', 150, 34)}</footer></div>
</section>

<section class="scr s-disc" data-scr="disconnected">
  <div class="ds-doc">${art.brokenChain()}<h1 class="hv">链子断了</h1><p class="ds-msg"></p><div class="ds-btn"><button type="button" class="tear" data-act="rejoin"><b>现在就重连</b></button><button type="button" class="plain" data-act="leave">回标题页</button></div></div>
</section>
<div class="toasts"></div>`;

  const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)];
  const scr = Object.fromEntries($$('[data-scr]').map(e => [e.dataset.scr, e])), hud = $('[data-hud]');

  // ───────── 切换界面
  function show(name, info) {
    const was = screen; screen = name; for (const k in scr) scr[k].classList.toggle('on', k === name);
    hud.classList.toggle('on', name === 'game' || name === 'pause'); hud.classList.toggle('dim', name === 'pause');
    root.dataset.screen = name; closeChat(); emoteWheel(false); resetAsk(); lostEl.hidden = conn !== 'lost' || name === 'disconnected';
    if (name === 'title' || name === 'lobby') clearHud();
    if (name === 'title' && was !== 'title') { if (!nameIn.value) nameIn.value = me.name; setTimeout(() => screen === 'title' && nameIn.focus({ preventScroll: true }), 30); }
    if (name === 'disconnected') $('.ds-msg').textContent = info?.msg || '正在自动重连，进度还在主机上。连不上就看看虚拟局域网断没断，主机那个黑窗口关没关。';
    root.classList.toggle('host', isHost);
    const a = document.activeElement; if (a && a !== document.body && root.contains(a) && !scr[name]?.contains(a)) a.blur(); // 不然滑块留着焦点，游戏收不到按键
    if (name === 'game') measure();
  }

  // ───────── 标题页
  const nameIn = $('.f-name input'), picks = $$('.pick'); const pickKey = b => b.dataset.skin ?? +b.dataset.slot, submitText = $('.pk-form [type=submit] b');
  let pick = skinOf(me.skin) ? me.skin : Number.isInteger(me.slot) && FLAVORS[me.slot] ? me.slot : null; // 数字=奶盒座位，字符串=皮肤
  function offerResume(name) { nameIn.value = name; submitText.textContent = '继续上一局'; }
  nameIn.value = me.name; nameIn.placeholder = NAMES[Math.random() * NAMES.length | 0];
  const paintPicks = () => picks.forEach(b => b.setAttribute('aria-pressed', pickKey(b) === pick));
  picks.forEach(b => b.addEventListener('click', () => { pick = pick === pickKey(b) ? null : pickKey(b); paintPicks(); })); paintPicks();
  $('.pk-form').addEventListener('submit', e => { e.preventDefault(); me.name = nameIn.value.trim().slice(0, 8) || nameIn.placeholder; me.slot = typeof pick === 'number' ? pick : null; me.skin = typeof pick === 'string' ? pick : null; store(WHO, me); submitText.textContent = '撕开，进厂'; call('join', { name: me.name, slot: me.slot, model: me.skin || 'carton' }); });
  art.dotText($('.dm-day')).set(today());
  $$('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => { const box = b.closest('.tabs'); $$('[data-tab]', box).forEach(x => x.classList.toggle('on', x === b)); $$('[data-pane]', box).forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; }); }));

  // ───────── 设置（标题页和暂停页各一份，互相同步）
  function paintSettings() {
    $$('[data-set]').forEach(i => { const v = settings[i.dataset.set]; if (i.type === 'checkbox') i.checked = !!v; else { i.value = v; i.style.setProperty('--p', (v - i.min) / (i.max - i.min) * 100 + '%'); } });
    $$('[data-out]').forEach(o => { const v = settings[o.dataset.out]; o.textContent = o.dataset.out === 'sens' ? (+v).toFixed(1) : Math.round(v * 100); });
    $$('[data-seg="quality"] button').forEach(b => b.setAttribute('aria-pressed', b.value === settings.quality));
  }
  const setOne = (k, v) => { settings[k] = v; store(SAVE, settings); paintSettings(); call('settings', { ...settings }); };
  $$('[data-set]').forEach(i => i.addEventListener('input', () => setOne(i.dataset.set, i.type === 'checkbox' ? i.checked : +i.value)));
  $$('[data-seg="quality"] button').forEach(b => b.addEventListener('click', () => setOne('quality', b.value)));
  if (!['low', 'mid', 'high'].includes(settings.quality)) settings.quality = DEFAULTS.quality;
  for (const k of ['master', 'music', 'sfx', 'sens']) if (!Number.isFinite(settings[k])) settings[k] = DEFAULTS[k];
  settings.invertY = !!settings.invertY; paintSettings();

  // ───────── 按钮。带 data-ask 的要点两下
  let askT = 0;
  function resetAsk() { clearTimeout(askT); $$('.ask').forEach(b => { b.classList.remove('ask'); b.firstChild.textContent = b.dataset.txt; }); }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.ask && !b.classList.contains('ask')) { resetAsk(); b.dataset.txt = b.firstChild.textContent; b.classList.add('ask'); b.firstChild.textContent = b.dataset.ask; askT = setTimeout(resetAsk, 2600); return; }
    resetAsk(); const a = b.dataset.act;
    if (a === 'start') call('start', { ...opts }); else if (a === 'rejoin') call('join', { name: me.name, slot: me.slot }); else call(a);
  });

  // ───────── 大厅
  const slots = $$('.lb-slot'), chainSvg = $('.lb-chain'), slotKey = []; let addrKey = null;
  const paintOpts = () => $$('[data-lseg] button').forEach(b => { b.setAttribute('aria-pressed', opts[b.parentNode.dataset.lseg] === (b.value === '1')); b.disabled = !isHost; }); const fromEl = $('[data-from]'); let fromKey = '';
  fromEl.addEventListener('change', () => { if (!isHost) return; opts.from = +fromEl.value; call('opts', { ...opts }); });
  const paintFrom = (cps, last, live) => { const k = JSON.stringify([cps, last, live]); if (k !== fromKey) { fromKey = k; fromEl.replaceChildren(...(live ? [new Option(`接着刚才，${live.y} 米`, -2)] : []), new Option('地面，从头爬', -1), ...cps.map(c => new Option(`${c.y} 米　${c.name}${c.i === last ? '（上次到这）' : ''}`, c.i))); } fromEl.value = String(opts.checkpoints || opts.from === -2 ? opts.from : -1); fromEl.disabled = !isHost || !(opts.checkpoints || live); };
  $$('[data-lseg] button').forEach(b => b.addEventListener('click', () => { const k = b.parentNode.dataset.lseg, v = b.value === '1'; if (!isHost || opts[k] === v) return; opts[k] = v; paintOpts(); call('opts', { ...opts }); }));
  function setLobby({ you: y = -1, isHost: h = false, players = [], addresses = [], opts: o, cps = [], lastCp = -1, live = null } = {}) {
    you = y; isHost = !!h; root.classList.toggle('host', isHost); if (o) opts = { checkpoints: o.checkpoints !== false, sour: !!o.sour, from: o.from ?? -1 }; paintFrom(cps, lastCp, live);
    const cnt = players.filter(Boolean).length;
    $('.lb-count').textContent = cnt >= 4 ? '一提齐了' : `还差 ${4 - cnt} 盒成一提`;
    slots.forEach((d, i) => {
      const p = players[i], key = p ? p.model || 'carton' : 'e', skin = p && skinOf(p.model);
      if (slotKey[i] !== key) { slotKey[i] = key; d.classList.toggle('empty', !p); $('.lb-art', d).innerHTML = skin ? skinImg(skin, i) : art.carton(p ? i : null); }
      $('.nm', d).textContent = p ? p.name : '缺货'; d.classList.toggle('me', i === y);
      $('.sub', d).textContent = p ? [i === y ? '你' : '', p.host || (i === y && isHost) ? '房主' : '', p.ping > 0 ? Math.round(p.ping) + ' ms' : ''].filter(Boolean).join('　') : FLAVORS[i].flavor;
    });
    const on4 = [0, 1, 2, 3].filter(i => players[i]), ck = on4.join();
    if (chainSvg.dataset.k !== ck) { chainSvg.dataset.k = ck; chainSvg.innerHTML = on4.slice(1).map((b, k) => art.chain(on4[k] * 300 + 150, 24, b * 300 + 150, 24, 26 + 7 * (b - on4[k]), 1.5)).join(''); }
    const ak = addresses.map(a => a.url + a.label).join('|');
    if (ak !== addrKey) {
      addrKey = ak; const box = $('.addrs'); box.textContent = addresses.length ? '' : '主机还没报地址';
      addresses.slice(0, 4).forEach(a => { const b = el('<button type="button" class="addr"><b></b><span></span><i>复制</i></button>'); b.children[0].textContent = a.url; b.children[1].textContent = a.label || ''; b.addEventListener('click', () => copy(a.url, b)); box.append(b); });
    }
    paintOpts();
    $('.lb-wait').textContent = isHost ? '' : '包装要求由房主定，有意见去找房主。';
    $('.lb-tip').textContent = isHost ? (cnt < 4 ? `${cnt} 盒也能发，没人拉你别哭` : '四盒都到了，别磨蹭') : '等房主上锁，趁现在先吵一架';
    $('[data-act=start]').disabled = !isHost; $('[data-act=start]').firstChild.textContent = isHost ? '锁上链子，发货' : '等房主上锁';
  }
  async function copy(text, b) {
    let ok = false;
    if (window.isSecureContext && navigator.clipboard) try { await navigator.clipboard.writeText(text); ok = true; } catch { /* 走退路 */ }
    if (!ok) { const t = document.createElement('textarea'); t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;left:0;top:0;opacity:0'; document.body.append(t); t.select(); t.setSelectionRange(0, text.length); try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); }
    const i = b.lastElementChild; clearTimeout(b._t); i.textContent = ok ? '已复制' : '按 Ctrl+C'; b.classList.toggle('done', ok);
    if (!ok) { const r = document.createRange(); r.selectNodeContents(b.firstChild); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    b._t = setTimeout(() => { i.textContent = '复制'; b.classList.remove('done'); }, 1800);
  }

  // ───────── HUD：每帧调用，全部先比较再写 DOM
  const bar = $('.bar'), fill = $('.b-fill'), sourLay = $('.b-sour'), best = $('.b-best'), tags = $$('.b-tag'), tagNm = tags.map(t => $('.nm', t)), tagSt = tags.map(t => $('.st', t)), leads = $$('.b-leads g');
  const time = art.dotText($('.m-time')), hNum = $('.m-h b'), hTop = $('.m-h span'), mCp = $('.m-cp'), mFalls = $('.m-falls'), net = $('.m-net'), netT = $('.m-net span'), tens = $('.tens'), sour = $('.sour'), sourT = $('.sour p');
  const c = { sec: -1, h10: NaN, top: NaN, fill: -1, best: -1, cp: null, zone: null, falls: -1, tens: 0, gap: null, sy: -1, tag: [{}, {}, {}, {}] };
  const order = [0, 1, 2, 3], want = [0, 0, 0, 0], real = [0, 0, 0, 0], live = [false, false, false, false];
  let H = 400, em = 16, tagH = 18, gapX = 26;
  function measure() { H = bar.clientHeight || H; em = parseFloat(getComputedStyle(bar).fontSize) || 16; tagH = em * 1.5; gapX = em * 1.5; c.fill = c.sy = c.best = -1; for (const t of c.tag) t.y = t.r = NaN; }
  function setZones(list) {
    if (!list?.length) return; zones = list; const y0 = zones[0].y0, sum = zones[zones.length - 1].y1 - y0;
    const html = zones.map(z => `<div style="height:${(z.y1 - z.y0) / sum * 100}%"><span></span></div>`).reverse().join('');
    $$('.b-lay').forEach(l => { l.innerHTML = html; $$('span', l).forEach((s, i) => { s.textContent = zones[zones.length - 1 - i].name; }); });
  }
  { let y = 0; setZones(ZONES0.map(([name, h]) => ({ name, y0: y, y1: y += h }))); }
  function clearHud() { log.textContent = ''; hint(null); tape.hidden = stamp.hidden = sour.hidden = true; c.gap = null; resetHold(0); }

  function setHud(d) {
    if (d.zones && d.zones !== zonesRef) { zonesRef = d.zones; setZones(d.zones); }
    const top = d.top || 110, h = d.height || 0;
    if (d.timeMs != null) { const s = d.timeMs / 1000 | 0; if (s !== c.sec) { c.sec = s; time.set(clock(d.timeMs)); } }
    const h10 = Math.round(h * 10); if (h10 !== c.h10) { c.h10 = h10; hNum.textContent = (h10 / 10).toFixed(1); }
    if (top !== c.top) { c.top = top; hTop.textContent = `/ ${Math.round(top)} 米`; }
    const f = Math.round(clamp(1 - h / top, 0, 1) * H); if (f !== c.fill) { c.fill = f; fill.style.clipPath = `inset(${f}px 0 0 0)`; }
    if (d.best != null) { const b = Math.round(clamp(1 - d.best / top, 0, 1) * H); if (b !== c.best) { c.best = b; best.style.transform = `translateY(${b}px)`; } }
    if (d.zoneName !== undefined && d.zoneName !== c.zone) { c.zone = d.zoneName; if (!c.cp) mCp.textContent = c.zone || ''; }
    if (d.cpName !== undefined && d.cpName !== c.cp) { c.cp = d.cpName; mCp.textContent = c.cp ? '存档：' + c.cp : c.zone || ''; }
    if (d.falls != null && d.falls !== c.falls) { c.falls = d.falls; mFalls.textContent = d.falls ? `重来 ${d.falls} 次` : ''; }
    // 铁链紧张度：分 4 档，松的时候完全不显示
    const t = d.tension || 0, lv = t > .95 ? 3 : t > .8 ? 2 : t > .6 ? 1 : 0; if (lv !== c.tens) { c.tens = lv; tens.dataset.lv = lv; }
    // 过期酸奶：离自己 9 米以内屏幕底边开始冒酸奶
    const g = d.sourGap == null ? null : Math.round(d.sourGap * 10) / 10;
    if (g !== c.gap) {
      c.gap = g; const hot = g != null && g < 9; if (sour.hidden === hot) sour.hidden = !hot;
      if (hot) { sourT.textContent = g > .3 ? `过期酸奶离你 ${g.toFixed(1)} 米` : '泡进酸奶里了'; sour.style.setProperty('--up', (1 - clamp(g, 0, 9) / 9).toFixed(2)); sour.classList.toggle('near', g < 4); }
    }
    const sy = d.sourY ?? (g == null ? null : h - g), s = sy == null ? H + 9 : Math.round(clamp(1 - sy / top, 0, 1) * H); if (s !== c.sy) { c.sy = s; sourLay.style.clipPath = `inset(${s}px 0 0 0)`; }
    if (d.players) layoutTags(d.players, top);
  }
  function layoutTags(players, top) {
    for (let i = 0; i < 4; i++) live[i] = false;
    for (let k = 0; k < players.length; k++) {
      const p = players[k]; if (!p) continue; const i = p.slot, q = c.tag[i]; live[i] = true;
      if (!q.on) { q.on = true; tags[i].hidden = false; leads[i].style.display = ''; q.y = q.r = NaN; }
      if (q.nm !== p.name) { q.nm = p.name; tagNm[i].textContent = p.name || FLAVORS[i].name; } const mine = i === you; if (q.me !== mine) { q.me = mine; tags[i].classList.toggle('me', mine); }
      const st = p.hang ? '吊着' : p.anc ? '赖着' : p.ping > 220 ? '卡' : ''; if (q.st !== st) { q.st = st; tagSt[i].textContent = st; }
      want[i] = real[i] = clamp(1 - p.y / top, 0, 1) * H;
    }
    for (let i = 0; i < 4; i++) if (!live[i] && c.tag[i].on !== false) { c.tag[i].on = false; tags[i].hidden = true; leads[i].style.display = 'none'; }
    // 名牌按高度排开，挤在一起时错开，用引线连回真实位置
    for (let a = 1; a < 4; a++) { const v = order[a]; let b = a - 1; while (b >= 0 && real[order[b]] > real[v] + 1.5) { order[b + 1] = order[b]; b--; } order[b + 1] = v; }
    let prev = -1e9; for (let a = 0; a < 4; a++) { const i = order[a]; if (!live[i]) continue; if (want[i] < prev + tagH) want[i] = prev + tagH; prev = want[i]; }
    let lim = H; for (let a = 3; a >= 0; a--) { const i = order[a]; if (!live[i]) continue; if (want[i] > lim) want[i] = lim; lim = want[i] - tagH; }
    for (let i = 0; i < 4; i++) {
      if (!live[i]) continue; const q = c.tag[i], y = Math.round(want[i]), r = Math.round(real[i]); if (y === q.y && r === q.r) continue;
      if (y !== q.y) tags[i].style.transform = `translate(${gapX}px,${y}px) translateY(-50%)`; q.y = y; q.r = r; const line = `M0 ${r}H${em * .4}L${gapX - em * .2} ${y}h${em * .4}`; leads[i].firstChild.setAttribute('d', line); leads[i].lastChild.setAttribute('d', line);
    }
  }

  // ───────── 一次性提示
  const tape = $('.tape'), stamp = $('.stamp'), hintEl = $('.hint'), toasts = $('.toasts'), timers = {};
  const flash = (node, key, ms) => { clearTimeout(timers[key]); node.hidden = false; node.classList.remove('go', 'bye'); void node.offsetWidth; node.classList.add('go'); timers[key] = setTimeout(() => { node.classList.add('bye'); timers[key] = setTimeout(() => { node.hidden = true; }, 320); }, ms); };
  const tapeUp = (a, b, s, ms) => { $('small', tape).textContent = a; $('b', tape).textContent = b; $('span', tape).textContent = s; flash(tape, 'tape', ms); };
  function zoneTitle(name, subtitle = '') { const i = zones.findIndex(z => z.name === name); tapeUp(i < 0 ? '下一站' : `第 ${i + 1} 站`, name, subtitle, 3200); }
  let hintNow = null;
  function hint(text) { text = text || null; if (text === hintNow) return; hintNow = text; if (text) hintEl.lastElementChild.textContent = text; hintEl.hidden = !text; }
  const KIND = { good: 'good', join: 'good', bad: 'bad', warn: 'bad', leave: 'bad' };
  function toast(text, kind) { const t = el(`<div class="toast k-${KIND[kind] || 'info'}"></div>`); t.textContent = text; toasts.append(t); while (toasts.children.length > 4) toasts.firstChild.remove(); setTimeout(() => t.classList.add('bye'), 3400); setTimeout(() => t.remove(), 3700); }
  const bags = TAUNTS.map(() => []);
  function fall(m) {
    m = Math.abs(m); const k = TAUNTS.findIndex(t => m < t[0]), i = k < 0 ? TAUNTS.length - 1 : k, bag = bags[i];
    if (!bag.length) { bag.push(...TAUNTS[i][1]); for (let a = bag.length - 1; a > 0; a--) { const b = Math.random() * (a + 1) | 0; [bag[a], bag[b]] = [bag[b], bag[a]]; } } // 洗牌发，一轮内不重样
    $('b', stamp).textContent = `-${Math.max(1, Math.round(m))} 米`; $('span', stamp).textContent = bag.pop(); stamp.dataset.lv = i; flash(stamp, 'stamp', 1900 + i * 250);
  }
  const holdEl = $('.hold'); let holdV = 0;
  function resetHold(v) { v = Math.round(clamp(v || 0, 0, 1) * 60) / 60; if (v === holdV) return; holdV = v; holdEl.hidden = v <= 0; holdEl.style.setProperty('--v', v); }

  // ───────── 聊天和表情
  const log = $('.log'), say = $('.say');
  function chat(name, color, text) {
    const r = el('<p><b></b><span></span></p>'), f = FLAVORS.find(x => x.main === color || x.accent === color); r.children[0].textContent = name; r.children[0].style.background = f ? f.accent : color || art.INK; r.children[1].textContent = text;
    log.append(r); while (log.children.length > 6) log.firstChild.remove(); setTimeout(() => r.classList.add('old'), 9000);
  }
  function openChat() { if (chatOpen || screen !== 'game') { if (!chatOpen) call('chatClosed'); return; } chatOpen = true; say.value = ''; say.hidden = false; root.classList.add('typing'); say.focus({ preventScroll: true }); }
  function closeChat() { if (!chatOpen) return; chatOpen = false; say.hidden = true; root.classList.remove('typing'); say.blur(); call('chatClosed'); }
  // 捕获阶段拦 keydown：打字时按键不漏给游戏。keyup 照常放行，免得按着 W 开聊天后角色一直走
  addEventListener('keydown', e => {
    if (!chatOpen) return; e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') { e.preventDefault(); const t = say.value.trim(); if (t) call('chat', t); closeChat(); } else if (e.key === 'Escape') { e.preventDefault(); closeChat(); }
  }, true);
  say.addEventListener('blur', () => setTimeout(() => { if (chatOpen && document.activeElement !== say && document.hasFocus()) closeChat(); }, 0));
  const wheel = $('.wheel'); function emoteWheel(open) { wheel.hidden = !open; }
  wheel.addEventListener('click', e => { const b = e.target.closest('[data-emote]'); if (b) { emoteWheel(false); call('emote', +b.dataset.emote); } });

  // ───────── 网络状态
  let pingV = -1, conn = 'ok'; const lostEl = $('.lost');
  function setPing(ms) { ms = Math.round(ms); if (ms === pingV) return; pingV = ms; if (conn === 'ok') netT.textContent = ms + ' ms'; net.dataset.q = ms < 80 ? 'a' : ms < 180 ? 'b' : 'c'; }
  function setConnection(s) { if (s === conn) return; conn = s; root.dataset.net = s; lostEl.hidden = s !== 'lost' || screen === 'disconnected'; netT.textContent = s === 'lag' ? '网卡了' : s === 'lost' ? '断了' : pingV >= 0 ? pingV + ' ms' : ''; }

  // ───────── 通关。只填内容，什么时候亮出来由主程序 show('finish')
  const ft = art.dotText($('.fn-time')), ff = art.dotText($('.fn-falls'));
  function finish({ timeMs = 0, falls = 0, players = [] } = {}) {
    const ps = players.filter(Boolean).slice().sort((a, b) => a.slot - b.slot), aw = giveAwards(ps), box = $('.fn-list'); box.textContent = '';
    ft.set(clock(timeMs)); ff.set(String(falls)); box.dataset.n = ps.length;
    ps.forEach((p, i) => {
      const f = FLAVORS[p.slot], r = el(`<div class="fn-row" style="--i:${i}" data-slot="${p.slot}">${skinOf(p.model) ? skinImg(skinOf(p.model), p.slot) : art.carton(p.slot, { label: false })}<div class="fn-who"><b></b><span>${f.flavor}</span></div><div class="fn-aw"><b class="hv"></b><span></span></div></div>`);
      $('.fn-who b', r).textContent = p.name; $('.fn-aw b', r).textContent = aw[i].t; $('.fn-aw span', r).textContent = aw[i].why; box.append(r);
    });
    if (screen === 'game') tapeUp('到站', '越库成功', '质检员正在写评语……', 3800);
  }

  addEventListener('resize', () => requestAnimationFrame(measure)); measure();
  return {
    show, setLobby, setHud, setZones, zoneTitle, hint, toast, fall, chat, openChat, closeChat, emoteWheel, resetHold, setPing, setConnection, finish,
    offerResume, getSettings: () => ({ ...settings }),
    get screen() { return screen; }, get typing() { return chatOpen; },
  };
}
