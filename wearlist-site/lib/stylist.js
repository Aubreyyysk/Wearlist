// 衣橱管家(免费剧本版):问候语、天气、场合、心情、夸奖、发型妆容建议
// 以后想接真正的 AI,只要把 reply() 换成调用 AI 接口就行,对话界面不用改。

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- 季节和问候 ----------
export function seasonNow(lat) {
  const m = new Date().getMonth() + 1;
  const north = lat == null || lat >= 0;
  const s = m >= 3 && m <= 5 ? '春' : m >= 6 && m <= 8 ? '夏' : m >= 9 && m <= 11 ? '秋' : '冬';
  if (north) return s;
  return { 春: '秋', 夏: '冬', 秋: '春', 冬: '夏' }[s];
}
export function greeting(nick) {
  const h = new Date().getHours();
  const t0 = h < 5 ? '这么晚还没睡呀' : h < 11 ? '早上好呀' : h < 14 ? '中午好呀' : h < 18 ? '下午好呀' : '晚上好呀';
  const t = nick && String(nick).trim() ? `${t0},${String(nick).trim()}` : t0; // 用户在资料里填的称呼
  return pick([
    `${t} ☀️ 我是你的衣橱管家,很高兴今天能帮你搭配~`,
    `${t}!今天也让我来帮你挑衣服吧 ✨`,
    `${t} 👋 准备好变好看了吗?我来帮你搭一套~`,
  ]);
}

// ---------- 天气(Open-Meteo,免费,不用注册) ----------
const WCODE = (c) => (c === 0 ? '晴' : c <= 3 ? '多云' : c <= 48 ? '有雾' : c <= 67 ? '下雨' : c <= 77 ? '下雪' : c <= 82 ? '阵雨' : c <= 86 ? '阵雪' : '雷雨');
export const tempLevel = (t) => (t < 10 ? 'cold' : t < 18 ? 'cool' : t < 26 ? 'warm' : 'hot');
export function getWeather() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('这个浏览器不能定位'));
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const { latitude: la, longitude: lo } = pos.coords;
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la.toFixed(2)}&longitude=${lo.toFixed(2)}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`);
        const j = await r.json();
        const c = j.current || {};
        const feel = c.apparent_temperature ?? c.temperature_2m;
        resolve({ temp: Math.round(c.temperature_2m), feel: Math.round(feel), sky: WCODE(c.weather_code ?? 0), wet: (c.weather_code ?? 0) >= 51, level: tempLevel(feel), lat: la });
      } catch (e) { reject(new Error('天气没查到')); }
    }, () => reject(new Error('没有拿到位置')), { timeout: 8000, maximumAge: 30 * 60 * 1000 });
  });
}
export function weatherLine(w) {
  const s = seasonNow(w.lat);
  const feel = w.level === 'cold' ? pick(['好冷呀 🥶', '有点冻手了 🧣', '冷飕飕的 ❄️']) : w.level === 'cool' ? pick(['凉凉的,刚刚好 🍂', '有点凉,要穿外套哦']) : w.level === 'warm' ? pick(['暖暖的,很舒服 🌤', '温度刚刚好~']) : pick(['好热呀 🥵', '热热的,穿清爽一点 ☀️']);
  return `我看了一下,你那边现在 ${w.temp}°C${w.feel !== w.temp ? `(体感 ${w.feel}°C)` : ''},${w.sky}。现在是${s}天,${feel}`;
}
export const WEATHER_CHIPS = [['cold', '🥶 冷'], ['cool', '🍂 凉'], ['warm', '🌤 暖'], ['hot', '☀️ 热']];

// ---------- 场合 ----------
// [key, 按钮文字, 对应资料卡的风格(智能搭配按它挑衣服), 管家的回应]
export const OCCASIONS = [
  ['work', '💼 上班 / 上课', '通勤', '好嘞,那就利落又舒服的路线~'],
  ['date', '💗 约会', 'any', '哇!约会!那必须好好打扮一下 💕'],
  ['friends', '🛍 逛街见朋友', '休闲', '和朋友出去玩,轻松好看最重要~'],
  ['formal', '🎩 正式场合', '正式', '收到,得体大方的那种 👌'],
  ['sport', '🏃 运动', '运动', '运动要穿得舒服哦,加油 💪'],
  ['trip', '🏖 旅行度假', '度假', '去玩呀!好羡慕,拍照要好看~'],
  ['home', '🏠 随便走走', '休闲', '那就松弛一点,舒服第一~'],
];
export const MOODS = [
  ['happy', '✨ 元气满满'],
  ['tired', '😪 有点累'],
  ['praise', '🥺 想被夸夸'],
  ['meh', '😐 一般般'],
];
export const moodReply = {
  happy: () => pick(['看得出来你今天状态超好!那就穿得亮眼一点~', '好耶!元气满满的日子最适合穿得好看了 ✨']),
  tired: () => pick(['抱抱你 🫂 那今天就挑舒服一点的,宽松好穿也能很好看。', '辛苦啦,今天不用太用力,舒服又体面就好~']),
  praise: () => pick(['交给我!今天我负责把你夸上天 🥰', '收到!我会挑一套让人忍不住夸你的~']),
  meh: () => pick(['没关系,穿一套好看的衣服,心情也会变好一点点的~', '那就让一套好看的衣服给你加加分吧 ☺️']),
};
// 搭好以后的夸奖
export function compliment(mood, colors) {
  const c = colors && colors.length ? colors[0] : null;
  const m = {
    happy: [`这套和你今天的状态好配!走出去一定很亮眼 ✨`, `${c ? c + '这个颜色' : '这套'}衬得人好有精神,今天会是很棒的一天!`],
    tired: [`这套宽松好穿,舒服又不邋遢。今天辛苦啦,记得给自己买杯好喝的 ☕`, `累的时候就穿得舒服一点,你已经很棒了 💛`],
    praise: [`不是我夸张,这套真的很会穿!${c ? c + '的配色好有质感,' : ''}今天大概率会被问链接 🥰`, `这一身也太有品味了吧!镜子前转一圈,好看到自己都想夸自己 💯`],
    meh: [`看,穿上这套是不是心情好一点点了?你穿什么都好看的~`, `这套简单又耐看,今天也要对自己好一点哦 🌷`],
  }[mood] || [`这套很适合你,放心穿出门吧 ✨`];
  return pick(m);
}

// ---------- 发型和妆容 ----------
const LOOK_TIPS = {
  韩系简约: ['低丸子头或者自然内扣的锁骨发', '清透底妆 + 奶茶色唇釉,伪素颜就很好看'],
  日系盐系: ['蓬松空气感的短发,或者随意的低马尾', '腮红淡淡晕在眼下,唇色选豆沙色'],
  法式慵懒: ['随手一挽的低发髻,留几缕碎发', '红唇 + 几乎不化的眼妆,重点是“不费力”'],
  老钱风: ['顺滑的低马尾或大波浪,头发要干净有光泽', '哑光底妆、大地色眼影、裸色唇,配珍珠或细金饰'],
  极简通勤: ['利落的低马尾,或者把头发别到耳后', '自然眉形 + 豆沙色口红,干净又精神'],
  美式复古: ['大波浪,或者戴一顶棒球帽', '一点小麦色修容 + 砖红色唇'],
  街头潮流: ['高马尾、编发,或者戴个毛线帽', '微微上挑的眼线,唇色可以大胆一点'],
  学院风: ['半扎发配发箍,或者两条麻花辫', '元气腮红 + 水光唇'],
  山系户外: ['低马尾塞进渔夫帽里', '防晒 + 润唇膏就够了,自然最好'],
  运动休闲: ['高马尾或丸子头,清爽不碍事', '防水防晒 + 有色润唇膏'],
  新中式: ['用一根簪子挽个低发髻', '柳叶眉 + 浅橘色唇,温婉一点'],
  '甜酷 Y2K': ['高双马尾,或者挑染一缕颜色', '亮片眼影 + 镜面唇釉'],
  度假风: ['松散的鱼骨辫或者海盐卷', '晒伤妆腮红 + 蜜桃色唇'],
};
const OCC_TIPS = {
  work: ['利落的低马尾', '自然底妆 + 豆沙色口红'],
  date: ['温柔的大波浪或者半扎发', '水光底妆 + 蜜桃腮红 + 玫瑰色唇,温柔又心动'],
  friends: ['随意的丸子头或者披发', '清透底妆 + 元气腮红'],
  formal: ['干净的低发髻', '精致底妆 + 正红或裸色唇'],
  sport: ['高马尾或者编发', '防水防晒就够了'],
  trip: ['海盐卷或者麻花辫,拍照好看', '防晒一定要做足 + 有色润唇膏'],
  home: ['抓夹盘个头发', '素颜涂个防晒就出门吧'],
};
const MEN_TIPS = {
  work: ['短发用发泥抓出一点纹理,或者侧背头', '洗面奶 + 保湿,出门前涂个润唇膏'],
  date: ['头发吹得蓬松一点,用一点发蜡定型', '刮干净胡子,喷一点清淡的香水'],
  formal: ['侧背头或者干净的短发', '修一下眉毛和胡子,整个人会精神很多'],
  sport: ['戴个运动发带或者棒球帽', '防晒 + 运动后记得洗脸'],
};
export function beautyTips({ looks, occasion, gender, weather, wet }) {
  const out = [];
  if (gender === 'male') {
    const t = MEN_TIPS[occasion] || ['头发用发泥抓出纹理就很精神', '做好保湿和防晒,干净清爽最加分'];
    out.push(`💇 发型:${t[0]}`, `🧴 打理:${t[1]}`);
  } else {
    const t = (occasion === 'date' || occasion === 'formal' || occasion === 'sport' || occasion === 'home') ? OCC_TIPS[occasion]
      : (looks && looks[0] && LOOK_TIPS[looks[0]]) || OCC_TIPS[occasion] || OCC_TIPS.friends;
    out.push(`💇 发型:${t[0]}`, `💄 妆容:${t[1]}`);
  }
  if (weather === 'cold') out.push('🧣 冷天加一条围巾或者毛线帽,保暖又提气色');
  if (weather === 'hot') out.push('🧴 天热记得防晒,带把遮阳伞~');
  if (wet) out.push('☔ 今天可能下雨,带把伞,鞋子别穿太浅的颜色');
  return out;
}

// ---------- 打字聊天:从用户的话里听出意思(免费版用关键词;以后接 AI 可以换掉这里) ----------
export const WEATHER_RE = {
  check: /查|天气|定位|看看|帮我/,
  cold: /很冷|好冷|超冷|冻|下雪|零下|寒|冷死|冷/,
  cool: /有点冷|有点凉|凉|微冷|秋天/,
  warm: /暖|舒服|不冷不热|刚好|春天/,
  hot: /热|晒|闷|夏天|出汗/,
};
// 先比更具体的(“有点冷”要算凉,不算冷)
export const WEATHER_ORDER = ['check', 'cool', 'cold', 'hot', 'warm'];
export const OCC_RE = {
  work: /上班|上课|工作|开会|通勤|学校|公司|办公|实习|教室|图书馆/,
  date: /约会|男朋友|女朋友|对象|见面|crush|喜欢的人|男友|女友|相亲/,
  friends: /逛街|朋友|聚会|吃饭|喝咖啡|闺蜜|兄弟|喝酒|酒吧|看电影|展/,
  formal: /面试|婚礼|正式|典礼|晚宴|年会|答辩|毕业|颁奖|演讲/,
  sport: /运动|健身|跑步|瑜伽|打球|爬山|徒步|骑车|游泳/,
  trip: /旅行|旅游|度假|海边|出去玩|出差|拍照|露营/,
  home: /在家|随便|散步|楼下|超市|取快递|宅|遛狗|附近/,
};
export const MOOD_RE = {
  tired: /累|困|疲|没睡|熬夜|没精神|好忙|乏/,
  praise: /夸|难过|伤心|不开心|丧|emo|焦虑|压力|烦|郁闷|委屈|哭|失恋|自卑|不自信|胖|紧张/,
  happy: /开心|高兴|快乐|兴奋|超好|很好|不错|棒|期待|元气|爽|激动/,
  meh: /一般|还行|普通|还好|凑合|没什么|平常|就那样/,
};
export const DECIDE_RE = /随便|都行|都可以|你(帮我)?(决定|选|定|看着办)|无所谓|不知道|不确定|听你的/;
export const AGAIN_RE = /换|不喜欢|不好看|再来|下一套|别的|丑/;
export const SAVE_RE = /保存|存一下|存起来|收藏|记下/;
export const LOOK_RE = /上身|试穿|效果|拼图|穿上|看看样子/;
export const RESTART_RE = /重新|重来|从头/;

// 用户的情绪:难过 / 压力 / 累 / 开心(不管在哪一步都先接住情绪)
export function feeling(t) {
  if (/失恋|分手|哭|委屈|难过|伤心|想哭|好丧|emo|心情不好|不开心/.test(t)) return 'sad';
  if (/紧张|害怕|担心|忐忑/.test(t)) return 'nervous';
  if (/压力|焦虑|烦|崩溃|好忙|考试|ddl|deadline|加班/i.test(t)) return 'stress';
  if (/不自信|自卑|胖|丑|不好看|没人喜欢/.test(t)) return 'unsure';
  if (/累|困|没睡|熬夜/.test(t)) return 'tired';
  return null;
}
export function empathy(kind) {
  return pick({
    sad: ['抱抱你 🫂 难过的时候不用逞强。今天就让我来照顾你的穿搭,穿得舒服又好看,心情也会慢慢好起来的。', '辛苦你了……想哭就哭一会儿也没关系。我在呢,我们挑一套让你看了会开心一点的衣服好不好 💛'],
    stress: ['先深呼吸一下~ 压力大的时候,穿一套让自己舒服又有底气的衣服,真的会有帮助。交给我吧 💪', '你已经很努力了!今天穿得利落一点,给自己加点气场 ✨'],
    unsure: ['才不是呢!每个人都有自己好看的样子,只是还没遇到最适合你的那套。我来帮你找 🥰', '别这么说自己~ 你只是需要一套对的衣服,剩下的交给我!'],
    nervous: ['紧张很正常呀,说明你很在意这件事~ 放轻松,我帮你挑一套让你更有底气的 💕', '深呼吸~ 穿上一套自己喜欢的衣服,心里会踏实很多。交给我吧,你一定没问题的 ✨'],
    tired: ['辛苦啦,今天就穿得舒服一点,不用太用力 🫶', '累的时候就对自己好一点,我挑宽松好穿的给你~'],
  }[kind] || ['我在听呢 💛']);
}
// 闲聊
export function smallTalk(t) {
  if (/谢谢|感谢|thank|爱你|么么/.test(t)) return pick(['不客气呀~ 能帮到你我也很开心 💛', '嘿嘿,随时找我~ 今天也要美美的!']);
  if (/好看|喜欢|不错|可以|完美|爱了|太棒/.test(t)) return pick(['我就知道你会喜欢!穿出去一定很好看 ✨', '你的眼光也太好了吧,这套确实很适合你 🥰']);
  if (/你好|嗨|hi|hello|在吗|哈喽/i.test(t)) return pick(['我在呢~ 👋', '你好呀!今天想穿得怎么样?']);
  if (/你是谁|你叫什么|你是ai|机器人/i.test(t)) return '我是你的衣橱管家呀~ 专门帮你从自己的衣橱里搭衣服,也会陪你聊聊天 ☺️';
  if (/穿什么|怎么搭|搭配/.test(t)) return '交给我!回答我几个小问题,我就帮你搭好一整套~';
  return null;
}
export function confused(hint) {
  return pick([`嗯嗯,我在听~ 不过这句我还不太懂 😳 ${hint}`, `收到~ 不过我还在学说话,${hint}`, `我好像没听明白呢 🥺 ${hint}`]);
}

// ---------- 打字聊天 2.0:一句话里能听出的所有信息 ----------
// 不管现在在问哪一步,用户说的话都先拆开:天气 / 温度 / 下雨 / 场合 / 心情 / 想穿什么 / 颜色 / 风格 / 想做的事
const COLOR_WORDS = ['黑', '白', '浅灰', '灰', '米', '卡其', '驼', '棕', '咖啡', '红', '酒红', '粉', '橙', '黄', '绿', '军绿', '浅蓝', '蓝', '牛仔蓝', '藏青', '紫'];
const COLOR_FULL = { 黑: '黑色', 白: '白色', 浅灰: '浅灰', 灰: '灰色', 米: '米色', 卡其: '卡其', 驼: '驼色', 棕: '棕色', 咖啡: '棕色', 红: '红色', 酒红: '酒红', 粉: '粉色', 橙: '橙色', 黄: '黄色', 绿: '绿色', 军绿: '军绿', 浅蓝: '浅蓝', 蓝: '蓝色', 牛仔蓝: '牛仔蓝', 藏青: '藏青', 紫: '紫色' };
const EN = {
  cold: /\b(cold|freezing|chilly|snow)\b/i, hot: /\b(hot|sunny|warm(?!er))\b/i, rain: /\b(rain|rainy)\b/i,
  work: /\b(work|office|class|school|meeting)\b/i, date: /\bdate\b/i, friends: /\b(party|dinner|friends?|shopping|brunch)\b/i,
  formal: /\b(interview|wedding|formal|presentation)\b/i, sport: /\b(gym|run|running|yoga|hike|workout)\b/i, trip: /\b(trip|travel|vacation|beach)\b/i,
};
export function understand(t, { cats = [] } = {}) {
  const s = String(t || '');
  const u = {};
  // 温度:「15度」「零下3度」「30°C」
  const m = s.match(/(零下|负|-)?\s*(\d{1,2})\s*(度|°|℃)/);
  if (m) { const v = (m[1] ? -1 : 1) * Number(m[2]); u.temp = v; u.weather = tempLevel(v); }
  if (!u.weather) {
    if (/有点冷|有点凉|微凉|凉凉|凉快|秋天|降温了点/.test(s)) u.weather = 'cool';
    else if (/好冷|很冷|超冷|冷死|冻|下雪|零下|寒|降温|冷/.test(s) || EN.cold.test(s)) u.weather = 'cold';
    else if (/好热|很热|热死|闷热|晒|出汗|高温|夏天|热/.test(s) || EN.hot.test(s)) u.weather = 'hot';
    else if (/不冷不热|暖和|暖暖|温暖|舒服的天|春天|刚刚好/.test(s)) u.weather = 'warm';
    else if (/凉/.test(s)) u.weather = 'cool';
  }
  // 「暖和一点 / 厚一点」=想穿得更暖;「凉快点 / 薄一点」=想穿得更清爽
  if (/暖和(一)?点|厚(一)?点|保暖|怕冷/.test(s)) u.warmer = true;
  if (/凉快(一)?点|薄(一)?点|清爽|怕热/.test(s)) u.cooler = true;
  if (u.warmer && (u.weather === 'warm' || u.weather === 'hot') && u.temp == null) delete u.weather;
  if (u.cooler && (u.weather === 'cool' || u.weather === 'cold') && u.temp == null) delete u.weather;
  if (/下雨|雨天|有雨|阴雨|淋|打伞/.test(s) || EN.rain.test(s)) u.wet = true;
  if (/(查|看)(一下|下|看)?天气|天气(怎么样|如何|咋样)|外面(冷|热)不(冷|热)/.test(s)) u.checkWeather = true;
  // 场合
  const occ = Object.keys(OCC_RE).find((k) => OCC_RE[k].test(s)) || Object.keys(EN).find((k) => ['work', 'date', 'friends', 'formal', 'sport', 'trip'].includes(k) && EN[k].test(s));
  if (occ) u.occ = occ;
  // 心情
  const md = Object.keys(MOOD_RE).find((k) => MOOD_RE[k].test(s));
  if (md) u.mood = md;
  // 想穿 / 不想穿:裙子、裤子,或者衣橱里某个品类的名字
  if (/不(想|要)穿?裙|别穿裙|不穿裙/.test(s)) u.shape = 'tb';
  else if (/裙/.test(s)) u.shape = 'dress';
  else if (/裤/.test(s)) u.shape = 'tb';
  const cat = cats.find((c) => c && c.length >= 1 && s.includes(c) && !new RegExp(`不(想|要)穿?${c}`).test(s));
  if (cat) u.prefer = cat;
  // 颜色:「想穿红色」「来点黑的」「红色的」
  const cw = COLOR_WORDS.slice().sort((a, b) => b.length - a.length).find((c) => new RegExp(`${c}色|${c}的|穿${c}|(来|要|想要)(点|个|件)?${c}`).test(s));
  if (cw) u.color = COLOR_FULL[cw];
  // 风格
  if (/正式|职业|干练|体面|商务/.test(s)) u.style = '正式';
  else if (/休闲|随意|松弛|慵懒|舒服点/.test(s)) u.style = '休闲';
  else if (/街头|酷一点|酷酷|潮/.test(s)) u.style = '街头';
  else if (/运动风|运动一点/.test(s)) u.style = '运动';
  else if (/通勤/.test(s)) u.style = '通勤';
  // 想做的事
  if (RESTART_RE.test(s)) u.restart = true;
  if (/保存|存一下|存起来|收藏这套|就这套|就它了|记下来|\bsave\b/i.test(s)) u.save = true;
  if (LOOK_RE.test(s)) u.look = true;
  if (/换一套|换套|再来一套|下一套|再换|不喜欢|不好看|一般般吧|别的|丑|another|again/i.test(s)) u.again = true;
  if (/发型|头发|扎什么|妆|化妆|口红|makeup|hair/i.test(s)) u.beauty = true;
  if (DECIDE_RE.test(s) || /帮我搭|搭一套|直接搭|穿什么|怎么穿|推荐(一套|一下)?|给我搭|出门穿/.test(s)) u.decide = true;
  if (/怎么用|你能做什么|你会什么|帮助|help/i.test(s)) u.help = true;
  // 「随便帮我搭」里的「随便」不是在说场合
  if (u.occ === 'home' && !/散步|楼下|超市|快递|宅|遛狗|附近|在家|走走/.test(s)) delete u.occ;
  if (u.occ === 'home' && !/帮我搭|搭一套|直接搭/.test(s)) delete u.decide;
  return u;
}
// 把听懂的东西用一句话说出来,让用户知道被听到了
const W_NAME = { cold: '天冷 🥶', cool: '有点凉 🍂', warm: '暖暖的 🌤', hot: '天热 ☀️' };
const O_NAME = { work: '上班 / 上课 💼', date: '约会 💗', friends: '见朋友 🛍', formal: '正式场合 🎩', sport: '运动 🏃', trip: '出去玩 🏖', home: '随便走走 🏠' };
const M_NAME = { happy: '心情很好 ✨', tired: '有点累 😪', praise: '想被夸夸 🥺', meh: '心情一般般' };
export function ackLine(u) {
  const bits = [];
  if (u.temp != null) bits.push(`${u.temp}°C`);
  if (u.weather) bits.push(W_NAME[u.weather]);
  if (u.wet) bits.push('可能下雨 ☔');
  if (u.occ) bits.push(O_NAME[u.occ]);
  if (u.mood) bits.push(M_NAME[u.mood]);
  if (u.prefer) bits.push(`想穿${u.prefer}`);
  else if (u.shape === 'dress') bits.push('想穿裙子 👗');
  else if (u.shape === 'tb') bits.push('上衣 + 裤子');
  if (u.color) bits.push(`${u.color}系`);
  if (u.style) bits.push(`${u.style}一点`);
  if (u.warmer) bits.push('穿暖和点 🧣');
  if (u.cooler) bits.push('穿清爽点');
  if (!bits.length) return null;
  return pick(['收到~ 我记下了:', '好嘞,听懂啦:', '明白!', '嗯嗯~ 记住了:']) + bits.join(' · ');
}
export const HELP_TEXT = '我可以帮你从衣橱里搭一整套哦~ 你可以直接告诉我:今天冷不冷(或者几度)、要去哪儿、心情怎么样、想穿裙子还是裤子、想要什么颜色。比如:「今天 12 度,要去约会,想穿红色,有点紧张」。搭好以后还可以说「换一套」「暖和一点」「正式一点」「保存」,或者问我「扎什么头发」 💛';

// ---------- 搭配页:给这一套选发型和妆容(可以保存进「我的搭配」) ----------
export const HAIR = {
  female: ['低丸子头', '高丸子头', '高马尾', '低马尾', '半扎发', '大波浪', '锁骨发内扣', '披肩直发', '麻花辫', '鱼骨辫', '抓夹盘发', '低发髻', '海盐卷', '戴发箍', '戴帽子'],
  male: ['纹理短发', '侧背头', '中分', '碎盖', '寸头', '狼尾', '戴棒球帽', '戴毛线帽'],
};
export const MAKEUP = {
  female: ['伪素颜', '清透底妆 + 奶茶唇', '水光妆', '蜜桃妆', '元气腮红', '大地色眼妆', '红唇', '豆沙唇', '玫瑰色唇', '晒伤妆', '亮片眼影', '哑光底妆 + 裸色唇', '上挑眼线'],
  male: ['清爽素颜', '保湿 + 润唇', '修一下眉毛', '刮干净胡子', '留一点胡茬', '喷一点淡香水'],
};
const keyOf = (g) => (g === 'male' ? 'male' : 'female');
export const hairList = (g) => (g === 'other' || !g ? [...HAIR.female, ...HAIR.male.filter((x) => !HAIR.female.includes(x))] : HAIR[keyOf(g)]);
export const makeupList = (g) => (g === 'other' || !g ? [...MAKEUP.female, ...MAKEUP.male] : MAKEUP[keyOf(g)]);
// 按风格 / 场合推荐一个发型和妆容(和管家给的小建议同一套)
export function beautyPick({ looks, occasion, gender }) {
  const tips = beautyTips({ looks, occasion, gender });
  const strip = (t) => (t || '').replace(/^\S+\s*(发型|妆容|打理):/, '').trim();
  return { hair: strip(tips[0]), makeup: strip(tips[1]) };
}
