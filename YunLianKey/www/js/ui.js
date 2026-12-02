/* APK 里的界面：登录 / 首页 / 空调 / 车况 / 蓝牙 */
(function () {
  'use strict';
  var api = window.api, ble = window.ble;
  var root = document.getElementById('root');
  var APP_VER = '1.0.1067';   // 三端统一版本号：发版时同步改这里
  var cur = '';
  // 页面导航栈：返回键/侧滑一律回上一级，不再一律跳首页
  var navStack = [];
  var timer = null;
  // want*：刚下发的目标值。车机执行要几十秒，这段时间里回读的还是旧帧，
  // 不能拿旧帧回写，否则数字会“点了跳一下再被打回原来的”，看起来就是反应慢。
  var ac = { on: false, temp: 22, fan: 0, acOn: false, autoOn: false, cycleOn: false,
             ready: false, boost: '', wantT: null, wantF: null, holdUntil: 0 };
  var busy = false;

  var THEMES = [
    { k: 'day', n: '经典白', c: 'linear-gradient(135deg,#f4f8fd,#cfdef2)' },
    { k: 'night', n: '深夜黑', c: 'linear-gradient(135deg,#2a3648,#0c1320)' },
    { k: 'blue', n: '海洋蓝', c: 'linear-gradient(135deg,#1d64b8,#08203f)' },
    { k: 'green', n: '森林绿', c: 'linear-gradient(135deg,#eef9f3,#b9ddc9)' },
    { k: 'pink', n: '樱粉', c: 'linear-gradient(135deg,#fdf3f7,#f0c9d9)' },
    { k: 'orange', n: '落日橙', c: 'linear-gradient(135deg,#fff6ec,#ffca92)' },
    { k: 'dawn', n: '晨雾', c: 'linear-gradient(150deg,#eef4fb,#dfe8f4 45%,#fbf3e9)' },
    { k: 'jade', n: '青玉', c: 'linear-gradient(160deg,#eefaf5,#c9eadf 60%,#e3f4ef)' },
    { k: 'sand', n: '沙金', c: 'linear-gradient(160deg,#fbf7ee,#efe2cb)' },
    { k: 'sunset', n: '晚霞', c: 'linear-gradient(150deg,#fdf1f6,#f7c8da 45%,#ffd9ad)' },
    { k: 'aurora', n: '极光', c: 'linear-gradient(155deg,#123a52,#2a2350 60%,#0a1524)' },
    { k: 'dusk', n: '暮紫', c: 'linear-gradient(155deg,#2b2350,#4a2b4f 60%,#12121f)' },
    { k: 'custom', n: '自定义', c: 'linear-gradient(135deg,#1a3a6b,#7aa7ff,#ffd9ad)' }
  ];

  function isDarkTheme(k) { return k === 'night' || k === 'blue' || k === 'aurora' || k === 'dusk'; }
  function themeIsDark() {
    var k = skinNow();
    if (k === 'custom') { var o = customColors(); return (lumOf(o.c1) + lumOf(o.c2)) / 2 < 0.52; }
    return isDarkTheme(k);
  }

  // ---------- 自定义皮肤：两个颜色渐变 ----------
  var CVARS = ['--bg', '--bgG', '--card', '--card2', '--soft', '--txt', '--sub', '--sub2', '--sub3', '--pri', '--line', '--line2'];
  var CP_SWATCH = ['#0e1a2b', '#1a3a6b', '#2f6bd8', '#2bb3a3', '#1f8a5b', '#6b4fd8', '#b34fd8', '#e77aa8', '#e8873c', '#d9a838', '#8b98a8', '#f4f7fb'];
  var CP_QUICK = [
    { n: '夜行蓝', c1: '#0a1a30', c2: '#3a7ae0' },
    { n: '雾青山', c1: '#e9f5f2', c2: '#4fa79b' },
    { n: '暖阳', c1: '#fff3df', c2: '#f0a04b' },
    { n: '玫瑰', c1: '#ffe9f1', c2: '#d96a9a' },
    { n: '极夜紫', c1: '#141026', c2: '#6b4fd8' }
  ];

  function hx(h) { h = String(h || '').replace('#', ''); return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0]; }
  function mk(r, g, b) {
    return '#' + [r, g, b].map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join('');
  }
  function mixHex(a, b, t) { var A = hx(a), B = hx(b); return mk(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); }
  function lumOf(h) { var c = hx(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function customColors() {
    var c1 = '', c2 = '';
    try { c1 = localStorage.getItem('kc_theme_c1') || ''; c2 = localStorage.getItem('kc_theme_c2') || ''; } catch (e) {}
    return { c1: c1 || '#1a3a6b', c2: c2 || '#7aa7ff' };
  }
  function customGrad(a, b) {
    var o = (a && b) ? { c1: a, c2: b } : customColors();
    return 'linear-gradient(160deg,' + o.c1 + ' 0%,' + mixHex(o.c1, o.c2, 0.48) + ' 48%,' + o.c2 + ' 100%)';
  }
  function clearCustomVars() {
    try { for (var i = 0; i < CVARS.length; i++) document.body.style.removeProperty(CVARS[i]); } catch (e) {}
  }
  function paintCustom(a, b) {
    var o = (a && b) ? { c1: a, c2: b } : customColors();
    var dark = (lumOf(o.c1) + lumOf(o.c2)) / 2 < 0.52;
    var st = document.body.style;
    st.setProperty('--bg', o.c1);
    st.setProperty('--bgG', customGrad(o.c1, o.c2));
    if (dark) {
      st.setProperty('--card', '#1b2433'); st.setProperty('--card2', '#232e40'); st.setProperty('--soft', '#243352');
      st.setProperty('--txt', '#e8eefb'); st.setProperty('--sub', '#c3d0e3'); st.setProperty('--sub2', '#b3c1d6'); st.setProperty('--sub3', '#8f9db2');
      st.setProperty('--pri', mixHex(o.c2, '#ffffff', 0.62));
      st.setProperty('--line', '#2b3648'); st.setProperty('--line2', '#3a4560');
    } else {
      st.setProperty('--card', '#ffffff'); st.setProperty('--card2', '#f4f7fb'); st.setProperty('--soft', '#f2f7fd');
      st.setProperty('--txt', '#16233a'); st.setProperty('--sub', '#40536e'); st.setProperty('--sub2', '#33455f'); st.setProperty('--sub3', '#8b99ad');
      st.setProperty('--pri', mixHex(o.c2, '#0d5cd1', 0.55));
      st.setProperty('--line', '#e0e8f3'); st.setProperty('--line2', '#d7e0ee');
    }
    document.body.setAttribute('data-t', 'custom');
    try { if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark(dark ? '0' : '1'); } catch (e) {}
  }

  function applyTheme(k) {
    if (k === 'custom') {
      paintCustom();
      try { localStorage.setItem('kc_theme', 'custom'); } catch (e) {}
      return;
    }
    clearCustomVars();
    document.body.setAttribute('data-t', k);
    try {
      if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark(isDarkTheme(k) ? '0' : '1');
    } catch (e) {}
    try { localStorage.setItem('kc_theme', k); } catch (e) {}
  }

  function skinNow() {
    try { return localStorage.getItem('kc_theme') || 'day'; } catch (e) { return 'day'; }
  }

  function openSkin() {
    var cur = document.body.getAttribute('data-t') || 'day';
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">换皮肤</div><div class="sk-grid">' +
      THEMES.map(function (t) {
        var bg = (t.k === 'custom') ? customGrad() : t.c;
        return '<button class="sk' + (t.k === cur ? ' on' : '') + '" data-t="' + t.k + '">' +
          '<span class="sw2" style="background:' + bg + '"></span><em>' + t.n + '</em></button>';
      }).join('') + '</div><button class="sk-cancel">取消</button></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) m.parentNode.removeChild(m); });
    Array.prototype.forEach.call(m.querySelectorAll('.sk'), function (b) {
      b.addEventListener('click', function () {
        var pick = b.getAttribute('data-t');
        if (pick === 'custom') { m.parentNode.removeChild(m); openCustomSkin(); return; }
        applyTheme(pick);
        Array.prototype.forEach.call(m.querySelectorAll('.sk'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 200);
      });
    });
    m.querySelector('.sk-cancel').addEventListener('click', function () { m.parentNode.removeChild(m); });
  }

  function openCustomSkin() {
    var o = customColors();
    var pick = { c1: o.c1, c2: o.c2 };
    var m = document.createElement('div');
    m.className = 'sk-mask';
    function swatch(sel) {
      return CP_SWATCH.map(function (c) {
        return '<button class="cp-sw" data-c="' + c + '" style="background:' + c + '"></button>';
      }).join('');
    }
    m.innerHTML = '<div class="sk-sheet">' +
      '<div class="sk-t">自定义皮肤</div>' +
      '<div class="cp-prev" id="cpPrev"><b>贵H6E330</b><span>143 km · 12.3V · 已上锁</span></div>' +
      '<div class="cp-lab">起点色（上方）</div>' +
      '<div class="cp-row" id="cpC1">' + swatch() + '</div>' +
      '<div class="cp-lab">终点色（下方）</div>' +
      '<div class="cp-row" id="cpC2">' + swatch() + '</div>' +
      '<div class="cp-lab">现成方案</div>' +
      '<div class="cp-row" id="cpQuick">' + CP_QUICK.map(function (q, i) {
        return '<button class="cp-q" data-i="' + i + '" style="background:linear-gradient(135deg,' + q.c1 + ',' + q.c2 + ')">' + q.n + '</button>';
      }).join('') + '</div>' +
      '<div class="cf-btns"><button class="cf-no">取消</button><button class="cf-ok">用这个</button></div>' +
      '</div>';
    document.body.appendChild(m);
    var prev = m.querySelector('#cpPrev');
    function paintPrev() {
      prev.style.background = customGrad(pick.c1, pick.c2);
      var dark = (lumOf(pick.c1) + lumOf(pick.c2)) / 2 < 0.52;
      prev.style.color = dark ? '#ffffff' : '#16233a';
      var b1 = m.querySelector('#cpC1'), b2 = m.querySelector('#cpC2');
      [b1, b2].forEach(function (row, ix) {
        var want = ix === 0 ? pick.c1 : pick.c2;
        Array.prototype.forEach.call(row.children, function (x) {
          x.classList.toggle('on', (x.getAttribute('data-c') || '').toLowerCase() === want.toLowerCase());
        });
      });
    }
    Array.prototype.forEach.call(m.querySelectorAll('#cpC1 .cp-sw'), function (x) {
      x.addEventListener('click', function () { pick.c1 = x.getAttribute('data-c'); paintPrev(); });
    });
    Array.prototype.forEach.call(m.querySelectorAll('#cpC2 .cp-sw'), function (x) {
      x.addEventListener('click', function () { pick.c2 = x.getAttribute('data-c'); paintPrev(); });
    });
    Array.prototype.forEach.call(m.querySelectorAll('#cpQuick .cp-q'), function (x) {
      x.addEventListener('click', function () {
        var q = CP_QUICK[parseInt(x.getAttribute('data-i'), 10) || 0];
        pick.c1 = q.c1; pick.c2 = q.c2; paintPrev();
      });
    });
    paintPrev();
    function close() { if (m.parentNode) m.parentNode.removeChild(m); }
    m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
    m.querySelector('.cf-no').addEventListener('click', close);
    m.querySelector('.cf-ok').addEventListener('click', function () {
      try {
        localStorage.setItem('kc_theme_c1', pick.c1);
        localStorage.setItem('kc_theme_c2', pick.c2);
      } catch (e) {}
      applyTheme('custom');
      try { wx.showToast({ title: '自定义皮肤已应用', icon: 'success' }); } catch (e) {}
      close();
    });
  }

  function avatarSrc() {
    try { return localStorage.getItem('kc_avatar') || ''; } catch (e) { return ''; }
  }

  function avatarHtml() {
    var src = avatarSrc();
    return src ? '<img src="' + src + '" alt="">' : esc(avatarText());
  }

  function readAndShrink(file, done) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        try {
          var S = 256, c = document.createElement('canvas');
          c.width = S; c.height = S;
          var ctx = c.getContext('2d');
          var m = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
          done(c.toDataURL('image/jpeg', 0.85));
        } catch (e) { done(fr.result); }
      };
      img.onerror = function () { done(fr.result); };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  function pickAvatar(after) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) { if (inp.parentNode) inp.parentNode.removeChild(inp); return; }
      readAndShrink(f, function (url) {
        try { localStorage.setItem('kc_avatar', url); } catch (e) {}
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        if (after) after();
      });
    });
    inp.click();
  }

  function openAvatar() {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">更换头像</div>' +
      '<div class="av-opts">' +
        '<button class="av-opt" data-a="pick"><span class="avi">＋</span><em>从相册选一张</em></button>' +
        '<button class="av-opt" data-a="reset"><span class="avi">↺</span><em>恢复默认</em></button>' +
      '</div><button class="sk-cancel">取消</button></div>';
    document.body.appendChild(m);
    function close() { if (m.parentNode) m.parentNode.removeChild(m); }
    m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
    m.querySelector('.sk-cancel').addEventListener('click', close);
    Array.prototype.forEach.call(m.querySelectorAll('.av-opt'), function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-a') === 'pick') {
          pickAvatar(function () { close(); if (cur === 'account') viewAccount(); else renderCurrent(); });
        } else {
          try { localStorage.removeItem('kc_avatar'); } catch (e) {}
          close();
          if (cur === 'account') viewAccount(); else renderCurrent();
        }
      });
    });
  }

  function avatarText() {
    var st = api.getSession() || {};
    var n = String(st.name || st.account || '我').trim();
    return /^\d/.test(n) || !n ? '我' : n.slice(0, 1).toUpperCase();
  }

  // 服务器拒绝时把真实错误码带出来，别只甩一句"服务器没接受"
function errText(x) {
  if (!x) return '服务器没接受';
  if (x.msg) return x.msg;
  var h = x.sysHead || {};
  var t = h.ret_msg || h.ret_code || '';
  return t ? ('服务器说：' + t) : '服务器没接受';
}

function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v) { var n = Number(v); return isNaN(n) ? null : n; }

  /** 在对象里按字段名找第一个数字（csq 常是数字不是字符串，deepFind 抓不到） */
  function deepFindNum(o, keys, depth) {
    if (!o || typeof o !== 'object' || (depth || 0) > 6) return null;
    for (var i = 0; i < keys.length; i++) {
      var v = hitVal(o, keys[i]);
      if (v === undefined || v === null || v === '') continue;
      var n = Number(String(v).trim());
      if (!isNaN(n)) return n;
    }
    for (var k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      var r = deepFindNum(o[k], keys, (depth || 0) + 1);
      if (r !== null) return r;
    }
    return null;
  }

  /**
   * 车机（终端）自己的 GSM 信号：真实字段是 geo.csq（0-31，99=未知）。
   * 注意 lloc.gsmol 是“在线/离线”标志（恒为 1），以前误当成信号，所以永远只显示 1 格。
   */
  var _rssiVal = null, _rssiAt = 0, _rssiBusy = false;
  function pollRssi() {
    if (_rssiBusy || Date.now() - _rssiAt < 10000) return;
    _rssiBusy = true; _rssiAt = Date.now();
    try {
      var p = window.__bleRssi && window.__bleRssi();
      if (!p || !p.then) { _rssiBusy = false; return; }
      p.then(function (r) {
        _rssiBusy = false;
        var v = r && (r.rssi !== undefined ? r.rssi : r);
        var n = Number(v);
        if (!isNaN(n) && n < 0 && n > -127) {
          _rssiVal = n;
          if (cur === 'home' || cur === 'status') renderCurrent();
        }
      }).catch(function () { _rssiBusy = false; });
    } catch (e) { _rssiBusy = false; }
  }
  /** 蓝牙 RSSI → 格：-55 内 4 格，-65 3 格，-75 2 格，-85 1 格 */
  function bleSigLevel() {
    pollRssi();
    var v = _rssiVal;
    if (v === null) return 0;
    if (v >= -55) return 4;
    if (v >= -65) return 3;
    if (v >= -75) return 2;
    if (v >= -85) return 1;
    return 1;
  }

  var CSQ_KEYS = ['csq', 'geo.csq', 'lloc.csq', 'dev.csq', 'gsm_csq', 'gsm.csq', 'csq_val', 'csqval', 'csq.level', 'signal', 'sig'];

  /** 扫描对象里所有“带 csq/sig 字样”的键，给诊断用（只列键名和值，不做原始数据块） */
  function sigKeysIn(o, out, depth) {
    out = out || [];
    if (!o || typeof o !== 'object' || (depth || 0) > 6) return out;
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (/csq|sig|signal/i.test(k)) {
        if (v !== null && v !== undefined && typeof v !== 'object') out.push(k + ' = ' + String(v));
      } else if (v && typeof v === 'object') {
        sigKeysIn(v, out, (depth || 0) + 1);
      }
    });
    return out;
  }
  function signalOf(d, live) {
    var cands = [];
    function push(v) { if (v !== undefined && v !== null && v !== '') cands.push(v); }
    push(deepFindNum(d && d.raw, CSQ_KEYS));
    push(deepFindNum(d || {}, CSQ_KEYS));
    push(deepFindNum(live || {}, CSQ_KEYS));
    // gsm 字段有时就是信号值（0-31）；只有 >1 才当成信号（0/1 更可能是“是否在线”）
    var g = deepFindNum(d && d.raw, ['gsm', 'lloc.gsm', 'geo.gsm']);
    if (g === null) g = deepFindNum(d || {}, ['gsm', 'lloc.gsm', 'geo.gsm']);
    if (g !== null && g > 1) push(g);
    for (var i = 0; i < cands.length; i++) {
      var n = num(cands[i]);
      if (n !== null && n >= 0 && n <= 31) return n;      // 0-31 是标准 CSQ
      if (n !== null && n > 31 && n < 99) return Math.round(n / 100 * 31);  // 个别模块给 0-99
    }
    return null;
  }

  /** 车机在线判断：lloc.gsmol 才是“在线/离线”标志（1=在线） */
  var ONLINE_KEYS = ['gsmol', 'lloc.gsmol', 'gsm.gsmol', 'gsm_ol'];
  function onlineOf(d, live) {
    var v = deepFindNum(d && d.raw, ONLINE_KEYS);
    if (v === null) v = deepFindNum(d || {}, ONLINE_KEYS);
    if (v === null) v = deepFindNum(live || {}, ONLINE_KEYS);
    if (v === null) return null;          // 没这个字段就不知道，不要瞎判离线
    return v === 1;
  }

  /** 车机信号那一行的文案：在线但服务器没给 csq 时，说“未上报”，绝不说“离线” */
  function sigText(csq, online) {
    if (csq !== null && csq !== undefined) return 'CSQ ' + csq + '（' + sigLevelOf(csq) + '/4 格）';
    if (online === true) return '在线，信号值未上报';
    if (online === false) return '车机离线';
    return '未上报';
  }
  /** CSQ → 格数：>=25 四格，>=17 三格，>=10 两格，>=3 一格，0/无效 无格 */
  function sigLevelOf(csq) {
    if (csq === null || csq === undefined) return 0;
    var v = csq > 31 ? Math.round(csq / 100 * 31) : csq;
    if (v <= 0 || v >= 99) return 0;   // 0 / 99 都是“无信号”
    if (v >= 25) return 4;
    if (v >= 17) return 3;
    if (v >= 10) return 2;
    return 1;                          // CSQ 1~9：极弱但还连着，给一格
  }
  function on1(v) { return v === '1' || v === 1 || v === true; }
  function dash(v) { return (v === undefined || v === null || v === '') ? '—' : v; }

  function voltOf() {
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var bt = ble.getState() || {};
    var p = bt.parsed || {};
    var v = live.volt;
    if (v === undefined || v === '' || v === null) v = p.volt;
    if (v === undefined || v === '' || v === null) v = d.volt;
    var n = num(v);
    if (n === null) return null;
    if (n > 300) n = n / 100; else if (n > 60) n = n / 10;
    return n;
  }

  function tempOf() {
    var d = (api.getStatus().data) || {};
    var bt = ble.getState() || {};
    var p = bt.parsed || {};
    var t = p.inTemp;
    if (t === undefined || t === '' || t === null) t = d.inTemp;
    var n = num(t);
    return n === null ? null : Math.round(n);
  }

  function stateBits() {
    var st = (api.getStatus().data) || {};
    var raw = st.raw || {};
    var vst = raw.lloc && raw.lloc.vst ? String(raw.lloc.vst) : '';
    var isCy = String(st.dtype || '').indexOf('CY') === 0;
    // 免登录蓝牙模式没有服务器报文，位图从车机 69 状态帧来
    if (!vst) {
      var bs = bleSt();
      if (bs && bs.vst && String(bs.vst).length >= 16) { vst = String(bs.vst); isCy = false; }
    }
    if (!vst) return null;
    var d = null;
    try { d = api.decodeVst(vst, isCy); } catch (e) { return null; }
    // 校准过的车按校准位读，最准
    if (d) {
      var m = wndMap();
      if (m) {
        var mv = function (k) { var x = mapBit(vst, m[k]); return x === undefined ? null : (x ? '1' : '0'); };
        [['lf', 'wndLF'], ['rf', 'wndRF'], ['lb', 'wndLB'], ['rb', 'wndRB'], ['top', 'wndTop']].forEach(function (p) {
          var x = mv(p[0]); if (x !== null) d[p[1]] = x;
        });
        d.wndst = (d.wndLF === '1' || d.wndRF === '1' || d.wndLB === '1' || d.wndRB === '1' || d.wndTop === '1') ? '1' : '0';
      }
    }
    return d;
  }

  function statusText(d, live) {
    var bits = stateBits();
    var txt = [];
    var winfo = wndInfo(live, bits, winCfg());   // 车窗一律以配置/校准后的结果为准
    if (bits) {
      if (bits.locked === '0') txt.push('车门未锁');
      if (bits.trunk === '1') txt.push('尾箱已开');
      if (winfo.any && (bits.wndst === '1' || bits.wndLF === '1' || bits.wndRF === '1' || bits.wndLB === '1' || bits.wndRB === '1')) txt.push('车窗未关');
      // 发动机启停不进车况：右侧“快捷控制”那行已经单独显示，重复显示会挤掉真正的门窗异常
    }
    var bitLocked = bits && bits.locked !== undefined && bits.locked !== '' ? bits.locked === '1' : null;
    if (!txt.length) {
      if (bitLocked !== true && (on1(live.doorLF) || on1(live.doorRF) || on1(live.doorLB) || on1(live.doorRB))) txt.push('车门已开');
      if (on1(live.trunk)) txt.push('尾箱已开');
      if (winfo.any && (on1(live.window) || on1(live.wndLF) || on1(live.wndLB) || on1(live.wndRB) || on1(live.wndRF))) txt.push('车窗未关');
      if (live.locked !== undefined && !on1(live.locked)) txt.push('车门未锁');
    }
    var cs = d.carStatus ? String(d.carStatus) : '';
    // 平台也常把“发动机已启动”塞进车况文案，这里一并清掉，只留门窗/电压这些真正要提醒的
    if (cs) {
      cs = cs.replace(/[·,，、\s]*发动机(已启动|启动中|运行中)/g, '').replace(/^[·,，、\s]+|[·,，、\s]+$/g, '');
    }
    // 平台那句“车窗已开/未关”是整车总位，分不出哪块；按配置算下来一块都没开就不显示它
    if (cs && /窗/.test(cs) && !winfo.any) {
      cs = cs.replace(/[·,，、\s]*(车窗|天窗)(已开|未关|已关|开)/g, '').replace(/^[·,，、\s]+|[·,，、\s]+$/g, '');
    }
    // 逐窗真值兜底：状态位没给出“窗”的结论，但按配置/校准确实有窗开着 → 补上具体窗名
    if (winfo.any && !/窗/.test(txt.join(''))) {
      var wn = [];
      if (winfo.lf) wn.push('左前窗');
      if (winfo.rf) wn.push('右前窗');
      if (winfo.lb) wn.push('左后窗');
      if (winfo.rb) wn.push('右后窗');
      if (winfo.top) wn.push('天窗');
      txt.push(wn.length ? (wn.join('·') + '已开') : '车窗未关');
    }
    // “正常/已锁”是结论型文案，不能盖掉按状态位算出的具体异常
    // （原来这里无条件优先平台文案，才会出现红字“左前窗已开”、车况却还写“正常”）
    if (cs && /正常|已锁/.test(cs) && /未关|已开|未锁|偏低|异常/.test(txt.join(''))) {
      cs = '';
    }
    if (cs && !txt.length) return cs;
    if (txt.length) return txt.join(' · ');
    return cs || '车况正常';
  }

  /**
   * 取一个键的值。平台同时用三种写法，必须都认：
   *   ① 真嵌套：{ lloc: { csq: 12 } }        → 点号路径逐层走
   *   ② 扁平点号键：{ "lloc.csq": "12" }     → 字面命中
   *   ③ 扁平但前缀不同：{ "geo.csq": "12" }  → 按 ".csq" 后缀命中
   * 之前 deepFind 只做字面匹配，所以 "lloc.gsmol"、"geo.csq" 这类键永远搜不到。
   */
  function hitVal(o, key) {
    if (!o || typeof o !== 'object') return undefined;
    if (Object.prototype.hasOwnProperty.call(o, key)) {
      var v0 = o[key];
      if (v0 !== undefined && v0 !== null && v0 !== '') return v0;
    }
    var i, cur = o, ok = true;
    if (key.indexOf('.') >= 0) {
      var parts = key.split('.');
      for (i = 0; i < parts.length; i++) {
        if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, parts[i])) { ok = false; break; }
        cur = cur[parts[i]];
      }
      if (ok && cur !== undefined && cur !== null && cur !== '') return cur;
    }
    for (var k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      if (k.length > key.length && k.slice(-(key.length + 1)) === '.' + key) {
        var v1 = o[k];
        if (v1 !== undefined && v1 !== null && v1 !== '') return v1;
      }
    }
    return undefined;
  }

  function deepFind(o, keys, depth) {
    if (!o || typeof o !== 'object' || (depth || 0) > 8) return '';
    var i, v;
    for (i = 0; i < keys.length; i++) {
      v = hitVal(o, keys[i]);
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v === 'number') return String(v);
    }
    for (var k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      v = deepFind(o[k], keys, (depth || 0) + 1);
      if (v) return v;
    }
    return '';
  }

  /** 像不像一个车牌：纯中文短词（如“本田”）一律当没填 */
  function plateGood(p) {
    p = String(p || '').trim();
    if (!p || p === '点这里填车牌') return false;
    if (/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼军警使领]/.test(p)) return p.length >= 6 && p.length <= 10;
    if (/^[A-Za-z]{1,3}[\dA-Za-z]{4,9}$/.test(p)) return p.length >= 5 && p.length <= 8;  // 17 位 VIN 不算车牌
    return false;
  }

  /** 车型名写回服务器（原厂 ActionDeviceInfo 的 dev_name），写完回读核对 */
  function syncCarName(model) {
    // 写进平台备注位（103012 remark）：和车架号同一条道，换手机/重装都能读回来
    try {
      var tid0 = (api.curTid && api.curTid()) || '';
      var yr0 = ls('kc_car_year') || '';
      api.call('20101107', { tid: tid0 }, { timeout: 12000 }).then(function (r7) {
        var note = (r7 && r7.ok && r7.body && (r7.body.remark || r7.body.memo || r7.body.note || '')) || '';
        return api.call('103012', { operator: '1', tid: tid0, remark: kcMetaMerge(note, { MODEL: model, YEAR: yr0 }) }, { timeout: 12000 });
      }).catch(function () {});
    } catch (e0) {}
    // 车型若写 dev_name 会把车牌顶掉（平台里这两者是同一个字段），所以只存本机 + 备注位
    wx.showToast({ title: '车型已保存', icon: 'success' });
  }

  var _sigAt = 0;
  /** 首页拿不到 CSQ 时，主动向服务器要一次车机信号 */
  function pullSignal() {
    if (Date.now() - _sigAt < 60000) return;
    _sigAt = Date.now();
    var tid = (api.curTid && api.curTid()) || '';
    api.call('20101107', { tid: tid }).then(function (r) {
      if (!r || !r.ok || !r.body) return;
      var csq = signalOf({ raw: r.body }, api.liveCar() || {});
      if (csq === null) return;
      var dd = (api.getStatus().data) || {};
      dd.gsm = csq;
      try { api.saveStatus(dd); } catch (e) {}
      if (cur === 'home') renderCurrent();
    }).catch(function () {});
  }

  var _cnAt = 0;
  /** 车辆名称（车牌号）从服务器拉回来：换手机、同账号登录都能同步 */
  function pullCarName(force) {
    if (!api.hasSession || !api.hasSession()) return Promise.resolve(null);
    if (!force && Date.now() - _cnAt < 30000) return Promise.resolve(null);
    _cnAt = Date.now();
    var tid = (api.curTid && api.curTid()) || '';
    var codes = ['20101107', '20101104', '201012'];
    var jobs = codes.map(function (c) {
      return api.call(c, { tid: tid }).then(function (r) { return (r && r.ok && r.body) ? r.body : null; })
        .catch(function () { return null; });
    });
    try {
      if (api.devList) jobs.push(api.devList().then(function (arr) {
        var a = Array.isArray(arr) ? arr : [];
        for (var i = 0; i < a.length; i++) {
          var d1 = a[i] || {};
          if (!tid || String(d1.tid || d1.dev_id || '') === String(tid)) return d1 || null;
        }
        return a[0] || null;
      }).catch(function () { return null; }));
    } catch (e) {}
    return Promise.all(jobs).then(function (list) {
      // 平台有时把 body 整个塞成 JSON 字符串，deepFind 是搜不了字符串的，先解包
      var KEYS = ['vel_lpn', 'plate', 'carno', 'car_no', 'dev_name', 'vel_name', 'car_name', 'carname', 'lname', 'plate_no'];
      var cands = [];
      list.forEach(function (b) {
        if (!b) return;
        var n = 0;
        while (typeof b === 'string' && n < 3) { try { b = JSON.parse(b); } catch (e) { break; } n++; }
        if (!b || typeof b !== 'object') return;
        var x = deepFind(b, KEYS, 0);
        if (x) cands.push(String(x).trim());
        // devList 的元素已经是映射过的，直接看 plate 字段
        if (b.plate) cands.push(String(b.plate).trim());
      });
      var v = '';
      for (var ci = 0; ci < cands.length; ci++) {
        if (plateGood(cands[ci])) { v = cands[ci]; break; }
      }
      var metaP = kcMetaOf(list);
      if (!plateGood(v)) v = metaP.LPN || '';

      // 平台上的车辆名称被写成设备号（88880157）时，本机若有合法车牌就自动补写回去，
      // 否则每次换手机都读不到车牌。一次会话只补一次。
      if (!plateGood(v) && !KC.plateFixAt) {
        var lp = '';
        try { lp = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (eP) {}
        if (plateGood(lp) && api.savePlate) {
          KC.plateFixAt = 1;
          api.savePlate(lp).catch(function () {});
        }
      }

      // 车型/年份：同样的备注位，换手机登同一账号就自动带过来（不用手选）
      var mM = String(metaP.MODEL || '').trim();
      var mY = String(metaP.YEAR || '').trim();
      if (mM) {
        var lm = String(ls('kc_car_model') || '').trim();
        if (!lm) {
          lsSet('kc_car_model', mM);
          if (mY) lsSet('kc_car_year', mY);
          if (cur === 'home' || cur === 'status') { try { renderCurrent(); } catch (eM) {} }
        } else if (mY && mY !== String(ls('kc_car_year') || '').trim()) {
          lsSet('kc_car_year', mY);
          if (cur === 'home' || cur === 'status') { try { renderCurrent(); } catch (eY) {} }
        }
      }

      // 车架号一起回填：服务器档案 → 设备备注位 → 本机
      var vinV = infPick(list, INF_KEYS.vin);
      if (!vinV) vinV = spareOf(list, 'VIN');
      if (!vinV) vinV = metaP.VIN || '';
      vinV = String(vinV || '').trim().toUpperCase();
      if (vinV && vinV.length >= 6) {
        try { if (String(ls('kc_vin') || '') !== vinV) lsSet('kc_vin', vinV); } catch (e0) {}
      } else {
        // 服务器没有、本机有：静默补写一次，下次登录就能从服务器读回来
        var lv0 = '';
        try { lv0 = String(ls('kc_vin') || '').trim(); } catch (e1) {}
        if (lv0 && !KC.vinPushed) {
          KC.vinPushed = true;
          var pp0 = '';
          try { pp0 = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e2) {}
          var info0 = { operator: '1', vel_idcode: lv0, vin: lv0 };
          if (pp0 && plateGood(pp0)) info0.vel_lpn = pp0;
          api.setVehicleInfo(info0).catch(function () {});
        }
      }
      if (!v || !plateGood(v)) {
        // 没拿到：短时间重试（不打扰用户，成功就自动重绘首页）
        if (!pullCarName._try) pullCarName._try = 0;
        if (pullCarName._try < 4) {
          pullCarName._try++;
          setTimeout(function () { _cnAt = 0; pullCarName(true); }, 8000);
        }
        return null;
      }
      pullCarName._try = 0;
      var local = '';
      try { local = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e) {}
      if (plateGood(local)) {
        // 本机有像样的车牌，就以本机为准，顺手再推一次服务器
        if (local.toUpperCase() !== v.toUpperCase()) api.setVehicleInfo({ operator: '1', vel_lpn: local }).catch(function () {});
        return v;
      }
      try { wx.setStorageSync('kc_plate', v.toUpperCase()); } catch (e) {}
      var dd = (api.getStatus().data) || {};
      dd.plate = v;
      try { api.saveStatus(dd); } catch (e) {}
      if (cur === 'home') viewHome();
      return v;
    }).catch(function () { return null; });
  }

  function plateOf(d) {
    d = d || {};
    try {
      var p = wx.getStorageSync('kc_plate');
      p = p ? String(p).trim() : '';
      if (p && plateGood(p)) return p;
      // 本机值不像车牌（比如被写成设备号 88880157）时只是不显示，绝不删除，以免把用户的合法车牌洗掉
    } catch (e) {}
    var dp = String(d.plate || '').trim();
    if (dp && plateGood(dp)) return dp;
    var hit = deepFind(d.raw, ['vel_lpn', 'plate', 'carno', 'carno1', 'hphm', 'dev_name'], 0);
    if (hit && plateGood(hit)) return hit;
    return '点这里填车牌';
  }

  var CAR_LAYERS = [
    ['dor_lf', 'dorLF'], ['dor_rf', 'dorRF'], ['dor_lb', 'dorLB'], ['dor_rb', 'dorRB'],
    ['trunk', 'trunk'],
    ['wnd_lf', 'wndLF'], ['wnd_rf', 'wndRF'], ['wnd_lb', 'wndLB'], ['wnd_rb', 'wndRB'], ['wnd_top', 'wndTop']
  ];
  function rangeOf(d, live) {
    var r = num(live && live.range);
    if (r) return r;
    r = num(d && d.range);
    if (r) return r;
    r = num(d && d.keepMileage);
    var txt = '';
    try { txt = JSON.stringify((d && d.raw) || {}); } catch (e) { txt = ''; }
    var m = txt.match(/"(mil_left|mil_remain|remain_mile|range|endurance|xhlc)"\s*:\s*"?([0-9]+)/i);
    if (m) { r = Number(m[2]); if (r) return r; }
    try {
      txt = JSON.stringify(d || {});
      m = txt.match(/"(mil_left|mil_remain|range)"\s*:\s*"?([0-9]+)/i);
      if (m) { r = Number(m[2]); if (r) return r; }
    } catch (e) {}
    return null;
  }

  var dorSince = {};
  function steadyOn(v, key) {
    if (!v) { dorSince[key] = 0; return false; }
    if (!dorSince[key]) dorSince[key] = Date.now();
    return Date.now() - dorSince[key] >= 2600;
  }

  function rangeCached() {
    try {
      var v = Number(localStorage.getItem('kc_last_range') || 0);
      if (!(v > 0)) v = Number(localStorage.getItem('kc_kc_last_range') || 0);
      return v > 0 ? { v: v, at: localStorage.getItem('kc_last_range_at') || localStorage.getItem('kc_kc_last_range_at') || '' } : null;
    } catch (e) { return null; }
  }

  function mileOff() {
    try { return Number(localStorage.getItem('kc_mile_off') || 0) || 0; } catch (e) { return 0; }
  }

  function mileOf(d, live) {
    var m = num(live && live.mileage);
    if (m !== null) return m;
    try { m = num(((d && d.raw && d.raw.lloc) || {}).mileage); } catch (e) { m = null; }
    if (m !== null) return m;
    try { m = num(d && d.mileage); } catch (e) {}
    return m;
  }

  // ---------- 保养进度（按整车总里程算） ----------
  var MT_ITEMS = [
    { k: 'oil', t: '机油', g: 10000 },
    { k: 'atf', t: '变速箱油', g: 60000 },
    { k: 'cool', t: '防冻液', g: 40000 },
    { k: 'brake', t: '刹车油', g: 40000 },
    { k: 'acf', t: '空调格', g: 20000 },
    { k: 'airf', t: '空气格', g: 20000 },
    { k: 'plug', t: '火花塞', g: 40000 }
  ];

  function kmTxt(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function mtData() {
    try { return JSON.parse(localStorage.getItem('kc_maint') || '{}') || {}; } catch (e) { return {}; }
  }
  function mtSaveAll(o) { try { localStorage.setItem('kc_maint', JSON.stringify(o)); } catch (e) {} }
  function mtInit(mile) {
    var o = mtData(), ch = false;
    for (var i = 0; i < MT_ITEMS.length; i++) {
      var it = MT_ITEMS[i];
      if (!o[it.k]) { o[it.k] = { l: mile, g: it.g }; ch = true; continue; }
      if (!(o[it.k].g > 0)) { o[it.k].g = it.g; ch = true; }
      if (o[it.k].l === undefined) { o[it.k].l = mile; ch = true; }
    }
    if (ch) mtSaveAll(o);
  }
  function mtSave(k, l, g) { var o = mtData(); o[k] = { l: l, g: g }; mtSaveAll(o); }

  var _mtSyncAt = 0;
  /** 把这七项“还剩百分之几”交给后台，后台据此发保养提醒（每天最多一次） */
  function syncMT(force) {
    try {
      var now = Date.now();
      if (!force && now - _mtSyncAt < 60000) return;
      var m = mileOf((api.getStatus().data) || {}, api.liveCar() || {});
      if (!m) return;
      if (typeof KCNotify === 'undefined' || !KCNotify.mtSet) return;
      var o = mtData(), arr = [];
      for (var i = 0; i < MT_ITEMS.length; i++) {
        var it = MT_ITEMS[i], x = o[it.k] || {};
        var g = (x.g > 0) ? Number(x.g) : it.g;
        var l = (x.l === 0 || x.l) ? Number(x.l) : null;
        if (l === null) continue;
        var used = m - l;
        if (used >= g * 0.9) {
          arr.push({ t: it.t, p: Math.round(Math.max(0, 100 - used / g * 100)), o: used >= g ? 1 : 0 });
        }
      }
      _mtSyncAt = now;
      KCNotify.mtSet(JSON.stringify({ on: cfg('kc_notify_maint', '1') === '1' ? 1 : 0, items: arr }));
    } catch (e) {}
  }

  function mtCardHtml(mile) {
    if (mile) mtInit(mile);
    var o = mtData(), due = 0;
    var rows = MT_ITEMS.map(function (it) {
      var x = o[it.k] || {};
      var g = (x.g > 0) ? Number(x.g) : it.g;
      var l = (x.l === 0 || x.l) ? Number(x.l) : null;
      var pct = (mile && l !== null) ? Math.max(0, (mile - l) / g * 100) : null;
      var w = pct === null ? 0 : Math.min(100, pct);
      var og = pct !== null && pct >= 100;
      if (og) due++;
      var ptxt = pct === null ? '未设定' : (og ? '超' + kmTxt((mile - l) - g) + 'km' : Math.round(pct) + '%');
      return '<div class="mt-row">' +
        '<div class="mt-n">' + it.t + '</div>' +
        '<div class="mt-b"><i' + (og ? ' class="og"' : '') + ' style="width:' + (w <= 0 ? 0 : w.toFixed(1)) + '%"></i></div>' +
        '<div class="mt-p' + (og ? ' og' : '') + '">' + ptxt + '</div></div>';
    }).join('');
    var head = due > 0 ? '<span class="mt-due">' + due + ' 项该保养</span>'
                       : '<span>' + (mile ? '全部未到期' : '等车机上报里程') + '</span>';
    return '<div class="sec-title sec-row" style="margin-top:18px"><span>保养进度</span>' +
      '<span style="color:#0d5cd1" onclick="UI.maint()">设定 ›</span></div>' +
      '<div class="mt-card">' +
        '<div class="mt-head" onclick="UI.maint()"><span>' + (mile ? '总里程 ' + kmTxt(mile) + ' km' : '总里程未上报') + '</span>' + head + '</div>' +
        rows +
      '</div>';
  }

  function rangeSave(v, mile) {
    if (!v || v <= 0) return;
    try {
      localStorage.setItem('kc_last_range', String(Math.round(v)));
      localStorage.setItem('kc_kc_last_range', String(Math.round(v)));
      var d = (api.getStatus().data) || {};
      localStorage.setItem('kc_last_range_at', String(d.lastReport || '').slice(11, 16));
      localStorage.setItem('kc_kc_last_range_at', String(d.lastReport || '').slice(11, 16));
      if (mile !== undefined && mile !== null && mile > 0) {
        localStorage.setItem('kc_last_range_mile', String(mile));
        localStorage.setItem('kc_kc_last_range_mile', String(mile));
      }
    } catch (e) {}
  }

  /** 界面用的续航：抓到车机真值就用真值；抓不到就按总里程增量往下扣 */
  function rangeView(d, live) {
    live = live || {};
    var mileNow = mileOf(d, live);
    var r = rangeOf(d, live);
    var c = rangeCached();
    var m0 = null;
    try {
      m0 = Number(localStorage.getItem('kc_last_range_mile') || localStorage.getItem('kc_kc_last_range_mile') || 0) || null;
    } catch (e) { m0 = null; }

    // d.range 里存的多半是我们自己上一次回写的值，只有跟缓存明显不同才算“车机新给的”
    var fresh = !!(r && r > 0 && (!c || Math.abs(r - c.v) > 0.5));
    if (fresh) {
      rangeSave(r, mileNow);
      try {
        if (typeof d.range !== 'number' || d.range !== r) {
          d.range = r;
          api.saveStatus(d);
        }
      } catch (e) {}
      return { v: r, stale: false };
    }

    if (c) {
      var vNow = c.v;
      if (m0 && mileNow && mileNow > m0) {
        vNow = Math.max(0, Math.round(c.v - (mileNow - m0)));
      }
      return { v: vNow, stale: !!m0 && mileNow && vNow !== c.v, at: c.at };
    }

    if (r && r > 0) { rangeSave(r, mileNow); return { v: r, stale: false }; }
    return { v: null, stale: false };
  }

  /** 这台车几个窗能升降（平台不给车型配置，只能选一次记住） */
  /** 蓝牙直连模式：从登录页长按进来，没有账号也能控车 */
  var blePending = false;   // 长按进来了、但还没连上车机
  function bleOnly() { try { return cfg('kc_bleonly', '0') === '1'; } catch (e) { return false; } }
  function setBleOnly(v) { try { cfgSet('kc_bleonly', v ? '1' : '0'); } catch (e) {} }

  function winCfg() {
    var v = null;
    try { v = cfg('kc_wincfg', '0'); } catch (e) { v = '0'; }
    v = Number(v);
    return isNaN(v) ? 0 : Math.max(0, Math.min(3, v));
  }

  var WIN_NAMES = ['仅主驾', '前排两窗', '四窗', '四窗+天窗'];

  /** 车窗判定：逐窗真值 > vst 逐窗位 > 只有总位（不指名） */
  function wndInfo(live, bits, wcfg) {
    live = live || {}; bits = bits || {};
    var r = { lf: false, rf: false, lb: false, rb: false, top: false, any: false, generic: false, src: '' };
    var has = function (v) { return v !== undefined && v !== null && v !== ''; };
    // 校准过：以校准位为准，一次到位
    var mp = wndMap();
    var vst = curVst();
    if (mp && vst) {
      var g = function (k) { return mapBit(vst, mp[k]); };
      if (g('lf') !== undefined) r.lf = g('lf');
      if (g('rf') !== undefined) r.rf = g('rf');
      if (g('lb') !== undefined) r.lb = g('lb');
      if (g('rb') !== undefined) r.rb = g('rb');
      if (g('top') !== undefined) r.top = g('top');
      r.src = 'map';
      var sp0 = r.lf || r.rf || r.lb || r.rb || r.top;
      if (wcfg < 1) r.rf = false;
      if (wcfg < 2) { r.lb = false; r.rb = false; }
      if (wcfg < 3) r.top = false;
      r.any = r.lf || r.rf || r.lb || r.rb || r.top;
      // 只认主驾一键升降的车：完全以主驾单独位为准，不用整车总位顶替
      if (wcfg > 0 && sp0 && !r.any) { r.generic = true; r.any = true; }
      return r;
    }
    var lf = live.wndLF, rf = live.wndRF, lb = live.wndLB, rb = live.wndRB, tp = live.wndTop;
    var cnt = 0;
    if (has(lf)) cnt++; if (has(rf)) cnt++; if (has(lb)) cnt++; if (has(rb)) cnt++; if (has(tp)) cnt++;
    if (cnt > 1) {
      // 服务器把这台车每一块窗都报了，这才是准的
      r.lf = on1(lf); r.rf = on1(rf); r.lb = on1(lb); r.rb = on1(rb); r.top = on1(tp);
      r.src = 'srv';
    } else {
      // 逐窗位：0x08 左前 / 0x02 左后 / 0x01 右后 / 0x10 天窗；0x04 实测常亮，不当右前窗
      r.lf = bits.wndLF === '1';
      r.rf = bits.wndRF === '1';        // 0x04 按反相解（1=关），校准过就用校准位
      r.lb = bits.wndLB === '1';
      r.rb = bits.wndRB === '1';
      r.top = bits.wndTop === '1';
      r.src = 'vst';
    }
    // 这台车没有的窗不画
    if (wcfg < 1) r.rf = false;
    if (wcfg < 2) { r.lb = false; r.rb = false; }
    if (wcfg < 3) r.top = false;
    var specific = r.lf || r.rf || r.lb || r.rb || r.top;
    var agg = on1(live.window) || bits.wndst === '1';
    if (!specific && agg) {
      // 只认主驾一键升降的车（wcfg=0）：只信主驾单独位，整车总位不再顶替，也不笼统提示
      if (wcfg >= 1 && r.src === 'srv' && !on1(lf)) { r.rf = true; specific = true; }  // 服务器给了独立总位、左前位没亮 → 开的是右前
      else if (wcfg >= 1) r.generic = true;               // 别的配置只报“车窗未关”，不瞎指是哪块
    }
    r.any = specific || r.generic;
    return r;
  }

  function openTxt(cl) {
    var a = [];
    if (cl.dorLF) a.push('左前门已开');
    if (cl.dorRF) a.push('右前门已开');
    if (cl.dorLB) a.push('左后门已开');
    if (cl.dorRB) a.push('右后门已开');
    if (cl.trunk) a.push('尾门已开');
    if (cl.wndLF) a.push('左前窗已开');
    if (cl.wndRF) a.push('右前窗已开');
    if (cl.wndLB) a.push('左后窗已开');
    if (cl.wndRB) a.push('右后窗已开');
    if (cl.wndTop) a.push('天窗已开');
    if (cl.wndGeneric && !(cl.wndLF || cl.wndRF || cl.wndLB || cl.wndRB || cl.wndTop)) a.push('车窗未关');
    return a;
  }

  function doorsText(cl) {
    var a = [];
    if (cl.dorLF) a.push('左前');
    if (cl.dorRF) a.push('右前');
    if (cl.dorLB) a.push('左后');
    if (cl.dorRB) a.push('右后');
    return a.length ? a.join('·') + '开' : '全关';
  }

  function wndText(cl) {
    var a = [];
    if (cl.wndLF) a.push('左前');
    if (cl.wndRF) a.push('右前');
    if (cl.wndLB) a.push('左后');
    if (cl.wndRB) a.push('右后');
    if (cl.wndTop) a.push('天窗');
    return a.length ? a.join('·') + '开' : '全关';
  }

  function carHue() {
    try {
      var v = localStorage.getItem('kc_car_hue');
      return v === null || v === '' ? null : Number(v);
    } catch (e) { return null; }
  }

  function carLight() {
    try {
      var v = localStorage.getItem('kc_car_light');
      return v === null || v === '' ? 42 : Number(v);
    } catch (e) { return 42; }
  }

  function setCarTint(h, l) {
    try {
      if (h === null || h === undefined || h === '') {
        localStorage.removeItem('kc_car_hue');
        localStorage.removeItem('kc_car_light');
      } else {
        localStorage.setItem('kc_car_hue', String(h));
        localStorage.setItem('kc_car_light', String(l === undefined ? 42 : l));
      }
    } catch (e) {}
  }

  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s = s / 100; l = l / 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2, r1 = 0, g1 = 0, b1 = 0;
    if (h < 60) { r1 = c; g1 = x; }
    else if (h < 120) { r1 = x; g1 = c; }
    else if (h < 180) { g1 = c; b1 = x; }
    else if (h < 240) { g1 = x; b1 = c; }
    else if (h < 300) { r1 = x; b1 = c; }
    else { r1 = c; b1 = x; }
    return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
  }

  function applyTintMatrix(h, l) {
    var fm = document.getElementById('carTintM');
    if (!fm || h === null) return;
    var rgb = hsl2rgb(h, 64, l);
    var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    var k = [0.30, 0.59, 0.11];
    fm.setAttribute('values', [
      r * k[0], r * k[1], r * k[2], 0, 0,
      g * k[0], g * k[1], g * k[2], 0, 0,
      b * k[0], b * k[1], b * k[2], 0, 0,
      0, 0, 0, 1, 0
    ].join(' '));
  }

  var CAR_COLORS = [
    { n: '原色', h: null, l: 0 },
    { n: '珍珠白', h: 210, l: 94 },
    { n: '银灰', h: 210, l: 66 },
    { n: '深海蓝', h: 212, l: 32 },
    { n: '赛道红', h: 2, l: 42 },
    { n: '森林绿', h: 150, l: 34 },
    { n: '香槟金', h: 42, l: 62 },
    { n: '幻夜紫', h: 268, l: 34 }
  ];

  function openCarColor() {
    var curH = carHue();
    var curL = carLight();
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">车模颜色（长按车模可调）</div>' +
      '<div class="cc-grid">' +
      CAR_COLORS.map(function (c) {
        var bg = c.h === null ? 'linear-gradient(135deg,#fff,#dfe6f2)' : 'hsl(' + c.h + ',62%,' + c.l + '%)';
        var on = (c.h === null && curH === null) || (c.h === curH && (c.h !== null));
        return '<button class="cc' + (on ? ' on' : '') + '" data-h="' + (c.h === null ? '' : c.h) + '" data-l="' + c.l + '">' +
          '<span style="background:' + bg + '"></span><em>' + c.n + '</em></button>';
      }).join('') + '</div>' +
      '<div class="cc-row"><span>颜色</span><input type="range" min="0" max="360" value="' + (curH === null ? 212 : curH) + '" id="ccHue"></div>' +
      '<div class="cc-row"><span>深浅</span><input type="range" min="16" max="95" value="' + curL + '" id="ccLight"></div>' +
      '<button class="sk-cancel">完成</button></div>';
    document.body.appendChild(m);
    function apply(h, l) {
      var st = document.querySelector('.carstack');
      if (!st) return;
      if (h === null) {
        st.classList.remove('tinted');
        return;
      }
      st.classList.add('tinted');
      st.style.setProperty('--ch', String(h));
      // 车身偏深就把开门/尾门高亮层提亮，浅色车身保持原红
      st.setAttribute('data-dark', l < 55 ? '1' : '0');
      applyTintMatrix(h, l);
    }
    function close() { if (m.parentNode) m.parentNode.removeChild(m); }
    m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
    var hue = m.querySelector('#ccHue');
    var light = m.querySelector('#ccLight');
    Array.prototype.forEach.call(m.querySelectorAll('.cc'), function (b) {
      b.addEventListener('click', function () {
        var hv = b.getAttribute('data-h');
        var h = hv === '' ? null : Number(hv);
        var l = Number(b.getAttribute('data-l'));
        setCarTint(h, l);
        apply(h, l);
        Array.prototype.forEach.call(m.querySelectorAll('.cc'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        if (h !== null) { hue.value = h; light.value = l; }
      });
    });
    function slide() {
      var h = Number(hue.value), l = Number(light.value);
      setCarTint(h, l);
      apply(h, l);
      Array.prototype.forEach.call(m.querySelectorAll('.cc'), function (x) { x.classList.remove('on'); });
    }
    hue.addEventListener('input', slide);
    light.addEventListener('input', slide);
    m.querySelector('.sk-cancel').addEventListener('click', close);
  }

  // 供 APK 壳调用：子页面 → 回首页；首页 → 告诉壳可以退
  window.__back = function () {
    try {
      if (typeof cur === 'string' && cur && cur !== 'home') {
        // 长按进来的蓝牙扫描页：系统返回键要退到登录页，不能跳进主页
        if (cur === 'scan' && (!api.hasSession() || api.isKicked())) {
          blePending = false;
          setBleOnly(false);
          go('login');
          return true;
        }
        // 有上一级就回上一级（全部功能里的卡片回全部功能，账户子页回账户管理）
        try { UI.back(); return true; } catch (e2) { go('home'); return true; }
      }
    } catch (e) {}
    return false;
  };

  function bindCarColor(stage) {
    if (!stage) return;
    var timer = null;
    var start = function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; openCarColor(); }, 520);
    };
    var end = function () { if (timer) { clearTimeout(timer); timer = null; } };
    stage.addEventListener('touchstart', start, { passive: true });
    stage.addEventListener('touchmove', end, { passive: true });
    stage.addEventListener('touchend', end);
    stage.addEventListener('touchcancel', end);
    stage.addEventListener('mousedown', start);
    stage.addEventListener('mouseup', end);
    stage.addEventListener('mouseleave', end);
  }

  function carLayers(cl) {
    return CAR_LAYERS.map(function (x) {
      return '<img class="clayer' + (cl && cl[x[1]] ? ' on' : '') + '" src="images/car2/' + x[0] + '.png">';
    }).join('');
  }

  function topbar(title, right) {
    return '<div class="nav"><div style="display:flex;align-items:center;gap:8px">' +
      (cur === 'login' ? '<div style="width:34px"></div>' :
        '<button class="back" onclick="UI.back()">‹</button>') +
      '<div class="nav-t">' + esc(title) + '</div></div>' +
      '<div class="nav-r">' + (right || '') + '</div></div>';
  }

  function navC(title) {
    return '<div class="nav nav-c"><button class="back" onclick="UI.back()">‹</button>' +
      '<div class="nav-tc">' + esc(title) + '</div></div>';
  }

  // ---------------- 登录 ----------------
  // 指纹图标用原厂同一张（fingerprint_icon.png），视觉跟原厂一致
  var FPSVG = '<img src="images/icons/fingerprint_icon.png" alt="">';

  function bioCan() {
    try { return !!(window.AndroidBio && AndroidBio.available && AndroidBio.available()); } catch (e) { return false; }
  }

  function viewLogin() {
    var last = '';
    var pwd = '';
    var rem = '0';
    try {
      last = wx.getStorageSync('kc_last_account') || '';
      rem = cfg('kc_login_save', '0');
      if (rem === '1') pwd = wx.getStorageSync('kc_login_pwd') || '';
    } catch (e) {}
    var bioOn = bioCan();
    var bioSay = !bioOn ? '这台手机还没设锁屏/指纹' : (pwd ? '按一下指纹，不用再输密码' : '先登录一次，下次按指纹直接进');
    root.innerHTML = '<div class="page login2">' +
      '<div class="lg-bg"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span></div>' +
      '<div class="safe-top"></div>' +
      '<div class="lg-hero">' +
        '<div class="lg-logo"><img src="images/icons/car_side.png" onerror="this.style.display=\'none\'"></div>' +
        '<div class="lg-title" style="letter-spacing:1px">云联数字钥匙</div>' +
      '</div>' +
      '<div class="lg-card">' +
        '<div class="lg-shine"></div>' +
        '<div class="field"><label>账号</label><input id="acc" type="text" inputmode="numeric" placeholder="手机号 / 账号" value="' + esc(last) + '"></div>' +
        '<div class="field"><label>密码</label><input id="pwd" type="password" placeholder="登录密码" value="' + esc(pwd) + '"></div>' +
      '</div>' +
      '<div class="login-row">' +
        '<label class="chk"><input type="checkbox" id="save"' + (rem === '1' ? ' checked' : '') + '><span>保存账号密码</span></label>' +
        '<div class="link" id="forgot">忘记密码？</div>' +
      '</div>' +
      '<button class="big-btn" id="go">登 录</button>' +
      '<div class="lg-ver">v' + APP_VER + '</div>' +
      '</div>';
    var goBtn = document.getElementById('go');
    goBtn.addEventListener('click', function () { if (goBtn._suppress) { goBtn._suppress = false; return; } doLogin(); });
    // 长按 5 秒进入蓝牙直连（隐藏入口，不做任何提示）
    var pressAt = 0, pressT = null;
    function pressEnd() { if (pressT) { clearTimeout(pressT); pressT = null; } pressAt = 0; }
    goBtn.addEventListener('pointerdown', function () {
      pressAt = Date.now();
      if (pressT) clearTimeout(pressT);
      pressT = setTimeout(function () {
        if (!pressAt) return;
        pressAt = 0; pressT = null;
        goBtn._suppress = true;
        vibr(30);
        blePending = true;
        setBleOnly(true);
        go('scan');
      }, 5000);
    });
    goBtn.addEventListener('pointerup', pressEnd);
    goBtn.addEventListener('pointercancel', pressEnd);
    goBtn.addEventListener('pointerleave', pressEnd);
    document.getElementById('pwd').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
    document.getElementById('forgot').addEventListener('click', function () { go('resetpwd'); });
    document.getElementById('save').addEventListener('change', function () {
      cfgSet('kc_login_save', this.checked ? '1' : '0');
      if (!this.checked) { try { wx.removeStorageSync('kc_login_pwd'); } catch (e) {} }
    });
  }

  var _bioU = '', _bioPw = '';

  function bioLogin() {
    var u = '', pw = '';
    try {
      u = wx.getStorageSync('kc_login_user') || '';
      pw = wx.getStorageSync('kc_login_pwd') || '';
    } catch (e) {}
    if (!u || !pw) {
      var a = document.getElementById('acc'), b = document.getElementById('pwd');
      u = a ? a.value.trim() : '';
      pw = b ? b.value.trim() : '';
    }
    if (!u || !pw) {
      wx.showToast({ title: '先用账号密码登录一次，之后就能按指纹进', icon: 'none', duration: 3200 });
      return;
    }
    if (!bioCan()) {
      wx.showModal({
        title: '这台手机用不了指纹',
        content: '系统里还没设锁屏密码或指纹。到手机「设置 → 安全 → 指纹」录一个，回来就能用。',
        showCancel: false
      });
      return;
    }
    // 用指纹进来就必须把账号密码留在本机，否则下次指纹没有凭证可用
    var keep = document.getElementById('save');
    if (keep && !keep.checked) { keep.checked = true; cfgSet('kc_login_save', '1'); }
    _bioU = u; _bioPw = pw;
    var orb = document.getElementById('bioBtn');
    if (orb) orb.classList.add('busy');
    try { AndroidBio.verify('指纹进入云联数字钥匙', 'bio'); }
    catch (e) { if (orb) orb.classList.remove('busy'); }
  }

  // Java 侧验证完回调：成功就直接用本机存的账号密码登进去
  window.__biocb = function (ok, msg) {
    var orb = document.getElementById('bioBtn');
    if (orb) orb.classList.remove('busy');
    if (ok) { doLogin(_bioU, _bioPw); return; }
    if (msg && String(msg).indexOf('取消') < 0) wx.showToast({ title: String(msg), icon: 'none' });
  };

  async function doLogin(a0, p0) {
    var a = a0 || document.getElementById('acc').value.trim();
    var p = p0 || document.getElementById('pwd').value.trim();
    if (!a || !p) { wx.showToast({ title: '账号密码都要填', icon: 'none' }); return; }
    var btn = document.getElementById('go');
    btn.disabled = true; btn.textContent = '登录中…';
    try {
      setBleOnly(false);
      await api.login(a, p);
      wx.setStorageSync('kc_last_account', a);
      try { acctRemember(a, p); } catch (e) {}
      try {
        var keep = document.getElementById('save');
        var saveOn = keep && keep.checked;
        cfgSet('kc_login_save', saveOn ? '1' : '0');
        if (saveOn) wx.setStorageSync('kc_login_pwd', p);
        else wx.removeStorageSync('kc_login_pwd');
        if (saveOn) { wx.setStorageSync('kc_login_user', a); cfgSet('kc_wx_bind', '1'); }
      } catch (e) {}
      wx.showToast({ title: '登录成功', icon: 'success' });
      // 关键：登录成功立刻把票据交给原生守护服务，否则桌面卡片永远是空的
      // （以前只在进首页 600ms 时同步一次，那时可能还没登录，之后就一直断着）
      try { syncNotifyGuard(); } catch (eN) {}
      try { await api.fetchStatus(true); } catch (e) {}
      try { pushWidgetData(true); } catch (eP) {}
      try { reportDiag('login'); } catch (eD) {}
      try { await api.getDevMeta(); } catch (e) {}
      go('home');
      try { syncNotifyGuard(); } catch (eN2) {}
    } catch (e) {
      btn.disabled = false; btn.textContent = '登 录';
      wx.showModal({ title: '登录失败', content: (e && e.message) || '网络或账号有问题', showCancel: false });
    }
  }

  /** 首页功能大卡：照原厂「全部功能」的版式——两列、图标标题、状态、底部操作 */
  var HM_BT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 5.4l7.2 5.7-7.2 5.5V4.6l7.2 5.5"/></svg>';
  var HM_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7 2.8c0 4.8-7 9.2-7 9.2z"/></svg>';
  var HM_WAVE = '<svg class="hm-wave" viewBox="0 0 100 44" preserveAspectRatio="none"><path d="M0 38L8 24L16 32L24 14L32 26L44 34L52 28L60 12L68 22L80 30L88 20L100 34V44H0Z" fill="rgba(46,199,201,.32)"/><path d="M0 38L8 24L16 32L24 14L32 26L44 34L52 28L60 12L68 22L80 30L88 20L100 34" fill="none" stroke="rgba(46,199,201,.55)" stroke-width="0.7"/></svg>';
  /** 首页大卡：两列砖石，卡高不等（照原厂现在的样子） */
  function hmc(k, ic, t, body, extra) {
    var head = '<div class="hm-h">' +
      (ic ? '<i class="hm-ic">' + ic + '</i>' : '') +
      '<span class="hm-t">' + t + '</span>' + (extra || '') + '</div>';
    return '<button class="hm-card" data-m="' + k + '">' + head + body + '</button>';
  }
  /** 线性描边图标（照着参考图的那种细线条风格，用 SVG 画，不依赖图片） */
  var LINE_ICONS = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5.2" y="10.4" width="13.6" height="9.6" rx="2.2"/><path d="M8.6 10.4V8.1a3.4 3.4 0 0 1 6.8 0v2.3"/><path d="M12 14.2v2.2"/></svg>',
    trunk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 15.2h16.8"/><path d="M5.2 15.2V11a2.2 2.2 0 0 1 2.2-2.2h9.2A2.2 2.2 0 0 1 18.8 11v4.2"/><circle cx="8" cy="18.2" r="1.7"/><circle cx="16" cy="18.2" r="1.7"/></svg>',
    engine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.6"/><text x="12" y="13.4" text-anchor="middle" font-size="6" font-family="Helvetica,Arial" fill="currentColor" stroke="none">START</text></svg>',
    window: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7.2" width="17.2" height="9.6" rx="2.6"/><path d="M8.6 7.2v9.6M15.4 7.2v9.6"/></svg>',
    horn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 9.8v4.4h2.9l5.3 3.9V5.9L7.1 9.8H4.2z"/><path d="M16.2 9.4a3.8 3.8 0 0 1 0 5.2"/></svg>',
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.4l6.6 3v4.2c0 4-2.6 6.9-6.6 9-4-2.1-6.6-5-6.6-9V6.4l6.6-3z"/><path d="M9.6 12.2l1.7 1.7 3.2-3.4"/></svg>',
    air: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/><path d="M6.6 6.6l3 3M14.4 14.4l3 3M17.4 6.6l-3 3M9.6 14.4l-3 3"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.2" cy="8.4" r="3.1"/><path d="M3.8 19.2c0-3.1 2.4-5.2 5.4-5.2s5.4 2.1 5.4 5.2"/><path d="M16.4 8.6a2.4 2.4 0 0 1 0 4.6"/><path d="M18 14.2c1.4.6 2.2 1.9 2.2 3.4"/></svg>',
    status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.6" width="14" height="16.8" rx="2.4"/><path d="M8.4 8.4h7.2M8.4 12h7.2M8.4 15.6h4.4"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 3.6v2.2M12 18.2v2.2M3.6 12h2.2M18.2 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="M6 19V13M10.7 19V9M15.4 19v-4.6M20 19v-8"/></svg>',
    power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.8v7.4"/><path d="M7.2 6.6a6.6 6.6 0 1 0 9.6 0"/></svg>'
  };

  function washStateNow() {
    try { return (api.washState ? api.washState() : null); } catch (e) { return null; }
  }
  function washLocalGet() {
    var v = '';
    try { v = String(wx.getStorageSync('kc_wash') || ''); } catch (e) {}
    if (!v) { try { v = String(localStorage.getItem('kc_wash') || ''); } catch (e2) {} }
    return v === '1';
  }
  function washLocalSet(on) {
    try { wx.setStorageSync('kc_wash', on ? '1' : '0'); } catch (e) {}
    try { localStorage.setItem('kc_wash', on ? '1' : '0'); } catch (e2) {}
  }
  function washOnNow() {
    var b = washStateNow();
    if (b === true) { washLocalSet(true); return true; }
    return washLocalGet();
  }

  /** 洗车模式开关流程：首页不再放这张卡，统一从「数字钥匙」页进入 */
  function washToggleFlow() {
      var want = !washOnNow();
      // 车机只在熄火状态接受 303143；着车时点它不会执行，直接拦住并提示先熄火
      var lv0 = (api.liveCar ? api.liveCar() : {}) || {};
      var bt0 = stateBits() || {};
      var running = !!(on1(lv0.eng) || bt0.eng === '1');
      if (want && running) {
        wx.showModal({
          title: '先熄火再开洗护模式',
          content: '车辆还在启动状态，洗护模式打不开。\n先在首页点「熄火」，等车熄了再回来点这个卡片。',
          showCancel: false
        });
        return;
      }
      confirmMid(
        want ? '开启洗车模式' : '退出洗车模式',
        want ? '开启后车门、尾箱可以随意开关，不会自动上锁，车随时能启动。'
             : '退出后恢复自动上锁与报警。',
        want ? '开启' : '退出').then(function (ok) {
        if (!ok) return;
        var st = bleSt();
        if (bleOnly() && !st.connected) {
          wx.showModal({ title: '蓝牙还没连上', content: '蓝牙模式下先连车机：点首页右上角的蓝牙图标连一下。', showCancel: false });
          return;
        }
        if (bleOnly()) {
          // 303143/303144 走的是车机在线通道，蓝牙 3A 里没有这条，别让用户干等
          wx.showModal({ title: '洗车模式要联网下发', content: '这条指令只能走车机在线通道。现在是免登录蓝牙模式，登录账号（联网模式）下才能用。', showCancel: false });
          return;
        }
        wx.showLoading({ title: '下发中…', mask: true });
        var cutBefore = oilCutOn();
        (api.washSet ? api.washSet(want) : Promise.reject(new Error('未支持'))).then(function (r) {
          var good = !!(r && r.ok);
          if (!good) throw new Error((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线，指令没送到');
          washLocalSet(want);
          if (!want) {
            wx.hideLoading();
            wx.showModal({ title: '已退出洗车模式', content: '锁车与报警已恢复。', showCancel: false });
            if (cur === 'home') viewHome();
            return null;
          }
          // 原厂 303143 就是“进入洗车（修理厂）模式”：车机自己关掉自动上锁和报警、
          // 允许随时启动。不再夹带解锁/通油这些我们自己加的动作。
          wx.hideLoading();
          wx.showModal({
            title: '开洗车模式成功！',
            content: '车门、尾箱可以随意开关，不会自动上锁，随时能启动。\n洗完到「数字钥匙 → 洗车模式」里点退出，恢复自动上锁和报警。',
            showCancel: false
          });
          if (cur === 'home') viewHome(); else if (cur === 'ble') viewBle();
        }).catch(function (e) {
          wx.hideLoading();
          wx.showModal({ title: '洗车模式没生效', content: (e && e.message) || '网络异常', showCancel: false });
        });
      });
  }

  // ---------------- 首页 ----------------
  var ALL_MENUS = [
    { k: 'ble', t: '数字钥匙', s: '蓝牙无感解锁', i: 'bt_gray.png' },
    { k: 'ac', t: '空调设置', s: '温度 · 风量调节', i: 'ac_unit.png' },
    { k: 'map', t: '车辆位置', s: '地图 · 导航过去', i: 'pin.png' },
    { k: 'fence', t: '电子围栏', s: '进出范围报警', i: 'set_gpssw.png' },
    { k: 'status', t: '车况状态', s: '电压 · 门窗 · 续航', i: 'car_side.png' },
    { k: 'maint', t: '保养进度', s: '机油 · 易损件 里程', i: 'mt_oil.png' },
    { k: 'track', t: '行驶轨迹', s: '查过去走过哪', i: 'q_sort.png' },
    { k: 'share', t: '钥匙分享', s: '分享给亲友用车', i: 'ctrl_auth.png' }
  ];

  var _autoTryAt = 0;
  /** 进首页后静默连一次“上次那台车机”，像原厂一样不用先去扫描页点（10 分钟最多试一次） */
  function homeAutoConnectOnce() {
    if (Date.now() - _autoTryAt < 600000) return;
    _autoTryAt = Date.now();
    setTimeout(function () {
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (st.connected) return;
      if (cfg('kc_bt_sw', '1') !== '1') return;
      try {
        var p = ble.autoConnect({ silent: true, onlyLast: true });
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }, 2500);
  }

  function viewHome() {
    homeAutoConnectOnce();
    setTimeout(function () { try { syncNotifyGuard(); } catch (e) {} }, 600);
    setTimeout(function () { try { reportDiag('home'); } catch (e) {} }, 700);
    setTimeout(function () { try { syncMT(); } catch (e) {} }, 900);
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var bt = ble.getState() || {};
    var v = voltOf(), t = tempOf();
    var rv = rangeView(d, live);
    var rng = rv.v;
    var rngStale = rv.stale;
    var sTxt = statusText(d, live);
    var bits = stateBits() || {};
    var lockedForDoor = null;
    if (bits && bits.locked !== undefined && bits.locked !== '') lockedForDoor = String(bits.locked) === '1';
    else if (live.locked !== undefined && live.locked !== null) lockedForDoor = on1(live.locked);
    var cl = {
      dorLF: steadyOn(on1(bits.dorLF) || on1(live.doorLF), 'lf'),
      dorRF: steadyOn(on1(bits.dorRF) || on1(live.doorRF), 'rf'),
      dorLB: steadyOn(on1(bits.dorLB) || on1(live.doorLB), 'lb'),
      dorRB: steadyOn(on1(bits.dorRB) || on1(live.doorRB), 'rb'),
      trunk: steadyOn(on1(bits.trunk) || on1(live.trunk), 'tr'),
      trunkRaw: on1(bits.trunk) || on1(live.trunk),
      wndLF: false,
      wndRF: false,
      wndLB: false,
      wndRB: false,
      wndTop: false
    };
    if (lockedForDoor === true) { cl.dorLF = cl.dorRF = cl.dorLB = cl.dorRB = false; }
    // 车窗：逐窗真值优先，只有“有窗开”总位时不指名是哪个窗
    // （原来按配置把整排都画成开，主驾窗一开就误报右前，用户实测过）
    var wcfg = winCfg();
    var wnd = wndInfo(live, bits, wcfg);
    cl.wndLF = wnd.lf; cl.wndRF = wnd.rf; cl.wndLB = wnd.lb; cl.wndRB = wnd.rb; cl.wndTop = wnd.top;
    cl.wndGeneric = wnd.generic;
    var tags = [];
    if (cl.dorLF) tags.push('左前门已开');
    if (cl.dorRF) tags.push('右前门已开');
    if (cl.dorLB) tags.push('左后门已开');
    if (cl.dorRB) tags.push('右后门已开');
    if (cl.trunk) tags.push('尾箱已开');
    if (cl.wndLF || cl.wndRF || cl.wndLB || cl.wndRB || cl.wndTop || cl.wndGeneric) tags.push('车窗未关');
    var opList = openTxt(cl);
    var bad = /已开|未锁|未关|偏低|异常/.test(sTxt);
    var cls = bad ? 'warn' : '';
    var conn = bt.connected;
    var lockedNow = null;
    if (bits && bits.locked !== undefined && bits.locked !== '') lockedNow = String(bits.locked) === '1';
    else if (live.locked !== undefined && live.locked !== null) lockedNow = on1(live.locked);
    var wndAny = cl.wndLF || cl.wndRF || cl.wndLB || cl.wndRB || cl.wndTop || cl.wndGeneric;
    var engOn = on1(live.eng) || !!(bits && bits.eng === '1');
  // 洗车模式：车机那位（urole 0x052）经常回不来，操作事实以本机记录为准，
  // 车机明确回了“开”就顺便把本机记录补成开，避免重装后显示错。
    var engNow = on1(live.eng) || !!(bits && bits.eng === '1');
    // 一行 5 个，和原厂一样：车门 / 尾门 / 引擎 / 车窗 / 寻车
    var quick = [
      { k: 'unlock', t: '开锁', i: 'q_unlock.png', on: lockedNow === false },
      { k: 'lock', t: '上锁', i: 'q_lock.png', on: lockedNow === true },
      { k: 'trunk', t: '尾门', i: 'q_trunk.png', on: cl.trunk },
      { k: 'engine', t: '引擎', i: 'q_start.png', on: engNow },
      { k: 'window', t: '车窗', i: 'q_window.png', on: wndAny },
      { k: 'find', t: '寻车', i: 'q_horn.png', on: false }
    ];
    if (lockedNow === null && /未锁|已解锁/.test(sTxt)) lockedNow = false;
    if (lockedNow === null && /已锁|上锁/.test(sTxt)) lockedNow = true;
    if (lockedNow === false) { quick[1].on = true; quick[2].on = false; }
    if (lockedNow === true) { quick[2].on = true; quick[1].on = false; }
    if (lockedNow === false && opList.indexOf('车门未锁') < 0) opList.push('车门未锁');
    var wOn = washOnNow();
    var wConf = wOn;   // 平台不返回 vcl_rep，以“指令下发成功 + 本机记录”为准
    var menus = menuList().slice(0, 6);
    /** 首页功能大卡（局部：要拿当前车况与设备对象） */
    function fnCards() {
      var tp = tempOf();
      var condTxt = (opList && opList.length) ? opList.join('、') : '车况正常';
      var expTxt = '到期时间待同步';
      try {
        var devs = api.getDevices() || [];
        var ct = String(api.curTid() || '');
        for (var i = 0; i < devs.length; i++) {
          if (String(devs[i].tid || devs[i].term_id || '') === ct) {
            var e = fmtDay(devs[i].expire_date || '');
            if (e) expTxt = e.replace(/-/g, '.') + ' 到期';
            break;
          }
        }
      } catch (e0) {}
      var mile = 0;
      try { var mm = mileOf(d, live); if (mm !== null) mile = Math.round(mm - mileOff()); } catch (e1) {}

      var left = [
        hmc('ble', LINE_ICONS.key, '数字钥匙',
          '<div class="hm-d">' + (bt.connected ? '智能解闭锁已开启' : '远程遥控已可用 · 近场钥匙待开通') + '</div>',
          '<span class="hm-bt' + (bt.connected ? ' on' : '') + '">' + HM_BT + '</span>'),
        hmc('share', LINE_ICONS.share, '钥匙分享',
          '<div class="hm-d">临时借给朋友、同事</div>' +
          '<div class="hm-plus-row"><span class="hm-plus">＋</span></div>' +
          '<div class="hm-d2">到期自动收回</div>'),
        hmc('status', LINE_ICONS.status, '车况详情',
          '<div class="hm-d">' + esc(condTxt) + '</div>'),
        hmc('track', LINE_ICONS.chart, '驾驶统计',
          '<div class="hm-mid">' + HM_WAVE + '</div>' +
          '<div class="hm-big">' + mile + '<em>km</em></div>')
      ].join('');

      var right = [
        hmc('ac', LINE_ICONS.air, '空调设置',
          '<div class="hm-temp-b">' + (tp === null ? 'HI' : tp) + '<em>' + (tp === null ? '' : '℃') + '</em></div>' +
          '<div class="hm-foot2"><span class="hm-d2">空调温度</span><span class="hm-pw">' + LINE_ICONS.power + '</span></div>'),
        hmc('family', HM_HEART, '亲情钥匙',
          '<div class="hm-d2">家里人长期用车</div>'),
        hmc('vset', LINE_ICONS.gear, '车辆设置',
          '<div class="hm-d">' + esc(modelOf(d)) + '</div>'),
        hmc('recharge', '<i class="hm-ic2 hm-v">V</i>', '智能服务会员',
          '<div class="hm-d">' + esc(expTxt) + '</div>'),
        hmc('help', '<i class="hm-ic2 hm-q">?</i>', '帮助中心',
          '<div class="hm-d2">常见问题 · 排障</div>')
      ].join('');

      return '<div class="hm-col">' + left + '</div><div class="hm-col">' + right + '</div>';
    }

    var plRaw = String(plateOf(d) || '');
    var plTxt = (plRaw && plRaw !== '点这里填车牌') ? plRaw : '';

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="hero">' +
        '<div><div class="hero-l' + (plTxt ? '' : ' ghost') + '" id="plateTap">' +
          (plTxt ? esc(plTxt) : '车辆名称') + '</div>' +
          '<div class="hero-s" id="modelTap">' + esc(modelOf(d)) + '</div></div>' +
        '<div class="hero-r">' +
          '<div class="bt-cap' + (conn ? ' on' : '') + '" id="btBtn">' + '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 7.1 17.2 16.6M6.6 16.6 17.2 7.1M11.9 2.3v19.4l5.3-5.1-10.6-9.2"/></svg>' +
            '</div>' +
          '<div class="sq-btn" id="skinBtn"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="M8.2 3.6h7.6l4.2 3.3-2.1 4.1-2-1.3v10.7H8.1V9.7l-2 1.3-2.1-4.1z"/><path d="M10 3.6c0 1.2.9 1.9 2 1.9s2-.7 2-1.9"/></svg></div>' +
          '<div class="ava" id="ava">' + avatarHtml() + '</div>' +
        '</div>' +
      '</div>' +


      '<div class="car-row">' +
      '<div class="stat-side">' +
        '<div class="si-hi" id="rngTap"><div class="si-hi-k">续航里程</div><div class="si-hi-v">' +
          (rng === null || rng === 0 ? '—' : Math.round(rng)) + '<em>km</em></div></div>' +
        '<div class="si"><div class="si-k">电压</div><div class="si-v">' + (v === null ? '—' : v.toFixed(1) + 'V') + '</div></div>' +
        '<div class="si"><div class="si-k">车内温度</div><div class="si-v">' + (t === null ? '—' : t + '℃') + '</div></div>' +
        '<div class="si"><div class="si-k">最后上报</div><div class="si-v">' + esc(String(dash(d.lastReport)).slice(11, 16)) + '</div></div>' +
        '<div class="si"><div class="si-k">车况</div><div class="si-v"><i class="status-ic ' + cls + '"></i>' +
          '<div class="mq-box" id="condMq"><div class="mq-in" id="condMqIn">' + mqPair(esc(sTxt.replace('车况', ''))) + '</div></div></div></div>' +
        (opList.length ? '<div class="si-open"><div class="mq-box" id="openMq"><div class="mq-in" id="openMqIn">' +
          mqPair(esc(opList.join(' · '))) + '</div></div></div>' : '') +
      '</div>' +
      '<div class="car-stage"><div class="carstack' + (carHue() !== null ? ' tinted' : '') + '"' +
        (carHue() !== null ? ' data-dark="' + (carLight() < 55 ? 1 : 0) + '"' : '') +
        (carHue() !== null ? ' style="--ch:' + carHue() + ';--cl:' + carLight() + '%"' : '') + '>' +
        '<img class="base" src="images/car2/base.png">' +
        carLayers(cl) +
      '</div></div></div>' +

      '<div class="sec-title sec-row"><span>快捷控制</span>' +
        '<span class="eng-state' + (engOn ? ' on' : '') + '"><i></i>' +
        (engOn ? '发动机已启动' : '车辆已熄火') + '</span></div><div class="quick-grid">' +
      quick.map(function (q) {
        var ar = isArmed(q.k);
        return '<button class="quick' + (ar ? ' armed' : '') + '" data-k="' + q.k + '">' +
          '<i class="qm"><img src="images/icons/' + q.i + '"></i>' +
          '<span>' + (ar ? esc(armText(q.k)) : q.t) + '</span></button>';
      }).join('') + '</div>' +

      '<div class="sec-title" style="margin-top:18px;display:flex;justify-content:space-between">' +
      '<span>常用功能</span></div>' +
      '<div class="hm-wrap" id="hGrid">' + fnCards() + '</div></div>';

    var skb = document.getElementById('skinBtn');
    if (skb) skb.addEventListener('click', function () { openSkin(); });
    var ava = document.getElementById('ava');
    if (ava) ava.addEventListener('click', function () { go('account'); });
    var bq = document.getElementById('btBtn');
    if (bq) bq.addEventListener('click', function () { go('ble'); });
    var cs = document.getElementById('carSw');
    if (cs) cs.addEventListener('click', function () { go('carmanage'); });
    var pt = document.getElementById('plateTap');
    if (pt) pt.addEventListener('click', function () {
      editPlate(plateGood(plateOf(d)) ? plateOf(d) : '', function () { viewHome(); });
    });
    var mt = document.getElementById('modelTap');
    if (mt) mt.addEventListener('click', function () { go('userinfo'); });
    bindCarColor(root.querySelector('.car-stage'));
    if (carHue() !== null) applyTintMatrix(carHue(), carLight());
    root.querySelectorAll('.quick').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.__lp) { b.__lp = 0; return; }
        var k = b.getAttribute('data-k');


        // 启动 / 尾门：第一次点只变红等待确认，第二次点才真发
        if (k === 'engine' || k === 'trunk') {
          if (!isArmed(k)) {
            // 点别的按钮先把之前的红取消掉
            Object.keys(armUntil).forEach(function (kk) {
              armUntil[kk] = 0;
            });
            root.querySelectorAll('.quick.armed').forEach(function (x) {
              x.classList.remove('armed');
              var s0 = x.querySelector('span');
              var kk0 = x.getAttribute('data-k');
              if (s0 && kk0 === 'engine') s0.textContent = ((api.liveCar() || {}).eng === '1') ? '熄火' : '启动';
              else if (s0 && kk0 === 'trunk') s0.textContent = trunkOpenNow() ? '关尾箱' : '开尾箱';
            });
            armUntil[k] = Date.now() + 6000;
            b.classList.add('armed');
            var sp = b.querySelector('span');
            if (sp) sp.textContent = armText(k);
            setTimeout(function () {
              if (!isArmed(k)) {
                var bb = root.querySelector('.quick[data-k="' + k + '"]');
                if (bb) {
                  bb.classList.remove('armed');
                  var s2 = bb.querySelector('span');
                  if (s2) s2.textContent = (k === 'engine') ? (((api.liveCar() || {}).eng === '1') ? '熄火' : '启动') : (trunkOpenNow() ? '关尾箱' : '开尾箱');
                }
              }
            }, 6300);
            return;
          }
          armUntil[k] = 0;
          b.classList.remove('armed');
          b.classList.add('sending');
          var s1 = b.querySelector('span');
          if (s1) s1.textContent = '发送中…';
          setTimeout(function () { b.classList.remove('sending'); }, 1500);
          doQuick(k);
          return;
        }
        doQuick(k);
      });
      // 长按「车窗」→ 车窗配置页（校准入口，按钮上直接能摸到）
      if (b.getAttribute('data-k') === 'window') bindPress(b, 700, function () { go('wincfg'); });
    });
    // 隐藏入口：长按车名 1.5 秒 → 车窗校准面板（普通用户碰不到）
    bindPress(document.getElementById('plateTap'), 1500, function () { wndTools(); });
    root.querySelectorAll('#hGrid .hm-card').forEach(function (b) {
      b.addEventListener('click', function (e) {
        if (_justDragged) { e.preventDefault(); e.stopPropagation(); return; }
        doMenu(b.getAttribute('data-m'));
      });
    });
    bindWincfgLong(root);
    startMq();
  }

  // ---------- 启动 / 尾门：点一下先变红，再点一下才真发指令 ----------
  var armUntil = {};       // 按钮 -> 确认到期时间戳
  function isArmed(k) { return !!(armUntil[k] && Date.now() < armUntil[k]); }
  function trunkOpenNow() {
    var b = {};
    try { b = stateBits() || {}; } catch (e) {}
    return on1((api.liveCar() || {}).trunk) || b.trunk === '1';
  }
  function armText(k) {
    var e = (api.liveCar() || {}).eng === '1';
    if (k === 'engine') return e ? '再点熄火' : '再点启动';
    if (k === 'trunk') return trunkOpenNow() ? '再点关尾门' : '再点开尾门';
    return '';
  }

  // ---------- 车况文字太长时横向流水（跑马灯），不把内容截掉 ----------
  var mqState = {};
  function mqPair(t) {
    return '<span class="mq-seg">' + t + '</span><span class="mq-seg mq-gap">　　</span>' +
      '<span class="mq-rest"><span class="mq-seg">' + t + '</span><span class="mq-seg mq-gap">　　</span></span>';
  }
  function startMq() {
    [['condMq', 'condMqIn'], ['openMq', 'openMqIn']].forEach(function (pp) {
      var box = document.getElementById(pp[0]), inn = document.getElementById(pp[1]);
      if (!box || !inn) { delete mqState[pp[0]]; return; }
      var rest = inn.querySelector('.mq-rest');
      if (rest) rest.style.display = '';                 // 先恢复两份再量宽度
      var halfW = Math.ceil(inn.scrollWidth / 2);
      var over = halfW - box.clientWidth;
      if (over < 6) {                                    // 放得下就只显示一遍，不滚
        if (rest) rest.style.display = 'none';
        delete mqState[pp[0]];
        return;
      }
      var dur = Math.max(5, Math.round(halfW / 38));      // 约 38px/秒，慢慢走
      var st0 = mqState[pp[0]];
      var txt = inn.textContent || '';
      var delay = 0;
      if (st0 && st0.dur === dur && st0.txt === txt) {
        // 首页每 2 秒重绘一次，靠负延迟接着上次的相位，画面不会跳回开头
        delay = -(((Date.now() - st0.since) / 1000) % dur);
      } else {
        mqState[pp[0]] = { dur: dur, since: Date.now(), txt: txt };
      }
      inn.style.animationDuration = dur + 's';
      inn.style.animationDelay = delay.toFixed(2) + 's';
      inn.classList.add('run');
    });
  }

  function confirmMid(title, content, okTxt) {
    return new Promise(function (resolve) {
      var m = document.createElement('div');
      m.className = 'cf-mask';
      m.innerHTML = '<div class="cf-box">' +
        '<div class="cf-ic">!</div>' +
        '<div class="cf-t">' + title + '</div>' +
        '<div class="cf-c">' + content + '</div>' +
        '<div class="cf-btns"><button class="cf-no">取消</button><button class="cf-ok">' + (okTxt || '确定') + '</button></div>' +
        '</div>';
      document.body.appendChild(m);
      requestAnimationFrame(function () { m.classList.add('in'); });
      function done(v) {
        m.classList.remove('in');
        setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 180);
        resolve(v);
      }
      m.querySelector('.cf-no').addEventListener('click', function () { done(false); });
      m.querySelector('.cf-ok').addEventListener('click', function () { done(true); });
      m.addEventListener('click', function (ev) { if (ev.target === m) done(false); });
    });
  }

  /** 当前车窗是不是开着（服务器给了 wndst / 各窗字段就算得出来） */
  function winOpened() {
    try {
      var lc = api.liveCar() || {};
      var w = lc.window;
      if (w === undefined || w === null || w === '') return false;
      if (typeof w === 'number') return w !== 0;
      if (typeof w === 'boolean') return w;
      var t = String(w);
      if (t === '0' || t === 'false') return false;
      if (/关|闭|正常|全关/.test(t)) return false;
      return true;
    } catch (e) { return false; }
  }

  /** 车窗二选一：弹出"开窗（下降）/ 关窗（上升）"，默认把当前相反的那个放第一 */
  function pickWin(isOpen) {
    return new Promise(function (resolve) {
      var m = document.createElement('div');
      m.className = 'cf-mask';
      var first = isOpen ? 'close' : 'open';
      var aTxt = first === 'open' ? '开窗' : '关窗';
      var bTxt = first === 'open' ? '关窗' : '开窗';
      var bAct = first === 'open' ? 'close' : 'open';
      m.innerHTML = '<div class="cf-box">' +
        '<div class="cf-ic">!</div>' +
        '<div class="cf-t">车窗操作</div>' +
        '<div class="cf-c">' + (isOpen ? '现在车窗是开着的。要升窗关上，还是再降下来？' : '现在车窗是关着的。要降窗打开，还是升窗关紧？') + '</div>' +
        '<div class="cf-win-btns">' +
        '<button class="cf-win-btn primary" data-a="' + first + '">' + aTxt +
        '<span class="cf-win-sub">' + (first === 'open' ? '降下来' : '升上去') + '</span></button>' +
        '<button class="cf-win-btn ghost" data-a="' + bAct + '">' + bTxt +
        '<span class="cf-win-sub">' + (bAct === 'open' ? '降下来' : '升上去') + '</span></button>' +
        '</div>' +
        '<button class="cf-win-cancel" data-a="">取消</button></div>';
      document.body.appendChild(m);
      requestAnimationFrame(function () { m.classList.add('in'); });
      function done(v) {
        m.classList.remove('in');
        setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 180);
        resolve(v);
      }
      m.querySelectorAll('button[data-a]').forEach(function (b) {
        b.addEventListener('click', function () { done(b.getAttribute('data-a') || null); });
      });
      m.addEventListener('click', function (ev) { if (ev.target === m) done(null); });
    });
  }

  // ---------- 本机账号本：记录登录过的账号，切换时免密 ----------
  var ACCT_KEY = 'kc_accounts';
  function b64e(x) { try { return 'b64:' + btoa(unescape(encodeURIComponent(String(x)))); } catch (e) { return 'raw:' + String(x); } }
  function b64d(x) {
    x = String(x || '');
    if (x.indexOf('b64:') === 0) { try { return decodeURIComponent(escape(atob(x.slice(4)))); } catch (e) { return ''; } }
    if (x.indexOf('raw:') === 0) return x.slice(4);
    if (/^[0-9a-fA-F]+$/.test(x) && x.length % 2 === 0) {   // bundle 里那套 hex 混淆
      var o = '';
      for (var i = 0; i + 1 < x.length; i += 2) o += String.fromCharCode(parseInt(x.substr(i, 2), 16) ^ 0x5a);
      return o;
    }
    return '';
  }
  function acctBook() {
    var a = null;
    try { a = wx.getStorageSync(ACCT_KEY); } catch (e) {}
    if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = null; } }
    if (!a || typeof a !== 'object' || a instanceof Array) a = {};
    return a;
  }
  function acctList() {
    var b = acctBook();
    var out = [];
    function push(name, pwd, ssk, uid, tid, at) {
      if (!name) return;
      for (var i = 0; i < out.length; i++) if (out[i].name === name) {
        if (!out[i].pwd && pwd) out[i].pwd = pwd;
        return;
      }
      out.push({ name: String(name), pwd: pwd || '', ssk: ssk || '', uid: uid || '', tid: tid || '', at: at || 0 });
    }
    try {
      (window.KCAcct && window.KCAcct.list ? window.KCAcct.list() : []).forEach(function (x) {
        push(x.name, x.pwd, x.ssk, x.uid, x.tid, x.at);
      });
    } catch (e) {}
    Object.keys(b).forEach(function (n) {
      var o = b[n] || {};
      push(n, b64d(o.p), o.ssk, o.uid, o.tid, o.at);
    });
    var cur = api.getSession() || {};
    push(cur.name || cur.uid, '', cur.ssk, cur.uid, cur.tid, Date.now());
    return out.sort(function (x, y) { return (y.at || 0) - (x.at || 0); });
  }
  function acctRemember(name, pwd) {
    if (!name) return;
    try {
      var st = api.getSession() || {};
      var b = acctBook();
      var old = b[name] || {};
      b[name] = {
        uid: st.uid || old.uid || '', tid: st.tid || old.tid || '',
        ssk: st.ssk || old.ssk || '', at: Date.now(),
        p: pwd ? b64e(pwd) : (old.p || '')
      };
      wx.setStorageSync(ACCT_KEY, b);
    } catch (e) {}
  }
  function acctSwitch(a) {
    wx.showLoading({ title: '切换中…', mask: true });
    var pwdOk = a.pwd ? api.login(a.name, a.pwd) : Promise.reject(new Error('no-pwd'));
    return pwdOk.then(function () {
      acctRemember(a.name, a.pwd);
      return null;
    }).catch(function () {
      var KC = window.KCAcct;
      if (KC && KC.switch) return KC.switch(a.name).then(function (r) { if (!r) throw new Error('no-session'); });
      throw new Error('no-pwd');
    }).then(function () {
      wx.hideLoading();
      try { api.fetchStatus(true).catch(function () {}); } catch (e) {}
      wx.showToast({ title: '已切到 ' + a.name, icon: 'success' });
      setTimeout(function () { go('home'); }, 300);
    }).catch(function () {
      wx.hideLoading();
      try { wx.setStorageSync('kc_last_account', a.name); } catch (e) {}
      try { api.clearAuto(); } catch (e) {}
      wx.showModal({
        title: '这个账号要输一次密码',
        content: '本机没存它的密码，先登一次，之后就点一下就能切。',
        showCancel: true, confirmText: '去登录',
        success: function (r) { if (r.confirm) go('login'); }
      });
    });
  }

  // ---------- 指令通道：蓝牙连着就走本地 BLE，绝不再落到 www.zxy268.com ----------
  // 以前是 bt.connected && bt.ready 才走蓝牙，握手没成 / 链路掉了就掉进网络分支，
  // 免登录蓝牙模式下根本没有会话，wx.request 必然报 “Unable to resolve host”。
  function bleSt() { try { return ble.getState() || {}; } catch (e) { return {}; } }
  var BLE_KEY = {
    unlock: 'unlock', lock: 'lock',
    trunk: 'trunk', trunkClose: 'trunk',
    windowClose: 'windowClose', windowOpen: 'windowOpen',
    find: 'find', engineOn: 'engineOn', engineOff: 'engineOff'
  };
  /** 蓝牙这条不通时的网络兜底：服务器隧道下发，车机联网就能执行 */
  function netFallback(k) {
    if (bleOnly()) {
      return Promise.reject(new Error('现在是蓝牙模式，没登录会话，网络下发不了。点右上角蓝牙图标重连，或退出蓝牙模式再试'));
    }
    return api.control(k).then(function (r) {
      if (r && r.ok === false) throw new Error((r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '服务器拒绝');
      return { via: 'net', r: r };
    });
  }

  /** 统一下发：蓝牙在就只走蓝牙（先确保握手）；蓝牙模式没连就直说，不走网络 */
  function sendCmd(bleKey, netKey) {
    var st = bleSt();
    if (st.connected) {
      if (!bleKey) return Promise.reject(new Error('这条指令蓝牙通道发不了，得车机在线才能下发'));
      // 已有握手：直接蓝牙发，最快
      if (st.ready) {
        return ble.control(bleKey).then(function () { return { via: 'ble' }; })
          .catch(function () { return netFallback(netKey || bleKey); });
      }
      // 没握手：先顺带发明文一帧（有的固件认），然后一定再走网络下发——
      // 明文写进去不代表车机执行，不能拿它当成功，否则界面报“已收到”而车不动。
      return ble.controlPlain(bleKey).catch(function () { return null; })
        .then(function () { return netFallback(netKey || bleKey); });
    }
    if (bleOnly()) {
      throw new Error('现在是蓝牙模式，车机还没连上。点首页右上角那个蓝牙图标连上车机再操作');
    }
    return (api.control(netKey || bleKey)).then(function (r) { return { via: 'net', r: r }; });
  }

  // 断油（防抢）开着，车怎么都点不着；洗车模式/启动前要把它放通
  function oilCutOn() {
    try { var v = extVal('303141'); return v === 1 || v === '1'; } catch (e) { return false; }
  }
  function oilRestore() {
    var body = { operator: '1' };
    var tid = extTid();
    if (tid) body.tid = tid;
    body['303142'] = '1';
    return api.call('303142', body, { timeout: 45000 }).then(function (r) {
      return { ok: !!(r && r.ok), why: (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线' };
    });
  }

  async function doQuick(k) {
    if (busy) return;
    var eng = (api.liveCar() || {}).eng === '1';
    // 车窗要按"开/关"选一下，不能固定只升窗；没启动发动机不给点
    if (k === 'window') {
      if (eng !== true && !(eng === '1' || (api.liveCar() || {}).eng === '1')) {
        wx.showModal({
          title: '请先启动车辆',
          content: '车窗只能在发动机启动后才能控制。先点“启动”，等车着起来再操作车窗。',
          showCancel: false, confirmText: '知道了'
        });
        return;
      }
      var pick = await pickWin(winOpened());
      if (!pick) return;
      var wkey = pick === 'open' ? 'windowOpen' : 'windowClose';
      return runQuick(k, wkey, wkey);
    }
    var engKey = eng ? 'engineOff' : 'engineOn';
    if (k === 'trunk') {
      var topen = trunkOpenNow();
      return runQuick('trunk', topen ? 'trunkClose' : 'trunk', topen ? 'trunkClose' : 'trunkOpen');
    }
    var bkey = { unlock: 'unlock', lock: 'lock', trunk: 'trunk', find: 'find', engine: engKey }[k];
    var nkey = { unlock: 'unlock', lock: 'lock', trunk: 'trunkOpen', find: 'horn', engine: engKey }[k];
    return runQuick(k, bkey, nkey);
  }

  async function runQuick(k, bkey, nkey) {
    var st = bleSt();
    busy = true;
    try {
      wx.showLoading({ title: st.connected ? '蓝牙发送…' : '指令下发中…', mask: true });
      var r = await sendCmd(bkey, nkey);
      wx.hideLoading();
      if (r && r.via === 'ble') {
        wx.showToast({ title: '已发送', icon: 'success' });
        setTimeout(refreshHome, 800);
      } else {
        wx.showToast({ title: r && r.via === 'net' ? '已下发到服务器，约 30 秒生效' : '车机已收到', icon: 'none', duration: 2600 });
        setTimeout(refreshHome, 1500);
        setTimeout(refreshHome, 45000);
      }
    } catch (e) {
      wx.hideLoading();
      var msg = (e && e.message) || '发送失败';

      if (/握手|配对/.test(String(msg || ''))) {
        var pin2 = '';
        try { pin2 = ble.autoPin ? ble.autoPin() : ''; } catch (e3) {}
        wx.showModal({
          title: '要先在系统蓝牙里配对',
          content: '车机是加密蓝牙，手机没跟它配对时它会直接把指令丢掉（所以“连上了却没反应”）。\n\n1. 点“去配对”，打开手机蓝牙设置\n2. 找到「88880157」点“配对”\n3. 配对码 ' + (pin2 || '005529') + '\n\n配好回这里再点一次控车。\n若系统提示“该设备不允许配对”，说明车机配对位被原厂 App 或旧手机占满，需先在原厂 App 解绑这台车。',
          confirmText: '去配对',
          cancelText: '稍后',
          success: function (r3) {
            if (!r3.confirm) return;
            try {
              if (ble.openBtSettings) ble.openBtSettings();
              else if (wx.openSystemBluetoothSetting) wx.openSystemBluetoothSetting({});
            } catch (e4) {}
          }
        });
      }
      else { wx.showModal({ title: st.connected ? '蓝牙没发出去' : '没发出去', content: msg, showCancel: false }); }
    }
    busy = false;
  }

  /** 配对向导：车机是加密蓝牙，手机没跟它配对时它会把指令直接丢掉，
   *  这一步只能在系统蓝牙里完成（我们调 createBond 会被车机拒）。 */
  window.__pairWizard = function (msg) {
    var pin = '';
    try { pin = ble.autoPin ? ble.autoPin() : ''; } catch (e) {}
    wx.showModal({
      title: '要先在系统蓝牙里配对',
      content: '车机是加密蓝牙，手机没跟它配对时，它收到指令会直接丢掉（所以显示“连上了却没反应”）。\n\n1. 点“去配对”，打开手机蓝牙设置\n2. 找到「88880157」，点“配对”\n3. 配对码 ' + (pin || '005529') + '\n\n配好后回这里再点一次控车。\n\n如果系统仍提示“该设备不允许配对”，说明车机的配对位被原厂 App 或旧手机占满了，要先在原厂 App 里把这台车解绑。',
      confirmText: '去配对',
      cancelText: '稍后',
      success: function (r) {
        if (!r.confirm) return;
        try {
          if (ble.openBtSettings) ble.openBtSettings();
          else if (wx.openSystemBluetoothSetting) wx.openSystemBluetoothSetting({});
        } catch (e) {}
      }
    });
  };

  /** 车窗配置：给这台车选一次，之后门窗显示按它来 */
  // ---------- 车窗位校准：每台车的位图不一样，按实车学一遍最准 ----------
  var WND_KEYS = ['lf', 'rf', 'lb', 'rb', 'top'];
  var WND_CN = { lf: '左前', rf: '右前', lb: '左后', rb: '右后', top: '天窗' };

  function curVst() {
    var d = (api.getStatus().data) || {};
    var v = (d.raw && d.raw.lloc && d.raw.lloc.vst) ? String(d.raw.lloc.vst) : '';
    if (!v) { var bs = bleSt(); if (bs && bs.vst) v = String(bs.vst); }
    v = v.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    return v.length >= 8 ? v : '';
  }
  /** 判定 vst 第 idx 位（0 = 最右/最低位） */
  function vstBit(vst, idx) {
    if (!vst || idx === undefined || idx === null || idx < 0) return false;
    var bin = '';
    for (var i = 0; i < vst.length; i++) bin += parseInt(vst.charAt(i), 16).toString(2).padStart(4, '0');
    var p = bin.length - 1 - idx;
    return p >= 0 && bin.charAt(p) === '1';
  }
  function wndMap() {
    try {
      var o = JSON.parse(cfg('kc_wndmap', '') || '{}');
      if (!o || typeof o !== 'object') return null;
      var any = false;
      WND_KEYS.forEach(function (k) {
        var e = o[k];
        if (e === undefined || e === null) return;
        if (typeof e === 'number') o[k] = { b: e, inv: false };   // 兼容旧格式
        else if (typeof e === 'object' && e.b !== undefined) { e.inv = !!e.inv; }
        else return;
        any = true;
      });
      return any ? o : null;
    } catch (e) {}
    return null;
  }
  /** 按校准项读一位（可能是反相位，1=关） */
  function mapBit(vst, e) {
    if (!e || e.b === undefined) return undefined;
    var v = vstBit(vst, e.b);
    return e.inv ? !v : v;
  }
  function wndMapSet(o) { try { cfgSet('kc_wndmap', o ? JSON.stringify(o) : ''); } catch (e) {} }

  /** 主动拉最新状态字：联网模式自动刷新 30 秒一次，校准必须自己催 */
  async function freshVst(tries) {
    tries = tries || 3;
    var last = '';
    for (var i = 0; i < tries; i++) {
      if (!bleOnly()) { try { await api.fetchStatus(); } catch (e) {} }
      last = curVst();
      try { wx.showLoading({ title: '读状态字 ' + (last ? last.slice(-6) : '…'), mask: true }); } catch (e) {}
      if (i < tries - 1) await new Promise(function (r) { setTimeout(r, 3000); });
    }
    return last;
  }

  /** 等状态字变化（最多 ms），返回最新 */
  function waitVst(prev, ms) {
    return new Promise(function (res) {
      var t0 = Date.now();
      var iv = setInterval(function () {
        var v = curVst();
        if (v && v !== prev) { clearInterval(iv); res(v); return; }
        if (Date.now() - t0 > ms) { clearInterval(iv); res(v || ''); }
      }, 350);
    });
  }
  function bitList(vst) {
    var out = [];
    if (!vst) return out;
    var bin = '';
    for (var i = 0; i < vst.length; i++) bin += parseInt(vst.charAt(i), 16).toString(2).padStart(4, '0');
    for (var p = 0; p < bin.length; p++) if (bin.charAt(p) === '1') out.push(bin.length - 1 - p);
    return out;
  }

  async function wndLearn() {
    var wcfg = winCfg();
    if (!curVst()) {
      wx.showModal({ title: '车机还没上报状态', content: '先等首页刷出车况（或连上车机），再来校准。', showCancel: false });
      return;
    }
    var ok = await confirmMid('校准车窗', '下面按你选的这一档来，只学这一档里的窗，每一步只动一块，程序自己记住是哪一位。\n全程大概 1 分钟，中途别切走。', '开始');
    if (!ok) return;
    var STEPCN = { lf: '左前窗', rf: '右前窗', lb: '左后窗', rb: '右后窗', top: '天窗' };
    // 学哪几块，由上面选的“一键升降”档位决定：仅主驾就只学左前一块，
    // 前排两窗学两块，四窗学四块，四窗+天窗才连天窗一起学，不再一律按 5 块硬走
    var keys = wcfg >= 3 ? ['lf', 'rf', 'lb', 'rb', 'top']
      : (wcfg >= 2 ? ['lf', 'rf', 'lb', 'rb'] : (wcfg >= 1 ? ['lf', 'rf'] : ['lf']));
    var closedTip = wcfg >= 3 ? '把四块窗（含天窗）全部关好'
      : (wcfg >= 2 ? '把四块窗全部关好'
      : (wcfg >= 1 ? '把左前、右前两块窗关好' : '把主驾（左前）这一块窗关好'));
    var steps = [{ k: 'base', t: closedTip + '，然后点“已关好”' }];
    keys.forEach(function (k) {
      steps.push({
        k: k,
        t: k === 'top'
          ? '只把【天窗】打开，点“开好了”'
          : (keys.length === 1
            ? '只把【' + STEPCN[k] + '】降下来，点“降好了”'
            : '只把【' + STEPCN[k] + '】降下来（其它窗保持关闭），点“降好了”')
      });
    });
    var base = '';
    var map = {};
    var used = {};
    for (var i = 0; i < steps.length; i++) {
      var st = steps[i];
      var go2 = await confirmMid('第 ' + (i + 1) + '/' + steps.length + ' 步', st.t, st.k === 'base' ? '已关好' : '好了');
      if (!go2) { wx.showToast({ title: '校准中断，没保存', icon: 'none' }); return; }
      wx.showLoading({ title: '读状态字…', mask: true });
      var v = await freshVst(3);
      if (!v) { wx.hideLoading(); wx.showToast({ title: '没读到状态字，退出去重来', icon: 'none', duration: 2600 }); return; }
      if (st.k === 'base') {
        wx.hideLoading();
        base = v;
        wx.showToast({ title: '基准已记录 ' + v.slice(-4), icon: 'none' });
        continue;
      }
      var pick = function (vv) {
        var cur = bitList(vv), bs = bitList(base);
        var on = cur.filter(function (b) { return bs.indexOf(b) < 0 && !used[b]; });
        var off = bs.filter(function (b) { return cur.indexOf(b) < 0 && !used[b]; });
        if (on.length === 1) return { b: on[0], inv: false };
        if (off.length === 1) return { b: off[0], inv: true };   // 有的是“1=关”，降价时这一位会掉
        if (on.length) return { b: on[on.length - 1], inv: false };
        if (off.length) return { b: off[off.length - 1], inv: true };
        return null;
      };
      var hit = pick(v);
      if (!hit) {
        // 服务器慢半拍，再催一轮（约 7 秒）
        await new Promise(function (r) { setTimeout(r, 3500); });
        v = await freshVst(2);
        hit = pick(v);
      }
      wx.hideLoading();
      if (!hit) {
        var skip = await confirmMid('这块窗读不到变化',
          '窗动了、车机也在上报，但这台车没把这一位单独写进状态字（0x04 就是一直亮的死位）。\n蓝牙模式下状态帧是实时的，那边校准最准；也可以先跳过这块。',
          '跳过这块');
        if (!skip) { wx.showToast({ title: '校准中断，没保存', icon: 'none' }); return; }
        continue;
      }
      map[st.k] = hit;
      used[hit.b] = 1;
      wx.showToast({ title: WND_CN[st.k] + '窗 → 第' + hit.b + '位' + (hit.inv ? '(反相)' : ''), icon: 'none' });
    }
    wndMapSet(map);
    // 档位以用户手选为准，校准只负责把这一档里的窗位学会，不再擅自改档
    var txt = keys.filter(function (k) { return map[k] !== undefined; })
      .map(function (k) { return WND_CN[k] + ' 第' + map[k].b + '位' + (map[k].inv ? '(反相)' : ''); }).join('、');
    var lost = keys.filter(function (k) { return map[k] === undefined; });
    wx.showModal({
      title: '校准完成',
      content: '这一档（' + WIN_NAMES[wcfg] + '）记下了：' + (txt || '（空）') + '。' +
        (lost.length ? '\n' + lost.map(function (k) { return WND_CN[k]; }).join('、') + ' 没读到单独位，暂按车机总位显示。' : ''),
      showCancel: false
    });
    if (cur === 'wincfg') viewWincfg();
    else if (cur === 'home' || cur === 'status') viewHome();
  }

  /** 隐藏入口：长按「车窗配置」卡片才出现的高级工具（普通用户看不到） */
  function wndTools() {
    wx.showActionSheet({
      itemList: ['校准车窗（按实车学一遍）', '清除校准数据'],
      success: function (r) {
        if (r.tapIndex === 0) { wndLearn(); return; }
        wndMapSet(null);
        wx.showToast({ title: '已清除', icon: 'none' });
        if (cur === 'home' || cur === 'status') viewHome();
      }
    });
  }
  function bindWincfgLong(box) {
    if (!box) return;
    box.querySelectorAll('.menu[data-m="wincfg"]').forEach(function (b) {
      var tm = null;
      var clearT = function () { if (tm) { clearTimeout(tm); tm = null; } };
      b.addEventListener('touchstart', function () {
        clearT();
        tm = setTimeout(function () { tm = null; vibr(20); wndTools(); }, 700);
      }, { passive: true });
      b.addEventListener('touchmove', clearT, { passive: true });
      b.addEventListener('touchend', clearT);
      b.addEventListener('touchcancel', clearT);
    });
  }

  /** 通用长按：按住 ms 毫秒触发，触发后吞掉随后那次 click */
  function bindPress(el, ms, fn) {
    if (!el) return;
    var tm = null;
    var clear = function () { if (tm) { clearTimeout(tm); tm = null; } };
    el.addEventListener('touchstart', function () {
      clear();
      tm = setTimeout(function () { tm = null; el.__lp = 1; try { vibr(20); } catch (e) {} fn(); }, ms);
    }, { passive: true });
    el.addEventListener('touchmove', clear, { passive: true });
    el.addEventListener('touchend', clear);
    el.addEventListener('touchcancel', clear);
    el.addEventListener('mousedown', function () {   // 桌面/真机鼠标调试也能用
      clear();
      tm = setTimeout(function () { tm = null; el.__lp = 1; fn(); }, ms);
    });
    el.addEventListener('mouseup', clear);
    el.addEventListener('mouseleave', clear);
  }


  /** 十六进制状态字 → 每个位的 0/1（下标 0 = 最低位） */
  function vstBitsArray(vst) {
    var bin = '';
    for (var i = 0; i < vst.length; i++) {
      var n = parseInt(vst.charAt(i), 16);
      if (isNaN(n)) continue;
      bin += (n & 8 ? '1' : '0') + (n & 4 ? '1' : '0') + (n & 2 ? '1' : '0') + (n & 1 ? '1' : '0');
    }
    return bin;
  }
  /** 两次状态字变化的位：{bit, from, to}，bit 0 = 最低位 */
  function vstDiff(a, b) {
    if (!a || !b) return [];
    a = a.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    b = b.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (a.length !== b.length) return [];
    var A = vstBitsArray(a), B = vstBitsArray(b);
    var out = [];
    for (var i = 0; i < A.length; i++) {
      if (A.charAt(i) !== B.charAt(i)) out.push({ bit: A.length - 1 - i, from: A.charAt(i), to: B.charAt(i) });
    }
    return out;
  }

  /** 状态字观察：实时看哪一位在动，用来判断“后窗到底报不报” */
  var _wndWatch = null;
  /** 车窗配置整页：几块窗 + 按实车校准（原来只有长按才弹，不好找） */
  function viewWincfg() {
    var cfg0 = winCfg();
    var mp = wndMap();
    var mtxt = WND_KEYS.filter(function (k) { return mp && mp[k] !== undefined; })
      .map(function (k) { return WND_CN[k] + ' 第' + mp[k].b + '位' + (mp[k].inv ? '(反相)' : ''); }).join('、');
    var vst = curVst();
    var optHtml = WIN_NAMES.map(function (t, i) {
      return '<div class="row row-tap" data-w="' + i + '" style="justify-content:flex-start;gap:12px">' +
        '<span style="width:20px;height:20px;border-radius:50%;border:1px solid ' +
        (cfg0 === i ? '#2f7cf6;background:#2f7cf6' : '#cfd8e5') + '"></span>' +
        '<span class="k" style="color:' + (cfg0 === i ? '#2f7cf6' : 'inherit') + '">' + t + '</span></div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车窗配置', '') +
      '<div style="font-size:15px;font-weight:600;color:#12203a;margin:16px 2px 0">一键升降开关</div>' +
      '<div class="rows" style="margin-top:10px">' + optHtml + '</div>' +
      '<div style="padding:16px 16px 0"><button id="wndLearn" style="width:100%;height:48px;border:none;border-radius:12px;background:#2f7cf6;color:#fff;font-size:16px;font-weight:600">按实车校准一遍</button></div>' +
      (mp ? '<div style="padding:10px 16px 0"><button id="wndClear" style="width:100%;height:44px;border:none;border-radius:12px;background:transparent;color:#e05555;font-size:14px">清除校准数据</button></div>' : '') +
      '<div style="height:40px"></div></div>';

    root.querySelectorAll('[data-w]').forEach(function (row) {
      row.addEventListener('click', function () {
        cfgSet('kc_wincfg', String(row.getAttribute('data-w')));
        try { vibr(15); } catch (e) {}
        viewWincfg();
      });
    });
    var lb = document.getElementById('wndLearn');
    if (lb) lb.addEventListener('click', function () { wndLearn(); });
    var cb = document.getElementById('wndClear');
    if (cb) cb.addEventListener('click', function () {
      wx.showModal({
        title: '清除校准数据', content: '清掉后回到按车机字段显示车窗状态。',
        confirmText: '清除', success: function (r) {
          if (!r.confirm) return;
          wndMapSet(null);
          wx.showToast({ title: '已清除', icon: 'none' });
          if (cur === 'wincfg') viewWincfg();
        }
      });
    });
  }

  function startWndWatch() {
    _wndWatch = { last: curVst(), log: [], cnt: 0 };
    if (timer) { clearInterval(timer); timer = null; }
    renderWndWatch();
    timer = setInterval(function () {
      if (!_wndWatch) return;
      var done = function () {
        if (!_wndWatch || cur !== 'wincfg') return;
        var v = curVst();
        var prev = _wndWatch.last || '';
        if (!v) { _wndWatch.cnt++; renderWndWatch(); return; }
        if (v !== prev) {
          var d = vstDiff(prev, v);
          var t = new Date();
          var hh = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2) + ':' + ('0' + t.getSeconds()).slice(-2);
          var txt = d.length
            ? d.map(function (x) { return '第' + x.bit + '位 ' + x.from + '→' + x.to; }).join('，')
            : '（长度变了）';
          _wndWatch.log.unshift({ t: hh, from: prev.slice(-6), to: v.slice(-6), txt: txt });
          if (_wndWatch.log.length > 8) _wndWatch.log.length = 8;
          _wndWatch.last = v;
          renderWndWatch();
        }
        _wndWatch.cnt++;
      };
      // 蓝牙模式：状态是实时推上来的，直接采样；联网模式：每轮主动催一次平台
      if (bleOnly()) { setTimeout(done, 0); return; }
      if (api && api.fetchStatus) {
        api.fetchStatus().catch(function () {}).then(function () { setTimeout(done, 120); }).catch(function () {});
      } else done();
    }, 2500);
  }

  function stopWndWatch() {
    _wndWatch = null;
    if (timer) { clearInterval(timer); timer = null; }
    if (cur === 'wincfg') viewWincfg();
  }

  function renderWndWatch() {
    var w = _wndWatch;
    if (!w) return;
    var v = curVst();
    var list = w.log.length ? w.log.map(function (x) {
      return '<div style="padding:8px 0;border-bottom:1px solid #eef1f5;font-size:12px;color:#4a5568">' +
        '<span style="color:#93a1b7">' + x.t + '</span> ' + x.from + ' → ' + x.to +
        '<div style="color:#2f7cf6;margin-top:3px">' + x.txt + '</div></div>';
    }).join('') : '<div style="padding:14px 0;font-size:12px;color:#93a1b7">还没检测到变化。现在去降一块窗（比如左后窗），这里应该几秒内冒出一条。</div>';
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('状态字观察', '') +
      '<div style="margin:14px 16px 0;font-size:12.5px;line-height:1.7;color:#5a6a7e">' +
      '这一步只是验证：窗动了，状态字里的某一位跟着变，说明车机会报这块窗；一位都不变，说明车机固件根本不报它，软件再怎么改也看不见。' +
      '</div>' +
      '<div class="rows" style="margin-top:12px">' +
        '<div class="row"><span class="k">当前状态字</span><span class="v" style="font-family:monospace">' + (v || '未读到') + '</span></div>' +
        '<div class="row"><span class="k">已采样</span><span class="v">' + w.cnt + ' 次 · 每 2.5 秒</span></div>' +
      '</div>' +
      '<div class="rows" style="margin-top:12px;padding:0 14px">' + list + '</div>' +
      '<div style="padding:16px 16px 0"><button id="wndWatchStop" style="width:100%;height:46px;border:none;border-radius:12px;background:#e9f1fd;color:#2f7cf6;font-size:15px">停止观察</button></div>' +
      '<div style="margin:14px 20px 0;font-size:12px;line-height:1.7;color:#9aa6b4">操作顺序：先把窗全关 → 只降左后窗 → 等 10 秒 → 只降右后窗 → 等 10 秒。看记录里出现的是不是“第X位 0→1”。</div>' +
      '<div style="height:40px"></div></div>';
    var sb = document.getElementById('wndWatchStop');
    if (sb) sb.addEventListener('click', stopWndWatch);
  }

  function pickWinCfg() {
    var cur0 = winCfg();
    wx.showActionSheet({
      itemList: [
        '只有主驾一键升降（只显示左前窗）',
        '前排两窗升降（左前 + 右前）',
        '四窗升降（四块窗）',
        '四窗 + 天窗（五块）'
      ],
      success: function (r) {
        cfgSet('kc_wincfg', String(r.tapIndex));
        vibr(20);
        wx.showToast({ title: '已生效：' + WIN_NAMES[r.tapIndex], icon: 'success' });
        if (cur === 'home' || cur === 'status') viewHome();
      }
    });
  }

  function doMenu(m) {
    if (m === 'ac') return go('ac');
    if (m === 'status') return go('status');
    if (m === 'notify') return go('notify');
    if (m === 'maint') return go('maint');
    if (m === 'widgetcfg') return go('widgetcfg');
    if (m === 'ble') return go('ble');
    if (m === 'gps' || m === 'map') return go('map');
    if (m === 'fence') return go('fence');
    if (m === 'track') return go('track');
    if (m === 'carmanage') return go('carmanage');
    if (m === 'recharge') return go('recharge');
    if (m === 'devcfg') return go('devcfg');
    if (m === 'vset') return go('vset');
    if (m === 'wincfg') return go('wincfg');
    if (m === 'help' || m === 'app') return go('help');
    if (m === 'carinfo') return go('carinfo');
    if (m === 'account') return go('account');
    if (m === 'share') return go('share');
    if (m === 'family') return go('family');
    wx.showToast({ title: '这一页下一版补上', icon: 'none' });
  }

  // 从桌面卡片点进来 / 从后台切回前台：立刻刷一次，不用等 30 秒轮询
  window.__resume = function () {
    try { homeTick = 0; } catch (e) {}
    try { refreshHome(); } catch (e) {}
    try { if (typeof cur === 'string' && cur && cur !== 'home' && cur !== 'status') renderCurrent(); } catch (e) {}
  };
  try {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { try { window.__resume(); } catch (e) {} }
    });
    window.addEventListener('focus', function () { try { window.__resume(); } catch (e) {} });
  } catch (e) {}

  var homeBusy = false;
  var probeBusy = false;
  var homeTick = 0;
  var _bleSig = '';
  async function refreshHome() {
    if ((cur !== 'home' && cur !== 'status') || homeBusy) return;
    // 蓝牙模式：没有账号，数据全从车机蓝牙来，状态变了才重画，不做无谓刷新
    if (bleOnly()) {
      var bs = (ble.getState ? ble.getState() : {}) || {};
      var arr = bs.air || {};
      var sig = [bs.connected, bs.connected ? bs.ready : false, bs.locked, bs.window, bs.trunk, bs.vst, bs.volt, bs.inTemp, arr.on, arr.temp, arr.fan].join('|');
      if (sig !== _bleSig) { _bleSig = sig; viewHome(); }
      return;
    }
    if (!homeTick) {
      try {
        api.retryPlatePending().then(function (r) {
          if (r && r.ok && !r.skipped) wx.showToast({ title: '车牌已补同步', icon: 'success' });
        }).catch(function () {});
      } catch (e) {}
    }
    if (!api.hasSession()) return;
    homeBusy = true;
    // 进首页立刻拉一次；之后每 30 秒再对一次（平台那边后来补上的值也能自动回填）
    if (homeTick === 0 || homeTick % 15 === 0) { try { pullCarName(true); } catch (e) {} }
    try {
      await api.fetchStatus();
      renderCurrent();
      pushWidgetData();
      // 每分钟顺手把票据补交给原生一次：网页这边刷新正常，卡片/守护就不该断
      if (!refreshHome._nAt || Date.now() - refreshHome._nAt > 60000) {
        refreshHome._nAt = Date.now();
        try { syncNotifyGuard(); } catch (eN) {}
      }
    } catch (e) {
      // 保持旧数据，不闪错
    }
    homeBusy = false;
    homeTick++;
    // 每 6 秒补一次明细（门窗位图这些只有明细接口才给）
    if ((homeTick === 1 || homeTick % 3 === 0) && (cur === 'home' || cur === 'status')) {
      api.getCarState().then(function () { renderCurrent(); }).catch(function () {});
    }
    // 每 60 秒跑一次续航探针（静默，不挡界面）
    if ((homeTick === 1 || homeTick % 5 === 0) && (cur === 'home' || cur === 'status') && !probeBusy) {
      probeBusy = true;
      api.probeRange().then(function (r) {
        probeBusy = false;
        if (r && r.value > 0) {
          var dd = (api.getStatus().data) || {};
          rangeSave(r.value, mileOf(dd, api.liveCar() || {}));
          renderCurrent();
        }
      }).catch(function () { probeBusy = false; });
    }
  }


  // ==== 桌面卡片：把 APP 已经解析好的真数据推给卡片（15 秒节流）====
  // ==== 体检：把网页自己"有没有票、有没有数据"报给原生，原生弹窗展示 ====
  function reportDiag(tag) {
    try {
      if (!window.KCNotify || !KCNotify.diag) return;
      var o = { tag: tag || '' };
      try { o.hasSession = !!(api.hasSession && api.hasSession()); } catch (e1) {}
      var s = {};
      try { s = (api.getSession && api.getSession()) || {}; } catch (e2) {}
      o.ssk = s.ssk ? String(s.ssk).length : 0;
      o.tid = String((api.curTid && api.curTid()) || s.tid || '');
      var d = {};
      try { d = api.getStatus().data || {}; } catch (e3) {}
      o.dataKeys = Object.keys(d).length;
      var rv = 0;
      try { rv = rangeOf(d, api.liveCar() || {}); } catch (e4) {}
      o.range = Math.round(rv || 0);
      var vv = 0;
      try { vv = num((api.liveCar() || {}).volt); } catch (e5) {}
      o.volt = vv > 0 ? Number(vv > 40 ? vv / 10 : vv).toFixed(1) : '';
      try { o.kicked = !!(api.isKicked && api.isKicked()); } catch (e6) {}
      o.ver = APP_VER;
      KCNotify.diag(JSON.stringify(o));
    } catch (e) {}
  }

  var _wgPushAt = 0;
  function pushWidgetData(force) {
    try {
      if (!window.KCNotify || !KCNotify.push) return;
      if (!force && Date.now() - _wgPushAt < 15000) return;
      var d = api.getStatus().data || {};
      var live = (api.liveCar ? api.liveCar() : {}) || {};
      var rng = rangeOf(d, live);
      if (!(rng > 0)) { var rc = rangeCached(); if (rc) rng = rc.v; }
      var mil = mileOf(d, live);
      var volt = num(live.volt);
      if (!(volt > 0)) {
        try { volt = num((d.raw && d.raw.lloc && (d.raw.lloc.volt || d.raw.lloc.fmvolt))); } catch (e) {}
      }
      if (volt > 40) volt = volt / 10;
      var plate = '';
      try { plate = plateOf(d) || ''; } catch (e) {}
      if (!plate) plate = ls('kc_plate');
      var o = {};
      if (rng > 0) o.range = Math.round(rng);
      if (mil > 0) o.mile = Math.round(mil);
      if (volt > 0) o.volt = Number(volt).toFixed(1);
      if (plate && plateGood(plate)) o.plate = plate;
      try {
        var it = num(live.temp);
        if (!(it > 0) && d.raw && d.raw.lloc) it = num(d.raw.lloc.temp);
        if (it > 60) it = it / 10;
        if (it > -40 && it < 90) o.inTemp = Number(it).toFixed(1);
      } catch (eT) {}
      try { o.model = String(ls('kc_car_model') || '').trim().split(/\s+/).pop() || ''; } catch (eM2) {}
      _wgPushAt = Date.now();
      KCNotify.push(JSON.stringify(o));
    } catch (e) {}
  }

  function renderCurrent() {
    if (cur === 'home') viewHome();
    else if (cur === 'status') viewStatus();
    else if (cur === 'ac') viewAc();
  }

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function modelOf(d) {
    if (bleOnly()) return '蓝牙模式';
    var m = ls('kc_car_model');
    if (m) {
      var y = ls('kc_car_year');
      return (y ? y + '款 ' : '') + m;
    }
    var meta = kcMetaOf(d ? [d.raw, d.state, d.extra, d.devinfo] : []);
    if (meta.MODEL) return meta.MODEL;
    var nm = String((d && d.name) || '').trim();
    // 车牌、纯数字设备号（88880157 这种）都不能当车型显示
    if (!nm || plateGood(nm) || /^\d{5,}$/.test(nm)) return '—';
    return nm;
  }

  var MODELS = [
    '本田 英仕派', '本田 雅阁', '本田 思域', '本田 型格', '本田 CR-V', '本田 皓影', '本田 UR-V', '本田 XR-V',
    '本田 艾力绅', '本田 奥德赛', '本田 飞度', '本田 缤智', '本田 冠道', '本田 致在',
    '丰田 凯美瑞', '丰田 卡罗拉', '丰田 雷凌', '丰田 RAV4荣放', '丰田 汉兰达', '丰田 威兰达', '丰田 亚洲龙',
    '大众 迈腾', '大众 帕萨特', '大众 速腾', '大众 朗逸', '大众 途观L', '大众 ID.4', '大众 ID.6', '大众 CC',
    '奔驰 C级', '奔驰 E级', '奔驰 GLC', '奔驰 A级', '奔驰 GLE',
    '宝马 3系', '宝马 5系', '宝马 X1', '宝马 X3', '宝马 X5',
    '奥迪 A4L', '奥迪 A6L', '奥迪 Q5L', '奥迪 Q3', '奥迪 A3',
    '别克 君越', '别克 君威', '别克 昂科威PLUS', '别克 GL8', '别克 英朗',
    '日产 天籁', '日产 轩逸', '日产 奇骏', '日产 逍客',
    '吉利 星越L', '吉利 博越L', '吉利 银河E5', '吉利 帝豪',
    '现代 菲斯塔', '现代 途胜', '现代 索纳塔', '现代 伊兰特',
    '五菱 缤果', '五菱 宏光MINI', '比亚迪 秦PLUS', '比亚迪 汉', '比亚迪 宋PLUS', '比亚迪 海豹',
    '特斯拉 Model 3', '特斯拉 Model Y', '小鹏 P7', '理想 L6', '问界 M7'
  ];

  function openModelPick(done) {
    var curModel = ls('kc_car_model') || ((api.getStatus().data) || {}).name || '本田 英仕派';
    var curYear = ls('kc_car_year') || '2023';
    var years = [];
    for (var y = 2026; y >= 2008; y--) years.push(String(y));
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">年份 · 车型（上下滑动选）</div>' +
      '<div class="pk-wrap">' +
        '<div class="pk-band"></div>' +
        '<div class="pk-col" id="pkYear"></div>' +
        '<div class="pk-col" id="pkModel"></div>' +
      '</div>' +
      '<input class="md-search" id="pkCustom" placeholder="列表里没有？直接填车型（如 雅阁 e:PHEV）">' +
      '<div class="cf-btns" style="margin-top:12px"><button class="cf-no">取消</button><button class="cf-ok">确定</button></div></div>';
    document.body.appendChild(m);

    var yEl = m.querySelector('#pkYear');
    var mEl = m.querySelector('#pkModel');
    var selY = years.indexOf(curYear); if (selY < 0) selY = 0;
    var selM = MODELS.indexOf(curModel); if (selM < 0) selM = 0;

    function build(el, list, sel, cb) {
      el.innerHTML = '<div class="pk-pad"></div>' +
        list.map(function (x, i) { return '<div class="pk-item' + (i === sel ? ' on' : '') + '">' + esc(x) + '</div>'; }).join('') +
        '<div class="pk-pad"></div>';
      el.scrollTop = sel * 36;
      var t = null;
      el.addEventListener('scroll', function () {
        if (t) clearTimeout(t);
        t = setTimeout(function () {
          var i = Math.round(el.scrollTop / 36);
          i = Math.max(0, Math.min(list.length - 1, i));
          var kids = el.querySelectorAll('.pk-item');
          for (var k = 0; k < kids.length; k++) kids[k].classList.toggle('on', k === i);
          cb(i);
        }, 90);
      });
    }
    build(yEl, years, selY, function (i) { selY = i; });
    build(mEl, MODELS, selM, function (i) { selM = i; });

    function close() { if (m.parentNode) m.parentNode.removeChild(m); }
    m.querySelector('.cf-no').addEventListener('click', close);
    m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
    m.querySelector('.cf-ok').addEventListener('click', function () {
      var custom = String(m.querySelector('#pkCustom').value || '').trim();
      var model = custom || MODELS[selM];
      var year = years[selY];
      lsSet('kc_car_year', year);
      lsSet('kc_car_model', model);
      close();
      wx.showToast({ title: year + '款 ' + model, icon: 'success' });
      if (done) done(model); else renderCurrent();
      syncCarName(model);
    });
  }

  // ---------------- 车况 ----------------
  // 手刹：平台 lloc 实测只回 vst，既没有 brk_han 也没有 brk_fot；vst 的手刹位在实车上恒为 0，
  // 照着它显示“已放下”是假消息。只认明确上报的字段，报不出来就说“车机不上报”。
  function btSt() {
    try { return (ble.getState && ble.getState()) || {}; } catch (e) { return {}; }
  }

  function handbrakeTxt(live) {
    live = live || {};
    var v = live.brake;
    if (v === undefined || v === null || v === '') v = live.brkHan;
    if (v === undefined || v === null || v === '') v = live.brk_fot;
    if (v !== undefined && v !== null && v !== '') return on1(v) ? '已拉起' : '已放下';
    // 平台 lloc 没有手刹字段、vst 的手刹位实车恒 0；退到蓝牙 69 状态帧的状态字
    var st = btSt().st69;
    if (st && st.vst && st.vst.length === 16) {
      return (parseInt(st.vst.substr(4, 2), 16) & 0x01) ? '已拉起' : '已放下';
    }
    return '车机不上报';
  }

  // 蓝牙状态帧面板：把 69 帧原始数据摊开，方便核对偏移对不对
  function openBtFrames() {
    var st = btSt();
    var f = st.st69;
    var lg = (st.log || []).slice();
    var head = '';
    if (f) {
      head = '<div style="font-size:13px;line-height:2">' +
        '<div>电压 <b>' + (f.volt === undefined ? '—' : (f.volt / 10).toFixed(1) + 'V') + '</b>' +
        '　车速 <b>' + (f.speed === undefined ? '—' : f.speed + ' km/h') + '</b></div>' +
        '<div>里程 <b>' + (f.mileage === undefined ? '—' : f.mileage + ' km') + '</b>' +
        '　车温 <b>' + (f.temp === undefined ? '—' : f.temp + '℃') + '</b></div>' +
        '<div style="word-break:break-all;color:#5a6a80;font-size:12px">状态字 ' + esc(String(f.vst)) + '</div>' +
        '<div style="word-break:break-all;color:#5a6a80;font-size:12px">原始 ' + esc(String(f.raw)) + '</div>' +
        '</div>';
    } else {
      head = '<div style="font-size:13px;color:#93a1b7">还没收到蓝牙状态帧。连上车机、开车门或拉手刹后再来看。</div>';
    }
    var list = lg.slice(-6).map(function (x) {
      return '<div style="font-size:11px;color:#5a6a80;word-break:break-all;margin-top:8px;line-height:1.5">' +
        esc((x.mark || '') + ' ' + (x.type || '') + ' ' + (x.seq || '') + ' ' + String(x.data || '')) +
        (x.bad ? ' 解密失败' : '') + '</div>';
    }).join('');
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">蓝牙状态帧</div>' + head +
      '<div style="max-height:250px;overflow:auto;margin-top:6px">' + list + '</div>' +
      '<div class="cf-btns" style="margin-top:14px"><button class="cf-no">关闭</button><button class="cf-ok">复制</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) { m.remove(); } });
    m.querySelector('.cf-no').addEventListener('click', function () { m.remove(); });
    m.querySelector('.cf-ok').addEventListener('click', function () {
      var txt = 'type seq data\n' + lg.map(function (x) {
        return (x.mark || '') + ' ' + (x.type || '') + ' ' + (x.seq || '') + ' ' + String(x.data || '');
      }).join('\n');
      wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制', icon: 'success' }); } });
    });
  }

  var LOCMAP = null;
  function carMoving() {
    var d = (api.getStatus().data) || {};
    var l = api.liveCar() || {};
    var sp = Number(l.speed !== undefined && l.speed !== null ? l.speed : d.speed);
    return isFinite(sp) && sp > 0;
  }
  function locAddrText() {
    var p = carPoint();
    if (!p) return '车机还没上报位置';
    return p.addr || ('坐标 ' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5));
  }
  function initLocCard() {
    var box = document.getElementById('locmap');
    if (!box) return;
    var p = carPoint();
    if (LOCMAP && LOCMAP.getContainer() !== box) {
      try { LOCMAP.remove(); } catch (e) {}
      LOCMAP = null;
    }
    if (!p) { box.innerHTML = '<div class="locempty">车机还没上报位置</div>'; return; }
    if (LOCMAP) return;
    if (!window.L) { box.innerHTML = '<div class="locempty">地图没加载出来</div>'; return; }
    LOCMAP = L.map(box, {
      zoomControl: false, attributionControl: false, scrollWheelZoom: false,
      dragging: true, tap: true, zoomSnap: 0.5
    }).setView([p.lat, p.lng], 15);
    L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
      subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3
    }).addTo(LOCMAP);
    try { L.marker([p.lat, p.lng], { icon: carIcon(), interactive: false }).addTo(LOCMAP); } catch (e) {}
    setTimeout(function () { try { LOCMAP.invalidateSize(); } catch (e) {} }, 160);
  }
  function updLocBar() {
    var d = (api.getStatus().data) || {};
    var p = carPoint();
    var nm = document.getElementById('locPlate'); if (nm) nm.textContent = plateOf(d) || '我的车';
    var st = document.getElementById('locSt');
    if (st) { var mv = carMoving(); st.textContent = mv ? '行驶中' : '静止'; st.className = 'locst' + (mv ? ' mv' : ''); }
    var ad = document.getElementById('locAddr'); if (ad) ad.textContent = locAddrText();
    if (!LOCMAP && p) initLocCard();
  }

  function viewStatus() {
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var v = voltOf(), t = tempOf();
    var rng = rangeOf(d, live);
    var rows = [
      ['车牌', plateOf(d)],
      ['车型', modelOf(d)],
      ['电压', v === null ? '—' : v.toFixed(1) + 'V'],
      ['车内温度', t === null ? '—' : t + '℃'],
      ['续航', (rangeView(d, live).v === null ? '—' : rangeView(d, live).v + ' KM')],
      ['总里程', (function () {
        var m = mileOf(d, live);
        if (m === null) return '—';
        return Math.round(m - mileOff()) + ' KM';
      })()],
      ['车门', (on1(live.doorLF) || on1(live.doorRF) || on1(live.doorLB) || on1(live.doorRB)) ? '已开' : '已关'],
      ['车窗', (function () {
        var w = wndInfo(live, stateBits(), winCfg());
        if (!w.any) return '已关';
        var nm = [];
        if (w.lf) nm.push('左前'); if (w.rf) nm.push('右前');
        if (w.lb) nm.push('左后'); if (w.rb) nm.push('右后'); if (w.top) nm.push('天窗');
        return nm.length ? (nm.join('·') + '未关') : '未关';
      })()],
      ['尾箱', on1(live.trunk) ? '已开' : '已关'],
      ['驻车' + (btSt().st69 ? '(蓝牙)' : ''), handbrakeTxt(live)],
      ['车锁', live.locked === undefined ? '—' : (on1(live.locked) ? '已锁' : '未锁')],
      ['最后上报', d.lastReport || '—'],
      ['蓝牙状态帧', btSt().st69 ? '已收到' : '未收到']
    ];
    var sig = JSON.stringify(rows);

    function rowsHtml() {
      return rows.map(function (r) {
        var tappable = (r[0] === '车型' || r[0] === '总里程' || r[0] === '蓝牙状态帧');
        return '<div class="row' + (tappable ? ' row-tap' : '') + '"' +
          (r[0] === '车型' ? ' id="modelRow"' : (r[0] === '总里程' ? ' id="mileRow"' : (r[0] === '蓝牙状态帧' ? ' id="btRow"' : ''))) +
          '><span class="k">' + esc(r[0]) + '</span><span class="v">' + esc(r[1]) +
          (tappable ? ' ›' : '') + '</span></div>';
      }).join('');
    }

    function bindStatus() {
      var mr = document.getElementById('modelRow');
      if (mr) mr.addEventListener('click', function () { go('userinfo'); });
      var rMap = document.getElementById('toMap');
      if (rMap) rMap.addEventListener('click', function () { go('map'); });
      var lc = document.getElementById('locCard');
      if (lc) lc.addEventListener('click', function () { go('map'); });
      var rMaint = document.getElementById('toMaint');
      if (rMaint) rMaint.addEventListener('click', function () { go('maint'); });
      var br = document.getElementById('btRow');
      if (br) br.addEventListener('click', function () { openBtFrames(); });
      var mlr = document.getElementById('mileRow');
      if (mlr) mlr.addEventListener('click', function () {
        var dd = (api.getStatus().data) || {};
        var liveNow = api.liveCar() || {};
        var curM = mileOf(dd, liveNow);
        if (curM === null) { wx.showToast({ title: '还没读到里程', icon: 'none' }); return; }
        askInput('车上仪表显示的总里程', String(Math.round(curM - mileOff())), function (v) {
          var real = Number(String(v).replace(/[^0-9.]/g, ''));
          if (!real) return;
          try { localStorage.setItem('kc_mile_off', String(Math.round(curM - real))); } catch (e) {}
          wx.showToast({ title: '已按仪表校正', icon: 'success' });
          window.__statusSig = '';
          viewStatus();
        });
      });
    }

    // 已经建过页面就只换数据，绝不重建整页 —— 否则每 2 秒刷新会把地图干掉
    if (document.getElementById('statusRows')) {
      if (window.__statusSig !== sig) {
        var sr0 = document.getElementById('statusRows');
        if (sr0) sr0.innerHTML = rowsHtml();
        window.__statusSig = sig;
        bindStatus();
      }
      updLocBar();
      return;
    }
    window.__statusSig = sig;

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车况状态', '<span style="font-size:12px;color:#93a1b7">2 秒自动刷新</span>') +
      '<div class="rows" id="statusRows">' + rowsHtml() + '</div>' +
      '<div style="font-size:12px;color:#93a1b7;margin:18px 2px 0">位置与提醒</div>' +
      '<div class="rows" style="margin-top:10px">' +
        '<div class="row" id="toMap"><span class="k">车辆位置</span><span class="chev2">›</span></div>' +
        '<div class="row last" id="toMaint"><span class="k">保养进度</span><span class="chev2">›</span></div>' +
      '</div>' +
      '</div>';
    bindStatus();
  }

  // ---------------- 空调 ----------------
  var acTimer = null;
  var acSyncBusy = false, acEngOff = false;
  function acLiveEng() {
    try { return String((api.liveCar() || {}).eng); } catch (e) { return '1'; }
  }

  function repaintAc() {
    if (cur !== 'ac') return;
    // 页面滚动容器是 #root，注意别只读 window 的滚动位置
    var y = (root && root.scrollTop) || window.scrollY || 0;
    viewAc();
    try { if (root) root.scrollTop = y; } catch (e) {}
    try { window.scrollTo(0, y); } catch (e2) {}
  }

  async function syncAc() {
    if (cur !== 'ac' || acSyncBusy) return;
    acSyncBusy = true;
    try {
      await api.fetchStatus(true);
      try { await api.fetchExtras(['203100']); } catch (e) {}
      var a = null;
      try { a = api.readAirP ? await api.readAirP() : (api.readAir ? api.readAir() : null); } catch (e) {}
      acEngOff = (acLiveEng() === '0');
      // 刚下发完的保护期里，回读的往往还是车机执行前的旧帧：
      // 只有回读值已经跟目标对上，才提前解除保护；否则一律以页面上用户刚点的值为准。
      var holding = !!ac.holdUntil && Date.now() < ac.holdUntil;
      if (a) {
        if (typeof a.temp === 'number' && a.temp >= 16) {
          if (ac.wantT !== null && a.temp === ac.wantT) ac.wantT = null;
          if (!holding || ac.wantT === null) ac.temp = a.temp;
        }
        if (typeof a.fan === 'number' && a.fan > 0) {
          if (ac.wantF !== null && a.fan === ac.wantF) ac.wantF = null;
          if (!holding || ac.wantF === null) ac.fan = a.fan;
        }
        if (typeof a.sw === 'boolean') ac.on = a.sw;
        if (typeof a.ac === 'boolean') ac.acOn = a.ac;
        if (typeof a.auto === 'boolean') ac.autoOn = a.auto;
        if (typeof a.cycle === 'boolean') ac.cycleOn = a.cycle;
      }
      if (!holding || (ac.wantT === null && ac.wantF === null)) ac.boost = '';
    } catch (e) {}
    acSyncBusy = false;
    if (cur === 'ac') repaintAc();
  }

  function viewAc() {
    var air = null;
    try { air = api.readAirCache() || api.readAir(); } catch (e) {}
    if (!ac.ready && air) {
      if (typeof air.temp === 'number') ac.temp = air.temp;
      if (typeof air.fan === 'number') ac.fan = air.fan;
      ac.on = !!air.sw;
      ac.acOn = !!air.ac;
      ac.autoOn = !!air.auto;
      ac.cycleOn = !!air.cycle;
      ac.ready = true;
    }
    var d = (api.getStatus().data) || {};
    var outside = num(d.inTemp);
    acEngOff = (acLiveEng() === '0');
    var on = ac.on;
    var dimAll = !on;
    var seen = String(d.lastReport || '').slice(11, 16);

    function act(act_, icon, txt, hot) {
      var cls = (hot && !dimAll) ? ' on' : '';
      return '<div class="aca' + cls + '" data-a="' + act_ + '">' +
        '<div class="aca-ic"><img src="images/icons/' + icon + '"></div>' +
        '<div class="aca-t">' + txt + '</div></div>';
    }

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      navC('空调控制') +
      '<div class="ac-stage"><img src="images/air_car_' + (on ? 'wind' : 'top') + '.jpg"></div>' +
      '<div class="ac-panel">' +
        '<div class="ac-ph"><span class="ac-pt">空调控制</span><span class="ac-ps">车内温度 ' + (outside === null ? '—' : outside) + '℃</span></div>' +
        (acEngOff ? '<div class="ac-off">⏻ 车辆已熄火 · 下面是熄火前的最后设定（' + (seen || '—') + '），启动后才会生效</div>' : '') +
        '<div class="ac-row' + (dimAll ? ' dim' : '') + '">' +
          '<div class="ac-rnd" data-a="t-">−</div>' +
          '<div class="ac-mid"><div class="ac-num' + (dimAll ? ' off' : '') + (ac.boost ? ' hi' : '') + '">' +
            (ac.boost === 'hot' ? 'HI' : (ac.boost === 'cold' ? 'LO' : ac.temp + '<em>℃</em>')) + '</div>' +
          '<div class="ac-lbl">' + (ac.boost === 'hot' ? '极速升温' : (ac.boost === 'cold' ? '极速降温' : '空调温度')) + '</div></div>' +
          '<div class="ac-rnd" data-a="t+">＋</div>' +
        '</div>' +
        '<div class="ac-row sm' + (dimAll ? ' dim' : '') + '">' +
          '<div class="ac-rnd" data-a="f-">−</div>' +
          '<div class="ac-mid"><div class="ac-num' + (dimAll ? ' off' : '') + (ac.fan ? '' : ' dash') + '">' + (ac.fan ? ac.fan + '<em>档</em>' : '—') + '</div>' +
          '<div class="ac-lbl">风量</div></div>' +
          '<div class="ac-rnd" data-a="f+">＋</div>' +
        '</div>' +
        '<div class="ac-acts">' +
          act('power', 'power.png', on ? '关空调' : '开空调', on) +
          act('ac', 'ac_unit.png', ac.acOn ? '关AC' : '开AC', ac.acOn) +
          act('auto', 'auto.png', ac.autoOn ? '关AUTO' : '开AUTO', ac.autoOn) +
          act('hot', 'sun.png', '极速升温', false) +
          act('cold', 'snow.png', '极速降温', false) +
          act('cycle', ac.cycleOn ? 'cycle_in.png' : 'cycle_out.png', ac.cycleOn ? '内循环' : '外循环', ac.cycleOn) +
        '</div>' +
        '<div class="ac-note">' + ((ac.holdUntil && Date.now() < ac.holdUntil)
          ? '指令已下发，车机执行中（约 30～60 秒），执行完会自己跟回来'
          : '下发后车机执行要几十秒，别连着猛点') + '</div>' +
      '</div></div>';

    root.querySelectorAll('[data-a]').forEach(function (b) {
      b.addEventListener('click', function () { doAc(b.getAttribute('data-a')); });
    });
  }

  async function doAc(a) {
    if (busy) return;
    // 免登录蓝牙模式没有会话，空调走网络只会弹域名错误，先拦住并说清楚
    if (bleOnly()) {
      var bs0 = bleSt();
      wx.showModal({
        title: bs0.connected ? '空调要在联网模式下调' : '蓝牙还没连上',
        content: bs0.connected ? '空调指令走的是车机在线通道，免登录蓝牙模式下发不了。登录账号后用联网模式调。'
                               : '先点首页右上角的蓝牙图标连上车机。',
        showCancel: false
      });
      return;
    }
    if (acEngOff) {
      var okStart = await confirmMid('车辆已熄火',
        '空调要车辆上电才执行。现在远程启动吗？启动后再点空调就生效。', '远程启动');
      if (!okStart) return;
      busy = true;
      try {
        wx.showLoading({ title: '启动下发中…', mask: true });
        await sendCmd('engineOn', 'engineOn');
        wx.hideLoading();
        wx.showToast({ title: '启动指令已发送（约40秒到车）', icon: 'none', duration: 2500 });
      } catch (e) {
        wx.hideLoading();
        wx.showToast({ title: '启动失败', icon: 'none' });
      }
      busy = false;
      return;
    }
    busy = true;
    // 车机执行要几十秒：保护期给到 45 秒，这段时间页面认用户刚点的目标值，
    // 回读值一旦跟目标对上就提前解除（逻辑在 syncAc 里）。原来只护 8 秒，
    // 8 秒后旧帧一回写，数字就被打回原样，看上去像"点了半天才动/又跳回去"。
    ac.holdUntil = Date.now() + 45000;
    var p = null;
    try {
      if (a === 'power') {
        ac.on = !ac.on;
        p = api.acPower(ac.on);
        // 开空调后车机套用它自己的记忆设定，温度风量先沿用最后真实值，别留横杠
        ac.wantT = null; ac.wantF = null; ac.boost = '';
      }
      else if (a === 't-' || a === 't+') {
        ac.temp = Math.max(18, Math.min(31, ac.temp + (a === 't+' ? 1 : -1)));
        ac.wantT = ac.temp; ac.boost = '';
        p = api.acTemp(ac.temp);
      } else if (a === 'f-') { ac.fan = Math.max(1, ac.fan - 1); ac.wantF = ac.fan; ac.boost = ''; p = api.acFan(ac.fan); }
      else if (a === 'f+') { ac.fan = Math.min(7, ac.fan + 1); ac.wantF = ac.fan; ac.boost = ''; p = api.acFan(ac.fan); }
      else if (a === 'ac') { p = api.acAc(!ac.acOn); ac.acOn = !ac.acOn; }
      else if (a === 'auto') { p = api.acAuto(!ac.autoOn); ac.autoOn = !ac.autoOn; }
      else if (a === 'cycle') { p = api.acCycle(!ac.cycleOn); ac.cycleOn = !ac.cycleOn; }
      else if (a === 'hot' || a === 'cold') {
        var hot = (a === 'hot');
        // 极速升温/降温：车机执行就是把温度打到上限/下限、风量拉满。
        // 以前这里只发指令、不动页面状态，所以点了温度风量数字一动不动。
        ac.temp = hot ? 32 : 16;
        ac.fan = 7;
        ac.wantT = ac.temp;
        ac.wantF = ac.fan;
        ac.boost = hot ? 'hot' : 'cold';
        ac.on = true;
        // 极速只把温度打到 HI/LO，风量必须单独补一条指令，否则实车风量根本不动
        p = api.acBoost(hot);
        try {
          p = p.then(function () { return api.acFan(7); });
        } catch (eF) {
          try { var pf0 = api.acFan(7); if (pf0 && pf0.catch) pf0.catch(function () {}); } catch (eF2) {}
        }
      }

      viewAc();
      if (p) {
        wx.showLoading({ title: '下发中…', mask: true });
        p.then(function () { wx.hideLoading(); wx.showToast({ title: '已下发', icon: 'success' }); })
          .catch(function (e) { wx.hideLoading(); wx.showToast({ title: (e && e.message) || '下发失败', icon: 'none' }); });
      }
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '失败', icon: 'none' });
    }
    busy = false;
  }

  // ---- 原生渲染试验层（安卓）用的读取接口：只读状态，不下发任何指令 ----
  window.__nativeState = function () {
    var bt = {}; try { bt = ble.getState() || {}; } catch (e) {}
    var s = bt.st69 || {};
    var winTxt = '';
    try { winTxt = winOpened() ? '已开' : '已关'; } catch (e) {}
    return {
      conn: bt.connected ? 1 : 0,
      ac: { on: ac.on ? 1 : 0, temp: ac.temp, fan: ac.fan, boost: ac.boost || '' },
      car: {
        range: s.range == null ? '' : String(s.range),
        volt: s.volt == null ? '' : String(s.volt),
        mileage: s.mileage == null ? '' : String(s.mileage),
        locked: s.locked == null ? '' : String(s.locked),
        window: s.window == null ? '' : String(s.window)
      },
      win: winTxt
    };
  };
  // 原生页面的按键回到网页既有的下发路径，蓝牙/网络协议一行没改
  window.__nativeCmd = function (k) {
    try {
      if (k === 'hot' || k === 'cold' || k === 'power' || k === 't+' || k === 't-' || k === 'f+' || k === 'f-') return doAc(k);
      if (k === 'lock' || k === 'unlock' || k === 'windowOpen' || k === 'windowClose') return sendCmd(k, k);
    } catch (e) {}
    return null;
  };

  // ---------------- 蓝牙 ----------------
  var scanDevs = [];
  function isCarDev(d) {
    var n = String((d && (d.name || d.localName)) || '');
    var mac = String((d && d.deviceId) || '');
    var saved = '';
    try { var t = ble.targetDevice(); saved = (t && t.deviceId) || ''; } catch (e) {}
    if (saved && mac === saved) return true;
    if (/^\d{8}$/.test(n)) return true;
    if (/88880157/.test(n)) return true;
    if (/(honda|inspire|tbox|vcu|obd|car|key|pke)/i.test(n)) return true;
    return false;
  }

  var autoTried = false;
  function bleItemHtml(d) {
    var bt = ble.getState() || {};
    var on = bt.connected && String(bt.deviceId || '') === String(d.deviceId);
    return '<div class="ble-item' + (on ? ' on' : '') + '" data-mac="' + esc(d.deviceId) + '" data-n="' + esc(d.name || '') + '">' +
      '<div><div class="ble-n">' + esc(d.name || d.localName || '未命名设备') + '</div>' +
      '<div class="ble-m">' + esc(d.deviceId) + ' · 信号 ' + esc(d.RSSI) + '</div></div>' +
      '<div class="ble-b">' + (on ? '已连' : '连接') + '</div></div>';
  }


  // 原厂 blescan：蓝牙开关 + 蓝牙状态 / 蓝牙授权 / 定位状态 / 定位授权 / 蓝牙日志 五行列表
  function scanRows(bt) {
    var on = bt.enabled !== false;
    function row(id, label, vId) {
      return '<div class="swrow" id="' + id + '"><div><div class="t">' + label + '</div></div>' +
        '<div class="v" id="' + vId + '">—</div><div class="chev">›</div></div>';
    }
    return '<div class="set-card">' +
      '<label class="swrow"><div><div class="t">蓝牙</div></div>' +
      '<div class="sw"><input type="checkbox" id="ibt"' + (on ? ' checked' : '') + '><span></span></div></label>' +
      row('stBt', '蓝牙状态', 'stBtV') +
      row('stAuth', '蓝牙授权', 'stAuthV') +
      row('stLoc', '定位状态', 'stLocV') +
      row('stLocA', '定位授权', 'stLocAV') +
      '<div class="swrow" id="ilog"><div><div class="t">蓝牙日志</div></div><div class="chev">›</div></div>' +
      '</div>';
  }

  // 把上面几行的值填成真值（蓝牙开关 / 权限 / 定位服务）
  function fillScanRows(bt) {
    function put(id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; }
    var on = bt.enabled !== false;
    put('stBtV', on ? '已打开' : '已关闭');
    if (window.__bleStatus) {
      window.__bleStatus().then(function (r) {
        put('stBtV', r.bt ? '已打开' : '已关闭');
        put('stAuthV', r.auth ? '已授权' : '未授权');
        put('stLocV', r.loc ? '已打开' : '已关闭');
        put('stLocAV', r.authLoc ? '已授权' : '未授权');
      }).catch(function () {
        put('stAuthV', on ? '已授权' : '未授权');
        put('stLocV', '—'); put('stLocAV', '—');
      });
    } else {
      put('stAuthV', on ? '已授权' : '未授权');
      put('stLocV', '—'); put('stLocAV', '—');
    }
  }

  function viewScan() {
    var bt = ble.getState() || {};
    var target = null;
    try { target = ble.targetDevice(); } catch (e) {}

    var cars = scanDevs.filter(isCarDev);
    var others = scanDevs.filter(function (d) { return !isCarDev(d); });
    var stTxt = bt.connected
      ? '已连接 ' + (bt.deviceName || bt.deviceId || '') + '，车况走蓝牙实时'
      : (scanning ? '正在扫描车机…' : '未连接');
    var cardCls = bt.connected ? 'dk on' : 'dk';

    var item = bleItemHtml;

    var carHtml = cars.length ? cars.map(item).join('')
      : '<div class="empty">还没扫到车机，点“重新扫描”，或让车机通电</div>';
    var otherHtml = others.length
      ? '<div class="ble-more" id="more">其他设备 ' + others.length + ' 个 ▾</div><div id="otherList" style="display:none">' + others.map(item).join('') + '</div>'
      : '';
    var lastHtml = (!bt.connected && target && !cars.length)
      ? '<div style="margin-top:10px;font-size:12px;color:#93a1b7;text-align:center">上次连过：' + esc(target.name || target.deviceId) + '</div>' : '';
    var disHtml = bt.connected
      ? '<button class="big-btn" id="dis" style="margin-top:12px;background:#f1f4f9;color:#52627c;box-shadow:none">断开连接</button>' : '';

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button>' +
      '<div class="nav-tc">蓝牙扫描</div>' +
      '<div class="nav-r" style="margin-left:auto;font-size:12px;color:#fff;opacity:.9">' +
      (bt.connected ? esc(bt.deviceName || bt.deviceId || '已连接') : '未连接') + '</div></div>' +
      scanRows(bt) +

      '<div class="ble-group">车机设备<span id="scan" class="rescan">' + (scanning ? '扫描中…' : '重新扫描 ↻') + '</span></div>' +
      '<div class="ble-list" id="list">' + carHtml + '</div>' + lastHtml + otherHtml + disHtml +
      '<div class="dk-tip">像原厂一样：手机蓝牙常开、App 留在后台，靠近车自动连上更快。系统里把本应用加入“电池优化白名单”，避免被清掉。</div>' +
      '</div>';

    fillScanRows(bt);
    var ibt = document.getElementById('ibt');
    if (ibt) ibt.addEventListener('change', function () {
      var on = this.checked;
      cfgSet('kc_bt_sw', on ? '1' : '0');
      if (!on) {
        try { ble.disconnect(); } catch (e) {}
        try { wx.stopBluetoothDevicesDiscovery({}); } catch (e) {}
        wx.showToast({ title: '蓝牙已关，自动连接暂停', icon: 'none' });
        viewScan();
      } else {
        autoTried = false; scanDevs = [];
        try { ble.openAdapter(); } catch (e) {}
        setTimeout(function () { startScanUi(); }, 600);
        viewScan();
      }
    });
    var ia = document.getElementById('stAuth');
    if (ia) ia.addEventListener('click', function () {
      wx.showModal({
        title: '蓝牙授权',
        content: '扫描车机需要“附近设备”权限。去系统设置里把本应用的“附近的设备”和“位置信息”权限都允许。',
        showCancel: true, cancelText: '知道了', confirmText: '去设置',
        success: function (r) { if (r.confirm) { try { ble.openAppSettings(); } catch (e) {} } }
      });
    });
    var ig = document.getElementById('stLoc');
    if (ig) ig.addEventListener('click', function () { try { ble.openLocationSettings(); } catch (e) {} });
    var iga = document.getElementById('stLocA');
    if (iga) iga.addEventListener('click', function () { try { ble.openAppSettings(); } catch (e) {} });
    var ilo = document.getElementById('ilog');
    if (ilo) ilo.addEventListener('click', function () { wx.showToast({ title: '日志上报暂未开放', icon: 'none' }); });

    document.getElementById('scan').addEventListener('click', function () {
      if (scanning) return;
      autoTried = false;
      startScanUi();
    });
    // 原厂文案：点设备先确认“连接蓝牙 / 是否连接选中蓝牙? / 连接 / 取消”
    root.querySelectorAll('.ble-item').forEach(function (it) {
      it.addEventListener('click', function () {
        var mac = it.getAttribute('data-mac'), nm = it.getAttribute('data-n');
        wx.showModal({
          title: '连接蓝牙',
          content: '是否连接选中蓝牙?',
          confirmText: '连接',
          cancelText: '取消',
          success: function (r) {
            if (!r.confirm) return;
            autoTried = true;
            connectUi(mac, nm);
          }
        });
      });
    });
    var more = document.getElementById('more');
    if (more) more.addEventListener('click', function () {
      var ol = document.getElementById('otherList');
      if (!ol) return;
      var shown = ol.style.display !== 'none';
      ol.style.display = shown ? 'none' : 'block';
      more.textContent = '其他设备 ' + others.length + ' 个 ' + (shown ? '▾' : '▴');
    });
    if (!bt.connected && !scanning && scanDevs.length === 0) setTimeout(function () { startScanUi(); }, 300);
    var db = document.getElementById('dis');
    if (db) db.addEventListener('click', async function () {
      try { await ble.disconnect(); } catch (e) {}
      go('ble');
    });
    var btOn = cfg('kc_bt_sw', '1') === '1';
    if (!btOn) {
      var el = document.getElementById('list');
      if (el) el.innerHTML = '<div class="empty">蓝牙已关闭，去数字钥匙页把“蓝牙”打开再扫</div>';
      return;
    }
    if (!bt.connected) {
      if (!scanDevs.length) setTimeout(startScanUi, 300);
      else if (cars.length && !autoTried) {
        autoTried = true;
        connectUi(cars[0].deviceId, cars[0].name);
      }
    }
  }

  function cfg(k, def) {
    try {
      var v = wx.getStorageSync(k);
      if (v === '' || v === undefined || v === null) return def;
      return (typeof v === 'string') ? v : String(v);
    } catch (e) { return def; }
  }
  function cfgSet(k, v) { try { wx.setStorageSync(k, v); } catch (e) {} }
  function vibr(ms) {
    try { if (window.AndroidUi && AndroidUi.vibrate) { AndroidUi.vibrate(ms); return; } } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  var SHAKE_LV_TXT = ['高灵敏', '灵敏', '低灵敏', '正常', '较迟钝', '迟钝', '很迟钝'];

  // 原厂 303457：给车机下"蓝牙手机配对"命令，界面不弹窗，命令回执后车机进配对态、手机自动重连
  function carOnlineSec() {
    try {
      var d = api.getStatus().data || {};
      var t = String(d.lastReport || '').replace(/-/g, '/');
      var ms = Date.parse(t);
      if (!ms) return 99999;
      return Math.round((Date.now() - ms) / 1000);
    } catch (e) { return 99999; }
  }

  var bondPin = '', _firstBondHint = true;

  /**
   * 原厂（BluetoothLeService.createBond）：
   *   蓝牙连接里发 3F010000（303457）→ 1 秒后 createBond()，连接不断开 → 系统弹“是否配对”。
   * 原厂后台常驻蓝牙连接，点一下就能发；我们每次点先重连车机（3~8 秒），之后完全同一套动作。
   */
  var _warming = false, _warmAt = 0;

  var _keepT = null;

  /** 车机空闲几十秒就会把 BLE 踢掉（原厂靠后台扫描服务一直连着）；这里每 12 秒发一条查询把链路养住 */
  function keepAliveBle() {
    if (_keepT) return;
    _keepT = setInterval(function () {
      if (cur !== 'pke') { clearInterval(_keepT); _keepT = null; return; }
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (st.connected && st.ready) {
        try { if (ble.queryAir) ble.queryAir(); } catch (e) {}
      } else {
        _warmAt = 0;
        prewarmBle();
      }
    }, 12000);
  }

  /** 进“蓝牙设置”页就悄悄把车机连上：原厂是后台常驻连接，所以点配对立刻能发；我们靠进页预热补上这一步 */
  function prewarmBle() {
    var st = {};
    try { st = ble.getState() || {}; } catch (e) {}
    if (st.connected && st.ready) return;
    if (_warming) return;
    if (Date.now() - _warmAt < 25000) return;
    var tp = {};
    try { tp = ble.targetDevice() || {}; } catch (e) {}
    var mac = tp.deviceId || '';
    if (!mac) return;
    _warmAt = Date.now();
    _warming = true;
    try { ble.startScan(function () {}); } catch (e) {}
    setTimeout(function () {
      try { ble.stopScan(); } catch (e) {}
      ble.connectMine(mac, tp.name || tp.deviceName || '88880157').then(function () {
        _warming = false;
        keepAliveBle();
      }).catch(function () { _warming = false; });
    }, 5000);
  }

  // 原厂 actions.ble.303457：下发 303457 → tips「操作成功 / 配对指令已下发,等待蓝牙新重连接.」
  // 蓝牙连着时这条命令由蓝牙承载（原厂 BleOF201 就是发 3F 01 00 00），没连则走网络
  function pairCmdOnly() {
    wx.showLoading({ title: '下发中…', mask: true });
    var st = ble.getState() || {};
    var pre = st.connected ? ble.pairStart().catch(function () { return null; }) : Promise.resolve(null);
    return pre.then(function () {
      return api.call('303457', { tid: (api.getSession() || {}).tid }, { timeout: 20000 }).catch(function () { return null; });
    }).then(function () {
      wx.hideLoading();
      wx.showModal({ title: '操作成功', content: '配对指令已下发,等待蓝牙新重连接.', showCancel: false, confirmText: '好' });
      // 下发后车机会重启蓝牙：App 自己重连回来（原厂就是“等待蓝牙新重连接”）
      setTimeout(function () {
        try {
          ble.autoConnect({ silent: true }).then(function (r) {
            if (r && r.ok && r.deviceId) maybeAskBond(r.deviceId);
          }).catch(function () {});
        } catch (e) {}
      }, 2500);
    });
  }

  function pairPhone() {
    return pairCmdOnly();
  }

  /** 预热还在跑就别抢连接，等它结束再判断（两边同时连必 connect:fail） */
  function waitWarm(n) {
    setTimeout(function () {
      if (_warming && n < 16) { waitWarm(n + 1); return; }
      doPairPhone();
    }, 2000);
  }

  function doPairPhone() {
    var d0 = {};
    try { d0 = api.getStatus().data || {}; } catch (e) {}
    var mac = '', name = '88880157';
    try { mac = (ble.getState() || {}).deviceId || ''; } catch (e) {}
    try { var t = ble.targetDevice() || {}; mac = mac || t.deviceId || ''; name = t.name || t.deviceName || name; } catch (e) {}
    if (!mac) { try { var m = wx.getStorageSync('kc_ble_mac') || {}; mac = m.deviceId || ''; name = m.name || name; } catch (e) {} }
    if (!mac) { mac = '44:22:33:16:7F:EF'; name = '88880157'; }
    bondPin = ''; _firstBondHint = true;
    try { bondPin = ble.autoPin ? ble.autoPin() : ''; } catch (e) {}
    if (!bondPin) bondPin = '005529';

    vibr(15);

    function failConnect(e) {
      ble.bondStateOf(mac).then(function (bs) {
        var st = (bs && bs.state) || 0;
        if (st !== 12) {
          // 车机还没和手机配对时，安卓会直接拒连。先发起配对，等系统弹窗点“确定/配对”，配对成功再自动接着连
          wx.showToast({ title: '系统弹窗点“配对/确定”', icon: 'none', duration: 6000 });
          try { ble.bondTo(mac, '').catch(function () {}); } catch (e1) {}
          bondWait(mac, function () {
            wx.showToast({ title: '配对完成，正在连接…', icon: 'none', duration: 4000 });
            ble.connectMine(mac, name).then(function (r) {
              if (r && r.ok) { writePairCmd(true); return; }
              tipFail((r && r.err) || '配对完成后仍连不上车机');
            }).catch(function (e2) { tipFail((e2 && e2.message) || ''); });
          });
          return;
        }
        wx.showToast({ title: '清掉手机里的旧配对…', icon: 'none', duration: 4000 });
        Promise.resolve(ble.unpairDevice ? ble.unpairDevice(mac) : {})
          .then(function () { return new Promise(function (r) { setTimeout(r, 2500); }); })
          .then(function () { return ble.connectMine(mac, name); })
          .then(function (r) {
            if (r && r.ok) { writePairCmd(true); return; }
            tipFail((r && r.err) || e);
          })
          .catch(function () { tipFail(e); });
      }).catch(function () { tipFail(e); });
    }

    function tipFail(e) {
      wx.showModal({
        title: '车机没连上',
        content: '原因：' + (String(e || '蓝牙连接被拒绝').replace(/\s+/g, ' ')) +
          '\n\n车通电、人离车 1 米内，再点一次「蓝牙手机配对」。',
        showCancel: false, confirmText: '知道了'
      });
    }

    function reconnect(cb) {
      // 先扫一遍：安卓连 BLE 前必须有最近一次的广播缓存，直接连常报 connect:fail
      var seen = false;
      wx.showToast({ title: '正在扫车机…', icon: 'none', duration: 6000 });
      try {
        if (ble.startScan) ble.startScan(function (d) {
          if (d && String(d.deviceId || '').toUpperCase() === String(mac).toUpperCase()) seen = true;
        });
      } catch (e) {}
      setTimeout(function () {
        try { if (ble.stopScan) ble.stopScan(); } catch (e) {}
        wx.showToast({ title: seen ? '找到车机，正在连接…' : '正在连接车机…', icon: 'none', duration: 6000 });
        ble.connectMine(mac, name).then(function (r) {
          if (r && r.ok) { cb(); return; }
          failConnect((r && r.err) || '');
        }).catch(function (e) { failConnect((e && e.message) || ''); });
      }, 6500);
    }

    function bondAfter() {
      setTimeout(function () {
        ble.bondTo(mac, bondPin).then(function (rr) {
          var st = rr && rr.state;
          if (st === 12) { wx.showToast({ title: '已配对到手机蓝牙', icon: 'success' }); return; }
          if (st === 11) {
            wx.showToast({ title: '系统弹框点配对，码 ' + bondPin, icon: 'none', duration: 5000 });
          } else {
            // 不在这里弹框：交给 bondWait 收口，避免连着弹两次
            wx.showToast({ title: '配对没成，正在重试…', icon: 'none', duration: 3000 });
          }
        }).catch(function () {});
      }, 1000);
      bondWait(mac, function () {
        wx.showToast({ title: '已配对到手机蓝牙', icon: 'success' });
      });
    }

    function pairErrText() {
      var d = {};
      try { d = ble.pairDiag() || {}; } catch (e) {}
      if (!d.key) return '服务器还没给这台手机下发配对密钥（btkey），所以车机不认。回账户页退出再登录一次，让服务器重新下发。';
      if (!d.sent) return '命令一条都没写进车机（写通道被拒），车机没进入配对状态。';
      if (!d.got) return '蓝牙链路是通的，但车机一帧都没回（连着 ' + d.sent + ' 条无回应）。车机多半不在配对模式：车要通电，人离车 1 米内，再点一次。';
      return '链路通、车机也有回包（' + d.got + ' 帧），但握手没走完。再点一次，多半是车机唤醒慢。';
    }

    function pad(n) { return new Promise(function (r) { setTimeout(r, n); }); }

    function isBonded() {
      return ble.bondStateOf(mac).then(function (r) { return !!(r && r.state === 12); })
        .catch(function () { return false; });
    }

    function afterBonded() {
      wx.showLoading({ title: '已配对，正在连车机…', mask: true });
      pad(1200).then(function () {
        return ble.connectMine(mac, name);
      }).then(function (r) {
        if (!r || !r.ok) { throw new Error((r && r.err) || '配对完成但连不上车机'); }
        return ble.pairStart().catch(function () { return false; });
      }).then(function () { return ble.readyUp(9000); })
        .then(function (ok) {
          wx.hideLoading();
          if (ok) {
            cfgSet('kc_paired_at', String(Date.now()));
            wx.showModal({
              title: '配对成功',
              content: '车机已经记住这台手机，以后靠近自动连，不用再点。',
              showCancel: false
            });
          } else {
            wx.showModal({ title: '车机没接住配对', content: pairErrText(), showCancel: false });
          }
        })
        .catch(function (e) {
          wx.hideLoading();
          wx.showModal({
            title: '配对完成但连不上',
            content: String((e && e.message) || '') + '\n车通电、人离车 1 米内，再点一次「蓝牙手机配对」。',
            showCancel: false
          });
        });
    }

    function writePairCmd(retried) {
      // 原厂 303457 是走蓝牙通道发 3F 01 00 00，不是走网络；发完等 1 秒再 createBond
      wx.showLoading({ title: '配对中…', mask: true });
      Promise.resolve(ble.pairStart().catch(function () { return false; }))
        .then(function () { return pad(1000); })
        .then(function () { return isBonded(); })
        .then(function (bonded) {
          if (bonded) { afterBonded(); return null; }
          // 没配过：原厂也是断掉 GATT 再发起系统配对（边连着去配对必失败）
          wx.hideLoading();
          return ble.disconnect().catch(function () { return null; })
            .then(function () { return pad(1000); })
            .then(function () {
              wx.showToast({ title: '系统弹窗点“配对/确定”', icon: 'none', duration: 6000 });
              return ble.bondTo(mac, '');
            })
            .then(function () {
              return new Promise(function (r) { bondWait(mac, function () { r(1); }); });
            })
            .then(function () { afterBonded(); });
        })
        .catch(function (e) {
          wx.hideLoading();
          wx.showModal({
            title: '配对指令没发出去',
            content: '蓝牙这边出错了：' + ((e && e.message) || '') + '\n车通电、离车近一点再点一次。',
            showCancel: false
          });
        });
    }

    // 链路活着就直接发（原厂就是这样一步到位）；断了才重连，重连后再发
    var st = {};
    try { st = ble.getState() || {}; } catch (e) {}
    if (st.connected && st.ready) { writePairCmd(false); return; }
    reconnect(function () { writePairCmd(true); });
  }

  var _bondEvtBound = false;

  /** 40 秒内每秒查配对状态；系统弹框由系统自己弹，这里只等结果 */
  function bondWait(mac, onOk) {
    var t0 = Date.now();
    var fails = 0;
    if (!_bondEvtBound && wx.__onBleEvent) {
      _bondEvtBound = true;
      try {
        wx.__onBleEvent('bond', function (p) {
          if (!p || p.state !== 10 || p.prev !== 11) return;
          fails++;
          // PIN 错/超时被拒：车机还在配对模式，隔 2 秒自动再发起一次（最多 2 次）
          if (fails <= 2) setTimeout(function () { try { ble.bondTo(mac, bondPin); } catch (e) {} }, 2000);
        });
      } catch (e) {}
    }
    function tick() {
      if (_firstBondHint && Date.now() - t0 > 15000) {
        _firstBondHint = false;
        wx.showToast({ title: bondPin ? ('等系统配对框，码 ' + bondPin) : '等系统配对框…', icon: 'none', duration: 4000 });
      }
      ble.bondStateOf(mac).then(function (r) {
        if (r && r.state === 12) { onOk && onOk(); return; }
        if (Date.now() - t0 > 40000) { askManualBond(bondPin); return; }
        setTimeout(tick, 1000);
      }).catch(function () { setTimeout(tick, 1000); });
    }
    setTimeout(tick, 800);
  }

  function askManualBond(pin) {
    wx.showModal({
      title: '这次没配上',
      content: '配对过程没走完。确认车已通电、离车 2 米内，再点一次。\n如果系统弹“输入配对码”，填 ' + (pin || '005529') +
        '。也可以打开系统蓝牙点 88880157 手动配一次。',
      showCancel: true,
      cancelText: '知道了',
      confirmText: '去打开蓝牙',
      success: function (res) {
        if (res.confirm) {
          try { ble.openBtSettings(); } catch (e) {}
          setTimeout(function () { go('ble'); }, 400);
        }
      }
    });
  }

  var PKE_LOCK_MIN = 3, PKE_LOCK_MAX = 20;

  function pkeTidBody(extra) {
    var body = { operator: '1' };
    try {
      var st = api.getStatus().data || {};
      var tid = (api.getSession() || {}).tid || st.tid;
      if (tid) body.tid = tid;
    } catch (e) {}
    if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    return body;
  }

  // 原厂 303461：operator=0 查询 / operator=1 设置（带 btpke、rssi_unlock、rssi_lock）
  function pkeQuery() {
    return api.call('303461', pkeTidBody({ operator: '0' }), { timeout: 20000 }).then(function (r) {
      var txt = JSON.stringify((r && (r.raw || r)) || {});
      var out = {};
      ['btpke', 'rssi_unlock', 'rssi_lock', 'rssi_get'].forEach(function (k) {
        var m = new RegExp('"' + k + '"\\s*:\\s*"?([^",}]*)"?').exec(txt);
        if (m) out[k] = String(m[1]).replace(/\\/g, '');
      });
      return out;
    });
  }

  function pkeSave(patch) {
    var extra = { operator: '1' };
    Object.keys(patch).forEach(function (k) { extra[k] = patch[k]; });
    return api.call('303461', pkeTidBody(extra), { timeout: 20000 });
  }

  function viewPke() {
    function diag(t) {
      var d = document.getElementById('pkeDiag');
      if (d) d.textContent = '诊断：' + t;
    }
    function nav(id, t, v) {
      return '<div class="swrow" id="' + id + '"><div><div class="t">' + t + '</div></div>' +
        (v ? '<div class="v">' + v + '</div>' : '') + '<div class="chev">›</div></div>';
    }
    var on = cfg('kc_pke', '0') === '1';
    var un = cfg('kc_pke_unlock', '-70');
    var lk = parseInt(cfg('kc_pke_lock', '8'), 10);
    if (isNaN(lk) || lk < PKE_LOCK_MIN || lk > PKE_LOCK_MAX) lk = 8;

    var rs = cfg('kc_pke_rssi', '');
    // 顺序与文案照原厂 303461：配对 → 无钥匙进入 → 当前信号强度 → 开锁信号强度 → 自动关锁灵敏度 → 查询/保存
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button><div class="nav-tc">蓝牙PKE配置</div></div>' +
      '<div class="set-card">' +
        nav('toPairCmd', '蓝牙手机配对', '') +
        '<label class="swrow"><div><div class="t">无钥匙进入</div></div>' +
        '<div class="sw"><input type="checkbox" id="pkeSw"' + (on ? ' checked' : '') + '><span></span></div></label>' +
        '<div class="swrow"><div><div class="t">当前信号强度</div></div>' +
        '<div class="v" id="pkeRssiV">' + esc(rs || '—') + '</div>' +
        '<span class="pke-q" id="pkeRssiQ">查询</span></div>' +
        '<div class="swrow" id="pkeUn"><div><div class="t">开锁信号强度</div></div>' +
        '<input id="pkeUnI" type="text" class="pke-in" value="' + esc(un) + '"></div>' +
        '<div class="swrow" id="pkeLk"><div><div class="t">自动关锁灵敏度</div></div>' +
        '<div class="v">' + lk + '</div><div class="chev">›</div></div>' +
      '</div>' +
      '<div class="pke-btns"><button class="pke-btn" id="pkeQ">查询</button>' +
      '<button class="pke-btn pri" id="pkeS">保存</button></div>' +
      '<div class="dk-tip" id="pkeDiag">诊断：—</div>' +
      '<div class="dk-tip">开锁信号强度：数值越大（越接近 0）越早开锁；自动关锁灵敏度 3~20，越大越早关锁。</div>' +
      '</div>';

    document.getElementById('toPairCmd').addEventListener('click', function () { pairPhone(); });

    document.getElementById('pkeSw').addEventListener('change', function () {
      var sw = this;
      var want = sw.checked ? '1' : '0';
      cfgSet('kc_pke', want);
      vibr(20);
      var body = { btpke: want,
                   rssi_unlock: cfg('kc_pke_unlock', '-70'),
                   rssi_lock: String(cfg('kc_pke_lock', '8')) };
      diag('下发中 btpke=' + want + ' …');
      pkeSave(body).then(function (r) {
        var rc = (r && r.sysHead) ? (r.sysHead.ret_code || r.sysHead.status || '') : '';
        return pkeQuery().then(function (v) {
          diag('下发返回=' + (rc || 'S') + ' | 回读 btpke=' + (v.btpke || '—') +
               ' rssi_unlock=' + (v.rssi_unlock || '—') + ' rssi_lock=' + (v.rssi_lock || '—'));
          if (String(v.btpke) === want) {
            wx.showToast({ title: want === '1' ? '车机已确认开启' : '车机已确认关闭', icon: 'success' });
            if (want === '1' && !cfg('kc_paired_at', '')) {
              setTimeout(function () { wx.showToast({ title: '还差一步：蓝牙手机配对', icon: 'none' }); }, 900);
            }
          } else {
            wx.showToast({ title: '车机没确认，值是 ' + (v.btpke || '空'), icon: 'none' });
          }
        });
      }).catch(function (e) {
        diag('下发失败：' + ((e && e.message) || '车机没应答'));
        wx.showToast({ title: '车机没应答', icon: 'none' });
      });
    });

    document.getElementById('pkeRssiQ').addEventListener('click', function () {
      var cell = document.getElementById('pkeRssiV');
      var st = ble.getState() || {};
      if (st.connected && window.__bleRssi) {
        window.__bleRssi().then(function (r) {
          var t = (r && r.rssi != null) ? (r.rssi + ' dBm') : '—';
          cell.textContent = t;
          if (t !== '—') cfgSet('kc_pke_rssi', t);
        }).catch(function () {
          cell.textContent = '—';
          wx.showToast({ title: '读不到，先把蓝牙连上', icon: 'none' });
        });
      } else {
        pkeQuery().then(function (v) {
          if (v.rssi_get) { cell.textContent = v.rssi_get; cfgSet('kc_pke_rssi', v.rssi_get); }
          else wx.showToast({ title: '先连上车机再查', icon: 'none' });
        }).catch(function () { wx.showToast({ title: '车机没应答', icon: 'none' }); });
      }
    });

    document.getElementById('pkeUnI').addEventListener('change', function () {
      cfgSet('kc_pke_unlock', this.value.trim() || '-70');
    });

    document.getElementById('pkeLk').addEventListener('click', function () {
      var list = [];
      for (var i = PKE_LOCK_MIN; i <= PKE_LOCK_MAX; i++) list.push(String(i));
      wx.showActionSheet({
        itemList: list,
        success: function (r) {
          cfgSet('kc_pke_lock', list[r.tapIndex]);
          vibr(15);
          viewPke();
        }
      });
    });

    document.getElementById('pkeS').addEventListener('click', function () {
      wx.showLoading({ title: '下发中…', mask: true });
      pkeSave({ btpke: cfg('kc_pke', '0') === '1' ? '1' : '0',
                rssi_unlock: cfg('kc_pke_unlock', '-70'),
                rssi_lock: String(cfg('kc_pke_lock', '8')) })
        .then(function (r) {
          var rc = (r && r.sysHead) ? (r.sysHead.ret_code || r.sysHead.status || '') : '';
          return pkeQuery().then(function (v) {
            wx.hideLoading();
            diag('保存返回=' + (rc || 'S') + ' | 回读 btpke=' + (v.btpke || '—') +
                 ' rssi_unlock=' + (v.rssi_unlock || '—') + ' rssi_lock=' + (v.rssi_lock || '—'));
            wx.showToast({ title: 'PKE 已下发并回读', icon: 'success' });
          });
        })
        .catch(function (e) { wx.hideLoading(); diag('保存失败：' + ((e && e.message) || '车机没应答')); wx.showToast({ title: '车机没应答', icon: 'none' }); });
    });

    document.getElementById('pkeQ').addEventListener('click', function () {
      wx.showLoading({ title: '查询中…', mask: true });
      pkeQuery().then(function (v) {
        wx.hideLoading();
        if (v.btpke) cfgSet('kc_pke', String(v.btpke) === '1' ? '1' : '0');
        if (v.rssi_unlock) cfgSet('kc_pke_unlock', v.rssi_unlock);
        if (v.rssi_lock) cfgSet('kc_pke_lock', v.rssi_lock);
        if (v.rssi_get) wx.showToast({ title: '当前信号 ' + v.rssi_get, icon: 'none' });
        else wx.showToast({ title: v.btpke || v.rssi_unlock ? '已读取车机设置' : '车机没给数据', icon: 'none' });
        viewPke();
      }).catch(function () {
        wx.hideLoading();
        wx.showToast({ title: '查询失败，车机没应答', icon: 'none' });
      });
    });

    // 进页预热 + 心跳保活：用户点“蓝牙手机配对”时链路必须是活的
    setTimeout(function () {
      if (cur !== 'pke') return;
      keepAliveBle();
      prewarmBle();
    }, 1200);

    // 原厂页一打开就自动查一次
    setTimeout(function () {
      pkeQuery().then(function (v) {
        if (cur !== 'pke') return;
        var ch = false;
        if (v.btpke && cfg('kc_pke', '0') !== v.btpke) { cfgSet('kc_pke', v.btpke); ch = true; }
        if (v.rssi_unlock) { cfgSet('kc_pke_unlock', v.rssi_unlock); ch = true; }
        if (v.rssi_lock) { cfgSet('kc_pke_lock', v.rssi_lock); ch = true; }
        if (ch) viewPke();
      }).catch(function () {});
    }, 200);
  }

  function viewBle() {
    var bt = ble.getState() || {};
    var bOn = cfg('kc_bt_sw', '1') === '1';
    var vOn = cfg('kc_bt_vib', '1') === '1';
    var sOn = cfg('kc_shake', '0') === '1';
    var lv = parseInt(cfg('kc_shake_lv', '1'), 10);
    if (isNaN(lv) || lv > 6) lv = 1;
    var paired = !!cfg('kc_paired_at', '');

    var DK_IC = {
      scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4a8 8 0 1 1-5.7 2.4"/><path d="M12 8a4 4 0 1 1-2.8 1.2"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>',
      bt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.6 5.6l6.8 5.4-6.8 5.4V4.8l6.8 5.4"/><path d="M15.4 16.4L8.6 11"/></svg>',
      vib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="8.4" y="4.2" width="7.2" height="15.6" rx="2"/><path d="M4.4 9.6c-.7 1.6-.7 3.2 0 4.8M19.6 9.6c.7 1.6.7 3.2 0 4.8"/></svg>',
      key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="3.2"/><path d="M10.4 10.4L19 19"/><path d="M15.6 15.6l-1.8 1.8M18 18l-1.6 1.6"/></svg>',
      pair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9.6 14.4a3.6 3.6 0 0 1 0-5.1l1.4-1.4a3.6 3.6 0 0 1 5.1 5.1l-.9.9"/><path d="M14.4 9.6a3.6 3.6 0 0 1 0 5.1l-1.4 1.4a3.6 3.6 0 0 1-5.1-5.1l.9-.9"/></svg>',
      shake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="7.6" y="3.6" width="8.8" height="16.8" rx="2.2" transform="rotate(-12 12 12)"/><path d="M3.6 8.4l-1.2 1.6 1.2 1.6M20.4 8.4l1.2 1.6-1.2 1.6"/></svg>',
      lv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.4 7.2h15.2M4.4 12h9.6M4.4 16.8h13"/><circle cx="17.6" cy="12" r="1.9" fill="currentColor" stroke="none"/></svg>',
      wash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4.2c3 3.9 4.6 6.2 4.6 8.6A4.6 4.6 0 0 1 12 17.4a4.6 4.6 0 0 1-4.6-4.6c0-2.4 1.6-4.7 4.6-8.6z"/><path d="M12 19.6v1.2"/></svg>'
    };
    function dkI(n) { return '<i class="dkx-i">' + (DK_IC[n] || '') + '</i>'; }
    function sw(id, on, t, sub, ico) {
      return '<label class="dkx-row">' + dkI(ico || 'bt') + '<div class="dkx-l">' + '<div class="dkx-t">' + t + '</div>' +
        (sub ? '<div class="dkx-s">' + sub + '</div>' : '') + '</div>' +
        '<div class="sw"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span></span></div></label>';
    }
    function nav(id, t, v, ico) {
      return '<div class="dkx-row" id="' + id + '">' + dkI(ico || 'bt') +
        '<div class="dkx-l"><div class="dkx-t">' + t + '</div></div>' +
        (v ? '<div class="dkx-v">' + v + '</div>' : '') + '<div class="chev">›</div></div>';
    }

    root.innerHTML = '<div class="page dk-page"><div class="safe-top"></div>' +
      '<div class="dkx-nav">' +
        '<button class="dkx-back" onclick="UI.back()">‹</button>' +
        '<div class="dkx-nt">数字钥匙</div>' +
        '<span class="dkx-badge' + (bt.connected ? ' on' : '') + '"><i></i>' + (bt.connected ? '已连接' : '未连接') + '</span>' +
      '</div>' +
      '<div class="dkx-card' + (bt.connected ? ' on' : '') + '" id="dkBle">' +
        '<div class="dkx-btc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.6 5.6l6.8 5.4-6.8 5.4V4.8l6.8 5.4"/><path d="M15.4 16.4L8.6 11"/></svg></div>' +
        '<div class="dkx-cb">' +
          '<div class="dkx-ct">蓝牙数字钥匙</div>' +
          '<div class="dkx-cs">' + (bt.connected ? esc(String(bt.deviceName || '车机')) + ' · 靠近可无感解锁' : '手机蓝牙常开，点一下连上车机') + '</div>' +
        '</div>' +
        '<div class="dkx-go" id="dkScanBtn">' + (bt.connected ? '重连' : '扫描') + '</div>' +
      '</div>' +
      '<div class="dkx-sec">连接与配对</div>' +
      '<div class="dkx-group">' +
        nav('toScan', '蓝牙扫描', bt.connected ? '已连接' : '', 'scan') +
        sw('swBt', bOn, '蓝牙', '打开后可自动搜索车机', 'bt') +
        sw('swVib', vOn, '蓝牙连接振动', '连上车机时手机轻震一下', 'vib') +
        nav('toPke', '蓝牙PKE配置', '', 'key') +
        nav('toPair', '蓝牙手机配对', paired ? '已配对' : '', 'pair') +
      '</div>' +
      '<div class="dkx-sec">摇一摇与场景</div>' +
      '<div class="dkx-group">' +
        sw('swShake', sOn, '摇一摇开关锁', '摇动手机即可开关车门', 'shake') +
        nav('lvShake', '摇一摇力度', SHAKE_LV_TXT[lv], 'lv') +
        nav('toWash', '洗车模式', washOnNow() ? '已开启' : '未开启', 'wash') +
      '</div>' +
      '<div class="dkx-tip">手机蓝牙常开、加入电池优化白名单，靠近车更快连上。</div>' +
      '</div>';
    try { if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark('0'); } catch (e) {}

    document.getElementById('toScan').addEventListener('click', function () { go('scan'); });
    var dkb = document.getElementById('dkBle');
    if (dkb) dkb.addEventListener('click', function () { vibr(10); go('scan'); });
    var dkb2 = document.getElementById('dkScanBtn');
    if (dkb2) dkb2.addEventListener('click', function (e) { e.stopPropagation(); vibr(10); go('scan'); });
    var tw = document.getElementById('toWash');
    if (tw) tw.addEventListener('click', function () { washToggleFlow(); });
    document.getElementById('toPke').addEventListener('click', function () { go('pke'); });
    document.getElementById('toPair').addEventListener('click', function () {
      pairCmdOnly();
    });

    document.getElementById('swBt').addEventListener('change', function () {
      var on = this.checked;
      cfgSet('kc_bt_sw', on ? '1' : '0');
      if (on) {
        wx.openBluetoothAdapter({
          success: function () { autoTried = false; scanDevs = []; go('scan'); },
          fail: function () { wx.showModal({ title: '系统蓝牙没开', content: '请在下拉通知栏里把手机蓝牙打开，再回来。', showCancel: false }); }
        });
      } else {
        try { ble.disconnect(); } catch (e) {}
        try { wx.stopBluetoothDevicesDiscovery({}); } catch (e) {}
      }
      vibr(15);
      viewBle();
    });

    document.getElementById('swVib').addEventListener('change', function () {
      cfgSet('kc_bt_vib', this.checked ? '1' : '0');
      if (this.checked) vibr(25);
    });

    document.getElementById('swShake').addEventListener('change', function () {
      var on = this.checked;
      cfgSet('kc_shake', on ? '1' : '0');
      if (on) { cfgSet('kc_shake_unlock', '1'); cfgSet('kc_shake_lock', '1'); }
      try { if (window.AndroidUi && AndroidUi.shake) AndroidUi.shake(on ? '1' : '0', parseInt(cfg('kc_shake_lv', '1'), 10)); } catch (e) {}
      vibr(20);
      if (on && !(ble.getState() || {}).connected) wx.showToast({ title: '先连上车机再摇', icon: 'none' });
      viewBle();
    });

    document.getElementById('lvShake').addEventListener('click', function () {
      wx.showActionSheet({
        itemList: SHAKE_LV_TXT,
        success: function (r) {
          cfgSet('kc_shake_lv', String(r.tapIndex));
          try { if (window.AndroidUi && AndroidUi.shake) AndroidUi.shake(cfg('kc_shake', '0') === '1' ? '1' : '0', r.tapIndex); } catch (e) {}
          vibr(20);
          viewBle();
        }
      });
    });
  }

  var scanning = false;
  var pairMode = false;   // 从“蓝牙手机配对”进来的：连上设备后直接进配对
  async function startScanUi() {
    if (scanning) return;
    scanning = true;
    scanDevs = [];
    try {
      await new Promise(function (res, rej) {
        wx.openBluetoothAdapter({
          success: res,
          fail: function (e) { rej(new Error((e && e.errMsg) || '蓝牙打不开')); }
        });
      });
      try { await ble.startScan(function (d) { addDev(d); }); } catch (e) { throw e; }
      wx.showToast({ title: '正在扫描…', icon: 'none' });
      setTimeout(function () {
        scanning = false;
        try { wx.stopBluetoothDevicesDiscovery({}); } catch (e) {}
        if (cur === 'scan') viewScan();
      }, 6000);
    } catch (e) {
      scanning = false;
      wx.showModal({ title: '扫描失败', content: (e && e.message) || '蓝牙没开或没给权限', showCancel: false });
    }
  }

  function addDev(d) {
    var mac = d.deviceId;
    if (!mac) return;
    if (scanDevs.some(function (x) { return x.deviceId === mac; })) return;
    scanDevs.push({ deviceId: mac, name: d.name || d.localName || '', RSSI: d.RSSI });
    if (cur !== 'scan') return;
    var bt = ble.getState() || {};
    // 认出车机就自动连（原厂数字钥匙就是这逻辑）
    if (!autoTried && !bt.connected && isCarDev(d)) {
      autoTried = true;
      connectUi(d.deviceId, d.name);
      return;
    }
    var cars = scanDevs.filter(isCarDev);
    var others = scanDevs.filter(function (x) { return !isCarDev(x); });
    var list = document.getElementById('list');
    if (list) {
      list.innerHTML = cars.length ? cars.map(bleItemHtml).join('')
        : '<div class="empty">还没扫到车机，点“重新扫描”，或让车机通电</div>';
      list.querySelectorAll('.ble-item').forEach(function (it) {
        it.addEventListener('click', function () {
          autoTried = true;
          connectUi(it.getAttribute('data-mac'), it.getAttribute('data-n'));
        });
      });
    }
    var more = document.getElementById('more');
    var ol = document.getElementById('otherList');
    if (more) more.textContent = '其他设备 ' + others.length + ' 个 ' + (ol && ol.style.display !== 'none' ? '▴' : '▾');
    if (ol && ol.style.display !== 'none') {
      ol.innerHTML = others.map(bleItemHtml).join('');
      ol.querySelectorAll('.ble-item').forEach(function (it) {
        it.addEventListener('click', function () { connectUi(it.getAttribute('data-mac'), it.getAttribute('data-n')); });
      });
    }
  }

  var bondAsked = false;
  // 原厂 BluetoothLeService$8：连上后若系统还没配对，弹这个框，点“确定”才 createBond
  function maybeAskBond(mac) {
    // 这台车机明确不允许系统配对（系统回「该设备不允许配对」），连上就弹框只会把人卡住。
    // 控车走应用层密钥握手，不需要 bond；真要手动配对，走「蓝牙设置」页里的配对按钮。
    return;
    if (bondAsked) return;
    bondAsked = true;
    Promise.resolve(ble.bondStateOf(mac)).then(function (s) {
      var st = (s && typeof s === 'object') ? s.state : s;
      if (Number(st) === 12) return;
      wx.showModal({
        title: '提示',
        content: '还没有配对手机,暂时无法使用自动开关锁功能,是否现在配对?',
        confirmText: '确定',
        cancelText: '取消',
        success: function (r) {
          if (!r.confirm) return;
          try { wx.showToast({ title: '系统弹窗点“配对/确定”', icon: 'none', duration: 6000 }); } catch (e) {}
          ble.bondTo(mac, '').then(function () {
            return new Promise(function (res) { bondWait(mac, function () { res(1); }); });
          }).then(function () {
            wx.showToast({ title: '已配对', icon: 'success' });
          }).catch(function () {
            wx.showToast({ title: '配对没成，去系统蓝牙里配一下', icon: 'none', duration: 5000 });
          });
        }
      });
    }).catch(function () {});
  }

  async function connectUi(mac, name) {
    try { if (ble.stopScan) ble.stopScan(); } catch (e) {}
    wx.showLoading({ title: '连接车机…', mask: true });
    try {
      await ble.connectMine(mac, name);
      wx.hideLoading();
      wx.showToast({ title: '连上了', icon: 'success' });
      if (cfg('kc_bt_vib', '1') === '1') vibr(45);
      if (blePending) { blePending = false; setBleOnly(true); }
      if (pairMode) { pairMode = false; doPairPhone(); return; }
      maybeAskBond(mac);
      go('home');
    } catch (e) {
      wx.hideLoading();
      wx.showModal({ title: '连不上', content: (e && e.message) || '离车太远或车机没电', showCancel: false });
    }
  }

  // ---------------- 车牌 / GPS / 车辆设置 / 说明 ----------------
  function askInput(title, value, cb) {
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">' + esc(title) + '</div>' +
      '<div style="margin-top:14px"><input id="kcIn" style="width:100%;height:46px;border:1px solid #dbe4f2;border-radius:12px;padding:0 12px;font-size:16px;outline:none;box-sizing:border-box" value="' + esc(value || '') + '"></div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" data-x="0">取消</button><button class="kc-btn-main" data-x="1">保存</button></div></div>';
    document.body.appendChild(mask);
    var inp = mask.querySelector('#kcIn');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 80);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var yes = b.getAttribute('data-x') === '1';
      var v = inp.value.trim();
      mask.remove();
      if (yes) cb(v);
    });
  }

  function editPlate(cur, after) {
    askInput('车辆名称（填车牌号）', cur, function (v) {
      if (!v) { wx.showToast({ title: '没填', icon: 'none' }); return; }
      var up = String(v).toUpperCase().replace(/\s+/g, '');
      wx.setStorageSync('kc_plate', up); try { wx.setStorageSync('kc_plate_at', Date.now()); } catch (e0) {}
      if (after) after(); else viewHome();
      wx.showLoading({ title: '同步到服务器…', mask: true });
      // 车牌写平台服务器（103012 dev_name），3 秒内就回；车机隧道那条后台补发，不挡界面
      api.savePlate(up).then(function (r) {
        wx.hideLoading();
        if (r && r.ok) {
          try { api.bumpPlateLocal(up); } catch (e) {}
          if (r.verified === false) {
            wx.showToast({ title: '已存本机，服务器没落库，稍后自动重试', icon: 'none', duration: 2600 });
          } else {
            wx.showToast({ title: '车牌已同步服务器', icon: 'success' });
          }
        } else {
          try { api.queuePlate(up); } catch (e) {}
          wx.showToast({ title: '已存本机，网络恢复后自动重试', icon: 'none', duration: 2400 });
        }
        if (after) after(); else if (cur === 'home') viewHome();
        try { api.syncPlateToCar(up).catch(function () {}); } catch (e2) {}
      }).catch(function () {
        wx.hideLoading();
        try { api.queuePlate(up); } catch (e) {}
        wx.showToast({ title: '已存本机，网络恢复后自动重试', icon: 'none', duration: 2400 });
      });
    });
  }

  // ---------- 坐标反查地址（平台 lloc 不带 addr 时兜底）----------
  var _geoMem = null;
  function revGeo(lat, lng, cb) {
    var la = num(lat), ln = num(lng);
    if (la === null || ln === null) return cb('');
    var g = la.toFixed(4) + ',' + ln.toFixed(4);
    if (!_geoMem) { try { _geoMem = JSON.parse(localStorage.getItem('kc_geo2') || '{}') || {}; } catch (e) { _geoMem = {}; } }
    if (_geoMem[g]) return cb(_geoMem[g]);
    var done = false;
    function fin(name) {
      if (done) return;
      done = true;
      if (name) {
        _geoMem[g] = name;
        try {
          var ks = Object.keys(_geoMem);
          if (ks.length > 40) delete _geoMem[ks[0]];
          localStorage.setItem('kc_geo2', JSON.stringify(_geoMem));
        } catch (e) {}
      }
      cb(name || '');
    }
    function req(url, ok) {
      var once = false;
      function give(t) { if (once) return; once = true; ok(t); }
      try {
        var x = new XMLHttpRequest();
        x.open('GET', url, true);
        x.timeout = 8000;
        x.onload = function () { give(x.responseText); };
        x.onerror = function () { give(''); };
        x.ontimeout = function () { give(''); };
        x.send();
      } catch (e) { give(''); }
    }
    function bigdata() {
      req('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + la + '&longitude=' + ln + '&localityLanguage=zh', function (t) {
        var nm = '';
        try {
          var j = JSON.parse(t) || {};
          var ps = [];
          var add = function (v) {
            v = String(v || '').replace(/凱/g, '凯').replace(/縣/g, '县').replace(/鎮/g, '镇');
            if (v && ps.indexOf(v) < 0) ps.push(v);
          };
          add(j.principalSubdivision); add(j.city);
          if (j.locality !== j.city) add(j.locality);
          nm = ps.length ? ps.join('') + '附近' : '';
        } catch (e) {}
        fin(nm);
      });
    }
    function buildDitu(d) {
      if (!d) return '';
      var base = [d.province, d.city, d.district].filter(Boolean).join('');
      if (d.township) base += String(d.township);          // 街道/乡镇，原厂地址里就有"开怀街道"
      var r0 = (d.road_list && d.road_list[0]) || null;
      var road = r0 && r0.name ? String(r0.name) : '';
      var hn = d.hn ? String(d.hn) : '';
      var out = base + (road ? road + hn : '');
      // pos 形如：在凯里蓝色港湾附近, 在石龙路旁边, 靠近虹祥路--金山大道路口
      var posTxt = String(d.pos || '');
      var poi = '';
      var m1 = posTxt.match(/在(.+?)附近/);
      if (m1 && m1[1]) poi = m1[1];
      var m2 = posTxt.match(/靠近(.+?)路口/);
      var cross = m2 && m2[1] ? m2[1].replace(/--/g, '与') + '路口' : '';
      var side = '';
      var m3 = posTxt.match(/在(.+?)旁边/);
      if (m3 && m3[1] && m3[1] !== poi) side = m3[1];
      if (poi) out += '[' + poi + ']';
      var tail = [];
      if (side) tail.push(side + '旁边');
      if (cross) tail.push('靠近' + cross); else if (posTxt && !poi) tail.push(posTxt.split(/[,，]/)[0]);
      if (tail.length) out += '（' + tail.join('，') + '）';
      return out || (base ? base + '附近' : '');
    }
    function ditu() {
      req('https://ditu.amap.com/service/regeo?longitude=' + ln + '&latitude=' + la, function (t) {
        var nm = '';
        try {
          var j = JSON.parse(t) || {};
          if (String(j.status) === '1' && j.data) nm = buildDitu(j.data);
        } catch (e) {}
        if (nm) fin(nm); else bigdata();
      });
    }
    var amapKey = '';
    try { amapKey = String(localStorage.getItem('kc_amap_key') || '').trim(); } catch (e) {}
    if (!amapKey) return ditu();
    req('https://restapi.amap.com/v3/geocode/regeo?key=' + amapKey + '&location=' + ln + ',' + la +
      '&extensions=all&radius=1000&roadlevel=0', function (t) {
      var nm = '';
      try {
        var j = JSON.parse(t) || {};
        if (j.status === '1' && j.regeocode) {
          var rg = j.regeocode;
          nm = String(rg.formatted_address || '');
          var n = (rg.aois && rg.aois[0]) || (rg.pois && rg.pois[0]) || null;
          if (n && n.name) {
            var dd = Math.round(Number(n.distance || 0));
            nm += '[' + n.name + (dd > 0 ? ' ' + dd + 'M' : '') + ']';
          }
        }
      } catch (e) {}
      if (nm) fin(nm); else ditu();
    });
  }

  function viewGps() {
    var d = (api.getStatus().data) || {};
    var lat = num(d.lat), lng = num(d.lng);
    var gl = null;
    if (lat !== null && lng !== null && lat !== 0 && lng !== 0) {
      try { gl = api.wgs2gcj(lat, lng); } catch (e) { gl = { lat: lat, lng: lng }; }
    }
    var addr = d.addr || '';
    var ok = !!gl;
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('GPS 定位', '<span style="font-size:12px;color:#93a1b7">' + esc(String(dash(d.lastReport))) + '</span>') +
      '<div class="rows" style="margin-top:14px">' +
        '<div class="row"><span class="k">位置描述</span><span class="v" id="gpsAddr">' + esc(addr || (ok ? '坐标 ' + gl.lat.toFixed(5) + ', ' + gl.lng.toFixed(5) + '（反查地址中…）' : '暂无定位')) + '</span></div>' +
        '<div class="row"><span class="k">纬度</span><span class="v">' + (ok ? gl.lat.toFixed(6) : '—') + '</span></div>' +
        '<div class="row"><span class="k">经度</span><span class="v">' + (ok ? gl.lng.toFixed(6) : '—') + '</span></div>' +
        '<div class="row"><span class="k">车辆状态</span><span class="v">' + (d.gps === '1' || d.gps === 1 ? 'GPS 已定位' : 'GPS 未定位') + '</span></div>' +
      '</div>' +
      (ok ? '<button class="big-btn" id="openMap" style="margin-top:18px">用手机地图打开</button>' +
        '<button class="big-btn" id="copyPos" style="margin-top:12px;background:#f1f4f9;color:#52627c;box-shadow:none">复制坐标</button>'
        : '<div class="empty">车机还没上报位置，开一段路再看</div>') +
      '<div style="text-align:center;font-size:12px;color:#93a1b7;margin-top:18px">坐标已转成国内地图用的火星坐标</div></div>';

    if (ok && !addr) {
      revGeo(gl.lat, gl.lng, function (nm) {
        var el = document.getElementById('gpsAddr');
        if (el) el.textContent = nm ? (nm + '（' + gl.lat.toFixed(5) + ', ' + gl.lng.toFixed(5) + '）') : '坐标 ' + gl.lat.toFixed(5) + ', ' + gl.lng.toFixed(5);
      });
    }

    var om = document.getElementById('openMap');
    if (om) om.addEventListener('click', function () { openNavTo(gl.lat, gl.lng, '我的车'); });
    var cp = document.getElementById('copyPos');
    if (cp) cp.addEventListener('click', function () {
      wx.setClipboardData({
        data: gl.lat.toFixed(6) + ',' + gl.lng.toFixed(6),
        success: function () { wx.showToast({ title: '已复制', icon: 'success' }); }
      });
    });
  }

  var VSET_ITEMS = [
    { k: 'fold', code: '303150',       t: '锁车后视镜自动折叠',   s: '仅适用于原车带有后视镜折叠的车型', i: 'set_rszj.png' },
    { k: 'upwindow', code: '303151',   t: '锁门自动升窗',         s: '车辆锁止后 车窗与天窗自动关闭', i: 'set_wndup.png' },
    { k: 'autolock', code: '303152',   t: '行车自动落锁',         s: '当车辆速度超过15公里/小时时，车门自动锁止', i: 'set_autolock.png' },
    { k: 'pUnlock', code: '303153',    t: 'P档解锁',              s: '当车辆速度为0/小时时，挂P档自动解锁车门', i: 'set_lockp.png' },
    { k: 'mirror', code: '303154',     t: '倒车后视镜自动下翻',   s: '当后视镜调节为R档位 倒车右视倒车镜自动下翻', i: 'set_dths.png' },
    { k: 'gps', code: '303551',        t: 'GPS开关设置',          s: '关闭该功能车辆将不在更新位置与公里数统计', i: 'set_gpssw.png' },
    { k: 'horn', code: '303155',       t: '锁车喇叭提示音',       s: '关闭该功能车辆锁车时喇叭不在发出提醒', i: 'set_horn.png' },
    { k: 'revHazard', code: '303156',  t: '倒车双闪提示设置',     s: '关闭该功能车辆在倒车时不会让双闪闪烁', i: 'set_dc_dblight.png' },
    { k: 'doorHazard', code: '303157', t: '开门双闪提示设置',     s: '关闭该功能车辆在开门时不会让双闪闪烁', i: 'set_dor_dblight.png' }
  ];


  function vsetState() {
    var saved = {}, real = {};
    try { saved = wx.getStorageSync('kc_vset') || {}; } catch (e) {}
    try { real = api.readSettings() || {}; } catch (e) {}
    var out = {};
    VSET_ITEMS.forEach(function (it) {
      var v = real[it.k];
      var hasReal = (v === '1' || v === 1 || v === true || v === '0' || v === 0 || v === false);
      // 原厂行为：点过的以本机为准，不再拿车机旧位把它跳回去
      if (Object.prototype.hasOwnProperty.call(saved, it.k)) { out[it.k] = !!saved[it.k]; return; }
      out[it.k] = hasReal ? (v === '1' || v === 1 || v === true) : false;
    });
    return out;
  }
  /** 每项的真实来源：true/false = 车机位图给的；null = 车机没回 */
  function vsetReal() {
    var real = {};
    try { real = api.readSettings() || {}; } catch (e) {}
    return real;
  }

  /** 车机连接情况 + 最近三次下发回包 */
  function vsetDiagHtml() {
    var d = (api.getStatus().data) || {};
    var list = [];
    try { list = wx.getStorageSync('kc_vset_diag') || []; } catch (e) {}
    var online = String((d && (d.carStatus || d.devStatus)) || '') ;
    var onTxt = /在线|正常/.test(online) || String(d && d.dev_status) === '0' ? '在线' : (online ? esc(online) : '未知');
    var last = (d && d.lastReport) ? String(d.lastReport).slice(5, 16) : '—';
    var head = '<div class="vs-dg-h">车机' + onTxt + ' · 最后上报 ' + esc(last) + '</div>';
    if (!list.length) return head + '<div class="vs-dg-i">还没下发过设置，点开关或「全部下发一遍」后这里会显示服务器回包</div>';
    var names = {};
    VSET_ITEMS.forEach(function (it) { names[it.k] = it.t; });
    return head + list.map(function (x) {
      var chg = '';
      if (x.chg === 1) chg = '<b style="color:#2e9e5b">车机位图已变化 ✓ 写进去了</b>';
      else if (x.chg === 0) chg = '<b style="color:#e5484d">车机位图没变化 ✗ 没写进车机</b>';
      else if (x.chg === -1) chg = '<b style="color:#b7791f">车机位图没读到，无法判断</b>';
      var bitLine = (x.b || x.a) ? '<br>位图 前 ' + esc(x.b || '—') + (x.a ? ('<br>位图 后 ' + esc(x.a)) : '') : '';
      return '<div class="vs-dg-i"><b style="color:#5b6a80">' + esc(x.t) + ' ' + esc(names[x.k] || x.k) +
        (x.c ? '(' + esc(x.c) + ')' : '') + '</b> → ' + (x.w ? '打开' : '关闭') + '<br>' + esc(x.r) +
        bitLine + (chg ? '<br>' + chg : '') + '</div>';
    }).join('');
  }

  /** 车辆设置下发诊断：把每次下发与服务器回包记下来，页面上直接看得见 */
  /** 车机位图（drole base64）取前 n 字节的 hex，看下发前后有没有变化 */
  function roleHex(b64, n) {
    try {
      var u8 = new Uint8Array(wx.base64ToArrayBuffer(String(b64 || '')));
      var out = [];
      for (var i = 0; i < Math.min(n || 12, u8.length); i++) out.push(('0' + u8[i].toString(16)).slice(-2));
      return out.join(' ');
    } catch (e) { return ''; }
  }
  /** 当前车机上报的设备位图（drole） */
  function curDrole() {
    try {
      var st = api.getStatus().data || {};
      var r = st.raw || {};
      return String(r.drole || r.devrole || '');
    } catch (e) { return ''; }
  }
  /** 下发后盯两次车机，看位图变没变 —— 变了才算真写进车机 */
  function vsetWatchStart(k, before) {
    [12000, 28000].forEach(function (ms) {
      setTimeout(function () {
        try {
          api.fetchStatus(true).catch(function () {}).then(function () {
            var now = curDrole();
            var list = [];
            try { list = wx.getStorageSync('kc_vset_diag') || []; } catch (e) {}
            var hit = null;
            for (var j = 0; j < list.length; j++) {
              if (list[j].k === k && list[j].chg === undefined) { hit = list[j]; break; }
            }
            if (!hit) return;
            hit.a = roleHex(now, 12);
            hit.chg = (!before || !now) ? -1 : (now !== before ? 1 : 0);
            try { wx.setStorageSync('kc_vset_diag', list); } catch (e2) {}
            if (cur === 'vset') viewVset();
          });
        } catch (e1) {}
      }, ms);
    });
  }

  function vsetDiagPush(k, want, res, err, before) {
    var list = [];
    try { list = wx.getStorageSync('kc_vset_diag') || []; } catch (e) {}
    var txt = '';
    if (err) txt = '异常 ' + String(err).slice(0, 160);
    else {
      try {
        if (res === undefined || res === null) txt = '服务器无回包';
        else if (typeof res === 'string') txt = res;
        else if (typeof res === 'object' && res.sysHead) {
          var sh = res.sysHead || {};
          txt = '结果 ' + (res.ok ? '受理' : '拒绝') +
            ' · code=' + String(sh.ret_code === undefined ? '' : sh.ret_code) +
            ' · msg=' + String(sh.ret_msg === undefined ? '' : sh.ret_msg) +
            ' · body=' + JSON.stringify(res.body || {});
        } else txt = JSON.stringify(res);
      } catch (e2) { txt = '回包无法解析'; }
      txt = String(txt).slice(0, 260);
    }
    var now = new Date();
    var it = null;
    VSET_ITEMS.forEach(function (x) { if (x.k === k) it = x; });
    list.unshift({
      t: ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2),
      k: k, w: want ? 1 : 0, c: (it && it.code) || '', r: txt, b: roleHex(before, 12)
    });
    if (list.length > 3) list = list.slice(0, 3);
    try { wx.setStorageSync('kc_vset_diag', list); } catch (e3) {}
  }

  /** 从车机同步：把车机回传的真实位写成本机记录（车机说了算），读不到就不动 */
  function syncVsetFromCar() {
    wx.showLoading({ title: '同步中…', mask: true });
    api.fetchStatus(true).catch(function () {}).then(function () {
      var real = {};
      try { real = api.readSettings() || {}; } catch (e) {}
      var saved = {}, aligned = 0;
      VSET_ITEMS.forEach(function (it) {
        var v = real[it.k];
        var has = (v === true || v === false || v === '1' || v === 1 || v === '0' || v === 0);
        if (has) { saved[it.k] = (v === true || v === '1' || v === 1); aligned++; }
      });
      if (aligned) { try { wx.setStorageSync('kc_vset', saved); } catch (e1) {} }
      wx.hideLoading();
      wx.showToast({
        title: aligned ? ('已同步车机 ' + aligned + ' 项') : '车机没回传设置位，稍后再试',
        icon: 'none', duration: 2400
      });
      if (cur === 'vset') viewVset();
    });
  }

  /** 把九个开关当前值一次性全部下发到车机 */
  function pushAllVset() {
    var on = vsetState();
    wx.showLoading({ title: '下发中…', mask: true });
    var left = VSET_ITEMS.length, ok = 0, bad = 0;
    VSET_ITEMS.forEach(function (it) {
      api.setSetting(it.k, !!on[it.k]).then(function () { ok++; tick(); })
        .catch(function () { bad++; tick(); });
    });
    function tick() {
      left--;
      if (left > 0) return;
      wx.hideLoading();
      wx.showToast({
        title: bad ? ('成功 ' + ok + ' 项，失败 ' + bad + ' 项') : ('已全部下发 ' + ok + ' 项'),
        icon: 'none', duration: 2600
      });
    }
  }

  // 使用说明 / 常见问题（go('help') 之前指向了一个不存在的函数，点了必崩，这里补上）
  /** 这个安装包有没有原生通知能力 */
  function notifySupported() {
    try {
      if (window.KCNotify && KCNotify.ok && KCNotify.ok()) return true;
    } catch (e) {}
    try { if (window.KCN && window.KCN.ok) return true; } catch (e2) {}
    return false;
  }

  /** 把登录票据交给原生守护服务：锁屏、退后台也能收提醒；关掉就停服务 */
  function syncNotifyGuard() {
    try {
      if (!notifySupported()) return;
      var on0 = cfg('kc_notify', '1') === '1';
      var wid0 = false;
      try { wid0 = !!(KCNotify.hasWidget && KCNotify.hasWidget()); } catch (eW) {}
      // 没开通知、桌面上也没卡片 → 停服务；只要有一条在，服务就留着（卡片要数据）
      if (!on0 && !wid0) { try { KCNotify.stop(); } catch (e0) {} return; }
      if (!api.hasSession() || api.isKicked()) { try { KCNotify.stop(); } catch (e1) {} return; }
      var s = (api.getSession && api.getSession()) || {};
      if (!s.ssk) { try { KCNotify.stop(); } catch (e2) {} return; }
      var d = (api.getStatus().data) || {};
      var plate = '';
      try { plate = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e3) {}
      if (!plate) { try { plate = plateOf(d) || ''; } catch (e4) {} }
      var n = ntCfg();
      try {
        KCNotify.start(JSON.stringify({
          base: 'https://www.zxy268.com/wxapp/do',
          ssk: s.ssk,
          uid: s.uid || '00000000',
          tid: (api.curTid && api.curTid()) || s.tid || '',
          plate: plate,
          model: String(ls('kc_car_model') || '').trim().split(/\s+/).pop() || '',
          interval: n.interval,
          wait: n.wait,
          voltMin: n.voltMin,
          items: n.items,
          lockwatch: cfg('kc_notify_lock', '1') === '1' ? 1 : 0,
          lockgap: parseInt(cfg('kc_notify_lockgap', '10'), 10) || 10,
          mtwatch: cfg('kc_notify_maint', '1') === '1' ? 1 : 0,
          alerts: on0 ? 1 : 0
        }));
      } catch (e5) {}
    } catch (e) {}
  }

  var NT_IVS = [{ t: '30 秒', v: '30' }, { t: '1 分钟', v: '60' }, { t: '2 分钟', v: '120' }, { t: '5 分钟', v: '300' }, { t: '10 分钟', v: '600' }];
  var NT_WAITS = [{ t: '30 秒', v: '30' }, { t: '1 分钟', v: '60' }, { t: '2 分钟', v: '120' }, { t: '5 分钟', v: '300' }];
  var NT_LOCKGAPS = [{ t: '3 分钟', v: '3' }, { t: '5 分钟', v: '5' }, { t: '10 分钟', v: '10' }, { t: '15 分钟', v: '15' }, { t: '30 分钟', v: '30' }, { t: '1 小时', v: '60' }];
  var NT_VOLTS = [{ t: '11.0V', v: '110' }, { t: '11.5V', v: '115' }, { t: '12.0V', v: '120' }, { t: '12.2V', v: '122' }];
  var NT_ITEMS = [
    { k: 'lock', t: '车辆未锁' },
    { k: 'maint', t: '保养剩 10%' },
    { k: 'door', t: '车门没关' }, { k: 'trunk', t: '尾箱没关' }, { k: 'win', t: '车窗没关' },
    { k: 'top', t: '天窗没关' }, { k: 'volt', t: '电瓶电压低' }, { k: 'offline', t: '长时间没上报' }
  ];

  function ntCfg() {
    var iv = parseInt(cfg('kc_notify_iv', '60'), 10); if (!iv || iv < 30) iv = 60;
    var wt = parseInt(cfg('kc_notify_wait', '60'), 10); if (!wt || wt < 30) wt = 60;
    var volt = parseInt(cfg('kc_notify_volt', '115'), 10); if (!volt || volt < 90) volt = 115;
    var it = cfg('kc_notify_items', 'door,trunk,win,top,volt,offline');
    return { interval: iv, wait: wt, voltMin: volt, items: it };
  }

  function pickSheet(title, opts, curIdx, cb) {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    var rows = opts.map(function (o, i) {
      return '<div class="nt-r" data-i="' + i + '" style="padding:15px 6px;border-bottom:1px solid #eef1f5;display:flex;justify-content:space-between;align-items:center;font-size:15px">' +
        '<span>' + esc(o.t) + '</span><span style="color:#2f7cf6">' + (i === curIdx ? '✓' : '') + '</span></div>';
    }).join('');
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">' + esc(title) + '</div>' + rows + '</div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) {
      if (ev.target === m) { m.remove(); return; }
      var r = ev.target.closest ? ev.target.closest('.nt-r') : null;
      if (!r) return;
      var i = parseInt(r.getAttribute('data-i'), 10);
      m.remove();
      cb(opts[i]);
    });
  }

  function pickMulti(title, opts, curStr, cb) {
    var sel = {};
    opts.forEach(function (o) { if (String(curStr).indexOf(o.k) >= 0) sel[o.k] = 1; });
    var m = document.createElement('div');
    m.className = 'sk-mask';
    var rows = opts.map(function (o) {
      return '<div class="nt-m" data-k="' + o.k + '" style="padding:15px 6px;border-bottom:1px solid #eef1f5;display:flex;justify-content:space-between;align-items:center;font-size:15px">' +
        '<span>' + esc(o.t) + '</span><span class="nt-mk" data-k="' + o.k + '" style="font-size:17px;color:#2f7cf6">' + (sel[o.k] ? '✓' : '') + '</span></div>';
    }).join('');
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">' + esc(title) + '</div>' + rows +
      '<div class="cf-btns" style="margin-top:14px"><button class="cf-no">取消</button><button class="cf-ok">确定</button></div></div>';
    document.body.appendChild(m);
    function refresh() {
      var ks = m.querySelectorAll('.nt-mk');
      for (var i = 0; i < ks.length; i++) {
        var k = ks[i].getAttribute('data-k');
        ks[i].textContent = sel[k] ? '✓' : '';
      }
    }
    m.addEventListener('click', function (ev) {
      if (ev.target === m) { m.remove(); return; }
      var r = ev.target.closest ? ev.target.closest('.nt-m') : null;
      if (!r) return;
      var k = r.getAttribute('data-k');
      if (sel[k]) delete sel[k]; else sel[k] = 1;
      refresh();
    });
    m.querySelector('.cf-no').addEventListener('click', function () { m.remove(); });
    m.querySelector('.cf-ok').addEventListener('click', function () {
      var out = opts.filter(function (o) { return sel[o.k]; }).map(function (o) { return o.k; }).join(',');
      m.remove();
      cb(out);
    });
  }


  // ==== 桌面卡片设置 ====
  var WG_ITEMS = [
    { k: 'volt', t: '电压', i: 0 },
    { k: 'range', t: '续航', i: 1 },
    { k: 'mile', t: '总里程', i: 2 },
    { k: 'time', t: '上报时间', i: 3 },
    { k: 'msg', t: '提示文字', i: 4 },
    { k: 'car', t: '车模图案', i: 5 }
  ];
  function wgShow() { return (cfg('kc_wg_show', '111111') + '111111').slice(0, 6); }
  function wgCar() { return Number(cfg('kc_wg_car', '1')) || 0; }
  var WG_SKIN_NAMES = ['素白', '深蓝', '墨绿', '深紫', '米黄', '天蓝', '薄荷', '樱花', '石墨', '黑金'];
  function wgSkin() { return Number(cfg('kc_wg_skin', '0')) || 0; }
  function wgApply() {
    var o = { show: wgShow(), carMode: wgCar(), skin: wgSkin() };
    var done = false;
    try {
      if (window.KCNotify && KCNotify.widgetCfg) { KCNotify.widgetCfg(JSON.stringify(o)); done = true; }
    } catch (e) { done = false; }
    if (!done) {
      // 桥不可用时改走内部连接，原生在跳转拦截里接住
      try { location.href = 'kongche://wg-cfg?show=' + o.show + '&car=' + o.carMode + '&skin=' + o.skin; } catch (e2) {}
    }
    pushWidgetData(true);
  }
  function viewWidgetCfg() {
    var show = wgShow();
    var car = wgCar();
    var carTxt = car === 1 ? '银色车模' : (car === 2 ? '应用图标' : (car === 3 ? '我的照片' : '不显示'));
    var rows = WG_ITEMS.map(function (o) {
      var on = show.charAt(o.i) !== '0';
      return '<div class="frow" id="wg_' + o.k + '" style="cursor:pointer"><span class="k">' + o.t + '</span>' +
        '<span class="v" style="color:' + (on ? '#1c9b52' : '#93a1b7') + '">' + (on ? '显示' : '隐藏') + '</span></div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' + topbar('桌面卡片设置', '') +
      '<div style="font-size:12px;color:#93a1b7;padding:10px 6px 0;line-height:1.7">这里改的是手机桌面上的云联数字钥匙卡片，改完立刻生效，不用重装。</div>' +
      '<div class="set-card" style="margin-top:12px;padding:6px 16px">' + rows + '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:6px 16px">' +
        '<div class="frow" id="wgCar" style="cursor:pointer"><span class="k">卡片上的车</span>' +
          '<span class="v" style="color:#2f7cf6">' + carTxt + '</span></div>' +
        '<div class="frow" id="wgSkin" style="cursor:pointer"><span class="k">卡片皮肤</span>' +
          '<span class="v" style="color:#2f7cf6">' + WG_SKIN_NAMES[wgSkin()] + '</span></div>' +
      '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:6px 16px">' +
        '<div class="frow"><span class="k">卡片诊断</span>' +
          '<span class="v" id="wgDiagRe" style="color:#2f7cf6;cursor:pointer">刷新 ›</span></div>' +
        '<div id="wgDiagTxt" style="font-size:13px;color:#5b6a80;line-height:1.9;padding:2px 0 12px">读取中…</div>' +
      '</div>' +
      '<button class="big-btn" id="wgNow" style="margin-top:18px">立即刷新卡片</button>' +
      '<div style="font-size:12px;color:#93a1b7;padding:12px 6px;line-height:1.8">' +
        '· 大卡、方块、空调卡按上面的开关显示；窄条空间小，固定显示车牌、状态、续航、电压。<br/>' +
        '· 数据取自平台车况，和 APP 首页一致；APP 退出后卡片仍每分钟自己更新一次。<br/>' +
        '· 桌面上还没加卡片：长按桌面 → 小组件 → 找「云联数字钥匙」，4 种样式随便选。' +
      '</div>' +
      '</div>';

    WG_ITEMS.forEach(function (o) {
      var el = document.getElementById('wg_' + o.k);
      if (!el) return;
      el.addEventListener('click', function () {
        var cur0 = wgShow();
        var arr = cur0.split('');
        arr[o.i] = arr[o.i] === '0' ? '1' : '0';
        cfgSet('kc_wg_show', arr.join(''));
        wgApply();
        viewWidgetCfg();
      });
    });
    var cr = document.getElementById('wgCar');
    if (cr) cr.addEventListener('click', function () {
      pickSheet('卡片上的车', [
        { v: '1', t: '银色车模' }, { v: '2', t: '应用图标' }, { v: '3', t: '我的照片（从相册选）' }, { v: '0', t: '不显示' }
      ], wgCar() === 1 ? 0 : (wgCar() === 2 ? 1 : (wgCar() === 3 ? 2 : 3)), function (o) {
        cfgSet('kc_wg_car', o.v);
        wgApply();
        if (o.v === '3') {
          var opened = false;
          try {
            if (window.KCNotify && KCNotify.pickCarPhoto) { KCNotify.pickCarPhoto(); opened = true; }
          } catch (e) { opened = false; }
          if (!opened) {
            try { location.href = 'kongche://pick-photo'; } catch (e2) {
              wx.showToast({ title: '这个版本不能选图', icon: 'none' });
            }
          }
        }
        viewWidgetCfg();
      });
    });
    var sk = document.getElementById('wgSkin');
    if (sk) sk.addEventListener('click', function () {
      pickSheet('卡片皮肤', WG_SKIN_NAMES.map(function (t, i) { return { v: String(i), t: t }; }), wgSkin(), function (o) {
        cfgSet('kc_wg_skin', o.v);
        wgApply();
        viewWidgetCfg();
        try { wx.showToast({ title: '皮肤已切换', icon: 'success' }); } catch (e) {}
      });
    });
    function refreshWgDiag() {
      var box = document.getElementById('wgDiagTxt');
      if (!box) return;
      var s0 = {};
      try { s0 = (api.getSession && api.getSession()) || {}; } catch (e) { s0 = {}; }
      var tid0 = String((api.curTid && api.curTid()) || s0.tid || '');
      var d0 = {};
      try { d0 = api.getStatus().data || {}; } catch (e) { d0 = {}; }
      var rv0 = 0;
      try { rv0 = rangeView(d0, api.liveCar() || {}).v || 0; } catch (e) { rv0 = 0; }
      var last0 = '';
      try { last0 = String(d0.lastReport || ''); } catch (e) { last0 = ''; }
      // 后台状态能读到就显示，读不到就写"读不到"，不影响其它行
      var svc0 = '读不到（不影响卡片）';
      var msg0 = '';
      try {
        if (window.KCNotify && KCNotify.diagInfo) {
          var o0 = JSON.parse(String(KCNotify.diagInfo() || '{}'));
          if (o0 && !o0.err) { svc0 = (o0.svc ? '在跑' : '没跑（去系统设置允许自启动/电池不限制）'); msg0 = o0.msg || ''; }
        }
      } catch (e) {}
      box.innerHTML =
        '车机票据：' + (s0.ssk ? '<b style="color:#1c9b52">有</b>' : '<b style="color:#d0453e">没有</b>') +
        '<br>车辆编号：' + (tid0 ? esc(tid0) : '<b style="color:#d0453e">空（没绑到车）</b>') +
        '<br>后台守护：' + svc0 +
        '<br>最后上报：' + (last0 ? esc(last0.slice(11, 16)) + '（车机时间）' : '—') +
        '<br>当前续航：' + (rv0 ? Math.round(rv0) + ' km' : '—') +
        (msg0 ? '<br>上次消息：' + esc(msg0) : '');
    }
    refreshWgDiag();
    var dre = document.getElementById('wgDiagRe');
    if (dre) dre.addEventListener('click', function () { refreshWgDiag(); });
    var now = document.getElementById('wgNow');
    if (now) now.addEventListener('click', function () {
      wgApply();
      try { wx.showToast({ title: '卡片已刷新', icon: 'success' }); } catch (e) {}
    });
  }

  function viewNotify(silent) {
    var on = cfg('kc_notify', '1') === '1';
    var sup = notifySupported();
    var stt = '';
    try { stt = sup ? String(KCNotify.state() || '') : ''; } catch (e) {}
    var n = ntCfg();
    var ivTxt = (n.interval >= 60 ? (n.interval / 60) + ' 分钟' : n.interval + ' 秒');
    var wtTxt = (n.wait >= 60 ? (n.wait / 60) + ' 分钟' : n.wait + ' 秒');
    var voltTxt = (n.voltMin / 10) + 'V';
    var gapTxt = (function(){ var g = parseInt(cfg('kc_notify_lockgap','10'),10); if(!g||g<2) g=10; return g<60 ? g+' 分钟' : (g/60)+' 小时'; })();
    function rw(id, k, v, c, fs) {
      return '<div class="frow" id="' + id + '"><span class="k">' + k + '</span>' +
        '<span class="v" style="color:' + c + ';font-size:' + (fs || '15px') + ';text-align:right;max-width:64%">' + esc(v) + '</span></div>';
    }
    var stableOn = false;
    try {
      stableOn = (window.KCNotify && KCNotify.stableOn) ? !!KCNotify.stableOn() : !!nState('nOn', 0);
    } catch (e) { stableOn = false; }
    var itemRows = NT_ITEMS.map(function (o) {
      var on1 = o.k === 'lock' ? cfg('kc_notify_lock', '1') === '1'
              : (o.k === 'maint' ? cfg('kc_notify_maint', '1') === '1'
              : n.items.indexOf(o.k) >= 0);
      return '<div class="swrow" style="padding:0 16px;min-height:54px">' +
        '<div class="t" style="font-size:15px">' + o.t + '</div>' +
        '<div class="sw"><input type="checkbox" data-item="' + o.k + '"' + (on1 ? ' checked' : '') + '><span></span></div>' +
      '</div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' + topbar('状态通知', '') +
      '<div class="set-card" style="margin-top:12px;padding:0">' +
        '<div class="swrow" style="padding:0 16px;min-height:58px">' +
          '<div class="t">车辆状态通知</div>' +
          '<div class="sw"><input type="checkbox" id="ntRow"' + (on ? ' checked' : '') + '><span></span></div>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:12px;color:#93a1b7;padding:10px 6px 0;line-height:1.7">只在「熄火后」检查；行车中、手机还连着车机蓝牙时不提醒（在车上睡觉、等人不打扰）。通知栏不挂常驻条目；未锁车会一直提醒（间隔可调，锁上就停），其他异常只弹一次。</div>' +
      '<div class="set-card" style="margin-top:12px;padding:6px 16px">' +
        rw('ntIv', '巡查间隔', ivTxt, '#2f7cf6') +
        rw('ntWait', '熄火后等待', wtTxt, '#2f7cf6') +
        rw('ntVolt', '电压提醒阈值', voltTxt, '#2f7cf6') +
        rw('ntLockGap', '未锁重复提醒', gapTxt, '#2f7cf6') +
      '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:0">' +
        '<div class="swrow" style="padding:0 16px;min-height:62px">' +
          '<div><div class="t" style="font-size:15px">后台稳定模式</div>' +
          '<div class="s">保留一条极简静默通知，系统不会清后台；关掉则通知栏干净，提醒可能晚几分钟</div></div>' +
          '<div class="sw"><input type="checkbox" id="ntStable"' + (stableOn ? ' checked' : '') + '><span></span></div>' +
        '</div>' +
      '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:0">' +
        '<div class="swrow" style="padding:0 16px;min-height:46px">' +
          '<div class="t" style="font-size:13.5px;color:#5b6a80">提醒这些项目</div>' +
        '</div>' +
        itemRows +
      '</div>' +
      '<button class="big-btn" id="ntTest" style="margin-top:18px">发一条测试通知</button>' +
      '<div style="font-size:12px;color:#93a1b7;text-align:center;margin-top:14px">' +
        (sup ? ((stt === 'on' || nState('svc', 0)) ? '后台守护：运行中' : '后台守护：未运行') : '这个版本没有通知能力') + '</div>' +
      '<div style="font-size:12px;color:#93a1b7;text-align:center;margin-top:10px;line-height:1.7">收不到提醒？到系统设置里允许「云联数字钥匙」发通知，<br/>并把「控车」加入电池优化白名单。</div>' +
      '</div>';

    function apply() { viewNotify(true); syncNotifyGuard(); }

    var rowSw = document.getElementById('ntRow');
    if (rowSw) rowSw.addEventListener('change', function () {
      var nowOn = this.checked;
      cfgSet('kc_notify', nowOn ? '1' : '0');
      try { wx.showToast({ title: nowOn ? '已开启车辆通知' : '已关闭车辆通知', icon: 'none' }); } catch (e) {}
      apply();
    });

    function bindNum(id, list, key) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', function () {
        var now = cfg(key, list[1].v);
        var idx = 0;
        for (var i = 0; i < list.length; i++) if (list[i].v === now) idx = i;
        var ttl = { ntIv: '巡查间隔', ntWait: '熄火后等待', ntVolt: '电压提醒阈值', ntLockGap: '未锁重复提醒' };
        pickSheet(ttl[id] || '选择', list, idx, function (o) {
          cfgSet(key, o.v);
          apply();
        });
      });
    }
    bindNum('ntIv', NT_IVS, 'kc_notify_iv');
    bindNum('ntWait', NT_WAITS, 'kc_notify_wait');
    bindNum('ntVolt', NT_VOLTS, 'kc_notify_volt');
    bindNum('ntLockGap', NT_LOCKGAPS, 'kc_notify_lockgap');

    var stb = document.getElementById('ntStable');
    if (stb) stb.addEventListener('change', function () {
      var on = this.checked;
      ncDo('setStable', 'stable?on=' + (on ? 1 : 0), on);
      try { wx.showToast({ title: on ? '已开启后台稳定模式' : '已关闭，通知栏保持干净', icon: 'none' }); } catch (e) {}
    });

    var sws = root.querySelectorAll('input[data-item]');
    for (var si = 0; si < sws.length; si++) {
      sws[si].addEventListener('change', function () {
        var csv = [];
        var all = root.querySelectorAll('input[data-item]');
        for (var j = 0; j < all.length; j++) {
          var kk = all[j].getAttribute('data-item');
          if (all[j].checked && kk !== 'lock' && kk !== 'maint') csv.push(kk);
        }
        cfgSet('kc_notify_items', csv.join(','));
        var lk = root.querySelector('input[data-item="lock"]');
        cfgSet('kc_notify_lock', (lk && lk.checked) ? '1' : '0');
        var mt2 = root.querySelector('input[data-item="maint"]');
        cfgSet('kc_notify_maint', (mt2 && mt2.checked) ? '1' : '0');
        try { syncMT(true); } catch (eM) {}
        try { syncNotifyGuard(); } catch (e) {}
      });
    }

    var tb = document.getElementById('ntTest');
    if (tb) tb.addEventListener('click', function () {
      if (!sup) { try { wx.showToast({ title: '这个版本没有通知能力', icon: 'none' }); } catch (e) {} return; }
      try { if (on) syncNotifyGuard(); } catch (e1) {}
      setTimeout(function () { ncDo('test', 'notif-test'); }, 400);
    });

    // ==== 进页面就检查授权：没开通知 / 后台没跑，直接弹窗引导去打开 ====
    if (!silent) checkNotifyPerm(on, sup);
  }

  function checkNotifyPerm(on, sup) {
    if (!sup) return;
    var pOn = true;
    try { pOn = (window.KCNotify && KCNotify.notifOn) ? !!KCNotify.notifOn() : !!nState('notifOn', 1); } catch (e) { pOn = true; }
    if (!pOn) {
      try {
        wx.showModal({
          title: '通知授权没打开',
          content: '不开授权，车门没关、尾箱没关、电压低这些提醒一条都弹不出来。现在就打开？',
          confirmText: '去打开',
          cancelText: '以后再说',
          success: function (r) {
            if (!r.confirm) return;
            ncDo('askNotif', 'notif-on');
          }
        });
      } catch (e) {}
      return;
    }
    if (!on) return;
    // 授权有了，再看后台守护跑没跑
    try { syncNotifyGuard(); } catch (e) {}
    setTimeout(function () {
      var st = '';
      try { st = String(KCNotify.state() || ''); } catch (e) {}
      if (st === 'off' && api.hasSession()) {
        var bOn = true;
        try { bOn = KCNotify.batteryOn ? !!KCNotify.batteryOn() : true; } catch (e) { bOn = true; }
        wx.showModal({
          title: bOn ? '后台守护没运行' : '后台会被系统清理',
          content: bOn
            ? '熄火后不会自动巡车提醒。去重新启动一下？'
            : '「云联数字钥匙」还没加进电池优化白名单，熄火后容易被系统杀掉，提醒会失效。去加白名单？',
          confirmText: '去设置',
          cancelText: '不用了',
          success: function (r) {
            if (!r.confirm) return;
            try { if (!bOn) { ncDo('askBattery', 'battery-on'); } else { syncNotifyGuard(); } } catch (e) {}
          }
        });
      }
    }, 1300);
  }

  // 安卓授权框返回后，网页重新检查一遍
  window.__permBack = function () {
    try {
      if (cur === 'notify') viewNotify();
      if (cur === 'maint') viewMaint();
    } catch (e) {}
  };

  function viewMaint() {
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var mile = mileOf(d, live);
    if (mile) mtInit(mile);
    var o = mtData(), due = 0;
    var blocks = MT_ITEMS.map(function (it) {
      var x = o[it.k] || {};
      var g = (x.g > 0) ? Number(x.g) : it.g;
      var l = (x.l === 0 || x.l) ? Number(x.l) : null;
      var used = (mile && l !== null) ? Math.max(0, mile - l) : null;
      var left = used === null ? null : Math.max(0, 100 - used / g * 100);   // 剩余百分比：越用越小
      var og = used !== null && used >= g;                                    // 已经超了
      var due1 = used !== null && used >= g * 0.9;                            // 只剩 10%：该保养
      if (due1) due++;
      var ptxt = used === null ? '先填上次里程'
               : (og ? '已超' + kmTxt(used - g) + 'km · 该换了'
                     : '剩' + Math.round(left) + '% · 还能跑' + kmTxt(g - used) + 'km');
      return '<div class="mt-er" data-k="' + it.k + '">' +
        '<div class="mt-et"><span class="mt-eh">' + it.t + '</span>' +
        '<span class="mt-res' + (og ? ' og' : (due1 ? ' near' : '')) + '">' + ptxt + '</span></div>' +
        '<div class="mt-b' + (og ? ' ogbg' : '') + '"><i' + (og ? ' class="og"' : (due1 ? ' class="near"' : '')) + ' style="width:' + (left === null || left <= 0 ? 0 : left.toFixed(1)) + '%"></i></div>' +
        '<div class="mt-ef">' +
          '<div class="mt-ef1"><span>上次</span><input class="mt-in" type="number" inputmode="numeric" data-k="' + it.k + '" data-f="l" value="' + (l === null ? '' : l) + '"><em>km</em></div>' +
          '<div class="mt-ef1"><span>下次</span><input class="mt-in" type="number" inputmode="numeric" data-k="' + it.k + '" data-f="n" value="' + (l === null ? '' : (l + g)) + '"><em>km</em></div>' +
        '</div>' +
        '<div class="mt-per" data-k="' + it.k + '">每 ' + kmTxt(g) + ' km 换一次</div>' +
      '</div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' + topbar('保养进度', '') +
      '<div class="set-card" style="margin-top:12px;padding:14px 16px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between">' +
          '<div style="font-size:13px;color:#5b6a80">总里程 ' + (mile ? kmTxt(mile) + ' km' : '未上报') + '</div>' +
          (due > 0 ? '<div class="mt-due" id="mtDue" style="font-size:13px">' + due + ' 项该保养</div>'
                   : '<div id="mtDue" style="font-size:13px;color:#28a05c">' + (mile ? '都还正常' : '等车机上报') + '</div>') +
        '</div>' +
        '<div style="font-size:12.5px;line-height:1.75;color:#93a1b7;margin-top:7px">「上次」填上次换的时候仪表上的总里程，「下次」直接填你想开到多少公里再换（比如 160000），程序自己算出这段还剩多少。百分比从 100% 往下走，剩到 10% 就发提醒。</div>' +
      '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:0 16px">' + blocks + '</div>' +
      '<button class="big-btn" id="mtNow" style="margin-top:16px">全部以上次=当前总里程重置</button>' +
      '<div style="height:24px"></div></div>';
    try { syncMT(true); } catch (e) {}

    function apply1(k) {
      var lEl = root.querySelector('.mt-in[data-k="' + k + '"][data-f="l"]');
      var nEl = root.querySelector('.mt-in[data-k="' + k + '"][data-f="n"]');
      var it = null;
      for (var i = 0; i < MT_ITEMS.length; i++) if (MT_ITEMS[i].k === k) it = MT_ITEMS[i];
      var raw = mtData()[k] || {};
      var g = (raw.g > 0) ? Number(raw.g) : (it ? it.g : 10000);
      var l = parseInt(lEl ? lEl.value : '', 10);
      if (isNaN(l) || l < 0) l = null;
      var n = parseInt(nEl ? nEl.value : '', 10);
      if (l !== null && !isNaN(n) && n > l + 500) g = n - l;   // 直接填“下次多少公里”，这段周期跟着变
      mtSave(k, l, g);
      if (lEl && l === null) lEl.value = '';
      if (nEl) nEl.value = (l === null) ? '' : (l + g);
      var per = root.querySelector('.mt-per[data-k="' + k + '"]');
      if (per) per.textContent = '每 ' + kmTxt(g) + ' km 换一次';
      try { syncMT(true); } catch (e) {}
      // 就地更新这一行，不整页重绘（不然滚到顶、焦点也丢）
      var blk = root.querySelector('.mt-er[data-k="' + k + '"]');
      var m2 = mileOf((api.getStatus().data) || {}, api.liveCar() || {});
      if (blk && m2) {
        var used2 = (l === null) ? null : Math.max(0, m2 - l);
        var left2 = used2 === null ? null : Math.max(0, 100 - used2 / g * 100);
        var og = used2 !== null && used2 >= g;
        var due1 = used2 !== null && used2 >= g * 0.9;
        var bar = blk.querySelector('.mt-b i');
        var bas = blk.querySelector('.mt-b');
        var pt = blk.querySelector('.mt-res');
        if (bar) { bar.style.width = (left2 === null || left2 <= 0 ? 0 : left2.toFixed(1)) + '%'; bar.className = og ? 'og' : (due1 ? 'near' : ''); }
        if (bas) bas.className = 'mt-b' + (og ? ' ogbg' : '');
        if (pt) {
          pt.className = 'mt-res' + (og ? ' og' : (due1 ? ' near' : ''));
          pt.innerHTML = used2 === null ? '先填上次里程'
            : (og ? '已超' + kmTxt(used2 - g) + 'km · 该换了'
                  : '剩' + Math.round(left2) + '% · 还能跑' + kmTxt(g - used2) + 'km');
        }
        var n3 = root.querySelectorAll('.mt-res.og, .mt-res.near').length;
        var lbl = document.getElementById('mtDue');
        if (lbl) {
          if (n3 > 0) { lbl.className = 'mt-due'; lbl.style.color = '#e5484d'; lbl.textContent = n3 + ' 项该保养'; }
          else { lbl.className = ''; lbl.style.color = '#28a05c'; lbl.textContent = '都还正常'; }
        }
      }
    }
    var ins = root.querySelectorAll('.mt-in');
    for (var i = 0; i < ins.length; i++) {
      ins[i].addEventListener('change', function () {
        apply1(this.getAttribute('data-k'));
      });
    }
    var nowB = document.getElementById('mtNow');
    if (nowB) nowB.addEventListener('click', function () {
      var m = mileOf((api.getStatus().data) || {}, api.liveCar() || {});
      if (!m) { try { wx.showToast({ title: '还没有总里程', icon: 'none' }); } catch (e) {} return; }
      var o2 = mtData();
      for (var j = 0; j < MT_ITEMS.length; j++) {
        var it2 = MT_ITEMS[j];
        o2[it2.k] = { l: m, g: (o2[it2.k] && o2[it2.k].g > 0) ? o2[it2.k].g : it2.g };
      }
      mtSaveAll(o2);
      try { syncMT(true); } catch (e) {}
      try { wx.showToast({ title: '已按 ' + kmTxt(m) + ' km 重置', icon: 'none' }); } catch (e) {}
      viewMaint();
    });
  }

  function viewHelp() {
    function sec(t, items) {
      return '<div class="set-card" style="margin-top:12px;padding:14px 16px">' +
        '<div style="font-weight:600;font-size:15px;margin-bottom:6px">' + t + '</div>' +
        items.map(function (x) {
          return '<div style="font-size:13px;line-height:1.7;color:#5b6a80;margin-top:6px">' + x + '</div>';
        }).join('') + '</div>';
    }
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button><div class="nav-tc">使用说明</div></div>' +
      sec('连不上车机', [
        '1. 手机蓝牙常开，App 留在后台；把本应用加入“电池优化白名单”，免得被系统清掉。',
        '2. 全部功能 → 数字钥匙 → 蓝牙设置 → 蓝牙扫描，列表里找到车机（88880157），点它 → 确认“连接”。',
        '3. 连不上先看车是否通电：车机断电时蓝牙不广播，靠近车 1 米内再试。'
      ]) +
      sec('蓝牙手机配对', [
        '1. 蓝牙设置 → 蓝牙手机配对，会提示“配对指令已下发,等待蓝牙新重连接.”',
        '2. 车机重启蓝牙后，App 自动重连；没配对成功会弹“还没有配对手机…是否现在配对?”，点“确定”。',
        '3. 系统弹出配对请求时点“配对”。配对码是车机蓝牙名末 6 位（这台车是 005529）。',
        '4. 若系统提示“该设备不允许配对”，先在系统蓝牙里“取消配对”再重来一次。'
      ]) +
      sec('信号那一栏', [
        '“在线，信号值未上报”= 车联网在线，但平台这次没给 CSQ 数值，不是离线。',
        '只有显示“车机离线”才是真离线（车机没连上平台）。'
      ]) +
      sec('车牌 / 车架号', [
        '车辆信息页填一次、点保存，会同时写平台与本机；换手机、重装后登录会自动读回来。',
        '保存后提示“已存服务器（含VIN）”才算真的进了平台。'
      ]) +
      sec('其他', [
        '车况、门窗、续航都走“蓝牙优先、网络兜底”，蓝牙连着时数据更快。',
        '侧滑或点左上角箭头返回上一页。'
      ]) +
      '</div>';
  }

  /** 充值中心：智能服务会员卡的落地页（到期日、剩余天数、报号与刷新） */
  function viewRecharge() {
    var d = (api.getStatus().data) || {};
    var list = api.getDevices() || [];
    var ct = String(api.curTid() || '');
    var row = null;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].tid || list[i].term_id || '') === ct) { row = list[i]; break; }
    }
    if (!row) row = list[0] || {};
    var exp = fmtDay(row.expire_date || '');
    var plate = plateGood(plateOf(d)) ? plateOf(d) : String(row.dev_name || '未命名车辆');
    var devId = ct || String(row.term_id || '—');
    var days = null, over = false;
    if (exp) {
      var t1 = new Date(exp.replace(/-/g, '/') + ' 23:59:59').getTime();
      if (!isNaN(t1)) {
        days = Math.ceil((t1 - Date.now()) / 86400000);
        over = days <= 0;
      }
    }
    var stateTxt = exp ? (over ? '已到期' : '使用中') : '未开通';
    var daysTxt = (days === null) ? '待同步' : (over ? '已过期 ' + Math.abs(days) + ' 天' : '剩余 ' + days + ' 天');

    var PLAN = { 12: 180, 24: 330, 36: 450 };
    var pick = parseInt(cfg('kc_ms_pick', '12'), 10);
    if (PLAN[pick] === undefined) pick = 12;
    var full = (function () {
      var n = new Date();
      function p2(x) { return (x < 10 ? '0' : '') + x; }
      return n.getFullYear() + '-' + p2(n.getMonth() + 1) + '-' + p2(n.getDate()) + ' ' +
        p2(n.getHours()) + ':' + p2(n.getMinutes()) + ':' + p2(n.getSeconds());
    })();
    var expFull = exp ? (exp + ' 00:00:00') : '服务器未提供';
    var pickName = pick === 12 ? '一年期' : (pick === 24 ? '二年期' : '三年期');
    root.innerHTML = '<div class="page ms-page"><div class="safe-top"></div>' +
      '<div class="ms-nav"><button class="ms-x" onclick="UI.back()">✕</button><div class="ms-nt">会员服务</div></div>' +
      '<div class="ms-hero">' +
        '<div class="msh-row1"><span class="msh-badge">会员充值服务</span>' +
        '<span class="msh-sync">同步于 ' + full + '</span></div>' +
        '<div class="msh-k">远程控车有效期至</div>' +
        '<div class="msh-v">' + esc(expFull) + '</div>' +
        '<div class="msh-row2">' +
          '<span class="msh-state' + (over ? ' off' : '') + '">' + esc(stateTxt) + '</span>' +
          '<span class="msh-days">' + esc(daysTxt) + '</span>' +
          '<span class="msh-plate">' + esc(plate) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="ms-sec">选择续费时长</div>' +
      '<div class="msp-plans">' +
        Object.keys(PLAN).map(function (k) {
          var m = Number(k), nm = m === 12 ? '一年期' : (m === 24 ? '二年期' : '三年期');
          var per = (PLAN[m] / m).toFixed(1).replace('.0', '');
          return '<div class="msp-plan' + (m === pick ? ' on' : '') + '" data-m="' + m + '">' +
            '<div class="msp-l"><div class="msp-n">' + nm + '</div>' +
            '<div class="msp-u">' + m + ' 个月 · 折合 ¥' + per + '/月</div></div>' +
            '<div class="msp-r"><div class="msp-v"><em>¥</em>' + PLAN[m] + '</div></div>' +
            '<i class="msp-ck">✓</i></div>';
        }).join('') +
      '</div>' +
      '<div class="ms-btn" id="rcPay">立即支付 · ¥' + PLAN[pick] + '</div>' +
      '<div class="ms-foot"><span id="rcRefresh">我已充值，刷新服务期限</span></div>' +
      '<div class="ms-note">本机不接在线支付，价格由服务商（4S 店 / 装店渠道）收取。' +
      '选好套餐，把下面的设备编号和套餐发给他，到账后点上面那行刷新即可。设备编号 ' + esc(devId) + '</div>' +
      '</div>';

    root.querySelectorAll('.msp-plan').forEach(function (it) {
      it.addEventListener('click', function () {
        var m = Number(it.getAttribute('data-m'));
        cfgSet('kc_ms_pick', String(m));
        root.querySelectorAll('.msp-plan').forEach(function (x) { x.classList.remove('on'); });
        it.classList.add('on');
        vibr(12);
        pick = m; pickName = m === 12 ? '一年期' : (m === 24 ? '二年期' : '三年期');
        var pb = document.getElementById('rcPay');
        if (pb) pb.textContent = '立即支付 · ¥' + PLAN[pick];
      });
    });
    var payBtn = document.getElementById('rcPay');
    if (payBtn) payBtn.addEventListener('click', function () {
      var info = '设备编号 ' + devId + '\n套餐 ' + pickName + ' ¥' + PLAN[pick] + ' 元';
      wx.showModal({
        title: '在线支付还没接',
        content: '这个 App 不直接收款。把下面这行发给服务商（4S 店 / 装店），他收钱开通后，回来点「我已充值，刷新服务期限」就更新。\n\n' + info,
        confirmText: '复制信息',
        cancelText: '知道了',
        success: function (r) {
          if (r && r.confirm) {
            try { wx.setClipboardData({ data: info }); } catch (e) {}
          }
        }
      });
    });
    document.getElementById('rcRefresh').addEventListener('click', function () {
      wx.showLoading({ title: '刷新中…', mask: true });
      var done = function () {
        wx.hideLoading();
        wx.showToast({ title: '已刷新', icon: 'success' });
        if (cur === 'recharge') viewRecharge();
      };
      try { api.fetchStatus(true).catch(function () {}).then(done); } catch (e) { wx.hideLoading(); done(); }
    });
    try { api.fetchStatus(true).catch(function () {}).then(function () { if (cur === 'recharge') viewRecharge(); }); } catch (e0) {}
  }

  function viewVset() {
    var bits = {};
    try { bits = stateBits() || {}; } catch (eB) {}
    var engOn = on1((api.liveCar() || {}).eng) || !!(bits && bits.eng === '1');
    var on = vsetState();
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车辆设置', '') +
      '<div style="font-size:12px;color:#93a1b7;margin:10px 2px 0">设置车辆的实用功能，以满足您的个性化需求</div>' +
      (engOn ? '' : '<div class="vs-off">车辆未启动，这些设置暂时改不了 — 先在首页点「启动」</div>') +
      '<div class="rows" style="margin-top:12px" id="vsetList">' +
      VSET_ITEMS.map(function (it) {
        return '<label class="swrow"><img src="images/icons/' + it.i + '">' +
          '<div><div class="t">' + esc(it.t) + '</div><div class="s">' + esc(it.s) + '</div></div>' +
          '<span class="sw"><input type="checkbox" data-k="' + it.k + '"' + (on[it.k] ? ' checked' : '') + '><span></span></span></label>';
      }).join('') + '</div>' +
      '<div style="text-align:center;font-size:12px;color:#93a1b7;margin-top:14px">开关下发到车机，页面显示的是车机回传的真实状态</div>' +
      '<div style="font-size:12px;color:#93a1b7;margin:20px 2px 0">车辆资料与配置</div>' +
      '<div class="rows" style="margin-top:10px">' +
        '<div class="swrow" id="toWin"><img src="images/icons/gear.png">' +
          '<div><div class="t">车窗配置</div><div class="s">这台车哪几块窗能升降，按实车校准</div></div>' +
          '<div class="chev">›</div></div>' +
      '</div></div>';

    root.querySelectorAll('.sw input').forEach(function (box) {
      box.addEventListener('change', function () {
        var k = box.getAttribute('data-k');
        var want = box.checked;
        // 车辆没启动时车机不执行这些开关：先拦住并提示，不要让它显示"已打开"骗人
        if (!engOn) {
          box.checked = !want;
          wx.showModal({
            title: '先启动车辆',
            content: '车辆没启动，设置改不了。\n先在首页点「启动」，车起来之后再回来改。',
            showCancel: false, confirmText: '知道了'
          });
          return;
        }
        var saved = {};
        try { saved = wx.getStorageSync('kc_vset') || {}; } catch (e) {}
        saved[k] = want;
        wx.setStorageSync('kc_vset', saved);
        // 和原厂一样：点一下先变位，同时把指令下发到车机。
        // 车机这些位经常不回传，不能拿"没回传"去把用户刚点的开关弹回去。
        wx.showToast({ title: want ? '已下发：打开' : '已下发：关闭', icon: 'none', duration: 1600 });
        var dBefore = curDrole();
        api.setSetting(k, want).then(function (r) {
          vsetDiagPush(k, want, r, '', dBefore);
          try { api.fetchStatus(true); } catch (e0) {}
        }).catch(function (e) {
          vsetDiagPush(k, want, null, (e && e.message) || '未知', dBefore);
          box.checked = !want;
          saved[k] = !want;
          wx.setStorageSync('kc_vset', saved);
          wx.showToast({ title: (e && e.message) || '下发失败，稍后再试', icon: 'none' });
        });
      });
    });
    document.getElementById('toWin').addEventListener('click', function () { go('wincfg'); });
  }

  // ---------------- 扩展管理（原厂 dev_mng：设备参数 + 设备模式） ----------------
  var EXT_SW = [
    { code: '303415', t: '行车自动下锁', s: '起步后自动落锁' },
    { code: '303419', t: '关锁自动升窗', s: '按下锁车键自动升窗' },
    { code: '303417', t: '喇叭提示', s: '锁车时喇叭响一声' },
    { code: '303418', t: '灯光闪烁', s: '锁车时转向灯闪两下' }
  ];
  var EXT_PICK = [
    { code: '303410', t: '点火时间', s: '启动马达转多久', o: [['0.8秒', '8'], ['1.2秒', '12'], ['1.5秒', '15'], ['1.8秒', '18'], ['2.0秒', '20'], ['3.0秒', '30'], ['4.0秒', '40'], ['5.0秒', '50']] },
    { code: '303413', t: '自动熄火时间', s: '远程启动后多久自动熄火', o: [['0.5秒', '5'], ['1.0秒', '10'], ['1.5秒', '15'], ['2.0秒', '20'], ['3.0秒', '30'], ['4.0秒', '40'], ['6.0秒', '60']] },
    { code: '303430', t: '尾箱控制参数', s: '按尾箱键的动作时长', o: [['0.3秒', '3'], ['0.5秒', '5'], ['1.0秒', '10'], ['1.5秒', '15'], ['2.0秒', '20'], ['2.5秒', '25'], ['3.0秒', '30'], ['两次间隔0.3秒', '131'], ['两次间隔0.5秒', '133'], ['两次间隔1.0秒', '138'], ['两次间隔1.5秒', '143'], ['两次间隔2.0秒', '148'], ['两次间隔2.5秒', '153'], ['两次间隔3.0秒', '158']] },
    { code: '303431', t: '升窗控制参数', s: '升窗是持续还是间断', o: [['持续', '0'], ['间断', '1']] },
    { code: '303530', t: '振动灵敏度', s: '震动报警灵敏度', o: [['静音', '0'], ['小声', '1'], ['较小声', '2'], ['一般', '3'], ['大声', '4'], ['较大声', '5']] },
    { code: '303538', t: '喇叭声音大小', s: '寻车喇叭音量', o: [['静音', '0'], ['小声', '1'], ['较小声', '2'], ['一般', '3'], ['大声', '4'], ['较大声', '5']] }
  ];
  var EXT_ACT = [
    { code: '303143', t: '进入洗护模式', s: '洗车时暂停感应报警', warn: '进入后车门和震动报警会暂停，洗完记得退出。' },
    { code: '303144', t: '退出洗护模式', s: '恢复感应与报警', warn: '' },
    { code: '303141', t: '断油（防抢）', s: '强制断油，车不能启动', warn: '断油后车辆无法启动，只能再点“通油”恢复。车上有人时不要操作。' },
    { code: '303142', t: '通油', s: '恢复供油', warn: '确认车辆在安全位置再恢复供油。' },
    { code: '303414', t: '同步里程', s: '把车机里程改成仪表里程', input: 1 },
    { code: '303103', t: '学习遥控器', s: '让车机学习新遥控器', warn: '点确定后立刻按一下新遥控器的按键。' }
  ];

  function extVal(code) {
    var d = (api.getStatus().data) || {};
    var srcs = [d.dev, d.devs, d.raw, d.state, d.extra, d].filter(function (x) { return x && typeof x === 'object'; });
    for (var i = 0; i < srcs.length; i++) {
      var v = deepFindNum(srcs[i], [code], 0);
      if (v !== null && v !== undefined) return v;
    }
    return null;
  }

  function extTid() {
    var t = '';
    try { t = (api.curTid && api.curTid()) || ''; } catch (e) {}
    if (!t) t = ((api.getStatus().data) || {}).tid || '';
    return t;
  }

  function extSend(code, val, extra) {
    if (bleOnly()) {
      if (!bleSt().connected) { wx.showToast({ title: '先连蓝牙', icon: 'none' }); return Promise.resolve(false); }
      wx.showToast({ title: '这条要联网模式才能下发', icon: 'none', duration: 2600 });
      return Promise.resolve(false);
    }
    var body = { operator: '1' };
    var tid = extTid();
    if (tid) body.tid = tid;
    if (val !== null && val !== undefined) body[code] = String(val);
    if (extra) Object.keys(extra).forEach(function (k) { body[k] = String(extra[k]); });
    wx.showLoading({ title: '下发中…', mask: true });
    return api.call(code, body, { timeout: 45000 }).then(function (r) {
      wx.hideLoading();
      var ok = !!(r && r.ok);
      var why = (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线';
      wx.showToast({ title: ok ? '已下发，车机执行中' : ('没成功：' + why), icon: 'none', duration: 2600 });
      return ok;
    }).catch(function (e) {
      wx.hideLoading();
      wx.showToast({ title: (e && e.message) || '网络异常', icon: 'none', duration: 2600 });
      return false;
    });
  }

  function extPickLabel(it, v) {
    if (v === null || v === undefined || v === '') return '未回传';
    for (var i = 0; i < it.o.length; i++) { if (String(it.o[i][1]) === String(v)) return it.o[i][0]; }
    return String(v);
  }

  // ---------------- 扩展管理（扩展模块列表 + 激活） ----------------
  function modItems() {
    var out = [];
    try {
      var mm = api.moduleMap ? api.moduleMap() : {};
      Object.keys(mm || {}).forEach(function (k) {
        var v = mm[k];
        if (v && typeof v === 'object') {
          out.push({
            id: String(v.mid || v.serial || v.module_id || k),
            type: String(v.module_type_name || v.module_type || v.mtype || ''),
            remark: String(v.remark || v.memo || v.note || ''),
            ver: String(v.Version || v.version || '')
          });
        } else if (v) {
          out.push({ id: String(v), type: '', remark: '', ver: '' });
        }
      });
    } catch (e) {}
    return out;
  }

  function viewExt() {
    var items = modItems();
    var listHtml = items.length ? items.map(function (it) {
      return '<div class="modcard">' +
        '<div class="mod-ic"><img src="images/icons/q_module.png"></div>' +
        '<div class="mod-tx"><div class="mod-t">' + esc(it.type || '扩展模块') + '</div>' +
        '<div class="mod-s">模块ID ' + esc(it.id) + '</div>' +
        (it.remark ? '<div class="mod-s">备注 ' + esc(it.remark) + '</div>' : '') +
        '</div></div>';
    }).join('') : '<div class="ext-empty"><img src="images/icons/q_module.png">' +
      '<div>还没有绑定扩展设备</div><div class="s">点下面的 ＋ 扫模块二维码就能加上</div></div>';

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('扩展管理', '') +
      '<div style="font-size:12px;color:#93a1b7;margin:12px 2px 0">外接模块（视频监控、胎压、液晶钥匙等），扫码激活后在这里显示</div>' +
      '<div style="margin-top:12px">' + listHtml + '</div>' +
      '<div style="height:110px"></div></div>' +
      '<button class="ext-fab" id="extAdd"><span>＋</span></button>';

    var fab = document.getElementById('extAdd');
    if (fab) fab.addEventListener('click', openModuleSheet);
  }

  function moduleIdFrom(text) {
    var t = String(text || '').trim();
    if (!t) return '';
    var m = t.match(/(?:mid|module_id|serial|id)\s*[=:]\s*([A-Za-z0-9_-]{4,32})/i);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{4,32}$/.test(t)) return t;
    var m2 = t.match(/\b([A-Za-z0-9]{8,20})\b/g);
    return m2 && m2.length ? m2[m2.length - 1] : t;
  }

  function openModuleSheet() {
    var ov = document.createElement('div');
    ov.className = 'msk';
    ov.innerHTML =
      '<div class="msheet">' +
        '<div class="msheet-t">激活扩展设备</div>' +
        '<div class="mrow"><span class="mk">模块ID</span>' +
        '<input id="modId" class="mi" placeholder="请输入模块ID" autocomplete="off">' +
        '<button class="mcam" id="modScan"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4" stroke="currentColor" stroke-width="2" fill="none"/><rect x="9" y="9" width="6" height="6" stroke="currentColor" stroke-width="1.6" fill="none"/></svg></button></div>' +
        '<div class="mrow"><span class="mk">备注</span><input id="modRemark" class="mi" placeholder="选填，比如 前挡记录仪" autocomplete="off"></div>' +
        '<button class="mact" id="modOk">激活</button>' +
        '<div class="mhint">扫车机/模块包装上的二维码，或直接输入模块ID</div>' +
      '</div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) {
      if (e.target === ov || (e.target.closest && e.target.closest('.msheet-t') === null && e.target.closest('.msheet') === null)) close();
    });
    var idEl = ov.querySelector('#modId'), rmEl = ov.querySelector('#modRemark');
    setTimeout(function () { try { idEl.focus(); } catch (e) {} }, 260);
    ov.querySelector('#modScan').addEventListener('click', function () {
      scanQR(function (txt) {
        var mid = moduleIdFrom(txt);
        if (mid) { idEl.value = mid; try { wx.showToast({ title: '已识别', icon: 'none' }); } catch (e) {} }
      });
    });
    ov.querySelector('#modOk').addEventListener('click', function () {
      var mid = String(idEl.value || '').trim();
      if (mid.length < 4) { wx.showToast({ title: '模块ID 不对', icon: 'none' }); return; }
      var btn = ov.querySelector('#modOk');
      btn.disabled = true; btn.textContent = '激活中…';
      wx.showLoading({ title: '激活中…', mask: true });
      (api.addModule ? api.addModule(mid, rmEl.value) : Promise.reject(new Error('未支持'))).then(function (r) {
        wx.hideLoading();
        var good = !!(r && r.ok);
        if (good) {
          close();
          wx.showToast({ title: '激活成功', icon: 'success' });
          try { api.devList && api.devList(); } catch (e) {}
          setTimeout(function () { if (cur === 'ext') viewExt(); }, 600);
        } else {
          btn.disabled = false; btn.textContent = '激活';
          var msg = (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线';
          if (msg === '无效终端') msg = '模块ID 不对，再核对一下';
          wx.showModal({ title: '激活失败', content: msg, showCancel: false });
        }
      }).catch(function (e) {
        wx.hideLoading();
        btn.disabled = false; btn.textContent = '激活';
        wx.showModal({ title: '激活失败', content: (e && e.message) || '网络问题，稍后再试', showCancel: false });
      });
    });
  }

  /** 扫一张图里的二维码（拍照/相册兜底，不依赖网页相机） */
  function decodeImageFile(file, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        try {
          var w = im.width, h = im.height;
          var sc = Math.min(1, 1400 / Math.max(w, h));
          var c = document.createElement('canvas');
          c.width = Math.round(w * sc); c.height = Math.round(h * sc);
          var cx = c.getContext('2d');
          cx.drawImage(im, 0, 0, c.width, c.height);
          var data = cx.getImageData(0, 0, c.width, c.height);
          var res = window.jsQR ? window.jsQR(data.data, c.width, c.height, { inversionAttempts: 'attemptBoth' }) : null;
          if (res && res.data) { cb(String(res.data)); }
          else { wx.showModal({ title: '没认出二维码', content: '图太糊或者没框全，重拍一张左上角到右下角都拍到', showCancel: false }); }
        } catch (e) {}
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /** 调系统相机拍一张（走 WebView 的文件选择器），再解码 */
  function pickDecode(cb) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    try { inp.setAttribute('capture', 'environment'); } catch (e) {}
    inp.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (f) decodeImageFile(f, cb);
      setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 400);
    });
    inp.click();
  }

  /** 相机扫码：WebView 实时取景；打不开就转拍照识别 */
  function scanQR(cb) {
    try { if (window.AndroidUi && AndroidUi.askCamera) AndroidUi.askCamera(); } catch (e) {}

    function fail(tip) {
      var p = document.createElement('div');
      p.className = 'qr-fail';
      p.innerHTML = '<div class="qrf-box"><div class="qrf-t">相机没打开</div>' +
        '<div class="qrf-s">' + esc(tip) + '</div>' +
        '<button class="qrf-b" id="qrfShoot">拍照识别</button>' +
        '<button class="qrf-g" id="qrfClose">取消</button></div>';
      document.body.appendChild(p);
      p.querySelector('#qrfClose').addEventListener('click', function () { if (p.parentNode) p.parentNode.removeChild(p); });
      p.querySelector('#qrfShoot').addEventListener('click', function () {
        if (p.parentNode) p.parentNode.removeChild(p);
        pickDecode(cb);
      });
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      fail('这台手机的网页相机不可用，用拍照识别就行');
      return;
    }

    var ov = document.createElement('div');
    ov.className = 'qr-ov';
    ov.innerHTML = '<video id="qrVideo" playsinline muted autoplay></video>' +
      '<div class="qr-frame"></div><div class="qr-tip">把模块二维码放进框里</div>' +
      '<button class="qr-shot" id="qrShot">拍照识别</button>' +
      '<button class="qr-close">关 闭</button>';
    document.body.appendChild(ov);
    var v = ov.querySelector('#qrVideo');
    var cvs = document.createElement('canvas');
    var ctx = cvs.getContext('2d');
    var stream = null, raf = 0, stopped = false, got = false;

    function stop() {
      stopped = true;
      if (raf) { try { cancelAnimationFrame(raf); } catch (e) {} raf = 0; }
      try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      if (ov.parentNode) ov.parentNode.removeChild(ov);
    }
    ov.querySelector('.qr-close').addEventListener('click', stop);
    ov.querySelector('#qrShot').addEventListener('click', function () { stop(); pickDecode(cb); });

    function tick() {
      if (stopped) return;
      try {
        if (v.readyState === 4 && v.videoWidth) {
          var w = v.videoWidth, h = v.videoHeight;
          cvs.width = w; cvs.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          var img = ctx.getImageData(0, 0, w, h);
          var res = window.jsQR ? window.jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' }) : null;
          if (res && res.data) {
            var txt = String(res.data);
            stop();
            cb(txt);
            return;
          }
        }
      } catch (e) {}
      raf = requestAnimationFrame(tick);
    }

    function start() {
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      }).then(function (s) {
        got = true;
        stream = s; v.srcObject = s;
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
        tick();
      }).catch(function (e) {
        var n = (e && (e.name || e.message)) || '不知道原因';
        if (stopped) return;
        stop();
        fail(/NotAllowed|Permission/i.test(n) ? '相机权限没给，用拍照识别或者去手机设置里允许相机' : '相机起不来（' + n + '），用拍照识别就行');
      });
    }

    // 有些系统会一直卡在授权，8 秒还没出画面就转拍照识别
    setTimeout(function () { if (!stopped && !got) { stop(); fail('相机没响应，可能被系统拦了，用拍照识别就行'); } }, 8000);
    start();
  }

  function viewDevCfg() {
    var swHtml = EXT_SW.map(function (it) {
      var v = extVal(it.code);
      var on = (v === 1 || v === '1');
      var tag = (v === null) ? ' · 未回传' : '';
      return '<label class="swrow"><div><div class="t">' + esc(it.t) + '</div>' +
        '<div class="s">' + esc(it.s) + esc(tag) + '</div></div>' +
        '<span class="sw"><input type="checkbox" data-c="' + it.code + '"' + (on ? ' checked' : '') + '><span></span></span></label>';
    }).join('');
    var pkHtml = EXT_PICK.map(function (it) {
      return '<div class="row row-tap" data-p="' + it.code + '"><span class="k">' + esc(it.t) + '</span>' +
        '<span class="v">' + esc(extPickLabel(it, extVal(it.code))) + ' ›</span></div>';
    }).join('');
    var acHtml = EXT_ACT.map(function (it) {
      return '<div class="row row-tap" data-a="' + it.code + '"><span class="k">' + esc(it.t) + '</span>' +
        '<span class="v" style="color:#2f7cf6">' + esc(it.s) + '</span></div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车机参数', '') +
      '<div style="font-size:12px;color:#93a1b7;margin:12px 2px 0">车机固件参数，连上车机后下发才会生效</div>' +
      '<div class="rows" style="margin-top:12px">' + swHtml + '</div>' +
      '<div class="rows" style="margin-top:12px">' + pkHtml + '</div>' +
      '<div class="rows" style="margin-top:12px">' + acHtml + '</div>' +
      '<div style="text-align:center;font-size:12px;color:#93a1b7;margin-top:14px">参数值显示的是车机回传，未回传就说明这次没读到</div></div>';

    root.querySelectorAll('.sw input').forEach(function (box) {
      box.addEventListener('change', function () {
        var c = box.getAttribute('data-c');
        var want = box.checked;
        extSend(c, want ? '1' : '0').then(function (ok) {
          if (!ok) box.checked = !want;
          setTimeout(function () { if (cur === 'devcfg') viewDevCfg(); }, 2800);
        });
      });
    });

    root.querySelectorAll('[data-p]').forEach(function (row) {
      row.addEventListener('click', function () {
        var c = row.getAttribute('data-p');
        var it = null;
        for (var i = 0; i < EXT_PICK.length; i++) { if (EXT_PICK[i].code === c) it = EXT_PICK[i]; }
        if (!it) return;
        var curV = extVal(c);
        var idx = -1;
        for (var j = 0; j < it.o.length; j++) { if (String(it.o[j][1]) === String(curV)) idx = j; }
        pickSheet(it.t, it.o.map(function (o) { return { t: o[0] }; }), idx, function (pick) {
          var val = '';
          for (var k = 0; k < it.o.length; k++) { if (it.o[k][0] === pick.t) val = it.o[k][1]; }
          extSend(c, val).then(function () { setTimeout(function () { if (cur === 'devcfg') viewDevCfg(); }, 2800); });
        });
      });
    });

    root.querySelectorAll('[data-a]').forEach(function (row) {
      row.addEventListener('click', function () {
        var c = row.getAttribute('data-a');
        var it = null;
        for (var i = 0; i < EXT_ACT.length; i++) { if (EXT_ACT[i].code === c) it = EXT_ACT[i]; }
        if (!it) return;
        if (it.input) {
          askInput('仪表上显示的总里程', '', function (v) {
            var n = Number(String(v).replace(/[^0-9]/g, ''));
            if (!n) return;
            extSend(c, null, { mileage: n });
          });
          return;
        }
        if (!it.warn) { extSend(c, null); return; }
        wx.showModal({
          title: it.t, content: it.warn, confirmText: '确定', cancelText: '取消',
          success: function (res) { if (res.confirm) extSend(c, null); }
        });
      });
    });
  }

  // ---------------- 车辆信息 ----------------
  var INF_KEYS = {
    devId: ['dev_id', 'devid', 'tid', 't_id', 'sn'],
    ccid: ['sim_iccid', 'iccid', 'simccid', 'ccid'],
    activate: ['create_date', 'act_date', 'active_date', 'create_time', 'open_date', 'activate'],
    expire: ['expire_date', 'end_date', 'valid_date', 'service_end', 'exp_date', 'expire'],
    phone: ['tphone', 'alarm_phone', 'phone', 'tel'],
    vin: ['vel_idcode', 'vel_vin', 'vin', 'idcode'],
    eng: ['vel_engnum', 'vel_ebno', 'ebno', 'engine_no', 'engnum'],
    plate: ['vel_lpn', 'dev_name', 'lpn', 'car_no', 'carno', 'plate']
  };
  function infPick(srcs, keys) {
    for (var i = 0; i < keys.length; i++) {
      for (var j = 0; j < srcs.length; j++) {
        var v = deepFind(srcs[j], [keys[i]], 0);
        if (v) return String(v);
      }
    }
    return '';
  }
  /** 备注位里我们自己的键值（#KC{LPN:xxx,VIN:xxx}），这是重装/换机也能读回来的地方 */
  function kcMetaOf(srcs) {
    var out = {};
    var keys = ['remark', 'memo', 'note', 'bak'];
    var note = '';
    for (var i = 0; i < keys.length && !note; i++) {
      for (var j = 0; j < srcs.length; j++) {
        var v = deepFind(srcs[j], [keys[i]], 0);
        if (v && String(v).indexOf('#KC{') >= 0) { note = String(v); break; }
      }
    }
    var m = note.match(/#KC\{([^}]*)\}/);
    if (!m) return out;
    m[1].split(',').forEach(function (kv) {
      var q = kv.split(':');
      if (q.length >= 2) out[q[0].trim().toUpperCase()] = q.slice(1).join(':').trim();
    });
    return out;
  }
  function kcMetaMerge(oldNote, kv) {
    var obj = {};
    var m = String(oldNote || '').match(/#KC\{([^}]*)\}/);
    if (m) {
      m[1].split(',').forEach(function (x) {
        var q = x.split(':');
        if (q.length >= 2) obj[q[0].trim().toUpperCase()] = q.slice(1).join(':').trim();
      });
    }
    Object.keys(kv || {}).forEach(function (k) { if (kv[k]) obj[k] = String(kv[k]); });
    var tag = '#KC{' + Object.keys(obj).map(function (k) { return k + ':' + obj[k]; }).join(',') + '}';
    var base = String(oldNote || '');
    if (m) return base.replace(/#KC\{[^}]*\}/, tag);
    return base ? (base + ' ' + tag) : tag;
  }

  /** 备用端口：服务器没给 VIN 这类字段时，从备注位（remark/memo/note）里取回我们自己打进去的标记 */
  function spareOf(srcs, tag) {
    var keys = ['remark', 'memo', 'note', 'bak', 'ext'];
    for (var i = 0; i < keys.length; i++) {
      for (var j = 0; j < srcs.length; j++) {
        var v = deepFind(srcs[j], [keys[i]], 0);
        if (!v) continue;
        var re = new RegExp(tag + '[=:：]\\s*([A-Za-z0-9\\-]{4,})');
        var m = String(v).match(re);
        if (m) return m[1];
      }
    }
    return '';
  }

  function fmtDay(v) {
    var s0 = (v === undefined || v === null) ? '' : String(v).trim();
    if (!s0) return '';
    var d = null;
    if (/^\d{13}$/.test(s0)) d = new Date(Number(s0));
    else if (/^\d{10}$/.test(s0)) d = new Date(Number(s0) * 1000);
    else if (/^\d{8}$/.test(s0)) return s0.slice(0, 4) + '-' + s0.slice(4, 6) + '-' + s0.slice(6, 8);
    if (d && !isNaN(d.getTime())) {
      var m = '' + (d.getMonth() + 1), dd = '' + d.getDate();
      return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (dd.length < 2 ? '0' + dd : dd);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(s0)) return s0.slice(0, 10);
    return s0;
  }

  var KC = { vinPushed: false };

  /** 车辆管理：照搬原厂 device_list 页 —— 每台车一张卡（车牌 / ID / 服务期限深灰标签 / 右上状态点），
   *  卡内一条分割线，下面三列：车主 · 扩展管理 · 删除（100104 解绑） */
  function viewCarmanage() {
    var st = api.getSession() || {};
    var d = (api.getStatus().data) || {};
    var list = api.getDevices() || [];
    if (!list.length) list = [{ tid: api.curTid() || '', dev_name: plateOf(d), dtype: d.dtype, expire_date: '' }];
    var curT = String(api.curTid() || '');
    var cards = list.map(function (row) {
      row = row || {};
      var tid = String(row.tid || row.term_id || '');
      var plate = String(row.dev_name || '').trim();
      if (!plate || !plateGood(plate)) plate = (tid === curT ? plateOf(d) : '') || '未命名车辆';
      var exp = fmtDay(row.expire_date || '');
      if (exp) exp = exp.replace(/-/g, '.');
      var owner = (row.user_id && st.uid && String(row.user_id) !== String(st.uid)) ? '授权' : '车主';
      var online = String(row.dev_status === undefined ? '0' : row.dev_status) === '0' || /在线|正常/.test(String(d.carStatus || ''));
      return '<div class="vm-card">' +
        '<div class="vm-top">' +
          '<div class="vm-plate">' + esc(plate) + '</div>' +
          (online ? '<i class="vm-dot on"></i>' : '<i class="vm-dot"></i>') +
        '</div>' +
        '<div class="vm-sub">' +
          '<div class="vm-id">ID:' + esc(tid) + '</div>' +
          (exp ? '<div class="vm-exp">服务期限' + esc(exp) + '</div>' : '') +
        '</div>' +
        '<div class="vm-acts">' +
          '<button class="vm-act" data-tid="' + esc(tid) + '" data-a="owner">' + owner + '</button>' +
          '<button class="vm-act" data-tid="' + esc(tid) + '" data-a="ext">扩展管理</button>' +
          '<button class="vm-act del" data-tid="' + esc(tid) + '" data-dtype="' + esc(row.dtype || d.dtype || '') + '" data-a="del">删除</button>' +
        '</div>' +
      '</div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车辆管理') + cards +
      '<div class="vm-tip">删除 = 从账号解绑这台车，解绑后要平台后台或卖家重新绑定才能再用。</div></div>';

    root.querySelectorAll('.vm-act').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-a');
        var tid = b.getAttribute('data-tid');
        if (a === 'ext') return go('ext');
        if (a === 'owner') {
          wx.showModal({
            title: '车主',
            content: '账号 ' + (st.name || '—') + '，设备 ID ' + tid,
            showCancel: false
          });
          return;
        }
        var dtype = b.getAttribute('data-dtype') || '';
        wx.showModal({
          title: '解绑这台车？',
          content: '设备 ID ' + tid + ' 将从当前账号解绑，遥控、定位、报警全部失效，要用平台后台重新绑定才能恢复。',
          confirmText: '继续', cancelText: '取消',
          success(res) {
            if (!res.confirm) return;
            wx.showLoading({ title: '正在解绑…', mask: true });
            api.call('100104', {
              operator: '1', tid: tid, dtype: dtype,
              uid: String(st.uid || ''), lname: String(st.name || '')
            }, { timeout: 45000 }).then(function (r) {
              wx.hideLoading();
              if (r && r.ok) {
                try { wx.removeStorageSync('kc_status'); wx.removeStorageSync('kc_dev'); wx.removeStorageSync('kc_plate'); } catch (e) {}
                try { api.logout(); } catch (e2) {}
                wx.showToast({ title: '已解绑', icon: 'success' });
                setTimeout(function () { go('login'); }, 1200);
              } else {
                wx.showToast({
                  title: '解绑没成功：' + ((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线'),
                  icon: 'none', duration: 2600
                });
              }
            }).catch(function (e3) {
              wx.hideLoading();
              wx.showToast({ title: '解绑失败：' + ((e3 && e3.message) || '网络异常'), icon: 'none', duration: 2600 });
            });
          }
        });
      });
    });
  }

  function viewCarinfo() {
    var st = (api.getStatus().data) || {};
    var tid = (api.curTid && api.curTid()) || '';
    var srcs = [st.devinfo, st.extra, st.raw, st.state].filter(function (x) { return x && typeof x === 'object'; });
    var local = '';
    try { local = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e) {}

    function rowHtml(id, k, v) {
      return '<div class="row"><span class="k">' + k + '</span><span class="v" id="' + id +
        '" style="max-width:62%;text-align:right;word-break:break-all">' + esc(v) + '</span></div>';
    }
    // 设备列表本来就在本机缓存里：先把它填上，打开页面就有内容
    var devRow = null;
    try {
      var dl = api.getDevices ? (api.getDevices() || []) : [];
      for (var di = 0; di < dl.length; di++) {
        if (String((dl[di] || {}).tid || '') === String(tid)) { devRow = dl[di]; break; }
      }
      if (!devRow) devRow = dl[0] || null;
    } catch (e0) {}
    var devId = infPick(srcs, INF_KEYS.devId) || (devRow && devRow.tid) || tid;
    var ccid = infPick(srcs, INF_KEYS.ccid);
    var act = fmtDay(infPick(srcs, INF_KEYS.activate)) || fmtDay(devRow && devRow.create_date) || fmtDay(devRow && devRow.active_date);
    var exp = fmtDay(infPick(srcs, INF_KEYS.expire)) || fmtDay(devRow && devRow.expire_date);
    var ph0 = infPick(srcs, INF_KEYS.phone);
    var meta0 = kcMetaOf(srcs);
    var vin0 = infPick(srcs, INF_KEYS.vin) || spareOf(srcs, 'VIN') || meta0.VIN || ls('kc_vin') || '';
    var eng0 = infPick(srcs, INF_KEYS.eng) || meta0.ENG || ls('kc_eng') || '';
    var pl = local || infPick(srcs, INF_KEYS.plate) || meta0.LPN || '';
    var csq0 = signalOf(st, api.liveCar() || {});
    var onl0 = onlineOf(st, api.liveCar() || {});

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车辆信息') +
      '<div class="rows" style="margin-top:12px">' +
        rowHtml('ciDevId', '设备 ID', devId || '—') +
        rowHtml('ciCcid', 'SIM 卡 CCID', ccid || '读取中…') +
        rowHtml('ciAct', '激活时间', act || '读取中…') +
        rowHtml('ciExp', '到期时间', exp || '读取中…') +

      '</div>' +
      '<div class="rows" style="margin-top:12px">' +
        '<div class="frow"><span class="k">车辆名称</span><span class="v" id="ciPlate" style="flex:1;text-align:right;font-size:15px;color:#1d2430">' + esc(pl) + '</span></div>' +
        '<div class="frow"><span class="k">平台上的名称</span><span class="v" id="ciPlatName" style="flex:1;text-align:right;font-size:13px;color:#93a1b7">读取中…</span></div>' +
        '<div class="frow"><span class="k">报警手机</span><input id="ciPhone" type="tel" placeholder="请输入手机号" value="' + esc(ph0) + '"></div>' +
        '<div class="frow"><span class="k">车架号 VIN</span><input id="ciVin" placeholder="服务器没有时可手填" value="' + esc(vin0) + '"></div>' +
        '<div class="frow"><span class="k">发动机号</span><input id="ciEng" placeholder="服务器没有时可手填" value="' + esc(eng0) + '"></div>' +
      '</div>' +
      '<button class="big-btn" id="ciSave" onclick="UI.carSave()" style="margin-top:20px">保存</button>' +
      '<div id="ciTip" style="text-align:center;font-size:12px;color:#93a1b7;margin-top:14px">车牌、车架号、发动机号保存后写平台，换手机登录同一账号会自动读回来</div></div>';

    function setText(id, v) {
      var el = document.getElementById(id);
      if (el) el.textContent = v;
    }

    /** 主动向服务器要资料：20101107 / 20101104 / 201012 + 设备列表 */
    function fillCarinfo() {
      var jobs = ['20101107', '201012'].map(function (code) {
        return api.call(code, { tid: tid }, { timeout: 8000 }).then(function (r) {
          return (r && r.ok && r.body) ? r.body : null;
        }).catch(function () { return null; });
      });
      if (api.devList) {
        jobs.push(api.devList().then(function (list) {
          var arr = Array.isArray(list) ? list : [];
          for (var i = 0; i < arr.length; i++) {
            var d1 = arr[i] || {};
            var t1 = String(d1.tid || d1.dev_id || '');
            if (!tid || t1 === String(tid)) return d1;
          }
          return arr[0] || null;
        }).catch(function () { return null; }));
      }
      Promise.all(jobs).then(function (list) {
        var all = list.filter(function (x) { return x && typeof x === 'object'; });
        if (!all.length) {
          setText('ciCcid', '服务器没有返回'); setText('ciAct', '服务器没有返回'); setText('ciExp', '服务器没有返回');
          return;
        }
        var srcs2 = all.concat(srcs);
        setText('ciCcid', infPick(srcs2, INF_KEYS.ccid) || '服务器未提供');
        setText('ciAct', fmtDay(infPick(srcs2, INF_KEYS.activate)) || '服务器未提供');
        setText('ciExp', fmtDay(infPick(srcs2, INF_KEYS.expire)) || '服务器未提供');
        var dv = infPick(srcs2, INF_KEYS.devId);
        if (dv) setText('ciDevId', dv);
        // 车辆名称只读显示：服务器给了车牌就回填显示 + 存本机（换手机不用手填）
        var ipl = document.getElementById('ciPlate');
        var curP = '';
        try { curP = String(wx.getStorageSync('kc_plate') || '').trim().toUpperCase(); } catch (ep0) {}
        if (!plateGood(curP)) curP = String(plateOf(api.getStatus().data) || '').trim().toUpperCase();
        var sp = infPick(srcs2, INF_KEYS.plate) || kcMetaOf(srcs2).LPN || '';
        sp = String(sp || '').trim().toUpperCase();
        if (sp && plateGood(sp)) {
          try { wx.setStorageSync('kc_plate', sp); } catch (ep) {}
          try { wx.setStorageSync('kc_plate_at', Date.now()); } catch (ep1) {}
          curP = sp;
        }
        if (ipl && curP) ipl.textContent = curP;
        var platRaw = String(infPick(srcs2, INF_KEYS.plate) || '').trim();
        setText('ciPlatName', platRaw ? (plateGood(platRaw) ? '✓ ' + platRaw : platRaw + '（不是车牌）') : '服务器没给');
        var i2 = document.getElementById('ciPhone'), i3 = document.getElementById('ciVin'), i4 = document.getElementById('ciEng');
        var ph2 = infPick(srcs2, INF_KEYS.phone), en2 = infPick(srcs2, INF_KEYS.eng) || spareOf(srcs2, 'ENG');
        var vin2 = infPick(srcs2, INF_KEYS.vin) || spareOf(srcs2, 'VIN') || ls('kc_vin');
        if (i2 && !i2.value && ph2) i2.value = ph2;
        // 车架号以服务器备注位为准：另一台手机改过的值，进来就直接刷新（不用点“恢复/保存”）
        if (i3 && vin2) {
          var curVin = String(i3.value || '').trim().toUpperCase();
          if (String(vin2).trim().toUpperCase() !== curVin && document.activeElement !== i3) i3.value = String(vin2).trim().toUpperCase();
        }
        // 服务器给了 VIN 就存本机；服务器没有但本机有，就静默补写一次（用户不用点保存）
        if (vin2) { try { lsSet('kc_vin', vin2); } catch (e0) {} }
        else {
          var lv = ls('kc_vin');
          if (lv && !KC.vinPushed) {
            KC.vinPushed = true;
            try {
              var pp1 = '';
              try { pp1 = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e3) {}
              var info1 = { operator: '1', vel_idcode: lv, vin: lv };
              if (pp1 && plateGood(pp1)) info1.vel_lpn = pp1;
              api.setVehicleInfo(info1).catch(function () {});
            } catch (e1) {}
          }
        }
        if (i4 && en2) {
          var curEng = String(i4.value || '').trim();
          if (String(en2).trim() !== curEng && document.activeElement !== i4) i4.value = String(en2).trim();
        }
        if (en2) { try { lsSet('kc_eng', en2); } catch (e0b) {} }
        var csq = signalOf({ raw: all[0], devinfo: all[1] }, api.liveCar() || {});
        var onl = onlineOf({ raw: all[0], devinfo: all[1] }, api.liveCar() || {});
      });
    }
    window.UI.carSave = carinfoSave;
    window.UI.carBak = openCarBackup;
    // 输入即存本机 + 停手 2.5 秒自动写平台备注位：不用点“保存”也能同步到另一台手机
    function pushMetaAuto() {
      var v = String((document.getElementById('ciVin') || {}).value || '').trim().toUpperCase();
      var e = String((document.getElementById('ciEng') || {}).value || '').trim();
      if (!v && !e) return;
      if (v && v.length < 11) return;   // 车架号 17 位，太短不推
      api.call('20101107', { tid: tid }, { timeout: 12000 }).then(function (r7) {
        var note0 = (r7 && r7.body && (r7.body.remark || r7.body.memo || r7.body.note || '')) || '';
        var merged = kcMetaMerge(note0, { VIN: v || '', ENG: e || '', MODEL: ls('kc_car_model') || '' });
        return api.call('103012', { operator: '1', tid: tid, remark: merged }, { timeout: 12000 });
      }).catch(function () {});
    }
    window.__kcMetaT = null;
    ['ciVin', 'ciEng'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        var v = String(this.value || '').trim().toUpperCase();
        try {
          if (id === 'ciVin' && v.length >= 6) lsSet('kc_vin', v);
          else if (id === 'ciEng' && v.length >= 4) lsSet('kc_eng', v);
        } catch (e) {}
        clearTimeout(window.__kcMetaT);
        window.__kcMetaT = setTimeout(pushMetaAuto, 2500);
      });
    });
    try { fillCarinfo(); } catch (e0) {}

    function carinfoSave() {
      var p = '';
      try { p = String(wx.getStorageSync('kc_plate') || '').trim().toUpperCase(); } catch (e0p) {}
      if (!plateGood(p)) p = String(plateOf(api.getStatus().data) || '').trim().toUpperCase();
      var ph = document.getElementById('ciPhone').value.trim();
      var vin = document.getElementById('ciVin').value.trim().toUpperCase();
      var en = document.getElementById('ciEng').value.trim();
      if (!p && !ph && !vin && !en) {
        wx.showToast({ title: '没有要保存的内容', icon: 'none' });
        return;
      }
      if (p) {
        wx.setStorageSync('kc_plate', p);
        try { wx.setStorageSync('kc_plate_at', Date.now()); } catch (e9) {}
        // 车牌先写平台（103012 dev_name），车机隧道那条慢，不能让它拖住同步
        try { api.savePlate(p).catch(function () {}); } catch (e8) {}
      }
      // 车架号 / 发动机号 / 车型：写平台备注位（103012 remark，20101107 能即时读回，
      // 不依赖车机在线），换手机登同一账号就能同步过来
      if (vin || en) {
        try {
          api.call('20101107', { tid: tid }, { timeout: 12000 }).then(function (r7) {
            var note0 = (r7 && r7.body && (r7.body.remark || r7.body.memo || r7.body.note || '')) || '';
            var merged = kcMetaMerge(note0, { VIN: vin || '', ENG: en || '', MODEL: ls('kc_car_model') || '' });
            return api.call('103012', { operator: '1', tid: tid, remark: merged }, { timeout: 12000 });
          }).catch(function () {});
        } catch (e7) {}
      }
      if (vin) lsSet('kc_vin', vin);
      if (en) lsSet('kc_eng', en);
      var kv = {};
      if (p) kv.LPN = p;
      if (vin) kv.VIN = vin;
      if (en) kv.ENG = en;
      var tipEl = document.getElementById('ciTip');
      wx.showLoading({ title: '提交中…', mask: true });
      Promise.all(['20101107', '20101104'].map(function (c) {
        return api.call(c, { tid: tid }).then(function (r) { return (r && r.ok && r.body) ? r.body : null; }).catch(function () { return null; });
      })).then(function (bodies) {
        var note = '';
        bodies.forEach(function (b) {
          if (!b || note) return;
          var v = deepFind(b, ['remark', 'memo', 'note', 'bak'], 0);
          if (v) note = String(v);
        });
        var noteTxt = kcMetaMerge(note, kv);
        var info = { operator: '1' };
        // 同一个值多塞几个同义字段名，服务器认哪个算哪个；空着的不提交，免得清掉原值
        if (p) { info.vel_lpn = p; info.lpn = p; info.carno = p; info.plate = p; }
        if (ph) { info.tphone = ph; info.phone = ph; }
        if (vin) { info.vel_idcode = vin; info.vin = vin; }
        if (en) { info.vel_engnum = en; info.engine_no = en; }
        info.remark = noteTxt; info.memo = noteTxt; info.note = noteTxt; info.bak = noteTxt;
        return api.setVehicleInfo(info);
      }).then(function (r) {
        var ret = (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '';
        var okFlag = !!(r && r.ok);
        // 给平台一点时间落地，再多源回读核对
        return new Promise(function (res) { setTimeout(res, 2600); }).then(function () {
          return Promise.all(['20101107', '20101104', '201012'].map(function (c) {
            return api.call(c, { tid: tid }).then(function (q) { return (q && q.ok && q.body) ? q.body : null; }).catch(function () { return null; });
          }));
        }).then(function (list) {
          wx.hideLoading();
          try { api.savePlate(p).catch(function () {}); } catch (e2) {}
          var hitLpn = false, hitMeta = false, hitVin = false, meta = {};
          var wb = (r && r.body) || {};
          var wv = String(deepFind(wb, ['vel_lpn', 'lpn', 'carno', 'plate', 'dev_name'], 0) || '');
          if (p && wv && wv.toUpperCase() === p) hitLpn = true;
          list.forEach(function (b) {
            if (!b) return;
            var g = String(deepFind(b, ['vel_lpn', 'lpn', 'carno', 'plate'], 0) || '');
            if (p && g && g.toUpperCase() === p) hitLpn = true;
            var gv = String(infPick([b], INF_KEYS.vin) || '').trim().toUpperCase();
            if (vin && gv && gv === vin) hitVin = true;
            var mm = kcMetaOf([b]);
            if (mm.LPN || mm.VIN) meta = mm;
          });
          if (p && meta.LPN && meta.LPN.toUpperCase() === p) hitMeta = true;
          var bak = carPack();
          if (bak) { try { wx.setClipboardData({ data: bak }); } catch (e5) {} }
          var vinWhere = hitVin ? '服务器' : (meta.VIN && vin && meta.VIN.toUpperCase() === vin ? '备注位' : '本机');
          if (p && hitLpn) {
            wx.showToast({ title: hitVin ? '已存服务器（含VIN），备份码已复制' : '车牌已存服务器，VIN 落' + vinWhere, icon: 'none', duration: 3000 });
            if (tipEl) tipEl.textContent = '车牌已存住；车架号落在：' + vinWhere;
          } else if (p && hitMeta) {
            wx.showToast({ title: '已存本机+备注位，备份码已复制', icon: 'none', duration: 2600 });
            if (tipEl) tipEl.textContent = '已写进设备备注位，换手机同账号也能读回来';
          } else if (!okFlag) {
            try { if (p) api.queuePlate(p); } catch (e3) {}
            wx.showToast({ title: '已存本机，备份码已复制（平台没接受）', icon: 'none', duration: 3000 });
            if (tipEl) tipEl.textContent = '平台返回：' + (ret || '无回执') + '。已排队，车机联网后再补发一次';
          } else {
            try { if (p) api.queuePlate(p); } catch (e4) {}
            wx.showToast({ title: '已存本机，备份码已复制', icon: 'none', duration: 2600 });
            if (tipEl) tipEl.textContent = '车机收到了但没回写平台（资料修改是车机驮着往上写），已排队自动补发';
          }
          api.fetchStatus(true).catch(function () {}).then(function () { pullCarName(true); });
        });
      }).catch(function (e) {
        wx.hideLoading();
        try { if (p) api.queuePlate(p); } catch (e2) {}
        wx.showToast({ title: '已存本机，网络异常后补发', icon: 'none', duration: 2400 });
      });
    }
  }

  function carPack() {
    var o = {
      p: String(wx.getStorageSync('kc_plate') || ''),
      m: ls('kc_car_model'),
      y: ls('kc_car_year'),
      v: ls('kc_vin'),
      e: ls('kc_eng')
    };
    try { return 'KC1' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))); } catch (e) { return ''; }
  }
  function carUnpack(txt) {
    var t = String(txt || '').trim().replace(/\s+/g, '');
    if (t.indexOf('KC1') !== 0) return null;
    try {
      var s0 = decodeURIComponent(escape(atob(t.slice(3))));
      var o = JSON.parse(s0);
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function openCarBackup() {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet">' +
      '<div class="sk-t">资料备份 / 恢复</div>' +
      '<div style="font-size:12px;color:#93a1b7;margin:2px 2px 0">换手机或重装后，把这段码粘进来，车牌、车型、车架号都会回来</div>' +
      '<textarea id="bkOut" readonly style="width:100%;height:76px;margin-top:10px;border:1px solid #dbe4f2;border-radius:12px;padding:10px;font-size:12px;box-sizing:border-box;resize:none"></textarea>' +
      '<textarea id="bkIn" placeholder="把另一台手机的备份码粘在这里" style="width:100%;height:64px;margin-top:8px;border:1px solid #dbe4f2;border-radius:12px;padding:10px;font-size:12px;box-sizing:border-box;resize:none"></textarea>' +
      '<div class="cf-btns" style="margin-top:10px"><button class="cf-no">关闭</button><button class="cf-ok" id="bkCopy">复制备份码</button></div>' +
      '<button class="big-btn" id="bkDo" style="margin-top:8px">恢复这份备份</button></div>';
    document.body.appendChild(m);
    m.querySelector('#bkOut').value = carPack();
    function close() { if (m.parentNode) m.parentNode.removeChild(m); }
    m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
    m.querySelector('.cf-no').addEventListener('click', close);
    m.querySelector('#bkCopy').addEventListener('click', function () {
      var v = m.querySelector('#bkOut').value;
      wx.setClipboardData({ data: v, success: function () { wx.showToast({ title: '已复制', icon: 'success' }); } });
    });
    m.querySelector('#bkDo').addEventListener('click', function () {
      var o = carUnpack(m.querySelector('#bkIn').value || m.querySelector('#bkOut').value);
      if (!o) { wx.showToast({ title: '备份码不对', icon: 'none' }); return; }
      if (o.p) { try { wx.setStorageSync('kc_plate', String(o.p).toUpperCase()); } catch (e) {} }
      if (o.m) { lsSet('kc_car_model', o.m); lsSet('kc_car_year', o.y || ''); }
      if (o.v) lsSet('kc_vin', o.v);
      if (o.e) lsSet('kc_eng', o.e);
      close();
      wx.showToast({ title: '已恢复', icon: 'success' });
      setTimeout(function () { viewCarinfo(); }, 400);
    });
  }

  // ---------------- 我的 ----------------
  function viewAccount() {
    var st = api.getSession() || {};
    var d = (api.getStatus().data) || {};
    var nm = String(st.name || st.account || '已登录');
    var aPl = String(plateOf(d) || '');
    var aPlTxt = (aPl && aPl !== '点这里填车牌') ? aPl : '';
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('账户管理', '') +
      '<div class="acc-card"><div class="ava-wrap" id="avaBig"><div class="ava-big">' + avatarHtml() +
        '</div><span class="ava-edit">✎</span></div>' +
        '<div><div class="acc-name">' + esc(nm) + '</div>' +
        '<div class="acc-sub">' + esc(modelOf(d)) + (aPlTxt ? ' · ' + esc(aPlTxt) : '') + ' · ' +
        (ble.getState().connected ? '蓝牙已连' : '未连蓝牙') + '</div></div></div>' +
      '<div class="rows" style="margin-top:16px">' +
        '<div class="row" id="toUser"><span class="k">个人信息设置</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toPwd"><span class="k">修改密码</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toInfo"><span class="k">车辆信息</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toManage"><span class="k">车辆管理</span><span class="chev2">›</span></div>' +
        '<div class="row last" id="toSwitch"><span class="k">切换账号</span><span class="chev2">›</span></div>' +
      '</div>' +
      '<div style="font-size:12px;color:#93a1b7;margin:18px 2px 0">设置</div>' +
      '<div class="rows" style="margin-top:10px">' +
        '<div class="row" id="toNotify"><span class="k">状态通知</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toWidget"><span class="k">桌面卡片设置</span><span class="chev2">›</span></div>' +
        '<div class="row last" id="toHelp"><span class="k">使用说明</span><span class="chev2">›</span></div>' +
      '</div>' +
      '<button class="logout-btn" id="accOut">退出登录</button>' +
      '<div class="ver-tip">云联数字钥匙 · com.kongche.app</div></div>';

    document.getElementById('avaBig').addEventListener('click', function () { openAvatar(); });
    document.getElementById('toUser').addEventListener('click', function () { go('userinfo'); });
    document.getElementById('toPwd').addEventListener('click', function () { go('resetpwd'); });
    document.getElementById('toInfo').addEventListener('click', function () { go('carinfo'); });
    document.getElementById('toManage').addEventListener('click', function () { go('carmanage'); });
    document.getElementById('toSwitch').addEventListener('click', function () { go('accounts'); });
    document.getElementById('toNotify').addEventListener('click', function () { go('notify'); });
    document.getElementById('toWidget').addEventListener('click', function () { go('widgetcfg'); });
    document.getElementById('toHelp').addEventListener('click', function () { go('help'); });
    document.getElementById('accOut').addEventListener('click', function () {
      wx.showModal({
        title: '退出登录', content: '退出后要重新输账号密码，车牌还留着。',
        success: function (r) {
          if (!r.confirm) return;
          try { api.logout(); } catch (e) {}
          go('login');
        }
      });
    });
  }

  // ---------------- 切换账号 ----------------
  function viewAccounts() {
    var KC = window.KCAcct || null;
    var list = acctList();
    var curName = (KC && KC.current) ? String(KC.current() || '') : '';
    var rows = list.length ? list.map(function (a) {
      var on = a.name === curName;
      return '<div class="row" data-ac="' + esc(a.name) + '"><span class="k">' + esc(a.name) + '</span>' +
        (on ? '<span class="v">当前账号</span>' : '<span class="chev2">›</span>') + '</div>';
    }).join('') : '<div class="row"><span class="k">本机还没有登录过其他账号</span><span class="chev2"></span></div>';
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('切换账号', '') +
      '<div class="rows" style="margin-top:16px">' + rows + '</div>' +
      '<button class="big-btn" id="acNew" style="margin-top:18px">登录其他账号</button>' +
      '<div class="tip-txt">点上面的账号就直接切过去，不用再输密码。<br>切到别的账号会顶掉那边的登录（同一账号只能一处在线）。</div></div>';

    Array.prototype.forEach.call(root.querySelectorAll('[data-ac]'), function (el) {
      el.addEventListener('click', function () {
        var name = el.getAttribute('data-ac');
        if (name === curName) { wx.showToast({ title: '已经是当前账号', icon: 'none' }); return; }
        var one = null;
        for (var i = 0; i < list.length; i++) if (list[i].name === name) one = list[i];
        if (!one) return;
        acctSwitch(one);
      });
    });
    document.getElementById('acNew').addEventListener('click', function () {
      try { api.clearAuto(); } catch (e) {}
      go('login');
    });
  }

  // ---------------- 个人信息设置 ----------------
  function viewUserinfo() {
    var st = api.getSession() || {};
    var d = (api.getStatus().data) || {};
    var nm = String(st.name || st.account || '—');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('个人信息设置', '') +
      '<div class="rows" style="margin-top:14px">' +
        '<div class="row"><span class="k">登录账号</span><span class="v">' + esc(nm) + '</span></div>' +
        '<div class="row"><span class="k">绑定手机</span><span class="v">' + esc(nm) + '</span></div>' +
        '<div class="row" id="toModel"><span class="k">车型</span>' +
          '<span class="v" style="margin-left:auto;margin-right:8px">' + esc(modelOf(d)) + '</span>' +
          '<span class="chev2" style="margin-left:0">›</span></div>' +
        '<div class="row" id="toPlate"><span class="k">当前车辆</span>' +
          '<span class="v" style="margin-left:auto;margin-right:8px">' + (plateOf(d) === '点这里填车牌' ? '未填车牌' : esc(plateOf(d))) + '</span>' +
          '<span class="chev2" style="margin-left:0">›</span></div>' +
        '<div class="row last"><span class="k">设备编号</span><span class="v">' + esc(String(api.curTid() || st.tid || '—').slice(-8)) + '</span></div>' +
      '</div>' +
      '<div class="tip-txt">点“当前车辆”改车牌、点“车型”换车型，改完主页立刻显示。<br>账号与绑定手机由车联网平台管理，APP 内不能直接改动。</div></div>';

    document.getElementById('toModel').addEventListener('click', function () {
      openModelPick(function () { viewUserinfo(); });
    });
    document.getElementById('toPlate').addEventListener('click', function () {
      editPlate(plateOf(d) === '点这里填车牌' ? '' : plateOf(d), function () { viewUserinfo(); });
    });
  }

  // ---------------- 修改密码 ----------------
  function viewResetpwd() {
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('修改密码', '') +
      '<div class="frm">' +
        '<div class="fl"><span class="fk">手机号</span><input class="fi" id="rpPhone" type="tel" maxlength="11" placeholder="11 位手机号"></div>' +
        '<div class="fl"><span class="fk">验证码</span><input class="fi" id="rpCode" type="tel" maxlength="6" placeholder="短信验证码">' +
          '<button class="sendb" id="rpSend">获取验证码</button></div>' +
        '<div class="fl"><span class="fk">新密码</span><input class="fi" id="rpPwd" type="password" placeholder="新密码"></div>' +
        '<div class="fl"><span class="fk">再输一次</span><input class="fi" id="rpPwd2" type="password" placeholder="重复新密码"></div>' +
      '</div>' +
      '<button class="big-btn" id="rpGo" style="margin-top:22px">确认修改</button>' +
      '<div class="tip-txt">验证码会发到绑定手机；收不到就等 1 分钟再试，或找服务商处理。</div></div>';

    var left = 0, timer = null;
    var send = document.getElementById('rpSend');
    send.addEventListener('click', function () {
      var ph = (document.getElementById('rpPhone').value || '').trim();
      if (!/^\d{11}$/.test(ph)) return wx.showToast({ title: '请输入 11 位手机号', icon: 'none' });
      if (left > 0) return;
      send.disabled = true;
      send.textContent = '发送中…';
      api.sendSmsCode(ph).then(function (r) {
        if (r && r.ok) {
          wx.showToast({ title: '验证码已发送', icon: 'success' });
          left = 60;
          var t = setInterval(function () {
            left--;
            if (left <= 0) { clearInterval(t); send.disabled = false; send.textContent = '获取验证码'; }
            else send.textContent = left + 's';
          }, 1000);
        } else {
          send.disabled = false; send.textContent = '获取验证码';
          wx.showToast({ title: ((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '发送失败'), icon: 'none' });
        }
      }).catch(function (e) {
        send.disabled = false; send.textContent = '获取验证码';
        wx.showToast({ title: (e && e.message) || '发送失败', icon: 'none' });
      });
    });

    document.getElementById('rpGo').addEventListener('click', function () {
      var ph = (document.getElementById('rpPhone').value || '').trim();
      var code = (document.getElementById('rpCode').value || '').trim();
      var pw = (document.getElementById('rpPwd').value || '').trim();
      var pw2 = (document.getElementById('rpPwd2').value || '').trim();
      if (!/^\d{11}$/.test(ph)) return wx.showToast({ title: '请输入 11 位手机号', icon: 'none' });
      if (code.length < 4) return wx.showToast({ title: '请输入验证码', icon: 'none' });
      if (pw.length < 6) return wx.showToast({ title: '密码至少 6 位', icon: 'none' });
      if (pw !== pw2) return wx.showToast({ title: '两次密码不一致', icon: 'none' });
      wx.showLoading({ title: '提交中' });
      api.resetPwd(ph, code, pw).then(function (r) {
        wx.hideLoading();
        if (r && r.ok) {
          wx.showModal({
            title: '修改成功', content: '请用新密码重新登录。', showCancel: false,
            success: function () { try { api.logout(); } catch (e) {} go('login'); }
          });
        } else {
          wx.showToast({ title: ((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '修改失败'), icon: 'none' });
        }
      }).catch(function (e) {
        wx.hideLoading();
        wx.showToast({ title: (e && e.message) || '修改失败', icon: 'none' });
      });
    });
  }

  // ---------------- 全部功能 ----------------
  var SORTING = false;
  var FEAT_ORDER = null;

  function featOrder() {
    if (FEAT_ORDER) return FEAT_ORDER;
    var arr = [];
    try { var v = wx.getStorageSync('feat_order'); if (Array.isArray(v)) arr = v; } catch (e) {}
    FEAT_ORDER = arr;
    return arr;
  }

  function menuList() {
    var list = ALL_MENUS.filter(function (m) { return m.k !== 'account'; });
    var ord = featOrder();
    if (ord.length) {
      list = list.slice().sort(function (a, b) {
        var ia = ord.indexOf(a.k), ib = ord.indexOf(b.k);
        if (ia < 0) ia = 9999;
        if (ib < 0) ib = 9999;
        return ia - ib;
      });
      // 保养是新加的，老用户的自定义顺序里没有它 → 固定插在第 7 位，别被“只显示 8 个”挤掉
      if (ord.indexOf('maint') < 0) {
        var iM = -1;
        for (var q = 0; q < list.length; q++) if (list[q].k === 'maint') iM = q;
        if (iM >= 0) { var it = list.splice(iM, 1)[0]; list.splice(Math.min(5, list.length), 0, it); }
      }
    }
    return list;
  }

  function renderGrid() {
    var g = document.getElementById('mGrid');
    if (!g) return;
    var list = menuList();
    g.innerHTML = list.map(function (m, i) {
      return '<button class="menu' + (SORTING ? ' sorting' : '') + '" data-m="' + m.k + '" data-idx="' + i + '">' +
        '<img src="images/icons/' + m.i + '">' +
        '<div><div class="menu-t">' + m.t + '</div><div class="menu-s">' + m.s + '</div></div>' +
        '</button>';
    }).join('');

    g.querySelectorAll('.menu').forEach(function (b) {
      b.addEventListener('click', function (e) {
        if (SORTING || _justDragged) { e.preventDefault(); e.stopPropagation(); return; }
        doMenu(b.getAttribute('data-m'));
      });
    });
    bindWincfgLong(g);
  }

  var _dragEl = null, _dragging = false, _sx = 0, _sy = 0, _sortGesBound = false;
  var _grabX = 0, _grabY = 0, _phEl = null, _pCard = null, _justDragged = false, _g0 = null;

  function gridOf(el) {
    var g = (el && el.closest) ? el.closest('.menu-grid') : null;
    return (g && g.id) ? g : null;
  }

  /** 记录每张卡片的当前位置，用来做“滑动让位”的补间 */
  function snapGrid(g) {
    var map = {};
    if (!g) return map;
    Array.prototype.forEach.call(g.querySelectorAll('.menu'), function (c) {
      if (c.classList.contains('dragging')) return;
      var r = c.getBoundingClientRect();
      map[c.getAttribute('data-m')] = { l: r.left, t: r.top };
    });
    return map;
  }

  function flipGrid(g, map, skip) {
    if (!g) return;
    Array.prototype.forEach.call(g.querySelectorAll('.menu'), function (c) {
      if (c === skip) return;
      var o = map[c.getAttribute('data-m')];
      if (!o) return;
      var r = c.getBoundingClientRect();
      var dx = o.l - r.left, dy = o.t - r.top;
      if (!dx && !dy) return;
      c.style.transition = 'none';
      c.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      requestAnimationFrame(function () {
        c.style.transition = 'transform .17s cubic-bezier(.22,.9,.3,1)';
        c.style.transform = '';
      });
    });
  }

  /** 按网格当前实际顺序写回顺序表：mGrid 是全量，hGrid 是前 6 张 */
  function reindexGrid(g) {
    if (!g) return;
    var seq = [];
    Array.prototype.forEach.call(g.querySelectorAll('.menu'), function (c, i) {
      c.setAttribute('data-idx', i);
      seq.push(c.getAttribute('data-m'));
    });
    var full;
    if (g.id === 'mGrid') {
      full = seq.slice();
    } else {
      var base = featOrder().length ? featOrder().slice() : menuList().map(function (m) { return m.k; });
      var rest = base.filter(function (k) { return seq.indexOf(k) < 0; });
      ALL_MENUS.forEach(function (m) {
        if (m.k === 'account') return;
        if (seq.indexOf(m.k) < 0 && rest.indexOf(m.k) < 0) rest.push(m.k);
      });
      full = seq.concat(rest);
    }
    FEAT_ORDER = full;
    try { wx.setStorageSync('feat_order', full); } catch (e) {}
  }

  function startDrag(card, x, y) {
    var g = gridOf(card);
    if (!g) return;
    _g0 = g;
    _dragging = true;
    _dragEl = card;
    try { wx.vibrateShort({ type: 'medium' }); } catch (x2) {}
    var r0 = card.getBoundingClientRect();
    _grabX = x - r0.left; _grabY = y - r0.top;
    card.style.width = r0.width + 'px';
    card.style.height = r0.height + 'px';
    card.style.left = r0.left + 'px';
    card.style.top = r0.top + 'px';
    card.classList.add('dragging');
    // 留一个虚位，卡片浮起来时网格不会塌
    _phEl = document.createElement('div');
    _phEl.className = 'menu-ph';
    _phEl.style.width = r0.width + 'px';
    _phEl.style.height = r0.height + 'px';
    try { g.insertBefore(_phEl, card.nextSibling); } catch (x3) {}
  }

  function endDrag() {
    _dragging = false;
    if (_dragEl) {
      var c0 = _dragEl;
      c0.classList.remove('dragging');
      c0.style.position = ''; c0.style.left = ''; c0.style.top = '';
      c0.style.width = ''; c0.style.height = ''; c0.style.pointerEvents = '';
      c0.style.transform = '';
      _dragEl = null;
    }
    if (_phEl) { try { if (_phEl.parentNode) _phEl.parentNode.removeChild(_phEl); } catch (x) {} _phEl = null; }
    reindexGrid(_g0);
    _g0 = null;
    _justDragged = true;
    setTimeout(function () { _justDragged = false; }, 360);
  }

  /** 按住即可拖：不设长按时长，位移超过 8px 就进拖动 */
  function bindSortGestures() {
    if (_sortGesBound) return;
    _sortGesBound = true;

    document.addEventListener('touchstart', function (e) {
      _pCard = null;
      var card = (e.target && e.target.closest) ? e.target.closest('.menu') : null;
      if (!card) return;
      // 只有「全部功能 → 排序」打开后才允许拖动换位；首页的常用功能格子钉死
      if (cur !== 'menu' || !SORTING) return;
      var g = gridOf(card);
      if (!g) return;
      var t = e.touches[0];
      if (!t) return;
      _sx = t.clientX; _sy = t.clientY;
      _pCard = card;
    }, { passive: true });

    document.addEventListener('touchmove', function (e) {
      var t = e.touches[0];
      if (!t) return;
      if (!_dragging) {
        if (!_pCard) return;
        if (Math.abs(t.clientX - _sx) < 8 && Math.abs(t.clientY - _sy) < 8) return;
        var c = _pCard;
        _pCard = null;
        startDrag(c, _sx, _sy);
      }
      e.preventDefault();
      if (!_dragEl) return;
      // 卡片随手指走
      _dragEl.style.left = (t.clientX - _grabX) + 'px';
      _dragEl.style.top = (t.clientY - _grabY) + 'px';

      var g2 = _g0;
      if (!g2) return;
      _dragEl.style.pointerEvents = 'none';
      var el = document.elementFromPoint(t.clientX, t.clientY);
      var card = (el && el.closest) ? el.closest('.menu') : null;
      if (!card || card === _dragEl || card.parentNode !== g2) return;
      var r = card.getBoundingClientRect();
      var after = t.clientY > r.top + r.height / 2;
      var snap = snapGrid(g2);
      try { g2.insertBefore(_dragEl, after ? card.nextSibling : card); } catch (x) {}
      if (_phEl) { try { g2.insertBefore(_phEl, _dragEl.nextSibling); } catch (x) {} }
      flipGrid(g2, snap, _dragEl);
    }, { passive: false });

    document.addEventListener('touchend', function () {
      _pCard = null;
      if (!_dragging) return;
      endDrag();
    }, { passive: true });

    document.addEventListener('touchcancel', function () {
      _pCard = null;
      if (!_dragging) return;
      endDrag();
    }, { passive: true });
  }

  function moveTo(from, to) {
    var list = menuList();
    var a = list[from];
    if (!a) return;
    list.splice(from, 1);
    list.splice(to, 0, a);
    FEAT_ORDER = list.map(function (m) { return m.k; });
    try { wx.setStorageSync('feat_order', FEAT_ORDER); } catch (e) {}
    renderGrid();
  }

  function viewMenu() {
    var d = (api.getStatus().data) || {};
    var st = api.getSession() || {};
    SORTING = false;
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('全部功能', '<span id="mSort" style="font-size:13px;color:#0d5cd1">排序</span>') +
      '<div class="big-card" id="toAcc" style="margin-top:12px">' +
        '<div class="avatar">' + avatarHtml() + '</div>' +
        '<div><div style="font-size:16px;font-weight:700">' + esc(st.name || '我的账号') + '</div>' +
        '<div style="font-size:12px;color:#8b99ad;margin-top:4px">' + esc(modelOf(d)) + ' · ' + esc(plateOf(d)) + '</div></div>' +
        '<div style="margin-left:auto;font-size:12px;color:#0d5cd1">账号 ›</div>' +
      '</div>' +

      '<div class="menu-grid" id="mGrid" style="margin-top:14px"></div>' +
      '<div id="mTip" style="display:none;font-size:12px;color:#93a1b7;margin:14px 2px 0">按住任意卡片直接拖动即可换位，松手自动保存</div></div>';

    renderGrid();
    bindSortGestures();

    document.getElementById('toAcc').addEventListener('click', function () { go('account'); });
    var sk = document.getElementById('mSort');
    sk.addEventListener('click', function () {
      SORTING = !SORTING;
      // 排序时才禁止默认手势，平时格子放行上下滚动
      try { root.classList.toggle('sorting-on', SORTING); } catch (e) {}
      sk.textContent = SORTING ? '完成' : '排序';
      sk.style.color = SORTING ? '#12a05a' : '#0d5cd1';
      var tip = document.getElementById('mTip');
      if (tip) tip.style.display = SORTING ? 'block' : 'none';
      renderGrid();
    });
    bindUnlockScroll(root);
  }

  // 全部功能页：按住任意空白处 3 秒，震动一下并解锁上下滑动；
  // 返回主页或换页会自动重新锁住，不用手动还原。
  function bindUnlockScroll(box) {
    if (!box || box._unlockBound) return;
    box._unlockBound = true;
    var tm = null, sx = 0, sy = 0;
    function clear() { if (tm) { clearTimeout(tm); tm = null; } }
    box.addEventListener('pointerdown', function (e) {
      if (cur !== 'menu' || menuUnlocked) return;
      if (e.target.closest && e.target.closest('#mSort')) return;
      sx = e.clientX; sy = e.clientY;
      clear();
      tm = setTimeout(function () {
        tm = null;
        menuUnlocked = true;
        try { vibr(30); } catch (err) {}
        lockScroll(false);
      }, 3000);
    }, true);
    box.addEventListener('pointermove', function (e) {
      if (!tm) return;
      if (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12) clear();
    }, true);
    box.addEventListener('pointerup', clear, true);
    box.addEventListener('pointercancel', clear, true);
    box.addEventListener('pointerleave', clear, true);
  }

  // ---------------- 钥匙分享（授权管理） ----------------
  var AUTHS = [];

  /** 本机当前这台车在设备列表里的记录 */
  function myDevInfo() {
    var cur = String(api.curTid() || '');
    var devs = (api.getDevices ? api.getDevices() : []) || [];
    for (var i = 0; i < devs.length; i++) {
      var d = devs[i] || {};
      var tid = String(d.tid || d.btid || '');
      if (tid && tid === cur) return d;
    }
    return null;
  }
  /** auth_end 有值 = 这台车是别人授权给我的（副号） */
  function devSubEnd(d) {
    if (!d) return false;
    var ae = (d.auth_end !== undefined ? d.auth_end : (d.authend !== undefined ? d.authend : (d.eddt !== undefined ? d.eddt : d.end)));
    return !(ae === 0 || ae === '0' || ae === '' || ae === undefined || ae === null);
  }
  function toSec(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }

  /** 副号视角：只看到自己的授权与剩余时长，不出现别人的记录、也没有添加/取消 */
  function viewShareSub(d) {
    var sess = api.getSession ? (api.getSession() || {}) : {};
    var plate = d.dev_name || d.devname || d.lname || d.plate || '我的车';
    var acc = sess.name || sess.phone || '';
    var bs = toSec(d.auth_begin !== undefined ? d.auth_begin : (d.bgdt !== undefined ? d.bgdt : d.start));
    var es = toSec(d.auth_end !== undefined ? d.auth_end : (d.authend !== undefined ? d.authend : (d.eddt !== undefined ? d.eddt : d.end)));
    var now = Math.floor(Date.now() / 1000);
    var used = bs && bs < now ? Math.floor((now - bs) / 86400) : (bs ? 0 : null);
    var left = es ? Math.max(0, Math.floor((es - now) / 86400)) : null;
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('我的授权', '') +
      '<div class="card" style="margin-top:12px">' +
        '<div class="row"><span class="k">车牌号</span><span class="v">' + esc(plate) + '</span></div>' +
        '<div class="row"><span class="k">登录账号</span><span class="v">' + esc(acc || '本人') + '</span></div>' +
        '<div class="row"><span class="k">授权开始</span><span class="v">' + (bs ? esc(tsDay(bs)) : '—') + '</span></div>' +
        '<div class="row"><span class="k">授权到期</span><span class="v">' + (es ? esc(tsDay(es)) : '—') + '</span></div>' +
      '</div>' +
      '<div class="card" style="margin-top:12px;display:flex;align-items:center;justify-content:space-around;text-align:center;padding:18px 0">' +
        '<div><div style="font-size:26px;font-weight:700;color:#12203a">' + (used === null ? '—' : used) + '<span style="font-size:13px;font-weight:400;color:#93a1b7"> 天</span></div>' +
          '<div style="font-size:12px;color:#93a1b7;margin-top:4px">已使用时长</div></div>' +
        '<div style="width:1px;height:38px;background:#eef1f5"></div>' +
        '<div><div style="font-size:26px;font-weight:700;color:#2f7cf6">' + (left === null ? '—' : left) + '<span style="font-size:13px;font-weight:400;color:#93a1b7"> 天</span></div>' +
          '<div style="font-size:12px;color:#93a1b7;margin-top:4px">剩余时长</div></div>' +
      '</div>' +
      '<div style="margin:14px 20px 0;font-size:12px;line-height:1.7;color:#9aa6b4">这台车是车主授权给你的，到期后权限自动收回；需要延长找车主再加。</div>' +
      '<div style="height:40px"></div></div>';
  }

  /** 通讯录选人：原生选完回填到当前打开的输入框 */
  var lastUsrInput = null, lastNoteInput = null;
  function pickContactNative() {
    try { if (window.AndroidUi && AndroidUi.pickContact) { AndroidUi.pickContact(); return; } } catch (e) {}
    wx.showToast({ title: '这台手机打不开通讯录', icon: 'none' });
  }
  window.__contactPicked = function (nm, num) {
    try {
      if (!lastUsrInput) return;
      var n0 = String(num || '').replace(/[\s\-()（）]/g, '').replace(/^\+?86/, '');
      lastUsrInput.value = n0;
      var wrap = lastUsrInput.parentNode;
      var tip = wrap && wrap.querySelector('.usr-name');
      if (tip) {
        tip.textContent = nm ? String(nm) : '';
        tip.style.display = nm ? 'block' : 'none';
      }
      // 联系人姓名顺手填进备注，用户可再改
      if (lastNoteInput && nm && !lastNoteInput.value.trim()) lastNoteInput.value = String(nm);
      wx.showToast({ title: nm ? ('已选 ' + nm) : '号码已填入', icon: 'none' });
    } catch (e) {}
  };

  function viewShare(noFetch) {
    var devs0 = (api.getDevices ? api.getDevices() : []) || [];
    if (!noFetch && !devs0.length && api.devList) {
      api.devList().then(function () { viewShare(true); }).catch(function () { viewShare(true); });
      return;
    }
    var mv = myDevInfo();
    if (mv && devSubEnd(mv)) { viewShareSub(mv); return; }
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('钥匙分享', '<span class="nav-pill">临时</span>') +
      '<div class="shr-hero">' +
        '<div class="shr-h-t">临时借车</div>' +
        '<div class="shr-h-s">给朋友、同事开几天，到点自动收回，不影响自己用。家里固定用车的人走「亲情钥匙」。</div>' +
        '<div class="shr-h-stat"><span class="shr-h-n" id="aCount">0</span><span class="shr-h-u">把在用</span></div>' +
      '</div>' +
      '<div class="shr-sec">授权记录</div>' +
      '<div id="alist"><div class="empty">正在读授权…</div></div>' +
      '<button class="big-btn shr-btn" id="aAdd" style="margin-top:18px">临时授权一把钥匙</button></div>';
    document.getElementById('aAdd').addEventListener('click', askShare);
    loadAuths('temp');
  }

  /** 亲情钥匙：家里固定用车的人，长期有效 */
  function viewFam(noFetch) {
    var devs0 = (api.getDevices ? api.getDevices() : []) || [];
    if (!noFetch && !devs0.length && api.devList) {
      api.devList().then(function () { viewFam(true); }).catch(function () { viewFam(true); });
      return;
    }
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('亲情钥匙', '<span class="nav-pill fam">长期</span>') +
      '<div class="shr-hero fam">' +
        '<div class="shr-h-t">家里人用车</div>' +
        '<div class="shr-h-s">他用自己的账号登录就能看到这台车、随时开，不用每次授权。临时借给朋友的走「钥匙分享」。</div>' +
        '<div class="shr-h-stat"><span class="shr-h-n" id="aCount">0</span><span class="shr-h-u">位家人</span></div>' +
      '</div>' +
      '<div class="shr-sec">家人名单</div>' +
      '<div id="alist"><div class="empty">正在读家人…</div></div>' +
      '<button class="big-btn fam-add" id="aAdd" style="margin-top:18px">添加家人</button></div>';
    document.getElementById('aAdd').addEventListener('click', askFam);
    loadAuths('fam');
  }

  function loadAuths(mode) {
    api.getAuthList().then(function (r) {
      AUTHS = (r && r.rows) || [];
      renderAuths(r, mode);
    }).catch(function (e) {
      AUTHS = [];
      renderAuths({ ok: false, msg: (e && e.message) || '' }, mode);
    });
  }

  /** 授权还剩几天（没写到期 = 长期） */
  function famWhoOf(usr) {
    try { return localStorage.getItem('kc_fam_who_' + usr) || ''; } catch (e) { return ''; }
  }

  // ---------- 调手机地图 ----------
  // 原厂走高德 scheme：amapuri://route/plan?sourceApplication=maxuslife&dlat=&dlon=&dname=&dev=0&t=0
  // 不能用 geo: —— geo 的 q 参数高德不解码，中文会显示成 %E6%88%91%E7%9A%84%E8%BD%A6
  function openNavTo(lat, lng, name) {
    var la = Number(lat), ln = Number(lng);
    if (!isFinite(la) || !isFinite(ln) || !la || !ln) { wx.showToast({ title: '还没拿到车辆位置', icon: 'none' }); return; }
    var nm = encodeURIComponent(name || '我的车');
    var app = 'amapuri://route/plan?sourceApplication=whkc&dlat=' + la + '&dlon=' + ln + '&dname=' + nm + '&dev=0&t=0';
    var web = 'https://uri.amap.com/marker?position=' + ln + ',' + la + '&name=' + nm + '&src=whkc&coordinate=gaode&callnative=1';
    try { window.location.href = app; } catch (e) {}
    // 没跳走（没装高德）就退回高德网页版，一样带终点名字
    setTimeout(function () {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      try { window.location.href = web; } catch (e) {}
    }, 1200);
  }

  function authLeftDays(x) {
    var e = toSec(x.auth_end !== undefined ? x.auth_end : (x.end !== undefined ? x.end : 0));
    if (!e) return null;
    return Math.floor((e - Date.now() / 1000) / 86400);
  }
  /** 长期（≥30 天或没到期）算亲情钥匙，30 天以内算临时借车 */
  function isFamAuth(x) {
    var l = authLeftDays(x);
    return l === null || l >= 30;
  }

  function authName(x) {
    return String(x.auth_lname || x.lname || x.name || x.account || x.usr || x.auth_usr || '亲友');
  }
  function authAccount(x) {
    return String(x.auth_usr || x.account || x.usr || x.phone || '');
  }
  function tsDay(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return String(v || '');
    var d = new Date(n > 1e12 ? n : n * 1000);
    if (isNaN(d.getTime())) return String(v || '');
    var p2 = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  function renderAuths(res, mode) {
    var box = document.getElementById('alist');
    var cnt = document.getElementById('aCount');
    if (!box) return;
    var fam = mode === 'fam';
    var rows = (AUTHS || []).filter(function (x) { return isFamAuth(x) === fam; });
    // 临时钥匙按“快到期在前”排，让人一眼看到该收回/该续的
    if (!fam) rows.sort(function (a, b) {
      var la = authLeftDays(a), lb = authLeftDays(b);
      if (la === null) la = 9e9; if (lb === null) lb = 9e9;
      return la - lb;
    });
    if (cnt) cnt.textContent = String(rows.length);
    if (!rows.length) {
      box.innerHTML = '<div class="empty">' +
        (res && res.ok === false ? '读取失败：' + esc(res.msg || '') :
          (fam ? '还没加家里人。加了之后他用自己的账号登录，一直能用车'
               : '没有临时授权。要给朋友临时用车，点下面加一把')) + '</div>';
      return;
    }
    box.innerHTML = rows.map(function (x) {
      var gi = AUTHS.indexOf(x);
      var a = authAccount(x);
      var nm = (fam ? famWhoOf(a) : '') || authName(x);
      var l = authLeftDays(x);
      var ltxt = (l === null || l > 3650 ? '长期有效' : (l <= 0 ? '已过期' : '还剩 ' + l + ' 天'));
      if (fam) {
        return '<div class="fam-card"><div class="fam-av">' + esc(String(nm || '家').slice(0, 1)) + '</div>' +
          '<div class="fam-b"><div class="fam-n">' + esc(nm) +
          (l === null || l > 3650 ? '<span class="fam-tag">长期</span>' : '') + '</div>' +
          '<div class="fam-s">' + esc(a || '') + (a ? ' · ' : '') + esc(ltxt) + '</div></div>' +
          '<button class="fam-x" data-i="' + gi + '">移除</button></div>';
      }
      return '<div class="shr-c' + (l !== null && l <= 0 ? ' dead' : '') + '">' +
        '<div class="shr-av">' + esc(String(nm || '友').slice(0, 1)) + '</div>' +
        '<div class="shr-main"><div class="shr-n">' + esc(nm) + '</div>' +
        '<div class="shr-a">' + esc(a || '未填账号') + '</div>' +
        '<div class="shr-meta"><span class="shr-lv' + (l !== null && l <= 1 ? ' soon' : '') + '">' +
        (l !== null && l <= 0 ? '已过期' : esc(ltxt)) + '</span>' +
        '<span class="shr-b">' + (x.auth_begin || x.begin ? esc(tsDay(x.auth_begin || x.begin)) + ' 起' : '') + '</span></div></div>' +
        '<div class="shr-acts"><button class="shr" data-s="' + gi + '">转发</button>' +
        '<button class="del" data-i="' + gi + '">收回</button></div></div>';
    }).join('');

    box.querySelectorAll('.shr').forEach(function (b) {
      b.addEventListener('click', function () {
        var row = AUTHS[Number(b.getAttribute('data-s'))];
        sharePanel(authAccount(row) || authName(row), tsDay(row.auth_begin || row.begin), tsDay(row.auth_end || row.end));
      });
    });
    box.querySelectorAll('.del, .fam-x').forEach(function (b) {
      b.addEventListener('click', function () {
        var row = AUTHS[Number(b.getAttribute('data-i'))];
        wx.showModal({
          title: fam ? '移除家人' : '收回这把钥匙',
          content: fam ? '移除后他就看不到这台车了，之后要重新添加。' : '收回后对方马上就不能再用这台车，到期也会自动收回。',
          success: function (r) {
            if (!r.confirm) return;
            wx.showLoading({ title: '提交中…', mask: true });
            api.delAuth(row).then(function (x) {
              wx.hideLoading();
              if (x && x.ok === false) throw new Error(errText(x));
              wx.showToast({ title: fam ? '已移除' : '已收回', icon: 'success' });
              loadAuths(mode);
            }).catch(function (e) {
              wx.hideLoading();
              wx.showModal({ title: '没成功', content: (e && e.message) || '网络不通', showCancel: false });
            });
          }
        });
      });
    });
  }

  /** 添加家人：称呼 + 手机号 + 长期/1年 */
  function askFam() {
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">添加家人</div>' +
      '<div class="kc-modal-c">他用自己的手机号登录，就能长期开这台车</div>' +
      '<div class="fam-chips">' +
        ['爸爸', '妈妈', '爱人', '儿子', '女儿', '家人'].map(function (x, i) {
          return '<button class="fam-chip' + (i === 5 ? ' on' : '') + '" data-w="' + x + '">' + x + '</button>';
        }).join('') +
      '</div>' +
      '<div class="usr-wrap" style="margin-top:12px"><input id="famUsr" inputmode="numeric" placeholder="家人手机号 / 账号" ' +
      'style="width:100%;height:46px;border:1px solid #dbe4f2;border-radius:12px;padding:0 88px 0 12px;font-size:16px;outline:none;box-sizing:border-box">' +
      '<button class="usr-pick" id="famPick">通讯录</button></div>' +
      '<div class="usr-name" style="display:none"></div>' +
      '<div class="radius-row w5"><button data-d="0" class="on">长期</button><button data-d="365">1 年</button></div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" id="famNo">取消</button>' +
      '<button class="kc-btn-main" id="famOk">添加</button></div></div>';
    document.body.appendChild(mask);
    var who = '家人', days = 0;
    mask.querySelectorAll('.fam-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        mask.querySelectorAll('.fam-chip').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); who = b.getAttribute('data-w');
      });
    });
    var durBtns = mask.querySelectorAll('button[data-d]');
    for (var i = 0; i < durBtns.length; i++) {
      durBtns[i].addEventListener('click', function (e) {
        for (var j = 0; j < durBtns.length; j++) durBtns[j].classList.remove('on');
        this.classList.add('on'); days = Number(this.getAttribute('data-d'));
      });
    }
    var inp = mask.querySelector('#famUsr');
    lastUsrInput = inp;
    lastNoteInput = null;
    var pk = mask.querySelector('#famPick');
    if (pk) pk.addEventListener('click', function (e) { e.preventDefault(); pickContactNative(); });
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 80);
    mask.querySelector('#famNo').addEventListener('click', function () { mask.remove(); });
    mask.querySelector('#famOk').addEventListener('click', function () {
      var usr = inp.value.trim();
      if (!usr) { wx.showToast({ title: '先填家人手机号', icon: 'none' }); return; }
      // auth_lname 跟钥匙分享一样用账号本身（后台按它认人），称呼只存本地做显示
      var opt = { usr: usr, name: usr };
      try { localStorage.setItem('kc_fam_who_' + usr, who); } catch (e0) {}
      if (days > 0) opt.seconds = days * 86400;
      else opt.end = Math.floor(new Date(2037, 11, 31, 23, 59, 59).getTime() / 1000); // 不能超过 2038-01-19，后台按 32 位整型存时间会溢出成过期
      mask.remove();
      wx.showLoading({ title: '提交中…', mask: true });
      api.addAuth(opt).then(function (x) {
        wx.hideLoading();
        if (x && x.ok === false) throw new Error(errText(x));
        if (window.__authRoleErr) {
          wx.showModal({ title: '权限没下发成功', content: String(window.__authRoleErr), showCancel: false });
        } else wx.showToast({ title: '已添加' + who, icon: 'success' });
        loadAuths('fam');
        sharePanel(usr, tsDay(Math.floor(Date.now() / 1000)), tsDay(opt.end || (Math.floor(Date.now() / 1000) + opt.seconds)));
      }).catch(function (e2) {
        wx.hideLoading();
        wx.showModal({ title: '没成功', content: (e2 && e2.message) || '账号不对或网络不通', showCancel: false });
      });
    });
  }

  function askShare() {
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">临时授权一把钥匙</div>' +
      '<div class="kc-modal-c">填对方登录用的手机号，选个用车时长，到点自动收回</div>' +
      '<div class="usr-wrap" style="margin-top:14px"><input id="shUsr" inputmode="numeric" placeholder="对方手机号 / 账号" ' +
      'style="width:100%;height:46px;border:1px solid #dbe4f2;border-radius:12px;padding:0 88px 0 12px;font-size:16px;outline:none;box-sizing:border-box">' +
      '<button class="usr-pick" id="shPick">通讯录</button></div>' +
      '<div class="usr-name" style="display:none"></div>' +
      '<div style="margin-top:10px"><input id="shNote" placeholder="备注：谁在用，比如 张三 · 同事" ' +
      'style="width:100%;height:44px;border:1px solid #dbe4f2;border-radius:12px;padding:0 12px;font-size:15px;outline:none;box-sizing:border-box"></div>' +
      '<div class="radius-row w4"><button data-d="259200">3 天</button><button data-d="604800">7 天</button></div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" data-x="0">取消</button></div></div>';
    document.body.appendChild(mask);
    var inp = mask.querySelector('#shUsr');
    lastUsrInput = inp;
    lastNoteInput = mask.querySelector('#shNote');
    var pk = mask.querySelector('#shPick');
    if (pk) pk.addEventListener('click', function (e) { e.preventDefault(); pickContactNative(); });
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 80);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { mask.remove(); return; }
      var dv = b.getAttribute('data-d');
      var usr = inp.value.trim();
      if (!usr) { wx.showToast({ title: '先填对方账号', icon: 'none' }); return; }
      // 临时钥匙只给短期：2 小时 / 今晚 24 点 / 3 天 / 7 天，永久请去亲情钥匙
      var note = (lastNoteInput && lastNoteInput.value || '').trim();
      var opt = { usr: usr, name: note || usr };
      if (dv === 'today') {
        var t0 = new Date(); t0.setHours(23, 59, 59, 0);
        opt.end = Math.floor(t0.getTime() / 1000);
      } else {
        opt.seconds = Number(dv);
      }
      mask.remove();
      wx.showLoading({ title: '提交中…', mask: true });
      api.addAuth(opt).then(function (x) {
        wx.hideLoading();
        if (x && x.ok === false) throw new Error(errText(x));
        if (window.__authRoleErr) {
          wx.showModal({ title: '权限没下发成功', content: String(window.__authRoleErr), showCancel: false });
        } else wx.showToast({ title: '已授权', icon: 'success' });
        loadAuths();
        var btxt = tsDay(opt.seconds ? (Math.floor(Date.now() / 1000) + opt.seconds) : opt.end);
        var atxt = tsDay(Math.floor(Date.now() / 1000));
        sharePanel(usr, atxt, btxt);
      }).catch(function (e2) {
        wx.hideLoading();
        wx.showModal({ title: '没成功', content: (e2 && e2.message) || '账号不对或网络不通', showCancel: false });
      });
    });
  }

  /** 授权生成后的“发给对方”：可以复制，也可以直接调系统分享发到微信 */
  function sharePanel(usr, bTxt, eTxt, pwd) {
    var car = '';
    try { car = String(plateOf((api.getStatus().data) || {}) || ''); } catch (e) {}
    if (!car || car === '点这里填车牌') car = '我的车';
    var txt = '【用车授权】\n车辆：' + car + '\n授权给：' + (usr || '') +
      '\n登录账号：' + (usr || '') + (pwd ? '\n登录密码：' + pwd : '') +
      '\n有效期：' + (bTxt || '') + ' 至 ' + (eTxt || '') +
      (pwd ? '\n打开云联数字钥匙 App，用这个手机号和密码登录，就能看到这台车并远程开关锁、开尾箱、启动。'
           : '\n用你的手机号登录控车 App / 小程序，就能看到这台车。');
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">发给对方</div>' +
      '<div class="kc-modal-c" style="text-align:left">把下面这段发给对方本人，密码别发群里</div>' +
      '<div id="shTxt" style="margin-top:12px;background:var(--card2);border-radius:12px;padding:12px;font-size:13px;line-height:1.7;color:var(--sub);white-space:pre-wrap;word-break:break-all">' + esc(txt) + '</div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" id="shCopy">复制</button>' +
      '<button class="kc-btn-main" id="shSend">发送到微信</button></div>' +
      '<div class="kc-modal-b" style="margin-top:10px"><button class="kc-btn-plain" data-x="0">关闭</button></div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { mask.remove(); return; }
      if (b.id === 'shCopy') {
        wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制', icon: 'success' }); } });
        return;
      }
      if (b.id === 'shSend') {
        if (!window.__shareText) {
          wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制，去微信粘贴', icon: 'none' }); } });
          return;
        }
        window.__shareText(txt, '用车授权').catch(function () {
          wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制，去微信粘贴', icon: 'none' }); } });
        });
      }
    });
  }

  // ---------------- 地图 / 围栏 / 轨迹 ----------------
  var MAP = null, MAP_MARK = null, CAR_ICON = null;
  var LAST_CAR_PT = null;

  function afterMap() {
    setTimeout(function () { try { if (MAP) MAP.invalidateSize({ animate: false }); } catch (e) {} }, 260);
  }

  function killMap() {
    try { if (MAP) MAP.remove(); } catch (e) {}
    MAP = null; MAP_MARK = null;
  }

  function carPoint() {
    var d = (api.getStatus().data) || {};
    var lat = num(d.lat), lng = num(d.lng);
    if (lat === null || lng === null || lat === 0 || lng === 0) return null;
    var g = { lat: lat, lng: lng };
    try { var t = api.wgs2gcj(lat, lng); if (t && isFinite(t.lat)) g = t; } catch (e) {}
    return { lat: +g.lat, lng: +g.lng, wlat: lat, wlng: lng, addr: d.addr || '', at: d.lastReport || '' };
  }

  function sizeMapBox(el, ratio) {
    try {
      var h = Math.round((window.innerHeight || 800) * (ratio || 0.45));
      if (h < 240) h = 240;
      if (h > 460) h = 460;
      el.style.height = h + 'px';
      el.style.minHeight = h + 'px';
    } catch (e) {}
  }

  function newMap(el, lat, lng, zoom) {
    if (!window.L) return null;
    // 3D 必须开：双指连续缩放（分数级）只有 3D 变换才平滑，关掉就只能整级跳
    try { L.Browser.any3d = true; } catch (e) {}
    try { el.style.position = 'relative'; } catch (e) {}
    sizeMapBox(el, el.className.indexOf('tall') >= 0 ? 0.46 : 0.40);
    var m = L.map(el, {
      zoomControl: false, attributionControl: false,
      touchZoom: true, doubleClickZoom: false, scrollWheelZoom: false, tap: true,
      zoomSnap: 0.1, zoomDelta: 0.5, wheelPxPerZoomLevel: 90,
      zoomAnimation: true, fadeAnimation: false, markerZoomAnimation: false,
      inertia: false, bounceAtZoomLimits: false
    }).setView([lat, lng], zoom || 16);
    // 高德瓦片：不用申请 key，坐标用 GCJ02（上面已经转过）
    L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
      subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3,
      updateWhenIdle: false, keepBuffer: 4, detectRetina: false
    }).addTo(m);
    // 右下角缩放按钮：不靠双指也能放大缩小
    try {
      var zc = document.createElement('div');
      zc.className = 'mzoombox';
      zc.innerHTML = '<button class="mzin">+</button><button class="mzout">−</button>';
      el.appendChild(zc);
      var b1 = zc.querySelector('.mzin'), b2 = zc.querySelector('.mzout');
      b1.addEventListener('click', function (e) { e.stopPropagation(); try { m.zoomIn(); } catch (x2) {} });
      b2.addEventListener('click', function (e) { e.stopPropagation(); try { m.zoomOut(); } catch (x2) {} });
    } catch (e) {}
    // WebView 里容器尺寸常在初始化那一刻还没算准，Leaflet 会以为地图只有一半高：
    // 结果只有上半有瓦片、下半是底色，一拖整块图跟着走。这里把尺寸重新量几次。
    var fix = function () { try { m.invalidateSize({ animate: false }); } catch (e) {} };
    setTimeout(fix, 80); setTimeout(fix, 200); setTimeout(fix, 450); setTimeout(fix, 900);
    // 容器尺寸一变就重量（vh 在 WebView 里经常算不准，这是唯一靠得住的办法）
    try {
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () { fix(); });
        ro.observe(el);
      }
    } catch (e) {}
    if (!newMap._rz) {
      newMap._rz = true;
      window.addEventListener('resize', function () { try { if (MAP) MAP.invalidateSize({ animate: false }); } catch (e) {} });
    }
    return m;
  }

  function stopIcon(txt, color) {
    if (!window.L) return null;
    return L.divIcon({
      className: 'stop-pin',
      html: '<div class="dot" style="background:' + color + '">' + txt + '</div>',
      iconSize: [28, 28], iconAnchor: [14, 14]
    });
  }

  function carIcon() {
    if (!CAR_ICON && window.L) {
      var car = '<div class="carpin"><div class="bg"></div>' +
        '<svg viewBox="0 0 40 40" width="36" height="36">' +
        '<rect x="8.5" y="21.2" width="23" height="8.2" rx="3.4" fill="#0d5cd1"/>' +
        '<path d="M14.2 21.8l1.8-5.2c.4-1.1 1.4-1.8 2.6-1.8h4.8c1.2 0 2.2.7 2.6 1.8l1.8 5.2z" fill="#0d5cd1"/>' +
        '<rect x="16.9" y="16.4" width="6.2" height="3.4" rx="1.1" fill="#fff" opacity=".92"/>' +
        '<circle cx="14.6" cy="30.2" r="3.3" fill="#485a72"/>' +
        '<circle cx="25.4" cy="30.2" r="3.3" fill="#485a72"/>' +
        '<circle cx="14.6" cy="30.2" r="1.3" fill="#fff" opacity=".6"/>' +
        '<circle cx="25.4" cy="30.2" r="1.3" fill="#fff" opacity=".6"/>' +
        '</svg></div>';
      CAR_ICON = L.divIcon({ className: 'car-pin', html: car, iconSize: [36, 36], iconAnchor: [18, 18] });
    }
    return CAR_ICON;
  }

  function viewMap() {
    var p = carPoint();
    LAST_CAR_PT = p;
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var vv = voltOf(), tt = tempOf();
    var tid = '';
    try { tid = (api.curTid && api.curTid()) || (api.getSession() || {}).tid || d.tid || ''; } catch (e) {}
    var gpsT = d.gpsTime || d.gps_time || d.gpstime || live.gpsTime || d.lastReport || '';
    var addr = p ? (p.addr || ('坐标 ' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5))) : '车机还没上报位置';

    var ctl = '<div class="mapctl">' +
      '<button class="mcb" id="mLyr" title="切换图层">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.4l8.6 4.7-8.6 4.7L3.4 8.1z"/><path d="M3.4 12.3l8.6 4.7 8.6-4.7"/><path d="M3.4 16.5l8.6 4.7 8.6-4.7"/></svg>' + '</button>' +
      '<button class="mcb" id="mMe" title="我的位置">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.2v3M12 18.8v3M2.2 12h3M18.8 12h3"/></svg>' + '</button>' +
      '<button class="mcb on" id="mCar" title="车辆位置">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 14.6l1.7-4.6c.2-.6.8-1 1.4-1h7.8c.6 0 1.2.4 1.4 1L19 14.6"/><rect x="4.2" y="13.6" width="15.6" height="4.4" rx="2"/><circle cx="8.2" cy="18.6" r="1.3"/><circle cx="15.8" cy="18.6" r="1.3"/></svg>' + '</button>' +
      '</div>';

    root.innerHTML = '<div class="page mapfull"><div class="safe-top"></div>' +
      topbar('车辆位置', '<span style="font-size:12px;color:#93a1b7">' + (p ? '已定位' : '未定位') + '</span>') +
      '<div class="mapbox full" id="mapbox"></div>' + ctl +
      '<div class="mapbottom"><div class="poscard">' +
        '<div class="pc-h"><b>' + esc(plateOf(d) || '我的车') + '</b>' +
          '<i class="locst' + (carMoving() ? ' mv' : '') + '">' + (carMoving() ? '行驶中' : '静止') + '</i>' +
          '<span class="pc-tid">' + esc(tid) + '</span></div>' +
        '<div class="pc-r"><span>更新时间</span><em>' + esc(dash(d.lastReport)) + '</em></div>' +
        '<div class="pc-r"><span>定位时间</span><em>' + esc(dash(gpsT)) + '</em></div>' +
        '<div class="pc-r2"><div><span>电压</span><em>' + (vv === null ? '—' : vv.toFixed(1) + 'V') + '</em></div>' +
          '<div><span>温度</span><em>' + (tt === null ? '—' : tt + '°') + '</em></div></div>' +
        '<div class="pc-addr" id="pcAddr">地址 ' + esc(addr) + '</div>' +
      '</div>' +
      '<div class="map5">' +
        '<button id="mTrace"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#16a34a" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.6"/><path d="M12 2.2v2.6M12 19.2v2.6M2.2 12h2.6M19.2 12h2.6"/></svg>' + '</span>实时追踪</button>' +
        '<button id="mFence"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0d5cd1" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="9" stroke-dasharray="3.2 2.6"/><circle cx="12" cy="12" r="1.4" fill="#0d5cd1" stroke="none"/></svg>' + '</span>电子围栏</button>' +
        '<button id="mNavi"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2563eb" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.2l7.4 18-7.4-4.2-7.4 4.2z"/></svg>' + '</span>导航到车</button>' +
        '<button id="mSet"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"><path d="M5 14.6l1.7-4.6c.2-.6.8-1 1.4-1h7.8c.6 0 1.2.4 1.4 1L19 14.6"/><rect x="4.2" y="13.6" width="15.6" height="4.4" rx="2"/><circle cx="8.2" cy="18.6" r="1.3"/><circle cx="15.8" cy="18.6" r="1.3"/></svg>' + '</span>车辆设置</button>' +
      '</div></div></div>';

    killMap();
    if (!p) return;
    var box = document.getElementById('mapbox');
    MAP = newMap(box, p.lat, p.lng, 17); afterMap();
    if (!MAP) { box.innerHTML = '<div class="empty">地图组件没加载出来</div>'; return; }
    MAP_MARK = L.marker([p.lat, p.lng], { icon: carIcon() }).addTo(MAP);

    var STD_URL = 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
    var SAT_URL = 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}';
    var LAB_URL = 'https://webst0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';  // webst 的 style=8 是透明注记层
    var tileNow = null, tileKind = 'std';
    var meMark = null;

    function setBtn(id, on) {
      var b = document.getElementById(id);
      if (!b) return;
      if (on) b.classList.add('on'); else b.classList.remove('on');
    }

    // 图层：标准 ⇄ 卫星
    function applyTile(kind) {
      tileKind = kind;
      try {
        MAP.eachLayer(function (l) { if (l && l._url) MAP.removeLayer(l); });
      } catch (e) {}
      if (kind === 'sat') {
        // 影像层
        tileNow = L.tileLayer(SAT_URL, {
          subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3
        }).addTo(MAP);
        // 注记层：webst 的 style=8 本身就是透明底 + 白字 + 彩色图标，直接叠上去即可
        var lab = L.tileLayer(LAB_URL, {
          subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3, opacity: 1
        });
        lab.addTo(MAP);
        try {
          var c = lab.getContainer();
          if (c) c.style.zIndex = 20;
        } catch (e) {}
      } else {
        tileNow = L.tileLayer(STD_URL, {
          subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3
        }).addTo(MAP);
      }
      setBtn('mLyr', kind === 'sat');
      wx.showToast({ title: kind === 'sat' ? '卫星图（带地名）' : '标准图', icon: 'none' });
    }

    // 手机定位：蓝点，定位到自己
    function locateMe() {
      if (!navigator.geolocation) { wx.showToast({ title: '手机不支持网页定位', icon: 'none' }); return; }
      wx.showLoading({ title: '定位中…', mask: false });
      navigator.geolocation.getCurrentPosition(function (pos) {
        wx.hideLoading();
        var la = pos.coords.latitude, ln = pos.coords.longitude;
        var g = { lat: la, lng: ln };
        try { var t = api.wgs2gcj(la, ln); if (t && isFinite(t.lat)) g = t; } catch (e) {}
        if (meMark) { try { MAP.removeLayer(meMark); } catch (e) {} }
        meMark = L.marker([g.lat, g.lng], {
          icon: L.divIcon({ className: 'me-dot', html: '', iconSize: [16, 16], iconAnchor: [8, 8] })
        }).addTo(MAP);
        MAP.setView([g.lat, g.lng], 16);
        setBtn('mMe', true); setBtn('mCar', false);
        wx.showToast({ title: '已定位到我的位置', icon: 'none' });
      }, function (err) {
        wx.hideLoading();
        wx.showToast({ title: '定位失败：' + ((err && err.message) || '检查定位权限'), icon: 'none' });
      }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 });
    }

    document.getElementById('mLyr').addEventListener('click', function () { applyTile(tileKind === 'std' ? 'sat' : 'std'); });
    document.getElementById('mMe').addEventListener('click', function () {
      if (meMark) { MAP.setView(meMark.getLatLng(), 16); setBtn('mMe', true); setBtn('mCar', false); } else locateMe();
    });
    document.getElementById('mCar').addEventListener('click', function () {
      var q = LAST_CAR_PT || p;
      MAP.setView([q.lat, q.lng], 16);
      setBtn('mCar', true); setBtn('mMe', false);
    });

    function setAddr(nm) {
      var el = document.getElementById('pcAddr');
      if (!el) return;
      el.textContent = '地址 ' + (nm || addr);
    }
    if (!p.addr) revGeo(p.lat, p.lng, function (nm) { setAddr(nm); });

    document.getElementById('mTrace').addEventListener('click', function () {
      wx.showLoading({ title: '定位中…', mask: true });
      api.fetchStatus().then(function () {
        wx.hideLoading();
        var q = carPoint();
        if (!q) { wx.showToast({ title: '还没定位', icon: 'none' }); return; }
        LAST_CAR_PT = q;
        try { if (MAP_MARK) MAP_MARK.setLatLng([q.lat, q.lng]); MAP.setView([q.lat, q.lng], 16); } catch (e) {}
        var dd2 = (api.getStatus().data) || {};
        var rows = root.querySelectorAll('.pc-r em');
        if (rows && rows[0]) rows[0].textContent = dash(dd2.lastReport);
        var gt = dd2.gpsTime || dd2.gps_time || dd2.gpstime || (api.liveCar() || {}).gpsTime || dd2.lastReport || '';
        if (rows && rows[1]) rows[1].textContent = dash(gt);
        setAddr(q.addr || ('坐标 ' + q.lat.toFixed(5) + ', ' + q.lng.toFixed(5)));
        wx.showToast({ title: '已刷新', icon: 'success' });
      }).catch(function (e2) {
        wx.hideLoading();
        wx.showToast({ title: (e2 && e2.message) || '刷新失败', icon: 'none' });
      });
    });
    document.getElementById('mFence').addEventListener('click', function () { go('fence'); });
    document.getElementById('mNavi').addEventListener('click', function () {
      var q = LAST_CAR_PT || p;
      openNavTo(q.lat, q.lng, '我的车');
    });
    document.getElementById('mSet').addEventListener('click', function () { go('vset'); });
  }

  // ---------- 电子围栏 ----------
  var FENCES = [];
  function fenceRadiusOf(f) {
    var r = f.radius;
    if (r === null || r === undefined || isNaN(Number(r)) || Number(r) <= 0) {
      var p = String(f.gis_path || f.path || '').split(/[,;|]/);
      r = Number(p[2]);
    }
    return isFinite(Number(r)) && Number(r) > 0 ? Number(r) : 0;
  }
  function fenceCenter(f) {
    var lat = Number(f.lat), lng = Number(f.lng);
    if (!isFinite(lat) || !isFinite(lng) || lat === 0 || lng === 0) {
      var p = String(f.gis_path || f.path || '').split(/[,;|]/);
      lat = Number(p[0]); lng = Number(p[1]);
    }
    if (!isFinite(lat) || !isFinite(lng)) return null;
    var g = { lat: lat, lng: lng };
    try { var t = api.wgs2gcj(lat, lng); if (t && isFinite(t.lat)) g = t; } catch (e) {}
    return { lat: +g.lat, lng: +g.lng, wlat: lat, wlng: lng };
  }

  function viewFence() {
    var p = carPoint();
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('电子围栏', '<span style="font-size:12px;color:#93a1b7" id="fCount">读取中…</span>') +
      '<div class="mapbox" id="fmap"></div>' +
      '<div id="flist"><div class="empty">正在读围栏…</div></div>' +
      '<button class="big-btn" id="fAdd" style="margin-top:14px">以车辆当前位置建围栏</button></div>';

    killMap();
    var c = p || { lat: 26.58, lng: 107.98 };
    var box = document.getElementById('fmap');
    MAP = newMap(box, c.lat, c.lng, p ? 15 : 12); afterMap();
    if (MAP && p) MAP_MARK = L.marker([p.lat, p.lng], { icon: carIcon() }).addTo(MAP);

    document.getElementById('fAdd').addEventListener('click', function () { askFenceRadius(); });
    loadFences();
  }

  function loadFences() {
    api.fenceList().then(function (r) {
      FENCES = (r && r.rows) || [];
      renderFences(r);
    }).catch(function (e) {
      FENCES = [];
      renderFences({ ok: false, msg: (e && e.message) || '' });
    });
  }

  var FENCE_LAYERS = [];
  function renderFences(res) {
    var list = document.getElementById('flist');
    var cnt = document.getElementById('fCount');
    if (!list) return;
    if (cnt) cnt.textContent = FENCES.length + ' 个';

    // 画圈
    if (MAP) {
      FENCE_LAYERS.forEach(function (x) { try { MAP.removeLayer(x); } catch (e) {} });
      FENCE_LAYERS = [];
      var pts = [];
      FENCES.forEach(function (f) {
        var c = fenceCenter(f), r = fenceRadiusOf(f);
        if (!c) return;
        pts.push([c.lat, c.lng]);
        if (r > 0) {
          var circ = L.circle([c.lat, c.lng], { radius: r, color: '#22c55e', weight: 2, fillColor: '#22c55e', fillOpacity: 0.12 }).addTo(MAP);
          FENCE_LAYERS.push(circ);
        }
        var mk = L.marker([c.lat, c.lng], { icon: carIcon() }).addTo(MAP);
        FENCE_LAYERS.push(mk);
      });
      if (pts.length && !LAST_CAR_PT) {
        try { MAP.fitBounds(pts, { padding: [40, 40] }); } catch (e) {}
      }
    }

    if (!FENCES.length) {
      list.innerHTML = '<div class="empty">' + (res && res.ok === false ? '读取失败：' + esc(res.msg || '') : '还没有围栏，点下面按钮建一个') + '</div>';
      return;
    }
    list.innerHTML = FENCES.map(function (f, i) {
      var c = fenceCenter(f), r = fenceRadiusOf(f);
      return '<div class="fence-card"><div><div class="n">' + esc(f.gis_name || f.name || ('围栏 ' + (i + 1))) + '</div>' +
        '<div class="m">半径 ' + (r ? (r >= 1000 ? (r / 1000) + ' 公里' : r + ' 米') : '—') +
        (c ? ' · ' + c.wlat.toFixed(4) + ', ' + c.wlng.toFixed(4) : '') + '</div></div>' +
        '<button class="del" data-i="' + i + '">删除</button></div>';
    }).join('');
    list.querySelectorAll('.del').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = Number(b.getAttribute('data-i'));
        var f = FENCES[i];
        wx.showModal({
          title: '删除围栏',
          content: '删了就不会再报进出提醒，确定？',
          success: function (r) {
            if (!r.confirm) return;
            wx.showLoading({ title: '删除中…', mask: true });
            api.fenceDel(f).then(function (x) {
              wx.hideLoading();
              if (x && x.ok === false) throw new Error(errText(x));
              wx.showToast({ title: '已删除', icon: 'success' });
              loadFences();
            }).catch(function (e) {
              wx.hideLoading();
              wx.showModal({ title: '删不掉', content: (e && e.message) || '网络不通', showCancel: false });
            });
          }
        });
      });
    });
  }

  function askFenceRadius() {
    var p = carPoint();
    if (!p) { wx.showModal({ title: '没有车辆位置', content: '车机还没上报坐标，开一段路再建。', showCancel: false }); return; }
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">建电子围栏</div>' +
      '<div class="kc-modal-c">以车辆当前位置为圆心，选个半径。<br>车开出这个圈、或开回来，都会提醒你。</div>' +
      '<div class="radius-row"><button data-r="500">500 米</button><button data-r="1000">1 公里</button><button data-r="2000">2 公里</button></div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" data-x="0">取消</button></div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { mask.remove(); return; }
      var r = Number(b.getAttribute('data-r'));
      mask.remove();
      wx.showLoading({ title: '建围栏中…', mask: true });
      api.fenceAddCircle({
        lat: p.wlat, lng: p.wlng, radius: r,
        name: '围栏 ' + (FENCES.length + 1), enter: true, leave: true
      }).then(function (x) {
        wx.hideLoading();
        if (x && x.ok === false) throw new Error(errText(x));
        wx.showToast({ title: '建好了', icon: 'success' });
        loadFences();
      }).catch(function (e) {
        wx.hideLoading();
        wx.showModal({ title: '建不了', content: (e && e.message) || '网络不通', showCancel: false });
      });
    });
  }

  // ---------- 行驶轨迹 ----------
  var TRACK_DAY = 0;
  /** 单段行程详情：哪里到哪里、用时、均速、最高速 */
  var SEG_K = 0;
  var TK = { pts: [], ll: [], dist: 0, mins: 0, t0: 0, t1: 0, segs: [], series: [] };
  function viewSeg() {
    var seg = (TK.segs || [])[SEG_K];
    if (!seg || !seg.pts || !seg.pts.length) { wx.showToast({ title: '这段没数据', icon: 'none' }); return; }
    var pts = seg.pts;
    var labels = ['今天', '昨天', '前天'];
    var km = seg.dist / 1000;
    var mm = Math.round(seg.moveT / 60);
    var durTxt = mm >= 60 ? (Math.floor(mm / 60) + '时' + (mm % 60) + '分') : (mm > 0 ? (mm + '分') : '不足1分');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('第 ' + (SEG_K + 1) + ' 段', '<span class="nav-pill">' + labels[TRACK_DAY] + '</span>') +
      '<div class="seg-hero">' +
        '<div class="seg-hv">' + km.toFixed(1) + '<span>km</span></div>' +
        '<div class="seg-hs">' + fmtHM(seg.t0) + ' 出发 · ' + fmtHM(seg.t1) + ' 到达 · 用了 ' + durTxt + '</div>' +
      '</div>' +
      '<div id="smap" class="seg-map"></div>' +
      '<div class="seg-grid">' +
        '<div class="seg-gi"><div class="v">' + durTxt + '</div><div class="k">行驶时长</div></div>' +
        '<div class="seg-gi"><div class="v">' + (seg.avg ? seg.avg.toFixed(1) : '0') + '<em>km/h</em></div><div class="k">平均速度</div></div>' +
        '<div class="seg-gi"><div class="v">' + (seg.maxSpeed ? seg.maxSpeed.toFixed(0) : '0') + '<em>km/h</em></div><div class="k">最高速度</div></div>' +
        '<div class="seg-gi"><div class="v">' + pts.length + '<em>个</em></div><div class="k">定位点</div></div>' +
      '</div>' +
      '<div class="seg-route">' +
        '<div class="sr-row"><span class="sr-dot g">起</span><div class="sr-b"><div class="sr-t" id="sFrom">解析中…</div>' +
        '<div class="sr-s">' + fmtHM(seg.t0) + '</div></div></div>' +
        '<div class="sr-line"></div>' +
        '<div class="sr-row"><span class="sr-dot r">终</span><div class="sr-b"><div class="sr-t" id="sTo">解析中…</div>' +
        '<div class="sr-s">' + fmtHM(seg.t1) + '</div></div></div>' +
      '</div>' +
      '<div class="seg-tip">这就是这一段的起终点和车速，回上一页可以看完整路线</div>' +
      '</div>';

    // 小地图：只画这一段
    try {
      killMap();
      var gl = [];
      pts.forEach(function (q) {
        try { var t = api.wgs2gcj(q.lat, q.lng); gl.push([t && isFinite(t.lat) ? t.lat : q.lat, t && isFinite(t.lng) ? t.lng : q.lng]); }
        catch (e) { gl.push([q.lat, q.lng]); }
      });
      var mid = gl[Math.floor(gl.length / 2)] || [26.58, 107.98];
      MAP = newMap(document.getElementById('smap'), mid[0], mid[1], 15);
      if (MAP && gl.length) {
        L.polyline(gl, { color: '#0d5cd1', weight: 5, opacity: .92 }).addTo(MAP);
        L.marker(gl[0], { icon: stopIcon('起', '#12a05a') }).addTo(MAP);
        L.marker(gl[gl.length - 1], { icon: stopIcon('终', '#e2502b') }).addTo(MAP);
        try { MAP.fitBounds(gl, { padding: [34, 34], maxZoom: 17, animate: false }); } catch (e2) {}
      }
    } catch (e3) { MAP = null; }

    // 地址反查
    var pa = pts[0], pb = pts[pts.length - 1];
    revGeo(pa.lat, pa.lng, function (nm) {
      var e = document.getElementById('sFrom');
      if (e) e.textContent = nm || (pa.lat.toFixed(4) + ', ' + pa.lng.toFixed(4));
    });
    revGeo(pb.lat, pb.lng, function (nm) {
      var e = document.getElementById('sTo');
      if (e) e.textContent = nm || (pb.lat.toFixed(4) + ', ' + pb.lng.toFixed(4));
    });
    setTimeout(function () {
      var ea = document.getElementById('sFrom'), eb = document.getElementById('sTo');
      if (ea && ea.textContent === '解析中…') ea.textContent = pa.lat.toFixed(4) + ', ' + pa.lng.toFixed(4);
      if (eb && eb.textContent === '解析中…') eb.textContent = pb.lat.toFixed(4) + ', ' + pb.lng.toFixed(4);
    }, 3200);
  }

  /** 行驶轨迹（照设计稿：地图+均速浮层、三格数据、行程分段、速度曲线、回放/分享） */
  function viewTrack(day) {
    if (day !== undefined) TRACK_DAY = day;
    var labels = ['今天', '昨天', '前天'];
    var oilL = 8;
    try { oilL = Number(wx.getStorageSync('kc_oil_l100') || 8) || 8; } catch (e0) {}
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('行驶轨迹', '<span class="tk-cnt" id="tkInfo">—</span>') +
      '<div class="tk-tabs">' +
        labels.map(function (x, i) {
          return '<button class="tk-tab' + (i === TRACK_DAY ? ' on' : '') + '" data-d="' + i + '">' + x + '</button>';
        }).join('') +
      '</div>' +
      '<div class="tk-map">' +
        '<div id="tmap" class="tk-tmap"></div>' +
        '<div class="tk-avg" id="tkAvgBox" style="display:none">' +
          '<i class="tk-avg-ic"></i>' +
          '<div><div class="tk-avg-k">平均速度</div><div class="tk-avg-v" id="tkAvg">—</div></div>' +
        '</div>' +
      '</div>' +
      '<div class="tk-kpi">' +
        '<div class="tk-kpi-i"><div class="v" id="tkDist">—</div><div class="k">总里程</div></div>' +
        '<div class="tk-kpi-i"><div class="v" id="tkDur">—</div><div class="k">行驶时长</div></div>' +
        '<div class="tk-kpi-i" id="tkOilTap"><div class="v" id="tkOil">—</div><div class="k">油耗估算</div></div>' +
      '</div>' +
      '<div class="tk-card"><div class="tk-card-t">行程分段<span class="tk-card-s" id="tkSegN"></span></div><div class="tk-seg" id="tkSeg"><div class="tk-empty">正在算…</div></div></div>' +
      '<div class="tk-card"><div class="tk-card-t">速度曲线</div><div class="tk-chart" id="tkChart"><div class="tk-empty">正在算…</div></div></div>' +
      '<div class="tk-btns">' +
        '<button class="tk-b tk-replay" id="tkReplay"><i></i>轨迹回放</button>' +
        '<button class="tk-b tk-main" id="tkShare"><i></i>分享行程</button>' +
      '</div>' +
      '</div>';

    root.querySelectorAll('.tk-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { viewTrack(Number(btn.getAttribute('data-d'))); });
    });

    try { killMap(); } catch (eK) {}
    var p0 = carPoint() || { lat: 26.58, lng: 107.98 };
    try { MAP = newMap(document.getElementById('tmap'), p0.lat, p0.lng, 14); afterMap(); } catch (eM) { MAP = null; }

    var now = new Date();
    var base = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - TRACK_DAY * 86400000;
    var bg = Math.floor(base / 1000), ed = Math.floor((base + 86400000) / 1000);

    TK = { pts: [], ll: [], dist: 0, mins: 0, t0: 0, t1: 0, segs: [], series: [] };

    api.trackQuery(bg, ed).then(function (r) {
      var info = document.getElementById('tkInfo');
      if (!r || !r.ok) {
        if (info) info.textContent = '0 个点';
        document.getElementById('tkSeg').innerHTML = '<div class="tk-empty">查不到，服务器没回数据</div>';
        document.getElementById('tkChart').innerHTML = '<div class="tk-empty">查不到数据</div>';
        return;
      }
      var pts = (r.points || []).slice();
      if (info) info.textContent = pts.length + ' 个点';
      if (!pts.length) {
        document.getElementById('tkSeg').innerHTML = '<div class="tk-empty">' + labels[TRACK_DAY] + '没有轨迹，换个日期看看</div>';
        document.getElementById('tkChart').innerHTML = '<div class="tk-empty">这天车没动</div>';
        return;
      }
      // 坐标转换 + 里程 + 分速
      var ll = [], dist = 0, prev = null;
      pts.forEach(function (q) {
        var g = { lat: +q.lat, lng: +q.lng };
        try { var t = api.wgs2gcj(q.lat, q.lng); if (t && isFinite(t.lat)) g = t; } catch (e) {}
        ll.push([g.lat, g.lng]);
        if (prev) {
          var d = api.haversine({ lat: prev.q.lat, lng: prev.q.lng }, { lat: q.lat, lng: q.lng });
          dist += d;
          var dt = (Number(q.t) || 0) - (Number(prev.q.t) || 0);
          if (dt > 2 && dt < 900) {
            var sp = (d / dt) * 3.6;
            if (isFinite(sp) && sp > 0 && sp < 160) TK.series.push({ t: Number(q.t) || 0, v: sp });
          }
        }
        prev = { q: q };
      });
      TK.pts = pts; TK.ll = ll; TK.dist = dist;
      TK.t0 = Number(pts[0].t) || 0;
      TK.t1 = Number(pts[pts.length - 1].t) || 0;
      TK.mins = Math.max(0, Math.round((TK.t1 - TK.t0) / 60));

      if (MAP) {
        L.polyline(ll, { color: '#0d5cd1', weight: 5, opacity: .92 }).addTo(MAP);
        L.marker(ll[0], { icon: stopIcon('起', '#12a05a') }).addTo(MAP);
        L.marker(ll[ll.length - 1], { icon: stopIcon('终', '#e2502b') }).addTo(MAP);
        try { MAP.fitBounds(ll, { padding: [46, 46], maxZoom: 17, animate: false }); } catch (e2) {}
      }

      // 分段：车停住（连续点几乎不动、停够 4 分钟）就断开；用时只算真正在动的时间
      var segs = [], cur = { i0: 0, dist: 0, moveT: 0, t0: Number(pts[0].t) || 0, t1: Number(pts[0].t) || 0 };
      var stillFrom = 0, allMoveT = 0;
      for (var i = 1; i < pts.length; i++) {
        var d2 = api.haversine({ lat: pts[i - 1].lat, lng: pts[i - 1].lng }, { lat: pts[i].lat, lng: pts[i].lng });
        var gap = Math.max(0, (Number(pts[i].t) || 0) - (Number(pts[i - 1].t) || 0));
        var ti = Number(pts[i].t) || 0;
        cur.dist += d2;
        cur.t1 = ti;
        if (d2 >= Math.max(25, gap * 1.2)) {
          cur.moveT += gap;
          allMoveT += gap;
          stillFrom = 0;
        } else {
          if (!stillFrom) stillFrom = Number(pts[i - 1].t) || ti;
          if (ti - stillFrom >= 240) {
            cur.i1 = i - 1;
            segs.push(cur);
            cur = { i0: i, dist: 0, moveT: 0, t0: ti, t1: ti };
            stillFrom = 0;
          }
        }
      }
      cur.i1 = pts.length - 1;
      segs.push(cur);
      TK.segs = segs.filter(function (x) { return x.dist > 80; });
      TK.segs.forEach(function (x) {
        x.pts = pts.slice(x.i0, x.i1 + 1);
        var mx = 0;
        x.pts.forEach(function (pp) { var sp = Number(pp.speed) || 0; if (sp > mx) mx = sp; });
        x.maxSpeed = mx;
        x.avg = x.moveT > 0 ? (x.dist / 1000) / (x.moveT / 3600) : 0;
        x.begin = Number(x.pts[0].t) || 0;
        x.endT = Number(x.pts[x.pts.length - 1].t) || 0;
      });
      var moveMin = Math.round(allMoveT / 60);
      if (moveMin < 1) moveMin = TK.mins;   // 点太稀、算不出移动时长时退回首尾差

      // 三格
      var dEl = document.getElementById('tkDist');
      var duEl = document.getElementById('tkDur');
      if (dEl) dEl.textContent = (dist / 1000).toFixed(1) + ' km';
      if (duEl) duEl.textContent = moveMin >= 60 ? (Math.floor(moveMin / 60) + '时' + (moveMin % 60) + '分') : (moveMin + '分');
      var oil = dist / 1000 * oilL / 100;
      var oEl = document.getElementById('tkOil');
      if (oEl) oEl.textContent = oil.toFixed(1) + ' L';

      // 平均速度只按"在动的时间"算，停车不算进去
      var avg = moveMin > 0 ? (dist / 1000) / (moveMin / 60) : 0;
      var box = document.getElementById('tkAvgBox');
      var ae = document.getElementById('tkAvg');
      if (ae) ae.textContent = (avg ? avg.toFixed(1) : '0') + ' km/h';
      if (box) box.style.display = 'flex';

      var segHtml = TK.segs.length ? TK.segs.map(function (x, k) {
        var km = (x.dist / 1000);
        var mm = Math.round(x.moveT / 60);
        var dur = mm >= 60 ? (Math.floor(mm / 60) + '时' + (mm % 60) + '分') : (mm > 0 ? (mm + '分') : '不足1分');
        return '<div class="seg-c" data-k="' + k + '">' +
          '<div class="seg-tl"><div class="seg-hh">' + fmtHM(x.t0) + '</div>' +
          '<div class="seg-vline"><i></i><b></b></div>' +
          '<div class="seg-hh2">' + fmtHM(x.t1) + '</div></div>' +
          '<div class="seg-main">' +
          '<div class="seg-p from"><span class="seg-dot g"></span><span class="seg-addr" id="sa' + k + '">起点解析中…</span></div>' +
          '<div class="seg-p to"><span class="seg-dot r"></span><span class="seg-addr" id="sb' + k + '">终点解析中…</span></div>' +
          '<div class="seg-kpi3"><b>' + km.toFixed(1) + ' km</b><span>' + dur + '</span>' +
          '<span>均速 ' + (x.avg ? x.avg.toFixed(1) : '0') + ' km/h</span></div>' +
          '</div><span class="tk-chev">›</span></div>';
      }).join('') : '<div class="tk-empty">这段基本没挪动，没分出独立行程</div>';
      var segEl = document.getElementById('tkSeg');
      if (segEl) segEl.innerHTML = segHtml;
      if (segEl) {
        // 每段起点 / 终点地址（高德逆地理，带缓存；失败就留坐标）
        TK.segs.forEach(function (x, k) {
          var pa = x.pts[0], pb = x.pts[x.pts.length - 1];
          revGeo(pa.lat, pa.lng, function (nm) {
            var e = document.getElementById('sa' + k);
            if (e) e.textContent = nm || (pa.lat.toFixed(4) + ', ' + pa.lng.toFixed(4));
          });
          revGeo(pb.lat, pb.lng, function (nm) {
            var e = document.getElementById('sb' + k);
            if (e) e.textContent = nm || (pb.lat.toFixed(4) + ', ' + pb.lng.toFixed(4));
          });
        });
        // 网络查不到地址时，3 秒后回退成坐标，别一直挂“解析中”
        setTimeout(function () {
          TK.segs.forEach(function (x, k) {
            var pa = x.pts[0], pb = x.pts[x.pts.length - 1];
            var ea = document.getElementById('sa' + k), eb = document.getElementById('sb' + k);
            if (ea && ea.textContent === '起点解析中…') ea.textContent = pa.lat.toFixed(4) + ', ' + pa.lng.toFixed(4);
            if (eb && eb.textContent === '终点解析中…') eb.textContent = pb.lat.toFixed(4) + ', ' + pb.lng.toFixed(4);
          });
        }, 3200);
        segEl.querySelectorAll('.seg-c').forEach(function (b) {
          b.addEventListener('click', function () {
            SEG_K = Number(b.getAttribute('data-k'));
            go('seg');
          });
        });
      }
      var sn = document.getElementById('tkSegN');
      if (sn) sn.textContent = TK.segs.length ? ('共 ' + TK.segs.length + ' 段') : '';

      // 速度曲线
      var ch = document.getElementById('tkChart');
      if (ch) ch.innerHTML = tkSpeedChart(TK.series, TK.t0, TK.t1);

      // 轨迹回放
      var rb = document.getElementById('tkReplay');
      if (rb) rb.addEventListener('click', function () { tkReplay(ll); });
      // 分享行程（复制摘要）
      var sb = document.getElementById('tkShare');
      if (sb) sb.addEventListener('click', function () {
        var txt = labels[TRACK_DAY] + '行程：总里程 ' + (dist / 1000).toFixed(1) + ' km，实际开了 ' +
          (moveMin >= 60 ? (Math.floor(moveMin / 60) + '时' + (moveMin % 60) + '分') : (moveMin + '分')) +
          '，平均 ' + (avg ? avg.toFixed(1) : '0') + ' km/h，' + pts.length + ' 个定位点';
        try { wx.setClipboardData({ data: txt }); } catch (e3) {}
        wx.showToast({ title: '行程摘要已复制', icon: 'success' });
      });
    }).catch(function (e) {
      var segEl = document.getElementById('tkSeg');
      if (segEl) segEl.innerHTML = '<div class="tk-empty">查询失败：' + esc((e && e.message) || '') + '</div>';
    });

    // 油耗估算：点一下改百公里油耗
    var ot = document.getElementById('tkOilTap');
    if (ot) ot.addEventListener('click', function () {
      askInput('百公里油耗（用来估算当天用油）', String(oilL), function (v) {
        var n = Number(v);
        if (!n || n <= 0 || n > 60) { wx.showToast({ title: '填 1~60 之间', icon: 'none' }); return; }
        try { wx.setStorageSync('kc_oil_l100', n); } catch (e4) {}
        viewTrack(TRACK_DAY);
      });
    });
  }

  function fmtHM(sec) {
    if (!sec) return '—';
    var d = new Date(Number(sec) * 1000);
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  /** 速度曲线（纯 SVG，不依赖图表库） */
  function tkSpeedChart(series, t0, t1) {
    if (!series || !series.length) return '<div class="tk-empty">这台车这次没上报分段时间，画不出速度曲线</div>';
    // 滑动平均压掉 GPS 抖动，曲线才像真的
    var sm = series.map(function (x, i) {
      var a = 0, n = 0;
      for (var k = Math.max(0, i - 2); k <= Math.min(series.length - 1, i + 2); k++) { a += series[k].v; n++; }
      return { t: x.t, v: a / n };
    });
    series = sm;
    var W = 600, H = 150, PAD = 8;
    var vmax = 0;
    series.forEach(function (x) { if (x.v > vmax) vmax = x.v; });
    vmax = Math.max(60, Math.ceil(vmax / 30) * 30);
    var span = Math.max(1, t1 - t0);
    var pts = series.map(function (x, i) {
      var px = PAD + ((x.t - t0) / span) * (W - PAD * 2);
      var py = H - PAD - (x.v / vmax) * (H - PAD * 2);
      return (i ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
    }).join('');
    var area = 'M' + PAD + ' ' + (H - PAD) + pts.replace(/^M/, 'L') + 'L' + (W - PAD) + ' ' + (H - PAD) + 'Z';
    var grid = '';
    for (var g = 1; g <= 3; g++) {
      var gy = H - PAD - (g / 4) * (H - PAD * 2);
      grid += '<line x1="' + PAD + '" y1="' + gy + '" x2="' + (W - PAD) + '" y2="' + gy + '" stroke="#eef2f7" stroke-width="1"/>';
    }
    var labels = '';
    var marks = [0, .25, .5, .75, 1];
    marks.forEach(function (m) {
      var tx = PAD + m * (W - PAD * 2);
      labels += '<text x="' + tx.toFixed(0) + '" y="' + (H - 1) + '" font-size="10" fill="#93a1b7" text-anchor="' + (m === 0 ? 'start' : (m === 1 ? 'end' : 'middle')) + '">' +
        fmtHM(t0 + span * m) + '</text>';
    });
    return '<svg class="tk-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<linearGradient id="tkgrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#2f7ff5" stop-opacity=".28"/><stop offset="1" stop-color="#2f7ff5" stop-opacity="0"/>' +
      '</linearGradient>' + grid +
      '<path d="' + area + '" fill="url(#tkgrad)"/>' +
      '<path d="' + pts + '" fill="none" stroke="#2f7ff5" stroke-width="2.4" stroke-linejoin="round"/>' +
      labels + '</svg>';
  }

  /** 轨迹回放：一个发光小点沿轨迹跑一遍 */
  function tkReplay(ll) {
    if (!MAP || !ll || !ll.length) { wx.showToast({ title: '没有轨迹可回放', icon: 'none' }); return; }
    if (window.__tkRun) { try { clearInterval(window.__tkRun); } catch (e) {} }
    var dot = L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#0d5cd1', fillOpacity: 1 }).addTo(MAP);
    var walked = L.polyline([], { color: '#7fb2ff', weight: 6, opacity: .95 }).addTo(MAP);
    var i = 0;
    try { MAP.fitBounds(ll, { padding: [46, 46], maxZoom: 17, animate: false }); } catch (e1) {}
    window.__tkRun = setInterval(function () {
      i++;
      if (i >= ll.length) {
        clearInterval(window.__tkRun); window.__tkRun = null;
        wx.showToast({ title: '回放结束', icon: 'none' });
        return;
      }
      dot.setLatLng(ll[i]);
      walked.addLatLng(ll[i]);
    }, Math.max(40, Math.min(120, Math.round(9000 / ll.length))));
    wx.showToast({ title: '开始回放', icon: 'none' });
  }

  function fmtTime(sec) {
    if (!sec) return '—';
    var d = new Date(Number(sec) * 1000);
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  // ---------------- 路由 ----------------
  // 主页/全部功能页默认锁住上下滑动，全部功能页长按 3 秒解锁
  var menuUnlocked = false;
  function lockScroll(on) {
    // 页面一律允许上下滑动：之前靠“高度判断”去锁，判错就把整页锁死，用户滚不动
    try { document.body.classList.remove('noscroll'); } catch (e) {}
  }

  /** 原生接口能调就调；调不到就走内部连接，由原生在跳转拦截里接住 */
  function ncDo(name, scheme, arg) {
    try {
      if (window.KCNotify && typeof KCNotify[name] === 'function') {
        if (arg === undefined) KCNotify[name]();
        else KCNotify[name](arg);
        return true;
      }
    } catch (e) {}
    try { if (scheme) location.href = 'kongche://' + scheme; } catch (e2) {}
    return false;
  }

  /** 原生把状态注入到 window.KCN，读不到再用旧接口 */
  function nState(key, dflt) {
    try {
      if (window.KCN && window.KCN.ok) {
        var v = window.KCN[key];
        return v === undefined ? dflt : v;
      }
    } catch (e) {}
    return dflt;
  }

  function go(v, opts) {
    menuUnlocked = false;
    if (cur === 'scan' && v !== 'scan' && typeof ble !== 'undefined' && ble.stopScan) { try { ble.stopScan(); } catch (e) {} }
    if (v !== 'scan') pairMode = false;
    if (v !== 'ble') {
      try { if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark(themeIsDark() ? '0' : '1'); } catch (e) {}
    }
    // 没登录就别进主页，避免返回键跳出空壳页
    if (v === 'login') {
      blePending = false;
      var bst0 = (ble.getState ? ble.getState() : {}) || {};
      if (!bst0.connected) setBleOnly(false);
    }
    var bstNow = (ble.getState ? ble.getState() : {}) || {};
    if (v === 'home' && (!api.hasSession() || api.isKicked()) && !(bleOnly() && bstNow.connected)) v = 'login';
    // 根页面（首页/登录页）把栈清空，其余页面记住“从哪进来的”
    if (v === 'home' || v === 'login') {
      navStack.length = 0;
    } else if (cur && cur !== v && !(opts && opts.noStack)) {
      if (navStack[navStack.length - 1] !== cur) navStack.push(cur);
      if (navStack.length > 24) navStack.shift();
    }
    cur = v;
    if (timer) { clearInterval(timer); timer = null; }
    if (acTimer) { clearInterval(acTimer); acTimer = null; }
    if (v === 'login') viewLogin();
    else if (v === 'home') { homeTick = 0; viewHome(); timer = setInterval(refreshHome, 2000); }
    else if (v === 'notify') viewNotify();
    else if (v === 'maint') viewMaint();
    else if (v === 'ext') viewExt();
    else if (v === 'devcfg') viewDevCfg();
    else if (v === 'wincfg') viewWincfg();
    else if (v === 'widgetcfg') viewWidgetCfg();
    else if (v === 'recharge') viewRecharge();
    else if (v === 'status') {
      viewStatus();
      api.getCarState().catch(function () {}).then(function () { if (cur === 'status') { viewStatus(); refreshHome(); } });
      timer = setInterval(refreshHome, 2000);
    }
    else if (v === 'ac') {
      viewAc();
      syncAc();
      acTimer = setInterval(syncAc, 5000);
    }
    else if (v === 'ble') viewBle();
    else if (v === 'scan') {
      viewScan();
      // 扫描页的状态行（蓝牙/授权/定位）每 1.5 秒重读一次，用户中途去设置里开了权限回来就能看到变化
      timer = setInterval(function () {
        if (cur !== 'scan') return;
        try { fillScanRows(ble.getState() || {}); } catch (e) {}
      }, 1500);
    }
    else if (v === 'pke') viewPke();
    else if (v === 'gps') { viewGps(); api.fetchStatus().catch(function () {}).then(function () { if (cur === 'gps') viewGps(); }); }
    else if (v === 'map') { viewMap(); }
    else if (v === 'fence') { viewFence(); }
    else if (v === 'track') { viewTrack(); }
    else if (v === 'share') { viewShare(); }
    else if (v === 'family') { viewFam(); }
    else if (v === 'seg') { viewSeg(); }
    else if (v === 'menu') { viewMenu(); }
    else if (v === 'userinfo') { viewUserinfo(); }
    else if (v === 'resetpwd') { viewResetpwd(); }
    else if (v === 'vset') { viewVset._loaded = false; viewVset(); }
    else if (v === 'help') viewHelp();
    else if (v === 'carinfo') viewCarinfo();
    else if (v === 'carmanage') viewCarmanage();
    else if (v === 'account') viewAccount();
    else if (v === 'accounts') viewAccounts();
    lockScroll(cur === 'menu');
  }

  window.UI = {
    back: function () {
      // 二级页回它上一级；没登录一律回登录页，不然会跳出个空主页
      if (cur === 'scan' && (!api.hasSession() || api.isKicked())) {
        blePending = false;
        setBleOnly(false);
        return go('login');
      }
      if (cur === 'wincfg' && _wndWatch) {
        _wndWatch = null;
        if (timer) { clearInterval(timer); timer = null; }
      }
      // 先按导航栈回上一级（从全部功能进去的卡片就回全部功能，从账户管理进的修改密码就回账户管理）
      var prev = '';
      while (navStack.length) {
        var p = navStack.pop();
        if (p && p !== cur) { prev = p; break; }
      }
      if (prev) {
        if (prev === 'home' && (!api.hasSession() || api.isKicked())) prev = 'login';
        return go(prev, { noStack: true });
      }
      // 栈里没记录（老路径/异常路径）按层级兜底
      if (cur === 'scan' || cur === 'pke') return go('ble');
      if (cur === 'resetpwd' || cur === 'resetpwd2' || cur === 'userinfo' || cur === 'accounts') return go('account');
      if (cur === 'account' || cur === 'menu') { if (!api.hasSession() || api.isKicked()) return go('login'); return go('home'); }
      if (cur === 'ext' || cur === 'devcfg') return go('carmanage');
      if (cur === 'carmanage') return go('home');
      if (!api.hasSession() || api.isKicked()) return go('login');
      go('home');
    },
    go: go,
    maint: function () { go('maint'); }
  };

  // ---------- 左边缘右滑返回：跟原生 App 一样 ----------
  function bindEdgeSwipe() {
    var sx = 0, sy = 0, live = false;
    var EDGE = 36;      // 起手必须在屏幕左边缘 36px 内
    var TRIG = 72;      // 水平滑过 72px 才算返回
    function reset() { live = false; }
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { reset(); return; }
      var t = e.touches[0];
      sx = t.clientX; sy = t.clientY;
      live = sx <= EDGE && cur !== 'login' && cur !== 'home';
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!live || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
      if (dy > 60 && dy > dx) { live = false; return; }   // 斜着滑动当滚动，不拦
      if (dx >= TRIG && dx > dy * 1.6) {
        live = false;
        try { UI.back(); } catch (er) {}
      }
    }, { passive: true });
    document.addEventListener('touchend', function () { reset(); }, { passive: true });
    document.addEventListener('touchcancel', function () { reset(); }, { passive: true });
  }

  // 启动
  function applySb() {
    if (window.__sbh) document.documentElement.style.setProperty('--sbh', window.__sbh + 'px');
  }
  applySb();
  bindEdgeSwipe();
  setTimeout(applySb, 200);
  setTimeout(applySb, 800);
  applyTheme(skinNow());
  api.loadStorage();
  // 把摇一摇开关/力度同步给原生传感器
  try {
    if (window.AndroidUi && AndroidUi.shake) {
      AndroidUi.shake(cfg('kc_shake', '0') === '1' ? '1' : '0', parseInt(cfg('kc_shake_lv', '1'), 10));
    }
  } catch (e) {}
  if (api.hasSession() && !api.isKicked()) {
    go('home');
    api.fetchStatus().catch(function () {}).then(function () { renderCurrent(); });
  } else {
    go('login');
  }
})();

/* 兜底：长按/拖拽图片时不弹系统的拖拽影子（车模长按只用来调颜色） */
document.addEventListener('dragstart', function (e) {
  var t = e.target;
  if (t && t.tagName === 'IMG') { e.preventDefault(); }
}, true);
