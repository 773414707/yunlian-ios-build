/* 小程序 utils 原样打包进网页（简易 CommonJS） */
var __defs={},__cache={};
function __req(n){n=String(n).replace(/^\.\//,'').replace(/\.js$/,'');
  if(__cache[n])return __cache[n].exports;
  var m={exports:{}};__cache[n]=m;
  if(!__defs[n])throw new Error('模块缺失 '+n);
  __defs[n](m,m.exports,__req);return m.exports;}
__defs['sha1']=function(module,exports,require){
/**
 * SHA-1（与原 App 的 sha1() 一致：输出 40 位大写十六进制）
 * 原 App 登录/改密码时先把密码做 SHA-1 再发给服务器，
 * 直接发明文会被判成"密码错"。
 */

function sha1(msg) {
  function utf8(s) {
    return unescape(encodeURIComponent(s));
  }
  function hex(v) {
    let s = ((v >>> 28) & 0xf).toString(16) + ((v >>> 24) & 0xf).toString(16) +
      ((v >>> 20) & 0xf).toString(16) + ((v >>> 16) & 0xf).toString(16) +
      ((v >>> 12) & 0xf).toString(16) + ((v >>> 8) & 0xf).toString(16) +
      ((v >>> 4) & 0xf).toString(16) + (v & 0xf).toString(16);
    return s;
  }

  const str = utf8(String(msg));
  const len = str.length;
  const words = [];
  for (let i = 0; i < len - 3; i += 4) {
    words.push((str.charCodeAt(i) << 24) | (str.charCodeAt(i + 1) << 16) |
      (str.charCodeAt(i + 2) << 8) | str.charCodeAt(i + 3));
  }
  let extra;
  switch (len % 4) {
    case 0: extra = 0x080000000; break;
    case 1: extra = (str.charCodeAt(len - 1) << 24) | 0x0800000; break;
    case 2: extra = (str.charCodeAt(len - 2) << 24) | (str.charCodeAt(len - 1) << 16) | 0x08000; break;
    default: extra = (str.charCodeAt(len - 3) << 24) | (str.charCodeAt(len - 2) << 16) |
      (str.charCodeAt(len - 1) << 8) | 0x80;
  }
  words.push(extra);
  while (words.length % 16 !== 14) words.push(0);
  words.push(len >>> 29);
  words.push((len << 3) & 0x0ffffffff);

  let H0 = 0x67452301;
  let H1 = 0xEFCDAB89;
  let H2 = 0x98BADCFE;
  let H3 = 0x10325476;
  let H4 = 0xC3D2E1F0;
  const W = [];

  for (let bs = 0; bs < words.length; bs += 16) {
    for (let i = 0; i < 16; i++) W[i] = words[bs + i] | 0;
    for (let i = 16; i <= 79; i++) {
      const t = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16];
      W[i] = ((t << 1) | (t >>> 31)) | 0;
    }
    let A = H0 | 0;
    let B = H1 | 0;
    let C = H2 | 0;
    let D = H3 | 0;
    let E = H4 | 0;
    for (let i = 0; i <= 79; i++) {
      let f;
      let k;
      if (i <= 19) {
        f = (B & C) | (~B & D);
        k = 0x5A827999;
      } else if (i <= 39) {
        f = B ^ C ^ D;
        k = 0x6ED9EBA1;
      } else if (i <= 59) {
        f = (B & C) | (B & D) | (C & D);
        k = 0x8F1BBCDC;
      } else {
        f = B ^ C ^ D;
        k = 0xCA62C1D6;
      }
      const rot = (A << 5) | (A >>> 27);
      const tmp = (rot + f + E + k + W[i]) | 0;
      E = D;
      D = C;
      C = ((B << 30) | (B >>> 2)) | 0;
      B = A;
      A = tmp;
    }
    H0 = (H0 + A) | 0;
    H1 = (H1 + B) | 0;
    H2 = (H2 + C) | 0;
    H3 = (H3 + D) | 0;
    H4 = (H4 + E) | 0;
  }

  const parts = [H0, H1, H2, H3, H4].map((v) => {
    const h = hex(v >>> 0);
    return h;
  });
  return parts.join('').toUpperCase();
}

module.exports = sha1;

};
__defs['aes']=function(module,exports,require){
/**
 * AES-128 / ECB / NoPadding（纯 JS，和原厂 BleHelper 的 AES/ECB/NoPadding 一致）
 * 只做加密，够蓝牙帧用；输入输出都是十六进制字符串。
 */

const SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16
];
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function xtime(x) {
  return ((x << 1) ^ ((x & 0x80) ? 0x1b : 0)) & 0xff;
}

function expandKey(key) {
  const w = [];
  for (let i = 0; i < 4; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
  for (let i = 4; i < 44; i++) {
    let t = w[i - 1].slice();
    if (i % 4 === 0) {
      t = [t[1], t[2], t[3], t[0]];
      t = t.map((v) => SBOX[v]);
      t[0] ^= RCON[i / 4 - 1];
    }
    w.push([w[i - 4][0] ^ t[0], w[i - 4][1] ^ t[1], w[i - 4][2] ^ t[2], w[i - 4][3] ^ t[3]]);
  }
  return w;
}

function encryptBlock(block, w) {
  const s = block.slice();
  const addRound = (r) => {
    for (let c = 0; c < 4; c++) {
      for (let i = 0; i < 4; i++) s[4 * c + i] ^= w[4 * r + c][i];
    }
  };
  addRound(0);
  for (let round = 1; round <= 10; round++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    // ShiftRows（列优先存储：s[c*4+r]）
    const t = s.slice();
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) s[4 * c + r] = t[4 * ((c + r) % 4) + r];
    }
    if (round !== 10) {
      for (let c = 0; c < 4; c++) {
        const a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
        s[4 * c] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        s[4 * c + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        s[4 * c + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        s[4 * c + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    addRound(round);
  }
  return s;
}

function hex2bytes(h) {
  const s = String(h || '').replace(/[^0-9a-fA-F]/g, '');
  const out = [];
  for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 16));
  return out;
}

function bytes2hex(b) {
  let s = '';
  for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
  return s.toUpperCase();
}

/**
 * @param {string} keyHex 32 位十六进制（不足补 0，超过取前 32）
 * @param {string} dataHex 十六进制，长度须为 32 的倍数
 */
function encryptECB(keyHex, dataHex) {
  let k = String(keyHex || '').replace(/[^0-9a-fA-F]/g, '');
  while (k.length < 32) k += '0';
  k = k.substring(0, 32);
  const key = hex2bytes(k);
  const data = hex2bytes(dataHex);
  if (!data.length || data.length % 16 !== 0) return '';
  const w = expandKey(key);
  const out = [];
  for (let i = 0; i < data.length; i += 16) {
    out.push.apply(out, encryptBlock(data.slice(i, i + 16), w));
  }
  return bytes2hex(out);
}



const INV_SBOX = (function () {
  const t = new Array(256);
  for (let i = 0; i < 256; i++) t[SBOX[i]] = i;
  return t;
})();

function mul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p;
}

function decryptBlock(block, w) {
  const s = block.slice();
  const addRound = (r) => {
    for (let c = 0; c < 4; c++) {
      for (let i = 0; i < 4; i++) s[4 * c + i] ^= w[4 * r + c][i];
    }
  };
  addRound(10);
  for (let round = 9; round >= 1; round--) {
    const t = s.slice();
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) s[4 * ((c + r) % 4) + r] = t[4 * c + r];
    }
    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    addRound(round);
    for (let c = 0; c < 4; c++) {
      const a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
      s[4 * c] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
      s[4 * c + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
      s[4 * c + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
      s[4 * c + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
    }
  }
  const t2 = s.slice();
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) s[4 * ((c + r) % 4) + r] = t2[4 * c + r];
  }
  for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
  addRound(0);
  return s;
}

function decryptECB(keyHex, dataHex) {
  let k = String(keyHex || '').replace(/[^0-9a-fA-F]/g, '');
  while (k.length < 32) k += '0';
  k = k.substring(0, 32);
  const key = hex2bytes(k);
  const data = hex2bytes(dataHex);
  if (!data.length || data.length % 16 !== 0) return '';
  const w = expandKey(key);
  const out = [];
  for (let i = 0; i < data.length; i += 16) {
    out.push.apply(out, decryptBlock(data.slice(i, i + 16), w));
  }
  return bytes2hex(out);
}

module.exports = { encryptECB: encryptECB, decryptECB: decryptECB, hex2bytes: hex2bytes, bytes2hex: bytes2hex };

};
__defs['carmeta']=function(module,exports,require){
/** 车牌云端同步（云函数 carmeta）：换手机、换账号只要能登录同一台车，车牌都能读回 */
let cache = null;
let at = 0;

function avail() { return !!(wx.cloud && wx.cloud.callFunction); }

function invoke(data) {
  return new Promise(function (resolve) {
    if (!avail()) { resolve({ ok: false, msg: '云开发未初始化' }); return; }
    wx.cloud.callFunction({
      name: 'carmeta',
      data: data,
      success(r) { resolve((r && r.result) || { ok: false, msg: '空返回' }); },
      fail(e) { resolve({ ok: false, msg: (e && e.errMsg) || '云函数调用失败' }); }
    });
  });
}

/** 写：车牌（可带车辆名称） */
function setPlate(tid, plate, name) {
  cache = { tid: tid, plate: plate, name: name || '' };
  at = Date.now();
  return invoke({ op: 'set', tid: tid, plate: plate, name: name || '' });
}

/** 读：返回 { ok, plate, name } */
function getPlate(tid) {
  if (cache && cache.tid === tid && Date.now() - at < 30000) {
    return Promise.resolve({ ok: true, plate: cache.plate, name: cache.name || '' });
  }
  return invoke({ op: 'get', tid: tid }).then(function (r) {
    if (!r.ok) return { ok: false, msg: r.msg };
    const d = r.data || {};
    cache = { tid: tid, plate: d.plate || '', name: d.name || '' };
    at = Date.now();
    return { ok: true, plate: d.plate || '', name: d.name || '' };
  });
}

module.exports = { setPlate, getPlate, avail };

};
__defs['api']=function(module,exports,require){
/**
 * 真实后台数据层 —— 忠信友物联（zxy268）私有命令式协议
 *
 * 协议是从原 App 逆向确认的（不是猜的）：
 *   POST https://www.zxy268.com/wxapp/do
 *   Content-Type: application/json
 *   {
 *     "sys_head": { code:命令码, consumer_ssn:uid+时间串, trans_date:"YYYYMMDD",
 *                   trans_time:"HHMMSS", build_make, distribute:"whkc",
 *                   build_model, build_release, chnl:"android" },
 *     "app_head": { ssk:登录票据, uid:用户号, lang:"cn" },
 *     "body": { ...业务参数 }
 *   }
 *   返回 { "sys_head":{status:"S"/"F", ret_code, ret_msg}, "app_head":{ssk,uid}, "body":{...} }
 *
 * 已验证的命令码（真机实测，服务器有响应）：
 *   10001003 登录      body: { name:用户名, paswd:密码 }（实测有效，100010 是旧码）
 *   20101010 设备列表  body: {}                （返回的 dev 里带 lloc.* 车况）
 * 其它命令码见 lapi.js（100023/101010/103014 等），需要鉴权后才能用。
 */

const sha1 = require('./sha1.js');
const carmeta = require('./carmeta.js');

const CONFIG = {
  /* 被格航控车这类原生壳加载时，走壳自己的网关与渠道；独立运行时仍用我们那套 */
  baseUrl: (typeof window !== 'undefined' && window.__GH && window.__GH.base) || 'https://www.zxy268.com/wxapp/do',
  distribute: (typeof window !== 'undefined' && window.__GH && window.__GH.dis) || 'whkc',
  chnl: 'android',
  lang: 'cn',
  timeout: 15000,
  loginCode: '10001003',
  devListCode: '20101010'
};

const KEY_SESSION = 'kc_session';
const KEY_STATUS = 'kc_status';
const KEY_STATUS_AT = 'kc_status_at';
const KEY_DEV = 'kc_dev';

let session = { uid: '00000000', ssk: '', tid: '', name: '' };
let kicked = false;
const kickListeners = [];
const KICK_CODE = '12345678';

function markKicked() {
  if (kicked) return;
  kicked = true;
  try { wx.setStorageSync('kc_kicked', 1); } catch (e) {}
  session = { uid: '00000000', ssk: '', tid: '', name: session.name };
  try { wx.removeStorageSync(KEY_SESSION); } catch (e) {}
  kickListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
}

function onKicked(fn) {
  kickListeners.push(fn);
  return function () {
    const i = kickListeners.indexOf(fn);
    if (i >= 0) kickListeners.splice(i, 1);
  };
}

function isKicked() {
  if (kicked) return true;
  try { return wx.getStorageSync('kc_kicked') === 1; } catch (e) { return false; }
}

function clearKicked() {
  kicked = false;
  try { wx.removeStorageSync('kc_kicked'); } catch (e) {}
}
let devices = null;
let lastError = '';

/* ---------- 免登录 / 自动登录 ---------- */
const KEY_AUTO = 'kc_auto';
const KEY_WX = 'kc_wx';

function obf(str) {
  let out = '';
  const k = 0x5a;
  for (let i = 0; i < str.length; i++) {
    out += ('0' + (str.charCodeAt(i) ^ k).toString(16)).slice(-2);
  }
  return out;
}
function deobf(hex) {
  let out = '';
  const k = 0x5a;
  for (let i = 0; i + 1 < String(hex).length; i += 2) {
    out += String.fromCharCode(parseInt(String(hex).substr(i, 2), 16) ^ k);
  }
  return out;
}

/** 记住账号密码，供下次自动登录 */
function saveAuto(name, pwd) {
  try { wx.setStorageSync(KEY_AUTO, { n: obf(String(name || '')), p: obf(String(pwd || '')) }); } catch (e) {}
}
function getAuto() {
  try {
    const a = wx.getStorageSync(KEY_AUTO);
    if (a && a.n && a.p) return { name: deobf(a.n), pwd: deobf(a.p) };
  } catch (e) {}
  return null;
}
function clearAuto() {
  try { wx.removeStorageSync(KEY_AUTO); } catch (e) {}
}
/** 本机是否还留着有效登录态 */
function hasSession() {
  return !!(session && session.ssk);
}
/** 微信侧是否已绑定过本机账号 */
function wxBound() {
  try { return wx.getStorageSync(KEY_WX) || ''; } catch (e) { return ''; }
}
function markWxBound(name) {
  try { wx.setStorageSync(KEY_WX, name || (session && session.name) || '1'); } catch (e) {}
}
/**
 * 静默登录：用本机记住的账号密码重登，成功后拿到新 ssk。
 * 用于启动时 ssk 失效但本机还有凭据的场景。
 */
/** 退出登录：清掉本机登录态与免密凭据（账号本保留，方便切换） */
function logout() {
  session = { uid: '00000000', ssk: '', tid: '', name: session.name };
  try { wx.removeStorageSync(KEY_SESSION); } catch (e) {}
  clearAuto();
  clearKicked();
}

function autoLogin() {
  const a = getAuto();
  if (!a || !a.name) return Promise.reject(new Error('本机没有可用的登录凭据，请用手机号密码登录一次'));
  return login(a.name, a.pwd, true);
}

function loadStorage() {
  try {
    const s = wx.getStorageSync(KEY_SESSION);
    if (s && typeof s === 'object') session = Object.assign(session, s);
  } catch (e) {}
  /* 被原生壳（格航控车等）加载时，壳带来的会话优先级最高 */
  try {
    if (window.__GH && window.__GH.ssk) {
      session = { uid: window.__GH.uid || '00000000', ssk: window.__GH.ssk, tid: window.__GH.tid || '', name: session.name };
    } else if (window.__GH && window.__GH.tid && !session.tid) {
      session.tid = window.__GH.tid;
    }
  } catch (e) {}
}

const KEY_ACCOUNTS = 'kc_accounts';

/** 读本地存储：不管壳返回对象还是 JSON 字符串，都还原成对象 */
function sget(k) {
  let v;
  try { v = wx.getStorageSync(k); } catch (e) { return null; }
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.charAt(0) === '{' || t.charAt(0) === '[') {
      try { return JSON.parse(t); } catch (e) { return v; }
    }
  }
  return v;
}

/** 已登录过的账号（多账号切换用） */
function accountBook() {
  let a = sget(KEY_ACCOUNTS);
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = null; } }
  if (!a || typeof a !== 'object' || Array.isArray(a)) a = {};
  return a;
}

function accountList() {
  const a = accountBook();
  let out = Object.keys(a).map(function (n) {
    const o = a[n] || {};
    return {
      name: n, uid: o.uid, tid: o.tid, ssk: o.ssk, at: o.at || 0,
      pwd: o.p ? deobf(o.p) : ''
    };
  }).sort(function (x, y) { return (y.at || 0) - (x.at || 0); });

  // 账号本还没记上当前账号时，至少把当前账号列出来，别显示“本机没有登录过其他账号”
  const cn = String((session && (session.name || session.uid)) || '');
  if (cn && !out.some(function (x) { return x.name === cn; })) {
    out.unshift({ name: cn, uid: session.uid, tid: session.tid, ssk: session.ssk, at: Date.now(), pwd: '' });
  }
  return out;
}

/** 把当前登录结果记进账号本 */
function rememberAccount(pwd) {
  if (!session.ssk) return;
  try {
    const a = accountBook();
    const k = String(session.name || session.uid || '');
    if (!k) return;
    const old = a[k] || {};
    a[k] = {
      uid: session.uid, ssk: session.ssk, tid: session.tid, at: Date.now(),
      p: pwd ? obf(String(pwd)) : (old.p || '')
    };
    wx.setStorageSync(KEY_ACCOUNTS, a);
  } catch (e) {}
}

/** 切到账号本里的某个账号 */
function switchAccount(name) {
  const list = accountList();
  const one = list.find(function (x) {
    return x.name === name;
  });
  if (!one || !one.ssk) return false;
  saveSession({ name: one.name, uid: one.uid, ssk: one.ssk, tid: one.tid });
  return true;
}

/**
 * 直接切到账号本里的某个账号：有记住的密码就重新登录拿新票据，
 * 没有密码才退回用旧票据（旧票据可能已失效）。
 */
function switchAccountLogin(name) {
  const list = accountList();
  const one = list.find(function (x) { return x.name === name; });
  if (!one) return Promise.reject(new Error('账号本里没有这个账号'));
  // 有票据就先票据切（不用密码、也不怕密码被改过），票据过期再退回密码
  if (one.ssk) {
    saveSession({ name: one.name, uid: one.uid, ssk: one.ssk, tid: one.tid });
    clearKicked();
    return call('20101010', {}, { timeout: 8000 }).then(function () {
      return { ok: true, reused: true };
    }).catch(function () {
      if (!one.pwd) throw new Error('这个账号的登录已过期，要输一次密码');
      return login(one.name, one.pwd, true).then(function (r) {
        saveAuto(one.name, one.pwd);
        return r;
      });
    });
  }
  if (one.pwd) {
    return login(one.name, one.pwd, true).then(function (r) {
      saveAuto(one.name, one.pwd);
      return r;
    });
  }
  return Promise.reject(new Error('这个账号要重新输一次密码'));
}

function saveSession(s) {
  session = Object.assign(session, s || {});
  if (!session.uid) session.uid = '00000000';
  try {
    wx.setStorageSync(KEY_SESSION, session);
  } catch (e) {}
}

function pad(n, w) {
  let s = '' + n;
  while (s.length < w) s = '0' + s;
  return s;
}

function buildHead(code) {
  const d = new Date();
  const uid = session.uid || '00000000';
  const seq = pad(Math.floor(Math.random() * 100000), 5);
  return {
    code: code,
    consumer_ssn: uid + pad(d.getMilliseconds(), 3) + seq + pad(Math.floor(Math.random() * 1000), 3),
    trans_date: '' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2),
    trans_time: pad(d.getHours(), 2) + pad(d.getMinutes(), 2) + pad(d.getSeconds(), 2),
    build_make: 'android',
    distribute: CONFIG.distribute,
    build_model: 'wechat-miniprogram',
    build_release: '1.0.0',
    chnl: CONFIG.chnl,
    ver: '1.0',
    // 原厂每个请求都带上 appcfg/skin，服务器据此判断要不要回推 App 配置（含 payinfo 会员套餐）
    appcfg: '0',
    skin: (CONFIG && CONFIG.skin) || 'default',
    aver: (window.APP_VER || '1.0')
  };
}

/**
 * 把当前登录票据同步给云端巡检用。
 * 云端绝不能自己再登录一次——原厂账号是单点登录，云端一登录就把手机挤下线。
 */
let _sessSyncAt = 0;
let _sessSyncSsk = '';
function syncCloudSess() {
  if (!session.ssk) return;
  if (Date.now() - _sessSyncAt < 30 * 60 * 1000 && _sessSyncSsk === session.ssk) return;
  _sessSyncAt = Date.now();
  _sessSyncSsk = session.ssk;
  try {
    if (!wx.cloud || !wx.cloud.callFunction) return;
    wx.cloud.callFunction({
      name: 'carwatch',
      data: { action: 'syncSess', ssk: session.ssk, uid: session.uid || '', name: session.name || '' }
    }).catch(function () {});
  } catch (e) {}
}

function ok(sysHead) {
  if (!sysHead) return false;
  return sysHead.status === 'S' || sysHead.ret_code === '000000';
}

/**
 * 发一条真实命令，返回 { ok, sysHead, body, raw }
 */
let cloudInited = false;
function cloudReady() {
  try {
    if (!wx.cloud || !wx.cloud.callFunction) return false;
    if (!cloudInited) { wx.cloud.init({ traceUser: true }); cloudInited = true; }
    return true;
  } catch (e) { return false; }
}

/**
 * 所有命令统一出口。
 * 顺序：① 云函数 carapi 转发（真机唯一走得通的路）
 *      ② 失败再退回小程序直连 wx.request（只在开发者工具勾了“不校验域名”时可用）
 */
/** 会员套餐价目：原厂是在任意服务器回包里读 app.updpay / app.pay（CmdTransfer.checkResp），
 *  这里照同样做法：只要回包带了 app.pay，就把它存下来，会员服务页直接显示服务器给的档位和价格。 */
/** 记录最近一次回包的字段结构（排查用，只存键名不存数据） */
/** 在任意层级的回包里找套餐行：认 app.pay / payinfo，也认任何带 line1/line2 的数组、pay_N_value 这种键 */
function extractPayRows(obj) {
  let found = null;
  function isRow(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
    if (x.line1 != null || x.line2 != null) return true;
    return Object.keys(x).some(function (k) { return /^pay_?\d+_(value|msg|name|price)$/i.test(k); });
  }
  function fromPayKeys(o) {
    const idx = {};
    Object.keys(o).forEach(function (k) {
      const m = /^pay_?(\d+)_(value|msg|name|price)$/i.exec(k);
      if (!m) return;
      const i = m[1];
      idx[i] = idx[i] || {};
      const v = o[k];
      if (/value|price/i.test(m[2])) idx[i].line2 = v;
      else idx[i].line1 = v;
    });
    const keys = Object.keys(idx);
    if (!keys.length) return null;
    return keys.sort(function (a, b) { return (+a) - (+b); }).map(function (i) { return idx[i]; });
  }
  function walk(o, depth) {
    if (found || !o || typeof o !== 'object' || depth > 8) return;
    if (Array.isArray(o)) {
      if (o.length && o.some(isRow)) { found = o.filter(isRow); return; }
      o.forEach(function (x) { walk(x, depth + 1); });
      return;
    }
    const pk = fromPayKeys(o);
    if (pk) { found = pk; return; }
    Object.keys(o).forEach(function (k) {
      if (found) return;
      const v = o[k];
      const kn = String(k).toLowerCase().replace(/[_.]/g, '');
      if ((kn === 'pay' || kn === 'payinfo' || kn === 'paylist' || kn === 'pays' || kn === 'plans') &&
          (Array.isArray(v) || (v && Array.isArray(v.rows)))) {
        const arr = Array.isArray(v) ? v : v.rows;
        if (arr && arr.length && arr.some(isRow)) { found = arr.filter(isRow); return; }
      }
      walk(v, depth + 1);
    });
  }
  try { walk(obj, 0); } catch (e) {}
  return found;
}

function cacheRespKeys(data, code) {
  try {
    const rawKeys = Object.keys(data || {}).join(',');
    const bk = Object.keys((data && data.body) || {}).join(',');
    const app = (data && data.app) || (data && data.body && data.body.app) || null;
    const ak = app ? Object.keys(app).join(',') : '';
    const hasPay = !!(app && app.pay);
    wx.setStorageSync('kc_netkeys', (code || '') + ' raw[' + rawKeys + '] body[' + bk + '] app[' + ak + ']' + (hasPay ? ' ★有pay' : ''));
  } catch (e) {}
}

function cachePay(raw) {
  try {
    if (!raw || typeof raw !== 'object') return;
    const rowsDeep = extractPayRows(raw);
    if (!rowsDeep || !rowsDeep.length) return;
    let rows = rowsDeep;
    if (!rows || !rows.length) return;
    const out = rows.map(function (r) {
      r = r || {};
      return { uuid: r.uuid || '', line1: r.line1 || '', line2: r.line2 || '',
        param1: r.param1 || '', comment: r.comment || '' };
    }).filter(function (r) { return r.line1 || r.line2; });
    if (!out.length) return;
    try {
      wx.setStorageSync('kc_payinfo', JSON.stringify(out));
      wx.setStorageSync('kc_payinfo_at', String(Date.now()));
    } catch (eS) {}
  } catch (e) {}
}

/* ===== 原厂 App 通道（android 协议）：JSON 尾部拼 8 位签名，走 /mobiinv/do ===== */
function _hex8(v) {
  let o = '';
  for (let i = 7; i >= 0; i--) o += ((v >>> (i * 4)) & 0xf).toString(16);
  return o;
}
function _sha1Bytes(bytes) {
  const len = bytes.length, words = [];
  for (let i = 0; i < len - 3; i += 4) words.push((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]);
  let extra;
  switch (len % 4) {
    case 0: extra = 0x080000000; break;
    case 1: extra = (bytes[len - 1] << 24) | 0x0800000; break;
    case 2: extra = (bytes[len - 2] << 24) | (bytes[len - 1] << 16) | 0x08000; break;
    default: extra = (bytes[len - 3] << 24) | (bytes[len - 2] << 16) | (bytes[len - 1] << 8) | 0x80;
  }
  words.push(extra);
  while (words.length % 16 !== 14) words.push(0);
  words.push(len >>> 29); words.push((len << 3) & 0x0ffffffff);
  let H0 = 0x67452301, H1 = 0xEFCDAB89, H2 = 0x98BADCFE, H3 = 0x10325476, H4 = 0xC3D2E1F0;
  const W = [];
  for (let bs = 0; bs < words.length; bs += 16) {
    for (let i = 0; i < 16; i++) W[i] = words[bs + i] | 0;
    for (let i = 16; i <= 79; i++) { const t = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = ((t << 1) | (t >>> 31)) | 0; }
    let A = H0 | 0, B = H1 | 0, C = H2 | 0, D = H3 | 0, E = H4 | 0;
    for (let i = 0; i <= 79; i++) {
      let f, k;
      if (i <= 19) { f = (B & C) | (~B & D); k = 0x5A827999; }
      else if (i <= 39) { f = B ^ C ^ D; k = 0x6ED9EBA1; }
      else if (i <= 59) { f = (B & C) | (B & D) | (C & D); k = 0x8F1BBCDC; }
      else { f = B ^ C ^ D; k = 0xCA62C1D6; }
      const tmp = (((A << 5) | (A >>> 27)) + f + E + k + W[i]) | 0;
      E = D; D = C; C = ((B << 30) | (B >>> 2)) | 0; B = A; A = tmp;
    }
    H0 = (H0 + A) | 0; H1 = (H1 + B) | 0; H2 = (H2 + C) | 0; H3 = (H3 + D) | 0; H4 = (H4 + E) | 0;
  }
  return [H0, H1, H2, H3, H4].map(function (v) { return _hex8(v >>> 0); }).join('').toUpperCase();
}
function _utf8Bytes(s) {
  const esc = unescape(encodeURIComponent(s)), out = [];
  for (let i = 0; i < esc.length; i++) out.push(esc.charCodeAt(i));
  return out;
}
/** 原厂 CmdBuilder：json + HMAC_SHA1(key="", json).toUpperCase().substr(0,8) */
function signBody(json) {
  const msg = _utf8Bytes(json);
  const ipad = new Array(64).fill(0x36).concat(msg);
  const ih = _sha1Bytes(ipad), inner = [];
  for (let i = 0; i < 40; i += 2) inner.push(parseInt(ih.substr(i, 2), 16));
  const outer = new Array(64).fill(0x5c).concat(inner);
  return json + _sha1Bytes(outer).slice(0, 8);
}

const APP_GW = 'https://www.zxy268.com/mobiinv/do';

/** 按原厂 android 应用通道发一条命令（带签名、带 appcfg），回包原样返回 */
function appCall(code, body, opts) {
  return new Promise(function (resolve) {
    let done = false;
    const fin = function (v) { if (!done) { done = true; resolve(v); } };
    const d = new Date();
    const pd = function (n, w) { let s = String(n); while (s.length < w) s = '0' + s; return s; };
    const uid = session.uid || '00000000';
    const sh = {
      ver: '1.0', code: code,
      consumer_ssn: (uid + pd(d.getMilliseconds(), 3) + pd(Math.floor(Math.random() * 100000), 5) + pd(Math.floor(Math.random() * 1000), 3)).slice(0, 20),
      trans_date: '' + d.getFullYear() + pd(d.getMonth() + 1, 2) + pd(d.getDate(), 2),
      trans_time: pd(d.getHours(), 2) + pd(d.getMinutes(), 2) + pd(d.getSeconds(), 2),
      chnl: 'android', build_make: 'Xiaomi', build_model: 'M2012K11AC', build_release: '13',
      distribute: (opts && opts.distribute) || CONFIG.distribute || 'whkc',
      aver: (opts && opts.aver) || '1.0.02',
      caver: '0', skin: 'default', csver: '0', lver: '1'
    };
    const ah = {
      lang: 'cn', ssk: (opts && opts.ssk != null) ? opts.ssk : (session.ssk || ''),
      tid: (typeof curTid === 'function' ? (curTid() || '') : ''),
      uid: session.uid || '', timezone: '8', appcfg: '0', skin: 'default'
    };
    const raw = JSON.stringify({ sys_head: sh, app_head: ah, body: body || {} });
    const to = setTimeout(function () { fin({ __err: '超时' }); }, (opts && opts.timeout) || 10000);
    wx.request({
      url: APP_GW, method: 'POST', data: signBody(raw),
      header: { 'content-type': 'application/json' },
      timeout: (opts && opts.timeout) || 10000,
      success: function (res) {
        clearTimeout(to);
        let x = res && res.data;
        if (typeof x === 'string') { try { x = JSON.parse(x); } catch (e) { fin({ __err: '返回非JSON:' + x.slice(0, 60) }); return; } }
        fin(x || { __err: '空回包' });
      },
      fail: function (e) {
        clearTimeout(to);
        fin({ __err: ((e && e.errMsg) || '请求失败') });
      }
    });
  });
}

function _payDetail(tag, d) {
  // tag 里会带上渠道，便于分辨是哪套应用配置回的
  if (!d) return tag + ':无回包';
  if (d.__err) return tag + ':' + d.__err;
  const sh = d.sys_head || {};
  const rows = extractPayRows(d);
  let r0 = '';
  const first = (d.body && d.body.rows && d.body.rows[0]) || null;
  if (first && typeof first === 'object') r0 = ' row0[' + Object.keys(first).join(',') + ']';
  return tag + ' ' + (sh.status || '') + '/' + (sh.ret_code || '') +
    ' body[' + Object.keys(d.body || {}).join(',') + ']' +
    ' notify[' + Object.keys(d.notify || {}).join(',') + ']' +
    ' app[' + Object.keys(d.app || {}).join(',') + ']' + r0 +
    (rows ? (' 有' + rows.length + '行') : ' 无套餐');
}

/** 用原厂 Android 会话登录（100010），小程序会话（10001003）拿不到 App 配置 */
function appLoginAndroid() {
  const a = (typeof getAuto === 'function') ? getAuto() : null;
  const nm = a && (a.name || a.n);
  const pw = a && (a.pwd || a.p);
  if (!nm || !pw) return Promise.resolve({ __err: '本机没存密码，无法取原厂会话' });
  const pwd = (sha1(pw) || '').toUpperCase();
  return appCall('100010', { name: nm, paswd: pwd }, { distribute: 'whkc', aver: '1.0.02', ssk: '' });
}

/** 1.0.1723：小程序票据拿去打 APP 通道会被判 SE0002/channel（定时、设置都因此失败）。
    这里按需用本机账号密码换一张原生会话票据，换到就记下来反复用。 */
let _andTryAt = 0;
function ensureAndroidSsk() {
  if (session.androidSsk) return Promise.resolve(session.androidSsk);
  if (Date.now() - _andTryAt < 60000) return Promise.resolve('');
  _andTryAt = Date.now();
  return appLoginAndroid().then(function (d) {
    const ah = (d && d.app_head) || {}, b = (d && d.body) || {};
    const s = ah.ssk || b.ssk || '';
    if (s) {
      try { saveSession({ androidSsk: String(s) }); } catch (e) {}
      // 原生登录会把小程序这边的会话挤掉，补登回来，免得首页、设备列表掉线
      try {
        const a = getAuto();
        if (a && a.name && a.pwd) loginRaw(a.name, (sha1(a.pwd) || '').toUpperCase()).catch(function () {});
      } catch (e2) {}
    }
    return s;
  }).catch(function () { return ''; });
}

/** 原厂通道取套餐：手机号在同一条通道上登录原生会话，再取 App 配置里的 payinfo */
function probePayInfo() {
  const out = [];
  let androidSsk = '';
  const finish = function () {
    let txt = out.join(' ｜ ');
    if (!txt) txt = 'APP通道无回包（ssk:' + (session.ssk ? '有' : '无') + '）';
    try { wx.setStorageSync('kc_pay880001', txt); } catch (e) {}
    return out;
  };
  const fromNative = function (d0) {
    if (!d0) return Promise.resolve(null);
    const ah = d0.app_head || {}, b = d0.body || {};
    androidSsk = ah.ssk || b.ssk || '';
    const sh = d0.sys_head || {};
    out.push('登录100010 ' + (sh.status || '') + '/' + (sh.ret_code || '') + (androidSsk ? (' 拿到会话') : ' 没会话'));
    if (!androidSsk) return Promise.resolve(null);
    return appCall('880001', {}, { distribute: 'whkc', aver: '1.0.02', ssk: androidSsk }).then(function (d1) {
      try { cachePay(d1); } catch (e) {}
      const r1 = extractPayRows(d1);
      out.push(_payDetail('android会话/880001', d1));
      if (r1) return r1;
      return appCall('20101010', {}, { distribute: 'whkc', aver: '1.0.02', ssk: androidSsk }).then(function (d2) {
        try { cachePay(d2); } catch (e) {}
        out.push(_payDetail('android会话/20101010', d2));
        return extractPayRows(d2) || null;
      });
    });
  };
  return appCall('880001', {}, { distribute: 'whkc', aver: '1.0.02' })
    .then(function (d) { out.push(_payDetail('whkc@1.0.02/880001', d)); return extractPayRows(d); })
    .then(function (r) { return r || appLoginAndroid().then(fromNative); })
    .catch(function (e) { out.push('异常:' + ((e && e.message) || e)); return null; })
    .then(function (rows) {
      // 原生登录可能把小程序会话挤掉，收尾时用小程序通道重新登一次
      if (androidSsk && typeof getAuto === 'function') {
        const a = getAuto();
        if (a && a.p) {
          try { loginRaw(a.n, (sha1(a.p) || '').toUpperCase()).then(function () { return null; }).catch(function () {}); } catch (e) {}
        }
      }
      return rows;
    })
    .then(function (rows) { finish(); return rows; });
}

/* ===== NFC 卡匹配（原厂「NFC卡匹配」页 widget.device.nfc_mng）=====
   100140 列表：body.rows[] = { idx, status, nfc_name, create_date }
          status=1 已写卡（原厂该行显示「删除」），status=0 空卡位（显示「写卡」）
   100143 改卡名：{ tid, idx, nfc_name }（服务器回 status=F 但实际已生效，按 ret_code 判）
   303167 / 303168 是蓝牙帧：3C 9301+idx 写卡、3C 9302+idx 删卡（要车机连着才能发） */
function fetchNfcList(tid) {
  const t = String(tid || session.tid || curTid() || '');
  return appCall('100140', { tid: t }, {
    distribute: CONFIG.distribute || 'whkc', aver: '1.0.02', ssk: session.ssk || ''
  }).then(function (d) {
    const sh = (d && d.sys_head) || {};
    const rows = (d && d.body && Array.isArray(d.body.rows)) ? d.body.rows : [];
    return {
      ok: String(sh.ret_code || '') === '000000',
      msg: sh.ret_msg || sh.ret_code || '',
      tid: t,
      rows: rows.map(function (x) {
        x = x || {};
        return { idx: String(x.idx == null ? '' : x.idx), name: String(x.nfc_name || ''),
          status: String(x.status == null ? '0' : x.status),
          date: String(x.create_date || '') };
      })
    };
  }).catch(function (e) {
    return { ok: false, rows: [], msg: (e && e.message) || String(e) };
  });
}

function saveNfcName(idx, name) {
  return appCall('100143', { tid: String(session.tid || curTid() || ''), idx: String(idx), nfc_name: String(name) }, {
    distribute: CONFIG.distribute || 'whkc', aver: '1.0.02', ssk: session.ssk || ''
  }).then(function (d) {
    const sh = (d && d.sys_head) || {};
    return { ok: String(sh.ret_code || '') === '000000', msg: sh.ret_msg || sh.ret_code || '' };
  }).catch(function (e) { return { ok: false, msg: (e && e.message) || String(e) }; });
}

/** 601822：会员/续费价目（原厂会员页就是这条命令）；不传 module_id 才会下发 app.pay */
function fetchPayList(tid, dtype) {
  const body = { tid: String(tid || '') };
  if (dtype) body.dtype = String(dtype);
  return appCall('601822', body, {
    distribute: CONFIG.distribute || 'whkc', aver: '1.0.02', ssk: session.ssk || ''
  }).then(function (d) {
    const sh = (d && d.sys_head) || {};
    const app = (d && d.app) || {};
    const arr = Array.isArray(app.pay) ? app.pay : [];
    const out = [];
    arr.forEach(function (r) {
      r = r || {};
      if (!r.line1 && !r.line2) return;
      out.push({ uuid: r.uuid || '', line1: String(r.line1 || ''), line2: String(r.line2 || ''),
        param1: String(r.param1 || ''), module_id: String(r.module_id || ''), comment: r.comment || '',
        description: String(r.description || ''), pay_chnl: String(r.pay_chnl || ''),
        credit: String(r.credit || ''), productprice: String(r.productprice || ''),
        marketprice: String(r.marketprice || ''), quanti: String(r.quanti || '') });
    });
    const tips = (app.paytips && (app.paytips.pay_tips || app.paytips.tips)) || '';
    const first = ((d && d.body && d.body.rows && d.body.rows[0]) || null);
    const exp = (first && first.expire_date) || '';
    try {
      wx.setStorageSync('kc_payinfo_at', String(Date.now()));
      wx.setStorageSync('kc_pay_ret', (sh.ret_code || '') + '/' + (sh.ret_msg || '') + ' 行数' + out.length);
      if (out.length) wx.setStorageSync('kc_payinfo', JSON.stringify(out));
      if (tips) wx.setStorageSync('kc_pay_tips', String(tips));
      if (exp) wx.setStorageSync('kc_pay_exp', String(exp));
    } catch (e) {}
    return { ok: String(sh.ret_code || '') === '000000', code: sh.ret_code,
      msg: sh.ret_msg, rows: out, tips: tips, expire: String(exp || '') };
  }).catch(function (e) {
    try { wx.setStorageSync('kc_pay_ret', '异常:' + ((e && e.message) || e)); } catch (e2) {}
    return { ok: false, rows: [], err: (e && e.message) || String(e) };
  });
}

function call(code, body, opts) {
  const payload = {
    sys_head: buildHead(code),
    app_head: { ssk: session.ssk || '', uid: session.uid || '00000000', lang: CONFIG.lang,
      tid: (typeof curTid === 'function' ? (curTid() || '') : ''), ver: '1.0' },
    body: body || {}
  };
  const timeout = (opts && opts.timeout) || CONFIG.timeout;

  return new Promise(function (resolve, reject) {
    let settled = false;
    let cloudErr = null;
    let directTried = false;

    function done(data) {
      if (settled) return;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); }
        catch (e) { settled = true; reject(new Error('返回不是 JSON：' + String(data).slice(0, 80))); return; }
      }
      if (!data || !data.sys_head) {
        settled = true;
        reject(new Error('返回格式异常：' + JSON.stringify(data || {}).slice(0, 80)));
        return;
      }
      settled = true;
      try { cachePay(data); } catch (eP) {}
      try { cacheRespKeys(data, code); } catch (eK) {}
      const sysHead = data.sys_head;
      if (String(sysHead.ret_code || '') === KICK_CODE && session.ssk && code !== '102021') markKicked();
      const r = { ok: ok(sysHead), sysHead, body: data.body || {}, raw: data };
      if (r.ok) lastError = '';
      else lastError = (sysHead.ret_msg || sysHead.ret_code || '失败');
      if (r.ok && code !== '10001003') syncCloudSess();
      resolve(r);
    }

    function direct() {
      if (directTried) { settled = true; reject(new Error(cloudErr || '请求没发出去')); return; }
      directTried = true;
      wx.request({
        url: CONFIG.baseUrl,
        method: 'POST',
        data: payload,
        header: { 'content-type': 'application/json' },
        timeout: timeout,
        success(res) { done(res.data); },
        fail(err) {
          if (settled) return;
          settled = true;
          const m = (err && err.errMsg) || '网络异常';
          reject(new Error(cloudErr ? ('云函数也没通：' + cloudErr + '；直连：' + m) : m));
        }
      });
    }

    function viaCloud() {
      wx.cloud.callFunction({
        name: 'carapi',
        data: { payload: payload, timeout: timeout },
        timeout: timeout + 4000
      }).then(function (res) {
        const r = (res && res.result) || {};
        if (r.ok && r.data) { done(r.data); return; }
        cloudErr = r.err || '云函数没返回数据';
        direct();
      }).catch(function (e) {
        const m = (e && (e.errMsg || e.message)) || '云函数调用失败';
        // 云函数默认 3 秒超时，慢指令（车控/配对）根本等不到车机回包，别把这串噪音甩给用户
        cloudErr = /FUNCTIONS_TIME_LIMIT_EXCEEDED|timed out/i.test(m) ? '云函数执行超 3 秒被掐断' : m;
        direct();
      });
    }

    if (!cloudReady()) { direct(); return; }

    // 慢指令（车控、配对唤醒：实测 30~40 秒才回）先直连，云函数 3 秒必死，先走它纯属浪费
    if (timeout >= 30000) {
      directTried = true;
      wx.request({
        url: CONFIG.baseUrl,
        method: 'POST',
        data: payload,
        header: { 'content-type': 'application/json' },
        timeout: timeout,
        success(res) { done(res.data); },
        fail(err) {
          if (settled) return;
          const m0 = (err && err.errMsg) || '网络异常';
          cloudErr = /domain|合法域名/i.test(m0) ? ('直连域名没放行（' + m0 + '）') : m0;
          viaCloud();
        }
      });
      return;
    }
    viaCloud();
  });
}

/**
 * 登录：命令码 100010，body { name, paswd }
 * 原 App 会把密码做 SHA-1（40 位大写）再发，所以依次试：
 *   1) SHA-1 大写（原 App 的做法）
 *   2) SHA-1 小写
 *   3) 明文
 * 哪个能过就用哪个。
 */
const KEY_DEVMETA = 'kc_devmeta';
function saveDevMeta(dev) {
  if (!dev) return;
  try {
    const macRaw = firstOf(dev, ['ble_mac', 'mac', 'btmac', 'bt_mac', 'btaddr', 'bt_addr', 'bleMac']) || '';
    const mac = String(macRaw || '').toUpperCase().replace(/[^0-9A-F]/g, '');
    wx.setStorageSync(KEY_DEVMETA, {
      tid: dev.tid || '',
      btMac: mac.length === 12 ? mac.replace(/(.{2})(?=.)/g, '$1:') : String(macRaw || ''),
      btkey: String(dev.btkey || '').toUpperCase(),
      btName: dev.bt_name || '',
      btcd: dev.btcd || '',
      dtype: dev.dtype || '',
      aircond: (dev.lloc && dev.lloc.aircond) || '',
      lloc: dev.lloc || {},
      at: Date.now()
    });
  } catch (e) {}
}
function getDevMeta() {
  try { return wx.getStorageSync(KEY_DEVMETA) || null; } catch (e) { return null; }
}

/* 1.0.1771：通讯录/输入法带出来的号码常带空格、横杠、+86、全角数字（如 "138 8559 2314"），
   后台按字面匹配账号，带这些字符就查不到人，报 SC0006 用户名错误。
   统一在提交前只留数字，再去掉国家码 86。 */
function normPhone(v) {
  let s = String(v == null ? '' : v);
  s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); });
  s = s.replace(/[^0-9]/g, '');
  if (s.length === 13 && s.slice(0, 2) === '86') s = s.slice(2);
  if (s.length === 14 && s.slice(0, 3) === '086') s = s.slice(3);
  return s;
}

/* 1.0.1772：查一个手机号在后台开没开账号。
   拿空密码去试探，不改任何东西：后台对已存在的号回 SC0007（密码错），
   对不存在的号回 SC0006（用户名错误），正好能分辨。
   网络不通时按"存在"处理，绝不因为网络抖就拦住用户。 */
function probeUser(u) {
  const nm = normPhone(u);
  if (!nm) return Promise.resolve({ exists: false, code: 'EMPTY', msg: '号码是空的' });
  return call(CONFIG.loginCode, { name: nm, paswd: '' }, { timeout: 10000 })
    .then(function (r) {
      const c = String((r && r.sysHead && r.sysHead.ret_code) || '');
      if (c === '000000' || c === 'SC0007') return { exists: true, code: c, phone: nm };
      if (c === 'SC0006') return { exists: false, code: c, phone: nm, msg: '这个手机号还没开通账号' };
      return { exists: true, code: c || 'UNKNOWN', phone: nm };
    })
    .catch(function () { return { exists: true, code: 'NET', phone: nm }; });
}

function loginRaw(name, pwdToSend) {
  const nm = normPhone(name) || String(name == null ? '' : name).trim();
  return call(CONFIG.loginCode, { name: nm, paswd: pwdToSend });
}

function login(name, paswd, remember) {
  // APK 里只试一次（大写 SHA1 已实测可用），避免网络超时后重复登录把别处挤下线
  const only = (typeof window !== 'undefined' && window.__APK_SINGLE);
  const variants = only
    ? [sha1(paswd).toUpperCase()]
    : [sha1(paswd).toUpperCase(), sha1(paswd).toLowerCase(), paswd];
  let i = 0;
  let lastMsg = '';
  const tryNext = () => {
    if (i >= variants.length) {
      throw new Error(lastMsg || '密码校验没通过');
    }
    const v = variants[i++];
    return loginRaw(name, v).then((r) => {
      if (!r.ok) {
        lastMsg = r.sysHead.ret_msg || r.sysHead.ret_code || '登录失败';
        return tryNext();
      }
      const ah = r.raw.app_head || {};
      const b = r.body || {};
      saveSession({
        uid: ah.uid || b.uid || session.uid,
        ssk: ah.ssk || b.ssk || '',
        tid: b.tid || (b.dev && b.dev[0] && b.dev[0].tid) || '',
        name: name
      });
      rememberAccount(paswd);
      saveDevMeta(b.dev && b.dev[0]);
      if (remember !== false) saveAuto(name, paswd);
      clearKicked();
      return r;
    });
  };
  return new Promise((resolve, reject) => {
    tryNext().then(resolve).catch(reject);
  });
}

/** 短信验证码（重置密码用）：原厂 102021，body { phone } */
function sendSmsCode(phone) {
  return call('102021', { phone: phone });
}

/** 车牌写入。
 *  APK 里两条路完全不同：
 *   20101104 = cmdtcp，走隧道真正写进车机（车机在线才回，回包约 40 秒）→ 平台看到的就是这条
 *   103019   = 纯本地 ActionDeviceInfo：只改 dev.file 里的字段（同把 dev_name 设成车牌），不发服务器
 *  所以要先发 20101104，超时按“车机没在线”处理并排队，等车机上线自动补发。
 */
const PLATE_PENDING = 'kc_plate_pending';

/** 车牌写平台服务器：103012 的 dev_name 就是平台里的“车辆名称/车牌”字段，
 *  实测 { tid, operator:'1', dev_name:'粤A5065Y' } 立即返回，20101010 读回就是新车牌，
 *  换手机、换账号登录同一台车都能读到 —— APP 没有微信云函数，这条路才是真·同步服务器。
 *  20101104 走隧道发给车机，熄火就 45 秒超时，只做后台补发，不挡界面。 */
function savePlate(plate, tid) {
  var t = tid || curTid();
  var up = String(plate || '').trim().toUpperCase();
  if (!t) return Promise.resolve({ ok: false, msg: '还没有车辆 tid' });
  try { bumpPlateLocal(up); } catch (e0) {}
  // 两处都写，和原厂一致：
  // ① 103012 的 dev_name = 原厂「车辆管理」里那个大标题位置（平台内部存成 vel_lpn）
  // ② 备注位 #KC{...LPN:...} = 我们自己的，换设备也能读
  return call('20101107', { tid: t }, { timeout: 8000 }).then(function (r) {
    var rk = (r && r.ok && r.body && r.body.remark) || '';
    var okAny = false, msg = '';
    return call('103012', { tid: t, dev_name: up }, { timeout: 12000 }).then(function (r1) {
      if (r1 && r1.ok) okAny = true; else msg = (r1 && r1.sysHead && (r1.sysHead.ret_msg || r1.sysHead.ret_code)) || '';
      return call('103012', { tid: t, remark: mergeKcRemark(rk, { LPN: up }) }, { timeout: 12000 });
    }).then(function (r2) {
      if (r2 && r2.ok) okAny = true; else if (!msg) msg = (r2 && r2.sysHead && (r2.sysHead.ret_msg || r2.sysHead.ret_code)) || '';
      if (okAny) return { ok: true, code: '103012' };
      return { ok: false, msg: msg || '平台拒绝' };
    });
  }).catch(function (e) { return { ok: false, msg: (e && e.message) || '网络异常' }; });
}



/** 头像上云：图片传到免费图床，备注位只存 7~8 位图片 id（后台备注实测只能存 52 个字符，
 *  超了会被截断，所以 id 比整条网址省空间）。换手机/换账号登录同一台车，从备注位读回来即可。 */
const AV_HOST = 'https://iili.io/';
function avUrlOf(id) { return id ? (AV_HOST + String(id).replace(/[^A-Za-z0-9._-]/g, '') + '.jpg') : ''; }

/** 备注位总长卡在 52 个字符以内：头像键 A 最要紧，超长先挤 MODEL（正式字段 vel_model 还有一份），
 *  再挤 YEAR，最后才挤 WASH，保证头像 id 不会被平台截断。 */
function remarkCap(tag) {
  var m = String(tag || '').match(/^#KC\{([^}]*)\}$/);
  if (!m) return tag;
  var parts = m[1] ? m[1].split(',') : [];
  function build() { return '#KC{' + parts.join(',') + '}'; }
  if (build().length <= 52) return build();
  // 平台把备注位硬截到 52 个字符，截到半个键（如 WASH:0 → WA）就读不回来。
  // 所以自己先裁干净：从尾部整条删键，A（头像 id）永远保最前、绝不删
  var guard = 0;
  while (build().length > 52 && guard++ < 16) {
    var cut = -1;
    for (var i = parts.length - 1; i >= 0; i--) {
      if (parts[i].indexOf('A:') !== 0) { cut = i; break; }
    }
    if (cut < 0) break;
    parts.splice(cut, 1);
  }
  var out = build();
  if (out.length > 52) {                       // 只剩 A 还超长：截到 52 内最后一个逗号，保证是完整键
    var head = out.slice(0, 51);
    var j = head.lastIndexOf(',');
    out = j > 0 ? (head.slice(0, j) + '}') : out;
  }
  return out;
}

/** 把头像 id 写进车辆备注位，写完回读核对 */
function avatarPush(id) {
  var t = curTid();
  if (!t) return Promise.resolve({ ok: false, msg: '还没有车辆 tid' });
  if (!id) return Promise.resolve({ ok: false, msg: '没有图片 id' });
  return call('20101107', { tid: t }, { timeout: 8000 }).then(function (r) {
    var rk = (r && r.ok && r.body && r.body.remark) || '';
    var obj = {};
    var m = String(rk).match(/#KC\{([^}]*)\}/);
    if (m) m[1].split(',').forEach(function (x) {
      var q = x.indexOf(':');
      if (q > 0) obj[x.slice(0, q).trim()] = x.slice(q + 1).trim();
    });
    obj.A = String(id);
    var order = ['A', 'LPN', 'MODEL', 'YEAR', 'WASH'];   // 头像 id 放最前，保证不会被挤掉
    var keys = order.filter(function (k) { return obj[k]; })
      .concat(Object.keys(obj).filter(function (k) { return order.indexOf(k) < 0; }));
    var tag = remarkCap('#KC{' + keys.map(function (k) { return k + ':' + obj[k]; }).join(',') + '}');
    return call('103012', { tid: t, remark: tag }, { timeout: 12000 }).then(function (r2) {
      if (!(r2 && r2.ok)) return { ok: false, msg: '平台拒绝' };
      return call('20101107', { tid: t }, { timeout: 8000 }).then(function (r3) {
        var back = String(((r3 && r3.body && r3.body.remark) || ''));
        var good = back.indexOf('A:' + id) >= 0;
        try { if (good) localStorage.setItem('kc_av_id', String(id)); } catch (eAv) {}
        return { ok: good, msg: good ? '' : '备注位被截断' };
      }).catch(function () { return { ok: true, msg: '' }; });
    });
  }).catch(function (e) { return { ok: false, msg: (e && e.message) || '网络异常' }; });
}

/** 从车辆备注位取头像 id / 图片网址 */
function avatarPull() {
  var t = curTid();
  if (!t) return Promise.resolve({ id: '', url: '' });
  return call('20101107', { tid: t }, { timeout: 8000 }).then(function (r) {
    var rk = (r && r.ok && r.body && r.body.remark) || '';
    var m = String(rk).match(/#KC\{([^}]*)\}/);
    var id = '';
    if (m) m[1].split(',').forEach(function (x) {
      var q = x.indexOf(':');
      if (q > 0 && x.slice(0, q).trim() === 'A') id = x.slice(q + 1).trim();
    });
    try { if (id) localStorage.setItem('kc_av_id', String(id)); } catch (eP) {}
    return { id: id, url: avUrlOf(id) };
  }).catch(function () { return { id: '', url: '' }; });
}

/** 合并 #KC 备注（车牌优先放在最前，平台有长度上限） */
function mergeKcRemark(rk, patch) {
  var obj = {};
  try {
    var m = String(rk || '').match(/#KC\{([^}]*)\}/);
    if (m) m[1].split(',').forEach(function (x) {
      var q = x.indexOf(':');
      if (q > 0) obj[x.slice(0, q).trim()] = x.slice(q + 1).trim();
    });
  } catch (e) {}
  for (var k in patch) { if (patch[k]) obj[k] = patch[k]; }
  if (!obj.WASH && !obj.A) obj.WASH = '0';   // 有头像 id 时不再强行塞 WASH，省字符给 A
  var order = ['LPN', 'MODEL', 'YEAR', 'VIN', 'WASH'];
  var keys = order.filter(function (k) { return obj[k]; }).concat(Object.keys(obj).filter(function (k) { return order.indexOf(k) < 0; }));
  return remarkCap('#KC{' + keys.map(function (k) { return k + ':' + obj[k]; }).join(',') + '}');
}


/** 别的设备/别的手机改过车牌时，平台 dev_name 就是唯一真相：拉列表后就跟着它走。
 *  刚在本机改过的 20 秒内以本机为准，避免“提交后立刻回读又被覆盖”。 */
function pullPlateFromServer(list) {
  try {
    const at = wx.getStorageSync('kc_plate_at') ? Number(wx.getStorageSync('kc_plate_at')) : 0;
    if (at && Date.now() - at < 20000) return;
    const t = curTid();
    const row = (list || []).filter(function (x) { return x && (!t || String(x.tid) === String(t)); })[0];
    const name = String((row && row.dev_name) || '').trim().toUpperCase();
    if (!name || !/^[\u4e00-\u9fa5][A-Z0-9]{5,7}$/.test(name)) return;
    const now = String(wx.getStorageSync('kc_plate') || '').trim().toUpperCase();
    if (now && now === name) return;
    wx.setStorageSync('kc_plate', name);
    const st = getStatus().data || {};
    st.plate = name;
    saveStatus(st);
  } catch (e) {}
}

/** 本地落地：本机缓存 + 状态 + 设备缓存里的 dev_name，改完立刻显示新车牌 */
function bumpPlateLocal(plate) {
  const up = String(plate || '').trim();
  try { wx.setStorageSync('kc_plate', up); wx.setStorageSync('kc_plate_at', Date.now()); } catch (e) {}
  try {
    const st = getStatus().data || {};
    st.plate = up;
    saveStatus(st);
    if (st.raw && typeof st.raw === 'object') st.raw.dev_name = up;
  } catch (e) {}
  try {
    if (devices && devices.length) {
      const t = curTid();
      devices.forEach(function (d) {
        if (!d) return;
        if (!t || String(d.tid) === String(t)) { d.dev_name = up; d.plate = up; }
      });
    }
  } catch (e) {}
  try { wx.removeStorageSync(PLATE_PENDING); } catch (e) {}
}

/** 车机端补发（不等待、不挡界面）：车机在线时把隧道里的车牌一起改掉 */
function syncPlateToCar(plate, tid) {
  const t = tid || curTid();
  if (!t) return Promise.resolve({ ok: false });
  return call('20101104', { operator: '1', tid: t, vel_lpn: String(plate || '').trim() }, { timeout: 45000 })
    .then(function (r) { return r; })
    .catch(function () { return { ok: false }; });
}

/** 车牌排队：车机离线时存起来，等它上线（小程序连上车机/状态刷新到在线）自动补发 */
function queuePlate(plate, tid) {
  try {
    wx.setStorageSync(PLATE_PENDING, { plate: plate || '', tid: tid || curTid(), at: Date.now() });
  } catch (e) {}
}
/** 车机在线时把排队中的车牌补发一次（成功就清队列） */
function retryPlatePending() {
  let q = null;
  try { q = wx.getStorageSync(PLATE_PENDING); } catch (e) {}
  if (!q || !q.plate) return Promise.resolve({ ok: true, skipped: '无排队' });
  if (Date.now() - (q.at || 0) < 1000) return Promise.resolve({ ok: false, skipped: '刚发过' });
  const tid = q.tid || curTid();
  return call('20101104', { operator: '1', tid: tid, vel_lpn: q.plate }, { timeout: 45000 })
    .then(function (r) {
      if (r.ok) { try { wx.removeStorageSync(PLATE_PENDING); } catch (e) {} return { ok: true, code: '20101104' }; }
      return { ok: false, msg: (r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '拒绝' };
    })
    .catch(function (e) { return { ok: false, msg: (e && e.message) || '超时' }; });
}

/** 重置密码：原厂 100013，fields mode "00"，body { mode, phone, vcode, new_pwd, new_pwd2 } */
function resetPwd(phone, vcode, pwd) {
  const bodies = [
    { mode: '00', phone: phone, vcode: vcode, new_pwd: pwd, new_pwd2: pwd },
    { mode: '00', phone: phone, vcode: vcode, paswd: pwd }
  ];
  let i = 0;
  let lastMsg = '';
  const next = () => {
    if (i >= bodies.length) return Promise.reject(new Error(lastMsg || '重置失败'));
    const body = bodies[i++];
    return call('100013', body).then(function (r) {
      if (r.ok) return r;
      lastMsg = (r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '重置失败';
      return next();
    });
  };
  return next();
}

/** 设备列表：命令码 20101010 */
function devList() {
  return call(CONFIG.devListCode, {}).then((r) => {
    if (!r.ok) throw new Error(r.sysHead.ret_msg || '取设备列表失败');
    const list = pickList(r.body);
    devices = list;
    pullPlateFromServer(list);
    try {
      wx.setStorageSync(KEY_DEV, list);
    } catch (e) {}
    return list;
  });
}

function pickList(body) {
  if (!body || typeof body !== 'object') return [];
  let arr = null;
  Object.keys(body).forEach((k) => {
    if (arr) return;
    const v = body[k];
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') arr = v;
  });
  if (!arr) {
    // body 本身就是一台车
    if (body.lloc || body.devname || body.tid) arr = [body];
  }
  return arr || [];
}

/* ---------------- 字段映射（原厂字段名 + 兜底别名） ---------------- */

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function get(obj, path) {
  if (!obj || !path) return null;
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (!cur || typeof cur !== 'object') return null;
    cur = cur[parts[i]];
  }
  return cur === undefined ? null : cur;
}

function firstOf(obj, paths) {
  for (let i = 0; i < paths.length; i++) {
    const v = get(obj, paths[i]);
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return null;
}

/** 深度扫描：按 key 正则找出第一个命中的值 */
function deepFind(obj, re, depth) {
  depth = depth || 0;
  if (!obj || typeof obj !== 'object' || depth > 3) return null;
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = obj[k];
    if (re.test(k) && v !== null && v !== undefined && v !== '' && typeof v !== 'object') return { key: k, val: v };
    if (v && typeof v === 'object') {
      const hit = deepFind(v, re, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** 把 0/1、"0"/"1"、"on"/"off"、true/false 统一成布尔 */
function isOn(v) {
  if (v === true) return true;
  if (v === 1 || v === '1') return true;
  if (typeof v === 'string') {
    const t = v.toLowerCase();
    if (t === 'on' || t === 'open' || t === 'true' || t === 'y') return true;
  }
  return false;
}

/** 车况：优先原厂文本，其次按真实状态位推断 */
function carStatusOf(dev) {
  const txt = firstOf(dev, ['lloc.carstinf', 'carstinf', 'lloc.carst', 'carst', 'lloc.st']);
  if (txt) return String(txt);

  const volt = fixVolt(firstOf(dev, ['lloc.volt', 'volt'])) || 0;
  if (volt > 0 && volt < 11.8) return '电压偏低';

  const trunk = deepFind(dev, /trunk|tailgate|backdoor/i);
  if (trunk && isOn(trunk.val)) return '尾门未关';

  const dor = deepFind(dev, /(^|)dor|door|menjin|men$/i);
  if (dor && isOn(dor.val)) return '车门未关';

  const wnd = deepFind(dev, /(^|)wnd|window|win_st|glass/i);
  if (wnd && isOn(wnd.val)) return '车窗未关';

  if (volt > 0) return '车况正常';
  return '';
}

/** 调试用：列出设备对象里所有状态位 */
function statusFlags(dev) {
  const out = [];
  const walk = (o, prefix, d) => {
    if (!o || typeof o !== 'object' || d > 3) return;
    Object.keys(o).forEach((k) => {
      const v = o[k];
      const p = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object') walk(v, p, d + 1);
      else if (/(st|state|status|lock|dor|door|wnd|window|trunk|volt|temp|mil|mile|speed|brk|maint|eng|gps|addr|sdt|vst|dtype|gsmol)/i.test(k)) out.push(p + '=' + v);
    });
  };
  walk(dev, '', 0);
  return out;
}

/** 电压归一化：原厂可能给 126（0.1V）或 1260（mV） */
function fixVolt(v) {
  if (v === null || v === undefined || v === '') return null;
  let n = Number(v);
  if (isNaN(n)) return null;
  if (n > 300) n = n / 100;      // 1260 -> 12.6
  else if (n > 60) n = n / 10;   // 126  -> 12.6
  return n;
}

/** 时间归一化：原厂给 10 位秒 / 13 位毫秒 / 14 位 YYYYMMDDHHmmss */
function fixTime(v) {
  if (v === null || v === undefined || v === '') return '';
  const s = String(v).trim();
  let d = null;
  if (/^\d{13}$/.test(s)) d = new Date(Number(s));
  else if (/^\d{10}$/.test(s)) d = new Date(Number(s) * 1000);
  else if (/^\d{14}$/.test(s)) {
    d = new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)),
      Number(s.slice(8, 10)), Number(s.slice(10, 12)), Number(s.slice(12, 14)));
  }
  if (!d || isNaN(d.getTime())) return s;
  const p2 = function (n) { return n < 10 ? '0' + n : '' + n; };
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
    p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}

/** 把一台车的原始对象映射成主页用的状态 */
function mapDevice(dev) {
  if (!dev) return null;
  const s = {
    name: firstOf(dev, ['dev_name', 'devname', 'name', 'lname']) || '',
    // 原厂平台里“车辆名称”就是 dev_name（下划线），不是 devname；别再用 devid/sn 兜底，会把设备号当车牌
    plate: firstOf(dev, ['vel_lpn', 'dev_name', 'devname', 'plate', 'carno', 'lname']) || '',
    volt: fixVolt(firstOf(dev, ['lloc.volt', 'lloc.fmvolt', 'volt', 'lloc.voltlow'])),
    inTemp: num(firstOf(dev, ['lloc.temp', 'temp'])),
    mileage: num(firstOf(dev, ['lloc.mileage'])),
    speed: num(firstOf(dev, ['lloc.speed', 'speed'])),
    lastReport: fixTime(firstOf(dev, ['lloc.sdt', 'lloc.rdt', 'sdt', 'updtime', 'lloc.rt'])) || '',
    dtype: firstOf(dev, ['dtype']),
    addr: firstOf(dev, ['lloc.addr', 'addr']) || '',
    carStatus: carStatusOf(dev),
    flags: statusFlags(dev),
    locked: firstOf(dev, ['lloc.lockst', 'lockst']),
    gps: firstOf(dev, ['lloc.gpsol', 'gpsol']),
    gsm: firstOf(dev, ['lloc.gsmol', 'gsmol']),
    dir: num(firstOf(dev, ['lloc.dir', 'dir'])),
    tdt: fixTime(firstOf(dev, ['lloc.tdt', 'lloc.sdt', 'lloc.rdt'])) || '',
    dinfo: firstOf(dev, ['lloc.dinfo', 'dinfo']) || '',
    range: num(firstOf(dev, ['lloc.mil_left', 'lloc.range', 'lloc.remain'])),
    totalMileage: num(firstOf(dev, ['lloc.mileage', 'lloc.mile', 'lloc.totalmile', 'mileage'])),
    keepMileage: num(firstOf(dev, ['lloc.maint_oil_left', 'lloc.mil_keep'])),
    handbrake: firstOf(dev, ['lloc.brk_han', 'lloc.brakest', 'lloc.handst']),
    trunk: firstOf(dev, ['lloc.trunk', 'lloc.trunkst']),
    windowState: firstOf(dev, ['lloc.wndst', 'lloc.windowst']),
    doorLF: firstOf(dev, ['lloc.dor_lf']),
    doorRF: firstOf(dev, ['lloc.dor_rf']),
    doorLB: firstOf(dev, ['lloc.dor_lb']),
    doorRB: firstOf(dev, ['lloc.dor_rb']),
    aircond: firstOf(dev, ['lloc.aircond']) || '',
    syncTime: fixTime(firstOf(dev, ['lloc.sdt', 'lloc.updtime', 'lloc.rdt'])) || '',
    lat: num(firstOf(dev, ['lloc.lat', 'lloc.la', 'lat', 'la'])),
    lng: num(firstOf(dev, ['lloc.lng', 'lloc.lo', 'lng', 'lo']))
  };
  return s;
}


/* ============ 车况：按原厂 ctrl_carinf.xml 的 lloc 字段取值 ============
 * 续航 lloc.mil_left / 总里程 lloc.mileage / 保养 lloc.maint_oil_left
 * 电压 lloc.fmvolt / 锁车 lloc.lockst / 手刹 lloc.brk_han / 尾箱 lloc.trunk
 * 车窗 lloc.wndst / 四门 lloc.dor_lf·dor_rf·dor_lb·dor_rb / 同步 lloc.sdt
 * 注意：这些值多数要等 203180 查询回来后才有，所以两个数据源都要搜。
 */

/* ============ vst 位图解析（原厂 UtilsField.parseVstStatus 同款） ============
 * vst 是 16 位十六进制 = 8 字节，服务器的 lloc 里只给这段位图，
 * 锁车/四门/车窗/尾箱/手刹都是客户端按位算出来的，不解析就只有空。
 *   byte0: 0x08 左前门  0x04 右前门  0x02 左后门  0x01 右后门
 *          0x10 尾箱    0x20 前门    0x40 大灯    0x80 小灯
 *   byte1: 低4位任一 → 车窗有开；0x08 左前 0x04 右前 0x02 左后 0x01 右后 0x10 天窗
 *   byte2: 0x01 手刹    0x02 脚刹    0x04 空调    0x08 ACC
 *          0x10 发动机  0x20 锁车    0x40 维修    0x80 防盗
 */
function decodeVst(vst, isCy) {
  if (!vst || String(vst).length < 16) return null;
  const hex = String(vst).replace(/[^0-9a-fA-F]/g, '');
  if (hex.length < 16) return null;
  const b = [];
  for (let i = 0; i < 8; i++) b.push(parseInt(hex.substr(i * 2, 2), 16));
  const bit = (x, n) => ((x & n) ? '1' : '0');
  const b0 = b[0], b1 = b[1], b2 = b[2];
  if (isCy) {
    // CY 车型：门位序不同，锁车位取反
    return {
      dorRB: bit(b0, 8),
      dorLB: bit(b0, 2),
      dorRF: bit(b0, 4),
      dorLF: bit(b0, 1),
      dorst: (b0 & 0x0f) > 0 ? '1' : '0',
      trunk: bit(b0, 0x10),
      wndst: (b1 & 0x08) > 0 ? '1' : '0',
      wndRB: '0',
      wndLB: '0',
      wndRF: '0',
      wndLF: '0',
      wndTop: bit(b1, 0x10),
      brkHan: bit(b2, 1),
      brkFot: bit(b2, 2),
      vclAir: bit(b2, 4),
      acc: bit(b2, 8),
      eng: bit(b2, 0x10),
      locked: (b2 & 0x20) > 0 ? '0' : '1',
      vclRep: bit(b2, 0x40)
    };
  }
  return {
    // 位序照原厂 comm_ext.js 的 getVStatus（这台 YZ102 实测）：
    //   左前和右后的位是反的 —— 原厂页面里 dor_lf 取的就是 dor_rb 那一位。
    //   实车验证：手动开左前门，车机报的是 0x08，以前按“0x01=左前”解就显示成右后门。
    //   vst 第 1 字节：0x08 左前门 0x02 左后门 0x04 右前门 0x01 右后门
    //                 0x10 尾门 0x20 前门 0x40 大灯 0x80 小灯
    //   vst 第 2 字节：0x08 左前窗 0x02 左后窗 0x04 右前窗 0x01 右后窗 0x10 天窗
    dorLF: bit(b0, 8),
    dorRF: bit(b0, 4),
    dorLB: bit(b0, 2),
    dorRB: bit(b0, 1),
    dorst: (b0 & 0x0f) > 0 ? '1' : '0',
    trunk: bit(b0, 0x10),
    ligBig: bit(b0, 0x40),
    ligSml: bit(b0, 0x80),
    wndst: (b1 & 0x0f) > 0 ? '1' : '0',
    wndLF: bit(b1, 8),
    wndRF: bit(b1, 4),
    wndLB: bit(b1, 2),
    wndRB: bit(b1, 1),
    wndTop: bit(b1, 0x10),
    brkHan: bit(b2, 1),
    brkFot: bit(b2, 2),
    vclAir: bit(b2, 4),
    acc: bit(b2, 8),
    eng: bit(b2, 0x10),
    locked: bit(b2, 0x20),
    vclRep: bit(b2, 0x40)
  };
}

const CAR_KEYS = {
  range: ['mil_left', 'rest_mile', 'remain_mile', 'left_mile', 'endurance', 'xhlc', 'syxl', 'range'],
  mileage: ['mileage'],
  keep: ['maint_oil_left'],
  volt: ['fmvolt', 'volt'],
  locked: ['lockst'],
  brake: ['brk_fot', 'brk_han'],
  trunk: ['trunk'],
  window: ['wndst'],
  // 原厂 ctrl_wnd.xml 逐窗绑的就是这几个字段，服务器给了就用真值，不再靠总位猜
  wndLF: ['wnd_lf', 'wndlf'],
  wndRF: ['wnd_rf', 'wndrf'],
  wndLB: ['wnd_lb', 'wndlb'],
  wndRB: ['wnd_rb', 'wndrb'],
  wndTop: ['wnd_top', 'wndtop'],
  doorLF: ['dor_lf'],
  doorRF: ['dor_rf'],
  doorLB: ['dor_lb'],
  doorRB: ['dor_rb'],
  sync: ['sdt'],
  eng: ['eng']
};

/** vst 变化记录：每次车况回来跟上一帧比，变了就把「哪一字节哪一位变了」记下来。
 *  用户做一次动作（拉手刹/开车门）再看这个记录，就知道那一位到底在哪，不用猜。 */
function noteVst(v) {
  try {
    if (!v || String(v).length < 16) return;
    v = String(v).toUpperCase();
    const last = state.vstLast || '';
    state.vstLast = v;
    if (last === v) return;
    const arr = JSON.parse(localStorage.getItem('kc_vst_log') || '[]');
    const diff = [];
    if (last.length === 16) {
      for (let i = 0; i < 8; i++) {
        const a = parseInt(last.substr(i * 2, 2), 16), b = parseInt(v.substr(i * 2, 2), 16);
        const x = a ^ b;
        for (let k = 0; k < 8; k++) if ((x >> k) & 1) diff.push(i + ':' + k + '>' + ((b >> k) & 1));
      }
    }
    arr.push({ t: Date.now(), v: v, d: diff });
    while (arr.length > 40) arr.shift();
    localStorage.setItem('kc_vst_log', JSON.stringify(arr));
  } catch (e) {}
}

function vstLog() {
  try { return JSON.parse(localStorage.getItem('kc_vst_log') || '[]'); } catch (e) { return []; }
}

function liveCar() {
  const st = getStatus().data || {};
  const srcs = [st.state, st.extra, st.raw].filter(function (x) { return x && typeof x === 'object'; });
  const out = {};
  Object.keys(CAR_KEYS).forEach(function (k) {
    const keys = CAR_KEYS[k];
    let v;
    for (let i = 0; i < keys.length && v === undefined; i++) {
      for (let j = 0; j < srcs.length && v === undefined; j++) {
        v = findKeyDeep(srcs[j], keys[i], 0);
      }
      if (v === '' || v === null) v = undefined;
    }
    out[k] = v;
  });
  // 服务器只给 vst 位图时，按原厂算法把它解成具体状态
  if (out.locked === undefined || out.trunk === undefined || out.window === undefined || out.doorLF === undefined) {
    const vst = findKeyDeep(srcs[0], 'vst', 0) || (srcs[1] ? findKeyDeep(srcs[1], 'vst', 0) : undefined);
    const dtype = (srcs[1] ? findKeyDeep(srcs[1], 'dtype', 0) : undefined) || findKeyDeep(srcs[0], 'dtype', 0);
    const isCy = !!(dtype && (String(dtype).slice(0, 2) === 'CY' || String(dtype).slice(2, 4) === 'CY'));
    const d = decodeVst(vst, isCy);
    out.dtype = dtype;
    if (d) {
      if (out.locked === undefined) out.locked = d.locked;
      if (out.trunk === undefined) out.trunk = d.trunk;
      if (out.window === undefined) out.window = d.wndst;
      if (out.doorLF === undefined) out.doorLF = d.dorLF;
      if (out.doorRF === undefined) out.doorRF = d.dorRF;
      if (out.doorLB === undefined) out.doorLB = d.dorLB;
      if (out.doorRB === undefined) out.doorRB = d.dorRB;
      if (out.brake === undefined) out.brake = d.brkHan;
      if (out.eng === undefined) out.eng = d.eng;
      out.vst = vst;
      out.vstDecoded = d;
      try { noteVst(vst); } catch (eV) {}
      out.isCy = isCy;
    }
  }
  return out;
}

/** 登录后拉真实车况：先取设备列表，再映射第一台（或指定 tid） */
function fetchStatus(preferTid) {
  return devList().then((list) => {
    if (!list.length) throw new Error('账号下没有设备');
    let dev = list[0];
    if (preferTid) {
      const hit = list.filter((d) => firstOf(d, ['tid', 'devid', 'sn']) === preferTid)[0];
      if (hit) dev = hit;
    }
    const s = mapDevice(dev) || {};
    s.tid = firstOf(dev, ['tid', 'term_id', 'devid', 'dev_id', 'sn']) || '';
    s.raw = dev;
    const prevS = (getStatus().data) || {};
    if (!s.range && prevS.range) s.range = prevS.range;
    if (prevS.rangeProbe) s.rangeProbe = prevS.rangeProbe;
    /* 1.0.1777：这里每次都用新对象覆盖状态，把 203100 取回来的续航真值（rangeVal/rangeAt）
       一起冲掉了 —— 界面只好退回去读旧的 s.range，于是就变成“只有退出重进才更新”。
       现在把车机真值、车况、extra 一并带过来。 */
    if (prevS.rangeVal) { s.rangeVal = prevS.rangeVal; s.rangeAt = prevS.rangeAt; }
    if (prevS.extra) s.extra = prevS.extra;
    if (prevS.extraLog) s.extraLog = prevS.extraLog;
    if (prevS.airAt) s.airAt = prevS.airAt;
    if (prevS.state) s.state = prevS.state;
    if (prevS.keepMileage && !s.keepMileage) s.keepMileage = prevS.keepMileage;
    const meta = getDevMeta();
    if (meta && meta.aircond && (!(dev.lloc && dev.lloc.aircond))) {
      s.aircond = s.aircond || meta.aircond;
      s.raw = Object.assign({}, dev, { lloc: Object.assign({}, dev.lloc || {}, { aircond: meta.aircond }) });
    }
    saveStatus(s);
    return s;
  });
}

/**
 * 控车：走网络下发指令
 * 已确认的指令码（来自原 App 的按钮配置）：
 *   303110 上锁   303115 开锁   303130 开尾箱   303131 关尾箱
 *   303132 关窗   303133 开窗   303101 鸣笛寻车  303120 启动  303125 熄火
 * body 需要 tid（设备号）+ operator
 */
// 以原生 BleBridge 的码表为准（照原厂 BleYZ01.getCmd 反编译，逐条核过 3A 位图）：
//   303110 上锁 00010000 / 303115 开锁 01000000
//   303130 尾门开 08000000 / 303131 尾门关 00080000
//   303133 开窗 04000000 / 303132 关窗 00040000
//   303101 寻车 00000100 / 303120 启动 / 303125 熄火 00020000
// 这张表以前整表错位一格，网络通道点“开窗”发的是 303130（尾门开），点“开锁”发的是 303110（上锁）。
const CMD = {
  unlock: '303115',
  lock: '303110',
  trunk: '303130',
  trunkOpen: '303130',
  trunkClose: '303131',
  windowOpen: '303133',
  windowClose: '303132',
  horn: '303101',
  find: '303101',
  engineOn: '303120',
  engineOff: '303125',
  lightOn: '303147',
  lightOff: '303148'
};

/** 原厂每个控车指令的 body 不同，这里按 actions.xml 还原：
 *  开锁 303115 → operator:1, mode:0
 *  上锁 303110 → operator:1, mode:1
 *  其余（尾箱/车窗/启动/寻车）→ 只带 tid（+ 传入的额外字段）
 */
const CMD_MODE = { unlock: '0', lock: '1' };

function control(key, extra) {
  const code = CMD[key] || key;
  const st = getStatus().data || {};
  const tid = session.tid || st.tid || st.term_id || '';
  const body = { operator: '1' };
  if (CMD_MODE[key]) body.mode = CMD_MODE[key];
  if (tid) body.tid = tid;
  Object.assign(body, extra || {});
  // 原厂 BLESend 的路由：蓝牙连着且 33 握手过了，303xxx 先走本地蓝牙；发不出去再退回服务器
  const B = (typeof window !== 'undefined') ? window.ble : null;
  if (B && B.canBle && B.canBle(code) && B.bleValid && B.bleValid()) {
    return B.exec303(code, body).then(function (r) {
      return { ok: true, via: 'ble', body: r || {}, sysHead: { status: 'S', ret_code: '000000', ret_msg: '蓝牙直连' } };
    }).catch(function () {
      return call(code, body, { timeout: 45000 });
    });
  }
  // 服务器把指令转给车机要排队，实测回包常在 30~40 秒，15 秒会误判“失败”
  return call(code, body, { timeout: 45000 });
}

function saveStatus(s) {
  try {
    wx.setStorageSync(KEY_STATUS, s);
    wx.setStorageSync(KEY_STATUS_AT, Date.now());
  } catch (e) {}
}

function getStatus() {
  let s = null;
  let at = 0;
  try {
    s = wx.getStorageSync(KEY_STATUS) || null;
    at = wx.getStorageSync(KEY_STATUS_AT) || 0;
  } catch (e) {}
  return { data: s, at: at };
}


/* ================= 原厂接口：车辆设置 / 车牌 / 授权 =================
 * 全部按原 App 的配置还原（assets/whkc/xml/dev_config.xml、lang/actions.xml）：
 *   每个开关 = 一条独立指令码，body 里带 字段名 = "1"/"0"
 *   开关的当前状态由原厂下发在 struct.role.devrole.<字段> 里
 */

const SETTING_FIELDS = {
  // 权威依据：原厂 assets/ghkc/xml/dev_config.xml（本 App 的“车辆设置”页就是这一页）
  //   每项 format struct = data.struct.role.devrole.3031xx → 位在 **drole** 里，idx 0060~0067 连续
  //   defs.xml 把这些位叫 AUX0~AUX7（厂端通用名），格航这个 App 给它们起了下面这些功能名，
  //   车机固件按位执行 → 所以这些功能是真有用的，一个都不能删。
  //   GPS 那项不是位，走 actions.device.303551_set + devcfg mod_0D（urole 000D）。
  fold:      { field: '303150', code: '303150', idx: 0x060, src: 'drole' }, // 锁车后视镜自动折叠
  upwindow:  { field: '303151', code: '303151', idx: 0x061, src: 'drole' }, // 锁门自动升窗
  autolock:  { field: '303152', code: '303152', idx: 0x062, src: 'drole' }, // 行车自动落锁
  pUnlock:   { field: '303153', code: '303153', idx: 0x063, src: 'drole' }, // P档解锁
  mirror:    { field: '303154', code: '303154', idx: 0x064, src: 'drole' }, // 倒车后视镜自动下翻
  gps:       { field: 'mod_0D', code: '303551', idx: 0x00D, src: 'urole' }, // GPS 开关
  // 【原厂 dev_config.xml 再核对 2026-12-12】按 abslabel/absswitch 的先后顺序逐条读出来：
  //   303155 = 锁车喇叭提示音、303156 = 倒车双闪提示设置、303157 = 开门双闪提示设置。
  //   之前整体错了一格（把 155 当倒车双闪、157 当喇叭），所以用户看到“倒车双闪”和“锁车喇叭”数据相反。
  horn:      { field: '303155', code: '303155', idx: 0x065, src: 'drole' }, // 锁车喇叭提示音
  // 【2026-12-15 用户实测纠正】打开“开门双闪”，挂倒档却闪 —— 说明这两项的码正好装反了：
  //   303157 才是倒车双闪、303156 才是开门双闪，位也跟着对调。
  revHazard: { field: '303157', code: '303157', idx: 0x067, src: 'drole' }, // 倒车双闪提示设置
  doorHazard:{ field: '303156', code: '303156', idx: 0x066, src: 'drole' }  // 开门双闪提示设置
};

/** 从车机上报的 urole/drole 位图里取某一位（真实值，车机在线时有效） */
function roleBitOn(cfg) {
  if (!cfg) return null;
  const raw = devRaw() || {};
  const order = (cfg.src === 'urole') ? ['urole', 'drole'] : ['drole', 'urole'];
  let b = '';
  for (let i = 0; i < order.length; i++) {
    if (typeof raw[order[i]] === 'string' && raw[order[i]]) { b = raw[order[i]]; break; }
  }
  if (!b) return null;
  // 注意：roleField 是按 4 位一组拼 hex 的，取 1 位它返回空串，所以这里直接按位取
  let u8;
  try { u8 = new Uint8Array(wx.base64ToArrayBuffer(b)); } catch (e) { return null; }
  if (!u8 || !u8.length) return null;
  const byte = u8[cfg.idx >> 3];
  if (byte === undefined) return null;
  return (((byte >> (7 - (cfg.idx & 7))) & 1) === 1);
}

function readSetting(key) {
  const cfg = SETTING_FIELDS[key];
  if (!cfg) return null;
  const bit = roleBitOn(cfg);
  if (bit !== null) return bit;                 // ① 真值：车机位图
  const role = devRole();
  const v = role[cfg.code];
  if (v !== undefined && v !== null && v !== '') return isOn(v);
  const srcs = stateSources();
  for (let i = 0; i < srcs.length; i++) {
    const hit = findKeyDeep(srcs[i], cfg.code, 0);
    if (hit !== undefined) return isOn(hit);
  }
  return null;
}

function readSettings() {
  const out = {};
  Object.keys(SETTING_FIELDS).forEach(function (k) { out[k] = readSetting(k); });
  return out;
}

/** 下发开关：原厂 _set 就是这个 code + operator:"1"（cmdtcp 走车机） */
function setSetting(key, on) {
  const cfg = SETTING_FIELDS[key];
  if (!cfg) return Promise.reject(new Error('未知设置项：' + key));
  const tid = curTid();
  const body = { operator: '1' };
  if (tid) body.tid = tid;
  body[cfg.field] = on ? '1' : '0';   // 保留语义字段，平台/车机认哪个算哪个
  /* 1.0.1723：先走日常通道（不折腾登录态），失败再走 APP 通道兜底。
     1722 反过来先走 APP 通道，等于每点一下开关都要换一次原生票据、把会话挤掉，
     反而更不稳。 */
  return call(cfg.code, body, { timeout: 8000 }).then(function (r) {
    if (r && r.ok) return r;
    return acall(cfg.code, body);
  }).catch(function () {
    return acall(cfg.code, body);
  });
}

function curTid() {
  const st = getStatus().data || {};
  return session.tid || st.tid || st.term_id || '';
}

/** 洗护（修理厂）模式：状态位在 dev.urole index 0x052；进 303143，出 303144 */
/** 备注位里的 #KC{} 键值（服务器保存，APP 与小程序共用，换机也能读回来） */
function kcNoteTags() {
  var out = {};
  var srcs = [];
  try { srcs = stateSources() || []; } catch (e) { srcs = []; }
  try { srcs = srcs.concat([devRaw()]); } catch (e2) {}
  for (var i = 0; i < srcs.length; i++) {
    var hit = findKeyDeep(srcs[i], 'remark', 0);
    if (typeof hit === 'string' && hit.indexOf('#KC{') >= 0) {
      var m = hit.match(/#KC\{([^}]*)\}/);
      if (m) {
        m[1].split(',').forEach(function (x) {
          var q = x.split(':');
          if (q.length >= 2) out[q[0].trim().toUpperCase()] = q.slice(1).join(':').trim();
        });
        return out;
      }
    }
  }
  return out;
}

/** 诊断：把服务器给的设备对象里“状态类”字段列出来（找 dinfo 到底叫什么、有没有值） */
function diagDevKeys() {
  var out = [];
  var d = devRaw() || {};
  (function walk(o, p, dep) {
    if (!o || typeof o !== 'object' || dep > 3 || out.length > 60) return;
    Object.keys(o).forEach(function (k) {
      var v = o[k], path = p ? p + '.' + k : k;
      if (v && typeof v === 'object') walk(v, path, dep + 1);
      else if (String(v || '').length) out.push(path + '=' + String(v).slice(0, 22));
    });
  })(d, '', 0);
  return out;
}

function dinfoRaw() {
  try {
    var r = devRaw() || {};
    var v = findKeyDeep(r, 'dinfo', 0);
    if (v === undefined || v === null || v === '') v = '';
    return String(v);
  } catch (e) { return ''; }
}

/** 按原厂 defs.xml 的口径读 dinfo：pos=第几字节(0起)，off=第几位(0起) */
function dinfoBit(pos, off) {
  var s = dinfoRaw().replace(/[^0-9a-fA-F]/g, '');
  if (!s) return null;
  var per = s.length >= 48 ? 2 : 1;          // 正常是 hex（2 字符 1 字节）
  var idx = pos * per;
  if (s.length < idx + per) return null;
  var byte = parseInt(s.substr(idx, per).padEnd(2, '0'), 16);
  if (isNaN(byte)) return null;
  return ((byte >> off) & 1) === 1;
}

function washState() {
  // 权威②：原厂 defs.xml 写得很清楚——修理厂模式 = dinfo 第31字节第4位（原厂首页洗车按钮就按这位亮）
  try {
    var db = dinfoBit(31, 4);
    if (db !== null) return db;
  } catch (eD) {}
  // 权威③：drole/urole 第 0x052 位（部分固件只写这里）
  try {
    const du = roleBitOn({ src: 'drole', idx: 0x052 });
    const ur = roleBitOn({ src: 'urole', idx: 0x052 });
    if (du === true || ur === true) return true;
    if (du === false && ur === false) return false;
  } catch (e) {}
  // 参考：lloc.vcl_rep（老固件才有，本车经常不回）
  try {
    const srcs = stateSources();
    for (let i = 0; i < srcs.length; i++) {
      const hit = findKeyDeep(srcs[i], 'vcl_rep', 0);
      if (hit !== undefined && hit !== null && hit !== '') return isOn(hit);
    }
  } catch (eV) {}
  // 兜底③：我们自己存在服务器备注位的 WASH 标记（跨端同步用，可能滞后）
  try {
    var tag = kcNoteTags();
    if (tag.WASH !== undefined && tag.WASH !== '') return tag.WASH === '1';
  } catch (eW) {}
  return null;
}

function washSet(on, opts) {
  const tid = curTid();
  const body = { operator: '1' };
  if (tid) body.tid = tid;
  // 洗车按钮不能让人干等：超时压到 8 秒，没回就当没送到，后面还有保底动作
  return call(on ? '303143' : '303144', body, { timeout: (opts && opts.timeout) || 8000 });
}

/** 扩展设备（模块）列表：绑定后平台会写在 dev.module 里 */
function moduleMap() {
  const raw = devRaw();
  const m = findKeyDeep(raw, 'module', 0);
  return (m && typeof m === 'object') ? m : {};
}

/** 激活扩展模块：100111（模块ID mid，备注可选） */
function addModule(mid, remark) {
  const tid = curTid();
  const body = { operator: '1', mid: String(mid || '').trim() };
  if (tid) body.tid = tid;
  if (remark) body.remark = String(remark).trim();
  return call('100111', body);
}

function devRaw() {
  const st = getStatus().data || {};
  if (st.raw && typeof st.raw === 'object') return st.raw;
  return (devices && devices[0]) || {};
}

/** 取原厂 role.devrole 节点（开关状态都在这里） */
function devRole() {
  const raw = devRaw();
  let found = null;
  (function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 4 || found) return;
    if (o.devrole && typeof o.devrole === 'object') {
      found = o.devrole;
      return;
    }
    Object.keys(o).forEach(function (k) { walk(o[k], d + 1); });
  })(raw, 0);
  return found || {};
}

/** 在任意对象里按 key 精确找值（不限 devrole 这个名字） */
function findKeyDeep(obj, key, depth) {
  depth = depth || 0;
  if (!obj || typeof obj !== 'object' || depth > 8) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, key)) {
    const v = obj[key];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    if (v && typeof v === 'object') {
      const hit = findKeyDeep(v, key, depth + 1);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

/** 所有可能带回开关状态的服务器数据：设备列表 / 203180 / 设备信息 */
function stateSources() {
  const st = getStatus().data || {};
  return [st.raw, st.state, st.devinfo].filter(function (x) { return x && typeof x === 'object'; });
}

/** 车辆状态：原厂 203180“查询当前车辆状态_app显示”，body { tid } */

/** 逐条查询车辆明细（原厂：20101107 车辆信息 / 20101109 保养 / 203101 状态）
 *  这些接口的返回会回填续航(lloc.mil_left)等设备列表里没有的字段 */
function fetchExtras(only) {
  const tid = curTid();
  if (!tid) return Promise.resolve(null);
  const codes = only || ['203100', '20101107'];
  const st = getStatus().data || {};
  let extra = st.extra || {};
  const log = [];
  return codes.reduce(function (chain, code) {
    return chain.then(function () {
      return call(code, { tid: tid }).then(function (r) {
        let hit = '';
        if (r && r.body && typeof r.body === 'object') {
          extra = Object.assign({}, extra, r.body);
          st.extra = extra;
          if (code === '203100') { st.airAt = Date.now();
            // 1.0.1765：记下续航(car mil_left)的取样时间，界面据此判断数据是否新鲜
            var _ml = (r.body && r.body.mil_left) !== undefined ? r.body.mil_left : null;
            if (_ml !== null && Number(_ml) > 0) { st.rangeVal = Math.round(Number(_ml)); st.rangeAt = Date.now(); }
          }
          saveStatus(st);
          try {
            const t = JSON.stringify(r.body);
            const m = t.match(/"(mil_left|range|maint_oil_left)"\s*:\s*"?([^",}]*)/i);
            if (m) hit = m[1] + '=' + m[2];
          } catch (e) {}
        }
        let snip = '';
        try {
          snip = r && r.body ? JSON.stringify(r.body).slice(0, 140) : '';
        } catch (e) {}
        log.push(code + ' → ' + ((r && r.sysHead && r.sysHead.ret_code) || '?') +
          (r && r.sysHead && r.sysHead.ret_msg ? ' ' + r.sysHead.ret_msg : '') +
          (hit ? ' ✔ ' + hit : '') + (snip ? ' ｜ ' + snip : ''));
        st.extraLog = log.slice(0);
        saveStatus(st);
        return null;
      }).catch(function (e) {
        log.push(code + ' → ' + ((e && e.message) || '异常'));
        st.extraLog = log.slice(0);
        saveStatus(st);
        return null;
      });
    });
  }, Promise.resolve(null));
}

function sleep(ms) {
  return new Promise(function (res) { setTimeout(res, ms); });
}

/** 把设备列表里的第一台（或指定 tid）重新映射进本地状态，保留 state */
function refreshDevRaw(tid) {
  return devList().then(function (list) {
    if (!list || !list.length) return null;
    let dev = list[0];
    if (tid) {
      const hit = list.filter(function (d) { return firstOf(d, ['tid', 'devid', 'sn']) === tid; })[0];
      if (hit) dev = hit;
    }
    const s = mapDevice(dev) || {};
    s.tid = firstOf(dev, ['tid', 'term_id', 'devid', 'dev_id', 'sn']) || tid || '';
    s.raw = dev;
    const prev = getStatus().data || {};
    if (prev.state) s.state = prev.state;
    if (!s.range && prev.range) s.range = prev.range;
    if (prev.rangeProbe) s.rangeProbe = prev.rangeProbe;
    /* 1.0.1778：这里同样用新对象整份覆盖状态。getCarState() 的最后一步就是调它，
       而 203100 的续航真值（rangeVal/rangeAt）刚好在前一步刚写进去 —— 结果被这一下冲掉，
       界面永远读不到新续航，只能读旧缓存，所以“退出重进也不行”。
       现在把车机真值与 extra 一并带过来。 */
    if (prev.rangeVal) { s.rangeVal = prev.rangeVal; s.rangeAt = prev.rangeAt; }
    if (prev.extra) s.extra = prev.extra;
    if (prev.extraLog) s.extraLog = prev.extraLog;
    if (prev.airAt) s.airAt = prev.airAt;
    if (prev.keepMileage && !s.keepMileage) s.keepMileage = prev.keepMileage;
    saveStatus(s);
    return s;
  }).catch(function (e) {
    lastAirResp = 'ERR:' + ((e && e.message) || 'timeout');
    return null;
  });
}

/**
 * 车辆状态：原厂 203180 是 cmdtcp —— 走 TCP 通知车机上报，
 * 返回体本身不带车况，必须紧接着重新拉设备列表，lloc.* 才更新。
 * 所以这里：发指令 → 等一会儿 → 重拉列表（必要时再补一次）。
 */
function getCarState() {
  const tid = curTid();
  if (!tid) return Promise.resolve(null);
  return call('203180', { tid: tid }).then(function (r) {
    const s = getStatus().data || {};
    s.state = (r && r.body) || {};
    saveStatus(s);
    return sleep(1000)
      .then(function () { return refreshDevRaw(tid); })
      .then(function () {
        const lc = liveCar();
        const need = ['range', 'locked', 'window', 'doorLF', 'doorRF', 'doorLB', 'doorRB'];
        const still = need.filter(function (k) { return lc[k] === undefined; });
        /* 1.0.1765：以前只要本地存过一次续航(lc.range 有值)，这里就认为“数据齐了”直接返回，
           203100 从此再也不请求 —— 续航就永久停在第一次拿到的那个数上，跟仪表越差越远。
           现在续航单独判新鲜度：超过 60 秒没重新取过，就照样去查一次车况。 */
        const _rAt = Number(s.rangeAt || 0) || 0;
        const rangeStale = !_rAt || (Date.now() - _rAt) > 60 * 1000;
        if (!still.length && !rangeStale) return null;
        return sleep(1500).then(function () { return refreshDevRaw(tid); });
      })
      .then(function () { return fetchExtras(); })
      .then(function () { return refreshDevRaw(tid); })
      .then(function () { return (r && r.body) || null; });
  }).catch(function (e) {
    const st2 = getStatus().data || {};
    st2.lastErr = (e && e.message) || 'getCarState 异常';
    saveStatus(st2);
    return null;
  });
}

/** 续航探针：把可能带回 mil_left 的命令挨个问一遍，命中就写进状态 */
function probeRange() {
  const tid = curTid();
  if (!tid) return Promise.resolve(null);
  const codes = ['20103105', '203180', '20101107', '203100', '20101109', '20101010'];
  let found = null;
  const st0 = getStatus().data || {};
  st0.probeLog = st0.probeLog || [];
  return codes.reduce(function (chain, code) {
    return chain.then(function () {
      if (found) return null;
      return call(code, { tid: tid }, { timeout: 20000 }).then(function (r) {
        let txt = '';
        try { txt = JSON.stringify(r || {}); } catch (e) { txt = ''; }
        const m = txt.match(/"(mil_left|rest_mile|remain_mile|left_mile|range|endurance|xhlc)"\s*:\s*"?([0-9.]+)/i);
        const hit = m && Number(m[2]) > 0 ? { code: code, key: m[1], value: Math.round(Number(m[2])) } : null;
        st0.probeLog.push('probe ' + code + (hit ? ' ✔ ' + hit.key + '=' + hit.value : ' —'));
        if (hit) {
          found = hit;
          const s = getStatus().data || {};
          s.range = hit.value;
          s.rangeProbe = hit;
          saveStatus(s);
          try { wx.setStorageSync('kc_last_range', String(hit.value)); } catch (e) {}
          try { localStorage.setItem('kc_last_range', String(hit.value)); } catch (e) {}
        }
        saveStatus(st0);
        return null;
      }).catch(function (e) {
        st0.probeLog.push('probe ' + code + ' ✗ ' + ((e && e.message) || '异常'));
        saveStatus(st0);
        return null;
      });
    });
  }, Promise.resolve(null)).then(function () { return found; });
}

/** 设备名（车型名）写服务器：原厂 ActionDeviceInfo，字段 dev_name；三个命令码依次试 */
function setDevName(name, tid) {
  const t = tid || curTid();
  if (!t) return Promise.resolve({ ok: false, msg: '还没有车辆 tid' });
  const bodies = [
    { code: '103012', body: { operator: '1', tid: t, dev_name: name } },
    { code: '103019', body: { operator: '1', tid: t, dev_name: name } },
    { code: '20101104', body: { operator: '1', tid: t, dev_name: name }, timeout: 45000 }
  ];
  let i = 0; const msgs = [];
  const next = function () {
    if (i >= bodies.length) return Promise.resolve({ ok: false, msg: msgs.join('；') });
    const one = bodies[i++];
    return call(one.code, one.body, { timeout: one.timeout || 8000 }).then(function (r) {
      if (r && r.ok) return { ok: true, code: one.code };
      msgs.push(one.code + ' → ' + ((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '拒绝'));
      return next();
    }).catch(function (e) {
      msgs.push(one.code + ' → ' + ((e && e.message) || '超时'));
      return next();
    });
  };
  return Promise.resolve().then(next);
}

/** 车牌：原厂 103019，body { tid, operator:"1", vel_lpn } */
function setPlate(plate) {
  const tid = curTid();
  return call('103019', { tid: tid, operator: '1', vel_lpn: plate || '' });
}

/** 车牌存云端（云函数 carmeta，按 tid）—— 换手机/换微信登录都能读回来。
 *  原厂 103019 是走隧道发给车机的，车机熄火休眠时不回话就会 60 秒超时，
 *  所以"跨设备可见"这件事只能我们自己存一份。 */
function savePlateCloud(plate, name) {
  const tid = curTid();
  if (!tid) return Promise.resolve({ ok: false, msg: '还没有车辆，先登录' });
  return carmeta.setPlate(tid, plate || '', name || '');
}

/** 读云端车牌，并写回本机缓存（kc_plate）与状态里的 plate 字段 */
function loadPlateCloud() {
  const tid = curTid();
  if (!tid) return Promise.resolve({ ok: false, msg: '还没有车辆' });
  return carmeta.getPlate(tid).then(function (r) {
    if (r.ok && r.plate) {
      try { wx.setStorageSync('kc_plate', r.plate); } catch (e) {}
      try {
        const st = getStatus().data || {};
        st.plate = r.plate;
        if (r.name) st.carName = r.name;
        saveStatus(st);
      } catch (e) {}
    }
    return r;
  });
}

/** 车辆信息（车牌/车架号/发动机号）：原厂 20101104 */
function setVehicleInfo(info) {
  const tid = curTid();
  const body = Object.assign({ tid: tid }, info || {});
  // 铁律：任何一次“更新车辆信息”都必须带上当前车牌，否则平台会把车辆名称覆盖成设备名（就是 设备号 那种）
  if (!body.vel_lpn) {
    var p0 = '';
    // 键名以前写错成 kc_kc_plate（根本取不到），这里按真实键逐层兜底；
    // 取不到车牌就绝不提交任何名字类字段，否则平台会把车辆名称写成设备号 设备号。
    try { p0 = String(localStorage.getItem('kc_plate') || '').replace(/^"|"$/g, '').trim(); } catch (e) {}
    if (!p0) { try { p0 = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e2) {} }
    if (!p0) { try { p0 = String(((getStatus().data) || {}).plate || '').trim(); } catch (e3) {} }
    if (!p0) { try { var rw = devRaw() || {}; p0 = String(findKeyDeep(rw, 'vel_lpn', 0) || '').trim(); } catch (e4) {} }
    if (!p0) { try { var rw2 = devRaw() || {}; var dn = String(findKeyDeep(rw2, 'dev_name', 0) || '').trim(); if (/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领]/.test(dn)) p0 = dn; } catch (e5) {} }
    if (p0) body.vel_lpn = p0;
  }
  const lpn = body.vel_lpn || body.lpn || body.plate || body.dev_name || '';
  const plan = [];
  // 没有车牌就只提交备注类字段，名字类字段一个都不许带（这是之前车牌/车型被冲成设备号的真凶）
  const bodySafe = Object.assign({}, body);
  if (!lpn) {
    ['dev_name', 'vel_lpn', 'lpn', 'plate', 'carno'].forEach(function (kk) { delete bodySafe[kk]; });
  }
  if (lpn) plan.push({ code: '103011', body: Object.assign({}, bodySafe, { operator: '1', dev_name: lpn }), timeout: 8000 });
  plan.push({ code: '103012', body: Object.assign({}, bodySafe, lpn ? { operator: '1', vel_lpn: lpn } : {}), timeout: 8000 });
  plan.push({ code: '20101104', body: bodySafe, timeout: 45000 });
  let i = 0, last = null;
  const msgs = [];
  const next = function () {
    if (i >= plan.length) {
      if (last && last.sysHead) {
        try { last.sysHead.ret_msg = (last.sysHead.ret_msg || '') + (msgs.length ? '（' + msgs.join('；') + '）' : ''); } catch (e) {}
      }
      return last || { ok: false, sysHead: { ret_msg: msgs.join('；') || '写入没成功' } };
    }
    const one = plan[i++];
    return call(one.code, one.body, { timeout: one.timeout }).then(function (r) {
      last = r;
      if (r && r.ok) return r;
      return next();
    }).catch(function (e) {
      msgs.push(one.code + ':' + ((e && e.message) || '超时'));
      return next();
    });
  };
  return Promise.resolve().then(next);
}

/** 授权列表：201080(account) + 201081(third) */
function pickAuthList(body) {
  let arr = null;
  (function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 3 || arr) return;
    Object.keys(o).forEach(function (k) {
      const v = o[k];
      if (!arr && Array.isArray(v) && v.length && typeof v[0] === 'object') arr = v;
    });
    if (arr) return;
    Object.keys(o).forEach(function (k) {
      const v = o[k];
      if (v && typeof v === 'object') walk(v, d + 1);
    });
  })(body, 0);
  return arr || [];
}

/* ================= 预约启动（服务器任务：101050 添加 / 101051 删除 / 101052 查询） =================
 *  tskcode 303120 = 预约启动；week "0"=每天，其余用 1~7 串（与本机 days 同一套数字）
 *  实测：101052 查、101051 删都通；101050 写入这台车回 TD0109（平台侧没给这台开任务表）
 *  → 写失败不弹错，本机闹钟照旧兜底，平台一开通就自动生效
 */
function tmWeekOf(days) {
  const d = String(days || '1234567');
  return d === '1234567' ? '0' : d;
}
function tmNextRun(days, hh, mm) {
  const now = new Date();
  const H = Number(hh) || 0, M = Number(mm) || 0;
  for (let i = 0; i < 8; i++) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, H, M, 0, 0);
    if (t.getTime() <= now.getTime()) continue;
    const w = t.getDay() === 0 ? 7 : t.getDay();
    if (String(days || '1234567').indexOf(String(w)) >= 0) return Math.floor(t.getTime() / 1000);
  }
  return Math.floor(now.getTime() / 1000) + 86400;
}
function tmPad(n){let s=String(n);while(s.length<2)s='0'+s;return s}
function acall(code,body){return acallTry(code,body,0)}
function acallTry(code,body,n){
  var opts=session.androidSsk?{ssk:session.androidSsk}:{};
  return appCall(code,body,opts).then(function(d){
    if(!d||d.__err){return{ok:false,sysHead:{ret_code:"NET",ret_msg:(d&&d.__err)||"网络异常"},body:{},raw:{}}}
    var sh=d.sys_head||{},c=String(sh.ret_code||"");
    var okk=(sh.status==="S")||c==="000000";
    // 1.0.1723：SE0002=票据渠道不对，换原生票据再打一次
    if(!okk&&n<1&&(c==="SE0002"||/channel/i.test(String(sh.ret_msg||"")))){
      try{delete session.androidSsk}catch(e0){}
      return ensureAndroidSsk().then(function(sk){
        if(!sk)return{ok:false,sysHead:sh,body:d.body||{},raw:d};
        return acallTry(code,body,n+1);
      });
    }
    return{ok:okk,sysHead:sh,body:d.body||{},raw:d};
  })
};function timerBody(o,fmt){const tid=curTid();const hm=String(o&&o.hm||"0740");const hh=hm.length>=4?hm.slice(0,2):hm;const mm=hm.length>=4?hm.slice(2,4):"00";const days=String(o&&o.days||"1234567");const body={tid:tid,term_id:tid,mode:"M",tskcode:"303120",hour:String(Number(hh)||0),min:String(Number(mm)||0),sec:"0",week:(o&&o.week!==undefined&&o.week!=="")?String(o.week):tmWeekOf(days),mon_zero:"1",enable:o&&Number(o.on)===0?"0":"1",run_next:tmRunNext(fmt||"sec",days,hh,mm)};if(o&&o.task_id)body.task_id=String(o.task_id);return body}function tmNextDate(days,hh,mm){const now=new Date;const H=Number(hh)||0,M=Number(mm)||0;for(let i=0;i<8;i++){const t=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i,H,M,0,0);if(t.getTime()<=now.getTime())continue;const w=t.getDay()===0?7:t.getDay();if(String(days||"1234567").indexOf(String(w))>=0)return t}return new Date(now.getTime()+864e5)}
function tmPad(n){n=Number(n)||0;return n<10?"0"+n:String(n)}
function tmRunNext(fmt,days,hh,mm){const t=tmNextDate(days,hh,mm);if(fmt==="s14")return""+t.getFullYear()+tmPad(t.getMonth()+1)+tmPad(t.getDate())+tmPad(t.getHours())+tmPad(t.getMinutes())+"00";if(fmt==="s12")return""+t.getFullYear()+tmPad(t.getMonth()+1)+tmPad(t.getDate())+tmPad(t.getHours())+tmPad(t.getMinutes());if(fmt==="dash")return""+t.getFullYear()+"-"+tmPad(t.getMonth()+1)+"-"+tmPad(t.getDate())+" "+tmPad(t.getHours())+":"+tmPad(t.getMinutes())+":00";return String(Math.floor(t.getTime()/1e3))}
function tmOk(r){if(!r||!r.ok)return false;const sh=r.sysHead||{};return!/不能为空|失败|错误|invalid|error/i.test(String(sh.ret_msg||""))}
function tmTaskId(r){try{const b=(r&&r.body)||{};if(b.task_id)return String(b.task_id);if(b.rows&&b.rows.length&&b.rows[0]&&b.rows[0].task_id)return String(b.rows[0].task_id)}catch(e){}return""}
function tmFmtOf(){try{return localStorage.getItem("kc_tm_fmt")||""}catch(e){return""}}
function timerAdd(o){const fmts=["sec","s14","s12","dash"];const pref=tmFmtOf();if(pref&&fmts.indexOf(pref)>0){fmts.splice(fmts.indexOf(pref),1);fmts.unshift(pref)}let i=0;function step(){if(i>=fmts.length)return Promise.resolve({ok:false,code:"FMT",msg:"云端不接受 run_next 的任何格式"});const f=fmts[i++];return acall("101050",timerBody(o,f)).then(function(r){const sh=(r&&r.sysHead)||{};if(tmOk(r)){try{localStorage.setItem("kc_tm_fmt",f)}catch(e0){}return{ok:true,code:sh.ret_code||"",msg:sh.ret_msg||"",task_id:tmTaskId(r),fmt:f}}if(/run_next/i.test(String(sh.ret_msg||"")))return step();return{ok:false,code:sh.ret_code||"",msg:sh.ret_msg||"接口返回失败"}}).catch(function(e){return{ok:false,code:"NET",msg:(e&&e.message)||"网络异常"}})}return step()}
function tmWeekList(days){var d=String(days||"1234567");if(d==="1234567"||d==="0")return["0"];var out=[];for(var i=0;i<d.length;i++){var c=d.charAt(i);if(c>="1"&&c<="7"&&out.indexOf(c)<0)out.push(c)}return out.length?out:["0"]}
function tmClone(o){var r={};for(var k in o){if(o.hasOwnProperty(k))r[k]=o[k]}return r}
function timerSync(o,oldIds){
  function prep(){
    var hm=String((o&&o.hm)||"");
    var hh=hm.slice(0,2), mm=hm.slice(2,4);
    return timerList().then(function(l){
      var dupe=[];
      ((l&&l.rows)||[]).forEach(function(x){
        var xh=("0"+String(x.hour==null?"0":x.hour)).slice(-2);
        var xm=("0"+String(x.min==null?"0":x.min)).slice(-2);
        if(xh===hh && xm===mm && x.task_id) dupe.push(String(x.task_id));
      });
      return dupe;
    }).catch(function(){return []});
  }
  return prep().then(function(dupe){
    var olds=(dupe||[]).concat(oldIds||[]).map(String).filter(function(x){return x&&x!=="undefined"&&x!=="null"});
    var weeks=tmWeekList(o&&o.days);
    var ids=[], fmts=[], lastErr="";
    function one(i){
      if(i>=weeks.length) return Promise.resolve({ok:true});
      var oo=tmClone(o||{}); oo.week=weeks[i];
      return timerAdd(oo).then(function(r){
        if(r&&r.ok){ if(r.task_id) ids.push(r.task_id); if(r.fmt) fmts.push(r.fmt); }
        else { lastErr=(r&&r.msg)||lastErr||"接口没接"; }
        return one(i+1);
      });
    }
    return one(0).then(function(){
      if(!ids.length) return {ok:false,msg:lastErr||"云端没接上"};
      olds.forEach(function(id){ try{ var p=timerDel(id); if(p&&p.catch)p.catch(function(){}); }catch(e){} });
      return {ok:true,msg:"云端已接"+(ids.length>1?(" "+ids.length+" 条"):""),task_id:ids.join(","),fmt:fmts.length?fmts[0]:""};
    });
  });
}
function timerList(){return acall("101052",{tid:curTid()}).then(function(r){const b=r.body||{};return{ok:!!r.ok,rows:b.rows&&b.rows.length?b.rows:[],msg:(r.sysHead||{}).ret_msg||""}}).catch(function(e){return{ok:false,rows:[],msg:e&&e.message||"网络异常"}})}function timerDel(id){const tid=curTid();return acall("101051",{tid:tid,term_id:tid,task_id:String(id==null?"":id)}).then(function(r){return{ok:!!r.ok,msg:(r.sysHead||{}).ret_msg||""}}).catch(function(e){return{ok:false,msg:e&&e.message||"网络异常"}})}


/** 实时视频：303710 取播放地址。车上要先绑视频设备头（201110 模块明细里有 module_id），
 *  没绑就回 TE1910「请先绑定设备头再操作」，这叫硬件没装，客户端绕不过去 */
function videoLive(moduleId) {
  const tid = curTid();
  const body = { tid: tid };
  if (moduleId) body.module_id = String(moduleId);
  return call('303710', body, { timeout: 30000 }).then(function (r) {
    const sh = r.sysHead || {}, b = r.body || {};
    return { ok: !!r.ok, url: b.url || '', uuid: b.uuid || '', code: sh.ret_code || '', msg: sh.ret_msg || '' };
  }).catch(function (e) { return { ok: false, url: '', uuid: '', code: 'NET', msg: (e && e.message) || '网络异常' }; });
}

/** 检查版本更新：走平台 108101（厂家后台传了包才回 rows）；
 *  rows 里字段名各家不一，常见几个都挑一遍，挑不到就当作没新版 */
function checkUpdate() {
  var ver = String(window.APP_VER || '1.0').replace(/^v/i, '');
  var body = { aver: ver, chnl: 'android', hver: '' };
  var t = curTid(); if (t) body.tid = t;
  return call('108101', body, { timeout: 12000 }).then(function (r) {
    var rows = ((r && r.body && r.body.rows) || []);
    var x = rows[0] || {};
    function pick() {
      for (var i = 0; i < arguments.length; i++) {
        var v = x[arguments[i]];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
      }
      return '';
    }
    return {
      ok: !!(r && r.ok), has: rows.length > 0,
      ver: pick('ver', 'aver', 'version', 'app_ver', 'sver', 'newver'),
      url: pick('url', 'down_url', 'dl_url', 'downurl', 'apk', 'file', 'path'),
      note: pick('desc', 'memo', 'remark', 'note', 'content', 'msg'),
      size: pick('size', 'file_size'),
      md5: pick('md5', 'file_md5')
    };
  }).catch(function (e) { return { ok: false, has: false, err: (e && e.message) || '网络异常' }; });
}

function getAuthList() {
  const tid = curTid();
  const one = function (code, mode) {
    return call(code, { tid: tid, mode: mode }).then(function (r) {
      if (!r.ok) return { ok: false, msg: r.sysHead.ret_msg || r.sysHead.ret_code, rows: [] };
      return { ok: true, rows: pickAuthList(r.body) };
    });
  };
  return Promise.all([one('201080', 'acct'), one('201081', 'third')]).then(function (res) {
    const rows = [];
    res.forEach(function (r) {
      r.rows.forEach(function (x) { rows.push(x); });
    });
    return { ok: res[0].ok || res[1].ok, rows: rows, msg: res[0].ok ? '' : res[0].msg };
  });
}

/** 新增授权：原厂 100033。
 *   - shareusr：分享授权(已有账号)，对方用自己现有账号登录 —— 实测能读到车况
 *   - tempusr ：临时用户，要给对方设密码建账号 —— 实测后台不收（对方号码已注册）
 *  权限位：grp 四位（bit0 开关锁 / bit1 启动 / bit2 蓝牙 / bit3 定位），显式给满，
 *  否则后台按 0 处理，被授权账号就只能看不能控。
 */
// 后台时间字段按 32 位整型存，超过 2038-01-19 会溢出成负数 → 授权立刻被判过期（能读不能控）
function clampEnd(v) {
  const n = Number(v) || 0;
  return n > 2140000000 ? 2145916799 : n;
}

/** 授权权限位单独下发：原厂 10003510（auth_role）。100033 只建授权关系，不带权限就不给控车 */
function setAuthRole(role) {
  const tid = curTid();
  /* 1.0.1756：这条偶发 request:fail timeout（后台慢/网络抖），失败就静默重试 ——
     少了权限位对方只能看不能控，比"慢一点"影响大得多 */
  const one = function () {
    return call('10003510', { tid: tid, term_id: tid, auth_role: String(role == null ? 15 : role) }, { timeout: 12000 });
  };
  const attempt = function (n) {
    return one().catch(function (e) { return { ok: false, msg: (e && e.message) || 'request:fail timeout' }; })
      .then(function (r) {
        if (r && r.ok !== false) return r;
        if (n <= 1) return r;
        return new Promise(function (res) { setTimeout(res, 1600); })
          .then(function () { return attempt(n - 1); });
      });
  };
  return attempt(2);
}

/** 读回当前授权权限位：原厂 20108011 */
function getAuthRole() {
  const tid = curTid();
  return call('20108011', { tid: tid, term_id: tid });
}

function addAuth(opt) {
  const o = typeof opt === 'string' ? { usr: opt } : (opt || {});
  const tid = curTid();
  const nowSec = Math.floor(Date.now() / 1000);
  const pwd = o.pwd ? String(o.pwd) : '';
  // 登录时密码按 SHA1 大写发送（见 login()），授权设的密码必须同一规则，否则对方登不上
  const pwdSend = pwd ? sha1(pwd).toUpperCase() : '';
  const usrN = normPhone(o.usr) || (o.usr || '');
  const body = {
    tid: tid,
    term_id: tid,
    authmode: 'shareusr',
    auth_usr: usrN,
    lname: usrN,
    auth_lname: o.name || usrN,
    // 权限位：lock(1)+start(2)+bt(4)+gps(8) 全给
    grp: '15',
    auth_role: '15',
    auth_begin: String(o.seconds ? nowSec : (o.begin || nowSec)),
    auth_end: String(clampEnd(o.seconds ? nowSec + o.seconds : (o.end || nowSec + 31536000)))
  };
  if (pwdSend) {
    body.authmode = 'tempusr';
    body.paswd = pwdSend;
  }
  return call('100033', body).then(function (r) {
    if (r && r.ok === false) return r;
    /* 1.0.1758：原厂流程是 100033 建关系 → 10003510 下发权限位，少了权限位就"能读不能控"。
       但权限位这条后台常常要几十秒才回，以前跟着一起等，界面就卡在"提交中"。
       现在 100033 一成功立刻把结果给界面，权限位在后台自己下发（带重试），
       结果写进 __authRoleErr，界面 6 秒后看一眼，没到就提示点「转发」补。 */
    try { if (typeof window !== 'undefined') window.__authRoleErr = ''; } catch (eW0) {}
    setTimeout(function () {
      setAuthRole('15').then(function (rr) {
        var bad = (rr && rr.ok === false)
          ? ((rr.sysHead && (rr.sysHead.ret_msg || rr.sysHead.ret_code)) || '权限位被拒') : '';
        try { if (typeof window !== 'undefined') window.__authRoleErr = bad; } catch (eW1) {}
        if (bad) console.log('auth_role 没下发：' + bad + '（点「转发」可补）');
      }, function (e) {
        try { if (typeof window !== 'undefined') window.__authRoleErr = (e && e.message) || '权限接口异常'; } catch (eW2) {}
      });
    }, 0);
    return r;
  });
}

/** 删除授权：原厂 100034 */
function delAuth(row) {
  const tid = curTid();
  const body = {
    term_id: tid,
    auth_lname: row.auth_lname || row.lname || row.name || row.account || '',
    open_id: row.open_id || '',
    chnl_id: row.chnl_id || ''
  };
  return call('100034', body);
}


/* ================= 原厂空调接口（ctrl_air_v13.xml + actions.xml） =================
 *  303106 开空调 / 303107 关空调      body { tid, ac:"1"/"0" }
 *  303190 温度下发                    body { tid, lf_temp:"18"~"32" }
 *  303191 风速档位下发                body { tid, fan:"0"~"8" }
 *  303108 自动模式 / 303109 关自动    body { tid, auto:"1"/"0" }
 *  303192 极速升温 / 303193 极速降温  body { tid, lf_hot:"1" }
 *  空调状态在 struct.module.aircond：sw / ac / auto / lf_temp / fanlevel
 */

function acBody(extra) {
  const body = { tid: curTid() };
  return Object.assign(body, extra || {});
}

/** 原厂 defs.xml：lloc.aircond 6 字节
 *  b0: bit3 auto / bit5 cycle / bit6 ac / bit7 sw
 *  b1: bit1~4 fanlevel
 *  b2: 温度码（01=18℃，02=18.5，… 1B=31，1D=32）
 */
function parseAirHex(hex) {
  if (hex === null || hex === undefined || hex === '') return null;
  let h = typeof hex === 'number' ? hex.toString(16) : String(hex).trim();
  if (/^[01]{48}$/.test(h)) {           // 48 个 0/1 也认
    let out = '';
    for (let i = 0; i < 48; i += 4) out += parseInt(h.substr(i, 4), 2).toString(16);
    h = out;
  }
  h = h.replace(/0x/i, '').replace(/[^0-9a-fA-F]/g, '');
  if (h.length < 6) {
    if (/^[0-9a-fA-F]{1,5}$/.test(h)) h = ('00000' + h).slice(-6);
    else return null;
  }
  h = h.slice(-12).padStart(12, '0');
  const b0 = parseInt(h.substr(0, 2), 16);
  const b1 = parseInt(h.substr(2, 2), 16);
  const b2 = parseInt(h.substr(4, 2), 16);
  let temp = null;
  if (b2 === 0) temp = 'LO';
  else if (b2 === 0x1F) temp = 'HI';
  else if (b2 >= 1 && b2 <= 0x1D) temp = 18 + (b2 - 1) / 2;
  else if (b2 >= 0x20 && b2 <= 0x24) temp = [16, 16.5, 17, 17.5, 15.5][b2 - 0x20];
  return {
    sw: (b0 >> 7) & 1,
    ac: (b0 >> 6) & 1,
    cycle: (b0 >> 5) & 1,
    auto: (b0 >> 3) & 1,
    fan: b1 & 0x0F,          // 原厂 fanlevel：字节1 低4位
    fanOn: (b1 >> 7) & 1,
    temp: temp
  };
}

/** 原厂 303433 空调状态查询：fields operator/data0/data1 = 1/20/00，返回 data 里 6 字节 */
/** 空调状态本地留一份：退出页面再进来先显示上次状态，等服务器回来再校正 */
function saveAirCache(a) {
  try {
    wx.setStorageSync('air_cache', {
      temp: a.temp, fan: a.fan, sw: a.sw, ac: a.ac, auto: a.auto, at: Date.now()
    });
  } catch (e) {}
}
function readAirCache() {
  try { return wx.getStorageSync('air_cache') || null; } catch (e) { return null; }
}

let lastAirBody = '';
function getAirRaw() {
  const st = getStatus().data || {};
  const raw = st.raw || {};
  const role = findRole(raw);
  const bits = findIndexed(raw, '00BA');
  const lloc = st.aircond || ((raw.lloc) ? raw.lloc.aircond : '');
  const roleKeys = Object.keys(role).slice(0, 60).join(',');
  const topKeys = Object.keys(raw).slice(0, 40).join(',');
  const llocKeys = raw.lloc && typeof raw.lloc === 'object' ? Object.keys(raw.lloc).slice(0, 40).join(',') : '';
  const j = function (v, n) { try { return JSON.stringify(v).slice(0, n || 200); } catch (e) { return ''; } };
  return {
    bits: bits === undefined ? '' : String(bits),
    lloc: lloc || '',
    body: lastAirBody,
    roleKeys: roleKeys,
    topKeys: topKeys,
    llocKeys: llocKeys,
    resp: lastAirResp,
    module: j(raw.module, 260),
    d: j(raw.drole, 120),
    u: j(raw.urole, 120),
    m: j(raw.mrole, 120),
    md: j(raw.module_data || raw.mod, 120),
    vst: (raw.lloc && raw.lloc.vst) ? String(raw.lloc.vst) : '',
    aircond: (raw.lloc && raw.lloc.aircond !== undefined) ? String(raw.lloc.aircond) : String(st.aircond || ''),
    st: (raw.lloc && raw.lloc.st) ? String(raw.lloc.st) : '',
    temp: (raw.lloc && raw.lloc.temp !== undefined) ? String(raw.lloc.temp) : ''
  };
}

let lastAirResp = '';

/** 静默触发一次 303433 查询：服务器若把回包写回来，就更新实时状态 */
function probeAir() {
  const body = acBody({ operator: '1', data0: '20', data1: '00' });
  return call('303433', body, { timeout: 20000 }).then(function (r) {
    const sh = (r && r.sysHead) || {};
    const bodyStr = (function () { try { return JSON.stringify((r && r.body) || {}).slice(0, 300); } catch (e) { return ''; } })();
    lastAirResp = 'OK:' + (sh.ret_code || '') + '/' + (sh.ret_msg || '') + ' body=' + bodyStr;
    const data = r && r.body && (r.body.data || (r.body.struct && r.body.struct.data));
    if (data) {
      const p = parseAirHex(data);
      if (p) {
        setAirLive({ sw: !!p.sw, ac: !!p.ac, auto: !!p.auto, fan: p.fan, temp: p.temp, at: Date.now() });
        return p;
      }
    }
    return null;
  }).catch(function () { return null; });
}
function acQuery() {
  const tid = curTid();
  const body = acBody({ operator: '1', data0: '20', data1: '00' });
  // 这条会等车机回包，网页侧经常超时；但服务器可能已经下发并稍后写回 drole
  return call('303433', body, { timeout: 55000 }).then(function (r) {
    const sh = (r && r.sysHead) || {};
    lastAirResp = (sh.ret_code || '') + '/' + (sh.ret_msg || '') + '/' + JSON.stringify((r && r.body) || {}).slice(0, 60);
    return r;
  }).catch(function (e) {
    lastAirResp = 'ERR/' + ((e && e.message) || '');
    return null;
  }).then(function (r) {
    // 之后在 4/8/15/25 秒各拉一次设备，看 drole 有没有被写回
    const delays = [4000, 8000, 15000, 25000, 35000, 50000];
    delays.forEach(function (ms) {
      setTimeout(function () {
        refreshDevRaw(tid).then(function () {
          const st = getStatus().data || {};
          const p = airFromRoleB64(st.raw && (st.raw.drole || st.raw.devrole));
          if (p && airMeaningful(p)) setAirLive(p);
        });
      }, ms);
    });
    return r;
  });
}

/** 摄氏度 → 原厂温度码（303190 的 lf_temp 字段） */
function airTempCode(c) {
  const n = Math.max(18, Math.min(31, Math.round(Number(c) || 22)));
  return 1 + (n - 18) * 2;
}


/** 服务器返回的位域：devrole/drole 里按 16 进制索引存，如 00BA = 空调 48bit */
function findIndexed(obj, idx) {
  const base = String(idx).toLowerCase().replace(/^0x/, '');
  const cands = [base, base.replace(/^0+/, ''), '0x' + base, String(parseInt(base, 16))];
  let hit;
  (function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 6 || hit !== undefined) return;
    const ks = Object.keys(o);
    for (let i = 0; i < ks.length; i++) {
      const k = ks[i];
      const lk = String(k).toLowerCase().replace(/^0x/, '');
      if (cands.indexOf(lk) >= 0 || cands.indexOf(lk.replace(/^0+/, '')) >= 0) { hit = o[k]; return; }
    }
    ks.forEach(function (k) { if (hit === undefined) walk(o[k], d + 1); });
  })(obj, 0);
  return hit;
}

/** 角色位图是 base64 的二进制，按位取字段（bit 序号从 0 开始，MSB 优先） */
function roleField(b64, bitIndex, bits) {
  if (!b64 || typeof b64 !== 'string' || b64.length < 8) return '';
  let u8;
  try {
    const buf = wx.base64ToArrayBuffer(b64);
    u8 = new Uint8Array(buf);
  } catch (e) { return ''; }
  if (!u8 || !u8.length) return '';
  let out = '', cur = 0, n = 0;
  for (let i = 0; i < bits; i++) {
    const abs = bitIndex + i;
    const byte = u8[abs >> 3];
    if (byte === undefined) return '';
    const bv = (byte >> (7 - (abs & 7))) & 1;
    cur = (cur << 1) | bv;
    n++;
    if (n === 4) { out += cur.toString(16); cur = 0; n = 0; }
  }
  return out;
}

function airFromRoleB64(b64) {
  if (!b64 || typeof b64 !== 'string') return null;
  // defs.xml：303433 → drole，位域索引 00BA，48 位
  const h = roleField(b64, 0xBA, 48);
  return parseAirHex(h);
}

function findRole(obj) {
  const st = getStatus().data || {};
  const src = obj || st.raw || {};
  let hit;
  (function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 5 || hit) return;
    Object.keys(o).forEach(function (k) {
      if (hit) return;
      const lk = String(k).toLowerCase();
      if ((lk === 'devrole' || lk === 'drole' || lk === 'mrole') && o[k] && typeof o[k] === 'object') { hit = o[k]; return; }
      walk(o[k], d + 1);
    });
  })(src, 0);
  return hit || {};
}

const AIR_KEY = 'air_live';
function airMeaningful(p) {
  return !!(p && (p.sw || p.ac || p.auto || p.fan > 0 || (typeof p.temp === 'number' && p.temp > 16)));
}
function setAirLive(parsed) {
  if (!airMeaningful(parsed)) return;
  const v = { temp: parsed.temp, fan: parsed.fan, sw: parsed.sw, ac: parsed.ac, auto: parsed.auto, at: Date.now() };
  try { wx.setStorageSync(AIR_KEY, v); } catch (e) {}
}
function getAirLive() {
  try {
    const v = wx.getStorageSync(AIR_KEY);
    if (v && typeof v.at === 'number' && Date.now() - v.at < 60 * 1000) return v;
  } catch (e) {}
  return null;
}

/* ---------- lloc.aircond：原厂 Base64 位图 ----------
 * defs.xml 定义：字节0 bit7=开关 bit6=AC bit5=循环 bit3=Auto
 * 字节1 低4位=风量 bit7=风 bit5/6/7=脚/身/头
 * 字节2/3 = 左/右温度代码（dict lang.aircond.dict.temp：01=18 … 1D=32）
 */
const B64MAP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64Bytes(str) {
  const s = String(str || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c1 = B64MAP.indexOf(s.charAt(i++));
    const c2 = B64MAP.indexOf(s.charAt(i++));
    const c3 = B64MAP.indexOf(s.charAt(i++));
    const c4 = B64MAP.indexOf(s.charAt(i++));
    if (c1 < 0 || c2 < 0) break;
    out.push(((c1 << 2) | (c2 >> 4)) & 0xff);
    if (c3 >= 0) out.push(((c2 & 15) << 4 | (c3 >> 2)) & 0xff);
    if (c4 >= 0) out.push(((c3 & 3) << 6 | c4) & 0xff);
  }
  return out;
}
function tempFromCode(code) {
  const c = parseInt(code, 16);
  if (isNaN(c) || c === 0) return null;
  if (c >= 1 && c <= 0x1d) {
    const t = 18 + (c - 1) / 2;
    return t;
  }
  if (c >= 0x20 && c <= 0x24) return 16 - (c - 0x20) * 0.5;
  return null;
}
function decodeAircond(b64) {
  const b = b64Bytes(b64);
  if (!b.length || b.length < 6) return null;
  const bit = function (x, n) { return (x & (1 << n)) ? 1 : 0; };
  // 0xDD / 0xFF / 0x00 是“未上报”占位值，不能按 0x3f 掩码解成 32℃
  const mkTemp = function (byte) {
    if (byte === 0xdd || byte === 0xff || byte === 0x00) return null;
    return tempFromCode((byte & 0x3f).toString(16));
  };
  const t1 = mkTemp(b[2]);
  const t2 = mkTemp(b[3]);
  return {
    sw: bit(b[0], 7),
    ac: bit(b[0], 6),
    cycle: bit(b[0], 5),
    auto: bit(b[0], 3),
    fanOn: bit(b[1], 7),
    fanlevel: b[1] & 0x0f,
    // 按厂家 defs.xml：pos1 off5=吹脚 off6=吹身 off7=吹头
    fanFoot: bit(b[1], 5),
    fanBody: bit(b[1], 6),
    fanHead: bit(b[1], 7),
    lfTemp: t1,
    rfTemp: t2,
    validTemp: t1 !== null || t2 !== null,
    // byte0 bit7=0 就是车机明确报的“空调关”（40 10 DD DD 这种帧就是关），
    // 不能当成“没上报”一直挂在那里，否则关了空调页面还显示开
    offFrame: (b[0] & 0x80) === 0,
    bytes: b.slice(0, 8),
    at: Date.now()
  };
}

/** readAir 是同步的（页面里直接取值用）；需要 .then 的地方用这个，别直接 .then */
function readAirP() {
  return Promise.resolve().then(function () { return readAir(); });
}

function readAir() {
  const st = getStatus().data || {};
  // 0) 设备快照 lloc.aircond（Base64 位图，原厂 defs.xml 定义）
  {
    const raw = st.raw || {};
    const meta = getDevMeta() || {};
    // 顺序很关键：203100 的 body.aircond 是车机最新的真实值；
    // 设备列表 lloc.aircond 经常是旧占位帧（QBDd3Q…），绝不能优先用，否则永远读不到真值
    let b64 = '';
    let src = '';
    const age = Date.now() - (Number(st.airAt) || 0);
    if (st.extra && st.extra.aircond && st.airAt && age < 25000) {
      b64 = st.extra.aircond;
      src = '203100';
      // 新鲜值如果是占位帧，再回看 lloc，避免刚好撞上过渡帧
      if (/^QBDd3Q/.test(b64) && raw.lloc && raw.lloc.aircond && !/^QBDd3Q/.test(raw.lloc.aircond)) {
        b64 = raw.lloc.aircond;
        src = 'lloc';
      }
    } else if (raw.lloc && raw.lloc.aircond) {
      b64 = raw.lloc.aircond;
      src = 'lloc';
    } else if (st.aircond) {
      b64 = st.aircond;
      src = 'status';
    }
    const d = b64 ? decodeAircond(b64) : null;
    if (d) {
      // 顺手读一下 vst 的“是否上电”：车机没上电时空调必然是关的，
      // 这样占位帧就不必再等 15 秒，可以立刻判关
      let accOn = null;
      try {
        const vst = (raw.lloc && raw.lloc.vst) || (st.extra && st.extra.vst) || '';
        const isCy = String(st.dtype || '').indexOf('CY') === 0;
        const dv = vst ? decodeVst(vst, isCy) : null;
        if (dv) accOn = dv.acc === '1';
      } catch (e) {}
      return {
        b64: b64,
        b64Src: src,
        accOn: accOn,
        tempKnown: !!d.validTemp,
        // 温度未上报且风量为 0，说明这条是“清空/未就绪”的占位帧，页面要等真正上报再定
        pending: !!d.sw && !d.validTemp && d.fanlevel === 0,
        offFrame: !!d.offFrame,
        temp: d.lfTemp !== null ? d.lfTemp : d.rfTemp,
        fan: d.fanlevel,
        on: !!d.sw,
        sw: !!d.sw,
        ac: !!d.ac,
        auto: !!d.auto,
        found: true,
        swSource: 'aircond',
        freshAt: d.at,
        bytes: d.bytes,
        head: !!d.fanHead,
        body: !!d.fanBody,
        foot: !!d.fanFoot,
        cycle: !!d.cycle
      };
    }
  }
  // 0.5) 最近一次 303433 查询回包解出来的实时状态
  const live = getAirLive();
  if (live && airMeaningful(live)) {
    return {
      temp: typeof live.temp === 'number' ? live.temp : null,
      fan: live.fan === undefined ? null : live.fan,
      on: !!live.sw,
      sw: !!live.sw,
      ac: !!live.ac,
      auto: !!live.auto,
      found: true
    };
  }
  // 0.5) vst 位图：byte2 的 0x04 就是“空调”，和厂家后台网页显示一致
  {
    const raw = st.raw || {};
    const vst = raw.lloc && raw.lloc.vst ? String(raw.lloc.vst) : '';
    const isCy = String(st.dtype || '').indexOf('CY') === 0;
    const d = vst ? decodeVst(vst, isCy) : null;
    // 注意：这台车的 vst 空调位不可靠（实测 APP 已开、vst 仍为 0），
    // 因此不再拿 vst 当空调开关，避免“开着一会自己变关”。
    if (d && d.vclAir !== undefined) {
      return {
        temp: null,
        fan: null,
        on: null,
        sw: null,
        ac: null,
        auto: null,
        acc: d.acc === '1',
        found: false,
        swSource: 'none',
        reason: 'vst-ignore'
      };
    }
  }
  // 1) drole 是 base64 位图，空调在索引 00BA（48 位）
  const drole = (st.raw && (st.raw.drole || st.raw.devrole)) || null;
  if (typeof drole === 'string') {
    const pRole = airFromRoleB64(drole);
    if (pRole && airMeaningful(pRole)) {
      return {
        temp: typeof pRole.temp === 'number' ? pRole.temp : null,
        fan: pRole.fan,
        on: !!pRole.sw,
        sw: !!pRole.sw,
        ac: !!pRole.ac,
        auto: !!pRole.auto,
        found: true
      };
    }
  }
  let bits = findIndexed(st.raw || {}, '00BA');
  if (bits === undefined) bits = findIndexed(st || {}, '00BA');
  const hexB = typeof bits === 'string' ? bits : (bits && bits.value);
  const parsedB = parseAirHex(hexB);
  if (parsedB) {
    return {
      temp: typeof parsedB.temp === 'number' ? parsedB.temp : null,
      fan: parsedB.fan,
      on: !!parsedB.sw,
      sw: !!parsedB.sw,
      ac: !!parsedB.ac,
      auto: !!parsedB.auto,
      found: true
    };
  }
  // 2) 设备快照里的 lloc.aircond
  const hex = st.aircond || ((st.raw && st.raw.lloc) ? st.raw.lloc.aircond : '');
  const parsed = parseAirHex(hex);
  if (parsed) {
    return {
      temp: typeof parsed.temp === 'number' ? parsed.temp : null,
      fan: parsed.fan,
      on: !!parsed.sw,
      sw: !!parsed.sw,
      ac: !!parsed.ac,
      auto: !!parsed.auto,
      found: true
    };
  }
  const srcs = [st.state, st.extra, st.raw].filter(function (x) { return x && typeof x === 'object'; });
  const pick = function (keys) {
    for (let i = 0; i < keys.length; i++) {
      for (let j = 0; j < srcs.length; j++) {
        const hit = findKeyDeep(srcs[j], keys[i], 0);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  };
  // 服务器若已按字段名解好（devrole / struct.aircond），直接用
  const airObj = pick(['aircond']);
  if (airObj && typeof airObj === 'object') {
    const oTemp = airObj.lf_temp !== undefined ? airObj.lf_temp : airObj.temp;
    const num0 = Number(oTemp);
    let t0 = null;
    if (!isNaN(num0)) t0 = num0 <= 0x1E ? 18 + (num0 - 1) / 2 : num0;
    return {
      temp: t0,
      fan: Number(airObj.fanlevel || airObj.fan || 0),
      on: isOn(airObj.sw),
      sw: isOn(airObj.sw),
      ac: isOn(airObj.ac),
      auto: isOn(airObj.auto),
      found: true
    };
  }
  const temp = pick(['lf_temp', 'ac_temp']);
  const fan = pick(['fanlevel', 'fan', 'fan_level']);
  const sw = pick(['sw']);
  const ac = pick(['ac']);
  const on = sw !== undefined ? sw : ac;
  const auto = pick(['auto']);
  const num = function (v) {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return isNaN(n) ? null : n;
  };
  return {
    temp: num(temp),
    fan: num(fan),
    on: on === undefined ? null : isOn(on),
    sw: sw === undefined ? null : isOn(sw),
    ac: ac === undefined ? null : isOn(ac),
    auto: auto === undefined ? null : isOn(auto),
    found: temp !== undefined || fan !== undefined || on !== undefined
  };
}

/** 原厂 ctrl_air.xml：空调开关 field=sw → 开 30318D / 关 30318E，body {tid, operator:"1"} */
/** 原厂 actions：303457 蓝牙手机配对（连上车机后必须再走一次，服务器才认这台手机） */
function blePair(opts) {
  // 原厂这条指令要经服务器转给车机，实测常超过 15 秒，默认给足 60 秒
  return call('303457', { tid: curTid() }, { timeout: (opts && opts.timeout) || 60000 });
}

/** 配对超时自动再试一次（服务器转发慢很常见） */
function blePairRetry() {
  return blePair().catch(function (e) {
    const m = String((e && e.message) || '');
    if (!/time ?out|timeout|超时/i.test(m)) throw e;
    return new Promise(function (res) { setTimeout(res, 3000); }).then(function () { return blePair(); });
  });
}

/** 原厂 303461 蓝牙PKE主机设置：operator 0 读 / 1 写 */
function blePke(operator) {
  return call('303461', { tid: curTid(), operator: String(operator === undefined ? 0 : operator) });
}

function acPower(on) {
  return call(on ? '30318D' : '30318E', acBody({ operator: '1' }));
}

/** 原厂 ctrl_air.xml：AC 键 field=ac → 开 303106（fanlevel="0"）/ 关 303107 */
function acAc(on) {
  return call(on ? '303106' : '303107', on ? acBody({ fanlevel: '0' }) : acBody());
}

/** 原厂 actions.device.303190：温度下发 trans tid + fields lf_temp（18~31） */
function acTemp(t) {
  // ctrl_air.xml 的滑杆 field=lf_temp 范围 18~31，按摄氏度下发
  return call('303190', acBody({ lf_temp: Number(t) }));
}

/** 原厂 actions.device.303191：风速档位下发 trans tid + fields fan（1~7） */
function acFan(n) {
  return call('303191', acBody({ fan: Number(n) }));
}

/** 原厂 303108 开自动 / 303109 关自动，只带 tid，不带额外字段 */
function acAuto(on) {
  return call(on ? '303108' : '303109', acBody());
}

/** 原厂 303192=全速通风（降温），303193=全速升温（升温） */
function acBoost(hot) {
  return call(hot ? '303193' : '303192', acBody());
}

/** 原厂座椅加热/通风：actions.xml
 *  303180 左座椅加热（txnvar operator = data.air.lf_hot2）
 *  303181 右座椅加热
 *  303182 左座椅通风
 *  303183 右座椅通风
 *  operator 0 = 关，1~3（部分车型到 5）为档位
 */
const SEAT_CODE = {
  lf_heat: '303180',
  rf_heat: '303181',
  lf_vent: '303182',
  rf_vent: '303183'
};

function seatCode(key, mode) {
  return SEAT_CODE[key + '_' + (mode === 'vent' ? 'vent' : 'heat')] || null;
}

/** 下发座椅档位。原厂只有左/右两路，后排没有通道，这里会直接抛错，由页面提示 */
function seatSet(key, mode, level) {
  const code = seatCode(key, mode);
  if (!code) return Promise.reject(new Error('原厂无此座椅通道'));
  const n = Math.max(0, Math.round(Number(level) || 0));
  return call(code, acBody({ operator: String(n) }));
}

/** 原厂 303187 内循环 / 303188 外循环（defs.xml 003187/003188） */
function acCycle(inner) {
  return call(inner ? '303187' : '303188', acBody());
}

/** 原厂 defs.xml / actions.xml：303189 = 除雾（一键吹前挡），只带 tid，无附加字段 */
function acDefog() {
  return call('303189', acBody());
}

/* ============ 坐标转换：WGS84 → GCJ-02 ============
 *  车机上报的是原始 GPS（WGS84），国内地图（腾讯/高德）用的是 GCJ-02（火星坐标）。
 *  原厂就是靠 com.hyll.map.MapUtils 做这一步转换（EARTH_RADIUS 6378245.0、ee 0.006693421622965943），
 *  不转的话，某些地区画出来会偏几百米 —— 这就是之前"车不在地图上那个点"的原因。
 */
const PI = Math.PI;
const X_PI = (PI * 3000.0) / 180.0;
const GCJ_A = 6378245.0;
const GCJ_EE = 0.006693421622965943;

function outOfChina(lat, lng) {
  return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
}
function transformLat(x, y) {
  let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  r += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
  r += (160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
  return r;
}
function transformLon(x, y) {
  let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  r += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
  r += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
  return r;
}

/** 车机原始坐标 → 地图可用坐标（中国境内做 GCJ-02 偏移，境外原样返回） */
function wgs2gcj(lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!isFinite(la) || !isFinite(lo) || la === 0 || lo === 0) return { lat: la, lng: lo };
  if (outOfChina(la, lo)) return { lat: la, lng: lo };
  let dLat = transformLat(lo - 105.0, la - 35.0);
  let dLon = transformLon(lo - 105.0, la - 35.0);
  const radLat = la / 180.0 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - GCJ_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic) * PI);
  dLon = (dLon * 180.0) / (GCJ_A / sqrtMagic * Math.cos(radLat) * PI);
  return { lat: la + dLat, lng: lo + dLon };
}

/** 反向：地图坐标 → 车机原始坐标（建围栏时服务器要的是车机原始值） */
function gcj2wgs(lat, lng) {
  const g = wgs2gcj(lat, lng);
  return { lat: Number(lat) - (g.lat - Number(lat)), lng: Number(lng) - (g.lng - Number(lng)) };
}

/* ============ 电子围栏：原厂 GeoFenceController / actions.xml ============
 *  101324 查询 body { tid }                      → body.rows[{ id, gis_name, gis_type, gis_path, bound, status, create_date }]
 *  101321 新增 body { tid, shape:"00", path:"lng,lat,radius", type:"circle", name, gis_id:"" }
 *  101322 删除 body { tid, id, gis_id:"" }
 *  101323 更新 body { tid, id, path, type, name, gis_id }（暂未开放）
 *  围栏存在服务器上，不依赖车机；进入/离开报警码 301502 / 301503
 */
function fenceList() {
  return call('101324', { tid: curTid() }).then(function (r) {
    if (!r.ok) {
      return { ok: false, msg: r.sysHead.ret_msg || r.sysHead.ret_code, rows: [] };
    }
    const b = r.body || {};
    const raw = b.rows || [];
    const num = function () {
      for (let i = 0; i < arguments.length; i++) {
        const v = arguments[i];
        if (v === undefined || v === null || v === '') continue;
        const n = Number(String(v).trim());
        if (isFinite(n)) return n;
      }
      return NaN;
    };
    const rows = raw.map(function (x) {
      // 服务器各行字段名不稳定，这里把常见的几种都试一遍，最后再从 path 里拆
      let lat = num(x.lat, x.latitude, x.la, x.gis_lat, x.y);
      let lng = num(x.lng, x.longitude, x.lo, x.gis_lng, x.x);
      let radius = num(x.radius, x.rad, x.r, x.gis_radius, x.circle_radius);
      const p = String(x.gis_path || x.path || '');
      if (!isFinite(lat) || !isFinite(lng) || !isFinite(radius)) {
        const seg = p.split(/[,;|]/);
        if (seg.length >= 3) {
          const a = num(seg[0]), c = num(seg[1]), d = num(seg[2]);
          if (isFinite(a) && isFinite(c)) {
            // 纬度绝对值 ≤ 90，经度可以更大；这里按正常范围自动纠正顺序
            if (Math.abs(a) <= 90 && Math.abs(c) <= 180) { if (!isFinite(lat)) lat = a; if (!isFinite(lng)) lng = c; }
            else { if (!isFinite(lat)) lat = c; if (!isFinite(lng)) lng = a; }
          }
          if (!isFinite(radius) && isFinite(d)) radius = d;
        }
      }
      const ty = String(x.gis_type || x.type || '11');
      return {
        id: String(x.id || ''),
        gis_uuid: String(x.gis_uuid || x.gis_id || ''),
        gis_id: String(x.gis_uuid || x.gis_id || ''),
        name: x.gis_name || x.name || '未命名围栏',
        type: ty,
        lat: isFinite(lat) ? lat : 0,
        lng: isFinite(lng) ? lng : 0,
        radius: isFinite(radius) ? radius : 0,
        path: p,
        status: String(x.status || '0'),
        createAt: Number(x.create_date || x.sdt || 0)
      };
    });
    return { ok: true, total: Number(b.total || rows.length), rows: rows, raw: raw };
  });
}

/** 生成与原厂同格式的 32 位 UUID（原厂 UtilsUUID.getUUID） */
function uuid32() {
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) s += hex.charAt(Math.floor(Math.random() * 16));
  return s;
}

/** 新增圆形围栏
 *  原厂实测格式（GeoFenceController.onSaveGeo / onRightClick）：
 *    shape  = "00"
 *    path   = "纬度,经度,半径"（纬度在前！）
 *    type   = 两位：第1位=出围栏报警(301503)，第2位=入围栏报警(301502)，默认 "11"
 *    gis_id = 新建时必须给一个新 UUID，不能空
 */
function fenceAddCircle(opt) {
  const o = opt || {};
  const lat = Number(o.lat);
  const lng = Number(o.lng);
  const radius = Math.round(Number(o.radius) || 1000);
  if (!isFinite(lat) || !isFinite(lng) || lat === 0 || lng === 0) {
    return Promise.resolve({ ok: false, msg: '没有可用的中心坐标，请在地图上点一下选中心' });
  }
  const enter = o.enter === false ? '0' : '1';
  const leave = o.leave === false ? '0' : '1';
  return call('101321', {
    tid: curTid(),
    shape: '00',
    path: lat.toFixed(6) + ',' + lng.toFixed(6) + ',' + radius,
    type: leave + enter,
    name: o.name || ('围栏' + radius + '米'),
    gis_id: o.gis_id || uuid32()
  }, { timeout: 30000 });
}

function fenceDel(row) {
  const r = row || {};
  return call('101322', {
    tid: curTid(),
    shape: '00',
    id: String(r.id || ''),
    gis_id: String(r.gis_uuid || r.gis_id || '')
  });
}

/* ============ 历史轨迹：原厂 901011 ============
 *  注意：bgdt / eddt 必须是【秒级时间戳】，用 "20261126..." 这种日期串会查不到（实测 total=0）
 *  返回 body.rows[{ u:时间戳, t:纬度, g:经度, s:速度, d:方向, v:电压 }]
 *  90101101 与 901011 同参，多一步"画到地图上"（本小程序自己画，不用它）
 */
function trackQuery(bg, ed) {
  const nowSec = Math.floor(Date.now() / 1000);
  const begin = Number(bg) > 0 ? Number(bg) : nowSec - 86400;
  const end = Number(ed) > 0 ? Number(ed) : nowSec;
  return call('901011', { tid: curTid(), bgdt: String(begin), eddt: String(end) }, { timeout: 45000 }).then(function (r) {
    if (!r.ok) {
      return { ok: false, msg: r.sysHead.ret_msg || r.sysHead.ret_code, points: [] };
    }
    const b = r.body || {};
    const points = [];
    (b.rows || []).forEach(function (x) {
      const lat = Number(x.t !== undefined ? x.t : (x.lat !== undefined ? x.lat : x.la));
      const lng = Number(x.g !== undefined ? x.g : (x.lng !== undefined ? x.lng : x.lo));
      if (!isFinite(lat) || !isFinite(lng) || lat === 0 || lng === 0) return;
      points.push({
        lat: lat,
        lng: lng,
        t: Number(x.u || x.sdt || x.tdt || 0),
        speed: Number(x.s || x.spd || 0),
        dir: Number(x.d || x.dir || 0),
        volt: Number(x.v || x.volt || 0)
      });
    });
    points.sort(function (a, b2) { return a.t - b2.t; });
    return { ok: true, points: points, total: Number(b.total || points.length) };
  });
}

/** 两点球面距离（米） */
function haversine(a, b) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

module.exports = {
  CONFIG,
  normPhone,
  probeUser,
  loadStorage,
  saveSession,
  accountList,
  rememberAccount,
  switchAccount,
  switchAccountLogin,
  call,
  probePayInfo,          // 880001：主动取服务器 App 配置（里面的 payinfo 就是会员套餐）
  fetchPayList,          // 601822：会员价目（服务器下发 app.pay / paytips / 到期日）
  fetchNfcList,          // 100140：NFC 卡列表（原厂「NFC卡匹配」页）
  saveNfcName,           // 100143：改 NFC 卡名
  extractPayRows,        // 从任意回包里扒套餐行
  login,
  autoLogin,
  logout,
  hasSession,
  getAuto,
  sha1,
  clearAuto,
  wxBound,
  markWxBound,
  devList,
  mapDevice,
  /* 1.0.1779：只做“催车机上报车况 + 重取列表”这一件事，自带超时。
     首页单独一条车道调它，跟 getCarState 互不牵连 —— 门/锁/窗状态不会再因为
     某一次请求卡住而永久停在旧值。 */
  wakeCarState(tid) {
    const t = tid || curTid();
    if (!t) return Promise.resolve(null);
    const wait = function (ms) {
      return new Promise(function (res) { setTimeout(function () { res(null); }, ms); });
    };
    return Promise.race([
      call('203180', { tid: t }, { timeout: 10000 }),
      wait(12000)
    ]).then(function (r) {
      return wait(1200).then(function () { return refreshDevRaw(t); }).then(function () { return r; });
    }).catch(function () { return null; });
  },
  getDrivers(tid) {
    return call('20101106', { tid: tid || session.tid || '' });
  },
  setVehicleOptions(opts) {
    return call('101010', Object.assign({ tid: session.tid || '' }, opts || {}));
  },
  getDevInf(tid) {
    return call('201012', { tid: tid || session.tid || '' });
  },
  mapStatus: mapDevice,
  getDevMeta,
  decodeAircond,
  fetchStatus,
  liveCar,
  fetchExtras,
  fixTime,
  decodeVst,
  statusFlags,
  control,
  wgs2gcj,
  gcj2wgs,
  fenceList,
  fenceAddCircle,
  fenceDel,
  uuid32,
  trackQuery,
  haversine,
  CMD,
  SETTING_FIELDS,
  readSettings,
  roleBitOn,
  dinfoBit,
  dinfoRaw,
  diagDevKeys,
  setSetting,
  washState,
  washSet,
  moduleMap,
  addModule,
  setPlate,
  setVehicleInfo,
  getCarState,
  readAir,
  readAirP,
  parseAirHex,
  airTempCode,
  acQuery,
  saveAirCache,
  readAirCache,
  setAirLive,
  getAirLive,
  getAirRaw,
  get lastAirResp() { return lastAirResp; },
  probeAir,
  parseAirHex,
  blePair,
  blePairRetry,
  blePke,
  acPower,
  acAc,
  acTemp,
  acFan,
  acAuto,
  acBoost,
  acDefog,
  acCycle,
  seatSet,
  seatCode,
  getAuthList,
  checkUpdate,
  videoLive,
  timerAdd,
  timerList,
  timerDel,
  addAuth,
  setAuthRole,
  delAuth,
  devRole,
  getStatus,
  saveStatus,
  configured() {
    return true;
  },
  getError() {
    return lastError;
  },
  getSession() {
    return session;
  },
  getDevices() {
    return devices;
  },
  findKeyDeep,
  curTid,
  savePlateCloud,
  syncPlateToCar,
  bumpPlateLocal,
  setDevName,
  loadPlateCloud,
  sendSmsCode,
  resetPwd,
  savePlate,
  avatarPush, avatarPull, avUrlOf,
  queuePlate, retryPlatePending, probeRange,
  onKicked,
  isKicked,
  clearKicked
};

};
__defs['ble']=function(module,exports,require){
/**
 * 蓝牙数据层（真实连接 YDKC 同款车机模块）
 *
 * 硬件信息来自原 App 逆向：
 *   服务  : 0000FFE0 / 0000FFF0
 *   写    : 0000FFE1 / 0000FFF4
 *   通知  : 0000FFE2 / 0000FFE3
 *
 * 说明：真实的电压 / 温度 / 车况字段是按车型分协议、且带 AES 加密的，
 * 帧结构需要对应的 BleXXX 协议类才能解。这里把"连接 + 收帧"做成真的，
 * parseFrame() 留出按车型解析的位置，对上协议后填进去即可。
 */

/** 每台车的车机不一样：第一次连上谁，就把谁记成“我的车机”，之后只认它 */
let carKey = '';
function setCarKey(k) { carKey = String(k || ''); }
function targetKey() { return 'kc_ble_target' + (carKey ? ':' + carKey : ''); }
function normMac(x) { return String(x || '').toUpperCase().replace(/[^0-9A-F]/g, ''); }
function isMac(x) { return normMac(x).length === 12; }
/** 微信把没有名字的广播显示成“未知设备”，按名字认设备会失效 —— 必须按 MAC 认 */
function cleanName(x) {
  const n = String(x || '').trim();
  if (!n || n === '未知设备' || n === '未知' || /^unknown/i.test(n)) return '';
  return n;
}
/** 本车 MAC 的几路来源：服务器下发 / 上次绑定记住的 / 本机实车兜底 */
/** 这台车机的地址指纹：首字节每次重启会变，后 5 段固定。
    尾段从服务器下发的地址里取，包里不写死。 */
function carSuffix() {
  try {
    const md = wx.getStorageSync('kc_devmeta') || {};
    const n = normMac(md.btMac || '');
    return n.length === 12 ? n.slice(2) : '';
  } catch (e) { return ''; }
}
function macIsCar(v) {
  const n = normMac(v);
  const sfx = carSuffix();
  return n.length === 12 && !!sfx && n.slice(2) === sfx;
}
function curCarTid() {
  try { return String((wx.getStorageSync('kc_devmeta') || {}).tid || '').toUpperCase(); } catch (e) { return ''; }
}
function myMacs() {
  const out = [];
  const push = function (v, force) {
    const n = normMac(v);
    if (n.length !== 12) return;
    if (!force && !macIsCar(n)) return;      // 不是这台车的地址（手机连过的音箱/别的模块）一律不认
    if (out.indexOf(n) < 0) out.push(n);
  };
  const tid = curCarTid();
  // 历史记录只在“同一台车”时才算本车，换车后不会连回旧车
  const sameCar = function (rec) { return !tid || !rec || !rec.tid || String(rec.tid).toUpperCase() === tid; };
  try { const m = wx.getStorageSync('kc_devmeta') || {}; push(m.btMac, true); } catch (e) {}
  // 原厂认的是“本车那条记录 + 车机名字”，不是写死的地址段：名字对得上就认
  const nameOk = function (rec) {
    if (!rec) return false;
    const nm = String(rec.name || rec.deviceName || '').toUpperCase();
    if (!nm) return false;
    let bn = '';
    try { bn = String((wx.getStorageSync('kc_devmeta') || {}).btName || '').toUpperCase().slice(0, 8); } catch (eN) {}
    const tid0 = curCarTid();
    return (!!bn && nm.indexOf(bn) >= 0) || (!!tid0 && nm.indexOf(tid0) >= 0);
  };
  try { const t = targetDevice() || {}; if (sameCar(t)) { push(t.mac); push(t.deviceId); if (nameOk(t)) push(t.mac || t.deviceId, true); } } catch (e) {}
  try { const l = wx.getStorageSync('kc_lastble') || {}; if (sameCar(l)) { push(l.deviceId); if (nameOk(l)) push(l.deviceId, true); } } catch (e) {}
  try { const b = wx.getStorageSync('kc_ble_mac') || {}; if (sameCar(b)) push(b.deviceId); } catch (e) {}
  return out;
}
function macIsMine(id) {
  const n = normMac(id);
  return n.length === 12 && myMacs().indexOf(n) >= 0;
}

function targetDevice() {
  try { return wx.getStorageSync(targetKey()) || null; } catch (e) { return null; }
}
function saveTarget(d) {
  try {
    if (!d || !d.deviceId) return;
    wx.setStorageSync(targetKey(), { deviceId: d.deviceId, name: d.name || '', mac: isMac(d.deviceId) ? d.deviceId : '', tid: curCarTid() });
  } catch (e) {}
}

const SERVICES = [
  '0000FFE0-0000-1000-8000-00805F9B34FB',
  '0000FFF0-0000-1000-8000-00805F9B34FB'
];
const WRITES = [
  '0000FFE1-0000-1000-8000-00805F9B34FB',
  '0000FFF4-0000-1000-8000-00805F9B34FB'
];
const NOTIFIES = [
  '0000FFE2-0000-1000-8000-00805F9B34FB',
  '0000FFE3-0000-1000-8000-00805F9B34FB'
];

const aes = require('./aes.js');

const state = {
  key: '',
  rand: '',
  mode: 0,
  seq: 0,
  ready: false,
  air: null,
  buf: '',
  connected: false,
  deviceId: '',
  deviceName: '',
  serviceId: '',
  writeId: '',
  notifyId: '',
  frames: 0,
  history: [],
  lastHex: '',
  lastAt: 0,
  diag: [],
  parsed: null,
  log: [],
  vst: '',
  st69: null
};

const listeners = [];

function wxp(fn, opts) {
  return new Promise((resolve, reject) => {
    fn(Object.assign({}, opts, { success: resolve, fail: reject }));
  });
}

function hex(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  }
  return s.toUpperCase();
}

/**
 * 按车型解析状态帧。对不上协议时返回 null，界面显示“—”，不编数据。
 * 已识别的通用字段（不同车型可按需扩展）：
 *   { volt: 12.6, inTemp: 26, speed: 0, locked: true }
 */
/* ---------- 原厂帧协议（BleYZ01 同款） ----------
 * 上行 40 个十六进制字符（20 字节）：
 *   FF 11/12 类型码 序号 载荷30 校验2
 *   11 = 用设备 btkey 加密，12 = 用握手随机数加密
 * 下行同结构，先按 11/12 解密再取字段。
 */

// 原厂是 String.format("%02X")，序号和校验都必须是【大写】十六进制：
// 车机校验是“把整帧字符按 ASCII 码累加”，发小写过去校验值就对不上，直接丢包不回。
function hex2(n) { return ((n < 16) ? '0' : '') + n.toString(16).toUpperCase(); }

/** 原厂校验：把整帧的十六进制字符按 ASCII 码相加，取低 8 位（不是按字节相加） */
function byteSum(str) {
  // 原厂 Hex.hex2char：两字符一字节，累加字节值取低 8 位。
  // 以前用 charCodeAt 累加（'F' 按 70 算），校验整帧就是错的
  let sum = 0;
  const t = String(str || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  for (let i = 0; i + 1 < t.length; i += 2) {
    sum += parseInt(t.substr(i, 2), 16);
  }
  return sum & 0xff;
}

function buildFrame(type, dataHex, plain) {
  state.seq = (state.seq + 1) & 0xff;
  const seqHex = hex2(state.seq);
  const typeHex = String(type || '00').replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(-2).padStart(2, '0');
  let payload = String(dataHex || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  while (payload.length < 30) payload += '0';
  payload = payload.substring(0, 30);          // 15 字节，补 0 截断

  // 明文帧 = 帧头 + 类型 + 序号 + 数据(15B)，校验按这串字符算
  const hdr = state.mode >= 3 ? 'FF12' : 'FF11';
  const plainFrame = (plain ? 'FF00' : hdr) + typeHex + seqHex + payload;
  const sum = hex2(byteSum(plainFrame));

  if (plain) return plainFrame + sum;

  // 密文 = AES(序号(1B) + 数据(15B))，正好 16 字节；帧 = 帧头 + 类型 + 密文 + 校验
  const key = state.mode >= 3 ? state.rand : ensureKey();
  if (!key) throw new Error('缺少配对密钥：服务器还没下发 btkey，回登录页重新登录一次');
  if (String(key).length < 32) throw new Error('配对密钥长度不对（' + String(key).length + ' 位）');
  const enc = aes.encryptECB(key, seqHex + payload);
  if (!enc) throw new Error('加密失败：数据长度不对（' + (seqHex + payload).length + ' 位十六进制）');
  return hdr + typeHex + enc + sum;
}

const TEMP_DICT = { '00': 'LO', '1D': '32', '1F': 'HI', '20': '16', '21': '16.5', '22': '17', '23': '17.5', '24': '15.5' };
function tempOf(code) {
  const c = parseInt(code, 16);
  if (isNaN(c)) return null;
  if (c >= 1 && c <= 0x1d) {
    const t = 18 + (c - 1) / 2;
    return (t % 1 ? t.toFixed(1) : String(t));
  }
  const d = TEMP_DICT[hex2(c).toUpperCase()];
  return d && d !== 'LO' && d !== 'HI' ? d : (d || null);
}

function decodeAir(hexBytes) {
  const h = String(hexBytes || '').replace(/[^0-9a-fA-F]/g, '');
  if (h.length < 6) return null;
  const b = [];
  for (let i = 0; i < 6; i++) b.push(parseInt(h.substr(i * 2, 2), 16));
  const bit = (x, n) => !!(x & (1 << n));
  // 0xDD / 0xFF / 0x00 = 本次未上报，不能按 0x3f 掩码解成 32℃
  const mk = function (x) {
    if (x === 0xdd || x === 0xff || x === 0x00) return null;
    return tempOf((x & 0x3f).toString(16));
  };
  const t1 = mk(b[2]);
  const t2 = mk(b[3]);
  return {
    sw: bit(b[0], 7) ? 1 : 0,
    ac: bit(b[0], 6) ? 1 : 0,
    cycle: bit(b[0], 5) ? 1 : 0,
    auto: bit(b[0], 3) ? 1 : 0,
    fanOn: bit(b[1], 7) ? 1 : 0,
    fanlevel: b[1] & 0x0f,
    fanHead: bit(b[1], 7) ? 1 : 0,   // 厂家定义：off5 吹脚 / off6 吹身 / off7 吹头
    fanBody: bit(b[1], 6) ? 1 : 0,
    fanFoot: bit(b[1], 5) ? 1 : 0,
    lfTemp: t1,
    rfTemp: t2,
    valid: t1 !== null || t2 !== null,
    raw: h.substring(0, 16).toUpperCase(),
    at: Date.now()
  };
}

/** 车机醒了就顺势要一次状态：收到任意帧（不是 69）后 5 秒内、且 45 秒没有 69，
 *  补发一条只读空调帧（303433）——这是车机刚被唤醒时最容易被回应的窗口 */
let _probeAt = 0;
function maybeProbe(type) {
  // 已关闭：收到非 69 帧就补发查询会打断车机自己的上报节奏，实测反而让开门状态更慢
  return;
  if (type === '69') return;
  if (Date.now() - _probeAt < 5000) return;
  if (!state.connected || !state.ready) return;
  if (state.st69 && Date.now() - state.st69.at < 45000) return;
  if (typeof window === 'undefined' || !window.__yzExec) return;
  _probeAt = Date.now();
  try { queryAir(); } catch (eP) {}
}

function onPacket(pkt) {
  let tp = '';
  try { tp = String(pkt || '').toUpperCase().replace(/[^0-9A-F]/g, '').substr(4, 2); } catch (e0) {}
  try { _onPacket(pkt); } catch (e1) {}
  try { maybeProbe(tp); } catch (e2) {}
}

function _onPacket(pkt) {
  let p = String(pkt || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (p.length < 8) return;
  const marker = p.substr(2, 2);
  let seqHex = '';
  let type = p.substr(4, 2);          // 原厂：类型码在明文帧头里，不加密
  let data = '';
  if (marker === '11' || marker === '12') {
    const body = p.substr(6, 32);
    const key = marker === '11' ? ensureKey() : state.rand;
    let dec = '';
    try { dec = aes.decryptECB(key, body); } catch (e) { dec = ''; }
    if (!dec || dec.length !== 32) {
      state.log.push({ t: Date.now(), mark: 'FF' + marker, seq: '--', type: type || '?', data: body, bad: 1 });
      if (state.log.length > 8) state.log.shift();
      return;
    }
    // 解密后：序号(2) + 数据(30)，正好 16 字节
    seqHex = dec.substr(0, 2);
    data = dec.substr(2);
  } else {
    // FF00 明文帧：帧头 + 类型 + 序号 + 数据(30) + 校验
    seqHex = p.substr(6, 2);
    data = p.substr(8, 30);
  }
  state.log.push({ t: Date.now(), mark: 'FF' + marker, seq: seqHex, type: type, data: data });
  if (state.log.length > 8) state.log.shift();

  // 原厂：33 = 握手/密钥交换；3E = 空调状态与控制回包；69 = 周期状态
  if (type === '33') {
    const k = (seqHex + String(data || '')).toUpperCase();
    if (k.length === 32) { state.rand = k; }
    state.mode = 3;
    state.ready = true;
    queryAir();
    return;
  }
  if (type === '3E') {
    const air = airFromPayload(data);
    if (air) { state.air = air; }
    return;
  }
  if (type === '69') {
    const st = parseStatus69(data);
    if (st) state.st69 = st;
    return;
  }
}

/**
 * 状态帧 69（原厂 BleYZ01.parserStatus69 的字段偏移）
 * data = 15 字节 / 30 hex：
 *   [0] 标志位   [1..3] 状态字 1-3   [4][5] 状态字 5/4（原厂调序）
 *   [6] 电压(×0.1V)  [7] 车速  [8][9] 油耗  [10..12] 里程  [13] 车温(-40)
 * vst = 状态1..3 + 状态5 + 状态4 + 上次的后 3 字节
 */
function parseStatus69(data) {
  const h = String(data || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  // 放宽到 12：只要带状态字就先解门窗，后面的电压/里程按实际长度能取多少取多少，
  // 不再“长度不够就整帧丢掉、界面什么都没有”
  if (h.length < 12) return null;
  const old = (state.vst && state.vst.length === 16) ? state.vst : '0000001000000000';
  const vst = (h.substr(2, 6) + h.substr(10, 2) + h.substr(8, 2) + old.substr(10, 6)).toUpperCase();
  // 状态字是 data[1]、data[2]、data[3]（原厂 parserStatus69：vst = msg[2..8] + ...，前面那个 data[0] 是帧标志，不是状态）。
  // 以前这里按 data[0]/data[1] 取，等于拿帧标志当状态字 —— 手刹/脚刹/门/锁全是从常量 0x02 里读出来的死值，
  // 所以“拉手刹不切换”。位定义照原厂 comm_ext.js：byte2 bit0=手刹、bit1=脚刹、bit2=空调、bit3=ACC、bit4=引擎、bit5=中控锁。
  const yz = (function () {
    const b0 = h.length >= 4 ? parseInt(h.substr(2, 2), 16) : NaN;
    const b1 = h.length >= 6 ? parseInt(h.substr(4, 2), 16) : NaN;
    const b2 = h.length >= 8 ? parseInt(h.substr(6, 2), 16) : NaN;
    if (!isFinite(b0) || !isFinite(b1) || !isFinite(b2)) return null;
    return {
      // 状态字（data[3]）与原厂 vcl_*/brk_* 一一对应
      hand: (b2 & 0x01) ? 1 : 0, foot: (b2 & 0x02) ? 1 : 0,
      air: (b2 & 0x04) ? 1 : 0, acc: (b2 & 0x08) ? 1 : 0,
      eng: (b2 & 0x10) ? 1 : 0, lock: (b2 & 0x20) ? 1 : 0,
      // 门在 data[1]：0x01 左前 0x02 左后 0x04 右前 0x08 右后 0x10 尾门
      lf: (b0 & 0x01) ? 1 : 0, lb: (b0 & 0x02) ? 1 : 0,
      rf: (b0 & 0x04) ? 1 : 0, rb: (b0 & 0x08) ? 1 : 0,
      trunk: (b0 & 0x10) ? 1 : 0,
      // 窗在 data[2]：0x01 左前 0x02 左后 0x04 右前 0x08 右后 0x10 天窗
      wlf: (b1 & 0x01) ? 1 : 0, wlb: (b1 & 0x02) ? 1 : 0,
      wrf: (b1 & 0x04) ? 1 : 0, wrb: (b1 & 0x08) ? 1 : 0,
      wtop: (b1 & 0x10) ? 1 : 0,
      bytes: { s1: b0, s2: b1, s3: b2 }
    };
  })();
  const n = (a, b) => (h.length >= b ? parseInt(h.substr(a, b - a), 16) : undefined);
  const st = {
    raw: h,
    vst: vst,
    volt: n(12, 14),
    speed: n(14, 16),
    fuel: n(16, 18),
    fuelAvg: n(18, 20),
    mileage: n(20, 26),
    // 车机没填这一格时发 0，减 40 就是 -40℃，当无效丢掉，别让界面显示 -40
    temp: (h.length >= 28 && n(26, 28) > 0) ? (n(26, 28) - 40) : undefined,
    yz: yz,                       // 原厂字节地图解出来的：脚刹/手刹/四门/尾箱/锁/着车
    at: Date.now()
  };
  state.vst = vst;
  return st;
}

function frameLog() {
  return (state.log || []).slice();
}

/** 空调回包：数据块里找一小段能解成「开关/风量/温度」的位图（原厂是 48 位 drole） */
function airFromPayload(data) {
  const h = String(data || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (!h) return null;
  // 先按整体前 4 字节试（多数固件把 aircond 帧放在数据块开头）
  const cand = [];
  cand.push(h.substr(0, 8));
  cand.push(h.substr(8, 8));
  cand.push(h.substr(16, 8));
  cand.push(h.substr(20, 8));
  for (let i = 0; i < cand.length; i++) {
    const a = decodeAir(cand[i]);
    if (a && a.valid) { a.from = 'ble'; return a; }
  }
  // 都不像就退回整段原始数据，交给页面显示，别再瞎猜
  return { raw: h, from: 'ble', valid: false, at: Date.now() };
}

const FRAME_TYPES = ['33', '34', '35', '39', '3A', '3B', '3C', '3D', '3E', '69', 'E0', '15', '30', '31', '32', 'CC'];

/** 找下一个帧头位置（从 from 起），没有就 -1 */
function nextHead(buf, from) {
  let best = -1;
  ['FF00', 'FF11', 'FF12', 'FF22'].forEach(function (h) {
    const i = buf.indexOf(h, from);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  });
  return best;
}

function feed(chunk) {
  state.buf = (state.buf + chunk).toUpperCase().replace(/[^0-9A-F]/g, '');
  let guard = 0;
  while (guard++ < 12) {
    const start = nextHead(state.buf, 0);
    if (start < 0) { if (state.buf.length > 80) state.buf = state.buf.slice(-40); return; }
    if (start > 0) state.buf = state.buf.substring(start);
    if (state.buf.length < 6) return;
    // 切出来的帧类型必须是已知的：错一位就会切到垃圾数据，靠这一步把窗口重新对齐
    if (FRAME_TYPES.indexOf(state.buf.substr(4, 2)) < 0) {
      state.buf = state.buf.substring(2);
      continue;
    }
    // 帧长不再写死 40：粘连/短帧都按“下一个帧头”来定，定不出来才用原厂的 40
    let need = 40;
    const nx = nextHead(state.buf, 6);
    if (nx >= 32 && nx <= 56) need = nx;
    if (state.buf.length < need) return;
    const pkt = state.buf.substring(0, need);
    state.buf = state.buf.substring(need);
    onPacket(pkt);
  }
}

function parseFrame(hexStr) { return decodeAir(hexStr); }

function emit() {
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch (e) {}
  });
}

function onState(fn) {
  listeners.push(fn);
  return function () {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

function getState() {
  return state;
}

async function openAdapter() {
  try {
    await wxp(wx.openBluetoothAdapter);
    return true;
  } catch (e) {
    return false;
  }
}

function startScan(onFound) {
  const push = function (d) {
    const name = d.name || d.localName || '';
    const uuids = (d.advertisServiceUUIDs || []).join(',').toUpperCase();
    const hit = uuids.indexOf('FFE0') >= 0 || uuids.indexOf('FFF0') >= 0 || uuids.indexOf('FFF1') >= 0 ||
      uuids.indexOf('FFF2') >= 0 || uuids.indexOf('FFF3') >= 0;
    // 车机模块有时不广播名字，只广播 FFE0/FFF0 服务；没名字但带这些服务的也收
    if (name || hit) onFound(d);
  };
  wx.onBluetoothDeviceFound((res) => {
    (res.devices || []).forEach(push);
  });
  // 不再按服务 UUID 过滤，先全量扫（过滤会把部分车机过滤掉），由上层按名字/服务挑选
  return wxp(wx.startBluetoothDevicesDiscovery, {
    allowDuplicatesKey: true,
    interval: 0
  }).catch(() => wxp(wx.startBluetoothDevicesDiscovery, { allowDuplicatesKey: true }));
}

/** 把系统里已缓存过的设备也吐出来（有些模块广播很稀，要等很久才出现一次） */
function cachedDevices() {
  return wxp(wx.getBluetoothDevices, {}).then((r) => r.devices || []).catch(() => []);
}

function stopScan() {
  return wxp(wx.stopBluetoothDevicesDiscovery).catch(() => {});
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** 安全取设备信息：灰度基础库的 getWindowInfo/getSystemInfoSync 可能返回 null */
function sysInfo() {
  try {
    if (typeof wx.getDeviceInfo === 'function') {
      const d = wx.getDeviceInfo();
      if (d && d.platform) return d;
    }
  } catch (e) {}
  try {
    const s = wx.getSystemInfoSync();
    if (s) return s;
  } catch (e) {}
  return {};
}

/** 判定是不是 iOS（iOS 没有 makeBluetoothPair，靠系统自动配对） */
function isiOS() {
  try {
    const s = sysInfo();
    return /ios/i.test(String(s.platform || '')) || /ios/i.test(String(s.system || ''));
  } catch (e) { return false; }
}

/** 连接前必须先停“发现设备”：安卓边扫边连几乎必失败（10003 / 10012） */
/** 查询这条链路是不是已经连着（安卓 already connect 的根因就是它） */
function linkState(deviceId) {
  return new Promise(function (res) {
    if (!wx.getBLEConnectionState) { res(false); return; }
    try {
      wx.getBLEConnectionState({
        deviceId: deviceId,
        success: function (r) { res(!!(r && r.connected)); },
        fail: function () { res(false); }
      });
    } catch (e) { res(false); }
  });
}

async function preConnect() {
  try { await wxp(wx.stopBluetoothDevicesDiscovery); } catch (e) {}
  await sleep(500);
}

/** 把微信的错误码翻成中文原因 */
function errText(e) {
  const code = (e && e.errCode) || 0;
  const map = {
    10000: '蓝牙模块还没初始化',
    10001: '手机蓝牙没打开',
    10002: '没有可用的蓝牙适配器',
    10003: '建连失败：车机已被别的手机或原厂App占着（先把原厂App彻底退出/后台划掉）',
    10006: '搜不到这台车机（走近一点、确认车辆通电）',
    10007: '这台设备没有对应服务',
    10008: '系统报错',
    10009: '手机系统太老，不支持低功耗蓝牙',
    10012: '连接超时：信号弱，或车机还在被占用',
    10013: '设备ID无效'
  };
  if (map[code]) return map[code] + '（' + code + '）';
  return ((e && (e.errMsg || e.message)) || '未知原因') + (code ? '（' + code + '）' : '');
}

/** 真机环境自检：模拟器没蓝牙、安卓没开定位搜不到设备 */
async function checkEnv() {
  try {
    const s = sysInfo();
    if (/devtools/i.test(String(s.platform || ''))) {
      return { ok: false, msg: '电脑上的模拟器没有蓝牙，必须用真机：点右上角「预览」，手机扫码打开' };
    }
    let locOk = true;
    try { const raw = wx.getSystemInfoSync(); if (raw && raw.locationEnabled === false) locOk = false; } catch (e) {}
    if (locOk === false && !isiOS()) {
      return { ok: false, msg: '安卓手机上要先把「定位」开关打开，不然搜不到车机蓝牙' };
    }
  } catch (e) {}
  try {
    await wxp(wx.openBluetoothAdapter);
  } catch (e) {
    return { ok: false, msg: '蓝牙没打开：' + errText(e) };
  }
  return { ok: true, msg: '' };
}

/**
 * 原厂 BleOF201：303457 在蓝牙通道里发 3F 01 00 00，然后 1 秒后 createBond()。
 * 走服务器隧道时车机来不及进配对模式，createBond 必被拒，所以配对必须走蓝牙直发。
 */
function pairStart() {
  if (!state.connected) return Promise.reject(new Error('还没连上车机'));
  if (!ensureKey()) return Promise.reject(new Error('缺配对密钥，回登录页重登一次'));
  // 原厂发这条不等握手回包，握不上也照发；这里最多补 3 秒，不卡流程
  return readyUp(2500).catch(function () { return false; }).then(function () {
    // 原厂 303457 就是 3F 010000（加密帧，此时握手已完成）；走原生单一发号器
    // 只有用户手动点「蓝牙手机配对」才发这条 3F；自动流程发它会把已经握好手的链路踢断
    if (window.__yzExec && bleValid()) return exec303('303457', { manual: 1 });
    return sendPacket('3F', '010000', true);
  });
}


/** 配对自检：有没有密钥、发了几条、车机回了几帧 */
function pairDiag() {
  return {
    key: (state.key || '').length >= 32 ? 1 : 0,
    sent: (state.history || []).filter((h) => String(h.h || '').charAt(0) === '>').length,
    got: (state.log || []).length,
    ready: !!state.ready,
    connected: !!state.connected
  };
}

/** 在原 App 里，连上设备后要再走一次“蓝牙手机配对”（303457）才算真正配对 */
async function connect(device, opts) {
  const _to = (opts && opts.to) || 7000;        // 单次建连超时
  const _tries = (opts && opts.tries) || 2;     // 建连重试次数
  state.deviceId = device.deviceId;
  state.deviceName = device.name || device.localName || '车机';
  state.diag = [];

  const log = (t) => { state.diag.push(t); };

  // 关键修复：连之前必须先停扫描，安卓边扫边连基本必失败
  await preConnect();
  let lastErr = null;
  if (window.__yzStart && ensureKey()) {
    // 原生接管（照原厂时序）：每次都是全新的连接，先 closeGatt 清掉系统缓存，
    // 不再信网页里那个“已连接”标记——之前那个假连接就是它，发包全打进了一条死链路。
    // 原厂 BleYZ01：只发一条 33 校验帧（seq 固定），收到应答前由原生按 3 秒周期重发同一条；
    // 重新握手一定要把会话状态清干净，否则会拿上一轮的随机数当密钥，车机直接不回。
    state.mode = 0; state.rand = ''; state.seq = 0;
    const frames = [buildFrame('33', '303030303030', false)];
    state.native = true;
    log('原生通道接管（' + frames.length + ' 帧）');
    try {
      await window.__yzStart({ deviceId: device.deviceId, frames: frames, service: 'FFE0', ch: 'FFE1', interval: 3000, key: ensureKey() || '' });
      log('原生已连上：服务/通知/首帧＋4 秒重发都在原生做');
    } catch (e) {
      state.native = false;
      log('原生连接失败：' + errText(e));
      throw new Error('连不上：' + errText(e));
    }
    try { wx.__connected = true; wx.__connId = device.deviceId; } catch (e) {}
    // 原生接管后链路是好的，但以前只标了 wx.__connected，网页这边的 state.connected 一直是 false，
    // 于是刷新走网络分支、蓝牙渲染全不生效 —— 这正是“关了网就没状态”的另一半原因
    state.connected = true;
    await sleep(500);
  } else {
  for (let attempt = 1; attempt <= _tries; attempt++) {
    await preConnect();
    // 已经连着的别再去建连：安卓会直接回 already connect(-1)，其实链路是好的
    const linked = await linkState(device.deviceId);
    if (linked) { log('本来就已连接，直接复用'); lastErr = null; break; }
    try {
      await wxp(wx.createBLEConnection, { deviceId: device.deviceId, timeout: _to });
      log('第' + attempt + '次连接成功');
      lastErr = null;
      break;
    } catch (e) {
      const t = errText(e);
      if (/already connect|errCode ?:?\s*-?1\b/i.test(t) || /已连接/.test(t)) {
        log('已连接（already connect），直接复用');
        lastErr = null;
        break;
      }
      lastErr = e;
      log('第' + attempt + '次失败：' + t);
      if (attempt >= _tries) break;
      // 重连前先把它断掉，否则第二次一定还是 already connect
      try { await wxp(wx.closeBLEConnection, { deviceId: device.deviceId }); } catch (e2) {}
      await sleep(400 * attempt);
    }
  }
  if (lastErr) throw new Error('连不上：' + errText(lastErr));
  await sleep(600);
  }

  const svc = await wxp(wx.getBLEDeviceServices, { deviceId: device.deviceId });
  const services = svc.services || [];
  log('服务 ' + services.map((x) => x.uuid.slice(4, 8)).join('/'));

  let service = null;
  let chars = [];
  for (const s of services) {
    let cs = [];
    try {
      const ch = await wxp(wx.getBLEDeviceCharacteristics, { deviceId: device.deviceId, serviceId: s.uuid });
      cs = ch.characteristics || [];
    } catch (e) { continue; }
    if (cs && cs.length) {
      if (!service) { service = s; chars = cs; }
      if (SERVICES.indexOf((s.uuid || '').toUpperCase()) >= 0) { service = s; chars = cs; break; }
    }
  }
  if (!service) throw new Error('这台设备没有可用的服务，不像控车模块');
  const isCarSvc = SERVICES.indexOf(String(service.uuid || '').toUpperCase()) >= 0 ||
    /FFE[0-9]/.test(String(service.uuid || '').toUpperCase());
  if (!isCarSvc) throw new Error('连到的是别的蓝牙设备（没有车机的 FFE0 通道），已放弃');

  state.serviceId = service.uuid;
  const list = chars;
  log('通道 ' + list.map((c) => c.uuid.slice(4, 8)).join('/'));

  const canWrite = (c) => (c.properties || {}).write || (c.properties || {}).writeNoResponse;
  const canNotify = (c) => (c.properties || {}).notify || (c.properties || {}).indicate;

  let wr = list.find((c) => WRITES.indexOf((c.uuid || '').toUpperCase()) >= 0 && canWrite(c));
  if (!wr) wr = list.find(canWrite);
  // 原厂监听的是 FFE2，微信里有的固件只把 notify 标在 FFE3 上——所以“全部能通知的都开”，一个不漏
  const nts = list.filter(canNotify);
  const pickNotify = function () {
    const pri = NOTIFIES.concat([WRITES[0]]);
    for (let i = 0; i < pri.length; i++) {
      const hit = nts.find((c) => (c.uuid || '').toUpperCase() === pri[i]);
      if (hit) return hit.uuid;
    }
    return nts[0].uuid;
  };

  state.services = services.map(function (sv) {
    return { uuid: sv.uuid, chars: (sv.uuid === service.uuid ? list : []).map(function (c) {
      const p0 = c.properties || {};
      return { uuid: c.uuid, w: !!(p0.write || p0.writeNoResponse), n: !!(p0.notify || p0.indicate), raw: JSON.stringify(p0) };
    }) };
  });
  state.chars = list.map(function (c) {
    const p = c.properties || {};
    return {
      uuid: String(c.uuid || '').toUpperCase(),
      short: String(c.uuid || '').toUpperCase().slice(4, 8),
      write: !!(p.write || p.writeNoResponse),
      noRsp: !!p.writeNoResponse,
      notify: !!(p.notify || p.indicate)
    };
  });
  if (wr) state.writeId = wr.uuid;
  // 原厂 YZ.1 配置里 noti 是空的 → 它直接对 ctrl=FFE1 这个特征开通知；
  // 有的车机只把 notify 属性标在 FFE2/FFE3 上，所以“能开的全开 + FFE1 强制再试一次”，
  // 谁真能回包就由谁来收（上一版只开了一个 FFE3，结果车机的回包一帧都收不到）。
  const wantNotify = nts.map((x) => x.uuid);
  if (wantNotify.indexOf(WRITES[0]) < 0) wantNotify.unshift(WRITES[0]);
  const opened = [];
  for (const u of wantNotify) {
    try {
      await wxp(wx.notifyBLECharacteristicValueChange, {
        deviceId: state.deviceId,
        serviceId: state.serviceId,
        characteristicId: u,
        state: true
      });
      opened.push(u);
    } catch (e) {
      log('开通知失败 ' + short16(u) + '：' + errText(e));
    }
  }
  state.notifyId = opened.indexOf(WRITES[0]) >= 0 ? WRITES[0] : (opened[0] || wantNotify[0] || '');
  log('已开通知 ' + opened.map(short16).join('/'));

  saveLast({ deviceId: state.deviceId, name: device.name || state.deviceName || '' });
  saveTarget({ deviceId: state.deviceId, name: device.name || state.deviceName || '' });
  state.connected = true;
  state.mode = 0;
  state.ready = false;
  state.buf = '';
  state.manualClose = false;
  watchLink();
  log('已开启数据回传');
  emit();
  if (!state.native && ensureKey()) {
    try {
      for (let i = 1; i <= 6; i++) {
        await handshake();
        log('已发起握手（第' + i + '次）');
        await sleep(700);
        if (state.ready) break;
      }
      log(state.ready ? '车机已回应握手' : '车机没回应握手');
    } catch (e) {
      log('握手失败：' + ((e && e.message) || ''));
    }
  }
  return state;
}

function bindNotify() {
  if (state._nb) return;
  state._nb = 1;
  wx.onBLECharacteristicValueChange((res) => {
    const h = hex(res.value);
    const nowMs = Date.now();
    if (state.lastAt) state.gap = nowMs - state.lastAt;   // 相邻两帧的真实间隔，用来判断慢在车机还是慢在界面
    state.frames += 1;
    state.lastHex = h;
    state.lastAt = Date.now();
    state.history.push({ t: state.lastAt, h: h });
    if (state.history.length > 60) state.history.shift();
    feed(h);
    const p = parseFrame(h);
    if (p) state.parsed = Object.assign({}, state.parsed, p);
    emit();
  });
  wx.onBLEConnectionStateChange((res) => {
    if (res.deviceId === state.deviceId && !res.connected) {
      state.connected = false;
      emit();
    }
  });
}

async function disconnect() {
  state.manualClose = true;
  if (state.deviceId) {
    await wxp(wx.closeBLEConnection, { deviceId: state.deviceId }).catch(() => {});
  }
  state.connected = false;
  state.frames = 0;
  state.history = [];
  state.lastHex = '';
  state.parsed = null;
  state.chars = [];
  emit();
}

/** 发送十六进制指令（控车用，协议对上后调用） */
async function send(hexStr) {
  if (!state.connected || !state.writeId) throw new Error('未连接');
  const arr = new Uint8Array(hexStr.replace(/\s/g, '').match(/../g).map((b) => parseInt(b, 16)));
  const buf = arr.buffer;
  return wxp(wx.writeBLECharacteristicValue, {
    deviceId: state.deviceId,
    serviceId: state.serviceId,
    characteristicId: state.writeId,
    value: buf
  });
}

/** 发一帧握手（会同时写到所有可写通道），等 4 秒看有没有回包 */
async function probeChannels() {
  if (!state.connected) throw new Error('未连接');
  state.ready = false;
  const log2 = [];
  try {
    await sendPacket('33', '303030303030', false);
    log2.push('已发（写通道见抓帧 @ 标记）');
  } catch (e) {
    log2.push('写失败：' + ((e && e.message) || ''));
    return { ok: false, channel: '', log: log2 };
  }
  for (let i = 0; i < 10; i++) {
    await sleep(400);
    if (state.ready) break;
  }
  if (state.ready) {
    log2.push('收到回包✔ 监听通道 ' + String(state.notifyId || '').slice(4, 8));
    return { ok: true, channel: String(state.notifyId || '').slice(4, 8), log: log2 };
  }
  log2.push('4 秒内没有回包');
  return { ok: false, channel: '', log: log2 };
}

/* ---------- 系统级配对（原厂 createBond 那一步） ----------
 * 原厂 App 靠 createBond() 在手机系统里写一条配对记录，
 * 系统「设置→蓝牙」里出现「设备号」后，车机才会认这台手机做无感解锁。
 * 微信的 wx.makeBluetoothPair 在这台车上被安卓拒绝（“该设备不允许配对”），
 * 所以小程序不再发起配对，只负责读状态；要写记录由用户到系统蓝牙页配一次。
 */

// pin 用 Base64：0000 / 1234 / 123456 / 8888
 // 微信要求 pin 传 Base64。原厂那套是「收到配对请求后自动确认 + 自动填密码」，
 // 密码就是车机的配对密钥（btkey 末尾 6 位，页面「配对密钥 已获取 …005529」就是它）。
function b64(s) {
  const str = String(s || '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  const bytes = [];
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b2 = bytes[i + 1], c = bytes[i + 2];
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | ((b2 === undefined ? 0 : b2) >> 4)];
    out += b2 === undefined ? '=' : chars[((b2 & 15) << 2) | ((c === undefined ? 0 : c) >> 6)];
    out += c === undefined ? '=' : chars[c & 63];
  }
  return out;
}

function pairPins(userPwd) {
  const out = [];
  if (userPwd && String(userPwd).length >= 4) {
    const e = b64(String(userPwd));
    if (out.indexOf(e) < 0) out.push(e);
  }
  try {
    const meta = wx.getStorageSync('kc_devmeta') || {};
    const btkey = String(meta.btkey || '').toUpperCase().replace(/[^0-9A-F]/g, '');
    if (btkey.length >= 6) {
      out.push(b64(btkey.slice(-6)));          // 例如 005529
      out.push(b64(btkey.slice(-4)));          // 5529
      out.push(b64(btkey.slice(-8, -2)));      // 逆推一档，防末尾校验位
    }
  } catch (e) {}
  ['005529', '5529', '0000', '1234', '123456', '8888'].forEach(function (v) {
    const e = b64(v);
    if (out.indexOf(e) < 0) out.push(e);
  });
  return out;
}

function bondTo(deviceId, pin) {
  if (typeof window.__bondDevice !== 'function') return Promise.resolve({ state: -1, msg: 'no-bridge' });
  return window.__bondDevice(deviceId, pin || '');
}

function openBtSettings() {
  if (typeof window.__openBtSettings !== 'function') return Promise.resolve({});
  return window.__openBtSettings();
}

function openLocationSettings() {
  if (typeof window.__openLocationSettings === 'function') return window.__openLocationSettings();
  return Promise.resolve({});
}

function openAppSettings() {
  if (typeof window.__openAppSettings === 'function') return window.__openAppSettings();
  return Promise.resolve({});
}

function unpairDevice(deviceId) {
  if (typeof window.__unpairDevice !== 'function') return Promise.resolve({ ok: false });
  return window.__unpairDevice(deviceId);
}

function bondStateOf(deviceId) {
  if (typeof window.__bondState !== 'function') return Promise.resolve({ state: -1 });
  return window.__bondState(deviceId);
}

function isPaired(deviceId) {
  if (!wx.isBluetoothDevicePaired) return Promise.resolve(null);
  return wxp(wx.isBluetoothDevicePaired, { deviceId: deviceId })
    .then(function (r) { return !!r.isPaired; })
    .catch(function () { return null; });
}

/** 服务器下发的配对码：devmeta.btkey 末尾 6 位（例如 005529），原厂就是拿它自动填，不让人输 */
function autoPin() {
  try {
    const meta = wx.getStorageSync('kc_devmeta') || {};
    const btkey = String(meta.btkey || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
    if (btkey.length >= 6) return btkey.slice(-6);
  } catch (e) {}
  return '';
}





/**
 * 直接连上本车（这是原厂 App 真正在用的路径：GATT 直连 + 握手）。
 * 配对不是前提条件：连上就能控车；本模块不再发起任何系统配对。
 */
async function connectMine(deviceId, name) {
  if (isiOS()) { /* 苹果无需配对，直连 */ }
  // 不再先断开：车机在配对模式下会拒绝新连接，断开重连必失败。原生侧会复用已有连接。

  let lastErr = null;
  for (let i = 0; i < 2; i++) {
    if (i) { await sleep(700); try { await wxp(wx.closeBLEConnection, { deviceId: deviceId }); } catch (e) {} state.connected = false; await sleep(400); }
    try {
      await connect({ deviceId: deviceId, name: name || '' });
      try { if (ensureKey()) await handshake(); } catch (e) {}
      try { saveTarget({ deviceId: deviceId, name: name || '' }); } catch (e) {}
      try { wx.setStorageSync('kc_ble_mac', { deviceId: deviceId, name: name || '', tid: curCarTid() }); } catch (e) {}
      if (isMac(deviceId)) bindMyMac(deviceId, name);
      return { ok: true, deviceId: deviceId };
    } catch (e) { lastErr = e; }
  }
  // 不再兜底发起系统配对：安卓会回“该设备不允许配对”并弹系统提示，反而干扰连接。
  // 需要系统记录时，走页面「写进手机蓝牙」跳到系统蓝牙页手动配一次。
  return { ok: false, err: errText(lastErr || {}) };
}



/** 配对密钥存在本地 kc_devmeta.btkey 里，换页面或重进小程序后 state.key 会丢，这里自动捞回来 */
function ensureKey() {
  if (state.key && state.key.length >= 32) return state.key;
  try {
    const meta = wx.getStorageSync('kc_devmeta') || {};
    const k = String(meta.btkey || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (k.length >= 32) { state.key = k; return k; }
  } catch (e) {}
  return state.key || '';
}


/** 打开系统蓝牙设置（让用户可以手动配对） */
function openSysBt() {
  if (wx.openSystemBluetoothSetting) {
    wx.openSystemBluetoothSetting({});
    return true;
  }
  wx.showModal({
    title: '手动配对',
    content: '请到手机「设置」→「蓝牙」，搜到车机那台设备（名字一般为数字串），点它配对。',
    showCancel: false
  });
  return false;
}

/** 上次连上的车机（安卓拿到的 deviceId 就是 MAC，可以直接连，不用重新扫） */
function saveLast(d) {
  try {
    const old = wx.getStorageSync('kc_lastble') || {};
    wx.setStorageSync('kc_lastble', {
      deviceId: d.deviceId || old.deviceId || '',
      name: d.name || old.name || '',
      tid: curCarTid(),
      at: Date.now()
    });
  } catch (e) {}
}

function lastDevice() {
  try { return wx.getStorageSync('kc_lastble') || null; } catch (e) { return null; }
}

function forgetDevice() {
  try { wx.removeStorageSync('kc_lastble'); } catch (e) {}
}

/** 换车/换模块：清掉“我的车机”，下次重新认 */
function clearTarget() {
  try {
    wx.removeStorageSync(targetKey());
    wx.removeStorageSync('kc_lastble');
  } catch (e) {}
}

function channelInfo() {
  return { chars: state.chars || [], notifyId: state.notifyId, writeId: state.writeId };
}

function setKey(keyHex) {
  state.key = String(keyHex || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  return state.key.length >= 32;
}

/** 按原厂逻辑握手：33 号指令发 000000，回包拿到随机数后切 FF12 加密 */
async function handshake() {
  state.mode = 0;
  state.ready = false;
  state.rand = '';
  state.buf = '';
  if (!ensureKey()) throw new Error('缺少配对密钥：服务器还没下发 btkey，回登录页重新登录一次');
  return sendPacket('33', '303030303030', false);
}

async function sendPacket(type, dataHex, plain, needAck) {
  if (!state.connected) throw new Error('未连接');
  const frame = buildFrame(type, dataHex, !!plain);
  if (!state.history) state.history = [];
  state.lastHex = frame;
  // 原厂只写 FFE1。以前为兼容不同固件“所有可写通道各发一遍”，
  // 车机会收到重复帧并按异常丢弃，握手就永远不回——所以只在主通道失败时退备。
  const prefUuid = (WRITES.filter((u) => (state.chars || []).some((c) => c.uuid === u && c.write))[0]) ||
    ((state.chars || []).filter((c) => c.write)[0] || {}).uuid || state.writeId;
  let ok = 0;
  let lastErr = null;
  const tryWrite = async function (id) {
    if (!id) return false;
    try {
      await writeTo(id, frame);
      ok += 1;
      state.writeId = id;
      state.history.push({ t: Date.now(), h: '>' + frame + ' @' + id.slice(4, 8) });
      return true;
    } catch (e) {
      lastErr = e;
      state.history.push({ t: Date.now(), h: '!写失败' + id.slice(4, 8) + ' ' + ((e && e.errCode) || '') });
      return false;
    }
  };
  if (!(await tryWrite(prefUuid))) {
    const alts = (state.chars || []).filter((c) => c.write && c.uuid !== prefUuid).map((c) => c.uuid);
    for (const id of alts) {
      if (await tryWrite(id)) break;
    }
  }
  if (state.history.length > 60) state.history.splice(0, state.history.length - 60);
  emit();
  if (!ok) throw (lastErr || new Error('写不进去（设备拒绝写入）'));
  // 控车指令必须“车机回包”才算真送到；只写进去不算，否则界面报成功而车没动
  if (needAck) {
    const f0 = state.frames || 0;
    let rx0 = 0;
    // 只认 3A 应答的计数：69 是车机周期性状态帧，拿它当“回包”会假成功
    try { if (window.__yzState) rx0 = Number((await window.__yzState() || {}).ack3a || 0); } catch (e) {}
    const t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      if ((state.frames || 0) > f0) return true;
      // 通知是原生订阅的，网页可能一帧都收不到：这里同时看原生那边的收帧计数，
      // 不然车机明明回了 3A 应答，界面还在报“车机没回包”
      try {
        if (window.__yzState) {
          const ys = await window.__yzState();
          if (Number(ys && ys.ack3a || 0) > rx0) return true;
        }
      } catch (e) {}
      await sleep(100);
    }
    throw new Error('车机没应答（帧已写入，车机没回包）');
  }
  return true;
}

let _lastWriteAt = 0;
/** 写一帧：原厂 sendCfg 两帧之间至少隔 60ms，安卓连写太快会直接拒绝写 */
function writeTo(characteristicId, hexStr) {
  const arr = new Uint8Array(hexStr.replace(/\s/g, '').match(/../g).map((b) => parseInt(b, 16)));
  const buf = arr.buffer;
  const pack = { deviceId: state.deviceId, serviceId: state.serviceId, characteristicId: characteristicId, value: buf };
  return (async function () {
    const gap = 60 - (Date.now() - _lastWriteAt);
    if (gap > 0) await sleep(gap);
    // 有响应写 → 默认 → 无响应写，三种都试（不同固件认的不一样）
    const tries = [
      Object.assign({}, pack, { writeType: 'write' }),
      pack,
      Object.assign({}, pack, { writeType: 'writeNoResponse' })
    ];
    let last = null;
    for (const p of tries) {
      try { await wxp(wx.writeBLECharacteristicValue, p); _lastWriteAt = Date.now(); return; }
      catch (e) { last = e; await sleep(120); }
    }
    throw last || new Error('写不进去');
  })();
}

/* ---------- 控车指令（原厂 BleYZ01.getCmd 的 3A 通道） ----------
 * 303110 上锁       → 3A 00010000（静音上锁 00800000）
 * 303115 开锁       → 3A 01000000（静音开锁 80000000）
 * 303130 开尾箱     → 3A 08000000
 * 303131 关尾箱     → 3A 00080000
 * 303101 寻车       → 3A 00000100
 * 303120 启动       → 3A 02000000
 * 303125 熄火       → 3A 00020000
 * 303133 开窗       → 3A 04000000
 * 303132 关窗       → 3A 00040000
 */
function cmdLock(mute) { return sendPacket('3A', mute ? '00800000' : '00010000', false, true); }
function cmdUnlock(mute) { return sendPacket('3A', mute ? '80000000' : '01000000', false, true); }
function cmdTrunk(close) { return sendPacket('3A', close ? '00080000' : '08000000', false, true); }
function cmdFind() { return sendPacket('3A', '00000100', false); }
function cmdEngine(on) { return sendPacket('3A', on ? '0200001E1E' : '00020000', false, true); }
function cmdWindow(open) { return sendPacket('3A', open ? '04000000' : '00040000', false); }

/** 明文兜底：不少固件允许不握手直接发明文 3A，密钥失效时这条还能用 */
const PLAIN_CMD = {
  // 303110=00010000 上锁 / 303115=01000000 开锁 / 303130=08000000 尾门开 / 303131=00080000 尾门关
  // 303133=04000000 开窗 / 303132=00040000 关窗
  unlock: '01000000', lock: '00010000', trunk: '08000000', trunkClose: '00080000',
  find: '00000100', engineOn: '0200001E1E', engineOff: '00020000',
  windowOpen: '04000000', windowClose: '00040000'
};
async function controlPlain(name) {
  if (!state.connected) throw new Error('蓝牙没连上车机');
  const d = PLAIN_CMD[name];
  if (!d) throw new Error('这条指令没有明文兜底');
  await sendPacket('3A', d, true, true);
  return true;
}

/** 发控车指令前确保已握手（未握手就先补一次握手） */
/** 反复握手直到车机应答，最长等 ms 毫秒（车机唤醒慢，原来只等 2.4 秒太短） */
/** 服务器给的 btkey 可能是整串，也可能车机只用其中 16 字节；挨个试，对上哪个就锁哪个 */
function keyList() {
  const raw = String(state.key || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  const out = [];
  const add = function (x) { if (x && x.length >= 32 && out.indexOf(x) < 0) out.push(x); };
  add(raw);
  if (raw.length > 32) { add(raw.slice(0, 32)); add(raw.slice(-32)); }
  return out;
}

async function readyUp(ms) {
  if (!state.connected) return false;
  if (state.ready) return true;
  const t0 = Date.now();
  const budget = ms || 10000;
  const keys = keyList();
  const first = state.key;
  let i = 0;
  let plainDone = false;
  while (Date.now() - t0 < budget) {
    if (!state.connected) return false;
    if (keys.length) state.key = keys[Math.min(i, keys.length - 1)];
    state.mode = 0; state.rand = ''; state.buf = '';
    try { await handshake(); } catch (e) {}
    for (let j = 0; j < 4; j++) {
      await sleep(350);
      if (state.ready) return true;
    }
    if (i < keys.length - 1) { i += 1; continue; }
    // 原厂从不发明文 33（btencode 恒为 true），这帧多余且会让车机判异常，已去掉
    break;
  }
  if (!state.ready) state.key = first;
  return !!state.ready;
}

/* ================= 原厂全指令路由（BleYZ01.getCmd(TreeNode) 的 303 码表） =================
 * 东风本田那层原生蓝牙的能力：303xxx 指令码不走服务器，直接由本地蓝牙发出。
 * 这里只做“哪些码能走蓝牙”的白名单 + 原生 yzExec 转发，组帧/加密/序号全在原生。
 */
const BLE_CODES = {
  '303110': 1, '303111': 1, '303115': 1, '303116': 1, '303119': 1,
  '303132': 1, '303133': 1, '303130': 1, '303131': 1,
  '303101': 1, '303103': 1,
  '303120': 1, '303121': 1, '303122': 1,
  '303124': 1, '303125': 1, '303126': 1, '303127': 1,
  '303432': 1, '303433': 1,
  '303112': 1, '303113': 1, '303117': 1, '303118': 1,
  '303167': 1, '303168': 1, '303457': 1, '303463': 1,
  '303461': 1, '303337': 1,
  '303399': 1, '303420': 1, '303402': 1
};

function canBle(code) {
  const c = String(code || '').toUpperCase();
  if (BLE_CODES[c]) return true;
  return /^3032[0-9A-F]{2}$/.test(c);      // 3032xx 整段 = 空气净化(3B)
}

/** 只有“连着 + 33 握手过了 + 原生通道”才允许抢在服务器前面发 */
function bleValid() {
  return !!(state.connected && state.ready && state.native);
}

/** 走本地蓝牙发 303xxx；group 决定成功口径 */
function exec303(code, keys) {
  if (!window.__yzExec) return Promise.reject(new Error('当前环境没有原生蓝牙通道'));
  const c = String(code || '').toUpperCase();
  // 303461(PKE 参数)/303463(34 保活) 在原厂是 FF00 明文帧，不要求 33 握手完成；
  // 之前一律卡 ready，进页读参数时被 JS 门禁挡掉，表现就是“连着却什么都没发出去”
  const needReady = !(c === '303461' || c === '303463');
  if (!state.connected || !state.native) return Promise.reject(new Error('蓝牙没连上'));
  if (needReady && !state.ready) return Promise.reject(new Error('蓝牙通道没就绪'));
  // E0 多帧（数据块读/写、固件版本）走单独的原生通道，回包要按包号拼
  if (c === '303420' || c === '303402') {
    if (!window.__yzSwap) return Promise.reject(new Error('当前环境没有多帧通道'));
    return window.__yzSwap(c, keys || {});
  }
  return window.__yzExec(c, keys || {});
}

/** 35 通道：AA55+长度+数据+校验（原厂 cmdMake，配钥匙/学习用） */
function make(dataHex) {
  if (!window.__yzMake) return Promise.reject(new Error('当前环境没有 35 通道'));
  return window.__yzMake(dataHex);
}

/* ---------- PKE（蓝牙近场钥匙）：303461 参数 + 39 信标，判定交给车机模块 ---------- */
const PKE_DEF = { btpke: 1, btpkerate: 2, rssi_unlock: 60, rssi_lock: 75, key_303130: 0, key_powdey: 0 };
const pke = { on: false, cfg: null, at: 0, rssi: 0 };

function pkeCfg() { return Object.assign({}, PKE_DEF, pke.cfg || {}); }

/** 开 PKE：先写 303461 参数，再按原厂 1s/2s 补发 39 信标（锁车/解锁/摇一摇三档都下发） */
async function pkeArm(cfg) {
  if (!bleValid()) throw new Error('蓝牙没握手完成，先连上再开 PKE');
  const c = Object.assign({}, PKE_DEF, cfg || {});
  await exec303('303461', {
    operator: '1', btpke: c.btpke, btpkerate: c.btpkerate,
    rssi_unlock: c.rssi_unlock, rssi_lock: c.rssi_lock,
    key_303130: c.key_303130, key_powdey: c.key_powdey
  });
  const codes = ['303112', '303117', '303119'];   // 锁 / 解锁 / 摇一摇 的信标帧
  for (let i = 0; i < codes.length; i++) {
    let r = null;
    try { r = await exec303(codes[i], {}); } catch (e) { r = null; }
    const f = r && r.frame;
    if (f) {
      // 原厂 BleYZ01 对 303119/112/117 是按 1s、2s 原样重发同一帧（不重新组帧、不动序号）
      await sleep(1000);
      try { await window.__yzWrite(f); } catch (e) {}
      await sleep(1000);
      try { await window.__yzWrite(f); } catch (e) {}
    }
  }
  pke.on = true; pke.cfg = c; pke.at = Date.now();
  return { ok: true, cfg: c };
}

/** 关 PKE：303461 写 btpke=0（车机模块自己退出近场判定） */
async function pkeDisarm() {
  const c = pkeCfg();
  const r = await exec303('303461', {
    operator: '1', btpke: 0, btpkerate: c.btpkerate,
    rssi_unlock: c.rssi_unlock, rssi_lock: c.rssi_lock,
    key_303130: c.key_303130, key_powdey: c.key_powdey
  });
  pke.on = false; pke.at = Date.now();
  return r;
}

function pkeStatus() {
  return { on: pke.on, cfg: pkeCfg(), rssi: pke.rssi, at: pke.at };
}

/** 车机一直空闲 8 秒会休眠；PKE 开着时用 34 把会话拽住（原生也会补，这里是双保险） */
function keepTouch() { return exec303('303463', {}).catch(function () { return null; }); }

/** 车机这类 BLE 模块多半要求链路加密（bond）后才处理透传写：
 *  没配对时写入在链路层被接受、应用层直接丢弃，表现就是“写成功、一帧不回”。 */
async function ensureBond() {
  const id = state.deviceId;
  if (!id) return false;
  let st = null;
  try { st = await window.__bondState(id); } catch (e) {}
  const bonded = !!(st && (st.state === 12 || st.bonded === true || st.bonded === 'true'));
  if (bonded) { state.diag.push('已配对（bond）'); return true; }
  state.diag.push('未配对，尝试 LE 配对');
  try {
    wx.showToast({ title: '如弹出配对请求，请点允许', icon: 'none', duration: 2500 });
    const withTimeout = function (pr, ms) {
      return Promise.race([pr, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('配对超时（可能没弹框或没点允许）')); }, ms); })]);
    };
    await withTimeout(window.__bondDevice(id, ''), 9000);
    state.diag.push('配对成功');
    await sleep(2000);
    return true;
  } catch (e) {
    state.diag.push('配对失败：' + ((e && e.message) || ''));
    return false;
  }
}

/** 车机到底认哪个写通道：可写的每条各发一帧 33，谁回了就记住谁 */
async function probeWrites() {
  const ws = (state.chars || []).filter((c) => c.write);
  if (!ws.length) { state.diag.push('没有可写特征'); return false; }
  const res = [];
  for (const c of ws) {
    let frame = '';
    try { frame = buildFrame('33', '303030303030', false); } catch (e) { res.push(c.short + '帧错'); continue; }
    try {
      await writeTo(c.uuid, frame);
      state.history.push({ t: Date.now(), h: '>' + frame + ' @' + c.short + '(探测)' });
      res.push(c.short + '写成功');
    } catch (e) {
      res.push(c.short + '写失败');
      state.history.push({ t: Date.now(), h: '!探测写失败' + c.short });
    }
    await sleep(380);
  }
  for (let i = 0; i < 12; i++) {
    await sleep(400);
    if (state.ready) break;
  }
  state.diag.push('多通道探测：' + res.join(' / ') + ' → 回包' + (state.ready ? '有' : '无'));
  emit();
  return !!state.ready;
}

/** 问一次原生通道：握手好了没；好了就把 33 应答喂给解析器取密钥 */
async function syncNativeReady() {
  try {
    if (!window.__yzState) return false;
    const ys = await window.__yzState();
    if (ys && Number(ys.hs)) {
      // 必须喂 33 那一帧（原生单独存了），last 往往是后面的 69 状态帧，解不出密钥
      if (ys.rand) { try { feed(String(ys.rand).toUpperCase()); } catch (e) {} }
      // 原生已经握好手、密钥在原生手里：JS 侧不用再自己解出 rand 才算就绪（以前解不出就一直等）
      state.ready = true; state.native = true; state.mode = 3;
      return true;
    }
  } catch (e) {}
  return false;
}

/** 原生链路是常驻的，网页可能刚重建/刷新过，state 里还是“没连上”。
 *  这里直接问原生要一份真实状态：否则控车会误判成“没连蓝牙”，掉进 30~45 秒的网络通道，
 *  表现就是“点了解锁/上锁一点反应都没有”。 */
function syncLinkFromNative() {
  try {
    if (!window.AndroidBle || !AndroidBle.linkInfo) return false;
    const li = JSON.parse(String(AndroidBle.linkInfo() || '{}'));
    if (!li || !Number(li.connected)) return false;
    state.connected = true;
    state.native = true;
    if (Number(li.hs)) state.ready = true;
    try { if (window.__kcLink) window.__kcLink(true, state.ready, state.deviceId, state.deviceName); } catch (e) {}
    return true;
  } catch (e) { return false; }
}

async function ensureReady() {
  syncLinkFromNative();
  if (!state.connected) throw new Error('蓝牙没连上车机');
  if (state.ready) return true;
  // 原生 YZ 通道自己完成了 33 握手，网页这边可能压根没收到 value 事件（通知是原生订阅的）。
  if (await syncNativeReady()) return true;
  // 原生接管时，握手只能由原生发（网页自己发 33 会和原生抢序号/密钥，车机直接丢帧）。
  // 所以原生模式下只轮询 + 让原生补一次握手，绝不再走网页 readyUp 那一套。
  if (state.native) {
    for (let i = 0; i < 6; i++) { await sleep(350); if (await syncNativeReady()) return true; }
    try { if (window.__yzHsNow) await window.__yzHsNow(); } catch (e) {}
    for (let i = 0; i < 8; i++) { await sleep(350); if (await syncNativeReady()) return true; }
    throw new Error('车机没回握手应答（蓝牙连着但通道没就绪）');
  }
  if (await readyUp(2500)) return true;

  // 这车机不允许系统配对（系统直接回「该设备不允许配对」），只能走应用层密钥握手。
  // 先发明文 303457 唤醒车机，再补一轮多密钥握手，最后把链路诊断一起抛出来。
  // 不再发 303457：车机收到会断开当前连接等新连接，一点就掉线。这里只补握手。
  if (await readyUp(4000)) return true;
  let d = {};
  try { d = pairDiag() || {}; } catch (e) {}
  throw new Error('车机没应答握手（发 ' + (d.sent || 0) + ' 帧 / 收 ' + (d.got || 0) + ' 帧）。' +
    ((d.got ? '车机有回包但对不上密钥，多半是服务器下发的 btkey 不是这台车的' :
      '车机一帧都没回，说明它没认这个写入通道或帧格式')));
}

async function control(name, arg) {
  await ensureReady();
  // 303 码表是唯一口径：原生 yzExec 按码组装帧（序号/密钥/加密/校验全在原生），
  // 网页这边的写字路径只留作非原生壳的兜底，绝不再和原生各发一套序号。
  const CODE = {
    lock: '303110', unlock: '303115', lockMute: '303110', unlockMute: '303115',
    trunk: '303130', trunkClose: '303131',
    find: '303101', panic: '303103',
    engineOn: '303120', engineOff: '303125',
    windowOpen: '303133', windowClose: '303132'
  };
  const code = CODE[name];
  if (!code) throw new Error('不认识的指令：' + name);
  if (window.__yzExec && bleValid()) {
    const keys = {};
    if ((name === 'lockMute' || name === 'unlockMute') || (arg && arg.mute)) keys.mode = '1';
    try {
      await exec303(code, keys);
      return true;
    } catch (eN) {
      const mN = (eN && eN.message) || '';
      if (mN) state.diag.push('原生控车失败：' + mN);
      emit();
      throw eN;      // 不再偷偷改走网页写帧：那条没有会话密钥，车机只会丢
    }
  }
  const run = {
    lock: () => cmdLock(false), unlock: () => cmdUnlock(false),
    trunk: () => cmdTrunk(false), trunkClose: () => cmdTrunk(true), find: () => cmdFind(),
    engineOn: () => cmdEngine(true), engineOff: () => cmdEngine(false),
    windowOpen: () => cmdWindow(true), windowClose: () => cmdWindow(false)
  }[name];
  if (!run) throw new Error('不认识的指令：' + name);
  try {
    return await run();
  } catch (e1) {
    // 加密帧（FF12+新密钥）车机没回包，就用明文 3A 再发一次：
    // 车机一直在回 FF00 69 明文状态帧，说明它明文通道是通的，这条能当“是不是密钥问题”的判据
    const m1 = (e1 && e1.message) || '加密帧没回包';
    try {
      await controlPlain(name);
      return { plain: true, first: m1 };
    } catch (e2) {
      throw new Error('加密帧：' + m1 + '；明文：' + ((e2 && e2.message) || '也没回包'));
    }
  }
}

/** 303433 空调状态：3E + 01 */function queryAir() {
  if (!state.connected || !state.ready) return Promise.resolve();
  if (window.__yzExec && bleValid()) return exec303('303433', {}).catch(() => {});
  return sendPacket('3E', '01', false).catch(() => {});
}

/** 303432 空调设置：3E + 02 + 两个字节 */
function setAir(data0, data1) {
  if (window.__yzExec && bleValid()) return exec303('303432', { data0: String(data0 || '00'), data1: String(data1 || '00') });
  return sendPacket('3E', '02' + String(data0 || '00') + String(data1 || '00'), false);
}

function getAir() { return state.air; }

/**
 * 走远了、车机断电会断连；回到范围内自动重连，不用手动点。
 * 注意：用户自己点“断开”时 state.manualClose=true，这里就不抢回。
 */
let linkWatching = false;
function watchLink() {
  if (linkWatching) return;
  linkWatching = true;
  try {
    wx.onBLEConnectionStateChange(function (res) {
      if (!res || res.deviceId !== state.deviceId) return;
      if (res.connected) {
        state.connected = true;
        // 自动重连不再震动：以前每连回一次就震一下，链路抖动时手机一直在震
        return;
      }
      if (state.manualClose) return;
      state.connected = false;
      // 总开关关了就别再自己连
      if (lsCfg('kc_bt_sw', '1') === '0' || lsCfg('kc_ble_off', '0') === '1') return;
      let tries = 0;
      const retry = function () {
        if (state.connected || state.manualClose) return;
        if (lsCfg('kc_bt_sw', '1') === '0' || lsCfg('kc_ble_off', '0') === '1') return;
        if (tries >= 5) return;
        tries += 1;
        autoConnect({ onlyLast: true }).then(function (r) {
          if (r && r.ok) return;
          setTimeout(retry, 3000 * tries);       // 3s / 6s / 9s / 12s / 15s 逐步放慢
        }).catch(function () { setTimeout(retry, 3000 * tries); });
      };
      setTimeout(retry, 3000);
    });
  } catch (e) {}
}

/**
 * 进小程序就自己连、自己握手 —— 目标：像原厂一样不用手动点。
 * 1) 先按上次的 deviceId 直接 createBLEConnection（安卓 deviceId 就是 MAC，跨启动不变）
 * 2) 连不上再扫一遍，按名字（设备号 / 63 开头）或 FFE0 服务找
 * 3) 连上后自动补一次握手（33 号），不需要用户再点
 */
/**
 * 车机身份由服务器下发（登录返回的 dev[0]：tid 设备号 + bt_name 蓝牙名），
 * 小程序只负责“按这个身份在附近找那台”，不再让用户自己绑/解绑。
 * opts: { scanMs, rounds, onlyLast, ident:{ tid, btName } }
 */

/** 读界面开关（wx.setStorageSync 存的是 localStorage['kc_'+key]，值是 JSON 字符串）。
 *  之前这里直接读 'kc_bt_sw'，键名少了前缀，导致“蓝牙开关关掉”根本拦不住自动连接。 */
function lsCfg(key, dft) {
  try {
    var v = localStorage.getItem('kc_' + key);
    if (v === null || v === undefined) v = localStorage.getItem(key);
    v = String(v === null || v === undefined ? '' : v).replace(/^"|"$/g, '').trim();
    return v || dft;
  } catch (e) { return dft; }
}

async function autoConnect(opts) { try { if (ble.stopScan) ble.stopScan(); } catch (e) {}
  const opt = opts || {};
  // 近场蓝牙功能已下线（数字钥匙页只剩洗车模式）：自动连接默认不再发起，避免后台空扫耗电
  // 默认允许自动连接：控车/PKE 全靠这条链路，之前默认“下线”导致打开 App 永远不自动连
  try { if (lsCfg('kc_ble_off', '0') === '1') return { ok: false, err: '蓝牙自动连接已关' }; } catch (e) {}
  try { if (lsCfg('kc_bt_sw', '1') === '0') return { ok: false, err: '蓝牙已关' }; } catch (e) {}
  if (state.connected) {
    try { if (ensureKey()) await handshake(); } catch (e) {}
    return { ok: true, reused: true, deviceId: state.deviceId, name: state.deviceName };
  }
  if (!(await openAdapter())) return { ok: false, err: '蓝牙没打开（手机上把蓝牙打开，并允许微信使用蓝牙）' };

  const ident = opt.ident || {};
  const tid = String(ident.tid || '').toUpperCase();
  const btName = String(ident.btName || '').toUpperCase();
  const wantName = btName.slice(0, 8);          // 服务器蓝牙名，前 8 位足够认
  const srvMac = String(ident.btMac || '').toUpperCase();
  const hasIdent = !!(tid || wantName || srvMac);

  // ① 服务器下发的 MAC：直接连（原厂 getBTMac(tid) → connect(mac)，根本不扫描）
  if (!isiOS() && isMac(srvMac)) {
    try {
      await connect({ deviceId: srvMac, name: btName || '' }, { to: 5000, tries: 1 });
      try { if (ensureKey()) await handshake(); } catch (e) {}
      return { ok: true, deviceId: srvMac, name: btName || '', why: '服务器MAC' };
    } catch (e) { /* 连不上再往下 */ }
  }

  // ①b 本车 MAC（已绑定/本机兜底）：照样直连，不等扫描
  if (!isiOS()) {
    const tried = normMac(srvMac);
    const macs = myMacs();
    for (let i = 0; i < macs.length; i++) {
      const mac = macs[i];
      if (!mac || mac === tried) continue;
      try {
        const v = mac.replace(/(.{2})(?=.)/g, '$1:');
        await connect({ deviceId: v, name: btName || '' }, { to: 5000, tries: 1 });
        try { if (ensureKey()) await handshake(); } catch (e) {}
        return { ok: true, deviceId: v, name: btName || '', why: '本车MAC' };
      } catch (e) { /* 试下一台 */ }
    }
  }

  // ①c 系统蓝牙里已配对的那台车机：手机和它连着时车机会停广播，扫描根本扫不到，
      // 只能用系统记下的地址直连（和原厂 BleConn 的做法一样：先看系统配对表，再连）
  if (!isiOS() && typeof window.__bondedList === 'function') {
    try {
      const bl = await window.__bondedList();
      const list = (bl && bl.list) || [];
      for (let bi = 0; bi < list.length; bi++) {
        const bd = list[bi] || {};
        const bm = String(bd.mac || '').toUpperCase();
        const bn = String(bd.name || '').toUpperCase();
        if (!bm) continue;
        const hit = (tid && bn.indexOf(tid) >= 0) ||
                    (wantName.length >= 6 && bn.indexOf(wantName) >= 0) ||
                    macIsCar(bm) ||
                    (!!srvMac && bm === srvMac.toUpperCase());
        if (!hit) continue;
        try {
          await connect({ deviceId: bm, name: bn || '' }, { to: 5000, tries: 1 });
          try { if (ensureKey()) await handshake(); } catch (e) {}
          return { ok: true, deviceId: bm, name: bn || '', why: '系统配对地址' };
        } catch (e) { /* 连不上再试下一台 / 最后扫描 */ }
      }
    } catch (e0) {}
  }

  // ② 本机上次连上的那台（MAC 直连，最快，跨启动有效）；换车后不认旧车的记录
  const last = lastDevice() || {};
  let lastOk = last.deviceId && (!last.tid || !curCarTid() || String(last.tid).toUpperCase() === curCarTid());
  const lastName = String(last.name || last.deviceName || '').toUpperCase();
  const lastByName = (wantName.length >= 6 && lastName.indexOf(wantName) >= 0) ||
                     (!!tid && lastName.indexOf(tid) >= 0);
  if (lastOk && !macIsCar(last.deviceId) && !lastByName) {
    lastOk = false;
    try { wx.removeStorageSync('kc_lastble'); } catch (e) {}   // 上次误连的别的设备，清掉
  }
  if (lastOk) {
    try {
      await connect({ deviceId: last.deviceId, name: last.name || '' }, { to: 5000, tries: 1 });
      try { if (ensureKey()) await handshake(); } catch (e) {}
      return { ok: true, deviceId: last.deviceId, name: last.name || '', local: true };
    } catch (e) { /* 直连失败，往下扫 */ }
  }

  const rounds = opt.onlyLast ? 1 : (opt.rounds || 3);
  let sawCount = 0;
  let ignored = 0;
  let weakFailed = 0;   // 疑似车机但没通过握手验身（多半是隔壁车的模块）
  let noKey = 0;        // 没拿到本车 btkey，连验身都做不了
  for (let r = 0; r < rounds; r++) {
    const scanned = [];
    try {
      await startScan(function (d) { scanned.push(d); });
      await sleep(opt.scanMs || 2600);   // 扫描窗口原来 4 秒，太长；车机广播很勤，2.6 秒足够，省下的时间就是“反应快”
      try { await stopScan(); } catch (e) {}
      const ds = await cachedDevices();
      (ds || []).forEach(function (d) { scanned.push(d); });
    } catch (e) {}
    sawCount = Math.max(sawCount, scanned.length);

    const cand = [];   // 强证据：MAC / 设备号 / 完整蓝牙名
    const weak = [];   // 弱证据：只有 FFE0 车机服务、原厂命名，可能是隔壁车的模块
    const add = function (arr, d, why) {
      if (!d || !d.deviceId) return;
      if (arr.some(function (c) { return c.deviceId === d.deviceId; })) return;
      arr.push({ deviceId: d.deviceId, name: cleanName(d.name || d.localName) || '', why: why });
    };
    scanned.forEach(function (d) {
      const nm = cleanName(d.name || d.localName || '').toUpperCase();
      const uu = ((d.advertisServiceUUIDs || []) || []).join(',').toUpperCase();
      // 第一优先：MAC 对上（这台车机广播不带名字，微信显示“未知设备”）
      if (macIsMine(d.deviceId)) return add(cand, d, 'MAC对上');
      if (tid && nm.indexOf(tid) >= 0) return add(cand, d, '设备号对上');
      // 蓝牙名至少 6 位才当强证据，避免服务器给的短前缀把别人的车也认进来
      if (wantName && wantName.length >= 6 && nm.indexOf(wantName) >= 0) return add(cand, d, '蓝牙名对上');
      // 原厂说明书第 3 条：连“63 开头…名称”的设备。这条是唯一允许猜的：
      // 只认 63 开头，而且必须握手验身通过才算本车（出厂默认密钥相同的别家模块会在验身这步被刷掉）。
      // B0xxxxxx / FFE0 服务 / YZ 那些一律不认 —— 之前就是它们把陌生模块连上了。
      if (/^63[0-9A-F]{4,}/.test(nm)) {
        add(weak, d, '63 开头（原厂说明的车机名）');
        weak[weak.length - 1].weak = true;
      } else {
        ignored += 1;
      }
    });

    // 强证据优先；没有强证据时，才退到“63 开头”的那台（必须握手验身）
    const final = cand.length ? cand : weak;

    for (let i = 0; i < final.length; i++) {
      const d = final[i];
      try {
        await connect({ deviceId: d.deviceId, name: d.name });
        if (d.weak) {
          // 弱证据必须通过“握手验身”：车机用本车 btkey 回包才算认对，隔壁车的模块会在这里被刷掉
          if (!ensureKey()) { noKey += 1; throw new Error('没有本车配对密钥，验不了身'); }
          await ensureReady();
        } else {
          try { if (ensureKey()) await handshake(); } catch (e) {}
        }
        return { ok: true, deviceId: d.deviceId, name: d.name, why: d.why };
      } catch (e) {
        if (d.weak) {
          weakFailed += 1;
          try { await wxp(wx.closeBLEConnection, { deviceId: d.deviceId }); } catch (e2) {}
        }
        continue;
      }
    }
    if (r < rounds - 1) await sleep(800);
  }
  const label = tid || wantName || '车机';
  return {
    ok: false,
    err: sawCount
      ? '没搜到你的车机「' + label + '」（已忽略 ' + ignored + ' 台无关设备' + (weakFailed ? '，另有 ' + weakFailed + ' 台疑似车机验身没通过' : '') + (noKey ? '；先回登录页重新登录，让服务器下发配对密钥' : '') + '）'
      : '没搜到「' + label + '」（车要通电，原厂 App 从后台划掉）'
  };
}

/** 手动把某台设备的 MAC 设成“我的车机”（列表里点“设为本车”时调用） */
function bindMyMac(mac, name) {
  const n = normMac(mac);
  if (n.length !== 12) return false;
  const v = n.replace(/(.{2})(?=.)/g, '$1:');
  try {
    const m = wx.getStorageSync('kc_devmeta') || {};
    m.btMac = v;
    if (name && cleanName(name)) m.btName = cleanName(name);
    m.at = Date.now();
    wx.setStorageSync('kc_devmeta', m);
  } catch (e) {}
  saveTarget({ deviceId: v, name: cleanName(name) || '' });
  return true;
}


/** 蓝牙诊断文本：连车后把所有收发帧拼成人能看的几行，用来判断卡在哪一步 */
function diagText() {
  const mm = (t) => { const d = new Date(t || Date.now()); const z = (n) => (n < 10 ? '0' : '') + n; return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); };
  const L = [];
  const k = ensureKey();
  L.push('驱动: YZ102 → BleYZ01（服务FFE0 / 读写FFE1 / AES-ECB / 33握手 / 3A指令）');
  L.push('连接: ' + (state.connected ? '已连' : '未连') + '  ' + (state.deviceName || '-') + '  ' + (state.deviceId || '-'));
  L.push('通道: 服务 ' + short16(state.serviceId) + '  写 ' + short16(state.writeId) + '  通知 ' + short16(state.notifyId));
  L.push('握手: ' + (state.mode >= 3 ? '成功(mode3)' : ('未成功(mode' + state.mode + ')')) + '  密钥 ' + (k ? (k.length + '位 ' + k.slice(0, 4) + '…' + k.slice(-4)) : '无'));
  L.push('收包: ' + (state.frames || 0) + ' 帧  最后发送: ' + (state.lastHex || '-'));
  L.push('--- 服务/特征 ---');
  ((state.services || [])).forEach(function (sv) {
    L.push(' ' + short16(sv.uuid) + ':' + ((sv.chars || []).map(function (c) { return short16(c.uuid) + (c.w ? 'W' : '') + (c.n ? 'N' : ''); }).join(' ')));
  });
  L.push('--- 步骤 ---');
  (state.diag || []).slice(-12).forEach(function (t) { L.push(' ' + t); });
  L.push('--- 最近收发 ---');
  (state.history || []).slice(-26).forEach(function (x) { L.push(mm(x.t) + ' ' + x.h); });
  if ((state.log || []).length) {
    L.push('--- 最近解析 ---');
    (state.log || []).slice(-8).forEach(function (x) {
      L.push(mm(x.t) + ' ' + x.mark + ' seq' + x.seq + ' type' + x.type + ' ' + (x.bad ? '解不开' : ('data ' + x.data)));
    });
  }
  if (!(state.history || []).length) L.push('（还没有收发记录：先点右上角蓝牙图标连上车）');
  return L.join('\n');
}
function short16(u) { const s = String(u || ''); return s.length >= 8 ? s.slice(4, 8).toUpperCase() : (s || '-'); }

// 模块一加载就把通知通道绑上：以前只有导出了 bindNotify 却没人调用，
// 车机回帧（含 69 状态帧）从来没进 feed，所以蓝牙模式下电压/温度/门窗永远是空的。
try { bindNotify(); } catch (e0) {
  setTimeout(function () { try { bindNotify(); } catch (e1) {} }, 0);
}

/* 原生链路状态回推（原厂是常驻 Service + 界面直接读状态，所以永远是“已连接”）。
   以前原生自己连上、握手成功了，网页这边 state.connected 还是 false：
   扫描页永远显示“未连接/未扫描到”，常驻轮询还以为没连上，每 8 秒再踢一脚去扫，
   把刚握好手的链路反复拆掉 —— 这就是“跟原厂还有很大区别”的来源。 */
try {
  window.__bleev = function (type, d) {
    d = d || {};
    try {
      if (type === 'link') {
        var on = Number(d.on || 0) === 1;
        if (d.deviceId) state.deviceId = String(d.deviceId);
        if (d.name) state.deviceName = String(d.name);
        state.connected = on;
        if (!on) { state.ready = false; state.rssi = 0; }
        else if (Number(d.hs || 0) === 1) { state.ready = true; state.native = true; }
        try { if (window.__kcLink) window.__kcLink(on, state.ready, state.deviceId, state.deviceName); } catch (e2) {}
      } else if (type === 'rssi') {
        state.rssi = Number(d.rssi || 0);
      }
    } catch (e) {}
  };
} catch (e0x) {}

module.exports = {
  setKey,
  autoPin,
  setCarKey,
  targetDevice,
  saveTarget,
  bindMyMac, macIsMine, cleanName,
  clearTarget,
  handshake,
  queryAir,
  setAir,
  getAir,
  frameLog,
  readyUp,
  pairDiag,
  diagText,
  probeWrites,
  ensureBond,
  sendPacket,
  ensureReady,
  controlPlain,
  control,
  canBle,
  bleValid,
  exec303,
  make,
  pkeArm,
  pkeDisarm,
  pkeStatus,
  keepTouch,
  pke,
  SERVICES,
  WRITES,
  NOTIFIES,
  state,
  getState,
  onState,
  openAdapter,
  startScan,
  stopScan,
  cachedDevices,
  probeChannels,
  channelInfo,
  lastDevice,
  autoConnect,
  forgetDevice,
  isPaired,
  bondTo,
  bondStateOf,
  unpairDevice,
  pairStart,
  openBtSettings,
  openLocationSettings,
  openAppSettings,
  connectMine,
  connect,
  checkEnv,
  ensureKey,
  macIsCar,
  openSysBt,
  buildFrame,
  feed,
  onPacket,
  errText,
  isiOS,
  preConnect,
  bindNotify,
  disconnect,
  send,
  parseFrame
};

};
__defs['ticker']=function(module,exports,require){
/**
 * 页面自动刷新节拍器
 * 用法：
 *   const tk = require('../../utils/ticker.js');
 *   onShow() { this._tk = tk.auto(this, 2000, () => this.refresh()); }
 *   onHide() { if (this._tk) this._tk.stop(); }
 *
 * 规矩：
 *   1. 同一时刻只允许跑一轮，上一轮没回来就跳过本轮（不会把请求堆起来）
 *   2. 页面隐藏/卸载立即停，不在后台偷偷跑
 *   3. fn 返回 Promise 时以它为准，否则按节拍留一个最短占用窗口
 */

function auto(page, ms, fn) {
  const t = { stopped: false, busy: false, timer: null };
  const gap = Math.max(600, Math.min(ms * 0.8, 2500));

  function onceGuard() {
    let released = false;
    return function () {
      if (released) return;
      released = true;
      t.busy = false;
    };
  }

  function tick() {
    if (t.stopped || t.busy) return;
    t.busy = true;
    const release = onceGuard();
    let ret = null;
    try { ret = fn(); } catch (e) { ret = null; }
    if (ret && typeof ret.then === 'function') {
      ret.then(release, release);
    } else {
      setTimeout(release, gap);      // 返回不了 Promise 就按节拍锁一小会儿
    }
    setTimeout(release, 12000);      // 兜底：万一有个请求永远不回，别把刷新卡死
  }

  t.timer = setInterval(tick, ms);
  t.stop = function () {
    t.stopped = true;
    if (t.timer) { clearInterval(t.timer); t.timer = null; }
  };
  t.start = function () {
    if (!t.stopped && t.timer) return;
    t.stopped = false;
    t.timer = setInterval(tick, ms);
  };
  t.tick = tick;
  return t;
}

module.exports = { auto: auto };

};
window.api=__req('api');window.ble=__req('ble');window.ticker=__req('ticker');
window.KCBle={
  exec303:function(c,k){return window.ble.exec303(c,k);},
  pkeArm:function(c){return window.ble.pkeArm(c);},
  pkeDisarm:function(){return window.ble.pkeDisarm();},
  pkeStatus:function(){return window.ble.pkeStatus();},
  keepTouch:function(){return window.ble.keepTouch();},
  canBle:function(c){return window.ble.canBle(c);},
  make:function(d){return window.ble.make(d);},
  valid:function(){return window.ble.bleValid();}
};
// 账号本直接挂到 window，切换账号页用（不依赖 api 模块的转发白名单）
window.KCAcct={
  list:window.api.accountList,
  switch:window.api.switchAccountLogin,
  current:function(){ try { return (wx.getStorageSync('kc_session')||{}).name||''; } catch(e) { return ''; } },
  logout:window.api.logout,
  clearAuto:window.api.clearAuto
};