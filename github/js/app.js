/* UNDERCOVER BÌNH PHƯỚC - giao diện
 * Trang chỉ vẽ những gì máy chủ gửi về (biến V) và gửi lại thao tác của người chơi.
 */
import { face, ico } from './faces.js';
import { call, listen, hangUp, revive, isLive, serverNow, configProblem } from './net.js';
import { qrcode } from './vendor/qrcode.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), dlg = $('dlg'), sheet = $('sheet');
const askedRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const R = { civ: 'Dân', spy: 'Gián Điệp', hat: 'Mũ Trắng' };

/* ---------- Trạng thái máy này ---------- */
let sess = null;                // { room, token, ch }
let V = null;                   // góc nhìn máy chủ gửi về
let pick = '';                  // người đang chọn để bầu
let peek = false, seenPid = -1; // đang mở từ; nhịp gần nhất đã mở từ
let on = null, hostGone = false, lastPid = -1;
let voice = false, sound = true, audio = null, sheetFn = null;
const openD = {};
const form = { tab: askedRoom ? 'join' : '', room: askedRoom, name: '', pin: '', mod: false, err: '', busy: false };

const mem = {};
function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem(k);
    if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
  } catch { if (v === undefined) return mem[k] || null; mem[k] = v; }
  return null;
}
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const P = (id) => V.players.find((p) => p.id === id) || { name: '?' };
const seats = () => V.players.filter((p) => !p.mod);
const inGame = () => V.phase !== 'lobby' && V.phase !== 'end';
const same = (a, b) => [].concat(a || []).sort().join() === [].concat(b || []).sort().join();
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

let toastT;
function toast(t) {
  const e = $('toast');
  e.textContent = t; e.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 3200);
}

/* ---------- Vào phòng, ra phòng ---------- */
function connect(d) {
  sess = { room: d.room, token: d.token, ch: d.ch };
  store('undercover', JSON.stringify(sess));
  V = null; lastPid = -1; lastHtml = '';
  take(d);
  start();
}
function start() {
  listen(sess.ch, {
    view: (d) => { if (sess) take(d); },
    gone: (d) => quit(d.err),
    state: () => sync() // vừa nối được hoặc vừa đứt: lấy ngay trạng thái mới, phòng khi lỡ tin
  });
  scheduleSync(1500);
}
async function enter(op) {
  readForm(); form.err = '';
  if (!form.name.trim()) form.err = 'Bạn chưa nhập tên.';
  else if (!/^\d{4}$/.test(form.pin)) form.err = 'Mã PIN gồm đúng 4 chữ số.';
  else if (op === 'join' && !/^[A-Za-z]{4}$/.test(form.room.trim())) form.err = 'Mã phòng gồm 4 chữ cái.';
  if (form.err || form.busy) return home();
  form.busy = true; home(); unlockAudio(); wake();
  try {
    const d = await call({ op, room: form.room.trim().toUpperCase(), name: form.name, pin: form.pin, mod: form.mod });
    form.busy = false;
    if (d.err) { form.err = d.err; return home(); }
    store('undercover_name', form.name.trim());
    connect(d);
  } catch {
    form.busy = false;
    form.err = 'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại nhé. Nếu cả nhóm đều bị, có thể project Supabase đang tạm dừng.';
    home();
  }
}
function quit(msg) {
  sess = null; V = null; lastHtml = '';
  clearTimeout(syncT); clearTimeout(tickT);
  hangUp(); store('undercover', null); closeSheet();
  $('net').classList.add('hide');
  form.err = msg || '';
  home();
}

/* ---------- Đồng bộ ----------
 * Bình thường máy chủ tự đẩy trạng thái mới xuống. Máy chỉ điểm danh mỗi 20 giây.
 * Kênh đẩy bị đứt thì tự chuyển sang hỏi mỗi 2,5 giây cho tới khi nối lại được.
 */
let syncT = 0, syncing = false, fails = 0;
function scheduleSync(ms) { clearTimeout(syncT); syncT = setTimeout(sync, ms); }
async function sync() {
  if (!sess || syncing) return;
  syncing = true;
  const who = sess;
  try {
    const d = await call({ op: 'sync', room: sess.room, token: sess.token, rev: V ? V.rev : -1 });
    if (sess !== who) return;
    fails = 0; $('net').classList.add('hide');
    if (d.gone) return quit(d.err);
    if (d.err) toast(d.err); else take(d);
  } catch {
    if (sess !== who) return;
    if (++fails > 1) $('net').classList.remove('hide');
  } finally {
    syncing = false;
    if (sess) {
      revive(8000);
      scheduleSync(fails ? Math.min(15000, 2000 * fails) : isLive() ? 20000 : document.hidden ? 9000 : 2500);
    }
  }
}
function take(d) {
  let redraw = false;
  if (d.on && !same(on, d.on)) { on = d.on; redraw = true; }
  if (d.hostGone !== undefined && d.hostGone !== hostGone) { hostGone = d.hostGone; redraw = true; }
  if (d.view && (!V || d.view.rev >= V.rev)) {
    if (V && V.me.host && d.view.players.length > V.players.length) scheduleSync(2500); // có người mới: hỏi lại ai đang kết nối
    V = d.view; redraw = true;
    if (V.vote && pick && !V.vote.targets.includes(pick)) pick = ''; // người đang chọn vừa rời trận
  }
  if (!V) return;
  if (V.pid !== lastPid) phaseChanged();
  if (redraw) render();
  planTick();
}

/* ---------- Báo hết giờ ----------
 * Máy chủ không có đồng hồ chạy nền. Các máy thay phiên nhau báo khi hết giờ:
 * một máy báo trước, máy kế tiếp chỉ báo nếu sau đó vẫn chưa thấy chuyển nhịp.
 */
let tickT = 0, tickTry = 0;
function planTick() {
  clearTimeout(tickT);
  if (!sess || !V || !V.wake) return;
  const ps = V.players.filter((p) => !p.bot && !p.left), n = Math.max(1, ps.length);
  const turn = (Math.max(0, ps.findIndex((p) => p.id === V.me.id)) + V.pid) % n, now = serverNow();
  const ms = Math.max(tickTry ? 300 : 0, V.wake - now) + 60 + turn * 250;
  tickT = setTimeout(sendTick, ms);
}
async function sendTick() {
  if (!sess || !V) return;
  const who = sess;
  tickTry++;
  try {
    const d = await call({ op: 'tick', room: sess.room, token: sess.token, rev: V.rev });
    if (sess !== who) return;
    if (d.gone) return quit(d.err);
    if (d.view) tickTry = 0;
    take(d);
  } catch { if (sess === who) tickT = setTimeout(planTick, 1500); }
}

/* ---------- Gửi thao tác ----------
 * Thao tác được xếp hàng nên bấm nhanh nhiều lần không bị mất.
 * guess(V) đổi trước trên màn hình cho phản hồi tức thì, câu trả lời của máy chủ sẽ sửa lại nếu khác.
 */
let queue = Promise.resolve(), pending = 0;
const flying = {}, REPEAT = ['deck', 'bots', 'set', 'pack'];
function cmd(op, data = {}, { guess, done } = {}) {
  if (!sess || pending >= 12 || (flying[op] && !REPEAT.includes(op))) return;
  const who = sess, body = { op, room: sess.room, token: sess.token, data: { ...data, pid: V.pid } };
  if (guess) { V = structuredClone(V); guess(V); render(); }
  pending++; flying[op] = (flying[op] || 0) + 1;
  document.body.setAttribute('aria-busy', 'true');
  queue = queue.then(async () => {
    let d = null;
    try { if (sess === who) d = await call(body); } catch { /* báo bên dưới */ }
    flying[op]--;
    if (!--pending) document.body.removeAttribute('aria-busy');
    if (sess !== who) return;
    if (!d) { toast('Chưa gửi được, bạn thử lại nhé.'); if (V) V.rev = -1; return sync(); }
    if (d.gone) return quit(d.err);
    if (d.left) return quit('');
    if (d.err) toast(d.err); else if (d.late) toast('Nhịp chơi vừa chuyển, bạn xem lại nhé.');
    if (pending && d.view && V && d.view.pid === V.pid && !d.err) return; // còn thao tác sau, chờ bản cuối để không giật
    take(d);
    if (!d.err && !d.late && done) { done(); render(); }
  });
}

/* ---------- Chuyển nhịp: âm thanh, rung, đọc lời dẫn ---------- */
const myTurn = () => (V.phase === 'turn' && V.order[V.turn] === V.me.id) || (V.phase === 'guess' && V.guesser === V.me.id);
function phaseChanged() {
  const first = lastPid === -1;
  lastPid = V.pid; tickTry = 0;
  peek = false; // che từ lại mỗi khi chuyển nhịp
  pick = V.vote ? V.vote.cur : '';
  app.dataset.fresh = '1';
  if (first) return;
  scrollTo(0, 0);
  const mine = myTurn();
  chime(mine ? 'mine' : V.phase);
  try { if (mine || V.phase !== 'turn') navigator.vibrate?.(mine ? [90, 60, 90] : 80); } catch { /* máy không rung được */ }
  speak();
}
function unlockAudio() {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { /* không có âm thanh */ }
}
const NOTES = { mine: [523, 659, 784], turn: [392], talk: [392, 494], vote: [330, 330, 330], news: [294, 440], guess: [523, 262], end: [392, 494, 587, 784] };
function chime(ph) {
  if (!sound || !audio) return;
  try {
    (NOTES[ph] || [440]).forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.17;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.55);
    });
  } catch { /* bỏ qua */ }
}
function speak() {
  if (!voice || !window.speechSynthesis) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(script()), vi = speechSynthesis.getVoices().find((x) => /^vi/i.test(x.lang));
    u.lang = 'vi-VN'; u.rate = 0.95;
    if (vi) u.voice = vi;
    speechSynthesis.speak(u);
  } catch { /* bỏ qua */ }
}
function wake() { try { navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* bỏ qua */ } }

/* ---------- Lời dẫn ---------- */
function script() {
  switch (V.phase) {
    case 'reveal': return 'Mọi người xem từ bí mật của mình. Nhớ kỹ và đừng để ai nhìn thấy.';
    case 'turn': return (V.tied ? 'Hòa phiếu, mô tả thêm một lần. ' : V.turn === 0 ? 'Vòng ' + V.round + ' bắt đầu. ' : '') + 'Mời ' + P(V.order[V.turn]).name + ' mô tả.';
    case 'talk': return 'Hết lượt mô tả. Cả nhóm thảo luận xem ai có từ khác.';
    case 'vote': return 'Đến giờ bỏ phiếu. Bạn nghi ai có từ khác?';
    case 'news': return V.news.lines[0];
    case 'guess': return P(V.guesser).name + ' là Mũ Trắng và có một cơ hội đoán từ của phe Dân.';
    case 'end': return V.winTitle + '. Từ của Dân là ' + V.word.civ + ', từ của Gián Điệp là ' + V.word.spy + '.';
  }
  return '';
}

/* ---------- Trang chủ ---------- */
function readForm() {
  for (const k of ['room', 'name', 'pin']) { const e = $('f_' + k); if (e) form[k] = e.value; }
}
function home() {
  paint(''); lastHtml = '';
  const t = form.tab, bad = configProblem(), err = bad || form.err, dis = bad || form.busy ? ' disabled' : '';
  let h = '<header class="hero"><div class="trio">' + face('spy') + face('civ') + face('hat') + '</div><h1 class="disp">Undercover Bình Phước</h1><p>Ai cũng có một từ bí mật. Có người cầm từ khác, có người chẳng có gì. Mô tả khéo vào kẻo lộ!</p></header><main class="wrap">';
  const error = err ? '<p class="err" role="alert">' + esc(err) + '</p>' : '';
  if (!t) {
    h += error + '<button class="btn pri full" data-a="tab" data-v="join">Vào phòng</button><button class="btn full" data-a="tab" data-v="create">Tạo phòng mới</button><button class="btn full" data-a="rules">Xem luật chơi</button>';
  } else {
    const c = t === 'create';
    h += '<section class="card"><div class="row between"><h2>' + (c ? 'Tạo phòng' : 'Vào phòng') + '</h2><button class="icon" data-a="tab" data-v="" aria-label="Quay lại">' + ico('close') + '</button></div>';
    if (!c) h += '<label class="f">Mã phòng<input type="text" id="f_room" maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="4 chữ cái" style="text-transform:uppercase;letter-spacing:.15em" value="' + esc(form.room) + '"></label>';
    h += '<label class="f">Tên của bạn<input type="text" id="f_name" maxlength="18" autocomplete="nickname" placeholder="Tên mọi người hay gọi" value="' + esc(form.name) + '"></label>' +
      '<label class="f">PIN 4 số<input type="tel" id="f_pin" maxlength="4" inputmode="numeric" autocomplete="off" placeholder="Bạn tự đặt" value="' + esc(form.pin) + '"></label>' +
      '<p class="small dim">Lỡ thoát ra thì nhập lại đúng tên và PIN này để vào tiếp.</p>';
    if (c) h += '<label class="tog"><span>Tôi chỉ làm quản trò<small>Bạn thấy cả hai từ và điều khiển ván, không tham gia chơi. Đổi lại được trong phòng chờ.</small></span><input type="checkbox" id="f_mod" data-c="fmod"' + (form.mod ? ' checked' : '') + '></label>';
    h += error + '<button class="btn pri full" data-a="' + (c ? 'create' : 'join') + '"' + dis + '>' + (form.busy ? 'Đang kết nối...' : c ? 'Tạo phòng' : 'Vào phòng') + '</button></section>';
  }
  app.innerHTML = h + '</main>';
}

/* ---------- Khung chung ---------- */
const THEME = { turn: 't-lime', talk: 't-sky', vote: 't-hot', guess: 't-hot', news: 't-sky' };
const TINT = { '': '#FF8FBC', 't-lime': '#BEE64B', 't-sky': '#83CBFF', 't-hot': '#FF9A4D' };
function paint(theme) {
  document.body.className = theme;
  document.querySelector('meta[name=theme-color]').content = TINT[theme];
}
/* Không vẽ lại khi ngón tay đang chạm, nếu không cú chạm sẽ bị mất */
let down = false, redrawLater = false, lastHtml = '';
document.addEventListener('pointerdown', () => { down = true; }, true);
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => setTimeout(() => {
  down = false;
  if (redrawLater) { redrawLater = false; render(); }
}, 60), true);

function render() {
  if (!V) return;
  if (down) { redrawLater = true; return; }
  paint(THEME[V.phase] || '');
  const html = V.phase === 'lobby' ? lobby() : V.phase === 'end' ? ending() : game();
  if (html !== lastHtml || app.dataset.fresh) {
    const old = $('say'), text = old ? old.value : '', typing = old && document.activeElement === old, oldPid = old?.dataset.pid;
    app.innerHTML = lastHtml = html;
    if (app.dataset.fresh) { delete app.dataset.fresh; app.querySelector('.wrap')?.classList.add('enter'); }
    const box = $('say');
    if (box && oldPid === String(V.pid)) { box.value = text; if (typing) box.focus(); }
    if (V.phase === 'lobby') drawQr();
  }
  clock();
  if (sheetFn && dlg.open && !$('own')) { const top = sheet.scrollTop; sheet.innerHTML = sheetFn(); sheet.scrollTop = top; }
}
const link = () => location.origin + location.pathname + '?room=' + V.code;
const av = (p) => '<span class="av">' + (p.role ? face(p.role) : esc([...p.name.replace('Bot ', '')][0].toUpperCase())) + '</span>';

/* ---------- Phòng chờ ---------- */
let qrFor = '', qrSvg = '';
function drawQr() {
  const url = link();
  if (qrFor !== url) try {
    const q = qrcode(0, 'M');
    q.addData(url); q.make();
    qrSvg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); qrFor = url;
  } catch { return; }
  $('qr').innerHTML = qrSvg;
}
function seg(key, val, opts, dis) {
  return '<div class="seg">' + opts.map(([v, t]) => '<button data-a="set" data-k="' + key + '" data-v="' + v + '" aria-pressed="' + (v === val) + '"' + (dis ? ' disabled' : '') + '>' + t + '</button>').join('') + '</div>';
}
function tog(k, t, s) { return '<label class="tog"><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span><input type="checkbox" data-c="set" data-k="' + k + '"' + (V.set[k] ? ' checked' : '') + '></label>'; }
function claimBox() { return hostGone && !V.me.host ? '<div class="say">Chủ phòng đang mất kết nối. <button class="btn sm" data-a="claim" style="margin-top:8px">Nhận cầm nhịp thay</button></div>' : ''; }
function side(role, sub, n) {
  const btn = (add, off) => V.me.host && role !== 'civ' ? '<button class="icon" data-a="deck" data-v="' + role + '" data-d="' + (add ? 1 : '') + '" aria-label="' + (add ? 'Thêm ' : 'Bớt ') + R[role] + '"' + (off ? ' disabled' : '') + '>' + (add ? '+' : '-') + '</button>' : '';
  return '<div class="step">' + face(role) + '<span class="t">' + R[role] + '<small>' + sub + '</small></span>' + btn(false, n <= 0) + '<output>' + Math.max(0, n) + '</output>' + btn(true, n >= 7) + '</div>';
}
function startBar(ok, label) {
  return '<div class="bar"><div class="in" style="align-items:center"><span style="flex:1;font-size:14px;line-height:1.35">' + (V.problem ? esc(V.problem) : ok) + '</span><button class="pri" style="flex:none;padding:4px 20px;font-size:16px" data-a="start"' + (V.problem ? ' disabled' : '') + '>' + label + '</button></div></div>';
}
const TIMES = [['tTurn', 'Mô tả', 5], ['tTalk', 'Thảo luận', 15], ['tVote', 'Bỏ phiếu', 5], ['tGuess', 'Mũ Trắng đoán', 5]];

function lobby() {
  const st = V.set, host = V.me.host, n = seats().length;
  let h = '<main class="wrap' + (host ? ' hasbar' : '') + '"><div class="row between"><h1 class="disp" style="font-size:26px">Phòng chờ</h1><div class="row"><button class="icon" data-a="rules" aria-label="Luật chơi">' + ico('book') + '</button><button class="icon" data-a="menu" aria-label="Menu">' + ico('menu') + '</button></div></div>';
  h += '<section class="card"><div class="row between"><div class="grow"><p class="small dim">Mã phòng</p><div class="code">' + V.code + '</div></div><div class="qr" id="qr" role="img" aria-label="Mã QR vào phòng"></div></div><button class="btn full" data-a="copy">Chép link mời</button></section>';

  h += '<section class="card"><div class="row between"><h2>Người chơi</h2><b class="disp" style="font-size:19px">' + n + '/' + V.max + '</b></div><ul class="people">' + V.players.map((p) => {
    const mine = p.id === V.me.id, sub = [p.mod ? 'Quản trò' : p.host ? 'Chủ phòng' : p.bot ? 'Người máy' : '', mine ? 'bạn' : '', p.games ? p.pts + ' điểm' : ''].filter(Boolean).join(', ');
    const inner = av(p) + '<span class="nm"><span>' + esc(p.name) + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (host && on && !p.bot ? '<span class="dot' + (mine || on.includes(p.id) ? '' : ' off') + '" title="Kết nối"></span>' : '');
    return '<li>' + (host && !mine ? '<button class="pp" data-a="who" data-v="' + p.id + '">' + inner + '</button>' : '<div class="pp">' + inner + '</div>') + '</li>';
  }).join('') + '</ul>';
  if (host) h += '<div class="row"><button class="btn sm grow" data-a="bot" data-v="1"' + (n >= V.max ? ' disabled' : '') + '>Thêm người máy</button><button class="btn sm grow" data-a="bot" data-v=""' + (V.players.some((p) => p.bot) ? '' : ' disabled') + '>Bớt người máy</button></div>';
  h += claimBox() + '</section>';

  h += '<section class="card"><h2>Ba phe</h2><div>' + side('civ', 'Cùng nhận một từ', Math.max(n, V.custom ? 0 : V.min) - V.nSpy - V.nHat) + side('spy', 'Nhận từ khác, nhưng gần giống', V.nSpy) + side('hat', 'Không có từ nào, phải diễn', V.nHat) + '</div>' +
    (V.custom && host ? '<button class="btn sm" data-a="deckreset">Dùng lại số lượng gợi ý</button>' : '<p class="small dim">Số lượng tự đổi theo số người. Đủ 5 người mới có Mũ Trắng.</p>') + '</section>';

  const chip = (a, v, yes, name, num) => '<button class="chip" data-a="' + a + '" data-v="' + v + '" aria-pressed="' + yes + '"' + (host ? '' : ' disabled') + '>' + esc(name) + ' <small>' + num + '</small></button>';
  h += '<section class="card"><h2>Bộ từ</h2><div class="chips">' + V.packs.map((p) => chip('pack', p.id, st.packs.includes(p.id), p.name, p.n)).join('') + (V.ownN ? chip('mine', '', st.mine, 'Từ của nhóm', V.ownN) : '') + '</div>' +
    (host ? '<button class="btn sm" data-a="ownopen">' + (V.ownN ? 'Sửa từ của nhóm' : 'Tự thêm từ của nhóm') + '</button>' : '') + '</section>';

  h += '<section class="card"><h2>Cách chơi</h2>';
  if (host) h += '<div class="seg"><button data-a="mode" data-v="" aria-pressed="' + !V.me.mod + '">Tôi cũng chơi</button><button data-a="mode" data-v="1" aria-pressed="' + !!V.me.mod + '">Tôi làm quản trò</button></div>';
  h += '<div><p class="small dim" style="margin-bottom:6px">Nhịp chơi</p>' + seg('pace', st.pace, [['fast', 'Nhanh'], ['mid', 'Vừa'], ['slow', 'Thong thả']], !host) + '<p class="small dim" style="margin-top:6px">Mô tả ' + st.tTurn + ' giây mỗi người, thảo luận ' + mmss(st.tTalk) + ', bỏ phiếu ' + st.tVote + ' giây.</p></div>';
  if (host) h += '<details data-d="adv"' + (openD.adv ? ' open' : '') + '><summary>Tinh chỉnh thêm</summary><div>' +
    tog('auto', 'Tự chuyển nhịp', 'Hết giờ thì tự sang bước kế. Tắt đi thì chủ phòng tự bấm.') +
    tog('hatSafe', 'Mũ Trắng không nói đầu tiên', 'Áp dụng cho vòng 1, để Mũ Trắng còn nghe được gợi ý.') +
    tog('tellSide', 'Báo cho biết mình là Dân hay Gián Điệp', 'Dễ chơi hơn cho nhóm mới. Bình thường ai cũng phải tự đoán phe của mình.') +
    tog('openVote', 'Phiếu công khai', 'Khi chốt sẽ hiện ai bầu cho ai.') +
    tog('deadSee', 'Người bị loại xem được cả hai từ', 'Tắt nếu nhóm hay lỡ miệng.') +
    '<div class="step"><span class="t">Khi hòa phiếu</span></div>' + seg('tie', st.tie, [['redo', 'Mô tả lại, bầu lại'], ['none', 'Không ai bị loại']]) +
    '<div style="margin-top:12px">' + TIMES.map(([k, t, by]) => '<div class="step"><span class="t">' + t + '</span><button class="icon" data-a="time" data-k="' + k + '" data-v="' + -by + '" aria-label="Giảm giờ ' + t + '">-</button><output style="min-width:58px">' + mmss(st[k]) + '</output><button class="icon" data-a="time" data-k="' + k + '" data-v="' + by + '" aria-label="Tăng giờ ' + t + '">+</button></div>').join('') + '</div></div></details>';
  h += '</section>';
  if (!host) return h + '<p class="dim" style="text-align:center">Chờ chủ phòng bắt đầu. Bạn xem trước luật chơi nhé.</p></main>';
  return h + '</main>' + startBar('Đủ người rồi, chia từ thôi.', 'Bắt đầu');
}

/* ---------- Trong ván ---------- */
const TITLE = { reveal: 'Nhận từ', turn: 'Mô tả', talk: 'Thảo luận', vote: 'Bỏ phiếu', news: 'Kết quả', guess: 'Mũ Trắng đoán' };
function game() {
  const { host, mod } = V.me, live = seats().filter((p) => p.alive).length;
  let h = '<header class="top0"><div class="in"><div class="row between"><div><p class="sub">' + (V.phase === 'reveal' ? 'Ván ' + V.gameNo + ', phòng ' + V.code : 'Vòng ' + V.round + ', còn ' + live + ' người') + '<span id="wait"></span></p><h1 class="disp">' + TITLE[V.phase] + '</h1></div><div class="row"><b id="time" role="timer"></b><button class="icon" data-a="rules" aria-label="Luật chơi">' + ico('book') + '</button><button class="icon" data-a="menu" aria-label="Menu">' + ico('menu') + '</button></div></div><div class="track"><i id="ring"></i></div></div></header><main class="wrap' + (host ? ' hasbar' : '') + '">';
  if (V.note) h += '<section class="card small"><b>Hòa phiếu</b>' + V.note.map((l) => '<p>' + esc(l) + '</p>').join('') + '</section>';
  h += action();
  h += mod ? '<section class="card"><h2>Bàn quản trò</h2><p>Dân: <b>' + esc(V.word.civ) + '</b></p><p>Gián Điệp: <b>' + esc(V.word.spy) + '</b></p></section>' : wordCard();
  if (V.phase !== 'reveal') h += board();
  if (host) h += '<section class="card"><label class="tog" style="border:0;padding:0;min-height:40px"><span>Máy đọc lời dẫn thành tiếng<small>' + esc(script()) + '</small></span><input type="checkbox" data-c="voice"' + (voice ? ' checked' : '') + '></label></section>';
  if (claimBox()) h += '<section class="card">' + claimBox() + '</section>';
  h += '</main>';
  if (host) h += '<nav class="bar" aria-label="Điều khiển nhịp"><div class="in"><button data-a="pause">' + (V.paused ? 'Tiếp tục' : 'Tạm dừng') + '</button><button data-a="more">+30 giây</button><button data-a="players">Người chơi</button><button class="pri" data-a="next">Bước kế</button></div></nav>';
  return h;
}
/* Mảnh giấy chứa từ: mặc định che, chạm để mở */
function wordCard() {
  const m = V.me;
  if (V.all && !m.alive) return '<section class="slip open"><p class="small">Bạn đã bị loại. Giữ bí mật giúp cả nhóm nhé.</p><p>Dân: <b>' + esc(V.word.civ) + '</b></p><p>Gián Điệp: <b>' + esc(V.word.spy) + '</b></p></section>';
  if (!peek) return '<button class="slip" data-a="peek" aria-expanded="false"><b class="disp">Từ của bạn</b><span class="small">Chạm để xem, chạm lần nữa để che</span></button>';
  let h = '<button class="slip open" data-a="peek" aria-expanded="true">';
  if (m.hat) h += '<span class="small">Bạn không có từ nào</span><span class="big">Mũ Trắng</span>' + face('hat') + '<span class="small">Nghe người khác mô tả, diễn như đã biết từ. Bị loại vẫn còn một cơ hội đoán.</span>';
  else h += '<span class="small">Từ của bạn</span><span class="big">' + esc(m.word) + '</span>' + (m.hint ? '<span class="small">Nghĩa: ' + esc(m.hint) + '</span>' : '') + '<span class="small">' + (m.role ? 'Bạn là ' + R[m.role] + '.' : 'Bạn có thể là Dân hoặc Gián Điệp. Nghe mọi người để đoán ra.') + '</span>';
  return h + '</button>';
}
function action() {
  const m = V.me;
  let h = '<section class="card">';
  switch (V.phase) {
    case 'reveal':
      if (m.mod) return h + '<p>Đã xem từ: ' + V.prog.done + '/' + V.prog.of + ' người.</p></section>';
      if (V.done) return h + '<h2>Đã nhớ từ</h2><p class="dim">Chờ mọi người xem xong.</p></section>';
      if (!m.alive) return h + '<p>Bạn đã rời trận nên chỉ xem ván này. Ván sau bạn chơi lại nhé.</p></section>';
      return h + '<p>Che màn hình khỏi người bên cạnh, mở mảnh giấy bên dưới rồi nhớ kỹ.</p><button class="btn pri full" data-a="ready"' + (peek || seenPid === V.pid ? '' : ' disabled') + '>Tôi đã nhớ</button></section>';
    case 'turn': {
      const p = P(V.order[V.turn]), rest = V.order.slice(V.turn + 1).map(P).filter((x) => x.alive);
      const nxt = rest.length ? '<p class="small dim">Tiếp theo: ' + esc(rest.slice(0, 3).map((x) => x.name).join(', ')) + (rest.length > 3 ? '...' : '') + '</p>' : '<p class="small dim">Đây là lượt cuối của vòng.</p>';
      if (!myTurn()) return h + '<h2 class="who">' + esc(p.name) + ' đang mô tả</h2>' + nxt + '</section>';
      return h + '<h2 class="who">Đến lượt bạn!</h2><p>Nói một câu ngắn về từ của bạn. Đừng quá lộ, cũng đừng quá mơ hồ.</p><label class="f">Ghi lại cho mọi người dễ nhớ<input type="text" id="say" data-pid="' + V.pid + '" maxlength="60" autocomplete="off" placeholder="Có thể bỏ trống nếu đã nói"></label><button class="btn pri full" data-a="say">Xong lượt</button>' + nxt + '</section>';
    }
    case 'talk':
      h += '<h2>Ai có từ khác?</h2><p>So các mô tả bên dưới, hỏi dồn người đáng nghi. Hơn một nửa sẵn sàng thì bỏ phiếu sớm.</p>';
      if (V.done !== undefined && V.done !== null) h += '<button class="btn full' + (V.done ? '' : ' pri') + '" data-a="ready">' + (V.done ? 'Khoan bỏ phiếu đã' : 'Sẵn sàng bỏ phiếu') + '</button>';
      return h + '</section>';
    case 'vote': {
      if (!V.vote) return h + '<h2>Mọi người đang bỏ phiếu</h2><p class="dim">' + (m.mod ? 'Đã bầu ' + V.prog.done + '/' + V.prog.of + ' người.' : m.alive ? 'Bạn đang bị hòa phiếu nên lượt này không bầu.' : 'Bạn đã bị loại nên không bầu.') + '</p></section>';
      const done = V.vote.cur && V.vote.cur === pick;
      return h + '<h2>Bạn muốn loại ai?</h2><ul class="people">' + V.vote.targets.map(P).map((p) => '<li><button class="pp' + (pick === p.id ? ' on' : '') + '" data-a="pick" data-v="' + p.id + '" aria-pressed="' + (pick === p.id) + '">' + av(p) + '<span class="nm"><span>' + esc(p.name) + '</span></span></button></li>').join('') + '</ul>' +
        '<button class="btn pri full" data-a="vote"' + (!pick || done ? ' disabled' : '') + '>' + (done ? 'Đã bỏ phiếu' : V.vote.cur ? 'Đổi phiếu' : 'Bỏ phiếu') + '</button></section>';
    }
    case 'news':
      return h + (V.news.role ? '<div class="reveal">' + face(V.news.role) + '</div>' : '') + V.news.lines.map((l, i) => '<p' + (i ? '' : ' class="disp" style="font-size:22px;text-align:center"') + '>' + esc(l) + '</p>').join('') + '</section>';
    case 'guess':
      h += '<div class="reveal">' + face('hat') + '</div>';
      if (!myTurn()) return h + '<h2 class="who">' + esc(P(V.guesser).name) + ' đang đoán từ của Dân</h2><p>Đoán đúng là Mũ Trắng thắng ngay. Đừng ai nhắc nhé!</p></section>';
      return h + '<h2 class="who">Cơ hội cuối của bạn</h2><label class="f">Từ của phe Dân là gì?<input type="text" id="say" data-pid="' + V.pid + '" maxlength="60" autocomplete="off" placeholder="Không cần gõ đúng dấu"></label><button class="btn pri full" data-a="guess">Chốt đáp án</button><p class="small dim">Bạn chỉ được đoán một lần.</p></section>';
  }
  return '';
}
/* Bảng mô tả: mỗi người một dòng, gom theo vòng */
function board() {
  const order = seats().sort((a, b) => (b.alive ? 1 : 0) - (a.alive ? 1 : 0));
  return '<section class="card"><h2>Bảng mô tả</h2><ul class="board">' + order.map((p) => {
    const cs = V.clues.filter((c) => c.id === p.id), now = V.phase === 'turn' && V.order[V.turn] === p.id;
    const sub = [p.id === V.me.id && 'bạn', p.role && R[p.role], !p.alive && (p.left ? 'rời trận' : 'đã loại'), p.done && p.alive && V.phase === 'vote' && 'đã bầu', p.act && 'bầu ' + P(p.act).name].filter(Boolean);
    return '<li class="' + (p.alive ? '' : 'dead') + (now ? ' now' : '') + '">' + av(p) + '<div class="grow"><p class="bn"><b>' + esc(p.name) + '</b>' + (sub.length ? ' <small>' + esc(sub.join(', ')) + '</small>' : '') + '</p>' + (cs.length ? '<p class="cl">' + cs.map((c) => '<span><i>' + c.r + '</i>' + (c.t ? esc(c.t) : '<em>nói miệng</em>') + '</span>').join('') + '</p>' : '') + '</div></li>';
  }).join('') + '</ul></section>';
}

/* ---------- Kết thúc ---------- */
function ending() {
  const ps = seats(), me = P(V.me.id), wr = V.winner === 'civ' || V.winner === 'hat' ? V.winner : (ps.find((p) => p.win) || { role: 'spy' }).role;
  let h = '<main class="wrap' + (V.me.host ? ' hasbar' : '') + '"><div class="reveal big1">' + face(wr) + '</div><h1 class="disp" style="font-size:34px;text-align:center">' + V.winTitle + '</h1>' + (V.me.mod ? '' : '<p style="text-align:center;font-weight:600">' + (me.win ? 'Bạn được cộng ' + me.gain + ' điểm.' : 'Ván này bạn chưa có điểm.') + '</p>');
  h += '<section class="card pair"><div><p class="small dim">Từ của Dân</p><p class="disp">' + esc(V.word.civ) + '</p></div><div><p class="small dim">Từ của Gián Điệp</p><p class="disp">' + esc(V.word.spy) + '</p></div></section>';
  h += '<section class="card"><h2>Ai là ai</h2><ul class="people">' + [...ps].sort((a, b) => b.win - a.win).map((p) => '<li><div class="pp">' + av(p) + '<span class="nm"><span>' + esc(p.name) + '</span><small>' + R[p.role] + (p.gain ? ', +' + p.gain + ' điểm' : '') + '</small>' + (p.out ? '<small>' + esc(p.out) + '</small>' : '') + (p.guess ? '<small>đoán "' + esc(p.guess) + '"</small>' : '') + '</span></div></li>').join('') + '</ul></section>';
  h += '<section class="card"><h2>Bảng điểm</h2><ol class="rank">' + [...ps].sort((a, b) => b.pts - a.pts).map((p) => '<li><span>' + esc(p.name) + ' <small class="dim">thắng ' + p.wins + '/' + p.games + '</small></span><b class="disp">' + p.pts + '</b></li>').join('') + '</ol></section>';
  h += board() + '<section class="card"><details data-d="log"' + (openD.log ? ' open' : '') + '><summary>Diễn biến</summary><ul class="log">' + V.log.map((l) => '<li>' + (l.r ? 'Vòng ' + l.r : 'Nhận từ') + ': ' + esc(l.t) + '</li>').join('') + '</ul></details></section>';
  if (claimBox()) h += '<section class="card">' + claimBox() + '</section>';
  if (V.me.host) h += '<button class="btn full" data-a="again">Về phòng chờ để chỉnh hoặc thêm người</button>';
  return h + '<button class="btn full" data-a="menu">Menu</button></main>' + (V.me.host ? startBar('Giữ nguyên nhóm, bốc từ mới.', 'Chơi ván nữa') : '');
}

/* ---------- Bảng trượt ---------- */
function openSheet(fn) { sheetFn = fn; sheet.innerHTML = fn(); if (!dlg.open) dlg.showModal(); sheet.scrollTop = 0; }
function closeSheet() { sheetFn = null; if (dlg.open) dlg.close(); }
const sheetTop = (t) => '<div class="row between top"><h2>' + t + '</h2><button class="icon" data-a="close" aria-label="Đóng">' + ico('close') + '</button></div>';
function rules() {
  const row = (r, t) => '<div class="role"><span class="pic">' + face(r) + '</span><div><h3>' + R[r] + '</h3><p>' + t + '</p></div></div>';
  return sheetTop('Luật chơi') + '<p>Cả nhóm nhận từ bí mật. Đa số có cùng một từ, vài người có từ hơi khác, có người chẳng có từ nào. Nghe mô tả để tìm ra ai lạc loài.</p>' +
    row('civ', 'Cùng nhận một từ. Tìm và loại hết Gián Điệp, Mũ Trắng. Thắng được 2 điểm mỗi người.') +
    row('spy', 'Nhận từ khác nhưng gần giống, và <b>không được báo trước</b> mình là Gián Điệp. Trụ đến khi chỉ còn 1 Dân. Thắng được 10 điểm.') +
    row('hat', 'Không có từ. Nghe rồi diễn theo. Trụ đến khi chỉ còn 1 Dân, hoặc bị loại nhưng đoán đúng từ của Dân. Thắng được 6 điểm.') +
    '<h3>Một vòng</h3><ol><li><b>Mô tả:</b> lần lượt từng người nói một câu ngắn về từ của mình. Gõ lại vào ô nếu muốn cả nhóm dễ nhớ.</li><li><b>Thảo luận:</b> so các mô tả, tìm người nói lệch.</li><li><b>Bỏ phiếu:</b> người nhiều phiếu nhất bị loại và lật phe.</li><li>Nếu là <b>Mũ Trắng</b>, người đó được đoán từ của Dân một lần. Đúng là thắng ngay.</li></ol>' +
    '<h3>Lưu ý khi mô tả</h3><ul class="b"><li>Không nói thẳng từ của mình, không đánh vần, không dịch sang tiếng khác.</li><li>Không lặp lại mô tả người khác đã dùng.</li><li>Rõ quá thì Mũ Trắng đoán ra. Mơ hồ quá thì bạn bị nghi.</li></ul>' +
    '<h3>Mẹo</h3><ul class="b"><li>Mô tả của mọi người cứ lệch với từ của bạn? Có khi bạn chính là Gián Điệp, nói lái theo họ ngay.</li><li>Nên loại Mũ Trắng sớm. Càng ở lại lâu, họ càng nghe được nhiều gợi ý.</li></ul>' +
    '<p class="small dim">Ví dụ: Dân có "Trà đá", Gián Điệp có "Trà chanh". Câu "Uống ở vỉa hè" hợp cả hai nên an toàn. Câu "Có vị chua" thì lộ ngay.</p>' +
    '<p class="small dim">Hòa phiếu: những người dẫn đầu mô tả thêm một lần rồi bầu lại, nếu chủ phòng không tắt. Người đã bị loại không có điểm khi Gián Điệp hoặc Mũ Trắng trụ lại thắng.</p>';
}
function ownSheet() {
  return sheetTop('Từ của nhóm') + '<p>Mỗi dòng một cặp, cách nhau bằng dấu phẩy. Tối đa 60 cặp. Chuyện nội bộ của nhóm là vui nhất.</p><textarea id="own" rows="8" maxlength="6000" placeholder="Trà đá, Trà chanh&#10;Sếp An, Sếp Bình" aria-label="Các cặp từ">' + esc((V.own || []).map((w) => w.replace('|', ', ')).join('\n')) + '</textarea>' + (V.me.mod ? '' : '<p class="small dim">Bạn cũng chơi nên sẽ biết trước các cặp này. Muốn công bằng thì chọn "Tôi làm quản trò".</p>') + '<button class="btn pri full" data-a="ownsave">Lưu</button>';
}
function menu() {
  let h = sheetTop('Menu') + '<label class="tog" style="border:0"><span>Âm báo khi chuyển nhịp</span><input type="checkbox" data-c="sound"' + (sound ? ' checked' : '') + '></label>';
  if (V.me.host && inGame()) h += tog('auto', 'Tự chuyển nhịp', 'Tắt để bạn tự bấm "Bước kế".') + '<button class="btn full" data-a="ask" data-v="stop">Hủy ván, về phòng chờ</button>';
  if (V.me.host) h += '<button class="btn full" data-a="ask" data-v="zero">Xóa bảng điểm</button>';
  return h + '<button class="btn full" data-a="rules">Luật chơi</button><button class="btn full" data-a="ask" data-v="leave">Rời phòng</button>';
}
function people() {
  return sheetTop('Người chơi') + '<ul class="people">' + V.players.filter((p) => p.id !== V.me.id && !p.left).map((p) => '<li><button class="pp" data-a="who" data-v="' + p.id + '"><span class="nm"><span>' + esc(p.name) + '</span><small>' + (p.bot ? 'người máy' : on && !on.includes(p.id) ? 'mất kết nối' : 'đang kết nối') + (p.alive ? '' : ', đã loại') + '</small></span></button></li>').join('') + '</ul>';
}
function who(id) {
  const p = P(id);
  return sheetTop(esc(p.name)) + (p.bot ? '' : '<button class="btn full" data-a="do" data-o="transfer" data-v="' + id + '">Nhường quyền chủ phòng</button>') + '<button class="btn full" data-a="do" data-o="kick" data-v="' + id + '">' + (inGame() && p.alive ? 'Cho rời trận (tính như bị loại)' : 'Mời ra khỏi phòng') + '</button>';
}
function ask(what) {
  const [t, note, yes] = {
    stop: ['Hủy ván đang chơi?', 'Mọi người về phòng chờ, ván này không tính điểm.', 'Hủy ván'],
    zero: ['Xóa bảng điểm?', 'Điểm của mọi người về 0.', 'Xóa điểm'],
    leave: ['Rời phòng?', inGame() && V.me.alive && !V.me.mod ? 'Bạn sẽ bị tính là rời trận và lộ phe. Không chơi tiếp ván này được.' : 'Bạn có thể vào lại bằng mã phòng khi về phòng chờ.', 'Rời phòng'],
    next: ['Sang bước kế ngay?', 'Vẫn còn người chưa xong. Ai chưa bầu sẽ không có phiếu.', 'Sang bước kế']
  }[what];
  return sheetTop(t) + '<p>' + note + '</p><button class="btn pri full" data-a="do" data-o="' + what + '">' + yes + '</button><button class="btn full" data-a="close">Quay lại</button>';
}

/* ---------- Đồng hồ ---------- */
function clock() {
  const t = $('time');
  if (!t || !V) return;
  const left = V.paused || V.endsAt - serverNow(), total = Math.max(1, V.endsAt - V.startAt, V.paused);
  t.textContent = mmss(left / 1000);
  $('ring').style.width = 100 * Math.max(0, Math.min(1, left / total)) + '%';
  t.classList.toggle('low', !V.paused && left < 10000 && left > 0);
  $('wait').textContent = V.paused ? ', đang tạm dừng'
    : left <= 0 ? (V.set.auto ? ', đang chuyển nhịp' : ', hết giờ, chờ chủ phòng')
    : V.prog ? ', xong ' + V.prog.done + '/' + V.prog.of : '';
}
setInterval(clock, 250);

/* ---------- Sự kiện ---------- */
const said = () => $('say')?.value.trim() || '';
const setGuess = (k, v) => ({ guess(x) { x.set[k] = v; } });
const ACTIONS = {
  tab(v) { readForm(); form.tab = v; form.err = ''; home(); },
  create() { enter('create'); },
  join() { enter('join'); },
  rules() { openSheet(rules); },
  menu() { openSheet(menu); },
  players() { openSheet(people); },
  close: closeSheet,
  who(v) { openSheet(() => who(v)); },
  ask(v) { openSheet(() => ask(v)); },
  do(v, b) { closeSheet(); cmd(b.dataset.o, { id: v }); },
  copy,
  bot(v) { cmd('bots', { add: !!v }); },
  mode(v) { cmd('mode', { mod: !!v }); },
  set(v, b) { cmd('set', { key: b.dataset.k, val: v }, setGuess(b.dataset.k, v)); },
  time(v, b) { const k = b.dataset.k, val = Math.max(5, V.set[k] + Number(v)); cmd('set', { key: k, val }, setGuess(k, val)); },
  pack(id) {
    const yes = !V.set.packs.includes(id);
    cmd('pack', { id, on: yes }, { guess(x) { x.set.packs = yes ? [...x.set.packs, id] : x.set.packs.filter((k) => k !== id); } });
  },
  mine() { const val = !V.set.mine; cmd('set', { key: 'mine', val }, setGuess('mine', val)); },
  ownopen() { openSheet(ownSheet); },
  ownsave() { cmd('own', { text: $('own').value }, { done: closeSheet }); },
  deck(v, b) {
    const k = v === 'hat' ? 'nHat' : 'nSpy', by = b.dataset.d ? 1 : -1;
    cmd('deck', { role: v, add: by > 0 }, { guess(x) { x[k] = Math.max(0, Math.min(7, x[k] + by)); x.custom = true; } });
  },
  deckreset() { cmd('deck', { reset: true }); },
  start() { wake(); cmd('start'); },
  again() { cmd('again'); },
  claim() { cmd('claim', {}, { done() { hostGone = false; } }); },
  pause() { cmd('pause'); },
  more() { cmd('more'); },
  next() {
    const g = V.prog;
    if (g && !g.all && g.done < g.of && V.phase !== 'talk') openSheet(() => ask('next')); else cmd('next');
  },
  peek() { peek = !peek; if (peek) seenPid = V.pid; render(); },
  ready() { cmd('act', {}, { guess(x) { x.done = !x.done; } }); },
  say() { cmd('act', { text: said() }); },
  guess() { if (said()) cmd('act', { text: said() }); else toast('Bạn chưa nhập đáp án.'); },
  pick(v) { pick = v; render(); },
  vote() { const to = pick; cmd('act', { pick: to }, { guess(x) { if (x.vote) x.vote.cur = to; } }); }
};
document.addEventListener('click', (e) => {
  if (e.target === dlg) return closeSheet();
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  down = false; unlockAudio();
  ACTIONS[b.dataset.a](b.dataset.v, b);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.target.id === 'say') app.querySelector('[data-a=say],[data-a=guess]')?.click();
  else if (/^f_/.test(e.target.id) && e.target.type !== 'checkbox') enter(form.tab === 'create' ? 'create' : 'join');
});
document.addEventListener('change', (e) => {
  const { c, k } = e.target.dataset, yes = e.target.checked;
  if (c === 'fmod') form.mod = yes;
  if (c === 'set') cmd('set', { key: k, val: yes }, setGuess(k, yes));
  if (c === 'voice') { voice = yes; lastHtml = ''; if (voice) speak(); else try { speechSynthesis.cancel(); } catch { /* bỏ qua */ } }
  if (c === 'sound') sound = yes;
});
document.addEventListener('toggle', (e) => { const d = e.target.dataset?.d; if (d) openD[d] = e.target.open; }, true);
dlg.addEventListener('close', () => { sheetFn = null; });
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!sess) return;
  wake(); revive(0, Date.now() - hiddenAt > 10000); sync();
});
addEventListener('online', () => { if (sess) { revive(0); sync(); } });
function copy() {
  const url = link();
  const old = () => {
    const a = document.createElement('textarea');
    a.value = url; a.style.cssText = 'position:fixed;opacity:0';
    document.body.append(a); a.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* bỏ qua */ }
    a.remove(); toast(ok ? 'Đã chép link mời.' : 'Mã phòng: ' + V.code);
  };
  try { navigator.clipboard.writeText(url).then(() => toast('Đã chép link mời.'), old); } catch { old(); }
}

/* ---------- Khởi động ---------- */
form.name = store('undercover_name') || '';
try { sess = JSON.parse(store('undercover') || 'null'); } catch { /* bỏ qua */ }
if (sess && (!sess.ch || configProblem() || (askedRoom && sess.room !== askedRoom))) sess = null; // mở link phòng khác
if (sess) { start(); sync(); } else home();
