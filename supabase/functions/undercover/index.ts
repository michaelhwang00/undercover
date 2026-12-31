// @ts-nocheck - viết bằng JavaScript thuần để dán thẳng vào trình soạn thảo của Supabase
/**
 * UNDERCOVER BÌNH PHƯỚC - máy chủ
 * Supabase Edge Function, tên hàm phải đúng là: undercover
 *
 * Bộ từ, chia phe và kiểm phiếu nằm hết ở đây. Trình duyệt chỉ nhận đúng phần người đó được biết,
 * nên bật F12 cũng không xem được từ của người khác, hay biết mình là Dân hoặc Gián Điệp.
 *
 * Mỗi lần có người thao tác:
 *   1. đọc phòng, tính trạng thái mới
 *   2. ghi lại; nếu có người khác vừa ghi trước thì tính lại trên bản mới nhất
 *   3. đẩy góc nhìn riêng tới từng người qua Realtime, mỗi người một kênh có tên ngẫu nhiên
 */

const MAX_PLAYERS = 16;
const MIN_PLAYERS = 3;

/* ===================== BỘ TỪ =====================
 * Mỗi dòng là một cặp: 'từ 1|từ 2'. Hệ thống tự bốc thăm phe nào nhận từ nào.
 * Với từ lóng có thể kèm nghĩa: 'từ 1|từ 2|nghĩa 1|nghĩa 2' (chỉ người cầm từ thấy nghĩa).
 * Muốn thêm từ thì thêm vào đây rồi deploy lại hàm. Không cần sửa gì ở phần giao diện.
 */
const PACKS = {
  food: { name: 'Ăn uống', words: [
    'Phở|Bún bò', 'Bánh mì|Bánh bao', 'Trà sữa|Sữa chua', 'Trà đá|Trà chanh', 'Cà phê|Bạc xỉu',
    'Bún đậu|Bún chả', 'Cơm tấm|Cơm gà', 'Xôi|Cơm nắm', 'Bánh xèo|Bánh khọt', 'Gỏi cuốn|Nem rán',
    'Lẩu|Mì cay', 'Ốc|Hến', 'Chè|Tào phớ', 'Mì tôm|Cháo gói', 'Nước mắm|Xì dầu',
    'Tương ớt|Tương cà', 'Hột vịt lộn|Trứng cút', 'Sầu riêng|Mít', 'Xoài|Cóc', 'Dưa hấu|Dưa lưới',
    'Nước mía|Nước dừa', 'Matcha|Trà xanh', 'Kem|Đá bào', 'Khoai lang|Bắp', 'Cá viên|Xúc xích',
    'Bia|Rượu', 'Bánh flan|Rau câu', 'Gà rán|Gà nướng', 'Pizza|Hamburger', 'Sushi|Kimbap',
    'Cam|Quýt', 'Chuối|Bơ', 'Coca|Pepsi', 'Bánh tráng|Bim bim', 'Kẹo mút|Kẹo cao su',
    'Rau muống|Rau cải'] },
  street: { name: 'Đời sống', words: [
    'Vỉa hè|Lòng đường', 'Ghế nhựa|Ghế gỗ', 'Dép lào|Dép tổ ong', 'Xe ôm|Taxi', 'Áo mưa|Cái ô',
    'Kẹt xe|Ngập nước', 'Chợ|Siêu thị', 'Karaoke|Quán bar', 'Đám cưới|Đám hỏi', 'Hàng xóm|Họ hàng',
    'Mất điện|Mất nước', 'Quạt máy|Máy lạnh', 'Nhà trọ|Chung cư', 'Gội đầu|Cắt tóc', 'Bảo vệ|Công an',
    'Xe buýt|Tàu điện', 'Xe máy|Xe đạp', 'Nón lá|Mũ bảo hiểm', 'Bật lửa|Que diêm', 'Dầu gió|Cao dán',
    'Chổi|Máy hút bụi', 'Tủ lạnh|Tủ đông', 'Gương|Cửa sổ', 'Gối|Chăn', 'Bàn chải|Lược',
    'Xà phòng|Dầu gội', 'Chó|Mèo', 'Muỗi|Gián', 'Gà|Vịt', 'Kính cận|Kính râm',
    'Son|Phấn', 'Nhẫn|Vòng tay', 'Quần jean|Quần đùi', 'Đồng hồ|Lịch', 'Bóng đá|Bóng rổ',
    'Cầu lông|Pickleball'] },
  net: { name: 'Mạng và công nghệ', words: [
    'TikTok|YouTube', 'Shopee|Lazada', 'Zalo|Messenger', 'Facebook|Instagram', 'Story|Bài đăng',
    'Thả tim|Bình luận', 'Livestream|Gọi video', 'Săn sale|Freeship', 'Shipper|Grab', 'Meme|Sticker',
    'Sạc dự phòng|Ổ cắm', 'Wifi|4G', 'Mật khẩu|Mã OTP', 'Selfie|Ảnh thẻ', 'Podcast|Radio',
    'Netflix|Rạp phim', 'ChatGPT|Google', 'Idol|Diễn viên', 'Fan|Anti-fan', 'Unbox|Review',
    'Tai nghe|Loa', 'Chuyển khoản|Tiền mặt', 'iPhone|Samsung', 'Laptop|Máy tính bảng', 'Hacker|Lừa đảo',
    'Chặn|Hủy kết bạn', 'Game thủ|Streamer', 'Liên Quân|Free Fire', 'Trend|Drama', 'Seen|Block'] },
  slang: { name: 'Gen Z dễ chơi', words: [
    'Flex|Sống ảo', 'Drama|Phốt', 'Chill|Chữa lành', 'Crush|Người yêu cũ', 'Red flag|Green flag|Dấu hiệu xấu ở một người|Dấu hiệu tốt ở một người',
    'FOMO|Đu trend|Sợ bỏ lỡ điều người khác đang có|Chạy theo xu hướng', 'Toxic|Khó ưa', 'Overthinking|Mất ngủ', 'Slay|Đỉnh|Quá xuất sắc, quá thần thái|Rất giỏi, rất hay', 'Toang|Xui',
    'Hóng biến|Buôn chuyện', 'Tối cổ|Lỗi thời', 'Cà khịa|Trêu', 'Quẩy|Nhậu', 'Cháy túi|Hết pin',
    'Simp|Fan cứng|Mê ai đó quá mức, chiều hết cỡ|Người hâm mộ trung thành', 'Bro|Bạn thân', 'Gu|Vibe|Sở thích thẩm mỹ riêng|Không khí, cảm giác toát ra', 'Trà xanh|Người thứ ba', 'Sugar daddy|Đại gia',
    'Ngáo ngơ|Hậu đậu', 'Lười|Deadline', 'Hướng nội|Hướng ngoại', 'Cung hoàng đạo|MBTI||Bài kiểm tra tính cách, như INFP, ENTJ', 'Gấu|Crush|Cách gọi người yêu|Người mình thầm thích',
    'Mlem|Ngon|Khen nhìn ngon, hấp dẫn|'] },
  love: { name: 'Tình yêu', words: [
    'Tỏ tình|Cầu hôn', 'Thả thính|Tán tỉnh', 'Yêu xa|Yêu thầm', 'Ghosting|Chia tay|Đột ngột biến mất, không trả lời nữa|', 'Hẹn hò|Ra mắt',
    'Mập mờ|Friendzone|Thân hơn bạn nhưng chưa là người yêu|Chỉ được xem là bạn', 'Ghen|Dỗi', 'Nắm tay|Ôm', 'Hoa hồng|Socola', 'Valentine|Noel',
    'Áo đôi|Nhẫn đôi', 'Bad boy|Trap girl', 'Ế|Độc thân', 'Tinder|Mai mối', 'Tuần trăng mật|Du lịch',
    'Thất tình|Cô đơn', 'Mẹ chồng|Mẹ vợ', 'Ngoại tình|Nói dối', 'Hôn|Thơm má', 'Thư tình|Tin nhắn',
    'Bạn trai|Anh trai', 'Chung thủy|Si tình'] },
  work: { name: 'Học và làm', words: [
    'Deadline|KPI', 'Tăng ca|Trực đêm', 'Thực tập sinh|Nhân viên mới', 'Học online|Họp online', 'Sếp|Khách hàng',
    'Nghỉ phép|Nghỉ ốm', 'Lương|Thưởng', 'Thi|Kiểm tra', 'Học lại|Thi lại', 'Điểm danh|Chấm công',
    'Lớp trưởng|Lớp phó', 'Trốn học|Đi trễ', 'Phao thi|Đề cương', 'Phỏng vấn|Thuyết trình', 'Nhảy việc|Nghỉ việc',
    'Đồng nghiệp|Bạn cùng lớp', 'Ký túc xá|Phòng trọ', 'Giáo viên|Giám thị', 'Email|Tin nhắn', 'Máy in|Máy photocopy',
    'Bút bi|Bút chì', 'Bảng đen|Máy chiếu', 'Toán|Lý', 'Bác sĩ|Y tá', 'Đầu bếp|Phục vụ',
    'Ca sĩ|Rapper', 'Căng tin|Quán ăn'] },
  tet: { name: 'Tết và tuổi thơ', words: [
    'Bánh chưng|Bánh tét', 'Hoa đào|Hoa mai', 'Lì xì|Tiền lương', 'Giao thừa|Sinh nhật', 'Pháo hoa|Đèn lồng',
    'Áo dài|Váy cưới', 'Dọn nhà|Rửa bát', 'Mứt|Kẹo', 'Dưa hành|Kim chi', 'Trung thu|Tết',
    'Múa lân|Múa rối', 'Ông Táo|Ông Địa', 'Xem bói|Rút quẻ', 'Bầu cua|Lô tô', 'Tiến lên|Cờ vua',
    'Ô ăn quan|Cờ cá ngựa', 'Thánh Gióng|Sơn Tinh', 'Tấm Cám|Thạch Sanh', 'Đám giỗ|Tất niên', 'Nhảy dây|Đá cầu',
    'Bắn bi|Trốn tìm', 'Thả diều|Máy bay giấy', 'Doraemon|Conan', 'Siêu nhân|Công chúa', 'Ma|Zombie',
    'Ông già Noel|Tuần lộc'] },
  place: { name: 'Du lịch', words: [
    'Đà Lạt|Sa Pa', 'Phú Quốc|Côn Đảo', 'Hội An|Huế', 'Vũng Tàu|Nha Trang', 'Hà Nội|Sài Gòn',
    'Phố đi bộ|Chợ đêm', 'Cắm trại|Dã ngoại', 'Bình minh|Hoàng hôn', 'Homestay|Khách sạn', 'Máy bay|Tàu hỏa',
    'Phượt|Leo núi', 'Áo phao|Đồ bơi', 'Vali|Ba lô', 'Kem chống nắng|Kính mát', 'Miền Tây|Tây Nguyên',
    'Quà lưu niệm|Đặc sản', 'Say xe|Say rượu', 'Hồ bơi|Bãi biển', 'Hộ chiếu|Căn cước', 'Bản đồ|La bàn',
    'Thái Lan|Hàn Quốc', 'Sở thú|Công viên', 'Thác nước|Suối', 'Du thuyền|Thuyền thúng'] },
  eng: { name: 'Tiếng Anh dễ', words: [
    'Coffee|Tea', 'Beach|Pool', 'Cat|Tiger', 'Party|Wedding', 'Birthday|Christmas',
    'Movie|Series', 'Boss|Leader', 'Doctor|Nurse', 'Student|Teacher', 'Friend|Best friend',
    'Money|Gold', 'Rain|Snow', 'Summer|Winter', 'Love|Like', 'Kiss|Hug',
    'Dream|Sleep', 'Phone|Laptop', 'Bus|Train', 'Cake|Cookie', 'Burger|Sandwich',
    'Beer|Wine', 'Football|Basketball', 'Gym|Yoga', 'Singer|Dancer', 'Hotel|Hospital',
    'King|Queen', 'Angel|Devil', 'Shopping|Travel', 'Monday|Sunday', 'Photo|Video',
    'Superman|Batman', 'Vampire|Zombie', 'Fire|Sun', 'Star|Moon'] }
};
const PACK_ORDER = ['food', 'street', 'net', 'love', 'slang', 'eng', 'work', 'tet', 'place'];

const ROLES = {
  civ: { name: 'Dân', pts: 2 },
  spy: { name: 'Gián Điệp', pts: 10 },
  hat: { name: 'Mũ Trắng', pts: 6 }
};
const PACES = {
  fast: { tTurn: 20, tTalk: 60, tVote: 25, tGuess: 25 },
  mid: { tTurn: 35, tTalk: 120, tVote: 40, tGuess: 40 },
  slow: { tTurn: 60, tTalk: 240, tVote: 60, tGuess: 60 }
};
const LIMITS = { tTurn: [10, 180], tTalk: [20, 900], tVote: [15, 180], tGuess: [15, 180] };

/* ===================== TIỆN ÍCH ===================== */

/** Lỗi do người chơi, hiện nguyên văn trên màn hình. gone: phải thoát khỏi phòng. */
function fail(msg, gone = false) {
  throw Object.assign(new Error(msg), { user: true, gone });
}
function rnd(n) { return Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 * n); }
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pickOne = (a) => a[rnd(a.length)];
/** Bỏ ký tự điều khiển và nửa emoji bị cắt, cắt theo ký tự chứ không theo byte. */
function cleanText(t, max) {
  return [...String(t ?? '').normalize('NFC').replace(/\p{Cs}/gu, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
}
function cleanName(n) {
  n = cleanText(String(n ?? '').replace(/[<>"&\\]/g, ''), 18);
  if (!n) fail('Bạn chưa nhập tên.');
  return n;
}
function cleanPin(p) {
  if (!/^\d{4}$/.test(String(p ?? ''))) fail('Mã PIN gồm đúng 4 chữ số.');
  return String(p);
}
function cleanCode(c) {
  c = String(c ?? '').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(c)) fail('Mã phòng gồm 4 chữ cái.', true);
  return c;
}
/** So khớp không phân biệt hoa thường, dấu và khoảng trắng. */
function norm(t) {
  return String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
}
/** Tách từ để so khớp có dấu, ví dụ " trà đá ". */
function words(t) { return ' ' + String(t ?? '').normalize('NFC').toLowerCase().replace(/[.,!?;:"'()\-\/]/g, ' ').replace(/\s+/g, ' ').trim() + ' '; }

/* ===================== PHÒNG VÀ NGƯỜI CHƠI ===================== */

const seats = (s) => s.players.filter((p) => !p.mod);
const alive = (s) => s.players.filter((p) => !p.mod && p.alive);
const byId = (s, id) => s.players.find((p) => p.id === id);
const inGame = (s) => s.phase !== 'lobby' && s.phase !== 'end';
const staying = (p) => !p.left || !!p.back;          // sẽ có mặt ở ván sau
const ready = (s) => seats(s).filter(staying);       // những người sẽ được chia từ

function newPlayer(s, name, pin, bot) {
  return {
    id: 'p' + (++s.seq), name, pin: pin || '', bot: bot ? 1 : 0,
    token: bot ? '' : crypto.randomUUID(), // chứng minh "tôi là người này" khi gọi máy chủ
    ch: bot ? '' : crypto.randomUUID(),    // tên kênh Realtime riêng, chỉ người này biết
    pts: 0, wins: 0, games: 0, alive: true, role: ''
  };
}

function newRoom(code, name, pin, mod) {
  const s = {
    code, seq: 0, phase: 'lobby', pid: 0, round: 0, startAt: Date.now(), endsAt: 0, paused: 0,
    set: { pace: 'mid', auto: true, hatSafe: true, tie: 'redo', openVote: true, deadSee: true, tellSide: false, mine: false, packs: [...PACK_ORDER], ...PACES.mid },
    players: [], custom: false, nSpy: 1, nHat: 1, acts: {}, clues: [], log: [], used: [], own: [], bad: {}, gameNo: 0
  };
  const p = newPlayer(s, name, pin);
  p.host = 1; p.mod = mod ? 1 : 0;
  s.players.push(p);
  fixDeck(s);
  return s;
}

function auth(s, token) {
  const me = token ? s.players.find((p) => p.token === token) : null;
  if (!me) fail('Bạn không còn trong phòng này.', true);
  return me;
}

/** Vào phòng, hoặc vào lại bằng đúng tên và PIN. Trả về lỗi thay vì ném để số lần sai PIN vẫn được ghi. */
function joinRoom(s, name, pin) {
  const low = name.toLowerCase();
  let p = s.players.find((x) => x.name.toLowerCase() === low);
  if (p) {
    if (p.bot) fail('Tên này đang là của người máy, bạn chọn tên khác nhé.');
    const b = s.bad[p.id] || { n: 0, t: 0 };
    if (b.n >= 5 && Date.now() - b.t < 60000) fail('Sai PIN nhiều lần. Bạn đợi 1 phút rồi thử lại.');
    if (p.pin !== pin) {
      s.bad[p.id] = { n: b.n >= 5 ? 1 : b.n + 1, t: Date.now() };
      return { err: 'Tên này đã có trong phòng. Nếu là bạn, hãy nhập đúng PIN cũ. Nếu không, chọn tên khác.' };
    }
    delete s.bad[p.id];
    if (p.ch) goodbye(s, p.ch, 'Bạn vừa vào phòng này trên một máy khác.');
    p.token = crypto.randomUUID(); p.ch = crypto.randomUUID();
    if (p.left) p.back = 1; // đã rời trận thì chỉ xem tiếp, ván sau chơi lại
  } else {
    if (s.phase === 'end') fail('Phòng vừa chơi xong một ván. Nhờ chủ phòng bấm "Về phòng chờ" rồi bạn vào nhé.');
    if (s.phase !== 'lobby') fail('Ván đang diễn ra. Bạn chờ ván sau rồi vào nhé.');
    roomFull(s);
    p = newPlayer(s, name, pin);
    s.players.push(p);
    fixDeck(s);
  }
  return { p };
}

/** Báo cho một máy biết nó không còn trong phòng. Danh sách này chỉ dùng để gửi, không lưu lại. */
function goodbye(s, ch, msg) { (s.bye = s.bye || []).push({ ch, msg }); }

function giveHost(s, p) {
  s.players.forEach((x) => {
    if (x.host && x !== p) { x.host = 0; if (s.phase === 'lobby' && x.mod) { x.mod = 0; p.mod = 1; } }
  });
  p.host = 1;
  if (inGame(s) && !p.mod) {
    s.set.auto = true; // chủ phòng mới đang chơi nên hệ thống tự cầm nhịp
    if (!s.paused && s.endsAt < Date.now()) s.endsAt = Date.now() + 5000;
  }
  fixDeck(s);
}

function removePlayer(s, p) {
  if (!inGame(s) || p.mod) {
    s.players = s.players.filter((x) => x !== p);
    fixDeck(s);
    return;
  }
  p.left = 1; p.back = 0; p.token = p.ch = '';
  if (s.guesser === p.id) {
    s.guesser = '';
    if (s.phase === 'guess') return settle(s);
  }
  if (!p.alive) return;
  p.alive = false;
  p.out = s.round ? 'rời trận vòng ' + s.round : 'rời trận lúc nhận từ';
  delete s.acts[p.id];
  log(s, p.name + ' rời trận (' + ROLES[p.role].name + ').');
  if (s.phase === 'news' || s.phase === 'guess') return; // thắng thua xử lý ở bước sau
  const w = winner(s);
  if (w) return finish(s, w);
  if (s.tied && !targets(s).length) {
    s.tied = null; s.note = null;
    return news(s, { lines: ['Những người hòa phiếu đều đã rời trận, vòng này không ai bị loại.'] });
  }
  if (s.phase === 'turn' && s.order[s.turn] === p.id) return nextTurn(s);
  if (s.phase === 'vote') { // ai lỡ bầu cho người vừa rời trận thì được bầu lại
    const again = alive(s).filter((x) => s.acts[x.id] === p.id);
    again.forEach((x) => { delete s.acts[x.id]; });
    botsAct(s, again);
  }
}

/* ===================== CHIA PHE VÀ CHỌN TỪ ===================== */

function suggestDeck(n) {
  if (n < 5) return [1, 0];
  if (n < 7) return [1, 1];
  if (n < 10) return [2, 1];
  if (n < 12) return [3, 1];
  if (n < 15) return [3, 2];
  return [4, 2];
}
function fixDeck(s) {
  if (s.custom || inGame(s)) return;
  [s.nSpy, s.nHat] = suggestDeck(Math.max(MIN_PLAYERS, ready(s).length));
}
function pool(s) {
  const a = PACK_ORDER.filter((k) => s.set.packs.includes(k)).flatMap((k) => PACKS[k].words.map((w) => ({ p: PACKS[k].name, w })));
  if (s.set.mine) s.own.forEach((w) => a.push({ p: 'Từ của nhóm', w }));
  return a;
}
function deckProblem(s) {
  const n = ready(s).length, bad = s.nSpy + s.nHat;
  if (n < MIN_PLAYERS) return 'Cần thêm ' + (MIN_PLAYERS - n) + ' người nữa mới bắt đầu được.';
  if (!bad) return 'Cần ít nhất 1 Gián Điệp hoặc 1 Mũ Trắng.';
  if (n - bad <= bad) return 'Phe Dân phải đông hơn. Bớt Gián Điệp hoặc Mũ Trắng.';
  if (!s.set.packs.length && !(s.set.mine && s.own.length)) return 'Chọn ít nhất một bộ từ.';
  return '';
}

/** Bỏ những người đã rời trận, trả người vừa vào lại về trạng thái bình thường. */
function regroup(s) {
  s.players = s.players.filter(staying);
  s.players.forEach((p) => { p.left = 0; p.back = 0; });
}

function startGame(s) {
  regroup(s);
  fixDeck(s);
  const bad = deckProblem(s);
  if (bad) fail(bad);

  const all = pool(s);
  let fresh = all.filter((x) => !s.used.includes(x.w)); // không bốc lại cặp đã chơi trong phòng này
  if (!fresh.length) { s.used = []; fresh = all; }
  const c = pickOne(fresh), w = c.w.split('|'), flip = rnd(2);
  s.used.push(c.w);
  if (s.used.length > 400) s.used.shift();
  s.word = { civ: w[flip], spy: w[1 - flip], civHint: w[2 + flip] || '', spyHint: w[3 - flip] || '', pack: c.p };

  const ps = seats(s), cards = shuffle(ps.map((_, i) => i < s.nSpy ? 'spy' : i < s.nSpy + s.nHat ? 'hat' : 'civ'));
  ps.forEach((p, i) => Object.assign(p, { role: cards[i], alive: true, win: 0, gain: 0, out: '', guess: '' }));
  Object.assign(s, { round: 0, clues: [], log: [], order: [], turn: 0, tied: null, note: null, news: null, guesser: '', hero: '', starter: '', winner: '', winTitle: '' });
  s.seat = shuffle(ps.map((p) => p.id));
  s.gameNo++;
  phase(s, 'reveal', 45);
}

function toLobby(s) {
  Object.assign(s, { phase: 'lobby', endsAt: 0, paused: 0, acts: {}, news: null, word: null, clues: [], log: [] });
  s.pid++;
  regroup(s);
  s.players.forEach((p) => Object.assign(p, { role: '', alive: true }));
  fixDeck(s);
}

/* ===================== VÒNG CHƠI ===================== */

function phase(s, name, secs) {
  s.phase = name; s.pid++; s.acts = {}; s.paused = 0; s.held = 0;
  s.startAt = Date.now(); s.endsAt = s.startAt + secs * 1000;
  botsAct(s, s.players);
}
function log(s, t) { s.log.push({ r: s.round, t }); }
function news(s, n) { s.news = n; phase(s, 'news', 7 + 2 * n.lines.length); }

/** Người bị hòa phiếu không bầu lại, trừ khi ai cũng bị hòa. */
function voters(s) {
  const a = alive(s);
  if (!s.tied) return a;
  const rest = a.filter((p) => !s.tied.includes(p.id));
  return rest.length ? rest : a;
}
const targets = (s) => alive(s).filter((p) => !s.tied || s.tied.includes(p.id));

/** Mọi người trong nhịp này đã xong phần mình chưa? */
function progress(s) {
  let who;
  if (s.phase === 'reveal') who = alive(s);
  else if (s.phase === 'vote') who = voters(s);
  else if (s.phase === 'talk') who = alive(s).filter((p) => !p.bot);
  else return null;
  const done = who.filter((p) => s.acts[p.id] !== undefined).length;
  return { done, of: who.length, all: s.phase === 'talk' ? !who.length || done > who.length / 2 : who.length > 0 && done >= who.length };
}

function wantShort(s, now) {
  if (!inGame(s) || !s.set.auto || s.paused || s.held) return false;
  if (s.endsAt - now <= 2000 || now - s.startAt < 2500) return false;
  return !!progress(s)?.all;
}
function needTick(s, now) {
  if (!inGame(s) || s.paused || !s.set.auto) return false;
  return now >= s.endsAt || wantShort(s, now);
}
/** Không có tiến trình nền: máy nào thấy hết giờ trước thì báo, máy chủ kiểm tra lại rồi đẩy ván đi tiếp. */
function tick(s) {
  const now = Date.now();
  if (!needTick(s, now)) return false;
  if (now >= s.endsAt) next(s); else s.endsAt = now + 2000;
  return true;
}
/** Lúc nào các máy nên báo lại. 0: không cần. */
function wakeAt(s, now) {
  if (!inGame(s) || s.paused || !s.set.auto) return 0;
  if (!s.held && s.endsAt - now > 2000 && progress(s)?.all) return Math.max(now, s.startAt + 2500);
  return s.endsAt;
}

function next(s) {
  switch (s.phase) {
    case 'reveal': return startRound(s);
    case 'turn': return closeTurn(s);
    case 'talk': return startVote(s);
    case 'vote': return closeVote(s);
    case 'news': return settle(s);
    case 'guess': return closeGuess(s);
  }
}

function startRound(s) {
  s.round++;
  s.tied = null; s.note = null; s.news = null;
  const n = s.seat.length, ok = (id) => byId(s, id).alive;
  let at;
  if (s.round === 1) {
    // Mũ Trắng mà nói đầu tiên thì quá thiệt, nên mặc định tránh ở vòng 1
    const live = s.seat.filter(ok), first = live.filter((id) => !s.set.hatSafe || byId(s, id).role !== 'hat');
    at = s.seat.indexOf(pickOne(first.length ? first : live));
  } else {
    at = s.seat.indexOf(s.starter) + 1; // mỗi vòng đổi người nói đầu
    for (let i = 0; i < n && !ok(s.seat[at % n]); i++) at++;
    at %= n;
  }
  s.starter = s.seat[at];
  s.order = s.seat.map((_, i) => s.seat[(at + i) % n]).filter(ok);
  s.turn = -1;
  nextTurn(s);
}
function nextTurn(s) {
  do s.turn++; while (s.turn < s.order.length && !byId(s, s.order[s.turn]).alive);
  if (s.turn < s.order.length) return phase(s, 'turn', byId(s, s.order[s.turn]).bot ? 4 : s.set.tTurn);
  if (s.tied) startVote(s); else phase(s, 'talk', s.set.tTalk);
}
function closeTurn(s) {
  const id = s.order[s.turn];
  s.clues.push({ r: s.round, id, t: s.acts[id] || '' });
  nextTurn(s);
}
function startVote(s) { phase(s, 'vote', s.set.tVote); }

function closeVote(s) {
  const by = {};
  voters(s).forEach((p) => {
    const v = s.acts[p.id];
    if (v && byId(s, v)?.alive) (by[v] = by[v] || []).push(p.name);
  });
  const ids = Object.keys(by).sort((a, b) => by[b].length - by[a].length);
  const best = ids.filter((id) => by[id].length === by[ids[0]].length);
  const lines = ids.map((id) => byId(s, id).name + ': ' + by[id].length + ' phiếu' + (s.set.openVote ? ' (' + by[id].join(', ') + ')' : ''));
  if (lines.length) log(s, 'Phiếu bầu: ' + lines.join('; ') + '.');
  if (best.length > 1 && s.set.tie === 'redo' && !s.tied) {
    log(s, 'Hòa phiếu, những người dẫn đầu mô tả thêm một lần.');
    s.tied = best; s.note = lines;
    s.order = s.seat.filter((id) => best.includes(id));
    s.turn = -1;
    return nextTurn(s);
  }
  s.tied = null; s.note = null;
  if (best.length !== 1) return news(s, { lines: [best.length ? 'Hòa phiếu, không ai bị loại.' : 'Không có phiếu nào, không ai bị loại.', ...lines] });
  const p = byId(s, best[0]), t = p.name + ' bị loại và là ' + ROLES[p.role].name + '!';
  p.alive = false; p.out = 'bị loại vòng ' + s.round;
  if (p.role === 'hat') s.guesser = p.id;
  log(s, t);
  news(s, { id: p.id, role: p.role, lines: [t, ...lines] });
}

/** Sau mỗi thông báo: cho Mũ Trắng đoán, kiểm tra thắng thua, rồi sang vòng mới. */
function settle(s) {
  if (s.guesser) return phase(s, 'guess', s.set.tGuess);
  const w = winner(s);
  if (w) finish(s, w); else startRound(s);
}
function closeGuess(s) {
  const p = byId(s, s.guesser), g = s.acts[p.id] || '';
  s.guesser = ''; p.guess = g;
  if (norm(g) && norm(g) === norm(s.word.civ)) {
    log(s, p.name + ' đoán "' + g + '" và đúng từ của phe Dân.');
    s.hero = p.id;
    return finish(s, 'hat');
  }
  const t = g ? p.name + ' đoán "' + g + '". Sai rồi!' : p.name + ' không đoán.';
  log(s, t);
  news(s, { lines: [t] });
}

/** Dân thắng khi hết phe ẩn mình. Phe ẩn mình thắng khi chỉ còn 1 Dân. */
function winner(s) {
  const a = alive(s), civ = a.filter((p) => p.role === 'civ').length;
  if (a.length === civ) return 'civ';
  return civ <= 1 ? 'hidden' : '';
}
function finish(s, w) {
  const a = alive(s), has = (r) => a.some((p) => p.role === r);
  s.winner = w;
  s.winTitle = w === 'civ' ? 'Phe Dân thắng' : w === 'hat' ? 'Mũ Trắng thắng'
    : has('spy') && has('hat') ? 'Gián Điệp và Mũ Trắng cùng thắng' : has('spy') ? 'Gián Điệp thắng' : 'Mũ Trắng thắng';
  seats(s).forEach((p) => {
    p.win = !p.left && (w === 'civ' ? p.role === 'civ' : w === 'hat' ? p.id === s.hero : p.role !== 'civ' && p.alive) ? 1 : 0;
    p.gain = p.win ? ROLES[p.role].pts : 0;
    p.pts += p.gain; p.games++; p.wins += p.win;
  });
  phase(s, 'end', 0);
  s.endsAt = 0;
}

/* ===================== HÀNH ĐỘNG ===================== */

const wordOf = (s, p) => p.role === 'hat' ? '' : s.word[p.role];

function act(s, me, d) {
  if (me.mod) fail('Quản trò không tham gia chơi.');
  const t = cleanText(String(d.text ?? '').replace(/[<>]/g, ''), 60);
  if (s.phase === 'guess') {
    if (s.guesser !== me.id) fail('Chưa đến lượt bạn.');
    s.acts[me.id] = t;
    return closeGuess(s);
  }
  if (inGame(s) && !me.alive) fail('Bạn đã bị loại nên không thao tác được.');
  switch (s.phase) {
    case 'reveal': s.acts[me.id] = 1; return;
    case 'talk': if (s.acts[me.id]) delete s.acts[me.id]; else s.acts[me.id] = 1; return;
    case 'turn': {
      if (s.order[s.turn] !== me.id) fail('Chưa đến lượt bạn.');
      const w = wordOf(s, me);
      if (t && w && (words(t).includes(words(w)) || (/\s/.test(w) && norm(w) && norm(t).includes(norm(w))))) fail('Mô tả không được chứa chính từ của bạn.');
      if (norm(t) && s.clues.some((c) => norm(c.t) === norm(t))) fail('Mô tả này đã có người dùng, bạn nghĩ câu khác nhé.');
      s.acts[me.id] = t;
      return closeTurn(s);
    }
    case 'vote': {
      const id = String(d.pick ?? '');
      if (!voters(s).includes(me)) fail('Lượt này bạn không bỏ phiếu.');
      if (id === me.id || !targets(s).some((p) => p.id === id)) fail('Lựa chọn không hợp lệ.');
      s.acts[me.id] = id;
      return;
    }
  }
  fail('Lúc này chưa có gì để chọn.');
}

/** Người máy không hiểu từ, chỉ nói chung chung để lấp ghế và chơi thử. */
const BOT_LINES = ['Ai cũng biết', 'Quen lắm luôn', 'Gặp hoài', 'Nhớ hồi nhỏ', 'Tùy người thích', 'Hợp đi với bạn bè', 'Có ở khắp nơi', 'Nhắc là thấy vui',
  'Nhiều người mê', 'Mẹ mình hay nhắc', 'Cuối tuần hay gặp', 'Nói ra là lộ', 'Tuần nào cũng thấy', 'Có tiền là được', 'Nhìn là nhận ra ngay', 'Dễ gây tranh cãi',
  'Mỗi nơi một kiểu', 'Gen Z rành lắm', 'Lâu rồi chưa có', 'Khó tả ghê', 'Không có cũng buồn', 'Lên mạng thấy suốt'];
function botsAct(s, who) {
  if (!inGame(s)) return;
  who.forEach((p) => {
    if (!p.bot) return;
    if (s.phase === 'reveal' && p.alive) s.acts[p.id] = 1;
    if (s.phase === 'turn' && s.order[s.turn] === p.id) {
      const free = BOT_LINES.filter((l) => !s.clues.some((c) => c.t === l));
      s.acts[p.id] = pickOne(free.length ? free : BOT_LINES);
    }
    if (s.phase === 'vote' && voters(s).includes(p)) {
      const t = pickOne(targets(s).filter((x) => x !== p));
      if (t) s.acts[p.id] = t.id;
    }
    if (s.phase === 'guess' && s.guesser === p.id) { s.acts[p.id] = 'Chịu thua'; s.endsAt = Date.now() + 6000; }
  });
}

/* ===================== LỆNH =====================
 * host : chỉ chủ phòng
 * phase: chỉ áp dụng nếu nhịp chơi chưa đổi kể từ lúc người chơi bấm
 */

const lobbyOnly = (s) => { if (s.phase !== 'lobby') fail('Chỉ chỉnh được khi đang ở phòng chờ.'); };
function roomFull(s) { if (seats(s).length >= MAX_PLAYERS) fail('Phòng đã đủ ' + MAX_PLAYERS + ' người chơi.'); }
const BOT_NAMES = ['Tèo', 'Tí', 'Bưởi', 'Mít', 'Sửu', 'Cam', 'Dậu', 'Ổi', 'Mão', 'Khoai', 'Ngọ', 'Na', 'Hợi', 'Me', 'Thìn', 'Quýt'];

const COMMANDS = {
  tick: { idle: true, run() {} },

  act: { phase: true, run(s, me, d) { act(s, me, d); } },

  leave: { run(s, me) {
    if (me.host) {
      const rest = s.players.filter((p) => p.token && p !== me), n = rest.find((p) => !p.left) || rest[0];
      if (n) { me.host = 0; n.host = 1; s.set.auto = true; }
    }
    removePlayer(s, me);
    return { left: 1 };
  } },

  claim: { run(s, me, d, ctx) {
    if (ctx.hostHere) fail('Chủ phòng vẫn đang kết nối.');
    giveHost(s, me);
  } },

  transfer: { host: true, run(s, me, d) {
    const p = byId(s, d.id);
    if (!p || p.bot || p.left) fail('Không chuyển được cho người này.');
    giveHost(s, p);
  } },

  kick: { host: true, run(s, me, d) {
    const p = byId(s, d.id);
    if (!p || p === me) fail('Không loại được người này.');
    if (p.ch) goodbye(s, p.ch, 'Chủ phòng đã mời bạn ra khỏi phòng.');
    removePlayer(s, p);
  } },

  mode: { host: true, run(s, me, d) {
    lobbyOnly(s);
    if (!d.mod && me.mod) roomFull(s);
    me.mod = d.mod ? 1 : 0;
    fixDeck(s);
  } },

  bots: { host: true, run(s, me, d) {
    lobbyOnly(s);
    if (d.add) {
      roomFull(s);
      const used = s.players.map((p) => p.name);
      s.players.push(newPlayer(s, BOT_NAMES.map((n) => 'Bot ' + n).find((n) => !used.includes(n)), '', true));
    } else {
      const i = s.players.findLastIndex((p) => p.bot);
      if (i >= 0) s.players.splice(i, 1);
    }
    fixDeck(s);
  } },

  set: { host: true, run(s, me, d) {
    const k = d.key, v = d.val, set = s.set;
    if (k === 'auto') {
      set.auto = !!v;
      if (set.auto && s.endsAt && !s.paused && s.endsAt < Date.now()) s.endsAt = Date.now() + 5000;
      return;
    }
    lobbyOnly(s);
    if (k === 'pace' && Object.hasOwn(PACES, v)) Object.assign(set, PACES[v], { pace: v });
    else if (Object.hasOwn(LIMITS, k)) { const [lo, hi] = LIMITS[k]; set[k] = Math.max(lo, Math.min(hi, Math.round(Number(v)) || lo)); set.pace = ''; }
    else if (['hatSafe', 'openVote', 'deadSee', 'tellSide', 'mine'].includes(k)) set[k] = !!v;
    else if (k === 'tie' && ['redo', 'none'].includes(v)) set.tie = v;
    else fail('Cài đặt không hợp lệ.');
  } },

  pack: { host: true, run(s, me, d) {
    lobbyOnly(s);
    if (!PACK_ORDER.includes(d.id)) fail('Không có bộ từ này.');
    s.set.packs = s.set.packs.filter((k) => k !== d.id);
    if (d.on) s.set.packs.push(d.id);
  } },

  own: { host: true, run(s, me, d) {
    lobbyOnly(s);
    const text = String(d.text ?? ''), seen = new Set();
    const own = text.split('\n')
      .map((l) => l.split(/[|,;\/]/).map((w) => cleanText(w.replace(/[<>"&\\]/g, ''), 40)).filter(Boolean).slice(0, 2))
      .filter((a) => {
        const [x, y] = a.map(norm), k = x + '|' + y;
        if (!x || !y || x === y || seen.has(k)) return false;
        return seen.add(k);
      }).slice(0, 60).map((a) => a.join('|'));
    if (text.trim() && !own.length) fail('Chưa đọc được cặp nào. Mỗi dòng một cặp, cách nhau bằng dấu phẩy.');
    s.own = own;
    s.set.mine = own.length > 0;
  } },

  deck: { host: true, run(s, me, d) {
    lobbyOnly(s);
    if (d.reset) { s.custom = false; fixDeck(s); return; }
    const k = d.role === 'hat' ? 'nHat' : 'nSpy';
    s.custom = true;
    s[k] = Math.max(0, Math.min(7, s[k] + (d.add ? 1 : -1)));
  } },

  start: { host: true, run(s) { if (!inGame(s)) startGame(s); } },

  pause: { host: true, phase: true, run(s) {
    if (!inGame(s)) return;
    const now = Date.now();
    if (s.paused) { s.endsAt = now + s.paused; s.paused = 0; } else s.paused = Math.max(1000, s.endsAt - now);
  } },

  more: { host: true, phase: true, run(s) {
    if (!inGame(s)) return;
    if (s.paused) s.paused += 30000; else s.endsAt = Math.max(s.endsAt, Date.now()) + 30000;
    s.held = 1; // chủ phòng vừa cộng giờ thì không tự rút ngắn nữa
  } },

  next: { host: true, phase: true, run(s) { if (inGame(s)) next(s); } },
  stop: { host: true, run(s) { if (s.phase !== 'lobby') toLobby(s); } },
  again: { host: true, run(s) { if (s.phase === 'end') toLobby(s); } },
  zero: { host: true, run(s) { s.players.forEach((p) => { p.pts = p.wins = p.games = 0; }); } }
};

/* ===================== GÓC NHÌN TỪNG NGƯỜI =====================
 * Người chơi chỉ nhận đúng từ của mình và KHÔNG được báo mình là Dân hay Gián Điệp.
 * Người bị loại không xem được từ của Dân trong lúc Mũ Trắng đang đoán, để khỏi nhắc bài.
 */
function view(s, me) {
  const now = Date.now(), live = s.phase !== 'lobby', over = s.phase === 'end';
  const all = over || (live && !!(me.mod || (!me.alive && s.set.deadSee && s.phase !== 'guess' && s.guesser !== me.id)));
  const v = {
    rev: s.rev, code: s.code, phase: s.phase, pid: s.pid, round: s.round, startAt: s.startAt, endsAt: s.endsAt,
    paused: s.paused, wake: wakeAt(s, now), set: s.set, custom: s.custom, nSpy: s.nSpy, nHat: s.nHat, ownN: s.own.length, gameNo: s.gameNo, all,
    news: s.phase === 'news' ? s.news : null, note: s.phase === 'turn' || s.phase === 'vote' ? s.note : null, tied: live ? s.tied : null
  };
  if (!live) {
    Object.assign(v, { problem: deckProblem(s), max: MAX_PLAYERS, min: MIN_PLAYERS, packs: PACK_ORDER.map((id) => ({ id, name: PACKS[id].name, n: PACKS[id].words.length })) });
    if (me.host) v.own = s.own;
  }
  if (over) Object.assign(v, { problem: deckProblem(s), winner: s.winner, winTitle: s.winTitle, pack: s.word.pack });
  if (all) v.word = { civ: s.word.civ, spy: s.word.spy };

  v.me = { id: me.id, name: me.name, host: me.host || 0, mod: me.mod || 0, alive: me.alive };
  if (live && !me.mod) {
    v.me.hat = me.role === 'hat' ? 1 : 0;
    v.me.word = wordOf(s, me);
    v.me.hint = v.me.hat ? '' : s.word[me.role + 'Hint'];
    if (s.set.tellSide || !me.alive || over) v.me.role = me.role;
  }
  v.players = s.players.map((q) => {
    const o = { id: q.id, name: q.name, alive: q.alive, bot: q.bot, mod: q.mod || 0, host: q.host || 0, left: q.left || 0, pts: q.pts, wins: q.wins, games: q.games };
    if (!live || q.mod) return o;
    if (all || !q.alive) o.role = q.role;
    if (over) Object.assign(o, { win: q.win, gain: q.gain, out: q.out, guess: q.guess });
    if (s.phase === 'reveal' || s.phase === 'vote') o.done = s.acts[q.id] !== undefined ? 1 : 0;
    if (me.mod && s.phase === 'vote' && s.acts[q.id]) o.act = s.acts[q.id];
    return o;
  });
  if (!live) return v;

  v.clues = s.clues; v.log = s.log;
  const g = progress(s);
  if (g) v.prog = g;
  if (s.phase === 'turn') { v.order = s.order; v.turn = s.turn; }
  if (s.phase === 'guess') v.guesser = s.guesser;
  if (!me.mod) {
    if (s.phase === 'reveal' || s.phase === 'talk') v.done = me.alive ? s.acts[me.id] !== undefined : null;
    if (s.phase === 'vote' && me.alive && voters(s).includes(me)) v.vote = { cur: s.acts[me.id] || '', targets: targets(s).filter((p) => p !== me).map((p) => p.id) };
  }
  return v;
}

/* ===================== KẾT NỐI SUPABASE ===================== */
/*=== HẾT PHẦN LUẬT CHƠI ===*/

const BASE = Deno.env.get('SUPABASE_URL');
/* Supabase tự cấp khóa cho hàm, bạn không phải điền gì. Project mới dùng SUPABASE_SECRET_KEYS, project cũ dùng khóa service_role. */
const KEY = (() => {
  try {
    const all = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const k = all.default || Object.values(all)[0];
    if (k) return k;
  } catch { /* dùng khóa cũ bên dưới */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
})();
const HEADERS = { 'Content-Type': 'application/json', apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: 'Bearer ' + KEY } : {}) };

async function db(fn, args) {
  const r = await fetch(BASE + '/rest/v1/rpc/' + fn, { method: 'POST', headers: HEADERS, body: JSON.stringify(args) });
  if (r.ok) return await r.json();
  const text = await r.text();
  console.error(fn, r.status, text);
  if (/PGRST202|42883|42P01|42501/.test(text)) fail('Máy chủ chưa có bảng dữ liệu. Chủ game cần chạy file supabase/schema.sql trong SQL Editor.');
  throw new Error(fn + ' ' + r.status);
}

/** Gửi nhiều tin một lần. Mỗi tin tới kênh riêng của một người. */
async function broadcast(messages) {
  if (!messages.length) return true;
  const r = await fetch(BASE + '/realtime/v1/api/broadcast', { method: 'POST', headers: HEADERS, body: JSON.stringify({ messages }) });
  if (!r.ok) console.error('broadcast', r.status, await r.text());
  return r.ok;
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Làm nốt sau khi đã trả lời người bấm, để họ không phải chờ. */
function later(promise) {
  promise = promise.catch((e) => console.error(e));
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(promise);
}

/**
 * Đẩy trạng thái mới cho cả phòng, trừ người vừa bấm (họ nhận qua câu trả lời).
 * 16 người bấm gần như cùng lúc thì gộp lại: chỉ lần ghi cuối cùng mới đẩy. Đổi nhịp chơi thì đẩy ngay.
 */
async function pushRoom(s, except, urgent) {
  if (!urgent) {
    await sleep(150);
    const row = await db('uc_load', { p_code: s.code });
    if (!row || row.rev !== s.rev) return; // đã có lần ghi sau, để lần đó đẩy
  }
  await broadcast(s.players.filter((p) => p.ch && p.id !== except).map((p) => ({
    topic: 'uc-' + p.ch, event: 'view', private: false, payload: { now: Date.now(), view: view(s, p) }
  })));
}

/**
 * Đọc phòng, chạy work(s), ghi lại. Có người ghi chen ngang thì chạy lại work trên bản mới nhất.
 * work trả về { s, save, quiet, except, reply }.
 */
async function change(code, work) {
  let row = await db('uc_load', { p_code: code });
  for (let i = 0; i < 40; i++) {
    if (!row) fail('Không tìm thấy phòng ' + code + '. Phòng có thể đã hết hạn.', true);
    const pid = row.state.pid, out = work(Object.assign(row.state, { rev: row.rev })), s = out.s;
    if (!out.save) return out.reply(s);
    const { rev, bye, ...state } = s;
    const r = await db('uc_save', { p_code: code, p_rev: rev, p_state: state });
    if (r && r.ok) {
      s.rev = rev + 1;
      if (bye) later(broadcast(bye.map((b) => ({ topic: 'uc-' + b.ch, event: 'gone', private: false, payload: { err: b.msg } }))));
      if (!out.quiet) later(pushRoom(s, out.except, s.pid !== pid));
      return out.reply(s);
    }
    row = r;
    await sleep(Math.random() * Math.min(120, 15 * (i + 1)));
  }
  fail('Nhiều người thao tác cùng lúc, bạn thử lại nhé.');
}

/* ===================== CÁC LỜI GỌI TỪ TRÌNH DUYỆT ===================== */

const entry = (s, p) => ({ now: Date.now(), room: s.code, token: p.token, ch: p.ch, view: view(s, p) });

async function create(q) {
  const name = cleanName(q.name), pin = cleanPin(q.pin), abc = 'ABCDEGHKLMNPQRSTVXY';
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 4 }, () => abc[rnd(abc.length)]).join('');
    const s = newRoom(code, name, pin, q.mod);
    if (await db('uc_create', { p_code: code, p_state: s })) { s.rev = 1; return entry(s, s.players[0]); }
  }
  fail('Chưa tạo được phòng, bạn thử lại nhé.');
}

async function join(q) {
  const name = cleanName(q.name), pin = cleanPin(q.pin);
  return await change(cleanCode(q.room), (s) => {
    const { p, err } = joinRoom(s, name, pin);
    return { s, save: true, quiet: !!err, except: p?.id, reply: (s) => err ? { err } : entry(s, p) };
  });
}

/** Điểm danh, đồng thời lấy trạng thái mới nếu máy này bị lỡ tin. */
async function sync(q) {
  const row = await db('uc_beat', { p_code: cleanCode(q.room), p_token: String(q.token || '') });
  if (!row) fail('Không tìm thấy phòng. Phòng có thể đã hết hạn.', true);
  const s = Object.assign(row.state, { rev: row.rev }), me = auth(s, q.token), out = {};
  if (me.host) out.on = row.seen;
  else out.hostGone = !row.seen.includes(s.players.find((p) => p.host)?.id);
  if (needTick(s, Date.now())) return { ...await command({ ...q, op: 'tick' }), ...out };
  out.now = Date.now();
  if (q.rev === s.rev) out.same = 1; else out.view = view(s, me);
  return out;
}

async function command(q) {
  const cmd = Object.hasOwn(COMMANDS, q.op) ? COMMANDS[q.op] : fail('Lệnh không hợp lệ.');
  const code = cleanCode(q.room), d = q.data && typeof q.data === 'object' ? q.data : {}, ctx = {};
  if (q.op === 'claim') {
    const row = await db('uc_beat', { p_code: code, p_token: String(q.token || '') });
    ctx.hostHere = !!row && row.seen.includes(row.state.players.find((p) => p.host)?.id);
  }
  return await change(code, (s) => {
    const id = auth(s, q.token).id;
    let save = tick(s), extra = {}, left = false;
    if (cmd.host && !byId(s, id).host) extra.err = 'Chỉ chủ phòng làm được việc này.';
    else if (cmd.phase && d.pid !== s.pid) extra.late = 1; // bấm trễ, nhịp chơi đã đổi: không áp nhầm
    else if (!cmd.idle) {
      const before = structuredClone(s);
      try {
        left = !!cmd.run(s, byId(s, id), d, ctx)?.left;
        tick(s);
        save = true;
      } catch (e) {
        if (!e.user) throw e;
        s = before; extra.err = e.message;
      }
    }
    return {
      s, save, except: id,
      reply(s) {
        if (left) return { left: 1 };
        if (cmd.idle && q.rev === s.rev) return { now: Date.now(), same: 1 };
        return { now: Date.now(), ...extra, view: view(s, byId(s, id)) };
      }
    };
  });
}

/** Mở địa chỉ của hàm bằng trình duyệt để kiểm tra đã cài đủ chưa. */
async function health() {
  const out = { undercover: 'ok', khoa: KEY ? 'ok' : 'THIẾU', du_lieu: 'ok', realtime: 'ok' };
  try { await db('uc_load', { p_code: 'AAAA' }); } catch (e) { out.du_lieu = 'LỖI: ' + e.message; }
  try { if (!await broadcast([{ topic: 'uc-test', event: 'test', private: false, payload: {} }])) out.realtime = 'LỖI, xem Logs của hàm'; } catch (e) { out.realtime = 'LỖI: ' + e.message; }
  return out;
}

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-region', 'Access-Control-Max-Age': '86400'
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method === 'GET') return json(await health());
  try {
    const body = await req.text();
    if (body.length > 20000) fail('Yêu cầu không hợp lệ.');
    const q = JSON.parse(body);
    if (q.op === 'create') return json(await create(q));
    if (q.op === 'join') return json(await join(q));
    if (q.op === 'sync') return json(await sync(q));
    return json(await command(q));
  } catch (e) {
    if (e?.user) return json({ err: e.message, gone: e.gone || undefined });
    console.error(e);
    return json({ err: 'Máy chủ đang bận, bạn thử lại nhé.' }, 500);
  }
});
