/* APK 里的界面：登录 / 首页 / 空调 / 车况 / 蓝牙 */
(function () {
  'use strict';
  var api = window.api, ble = window.ble;
  var root = document.getElementById('root');
  var APP_VER = '1.0.1819';   // 三端统一版本号：发版时同步改这里
  var cur = '';
  // 页面导航栈：返回键/侧滑一律回上一级，不再一律跳首页
  var navStack = [];
  var timer = null;
  // want*：刚下发的目标值。车机执行要几十秒，这段时间里回读的还是旧帧，
  // 不能拿旧帧回写，否则数字会“点了跳一下再被打回原来的”，看起来就是反应慢。
  var ac = { on: false, temp: 22, fan: 0, acOn: false, autoOn: false, cycleOn: false,
             ready: false, boost: '', wantT: null, wantF: null, holdUntil: 0 };
  var busy = false, busyAt = 0;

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
      st.setProperty('--txt', '#16233a'); st.setProperty('--sub', '#40536e'); st.setProperty('--sub2', '#33455f'); st.setProperty('--sub3', '#5f6e85');
      st.setProperty('--pri', mixHex(o.c2, '#0d5cd1', 0.55));
      st.setProperty('--line', '#e0e8f3'); st.setProperty('--line2', '#d7e0ee');
    }
    document.body.setAttribute('data-t', 'custom');
    try { if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark(dark ? '0' : '1'); } catch (e) {}
  }

  /** 把当前生效的配色推给原生：原生页（首页/空调/车窗/钥匙/诊断、蓝牙与PKE页）靠这套色跟皮肤 */
  function pushSkinNative() {
    try {
      if (!window.AndroidUi || !AndroidUi.skin) return;
      var cs = window.getComputedStyle(document.body);
      var g = function (n) { return String(cs.getPropertyValue(n) || '').trim(); };
      var o = {
        bg: g('--bg'), card: g('--card'), card2: g('--card2'), soft: g('--soft'),
        txt: g('--txt'), sub: g('--sub'), sub2: g('--sub2'),
        line: g('--line'), line2: g('--line2'), pri: g('--pri'), onpri: g('--onpri'),
        dark: themeIsDark() ? 1 : 0
      };
      AndroidUi.skin(JSON.stringify(o));
    } catch (e) {}
  }

  function applyTheme(k) {
    if (k === 'custom') {
      paintCustom();
      try { localStorage.setItem('kc_theme', 'custom'); } catch (e) {}
      pushSkinNative();
      return;
    }
    clearCustomVars();
    document.body.setAttribute('data-t', k);
    try {
      if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark(isDarkTheme(k) ? '0' : '1');
    } catch (e) {}
    try { localStorage.setItem('kc_theme', k); } catch (e) {}
    pushSkinNative();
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

  function skinNameOf(k) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].k === k) return THEMES[i].n;
    return '默认';
  }

  function skinPrevName() {
    try {
      var d = (api.getStatus() || {}).data || {};
      var n = String(d.name || '').trim();
      if (n && n.length <= 8) return n;
    } catch (e0) {}
    try {
      var n2 = String(cfg('kc_carname') || '').trim();
      if (n2 && n2.length <= 8) return n2;
    } catch (e1) {}
    return '我的爱车';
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
      '<div class="cp-prev" id="cpPrev"><b>' + skinPrevName() + '</b><span>143 km · 12.3V · 已上锁</span></div>' +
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

  /* ---- 头像上云：图传到免费图床，备注位存 7~8 位图片 id，换手机换账号都能带出来 ---- */
  var avWait = {};
  window.__avatarUp = function (cb, ok, id, url) {
    var f = avWait[cb];
    try { delete avWait[cb]; } catch (e) {}
    if (f) f(!!ok, id || '', url || '');
  };
  /** 把本地头像压到 160×160 再上传，成功拿 id 写进车辆备注位 */
  function avatarUpload(done) {
    var src = avatarSrc();
    if (!src) { if (done) done(false, ''); return; }
    // 之前传成功过：图片 id 还在本机，就不用再跑一趟图床（图床在部分网络下不通，这一步最容易失败）
    var known = '';
    try { known = localStorage.getItem('kc_av_id') || ''; } catch (e0) {}
    if (known && /^[A-Za-z0-9_-]{4,16}$/.test(known)) {
      api.avatarPush(known).then(function (r0) {
        if (r0 && r0.ok) { if (done) done(true, known, ''); return; }
        uploadNow();
      }).catch(function () { uploadNow(); });
      return;
    }
    uploadNow();

    function uploadNow() {
    var img = new Image();
    img.onload = function () {
      var b64 = '';
      try {
        var S = 160, c = document.createElement('canvas');
        c.width = S; c.height = S;
        var ctx = c.getContext('2d');
        var m = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
        b64 = c.toDataURL('image/jpeg', 0.7).split(',')[1] || '';
      } catch (e) {}
      if (!b64 || !(window.AndroidHttp && AndroidHttp.uploadImage)) { if (done) done(false, ''); return; }
      var cb = 'av' + Date.now() + Math.floor(Math.random() * 1000);
      var tryN = 0;
      avWait[cb] = function (ok, id) {
        if ((!ok || !id) && tryN++ < 1) {        // 失败再试一次，很多人第一次是网络刚醒
          var cb2 = 'av' + Date.now() + Math.floor(Math.random() * 1000);
          avWait[cb2] = avWait[cb];
          try { AndroidHttp.uploadImage(b64, cb2); } catch (eR) { if (done) done(false, ''); }
          return;
        }
        if (!ok || !id) { if (done) done(false, ''); return; }
        try {
          api.avatarPush(id).then(function (r) {
            if (done) done(!!(r && r.ok), id, (r && r.msg) || '');
          }).catch(function () { if (done) done(false, id, '备注写入失败'); });
        } catch (e2) { if (done) done(false, id, '备注写入失败'); }
      };
      try { AndroidHttp.uploadImage(b64, cb); } catch (e3) { if (done) done(false, ''); }
    };
    img.onerror = function () { if (done) done(false, ''); };
    img.src = src;
    }
  }

  /** 本机有头像、服务器备注位里却没有 A：自动补传一次（12 小时最多试一次） */
  function avatarPushIfNeeded() {
    try {
      if (!api.hasSession || !api.hasSession()) return;
      if (!avatarSrc()) return;
      var last = Number(cfg('kc_av_try', '0')) || 0;
      if (Date.now() - last < 12 * 3600000) return;
    } catch (e) { return; }
    try {
      api.avatarPull().then(function (r) {
        if (r && r.id) { try { localStorage.setItem('kc_av_id', r.id); } catch (e0) {} return; }
        try { cfgSet('kc_av_try', String(Date.now())); } catch (e1) {}
        avatarUpload(function (ok) { if (ok) { try { renderCurrent(); } catch (e2) {} } });
      }).catch(function () {});
    } catch (e3) {}
  }

  /** 头像对所有账号通用：存一份全局的，同时写进账号本里每个账号，切换账号也能带出来 */
  function avatarSyncAll() {
    var src = avatarSrc();
    if (!src) return;
    try {
      var b = acctBook();
      Object.keys(b).forEach(function (n) { b[n] = b[n] || {}; b[n].av = src; });
      wx.setStorageSync('kc_accounts', b);
    } catch (e) {}
  }
  /** 本机没有头像时，从账号本里挑一个恢复（换账号后头像不会变成默认的“我”） */
  function avatarRestore() {
    try {
      if (avatarSrc()) return;
      var b = acctBook(), hit = '';
      Object.keys(b).forEach(function (n) { if (!hit && b[n] && b[n].av) hit = b[n].av; });
      if (hit) { localStorage.setItem('kc_avatar', hit); return; }
    } catch (e) {}
    // 本机没有：从车辆备注位里的图片 id 拉回来（换手机、重装也能恢复）
    try {
      api.avatarPull().then(function (r) {
        if (!r || !r.url || avatarSrc()) return;
        try { localStorage.setItem('kc_avatar', r.url); } catch (e1) {}
        try { avatarSyncAll(); } catch (e2) {}
        try { if (cur === 'account') viewAccount(); else renderCurrent(); } catch (e3) {}
      }).catch(function () {});
    } catch (e) {}
  }

  function avatarSrc() {
    try {
      return localStorage.getItem('kc_avatar') || localStorage.getItem('kc_avatar_thumb') || '';
    } catch (e) { return ''; }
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

  /** 96px 小缩略图：专门给备份码用（256px 的原图太大，进不了码） */
  function makeThumb(file, done) {
    try {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var S = 96, c = document.createElement('canvas');
            c.width = S; c.height = S;
            var ctx = c.getContext('2d');
            var m = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
            done(c.toDataURL('image/jpeg', 0.5));
          } catch (e) { done(''); }
        };
        img.onerror = function () { done(''); };
        img.src = fr.result;
      };
      fr.onerror = function () { done(''); };
      fr.readAsDataURL(file);
    } catch (e) { done(''); }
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
      makeThumb(f, function (th) {
        if (th) { try { localStorage.setItem('kc_avatar_thumb', th); } catch (eT) {} }
      });
      readAndShrink(f, function (url) {
        try { localStorage.setItem('kc_avatar', url); } catch (e) {}
        try { avatarSyncAll(); } catch (eA) {}
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        if (after) after();
        // 顺手传到服务器（备注位存图片 id），失败也不影响本机显示
        avatarUpload(function (ok, id, msg) {
          if (ok) { wx.showToast({ title: '头像已同步到服务器', icon: 'none', duration: 1800 }); }
          else { wx.showToast({ title: '头像已换', icon: 'none', duration: 1400 }); }
        });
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
  function hhmm(ms) {
    if (!ms) return '—';
    var t = new Date(ms);
    return ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
  }

  function voltOf() {
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var bt = ble.getState() || {};
    var p = bt.parsed || {};
    var s69 = bt.st69 || {};
    var v = live.volt;
    if (v === undefined || v === '' || v === null) v = p.volt;
    // 车机 69 状态帧：电压是 0.1V 为单位（126 = 12.6V），放前面，蓝牙模式下才有数
    if (v === undefined || v === '' || v === null) v = s69.volt;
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
    var s69 = bt.st69 || {};
    // 车机没有这个字段时会发 0，减 40 就成了 -40℃；这种值必须跳过，否则首页和空调卡一起显示 -40
    var cand = [p.inTemp, s69.temp, d.inTemp];
    for (var i = 0; i < cand.length; i++) {
      var n0 = num(cand[i]);
      if (n0 === null) continue;
      if (n0 < -30 || n0 > 90) continue;
      return Math.round(n0);
    }
    return null;
  }

  /** 原厂两套门窗位序：303623=1 时左前 0x08/右前 0x04，否则右前 0x08/左前 0x04。
   *  实车（英仕派 YZ102）实测走第二套（0x08 = 右前），所以需要换一次；
   *  开关用新键 kc_dormap2：'1' = 换位（默认），'0' = 不换。
   *  若左右还反，点“蓝牙状态帧”面板里的“左右对调”当场切另一套。 */
  function dorSwapOn() { try { return cfg('kc_dormap2', '0') === '1'; } catch (e) { return false; } }
  function dorRemap(d) {
    if (!d || !dorSwapOn()) return d;
    var t;
    t = d.dorLF; d.dorLF = d.dorRF; d.dorRF = t;
    t = d.dorLB; d.dorLB = d.dorRB; d.dorRB = t;
    t = d.wndLF; d.wndLF = d.wndRF; d.wndRF = t;
    t = d.wndLB; d.wndLB = d.wndRB; d.wndRB = t;
    return d;
  }

  /** 服务器上报时间 lloc.sdt / tdt 转毫秒；认不出来就当没有 */
  function sdtT(s) {
    if (!s) return 0;
    var v = String(s).trim();
    if (/^\d{10,13}$/.test(v)) { var n0 = Number(v); return n0 < 1e12 ? n0 * 1000 : n0; }
    var t = Date.parse(v.replace(/-/g, '/'));
    return isNaN(t) ? 0 : t;
  }

  function stateBits() {    var st = (api.getStatus().data) || {};
    var raw = st.raw || {};
    var bs = bleSt();
    var bv = (bs && bs.vst) ? String(bs.vst) : '';
    // 蓝牙连着且车机在发 69：状态字一律以车机为准。
    // 以前这里优先读服务器缓存的 lloc.vst，人下车走了、缓存还是“门已开”，
    // 蓝牙解锁后门层就一直红着不动 —— 就是“没同步”的来源。
    var vst = '';
    var fromBle = false;
    var isCy = String(st.dtype || '').indexOf('CY') === 0;
    // 两路状态都解出来比“谁更新”：车机 69 帧是实时的，但网络通道下完上锁后车机不一定马上推 69，
    // 这时服务器那条（lloc.vst + sdt）才是真的。以前蓝牙一连上就无条件压过网络，才会出现
    // 卡片显示“已上锁”、App 里还写“车门未锁”。
    var nv = (raw.lloc && raw.lloc.vst) ? String(raw.lloc.vst) : '';
    var nt = sdtT(raw.lloc && (raw.lloc.sdt || raw.lloc.tdt));
    var bt0 = (bs && bs.st69 && bs.st69.at) ? bs.st69.at : 0;
    if (bs && bs.connected && bv.length >= 16) {
      if (nv.length >= 16 && nt > 0 && bt0 > 0 && (nt - bt0) > 3000) { vst = nv; fromBle = false; }
      else { vst = bv; isCy = false; fromBle = true; }
    }
    else if (nv.length >= 16) { vst = nv; }
    else if (bv.length >= 16) { vst = bv; isCy = false; fromBle = true; }
    if (!vst) return null;
    var d = null;
    try { d = api.decodeVst(vst, isCy); } catch (e) { return null; }
    // 只对车机 69 换位：服务器那条用户已验证是准的，不动它
    if (fromBle) d = dorRemap(d);
    // 校准过的车按校准位读，最准
    if (d && fromBle && d.trunk === '1' && d.dorLF === '1' && d.dorRF === '1' && d.dorLB === '1' && d.dorRB === '1') {
      // 实车：手动开尾门时车机把 0x0f 四门位一起置 1（截图“门已开·尾门已开”+四门全红就是这么来的）
      // 四门全 1 又同时报尾门，按尾门处理，别把四个门都说成开着
      d.dorLF = d.dorRF = d.dorLB = d.dorRB = '0';
      d.dorst = '0';
    }
    if (d) {
      var m = wndMap();
      if (m) {
        var mv = function (k) { var x = mapBit(vst, m[k]); return x === undefined ? null : (x ? '1' : '0'); };
        [['lf', 'wndLF'], ['rf', 'wndRF'], ['lb', 'wndLB'], ['rb', 'wndRB']].forEach(function (p) {
          var x = mv(p[0]); if (x !== null) d[p[1]] = x;
        });
        d.wndst = (d.wndLF === '1' || d.wndRF === '1' || d.wndLB === '1' || d.wndRB === '1') ? '1' : '0';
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
      if (winfo.any) txt.push(wndText2(winfo));
      // 灯光：69 帧状态位 byte0 0x40=大灯、0x80=小灯（原厂 parseVstStatus 同款）。
      // 只在“已经锁车或发动机熄火”时提醒“车灯未关”，避免白天行车时误报成常驻噪音。
      var lgtOff = (bits.eng === '0') || (bits.locked === '1');
      var lgs = ligState();
      if (lgtOff && (lgs.big || lgs.sml)) {
        txt.push(lgs.big ? '车灯未关（大灯）' : '车灯未关（小灯）');
      }
      // 发动机启停不进车况：右侧“快捷控制”那行已经单独显示，重复显示会挤掉真正的门窗异常
    }
    var bitLocked = bits && bits.locked !== undefined && bits.locked !== '' ? bits.locked === '1' : null;
    var bs1 = bleSt();
    var bf1 = !!(bs1 && bs1.connected && bs1.vst && String(bs1.vst).length >= 16);
    if (!txt.length && !bf1) {
      if (live.locked !== undefined && !on1(live.locked)) txt.push('车门未锁');
    }
    // 蓝牙连着时平台那句 carStatus 是上一次联网的旧文案（“左前窗已开·车门未锁”就是这么来的），整句丢掉
    var cs = bf1 ? '' : (d.carStatus ? String(d.carStatus) : '');
    // 平台也常把“发动机已启动”塞进车况文案，这里一并清掉，只留门窗/电压这些真正要提醒的
    if (cs) {
      cs = cs.replace(/[·,，、\s]*发动机(已启动|启动中|运行中)/g, '').replace(/^[·,，、\s]+|[·,，、\s]+$/g, '');
    }
    // 平台那句“车窗已开/未关”是整车总位，分不出哪块；按配置算下来一块都没开就不显示它
    if (cs && /窗/.test(cs) && !winfo.any) {
      cs = cs.replace(/[·,，、\s]*(车窗|天窗)(已开|未关|已关|开)/g, '').replace(/^[·,，、\s]+|[·,，、\s]+$/g, '');
    }
    // “正常/已锁”是结论型文案，不能盖掉按状态位算出的具体异常
    // （原来这里无条件优先平台文案，才会出现红字“左前窗已开”、车况却还写“正常”）
    if (cs && /正常|已锁/.test(cs) && /未关|已开|未锁|偏低|异常/.test(txt.join(''))) {
      cs = '';
    }
    if (cs && !txt.length) return cs;
    if (txt.length) return txt.join(' · ');
    // 一条状态都没有时不能硬说“正常”：蓝牙已连但车机还没上报，就明确写成待同步，
    // 免得用户以为读到了真实状态
    if (bs1 && bs1.connected && !bf1) return '待同步（车机未上报）';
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
    // 彻底不卡格式：原厂/APP 能写成任意文本（车牌、随便编的字、设备号都算），
    // 只挡空值与占位提示，别的照收照显示
    return true;
  }


  /** 车型同时写两处：平台正式字段 vel_model/vel_brand/vel_series（原厂 save_definfo 就是这几个）
   *  + 备注位 #KC{MODEL,YEAR} 兜底。写完回读核对，落库了就换成本地权威值。 */
  function carPlateNow() {
    var p = '';
    try { p = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (e) {}
    return (window.plateGood ? plateGood(p) : true) && p ? p.toUpperCase() : '';
  }
  function splitModelName(m) {
    var full = String(m || '').replace(/\s+/g, ' ').trim();
    var rest = full.replace(/^\d{4}款\s*/, '').trim();
    var BRANDS = ['本田', '丰田', '日产', '大众', '别克', '雪佛兰', '福特', '现代', '起亚', '马自达', '奥迪', '宝马', '奔驰',
      '比亚迪', '吉利', '长安', '哈弗', '传祺', '荣威', '名爵', '奇瑞', '红旗', '五菱', '特斯拉', '理想', '蔚来', '小鹏', '沃尔沃', '雷克萨斯'];
    var brand = '', series = rest;
    for (var i = 0; i < BRANDS.length; i++) {
      if (rest.indexOf(BRANDS[i]) === 0) { brand = BRANDS[i]; series = rest.slice(BRANDS[i].length).trim(); break; }
      if (rest.indexOf(BRANDS[i]) > 0) { brand = BRANDS[i]; series = rest.replace(BRANDS[i], '').trim(); break; }
    }
    return { model: full, brand: brand, series: series };
  }
  function syncCarName(model, quiet) {
    var tid0 = (api.curTid && api.curTid()) || '';
    var yr0 = ls('kc_car_year') || '';
    var want = { MODEL: model, YEAR: yr0 };
    var mm = splitModelName(model);
    function readNote() {
      return api.call('20101107', { tid: tid0 }, { timeout: 12000 }).then(function (r7) {
        var b = (r7 && r7.body) || {};
        return String(b.remark || (b.devinfo && b.devinfo.remark) || b.memo || b.note || '');
      }).catch(function () { return ''; });
    }
    function readModel() {
      return api.call('20101107', { tid: tid0 }, { timeout: 12000 }).then(function (r7) {
        var b = (r7 && r7.body) || {};
        var v = deepFind(b, ['vel_model', 'model', 'car_model', 'carmodel'], 0) ||
          deepFind(b, ['vel_series', 'series'], 0);
        return String(v || '').trim();
      }).catch(function () { return ''; });
    }
    readNote().then(function (n0) {
      var body = { operator: '1', tid: tid0, remark: kcMetaMerge(n0, want) };
      // 原厂“保存车辆信息”103012 的字段清单：vel_brand / vel_series / vel_model / vel_lpn(dev_name) / tphone
      body.vel_model = mm.model;
      if (mm.brand) body.vel_brand = mm.brand;
      if (mm.series) body.vel_series = mm.series;
      var lp = carPlateNow();
      if (lp) body.vel_lpn = lp;   // 没车牌绝不带，免得再把车辆名冲成设备号
      return api.call('103012', body, { timeout: 12000 })
        .then(function (r) { return { n0: n0, r: r }; });
    }).then(function (x) {
      // 平台到底收没收：1.8 秒后回读——先看正式字段 vel_model，再看备注位 MODEL
      return new Promise(function (res) { setTimeout(res, 1800); }).then(readModel).then(function (mv) {
        var okModel = !!mv && String(mv).replace(/\s+/g, '').indexOf(String(model).replace(/\s+/g, '').slice(-3)) >= 0;
        if (!okModel) okModel = !!mv && mv === mm.model;
        if (okModel) {
          lsSet('kc_car_full', mv);
          if (!quiet) wx.showToast({ title: '车型已存进平台车辆档案（换手机也带得走）', icon: 'none', duration: 2600 });
          return readNote().then(function (nA) {
            if (String(nA || '').indexOf('MODEL:') < 0) {
              try { api.setVehicleInfo({ remark: kcMetaMerge(nA || x.n0, want) }).catch(function () {}); } catch (e0) {}
            }
          });
        }
        return readNote().then(function (n2) {
          if (String(n2 || '').indexOf('MODEL:') >= 0) {
            lsSet('kc_car_full', mm.model);
            if (!quiet) wx.showToast({ title: '车型已写进服务器备注位（平台不收车型字段）', icon: 'none', duration: 2800 });
            return;
          }
          var note3 = kcMetaMerge(n2 || x.n0, want);
          try { api.setVehicleInfo({ remark: note3, memo: note3 }).catch(function () {}); } catch (e1) {}
          if (!quiet) wx.showToast({
            title: '平台没接受车型（' + cleanErr((x.r && x.r.sysHead && (x.r.sysHead.ret_msg || x.r.sysHead.ret_code)) || '无应答') + '）',
            icon: 'none', duration: 3400
          });
        });
      });
    }).catch(function (e) {
      if (!quiet) wx.showToast({ title: '车型写入失败：' + cleanErr((e && e.message) || '网络问题'), icon: 'none', duration: 3000 });
    });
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
      // 平台“车辆管理”那个名字（dev_name）摆在第一位：原厂改它、小程序也读它，三处取同一个值
      var KEYS = ['dev_name', 'vel_lpn', 'plate', 'carno', 'car_no', 'vel_name', 'car_name', 'carname', 'lname', 'plate_no'];
      var cands = [];
      list.forEach(function (b) {
        if (!b) return;
        var n = 0;
        while (typeof b === 'string' && n < 3) { try { b = JSON.parse(b); } catch (e) { break; } n++; }
        if (!b || typeof b !== 'object') return;
        var x = deepFind(b, KEYS, 0);
        if (x) cands.push(String(x).trim());
        // devList 的元素已经是映射过的，直接看 plate / dev_name 字段
        if (b.plate) cands.push(String(b.plate).trim());
        if (b.dev_name) cands.push(String(b.dev_name).trim());
        if (b.devname) cands.push(String(b.devname).trim());
      });
      var v = '';
      // 先取真车牌；8 位纯数字是设备编号（设备号），跳过，别把编号当车牌显示
      for (var ci = 0; ci < cands.length; ci++) {
        var c0 = String(cands[ci] || '').trim();
        if (c0 && /^\d{8}$/.test(c0)) continue;
        if (plateGood(c0)) { v = c0; break; }
      }
      var metaP = kcMetaOf(list);
      if (!plateGood(v)) v = metaP.LPN || '';

      // 平台车辆名（原厂“车辆管理”标题）被重置成设备号时，用真车牌写回去，一次会话只写一次
      try {
        if (plateGood(v) && !/^\d{8}$/.test(v) && !KC.dnSyncAt && api.devList && api.savePlate) {
          KC.dnSyncAt = 1;
          api.devList().then(function (ar) {
            var rows = Array.isArray(ar) ? ar : [];
            var cur = String(api.curTid() || '');
            var hit = null;
            rows.forEach(function (r) { if (!hit && String((r && (r.tid || r.dev_id)) || '') === cur) hit = r; });
            if (!hit && rows.length) hit = rows[0];
            var dn = String((hit && (hit.dev_name || hit.devname)) || '').trim();
            if (!dn || /^\d{8}$/.test(dn)) api.savePlate(v).catch(function () {});
          }).catch(function () {});
        }
      } catch (eDn) {}

      // 平台上的车辆名称被写成设备号（设备号）时，本机若有合法车牌就自动补写回去，
      // 否则每次换手机都读不到车牌。一次会话只补一次。
      if (!plateGood(v) && !KC.plateFixAt) {
        var lp = '';
        try { lp = String(wx.getStorageSync('kc_plate') || '').trim(); } catch (eP) {}
        if (plateGood(lp) && api.savePlate) {
          KC.plateFixAt = 1;
          api.savePlate(lp).catch(function () {});
        }
      }

      // 车型：优先平台正式字段 vel_model / vel_series，其次备注位 MODEL
      var srvModel = '';
      list.forEach(function (bb) {
        if (srvModel || !bb) return;
        var n1 = 0;
        while (typeof bb === 'string' && n1 < 3) { try { bb = JSON.parse(bb); } catch (e0) { break; } n1++; }
        if (!bb || typeof bb !== 'object') return;
        var vm1 = deepFind(bb, ['vel_model', 'model', 'car_model', 'carmodel'], 0);
        if (!vm1) {
          var vb = String(deepFind(bb, ['vel_brand', 'brand'], 0) || '').trim();
          var vs = String(deepFind(bb, ['vel_series', 'series'], 0) || '').trim();
          if (vs) vm1 = (vb ? vb + ' ' : '') + vs;
        }
        if (vm1 && !/^\d{5,}$/.test(String(vm1).trim())) srvModel = String(vm1).trim();
      });
      if (srvModel && String(ls('kc_car_full') || '') !== srvModel) {
        lsSet('kc_car_full', srvModel);
        if (cur === 'home' || cur === 'status') { try { renderCurrent(); } catch (eSM) {} }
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
      if (/^\d{8}$/.test(local)) local = '';          // 设备编号不算车牌
      var localAt = 0;
      try { localAt = Number(wx.getStorageSync('kc_plate_at') || 0); } catch (e) {}
      var fresh = localAt && Date.now() - localAt < 20000;   // 本机刚改的 20 秒内不覆盖
      if (local && plateGood(local)) {
        if (!fresh && local.toUpperCase() !== v.toUpperCase()) {
          // 服务端才是真值（原厂改过就是它）：覆盖本机旧缓存，首页跟着变
          try { wx.setStorageSync('kc_plate', v.toUpperCase()); wx.setStorageSync('kc_plate_at', Date.now()); } catch (e0) {}
          var ddx = (api.getStatus().data) || {};
          ddx.plate = v;
          try { api.saveStatus(ddx); } catch (e1) {}
          try { renderCurrent(); } catch (e2) {}
        } else if (fresh && local.toUpperCase() !== v.toUpperCase()) {
          api.setVehicleInfo({ operator: '1', vel_lpn: local }).catch(function () {});
        }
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
      if (p && plateGood(p) && !/^\d{8}$/.test(p)) return p;
      // 本机值不像车牌（比如被写成设备号 设备号）时只是不显示，绝不删除，以免把用户的合法车牌洗掉
    } catch (e) {}
    var dp = String(d.plate || '').trim();
    if (dp && plateGood(dp)) return dp;
    var hit = deepFind(d.raw, ['vel_lpn', 'plate', 'carno', 'carno1', 'hphm', 'dev_name'], 0);
    if (hit && plateGood(hit) && !/^\d{8}$/.test(String(hit).trim())) return hit;
    return '点这里填车牌';
  }

  // 蓝牙刚发完指令的本地状态：先按结果画车模、给文字，不等后台 30 秒回包
  var bleOv = { at: 0, locked: null, trunk: null, wnd: null };
  var CAR_LAYERS = [
    ['dor_lf', 'dorLF'], ['dor_rf', 'dorRF'], ['dor_lb', 'dorLB'], ['dor_rb', 'dorRB'],
    ['trunk', 'trunk'],
    ['wnd_lf', 'wndLF'], ['wnd_rf', 'wndRF'], ['wnd_lb', 'wndLB'], ['wnd_rb', 'wndRB'], ['wnd_top', 'wndTop']
  ];
  function rangeOf(d, live) {
    /* 1.0.1740：原厂 ctrl_carinf.xml 里「续航里程」就是直接显示车机字段 lloc.mil_left，
       没有任何估算。以前这里先读 d.range（本机自己写回去的值），再按里程往下扣，
       结果越跑越偏、跟车机对不上。现在只认车机真值。 */
    var r = num(live && live.range);
    if (r) return r;
    var txt = '';
    try { txt = JSON.stringify((d && d.raw) || {}); } catch (e) { txt = ''; }
    var m = txt.match(/"(mil_left|mil_remain|remain_mile|range|endurance|xhlc)"\s*:\s*"?([0-9]+)/i);
    if (m) { r = Number(m[2]); if (r) return r; }
    r = num(d && d.keepMileage);
    if (r) return r;
    r = num(d && d.range);
    if (r) return r;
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

  /* 1.0.1740：以前缓存里存的是“按里程往下扣”的估算值，留着会一直跟车机对不上，这里清一次 */
  try {
    if (localStorage.getItem('kc_rng_fix1740') !== '1') {
      localStorage.removeItem('kc_last_range');
      localStorage.removeItem('kc_kc_last_range');
      localStorage.removeItem('kc_last_range_at');
      localStorage.removeItem('kc_kc_last_range_at');
      localStorage.removeItem('kc_last_range_mile');
      localStorage.removeItem('kc_kc_last_range_mile');
      localStorage.setItem('kc_rng_fix1740', '1');
    }
  } catch (eR0) {}

  function rangeCached() {
    try {
      var v = Number(localStorage.getItem('kc_last_range') || 0);
      if (!(v > 0)) v = Number(localStorage.getItem('kc_kc_last_range') || 0);
      var _ts = Number(localStorage.getItem('kc_last_range_ts') || localStorage.getItem('kc_kc_last_range_ts') || 0) || 0;
      return v > 0 ? { v: v, at: localStorage.getItem('kc_last_range_at') || localStorage.getItem('kc_kc_last_range_at') || '', ts: _ts } : null;
    } catch (e) { return null; }
  }

  function mileOff() {
    try { return Number(localStorage.getItem('kc_mile_off') || 0) || 0; } catch (e) { return 0; }
  }

  function mileOf(d, live) {
    var m = num(live && live.mileage);
    if (m !== null) return m;
    try {
      var bt0 = ble.getState() || {};
      var s69 = bt0.st69 || {};
      m = num(s69.mileage);
    } catch (e0) { m = null; }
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

  // ---------- 保养基准上服务器（查 20101109 / 写 103016） ----------
  var _srvMtBusy = false;
  function mtSrvInfo() { try { return JSON.parse(localStorage.getItem('kc_maint_srv') || '{}') || {}; } catch (e) { return {}; } }

  /** 拉服务器上的保养基准：只补本机空着的那项，不覆盖用户已经填过的 */
  function pullMaintSrv(force) {
    if (!srvHas() || _srvMtBusy) return Promise.resolve(false);
    var c0 = mtSrvInfo();
    if (!force && c0.ts && Date.now() - c0.ts < 600000) return Promise.resolve(false);
    var tid = srvTid();
    if (!tid) return Promise.resolve(false);
    _srvMtBusy = true;
    return api.call('20101109', { tid: tid, operator: '0' }, { timeout: 10000 }).then(function (r) {
      _srvMtBusy = false;
      if (!r || !r.ok || !r.body || !r.body.by_mil) return false;
      var b = r.body, mil = parseInt(b.by_mil, 10), keep = parseInt(b.by_keep, 10);
      var o = {
        ts: Date.now(), tid: tid, mil: isNaN(mil) ? 0 : mil,
        keep: (keep > 0 ? keep : 10000), oil: Number(b.by_oil_life || 0) || 0, date: Number(b.by_date || 0) || 0
      };
      srvLsSet('kc_maint_srv', o);
      var m = mtData(), ch = false, x = m.oil;
      if (o.mil > 0) {
        if (!x || x.l === null || x.l === undefined || x.l === 0) { m.oil = { l: o.mil, g: o.keep }; ch = true; }
        else if (!(x.g > 0)) { x.g = o.keep; ch = true; }
      }
      if (ch) mtSaveAll(m);
      return true;
    }).catch(function () { _srvMtBusy = false; return false; });
  }

  /** 把机油这项写回服务器：103016 必须四个字段一起给，少一个不落地 */
  function pushMaintSrv() {
    if (!srvHas()) return Promise.resolve(false);
    var tid = srvTid();
    if (!tid) return Promise.resolve(false);
    var o = mtData().oil || {}, inf = mtSrvInfo();
    var l = (o.l === 0 || o.l) ? Number(o.l) : 0;
    if (!(l > 0)) return Promise.resolve(false);
    var g = (o.g > 0) ? Number(o.g) : (inf.keep > 0 ? inf.keep : 10000);
    var body = {
      tid: tid, by_mil: String(Math.round(l)), by_keep: String(Math.round(g)),
      by_oil_life: String(inf.oil || 6), by_date: String(inf.date || Math.floor(Date.now() / 1000)), reset: '1'
    };
    return api.call('103016', body, { timeout: 10000 }).then(function (r) {
      if (r && r.sysHead && String(r.sysHead.ret_code || '') === '000000') {
        var c = mtSrvInfo();
        c.mil = Math.round(l); c.keep = Math.round(g); c.ts = Date.now(); srvLsSet('kc_maint_srv', c);
        return true;
      }
      return false;
    }).catch(function () { return false; });
  }

  /** 保养页底下那行服务器记录 */
  function mtSrvLine() {
    var s = mtSrvInfo();
    if (!s.ts || !s.mil) return '服务器还没有这条车的保养记录';
    var dt = s.date ? new Date(s.date * 1000) : null;
    var ds = dt ? (dt.getFullYear() + '-' + tk2(dt.getMonth() + 1) + '-' + tk2(dt.getDate())) : '—';
    return '已跟服务器对上 · 上次 ' + kmTxt(s.mil) + ' km · 每 ' + kmTxt(s.keep) + ' km · ' + ds +
      (s.oil ? (' · 机油 ' + s.oil + ' 个月') : '');
  }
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
        if (used >= g * 0.8) {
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
      localStorage.setItem('kc_last_range_ts', String(Date.now()));
      localStorage.setItem('kc_kc_last_range_ts', String(Date.now()));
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

    /* 1.0.1740：拿到车机值就用车机值，不再跟缓存比大小、也不再按里程扣减。
       原厂就是照车机显示多少就是多少，差 1 公里也是车机自己的数。 */
    /* 1.0.1765：车机真值只在「最近 10 分钟内取到过」时才算真值。
       以前 extra 里存着几天前的 mil_left，每次刷新都读它，界面就一直停在一个旧数上，
       跟仪表差十几公里也不动。现在超时的一律不采信，宁可显示「—」也不显示错数。 */
    var rAt = Number(d.rangeAt || 0) || 0;
    if (r && rAt && (Date.now() - rAt) > 10 * 60 * 1000) r = null;
    var rv0 = num(d.rangeVal);
    if (rv0 && rAt && (Date.now() - rAt) <= 10 * 60 * 1000) r = rv0;   // 203100 最近一次拿到的车机值优先
    /* 1.0.1778：万一 rangeVal 没落地（旧状态被整份覆盖过），直接从 extra 里的 mil_left 兜底 */
    if (!rv0) {
      var _ex = d.extra || {};
      var _exm = num(_ex.mil_left);
      var _exAt = Number(d.airAt || 0) || 0;
      if (_exm && _exAt && (Date.now() - _exAt) <= 10 * 60 * 1000) r = _exm;
    }
    var fresh = !!(r && r > 0);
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
      // 只有完全读不到车机值时才用上次记下的数；超过 10 分钟就明说没同步，不拿旧数冒充
      if (c.ts && (Date.now() - c.ts) > 10 * 60 * 1000) return { v: null, stale: true, miss: true, at: c.at };
      return { v: c.v, stale: true, at: c.at };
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

  /** 车窗判定：逐窗真值 > vst 逐窗位 > 只有总位（不指名）
      这台车到底有哪几块窗，按位图是否出现过 0 自动认；没有的（位恒亮的死位）不显示。 */
  function wndInfo(live, bits, wcfg) {
    live = live || {}; bits = bits || {};
    markWndExist(bits);
    var r = { lf: false, rf: false, lb: false, rb: false, top: false, any: false, generic: false, src: '' };
    var has = function (v) { return v !== undefined && v !== null && v !== ''; };
    var ex = wndExist();
    function keep(mp) {
      // 校准登记过的窗：以校准位为准，不再受旧“存在性”判断压制（后窗位不在默认位上时
      // 存在性标记一直是空，会把校准读到的开着的后窗又抹掉）
      ['lf', 'rf', 'lb', 'rb', 'top'].forEach(function (k) { if (r[k] && !ex[k] && !(mp && mp[k] !== undefined)) r[k] = false; });
      if (wcfg < 1) r.rf = false;
      if (wcfg < 2) { r.lb = false; r.rb = false; }
      if (wcfg < 3) r.top = false;
      r.any = r.lf || r.rf || r.lb || r.rb || r.top || r.generic;
    }
    // 校准过：以校准位为准，一次到位
    var mp = wndMap();
    var vst = curVst();
    if (mp && vst) {
      var g = function (k) { return mapBit(vst, mp[k]); };
      if (g('lf') !== undefined) r.lf = g('lf');
      if (g('rf') !== undefined) r.rf = g('rf');
      if (g('lb') !== undefined) r.lb = g('lb');
      if (g('rb') !== undefined) r.rb = g('rb');
      r.top = (g('top') !== undefined) ? g('top') : (bits.wndTop === '1');
      r.src = 'map';
      var sp0 = r.lf || r.rf || r.lb || r.rb || r.top;
      if (wcfg < 1) r.rf = false;
      if (wcfg < 2) { r.lb = false; r.rb = false; }
      if (wcfg < 3) r.top = false;
      r.any = r.lf || r.rf || r.lb || r.rb || r.top;
      if (wcfg > 0 && sp0 && !r.any) { r.generic = true; r.any = true; }
      keep(mp);
      return r;
    }
    var lf = live.wndLF, rf = live.wndRF, lb = live.wndLB, rb = live.wndRB, tp = live.wndTop;
    var cnt = 0;
    if (has(lf)) cnt++; if (has(rf)) cnt++; if (has(lb)) cnt++; if (has(rb)) cnt++; if (has(tp)) cnt++;
    var bsW = bleSt();
    var bfW = !!(bsW && bsW.connected && bsW.vst && String(bsW.vst).length >= 16);
    if (cnt > 1 && !bfW) {
      // 服务器把这台车每一块窗都报了，这才是准的（蓝牙连着时以车机 69 为准，不用服务器旧报文）
      r.lf = on1(lf); r.rf = on1(rf); r.lb = on1(lb); r.rb = on1(rb); r.top = on1(tp);
      r.src = 'srv';
    } else {
      // 逐窗位：0x08 左前 / 0x04 右前 / 0x02 左后 / 0x01 右后 / 0x10 天窗
      r.lf = bits.wndLF === '1';
      r.rf = bits.wndRF === '1';
      r.lb = bits.wndLB === '1';
      r.rb = bits.wndRB === '1';
      r.top = bits.wndTop === '1';
      r.src = 'vst';
    }
    var specific = r.lf || r.rf || r.lb || r.rb || r.top;
    var agg = on1(live.window) || bits.wndst === '1';
    if (!specific && agg) {
      if (wcfg >= 1 && r.src === 'srv' && !on1(lf)) { r.rf = true; }
      else if (wcfg >= 1) { r.generic = true; }
    }
    keep();
    return r;
  }

  function openTxt(cl) {
    var a = wndNames(cl);            // 先写哪几块窗（左前窗·右前窗），主行只说“车窗已开”
    if (cl.dorLF) a.push('左前门已开');
    if (cl.dorRF) a.push('右前门已开');
    if (cl.dorLB) a.push('左后门已开');
    if (cl.dorRB) a.push('右后门已开');
    if (cl.trunk) a.push('尾门已开');
    return a;
  }


  /** 车窗一句化：按实车校准过才点名，没校准就只说“车窗已开”（0x08 是总位，点名会错成左前） */
  /** 主行只说类别（“车窗已开”），具体哪几块窗放副行小字：左前窗·右前窗 */
  function wndText2(w) { return '车窗已开'; }

  /** 副行小字用的窗名列表，不带“已开”后缀 */
  function wndNames(cl) {
    var a = [];
    if (!cl) return a;
    if (cl.wndLF) a.push('左前窗');
    if (cl.wndRF) a.push('右前窗');
    if (cl.wndLB) a.push('左后窗');
    if (cl.wndRB) a.push('右后窗');
    if (cl.wndTop) a.push('天窗');
    return a;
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
        if ((cur === 'scan' || cur === 'pair') && (!api.hasSession() || api.isKicked() || blePending)) {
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

  /** 账号在别的设备登录（服务器回 12345678）：这台手机被顶下线，弹一次提示并回登录页 */
  var _kickSayAt = 0;
  function kickSay() {
    var now = Date.now();
    if (now - _kickSayAt < 45000) return;
    _kickSayAt = now;
    try {
      wx.showModal({
        title: '账号已在别的设备登录',
        content: '这台手机上的登录被顶下线了（同一个账号同时只允许一台设备在线）。\n要继续控车，请重新输密码登录。',
        confirmText: '重新登录',
        showCancel: false,
        success: function () {
          try { api.logout(); } catch (e) {}
          try { go('login'); } catch (e2) { try { viewLogin(); } catch (e3) {} }
        }
      });
    } catch (e) {}
  }

  /** 协议全文：全屏铺开，读完点“我已阅读并同意”就直接勾上，不用回去再点一次 */
  function openAgree(doc) {
    var d = (window.KC_AGREE || {})[doc];
    if (!d) { wx.showToast({ title: '协议内容缺失', icon: 'none' }); return; }
    var old = document.getElementById('agreeLayer');
    if (old) old.parentNode.removeChild(old);
    var layer = document.createElement('div');
    layer.id = 'agreeLayer';
    layer.className = 'agree-layer';
    var h = '<div class="agree-head"><div class="agree-title">' + esc(d.title) + '</div><div class="agree-close" id="agreeClose">×</div></div>';
    h += '<div class="agree-body"><div class="agree-date">' + esc(d.updated || '') + '</div>';
    var it = d.intro || [];
    for (var i = 0; i < it.length; i++) h += '<p>' + esc(it[i]) + '</p>';
    var ss = d.sections || [];
    var ps;
    for (var j = 0; j < ss.length; j++) {
      h += '<h3>' + esc(ss[j].h || '') + '</h3>';
      ps = ss[j].p || [];
      for (var k = 0; k < ps.length; k++) h += '<p>' + esc(ps[k]) + '</p>';
    }
    h += '</div><div class="agree-foot"><button class="big-btn" id="agreeOk">我已阅读并同意</button></div>';
    layer.innerHTML = h;
    document.body.appendChild(layer);
    layer.scrollTop = 0;
    document.getElementById('agreeOk').addEventListener('click', function () {
      var c = document.getElementById('agreeChk');
      if (c) c.checked = true;
      cfgSet('kc_agree', '1');
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    });
    document.getElementById('agreeClose').addEventListener('click', function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    });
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
    var agreed = cfg('kc_agree', '0') === '1';
    root.innerHTML = '<div class="page login2">' +
      '<div class="lg-bg"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span></div>' +
      '<div class="safe-top"></div>' +
      '<div class="lg-hero">' +
        '<div class="lg-logo"><img src="images/icons/car_side.png" onerror="this.style.display=\'none\'"></div>' +
        '<div class="lg-title" style="letter-spacing:1px">智谷车联</div>' +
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
      '<div class="agree-row" id="agreeRow">' +
        '<label class="agree"><input type="checkbox" id="agreeChk"' + (agreed ? ' checked' : '') + '><span class="agree-tick"></span></label>' +
        '<span class="agree-txt">我已阅读并同意</span>' +
        '<a class="agree-link" data-doc="eula">《用户协议》</a><span class="agree-and">和</span>' +
        '<a class="agree-link" data-doc="privacy">《隐私政策》</a>' +
      '</div>' +
      '<button class="big-btn" id="go">登 录</button>' +
      '<div class="lg-ver">v' + APP_VER + '</div>' +
      '</div>';
    var chkA = document.getElementById('agreeChk');
    if (chkA) chkA.addEventListener('change', function () { cfgSet('kc_agree', this.checked ? '1' : '0'); });
    var lks = document.querySelectorAll('.agree-link');
    for (var li = 0; li < lks.length; li++) {
      lks[li].addEventListener('click', function (ev) {
        ev.preventDefault();
        openAgree(this.getAttribute('data-doc'));
      });
    }
    var goBtn = document.getElementById('go');
    goBtn.addEventListener('click', function () { if (goBtn._suppress) { goBtn._suppress = false; return; } doLogin(); });
    // 长按 5 秒进入蓝牙配对：全程无提示，配对没成功就回登录页，进不了主页
    var pressAt = 0, pressT = null;
    function pressEnd() {
      if (pressT) { clearTimeout(pressT); pressT = null; }
      pressAt = 0;
    }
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
        go('pair');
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
    try { AndroidBio.verify('指纹进入智谷车联', 'bio'); }
    catch (e) { if (orb) orb.classList.remove('busy'); }
  }

  // Java 侧验证完回调：成功就直接用本机存的账号密码登进去
  window.__biocb = function (ok, msg) {
    var orb = document.getElementById('bioBtn');
    if (orb) orb.classList.remove('busy');
    try { if (window.__sgBioBack) { var fb = window.__sgBioBack; window.__sgBioBack = null; fb(ok, msg); return; } } catch (eB0) {}
    try { if (window.__bioSafeGate) { var fg = window.__bioSafeGate; window.__bioSafeGate = null; fg(ok, msg); return; } } catch (eG) {}
    try { if (window.__bioSafeOn) { var f0 = window.__bioSafeOn; window.__bioSafeOn = null; f0(ok, msg); return; } } catch (eS) {}
    try { if (window.__bioSafeUnlock) { var f1 = window.__bioSafeUnlock; window.__bioSafeUnlock = null; f1(ok, msg); return; } } catch (eS2) {}
    if (ok) { doLogin(_bioU, _bioPw); return; }
    if (msg && String(msg).indexOf('取消') < 0) wx.showToast({ title: String(msg), icon: 'none' });
  };

  async function doLogin(a0, p0) {
    if (!a0 && (cfg('kc_agree', '0') !== '1')) {
      wx.showToast({ title: '请先阅读并同意用户协议和隐私政策', icon: 'none', duration: 3000 });
      var rr = document.getElementById('agreeRow');
      if (rr) { rr.classList.add('shake'); setTimeout(function () { rr.classList.remove('shake'); }, 600); }
      return;
    }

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
      try { pushTarget(); } catch (eT) {}
      _autoTryAt = 0;   // 登录完成清掉 25 秒节流：进主页立刻开始连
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
  /** 「数字钥匙」卡片的图标：蓝牙图标。
      已连接 = 蓝色蓝牙 + 微光；未连接 = 灰色蓝牙。夜间皮肤用夜间版图。 */
  function btCardIc(on) {
    var dark = false;
    try { dark = isDarkTheme(document.body.getAttribute('data-t') || skinNow()); } catch (e) { dark = false; }
    var f = 'bt_wave_' + (on ? 'blue' : 'gray') + (dark ? '_night' : '') + '.png';
    var st = on ? 'opacity:1;filter:drop-shadow(0 0 5px rgba(74,158,255,.9))' : 'opacity:.5';
    return '<img src="images/icons/' + f + '" style="' + st + '">';
  }

  function hmc(k, ic, t, body, extra, cls) {
    var head = '<div class="hm-h">' +
      (ic ? '<i class="hm-ic">' + ic + '</i>' : '') +
      '<span class="hm-t">' + t + '</span>' + (extra || '') + '</div>';
    return '<button class="hm-card' + (cls ? ' ' + cls : '') + '" data-m="' + k + '">' + head + body + '</button>';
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
    power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.8v7.4"/><path d="M7.2 6.6a6.6 6.6 0 1 0 9.6 0"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.8"/></svg>'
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
    // 告诉原生：洗车模式开着多久了（原生巡检据此在 30 分钟后提醒忘了关）
    try { if (window.KCNotify && KCNotify.setWash) KCNotify.setWash(on ? 1 : 0, Date.now()); } catch (e3) {}
  }
  /** 洗车状态写进服务器备注位（#KC{WASH:1/0}），小程序刷新就能读到。
   *  安全前提：先读一次 20101107 拿旧备注，读不到（空）就坚决不写——
   *  之前就是读空后直接写，把车型/车牌那段标记整段顶掉了。 */
  function washWriteTag(on) {
    var tid0 = (api.curTid && api.curTid()) || '';
    if (!tid0) return;
    api.call('20101107', { tid: tid0 }, { timeout: 10000 }).then(function (r) {
      var b = (r && r.body) || {};
      var note = String(b.remark || (b.devinfo && b.devinfo.remark) || b.memo || b.note || '');
      if (!note) return;                       // 读不到旧备注 -> 不写，宁可不同步也不动车资料
      var merged = kcMetaMerge(note, { WASH: on ? '1' : '0' });
      return api.call('103012', { operator: '1', tid: tid0, remark: merged }, { timeout: 12000 });
    }).catch(function () {});
  }

  function washOnNow() {
    var b = washStateNow();
    if (b === true) { washLocalSet(true); return true; }
    return washLocalGet();
  }

  /** 开启洗车：界面立刻给结果，四条指令后台并发；失败才补一条提示，不让人等 loading */
  function washEnableBg() {
    var pwdReady = !!opPwd();
    Promise.all([
      (api.washSet ? api.washSet(true, { timeout: 8000 }) : Promise.resolve(null)).catch(function () { return null; }),
      washAutoLockOff().catch(function () { return { ok: false, why: '异常' }; }),
      pwdReady ? oilRestoreAskPromise().catch(function (e) { return { ok: false, why: (e && e.message) || '异常' }; })
               : Promise.resolve({ ok: false, why: '本机没存登录密码' }),
      api.control('unlock').then(function () { return { ok: true }; },
        function (e) { return { ok: false, why: (e && e.message) || '没应答' }; })
    ]).then(function (arr) {
      var alck = arr[1], oil = arr[2], unl = arr[3], ws = arr[0];
      var bad = [];
      if (alck && alck.ok === false) bad.push('自动落锁没关掉');
      if (oil && oil.ok === false) bad.push('通油没发出去（车可能点不着，点提示条上的“通油”补一次）');
      if (unl && unl.ok === false) bad.push('解锁没成功');
      if (bad.length) {
        wx.showModal({ title: '洗车模式：部分没做成', content: bad.join('\n'), showCancel: false });
      }
      // 车机状态要等上报，隔几秒刷一次首页，提示条自己会亮
      [1500, 4000, 8000].forEach(function (ms) {
        setTimeout(function () {
          try { api.fetchStatus(); } catch (e) {}
          setTimeout(function () { try { if (cur === 'home' || cur === 'ble') { cur === 'home' ? viewHome() : viewBle(); } } catch (e2) {} }, 1200);
        }, ms);
      });
    });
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
        if (want) {
          // 不再等网络：点下去立刻变状态、立刻回首页，真正的下发在后台跑
          washLocalSet(true);
          wx.hideLoading();
          if (cur === 'home') viewHome(); else if (cur === 'ble') viewBle();
          wx.showToast({ title: '洗车模式已开，正在确认', icon: 'none', duration: 2200 });
          washEnableBg();
          return;
        }
        wx.showLoading({ title: '下发中…', mask: true });
        (api.washSet ? api.washSet(want) : Promise.reject(new Error('未支持'))).then(function (r) {
          var good = !!(r && r.ok);
          if (!good) throw new Error((r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线，指令没送到');
          if (!want) {
            washLocalSet(false);
            washWriteTag(false);
            return washAutoLockBack().then(function () { return { done: true }; });
          }
          // 原厂“修理厂模式”本身只管报警和自动上锁；之前搬走之前能用，是因为当时顺手带了两步：
          // ① 通油（防抢断油开着车怎么都点不着）② 解锁（洗车要开门）。搬进数字钥匙时被我删了，现在补回来，逐条报结果。
          // 四条指令互不依赖，一起并发下去：以前串着发要等 30 秒，现在按最慢那条算
          var oil = null, unl = null, alck = null, conf = null;
          var pwdReady = !!opPwd();
          var pwdAsk = pwdReady ? Promise.resolve() : new Promise(function (rs) {
            askInput('输入登录密码', '', function (v) {
              v = String(v || '').trim();
              if (v) { try { localStorage.setItem('kc_op_pwd', v); } catch (e) {} }
              rs();
            });
          });
          return pwdAsk.then(function () {
            return Promise.all([
              washAutoLockOff().catch(function () { return { ok: false, why: '异常' }; }),
              oilRestoreAskPromise().catch(function (e) { return { ok: false, why: (e && e.message) || '异常' }; }),
              api.control('unlock').then(function () { return { ok: true }; },
                function (e) { return { ok: false, why: (e && e.message) || '没应答' }; })
            ]);
          }).then(function (arr) {
            alck = arr[0]; oil = arr[1]; unl = arr[2];
            washLocalSet(true);
            try { conf = api.washState ? api.washState() : null; } catch (x) { conf = null; }
            if (conf === true) washWriteTag(true);
            // 状态位和 vcl_rep 要等车机回传，放后台补，不再让用户盯着 loading
            setTimeout(function () {
              try { api.fetchStatus(); } catch (eF) {}
              setTimeout(function () { try { if (cur === 'home') viewHome(); } catch (e6) {} }, 3000);
            }, 1500);
            return { done: false, conf: conf, oil: oil, unl: unl, alck: alck };
          });
        }).then(function (res) {
          wx.hideLoading();
          if (res && res.done) {
            wx.showModal({ title: '已退出洗车模式', content: '锁车与报警已恢复。', showCancel: false });
            if (cur === 'home') viewHome();
            return;
          }
          var lines = [];
          lines.push((res.oil && res.oil.ok)
            ? '✓ 通油：成功，防抢断油已放开，车能点火'
            : '✗ 通油：' + cleanErr((res.oil && res.oil.why) || '没发出去') + '（车可能点不着）');
          lines.push((res.unl && res.unl.ok)
            ? '✓ 解锁：成功，车门可随意开关'
            : '✗ 解锁：' + cleanErr((res.unl && res.unl.why) || '没应答'));
          if (res.alck) lines.push(res.alck.ok
            ? '✓ 行车自动落锁：已关掉，洗车时门不会被锁'
            : '✗ 行车自动落锁：' + cleanErr(res.alck.why || '') + '（门可能还是会自己锁）');
          var repBit = null, dRaw = '';
          try { repBit = api.dinfoBit ? api.dinfoBit(31, 4) : null; } catch (eBit) { repBit = null; }
          try { dRaw = api.dinfoRaw ? String(api.dinfoRaw() || '') : ''; } catch (eRaw) { dRaw = ''; }
          lines.push(repBit === true
            ? '✓ 车机已进入修理厂模式（dinfo 第31字节第4位 = 1）'
            : (repBit === false
              ? '✗ 车机没进修理厂模式（该位 = 0），已用“关自动落锁+解锁+通油”顶上'
              : '? 读不到车机 dinfo（车机休眠/离线）'));
          if (dRaw) lines.push('车机原始状态串：' + cleanErr(dRaw).slice(0, 60));
          else {
            try {
              var diag = (api.diagDevKeys ? api.diagDevKeys() : []).filter(function (x) {
                return /dinfo|vcl_rep|urole|drole|vst/i.test(x);
              }).slice(0, 6);
              if (diag.length) lines.push('状态字段：' + diag.join('，'));
              else if (api.diagDevKeys) lines.push('状态字段：服务器这次没给 dinfo/urole/drole，只有车况位图');
            } catch (eDg) {}
          }
          lines.push(res.conf === true
            ? '✓ 车机回报 vcl_rep：洗护中'
            : '? 车机没回报 vcl_rep（多半休眠/离线）');
          wx.showModal({
            title: '洗车模式：' + (res.conf === true ? '已开启' : '指令已下发'),
            content: lines.join('\n') + '\n\n洗完点这个卡片退出，恢复自动上锁和报警。',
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
    { k: 'fence', t: '电子围栏', s: '进出范围报警', i: 'set_gpssw.png' },
    { k: 'status', t: '车况状态', s: '电压 · 门窗 · 续航', i: 'car_side.png' },
    { k: 'maint', t: '保养进度', s: '机油 · 易损件 里程', i: 'mt_oil.png' },
    { k: 'track', t: '行驶轨迹', s: '查过去走过哪', i: 'q_sort.png' },
    { k: 'share', t: '钥匙分享', s: '分享给亲友用车', i: 'ctrl_auth.png' },
    { k: 'sync', t: '数据同步', s: '哪些在服务器 · 一键全拉', i: 'icon_task.png' },
    { k: 'video', t: '实时视频', s: '看车里画面', i: 'n_film.png' },
    { k: 'update', t: '检查更新', s: '在线升级到最新版', i: 'set_version.png' }
  ];

  var _autoTryAt = 0;
  /** 进首页后静默连一次“上次那台车机”，像原厂一样不用先去扫描页点（10 分钟最多试一次） */
  /** 把服务器下发的本车蓝牙身份（bt_name / btaddr）交给原生：
      原厂就是靠这个找车，换一台车名字和地址都变，不能写死。 */
  function pushTarget() {
    try {
      var m = wx.getStorageSync('kc_devmeta') || {};
      var nm = String(m.btName || '').trim();
      var mc = String(m.btMac || '').trim();
      var tid = String(m.tid || wx.getStorageSync('kc_tid') || wx.getStorageSync('kc_devid') || '').trim();
      // 只给了设备号也要下发：这台车机的广播名就是设备号，只拿 bt_name 是认不出它的
      if (!nm && !mc && !tid) return;
      // 换车/换账号：设备号变了就把上一台车的地址、推送标记全部作废，绝不拿老车的地址去连新车
      var forNow = tid + '|' + nm + '|' + mc;
      var forOld = cfg('kc_devmeta_for', '');
      if (forOld && tid && forOld.split('|')[0] && forOld.split('|')[0] !== tid) {
        try { var m2 = m; delete m2.btMac; wx.setStorageSync('kc_devmeta', m2); mc = ''; } catch (eC) {}
        try { wx.removeStorageSync('kc_lastble'); } catch (eC2) {}
        try { wx.setStorageSync('kc_blelast', '换车，已清上一台车的地址'); } catch (eC3) {}
      }
      cfgSet('kc_devmeta_for', forNow);
      if (window.__ble) window.__ble('target', { name: nm, mac: mc, key: String(m.btkey || ''), tid: tid });
    } catch (e) {}
  }

  function homeAutoConnectOnce() {
    // 默认开启（以前默认 '1'=已下线，所以打开 App 从来不自动连）
    if (cfg('kc_ble_off', '0') === '1') return;
    if (Date.now() - _autoTryAt < 25000) return;
    _autoTryAt = Date.now();
    // 一次性清掉历史里那条对不上的旧地址：留着它每次启动都先拿它去配，
    // 必弹“PIN 码或配对密钥不正确”。只保留和本机上次连成功地址一致的那条。
    try {
      var mm0 = wx.getStorageSync('kc_devmeta') || {};
      var lb0 = wx.getStorageSync('kc_lastble') || {};
      var keepId = String(lb0.deviceId || '').toUpperCase();
      if (mm0.btMac && keepId && String(mm0.btMac).toUpperCase() !== keepId) {
        mm0.btMac = '';
        wx.setStorageSync('kc_devmeta', mm0);
      }
    } catch (eFix) {}
    setTimeout(function () {
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (st.connected) return;
      if (st.available === false) return;   // 1.0.1781：系统蓝牙没开，别白试
      if (cfg('kc_bt_sw', '1') !== '1') return;
      // 先按“扫描/上次真机”去连（不拿服务器那串 MAC 硬去配——那串和实车不符，
      // 一配就弹“PIN 码或配对密钥不正确”）；连到真机后再补配对、并把正确 MAC 存回去
      try { autoConnectThenPair(3); } catch (e2) {}
    }, 600);
  }

  /** 自动连接：连不上先看系统里有没有配过这台车机，没配就先让系统配对，配完再连。
   *  原厂“一点进去就连上”靠的就是系统里那条配对记录；我们之前只会连、不会补配对，
   *  所以车机永远连不上，用户以为“不会自动连接”。 */
  function autoConnectThenPair(left) {
    var mm2 = {};
    try { mm2 = wx.getStorageSync('kc_devmeta') || {}; } catch (e10) {}
    // 第一轮只认“上次那台”（最快）；后面几轮放开全量扫描，否则一次没扫到就再也不动了
    var fast = left >= 3;
    var p = ble.autoConnect({ silent: true, onlyLast: fast, rounds: fast ? 1 : 2,
      scanMs: fast ? 2400 : 3200,
      ident: { tid: mm2.tid || '', btName: mm2.btName || '', btMac: mm2.btMac || '' } });
    if (!p || !p.then) return;
    p.then(function (r) {
      try {
        wx.setStorageSync('kc_blelast', 'autoConnect ' + (r && r.ok ? ('OK ' + (r.why || (r.local ? '本机记录' : '')) + ' ' + (r.deviceId || ''))
          : ('失败 ' + ((r && r.err) || '') + ' 剩' + left)));
      } catch (eBL) {}
      if (r && r.ok) {
        try {
          var mm3 = wx.getStorageSync('kc_devmeta') || {};
          if (r.deviceId && mm3.btMac !== r.deviceId) { mm3.btMac = r.deviceId; wx.setStorageSync('kc_devmeta', mm3); }
        } catch (e8) {}
        try { autoPairIfNeeded(); } catch (e) {}
        return;
      }
      if (left <= 0) return;
      var mac = '';
      try { mac = (ble.getState() || {}).deviceId || ''; } catch (e1) {}                       // 本次扫描到的真机
      if (!mac) { try { mac = ((wx.getStorageSync('kc_lastble') || {}).deviceId) || ''; } catch (e2) {} }
      if (!mac) { try { mac = ((wx.getStorageSync('kc_devmeta') || {}).btMac) || ''; } catch (e0) {} }
      // 真实 MAC 一旦拿到就写回设备信息：服务器给的那串和实车常不一样，存错了每次配对都判 reason=1
      if (mac) {
        try {
          var mm = wx.getStorageSync('kc_devmeta') || {};
          if (mm.btMac !== mac) { mm.btMac = mac; wx.setStorageSync('kc_devmeta', mm); }
        } catch (e9) {}
      }
      if (!mac) { setTimeout(function () { autoConnectThenPair(left - 1); }, 2500); return; }
      Promise.resolve(ble.bondStateOf(mac)).then(function (b) {
        var st = Number((b && b.state) || 0);
        if (st === 12) { setTimeout(function () { autoConnectThenPair(left - 1); }, 1200); return; }
        /* 车机不接受 App 自动发起的 createBond（系统一定回“该设备不允许配对”），原厂也不自动配。
           控车走应用层密钥握手（33/3A），不依赖 bond。这里只继续重试直连，配对留给用户手动点。 */
        setTimeout(function () { autoConnectThenPair(left - 1); }, 3000);
      }).catch(function () { setTimeout(function () { autoConnectThenPair(left - 1); }, 2000); });
    }).catch(function () {
      if (left > 0) setTimeout(function () { autoConnectThenPair(left - 1); }, 2000);
    });
  }

  /* ---------- 原厂式常驻自动连接（照 BluetoothControl.checkAutoConnect / checkAutoConnect2） ----------
     原厂只要没连上就一直在试：断开后由 BluetoothLeService 自动重连，外层还有 1 秒节流的 checkAutoConnect2。
     我们以前只在进首页试一次（25 秒节流），车不在范围内就再也不动了 —— 上车也不连。
     现在改成前台常驻轮询：每 8 秒判断一次，没连上就直连（上次/本车/服务器 MAC），连不上才扫描，失败逐步退避。 */
  var _kAutoGap = 10000, _kAutoAt = 0, _kAutoBusy = false, _kAutoRound = 0;

  function kcAutoTick() {
    try { if (document.hidden) return; } catch (e0) {}
    /* 1.0.1781：系统蓝牙关着就直接不进循环，别再每几秒去踢一次连接/扫描。 */
    try {
      var _ad0 = ble.getState() || {};
      if (_ad0.available === false) return;
    } catch (eAD) {}
    if (cfg('kc_bt_sw', '1') !== '1') return;
    if (cfg('kc_ble_off', '0') === '1') return;
    var st = {};
    try { st = ble.getState() || {}; } catch (e1) {}
    if (st.connected) { _kAutoGap = 10000; _kAutoRound = 0; return; }
    if (_kAutoBusy) return;
    if (Date.now() - _kAutoAt < _kAutoGap) return;
    _kAutoAt = Date.now();
    _kAutoBusy = true;
    var _t0 = Date.now();
    var mm = {};
    try { mm = wx.getStorageSync('kc_devmeta') || {}; } catch (e2) {}
    // 有原生通道时，扫描+连接全交给原生一条链路（原厂就是这个结构），网页只负责踢一脚。
    // 以前网页自己也开扫描器，两个扫描器抢广播，命中反而更慢。
    if (window.__ble && window.__yzStart) {
      Promise.resolve(window.__ble('kick', {})).then(function () {
        _kAutoBusy = false;
        _kAutoGap = 3000;
      }).catch(function () { _kAutoBusy = false; _kAutoGap = 3000; });
      return;
    }
    var full = (_kAutoRound % 3) === 2;          // 每三轮做一次全量扫描，平时先直连（最快）
    _kAutoRound++;
    Promise.resolve(ble.autoConnect({ silent: true, onlyLast: !full, rounds: full ? 2 : 1,
      scanMs: full ? 3000 : 2200,
      ident: { tid: mm.tid || '', btName: mm.btName || '', btMac: mm.btMac || '' } }))
      .then(function (r) {
        _kAutoBusy = false;
        if (r && r.ok) {
          _kAutoGap = 10000; _kAutoRound = 0;
          try { wx.setStorageSync('kc_blelast', '常驻 OK ' + (r.why || (r.local ? '本机记录' : '扫描')) + ' ' + (r.deviceId || '') + ' 用时' + ((Date.now() - _t0) / 1000).toFixed(1) + 's ' + new Date().toLocaleTimeString()); } catch (e3) {}
          try { if (r.deviceId) { var m2 = wx.getStorageSync('kc_devmeta') || {}; if (m2.btMac !== r.deviceId) { m2.btMac = r.deviceId; wx.setStorageSync('kc_devmeta', m2); } } } catch (e4) {}
        } else {
          try { wx.setStorageSync('kc_blelast', '常驻 失败 ' + ((r && r.err) || '') + ' 用时' + ((Date.now() - _t0) / 1000).toFixed(1) + 's ' + new Date().toLocaleTimeString()); } catch (e5) {}
          _kAutoGap = Math.min(_kAutoGap + 5000, 30000);   // 退避：10s → 15s → 20s … 最多 30s
        }
      })
      .catch(function () { _kAutoBusy = false; _kAutoGap = Math.min(_kAutoGap + 5000, 30000); });
  }

  try { setInterval(kcAutoTick, 8000); } catch (eKT) {}

  /* 原生链路状态变化 → 界面立刻跟着变（原厂界面读常驻 Service，永远同步）。
     以前原生自己连上/断开，网页完全不知道：扫描页一直“未连接”，首页一直“车机未连接”，
     常驻轮询还每 8 秒去踢一次扫描 —— 用户看到的就是“半天连不上、跟原厂差很远”。 */
  var _kLinkAt = 0, _kLinkOn = null;
  window.__kcLink = function (on, ready, mac, name) {
    try {
      if (on) { _kAutoAt = 0; _kAutoGap = 10000; _kAutoRound = 0; }
      var changed = (_kLinkOn !== !!on);
      _kLinkOn = !!on;
      var now = Date.now();
      if (!changed && now - _kLinkAt < 800) return;
      _kLinkAt = now;
      try { if (cur === 'scan') viewScan(); } catch (e1) {}
      try { if (cur === 'home' && typeof refreshHomeBadge === 'function') refreshHomeBadge(); } catch (e2) {}
    } catch (e) {}
  };
  try {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { _kAutoAt = 0; _kAutoGap = 10000; setTimeout(kcAutoTick, 800); }
    });
  } catch (eKV) {}

  // 老版本把 kc_ble_off 存成了 '1'（用户点过一次“关闭蓝牙”就永久生效），
  // 只改代码里的默认值没用——手机里存着 '1' 照样不自动连。这里一次性迁回“打开 App 自动连”。
  try {
    if (wx.getStorageSync('kc_auto_v2') !== '1') {
      wx.setStorageSync('kc_ble_off', '0');
      wx.setStorageSync('kc_bt_sw', '1');
      wx.setStorageSync('kc_auto_v2', '1');
    }
  } catch (e) {}

  var _autoPairTry = 0;
  /** 原厂是连上就自动配对：这里只在“已连接且系统没配对”时自动走一次配对流程 */
  function autoPairIfNeeded() {
    /* 已关闭自动配对：实车验证车机会拒（“该设备不允许配对”），且会打断正在进行的连接。
       手动配对入口保留在「数字钥匙」页，那条会先发 3F010000 让车机进配对模式再 bond。 */
    return;
    if (Date.now() - _autoPairTry < 120000) return;
    _autoPairTry = Date.now();
    var st = {};
    try { st = ble.getState() || {}; } catch (e) {}
    if (!st.connected || !st.deviceId) return;
    Promise.resolve(ble.bondStateOf(st.deviceId)).then(function (r) {
      if (Number(r && r.state) === 12) return;   // 已经是系统配对设备，什么都不做
      setTimeout(function () {
        Promise.resolve(window.__yzState ? window.__yzState() : {}).then(function (ys) {
          if (!Number(ys && ys.hs)) return;   // 还没握手，别弹那些提示，等下一轮
          /* 静默，不弹提示 */
          pairCmdOnly();
        }).catch(function () {});
      }, 1500);
    }).catch(function () {});
  }

  function viewHome() {
    try { pullModelTag(); } catch (eP2) {}
    try { healPlateToCar(); } catch (ePl) {}
    try { healModelTag(); } catch (eH) {}
    pushTarget();
    homeAutoConnectOnce();
    setTimeout(function () { try { syncNotifyGuard(); } catch (e) {} }, 600);
    setTimeout(function () { try { reportDiag('home'); } catch (e) {} }, 700);
    setTimeout(function () { try { syncMT(); } catch (e) {} }, 900);
    setTimeout(function () { try { avatarPushIfNeeded(); } catch (e) {} }, 1200);
    setTimeout(function () { try { checkUpdateUI(true); } catch (eU) {} }, 6000);
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var bt = ble.getState() || {};
    var v = voltOf(), t = tempOf();
    var rv = rangeView(d, live);
    var rng = rv.v;
    var rngStale = rv.stale;
    var sTxt = statusText(d, live);
    var bits = stateBits() || {};
    // 蓝牙已经连上、车机也在发 69 状态帧：门/尾门只信车机，绝不再拿服务器旧缓存画门
    var bleFresh = !!(bt && bt.connected && bt.vst && String(bt.vst).length >= 16);
    var lockedForDoor = null;
    if (bits && bits.locked !== undefined && bits.locked !== '') lockedForDoor = String(bits.locked) === '1';
    else if (!bleFresh && live.locked !== undefined && live.locked !== null) lockedForDoor = on1(live.locked);
    // 刚按过开锁/上锁（90 秒内）：高亮跟着这次操作走，别被服务器那份延迟回包立刻改回反状态，
    // 否则点“开锁”后两个键看着都像上锁
    // 灯光：车机 69 帧 byte0 0x40=大灯、0x80=小灯
    var lg = ligState();
    var lgBig = !!lg.big;
    var lgSml = !!lg.sml;
    var cl = {
      dorLF: steadyOn(on1(bits.dorLF) || (!bleFresh && on1(live.doorLF)), 'lf'),
      dorRF: steadyOn(on1(bits.dorRF) || (!bleFresh && on1(live.doorRF)), 'rf'),
      dorLB: steadyOn(on1(bits.dorLB) || (!bleFresh && on1(live.doorLB)), 'lb'),
      dorRB: steadyOn(on1(bits.dorRB) || (!bleFresh && on1(live.doorRB)), 'rb'),
      trunk: steadyOn(on1(bits.trunk) || (!bleFresh && on1(live.trunk)), 'tr'),
      trunkRaw: on1(bits.trunk) || (!bleFresh && on1(live.trunk)),
      wndLF: false,
      wndRF: false,
      wndLB: false,
      wndRB: false,
      wndTop: false
    };
    // 上锁不等于关门：门层只认车机 69 帧/校准位，绝不因为“按了锁”就把四个门画成关
    // 车窗：逐窗真值优先，只有“有窗开”总位时不指名是哪个窗
    // （原来按配置把整排都画成开，主驾窗一开就误报右前，用户实测过）
    var wcfg = winCfg();
    var wnd = wndInfo(live, bits, wcfg);
    cl.wndLF = wnd.lf; cl.wndRF = wnd.rf; cl.wndLB = wnd.lb; cl.wndRB = wnd.rb; cl.wndTop = wnd.top;
    cl.wndGeneric = wnd.generic;
    // 蓝牙通道刚执行完：车模立刻跟着动（原厂蓝牙发完指令车模当场变，不等后台）
    if (bleOv.at && Date.now() - bleOv.at < 8000) {
      if (bleOv.locked === true) {
        // 车机没回“已锁”就绝不写“已锁”：按了锁只是发出指令，锁没锁只认车机
      } else if (bleOv.locked === false) {
        // 开锁 ≠ 开门：原厂开锁只解锁，不点亮门层。这里绝不能再把前门画成“已开”
        if (sTxt === '车门已锁' || sTxt === '车辆已锁') sTxt = '车门未锁';
      }
      if (bleOv.trunk !== null) {
        cl.trunk = !!bleOv.trunk;
        cl.trunkRaw = !!bleOv.trunk;
      }
      // 点一次开窗就把四个窗全画成开，用户实测“只有一个窗动了，手动关也不跟着变”。
      // 车窗一律以车机 69 帧 / 校准位为准，不再按“刚按过按钮”预亮
    }
    var opList = openTxt(cl);
    var bad = /已开|未锁|未关|偏低|异常/.test(sTxt + ' ' + opList.join(' '));
    var cls = bad ? 'warn' : '';
    var conn = bt.connected;
    var lockedNow = null;
    if (bits && bits.locked !== undefined && bits.locked !== '') lockedNow = String(bits.locked) === '1';
    else if (live.locked !== undefined && live.locked !== null) lockedNow = on1(live.locked);
    // 刚操作过的这段时间，锁键高亮以这次操作为准（避免点完开关立刻跳回去）；
    // 但“车门未锁”这类车况文字仍用真实状态，别把没锁说成锁、或把锁了说成没锁
    var realLocked = lockedNow;
    if (realLocked === null && /未锁|已解锁/.test(sTxt)) realLocked = false;
    if (realLocked === null && /已锁|上锁/.test(sTxt)) realLocked = true;
    var wndAny = cl.wndLF || cl.wndRF || cl.wndLB || cl.wndRB || cl.wndTop || cl.wndGeneric;
    var engOn = (bleFresh && bits.eng !== undefined) ? (bits.eng === '1') : (on1(live.eng) || !!(bits && bits.eng === '1'));
    /* 1.0.1761：车模灯光跟随启动状态 —— 发动机一着，车头车尾四个角上的灯跟着亮；一熄火就灭。
       车机自己报了示宽灯（小灯）开着时，熄火了也照样亮着，两不冲突。 */
    var lgEng = !!engOn;
  // 洗车模式：车机那位（urole 0x052）经常回不来，操作事实以本机记录为准，
  // 车机明确回了“开”就顺便把本机记录补成开，避免重装后显示错。
    var engNow = engOn;
    // 一行 5 个，和原厂一样：车门 / 尾门 / 引擎 / 车窗 / 寻车
    var quickAll = [
      { k: 'unlock', t: '开锁', i: 'q_unlock.png', on: lockedNow === false },
      { k: 'lock', t: '上锁', i: 'q_lock.png', on: lockedNow === true },
      { k: 'trunk', t: '尾门', i: 'q_trunk.png', on: cl.trunk },
      { k: 'engine', t: '引擎', i: 'q_start.png', on: engNow },
      { k: 'window', t: '车窗', i: 'q_window.png', on: wndAny },
      { k: 'find', t: '寻车', i: 'q_horn.png', on: false }
    ];
    // 用户自定义排序：kc_quick_order 存 key 的顺序，没存的按默认补在后面
    var qkOrder = String(cfg('kc_quick_order', '') || '').split(',');
    var quick = quickAll.slice().sort(function (a, b) {
      var ia = qkOrder.indexOf(a.k), ib = qkOrder.indexOf(b.k);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });
    if (lockedNow === null) lockedNow = realLocked;
    // 按 key 定位，别用排序后的下标：用户自定义排序后 quick[1]/quick[2] 可能是尾门和引擎，
    // 之前这里按下标写，未锁时反而把“上锁”点亮、把尾门点灭，看着就像两个键都成了上锁
    quick.forEach(function (q) {
      if (q.k === 'unlock') q.on = (lockedNow === false);
      else if (q.k === 'lock') q.on = (lockedNow === true);
    });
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
        hmc('ble', btCardIc(bt.connected), '数字钥匙',
          '<div class="hm-d">' + (bt.connected ? '智能解闭锁已开启' : '远程遥控已可用 · 近场钥匙待开通') + '</div>',
          '<span class="hm-bt' + (bt.connected ? ' on' : '') + '">' + HM_BT + '</span>'),
        hmc('share', LINE_ICONS.share, '钥匙分享',
          '<div class="hm-d">临时借给朋友、同事</div>' +
          '<div class="hm-plus-row"><span class="hm-plus">＋</span></div>' +
          '<div class="hm-d2">到期自动收回</div>', '', 'soft'),
        hmc('status', LINE_ICONS.status, '车况详情',
          '<div class="hm-d">' + esc(condTxt) + '</div>'),
        hmc('track', LINE_ICONS.chart, '驾驶统计',
          '<div class="hm-mid">' + HM_WAVE + '</div>' +
          '<div class="hm-big">' + mile + '<em>km</em></div>')
      ].join('');

      var right = [
        hmc('ac', LINE_ICONS.air, '空调设置',
          '<div class="hm-temp-b">' + (tp === null ? 'HI' : tp) + '<em>' + (tp === null ? '' : '℃') + '</em></div>' +
          '<div class="hm-foot2"><span class="hm-d2">空调温度</span><span class="hm-pw">' + LINE_ICONS.power + '</span></div>', '', 'soft'),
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
          '<div class="ava" id="ava">' + avatarHtml() + '</div>' +
        '</div>' +
      '</div>' +


      '<div class="car-row">' +
      '<div class="stat-side">' +
        '<div class="si-hi" id="rngTap"><div class="si-hi-k">续航里程</div><div class="si-hi-v">' +
          (rng === null || rng === 0 ? '—' : Math.round(rng)) + '<em>km</em></div></div>' +
        '<div class="si"><div class="si-k">电压</div><div class="si-v">' + (v === null ? '—' : v.toFixed(1) + 'V') + '</div></div>' +
        '<div class="si"><div class="si-k">车内温度</div><div class="si-v">' + (t === null ? '—' : t + '℃') + '</div></div>' +
        '<div class="si"><div class="si-k">最后上报</div><div class="si-v">' +
          esc(bleFresh && bt.st69 && bt.st69.at
            ? hhmm(bt.st69.at)
            : (String(d.lastReport || '').slice(11, 16) || '—')) + '</div></div>' +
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
        '<img class="lig' + (lgBig ? ' on' : '') + '" src="images/car2/lig_big.png">' +
        '<img class="lig' + (lgSml ? ' on' : '') + '" src="images/car2/lig_sml.png">' +
        '<img class="lig eng' + (lgEng ? ' on' : '') + '" src="images/car2/lig_eng.png">' +
        '<img class="lig engr' + (lgEng ? ' on' : '') + '" src="images/car2/lig_eng_r.png">' +
      '</div></div></div>' +

      (washOnNow() ? '<div class="wash-tip" id="washTip">' +
        '<div class="wt-l"><b>洗车模式已开启</b>' +
        '<span>自动上锁和报警已暂停，车门、尾箱可以随意开关。洗完点这里退出。</span></div>' +
        '<div class="wt-b" id="washOilBtn">通油</div><div class="wt-b" id="washExitBtn">退出</div></div>' : '') +
      '<div class="sec-title sec-row"><span>快捷控制</span>' +
        '<span class="qk-right">' +
        '<span class="eng-state' + (engOn ? ' on' : '') + '"><i></i>' +
        (engOn ? '发动机已启动' : '车辆已熄火') + '</span>' +
        '</span></div><div class="quick-grid">' +
      quick.map(function (q) {
        var ar = isArmed(q.k);
        /* 1.0.1721：按真实状态亮红 —— 已解锁亮“开锁”、已锁亮“上锁”、尾门开亮“尾门”、
           发动机着亮“引擎”、有窗开亮“车窗”；没动作的保持原来的灰色。 */
        return '<button class="quick' + (ar ? ' armed' : '') + (q.on ? ' st' : '') + '" data-k="' + q.k + '">' +
          '<i class="qm"><img src="images/icons/' + q.i + '"></i>' +
          '<span>' + (ar ? esc(armText(q.k)) : q.t) + '</span></button>';
      }).join('') +
      '<button class="quick ord" id="qkOrdBtn" type="button">' +
      '<i class="qm"><img src="images/icons/q_order.png"></i>' +
      '<span>排序</span></button>' +
      '</div>' +

      '<div class="sec-title" style="margin-top:18px;display:flex;justify-content:space-between">' +
      '<span>常用功能</span></div>' +
      '<div class="hm-wrap" id="hGrid">' + fnCards() + '</div></div>';

    var wtip = document.getElementById('washTip');
    if (wtip) wtip.addEventListener('click', function (e) { e.stopPropagation(); });
    var wob = document.getElementById('washOilBtn');
    if (wob) wob.addEventListener('click', function (e) {
      e.stopPropagation();
      wx.showLoading({ title: '通油中…', mask: true });
      oilRestoreAsk().then(function (r) {
        wx.hideLoading();
        wx.showModal({ title: r && r.ok ? '已通油' : '通油没成功',
          content: r && r.ok ? '防抢断油已放开，车可以点火了。' : cleanErr((r && r.why) || '没发出去'), showCancel: false });
      });
    });
    var web = document.getElementById('washExitBtn');
    if (web) web.addEventListener('click', function (e) { e.stopPropagation(); washToggleFlow(); });

    var qob = document.getElementById('qkOrdBtn');
    if (qob) qob.addEventListener('click', function (e) { e.stopPropagation(); openQuickOrder(); });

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
      if (denySub('没有权限：车牌只有车主能改')) return;
      editPlate(plateGood(plateOf(d)) ? plateOf(d) : '', function () { viewHome(); });
    });
    var mt = document.getElementById('modelTap');
    if (mt) mt.addEventListener('click', function () {
      if (denySub('没有权限：车型只有车主能改')) return;
      go('userinfo');
    });
    // 还原快捷控制的横向滚动位置（重绘不会跳回第一个）
    var qg = root.querySelector('.quick-grid');
    if (qg) {
      var keepX = (QK_SCROLL === null) ? Number(cfg('kc_quick_scroll', '0') || 0) : QK_SCROLL;
      if (keepX > 0) {
        qg.scrollLeft = keepX;
        setTimeout(function () { try { qg.scrollLeft = keepX; } catch (e) {} }, 60);
      }
      qg.addEventListener('scroll', function () {
        QK_SCROLL = qg.scrollLeft;
        try { cfgSet('kc_quick_scroll', String(Math.round(qg.scrollLeft))); } catch (e) {}
      }, { passive: true });
    }
    bindCarColor(root.querySelector('.car-stage'));
    if (carHue() !== null) applyTintMatrix(carHue(), carLight());
    root.querySelectorAll('.quick').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.__lp) { b.__lp = 0; return; }
        var k = b.getAttribute('data-k');
      if (!k || k === 'order') return;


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
          var s1old = s1 ? s1.textContent : '';
          if (s1) s1.textContent = '发送中…';
          setTimeout(function () { b.classList.remove('sending'); }, 1500);
          // 看门狗：成功/失败都会各自刷新界面，但只要有一次没刷到，这里把文字复原，
          // 免得按钮永远停在“发送中…”，让人以为指令还卡着（1548 截图就是这个）
          setTimeout(function () {
            try {
              var bb2 = root.querySelector('.quick[data-k="' + k + '"] span');
              if (bb2 && bb2.textContent === '发送中…') {
                bb2.textContent = (k === 'engine') ? (((api.liveCar() || {}).eng === '1') ? '熄火' : '启动')
                  : (k === 'trunk' ? (trunkOpenNow() ? '关尾箱' : '开尾箱') : s1old);
              }
            } catch (eW) {}
          }, 9000);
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
        var mm = b.getAttribute('data-m');
        if (mm === 'addwidget') {
          // 四种卡片让用户自己挑，挑完直接钉到桌面
          wx.showActionSheet({
            itemList: ['大卡（车况 + 控车按钮）', '窄条（一行状态）', '方块（紧凑状态）', '空调（温度控制）'],
            success: function (r) {
              var kinds = ['big', 'line', 'square', 'ac'];
              var kd = kinds[r.tapIndex] || 'big';
              try {
                if (window.AndroidUi && AndroidUi.pinWidget) { AndroidUi.pinWidget(kd); return; }
              } catch (e2) {}
              try { wx.showModal({ title: '提示', content: '长按桌面空白 → 小组件 → 智谷车联', showCancel: false }); } catch (e3) {}
            }
          });
          return;
        }
        doMenu(mm);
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

  /** 就地输密码弹窗：输完直接返回密码，不跳登录页（返回 null = 取消） */
  function pwdAskMid(title, content, okTxt) {
    return new Promise(function (resolve) {
      var m = document.createElement('div');
      m.className = 'cf-mask';
      m.innerHTML = '<div class="cf-box">' +
        '<div class="cf-ic">!</div>' +
        '<div class="cf-t">' + title + '</div>' +
        '<div class="cf-c">' + content + '</div>' +
        '<input class="cf-pwd" type="password" placeholder="输入密码" autocomplete="off" ' +
        'style="margin:4px 0 14px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;' +
        'font-size:16px;width:100%;box-sizing:border-box;outline:none;background:var(--soft);color:var(--txt)">' +
        '<div class="cf-btns"><button class="cf-no">取消</button><button class="cf-ok">' + (okTxt || '确定') + '</button></div>' +
        '</div>';
      document.body.appendChild(m);
      requestAnimationFrame(function () { m.classList.add('in'); });
      var inp = m.querySelector('.cf-pwd');
      setTimeout(function () { try { inp.focus(); } catch (e) {} }, 220);
      function done(v) {
        m.classList.remove('in');
        setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 180);
        resolve(v);
      }
      m.querySelector('.cf-no').addEventListener('click', function () { done(null); });
      m.querySelector('.cf-ok').addEventListener('click', function () {
        var v = String(inp.value || '').trim();
        if (!v) { inp.focus(); return; }
        done(v);
      });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') m.querySelector('.cf-ok').click(); });
      m.addEventListener('click', function (ev) { if (ev.target === m) done(null); });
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
      try { avatarRestore(); } catch (eAV2) {}
      try { avatarSyncAll(); } catch (eAV3) {}
      try { api.fetchStatus(true).catch(function () {}); } catch (e) {}
      wx.showToast({ title: '已切到 ' + a.name, icon: 'success' });
      setTimeout(function () { go('home'); }, 300);
    }).catch(function () {
      wx.hideLoading();
      try { wx.setStorageSync('kc_last_account', a.name); } catch (e) {}
      try { api.clearAuto(); } catch (e) {}
      if (a.tried) {
        wx.showToast({ title: '密码不对，或这个账号不允许登录', icon: 'none', duration: 2500 });
        return;
      }
      // 本机没存过这个账号的密码：当场输一次就切，不再跳登录页
      pwdAskMid('切换到这个账号', '本机没存它的密码，输一次就能切过去，以后点一下就直接切。', '切换').then(function (pw) {
        if (pw) acctSwitch({ name: a.name, pwd: pw, uid: a.uid, tid: a.tid, tried: 1 });
      });
    });
  }

  // ---------- 指令通道：蓝牙连着就走本地 BLE，绝不再落到 www.zxy268.com ----------
  // 以前是 bt.connected && bt.ready 才走蓝牙，握手没成 / 链路掉了就掉进网络分支，
  // 免登录蓝牙模式下根本没有会话，wx.request 必然报 “Unable to resolve host”。
  function bleSt() {
    try {
      var st = ble.getState() || {};
      // 网页刷新后 state 里可能还是“没连上”，但原生链路其实好好连着 —— 问一次原生，别误判
      if (!st.connected && window.AndroidBle && AndroidBle.linkInfo) {
        try {
          var li = JSON.parse(String(AndroidBle.linkInfo() || '{}'));
          if (li && Number(li.connected)) {
            st.connected = true; st.native = true;
            if (Number(li.hs)) st.ready = true;
            try { st.locked = Number(li.locked); st.eng = Number(li.eng); } catch (e3) {}
          }
        } catch (e2) {}
      }
      return st;
    } catch (e) { return {}; }
  }
  /** 把“点了哪个键/走哪条通道/最后成没成”写进同一份蓝牙日志：用户一贴日志就能定位 */
  function uiTapLog(t) {
    try { if (window.AndroidBle && AndroidBle.uiLog) AndroidBle.uiLog(String(t)); } catch (e) {}
  }
  var BLE_KEY = {
    unlock: 'unlock', lock: 'lock',
    trunk: 'trunk', trunkClose: 'trunkClose',
    windowClose: 'windowClose', windowOpen: 'windowOpen',
    find: 'find', engineOn: 'engineOn', engineOff: 'engineOff'
  };
  /** 网络到底通不通：蓝牙免登录模式下没有会话，一律算“不通” */
  function netUsable() {
    try { if (typeof navigator !== 'undefined' && navigator.onLine === false) return false; } catch (e) {}
    return true;
  }
  /** 把 “request:fail Unable to resolve host…” 这种技术报错翻成人话 */
  function cleanErr(m) {
    var t = String(m || '');
    if (/Unable to resolve host|No address associated|request:fail/i.test(t)) {
      return '手机没网（域名解析不到），蓝牙也没握上手。靠近车、点右上角蓝牙图标重连，或连上网络再来';
    }
    if (/timeout|超时|notify|not connected|断开/i.test(t)) return '蓝牙链路断了，点右上角蓝牙图标重连再试';
    return t;
  }

  /** 蓝牙这条不通时的网络兜底：服务器隧道下发，车机联网就能执行 */
  function netFallback(k) {
    return api.control(k).then(function (r) {
      if (r && r.ok === false) throw new Error((r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '服务器拒绝');
      return { via: 'net', r: r };
    });
  }

  /** 通道偏好：auto=自动（蓝牙优先、失败回落网络）| ble=只用蓝牙 | net=只用网络 */
  // 界面不提供通道选择，但默认必须是“双通道”：蓝牙连着就走蓝牙，蓝牙没成再走网络；
  // 之前写死 net 会导致手机没网时直接弹“已设定为只用网络”，明明蓝牙就在旁边也不用
  function chanPref() {
    // 免登录蓝牙模式、或系统里只剩蓝牙这条能用的路时，只能走蓝牙
    try { if (bleOnly() && bleSt().connected) return 'ble'; } catch (e) {}
    // 链路连着但握手还没通（车机常要 3~10 秒）：这时候死等蓝牙就是“反应慢”的来源，
    // 交给 auto 分支先去走网络，蓝牙在后台补握手，握好了下一单自动变蓝牙
    return 'auto';
  }
  function bleReadyNow() {
    try { var st = bleSt(); return !!(st && st.connected && st.ready); } catch (e) { return false; }
  }
  function chanName() { return '自动'; }

  /** 统一下发：按通道设置走。设定为只用蓝牙/只用网络时绝不偷偷换通道，
   *  失败就把原因说清楚，由用户决定要不要切（自动模式才回落） */
  function sendCmd(bleKey, netKey) {
    var st = bleSt();
    var pref = chanPref();
    uiTapLog('sendCmd ' + bleKey + '/' + netKey + ' pref=' + pref
      + ' conn=' + (st.connected ? 1 : 0) + ' ready=' + (st.ready ? 1 : 0)
      + ' hs=' + (bleReadyNow() ? 1 : 0) + ' native=' + (st.native ? 1 : 0));
    if (pref === 'ble') {
      if (!st.connected) return Promise.reject(new Error('已设定为只用蓝牙，但车机还没连上；点右上角蓝牙图标连上再操作'));
      if (!bleKey) return Promise.reject(new Error('这条指令蓝牙通道发不了'));
      return ble.control(bleKey).then(function () { return { via: 'ble' }; })
        .catch(function (e) { throw new Error('蓝牙通道没成：' + cleanErr((e && e.message) || '没回包')); });
    }
    if (pref === 'net') {
      if (!netUsable()) return Promise.reject(new Error('已设定为只用网络，但手机没网或没登录会话'));
      return (api.control(netKey || bleKey)).then(function (r) {
        if (r && r.ok === false) throw new Error((r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '服务器拒绝');
        return { via: 'net', r: r };
      }).catch(function (e) { throw new Error('网络通道没成：' + cleanErr((e && e.message) || '没应答')); });
    }
    if (st.connected) {
      if (!bleKey) return Promise.reject(new Error('这条指令蓝牙通道发不了，得车机在线才能下发'));
      // 以前这里是「没握手就先走网络」，结果网络那条要等车机 4G 回包（30~45 秒），
      // 站在车边明明蓝牙连着，点了却一直停在「发送中…」。改成双通道的真正顺序：
      // 蓝牙连着就先蓝牙（握手不通 5 秒内会抛错），失败了再交给网络。
      if (false && !bleReadyNow() && netUsable()) {
        return (api.control(netKey || bleKey)).then(function (r0) {
          if (r0 && r0.ok === false) throw new Error((r0.sysHead && (r0.sysHead.ret_msg || r0.sysHead.ret_code)) || '服务器拒绝');
          return { via: 'net', r: r0 };
        }).catch(function (e0) {
          return ble.control(bleKey).then(function () { return { via: 'ble' }; })
            .catch(function (e1) { throw new Error('网络没成（' + cleanErr((e0 && e0.message) || '没应答') + '）；蓝牙也没成（' + cleanErr((e1 && e1.message) || '没回包') + '）'); });
        });
      }
      // 已经握手：链路在就走蓝牙
      return ble.control(bleKey).then(function () { return { via: 'ble' }; })
        .catch(function (e1) {
          var m1 = (e1 && e1.message) || '蓝牙没回包';
          // 蓝牙失败的原因必须让用户看见，否则会以为“已经发走了”，其实只是悄悄改走了网络
          if (!netUsable()) {
            throw new Error('蓝牙没成（' + cleanErr(m1) + '）');
          }
          return netFallback(netKey || bleKey).then(function (r) {
            return r;
          }).catch(function (e2) {
            throw new Error('蓝牙没成（' + cleanErr(m1) + '）；服务器也' + cleanErr((e2 && e2.message) || '没应答'));
          });
        });
    }
    if (!netUsable()) throw new Error('手机没网，车机也没连上蓝牙，先靠近车连蓝牙再操作');
    var noSess = false;
    try { noSess = api.hasSession ? !api.hasSession() : false; } catch (es) {}
    if (bleOnly() && noSess) throw new Error('现在是免登录蓝牙模式，没登录就发不了网络指令。点右上角蓝牙图标连上车机再点，或登录后再用');
    return (api.control(netKey || bleKey)).then(function (r) { return { via: 'net', r: r }; });
  }

  // 断油（防抢）开着，车怎么都点不着；洗车模式/启动前要把它放通
  function oilCutOn() {
    try { var v = extVal('303141'); return v === 1 || v === '1'; } catch (e) { return false; }
  }
  /** 本机存着的登录密码，原厂 303141/303142 的 txnvar.paswd（操作密码）就是它 */
  function opPwd() {
    try {
      var a = api.getAuto ? api.getAuto() : null;
      if (a && a.pwd) return String(a.pwd);
    } catch (e) {}
    try { return String(localStorage.getItem('kc_op_pwd') || ''); } catch (e2) { return ''; }
  }
  /** 车机若不认修理厂模式(303143)，唯一能让洗车时“不自动落锁”的办法就是把行车自动落锁关掉 */
  /** 并发用：有密码就直接发通油，没有密码就跳过（弹框那条由调用方先处理） */
  function oilRestoreAskPromise() {
    var pwd = opPwd();
    if (!pwd) return Promise.resolve({ ok: false, why: '没输密码，通油没发' });
    return oilRestore(pwd);
  }

  function washAutoLockOff() {
    var prev = null;
    try { var r = api.readSettings() || {}; prev = r.autolock; } catch (e) {}
    try { localStorage.setItem('kc_wash_lockprev', prev === null || prev === undefined ? '?' : (prev ? '1' : '0')); } catch (e2) {}
    if (prev === false) return Promise.resolve({ ok: true, already: true });
    return api.setSetting('autolock', false).then(function (r) {
      return { ok: !!(r && r.ok), why: (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没回应' };
    }, function (e) { return { ok: false, why: (e && e.message) || '发不出去' }; });
  }
  function washAutoLockBack() {
    var p = '';
    try { p = String(localStorage.getItem('kc_wash_lockprev') || ''); } catch (e) {}
    if (p !== '1') return Promise.resolve();
    return api.setSetting('autolock', true).catch(function () {});
  }

  /** 没存密码就现场问一次（通油要“操作密码”，不发这个车就一直断油） */
  function oilRestoreAsk() {
    return new Promise(function (res) {
      var go = function (pwd) {
        oilRestore(pwd).then(res, function (e) { res({ ok: false, why: (e && e.message) || '异常' }); });
      };
      if (opPwd()) return go(opPwd());
      askInput('输入登录密码', '', function (v) {
        v = String(v || '').trim();
        if (!v) { res({ ok: false, why: '没输密码，通油没发' }); return; }
        try { localStorage.setItem('kc_op_pwd', v); } catch (e) {}
        go(v);
      });
    });
  }

  function oilRestore(pwdIn) {
    var pwd = pwdIn || opPwd();
    if (!pwd) {
      return Promise.resolve({ ok: false, why: '本机没存账号密码，没法发“通油”' });
    }
    var body = { operator: '1' };
    var tid = extTid();
    if (tid) body.tid = tid;
    body['303142'] = '1';
    try { body.paswd = api.sha1(pwd).toUpperCase(); } catch (e) {}
    return api.call('303142', body, { timeout: 8000 }).then(function (r) {
      return { ok: !!(r && r.ok), why: (r && r.sysHead && (r.sysHead.ret_msg || r.sysHead.ret_code)) || '车机没在线' };
    });
  }

  async function doQuick(k) {
    var _st0 = bleSt();
    uiTapLog('tap ' + k + ' conn=' + (_st0.connected ? 1 : 0) + ' ready=' + (_st0.ready ? 1 : 0) + ' native=' + (_st0.native ? 1 : 0));
    if (busy) {
      // 上一次还没回来：12 秒还没结束就当它死了，别让一颗卡住的指令把整排按钮冻住
      if (Date.now() - busyAt > 12000) { busy = false; }
      else {
        uiTapLog('busy 里丢掉 ' + k);
        try { wx.showToast({ title: '上一条还在发，稍等', icon: 'none', duration: 1200 }); } catch (e) {}
        return;
      }
    }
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
    // 洗车模式会让车机停自动上锁也常连带给车机“暂停启动”的错觉；实测点了启动没反应。
    // 要启动就先把洗车模式退干净、油路放开、车解锁，别让用户以为车坏了。
    if (k === 'engine' && !eng && washOnNow()) {
      var okOut = await confirmMid('洗车模式下启动不了', '检测到洗车模式还开着，车机会拒绝启动。\n要启动得先退出洗车模式（退出后自动上锁和报警恢复，洗完再开一次）。', '退出并启动');
      if (!okOut) return;
      wx.showLoading({ title: '退出洗车模式…', mask: true });
      try { if (api.washSet) await api.washSet(false); } catch (e1) {}
      washLocalSet(false);
      try { await oilRestoreAsk(); } catch (e2) {}
      try { await api.control('unlock'); } catch (e3) {}
      wx.hideLoading();
      try { await api.fetchStatus(); } catch (e4) {}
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
    // 门还开着就点锁：车机本来就不会执行（原厂一样），以前这里先画成“已上锁”才让人以为锁了
    if (nkey === 'lock' || nkey === 'lockCar') {
      var nb = stateBits() || {};
      var btNow = bleSt() || {};
      var doorOpen = false;
      var doorTxt = '车门';
      if (btNow.connected && btNow.vst) {
        doorOpen = !!(on1(nb.dorLF) || on1(nb.dorRF) || on1(nb.dorLB) || on1(nb.dorRB));
      } else {
        /* 1.0.1720：这条提示原来只在蓝牙连着时才判断，没连蓝牙就直接发上锁，
           车机锁不上 → 界面显示“已锁”，下一秒又跳回“车门未锁”，看着像来回弹。
           现在蓝牙没连也用网络那一份门状态判断，并且把是哪扇门说出来。 */
        try {
          var ddL = (api.getStatus().data) || {};
          var _dn = [];
          if (ddL.dorLF || ddL.doorLF) _dn.push('左前门');
          if (ddL.dorRF || ddL.doorRF) _dn.push('右前门');
          if (ddL.dorLB || ddL.doorLB) _dn.push('左后门');
          if (ddL.dorRB || ddL.doorRB) _dn.push('右后门');
          if (_dn.length) { doorOpen = true; doorTxt = _dn.join('、'); }
        } catch (eDL) {}
      }
      if (doorOpen) {
        wx.showToast({ title: doorTxt + '还没关，车机不会上锁', icon: 'none', duration: 3000 });
        setTimeout(refreshHome, 800);
        return;
      }
    }
    busy = true; busyAt = Date.now();
    try {
      wx.showLoading({ title: '发送中…', mask: true });
      // 蓝牙在手就让原生直接发：网页不再等 Promise、不再有 busy 假死和 15 秒干等
      if (st.connected && window.AndroidBle && AndroidBle.quickTry) {
        var viaNative = '0';
        try { viaNative = String(AndroidBle.quickTry(bkey) || '0'); } catch (eN) {}
        if (viaNative === '1') {
          uiTapLog('native 接管 ' + k);
          try { wx.hideLoading(); } catch (eH) {}
          busy = false;
          var ovN = { unlock: { locked: false }, lock: { locked: true }, trunk: { trunk: true },
            trunkOpen: { trunk: true }, trunkClose: { trunk: false }, engineOn: { eng: true }, engineOff: { eng: false } }[nkey] || {};
          Object.keys(ovN).forEach(function (kk) { bleOv[kk] = ovN[kk]; });
          bleOv.at = Date.now();
          setTimeout(refreshHome, 1500);
          setTimeout(function () { try { if (api.fetchStatus) api.fetchStatus().catch(function () {}); } catch (eF) {} }, 3500);
          setTimeout(refreshHome, 4500);
          return;
        }
      }
      // 15 秒硬超时：蓝牙/网络任何一条卡住都不许把界面锁死（busy 卡住=所有按钮点了都没反应）
      var r = await Promise.race([sendCmd(bkey, nkey), new Promise(function (_, rj) {
        setTimeout(function () { rj(new Error('15 秒没有任何回应')); }, 15000);
      })]);
      uiTapLog('ok ' + k + ' via=' + ((r && r.via) || '?'));
      wx.hideLoading();
      // 不管走蓝牙还是网络，成功就先把两个锁键的高亮切到这次操作，别等服务器 30 秒才改
      var ovMap = { unlock: { locked: false }, lock: { locked: true },
        trunk: { trunk: true }, trunkOpen: { trunk: true }, trunkClose: { trunk: false },
        windowOpen: { wnd: true }, windowClose: { wnd: false },
        engineOn: { eng: true }, engineOff: { eng: false } };
      var ov = ovMap[nkey] || {};
      Object.keys(ov).forEach(function (kk) { bleOv[kk] = ov[kk]; });
      bleOv.at = Date.now();
      // 成功后不再弹横条提示，安静刷新就行
      setTimeout(refreshHome, 1200);
      // 3 秒后再拉一次车机真值：锁没锁以车机为准，防“界面说已锁、车其实没锁”
      setTimeout(function () {
        try { if (api.fetchStatus) api.fetchStatus().catch(function () {}); } catch (eF) {}
        try { setTimeout(refreshHome, 1500); } catch (eR) {}
      }, 3000);
      setTimeout(refreshHome, 45000);
    } catch (e) {
      try { clearTimeout(tWait); } catch (e9) {}
      wx.hideLoading();
      var raw = (e && e.message) || '发送失败';
      var msg = cleanErr(raw);
      uiTapLog('fail ' + k + ' -> ' + raw);

      if (/握手|配对/.test(String(raw || '') + String(msg || ''))) {
        var pin2 = '';
        try { pin2 = ble.autoPin ? ble.autoPin() : ''; } catch (e3) {}
        wx.showModal({
          title: '要先在系统蓝牙里配对',
          content: '车机是加密蓝牙，手机没跟它配对时它会直接把指令丢掉（所以“连上了却没反应”）。\n\n1. 点“去配对”，打开手机蓝牙设置\n2. 找到车机那台（名字是 6~8 位数字）点“配对”\n3. 配对码 ' + (pin2 || '005529') + '\n\n配好回这里再点一次控车。\n若系统提示“该设备不允许配对”，说明车机配对位被原厂 App 或旧手机占满，需先在原厂 App 解绑这台车。',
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
      content: '车机是加密蓝牙，手机没跟它配对时，它收到指令会直接丢掉（所以显示“连上了却没反应”）。\n\n1. 点“去配对”，打开手机蓝牙设置\n2. 找到车机那台（名字是 6~8 位数字），点“配对”\n3. 配对码 ' + (pin || '005529') + '\n\n配好后回这里再点一次控车。\n\n如果系统仍提示“该设备不允许配对”，说明车机的配对位被原厂 App 或旧手机占满了，要先在原厂 App 里把这台车解绑。',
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

  /** 车窗存在性：某块窗的位“出现过 0”（车机明确报过关着）才算这台车真有这块窗。
      后窗/天窗如果是常亮死位（永远 1、从来不回 0），就当作没有，界面上不显示。 */
  var _wndExistMemo = null;
  function wndExist() {
    if (_wndExistMemo) return _wndExistMemo;
    var o = {};
    try { o = JSON.parse(cfg('kc_wndexist', '') || '{}') || {}; } catch (e) { o = {}; }
    if (typeof o !== 'object' || o instanceof Array) o = {};
    _wndExistMemo = o;
    return _wndExistMemo;
  }
  function markWndExist(bits) {
    if (!bits) return;
    var kk = { lf: 'wndLF', rf: 'wndRF', lb: 'wndLB', rb: 'wndRB', top: 'wndTop' };
    var o = wndExist(), dirty = false;
    Object.keys(kk).forEach(function (k) {
      var v = bits[kk[k]];
      if (v === '0' && o[k] !== 1) { o[k] = 1; dirty = true; }
    });
    if (dirty) { try { cfgSet('kc_wndexist', JSON.stringify(o)); } catch (e) {} }
  }
  function wndExistReset() {
    _wndExistMemo = {};
    try { cfgSet('kc_wndexist', ''); } catch (e) {}
  }

  // ---------- 车灯状态：位图里认位 ----------
  /** 登记过的车灯位：{ big: 位号, sml: 位号 }；没登记就按原厂默认 byte0 的 0x40 / 0x80 */
  var _ligMapMemo = null;
  function ligMap() {
    if (_ligMapMemo) return _ligMapMemo;
    var o = {};
    try { o = JSON.parse(cfg('kc_ligbit', '') || '{}') || {}; } catch (e) { o = {}; }
    if (typeof o !== 'object' || o instanceof Array) o = {};
    _ligMapMemo = o;
    return _ligMapMemo;
  }
  function ligMapSet(o) {
    _ligMapMemo = o || {};
    try { cfgSet('kc_ligbit', o ? JSON.stringify(o) : ''); } catch (e) {}
  }
  /** 登记项归一化：只认 {b:字节号, n:位号}，老格式（绝对位号数字）作废，避免错位 */
  function ligEntry(e) {
    if (!e || typeof e !== 'object') return null;
    var b = Number(e.b), n = Number(e.n);
    if (!isFinite(b) || !isFinite(n) || b < 0 || n < 0 || n > 7) return null;
    return { b: b, n: n };
  }
  function ligMapText(o) {
    var a = [];
    var bg = ligEntry(o && o.big), sm = ligEntry(o && o.sml);
    if (bg) a.push('大灯 第' + (bg.b + 1) + ' 字节第' + bg.n + ' 位');
    if (sm) a.push('小灯 第' + (sm.b + 1) + ' 字节第' + sm.n + ' 位');
    return a.length ? a.join('、') : '没登记（按默认位读）';
  }
  /** 读某字节某位；读不到（状态字太短）返回 null */
  function ligBitOf(vst, e) {
    var it = ligEntry(e);
    if (!vst || !it) return null;
    var hex = String(vst).replace(/[^0-9a-fA-F]/g, '');
    if (hex.length < (it.b + 1) * 2) return null;
    var by = parseInt(hex.substr(it.b * 2, 2), 16);
    if (isNaN(by)) return null;
    return (by & (1 << it.n)) ? true : false;
  }
  /** 车灯开关真值：登记过就按登记的字节+位读，没登记用默认解析 */
  function ligState() {
    var bits = {};
    try { bits = stateBits() || {}; } catch (e) { bits = {}; }
    var mp = ligMap();
    var vst = curVst();
    var out = { big: bits.ligBig === '1', sml: bits.ligSml === '1' };
    var bb = ligBitOf(vst, mp.big), ss = ligBitOf(vst, mp.sml);
    if (bb !== null) out.big = bb;
    if (ss !== null) out.sml = ss;
    return out;
  }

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
    // 前排两窗学两块，四窗学四块，四窗+天窗才连天窗一起学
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
    else renderCurrent();
  }

  /** 隐藏入口：长按「车窗配置」卡片才出现的高级工具（普通用户看不到） */
  function wndTools() {
    wx.showActionSheet({
      itemList: ['校准车窗（按实车学一遍）', '清除校准数据'],
      success: function (r) {
        if (r.tapIndex === 0) { wndLearn(); return; }
        wndMapSet(null);
        wx.showToast({ title: '已清除', icon: 'none' });
        renderCurrent();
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

  // ---------- 快捷控制自定义排序 ----------
  // 快捷控制一排 5 个，第 6 个往后要横向滑动看；界面每次刷新会重建 DOM，
  // 不把 scrollLeft 记住就会“自动回退到第一个”，这里存一份，渲染后还原
  var QK_SCROLL = null;
  var QK_DEF = [
    { k: 'unlock', t: '开锁', i: 'q_unlock.png' },
    { k: 'lock', t: '上锁', i: 'q_lock.png' },
    { k: 'trunk', t: '尾门', i: 'q_trunk.png' },
    { k: 'engine', t: '引擎', i: 'q_start.png' },
    { k: 'window', t: '车窗', i: 'q_window.png' },
    { k: 'find', t: '寻车', i: 'q_horn.png' }
  ];
  function qkCurrent() {
    var order = String(cfg('kc_quick_order', '') || '').split(',');
    var list = QK_DEF.slice();
    list.sort(function (a, b) {
      var ia = order.indexOf(a.k), ib = order.indexOf(b.k);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });
    return list;
  }
  function openQuickOrder() {
    var prev = document.getElementById('qkoMask');
    if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
    var list = qkCurrent();
    var mask = document.createElement('div');
    mask.id = 'qkoMask';
    mask.className = 'qko-mask';
    mask.innerHTML = '<div class="qko-box">' +
      '<div class="qko-h"><b>快捷控制排序</b><div class="qko-sub">点箭头换位置，从左到右就是首页上的顺序</div></div>' +
      '<div class="qko-list" id="qkoList"></div>' +
      '<div class="qko-f"><button type="button" class="qko-r" id="qkoReset">恢复默认</button>' +
      '<button type="button" class="qko-s" id="qkoSave">完成</button></div></div>';
    document.body.appendChild(mask);
    function paint() {
      var h = '';
      for (var i = 0; i < list.length; i++) {
        h += '<div class="qko-row">' +
          '<i class="qko-ic"><img src="images/icons/' + list[i].i + '"></i>' +
          '<span class="qko-n">' + esc(list[i].t) + '</span>' +
          '<button type="button" class="qko-mv" data-i="' + i + '" data-d="-1">←</button>' +
          '<button type="button" class="qko-mv" data-i="' + i + '" data-d="1">→</button></div>';
      }
      document.getElementById('qkoList').innerHTML = h;
      var btns = document.querySelectorAll('#qkoList .qko-mv');
      for (var m = 0; m < btns.length; m++) {
        var idx = parseInt(btns[m].getAttribute('data-i'), 10), dd = parseInt(btns[m].getAttribute('data-d'), 10);
        if ((dd === -1 && idx === 0) || (dd === 1 && idx === list.length - 1)) btns[m].setAttribute('disabled', 'disabled');
      }
    }
    paint();
    mask.addEventListener('click', function (ev) {
      var el = ev.target;
      if (el === mask) { mask.parentNode.removeChild(mask); return; }
      var cls = String(el.className || '');
      if (cls.indexOf('qko-mv') >= 0) {
        var i = parseInt(el.getAttribute('data-i'), 10), d = parseInt(el.getAttribute('data-d'), 10), j = i + d;
        if (j >= 0 && j < list.length) {
          var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
          try { vibr(12); } catch (e0) {}
          paint();
        }
        return;
      }
      if (el.id === 'qkoReset') { list = QK_DEF.slice(); paint(); return; }
      if (el.id === 'qkoSave') {
        var keys = [];
        for (var q = 0; q < list.length; q++) keys.push(list[q].k);
        cfgSet('kc_quick_order', keys.join(','));
        mask.parentNode.removeChild(mask);
        renderCurrent();
      }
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
      '<div style="padding:16px 16px 0"><button id="wndLearn" style="width:100%;height:48px;border:none;border-radius:12px;background:var(--pri);color:var(--onpri);font-size:16px;font-weight:600">按实车校准一遍</button></div>' +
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
          wndMapSet(null); wndExistReset();
          wx.showToast({ title: '已清除', icon: 'none' });
          if (cur === 'wincfg') viewWincfg();
        }
      });
    });
  }

  /** 车灯位识别：让用户开灯关灯一次，程序自己看 byte0 哪一位跟着变 */
  var _ligRun = false;
  function viewLigLearn() {
    var mp = ligMap();
    var v = curVst();
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车灯状态识别', '') +
      '<div style="margin:14px 16px 0;font-size:13px;line-height:1.7;color:#5a6a7e">' +
        '车机状态字里车灯占两位，不同车型不一定落在同一处，所以让程序自己认一次：<br>' +
        '① 点下面的按钮开始；② 把车灯打到 ON（或 AUTO 让它亮起来）等 8 秒；③ 再关掉。<br>' +
        '程序看开头这笔状态字里哪一位跟着动，动的那一位就是这台车的车灯位。' +
      '</div>' +
      '<div class="rows" style="margin-top:12px">' +
        '<div class="row"><span class="k">当前状态字</span><span class="v" style="font-family:monospace;font-size:13px">' + (v || '未读到') + '</span></div>' +
        '<div class="row"><span class="k">已登记</span><span class="v">' + esc(ligMapText(mp)) + '</span></div>' +
      '</div>' +
      '<div style="padding:16px 16px 0"><button id="ligGo" style="width:100%;height:48px;border:none;border-radius:12px;background:var(--pri);color:var(--onpri);font-size:16px;font-weight:600">开始识别（约 24 秒）</button></div>' +
      (Object.keys(mp).length ? '<div style="padding:10px 16px 0"><button id="ligClr" style="width:100%;height:44px;border:none;border-radius:12px;background:transparent;color:#e05555;font-size:14px">清除灯光登记</button></div>' : '') +
      '<div style="height:40px"></div></div>';
    var g = document.getElementById('ligGo');
    if (g) g.addEventListener('click', function () { ligLearnRun(); });
    var c = document.getElementById('ligClr');
    if (c) c.addEventListener('click', function () {
      ligMapSet(null);
      wx.showToast({ title: '已清除', icon: 'none' });
      viewLigLearn();
    });
  }

  async function ligLearnRun() {
    if (_ligRun) return;
    if (!curVst()) {
      wx.showModal({ title: '车机还没上报状态', content: '先回首页等车况刷出来（或连上车机），再来识别。', showCancel: false });
      return;
    }
    var ok = await confirmMid('开始识别车灯位', '开始后 24 秒内完成：前 12 秒把车灯打开（ON 或 AUTO 点亮），后 12 秒关到 OFF。中途切走也没关系，回来会在页面上告诉你结果。', '开始');
    if (!ok) return;
    _ligRun = true;
    var seen0 = {}, seen1 = {}, cnt = {};
    var samples = 24;
    for (var i = 0; i < samples; i++) {
      try { wx.showLoading({ title: (i < 10 ? '现在把车灯打开…' : '现在把车灯关掉…') + ' 剩 ' + (samples - i) + ' 秒', mask: true }); } catch (e) {}
      if (!bleOnly()) { try { await api.fetchStatus(); } catch (e) {} }
      var v = curVst();
      if (v && v.length >= 2) {
        var b0 = parseInt(v.substr(0, 2), 16);
        if (!isNaN(b0)) {
          for (var nb = 0; nb < 8; nb++) {
            var isOn = (b0 & (1 << nb)) ? 1 : 0;
            if (isOn) seen1[nb] = 1; else seen0[nb] = 1;
            cnt[nb] = (cnt[nb] || 0) + 1;
          }
        }
      }
      await new Promise(function (r) { setTimeout(r, 1000); });
    }
    try { wx.hideLoading(); } catch (e) {}
    _ligRun = false;
    var cand = [];
    Object.keys(cnt).forEach(function (k) {
      var nb = Number(k);
      if (seen0[k] && seen1[k]) cand.push(nb);   // 只记 byte0 内的位号，跟状态字长度无关
    });
    if (!cand.length) {
      wx.showModal({
        title: '没认到车灯位',
        content: '这 24 秒里状态字第 1 字节的八位一次都没动。可能是灯没真点亮，也可能这台车不把车灯写进状态字。\n再试一次时把钥匙打到 ON，确认灯真的亮着。',
        showCancel: false, confirmText: '知道了'
      });
      ligBack();
      return;
    }
    if (cand.length === 1) {
      var one = cand[0];
      wx.showModal({
        title: '认到第 1 字节第 ' + one + ' 位在动',
        content: '开灯时这一位变 1、关灯回到 0。把它登记成这台车的车灯位？',
        confirmText: '登记',
        success: function (r) {
          if (!r.confirm) { ligBack(); return; }
          var mp = ligMap(); mp.big = { b: 0, n: one }; ligMapSet(mp);
          wx.showToast({ title: '已登记', icon: 'success' });
          ligBack();
        }
      });
      return;
    }
    var list = cand.slice(0, 5).map(function (n) { return '第 1 字节第 ' + n + ' 位也在动'; });
    wx.showActionSheet({
      itemList: list,
      success: function (r) {
        var bit = cand[r.tapIndex];
        wx.showActionSheet({
          itemList: ['登记为大灯', '登记为小灯'],
          success: function (r2) {
            var mp = ligMap();
            var e = { b: 0, n: bit };
            if (r2.tapIndex === 0) mp.big = e; else mp.sml = e;
            ligMapSet(mp);
            wx.showToast({ title: '已登记', icon: 'success' });
            ligBack();
          },
          fail: function () { ligBack(); }
        });
      },
      fail: function () { ligBack(); }
    });
  }

  /** 识别结束只刷新识别页本身；用户已经切走就不去抢页面 */
  function ligBack() { if (cur === 'liglearn') viewLigLearn(); }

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
        '<span style="color:#5f6e85">' + x.t + '</span> ' + x.from + ' → ' + x.to +
        '<div style="color:#2f7cf6;margin-top:3px">' + x.txt + '</div></div>';
    }).join('') : '<div style="padding:14px 0;font-size:12px;color:#5f6e85">还没检测到变化。现在去降一块窗（比如左后窗），这里应该几秒内冒出一条。</div>';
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
      '<div style="padding:16px 16px 0"><button id="wndWatchStop" style="width:100%;height:46px;border:none;border-radius:12px;background:var(--soft);color:var(--pri);font-size:15px">停止观察</button></div>' +
      '<div style="margin:14px 20px 0;font-size:12px;line-height:1.7;color:#60708a">操作顺序：先把窗全关 → 只降左后窗 → 等 10 秒 → 只降右后窗 → 等 10 秒。看记录里出现的是不是“第X位 0→1”。</div>' +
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
        renderCurrent();
      }
    });
  }

  // ===== 更多控制：原厂 40 条 303 码里首页还没露面的功能，全部走 control()
  // control() 本身就是双通道：蓝牙连着且握手过先发本地 303 帧，失败自动转服务器
  var MORE_ITEMS = [
    { t: '开灯', code: '303147', sub: '前大灯开 · 走服务器' },
    { t: '关灯', code: '303148', sub: '前大灯关 · 走服务器' },
    { t: '空气净化 开', code: '303210', extra: { delay: 0 }, sub: '3B · 立即启动' },
    { t: '空气净化 关', code: '303211', sub: '3B 通道' },
    { t: '主驾座椅加热', code: '303167', extra: { idx: 1 }, sub: '3C 9301 · 1 号座' },
    { t: '副驾座椅加热', code: '303167', extra: { idx: 2 }, sub: '3C 9301 · 2 号座' },
    { t: '主驾座椅通风', code: '303168', extra: { idx: 1 }, sub: '3C 9302 · 1 号座' },
    { t: '副驾座椅通风', code: '303168', extra: { idx: 2 }, sub: '3C 9302 · 2 号座' },
    { t: 'PKE 感应上锁', code: '303112', sub: '39 · 靠近落锁' },
    { t: 'PKE 感应解锁', code: '303117', sub: '39 · 靠近解锁' },
    { t: '蓝牙配对', code: '303457', sub: '3F 010000' },
    { t: '30℃ 启动', code: '303121', extra: { '303410': '1E', '303413': '1E' }, sub: '带温控启动' }
  ];

  function moreRun(it, btn) {
    btn.disabled = true;
    wx.showLoading({ title: '发送中…', mask: true });
    Promise.resolve(api.control(it.code, it.extra || {})).then(function (r) {
      wx.hideLoading();
      var via = (r && r.via === 'ble') ? '蓝牙' : '网络';
      try { vibr(15); } catch (e0) {}
      wx.showToast({ title: it.t + ' 已发 · ' + via, icon: 'none', duration: 2000 });
    }).catch(function (e) {
      wx.hideLoading();
      var m = (e && e.message) || '没应答';
      wx.showToast({ title: it.t + ' 失败：' + cleanErr(m), icon: 'none', duration: 3200 });
    }).then(function () { btn.disabled = false; });
  }

  function openMoreCtl() {
    var st = bleSt();
    var tip = st.connected ? '蓝牙已连，优先走蓝牙' : '蓝牙未连，直接走服务器';
    var btns = MORE_ITEMS.map(function (it, i) {
      return '<button class="mc-btn" data-i="' + i + '">' +
        '<span class="mc-t">' + esc(it.t) + '</span>' +
        (it.sub ? '<span class="mc-s">' + esc(it.sub) + '</span>' : '') + '</button>';
    }).join('');
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">更多控制</div>' +
      '<div style="font-size:12px;color:#5f6e85;margin-bottom:10px">' + esc(tip) + '　·　' +
      MORE_ITEMS.length + ' 项原厂指令，蓝牙 / 网络双通道</div>' +
      '<div class="mc-grid">' + btns + '</div>' +
      '<div class="cf-btns" style="margin-top:14px"><button class="cf-no">关闭</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) m.remove(); });
    m.querySelector('.cf-no').addEventListener('click', function () { m.remove(); });
    var grid = m.querySelector('.mc-grid');
    Array.prototype.forEach.call(grid.querySelectorAll('.mc-btn'), function (b) {
      b.addEventListener('click', function () {
        var it = MORE_ITEMS[Number(b.getAttribute('data-i'))];
        if (it) moreRun(it, b);
      });
    });
  }

  function doMenu(m) {
    if (m === 'more') return openMoreCtl();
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

  // 车机帧一到就重画：原来只能等轮询，开门后要好几秒界面才动，体感就是“反应慢”
  try {
    var _last69At = 0;
    if (ble.onState) ble.onState(function (s) {
      var at = s && s.st69 && s.st69.at;
      if (!at || at === _last69At) return;
      _last69At = at;
      if (cur === 'home' || cur === 'status') {
        _bleSig = '';
        // 放到下一帧动画里画，避免和车机连续帧抢主线程；车况页只重画车况，别画成首页
        try { (window.requestAnimationFrame || setTimeout)(function () {
          try { if (cur === 'status') viewStatus(); else viewHome(); } catch (e3) {}
        }); } catch (e2) {}
      }
    });
  } catch (e69) {}

  /* 进 App / 回前台：自己把蓝牙链路拉起来并握手，不用用户点任何按钮。
     之前首页只在“配对成功后”“车机不回状态帧时”才重连，正常进 App 根本不发起连接，
     所以系统蓝牙里明明连着 设备号，App 里还是灰的。 */
  var _linkAt = 0, _linkN = 0, _linking = false, _bondPollAt = 0;
  function ensureBleLink(why) {
    var st = {};
    try { st = (ble.getState && ble.getState()) || {}; } catch (e0) { return; }
    if (st.connected && st.ready) { _linkAt = 0; _linkN = 0; return; }
    if (_linking) return;
    var now = Date.now();
    if (now - _linkAt < 15000) return;      // 15 秒内不重复扫，省电
    if (_linkN >= 4) return;                // 累计最多 4 次，失败就先停，别一直空扫
    _linkAt = now; _linkN += 1; _linking = true;
    var meta = {};
    try { meta = wx.getStorageSync('kc_devmeta') || {}; } catch (e2) {}
    var p = null;
    try {
      p = ble.autoConnect({ silent: true, onlyLast: true,
        ident: { tid: meta.tid || '', btName: meta.btName || '', btMac: meta.btMac || '' } });
    } catch (e3) { _linking = false; return; }
    Promise.resolve(p).then(function (r) {
      _linking = false;
      if (r && r.ok) {
        _linkN = 0; _linkAt = Date.now();
        try { if (cur === 'home') viewHome(); } catch (e4) {}
        try { autoBondOnce(); } catch (e5) {}
      }
    }).catch(function () { _linking = false; });
  }

  /** 配对码：服务器下发的 btkey（kc_devmeta.btkey）后 6 位，本车就是 005529 */
  function bondPin6() {
    try {
      var m = wx.getStorageSync('kc_devmeta') || {};
      var k = String(m.btkey || '').replace(/[^0-9A-Fa-f]/g, '');
      if (k.length >= 6) return k.slice(-6);
    } catch (e) {}
    return '005529';
  }

  /* 系统配对放在握手之后：链路 33/3A 已经通了，再让手机系统把车机记成“已配对”。
     系统里本来就有这台车 → 什么都不做；车机拒过一次 → 24 小时内不再自动弹系统配对框。 */
  function autoBondOnce() {
    if (!window.__bondDevice || !window.__bondState) return;
    var st = {};
    try { st = ble.getState() || {}; } catch (e) {}
    // 只有在“已连上且握手完成”之后才配系统，符合“先握手没问题、再去嫌记到系统里”
    if (!(st.connected && st.ready)) return;
    var meta0 = {};
    try { meta0 = wx.getStorageSync('kc_devmeta') || {}; } catch (eM) {}
    var mac = String(st.deviceId || meta0.btMac || '').toUpperCase();
    if (mac.length !== 17) return;
    var KEY = 'kc_autobond_' + mac.toUpperCase();
    var v = null;
    try { v = wx.getStorageSync(KEY); } catch (e1) {}
    if (v === 'ok') return;
    var n = Number(v || 0);
    if (n && Date.now() - n < 300000) return;  // 自动配对失败后 5 分钟内不再自动弹系统框，避免反复“不允许配对”
    try { wx.setStorageSync(KEY, String(Date.now())); } catch (e2) {}
    window.__bondState(mac).then(function (r) {
      if (Number(r && r.state) === 12) { try { wx.setStorageSync(KEY, 'ok'); } catch (e3) {} return; }
      window.__bondDevice(mac, bondPin6()).then(function () {
        try { wx.setStorageSync(KEY, 'ok'); } catch (e4) {}
        // 配对过程会把 GATT 先断开，配完再把链路拉回来、重新握手
        setTimeout(function () {
          _linkAt = 0; _linkN = 0; _linking = false;
          try { ensureBleLink('afterBond'); } catch (e6) {}
        }, 1500);
      }).catch(function () {});
    }).catch(function () {});
  }

  // 从桌面卡片点进来 / 从后台切回前台：立刻刷一次，不用等 30 秒轮询
  window.__resume = function () {
    try { homeTick = 0; } catch (e) {}
    try { ensureBleLink('resume'); } catch (eL) {}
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
    try { ensureBleLink('home'); } catch (eL2) {}
    try {
      if (Date.now() - _bondPollAt > 10000) { _bondPollAt = Date.now(); autoBondOnce(); }
    } catch (eL3) {}
    var bsNow = (ble.getState ? ble.getState() : {}) || {};
    var netDown = false;
    try {
      netDown = (typeof navigator !== 'undefined' && navigator.onLine === false) || !api.hasSession();
    } catch (eN0) { netDown = !api.hasSession(); }
    // 蓝牙模式：没有账号，数据全从车机蓝牙来，状态变了才重画，不做无谓刷新
    // 另有账号但断网/没会话时，也别停摆：蓝牙连着就用车机状态把页面顶上
    if (bleOnly() || (bsNow.connected && netDown)) {
      var bs = bsNow;
      // 催帧：车机醒着就每 2.5 秒点一次名（只读空调帧），让它持续上报，
      // 而不是攒够变化才发。只在前台、首页/车况页时跑，不常驻后台。
      if (bs.connected && bs.ready && !document.hidden) {
        if (Date.now() - (refreshHome._pumpAt || 0) > 1000) {
          refreshHome._pumpAt = Date.now();
          try { if (ble.queryAir) ble.queryAir(); } catch (eP0) {}
        }
      }
      // 车机连上却一直不给 69 状态帧：静默重连一次。车机每次重新建连都会先补一帧初始状态，
      // 这是目前唯一能“让车机自己把状态吐出来”的无损手段（不发明文帧、不动车门）。
      var freshBt = !!(bs.connected && bs.vst && String(bs.vst).length >= 16);
      if (bs.connected && !freshBt && !blePending &&
          Date.now() - (refreshHome._reAt || 0) > 60000 && (refreshHome._reN || 0) < 5) {
        refreshHome._reAt = Date.now();
        refreshHome._reN = (refreshHome._reN || 0) + 1;
        // 先打招呼：发一条只读的空调帧（303433 = 3E 01），不动任何执行器，
        // 车机收到 3A 请求后常会顺手把当前状态（69）一起推上来
        try { if (ble.queryAir) ble.queryAir(); } catch (eQ) {}
        // 第 3 次还不回，就静默重连一次（重连后车机通常会补一帧初始状态）
        if (refreshHome._reN === 3) {
          try { ble.autoConnect({ silent: true, onlyLast: true }).catch(function () {}); } catch (eR) {}
        }
      }
      var arr = bs.air || {};
      var sig = [bs.connected, bs.connected ? bs.ready : false, bs.locked, bs.window, bs.trunk, bs.vst, bs.volt, bs.inTemp, bs.frames, arr.on, arr.temp, arr.fan].join('|');
      if (sig !== _bleSig) {
        _bleSig = sig;
        // 车况页别再画成首页，否则每秒刷一次会在“车况”和“主页”之间来回跳
        if (cur === 'status') { try { viewStatus(); } catch (eS1) {} } else { viewHome(); }
      }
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
      // 网络卡住时最多等 8 秒，别让首页跟着一起卡死（蓝牙连着时更不该等）
      await Promise.race([
        api.fetchStatus(),
        new Promise(function (r) { setTimeout(r, 8000); })
      ]);
      renderCurrent();
      pushWidgetData();
      // 每分钟顺手把票据补交给原生一次：网页这边刷新正常，卡片/守护就不该断
      if (!refreshHome._nAt || Date.now() - refreshHome._nAt > 60000) {
        refreshHome._nAt = Date.now();
        try { syncNotifyGuard(); } catch (eN) {}
      }
    } catch (e) {
      // 网络没成：车机蓝牙在，就立刻用车机状态重画，别停在旧画面等 45 秒超时
      if (bsNow && bsNow.connected) {
        _bleSig = '';
        try { if (cur === 'status') viewStatus(); else viewHome(); } catch (e1) {}
      }
    }
    homeBusy = false;
    homeTick++;
    /* 1.0.1718：车门/车窗这种“车里人手动开关”的状态，只有车机自己知道，
       后台缓存不催就一直停在几十秒前 —— 用户看到的就是“门都开了，车模红的半天不出来”。
       原来这里只发 203180 催取，但催回来的新值没再取一次列表，界面还是旧的。
       现在：催完立刻补一次列表再画；车在用时 2 秒一催，熄火时 10 秒一催。 */
    var _engOn = false;
    try {
      var _dd0 = (api.getStatus().data) || {};
      _engOn = !!(_dd0.eng || _dd0.engine || (_dd0.lloc && _dd0.lloc.eng));
    } catch (eE0) {}
    /* 1.0.1719：开门是车里人手里的动作，App 无从预判，只能等车机上报。
       原来“催一次、等它回、再取一次”是串行的，一趟往返就吃掉两三秒。
       现在改成并行：每秒发一次催取、0.6 秒后立刻取列表，两条线不互相等。 */
    /* 1.0.1720：上一版“每秒催一次”是错的 —— api.getCarState() 内部要串四次取数、
       还带 1 秒和 1.5 秒两次等待，一趟就是 3~4 秒。每秒发一次等于叠罗汉，
       几个回合同时在写本地状态，锁车后就会“已锁 → 未锁 → 已锁”来回跳。
       现在：催取改成同一时刻只允许一个在跑，跑完才算下一轮；车在用时 3 秒催一次。
       界面依旧每秒读一次缓存（主循环），催取只负责让后台尽快去问车机。 */
    var _csGap = _engOn ? 3 : 15;
    if ((homeTick === 1 || homeTick % _csGap === 0) && (cur === 'home' || cur === 'status') && !refreshHome._csBusy) {
      refreshHome._csBusy = true;
      var _csDone = function () { refreshHome._csBusy = false; };
      /* 1.0.1779：看门狗。以前这一趟只要有一个请求没返回，_csBusy 就永远是 true，
         203180 从此再也不发，门/锁状态就永久停在最后一次拿到的旧值上。 */
      var _csWd = setTimeout(function () { try { _csDone(); } catch (e) {} }, 30000);
      try {
        Promise.resolve(api.getCarState()).then(function () {
          clearTimeout(_csWd); _csDone();
          refreshHome._stAt = Date.now();
          try { renderCurrent(); } catch (eC2) {}
        }).catch(function () { clearTimeout(_csWd); _csDone(); });
      } catch (eC0) { clearTimeout(_csWd); _csDone(); }
    }
    /* 1.0.1779：车况（门/锁/窗）也单独一条线，每 20 秒催车机上报一次，自带超时。
       实测发现：平台缓存里的 lloc.vst 只有车机重新上报才会更新，光取列表永远拿不到新门状态。 */
    if ((cur === 'home' || cur === 'status') && !refreshHome._stBusy &&
        (!refreshHome._stAt || Date.now() - refreshHome._stAt >= 20000)) {
      refreshHome._stAt = Date.now();
      refreshHome._stBusy = true;
      var _stWd = setTimeout(function () { refreshHome._stBusy = false; }, 20000);
      var _stEnd = function () { clearTimeout(_stWd); refreshHome._stBusy = false; };
      try {
        Promise.resolve(api.wakeCarState()).then(function () {
          _stEnd();
          try { renderCurrent(); } catch (eSC) {}
        }).catch(_stEnd);
      } catch (eSC0) { _stEnd(); }
    }
    /* 1.0.1778：续航单独一条线，每 10 秒直接问 203100（车机真值），拿到就重画。
       以前只靠 getCarState 里顺带取，那一步的返回值会被后面的整份覆盖冲掉。 */
    if ((homeTick === 1 || !refreshHome._rAt || Date.now() - refreshHome._rAt >= 10000) && (cur === 'home' || cur === 'status')) {
      refreshHome._rAt = Date.now();
      try {
        Promise.resolve(api.fetchExtras(['203100'])).then(function () {
          try { renderCurrent(); } catch (eR) {}
        }).catch(function () {});
      } catch (eR0) {}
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

  /** iOS 桌面小组件的按钮：走深链 kongche://cmd?c=lock 进来，这里转成同一套快捷控车 */
  window.__wgCmd = function (c) {
    try {
      var k = String(c || '');
      if (k === 'start' || k === 'stop') k = 'engine';
      if (k === 'winclose' || k === 'windowClose') k = 'winclose';
      doQuick(k);
    } catch (e) {}
  };

  /** 本机有车牌、车机侧 vel_lpn 却不是这个 -> 用原厂通道(103019)补推一次，原厂 App 才会显示车牌 */
  function healPlateToCar() {
    if (KC.platePushed) return;
    var lp = String(ls('kc_plate') || '').trim();
    if (!lp || !plateGood(lp)) return;
    KC.platePushed = 1;
    try {
      var tid0 = (api.curTid && api.curTid()) || '';
      api.call('20101107', { tid: tid0 }, { timeout: 10000 }).then(function (r7) {
        var b = (r7 && r7.body) || {};
        var now = String(b.vel_lpn || b.plate || (b.devinfo && b.devinfo.vel_lpn) || '').trim();
        if (now === lp) return;
        try { api.savePlate(lp, tid0).catch(function () {}); } catch (e) {}
      }).catch(function () { KC.platePushed = 0; });
    } catch (e) { KC.platePushed = 0; }
  }

  /** 登录/换机时把车型从服务器备注位读回本机：车牌走 dev_name、车型只能走备注位，两条腿都要拉 */
  function pullModelTag() {
    if (KC.modelPulled) return;
    KC.modelPulled = 1;
    try {
      var tid0 = (api.curTid && api.curTid()) || '';
      api.call('20101107', { tid: tid0 }, { timeout: 10000 }).then(function (r7) {
        var b = (r7 && r7.body) || {};
        var note = String(b.remark || (b.devinfo && b.devinfo.remark) || b.memo || b.note || '');
        var meta = kcMetaOf([b, { remark: note }]);
        if (!meta.MODEL) return;
        var lm = String(ls('kc_car_model') || '').trim();
        var ly = String(ls('kc_car_year') || '').trim();
        var same = lm === meta.MODEL && (!meta.YEAR || ly === meta.YEAR);
        if (same) return;
        lsSet('kc_car_model', meta.MODEL);
        if (meta.YEAR) lsSet('kc_car_year', meta.YEAR);
        try { renderCurrent(); } catch (e) {}
      }).catch(function () { KC.modelPulled = 0; });
    } catch (e) { KC.modelPulled = 0; }
  }

  /** 本机记着车型、服务器备注位却没有 -> 静默补写一次，别让另一端一直空着 */
  function healModelTag() {
    if (KC.modelHealed) return;
    var m = ls('kc_car_model');
    if (!m) return;
    KC.modelHealed = true;
    try {
      var tid0 = (api.curTid && api.curTid()) || '';
      api.call('20101107', { tid: tid0 }, { timeout: 10000 }).then(function (r7) {
        var b = (r7 && r7.body) || {};
        var note = String(b.remark || (b.devinfo && b.devinfo.remark) || b.memo || b.note || '');
        if (note.indexOf('MODEL:') >= 0) return;
        syncCarName(m, true);
      }).catch(function () {});
    } catch (e) {}
  }

  function renderCurrent() {
    if (cur === 'home') viewHome();
    else if (cur === 'status') viewStatus();
    else if (cur === 'ac') viewAc();
    else if (cur === 'timer') viewTimer();
    else if (cur === 'carinfo') viewCarinfo();
    else if (cur === 'gps') viewGps();
    else if (cur === 'track') viewTrack();
    else if (cur === 'map') viewMap();
  }

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function modelOf(d) {
    if (bleOnly()) return '蓝牙模式';
    // 平台车辆档案里的正式车型（vel_model）最权威，换手机也带得走
    var full = ls('kc_car_full');
    var y = ls('kc_car_year');
    if (full) {
      // 年款（备注 YEAR）要拼上：平台 vel_model 只有车系，没有年款
      if (y && String(full).indexOf(String(y)) < 0) return y + '款 ' + full;
      return full;
    }
    var m = ls('kc_car_model');
    if (m) {
      return (y ? y + '款 ' : '') + m;
    }
    var meta = kcMetaOf(d ? [d.raw, d.state, d.extra, d.devinfo] : []);
    if (meta.MODEL) return meta.MODEL;
    var nm = String((d && d.name) || '').trim();
    // 车牌、纯数字设备号（设备号 这种）都不能当车型显示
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
    if (denySub('没有权限：车型只有车主能改')) return;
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

  /** 手刹位（学习得来的）：存 '字节:位'，例如 '3:3'。原厂 brk_han 是某字节 bit3，
   *  但本车 vst 排布和原厂 nibble 顺序不一样，所以第一次由用户做一次动作让车自己说出来。 */
  function bitGet(key) {
    try {
      var v = localStorage.getItem(key) || '';
      if (!v) return null;
      var o = null;
      try { o = JSON.parse(v); } catch (e0) { o = null; }
      if (o && typeof o === 'object') {
        var b = Number(o.b), i = Number(o.i);
        if (!isFinite(b) || !isFinite(i) || b < 0 || b > 14 || i < 0 || i > 7) return null;
        return { src: o.s === 'vst' ? 'vst' : 'raw', b: b, i: i, up: (o.up === 0 || o.up === 1) ? o.up : null };
      }
      // 老格式 '字节:位'（读的是 vst 8 字节，极性靠猜）—— 作废，重学一次才准
      return null;
    } catch (e) { return null; }
  }
  function bitSet(key, src, b, i, up) {
    try {
      localStorage.setItem(key, JSON.stringify({ s: src, b: b, i: i, up: (up === 0 || up === 1) ? up : null }));
    } catch (e) {}
    try { if (window.KCNotify && KCNotify.setHbBit) KCNotify.setHbBit(b, i); } catch (e2) {}
  }
  function hbBitGet() { return bitGet('kc_hb_bit'); }
  function fbBitGet() { return bitGet('kc_fb_bit'); }
  function hbBitSet(src, b, i, up) { bitSet('kc_hb_bit', src, b, i, up); }
  function fbBitSet(src, b, i, up) { bitSet('kc_fb_bit', src, b, i, up); }
  function hbBitClr() {
    try { localStorage.removeItem('kc_hb_bit'); } catch (e) {}
    try { if (window.KCNotify && KCNotify.setHbBit) KCNotify.setHbBit(-1, -1); } catch (e2) {}
  }
  function vstNow() {
    try { var s = btSt().st69; return s && s.vst ? String(s.vst) : ''; } catch (e) { return ''; }
  }
  /** 69 帧原始数据（15 字节 / 30 hex），学习位就按这个字节表来 */
  function raw69() {
    try { var s = btSt().st69; return s && s.raw ? String(s.raw).toUpperCase() : ''; } catch (e) { return ''; }
  }
  /** 用学习位读手刹：'up' 已拉起 / 'down' 已放下 / null 没学过或没帧 */
  function hbVal() { return bitVal(hbBitGet()); }
  function fbVal() { return bitVal(fbBitGet()); }
  function bitVal(p) {
    p = p || null;
    if (!p) return null;
    if (p.up === null) return null;
    var v = p.src === 'vst' ? vstNow() : raw69();
    if (!v || v.length < p.b * 2 + 2) return null;
    var byte = parseInt(v.substr(p.b * 2, 2), 16);
    if (!isFinite(byte)) return null;
    return (((byte >> p.i) & 1) === p.up) ? 'up' : 'down';
  }

  /** 车门 / 车窗明细：点进去看具体哪一扇没关，2 秒跟着刷新 */
  function openOpening(kind) {
    var isWin = kind === 'win';
    var old = document.getElementById('opSheet');
    if (old) old.remove();

    function items() {
      var live = api.liveCar() || {};
      if (!isWin) {
        return [
          { n: '左前门', v: on1(live.doorLF) },
          { n: '右前门', v: on1(live.doorRF) },
          { n: '左后门', v: on1(live.doorLB) },
          { n: '右后门', v: on1(live.doorRB) },
          { n: '尾箱', v: on1(live.trunk) }
        ];
      }
      var w = {};
      try { w = wndInfo(live, stateBits(), winCfg()) || {}; } catch (e) { w = {}; }
      var wc = 3;
      try { wc = winCfg(); } catch (e2) {}
      var out = [
        { n: '左前窗', v: !!w.lf },
        { n: '右前窗', v: !!w.rf }
      ];
      if (wc >= 2) { out.push({ n: '左后窗', v: !!w.lb }); out.push({ n: '右后窗', v: !!w.rb }); }
      if (wc >= 3) out.push({ n: '天窗', v: !!w.top });
      if (w.generic) out.push({ n: '有车窗', v: true });
      return out;
    }

    var ov = document.createElement('div');
    ov.id = 'opSheet';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.42);z-index:9998;display:flex;align-items:flex-end';
    ov.innerHTML = '<div style="background:var(--card);width:100%;border-radius:18px 18px 0 0;padding:8px 0 22px;max-height:80vh;overflow:auto">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 18px 4px">' +
        '<div style="font-size:17px;font-weight:700;color:var(--txt)">' + (isWin ? '车窗明细' : '车门明细') + '</div>' +
        '<div id="opClose" style="font-size:14px;color:#2f6bff;padding:6px 4px">关闭</div></div>' +
      '<div id="opList"></div></div>';
    document.body.appendChild(ov);

    function paint() {
      var arr = items();
      var bad = arr.filter(function (x) { return x.v; });
      var head = bad.length
        ? '<div style="margin:4px 16px 10px;padding:11px 13px;border-radius:12px;background:rgba(240,168,58,.16);font-size:13.5px;color:#9a6212">' +
            bad.map(function (x) { return x.n; }).join('、') + (isWin ? ' 没关' : ' 没关') + '</div>'
        : '<div style="margin:4px 16px 10px;padding:11px 13px;border-radius:12px;background:rgba(46,164,102,.14);font-size:13.5px;color:#1f7a4a">' +
            (isWin ? '车窗全部关好' : '车门全部关好') + '</div>';
      document.getElementById('opList').innerHTML = head + arr.map(function (x) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;padding:13px 18px;border-top:1px solid var(--line)">' +
          '<span style="font-size:15px;color:var(--txt)">' + x.n + '</span>' +
          '<span style="font-size:14px;color:' + (x.v ? '#c8791a' : 'var(--sub3)') + '">' + (x.v ? '未关' : '已关') + '</span></div>';
      }).join('');
    }
    paint();
    ov.querySelector('#opClose').addEventListener('click', function () { clearInterval(tm); ov.remove(); });
    ov.addEventListener('click', function (e) { if (e.target === ov) { clearInterval(tm); ov.remove(); } });
    var tm = setInterval(function () {
      if (!document.getElementById('opSheet')) { clearInterval(tm); return; }
      paint();
    }, 2000);
  }

  /** 69 状态帧是否够新（30 秒内）——旧帧不能当实时状态用 */
  function st69Fresh() {
    try {
      var f = btSt().st69;
      if (!f || !f.at) return null;
      return (Date.now() - f.at) < 30000 ? f : null;
    } catch (e) { return null; }
  }

  function handbrakeTxt(live) {
    live = live || {};
    // 1) 车机实时状态帧（原厂 comm_ext.js 同一套位：状态字 bit0=手刹、bit1=脚刹）——
    //    这是唯一会随“拉一下/松一下”立刻变的来源，所以排第一
    try {
      var lf0 = st69Fresh();
      var yz0 = lf0 && lf0.yz;
      if (yz0 && yz0.hand !== undefined && yz0.hand !== null) return Number(yz0.hand) ? '已拉起' : '已放下';
    } catch (eH0) {}
    // 2) 实车学过的位（这车状态字不按原厂排布时，做一次动作让它自己说出来）
    var hv = hbVal();
    if (hv === 'up') return '已拉起';
    if (hv === 'down') return '已放下';
    // 2) 服务器车况（203100 的 lloc.brk_han / vst）—— 原厂 APP 车况页读的就是这一路
    var v = (live.brk_han !== undefined && live.brk_han !== null && live.brk_han !== '') ? live.brk_han : live.handbrake;
    if (v === undefined || v === null || v === '') {
      var dd0 = live.vstDecoded || null;
      if (dd0) v = dd0.brkHan;
    }
    if (v !== undefined && v !== null && v !== '') return on1(v) ? '已拉起' : '已放下';
    // 4) 都没有才说没收到，别猜
    return '未收到状态帧';
  }

  /** 脚刹（原厂弹窗里那条「车辆制动」的原始字段 brk_fot，byte2 bit1） */
  function footBrakeTxt(live) {
    live = live || {};
    try {
      var lf1 = st69Fresh();
      var yz1 = lf1 && lf1.yz;
      if (yz1 && yz1.foot !== undefined && yz1.foot !== null) return Number(yz1.foot) ? '已踩下' : '已松开';
    } catch (eF0) {}
    var fv2 = fbVal();
    if (fv2 === 'up') return '已踩下';
    if (fv2 === 'down') return '已松开';
    var v = (live.brk_fot !== undefined && live.brk_fot !== null && live.brk_fot !== '') ? live.brk_fot : live.brake;
    if (v === undefined || v === null || v === '') {
      var dd = live.vstDecoded || null;
      if (dd) v = dd.brkFot;
    }
    if (v !== undefined && v !== null && v !== '') return on1(v) ? '已踩下' : '已松开';
    return '未收到状态帧';
  }

  // 蓝牙状态帧面板：把 69 帧原始数据摊开，方便核对偏移对不对
  function openBtFrames() {
    var st = btSt();
    var f = st.st69;
    var lg = (st.log || []).slice();
    var head = '';
    if (f) {
      var yzF = (f && f.yz) ? f.yz : null;
      var yzBox = yzF ? ('<div style="margin-top:8px;padding:10px 12px;border-radius:10px;background:rgba(47,107,255,.1);font-size:12.5px;line-height:1.9;color:#7fa6ff">' +
        '原厂位解读：手刹 <b>' + (yzF.hand ? '拉起' : '放下') + '</b>　脚刹 <b>' + (yzF.foot ? '踩下' : '松开') + '</b><br>' +
        '门 左前' + yzF.lf + ' 右前' + yzF.rf + ' 左后' + yzF.lb + ' 右后' + yzF.rb +
        '　尾箱 ' + yzF.trunk + '　锁车 ' + yzF.lock + '　着车 ' + yzF.eng + '</div>') : '';
      head = '<div style="font-size:13px;line-height:2">' +
        '<div style="font-size:12px;color:#5f6e85;margin-bottom:6px">做动作看字节：开门、降车窗、拉手刹各来一次，红字就是这次动了的那一位。</div>' +
        '<div>电压 <b>' + (f.volt === undefined ? '—' : (f.volt / 10).toFixed(1) + 'V') + '</b>' +
        '　车速 <b>' + (f.speed === undefined ? '—' : f.speed + ' km/h') + '</b></div>' +
        '<div>里程 <b>' + (f.mileage === undefined ? '—' : f.mileage + ' km') + '</b>' +
        '　车温 <b>' + (f.temp === undefined ? '—' : f.temp + '℃') + '</b></div>' +
        '<div style="word-break:break-all;color:#5a6a80;font-size:12px">状态字 ' + esc(String(f.vst)) + '</div>' +
        '<div style="word-break:break-all;color:#5a6a80;font-size:12px">原始 ' + esc(String(f.raw)) + '</div>' +
        yzBox +
        '<div style="margin-top:10px"><button class="hl-btn" id="vstLogBtn" style="height:38px;font-size:13px">看状态字变化记录（钉位用）</button></div>' +
        '<div style="font-size:12px;color:#5f6e85;margin-top:6px">门位序：' + (dorSwapOn() ? '右前 0x08 / 左前 0x04（这套）' : '左前 0x08 / 右前 0x04') +
        '　<button class="dor-sw" title="左右对调" style="font-size:12px;color:#2f7cf6;background:none;border:0;padding:0">切换到另一套</button></div>' +
        '</div>';
    } else {
      head = '<div style="font-size:13px;color:#5f6e85">还没收到蓝牙状态帧。连上车机、开车门或拉手刹后再来看。</div>';
    }
    // 逐字节对比上一帧：变了的字节标红。开门/降窗/拉手刹时哪个字节变红，就是那一项的位
    var _prevD = '';
    var list = lg.slice(-6).map(function (x) {
      var ds = String(x.data || '');
      var body = '';
      for (var k = 0; k + 2 <= ds.length; k += 2) {
        var one = ds.substr(k, 2);
        var pv = _prevD.substr(k, 2);
        body += (_prevD && pv && pv !== one) ? ('<b style="color:#e0492f">' + one + '</b>') : one;
      }
      _prevD = ds;
      return '<div style="font-size:11px;color:#5a6a80;word-break:break-all;margin-top:8px;line-height:1.5">' +
        esc((x.mark || '') + ' ' + (x.type || '') + ' ' + (x.seq || '') + ' ') + body +
        (x.bad ? ' 解密失败' : '') + '</div>';
    }).join('');
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet"><div class="sk-t">蓝牙状态帧</div>' + head +
      '<div style="max-height:250px;overflow:auto;margin-top:6px">' + list + '</div>' +
      '<div class="cf-btns" style="margin-top:14px"><button class="cf-no">关闭</button><button class="cf-ok">复制</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) { m.remove(); } });
    var vlb = m.querySelector('#vstLogBtn');
    if (vlb) vlb.addEventListener('click', function () { m.remove(); go('vstlog'); });
    var sw = m.querySelector('.dor-sw');
    if (sw) sw.addEventListener('click', function () {
      cfgSet('kc_dormap2', dorSwapOn() ? '0' : '1');
      m.remove();
      openBtFrames();
      renderCurrent();
    });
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
  /** 1.0.1748：当前车速，行驶中才有值，静止给 0 */
  function spdNum() {
    var d = (api.getStatus().data) || {};
    var l = api.liveCar() || {};
    var sp = Number(l.speed !== undefined && l.speed !== null ? l.speed : d.speed);
    return isFinite(sp) && sp > 0 ? Math.round(sp) : 0;
  }
  function spdTxt() { return spdNum() + ' km/h'; }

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
      // 手刹/脚刹这两行已按用户要求撤掉：后台 203100 没有 brk_han/brk_fot 字段，
      // vst 按原厂索引解出来两位恒为 1、与实车不符，蓝牙状态帧又不稳定 —— 读不到就不显示。
      ['车锁', live.locked === undefined ? '—' : (on1(live.locked) ? '已锁' : '未锁')],
      ['最后上报', d.lastReport || '—']
    ];
    // ---- 体检总评：把上面这堆数字压成“一眼能看出好没好”的三色块 ----
    function healthNow() {
      var bad = [], warn = [];
      var vv = v;
      if (vv !== null && vv < 11.6) bad.push('电瓶电压只有 ' + vv.toFixed(1) + 'V，偏低');
      else if (vv !== null && vv < 12.0) warn.push('电瓶电压 ' + vv.toFixed(1) + 'V，略低');
      if (live.locked !== undefined && !on1(live.locked)) {
        if (live.doorLF || live.doorRF || live.doorLB || live.doorRB || live.trunk) warn.push('车没锁');
        else bad.push('车门都关着但车没锁');
      }
      var doors = [];
      if (on1(live.doorLF)) doors.push('左前门');
      if (on1(live.doorRF)) doors.push('右前门');
      if (on1(live.doorLB)) doors.push('左后门');
      if (on1(live.doorRB)) doors.push('右后门');
      if (doors.length) warn.push(doors.join('、') + '没关');
      if (on1(live.trunk)) warn.push('尾箱没关');
      var w0 = wndInfo(live, stateBits(), winCfg());
      if (w0 && w0.any) warn.push('车窗没关');
      var mt0 = null;
      try {
        var mm0 = mileOf(d, live);
        if (mm0) {
          try { mtInit(mm0); } catch (e0) {}
          var oo0 = mtData(), over = 0, due = 0;
          for (var kk in oo0) {
            var it0 = mtOne(kk, oo0, mm0);
            if (it0.left === null) continue;
            if (it0.over) over++; else if (it0.near) due++;
          }
          mt0 = { over: over, due: due };
        }
      } catch (eMT) {}
      if (mt0 && mt0.over > 0) bad.push(mt0.over + ' 项保养已超期');
      else if (mt0 && mt0.due > 0) warn.push(mt0.due + ' 项保养快到期');
      if (!d.lastReport) warn.push('还没收到车机上报');
      return { bad: bad, warn: warn };
    }

    function healthHtml() {
      var h = healthNow();
      var cls = h.bad.length ? 'h-bad' : (h.warn.length ? 'h-warn' : 'h-ok');
      var head = h.bad.length ? ('发现 ' + h.bad.length + ' 处异常')
               : (h.warn.length ? ('有 ' + h.warn.length + ' 项需要注意') : '车辆状态正常');
      var sub = h.bad.concat(h.warn).slice(0, 3).join('；');
      return '<div class="hlth ' + cls + '" id="healthBox">' +
        '<div class="hlth-ic"></div>' +
        '<div class="hlth-b"><div class="hlth-t">' + esc(head) + '</div>' +
        '<div class="hlth-s">' + esc(sub || '电压、门锁、车窗、保养都正常') + '</div></div>' +
        '</div>';
    }

    var sig = JSON.stringify(rows) + '|' + JSON.stringify(healthNow());

    function rowsHtml() {
      return rows.map(function (r) {
        var tappable = (r[0] === '车型' || r[0] === '总里程' || r[0] === '车门' || r[0] === '车窗');
        return '<div class="row' + (tappable ? ' row-tap' : '') + '"' +
          (r[0] === '车型' ? ' id="modelRow"' : (r[0] === '总里程' ? ' id="mileRow"'
            : (r[0] === '车门' ? ' id="doorRow"'
            : (r[0] === '车窗' ? ' id="winRow"' : '')))) +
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
      var dr = document.getElementById('doorRow');
      if (dr) dr.addEventListener('click', function () { openOpening('door'); });
      var wr = document.getElementById('winRow');
      if (wr) wr.addEventListener('click', function () { openOpening('win'); });

      var mlr = document.getElementById('mileRow');
      if (mlr) mlr.addEventListener('click', function () {
        if (denySub('没有权限：总里程只有车主能校正')) return;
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
        var hb0 = document.getElementById('healthBox');
        if (hb0) {
          var hw = document.createElement('div');
          hw.innerHTML = healthHtml();
          if (hw.firstChild) hb0.parentNode.replaceChild(hw.firstChild, hb0);   // 只换这一块，别把整页重刷掉
        }
        window.__statusSig = sig;
        bindStatus();
      }
      updLocBar();
      return;
    }
    window.__statusSig = sig;

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车况状态', '<span style="font-size:12px;color:#5f6e85">2 秒自动刷新</span>') +
      healthHtml() +
      '<div class="rows" id="statusRows">' + rowsHtml() + '</div>' +
      '<div style="font-size:12px;color:#5f6e85;margin:18px 2px 0">位置与提醒</div>' +
      '<div class="rows" style="margin-top:10px">' +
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
        /* 1.0.1615：开关状态以车机帧为准，而且“明确的关帧”优先级最高（不看保护期）。
           这台车机不发真实空调帧时给的是 40 10 DD DD 这种占位帧，bit7=0 就是“关”，
           以前保护期/缓存能把页面顶成“开着”，关掉空调页面还亮着“关空调”。 */
        if (a.offFrame === true) ac.on = false;
        else if (typeof a.sw === 'boolean') ac.on = a.sw;
        if (typeof a.ac === 'boolean') ac.acOn = a.ac;
        if (typeof a.auto === 'boolean') ac.autoOn = a.auto;
        if (typeof a.cycle === 'boolean') ac.cycleOn = a.cycle;
      }
      if (!holding || (ac.wantT === null && ac.wantF === null)) ac.boost = '';
    } catch (e) {}
    acSyncBusy = false;
    if (cur === 'ac') repaintAc();
  }

  /* 1.0.1614：空调页主动“问一次”车机 —— 人在车里手动关空调时，车机不会主动上报，
     之前页面就一直停在上次的“开着”。这里进页面 + 停留期间每 20 秒静默发一条只读
     空调帧（蓝牙走 3E 01，联网走 303433），拿到新鲜帧就以它为准。 */
  var acPumpAt = 0;
  function acPump() {
    if (Date.now() - acPumpAt < 20000) return;
    acPumpAt = Date.now();
    try { if (ble && ble.queryAir) ble.queryAir(); } catch (eA0) {}
    try {
      if (api.probeAir) api.probeAir().then(function (pp) {
        if (!pp) return;
        try { if (cur === 'ac' && !acSyncBusy) syncAc(); } catch (eA1) {}
      });
    } catch (eA2) {}
    // 停在本页时每 20 秒再问一次，人一关掉空调几十秒内就能反映出来；离开页面自动停
    try {
      clearTimeout(acPumpT);
      acPumpT = setTimeout(function () {
        if (cur !== 'ac') return;
        acPumpAt = 0;
        try { acPump(); } catch (eA3) {}
        try { syncAc(); } catch (eA4) {}
      }, 20000);
    } catch (eA5) {}
  }
  var acPumpT = 0;

  function viewAc() {
    acPump();
    var air = null;
    try { air = api.readAirCache() || api.readAir(); } catch (e) {}
    if (!ac.ready && air) {
      if (typeof air.temp === 'number') ac.temp = air.temp;
      if (typeof air.fan === 'number') ac.fan = air.fan;
      ac.on = (air.offFrame === true) ? false : !!air.sw;
      ac.acOn = !!air.ac;
      ac.autoOn = !!air.auto;
      ac.cycleOn = !!air.cycle;
      ac.ready = true;
    }
    var d = (api.getStatus().data) || {};
    var outside = num(d.inTemp);
    acEngOff = (acLiveEng() === '0');
    var on = ac.on;
    // 1.0.1622：车辆熄火就是空调关着，不能把“熄火前的最后设定”画成开着的样子。
    // 熄火时温度/风量仍显示最后一次的数值（上面那条说明讲清楚是熄火前设定），
    // 但空调/AC/AUTO/内循环一律按关显示，页面上不点蓝条。
    if (acEngOff) on = false;
    var dimAll = !on;
    var acShowOn = acEngOff ? false : ac.acOn;
    var autoShowOn = acEngOff ? false : ac.autoOn;
    var cycShowOn = acEngOff ? false : ac.cycleOn;
    var seen = String(d.lastReport || '').slice(11, 16);

    function act(act_, icon, txt, hot) {
      var cls = (hot && !dimAll) ? ' on' : '';
      return '<div class="aca' + cls + '" data-a="' + act_ + '">' +
        '<div class="aca-ic"><img src="images/icons/' + icon + '"></div>' +
        '<div class="aca-t">' + txt + '</div></div>';
    }

    root.innerHTML = '<div class="page ac-page"><div class="safe-top"></div>' +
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
          act('ac', 'ac_unit.png', acShowOn ? '关AC' : '开AC', acShowOn) +
          act('auto', 'auto.png', autoShowOn ? '关AUTO' : '开AUTO', autoShowOn) +
          act('hot', 'sun.png', '极速升温', false) +
          act('cold', 'snow.png', '极速降温', false) +
          act('cycle', cycShowOn ? 'cycle_in.png' : 'cycle_out.png', cycShowOn ? '内循环' : '外循环', cycShowOn) +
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
    if (busy) {
      if (Date.now() - busyAt > 12000) busy = false;
      else { uiTapLog('busy 里丢掉 ac:' + a); try { wx.showToast({ title: '上一条还在发，稍等', icon: 'none', duration: 1200 }); } catch (e) {} return; }
    }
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
    busy = true; busyAt = Date.now();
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
      if (k === 'lock' || k === 'unlock' || k === 'windowOpen' || k === 'windowClose'
          || k === 'find' || k === 'engineOn' || k === 'engineOff') return sendCmd(k, k);
    } catch (e) {}
    return null;
  };

  // ---------------- 蓝牙 ----------------
  var scanDevs = [];
  function isCarDev(d) {
    var n = String((d && (d.name || d.localName)) || '').toUpperCase();
    var mac = String((d && d.deviceId) || '').toUpperCase();
    var md = {};
    try { md = wx.getStorageSync('kc_devmeta') || {}; } catch (e) {}
    var tid = String(md.tid || '').toUpperCase();
    var bn = String(md.btName || '').toUpperCase();
    var bm = String(md.btMac || '').toUpperCase();
    // 本车身份一律听服务器的（tid / 蓝牙名 / 蓝牙地址），换车换账号自动跟着变。
    // 以前这里写死这台车的地址尾段，换一辆车就永远认不出来。
    if (bm && mac === bm) return true;
    if (tid && n.indexOf(tid) >= 0) return true;
    if (bn && n.indexOf(bn.slice(0, 8)) >= 0) return true;
    var saved = '';
    try { var t = ble.targetDevice(); saved = (t && t.deviceId) || ''; } catch (e) {}
    if (saved && mac === String(saved).toUpperCase()) return true;
    // 服务器一个都没下发时，才退回硬件尾段兜底（格航模块同批尾段一致）
    // 服务器什么都没下发时，只认本机上次连成功过的那台（不再写死任何地址）
    return false;
  }

  /** 本车蓝牙地址的“尾段”（首字节每次重启会变，后 5 段固定）。
      尾段从服务器下发的 btMac 里取，不再在包里写死任何地址。 */
  function carTail() {
    var md = {};
    try { md = wx.getStorageSync('kc_devmeta') || {}; } catch (e) {}
    var m = String(md.btMac || '').toUpperCase().split(':');
    return m.length === 6 ? m.slice(1, 6).join(':') : '';
  }
  /** 这个地址是不是本车：只看尾段对不对上服务器下发的那台 */
  function isMyTail(mac) {
    var t = carTail();
    if (!t) return false;
    return String(mac || '').toUpperCase().slice(-t.length) === t;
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
      '<div class="swrow" id="ilog"><div><div class="t">上传蓝牙日志</div></div><div class="chev">›</div></div>' +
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

  var _pgOn = false, _pgTimer = null, _pgTryAt = 0;

  function pgSet(main, sub, cls) {
    var m = document.getElementById('pgMain'), s2 = document.getElementById('pgSub');
    if (m) { m.textContent = main; if (cls) m.className = 'pg-main ' + cls; else m.className = 'pg-main'; }
    if (s2 && sub != null) s2.textContent = sub;
  }
  function pgFail(msg) {
    _pgOn = false;
    if (_pgTimer) { clearTimeout(_pgTimer); _pgTimer = null; }
    var b = document.getElementById('pgRetry');
    if (b) b.style.display = 'block';
    wx.hideLoading();
    pgSet('配对没成功', msg || '没连上车机，进不了主页', 'bad');
    try { vibr(40); } catch (e) {}
  }
  function pgOk() {
    if (!_pgOn) return;
    _pgOn = false;
    if (_pgTimer) { clearTimeout(_pgTimer); _pgTimer = null; }
    var b = document.getElementById('pgRetry');
    if (b) b.style.display = 'none';
    wx.hideLoading();
    blePending = false;
    setBleOnly(true);
    pgSet('配对成功', '正在进入控车主页…', 'ok');
    try { vibr(60); } catch (e) {}
    setTimeout(function () { if (cur === 'pair') go('home'); }, 900);
  }
  function pgTry(mac, nm) {
    if (!_pgOn) return;
    if (_pgTimer) { clearTimeout(_pgTimer); _pgTimer = null; }
    try { if (ble.stopScan) ble.stopScan(); } catch (e) {}
    pgSet('正在连接', '车机 ' + (nm || mac), '');
    ble.connectMine(mac, nm || '车机').then(function () {
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (st.connected) pgOk();
      else pgFail('连上了但握手没成，靠近车重试');
    }).catch(function (e) {
      pgFail((e && e.message) || '离车太远或车机没通电');
    });
  }
  /** 系统蓝牙里这台车已经配对的那条地址；没有就返回空（保证只用原来那一条，不新增） */
  function carSysMac(cb) {
    var mm = {};
    try { mm = wx.getStorageSync('kc_devmeta') || {}; } catch (e) {}
    var tid = String(mm.tid || '').toUpperCase();
    var want = String(mm.btName || '').toUpperCase().slice(0, 8);
    var srv = String(mm.btMac || '').toUpperCase();
    if (!window.__bondedList) { cb(''); return; }
    window.__bondedList().then(function (r) {
      var list = (r && r.list) || [];
      for (var i = 0; i < list.length; i++) {
        var d = list[i] || {};
        var nm = String(d.name || '').toUpperCase();
        var mc = String(d.mac || '').toUpperCase();
        if (!mc) continue;
        if ((tid && nm.indexOf(tid) >= 0) || (want.length >= 6 && nm.indexOf(want) >= 0) ||
            isMyTail(mc) || (srv && mc === srv)) { cb(mc); return; }
      }
      cb('');
    }).catch(function () { cb(''); });
  }
  function viewPair() {
    _pgOn = true;
    var st = {};
    try { st = ble.getState() || {}; } catch (e) {}
    var devs = [];
    var busy = '';
    // 照原厂：进这个页静默处理，不删系统里的配对记录，也不换地址
    // （同一台车机在系统里始终只有一条记录，名字还是原来那个，不会多配出一个）
    var mm0 = {};
    try { mm0 = wx.getStorageSync('kc_devmeta') || {}; } catch (e1) {}
    var m10 = String(st.deviceId || mm0.btMac || '').toUpperCase();
    if (m10.length === 17) { try { wx.removeStorageSync('kc_autobond_' + m10); } catch (e2) {} }
    try { if (ble.disconnect) { var dp = ble.disconnect(); if (dp && dp.catch) dp.catch(function () {}); } } catch (e0) {}

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button>' +
      '<div class="nav-tc">蓝牙手机配对</div></div>' +
      '<div class="set-card" style="margin-top:10px;padding:14px 16px">' +
        '<div style="font-size:13px;color:#5f6e85;line-height:1.7">进页面会在后台静默断开、再用系统里原来那条地址重连一次：不弹框，也不会在系统蓝牙里多出一条记录。<br>要重新配对就点下面的车机名字，配对码由服务器下发、自动填入。<br>配对成功后以后靠近就自动连，不用再点。</div>' +
      '</div>' +
      '<div class="set-card" style="margin-top:12px" id="pgList"></div>' +
      '<div class="dk-tip" id="pgState">正在扫描车机…</div>' +
      '</div>';

    var listEl = document.getElementById('pgList');
    var stateEl = document.getElementById('pgState');

    function carName(d) {
      var nm = String((d && (d.name || d.localName)) || '');
      return nm;
    }
    function isCar(d) {
      var nm = carName(d);
      if (!nm) return false;
      return /6[0-9A-F]{8}/i.test(nm) || nm.indexOf('设备号') >= 0 || /^YZ|^HJ/i.test(nm);
    }
    function row(d) {
      var nm = carName(d) || '未命名设备';
      var mac = String((d && d.deviceId) || '');
      var on = st.connected && (st.deviceId === mac || st.deviceName === nm);
      return '<div class="swrow pg-row" data-mac="' + esc(mac) + '" data-name="' + esc(nm) + '">' +
        '<div><div class="t">' + esc(nm) + '</div>' +
        '<div style="font-size:12px;color:#5f6e85;margin-top:2px">' + esc(mac) + (on ? ' · 已连接' : '') + '</div></div>' +
        '<div class="v">' + (on ? '已连' : '配对') + '</div><div class="chev">›</div></div>';
    }
    function draw() {
      var cars = devs.filter(isCar);
      var others = devs.filter(function (d) { return !isCar(d); });
      var h = '';
      if (cars.length) h += cars.map(row).join('');
      else h += '<div style="padding:16px;color:#5f6e85;font-size:13px">还没扫到车机，确认车机通电、手机蓝牙开着</div>';
      if (others.length) h += '<div style="padding:10px 16px;color:#5f6e85;font-size:12px">其它设备</div>' + others.map(row).join('');
      listEl.innerHTML = h;
      listEl.querySelectorAll('.pg-row').forEach(function (el) {
        el.addEventListener('click', function () { pick(el.getAttribute('data-mac'), el.getAttribute('data-name')); });
      });
    }
    function pick(mac, nm) {
      if (busy) return;
      if (!mac || mac.length !== 17) { stateEl.textContent = '这个设备没有地址，换一个'; return; }
      busy = mac;
      stateEl.textContent = '正在配对 ' + nm + ' …（配对码自动填，不用手输）';
      try { ble.stopScan && ble.stopScan(); } catch (e) {}
      var chain = Promise.resolve();
      try { if (ble.disconnect) chain = Promise.resolve(ble.disconnect()).catch(function () {}); } catch (e0) {}
      var p = chain.then(function () {
        return new Promise(function (res, rej) {
          // 系统里已有这台车的记录时就用那条地址，车机换了首字节地址也不会在系统里多出一条
          carSysMac(function (smac) {
            var use = smac || mac;
            (window.__ble ? window.__ble('bond', { deviceId: use, pin: bondPin6() }) : Promise.reject(new Error('没有原生通道')))
              .then(res).catch(rej);
          });
        });
      });
      p.then(function () {
        stateEl.textContent = '配对成功，正在连接…';
        // 静默：不弹 toast，只有页面这行文字
        try { if (window.__ble) window.__ble('redial', {}); } catch (e) {}
        setTimeout(function () { if (_pgOn) go('ble'); }, 1400);
      }).catch(function (e) {
        busy = '';
        stateEl.textContent = '配对没成：' + ((e && e.message) || '系统拒绝') + '，再点一次';
        scan();
      });
    }
    function scan() {
      devs = [];
      try { wx.openBluetoothAdapter({}); } catch (e) {}
      try {
        ble.startScan(function (d) {
          if (!_pgOn) return;
          var mac = d && d.deviceId;
          if (!mac) return;
          for (var i = 0; i < devs.length; i++) if (devs[i].deviceId === mac) return;
          devs.push(d);
          draw();
        });
      } catch (e) {}
    }
    // 静默重连：照原厂——断开后自动用“系统里那条地址（没有就上次那条）”重连并握手，全程不弹框，
    // 地址沿用原来那条，系统蓝牙里不会多出一个新设备/新名字
    setTimeout(function () {
      if (!_pgOn) return;
      carSysMac(function (smac) {
        if (!_pgOn) return;
        var s0 = {};
        try { s0 = ble.getState() || {}; } catch (e) {}
        var mac = smac || String(s0.deviceId || m10 || '').toUpperCase();
        if (!mac || mac.length !== 17) { stateEl.textContent = '系统里没有这台车的记录，点下面车机名字配对'; return; }
        stateEl.textContent = '正在后台重新连接 ' + mac + ' …';
        var p2 = null;
        try {
          p2 = ble.autoConnect({ silent: true, onlyLast: true,
            ident: { tid: mm0.tid || '', btName: mm0.btName || '', btMac: mm0.btMac || '' } });
        } catch (e) { p2 = null; }
        Promise.resolve(p2).then(function (r) {
          if (!_pgOn) return;
          if (r && r.ok) {
            stateEl.textContent = '已用原地址重新连上 ' + mac + '，握手正常';
            try {
              window.__bondState(mac).then(function (b) {
                if (Number(b && b.state) === 12) return;    // 系统里已经有这条，绝不再加一条
                window.__bondDevice(mac, bondPin6());        // 没有才补一次，同一地址
              }).catch(function () {});
            } catch (eB) {}
            setTimeout(function () { if (_pgOn) stateEl.textContent = '要重新配对就点下面车机的名字'; }, 2500);
          } else {
            stateEl.textContent = '没连上，点下面车机名字重试';
          }
        }).catch(function () { if (_pgOn) stateEl.textContent = '没连上，点下面车机名字重试'; });
      });
    }, 600);
    draw();
    scan();
    setTimeout(function () { if (_pgOn) stateEl.textContent = '要重新配对就点下面车机的名字'; }, 9000);
  }
  function viewScan() {
    var bt = ble.getState() || {};
    var target = null;
    try { target = ble.targetDevice(); } catch (e) {}

    var cars = scanDevs.filter(isCarDev);
    // 原生已经连上就把本车补进“车机设备”：原厂这一行永远是“已连接 + 车机名”，
    // 我们以前只认网页扫描列表，原生悄悄连上了界面还是空一行“还没扫到车机”。
    if (bt.connected && (bt.deviceId || '').length === 17 && !cars.some(function (x) { return x.deviceId === bt.deviceId; })) {
      cars = [{ deviceId: bt.deviceId, name: bt.deviceName || bt.deviceId, RSSI: (bt.rssi || '—'), __native: 1 }].concat(cars);
    }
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
      ? '<div style="margin-top:10px;font-size:12px;color:#5f6e85;text-align:center">上次连过：' + esc(target.name || target.deviceId) + '</div>' : '';
    // 连上的是不是“本车”：只认 设备号 / 服务器蓝牙名 / 服务器下发的地址尾段 / 服务器MAC。
    // 以前不看这个，陌生模块被连上还显示“已连接”，等于连了别人的车。
    var dm0 = {};
    try { dm0 = wx.getStorageSync('kc_devmeta') || {}; } catch (e0d) {}
    var tTid0 = String(dm0.tid || '').toUpperCase();
    var tName0 = String(dm0.btName || '').toUpperCase();
    var tMac0 = String(dm0.btMac || '').toUpperCase();
    var dN0 = String(bt.deviceName || '').toUpperCase();
    var dI0 = String(bt.deviceId || '').toUpperCase();
    var mineDev = !!(bt.connected && (
      (tTid0 && dN0.indexOf(tTid0) >= 0) ||
      (tName0 && tName0.length >= 6 && dN0.indexOf(tName0.slice(0, 8)) >= 0) ||
      isMyTail(dI0) ||
      (tMac0 && dI0 === tMac0)
    ));
    var wrongHtml = (bt.connected && !mineDev)
      ? '<div class="dk-tip" style="color:#c0392b">当前连的不是本车（' + esc(bt.deviceName || bt.deviceId) +
        '），已自动断开。本车设备号 ' + esc(tTid0 || '（未登录）') + '，请让车机通电后点“重新扫描”。</div>' : '';
    if (bt.connected && !mineDev) {
      setTimeout(function () {
        try { ble.disconnect(); } catch (e1d) {}
        try { wx.stopBluetoothDevicesDiscovery({}); } catch (e2d) {}
        try { wx.showToast({ title: '已断开非本车设备', icon: 'none' }); } catch (e3d) {}
        viewScan();
      }, 600);
    }
    var disHtml = bt.connected
      ? '<button class="big-btn" id="dis" style="margin-top:12px;background:var(--soft);color:var(--sub);box-shadow:none">断开连接</button>' : '';

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button>' +
      '<div class="nav-tc">蓝牙扫描</div>' +
      '<div class="nav-r" style="margin-left:auto;font-size:12px;color:#fff;opacity:.9">' +
      (bt.connected ? (mineDev ? '已连接' : '非本车') : '未连接') + '</div></div>' +
      scanRows(bt) +

      '<div class="ble-group">车机设备<span id="scan" class="rescan">' + (scanning ? '扫描中…' : '重新扫描 ↻') + '</span></div>' +
      '<div class="ble-list" id="list">' + carHtml + '</div>' + lastHtml + otherHtml + wrongHtml + disHtml +
      '<div class="dk-tip">像原厂一样：手机蓝牙常开、App 留在后台，靠近车自动连上更快。系统里把本应用加入“电池优化白名单”，避免被清掉。</div>' +
      '<div class="ble-group">蓝牙日志<span id="logexp" class="rescan">导出</span></div>' +
      '<pre id="blog" style="margin:0 16px 18px;padding:12px 13px;background:#0f172a;color:#93c5fd;font-size:10.5px;line-height:1.5;border-radius:14px;max-height:230px;overflow:auto;white-space:pre-wrap;word-break:break-all">（读取中…）</pre>' +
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
    function expLog(tip) {
      var pr = window.__ble ? window.__ble('logexport', {}) : Promise.reject(new Error('no'));
      Promise.resolve(pr).then(function (o) {
        var pa = (o && o.path) ? o.path : '';
        if (!pa) { wx.showModal({ title: '导出失败', content: '日志目录写不进去，请把这条告诉我。', showCancel: false }); return; }
        wx.showModal({
          title: '日志已导出',
          content: pa + '\n\n去「文件管理 → 下载 → KcBleLog」就能找到这个文件，直接发给我。',
          showCancel: false, confirmText: '知道了'
        });
      }).catch(function () { wx.showToast({ title: '导出失败', icon: 'none' }); });
    }
    if (ilo) ilo.addEventListener('click', function () { expLog(); });
    var iex = document.getElementById('logexp');
    if (iex) iex.addEventListener('click', function () { expLog(); });

    // 实时日志：每 2 秒拉一次原生日志尾部，连不上时用户截个图我就能判
    (function tailLoop() {
      var el = document.getElementById('blog');
      if (!el || cur !== 'scan') return;
      if (window.__ble) {
        Promise.resolve(window.__ble('logtail', { n: 26 })).then(function (o) {
          if (!o) return;
          var t = o.tail || '';
          el.textContent = t || '（还没有日志，等几秒）';
          el.scrollTop = el.scrollHeight;
          if (window.__lastTail !== t) { window.__lastTail = t; }
        }).catch(function () {});
      }
      setTimeout(tailLoop, 2000);
    })();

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
    // 扫不到车机时（车机被系统蓝牙连着就不再广播）：把系统里已配对的那台列出来，点一下直连。
    // 原厂也是走系统配对表，不靠扫描 —— 之前只靠扫描，所以一直“扫不到、连不上”。
    try {
      if (!bt.connected && !cars.length && typeof window.__bondedList === 'function') {
        Promise.resolve(window.__bondedList()).then(function (bl) {
          var lst = (bl && bl.list) || [];
          var hit = lst.filter(function (b) {
            var bm = String(b.mac || '').toUpperCase();
            var bn = String(b.name || '').toUpperCase();
            return isMyTail(bm) ||
              (tTid0 && bn.indexOf(tTid0) >= 0) ||
              (tName0 && tName0.length >= 6 && bn.indexOf(tName0.slice(0, 8)) >= 0) ||
              (tMac0 && bm === tMac0);
          });
          var el = document.getElementById('list');
          if (!el || !hit.length) return;
          el.innerHTML = '<div class="dk-tip" style="text-align:left;margin-bottom:6px">系统蓝牙里已配对的车机（被系统连着时车机不广播，点一下直接连）</div>' +
            hit.map(bleItemHtml).join('');
          el.querySelectorAll('.ble-item').forEach(function (it) {
            it.addEventListener('click', function () {
              autoTried = true;
              connectUi(it.getAttribute('data-mac'), it.getAttribute('data-n'));
            });
          });
        }).catch(function () {});
      }
    } catch (eBd) {}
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

  /* ===== App 密码锁（4 位数字）：冷启动要输，后台超过 N 分钟回来也要输 ===== */
  var LK_HIDE = 0, LK_SHOWN = false;
  function lkOn() { try { return wx.getStorageSync('kc_lock') === '1'; } catch (e) { return false; } }
  function lkPin() { try { return String(wx.getStorageSync('kc_lock_pin') || ''); } catch (e) { return ''; } }
  function lkRelockMin() { var m = 0; try { m = Number(wx.getStorageSync('kc_lock_min') || 0); } catch (e) { m = 0; } return m > 0 ? m : 1; }
  function lkSave(on, pin, min) {
    try {
      wx.setStorageSync('kc_lock', on ? '1' : '0');
      if (pin !== undefined) wx.setStorageSync('kc_lock_pin', pin || '');
      if (min !== undefined) wx.setStorageSync('kc_lock_min', min);
    } catch (e) {}
  }

  /** 输 4 位数字的小弹窗 */
  function lkAskPin(title, hint, cb) {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet lk-sheet"><div class="sk-t">' + esc(title) + '</div>' +
      '<div class="lk-hint">' + esc(hint || '') + '</div>' +
      '<input class="lk-in" type="tel" inputmode="numeric" maxlength="4" placeholder="4 位数字">' +
      '<div class="cf-btns" style="margin-top:14px"><button class="cf-no">取消</button><button class="cf-ok">确定</button></div></div>';
    document.body.appendChild(m);
    var inp = m.querySelector('.lk-in');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 120);
    m.addEventListener('click', function (ev) { if (ev.target === m) m.remove(); });
    m.querySelector('.cf-no').addEventListener('click', function () { m.remove(); cb(null); });
    m.querySelector('.cf-ok').addEventListener('click', function () {
      var v = String(inp.value || '').replace(/\D/g, '').slice(0, 4);
      if (v.length !== 4) { wx.showToast({ title: '要 4 位数字', icon: 'none' }); return; }
      m.remove(); cb(v);
    });
  }

  function lkSetup() {
    if (lkOn()) {
      wx.showModal({
        title: '打开需要密码', content: '现在是开启状态，' + lkRelockMin() + ' 分钟没操作回来要输密码。',
        confirmText: '关掉', cancelText: '改密码',
        success: function (r) {
          if (r.confirm) {
            lkAskPin('先确认原来的密码', '关掉之前输一次现在的密码', function (v) {
              if (v === null) return;
              if (v !== lkPin()) { wx.showToast({ title: '密码不对', icon: 'none' }); return; }
              lkSave(false);
              wx.showToast({ title: '已关闭', icon: 'success' });
              renderCurrent();
            });
          } else {
            lkAskPin('输入新密码', '4 位数字', function (v1) {
              if (v1 === null) return;
              lkAskPin('再输一次', '确认新密码', function (v2) {
                if (v2 === null) return;
                if (v1 !== v2) { wx.showToast({ title: '两次不一样', icon: 'none' }); return; }
                lkSave(true, v1);
                wx.showToast({ title: '密码已换', icon: 'success' });
                renderCurrent();
              });
            });
          }
        }
      });
      return;
    }
    lkAskPin('设置 4 位密码', '打开 App 时要输这个', function (v1) {
      if (v1 === null) return;
      lkAskPin('再输一次', '确认密码', function (v2) {
        if (v2 === null) return;
        if (v1 !== v2) { wx.showToast({ title: '两次不一样', icon: 'none' }); return; }
        lkSave(true, v1, 1);
        wx.showToast({ title: '已开启密码锁', icon: 'success' });
        renderCurrent();
      });
    });
  }

  function lkShow() {
    if (LK_SHOWN) return;
    if (!lkOn() || lkPin().length !== 4) return;
    LK_SHOWN = true;
    var buf = '';
    var m = document.createElement('div');
    m.className = 'kclock';
    m.innerHTML = '<div class="kclock-t">输入密码</div>' +
      '<div class="kclock-s">智谷车联</div>' +
      '<div class="kclock-dots">' + '<i></i><i></i><i></i><i></i>' + '</div>' +
      '<div class="kclock-pad">' +
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(function (k) {
          return k === '' ? '<span></span>' : '<button data-k="' + k + '">' + k + '</button>';
        }).join('') +
      '</div><div class="kclock-err" id="lkErr"></div>';
    document.body.appendChild(m);
    var dots = m.querySelectorAll('.kclock-dots i');
    function paint() { dots.forEach(function (d, i) { d.className = i < buf.length ? 'on' : ''; }); }
    function done() {
      if (buf === lkPin()) {
        m.remove(); LK_SHOWN = false; LK_HIDE = 0;
      } else {
        buf = ''; paint();
        var er = m.querySelector('#lkErr');
        if (er) { er.textContent = '密码不对'; setTimeout(function () { if (er) er.textContent = ''; }, 1200); }
        try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
      }
    }
    m.querySelectorAll('.kclock-pad button').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-k');
        if (k === '⌫') { buf = buf.slice(0, -1); paint(); return; }
        if (buf.length >= 4) return;
        buf += k; paint();
        if (buf.length === 4) setTimeout(done, 90);
      });
    });
  }

  (function lkInit() {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { LK_HIDE = Date.now(); return; }
      if (!lkOn() || lkPin().length !== 4) return;
      if (LK_HIDE && (Date.now() - LK_HIDE) >= lkRelockMin() * 60000) lkShow();
    });
    // 冷启动（含被系统杀掉后重开）先锁屏
    setTimeout(function () { if (!LK_SHOWN) lkShow(); }, 600);
  })();
  function vibr(ms) {
    try { if (window.AndroidUi && AndroidUi.vibrate) { AndroidUi.vibrate(ms); return; } } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }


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
    // 只连本车：地址后 5 段对得上，或名字里就是本车设备号。点错过的别的设备一律不碰
    var curTid0 = '';
    try { curTid0 = String((wx.getStorageSync('kc_devmeta') || {}).tid || '').toUpperCase(); } catch (eT) {}
    var isCar0 = false;
    try { isCar0 = (ble.macIsCar ? ble.macIsCar(mac) : false); } catch (eM) {}
    if (!isCar0 && !(curTid0 && String(tp.name || '').toUpperCase().indexOf(curTid0) >= 0)) {
      try { if (ble.clearTarget) ble.clearTarget(); } catch (eC) {}
      return;
    }
    _warmAt = Date.now();
    _warming = true;
    try { ble.startScan(function () {}); } catch (e) {}
    setTimeout(function () {
      try { ble.stopScan(); } catch (e) {}
      ble.connectMine(mac, tp.name || tp.deviceName || '').then(function () {
        _warming = false;
        keepAliveBle();
      }).catch(function () { _warming = false; });
    }, 5000);
  }

  // 原厂 actions.ble.303457：下发 303457 → tips「操作成功 / 配对指令已下发,等待蓝牙新重连接.」
  // 蓝牙连着时这条命令由蓝牙承载（原厂 BleOF201 就是发 3F 01 00 00），没连则走网络
  function pairCmdOnly() {
    /* 原厂：303457 = 本地发 3F 010000 让车机进配对模式；1 秒后在“链路还连着的状态下”createBond。
       断链再配对，系统就当经典设备去配，必然回“PIN 码或配对密钥不正确”。 */
    var mac = '';
    try { mac = (ble.getState() || {}).deviceId || ''; } catch (e) {}
    if (!mac) { try { var m = wx.getStorageSync('kc_ble_mac') || {}; mac = m.deviceId || ''; } catch (e2) {} }
    if (!mac) {
      return Promise.resolve();   // 静默：没连上就什么都不弹
    }
    return Promise.resolve(window.__yzState ? window.__yzState() : {}).then(function (st) {
      var hs = Number((st || {}).hs || 0);
      if (!hs) {
        // 可能刚被取消配对、链路正在重连：主动重连并等最多 12 秒，再决定发不发
        try { if (ble.disconnect) ble.disconnect(); } catch (e) {}
        setTimeout(function () { try { if (ble.startScan) ble.startScan(function () {}); } catch (e2) {} }, 1200);
        var tw0 = Date.now();
        var iv0 = setInterval(function () {
          Promise.resolve(window.__yzState ? window.__yzState() : {}).then(function (st0) {
            if (Number((st0 || {}).hs || 0) === 1) { clearInterval(iv0); pairCmdOnly(); return; }
            if (Date.now() - tw0 > 12000) { clearInterval(iv0); }
          }).catch(function () { if (Date.now() - tw0 > 12000) clearInterval(iv0); });
        }, 900);
        return;
      }
      var f = '';
      try { f = ble.buildFrame('3F', '010000', false); } catch (e3) {}
      if (!f || !window.__yzWrite) { return; }
      return Promise.resolve(window.__yzWrite(f)).then(function () {
        return new Promise(function (res) { setTimeout(res, 1200); });
      }).then(function () {
        /* 不断链！保持这条 LE 链路，配对才是 LE Just Works；断了就变经典配对、必报 PIN 错。
           系统一直回“PIN 码或配对密钥不正确”，说明车机要的不是 Just Works，而是 btkey 后 6 位那个配对码：
           原厂 005529（4370…5529 的末 6 位）。这里把它一起递进原生，配对请求来了直接替用户填。 */
        // 照原厂 BleYZ01：App 不调 createBond。车机收到配对指令后自己发起配对，系统弹框由用户点/输码。
        // 静默：系统弹框就让它弹，不额外提示
        return new Promise(function (res) { setTimeout(res, 120); });
      }).then(function () {
        return new Promise(function (res) {
          var t0 = Date.now(), done = false;
          var iv = setInterval(function () {
            Promise.resolve(ble.bondStateOf(mac)).then(function (x) {
              var s2 = Number(x && x.state);
              if (s2 === 12) { done = true; clearInterval(iv); res(true); return; }
              if (Date.now() - t0 > 40000 && !done) { clearInterval(iv); res(false); }
            }).catch(function () {});
          }, 900);
        });
      }).then(function (ok) {
        // 静默：配不上也不弹提示，系统配对框该弹就弹，用户点一次「配对」就行
        if (!ok) { return; }
        /* 配对会让系统重建链路，旧 GATT 基本都会掉。这里主动断干净再重连，
           重连后再补一次握手，握手回 33 才算真的能控车 */
        setTimeout(function () {
          try { if (ble.disconnect) ble.disconnect(); } catch (e9) {}
          setTimeout(function () {
            wx.showLoading({ title: '重连车机…', mask: true });
            Promise.resolve(autoConnect()).then(function (r) {
              var t0 = Date.now();
              var iv = setInterval(function () {
                var st2 = {};
                try { st2 = ble.getState() || {}; } catch (e) {}
                if (st2.ready || Date.now() - t0 > 12000) {
                  clearInterval(iv);
                  wx.hideLoading();
                  wx.showToast({
                    title: st2.ready ? '握手通过，可以控车了' : '连上了但没握手成功，先点解锁看它回不回',
                    icon: 'none', duration: 4000
                  });
                  try { viewBle(); } catch (e11) {}
                }
              }, 600);
            }).catch(function (e12) {
              wx.hideLoading();
              wx.showModal({ title: '配好了，但重连没成', content: errText(e12), showCancel: false, confirmText: '知道了' });
            });
          }, 1800);
        }, 600);
      });
    }).catch(function (e8) {
      wx.hideLoading();
      // 静默：配对失败不弹框，链路由后台自己接回来
    });
  }

  function pairPhone() {
    try { window.__clsTxt = '经典扫描：正在找车机（最多 16 秒）…'; } catch (e) {}
    // 先看系统里有没有这台车：车机真实地址那条（HJKEY…）已经在列表里，就根本不用再配
    if (typeof carBondInfo === 'function') {
      return Promise.resolve(carBondInfo()).then(function (r) {
        if (r && r.hit) {
          wx.showModal({
            title: '已经配好了',
            content: '系统蓝牙里已经有这台车「' + (r.hit.name || r.hit.mac) + '」，不需要再配对。',
            showCancel: false, confirmText: '知道了'
          });
          return;
        }
        return pairCmdOnly();
      });
    }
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
    var mac = '', name = '';
    try { mac = (ble.getState() || {}).deviceId || ''; } catch (e) {}
    try { var t = ble.targetDevice() || {}; mac = mac || t.deviceId || ''; name = t.name || t.deviceName || name; } catch (e) {}
    if (!mac) { try { var m = wx.getStorageSync('kc_ble_mac') || {}; mac = m.deviceId || ''; name = m.name || name; } catch (e) {} }
    bondPin = ''; _firstBondHint = true;
    try { bondPin = ble.autoPin ? ble.autoPin() : ''; } catch (e) {}
    if (!bondPin) bondPin = '005529';

    vibr(15);

    function failConnect(e) {
      ble.bondStateOf(mac).then(function (bs) {
        var st = (bs && bs.state) || 0;
        if (st !== 12) {
          /* 顺序必须是：先发 3F010000 让车机进配对模式，1.2 秒后再 createBond。
             反过来（直接 bond）车机一定回“该设备不允许配对”，这也是之前一直配不上的根因。 */
          wx.showToast({ title: '先让车机进配对模式…', icon: 'none', duration: 3000 });
          Promise.resolve(ble.pairStart ? ble.pairStart() : false).catch(function () { return false; })
            .then(function () { return new Promise(function (r0) { setTimeout(r0, 1200); }); })
            .then(function () {
          wx.showToast({ title: '系统弹窗点“配对/确定”', icon: 'none', duration: 6000 });
          try { ble.bondTo(mac, '').catch(function () {}); } catch (e1) {}
          bondWait(mac, function () {
            wx.showToast({ title: '配对完成，正在连接…', icon: 'none', duration: 4000 });
            ble.connectMine(mac, name).then(function (r) {
              if (r && r.ok) { writePairCmd(true); return; }
              tipFail((r && r.err) || '配对完成后仍连不上车机');
            }).catch(function (e2) { tipFail((e2 && e2.message) || ''); });
          });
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
        ble.bondTo(mac, '').then(function (rr) {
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

  var __bondLast = '';
  if (wx.__onBleEvent) {
    try {
      wx.__onBleEvent('bond', function (p) {
        if (!p) return;
        __bondLast = '配对状态 ' + p.prev + '→' + p.state + (p.reason >= 0 ? (' reason ' + p.reason) : '');
        if (p.state === 12) { try { wx.showToast({ title: '配对成功，以后自动连', icon: 'none' }); } catch (e) {} }
      });
      wx.__onBleEvent('pairreq', function (q) {
        if (!q) return;
        __bondLast = '车机请求配对 variant ' + q.variant + ' key ' + q.key;
      });
      // 照原厂 BleYZ01(YZ102)：全类没有 createBond。配对请求由车机发起，系统弹框，用户点“配对”。
      // 所以这里不再主动发配对，只提示用户留意系统弹框。
      wx.__onBleEvent('needPair', function (p) {
        if (!p || window.__npAsked) return;
        window.__npAsked = 1;
        wx.showModal({
          title: '提示',
          content: '车机马上会弹系统配对框，点「配对」，弹出输密码时输入 005529 即可（不用在 App 里点任何东西）。',
          showCancel: false,
          confirmText: '知道了'
        });
      });
    } catch (e) {}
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
          // 首次进 App 常被判 reason=1/2（密钥不匹配或链路没就绪）。
          // 先删掉手机里这条旧配对记录、断开旧链路，再重配一次——等于“杀掉重进”，最多 3 轮
          if (fails <= 3) {
            try { wx.showToast({ title: '配对没成，正在清理重试…', icon: 'none', duration: 3000 }); } catch (e0) {}
            setTimeout(function () {
              var pr = null;
              try { pr = (ble.unpairDevice ? ble.unpairDevice(mac) : null); } catch (e1) {}
              var again = function () {
                setTimeout(function () { try { ble.bondTo(mac, ''); } catch (e2) {} }, 1500);
              };
              if (pr && pr.then) { pr.then(again, again); } else { again(); }
            }, 1500);
          }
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
    // 静默：不弹任何说明框。系统配对框由系统自己弹，用户点「配对」即可
  }

  var PKE_UN_MIN = 50, PKE_UN_MAX = 90, PKE_GAP = 5;   // 原厂 _step_split = 5 步
  var PKE_LEV = [{ un: 58, lk: 65, t: '近' }, { un: 63, lk: 70, t: '标准' }, { un: 71, lk: 76, t: '远' }];

  function pkeNum(k, d) { var n = parseInt(cfg(k, String(d)), 10); return isNaN(n) ? d : n; }

  // 后台设备表里的 bt_dev 是这台车标定过的距离基准（原厂 updateDisList 就取这个），顺带喂给原生
  function pkeDevBase() {
    try {
      var d = JSON.stringify(api.getStatus() || {});
      var m = /"bt_dev"\s*:\s*"([^"]+)"/.exec(d);
      if (m) return m[1];
    } catch (e) {}
    return '';
  }
  function pkeDb(v) { return v >= 71 ? -80 : (v >= 63 ? -70 : -55); }
  function pkeSens(lk) { return lk <= 66 ? 3 : (lk <= 72 ? 8 : 15); }

  // 原厂 setRssiSettingValue：拖完/点档直接发，不等回包、不弹提示
  function pkePush() {
    var un = pkeNum('kc_pke_un', 70), lk = pkeNum('kc_pke_lk', 8);
    var st = {}; try { st = ble.getState() || {}; } catch (e) {}
    if (!st.connected || !(window.KCBle && window.KCBle.exec303)) {
      cfgSet('kc_pke_push', '0');
      cfgSet('kc_pke_pending', '1');   // 1.0.1774：先记下，连上自动补发
      return Promise.reject(new Error('蓝牙还没连上车机'));
    }
    cfgSet('kc_pke_push', '1');
    // 照原厂原包日志（ble.log 23:01:21）：303461 设置帧是 FF00 11 seq 01 00 50 08 00 00，
    // 也就是 btpke / btpkerate / rssi_unlock / rssi_lock / key_303130 / key_powdey，
    // 原厂这里 **btpkerate 发 0**（表示不动，车机自己是 2），unlock=80(0x50)、lock=8。
    var keys = { operator: '1', btpke: cfg('kc_pke', '1') === '1' ? '1' : '0',
      btpkerate: '0', rssi_unlock: String(Math.abs(un)), rssi_lock: String(lk), key_303130: '0', key_powdey: '0' };
    var once = function () {
      var p = null;
      try { p = window.KCBle.exec303('303461', keys); } catch (e2) { p = Promise.reject(e2); }
      return Promise.resolve(p).catch(function (e3) {
        // 网页层“通道就绪”的门禁会误判；直接让原生发一次，由原生看 gatt 真实状态
        if (!window.__yzExec) throw e3;
        return window.__yzExec('303461', keys);
      });
    };
    // 原厂对 10/11 这类帧也是“没回就换个序号再发”（日志里连续发了 4 次），这里最多补 2 次
    return once().catch(function () {
      return new Promise(function (res) { setTimeout(res, 1000); }).then(once);
    }).catch(function () {
      return new Promise(function (res) { setTimeout(res, 1200); }).then(once);
    }).then(function (r) {
      cfgSet('kc_pke_dev', '1');
      cfgSet('kc_pke_pending', '0');
      return r;
    }).catch(function (e4) { cfgSet('kc_pke_push', '0'); cfgSet('kc_pke_pending', '1'); throw e4; });

  /* 1.0.1774：车机没连上时改的档位只存在手机里，这里每 20 秒看一眼，
     连上车机就自动补发一次，不用用户再跑回设置页点保存。 */
  function pkeAutoFlush() {
    if (cfg('kc_pke_pending', '0') !== '1') return;
    var st0 = {}; try { st0 = ble.getState() || {}; } catch (e0) { return; }
    if (!st0.connected || !(window.KCBle && window.KCBle.exec303)) return;
    pkePush().catch(function () {});
  }
  try { setInterval(pkeAutoFlush, 20000); } catch (eA) {}
  }

  // 原厂 viewDidAppear：BLESend.getRssiSettingValue(true) → 回包把两个圆点摆到车机现值
  function pkeRead() {
    var st = {}; try { st = ble.getState() || {}; } catch (e) {}
    if (!st.connected || !(window.KCBle && window.KCBle.exec303)) return;
    try {
      window.KCBle.exec303('303461', { operator: '0' }).then(function (r) {
        var txt = JSON.stringify((r && (r.raw || r)) || {});
        var mu = /"rssi_unlock"\s*:\s*"?(\d+)/.exec(txt);
        var ml = /"rssi_lock"\s*:\s*"?(\d+)/.exec(txt);
        var mb = /"btpke"\s*:\s*"?(\d)/.exec(txt);
        if (mb) cfgSet('kc_pke', mb[1] === '1' ? '1' : '0');
        if (mu) {
          cfgSet('kc_pke_un', mu[1]);
          // 车机回的是 rssi_unlock，界面显示的是原厂 7 档，这里按最近档位摆回去
          var uv = Math.abs(parseInt(mu[1], 10) || 70), bi = 2, bd = 999;
          for (var i0 = 0; i0 < 7; i0++) {
            var d0 = Math.abs(pkeRateSig(i0) - uv);
            if (d0 < bd) { bd = d0; bi = i0; }
          }
          cfgSet('kc_pke_rate', String(bi));
        }
        if (ml) cfgSet('kc_pke_lk', ml[1]);
        if (mu || ml || mb) { cfgSet('kc_pke_dev', '1'); if (cur === 'pke') viewPke(); }
      }).catch(function () {});
    } catch (e) {}
  }

  function pkeDb(v) { return -Math.abs(parseInt(v, 10) || 70); }
  /* 把专业数字翻成人话：信号值 70 ≈ 3 米（原厂建议值），每 +10 大约远一倍 */
  function sigM(v) { var n = Math.abs(parseInt(v, 10)); if (!n) n = 70; return 3 * Math.pow(2, (n - 70) / 10); }
  function mText(v) { var d = sigM(v); if (d >= 12) return '12 米以外'; if (d < 0.6) return '约 0.5 米'; return '约 ' + d.toFixed(d < 6 ? 1 : 0) + ' 米'; }
  function mToSig(m) { return Math.round(70 + 10 * Math.log(m / 3) / Math.LN2); }
  function sigWord(r) { var a = Math.abs(parseInt(r, 10) || 0); if (a <= 45) return '就在车边'; if (a <= 55) return '离车很近'; if (a <= 65) return '离车不远'; if (a <= 75) return '离车稍远'; return '离车很远'; }
  function sigText(r) { if (r === null || r === undefined || r === '') return '点「测一下」'; var n = parseInt(r, 10); if (isNaN(n)) return '点「测一下」'; return sigWord(n) + '（' + n + 'dBm）'; }
  // 离车落锁这一项在协议里是 rssi_lock（车机判定“你走开了”的信号门限），
  // 原厂说明书叫“关锁灵敏度 6-10”，原厂实际下发值就是 8。它不是秒数、也不是米数，
  // 之前把它翻成“约 15 秒”是我算错，现在只如实显示档位。
  function sensText(v) { return String(parseInt(v, 10) || 8); }
  function pkeSens(v) { var n = parseInt(v, 10); return (n >= 6 && n <= 10) ? n : 8; }

  /* 蓝牙设置 / PKE：照原厂说明书
     ——"站左前门 3 米处查询，把读到的信号值填进开锁信号强度，建议 70；
        自动关锁灵敏度选 6-10，数字小灵敏、数字大开关锁间隔长，不容易频繁开关锁。" */
  var PK2_CSS = '<style>' +
    '.pk2-hero{margin:12px 16px 0;padding:21px 20px 18px;border-radius:22px;background:var(--pri);color:var(--onpri);box-shadow:0 12px 26px rgba(0,0,0,.16)}' +
    '.pk2-htop{display:flex;align-items:center;gap:7px;font-size:12.5px;color:rgba(255,255,255,.92)}' +
    '.pk2-dot{width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.28);flex:none}' +
    '.pk2-dot.off{background:#ffb020;box-shadow:0 0 0 3px rgba(255,176,32,.25)}' +
    '.pk2-hmain{font-size:28px;font-weight:700;margin-top:12px;letter-spacing:.5px;line-height:1.15}' +
    '.pk2-hsub{font-size:12.5px;color:rgba(255,255,255,.78);margin-top:7px}' +
    '.pk2-hbtn{margin-top:17px;width:100%;height:43px;border-radius:22px;border:1px solid rgba(255,255,255,.34);background:rgba(255,255,255,.16);color:#fff;font-size:14.5px}' +
    '.pk2-card{margin:14px 16px 0;background:var(--card);border-radius:20px;padding:2px 0;box-shadow:0 6px 18px rgba(0,0,0,.08)}' +
    '.pk2-row{display:flex;align-items:center;gap:12px;padding:15px 16px;border-bottom:1px solid var(--line)}' +
    '.pk2-row:last-child{border-bottom:0}' +
    '.pk2-t{font-size:15.5px;font-weight:600;color:var(--txt)}' +
    '.pk2-s{font-size:12px;color:var(--sub3);margin-top:3px}' +
    '.pk2-val{font-size:15.5px;font-weight:600;color:var(--pri);flex:none}' +
    '.pk2-ico{width:38px;height:38px;border-radius:12px;background:var(--soft);display:flex;align-items:center;justify-content:center;font-size:18px;flex:none}' +
    '.pk2-dots{display:flex;gap:4px;margin-top:9px}' +
    '.pk2-dots i{display:block;width:21px;height:6px;border-radius:3px;background:var(--line)}' +
    '.pk2-dots i.on{background:var(--pri)}' +
    '.pk2-hint{margin:15px 20px 0;font-size:12.5px;color:var(--sub3);line-height:1.7}' +
    '.pk2-save{margin:15px 16px 24px;width:calc(100% - 32px);height:50px;border-radius:15px;border:none;background:var(--pri);color:var(--onpri);font-size:16px;font-weight:600;box-shadow:0 10px 20px rgba(0,0,0,.18)}' +
    '</style>';

  function pk2Dots(id, n) {
    var el = document.getElementById(id); if (!el) return; var h = '';
    for (var i = 0; i < 5; i++) h += '<i' + (i < n ? ' class="on"' : '') + '></i>';
    el.innerHTML = h;
  }
  function pk2Sig(r) {
    var el1 = document.getElementById('pkSig'), el2 = document.getElementById('pkSigSub');
    if (el1) el1.textContent = parseInt(r, 10) + ' dBm';
    if (el2) el2.textContent = '当前信号强度';
  }
  function pk2UnDots(v) {
    var n = Math.abs(parseInt(v, 10) || 70);
    pk2Dots('pkUnDots', n <= 62 ? 1 : (n <= 67 ? 2 : (n <= 72 ? 3 : (n <= 77 ? 4 : 5))));
  }
  function pk2SensDots(v) { pk2Dots('pkSensDots', Math.max(1, Math.min(5, parseInt(v, 10) - 5))); }

/* ===== 蓝牙PKE配置：照原厂 com.hyll.ghkc 的 blehostset 页 1:1 复刻 =====
     项与文案全部取自原厂包 assets/lang/lang/cn.lang：
       lang.ble.menu.btpke = 无钥匙进入        (app_cfg pos2 bit1)
       lang.ble.menu.btpkerate = 自动感应距离   (7 档：很近/近/比较近/正常/比较远/远/很远)
       lang.ble.menu.bleunlock = 自动开锁
       lang.ble.menu.blelock = 自动关锁         (app_cfg pos2 bit2)
       lang.ble.menu.bleshake = 摇一摇开关锁    (app_cfg pos2 bit3)
       lang.ble.menu.bleshakerate = 摇一摇力度  (7 档：高灵敏/灵敏/低灵敏/正常/较迟钝/迟钝/很迟钝)
       lang.ble.menu.blerole = 后台权限设置
       lang.ble.menu.blelog = 蓝牙日志
     下发还是 303461 那 6 个字节（btpke, btpkerate, rssi_unlock, rssi_lock, key_303130, key_powdey）：
     距离档位换算成 rssi_unlock（1/2/3/5/7/8/9 米），btpkerate 照原厂日志发 0（不动车机自己的值）。
     摇一摇是手机端加速度判定（原厂 Utils/Shake.initShakeParm 就是本机算的），只存本机 + 推给原生。 */
  /* 1.0.1775：把信号换算成"米"，公式跟原生 pkeCalc 完全一致（txPower -48、系数 0.22），
     这样页面上能像原厂那样实时显示"离车多远"，走近走远数字会动。 */
  function pkeMeters(rssi) {
    var r = Number(rssi);
    if (!r || r >= 0 || r <= -100) return null;
    var ratio = r / -48.0;
    var d = (ratio < 1) ? Math.pow(ratio, 10.0) : (0.89976 * Math.pow(ratio, 7.7095) + 0.111);
    d = d * 0.22;
    if (d > 30) d = 30;
    return d;
  }
  var PKE_RATE = [
    { t: '很近', m: 1 }, { t: '近', m: 2 }, { t: '比较近', m: 3 }, { t: '正常', m: 5 },
    { t: '比较远', m: 7 }, { t: '远', m: 8 }, { t: '很远', m: 9 }
  ];
  var SHAKE_RATE = ['高灵敏', '灵敏', '低灵敏', '正常', '较迟钝', '迟钝', '很迟钝'];

  function pkeRateGet() { var n = parseInt(cfg('kc_pke_rate', '2'), 10); return (n >= 0 && n <= 6) ? n : 2; }
  function pkeRateM(i) { return PKE_RATE[Math.max(0, Math.min(6, i))].m; }
  function pkeRateSig(i) { return Math.abs(mToSig(pkeRateM(i))); }
  function shakeRateGet() { var n = parseInt(cfg('kc_shake_lv', '4'), 10); return (n >= 1 && n <= 7) ? n : 4; }

  function viewPke() {
    var on = cfg('kc_pke', '1') === '1';
    var ul = cfg('kc_pke_ul', '1') === '1';
    var lk = cfg('kc_pke_lk2', '1') === '1';
    var rateI = pkeRateGet();
    var un = pkeRateSig(rateI);
    var sens = pkeSens(pkeNum('kc_pke_lk', 8));
    var sig = cfg('kc_pke_rssi', '');
    var shOn = cfg('kc_shake', '0') === '1';
    var shLv = shakeRateGet();

    var PK_IC = {
      key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="3.2"/><path d="M10.4 10.4L19 19"/><path d="M15.6 15.6l-1.8 1.8M18 18l-1.6 1.6"/></svg>',
      near: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3.6v3M12 17.4v3M3.6 12h3M17.4 12h3"/><circle cx="12" cy="12" r="3.6"/></svg>',
      unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="5" y="10.6" width="14" height="9.4" rx="2.4"/><path d="M8.4 10.6V7.8a3.6 3.6 0 0 1 7 .8"/></svg>',
      lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="5" y="10.6" width="14" height="9.4" rx="2.4"/><path d="M8.4 10.6V7.6a3.6 3.6 0 0 1 7.2 0v3"/></svg>',
      shake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="7.4" y="3.6" width="9.2" height="16.8" rx="2.4"/><path d="M4.2 9.2c-.6 1.8-.6 3.8 0 5.6M19.8 9.2c.6 1.8.6 3.8 0 5.6"/></svg>',
      role: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 8.4v4.2l2.8 1.8"/></svg>',
      log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6.6 3.6h7.2l3.6 3.6v13.2H6.6z"/><path d="M9.6 12h6M9.6 15.4h4.2"/></svg>'
    };
    function pkSW(id, t, s, onV, ico) {
      return '<label class="dkx-row"><i class="dkx-i">' + (PK_IC[ico] || '') + '</i>' +
        '<div class="dkx-l"><div class="dkx-t">' + esc(t) + '</div>' + (s ? '<div class="dkx-s">' + esc(s) + '</div>' : '') + '</div>' +
        '<div class="sw"><input type="checkbox" id="' + id + '"' + (onV ? ' checked' : '') + '><span></span></div></label>';
    }
    function pkNV(id, t, s, v, ico) {
      return '<div class="dkx-row" id="' + id + '"><i class="dkx-i">' + (PK_IC[ico] || '') + '</i>' +
        '<div class="dkx-l"><div class="dkx-t">' + esc(t) + '</div>' + (s ? '<div class="dkx-s">' + esc(s) + '</div>' : '') + '</div>' +
        (v ? '<div class="dkx-v">' + esc(String(v)) + '</div>' : '') + '<div class="chev">›</div></div>';
    }

    var connTxt = '正在检查车机…';
    root.innerHTML = '<div class="page dk-page"><div class="safe-top"></div>' +
      PK2_CSS +
      '<div class="dkx-nav">' +
        '<button class="dkx-back" onclick="UI.back()">‹</button>' +
        '<div class="dkx-nt">蓝牙PKE配置</div>' +
        '<div class="dkx-badge' + (on ? ' on' : '') + '" id="pkBadge"><i></i><span id="pkConn">' + connTxt + '</span></div>' +
      '</div>' +

      '<div class="dkx-group" style="margin-top:0">' +
        pkSW('pkSw', '无钥匙进入', '走进车边自动解锁、走开自动上锁', on, 'key') +
        pkNV('pkRate', '自动感应距离', '车机在多远处认到钥匙', PKE_RATE[rateI].t, 'near') +
        pkSW('pkUl', '自动开锁', '靠近车时自动解锁', ul, 'unlock') +
        pkSW('pkLk', '自动关锁', '离开车时自动上锁', lk, 'lock') +
        pkSW('pkShake', '摇一摇开关锁', '摇一下手机开车门锁 / 关车门锁', shOn, 'shake') +
      '</div>' +

      '<div class="dkx-sec">其他</div>' +
      '<div class="dkx-group">' +
        pkNV('pkBg', '后台权限设置', '加入电池优化白名单，后台才不被清掉', '', 'role') +
        pkNV('pkLog', '蓝牙日志', '车控不灵时，把这个文件发给我看', '', 'log') +
      '</div>' +

      '<div class="dkx-sec">进阶 · 手动校准</div>' +
      '<div class="pk2-hero" style="margin:10px 0 0">' +
        '<div class="pk2-htop"><span class="pk2-dot" id="pkDot"></span><span id="pkSigWord">' + (sig ? '当前信号' : '还没读到信号') + '</span></div>' +
        '<div class="pk2-hmain" id="pkDis" style="font-size:34px;letter-spacing:1px">— 米</div>' +
        '<div class="pk2-hsub">手机到车的实时距离（边走边看，数字会跟着变）</div>' +
        '<div class="pk2-hmain" id="pkSig" style="font-size:17px;margin-top:10px">' + (sig ? (parseInt(sig, 10) + ' dBm') : '还没读到') + '</div>' +
        '<div class="pk2-hsub" id="pkSigSub">' + (sig ? '当前信号强度' : '点下面的按钮读一次') + '</div>' +
        '<button class="pk2-hbtn" id="pkQ">读取当前信号值</button>' +
      '</div>' +
      '<div class="dkx-group" style="margin-top:12px">' +
        '<div class="dkx-row" id="pkUnRow"><i class="dkx-i">' + PK_IC.near + '</i>' +
          '<div class="dkx-l"><div class="dkx-t">开锁信号强度</div><div class="dkx-s">手动填，建议 70</div></div>' +
          '<input id="pkUn" class="pke-in" type="number" inputmode="numeric" value="' + un + '"></div>' +
        '<div class="dkx-row" id="pkSens"><i class="dkx-i">' + PK_IC.lock + '</i>' +
          '<div class="dkx-l"><div class="dkx-t">关锁灵敏度</div><div class="dkx-s">6~10，数字小更灵敏</div></div>' +
          '<div class="dkx-v" id="pkSensV">' + sensText(sens) + '</div><div class="chev">›</div></div>' +
      '</div>' +
      '<button class="pk2-save" id="pkS">保存并下发到车机</button>' +
      '<div class="dkx-tip">自动感应距离每调远一档，车就会更早认到你；<br>停在地库、车位很窄时建议调“比较近”。</div>' +
      '<div class="dk-tip" id="pkSay" style="margin-top:10px"></div>' +
      '</div>';

    var sayEl = document.getElementById('pkSay');
    function msgOf(e) {
      if (!e) return '通道没连上';
      if (typeof e === 'string') return e;
      return e.errMsg || e.message || e.msg || '通道没连上';
    }
    /* 1.0.1782：用户要求不要再显示“车机没回读/本机设定/正在下发/已下发…”这类技术小字。
       设置本身照旧下发（失败会自动补发），只是不再往界面上写这些解释。 */
    function say(t, bad) {
      return;
    }
    function bleReady() {
      var st = {}; try { st = ble.getState() || {}; } catch (e) {}
      return !!(st.connected || st.conn);
    }
    // 每次改动都把整组 PKE 参数推给原生（自动开锁/关锁是原生判定的门闸）
    function pushNative() {
      try {
        if (window.__ble) window.__ble('pkeset', {
          on: cfg('kc_pke', '1') === '1' ? '1' : '0',
          unlock: pkeDb(cfg('kc_pke_un', '70')),
          sens: pkeSens(cfg('kc_pke_lk', '8')),
          ul: cfg('kc_pke_ul', '1'), lk: cfg('kc_pke_lk2', '1'),
          rate: String(pkeRateGet()), dis: pkeDevBase()
        });
      } catch (e) {}
    }
    function pushShake() {
      try {
        if (window.__ble) window.__ble('shakeCfg', { on: cfg('kc_shake', '0'), lv: String(shakeRateGet()) });
      } catch (e) {}
    }

    // 顶部：现在到底连没连上车机
    setTimeout(function () {
      var el = document.getElementById('pkConn'); if (!el) return;
      var badge = document.getElementById('pkBadge');
      var stc = {}; try { stc = ble.getState() || {}; } catch (e) {}
      var c = !!(stc.connected || stc.conn);
      var nm = stc.name || stc.deviceId || stc.mac || '';
      var tn = '';
      try { tn = String((JSON.parse(wx.getStorageSync('kc_devmeta') || '{}') || {}).bt_name || '').toUpperCase(); } catch (eT) {}
      var nmU = String(nm).toUpperCase();
      var wrong = c && tn.length >= 6 && nmU.indexOf(tn.slice(0, 6)) < 0;
      if (c && wrong) { if (badge) badge.className = 'dkx-badge'; el.textContent = '连的不是本车'; }
      else if (c) { if (badge) badge.className = 'dkx-badge on'; el.textContent = '车机已连接'; }
      else { if (badge) badge.className = 'dkx-badge'; el.textContent = '车机未连接'; }
    }, 300);

    // ── 无钥匙进入（主开关）
    document.getElementById('pkSw').addEventListener('change', function () {
      var want = this.checked ? '1' : '0';
      cfgSet('kc_pke', want);
      cfgSet('kc_pke_user', '1');       // 记下“用户亲手改过”，以后不再按默认强开
      vibr(20);
      pushNative();
      say(want === '1' ? '正在把“打开无钥匙进入”下发到车机…' : '正在把“关闭无钥匙进入”下发到车机…');
      if (!bleReady()) { say('车机没连上，先存在手机上，连上后自动下发', true); return; }
      pkePush().then(function () {
        say(want === '1' ? '已下发：车机侧无钥匙进入已打开' : '已下发：车机侧无钥匙进入已关闭');
      }).catch(function (e) { say('没发到车机（' + msgOf(e) + '），已只存手机本地', true); });
    });

    // ── 自动感应距离：原厂 7 档，选完立刻下发 rssi_unlock
    document.getElementById('pkRate').addEventListener('click', function () {
      wx.showActionSheet({
        itemList: PKE_RATE.map(function (r, i) { return r.t + '（约 ' + r.m + ' 米' + (i === 2 ? '，默认' : '') + '）'; }),
        success: function (r) {
          var i = r.tapIndex || 0;
          cfgSet('kc_pke_rate', String(i));
          cfgSet('kc_pke_un', String(pkeRateSig(i)));
          var v = document.querySelector('#pkRate .dkx-v'); if (v) v.textContent = PKE_RATE[i].t;
          var inp = document.getElementById('pkUn'); if (inp) inp.value = String(pkeRateSig(i));
          pushNative();
          say('正在下发：自动感应距离「' + PKE_RATE[i].t + '」（信号 ' + pkeRateSig(i) + '）…');
          if (!bleReady()) {
            say('车机没连上，已存在手机里，连上会自动补发', true);
            try { wx.showToast({ title: '车机没连上，已记下', icon: 'none', duration: 2200 }); } catch (eT) {}
            return;
          }
          pkePush().then(function () {
            say('已下发：自动感应距离「' + PKE_RATE[i].t + '」，正在回读车机确认…');
            setTimeout(function () { try { pkeRead(); } catch (e) {} }, 800);   // 回读后页面上会显示车机实际档位
          }).catch(function (e) {
            say('没发到车机（' + msgOf(e) + '），已只存手机本地，连上会自动补发', true);
            try { wx.showToast({ title: '没发到车机：' + msgOf(e), icon: 'none', duration: 2600 }); } catch (eT2) {}
          });
        }
      });
    });

    // ── 自动开锁 / 自动关锁：本机判定门闸（原生 pkeUl / pkeLk）
    document.getElementById('pkUl').addEventListener('change', function () {
      cfgSet('kc_pke_ul', this.checked ? '1' : '0');
      vibr(15); pushNative();
      say(this.checked ? '已打开自动开锁：靠近车会自己开' : '已关闭自动开锁：只在手机上点才开');
    });
    document.getElementById('pkLk').addEventListener('change', function () {
      cfgSet('kc_pke_lk2', this.checked ? '1' : '0');
      vibr(15); pushNative();
      say(this.checked ? '已打开自动关锁：离开车会自己锁' : '已关闭自动关锁：走开不会自动锁');
    });

    // ── 摇一摇开关锁 / 力度（原厂 7 档，手机端加速度判定）
    document.getElementById('pkShake').addEventListener('change', function () {
      cfgSet('kc_shake', this.checked ? '1' : '0');
      vibr(15); pushShake();
      say(this.checked ? '摇一摇已打开：锁着时摇一下开锁，开着时摇一下上锁' : '摇一摇已关闭');
    });
    var _pkSR = document.getElementById('pkShakeRate');
    if (_pkSR) _pkSR.addEventListener('click', function () {
      wx.showActionSheet({
        itemList: SHAKE_RATE.map(function (t, i) { return t + (i === 3 ? '（默认）' : ''); }),
        success: function (r) {
          var lv = (r.tapIndex || 0) + 1;
          cfgSet('kc_shake_lv', String(lv));
          var v2 = document.querySelector('#pkShakeRate .dkx-v'); if (v2) v2.textContent = SHAKE_RATE[lv - 1];
          pushShake();
          say('摇一摇力度：' + SHAKE_RATE[lv - 1]);
        }
      });
    });

    // ── 后台权限设置（原厂 blerole）
    document.getElementById('pkBg').addEventListener('click', function () {
      wx.showActionSheet({
        itemList: ['加入电池优化白名单（推荐）', '应用设置（自启动 / 通知）', '查看现在有没有加入'],
        success: function (r) {
          var ti = r.tapIndex || 0;
          if (ti === 1) {
            try { window.__ble && window.__ble('openAppSettings', {}); } catch (e) {}
            return;
          }
          var p = window.__ble ? window.__ble('batteryOpt', { check: ti === 2 ? '1' : '0' }) : Promise.reject(new Error('no'));
          Promise.resolve(p).then(function (o) {
            var okv = !!(o && o.opt);
            if (ti === 2) {
              wx.showModal({ title: okv ? '已在白名单' : '还没加入', content: okv ? '后台不会被系统清掉，PKE 能一直守着。' : '没加入的话，息屏一会儿 App 会被系统清掉，PKE 就失灵了。点第一项去加。', showCancel: false });
            } else {
              say(okv ? '已经在电池优化白名单里了' : '系统会弹一个确认框，点「允许」就行');
            }
          }).catch(function () { wx.showToast({ title: '打不开系统设置', icon: 'none' }); });
        }
      });
    });

    // ── 蓝牙日志（原有能力，不动）
    document.getElementById('pkLog').addEventListener('click', function () {
      wx.showActionSheet({
        itemList: ['导出日志（发给我）', '日志存在哪（照着去找）', '清空日志重新记'],
        success: function (r) {
          if ((r.tapIndex || 0) === 0) {
            var pe = window.__ble ? window.__ble('logexport', {}) : Promise.reject(new Error('no'));
            Promise.resolve(pe).then(function (o) {
              var pa2 = (o && o.path) ? o.path : '';
              wx.showModal({ title: pa2 ? '已导出' : '导出失败', content: pa2 ? ('去「文件管理 → 下载 → KcBleLog」找：\n' + pa2) : '日志目录写不进去', showCancel: false });
            }).catch(function () { wx.showToast({ title: '导出失败', icon: 'none' }); });
            return;
          }
          if ((r.tapIndex || 0) === 1) {
            var pr = window.__ble ? window.__ble('logpath', {}) : Promise.reject(new Error('no'));
            Promise.resolve(pr).then(function (o) {
              var p2 = (o && o.path) ? o.path : '';
              wx.showModal({
                title: '蓝牙日志在这里',
                content: p2 ? ('用手机「文件管理」打开：Android → media → com.hyll.whkc → ble.log，把这个文件发微信给我就行。') : '日志还没开始记（先连一次车机再说）',
                showCancel: false, confirmText: '知道了'
              });
              if (p2) say('日志位置：' + p2);
            }).catch(function () {
              wx.showModal({ title: '读不到', content: '日志功能没上线（这个包是旧版）', showCancel: false });
            });
          } else {
            var pc = window.__ble ? window.__ble('logclear', {}) : Promise.reject(new Error('no'));
            Promise.resolve(pc).then(function () { say('日志已清空。现在去开车门、上车走开，回来再发我。'); })
              .catch(function () { say('清空失败', true); });
          }
        }
      });
    });

    // ── 进阶：关锁灵敏度 6~10（原有能力，不动）
    document.getElementById('pkSens').addEventListener('click', function () {
      wx.showActionSheet({
        itemList: ['6', '7', '8（原厂默认）', '9', '10'],
        success: function (r) {
          var v = 6 + (r.tapIndex || 0);
          cfgSet('kc_pke_lk', String(v));
          var el = document.getElementById('pkSensV'); if (el) el.textContent = sensText(v);
          pushNative();
          say('正在下发：关锁灵敏度 ' + sensText(v) + '…');
          if (!bleReady()) { say('车机没连上，已存手机；连上后再点一次保存', true); return; }
          pkePush().then(function () { say('已生效：关锁灵敏度 ' + sensText(v) + '，走开几步试试会不会自己锁'); })
            .catch(function (e2) { say('没发到车机（' + msgOf(e2) + '），已只存手机本地', true); });
        }
      });
    });

    // 当前信号强度：每 3 秒自己刷一次
    function refreshSig() {
      if (cur !== 'pke') return;
      if (!window.__bleRssi) return;
      window.__bleRssi().then(function (r) {
        if (r && r.rssi != null) {
          pk2Sig(r.rssi); cfgSet('kc_pke_rssi', String(r.rssi));
          var m = pkeMeters(r.rssi);
          var el = document.getElementById('pkDis');
          if (el) el.textContent = (m === null ? '—' : (m < 1 ? m.toFixed(2) : m.toFixed(1))) + ' 米';
        }
      }).catch(function () {});
    }
    refreshSig();
    var tSig = setInterval(refreshSig, 1200);
    setTimeout(function () { if (cur !== 'pke') clearInterval(tSig); }, 1000 * 60 * 60);

    // 读取当前信号值：抄进“开锁信号强度”
    function doQuery() {
      if (!window.__bleRssi) { wx.showModal({ title: '读不到', content: '蓝牙还没连上车机。', showCancel: false }); return; }
      window.__bleRssi().then(function (r) {
        if (!r || r.rssi == null) { wx.showModal({ title: '读不到', content: '蓝牙还没连上车机。', showCancel: false }); return; }
        var v = Math.abs(parseInt(r.rssi, 10));
        pk2Sig(r.rssi);
        var inp = document.getElementById('pkUn'); if (inp) inp.value = v;
        cfgSet('kc_pke_rssi', String(r.rssi)); cfgSet('kc_pke_un', String(v));
        wx.showToast({ title: '当前 ' + parseInt(r.rssi, 10) + ' dBm，已填进开锁信号强度 ' + v, icon: 'none' });
      }).catch(function () {
        wx.showModal({ title: '读不到', content: '蓝牙还没连上车机。', showCancel: false });
      });
    }

    function doSave() {
      var unV = Math.min(100, Math.abs(parseInt(document.getElementById('pkUn').value, 10) || 70));
      var sensV = pkeSens(cfg('kc_pke_lk', '8'));
      cfgSet('kc_pke_un', String(unV)); cfgSet('kc_pke_lk', String(sensV));
      document.getElementById('pkUn').value = unV;
      pushNative();
      say('正在下发：开锁信号强度 ' + unV + '、关锁灵敏度 ' + sensV + '…');
      if (!bleReady()) { say('车机没连上，已只存手机本地，连上后自动下发', true); return; }
      pkePush().then(function () {
        cfgSet('kc_pke_dev', '1');
        say('已生效：开锁信号强度 ' + unV + '，关锁灵敏度 ' + sensV);
      }).catch(function (e4) { say('没发到车机（' + msgOf(e4) + '），已只存手机本地', true); });
    }

    document.getElementById('pkQ').addEventListener('click', doQuery);
    document.getElementById('pkS').addEventListener('click', doSave);

    pushNative(); pushShake();
    // 进页面先从车机读一次真实参数（303461 operator=0）
    setTimeout(function () {
      if (!bleReady()) { say('车机没连上，下面的设置暂时只存在手机上', true); return; }
      say('正在从车机读取当前 PKE 参数…');
      try { pkeRead(); } catch (e5) {}
      setTimeout(function () { if (cur === 'pke') say(''); }, 3000);
    }, 400);
  }

/* ===== NFC卡匹配：照原厂 widget.device.nfc_mng + nfc_detl =====
     原厂这套就是「卡位列表 + 写卡/删除」：
       列表 100140   body.rows[] = idx / status / nfc_name / create_date
       改名 100143   { tid, idx, nfc_name }
       写卡 303167   蓝牙帧 3C 9301 + idx（让车机进写卡模式，再把卡贴上去）
       删卡 303168   蓝牙帧 3C 9302 + idx
     status=1 表示这个卡位已经写过卡（原厂该行显示红色「删除」），0 是空卡位（显示「写卡」）。 */
  var nfcCache = null, nfcLoading = false;

  function nfcDate(v) {
    var n = parseInt(v, 10);
    if (!n || isNaN(n)) return '';
    if (n > 1e12) n = Math.floor(n / 1000);
    var d = new Date(n * 1000);
    function p2(x) { return (x < 10 ? '0' : '') + x; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
      p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
  }

  function viewNfc() {
    var IC_NFC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.2 8.4a10 10 0 0 1 0 7.2"/><path d="M7.8 6.6a14 14 0 0 1 0 10.8"/><path d="M11.4 4.8a18 18 0 0 1 0 14.4"/><path d="M15 8.4v7.2"/><rect x="17.4" y="6" width="3.2" height="12" rx="1.2"/></svg>';

    root.innerHTML = '<div class="page dk-page"><div class="safe-top"></div>' +
      '<div class="dkx-nav">' +
        '<button class="dkx-back" onclick="UI.back()">‹</button>' +
        '<div class="dkx-nt">NFC卡匹配</div>' +
        '<div class="dkx-badge" id="nfcBadge"><i></i><span id="nfcConn">正在检查车机…</span></div>' +
      '</div>' +
      '<div class="dkx-tip" style="margin:2px 6px 12px;text-align:left">把 NFC 卡贴到车机读卡区就能写入。<br>写好的卡可以当钥匙用：贴一下开门，再贴一下上锁。</div>' +
      '<div id="nfcList"><div class="dkx-tip">正在读取卡位…</div></div>' +
      '<div class="dk-tip" id="nfcSay" style="margin-top:14px"></div>' +
      '</div>';

    var sayEl = document.getElementById('nfcSay');
    /* 1.0.1782：用户要求不要再显示“车机没回读/本机设定/正在下发/已下发…”这类技术小字。
       设置本身照旧下发（失败会自动补发），只是不再往界面上写这些解释。 */
    function say(t, bad) {
      return;
    }
    function bleLinked() {
      var st = {}; try { st = ble.getState() || {}; } catch (e) {}
      return !!(st.connected || st.conn);
    }

    // 顶部车机连接状态
    setTimeout(function () {
      var el = document.getElementById('nfcConn'); if (!el) return;
      var badge = document.getElementById('nfcBadge');
      var c = bleLinked();
      if (c) { if (badge) badge.className = 'dkx-badge on'; el.textContent = '车机已连接'; }
      else { if (badge) badge.className = 'dkx-badge'; el.textContent = '车机未连接'; }
    }, 300);

    function rowHtml(r) {
      var written = String(r.status) === '1';
      var d = nfcDate(r.date);
      return '<div class="dkx-row" data-idx="' + esc(r.idx) + '" style="align-items:flex-start">' +
        '<i class="dkx-i">' + IC_NFC + '</i>' +
        '<div class="dkx-l" style="padding-top:2px">' +
          '<div class="dkx-t">名称：' + esc(r.name || '未命名') + '</div>' +
          (d ? '<div class="dkx-s">写卡日期：' + esc(d) + '</div>' : '<div class="dkx-s">还没写过卡</div>') +
          '<div class="dkx-s" style="margin-top:4px;color:' + (written ? '#12a05a' : '#94a3b6') + '">' +
            (written ? '已写卡 · 可以直接开门' : '空卡位 · ' + (bleLinked() ? '可以写卡' : '车机没连上，先连车机')) + '</div>' +
        '</div>' +
        '<div class="nfc-act' + (written ? ' red' : '') + '" data-act="' + (written ? 'del' : 'write') + '" data-idx="' + esc(r.idx) + '">' +
          (written ? '删除' : '写卡') + '</div>' +
      '</div>';
    }

    function render(list) {
      var box = document.getElementById('nfcList'); if (!box) return;
      if (!list || !list.length) {
        box.innerHTML = '<div class="dkx-tip">这台车没有可用的 NFC 卡位</div>';
        return;
      }
      var h = '<div class="dkx-group" style="margin-top:0">';
      list.forEach(function (r) { h += rowHtml(r); });
      h += '</div>';
      h += '<div class="dkx-tip" style="margin-top:10px">共 ' + list.length + ' 个卡位，已写卡 ' +
        list.filter(function (r) { return String(r.status) === '1'; }).length + ' 张</div>';
      box.innerHTML = h;

      box.querySelectorAll('.nfc-act').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation();
          doAct(b.getAttribute('data-act'), b.getAttribute('data-idx'));
        });
      });
      box.querySelectorAll('.dkx-row[data-idx]').forEach(function (rw) {
        rw.addEventListener('click', function () { openDetail(rw.getAttribute('data-idx')); });
      });
    }

    function load(tip) {
      if (!api.hasSession || !api.hasSession()) { render([]); say('还没登录，先登录再看卡位', true); return; }
      if (nfcLoading) return;
      nfcLoading = true;
      Promise.resolve(api.fetchNfcList()).then(function (res) {
        nfcLoading = false;
        if (!res || !res.ok) {
          render([]);
          say('读不到卡位（' + ((res && res.msg) || '网络') + '），点下面重试', true);
          var box = document.getElementById('nfcList');
          if (box) box.innerHTML = '<div class="dkx-tip" id="nfcRetry" style="text-decoration:underline">点这里重试</div>';
          var rb = document.getElementById('nfcRetry');
          if (rb) rb.addEventListener('click', function () { load(); });
          return;
        }
        nfcCache = res.rows;
        render(res.rows);
        if (tip) say(tip);
      }).catch(function (e) {
        nfcLoading = false;
        say('读不到卡位：' + ((e && e.message) || e), true);
      });
    }

    // 写卡 / 删卡：都是蓝牙帧，必须先连上车机
    function doAct(act, idx) {
      var isWrite = act === 'write';
      if (!bleLinked()) {
        wx.showModal({ title: '车机没连上', content: '写卡和删卡都要通过车机发指令，先把蓝牙连上（点蓝牙设置 → 蓝牙扫描）。', showCancel: false });
        return;
      }
      wx.showModal({
        title: isWrite ? '写卡确认' : '删除确认',
        content: isWrite
          ? '现在会让车机进入写卡模式，接着把 NFC 卡贴到车机读卡区（约 5 秒）。可以吗？'
          : '这张卡删掉后就不能用来开门了，确定删？',
        confirmText: isWrite ? '开始写卡' : '删除',
        success: function (r) {
          if (!r.confirm) return;
          var p = window.KCBle && window.KCBle.exec303
            ? window.KCBle.exec303(isWrite ? '303167' : '303168', { idx: parseInt(idx, 10) || 0 })
            : Promise.reject(new Error('这条命令没上线'));
          say(isWrite ? '正在让车机进入写卡模式…' : '正在删除这张卡…');
          Promise.resolve(p).then(function () {
            vibr(20);
            if (isWrite) {
              wx.showModal({
                title: '车机已进写卡模式',
                content: '把 NFC 卡贴到车机（或门把手）读卡区，听到提示音就是写好了。\n写好后点「刷新」看状态。',
                showCancel: false, confirmText: '知道了'
              });
              say('已下发写卡指令，贴卡就行（8 秒后自动刷新）');
            } else {
              say('删除指令已下发，8 秒后自动刷新');
            }
            setTimeout(function () { if (cur === 'nfc') load('已刷新'); }, 8000);
          }).catch(function (e) {
            say('没发出去：' + ((e && (e.errMsg || e.message)) || '车机没连上'), true);
          });
        }
      });
    }

    // 详情（原厂 nfc_detl：序号 / 名称 / 写卡日期，可改名保存 100143）
    function openDetail(idx) {
      var r = null;
      (nfcCache || []).forEach(function (x) { if (String(x.idx) === String(idx)) r = x; });
      if (!r) return;
      var d = nfcDate(r.date);
      var written = String(r.status) === '1';
      wx.showModal({
        title: '卡位 ' + r.idx,
        content: '名称：' + (r.name || '未命名') + '\n' +
          '写卡日期：' + (d || '还没写过卡') + '\n' +
          '状态：' + (written ? '已写卡' : '空卡位'),
        confirmText: '改名', cancelText: '关闭',
        success: function (res) {
          if (!res.confirm) return;
          askInput('给这张卡起个名字', r.name || ('卡 ' + r.idx), function (v) {
            var nm = String(v || '').trim();
            if (!nm) { wx.showToast({ title: '名字不能空着', icon: 'none' }); return; }
            say('正在改名字…');
            Promise.resolve(api.saveNfcName(r.idx, nm)).then(function (o) {
              if (o && o.ok) { say('名字已改：' + nm); load(); }
              else { say('改名字没成功（' + ((o && o.msg) || '服务器') + '）', true); }
            }).catch(function (e) { say('改名字失败：' + ((e && e.message) || e), true); });
          });
        }
      });
    }

    load();
  }

  function viewBle() {
    setTimeout(function () {
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (st.connected) { try { autoPairIfNeeded(); } catch (e) {} }
    }, 800);
    /* 照东风本田 1.0.32（com.hyll.ghkc）widget/bluebooth/bt_mng.xml 的「蓝牙设置」页：
       蓝牙扫描 → 蓝牙 → 蓝牙连接振动 → 蓝牙PKE配置 → 蓝牙手机配对（原厂就这 5 项，不含摇一摇） */
    var DK_IC = {
      scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4a8 8 0 1 1-5.7 2.4"/><path d="M12 8a4 4 0 1 1-2.8 1.2"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>',
      bt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.6 5.6l6.8 5.4-6.8 5.4V4.8l6.8 5.4"/><path d="M15.4 16.4L8.6 11"/></svg>',
      vib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="8.4" y="4.2" width="7.2" height="15.6" rx="2"/><path d="M4.4 9.6c-.7 1.6-.7 3.2 0 4.8M19.6 9.6c.7 1.6.7 3.2 0 4.8"/></svg>',
      key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="3.2"/><path d="M10.4 10.4L19 19"/><path d="M15.6 15.6l-1.8 1.8M18 18l-1.6 1.6"/></svg>',
      pair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9.6 14.4a3.6 3.6 0 0 1 0-5.1l1.4-1.4a3.6 3.6 0 0 1 5.1 5.1l-.9.9"/><path d="M14.4 9.6a3.6 3.6 0 0 1 0 5.1l-1.4 1.4a3.6 3.6 0 0 1-5.1-5.1l.9-.9"/></svg>',
      shake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="7.4" y="3.6" width="9.2" height="16.8" rx="2.4"/><path d="M4.2 9.2c-.6 1.8-.6 3.8 0 5.6M19.8 9.2c.6 1.8.6 3.8 0 5.6"/></svg>',
      nfc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.2 8.4a10 10 0 0 1 0 7.2"/><path d="M7.8 6.6a14 14 0 0 1 0 10.8"/><path d="M11.4 4.8a18 18 0 0 1 0 14.4"/><path d="M15 8.4v7.2"/><rect x="17.4" y="6" width="3.2" height="12" rx="1.2"/></svg>',
      wash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4.2c3 3.9 4.6 6.2 4.6 8.6A4.6 4.6 0 0 1 12 17.4a4.6 4.6 0 0 1-4.6-4.6c0-2.4 1.6-4.7 4.6-8.6z"/><path d="M12 19.6v1.2"/></svg>'
    };
    function dkNav(id, t, v, ico) {
      return '<div class="dkx-row" id="' + id + '"><i class="dkx-i">' + (DK_IC[ico] || '') + '</i>' +
        '<div class="dkx-l"><div class="dkx-t">' + t + '</div></div>' +
        (v ? '<div class="dkx-v">' + esc(String(v)) + '</div>' : '') +
        '<div class="chev">›</div></div>';
    }
    function dkSw(id, on, t, ico) {
      return '<label class="dkx-row"><i class="dkx-i">' + (DK_IC[ico] || '') + '</i>' +
        '<div class="dkx-l"><div class="dkx-t">' + t + '</div></div>' +
        '<div class="sw"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span></span></div></label>';
    }

    var btSt0 = {};
    try { btSt0 = ble.getState() || {}; } catch (eB0) {}
    var btReal = (btSt0 && btSt0.available !== undefined) ? !!btSt0.available
               : ((btSt0 && btSt0.enabled !== undefined) ? !!btSt0.enabled : null);
    var bOn = (btReal === null) ? (cfg('kc_bt_sw', '1') === '1') : btReal;
    // 每次进页面把开关状态同步一次给原生（清缓存/重装后原生那边可能还是旧值）
    try {
      if (window.__btSwitch && window.__btSwLast !== bOn) {
        window.__btSwLast = bOn;
        window.__btSwitch(bOn);
      }
    } catch (eS0) {}
    var vOn = cfg('kc_bt_vib', '1') === '1';
    var shOn = cfg('kc_shake', '0') === '1';
    var shLvTxt = ({ '1': '迟钝', '2': '标准', '3': '灵敏' })[cfg('kc_shake_lv', '3')] || '灵敏';
    var bt = {};
    try { bt = ble.getState() || {}; } catch (e) {}

    root.innerHTML = '<div class="page dk-page"><div class="safe-top"></div>' +
      '<div class="dkx-nav">' +
        '<button class="dkx-back" onclick="UI.back()">‹</button>' +
        '<div class="dkx-nt">蓝牙设置</div>' +
      '</div>' +
      '<div class="dkx-group" style="margin-top:0">' +
        dkNav('blScan', '蓝牙扫描', '', 'scan') +
        dkSw('blSw', bOn, '蓝牙', 'bt') +
        dkSw('blVib', vOn, '蓝牙连接振动', 'vib') +
        dkNav('blPke', '蓝牙PKE配置', '', 'key') +
        dkNav('blPair', '蓝牙手机配对', bt.connected ? '已配对' : '未配对', 'pair') +
      '</div>' +
      '<div class="dkx-sec">钥匙</div>' +
      '<div class="dkx-group">' +
        dkNav('blNfc', 'NFC卡匹配', '', 'nfc') +
      '</div>' +
      '<div class="dkx-sec">场景</div>' +
      '<div class="dkx-group">' +
        dkNav('toWash', '洗车模式', washOnNow() ? '已开启' : '未开启', 'wash') +
      '</div>' +
      '<div class="bl-sys" id="blSysList" style="display:none"></div>' +
      '<div class="dk-link" id="blSysBt" style="display:none">系统蓝牙设置</div>' +
      '</div>';
    try { if (window.AndroidUi && AndroidUi.dark) AndroidUi.dark('0'); } catch (e) {}

    // 数字钥匙页里的蓝牙诊断（用户要求搬到这里，一进来看得见，不用再翻到别的页）
    function diagText(r) {
      var lines = [];
      lines.push('链路 ' + (r.conn || '?') + '　握手 ' + (Number(r.hs) ? '已通过' : '未通过') + '　会话密钥 ' + (r.randkey ? String(r.randkey).slice(-6) : '—'));
      lines.push('设备 ' + (r.name || '—') + '　' + (r.mac || ''));
      lines.push('服务 ' + (r.svc ? String(r.svc).substr(4, 4).toUpperCase() : '—') +
                 '　写/通知 ' + (r.ch ? String(r.ch).substr(4, 4).toUpperCase() : '—') +
                 '　通知开关 ' + (r.desc || '—'));
      lines.push('收 ' + r.rx + ' 帧　发 ' + (r.anyWr || 0) + ' 条　写成功/失败 ' + (r.wr || '—') + '　序号 ' + (r.seq || '—'));
      lines.push('写队列 ' + (Number(r.qbusy) ? '忙（1 条在发）' : '空闲') + '　待发 ' + (r.qlen || 0) + ' 条');
      if (r.last3a) lines.push('车机应答 ' + r.last3a);
      return lines.join('\n');
    }
    function fillFrames(r) {
      var fe = document.getElementById('blFrames');
      if (!fe) return;
      var tx = String(r.txlog || '').trim().split(/\s+/).filter(function (x) { return x; }).slice(-6).join('\n');
      var rx = String(r.rxlog || '').trim().split(/\s+/).filter(function (x) { return x; }).slice(-6).join('\n');
      fe.innerHTML = (tx ? '<b style="color:#456">最近发：</b>' + esc(tx) + '<br>' : '') +
                     (rx ? '<b style="color:#456">最近收：</b>' + esc(rx) : '');
    }

    // 蓝牙通道自检：把原生那边「连接 / 通知 / 首帧 / 回包」实时写到提示行，连不上时能直接看到卡在哪一步
    try { if (window.__dgT) clearInterval(window.__dgT); } catch (e) {}
    (function diagTick() {
      var el = document.getElementById('blDiag');
      if (!el) { try { clearInterval(window.__dgT); } catch (e) {} return; }
      if (!window.__yzState) { el.textContent = '诊断：这个壳没有原生蓝牙通道'; return; }
      window.__yzState().then(function (r) {
        if (!r) return;
        try { el.textContent = diagText(r); } catch (eD1) {}
        if (true) { fillFrames(r); return; }
        el.textContent = '自检 · 链路' + (r.linked ? '有' : '无') +
          ' · 握手' + (Number(r.hs) ? '已通过' : '未通过') +
          ' · 回包' + r.rx + ' 帧' + (r.types ? '（类型 ' + String(r.types).trim() + '）' : '') +
          (r.anyWr ? (' · 已发指令' + r.anyWr + ' 条') : '') +
          (r.seq ? (' · 本机序号' + r.seq) : '') +
          (r.last3a ? (' · 车机应答 ' + r.last3a) : '') +
          (__bondLast ? (' · ' + __bondLast) : '') +
          (window.__clsTxt ? (' · ' + window.__clsTxt) : '') +
          (function (d) { try { return d && d.length ? (' · ' + String(d[d.length - 1])) : ''; } catch (e) { return ''; } })((bleSt() || {}).diag);
        // 收发帧原文：控车不动时，把这两行截给客服，一看就知道是帧没到、还是车机拒绝
        var fe = document.getElementById('blFrames');
        if (fe) {
          var tx = String(r.txlog || ''), rx = String(r.rxlog || '');
          fe.innerHTML = (tx ? '<b style="color:#456">发：</b>' + esc(tx) + '<br>' : '') +
                         (rx ? '<b style="color:#456">收：</b>' + esc(rx) : '');
        }
      }).catch(function () {});
    })();
    try { window.__dgT = setInterval(function () {
      var el = document.getElementById('blDiag');
      if (!el) { clearInterval(window.__dgT); window.__dgT = 0; return; }
      if (!window.__yzState) return;
      window.__yzState().then(function (r) {
        var e2 = document.getElementById('blDiag');
        if (!r || !e2) return;
        try { e2.textContent = diagText(r); } catch (eD2) {}
        try { fillFrames(r); } catch (eD3) {}
      }).catch(function () {});
    }, 2000); } catch (e) {}

    // 经典蓝牙扫描结果（换车/配对能不能成，就看这一行有没有本车）
    if (window.__onBleEvent) {
      window.__onBleEvent('classicList', function (o) {
        try {
          var n = (o && o.names) ? String(o.names) : '';
          window.__clsTxt = '经典扫描：' + (n ? n : '什么都没扫到') + ((o && o.hit) ? '（已发起配对）' : '');
        } catch (e) {}
      });
    }
    document.getElementById('blScan').addEventListener('click', function () {
      vibr(10);
      var st = {};
      try { st = ble.getState() || {}; } catch (e) {}
      if (!st.connected) {
        wx.showModal({
          title: '蓝牙未连接', content: '打开蓝牙扫描页面，手动连接蓝牙？',
          cancelText: '取消', confirmText: '打开',
          success: function (r) { if (r.confirm) go('scan'); }
        });
      } else { go('scan'); }
    });

    document.getElementById('blSw').addEventListener('change', function () {
      var self = this;
      var on = self.checked;
      cfgSet('kc_bt_sw', on ? '1' : '0');
      // 开关同步到原生：以前只写网页本地，原生层照旧后台重连，所以“点了像没反应”
      try { if (window.__btSwitch) window.__btSwitch(on); } catch (eS) {}
      vibr(15);
      if (on) {
        // 打开就地生效：不再弹确认框、不再跳扫描页（以前点了只跳到扫描页，像是没反应）
        cfgSet('kc_ble_off', '0');
        try { if (window.__btSwitch) window.__btSwitch(true); } catch (eS3) {}
        wx.openBluetoothAdapter({
          success: function () {
            autoTried = false;
            wx.showToast({ title: '已打开，正在找车机…', icon: 'none' });
            try {
              Promise.resolve(autoConnect({ silent: true, onlyLast: true })).then(function (r) {
                if (r && r.ok) wx.showToast({ title: '已连上车机', icon: 'success' });
              });
            } catch (eA) {}
            viewBle();
          },
          fail: function () {
            self.checked = false; cfgSet('kc_bt_sw', '0');
            try { if (window.__btSwitch) window.__btSwitch(false); } catch (eS4) {}
            wx.showModal({ title: '温馨提示', content: '请先在手机系统里打开蓝牙', showCancel: false });
          }
        });
      } else {
        cfgSet('kc_ble_off', '1');
        try { if (window.__btSwitch) window.__btSwitch(false); } catch (eS2) {}
        try { ble.disconnect(); } catch (e) {}
        try { wx.stopBluetoothDevicesDiscovery({}); } catch (e) {}
        viewBle();
      }
    });

    document.getElementById('blVib').addEventListener('change', function () {
      cfgSet('kc_bt_vib', this.checked ? '1' : '0');
      if (this.checked) vibr(25);
    });

    document.getElementById('blNfc').addEventListener('click', function () {
      vibr(10);
      go('nfc');
    });

    document.getElementById('blPke').addEventListener('click', function () {
      vibr(10);
      // 原厂点「蓝牙PKE」直接进设置页，没连车机也能进（页内会提示“设置只存手机，连上后自动下发”）。
      // 以前这里拦了一道“请先连接蓝牙后再操作”，用户看到的就是“PKE 进不去、不能设置”。
      go('pke');
    });

    function carBondInfo() {
      var m = {};
      try { m = wx.getStorageSync('kc_devmeta') || {}; } catch (e) {}
      var tm = String(m.btMac || '').toUpperCase().replace(/[^0-9A-F]/g, '');
      var tn = String(m.btName || '').toUpperCase();
      var p = window.__bondedList ? window.__bondedList() : Promise.resolve([]);
      return Promise.resolve(p).then(function (r) {
        var list = (r && r.list) ? r.list : (r || []);
        var hit = null;
        for (var i = 0; i < list.length; i++) {
          var d = list[i] || {};
          var nm = String(d.name || '').toUpperCase();
          var mac = String(d.mac || '').toUpperCase().replace(/[^0-9A-F]/g, '');
          if ((tm && mac === tm) || (tn && nm.indexOf(tn) >= 0)) { hit = d; break; }
        }
        return { list: list, hit: hit, tm: tm };
      }).catch(function () { return { list: [], hit: null, tm: tm }; });
    }

    setTimeout(function () {
      // 摇一摇现在在「蓝牙PKE配置」里可开可关（原厂 7 档力度）：这里只按用户当前设置同步给原生，
      // 不再强制关掉 —— 否则用户刚在 PKE 页开的摇一摇，一进蓝牙设置页就被清了。
      try { if (window.__ble) window.__ble('shakeCfg', { on: cfg('kc_shake', '0'), lv: cfg('kc_shake_lv', '4') }); } catch (e) {}
    }, 300);
    document.getElementById('blPair').addEventListener('click', function () {
      // 原厂没有“配对”这一步：断了就重新扫、重新直连，3~5 秒就好
      try { wx.showToast({ title: '正在重连车机…', icon: 'none', duration: 2000 }); } catch (e) {}
      try { if (ble.disconnect) ble.disconnect(); } catch (e) {}
      setTimeout(function () { try { if (ble.startScan) ble.startScan(function () {}); } catch (e) {} }, 1200);
    });

    (function () {
      var box = document.getElementById('blSysList');
      if (!box || !window.__bondedList) return;
      Promise.resolve(window.__bondedList()).then(function (r) {
        var list = (r && r.list) || [];
        if (!list.length) { box.textContent = '系统配对表：空（原厂直连同样不依赖它）'; return; }
        var tm0 = '';
        try { tm0 = String((wx.getStorageSync('kc_devmeta') || {}).btMac || '').toUpperCase(); } catch (e) {}
        var mine = false;
        var txt = list.map(function (d) {
          var nm = String(d.name || '(无名)');
          var mac = String(d.mac || '').toUpperCase();
          if ((tm0 && mac.replace(/[^0-9A-F]/g, '') === tm0.replace(/[^0-9A-F]/g, '')) ||
              (String((wx.getStorageSync('kc_devmeta') || {}).btName || '').toUpperCase().indexOf(nm.toUpperCase()) >= 0) ) mine = true;
          return nm + ' ' + mac;
        }).join(' ｜ ');
        box.textContent = '系统配对表 ' + list.length + ' 台（仅供对照）：' + txt + (mine ? '  ← 车机在里面' : '')
          + (tm0 ? '\n本车蓝牙地址：' + tm0 : '');
      }).catch(function () { box.textContent = '系统配对表：读不到'; });
    })();
    var sb = document.getElementById('blSysBt');
    if (sb) sb.addEventListener('click', function () {
      try { if (window.__openBtSettings) window.__openBtSettings(); } catch (e) {}
    });
    // 直连状态实时显示：原厂根本不看系统配对表，认的是“链路通 + 33 握手过”
    (function pairStat() {
      var el = document.getElementById('blPair');
      if (!el) return;
      var setv = function (txt, ok) {
        var v = el.querySelector('.dkx-v');
        if (!v) {
          v = document.createElement('div'); v.className = 'dkx-v'; el.insertBefore(v, el.querySelector('.chev'));
        }
        v.textContent = txt;
        v.setAttribute('style', ok ? 'color:#16a34a;font-weight:600' : 'color:#60708a');
      };
      var tick = function () {
        Promise.resolve(window.__yzState ? window.__yzState() : {}).then(function (st) {
          var hs = Number((st || {}).hs || 0);
          var link = !!((st || {}).linked);
          var mac0 = '';
          try { mac0 = (ble.getState() || {}).deviceId || ''; } catch (e1) {}
          if (mac0 && ble.bondStateOf) {
            Promise.resolve(ble.bondStateOf(mac0)).then(function (x) {
              var bs = Number(x && x.state);
              if (bs === 12) { setv('已配对·已连接', true); return; }
              if (bs === 11) { setv('配对中…', true); return; }
              if (hs === 1) { setv('已连接·已认证', true); return; }
              if (link) { setv('已连接', true); return; }
              setv('未连接', false);
            }).catch(function () {
              if (hs === 1) { setv('已连接·已认证', true); return; }
              setv(link ? '已连接' : '未连接', link);
            });
            return;
          }
          if (hs === 1) { setv('已连接·已认证', true); return; }
          if (link) { setv('已连接', true); return; }
          setv('未连接', false);
        }).catch(function () { setv('未连接', false); });
      };
      tick();
      setInterval(tick, 3000);
    })();

    var tw = document.getElementById('toWash');
    if (tw) tw.addEventListener('click', function () { washToggleFlow(); });
  }

  var scanning = false;
  var pairMode = false;   // 从“蓝牙手机配对”进来的：连上设备后直接进配对
  async function startScanUi() {
    if (scanning) return;
    // 原生通道在跑的时候，扫描也由原生做（原厂就是一条链路一个扫描器）。
    // 网页再开一个 wx 扫描器，两边抢同一批广播，命中反而更慢，还会互相把链路拆掉。
    var btN = {};
    try { btN = ble.getState() || {}; } catch (eN) {}
    if (window.__ble && window.__yzStart) {
      if (btN.connected) { try { viewScan(); } catch (e) {} return; }
      scanning = true;
      try { await Promise.resolve(window.__ble('kick', {})); } catch (e) {}
      wx.showToast({ title: '正在扫描…', icon: 'none' });
      setTimeout(function () {
        scanning = false;
        if (cur === 'scan') viewScan();
      }, 12000);
      return;
    }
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
      }, 30000);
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
      // 连上就顺手把协议握手办了，别等用户点开锁才现握手
      try { if (ble.ensureReady) ble.ensureReady().catch(function () {}); } catch (e0) {}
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
    if (denySub('没有权限：车牌只有车主能改')) return;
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
      // pos 形如：在某小区附近, 在某条路旁边, 靠近两个路口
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
      topbar('GPS 定位', '<span style="font-size:12px;color:#5f6e85">' + esc(String(dash(d.lastReport))) + '</span>') +
      '<div class="rows" style="margin-top:14px">' +
        '<div class="row"><span class="k">位置描述</span><span class="v" id="gpsAddr">' + esc(addr || (ok ? '坐标 ' + gl.lat.toFixed(5) + ', ' + gl.lng.toFixed(5) + '（反查地址中…）' : '暂无定位')) + '</span></div>' +
        '<div class="row"><span class="k">纬度</span><span class="v">' + (ok ? gl.lat.toFixed(6) : '—') + '</span></div>' +
        '<div class="row"><span class="k">经度</span><span class="v">' + (ok ? gl.lng.toFixed(6) : '—') + '</span></div>' +
        '<div class="row"><span class="k">车辆状态</span><span class="v">' + (d.gps === '1' || d.gps === 1 ? 'GPS 已定位' : 'GPS 未定位') + '</span></div>' +
        '<div class="row"><span class="k">上次停车</span><span class="v" id="parkAddrR">读取中…</span></div>' +
        '<div class="row"><span class="k">停车时间</span><span class="v" id="parkTimeR">—</span></div>' +
      '</div>' +
      '<button class="big-btn" id="parkGo" style="margin-top:14px;display:none">导航到我停车的地方</button>' +
      '<button class="big-btn" id="parkClr" style="margin-top:10px;background:var(--soft);color:var(--sub);box-shadow:none;display:none">清除停车记录</button>' +
      (ok ? '<button class="big-btn" id="openMap" style="margin-top:18px">用手机地图打开</button>' +
        '<button class="big-btn" id="copyPos" style="margin-top:12px;background:var(--soft);color:var(--sub);box-shadow:none">复制坐标</button>'
        : '<div class="empty">车机还没上报位置，开一段路再看</div>') +
      '<div style="text-align:center;font-size:12px;color:#5f6e85;margin-top:18px">坐标已转成国内地图用的火星坐标</div></div>';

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

    // 停车记忆：不单独做页面，就挂在这一页
    parkFillGps();
  }

  function parkAgeText(t) {
    var d = Date.now() - t;
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + '分钟前';
    if (d < 86400000) return Math.floor(d / 3600000) + '小时前';
    return Math.floor(d / 86400000) + '天前';
  }

  // ---------------- 靠近找车：车机广播的信号强弱，越走越强就是越近 ----------------
  var FND = { open: false, val: -127, hist: [], lastAt: 0, timer: null };
  function fndLevel(v) {
    if (v >= -60) return 5;
    if (v >= -70) return 4;
    if (v >= -80) return 3;
    if (v >= -88) return 2;
    if (v > -120) return 1;
    return 0;
  }
  function fndPaint() {
    var lv = fndLevel(FND.val);
    for (var i = 0; i < 5; i++) {
      var b = document.getElementById('fb' + i);
      if (!b) continue;
      var on = i < lv;
      b.style.background = on ? (lv >= 4 ? '#22c55e' : (lv === 3 ? '#eab308' : '#f97316')) : 'rgba(255,255,255,.10)';
    }
    var big = document.getElementById('fndBig');
    var sub = document.getElementById('fndSub');
    var dbm = document.getElementById('fndDbm');
    if (dbm) dbm.textContent = FND.val > -120 ? (FND.val + ' dBm') : '— dBm';
    if (!big) return;
    var head = ['还没收到信号', '很远', '有点远', '中等', '很近', '就在旁边'][lv];
    big.textContent = head;
    big.style.color = lv >= 4 ? '#22c55e' : (lv === 3 ? '#eab308' : (lv <= 1 ? '#94a3b8' : '#f97316'));
    if (!sub) return;
    if (lv === 0) sub.textContent = '蓝牙只有 10~30 米，先走到车所在的楼层再看';
    else if (lv >= 4) sub.textContent = '到车跟前了，按「闪灯鸣笛」让它出声';
    else {
      // 趋势：最近三次平均跟再前面三次比
      var h = FND.hist;
      if (h.length >= 6) {
        var n1 = (h[h.length - 1] + h[h.length - 2] + h[h.length - 3]) / 3;
        var n0 = (h[h.length - 4] + h[h.length - 5] + h[h.length - 6]) / 3;
        if (n1 - n0 > 2) sub.textContent = '正在变强 ↑ 方向对了，继续走';
        else if (n0 - n1 > 2) sub.textContent = '正在变弱 ↓ 换个方向再走';
        else sub.textContent = '信号差不多，慢慢转个方向';
      } else sub.textContent = '举着手机慢慢转一圈，看格数往哪边走';
    }
  }
  function fndFeed(rssi) {
    if (!FND.open || !rssi || rssi > 0) return;
    FND.lastAt = Date.now();
    FND.val = FND.val > -120 ? Math.round(FND.val * 0.6 + rssi * 0.4) : rssi;
    FND.hist.push(rssi);
    if (FND.hist.length > 12) FND.hist.shift();
    fndPaint();
  }
  function openFinder() {
    if (FND.open) return;
    FND.open = true; FND.val = -127; FND.hist = []; FND.lastAt = Date.now();
    var bars = '';
    for (var i = 0; i < 5; i++) {
      var hh = 22 + i * 16;
      bars += '<i style="height:' + hh + 'px" id="fb' + i + '"></i>';
    }
    var m = document.createElement('div');
    m.className = 'fnd-mask';
    m.innerHTML = '<div class="fnd-box">' +
      '<div class="fnd-t">靠近找车</div>' +
      '<div class="fnd-bars">' + bars + '</div>' +
      '<div class="fnd-big" id="fndBig">正在搜车机信号…</div>' +
      '<div class="fnd-sub" id="fndSub">举着手机慢慢转一圈，格数越多就越近</div>' +
      '<div class="fnd-dbm" id="fndDbm">— dBm</div>' +
      '<div class="fnd-btns">' +
        '<button id="fndHorn">闪灯鸣笛</button>' +
        '<button id="fndClose">关闭</button>' +
      '</div>' +
      '<div class="fnd-tip">地下车库没 GPS 也能用，靠的是车机自己的蓝牙</div>' +
      '</div>';
    document.body.appendChild(m);
    fndPaint();
    m.addEventListener('click', function (e) { if (e.target === m) closeFinder(); });
    document.getElementById('fndClose').addEventListener('click', closeFinder);
    document.getElementById('fndHorn').addEventListener('click', function () {
      try { doQuick('find'); } catch (e) {}
    });
    try { window.__ble('findCar', { on: 1 }); } catch (e) {}
    // 连着车机时，原生每 4 秒读一次 RSSI；找车时再补一次主动读
    FND.timer = setInterval(function () {
      if (!FND.open) return;
      if (Date.now() - FND.lastAt > 8000) {
        try {
          window.__ble('rssi', {}).then(function (r) { if (r && r.rssi) fndFeed(r.rssi); }, function () {});
        } catch (e) {}
      }
      if (Date.now() - FND.lastAt > 6000 && FND.val > -120) { FND.val = -127; fndPaint(); }
    }, 4000);
  }
  function closeFinder() {
    FND.open = false;
    if (FND.timer) { clearInterval(FND.timer); FND.timer = null; }
    try { window.__ble('findCar', { on: 0 }); } catch (e) {}
    var m = document.querySelector('.fnd-mask');
    if (m && m.parentNode) m.parentNode.removeChild(m);
  }
  if (window.__onBleEvent) {
    window.__onBleEvent('findRssi', function (o) { if (o && o.rssi) fndFeed(o.rssi); });
    window.__onBleEvent('rssi', function (o) { if (o && o.rssi) fndFeed(o.rssi); });
  }

  // 车辆位置页：卡片里那一行"上次停车"，点了直接导航过去
  function parkFillMap() {
    var row = document.getElementById('pcParkRow');
    if (!row) return;
    if (!window.__ble) { row.style.display = 'flex'; row.querySelector('em').textContent = '读不到'; return; }
    window.__ble('parkLatLng', {}).then(function (r) {
      var at = (r && r.at) || 0;
      var em = row.querySelector('em');
      if (!em) return;
      row.style.display = 'flex';
      if (!at) { em.textContent = '还没有记录（熄火一次就有）'; return; }
      var la = (r && r.lat) || 0, ln = (r && r.lng) || 0;
      var ad = (r && r.addr) || '';
      var src = (r && r.src) || 0;
      var note = src === 1 ? '（车库入口）' : (src === 2 ? '（地库没信号）' : '');
      var base = (ad ? ad : (la && ln ? '已记坐标' : '只记了时间')) + ' · ' + parkAgeText(at) + note;
      em.textContent = base;
      em.style.color = '#3d4c63';
      if (!(la && ln)) return;
      em.style.cursor = 'pointer';
      em.title = '点一下看位置并导航';
      em.addEventListener('click', function () {
        var g = null;
        try { g = api.wgs2gcj(la, ln); } catch (e) { g = { lat: la, lng: ln }; }
        if (MAP) { try { MAP.setView([g.lat, g.lng], 17); } catch (e) {} }
        openNavTo(g.lat, g.lng, '停车的位置');
      });
      if (!ad) {
        revGeo(la, ln, function (nm) {
          if (!nm) return;
          try { window.__ble('parkAddr', { addr: nm }); } catch (e) {}
          var e2 = row.querySelector('em');
          if (e2) e2.textContent = nm + ' · ' + parkAgeText(at) + note;
        });
      }
    }, function () {});
  }

  function parkFillGps() {
    if (!window.__ble) { var a0 = document.getElementById('parkAddrR'); if (a0) a0.textContent = '读不到'; return; }
    window.__ble('parkLatLng', {}).then(function (r) {
      var at = (r && r.at) || 0;
      var A = document.getElementById('parkAddrR');
      var T = document.getElementById('parkTimeR');
      if (!at) {
        if (A) A.textContent = '还没记录过（熄火一次就会有）';
        if (T) T.textContent = '—';
        return;
      }
      var la = (r && r.lat) || 0, ln = (r && r.lng) || 0;
      var src = (r && r.src) || 0;
      var ad = (r && r.addr) || '';
      var note = src === 1 ? '（车库入口，不是车位）' : (src === 2 ? '（车库内没信号，只记了时间）' : '');
      if (T) T.textContent = parkAgeText(at) + note;
      if (A) {
        if (ad) A.textContent = ad;
        else if (la && ln) {
          A.textContent = '解析中…';
          revGeo(la, ln, function (nm) {
            if (!nm) return;
            try { window.__ble('parkAddr', { addr: nm }); } catch (e) {}
            var a2 = document.getElementById('parkAddrR');
            if (a2) a2.textContent = nm;
          });
        } else A.textContent = '没记到位置';
      }
      if (la && ln) {
        var g2 = null;
        try { g2 = api.wgs2gcj(la, ln); } catch (e) { g2 = { lat: la, lng: ln }; }
        var pg = document.getElementById('parkGo');
        if (pg) { pg.style.display = 'block'; pg.addEventListener('click', function () { openNavTo(g2.lat, g2.lng, '停车的位置'); }); }
      }
      var pc = document.getElementById('parkClr');
      if (pc) {
        pc.style.display = 'block';
        pc.addEventListener('click', function () {
          try { window.__ble('parkClear', {}); } catch (e) {}
          parkFillGps();
          wx.showToast({ title: '已清除', icon: 'none' });
        });
      }
    }, function () {});
  }

  // 以本车型的配置页 dev_config.xml 为准（303150~303157 逐项对过 label，原表本来就是对的）：
  // defs.xml 是全车型通用字典，同码在别的车型上另有含义（大灯感应/迎宾座椅），不能拿来套这台车。
  var VSET_ITEMS = [
    { k: 'fold', code: '303150',       t: '锁车后视镜自动折叠',   s: '仅适用于原车带有后视镜折叠的车型', i: 'set_rszj.png' },
    { k: 'upwindow', code: '303151',   t: '锁门自动升窗',         s: '车辆锁止后 车窗与天窗自动关闭', i: 'set_wndup.png' },
    { k: 'autolock', code: '303152',   t: '行车自动落锁',         s: '当车辆速度超过15公里/小时时，车门自动锁止', i: 'set_autolock.png' },
    { k: 'pUnlock', code: '303153',    t: 'P档解锁',              s: '当车辆速度为0/小时时，挂P档自动解锁车门', i: 'set_lockp.png' },
    { k: 'mirror', code: '303154',     t: '倒车后视镜自动下翻',   s: '当后视镜调节为R档位 倒车右视倒车镜自动下翻', i: 'set_dths.png' },
    { k: 'gps', code: '303551',        t: 'GPS开关设置',          s: '关闭该功能车辆将不在更新位置与公里数统计', i: 'set_gpssw.png' },
    { k: 'revHazard', code: '303156',  t: '倒车双闪提示设置',     s: '关闭该功能车辆在倒车时不会让双闪闪烁', i: 'set_dc_dblight.png' },
    { k: 'doorHazard', code: '303157', t: '开门双闪提示设置',     s: '关闭该功能车辆在开门时不会让双闪闪烁', i: 'set_dor_dblight.png' },
    { k: 'horn', code: '303155',       t: '锁车喇叭提示音',       s: '关闭该功能车辆锁车时喇叭不再发出提醒', i: 'set_horn.png' }
  ];


  function vsetState() {
    var saved = {}, real = {};
    // 1.0.1731：倒车/开门双闪这两项码对调了，把这两项旧的本机记录清掉，改以车机真值为准
    try {
      if (!wx.getStorageSync('kc_vset_fix1731')) {
        var sv0 = wx.getStorageSync('kc_vset') || {};
        if (sv0 && typeof sv0 === 'object') {
          delete sv0.revHazard; delete sv0.doorHazard;
          wx.setStorageSync('kc_vset', sv0);
        }
        wx.setStorageSync('kc_vset_fix1731', 1);
      }
    } catch (eF) {}
    try { saved = wx.getStorageSync('kc_vset') || {}; } catch (e) {}
    try { real = api.readSettings() || {}; } catch (e) {}
    if (typeof saved !== 'object' || !saved) saved = {};
    var out = {}, dirty = false;
    // 1.0.1724：每个开关各记各的，只认“用户点过的那一下”；车机位图只在第一次进来时当基线，
    // 之后不再拿它去覆盖界面。原来那样跟车机来回对齐，车机位一抖动就会连带把别的开关也改了。
    VSET_ITEMS.forEach(function (it) {
      var v = real[it.k];
      var hasReal = (v === '1' || v === 1 || v === true || v === '0' || v === 0 || v === false);
      var sv = saved[it.k];
      var hasSaved = !!(sv && typeof sv === 'object' && sv.on !== undefined);
      if (!hasSaved) {
        if (hasReal) {
          saved[it.k] = { on: (v === '1' || v === 1 || v === true), at: 0 };
          dirty = true;
        }
        /* 1.0.1759：没读到车机状态就返回 null（未知），不能当成“关” ——
           以前清数据/新登录时九个开关全显示关，跟车机实际相反，还容易被误下发覆盖 */
        out[it.k] = hasReal ? (v === '1' || v === 1 || v === true) : null;
        return;
      }
      out[it.k] = !!sv.on;
    });
    if (dirty) { try { wx.setStorageSync('kc_vset', saved); } catch (e1) {} }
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
        if (has) { saved[it.k] = { on: (v === true || v === '1' || v === 1), at: 0 }; aligned++; }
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
    /* 1.0.1759：只下发读到真值的项，未知项一律不发，避免用默认“关”覆盖车机 */
    var todo = VSET_ITEMS.filter(function (it) { return on[it.k] === true || on[it.k] === false; });
    if (!todo.length) {
      wx.showToast({ title: '车机状态还没读到，先刷新一下再下发', icon: 'none', duration: 2400 });
      return;
    }
    wx.showLoading({ title: '下发中…', mask: true });
    var left = todo.length, ok = 0, bad = 0;
    todo.forEach(function (it) {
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
          repJson: cfg('kc_notify_rep', '') || '',
          mtwatch: cfg('kc_notify_maint', '1') === '1' ? 1 : 0,
          alerts: on0 ? 1 : 0
        }));
      } catch (e5) {}
    } catch (e) {}
  }

  var NT_IVS = [{ t: '30 秒', v: '30' }, { t: '1 分钟', v: '60' }, { t: '2 分钟', v: '120' }, { t: '5 分钟', v: '300' }, { t: '10 分钟', v: '600' }];
  var NT_WAITS = [{ t: '30 秒', v: '30' }, { t: '1 分钟', v: '60' }, { t: '2 分钟', v: '120' }, { t: '5 分钟', v: '300' }];
  var NT_LOCKGAPS = [{ t: '3 分钟', v: '3' }, { t: '5 分钟', v: '5' }, { t: '10 分钟', v: '10' }, { t: '15 分钟', v: '15' }, { t: '30 分钟', v: '30' }, { t: '1 小时', v: '60' }];
  /* 1.0.1788：能重复提醒的项目（和原生 IS_REPEAT 一致）。默认跟着统一间隔走 */
  var NT_REP_KEYS = ['lock', 'door', 'trunk', 'win', 'top', 'volt', 'head', 'sml', 'acc', 'wash'];
  var NT_REPS = [{ t: '不重复（只提一次）', v: '0' }, { t: '每 5 分钟', v: '5' }, { t: '每 10 分钟', v: '10' },
    { t: '每 20 分钟', v: '20' }, { t: '每 30 分钟', v: '30' }, { t: '每 1 小时', v: '60' }];
  function repCfg() {
    try { return JSON.parse(cfg('kc_notify_rep', '') || '{}') || {}; } catch (e) { return {}; }
  }
  var NT_VOLTS = [{ t: '11.0V', v: '110' }, { t: '11.5V', v: '115' }, { t: '12.0V', v: '120' }, { t: '12.2V', v: '122' }];
  var NT_ITEMS = [
    { k: 'lock', t: '车辆未锁' },
    { k: 'maint', t: '保养剩 10%' },
    { k: 'door', t: '车门没关' }, { k: 'trunk', t: '尾箱没关' }, { k: 'win', t: '车窗没关' },
    { k: 'top', t: '天窗没关' }, { k: 'volt', t: '电瓶电压低' }, { k: 'offline', t: '长时间没上报' },
    // 1.0.1507 新增（用户点选的 11 项）
    { k: 'head', t: '大灯未关' }, { k: 'sml', t: '小灯未关' }, { k: 'hand', t: '手刹未拉' },
    { k: 'eng', t: '锁车了发动机还在转' }, { k: 'acc', t: 'ACC 电源没关' },
    { k: 'move', t: '车辆被移动或被拖' }, { k: 'speed', t: '超速提醒（120）' },
    { k: 'lock9', t: '停车后长时间没锁' }, { k: 'wash', t: '洗车模式忘了关' },
    { k: 'temp', t: '车内高温（45℃）' }, { k: 'maintg', t: '保养分级提醒（20%/5%/超）' }
  ];

  function ntCfg() {
    var iv = parseInt(cfg('kc_notify_iv', '60'), 10); if (!iv || iv < 30) iv = 60;
    var wt = parseInt(cfg('kc_notify_wait', '60'), 10); if (!wt || wt < 30) wt = 60;
    var volt = parseInt(cfg('kc_notify_volt', '115'), 10); if (!volt || volt < 90) volt = 115;
    var it = cfg('kc_notify_items', 'door,trunk,win,top,volt,offline,head,sml,hand,eng,acc,move,lock9,wash,temp,maintg');
    return { interval: iv, wait: wt, voltMin: volt, items: it };
  }

  function pickSheet(title, opts, curIdx, cb) {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    var rows = opts.map(function (o, i) {
      return '<div class="nt-r" data-i="' + i + '" style="padding:15px 6px;border-bottom:1px solid #eef1f5;display:flex;justify-content:space-between;align-items:center;font-size:15px">' +
        '<div style="flex:1;min-width:0"><span>' + esc(o.t) + '</span>' +
        (o.d ? '<div style="font-size:11.5px;color:#5f6e85;margin-top:3px;line-height:1.5">' + esc(o.d) + '</div>' : '') +
        '</div><span style="color:#2f7cf6;margin-left:10px">' + (i === curIdx ? '✓' : '') + '</span></div>';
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
        '<span class="v" style="color:' + (on ? '#1c9b52' : '#5f6e85') + '">' + (on ? '显示' : '隐藏') + '</span></div>';
    }).join('');
    var TK = [['wgPinBig','big','大卡','车况 + 控车'],['wgPinLine','line','窄条','一行状态'],
              ['wgPinSquare','square','方块','紧凑状态'],['wgPinAc','ac','空调','温度控制'],
              ['wgPinWnd','wnd','门窗','四门四窗'],['wgPinBatt','batt','电量','续航电瓶'],
              ['wgPinFive','five','五键','直接控车'],['wgPinCar','car','车模','状态大字']];
    var tiles = TK.map(function (t, ti) {
      return '<button class="wgc-tile' + (ti === 0 ? ' sel' : '') + '" id="' + t[0] + '" data-t="' + t[1] + '" data-n="' + t[2] + '" data-d="' + t[3] + '">' +
        '<span class="wgc-tc"><b>' + t[2] + '</b><i>' + t[3] + '</i></span></button>';
    }).join('');
    var rows2 = WG_ITEMS.map(function (o) {
      var on = show.charAt(o.i) !== '0';
      return '<div class="wgc-row" id="wg_' + o.k + '"><span class="k">' + o.t + '</span>' +
        '<i class="wgc-sw' + (on ? ' on' : '') + '"></i></div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' + topbar('桌面卡片设置', '') +
      '<div class="wgc-hero">' +
        '<div class="wgc-hero-imgwrap"><img id="wgcHeroImg" src="images/wgc/big.png" alt=""></div>' +
        '<div class="wgc-hero-body">' +
          '<div class="wgc-hero-t" id="wgcHT">大卡 · 车况 + 控车</div>' +
          '<div class="wgc-hero-d">点下面任一样式，这里立刻换成它的真实样子</div>' +
          '<button class="wgc-pin" id="wgPinNow">把这张加到桌面</button>' +
        '</div>' +
      '</div>' +
      '<div class="wgc-sec"><span>添加到桌面</span><i>选好样式，系统会弹一次确认</i></div>' +
      '<div class="wgc-grid">' + tiles + '</div>' +
      '<div class="wgc-sec"><span>卡片显示项</span><i>只影响桌面卡片，不动 APP</i></div>' +
      '<div class="wgc-list">' + rows2 + '</div>' +
      '<div class="wgc-sec"><span>外观</span></div>' +
      '<div class="wgc-list">' +
        '<div class="wgc-row" id="wgCar"><span class="k">卡片上的车</span>' +
          '<span class="wgc-val">' + carTxt + ' ›</span></div>' +
        '<div class="wgc-row last" id="wgSkin"><span class="k">卡片皮肤</span>' +
          '<span class="wgc-val">' + WG_SKIN_NAMES[wgSkin()] + ' ›</span></div>' +
      '</div>' +
      // 「诊断」整段（卡片诊断 / 车机票据 / 车辆编号 / 后台守护 / 最后上报 / 立即刷新卡片）已按用户要求去掉
      '<div class="wgc-note">门窗、电量、五键、车模是另外四款独立卡片，各占一格，选好后单独钉到桌面。大卡、方块、空调卡按上面的开关显示；窄条固定显示车牌、状态、续航、电压。数据取自平台车况，APP 退出后卡片仍每分钟自己更新。<br>预览图里的「我的爱车」只是样式示意，桌面上的真实卡片显示你当前登录账号的车牌。卡片上的车图建议用 1200×500 以上的横图、透明底 PNG，这样在卡片上最清楚。</div>' +
      '</div>';

    var wgcSel = 'big';
    function wgcPreview(k, n, d) {
      wgcSel = k;
      var im = document.getElementById('wgcHeroImg');
      if (im) im.src = 'images/wgc/' + k + '.png';
      var ht = document.getElementById('wgcHT');
      if (ht) ht.textContent = n + ' · ' + d;
      [['wgPinBig', 'big'], ['wgPinLine', 'line'], ['wgPinSquare', 'square'], ['wgPinAc', 'ac'],
       ['wgPinWnd', 'wnd'], ['wgPinBatt', 'batt'], ['wgPinFive', 'five'], ['wgPinCar', 'car']].forEach(function (pp) {
        var el = document.getElementById(pp[0]);
        if (!el) return;
        el.className = 'wgc-tile' + (pp[1] === k ? ' sel' : '');
      });
    }
    [['wgPinBig', 'big'], ['wgPinLine', 'line'], ['wgPinSquare', 'square'], ['wgPinAc', 'ac'],
     ['wgPinWnd', 'wnd'], ['wgPinBatt', 'batt'], ['wgPinFive', 'five'], ['wgPinCar', 'car']].forEach(function (pp) {
      var pe = document.getElementById(pp[0]);
      if (!pe) return;
      pe.addEventListener('click', function () {
        wgcPreview(pp[1], pe.getAttribute('data-n'), pe.getAttribute('data-d'));
      });
    });
    (function () {
      var pn = document.getElementById('wgPinNow');
      if (!pn) return;
      pn.addEventListener('click', function () {
        try {
          if (window.AndroidUi && AndroidUi.pinWidget) { AndroidUi.pinWidget(wgcSel); return; }
        } catch (e4) {}
        try { wx.showModal({ title: '提示', content: '请在手机 App 里操作：长按桌面空白 → 小组件 → 智谷车联', showCancel: false }); } catch (e5) {}
      });
    })();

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
        { v: '1', t: '银色车模' }, { v: '2', t: '应用图标' },
        { v: '3', t: '我的照片（从相册选）', d: '建议横图 1200×500 以上、透明底 PNG；卡片上实际显示约 130×72 dp' },
        { v: '0', t: '不显示' }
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
    var dre = document.getElementById('wgDiagRe');
    if (dre) dre.addEventListener('click', function () { refreshWgDiag(); });
    var now = document.getElementById('wgNow');
    if (now) now.addEventListener('click', function () {
      wgApply();
      try { wx.showToast({ title: '卡片已刷新', icon: 'success' }); } catch (e) {}
    });
  }

  // ---------------- 车辆助手（说人话就办事 / 跳页 / 闲聊），全站可用 ----------------
  // 尾门是红线：车主交代过，助手任何情况都不开尾门（原生也拦了一层）
  var VC_BAN = /(尾门|后备箱|背门|行李箱|后箱|后盖)/;

  // 只允许这八个动作真正发出去，别的名字一律不认（防止认错词乱动车）
  var VC_SAFE = ['unlock', 'lock', 'horn', 'start', 'stop', 'winclose', 'ac_on', 'ac_off'];

  var VC_NAV = [
    [['修改车牌', '改车牌', '换车牌', '改名字', '车牌号', '车牌'], function () { viewUserinfo(true); }, '打开改车牌'],
    [['个人信息', '我的账号', '我的资料'], function () { viewUserinfo(); }, '打开个人信息'],
    [['桌面卡片', '卡片设置', '换卡片'], function () { viewWidgetCfg(); }, '打开桌面卡片设置'],
    [['状态通知', '通知设置', '消息通知', '播报'], function () { viewNotify(); }, '打开状态通知'],
    [['车辆设置', '车设', '设置'], function () { viewVset(); }, '打开车辆设置'],
    [['无钥匙进入', 'PKE', '蓝牙钥匙', '近场'], function () {
      if (window.AndroidUi && AndroidUi.openPke) { try { AndroidUi.openPke(); return; } catch (eP2) {} }
      viewPke();
    }, '打开蓝牙PKE配置'],
    [['NFC', 'NFC卡', 'NFC匹配', '写卡', '钥匙卡'], function () { go('nfc'); }, '打开NFC卡匹配'],
    [['保养', '保养记录'], function () { viewMaint(); }, '打开保养'],
    [['蓝牙连接', '连车机', '蓝牙扫描'], function () { viewBle(); }, '打开蓝牙页'],
    [['定位', 'GPS', '位置', '停车位置', '车停哪'], function () { viewGps(); }, '打开定位页'],
    [['帮助', '使用说明'], function () { viewHelp(); }, '打开帮助'],
    [['首页', '回首页', '主页'], function () { viewHome(); }, '回首页']
  ];

  var vcLoopOn = true;

  function vcSay(t, col) { if (window.__vcLog) window.__vcLog(t, col); }
  function vcSpeak(t) { try { if (window.__ble && t) window.__ble('say', { text: String(t) }); } catch (e) {} }

  // 去掉称呼、客气话、语气词，留下动宾
  function vcNorm(t) {
    var s0 = String(t || '');
    s0 = s0.replace(/[，。！？、？！,.!?:;；\s]/g, '');
    s0 = s0.replace(/(小云|豆包|你好|哎|诶|嗯|那个|请|麻烦|帮我|给我|帮忙|把|给|一下|一点|稍微|马上|立刻|快点)/g, '');
    s0 = s0.replace(/(吧|呢|啊|呀|哦|呗|嘛|哈|啦)$/g, '');
    return s0;
  }

  // 动词：按"做什么"归一
  function vcVerb(t) {
    if (/(解锁|开锁|打开锁|松锁|解除)/.test(t)) return 'UNLOCK';
    if (/(熄火|灭火|停了|停掉|关发动机|关闭发动机|停止发动机)/.test(t)) return 'STOP';
    if (/(锁车|上锁|锁死|落锁|锁门|锁起来|把车锁|锁住)/.test(t)) return 'LOCK';
    if (/(启动|点火|打着|发动|着车)/.test(t)) return 'START';
    if (/(寻车|找车|鸣笛|响喇叭|响一声|响一下|叫一声|闪灯|亮灯)/.test(t)) return 'FIND';
    if (/(关闭|关上|关掉|收起|升窗|合上)/.test(t)) return 'CLOSE';
    if (/(打开|开启|弄开|来一下)/.test(t)) return 'OPEN';
    // 只剩一个字的动宾（"锁""关""开"），按字判，不靠长短语
    if (/(解锁|开锁)/.test(t)) return 'UNLOCK';
    if (/熄/.test(t)) return 'STOP';
    if (/锁/.test(t)) return 'LOCK';
    if (/启|点/.test(t)) return 'START';
    if (/关/.test(t) && !/开/.test(t)) return 'CLOSE';
    if (/开/.test(t) && !/关/.test(t)) return 'OPEN';
    return '';
  }

  // 宾语：按"动什么"归一（顺序很重要，先认尾门和状态）
  function vcObj(t) {
    if (VC_BAN.test(t)) return 'trunk';
    if (/(车况|状态|电量|续航|电压|油量|还剩|剩下多少|多少电|满不满)/.test(t)) return 'status';
    if (/(空调|冷气|暖气|制冷|制热|凉快|温度)/.test(t)) return 'ac';
    if (/(车窗|窗|天窗|玻璃)/.test(t)) return 'win';
    if (/(车门|门锁|车锁|锁)/.test(t)) return 'lock';
    if (/(发动机|引擎|车)/.test(t)) return 'eng';
    return '';
  }

  function vcNavOf(t) {
    for (var i = 0; i < VC_NAV.length; i++) {
      var ws = VC_NAV[i][0];
      for (var j = 0; j < ws.length; j++) if (t.indexOf(ws[j]) >= 0) return VC_NAV[i];
    }
    return null;
  }

  // 一句 → 一个意图。返回 {ban} / {nav} / {report} / {say} / {cmd,label} / null
  function vcParse1(raw) {
    var r = String(raw || '');
    if (VC_BAN.test(r)) return { ban: 1 };
    var t = vcNorm(r);
    if (!t) return null;

    var nav = vcNavOf(r);
    if (nav) return { nav: nav };

    // 问状态就别动手：先认出来，宁可只念不打车
    if (/(锁没锁|锁上没有|锁上了吗|锁好了吗|锁了吗|锁了没|锁好没|锁.{0,3}没有|关了没|关上了吗|关好了吗|关好.{0,3}吗|车况|车辆状态|什么状态|什么情况|电量|续航|电压|还剩多少|还有多少|多少电|有没有锁|是不是锁)/.test(r)) return { report: 1 };

    var v = vcVerb(t);
    var o = vcObj(t);
    if (!v && o === 'status') return { report: 1 };
    if (!v) return null;

    var neg = /(不要|不用|别|甭|不想|先不)/.test(r);
    var cmd = '', label = '';

    if (v === 'LOCK') { cmd = 'lock'; label = '锁车'; }
    else if (v === 'UNLOCK') { cmd = 'unlock'; label = '解锁'; }
    else if (v === 'FIND') { cmd = 'horn'; label = '寻车'; }
    else if (v === 'START') {
      if (o === 'ac') { cmd = 'ac_on'; label = '开空调'; }
      else { cmd = 'start'; label = '启动'; }
    } else if (v === 'STOP') {
      if (o === 'ac') { cmd = 'ac_off'; label = '关空调'; }
      else { cmd = 'stop'; label = '熄火'; }
    } else if (v === 'CLOSE') {
      if (o === 'ac') { cmd = 'ac_off'; label = '关空调'; }
      else if (o === 'lock') { cmd = 'lock'; label = '锁车'; }
      else if (o === 'eng') { cmd = 'stop'; label = '熄火'; }
      else { cmd = 'winclose'; label = '关窗'; }
    } else if (v === 'OPEN') {
      if (o === 'ac') { cmd = 'ac_on'; label = '开空调'; }
      else if (o === 'lock') { cmd = 'unlock'; label = '解锁'; }
      else if (o === 'win') return { say: '窗户只能关不能开，要关窗就说「关窗」。' };
      else if (!o) return { say: '开什么？空调、车门，还是关窗。尾门我不开。' };
      else return { say: '这个我开不了，只能帮你开空调、解锁、启动。' };
    }

    if (!cmd) return null;
    if (neg) return { say: '好，不' + label + '。' };
    if (VC_SAFE.indexOf(cmd) < 0) return { say: '这个我不做。' };
    return { cmd: cmd, label: label };
  }

  // 一整句 → 可能好几个动作（"锁车然后关窗"）
  function vcParse(raw) {
    var out = { acts: [], says: [], nav: null, report: 0, ban: 0 };
    var parts = String(raw || '').split(/(?:然后|接着|顺便|之后|再帮|再给我|，|,|、)/);
    for (var i = 0; i < parts.length; i++) {
      var p1 = parts[i];
      if (!String(p1 || '').trim()) continue;
      var r1 = vcParse1(p1);
      if (!r1) continue;
      if (r1.ban) { out.ban = 1; return out; }
      if (r1.nav) { out.nav = r1.nav; continue; }
      if (r1.report) { out.report = 1; continue; }
      if (r1.say) { out.says.push(r1.say); continue; }
      out.acts.push(r1);
    }
    return out;
  }

  function vcSend(cmd, label, byBt) {
    try {
      if (VC_SAFE.indexOf(cmd) < 0) { vcSay('这个我不做', '#D0453E'); return; }
      if (byBt && window.__ble) {
        window.__ble('yzCmd', { name: cmd });
        vcSay('蓝牙已发：' + label, '#2E9E6B');
        vcSpeak(label + '指令已发出');
      } else if (window.__ble) {
        window.__ble('netcmd', { cmd: cmd }).then(function (r) {
          var m4 = (r && r.msg) || ('已发：' + label);
          vcSay(m4, '#2E9E6B');
          vcSpeak(m4);
        }, function (e) {
          var m5 = '没送达：' + ((e && e.errMsg) || '车机可能离线');
          vcSay(m5, '#D98C00');
          vcSpeak(m5);
        });
      }
    } catch (e) {}
  }

  function vcExec(cmd, label) {
    if (VC_SAFE.indexOf(cmd) < 0) { vcSay('这个我不做', '#D0453E'); vcSpeak('这个我不做'); return; }
    try {
      if (window.__bleStatus) {
        window.__bleStatus().then(function (st) { vcSend(cmd, label, !!(st && st.connected)); },
          function () { vcSend(cmd, label, false); });
      } else vcSend(cmd, label, false);
    } catch (e) {}
  }

  function vcReport() {
    vcSay('正在读车况…', '#2F6BFF');
    try {
      window.__ble('report', {}).then(function (r) {
        var m3 = (r && r.msg) || '车况读不到';
        vcSay(m3, '#2E9E6B');
        vcSpeak(m3);
      }, function () { vcSay('车况读不到，进门看一次就有数', '#D98C00'); });
    } catch (e) {}
  }

  var VC_MEM = { last: '', lastReply: '', n: 0, reps: [] };
  var VC_AI = { on: 0, url: '', hasKey: 0, tried: 0 };

  function vcAiLoad() {
    if (!window.__ble || VC_AI.tried) return;
    VC_AI.tried = 1;
    try {
      window.__ble('llmCfg', {}).then(function (r) {
        VC_AI.on = (r && r.on) || 0;
        VC_AI.hasKey = (r && r.hasKey) || 0;
        VC_AI.url = (r && r.url) || '';
      }, function () {});
    } catch (e) {}
  }

  function chR(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  // 拼一句：有的带个开头，有的带个尾巴，避免每次都同一个腔调
  function chWrap(core) {
    if (!core) return '';
    var body = core.replace(/[。，]$/g, '');
    // 短句就干净点，别硬加前后缀，不然像背台词
    if (Math.random() < 0.22 && body.length >= 9) return chR(['嗯，', '行，', '这个嘛，']) + body + '。';
    if (Math.random() < 0.25 && body.length >= 11) return body + chR(['，你说呢？', '，我就这么一说。']);
    return body + '。';
  }

  function vcClock() {
    var d = new Date();
    var h = d.getHours();
    var m = d.getMinutes();
    var ap = h < 6 ? '凌晨' : (h < 12 ? '上午' : (h < 13 ? '中午' : (h < 18 ? '下午' : '晚上')));
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return ap + h12 + '点' + (m < 10 ? '0' : '') + m;
  }
  function vcCarBits() {
    var o = {};
    try { o = rangeView(api.liveCar() || {}) || {}; } catch (e) { o = {}; }
    return o;
  }

  // 本地对话：不是一句死台词，按话题挑料再拼、再带点上下文
  function vcLocalChat(raw) {
    var t = String(raw || '');
    var last = VC_MEM.last;
    if (!t) return '没听清，再说一遍？';

    if (/(刚才|上一句|上面).{0,4}(说|讲)/.test(t) && VC_MEM.lastReply) return '我刚说的是：' + VC_MEM.lastReply;
    if (/(没听清|没听见|再说一遍|大点声|重复)/.test(t) && VC_MEM.lastReply) return '我说的是：' + VC_MEM.lastReply;
    if (/(你再|再讲|再来一个|换一个|还有别的).{0,4}(笑话|故事|段子)/.test(t) || (/再来一个|换一个/.test(t) && /笑话/.test(last))) {
      return chR(['有。车主问导航：我该往哪走？导航说：你先把我插上电。',
                  '修车师傅说这车有点小毛病。我问什么毛病，他说：毛病就是太安静。',
                  '我问车：你会不会自己开门？车说：会，只要你说回家的路。',
                  '钥匙对锁说：离了你我不行。锁说：离了我你也进不去。']);
    }

    if (/(你好|在吗|嗨|哈喽|早上好|晚上好|下午好)/.test(t)) return chWrap(chR(['在，一直看着车', '在呢，随叫随到', '我在，车也在这儿']));
    if (/(你是谁|你叫什么|你叫什么名|怎么称呼)/.test(t)) return chWrap(chR(['我是小云，你车上的语音钥匙', '小云，听你说话也替你看着车']));
    if (/(你几岁|多大了|什么时候出生)/.test(t)) return chR(['按出厂算我还没满月，按听得懂你的话算，我算老手了。', '没岁数。你要问的是车龄，那得看这台车跑了多少年。']);
    if (/(你在干嘛|干什么呢|忙什么)/.test(t)) return chR(['我在数你的车窗关没关，顺带听有没有人喊我。', '我盯着电量，别的也没啥可干。', '在这儿等你说话，顺便看着车别乱动。']);
    if (/(会什么|能做什么|能干啥|有什么功能|本事)/.test(t)) return '解锁、锁车、寻车、启动、熄火、关窗、开空调关空调；也能跳页、念车况、陪你聊。尾门我不开。';
    if (/(谢谢|辛苦|真好|厉害|牛|棒)/.test(t)) return chWrap(chR(['不客气，走的时候喊我锁车', '这不算什么，你用得顺手就行', '应该的，车上有事随时喊']));
    if (/(晚安|再见|拜拜|先这样|回头聊)/.test(t)) return chR(['好，你歇着，车我盯着。', '行，我守着，有动静会喊你。']);
    if (/(累|困|疲惫|没劲|乏)/.test(t)) return chR(['累了就别硬开，车停稳了我替你看着。', '困了就早点停，别撑。方向盘上手一软就是事。', '要不先靠边停两分钟，缓一缓再走。']);
    if (/(烦|郁闷|气死|倒霉|难受|压力|糟心|烦死)/.test(t)) return chR(['听着就不顺。要不先把车停好，人松口气再说。', '事压在一处最难受。你先说说，我听着，不打断。', '我不太会安慰人，但车我给你看牢，你别分心。']);
    if (/(开心|高兴|爽|舒服|太好了|棒极了)/.test(t)) return chR(['那就好，顺心的时候开车也稳。', '听你这么说我也松快，车也精神。']);
    if (/(天气|下雨|下雪|冷不冷|热不热|太阳)/.test(t)) return '天气我查不到，得看天气软件；车里冷热我能管，说「开空调」就行。';
    if (/(热|闷|凉快)/.test(t)) return '__AC_ON__';
    if (/(冷|冻)/.test(t)) return '__AC_ON__';
    if (/(吃了|吃饭|饿|宵夜|早餐|午饭|晚饭)/.test(t)) return chR(['我不吃饭，我吃电。你把车喂饱就行。', '你先吃，别空着肚子开车。', '我这儿只有电量，没有饭。']);
    if (/(睡|床上|熬夜|失眠)/.test(t)) return chR(['早点睡，熬夜开车最要不得。', '睡吧，车我给你守着，明天再喊我。']);
    if (/(爱你|喜欢你|想你了|舍不得你)/.test(t)) return chR(['我也守着你，钥匙不掉线。', '我不太懂这些，但你说走我就开门，你说停我就熄火。']);
    if (/(唱歌|唱一首|来首歌|音乐|跳舞)/.test(t)) return chR(['唱歌我真不会，一开口就是报车况。', '唱不了。要不我给你念一句车况顶一下？']);
    if (/(几点|现在时间|什么时间)/.test(t)) return '现在' + vcClock() + '。';
    if (/(几号|日期|星期几|礼拜几)/.test(t)) {
      var d1 = new Date();
      return '今天' + (d1.getMonth() + 1) + '月' + d1.getDate() + '日，星期' + '日一二三四五六'.charAt(d1.getDay()) + '。';
    }
    if (/(车况|状态|电量|续航|电压|多少电|还有多少|锁了没|锁没锁)/.test(t)) return '__REPORT__';
    if (/(车|这车|我的车)/.test(t) && /(怎么样|好不好|行不行|还好)/.test(t)) return '__REPORT__';
    if (/(你是谁家|谁做的|哪个公司|什么牌子)/.test(t)) return '我是这台车配的助手，跟车机绑在一起，不联网也能控车。';
    if (/(会不会自己开|自动驾驶|自己泊车)/.test(t)) return '这台车没那本事，我也没有。方向盘还是你自己的。';
    if (/(尾门|后备箱|背门|行李箱)/.test(t)) return '尾门我不开，这个你交代过，别绕我。';
    if (/(无聊|陪我聊|聊会|聊两句|陪我说话)/.test(t)) return chR(['行，你说，我听着。想聊车还是聊别的？', '正好我也闲着。今天路上顺不顺？', '聊呗，反正车停着，我也没别的事。']);
    if (/(怎么办|咋办|怎么办啊)/.test(t)) return '你先把车停稳，再说哪一步卡住了，我照着你的话办。';

    // 说出去了哪儿：接得上就先应一句，别像块木头
    var go = t.match(/(去|到|回)([\u4e00-\u9fa5]{2,7})(拉货|办事|一趟|出差|玩|接人|送人|上班|回家)?/);
    if (go && /(明天|后天|今天|等会|待会|周末|下周|下午|上午|晚上)/.test(t)) {
      var dst = go[2];
      return chR([
        '去' + dst + '啊。那路上慢点，出发前喊我一声，我帮你看门窗关好没。',
        '去' + dst + '，记着了。走的时候说「锁车」，我给你落锁。',
        '去' + dst + '这一趟不近，能走高速就走高速，别硬赶。'
      ]);
    }
    var echo = t.replace(/[？?。！!，,、]/g, '');
    if (echo.length > 12) echo = echo.slice(0, 12) + '…';
    return chR([
      '「' + echo + '」—— 你是想让我做点什么，还是就说说？',
      '嗯，「' + echo + '」。车上的事你说一句我就办，别的事我陪你说两句。',
      '「' + echo + '」这个我得慢慢学。你再多说一句，我接着听。',
      '我记着「' + echo + '」了。要动手就说明白点，比如「锁车」。'
    ]);
  }

  // 有在线对话就用它，没有/超时就用本地
  function vcAsk(txt, done) {
    vcAiLoad();
    var finished = 0;
    function fin(rep) { if (finished) return; finished = 1; done(rep); }
    if (!(VC_AI.on && VC_AI.hasKey)) { fin(vcLocalChat(txt)); return; }
    var tm = setTimeout(function () { fin(vcLocalChat(txt)); }, 5200);
    try {
      window.__ble('llm', { text: txt }).then(function (r) {
        clearTimeout(tm);
        var m = (r && r.msg) || '';
        fin(m && m.length > 1 ? m : vcLocalChat(txt));
      }, function () { clearTimeout(tm); fin(vcLocalChat(txt)); });
    } catch (e) { clearTimeout(tm); fin(vcLocalChat(txt)); }
  }

  function vcRun(txt) {
    if (!txt) { vcSay('没听清，再说一次', '#D98C00'); return; }
    var p = vcParse(txt);

    if (p.ban) {
      vcSay('「' + txt + '」→ 尾门我不开', '#D0453E');
      vcSpeak('尾门我不开，这个你交代过。');
      return;
    }
    if (p.nav) {
      vcSay('「' + txt + '」→ ' + p.nav[2], '#2E9E6B');
      vcSpeak(p.nav[2]);
      try { p.nav[1](); } catch (e) {}
      return;
    }

    var i;
    for (i = 0; i < p.says.length; i++) { vcSay(p.says[i], '#4B5B73'); vcSpeak(p.says[i]); }
    if (p.report && !p.acts.length) { vcReport(); return; }

    if (p.acts.length) {
      vcSay('「' + txt + '」→ ' + p.acts.map(function (x) { return x.label; }).join('、'), '#2F6BFF');
      p.acts.forEach(function (a1, k) {
        setTimeout(function () { vcExec(a1.cmd, a1.label); }, k * 700);
      });
      if (p.report) setTimeout(vcReport, p.acts.length * 700);
      return;
    }

    VC_MEM.last = txt;
    if (/热|冷|闷|凉快|冻/.test(txt) && !/(车|窗|门|空调)/.test(txt)) {
      vcSay('那给你开空调', '#2E9E6B');
      vcSpeak('给你开空调');
      vcExec('ac_on', '开空调');
      return;
    }
    if (VC_AI.on && VC_AI.hasKey) vcSay('让我想一下…', '#5f6e85');
    vcAsk(txt, function (rep) {
      var r = String(rep || '');
      if (r === '__REPORT__') { vcReport(); return; }
      if (r === '__AC_ON__') { vcSay('那给你开空调', '#2E9E6B'); vcSpeak('给你开空调'); vcExec('ac_on', '开空调'); return; }
      VC_MEM.lastReply = r;
      VC_MEM.reps.push(r);
      if (VC_MEM.reps.length > 4) VC_MEM.reps.shift();
      vcSay(r, '#2E9E6B');
      vcSpeak(r);
    });
  }

  function vcLoopNext() { /* 常听模式下不用一句一开，原生自己接着听 */ }

  // 本版没语音识别：所有「说一句」的入口都落到打字，行为一致
  function vcStart() {
    vcSay('这版没带语音，打字一样能控车', '#D98C00');
    askInput('说一句 / 打一句', '', function (v) { if (v) vcRun(v); });
  }

  function vcListen() { vcStart(); }

  // 唤醒词待命：面板没开、开关开着的时候守着"小云"
  function vcWakeArm() {
    if (cfg('kc_wake', '0') !== '1') return;
    if (document.getElementById('vcPanelMask')) return;
    if (!window.__ble) return;
    try { window.__ble('asrOpen', { mode: 2 }); } catch (e) {}
  }
  function vcOnWake() {
    if (cfg('kc_wake', '0') !== '1') return;
    if (document.getElementById('vcPanelMask')) return;
    try { window.__ble('say', { text: '我在' }); } catch (e) {}
    try { wx.vibrateShort && wx.vibrateShort({}); } catch (e) {}
    vcPanel();
  }

  // 后台服务听到「小云」把 App 拉起来后，原生会调这个
  window.__onServiceWake = function () {
    try { wx.vibrateShort && wx.vibrateShort({}); } catch (e) {}
    vcSay('我在，说吧', '#2F6BFF');
    try { vcPanel(); } catch (e) {}
    setTimeout(vcStart, 320);
  };

  // ---------------- 停车记忆：熄火时记一次，桌面大卡那行提示直接用 ----------------
  // 原生只存坐标和时间；地址在这儿解析（复用定位页那套逆地理），解析完回写，卡片下次刷新就带地址
  function parkFixAddr() {
    if (!window.__ble) return;
    try {
      window.__ble('parkLatLng', {}).then(function (r) {
        if (!r || !r.at) return;
        if (r.addr && String(r.addr).length > 1) return;
        if (!r.lat || !r.lng) return;
        revGeo(r.lat, r.lng, function (nm) {
          if (!nm) return;
          try { window.__ble('parkAddr', { addr: nm }); } catch (e) {}
        });
      }, function () {});
    } catch (e) {}
  }
  if (window.__onBleEvent) {
    window.__onBleEvent('park', function () {
      // 熄火那一刻刚记下，等它落盘再解析
      setTimeout(parkFixAddr, 1500);
    });
  }
  setTimeout(parkFixAddr, 2500);

  // 说一半插话：掐掉正在念的，重新起听
  function vcBarge() {
    try { window.__ble('ttsStop', {}); } catch (e) {}
  }

  function vcWarm() {
    if (window.__ble && !window.__lsrWarm) {
      window.__lsrWarm = 1;
      try { window.__ble('lsrPrepare', {}); } catch (e) {}
    }
  }

  // ---------------- 车辆助手悬浮球 ----------------
  function fabShow(on) {
    var f = document.getElementById('kcFab');
    if (!f) return;
    f.style.display = on ? 'flex' : 'none';
    if (on) vcWakeArm();
  }
  // 球的"正在听"状态：安静时是话筒，听的时候冒波纹
  function fabPulse(st) {
    var f = document.getElementById('kcFab');
    if (!f) return;
    if (st === 'on') { f.style.boxShadow = '0 8px 22px rgba(47,107,255,.38),0 0 0 0 rgba(47,107,255,.55)'; f.style.animation = 'kcFabPulse 1.4s ease-out infinite'; }
    else { f.style.animation = ''; f.style.boxShadow = '0 8px 22px rgba(47,107,255,.38)'; }
    try { window.__fabTxt && (f.textContent = window.__fabTxt); } catch (e) {}
  }
  function mountFab() {
    if (document.getElementById('kcFab')) return;
    var f = document.createElement('div');
    f.id = 'kcFab';
    f.style.cssText = 'position:fixed;right:14px;bottom:96px;width:54px;height:54px;border-radius:50%;z-index:70;' +
      'background:linear-gradient(135deg,#4C8DFF,#2F6BFF);box-shadow:0 8px 22px rgba(47,107,255,.38);' +
      'display:flex;align-items:center;justify-content:center;font-size:24px;color:#fff;' +
      'transition:transform .15s';
    f.textContent = '🎤';
    f.addEventListener('click', function () {
      // 已经在念就把这句掐了，直接进面板听
      vcBarge();
      vcPanel();
    });
    if (!document.getElementById('kcFabCss')) {
      var stl = document.createElement('style');
      stl.id = 'kcFabCss';
      stl.textContent = '@keyframes kcFabPulse{0%{box-shadow:0 8px 22px rgba(47,107,255,.38),0 0 0 0 rgba(47,107,255,.5)}' +
        '70%{box-shadow:0 8px 22px rgba(47,107,255,.38),0 0 0 16px rgba(47,107,255,0)}' +
        '100%{box-shadow:0 8px 22px rgba(47,107,255,.38),0 0 0 0 rgba(47,107,255,0)}}';
      document.head.appendChild(stl);
    }
    document.body.appendChild(f);
    fabShow(cfg('kc_fab', '1') === '1');
  }
  function vcPanel() {
    if (document.getElementById('vcPanelMask')) return;
    var m = document.createElement('div');
    m.id = 'vcPanelMask';
    m.className = 'msk';
    m.innerHTML = '<div class="msheet">' +
      '<div class="msheet-t">车辆助手</div>' +
      '<div id="fabLog" style="min-height:64px;display:flex;align-items:center;justify-content:center;text-align:center;' +
      'font-size:13.5px;color:#5A6A80;line-height:1.7;padding:4px 8px">打「锁车」「修改车牌」「车况怎么样」，也可以随便聊两句</div>' +
      '<div style="display:flex;gap:12px;margin-top:14px">' +
        '<div id="fabSay" style="flex:1;height:50px;line-height:50px;text-align:center;border-radius:14px;background:var(--pri);color:var(--onpri);font-size:16px;font-weight:600">⌨️ 打字问我</div>' +
        '<div id="fabType" style="width:80px;height:50px;line-height:50px;text-align:center;border-radius:14px;background:var(--soft);color:var(--sub);font-size:14px">直接打字</div>' +
      '</div>' +
      '<div id="fabClose" style="text-align:center;font-size:13.5px;color:#5f6e85;margin-top:16px;padding-bottom:4px">收起</div>' +
      '</div>';
    document.body.appendChild(m);
    var log = m.querySelector('#fabLog');
    var oldLog = window.__vcLog;
    window.__vcLog = function (t, c) { log.textContent = t; log.style.color = c || '#5A6A80'; };
    setTimeout(function () { vcSay('想控车就打字，说一句我照办', '#5f6e85'); }, 120);
    m.addEventListener('click', function (e) {
      var id = e.target && e.target.id;
      if (id === 'fabSay' || id === 'fabType') { vcStart(); return; }
      if (id === 'fabClose' || e.target === m) {
        try { window.__ble('asrClose', {}); } catch (x) {}
        window.__vcLog = oldLog;
        if (m.parentNode) m.parentNode.removeChild(m);
        setTimeout(vcWakeArm, 200);
      }
    });
  }
  if (window.__onBleEvent && !window.__vcBound) {
    window.__vcBound = 1;
    window.__onBleEvent('lsr', function (o) {
      if (!o) return;
      var L = window.__vcLog || function () {};
      if (o.st === 'loading') { L('第一次用，正在把离线模型装进手机…十几秒', '#2F6BFF'); return; }
      if (o.st === 'listen') { fabPulse('on'); L('在听，直接说', '#2F6BFF'); return; }
      if (o.st === 'speech') { fabPulse('on'); L('听着…', '#2F6BFF'); return; }
      if (o.st === 'pt') { if (o.text) L('「' + o.text + '…」', '#5f6e85'); return; }
      if (o.st === 'barge') { return; }
      if (o.st === 'wake') { vcOnWake(); return; }
      if (o.st === 'idle') { fabPulse('off'); L('我先歇着，点一下球我接着听', '#5f6e85'); return; }
      if (o.st === 'err') { fabPulse('off'); L('识别出错：' + (o.text || '麦克风被别的应用占着'), '#D0453E'); return; }
      if (o.st === 'text' && o.text) { L('听到：' + o.text, '#4B5B73'); vcRun(o.text); }
    });
    window.__onBleEvent('asr', function (o) {
      if (!o || !window.__vcLog) return;
      if (o.st === 'ready') window.__vcLog('在听，说吧', '#2F6BFF');
    });
  }



  /** 制动位学习（手刹 / 脚刹）：记一帧，做个动作，再比一帧，只把真的变了的位当候选。
   *  比对的是 69 帧的原始 15 字节，不做 vst 换位 —— 以前比的是换位后的 8 字节，
   *  车机把位放在 data[0] 或尾部的字节上时，怎么比对都“没有变化”。 */
  var HB_BASE = '';
  var FB_BASE = '';
  var HB_MODE = 'hand';
  function byteRows(vv, base, n) {
    if (!vv) return '<div class="trip-empty">还没收到蓝牙状态帧。<br>先在首页连上车机，再进来学。</div>';
    var out = '';
    for (var b = 0; b < n; b++) {
      var hex = vv.substr(b * 2, 2).toUpperCase();
      if (hex.length !== 2) break;
      var ch = base && base.substr(b * 2, 2).toUpperCase() !== hex;
      var byte = parseInt(hex, 16);
      var bits = '';
      for (var k = 7; k >= 0; k--) bits += '<i class="hb-bit' + (((byte >> k) & 1) ? ' on' : '') + '">b' + k + '</i>';
      out += '<div class="hb-b"><span class="hb-bn">第 ' + (b + 1) + ' 字节</span>' +
        '<b style="' + (ch ? 'color:#2F6BFF' : '') + '">' + hex + '</b>' +
        '<span class="hb-bb">' + bits + '</span></div>';
    }
    return out;
  }
  function hbCands() {
    var base = HB_MODE === 'foot' ? FB_BASE : HB_BASE;
    var vv = raw69();
    if (!vv || vv.length < 4) return { err: '还没收到蓝牙状态帧' };
    if (!base) return { err: '先点上面记基准' };
    if (base === vv) return { same: 1 };
    var cands = [];
    for (var b = 0; b * 2 + 2 <= vv.length && b < base.length / 2; b++) {
      var a1 = parseInt(base.substr(b * 2, 2), 16), a2 = parseInt(vv.substr(b * 2, 2), 16);
      var x = a1 ^ a2;
      for (var i2 = 0; i2 < 8; i2++) if ((x >> i2) & 1) cands.push({ b: b, i: i2, to: (a2 >> i2) & 1, from: (a1 >> i2) & 1 });
    }
    return { list: cands };
  }
  function viewHbLearn() {
    var ph = hbBitGet(), pf = fbBitGet();
    var hv = hbVal(), fv = fbVal();
    var handTxt = hv === 'up' ? '已拉起' : (hv === 'down' ? '已放下' : '车机不上报');
    var footTxt = fv === 'up' ? '已踩下' : (fv === 'down' ? '已松开' : '车机不上报');
    var vv = raw69();
    var base = HB_MODE === 'foot' ? FB_BASE : HB_BASE;
    var bindTxt = '手刹 ' + (ph ? ('第 ' + (ph.b + 1) + ' 字节 · bit' + ph.i) : '未绑定') +
                  '　脚刹 ' + (pf ? ('第 ' + (pf.b + 1) + ' 字节 · bit' + pf.i) : '未绑定');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('制动位学习', '') +
      '<div class="hl-card"><div class="hl-t">当前</div>' +
        '<div class="hl-s">' + bindTxt + '</div>' +
        '<div class="hl-s">手刹：<b>' + esc(handTxt) + '</b>　脚刹：<b>' + esc(footTxt) + '</b></div></div>' +
      '<div class="hl-card"><div class="hl-t">第 1 步：先记一帧</div>' +
        '<div class="hl-s">手刹松着、脚不踩刹车时点一次。</div>' +
        '<button class="hl-btn" id="hbBase">记下基准帧</button>' +
        '<div class="hb-bytes" id="hbBytes1">' + byteRows(vv, '', 15) + '</div></div>' +
      '<div class="hl-card"><div class="hl-t">第 2 步：做动作，再比对</div>' +
        '<div class="hl-s">动作做完等十几秒（车机状态帧不是每秒都发），再点对应按钮。</div>' +
        '<button class="hl-btn" id="hbGo">手刹已拉起 · 比对</button>' +
        '<button class="hl-btn" id="fbGo" style="margin-top:8px">脚刹已踩下 · 比对</button>' +
        '<div id="hbCand"></div></div>' +
      ((ph || pf) ? '<div class="hl-clear" id="hbClr">清除已学的位</div>' : '') +
      '</div>';

    var bbEl = document.getElementById('hbBase');
    if (bbEl) bbEl.addEventListener('click', function () {
      var v2 = raw69();
      if (!v2 || v2.length < 4) { wx.showToast({ title: '还没收到蓝牙状态帧，先连车机', icon: 'none' }); return; }
      HB_BASE = v2; FB_BASE = v2; HB_MODE = 'hand';
      var box = document.getElementById('hbBytes1');
      if (box) box.innerHTML = byteRows(v2, '', 15);
      wx.showToast({ title: '基准已记下，现在做动作', icon: 'none' });
    });

    function doDiff(mode) {
      HB_MODE = mode;
      var box = document.getElementById('hbCand');
      var r = hbCands();
      if (r.err) { wx.showToast({ title: r.err, icon: 'none' }); return; }
      if (r.same) {
        if (box) box.innerHTML = '<div class="hl-s" style="color:#e8a13a;margin-top:10px">两帧完全一样，一个位都没变。' +
          '要么动作还没被车机采到（再等十几秒），要么这台车机压根不上报这一项。</div>';
        return;
      }
      var cands = r.list || [];
      if (!cands.length) { if (box) box.innerHTML = '<div class="hl-s" style="margin-top:10px">没有位变化。</div>'; return; }
      var nm = mode === 'foot' ? '脚刹踩下' : '手刹拉起';
      var html = '<div class="hl-s" style="margin-top:10px">' + nm + '时变了的位，点正确的那一个绑定：</div>';
      cands.forEach(function (c) {
        html += '<div class="hb-cand" data-b="' + c.b + '" data-i="' + c.i + '" data-to="' + c.to + '">第 ' + (c.b + 1) +
          ' 字节 · bit' + c.i + '　' + c.from + ' → ' + c.to + '</div>';
      });
      if (box) box.innerHTML = html;
      root.querySelectorAll('.hb-cand').forEach(function (el) {
        el.addEventListener('click', function () {
          var b = Number(el.getAttribute('data-b')), i2 = Number(el.getAttribute('data-i'));
          var to = Number(el.getAttribute('data-to'));
          if (mode === 'foot') fbBitSet('raw', b, i2, to); else hbBitSet('raw', b, i2, to);
          wx.showToast({ title: mode === 'foot' ? '脚刹位已绑定' : '手刹位已绑定', icon: 'success' });
          viewHbLearn();
        });
      });
    }
    var hg = document.getElementById('hbGo'); if (hg) hg.addEventListener('click', function () { doDiff('hand'); });
    var fg = document.getElementById('fbGo'); if (fg) fg.addEventListener('click', function () { doDiff('foot'); });

    var bcEl = document.getElementById('hbClr');
    if (bcEl) bcEl.addEventListener('click', function () {
      hbBitClr(); try { localStorage.removeItem('kc_fb_bit'); } catch (e) {}
      viewHbLearn();
    });
  }

  /** vst 变化记录页：纯粹看“刚才那个动作动了哪一位”，用来钉手刹/车门这些位 */
  function viewVstLog() {
    var rows = [];
    try { rows = (api.vstLog && api.vstLog()) || []; } catch (e) { rows = []; }
    var list = '';
    rows.slice().reverse().forEach(function (r) {
      var d = new Date(r.t);
      var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
      var bs = [];
      for (var i = 0; i < 8; i++) bs.push(r.v.substr(i * 2, 2));
      var diffTxt = (r.d && r.d.length) ? r.d.join('　') : '（第一帧，无对比）';
      list += '<div class="vlog-row"><div class="vlog-t">' + hh + '</div>' +
        '<div class="vlog-b"><div class="vlog-v">' + bs.join(' ') + '</div>' +
        '<div class="vlog-d">' + esc(String(diffTxt)) + '</div></div></div>';
    });
    if (!list) list = '<div class="trip-empty">还没有记录。<br>车况刷新两次以上、且状态有变化才会记一条。</div>';
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('状态字变化记录', '') +
      '<div class="hl-card"><div class="hl-t">怎么看</div>' +
        '<div class="hl-s">每行是一次车况回来时 vst 的 8 个字节（第1个是最左）。下面写着“哪一字节:哪一位 变成了几”。' +
        '做一次动作（拉手刹 / 开车门 / 熄火）再进来，变的那一行就是它。</div></div>' +
      '<div class="trip-list">' + list + '</div></div>';
  }

  /** 提醒记录：原生弹过的提醒 + 车机自己上报到服务器的报警（901020），按天倒着列 */
  var _srvAlBusy = false;
  var AL_CN = {
    'Door not closed': '车门未关', 'Low voltage alarm': '电压偏低',
    'Enter the geofence alarm': '进入围栏', 'Out of geofence alarm': '离开围栏',
    'Illegal door opening': '非法开门', 'Vibration alarm': '车辆震动',
    'Move alarm': '车辆移位', 'Over speed alarm': '超速', 'Collision alarm': '碰撞'
  };
  function alCn(k) { k = String(k || '').trim(); return AL_CN[k] || k || '车辆报警'; }
  /* 1.0.1787：服务器 901020 回的时间是「秒」（10 位），本机记的是「毫秒」（13 位）。
     以前直接当毫秒用，于是 675 条服务器报警全被算成 1970 年 1 月 22 日，
     前几天的记录看着就像凭空消失了。这里统一成毫秒。 */
  function alTs(v) {
    var n = Number(v || 0);
    if (!n) return 0;
    if (n < 100000000000) n = n * 1000;      // 10 位秒 → 毫秒
    return n;
  }

  function pullAlarmSrv(force) {
    if (!srvHas() || _srvAlBusy) return Promise.resolve(false);
    var c = srvLs('kc_alarm_srv');
    if (!force && c.ts && Date.now() - c.ts < 180000) return Promise.resolve(false);
    var tid = srvTid();
    if (!tid) return Promise.resolve(false);
    _srvAlBusy = true;
    var body = { mode: '10', bgdt: String(srvDay0(Date.now() - 12 * 86400000)), eddt: String(srvDay0(Date.now()) + 86399), tid: tid };
    return api.call('901020', body, { timeout: 20000 }).then(function (r) {
      _srvAlBusy = false;
      if (!r || !r.ok || !r.body) return false;
      var rows = [];
      (r.body.rows || []).forEach(function (x) {
        var t = alTs(x.sdt);
        if (!t) return;
        rows.push({ t: t, ti: alCn(x.txncode), tx: String(x.addr || ''), s: 1 });
      });
      rows.sort(function (p, q) { return q.t - p.t; });
      srvLsSet('kc_alarm_srv', { ts: Date.now(), tid: tid, rows: rows.slice(0, 800) });
      return true;
    }).catch(function () { _srvAlBusy = false; return false; });
  }

  function viewNotifyLog() {
    var rows = [];
    try {
      if (window.KCNotify && KCNotify.alertJson) {
        var o = JSON.parse(String(KCNotify.alertJson(300) || '{}'));
        rows = (o && o.rows) || [];
      }
    } catch (e) { rows = []; }
    try { pullAlarmSrv(false).then(function (ch) { if (ch && cur === 'notifylog') viewNotifyLog(); }); } catch (eA) {}

    var c0 = srvLs('kc_alarm_srv'), srvN = 0;
    (c0.rows || []).forEach(function (x) { x.t = alTs(x.t); });   // 1.0.1787 老缓存里存的是秒
    if (!(c0.tid && srvTid() && String(c0.tid) !== String(srvTid()))) {
      (c0.rows || []).forEach(function (x) {
        for (var i = 0; i < rows.length; i++) {
          if (Math.abs(alTs(rows[i].t) - x.t) < 90) return;
        }
        rows.push(x); srvN++;
      });
    }
    rows.forEach(function (r) { r.t = alTs(r.t); });
    rows.sort(function (p, q) { return Number(q.t || 0) - Number(p.t || 0); });

    /* 1.0.1788：用户要求按天折叠——今天默认展开，其他日子点一下才展开，
       免得几十上百条堆在一起滑半天。 */
    var groups = [], gmap = {}, gOrder = [], alShown = 0, todayK0 = dayKey(Date.now());
    rows.forEach(function (r) {
      if (alShown >= 200) return;                 // 最多画 200 条，条数照总数算
      alShown++;
      var dk = dayKey(r.t);
      if (!gmap[dk]) { gmap[dk] = { dk: dk, lb: dayLabel(r.t), n: 0, h: '' }; gOrder.push(dk); }
      gmap[dk].n++;
      gmap[dk].h += '<div class="al-row">' +
        '<div class="al-t">' + hm2(r.t) + '</div>' +
        '<div class="al-b"><div class="al-ti">' + esc(r.ti || '车辆提醒') + '</div>' +
        '<div class="al-tx">' + esc(r.s ? shortAddr(r.tx) : (r.tx || '')) + '</div></div>' +
      '</div>';
    });
    var list = gOrder.map(function (dk) {
      var g = gmap[dk];
      var open = (dk === todayK0) || (window.AL_OPEN && window.AL_OPEN[dk]);
      return '<div class="dy-g' + (open ? '' : ' closed') + '" data-d="' + dk + '">' +
        '<div class="trip-day dy-h"><span class="dy-n">' + g.lb + '</span>' +
          '<span class="dy-c">' + g.n + ' 条</span><i class="dy-a">▾</i></div>' +
        '<div class="dy-b">' + g.h + '</div></div>';
    }).join('');
    if (!list) {
      list = '<div class="trip-empty">还没有提醒记录。<br>车辆出状况弹过通知之后，这里能回看。</div>';
    }

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('提醒记录', rows.length ? '<span class="tk-cnt">共 ' + rows.length + ' 条' + (srvN ? (' · 服务器 ' + srvN) : '') + '</span>' : '') +
      '<div class="trip-list">' + list + '</div>' +
      (rows.length ? '<div class="al-clear" id="alClear">清空本机记录</div>' : '') +
      '</div>';

    root.querySelectorAll('.dy-h').forEach(function (h) {
      h.addEventListener('click', function () {
        var g = h.parentNode, dk = g.getAttribute('data-d');
        window.AL_OPEN = window.AL_OPEN || {};
        var closed = g.classList.toggle('closed');
        window.AL_OPEN[dk] = !closed;
      });
    });
    var ac = document.getElementById('alClear');
    if (ac) ac.addEventListener('click', function () {
      wx.showModal({
        title: '清空本机提醒记录', content: '只清这台手机上记的；车机自己上报到服务器的报警不会删，换手机也能看到。',
        success: function (res) {
          if (!res.confirm) return;
          try { if (window.KCNotify && KCNotify.alertClear) KCNotify.alertClear(); } catch (e) {}
          viewNotifyLog();
        }
      });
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
    var repM = repCfg();
    var defaultGap = parseInt(cfg('kc_notify_lockgap', '10'), 10) || 10;
    var itemRows = NT_ITEMS.map(function (o) {
      var on1 = o.k === 'lock' ? cfg('kc_notify_lock', '1') === '1'
              : (o.k === 'maint' ? cfg('kc_notify_maint', '1') === '1'
              : n.items.indexOf(o.k) >= 0);
      var canRep = NT_REP_KEYS.indexOf(o.k) >= 0;
      var rg = canRep ? (repM[o.k] == null ? defaultGap : parseInt(repM[o.k], 10)) : -1;
      var repTxt = !canRep ? '' : (rg === 0 ? '不重复' : '每 ' + (rg >= 60 ? (rg / 60) + ' 小时' : rg + ' 分钟') + '再提');
      return '<div class="swrow nt-row">' +
        '<div class="t">' + o.t +
          (canRep ? '<span class="nt-rep" data-rep="' + o.k + '">' + repTxt + (rg === 0 ? '' : ' ›') + '</span>' : '') +
        '</div>' +
        '<div class="sw"><input type="checkbox" data-item="' + o.k + '"' + (on1 ? ' checked' : '') + '><span></span></div>' +
      '</div>';
    }).join('');
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('状态通知', '<span class="nav-link" id="ntLog">提醒记录 ›</span>') +
      '<div class="set-card" style="margin-top:12px;padding:0">' +
        '<div class="swrow" style="padding:0 16px;min-height:58px">' +
          '<div class="t">车辆状态通知</div>' +
          '<div class="sw"><input type="checkbox" id="ntRow"' + (on ? ' checked' : '') + '><span></span></div>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:12px;color:#5f6e85;padding:10px 6px 0;line-height:1.7">只在「熄火后」检查；行车中、手机还连着车机蓝牙时不提醒（在车上睡觉、等人不打扰）。通知栏不挂常驻条目；未锁车会一直提醒（间隔可调，锁上就停），其他异常只弹一次。</div>' +
      '<div class="set-card" style="margin-top:12px;padding:6px 16px">' +
        rw('ntIv', '巡查间隔', ivTxt, '#2f7cf6') +
        rw('ntWait', '熄火后等待', wtTxt, '#2f7cf6') +
        rw('ntVolt', '电压提醒阈值', voltTxt, '#2f7cf6') +
        rw('ntLockGap', '默认重复间隔', gapTxt, '#2f7cf6') +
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
      '<div class="set-card" style="margin-top:12px;padding:0">' +
        '<div class="swrow" style="padding:0 16px;min-height:56px">' +
          '<div><div class="t" style="font-size:15px">巡查播报</div>' +
          '<div style="font-size:11.5px;color:#5f6e85;margin-top:3px">熄火后后台查出异常时念一遍</div></div>' +
          '<div class="sw"><input type="checkbox" id="ntVoiceCk"><span></span></div>' +
        '</div>' +
      '</div>' +
      '<div class="set-card" style="margin-top:12px;padding:12px 16px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
          '<div id="voiceStat" style="font-size:12.5px;color:#5f6e85;line-height:1.5;flex:1">语音引擎：检测中…</div>' +
          '<button id="voiceTest" style="flex:none;padding:7px 16px;border-radius:16px;border:1px solid var(--line);background:var(--card);color:var(--pri);font-size:13px">试听一句</button>' +
        '</div>' +
        '<div id="voicePick" style="display:flex;align-items:center;justify-content:space-between;margin-top:11px;padding-top:11px;border-top:1px solid #EEF2F8">' +
          '<div style="font-size:13px;color:#4B5B73">播报声音</div>' +
          '<div id="voiceCur" style="font-size:13px;color:#2F6BFF">标准女声 ›</div>' +
        '</div>' +
      '</div>' +
      '<button class="big-btn" id="ntTest" style="margin-top:18px">发一条测试通知</button>' +
      '<div style="font-size:12px;color:#5f6e85;text-align:center;margin-top:14px">' +
        (sup ? ((stt === 'on' || nState('svc', 0)) ? '后台守护：运行中' : '后台守护：未运行') : '这个版本没有通知能力') + '</div>' +
      '<div style="font-size:12px;color:#5f6e85;text-align:center;margin-top:10px;line-height:1.7">收不到提醒？到系统设置里允许「智谷车联」发通知，<br/>并把「控车」加入电池优化白名单。</div>' +
      '</div>';

    function apply() { viewNotify(true); syncNotifyGuard(); try { syncVoice(); } catch (e) {} }

    var ntLog = document.getElementById('ntLog');
    if (ntLog) ntLog.addEventListener('click', function () { go('notifylog'); });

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

    /* 1.0.1788：点“每 X 分钟再提”自己改这一项的重复间隔 */
    function pushRep() {
      var j = JSON.stringify(repCfg());
      try { if (window.KCNotify && KCNotify.setRepeat) KCNotify.setRepeat(j); } catch (e) {}
      syncNotifyGuard();
    }
    root.querySelectorAll('[data-rep]').forEach(function (el) {
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var k = el.getAttribute('data-rep');
        var m = repCfg();
        var curV = m[k] == null ? String(defaultGap) : String(m[k]);
        var idx = -1, best = 1e9;
        for (var i = 0; i < NT_REPS.length; i++) {
          var dv = Math.abs(parseInt(NT_REPS[i].v, 10) - parseInt(curV, 10));
          if (NT_REPS[i].v === curV) { idx = i; break; }
          if (dv < best) { best = dv; idx = i; }
        }
        if (idx < 0) idx = 2;
        var name = '';
        NT_ITEMS.forEach(function (x) { if (x.k === k) name = x.t; });
        pickSheet(name + ' 怎么重复', NT_REPS, idx, function (o) {
          var m2 = repCfg();
          m2[k] = parseInt(o.v, 10);
          cfgSet('kc_notify_rep', JSON.stringify(m2));
          pushRep();
          apply();
        });
      });
    });

    var vck = document.getElementById('ntVoiceCk');
    function syncVoice() {
      // 实时播报已彻底删除：连蓝牙不念，恒为关闭；只保留巡查播报
      try {
        if (wx.getStorageSync('kc_voice_rt_mute1') !== '1') {
          cfgSet('kc_voice_rt', '0');
          wx.setStorageSync('kc_voice_rt_mute1', '1');
        }
      } catch (eM) {}
      var r = false;
      var c2 = cfg('kc_voice_ck', '1') === '1';
      try { if (window.__ble) window.__ble('voiceset', { rt: r ? '1' : '0', ck: c2 ? '1' : '0' }); } catch (e) {}
    }
    var vstat = document.getElementById('voiceStat');
    var vtest = document.getElementById('voiceTest');
    function voiceSay(t, col) { if (vstat) { vstat.style.color = col; vstat.textContent = t; } }
    function askVoice(n) {
      if (!window.__ble) { voiceSay('语音引擎：读不到原生入口，请用 APK 打开', '#D98C00'); return; }
      try {
        window.__ble('voiceinfo', {}).then(function (r) {
          var okk = !!(r && (r.ready === 1 || r.ready === true || r.ready === '1'));
          var eng = (r && r.eng) ? String(r.eng) : '';
          if (okk) {
            var extra = '';
            try {
              var blk = (r && r.block) ? String(r.block) : '';
              var ea = (r && r.err) ? String(r.err) : '';
              var la = Number((r && r.lastAt) || 0);
              var ba = Number((r && r.blockAt) || 0);
              if (ea) extra = '；上次报错「' + ea + '」';
              else if (blk && ba >= la) extra = '；上次没念：' + blk;
              else if (la > 0) extra = '；上次播报 ' + new Date(la).toTimeString().slice(0, 5);
            } catch (e) {}
            voiceSay('语音引擎：已就绪' + (eng ? '（' + eng.split('.').pop() + '）' : '') + extra, '#2E9E6B');
            var vh2 = document.getElementById('vcHint');
            if (vh2) vh2.style.display = 'none';
          } else if (n > 0) {
            voiceSay('语音引擎：启动中…', '#93A1B7');
            setTimeout(function () { askVoice(n - 1); }, 1500);
          } else {
            voiceSay('语音引擎：没找到可用的中文引擎，声音出不来。去应用商店装「系统语音引擎」或「讯飞语音引擎」，装完回来点试听。', '#D98C00');
          }
        }, function () {
          if (n > 0) setTimeout(function () { askVoice(n - 1); }, 1500);
          else voiceSay('语音引擎：原生桥没回话，重开 App 再点试听', '#D98C00');
        });
      } catch (e) { voiceSay('语音引擎：查询出错，点试听确认', '#D98C00'); }
    }
    setTimeout(function () { askVoice(4); }, 500);
    var VPRESET = [['标准女声', 1.0, 0.95], ['温柔低声', 1.18, 0.86], ['沉稳男声', 0.70, 0.90], ['轻快播报', 1.08, 1.12], ['童声', 1.45, 0.98]];
    var vcur = document.getElementById('voiceCur');
    var vpick = document.getElementById('voicePick');
    function curPreset() {
      var i = parseInt(cfg('kc_voice_preset', '0'), 10);
      if (!(i >= 0 && i < VPRESET.length)) i = 0;
      return i;
    }
    function showCur() { if (vcur) vcur.textContent = VPRESET[curPreset()][0] + ' ›'; }
    showCur();
    function applyPreset(i, speakNow) {
      var q = VPRESET[i];
      cfgSet('kc_voice_preset', String(i));
      cfgSet('kc_voice_pitch', String(q[1]));
      cfgSet('kc_voice_rate', String(q[2]));
      try { if (window.__ble) window.__ble('voicepitch', { p: String(q[1]), r: String(q[2]) }); } catch (e) {}
      if (speakNow) { try { if (window.__ble) window.__ble('voicetest', {}); } catch (e) {} }
      showCur();
    }
    if (vpick) {
      vpick.addEventListener('click', function () {
        var i0 = curPreset();
        var m = document.createElement('div');
        m.className = 'msk';
        var html = '<div class="msheet"><div class="msheet-t">播报声音</div>';
        for (var i = 0; i < VPRESET.length; i++) {
          html += '<div class="mrow" data-i="' + i + '">' +
            '<div class="mk" style="width:92px">' + VPRESET[i][0] + '</div>' +
            '<div class="mi" style="color:#5f6e85;font-size:12px">' + (i === 0 ? '引擎默认音色' : (VPRESET[i][1] > 1.3 ? '偏高偏亮' : (VPRESET[i][1] < 0.85 ? '偏低偏稳' : '相近但更柔/更快'))) + '</div>' +
            '<div class="vsay" data-i="' + i + '" style="color:#2F6BFF;font-size:13px;padding:4px 10px">用这个</div>' +
            '<div class="vtag" style="width:20px;text-align:center;color:#2E9E6B;font-size:14px">' + (i === i0 ? '✓' : '') + '</div>' +
            '</div>';
        }
        html += '<div class="mact" id="vDone" style="display:flex;align-items:center;justify-content:center">完成</div></div>';
        m.innerHTML = html;
        document.body.appendChild(m);
        m.addEventListener('click', function (e) {
          var t = e.target;
          if (t === m || (t.id === 'vDone')) { m.parentNode && m.parentNode.removeChild(m); return; }
          var say = t.className === 'vsay' ? t : null;
          var row = t.closest ? t.closest('.mrow') : null;
          if (!row) return;
          var i = parseInt(row.getAttribute('data-i'), 10);
          applyPreset(i, true);
          var tags = m.querySelectorAll('.vtag');
          for (var k = 0; k < tags.length; k++) tags[k].textContent = (k === i ? '✓' : '');
        });
      });
    }
    if (vtest) {
      vtest.addEventListener('click', function () {
        try { if (window.__ble) window.__ble('voicetest', {}); } catch (e) {}
        setTimeout(function () { askVoice(2); }, 2000);
      });
    }
    if (vck) {
      vck.checked = cfg('kc_voice_ck', '1') === '1';
      vck.addEventListener('change', function () {
        cfgSet('kc_voice_ck', this.checked ? '1' : '0');
        syncVoice();
        try { wx.showToast({ title: this.checked ? '巡查播报已开' : '巡查播报已关', icon: 'none' }); } catch (e) {}
      });
    }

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
            : '「智谷车联」还没加进电池优化白名单，熄火后容易被系统杀掉，提醒会失效。去加白名单？',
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

  /** 选圆环显示哪一项：默认最紧急（剩余百分比最小，超期的排最前） */
  var _mtSel = '';
  function mtPickk(o, mile) {
    var best = '', bestS = 1e9;
    MT_ITEMS.forEach(function (it) {
      var x = o[it.k] || {};
      var g = (x.g > 0) ? Number(x.g) : it.g;
      var l = (x.l === 0 || x.l) ? Number(x.l) : null;
      var score = 999;
      if (mile && l !== null) {
        var used = Math.max(0, mile - l);
        score = used >= g ? -1 : Math.max(0, 100 - used / g * 100);
      }
      if (score < bestS) { bestS = score; best = it.k; }
    });
    return best;
  }
  /** 单项状态：剩余百分比 / 还能跑多少 / 是否超期 */
  function mtOne(k, o, mile) {
    var it = null;
    for (var i = 0; i < MT_ITEMS.length; i++) if (MT_ITEMS[i].k === k) it = MT_ITEMS[i];
    var x = o[k] || {};
    var g = (x.g > 0) ? Number(x.g) : (it ? it.g : 10000);
    var l = (x.l === 0 || x.l) ? Number(x.l) : null;
    var out = { g: g, l: l, left: null, used: null, over: false, near: false, t: it ? it.t : '' };
    if (mile && l !== null) {
      out.used = Math.max(0, mile - l);
      out.left = Math.max(0, 100 - out.used / g * 100);
      out.over = out.used >= g;
      out.near = !out.over && out.used >= g * 0.9;
    }
    return out;
  }

  function viewMaint() {
    var d = (api.getStatus().data) || {};
    var live = api.liveCar() || {};
    var mile = mileOf(d, live);
    if (mile) mtInit(mile);
    try { pullMaintSrv(false).then(function (ch) { if (ch && cur === 'maint') viewMaint(); }); } catch (eS) {}
    var o = mtData();
    if (!_mtSel) _mtSel = mtPickk(o, mile);
    var R = 50, C = 2 * Math.PI * R;

    /** 顶部整块（总里程 + 圆环 + 说明）整体重画：改完数据连大百分比一起变 */
    function heroHtml() {
      var st = mtOne(_mtSel, mtData(), mile);
      var dn = 0;
      MT_ITEMS.forEach(function (it) { var s2 = mtOne(it.k, mtData(), mile); if (s2.over || s2.near) dn++; });
      var left = (st.left === null ? 0 : st.left);
      var off = (C * (1 - left / 100)).toFixed(1);
      return '<div class="mt2-h-top"><span>总里程 ' + (mile ? kmTxt(mile) + ' km' : '未上报') + '</span>' +
          '<span class="' + (dn > 0 ? 'mt-due' : 'ok') + '">' + (dn > 0 ? dn + ' 项该保养' : (mile ? '都还正常' : '等车机上报')) + '</span></div>' +
        '<div class="mt2-ring" id="mtRing">' +
          '<svg class="mt2-svg" viewBox="0 0 120 120">' +
            '<defs>' +
              '<linearGradient id="mtg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b8cff"/><stop offset="1" stop-color="#38e1ff"/></linearGradient>' +
              '<linearGradient id="mtgo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6a3d"/><stop offset="1" stop-color="#ffb36b"/></linearGradient>' +
            '</defs>' +
            '<circle cx="60" cy="60" r="' + R + '" class="mt2-track"/>' +
            '<circle cx="60" cy="60" r="' + R + '" class="mt2-arc' + (st.over ? ' og' : '') + '" transform="rotate(-90 60 60)" ' +
              'stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + off + '"/>' +
          '</svg>' +
          '<div class="mt2-ring-c"><b>' + (st.left === null ? '--' : Math.round(st.left) + '%') + '</b>' +
            '<em>' + st.t + ' · 最紧急</em></div>' +
        '</div>' +
        '<div class="mt2-h-sub">' + mtHintOf(st) + '</div>';
    }

    function mtHintOf(st) {
      if (st.left === null) return '填上次换的时候仪表上的总里程，百分比自己算';
      if (st.over) return '已超 ' + kmTxt(st.used - st.g) + ' km · 该换了';
      return '还能跑 ' + kmTxt(st.g - st.used) + ' km · 每 ' + kmTxt(st.g) + ' km 换一次';
    }

    var blocks = MT_ITEMS.map(function (it) {
      var st = mtOne(it.k, o, mile);
      var on = st.left === null ? '' : (st.over ? ' og' : (st.near ? ' near' : ''));
      var vtxt = st.left === null ? '待填' : (st.over ? '超' + kmTxt(st.used - st.g) : Math.round(st.left) + '%');
      var nxt = st.l === null ? '下次里程未设' : ('下次 ' + kmTxt(st.l + st.g) + ' km');
      return '<div class="mt2-row" data-k="' + it.k + '">' +
        '<div class="mt2-r1"><span class="mt2-n">' + it.t + '</span>' +
          '<span class="mt2-v' + on + '">' + vtxt + '</span></div>' +
        '<div class="mt2-bar"><i class="' + (st.over ? 'og' : (st.near ? 'near' : '')) + '" style="width:' +
          (st.left === null || st.left <= 0 ? 0 : st.left.toFixed(1)) + '%"></i></div>' +
        '<div class="mt2-r3"><span class="mt2-next">' + nxt + '</span>' +
          '<span>每 ' + kmTxt(st.g) + ' km 换一次</span></div>' +
        '<div class="mt2-edit">' +
          '<div class="mt-ef1"><span>上次</span><input class="mt-in mt2-in" type="number" inputmode="numeric" data-k="' + it.k + '" data-f="l" value="' + (st.l === null ? '' : st.l) + '"><em>km</em></div>' +
          '<div class="mt-ef1"><span>下次</span><input class="mt-in mt2-in" type="number" inputmode="numeric" data-k="' + it.k + '" data-f="n" value="' + (st.l === null ? '' : (st.l + st.g)) + '"><em>km</em></div>' +
        '</div>' +
      '</div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' + topbar('保养进度', '') +
      '<div class="mt2-hero" id="mtHero">' + heroHtml() + '</div>' +
      '<div class="mt2-list">' + blocks + '</div>' +
      '<div class="mt2-tip">点任意一项改上次/下次里程；点圆环可切换看哪一项。</div>' +
      '<div class="mt2-srv" id="mtSrv">' + mtSrvLine() + '</div>' +
      '<button class="big-btn" id="mtNow" style="margin-top:16px">全部以上次=当前总里程重置</button>' +
      '<div style="height:24px"></div></div>';
    try { syncMT(true); } catch (e) {}

    function heroRepaint() {
      var h = root.querySelector('#mtHero');
      if (h) h.innerHTML = heroHtml();
    }
    /** 就地更新一行（不整页重绘，滚动和焦点都不动） */
    function paintRow(k) {
      var o1 = mtData();
      var st = mtOne(k, o1, mile);
      var row = root.querySelector('.mt2-row[data-k="' + k + '"]');
      if (!row) return;
      var v = row.querySelector('.mt2-v');
      var bar = row.querySelector('.mt2-bar i');
      var nxt = row.querySelector('.mt2-next');
      var left = (st.left === null ? 0 : st.left);
      if (v) {
        v.className = 'mt2-v' + (st.over ? ' og' : (st.near ? ' near' : ''));
        v.textContent = st.left === null ? '待填' : (st.over ? '超' + kmTxt(st.used - st.g) : Math.round(st.left) + '%');
      }
      if (bar) {
        bar.className = st.over ? 'og' : (st.near ? 'near' : '');
        bar.style.width = (left <= 0 ? 0 : left.toFixed(1)) + '%';
      }
      if (nxt) nxt.textContent = st.l === null ? '下次里程未设' : ('下次 ' + kmTxt(st.l + st.g) + ' km');
    }

    function apply1(k) {
      var lEl = root.querySelector('.mt2-in[data-k="' + k + '"][data-f="l"]');
      var nEl = root.querySelector('.mt2-in[data-k="' + k + '"][data-f="n"]');
      var it = null;
      for (var i = 0; i < MT_ITEMS.length; i++) if (MT_ITEMS[i].k === k) it = MT_ITEMS[i];
      var raw = mtData()[k] || {};
      var g = (raw.g > 0) ? Number(raw.g) : (it ? it.g : 10000);
      var l = parseInt(lEl ? lEl.value : '', 10);
      if (isNaN(l) || l < 0) l = null;
      var n = parseInt(nEl ? nEl.value : '', 10);
      if (l !== null && !isNaN(n) && n > l + 500) g = n - l;   // 直接填"下次多少公里"，周期跟着变
      mtSave(k, l, g);
      if (lEl && l === null) lEl.value = '';
      if (nEl) nEl.value = (l === null) ? '' : (l + g);
      if (!_mtSel) _mtSel = k;
      _mtSel = k;                       // 改哪一项，圆环就跟着显示哪一项
      paintRow(k);
      heroRepaint();                    // 顶部百分比/环/说明一起重算
      try { syncMT(true); } catch (e) {}
      if (k === 'oil') {                // 机油这项同时写回服务器，换手机也在
        try {
          pushMaintSrv().then(function (okk) {
            var el = document.getElementById('mtSrv');
            if (el) el.textContent = mtSrvLine();
            if (okk) { try { wx.showToast({ title: '已同步到服务器', icon: 'none', duration: 1200 }); } catch (e3) {} }
          });
        } catch (e4) {}
      }
    }

    // change + blur 都兜住，安卓输入法有时不发 change
    var ins = root.querySelectorAll('.mt2-in');
    for (var i = 0; i < ins.length; i++) {
      ins[i].addEventListener('change', function () { apply1(this.getAttribute('data-k')); });
      ins[i].addEventListener('blur', function () {
        var k0 = this.getAttribute('data-k');
        var l0 = root.querySelector('.mt2-in[data-k="' + k0 + '"][data-f="l"]');
        var n0 = root.querySelector('.mt2-in[data-k="' + k0 + '"][data-f="n"]');
        if (l0 && l0.value !== String((mtData()[k0] || {}).l === undefined ? '' : (mtData()[k0] || {}).l)) apply1(k0);
        else if (n0) {
          var cur2 = mtData()[k0] || {};
          var gg = (cur2.g > 0) ? Number(cur2.g) : 10000;
          var wantN = (cur2.l === 0 || cur2.l) ? (Number(cur2.l) + gg) : null;
          if (wantN !== null && n0.value !== String(wantN)) apply1(k0);
        }
      });
    }
    // 点行：展开这一项的输入，同时圆环切到它
    Array.prototype.forEach.call(root.querySelectorAll('.mt2-row'), function (row) {
      row.addEventListener('click', function (ev) {
        if (ev.target && ev.target.tagName === 'INPUT') return;
        var k = row.getAttribute('data-k');
        var wasOpen = row.classList.contains('open');
        Array.prototype.forEach.call(root.querySelectorAll('.mt2-row.open'), function (r2) { r2.classList.remove('open'); });
        if (!wasOpen) row.classList.add('open');
        _mtSel = k;
        heroRepaint();
      });
    });
    // 点圆环：按顺序切换看哪一项
    root.addEventListener('click', function (ev) {
      var t = ev.target;
      var inRing = false;
      while (t && t !== root) {
        if (t.id === 'mtRing') { inRing = true; break; }
        t = t.parentNode;
      }
      if (!inRing) return;
      var idx = -1;
      for (var j = 0; j < MT_ITEMS.length; j++) if (MT_ITEMS[j].k === _mtSel) idx = j;
      _mtSel = MT_ITEMS[(idx + 1) % MT_ITEMS.length].k;
      heroRepaint();
      var row2 = root.querySelector('.mt2-row[data-k="' + _mtSel + '"]');
      if (row2) row2.classList.add('open');
    });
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
      try { pushMaintSrv(); } catch (e5) {}
      try { wx.showToast({ title: '已按 ' + kmTxt(m) + ' km 重置', icon: 'none' }); } catch (e) {}
      _mtSel = '';
      viewMaint();
    });
  }

  /** 数据同步总览：一条一条看清哪些已经在服务器、哪些只能留在这台手机 */
  // ================= 在线更新 =================
  function verNum(v) {
    var a = String(v || '').replace(/^v/i, '').split('.');
    var n = 0;
    for (var i = 0; i < 4; i++) n = n * 1000 + (parseInt(a[i], 10) || 0);
    return n;
  }
  function checkUpdateUI(silent) {
    var last = Number(cfg('kc_up_chk', '0')) || 0;
    if (silent && Date.now() - last < 24 * 3600000) return;
    try { cfgSet('kc_up_chk', String(Date.now())); } catch (e0) {}
    var tipEl = document.getElementById('upTip');
    if (tipEl) tipEl.textContent = '正在查询最新版本…';
    api.checkUpdate().then(function (r) {
      if (!r || !r.has || !r.url) {
        if (tipEl) tipEl.textContent = '已经是最新版本 · 当前 v' + (window.APP_VER || '');
        else if (!silent) wx.showToast({ title: '已经是最新版本', icon: 'none' });
        return;
      }
      if (verNum(r.ver) <= verNum(window.APP_VER)) {
        if (tipEl) tipEl.textContent = '已经是最新版本 · 当前 v' + (window.APP_VER || '');
        return;
      }
      if (tipEl) tipEl.textContent = '发现新版本 v' + r.ver;
      openUpdateSheet(r);
    }).catch(function () {
      if (tipEl) tipEl.textContent = '这次没查到，稍后再点一次';
    });
  }
  function openUpdateSheet(r) {
    var m = document.createElement('div');
    m.className = 'kc-mask';
    m.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">发现新版本 v' + esc(r.ver || '') + '</div>' +
      '<div class="kc-modal-c" style="text-align:left">' + (r.note ? esc(r.note) : '点下面直接下载新版本，装好覆盖旧的，车和设置都不用重新配。') + '</div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" data-x="0">稍后</button>' +
      '<button class="kc-btn-main" id="upGo">立即更新</button></div>' +
      (r.size ? '<div style="text-align:center;font-size:12px;color:#8a97a8;margin-top:8px">' + esc(r.size) + '</div>' : '') +
      '</div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { m.remove(); return; }
      if (b.id === 'upGo') {
        try { if (window.__openUrl) window.__openUrl(r.url); } catch (e2) {}
        m.remove();
      }
    });
  }
  function viewUpdate() {
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('检查更新', '') +
      '<div style="margin:18px 4px 0;font-size:13px;color:#5f6e85" id="upTip">正在查询最新版本…</div>' +
      '<div style="margin:22px 4px 0;font-size:12px;line-height:1.8;color:#8a97a8">' +
        '当前版本 v' + esc(window.APP_VER || '') + '。有新版本会在这里提示，点「立即更新」会打开下载，装好覆盖安装即可，' +
        '车、设置、授权都不用重新配。' +
      '</div>' +
      '<button class="big-btn" id="upNow" style="margin-top:22px">现在检查一次</button>' +
      '</div>';
    document.getElementById('upNow').addEventListener('click', function () {
      try { cfgSet('kc_up_chk', '0'); } catch (e) {}
      checkUpdateUI(false);
    });
    try { cfgSet('kc_up_chk', '0'); } catch (e2) {}
    checkUpdateUI(false);
  }

  // ================= 实时视频（303710） =================
  /** 拿播放地址 → 页面内试播；地址格式各厂家不同（HLS/FLV/MP4/MJPEG 都有），
   *  内嵌播放器播不动的就交给系统播放器打开，不猜格式 */
  function viewVideo() {
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('实时视频', '') +
      '<div style="margin:14px 2px 0;font-size:13px;color:#5f6e85" id="vdTip">正在取画面…</div>' +
      '<div style="margin-top:12px;border-radius:16px;overflow:hidden;background:#000;min-height:190px;display:flex;align-items:center;justify-content:center">' +
        '<video id="vdLive" controls playsinline webkit-playsinline style="width:100%;max-height:56vh;background:#000"></video>' +
      '</div>' +
      '<div style="display:flex;gap:10px;margin-top:14px">' +
        '<button class="big-btn" id="vdRe" style="flex:1">重新获取</button>' +
        '<button class="big-btn" id="vdOut" style="flex:1;display:none">用系统播放器打开</button>' +
      '</div>' +
      '<div style="margin:18px 4px 0;font-size:12px;line-height:1.7;color:#8a97a8">' +
        '画面来自车上绑定的视频设备，需要车辆装了摄像头/视频主机并在平台绑好设备头。' +
      '</div>' +
      '</div>';

    var vd = document.getElementById('vdLive');
    var outB = document.getElementById('vdOut');
    var cur = '';

    function tip(t) { var e = document.getElementById('vdTip'); if (e) e.textContent = t; }

    function fetchUrl() {
      tip('正在取画面…');
      outB.style.display = 'none';
      cur = '';
      api.videoLive('').then(function (r) {
        if (r && r.url) {
          cur = r.url;
          vd.src = cur;
          vd.load();
          try { vd.play(); } catch (e) {}
          outB.style.display = '';
          tip('已连上，画面加载中…');
          setTimeout(function () {
            var e0 = document.getElementById('vdTip');
            if (e0 && e0.textContent === '已连上，画面加载中…') e0.textContent = '这台手机可能播不了这个格式，点右边用系统播放器打开';
          }, 6000);
          return;
        }
        vd.removeAttribute('src');
        // 硬件没装：直说，不遮着
        if (r && r.code === 'TE1910') tip('这台车还没绑视频设备（车上没装摄像头/视频主机），装好绑上就能看图');
        else if (r && r.code === 'SE0008') tip('这台车在平台上没有视频通道，绑了设备也出不了图');
        else tip('没取到画面，稍后再点一次');
      }).catch(function () { tip('没取到画面，稍后再点一次'); });
    }

    document.getElementById('vdRe').addEventListener('click', fetchUrl);
    outB.addEventListener('click', function () {
      if (!cur) return;
      try { if (window.__openUrl) window.__openUrl(cur); } catch (e) {}
    });
    fetchUrl();
  }

  function viewSync() {
    var ct = srvLs('kc_trip_srv'), mi = srvLs('kc_mile_srv'), al = srvLs('kc_alarm_srv'), mt = mtSrvInfo();
    var d = (api.getStatus().data) || {};
    var fN = 0;
    try { fN = fuelLog().length; } catch (e) {}
    var nN = 0;
    try { nN = Object.keys(TN()).length; } catch (e2) {}
    var tN = 0;
    try { tN = timersGet().length; } catch (e3) {}
    var feN = 0;
    try { feN = (FENCES || []).length; } catch (e4) {}

    function row(ok, k, v, id) {
      return '<div class="syrow"' + (id ? (' id="' + id + '"') : '') + '><span class="syk"><i class="sdot ' + (ok ? 'ok' : 'no') + '"></i>' + k + '</span>' +
        '<span class="syv">' + esc(v) + '</span></div>';
    }
    var avId = '';
    try { avId = localStorage.getItem('kc_av_id') || ''; } catch (eAv) {}
    var kmY = (mi && mi.year) ? ((Math.round(mi.year.km * 10) / 10 + '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' km') : '未取到';

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('数据同步', '') +
      '<div class="hl-card"><div class="hl-t">已经在服务器（换手机、卸载重装都在）</div>' +
        row(true, '车牌 · 车型', plateOf(d) + ' · ' + modelOf(d)) +
        row(avId ? true : false, '头像', avId ? ('已同步 · ' + avId) : '未同步 · 点这里补传', 'syAv') +
        row(true, '行驶轨迹', '901011 · 今天/昨天/前天') +
        row(true, '行程账本', '901010 · ' + ((ct.rows || []).length || 0) + ' 段') +
        row(true, '累计里程', '901015 · ' + kmY) +
        row(true, '保养基准', mt.mil ? ('20101109 · ' + kmTxt(mt.mil) + ' km') : '20101109 · 未取到') +
        row(true, '报警记录', '901020 · ' + ((al.rows || []).length || 0) + ' 条') +
        row(true, '电子围栏', '101324 · ' + feN + ' 个') +
        row(true, '钥匙分享', '201080 · 服务器授权表') +
      '</div>' +
      '<div class="hl-card" style="margin-top:12px"><div class="hl-t">只能留在这台手机（服务器没有这个字段）</div>' +
        row(false, '加油账本', fN + ' 条') +
        row(false, '行程备注', nN + ' 条') +
        row(false, '定时启动', tN + ' 条') +
        row(false, '开关 · 皮肤 · 锁屏 · 通知', '用备份码搬') +
        row(false, 'PKE 参数', '车机里有一份，本机是缓存') +
      '</div>' +
      '<div class="hl-s" style="margin:12px 4px 0;line-height:1.55">加油账本、行程备注、定时启动这三样，厂家接口里确实没有存的字段：' +
        '100071 只认地图类型和角色标识（写了读不回来），101050 预约启动这台车机回 TD0109。' +
        '这些靠下面的备份码搬，一次粘过去就全回来。</div>' +
      '<button class="big-btn" id="syncAll" style="margin-top:14px">立即从服务器拉一遍</button>' +
      '<button class="big-btn" id="syncBak" style="margin-top:10px">导出 / 恢复备份码</button>' +
      '</div>';

    var sa = document.getElementById('syncAll');
    if (sa) sa.addEventListener('click', function () {
      wx.showLoading({ title: '同步中…', mask: true });
      var jobs = [
        pullTripSrv(true).catch(function () { return false; }),
        pullMileSrv(true).catch(function () { return false; }),
        pullMaintSrv(true).catch(function () { return false; }),
        pullAlarmSrv(true).catch(function () { return false; }),
        (function () { try { return api.fenceList().then(function (r) { FENCES = (r && r.rows) || []; return true; }).catch(function () { return false; }); } catch (e) { return Promise.resolve(false); } })(),
        (function () { try { return avatarRestore() || Promise.resolve(true); } catch (e) { return Promise.resolve(false); } })(),
        (function () { try { return pullCarName(true) || Promise.resolve(true); } catch (e) { return Promise.resolve(false); } })()
      ];
      Promise.all(jobs).then(function () {
        wx.hideLoading();
        try { wx.showToast({ title: '已从服务器同步', icon: 'success', duration: 1400 }); } catch (e) {}
        if (cur === 'sync') viewSync();
      }).catch(function () { wx.hideLoading(); });
    });
    var sb = document.getElementById('syncBak');
    if (sb) sb.addEventListener('click', function () { openCarBackup(); });
    var avRow = document.getElementById('syAv');
    if (avRow) avRow.addEventListener('click', function () {
      wx.showLoading({ title: '上传头像…', mask: true });
      avatarUpload(function (ok) {
        wx.hideLoading();
        try { wx.showToast({ title: ok ? '头像已同步到服务器' : '没传上去，换个网络再点一次', icon: 'none', duration: 2400 }); } catch (e) {}
        if (cur === 'sync') viewSync();
      });
    });
  }

  function viewHelp() {
    var L = [
      '1 智谷车联公众号查看详细资料',
      '2 下载 app 后用带灯模块上的 63 开头 ID 号码登陆，密码 888888，登陆后可以修改密码！下载时提示必须全部允许，否则蓝牙无法连接！',
      '3 蓝牙 PKE 自动开关锁：app 设置 → 蓝牙设置，打开 PKE，蓝牙扫描，连接 63 开头…名称设备，把所有授权和状态都打开，打开蓝牙 PKE，点蓝牙配对，（等 10 秒，弹出配对后确认一下）手机距离左前车门 3 米远，查询蓝牙信号强度，把查寻到的数值填写到开锁信号强度保存即可，建议 70；关锁灵敏度数值小锁车近，选择 6-10（数字小灵敏，数字大开关锁间隔长，不容易频繁开关锁）',
      '4 重点：再到手机的蓝牙设置看 63 开头设备一定要已连接！再断开蓝牙后再打开，看是否直接连接！如已连接则不用打开 app 即可蓝牙无钥匙进入！否则重新配对！',
      '5 手机解锁后踩刹车可以直接按启动',
      '6 解锁状态踩刹车抬脚再按启动开关能点亮仪表',
      '7 手机启动后手机 app 随时可以熄火',
      '8 不解锁十五分钟自动熄火',
      '9 手机解锁后不能手机熄火，只能上车熄火！',
      '10 在车内手机启动要解锁才能开车！'
    ];
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      '<div class="nav nav-c blue"><button class="back" onclick="UI.back()">‹</button><div class="nav-tc">使用说明</div></div>' +
      '<div class="set-card" style="margin:12px 0 0;padding:16px">' +
        '<div style="font-weight:700;font-size:16px;color:#12203a;margin-bottom:10px">智谷车联使用说明</div>' +
        L.map(function (x) {
          return '<div style="font-size:13.5px;line-height:1.85;color:#5b6a80;margin-top:10px">' + x + '</div>';
        }).join('') +
      '</div>' +
      '<a class="help-call" href="tel:18926768388">' +
        '<div class="hc-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="#fff"><path d="M6.6 10.8c1.1 2.2 2.9 4 5.1 5.1l1.7-1.7c.3-.3.7-.4 1-.2 1.2.4 2.5.7 3.8.7.6 0 1 .4 1 1V19c0 .6-.4 1-1 1C10.2 20 4 13.8 4 6c0-.6.4-1 1-1h2.3c.6 0 1 .4 1 1 0 1.3.2 2.6.6 3.8.1.3 0 .7 0 1-.2l1.6-1.6z"/></svg></div>' +
        '<div class="hc-tx"><div class="hc-t1">紧急故障联系</div>' +
        '<div class="hc-t2">点击此处，直接跳到手机拨号盘拨打</div></div>' +
        '<div class="hc-go">›</div></a>' +
      '</div>';
  }

  /* ---------- 会员套餐价目表：服务器下发优先（照原厂「会员中心」那一套） ----------
   * 原厂的会员中心里，套餐档位和价格都写在服务器配置里（pay_N_value / pay_N_msg），
   * 客户端只负责显示，所以后台改价 App 就变，不用发包。我们这边挂同一个思路：
   *   ① 服务器：设备信息 20101107 的 remark 里写 #KC{PLAN:"12:180,24:330,36:450"}
   *   ② 本机缓存：上一次成功读到的价目（断网也能显示正确的上一份）
   *   ③ 出厂默认：12/24/36 = 180/330/450（三层都取不到才用）
   */
  var PLAN_DEFAULT = { 12: 180, 24: 330, 36: 450 };

  function planName(m) {
    if (m > 0 && m % 12 === 0) {
      var y = m / 12;
      return y === 1 ? '一年期' : (y === 2 ? '二年期' : (y === 3 ? '三年期' : y + '年期'));
    }
    return m + ' 个月';
  }

  function planKeys(p) {
    return Object.keys(p || {}).sort(function (a, b) { return Number(a) - Number(b); });
  }

  function planStr(p) {
    return planKeys(p).map(function (k) { return k + ':' + p[k]; }).join(',');
  }

  /** "12:180,24:330,36:450" → { 12:180, 24:330, 36:450 } */
  function parsePlanStr(s) {
    var t = String(s || '').trim();
    if (!t) return null;
    var out = {}, n = 0;
    t.split(/[,，;；\s]+/).forEach(function (one) {
      var m = /^(\d{1,3})\s*[:：=]\s*(\d{1,6}(?:\.\d{1,2})?)$/.exec(one);
      if (!m) return;
      var mo = parseInt(m[1], 10), pr = parseFloat(m[2]);
      if (mo > 0 && mo <= 120 && pr > 0) { out[mo] = pr; n++; }
    });
    return n ? out : null;
  }

  /** 服务器下发的套餐（原厂 app.pay 的每一行：line1=时长  line2=价格  uuid=套餐号） */
  function planFromPayinfo() {
    var rows = null;
    try { rows = JSON.parse(cfg('kc_payinfo', '[]')); } catch (e) { return null; }
    if (!rows || !rows.length) return null;
    var out = {}, n = 0;
    rows.forEach(function (r) {
      r = r || {};
      var months = planMonths(r.line1 || r.param1 || r.comment || '');
      var price = planPrice(r.line2 || r.price || r.amount || '');
      if (!months || !price) return;
      out[months] = price; n++;
    });
    return n ? out : null;
  }

  /** "12个月" / "1年" / "三年" / "12" → 月数 */
  function planMonths(v) {
    var s = String(v || '');
    var m = /(\d{1,3})\s*个?\s*月/.exec(s);
    if (m) return parseInt(m[1], 10);
    m = /(\d{1,3})\s*年/.exec(s);
    if (m) return parseInt(m[1], 10) * 12;
    var cn = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    m = /([一二两三四五六七八九十])\s*年/.exec(s);
    if (m) return (cn[m[1]] || 0) * 12;
    m = /^\s*(\d{1,3})\s*$/.exec(s);
    if (m) return parseInt(m[1], 10);
    return 0;
  }

  function planPrice(v) {
    var m = /(\d{1,6}(?:\.\d{1,2})?)/.exec(String(v || ''));
    var p = m ? parseFloat(m[1]) : 0;
    return p > 0 ? p : 0;
  }

  function planTableLocal() {
    var p = planFromPayinfo();          // ① 服务器下发的套餐（原厂同一套 app.pay）
    if (!p) { try { p = parsePlanStr(cfg('kc_ms_plan', '')); } catch (e) {} }   // ② 后台备注里的 PLAN
    return p || PLAN_DEFAULT;           // ③ 出厂默认
  }

  /** 从设备备注 #KC{...} 里取价目，备注里还有别的键也不影响 */
  function planFromRemark(rk) {
    var s = String(rk || '');
    var i = s.indexOf('#KC');
    if (i < 0) return null;
    var j = s.indexOf('{', i);
    if (j < 0) return null;
    var dep = 0, end = -1;
    for (var k = j; k < s.length; k++) {
      var ch = s.charAt(k);
      if (ch === '{') dep++;
      else if (ch === '}') { dep--; if (dep === 0) { end = k; break; } }
    }
    if (end < 0) return null;
    var o = null;
    try { o = JSON.parse(s.slice(j, end + 1)); } catch (e) { return null; }
    if (!o || typeof o !== 'object') return null;
    var v = o.PLAN || o.PLANS || o.plan || o.plans;
    if (!v) return null;
    if (typeof v === 'object') {
      var out = {}, n = 0;
      Object.keys(v).forEach(function (k2) {
        var mo = parseInt(k2, 10), pr = parseFloat(v[k2]);
        if (mo > 0 && mo <= 120 && pr > 0) { out[mo] = pr; n++; }
      });
      return n ? out : null;
    }
    return parsePlanStr(v);
  }

  /** 兼容：服务器如果直接在设备对象/状态里带价目字段（pay/plan/price…），也认 */
  function planFromObj(o) {
    if (!o || typeof o !== 'object') return null;
    var keys = ['PLAN', 'PLANS', 'plan', 'plans', 'payplan', 'pay_plan', 'payinfo', 'price', 'prices', 'amount'];
    for (var i = 0; i < keys.length; i++) {
      var v = o[keys[i]];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'object') {
        var out = {}, n = 0;
        Object.keys(v).forEach(function (k) {
          var mo = parseInt(k, 10), pr = parseFloat(v[k]);
          if (mo > 0 && mo <= 120 && pr > 0) { out[mo] = pr; n++; }
        });
        if (n) return out;
      } else {
        var p = parsePlanStr(v);
        if (p) return p;
      }
    }
    return null;
  }

  /** 服务器下发的套餐原始行（原厂 app.pay：line1 一行字、line2 一行字，价格也可能是文字） */
  function planRows() {
    var rows = null;
    try { rows = JSON.parse(cfg('kc_payinfo', '[]')); } catch (e) { return null; }
    if (!rows || !rows.length) return null;
    var out = [];
    rows.forEach(function (r) {
      r = r || {};
      var l1 = String(r.line1 == null ? '' : r.line1).trim();
      var l2 = String(r.line2 == null ? '' : r.line2).trim();
      if (!l1 && !l2) return;
      out.push({ line1: l1, line2: l2, uuid: r.uuid || '', param1: r.param1 || '', comment: r.comment || '',
        description: String(r.description || ''), pay_chnl: String(r.pay_chnl || ''),
        credit: String(r.credit || ''), productprice: String(r.productprice || '') });
    });
    return out.length ? out : null;
  }

  /** 原厂 payItem 的显示规则：line1 + ":¥" + line2，服务器给什么就显示什么 */
  function rowText(r) {
    var l1 = String(r && r.line1 != null ? r.line1 : '').trim();
    var l2 = String(r && r.line2 != null ? r.line2 : '').trim();
    return l1 + (l2 ? (':¥' + l2) : '');
  }

  function rowsHtml(rows, idx) {
    return (rows || []).map(function (r, i) {
      return '<div class="msp-plan' + (i === idx ? ' on' : '') + '" data-i="' + i + '">' +
        '<div class="msp-l"><div class="msp-n">' + esc(rowText(r)) + '</div></div>' +
        '<i class="msp-ck">✓</i></div>';
    }).join('');
  }


  /** 服务器备注里的价目行：#KC{PAY:"一年期:170|不换模块折扣:换了模块正常收费"} 或 PLAN:"12:170,24:300" */
  function rowsFromRemark(rk) {
    var s = String(rk || '');
    var i = s.indexOf('#KC');
    if (i < 0) return null;
    var j = s.indexOf('{', i);
    if (j < 0) return null;
    var dep = 0, end = -1;
    for (var k = j; k < s.length; k++) {
      var ch = s.charAt(k);
      if (ch === '{') dep++;
      else if (ch === '}') { dep--; if (dep === 0) { end = k; break; } }
    }
    if (end < 0) return null;
    var o = null;
    try { o = JSON.parse(s.slice(j, end + 1)); } catch (e) { return null; }
    if (!o || typeof o !== 'object') return null;
    var out = [];
    var pay = o.PAY || o.PAYS || o.pay || o.pays;
    if (pay) {
      var arr = [];
      if (typeof pay === 'string') arr = pay.split(/[|｜]/);
      else if (pay.length) arr = pay;
      for (var m = 0; m < arr.length; m++) {
        var one = arr[m];
        if (one && typeof one === 'object') {
          out.push({ line1: String(one.line1 || one.name || ''), line2: String(one.line2 || one.price || ''), uuid: one.uuid || '' });
        } else {
          var t = String(one || ''), pos = t.search(/[:：]/);
          if (pos > 0) out.push({ line1: t.slice(0, pos).trim(), line2: t.slice(pos + 1).trim(), uuid: '' });
        }
      }
    }
    var pl = o.PLAN || o.PLANS || o.plan || o.plans;
    if (!out.length && typeof pl === 'string') {
      pl.split(/[,，;；]+/).forEach(function (one) {
        var mm = /^(\d{1,3})\s*[:：]\s*(\d{1,6}(?:\.\d{1,2})?)$/.exec(String(one).trim());
        if (mm) out.push({ line1: planName(parseInt(mm[1], 10)), line2: String(parseFloat(mm[2])), uuid: '' });
      });
    }
    return out.length ? out : null;
  }

  /** 原厂同款两行：服务器没下发时用（可在本机配置 kc_pay_fallback 覆盖，不用重打包） */
  var PAY_FALLBACK_DEFAULT = [
    { line1: '一年期', line2: '170' },
    { line1: '不换模块折扣', line2: '换了模块正常收费' }
  ];
  function payFallbackRows() {
    var raw = '';
    try { raw = cfg('kc_pay_fallback', ''); } catch (e) {}
    if (raw) {
      try {
        var a = JSON.parse(raw);
        if (a && a.length) {
          return a.filter(function (r) { return r && (r.line1 || r.line2); })
            .map(function (r) { return { line1: String(r.line1 || ''), line2: String(r.line2 || ''), uuid: r.uuid || '' }; });
        }
      } catch (e2) {}
    }
    return PAY_FALLBACK_DEFAULT.slice();
  }

  /** 原厂 payItem 的显示规则（带「元」）：line1 + ":¥" + line2，数字后面补「元」 */
  function rowTextRich(r) {
    var l1 = String(r && r.line1 != null ? r.line1 : '').trim();
    var l2 = String(r && r.line2 != null ? r.line2 : '').trim();
    if (!l2) return l1;
    return l1 + ':¥' + l2 + (/^\d+(\.\d+)?$/.test(l2) ? '元' : '');
  }

  /** 会员页原厂样式：大色条（第 1 条红、第 2 条蓝，后面交替） */
  function rowsHtmlRich(rows, idx) {
    return (rows || []).map(function (r, i) {
      return '<div class="ms2-item' + (i === idx ? ' on' : '') + '" data-i="' + i + '">' +
        esc(rowTextRich(r)) + '</div>';
    }).join('');
  }

  function plansHtml(PLAN, pick) {
    return planKeys(PLAN).map(function (k) {
      var m = Number(k), nm = planName(m);
      var per = (PLAN[m] / m).toFixed(1).replace('.0', '');
      return '<div class="msp-plan' + (m === pick ? ' on' : '') + '" data-m="' + m + '">' +
        '<div class="msp-l"><div class="msp-n">' + nm + '</div>' +
        '<div class="msp-u">' + m + ' 个月 · 折合 ¥' + per + '/月</div></div>' +
        '<div class="msp-r"><div class="msp-v"><em>¥</em>' + PLAN[m] + '</div></div>' +
        '<i class="msp-ck">✓</i></div>';
    }).join('');
  }

  /** 拉服务器价目：读 20101107 的 remark（后台能改，App 自动跟着变） */
  var _planAt = 0;
  function fetchPlanTable(cb) {
    // ① 服务器已经下发过套餐（app.pay）→ 直接按服务器显示，和原厂一样
    var paid = planFromPayinfo();
    if (paid) { cb(paid); return; }
    var tid = '';
    try { tid = String(api.curTid() || ''); } catch (e0) {}
    if (!tid || typeof api.call !== 'function') return;
    var fired = false;
    function fire(p) {
      if (fired || !p) return;
      fired = true;
      try { cfgSet('kc_ms_plan', planStr(p)); } catch (e1) {}
      cb(p);
    }
    // 兜底 A：设备对象/状态里如果本来就带价目字段，直接用
    var local = null;
    try {
      var devs = api.getDevices() || [], ct = String(api.curTid() || ''), row = null;
      for (var i = 0; i < devs.length; i++) {
        if (String(devs[i].tid || devs[i].term_id || '') === ct) { row = devs[i]; break; }
      }
      local = planFromObj(row) || planFromObj(api.getStatus().data);
    } catch (eL) {}
    if (Date.now() - _planAt < 30000) { if (local) fire(local); return; }   // 30 秒内不重复问服务器
    _planAt = Date.now();
    try {
      api.call('20101107', { tid: tid }, { timeout: 8000 }).then(function (r) {
        var body = (r && r.ok && r.body) || {};
        // 主力：后台设备备注里的 #KC{PLAN:"12:180,24:330,36:450"}
        var p = planFromRemark(body.remark) || planFromObj(body);
        if (p) fire(p); else if (local) fire(local);
      }).catch(function () { if (local) fire(local); });
    } catch (e2) { if (local) fire(local); }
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

    // 服务器套餐优先：有 app.pay 就原样渲染（和原厂一模一样）；服务器没下发时用原厂同款两行
    var ROWS = planRows();
    var useRows = !!(ROWS && ROWS.length);
    if (!useRows) {
      // 服务器第二条通路：设备备注 20101107 remark 里的 #KC{PAY:"..."}（后台可改，不用发包）
      var rmk = '';
      try {
        var _r = row && (row.remark || '');
        rmk = _r || ((d && d.remark) || '');
      } catch (eR) {}
      var rrows = rowsFromRemark(rmk);
      if (!rrows) { try { rrows = rowsFromRemark(cfg('kc_remark', '')); } catch (eR2) {} }
      if (rrows) { ROWS = rrows; useRows = true; }
    }
    if (!ROWS || !ROWS.length) ROWS = payFallbackRows();
    var ridx = parseInt(cfg('kc_ms_pick_i', '-1'), 10);
    if (!(ridx >= 0 && ridx < ROWS.length)) ridx = -1;   // 默认不选中：全部蓝，点了才变红

    // 价目表跟着服务器走：服务器没有才用本机缓存，再没有才用出厂默认
    var PLAN = planTableLocal();
    var pick = parseInt(cfg('kc_ms_pick', '12'), 10);
    if (PLAN[pick] === undefined) pick = Number(planKeys(PLAN)[0] || 12);
    var full = (function () {
      var n = new Date();
      function p2(x) { return (x < 10 ? '0' : '') + x; }
      return n.getFullYear() + '-' + p2(n.getMonth() + 1) + '-' + p2(n.getDate()) + ' ' +
        p2(n.getHours()) + ':' + p2(n.getMinutes()) + ':' + p2(n.getSeconds());
    })();
    var expFull = exp ? (exp + ' 00:00:00') : '服务器未提供';
    var pickName = planName(pick);
    // 说明小字：原厂用的是服务器 paytips.pay_tips，服务器给了就原样显示
    var payTipsSrv = '';
    try { payTipsSrv = cfg('kc_pay_tips', ''); } catch (eTp) {}
    var payTips = payTipsSrv || ('本机不接在线支付，价格由服务商（4S 店 / 装店渠道）收取。' +
      '选好套餐，把套餐发给服务商，到账后点「我已充值，刷新服务期限」即可。');
    var _sigBefore = JSON.stringify(ROWS);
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
      '<div class="ms3-sec"><span class="ms3-t">选择套餐</span></div>' +
      '<div class="ms2-panel" id="rcPlans">' + rowsHtmlRich(ROWS, ridx) + '</div>' +
      '<div class="ms2-grow"></div>' +
      '<div class="ms2-pay" id="rcPay">立即支付</div>' +
      '<div class="ms-foot"><span id="rcRefresh">我已充值，刷新服务期限</span></div>' +
      '<div id="rcPayDbg" style="display:none"></div>' +
      '</div>';

    (function () {
      var t = root.querySelector('.ms-nt'), n = 0, tm = 0;
      if (!t) return;
      t.addEventListener('click', function () {
        var now = Date.now();
        n = (now - tm < 800) ? n + 1 : 1;
        tm = now;
        if (n < 5) return;
        n = 0;
        var raw = '', at = '';
        try { raw = cfg('kc_payinfo', ''); at = cfg('kc_payinfo_at', ''); } catch (eD) {}
        var net = '';
        try { net = cfg('kc_netkeys', ''); } catch (eN) {}
        var p80 = '';
        try { p80 = cfg('kc_pay880001', ''); } catch (e80) {}
        var pr = '';
        try { pr = cfg('kc_pay_ret', ''); } catch (ePr) {}
        var msg = (raw ? ('服务器套餐：' + raw + '\n时间：' + (at ? new Date(Number(at)).toLocaleString() : '—'))
          : ('服务器还没下发套餐（app.pay 为空）\n备注 PLAN：' + cfg('kc_ms_plan', '（无）')))
          + (pr ? ('\n\n601822 回包：' + pr) : '')
          + (net ? ('\n\n最近回包：' + net) : '')
          + (p80 ? ('\n880001 取配置：' + p80) : '');
        wx.showModal({ title: '价目来源', content: msg, showCancel: false, confirmText: '知道了' });
      });
    })();

    function bindPlans() {
      root.querySelectorAll('.ms2-item').forEach(function (it) {
        it.addEventListener('click', function () {
          root.querySelectorAll('.ms2-item').forEach(function (x) { x.classList.remove('on'); });
          it.classList.add('on');
          vibr(12);
          ridx = Number(it.getAttribute('data-i')) || 0;
          try { cfgSet('kc_ms_pick_i', String(ridx)); } catch (e) {}
        });
      });
    }
    bindPlans();

    // 会员价目一律向服务器要：601822（原厂会员页用的就是这条）
    // 不传 module_id 才会下发 app.pay；回包里的 line1/line2/paytips 原样显示
    var _paid = false;
    try {
      api.fetchPayList(devId, String(row.dtype || '')).then(function (res) {
        if (cur !== 'recharge') return;
        var okRows = !!(res && res.ok && res.rows && res.rows.length);
        if (okRows) {
          var _sigAfter = JSON.stringify(planRows() || []);
          if (_sigAfter && _sigAfter !== _sigBefore) { viewRecharge(); }   // 价目变了就地重渲一次
          return;
        }
        // 服务器这次没给行：只有本机也没有时，才回落到老通道再问一遍
        if (!useRows && !_paid) {
          _paid = true;
          var dbg0 = document.getElementById('rcPayDbg');
          if (dbg0) dbg0.textContent = '服务器 601822 没给价目：' + ((res && (res.code + '/' + res.msg)) || '无回包');
          try {
            api.probePayInfo({}).then(function () {
              if (cur !== 'recharge') return;
              if (planRows()) { viewRecharge(); }
            }).catch(function () {});
          } catch (eP) {}
        }
      }).catch(function () {});
    } catch (eF) {}

    var payBtn = document.getElementById('rcPay');
    if (payBtn) payBtn.addEventListener('click', function () {
      if (!(ridx >= 0 && ridx < ROWS.length)) {
        vibr(20);
        try { wx.showToast({ title: '请先选一个套餐', icon: 'none' }); } catch (eT) {}
        return;
      }
      var cur0 = ROWS[ridx] || {};
      // 备注里那行「不换模块折扣」是说明文字、不是套餐（line2 没价格），点了别去下单
      if (!/\d/.test(String(cur0.line2 || ''))) {
        wx.showModal({ title: '提示', content: '这一行是说明，不是套餐，请选带价格的那一行。',
          showCancel: false, confirmText: '知道了' });
        return;
      }
      // ① 原厂 pay_online 第一步：confirm 弹「车辆到期」，msg=该行的 description
      wx.showModal({
        title: '车辆到期',
        content: String(cur0.description || cur0.line1 || ''),
        confirmText: '购买',
        cancelText: '取消',
        success: function (m1) {
          if (!m1 || !m1.confirm) return;
          // ② 原厂第二步：先校验 pay_chnl（minLen 2），没配就报「渠道没定义」，根本不发单
          // 601822 下发的套餐行里没有 pay_chnl（实测确认），以前这里直接报「渠道没定义」等于堵死。
          // 1.0.1617：本地配过就用本地，没配按微信 App 支付（文档示例 wxpay）发单，让服务器去判定。
          var pc = String(cur0.pay_chnl || '');
          if (pc.length < 2) { try { pc = String(cfg('kc_pay_chnl', '') || ''); } catch (eC) {} }
          if (pc.length < 2) pc = 'wxpay';
          /* 1.0.1616：按文档 602010 只发它认的字段 —— tid / uuid / pay_chnl / alert_msg（商品名）。
             以前多发 amt/quanti（文档里没有），少了 alert_msg；更要紧的是拿到回包后
             根本没去调起支付，只弹一句「已下单」，等于点了个寂寞。 */
          var goods = String(rowTextRich(cur0) || '远程控车会员').slice(0, 40);
          var closed = false;
          wx.showLoading({ title: '正在下单…', mask: true });
          var hide = function () { if (!closed) { closed = true; try { wx.hideLoading(); } catch (eH) {} } };
          try {
            api.call('602010', {
              tid: devId, uuid: String(cur0.uuid || ''), pay_chnl: pc, alert_msg: goods
            }, { timeout: 20000 }).then(function (rr) {
              hide();
              var b = (rr && rr.body) || {};
              var ssn = String(b.sys_ssn || '');
              if (ssn) { try { wx.setStorageSync('kc_pay_ssn', ssn); } catch (eS) {} }
              var url = String(b.code_url || '');
              if (rr && rr.ok && (url || b.prepayid)) {
                if (url) {
                  // 扫码支付链接（weixin://wxpay/bizpayurl?pr=xxx）：交给微信，能直接进收款页
                  try { if (window.__openUrl) window.__openUrl(url); } catch (eO) {}
                  wx.showModal({ title: '去微信付款', showCancel: false, confirmText: '知道了',
                    content: '已把微信收款页拉起来了。付完回来点下面的「我已充值，刷新服务期限」。' });
                } else {
                  // 回的是微信 App 支付参数（prepayid/sign），壳里没有微信 SDK，调不起来 —— 如实说清
                  wx.showModal({ title: '这笔要在微信里付', showCancel: false, confirmText: '知道了',
                    content: '平台回的是微信 App 支付参数（预支付单 ' + String(b.prepayid || '').slice(-12) +
                      '），这个版本里没有微信 SDK，拉不起收银台。\n把流水号发给服务商就能核销，或在微信小程序里用同一账号付款。\n流水号：' + ssn });
                }
                return;
              }
              // ③ 服务器说「无效支付代码」= 这个分销商后台没开在线支付渠道，客户端再怎么试都没用，别绕圈子
              var eMsg = String((rr && rr.sysHead && (rr.sysHead.ret_msg || rr.sysHead.ret_code)) || '');
              if (/支付代码|支付渠道|渠道/.test(eMsg)) {
                wx.showModal({ title: '这个渠道还没开在线支付', showCancel: false, confirmText: '知道了',
                  content: '服务器回的是「' + eMsg + '」，说明 ' + String(plate || '本车') +
                    ' 这个渠道（whkc）还没开通在线付款。\n续费请联系经销商或客服，让他们在后台把支付渠道开出来；开好以后这里点「购买」就能直接拉起微信收款。' });
                return;
              }
              // ④ 其它原因（比如渠道码不对）→ 退到 602017 APP充值下单（dev_name/expire_date/pay_chnl/tid/uuid）
              api.call('602017', {
                tid: devId, uuid: String(cur0.uuid || ''), pay_chnl: pc,
                dev_name: String(plate || ''), expire_date: String(row.expire_date || '')
              }, { timeout: 20000 }).then(function (r2) {
                hide();
                var ok2 = !!(r2 && r2.ok);
                var msg2 = (r2 && r2.sysHead && r2.sysHead.ret_msg) || (rr && rr.sysHead && rr.sysHead.ret_msg) || '';
                wx.showModal({ title: ok2 ? '已下单' : '提示', showCancel: false, confirmText: '知道了',
                  content: ok2 ? '订单已提交，按服务商提示付款，到账后点「我已充值，刷新服务期限」。' : ('下单没成功：' + (msg2 || '未知原因')) });
              }).catch(function () {
                hide();
                wx.showModal({ title: '提示', content: '下单失败', showCancel: false, confirmText: '知道了' });
              });
            }).catch(function (e1) {
              hide();
              wx.showModal({ title: '提示', content: '下单失败：' + ((e1 && e1.message) || '网络问题'),
                showCancel: false, confirmText: '知道了' });
            });
          } catch (e2) { hide(); }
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
      /* 1.0.1616：先按 601101 支付结果查询核一下上一单（sys_ssn 是 602010 回的），
         查到已付（pay_flg=T）再刷设备状态拿新的到期时间，一次点到位 */
      var ssn = '';
      try { ssn = String(wx.getStorageSync('kc_pay_ssn') || ''); } catch (eQ) {}
      if (!ssn || !devId) {
        try { api.fetchStatus(true).catch(function () {}).then(done); } catch (e) { wx.hideLoading(); done(); }
        return;
      }
      api.call('601101', { tid: devId, sys_ssn: ssn }, { timeout: 12000 }).then(function (rq) {
        var b = (rq && rq.body) || {};
        var paid = String(b.pay_flg || '').toUpperCase();
        if (paid === 'T' || paid === 'Y' || paid === '1' || paid === 'S') {
          try { wx.removeStorageSync('kc_pay_ssn'); } catch (eR) {}
        }
        try { api.fetchStatus(true).catch(function () {}).then(done); } catch (e) { wx.hideLoading(); done(); }
      }).catch(function () {
        try { api.fetchStatus(true).catch(function () {}).then(done); } catch (e) { wx.hideLoading(); done(); }
      });
    });
    try { api.fetchStatus(true).catch(function () {}).then(function () { if (cur === 'recharge') viewRecharge(); }); } catch (e0) {}
  }

  /** 蓝牙诊断面板：把 ble.diagText() 的收发记录摊开，用户截图就能定位卡点 */
  function showBleDiag() {
    var txt = '';
    try { txt = ble.diagText(); } catch (e) { txt = '取不到日志：' + ((e && e.message) || e); }
    try { txt = '自动连接记录：' + (cfg('kc_blelast', '（还没试过）')) + '\n本车身份：' +
      ((function () { var m = wx.getStorageSync('kc_devmeta') || {}; return (m.btName || '无蓝牙名') + ' / ' + (m.btMac || '无地址'); })()) + '\n\n' + txt; } catch (eDL) {}
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:flex-end';
    ov.innerHTML = '<div style="background:var(--card);width:100%;border-radius:16px 16px 0 0;padding:14px 14px 20px;max-height:78vh;overflow:auto">' +
      '<div style="font-size:16px;font-weight:700;margin-bottom:8px">蓝牙诊断</div>' +
      '<pre style="font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-all;background:var(--soft);padding:10px;border-radius:10px;margin:0;color:var(--txt)">' + esc(txt) + '</pre>' +
      '<div style="display:flex;gap:10px;margin-top:12px">' +
        '<button id="dgCopy" style="flex:1;height:42px;border:none;border-radius:10px;background:var(--soft);color:var(--txt);font-size:14px">复制</button>' +
        '<button id="dgClose" style="flex:1;height:42px;border:none;border-radius:10px;background:#2f6bff;color:#fff;font-size:14px">关闭</button>' +
      '</div></div>';
    document.body.appendChild(ov);
    ov.querySelector('#dgClose').addEventListener('click', function () { ov.remove(); });
    ov.querySelector('#dgCopy').addEventListener('click', function () { wx.setClipboardData({ data: txt }); });
  }

  function viewVset() {
    var bits = {};
    try { bits = stateBits() || {}; } catch (eB) {}
    var engOn = on1((api.liveCar() || {}).eng) || !!(bits && bits.eng === '1');
    var on = vsetState();
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车辆设置', '') +
      '<div style="font-size:12px;color:#5f6e85;margin:10px 2px 0">设置车辆的实用功能，以满足您的个性化需求</div>' +

      '<div class="rows" style="margin-top:12px" id="vsetList">' +
      VSET_ITEMS.map(function (it) {
        var known = (on[it.k] === true || on[it.k] === false);
        return '<label class="swrow"' + (known ? '' : ' data-unk="1" style="opacity:.72"') + '>' +
          '<div><div class="t">' + esc(it.t) + '</div><div class="s">' +
          esc(known ? it.s : '车机状态还没读到，点这里刷新一次（不会自动下发）') + '</div></div>' +
          '<span class="sw"><input type="checkbox" data-k="' + it.k + '"' + (known ? '' : ' disabled') +
          (on[it.k] === true ? ' checked' : '') + '><span></span></span></label>';
      }).join('') + '</div>' +
      '<div style="text-align:center;font-size:12px;color:#5f6e85;margin-top:14px">开关下发到车机，页面显示的是车机回传的真实状态</div>' +
      // 定时启动、车窗配置并成一张卡，不再各占一块、各挂小标题
      '<div class="rows" style="margin-top:20px">' +
        '<div class="swrow" id="toTimer">' +
          '<div><div class="t">定时启动</div><div class="s">' +
            (function () {
              var a = timersGet(); var n = a.filter(function (x) { return x.on; }).length;
              return n ? (n + ' 条已开 · 下次 ' + (timerNextTxt() || '—')) : '到点自动启动、开空调、再熄火';
            })() +
          '</div></div><div class="chev">›</div></div>' +
        '<div class="swrow" id="toWin">' +
          '<div><div class="t">车窗配置</div><div class="s">这台车哪几块窗能升降，按实车校准</div></div>' +
          '<div class="chev">›</div></div>' +
      '</div>' +
      '</div>';

    root.querySelectorAll('[data-unk]').forEach(function (lb) {
      lb.addEventListener('click', function (e) {
        e.preventDefault();
        try { wx.showToast({ title: '正在读车机状态…', icon: 'none' }); } catch (eT1) {}
        try {
          api.fetchStatus(true).then(function () { if (cur === 'vset') viewVset(); }, function () {
            try { wx.showToast({ title: '没读到（车机可能不在线），已保持原样', icon: 'none' }); } catch (eT2) {}
          });
        } catch (eT3) {}
      });
    });
    /* 1.0.1759：进页面先自己读一次车机状态，读到就把开关画成车机的真值 */
    (function () {
      var any = false;
      for (var k0 in on) { if (on[k0] === true || on[k0] === false) { any = true; break; } }
      if (any) return;
      try {
        api.fetchStatus(true).then(function () { if (cur === 'vset') viewVset(); }, function () {});
      } catch (eT4) {}
    })();

    root.querySelectorAll('.sw input').forEach(function (box) {
      box.addEventListener('change', function () {
        var k = box.getAttribute('data-k');
        var want = box.checked;
        // 1.0.1723：去掉“先启动车辆”的硬拦截——原厂车机对这几项不需要着车，
        // 之前那种点一下就弹窗回滚，用户看到的就是“点了也没用”。
        var saved = {};
        try { saved = wx.getStorageSync('kc_vset') || {}; } catch (e) {}
        saved[k] = { on: !!want, at: Date.now() };
        wx.setStorageSync('kc_vset', saved);
        // 和原厂一样：点一下先变位，同时把指令下发到车机。
        // 车机这些位经常不回传，不能拿"没回传"去把用户刚点的开关弹回去。
        wx.showToast({ title: want ? '已下发：打开' : '已下发：关闭', icon: 'none', duration: 1600 });
        var dBefore = curDrole();
        api.setSetting(k, want).then(function (r) {
          vsetDiagPush(k, want, r, '', dBefore);
          try { api.fetchStatus(true); } catch (e0) {}
          /* 1.0.1722：下发后主动把车机位图催回来两次（3 秒 / 9 秒），
             别等三十秒的乐观窗口过期才看出到底有没有写进去。 */
          [3000, 9000].forEach(function (ms) {
            setTimeout(function () {
              try { if (api.getCarState) api.getCarState(); } catch (eQ1) {}
              try { api.fetchStatus(true); } catch (eQ2) {}
            }, ms);
          });
        }).catch(function (e) {
          vsetDiagPush(k, want, null, (e && e.message) || '未知', dBefore);
          box.checked = !want;
          saved[k] = { on: !!(!want), at: Date.now() };
          wx.setStorageSync('kc_vset', saved);
          wx.showToast({ title: (e && e.message) || '下发失败，稍后再试', icon: 'none' });
        });
      });
    });
    var aiRow = document.getElementById('aiSet');
    var aiSt = document.getElementById('aiSt');
    if (aiRow) {
      var paintAi = function () {
        try {
          window.__ble('llmCfg', {}).then(function (r) {
            var on2 = !!(r && r.on);
            var hk = !!(r && r.hasKey);
            if (!aiSt) return;
            aiSt.textContent = on2 && hk ? ('当前：在线对话（' + ((r && r.model) || '默认模型') + '）')
              : '当前：本地语料，不动脑也不联网';
            aiSt.style.color = on2 && hk ? '#2E9E6B' : '#5f6e85';
          }, function () {});
        } catch (e) {}
      };
      paintAi();
      aiRow.addEventListener('click', function () {
        var go2 = function () { askInput('对话接口地址（OpenAI 兼容）', 'https://api.deepseek.com/chat/completions', function (u1) {
          if (!u1) return;
          askInput('密钥（sk- 开头那串）', '', function (k1) {
            if (!k1) return;
            askInput('模型名（不知道就原样提交）', 'deepseek-chat', function (m1) {
              try {
                window.__ble('llmCfg', { url: String(u1).trim(), key: String(k1).trim(), model: String(m1 || 'deepseek-chat').trim(), on: 1 })
                  .then(function () {
                    VC_AI.tried = 0;
                    vcAiLoad();
                    paintAi();
                    try { wx.showToast({ title: '已连上，试试聊天', icon: 'none' }); } catch (e) {}
                  }, function (e) { try { wx.showToast({ title: '存不下来', icon: 'none' }); } catch (x) {} });
              } catch (e) {}
            });
          });
        });
        };
        if (VC_AI.on && VC_AI.hasKey) {
          try {
            wx.showModal({
              title: '已经连着在线对话',
              content: '要重新填地址密钥，还是关掉退回本地？',
              confirmText: '重新设置',
              cancelText: '关掉',
              success: function (r) {
                if (r && r.confirm) { go2(); return; }
                try {
                  window.__ble('llmCfg', { on: 0 }).then(function () {
                    VC_AI.tried = 0; vcAiLoad(); paintAi();
                    try { wx.showToast({ title: '已退回本地', icon: 'none' }); } catch (e) {}
                  }, function () {});
                } catch (e) {}
              }
            });
          } catch (e) { go2(); }
        } else go2();
      });
    }
    var aiRow = document.getElementById('aiSet');
    var aiSt = document.getElementById('aiSt');
    if (aiRow) {
      var paintAi = function () {
        try {
          window.__ble('llmCfg', {}).then(function (r) {
            var on2 = !!(r && r.on);
            var hk = !!(r && r.hasKey);
            if (!aiSt) return;
            aiSt.textContent = on2 && hk ? ('当前：在线对话（' + ((r && r.model) || '默认模型') + '）')
              : '当前：本地语料，不动脑也不联网';
            aiSt.style.color = on2 && hk ? '#2E9E6B' : '#5f6e85';
          }, function () {});
        } catch (e) {}
      };
      paintAi();
      aiRow.addEventListener('click', function () {
        var go2 = function () { askInput('对话接口地址（OpenAI 兼容）', 'https://api.deepseek.com/chat/completions', function (u1) {
          if (!u1) return;
          askInput('密钥（sk- 开头那串）', '', function (k1) {
            if (!k1) return;
            askInput('模型名（不知道就原样提交）', 'deepseek-chat', function (m1) {
              try {
                window.__ble('llmCfg', { url: String(u1).trim(), key: String(k1).trim(), model: String(m1 || 'deepseek-chat').trim(), on: 1 })
                  .then(function () {
                    VC_AI.tried = 0;
                    vcAiLoad();
                    paintAi();
                    try { wx.showToast({ title: '已连上，试试聊天', icon: 'none' }); } catch (e) {}
                  }, function (e) { try { wx.showToast({ title: '存不下来', icon: 'none' }); } catch (x) {} });
              } catch (e) {}
            });
          });
        });
        };
        if (VC_AI.on && VC_AI.hasKey) {
          try {
            wx.showModal({
              title: '已经连着在线对话',
              content: '要重新填地址密钥，还是关掉退回本地？',
              confirmText: '重新设置',
              cancelText: '关掉',
              success: function (r) {
                if (r && r.confirm) { go2(); return; }
                try {
                  window.__ble('llmCfg', { on: 0 }).then(function () {
                    VC_AI.tried = 0; vcAiLoad(); paintAi();
                    try { wx.showToast({ title: '已退回本地', icon: 'none' }); } catch (e) {}
                  }, function () {});
                } catch (e) {}
              }
            });
          } catch (e) { go2(); }
        } else go2();
      });
    }
    var bgSw = document.getElementById('bgSw');
    if (bgSw) {
      try {
        window.__ble('wakeSvcState', {}).then(function (r) { bgSw.checked = !!(r && r.on); }, function () {});
      } catch (e) {}
      bgSw.addEventListener('change', function () {
        var onb = this.checked;
        try {
          window.__ble('wakeSvc', { on: onb ? 1 : 0 }).then(function () {
            cfgSet('kc_wake', onb ? '1' : '0');
            if (onb) {
              try { wx.showModal({ title: '还要放开两处限制', content: '各家手机都会杀后台。去设置里给本应用打开「自启动」，电池选「不限制/允许后台活动」，锁屏就不会断了。', confirmText: '知道了', showCancel: false }); } catch (e) {}
            } else {
              try { wx.showToast({ title: '后台常听已关', icon: 'none' }); } catch (e) {}
            }
          }, function (e) {
            bgSw.checked = !onb;
            try { wx.showToast({ title: (e && e.errMsg) || '系统不让开', icon: 'none' }); } catch (x) {}
          });
        } catch (e) { bgSw.checked = !onb; }
      });
    }
    var wakeSw = document.getElementById('wakeSw');
    if (wakeSw) {
      wakeSw.checked = cfg('kc_wake', '0') === '1';
      wakeSw.addEventListener('change', function () {
        var onw = this.checked;
        cfgSet('kc_wake', onw ? '1' : '0');
        if (onw) {
          vcWakeArm();
          try { wx.showToast({ title: '喊「小云」我就应一声', icon: 'none' }); } catch (e) {}
        } else {
          try { window.__ble('asrClose', { keep: 1 }); } catch (e) {}
          try { wx.showToast({ title: '不再守着唤醒词', icon: 'none' }); } catch (e) {}
        }
      });
    }
    var aiRow = document.getElementById('aiSet');
    var aiSt = document.getElementById('aiSt');
    if (aiRow) {
      var paintAi = function () {
        try {
          window.__ble('llmCfg', {}).then(function (r) {
            var on2 = !!(r && r.on);
            var hk = !!(r && r.hasKey);
            if (!aiSt) return;
            aiSt.textContent = on2 && hk ? ('当前：在线对话（' + ((r && r.model) || '默认模型') + '）')
              : '当前：本地语料，不动脑也不联网';
            aiSt.style.color = on2 && hk ? '#2E9E6B' : '#5f6e85';
          }, function () {});
        } catch (e) {}
      };
      paintAi();
      aiRow.addEventListener('click', function () {
        var go2 = function () { askInput('对话接口地址（OpenAI 兼容）', 'https://api.deepseek.com/chat/completions', function (u1) {
          if (!u1) return;
          askInput('密钥（sk- 开头那串）', '', function (k1) {
            if (!k1) return;
            askInput('模型名（不知道就原样提交）', 'deepseek-chat', function (m1) {
              try {
                window.__ble('llmCfg', { url: String(u1).trim(), key: String(k1).trim(), model: String(m1 || 'deepseek-chat').trim(), on: 1 })
                  .then(function () {
                    VC_AI.tried = 0;
                    vcAiLoad();
                    paintAi();
                    try { wx.showToast({ title: '已连上，试试聊天', icon: 'none' }); } catch (e) {}
                  }, function (e) { try { wx.showToast({ title: '存不下来', icon: 'none' }); } catch (x) {} });
              } catch (e) {}
            });
          });
        });
        };
        if (VC_AI.on && VC_AI.hasKey) {
          try {
            wx.showModal({
              title: '已经连着在线对话',
              content: '要重新填地址密钥，还是关掉退回本地？',
              confirmText: '重新设置',
              cancelText: '关掉',
              success: function (r) {
                if (r && r.confirm) { go2(); return; }
                try {
                  window.__ble('llmCfg', { on: 0 }).then(function () {
                    VC_AI.tried = 0; vcAiLoad(); paintAi();
                    try { wx.showToast({ title: '已退回本地', icon: 'none' }); } catch (e) {}
                  }, function () {});
                } catch (e) {}
              }
            });
          } catch (e) { go2(); }
        } else go2();
      });
    }
    var aiRow = document.getElementById('aiSet');
    var aiSt = document.getElementById('aiSt');
    if (aiRow) {
      var paintAi = function () {
        try {
          window.__ble('llmCfg', {}).then(function (r) {
            var on2 = !!(r && r.on);
            var hk = !!(r && r.hasKey);
            if (!aiSt) return;
            aiSt.textContent = on2 && hk ? ('当前：在线对话（' + ((r && r.model) || '默认模型') + '）')
              : '当前：本地语料，不动脑也不联网';
            aiSt.style.color = on2 && hk ? '#2E9E6B' : '#5f6e85';
          }, function () {});
        } catch (e) {}
      };
      paintAi();
      aiRow.addEventListener('click', function () {
        var go2 = function () { askInput('对话接口地址（OpenAI 兼容）', 'https://api.deepseek.com/chat/completions', function (u1) {
          if (!u1) return;
          askInput('密钥（sk- 开头那串）', '', function (k1) {
            if (!k1) return;
            askInput('模型名（不知道就原样提交）', 'deepseek-chat', function (m1) {
              try {
                window.__ble('llmCfg', { url: String(u1).trim(), key: String(k1).trim(), model: String(m1 || 'deepseek-chat').trim(), on: 1 })
                  .then(function () {
                    VC_AI.tried = 0;
                    vcAiLoad();
                    paintAi();
                    try { wx.showToast({ title: '已连上，试试聊天', icon: 'none' }); } catch (e) {}
                  }, function (e) { try { wx.showToast({ title: '存不下来', icon: 'none' }); } catch (x) {} });
              } catch (e) {}
            });
          });
        });
        };
        if (VC_AI.on && VC_AI.hasKey) {
          try {
            wx.showModal({
              title: '已经连着在线对话',
              content: '要重新填地址密钥，还是关掉退回本地？',
              confirmText: '重新设置',
              cancelText: '关掉',
              success: function (r) {
                if (r && r.confirm) { go2(); return; }
                try {
                  window.__ble('llmCfg', { on: 0 }).then(function () {
                    VC_AI.tried = 0; vcAiLoad(); paintAi();
                    try { wx.showToast({ title: '已退回本地', icon: 'none' }); } catch (e) {}
                  }, function () {});
                } catch (e) {}
              }
            });
          } catch (e) { go2(); }
        } else go2();
      });
    }
    var bgSw = document.getElementById('bgSw');
    if (bgSw) {
      try {
        window.__ble('wakeSvcState', {}).then(function (r) { bgSw.checked = !!(r && r.on); }, function () {});
      } catch (e) {}
      bgSw.addEventListener('change', function () {
        var onb = this.checked;
        try {
          window.__ble('wakeSvc', { on: onb ? 1 : 0 }).then(function () {
            cfgSet('kc_wake', onb ? '1' : '0');
            if (onb) {
              try { wx.showModal({ title: '还要放开两处限制', content: '各家手机都会杀后台。去设置里给本应用打开「自启动」，电池选「不限制/允许后台活动」，锁屏就不会断了。', confirmText: '知道了', showCancel: false }); } catch (e) {}
            } else {
              try { wx.showToast({ title: '后台常听已关', icon: 'none' }); } catch (e) {}
            }
          }, function (e) {
            bgSw.checked = !onb;
            try { wx.showToast({ title: (e && e.errMsg) || '系统不让开', icon: 'none' }); } catch (x) {}
          });
        } catch (e) { bgSw.checked = !onb; }
      });
    }
    var wakeSw = document.getElementById('wakeSw');
    if (wakeSw) {
      wakeSw.checked = cfg('kc_wake', '0') === '1';
      wakeSw.addEventListener('change', function () {
        var onw = this.checked;
        cfgSet('kc_wake', onw ? '1' : '0');
        if (onw) {
          vcWakeArm();
          try { wx.showToast({ title: '喊「小云」我就应一声', icon: 'none' }); } catch (e) {}
        } else {
          try { window.__ble('asrClose', { keep: 1 }); } catch (e) {}
          try { wx.showToast({ title: '不再守着唤醒词', icon: 'none' }); } catch (e) {}
        }
      });
    }
    var fabSw = document.getElementById('fabSw');
    if (fabSw) {
      fabSw.checked = cfg('kc_fab', '1') === '1';
      fabSw.addEventListener('change', function () {
        var on = this.checked;
        cfgSet('kc_fab', on ? '1' : '0');
        try { fabShow(on); } catch (e) {}
        try { wx.showToast({ title: on ? '悬浮球已打开' : '悬浮球已收起', icon: 'none' }); } catch (e) {}
      });
    }
    var ts = document.getElementById('toSpeed');
    if (ts) ts.addEventListener('click', function () { go('speed'); });
    var tt = document.getElementById('toTimer');
    if (tt) tt.addEventListener('click', function () { go('timer'); });
    document.getElementById('toWin').addEventListener('click', function () { go('wincfg'); });

    var ligRow = document.getElementById('toLig');
    if (ligRow) ligRow.addEventListener('click', function () { go('liglearn'); });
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
      '<div style="font-size:12px;color:#5f6e85;margin:12px 2px 0">外接模块（视频监控、胎压、液晶钥匙等），扫码激活后在这里显示</div>' +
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
      '<div style="font-size:12px;color:#5f6e85;margin:12px 2px 0">车机固件参数，连上车机后下发才会生效</div>' +
      '<div class="rows" style="margin-top:12px">' + swHtml + '</div>' +
      '<div class="rows" style="margin-top:12px">' + pkHtml + '</div>' +
      '<div class="rows" style="margin-top:12px">' + acHtml + '</div>' +
      '<div style="text-align:center;font-size:12px;color:#5f6e85;margin-top:14px">参数值显示的是车机回传，未回传就说明这次没读到</div></div>';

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
  /** 备注位只有 52 个字符：超了优先保头像键 A，再挤 MODEL/YEAR/WASH */
  function uiRemarkCap(tag) {
    var m = String(tag || '').match(/^#KC\{([^}]*)\}$/);
    if (!m) return tag;
    var parts = m[1] ? m[1].split(',') : [];
    function build() { return '#KC{' + parts.join(',') + '}'; }
    function del(k) { parts = parts.filter(function (x) { return x.indexOf(k + ':') !== 0; }); }
    if (build().length <= 52) return build();
    ['WASH', 'MODEL', 'YEAR'].forEach(function (k) { if (build().length > 52) del(k); });
    return build();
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
    var tag = uiRemarkCap('#KC{' + Object.keys(obj).map(function (k) { return k + ':' + obj[k]; }).join(',') + '}');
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

  /** 车辆管理：列表式 —— 一台车一行（车号 / ID / 服务期限），点行弹出 车主 / 扩展管理 / 删除 */
  function viewCarmanage() {
    var st = api.getSession() || {};
    var d = (api.getStatus().data) || {};
    var list = api.getDevices() || [];
    if (!list.length) list = [{ tid: api.curTid() || '', dev_name: plateOf(d), dtype: d.dtype, expire_date: '' }];
    var curT = String(api.curTid() || '');
    var rows = list.map(function (row) {
      row = row || {};
      var tid = String(row.tid || row.term_id || '');
      var plate = String(row.dev_name || '').trim();
      // 原厂会把平台车辆名重置成 8 位设备号，这种不当作车牌，改用备注里的真车牌
      if (!plate || !plateGood(plate) || /^\d{8}$/.test(plate)) plate = (tid === curT ? plateOf(d) : '') || '未命名车辆';
      var exp = fmtDay(row.expire_date || '');
      if (exp) exp = exp.replace(/-/g, '.');
      var owner = (row.user_id && st.uid && String(row.user_id) !== String(st.uid)) ? '授权' : '车主';
      var online = String(row.dev_status === undefined ? '0' : row.dev_status) === '0' || /在线|正常/.test(String(d.carStatus || ''));
      return '<div class="vm-row" data-tid="' + esc(tid) + '" data-dtype="' + esc(row.dtype || d.dtype || '') +
          '" data-owner="' + esc(owner) + '" data-plate="' + esc(plate) + '">' +
        '<div class="vm-row-l">' +
          '<div class="vm-row-n">' + esc(plate) + '</div>' +
          '<div class="vm-row-m">ID:' + esc(tid) + (exp ? '　服务期限 ' + esc(exp) : '') + '</div>' +
        '</div>' +
        (online ? '<i class="vm-dot on"></i>' : '<i class="vm-dot"></i>') +
        '<span class="chev">›</span>' +
      '</div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('车辆管理') +
      '<div class="rows vm-list" style="margin-top:12px">' + rows + '</div>' +
      '<div class="vm-tip">点这一行车可以看车主、扩展管理，或者解绑这台车（解绑后要平台后台或卖家重新绑定才能再用）。</div></div>';

    root.querySelectorAll('.vm-row').forEach(function (r) {
      r.addEventListener('click', function () {
        var tid = r.getAttribute('data-tid') || '';
        var dtype = r.getAttribute('data-dtype') || '';
        var owner = r.getAttribute('data-owner') || '车主';
        wx.showActionSheet({
          itemList: [owner + '信息', '扩展管理', '删除这台车'],
          success: function (res) {
            var i = (res && res.tapIndex) || 0;
            if (i === 0) {
              wx.showModal({
                title: '车主',
                content: '账号 ' + (st.name || '—') + '，设备 ID ' + tid,
                showCancel: false
              });
              return;
            }
            if (i === 1) { go('ext'); return; }
            wx.showModal({
              title: '解绑这台车？',
              content: '设备 ID ' + tid + ' 将从当前账号解绑，遥控、定位、报警全部失效，要用平台后台重新绑定才能恢复。',
              confirmText: '继续', cancelText: '取消',
              success(res2) {
                if (!res2.confirm) return;
                wx.showLoading({ title: '正在解绑…', mask: true });
                api.call('100104', {
                  operator: '1', tid: tid, dtype: dtype,
                  uid: String(st.uid || ''), lname: String(st.name || '')
                }, { timeout: 45000 }).then(function (rr) {
                  wx.hideLoading();
                  if (rr && rr.ok) {
                    try { wx.removeStorageSync('kc_status'); wx.removeStorageSync('kc_dev'); wx.removeStorageSync('kc_plate'); } catch (e) {}
                    try { api.logout(); } catch (e2) {}
                    wx.showToast({ title: '已解绑', icon: 'success' });
                    setTimeout(function () { go('login'); }, 1200);
                  } else {
                    wx.showToast({
                      title: '解绑没成功：' + ((rr && rr.sysHead && (rr.sysHead.ret_msg || rr.sysHead.ret_code)) || '车机没在线'),
                      icon: 'none', duration: 2600
                    });
                  }
                }).catch(function (e3) {
                  wx.hideLoading();
                  wx.showToast({ title: '解绑失败：' + ((e3 && e3.message) || '网络异常'), icon: 'none', duration: 2600 });
                });
              }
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
        '<div class="frow"><span class="k">平台上的名称</span><span class="v" id="ciPlatName" style="flex:1;text-align:right;font-size:13px;color:#5f6e85">读取中…</span></div>' +
        '<div class="frow"><span class="k">报警手机</span><input id="ciPhone" type="tel" placeholder="请输入手机号" value="' + esc(ph0) + '"></div>' +
        '<div class="frow"><span class="k">车架号 VIN</span><input id="ciVin" placeholder="服务器没有时可手填" value="' + esc(vin0) + '"></div>' +
        '<div class="frow"><span class="k">发动机号</span><input id="ciEng" placeholder="服务器没有时可手填" value="' + esc(eng0) + '"></div>' +
      '</div>' +
      '<button class="big-btn" id="ciSave" onclick="UI.carSave()" style="margin-top:20px">保存</button>' +
      '<div id="ciTip" style="text-align:center;font-size:12px;color:#5f6e85;margin-top:14px">车牌、车架号、发动机号保存后写平台，换手机登录同一账号会自动读回来</div></div>';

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
        // 车型一起落库（原厂 103012 的 vel_model / vel_brand / vel_series 字段）
        var mdlNow = ls('kc_car_full') || (ls('kc_car_model') ? ((ls('kc_car_year') ? ls('kc_car_year') + '款 ' : '') + ls('kc_car_model')) : '');
        if (mdlNow) {
          var mmNow = splitModelName(mdlNow);
          info.vel_model = mmNow.model;
          if (mmNow.brand) info.vel_brand = mmNow.brand;
          if (mmNow.series) info.vel_series = mmNow.series;
        }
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

  /** 全量设置快照：除登录密码、安全锁、支付回执这类私密/临时键，其余 kc_* 全带上 */
  function dataPack() {
    var out = {};
    var skip = /(login_pwd|login_user|last_account|pattern|lock_pin|pay|kicked|blelast|ble_mac|air_cache)/;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('kc_') !== 0) continue;
        if (skip.test(k)) continue;
        var v = localStorage.getItem(k) || '';
        if (v.length > 4000) continue;   // 超大记录（几万字的账本）不进码，免得码太长粘不动
        out[k] = v;
      }
    } catch (e) {}
    return out;
  }

  function carPack() {
    var o = {
      v: 2,
      p: String(wx.getStorageSync('kc_plate') || ''),
      m: ls('kc_car_model'),
      y: ls('kc_car_year'),
      vn: ls('kc_vin'),
      e: ls('kc_eng'),
      d: dataPack()
    };
    try { return 'KC2' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))); } catch (e) { return ''; }
  }
  function carUnpack(txt) {
    var t = String(txt || '').trim().replace(/\s+/g, '');
    try {
      if (t.indexOf('KC2') === 0) {
        var o2 = JSON.parse(decodeURIComponent(escape(atob(t.slice(3)))));
        if (!o2 || typeof o2 !== 'object') return null;
        // 兼容两种写法：车架号键名 vn（新）/ v（老）
        if (o2.vn === undefined && o2.v !== undefined) o2.vn = o2.v;
        return o2;
      }
      if (t.indexOf('KC1') !== 0) return null;
      var s0 = decodeURIComponent(escape(atob(t.slice(3))));
      var o = JSON.parse(s0);
      if (o && o.v && o.vn === undefined) o.vn = o.v;
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function openCarBackup() {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet">' +
      '<div class="sk-t">资料备份 / 恢复</div>' +
      '<div style="font-size:12px;color:#5f6e85;margin:2px 2px 0">换手机或重装后，把这段码粘进来：车牌车型车架号、PKE 参数、门窗校准、皮肤、定时、提醒设置都会回来</div>' +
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
      if (o.vn) lsSet('kc_vin', o.vn);
      if (o.e) lsSet('kc_eng', o.e);
      var n = 0;
      if (o.d && typeof o.d === 'object') {
        Object.keys(o.d).forEach(function (k) {
          if (k.indexOf('kc_') !== 0) return;
          try { localStorage.setItem(k, String(o.d[k])); n++; } catch (e2) {}
        });
      }
      try { avatarSyncAll(); } catch (eAv) {}
      if (n) { try { wx.showToast({ title: '已恢复 ' + n + ' 项设置', icon: 'none' }); } catch (e3) {} }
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
        '<div class="row" id="toSafe"><span class="k">安全设置</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toInfo"><span class="k">车辆信息</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toManage"><span class="k">车辆管理</span><span class="chev2">›</span></div>' +
        '<div class="row last" id="toSwitch"><span class="k">切换账号</span><span class="chev2">›</span></div>' +
      '</div>' +
      '<div style="font-size:12px;color:#5f6e85;margin:18px 2px 0">设置</div>' +
      '<div class="rows" style="margin-top:10px">' +
        '<div class="row" id="toSkin"><span class="k">皮肤主题</span>' +
          '<span class="v" id="accSkinName" style="margin-left:auto;margin-right:8px"></span>' +
          '<span class="chev2" style="margin-left:0">›</span></div>' +
        '<div class="row" id="toNotify"><span class="k">状态通知</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toWidget"><span class="k">桌面卡片设置</span><span class="chev2">›</span></div>' +
        '<div class="row" id="toHelp"><span class="k">使用说明</span><span class="chev2">›</span></div>' +
        '<div class="row last" id="toUpd"><span class="k">检查更新</span>' +
          '<span class="v" id="accUpdVer" style="margin-left:auto;margin-right:8px"></span>' +
          '<span class="chev2" style="margin-left:0">›</span></div>' +
      '</div>' +
      '<button class="logout-btn" id="accOut">退出登录</button>' +
      '</div>';

    document.getElementById('avaBig').addEventListener('click', function () { openAvatar(); });
    document.getElementById('toUser').addEventListener('click', function () { go('userinfo'); });
    document.getElementById('toPwd').addEventListener('click', function () { go('resetpwd'); });
    document.getElementById('toSafe').addEventListener('click', function () { safeOpen(); });
    document.getElementById('toInfo').addEventListener('click', function () { go('carinfo'); });
    document.getElementById('toManage').addEventListener('click', function () { go('carmanage'); });
    document.getElementById('toSwitch').addEventListener('click', function () { go('accounts'); });
    // 1.0.1631：换肤入口从首页顶栏搬到这里（首页顶栏不再放换肤按钮）
    var _skN = document.getElementById('accSkinName');
    if (_skN) _skN.textContent = skinNameOf(skinNow());
    document.getElementById('toSkin').addEventListener('click', function () {
      openSkin();
      setTimeout(function () {
        var el = document.getElementById('accSkinName');
        if (el) el.textContent = skinNameOf(skinNow());
      }, 320);
    });
    document.getElementById('toNotify').addEventListener('click', function () { go('notify'); });
    document.getElementById('toWidget').addEventListener('click', function () { go('widgetcfg'); });
    document.getElementById('toHelp').addEventListener('click', function () { go('help'); });
    // 1.0.1621：检查更新从蓝牙设置页搬到这里，只有点了才联网查，查到问你要不要装
    try {
      if (window.AndroidUi && AndroidUi.appVer) {
        var av = AndroidUi.appVer();
        if (av) document.getElementById('accUpdVer').textContent = 'v' + av;
      }
    } catch (eAv) {}
    document.getElementById('toUpd').addEventListener('click', function () {
      try {
        if (window.AndroidUi && AndroidUi.checkUpdate) { AndroidUi.checkUpdate(); return; }
      } catch (eU) {}
      wx.showToast({ title: '这个入口要在手机上用', icon: 'none' });
    });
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
  function viewUserinfo(autoPlate) {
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

    // 进页先跟服务器要一次车型/车牌真值，让“车型”行显示平台档案里的 vel_model，而不是留一个“—”
    try { pullCarName(true).then(function () { if (cur === 'userinfo') viewUserinfo(); }); } catch (ePM) {}
    document.getElementById('toModel').addEventListener('click', function () {
      openModelPick(function () { viewUserinfo(); });
    });
    document.getElementById('toPlate').addEventListener('click', function () {
      editPlate(plateOf(d) === '点这里填车牌' ? '' : plateOf(d), function () { viewUserinfo(); });
    });
    // 语音「修改车牌」直接落到改车牌：进页后自动把输入框弹出来
    if (autoPlate) setTimeout(function () {
      try {
        editPlate(plateOf(d) === '点这里填车牌' ? '' : plateOf(d), function () { viewUserinfo(); });
      } catch (e) {}
    }, 260);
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
        '<div style="font-size:12px;color:#5f6e85;margin-top:4px">' + esc(modelOf(d)) + ' · ' + esc(plateOf(d)) + '</div></div>' +
        '<div style="margin-left:auto;font-size:12px;color:#0d5cd1">账号 ›</div>' +
      '</div>' +

      '<div class="menu-grid" id="mGrid" style="margin-top:14px"></div>' +
      '<div id="mTip" style="display:none;font-size:12px;color:#5f6e85;margin:14px 2px 0">按住任意卡片直接拖动即可换位，松手自动保存</div></div>';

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
  /** 副账号（别人授权给我的）判定：auth_end 有值 */
  function isSub() {
    try { return devSubEnd(myDevInfo()); } catch (e) { return false; }
  }
  /** 副账号点主账号专属功能：提示没有权限，返回 true 表示已拦下 */
  function denySub(tip) {
    if (!isSub()) return false;
    wx.showToast({ title: tip || '没有权限：该功能仅车主账号可用', icon: 'none', duration: 2200 });
    return true;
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
        '<div><div style="font-size:26px;font-weight:700;color:#12203a">' + (used === null ? '—' : used) + '<span style="font-size:13px;font-weight:400;color:#5f6e85"> 天</span></div>' +
          '<div style="font-size:12px;color:#5f6e85;margin-top:4px">已使用时长</div></div>' +
        '<div style="width:1px;height:38px;background:var(--line)"></div>' +
        '<div><div style="font-size:26px;font-weight:700;color:#2f7cf6">' + (left === null ? '—' : left) + '<span style="font-size:13px;font-weight:400;color:#5f6e85"> 天</span></div>' +
          '<div style="font-size:12px;color:#5f6e85;margin-top:4px">剩余时长</div></div>' +
      '</div>' +
      '<div style="margin:14px 20px 0;font-size:12px;line-height:1.7;color:#60708a">这台车是车主授权给你的，到期后权限自动收回；需要延长找车主再加。</div>' +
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
      /* 1.0.1771：只留数字，空格/横杠/括号/+86/全角数字一律去掉，避免后台认不出账号 */
      var n0 = String(num || '')
        .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); })
        .replace(/[^0-9]/g, '');
      if (n0.length === 13 && n0.slice(0, 2) === '86') n0 = n0.slice(2);
      if (n0.length === 14 && n0.slice(0, 3) === '086') n0 = n0.slice(3);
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
    CUR_AUTH_MODE = 'temp';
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
    CUR_AUTH_MODE = 'fam';
    loadAuths('fam');
  }

  /** 当前钥匙页是「临时」还是「亲情」，弹窗关闭后按它补刷，别刷错页 */
  var CUR_AUTH_MODE = 'temp';

  /** 1.0.1754：后台写授权有延迟，只刷一次常看着像"没加上"（要退出重进才出现），隔一会儿再补两次 */
  function loadAuthsSoon(mode) {
    loadAuths(mode);
    setTimeout(function () { loadAuths(mode); }, 900);
    setTimeout(function () { loadAuths(mode); }, 2400);
    setTimeout(function () { loadAuths(mode); }, 7000);
  }

  /** 1.0.1758：后台写完授权要过一会儿列表才查得到。刚加的这条先挂在本地，
      后台真出现同一账号就撤掉，最多挂 90 秒 —— 这样不用退出重进也能看到 */
  function authMergeTmp(rows) {
    var out = (rows || []).slice();
    try {
      (AUTHS || []).forEach(function (x) {
        if (!x || !x.__tmp) return;
        if (Date.now() - (x.__tmpAt || 0) > 90000) return;
        var u = String(x.auth_usr || x.account || '');
        var hit = out.some(function (y) { return String(y.auth_usr || y.account || y.usr || '') === u; });
        if (!hit) out.push(x);
      });
    } catch (eM) {}
    return out;
  }

  /** 添加成功后先在本机挂一条，列表立刻有反馈 */
  function authLocalPush(usr, opt, mode) {
    try {
      var now = Math.floor(Date.now() / 1000);
      var end = (opt && opt.seconds) ? (now + Number(opt.seconds)) : ((opt && opt.end) || (now + 259200));
      if (!AUTHS) AUTHS = [];
      AUTHS.push({
        auth_usr: usr, account: usr,
        auth_lname: (opt && opt.name) || usr, lname: (opt && opt.name) || usr,
        auth_begin: now, auth_end: end, __tmp: 1, __tmpAt: Date.now()
      });
      renderAuths({ ok: true }, mode || CUR_AUTH_MODE);
    } catch (eP) {}
  }

  function loadAuths(mode) {
    mode = mode || CUR_AUTH_MODE;
    api.getAuthList().then(function (r) {
      AUTHS = authMergeTmp((r && r.rows) || []);
      renderAuths(r, mode);
    }).catch(function (e) {
      AUTHS = authMergeTmp([]);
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
        if (denySub('没有权限：转发钥匙只有车主能操作')) return;
        var row = AUTHS[Number(b.getAttribute('data-s'))];
        /* 1.0.1756：新增时权限位偶发超时（request:fail timeout），点转发时静默补一次，失败也不打扰 */
        try { if (api.setAuthRole) api.setAuthRole('15').catch(function () {}); } catch (eR0) {}
        sharePanel(authAccount(row) || authName(row), tsDay(row.auth_begin || row.begin), tsDay(row.auth_end || row.end));
      });
    });
    box.querySelectorAll('.del, .fam-x').forEach(function (b) {
      b.addEventListener('click', function () {
        if (denySub(fam ? '没有权限：家人名单只有车主能改' : '没有权限：收回钥匙只有车主能操作')) return;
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
    if (denySub('没有权限：亲情钥匙只有车主能加')) return;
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
      /* 1.0.1758：同样的保险，最多 12 秒自己关 */
      var loadOff2 = false;
      var offLoad2 = function () { if (loadOff2) return; loadOff2 = true; try { wx.hideLoading(); } catch (eL2) {} };
      setTimeout(offLoad2, 12000);
      api.addAuth(opt).then(function (x) {
        offLoad2();
        if (x && x.ok === false) throw new Error(errText(x));
        wx.showToast({ title: '已添加' + who, icon: 'success' });
        authLocalPush(usr, opt, 'fam');
        loadAuthsSoon('fam');
        sharePanel(usr, tsDay(Math.floor(Date.now() / 1000)), tsDay(opt.end || (Math.floor(Date.now() / 1000) + opt.seconds)));
        setTimeout(function () {
          try {
            if (window.__authRoleErr) wx.showToast({ title: '权限位还没下发，点这一行的「转发」可补', icon: 'none', duration: 2600 });
          } catch (eR2) {}
        }, 6000);
      }).catch(function (e2) {
        offLoad2();
        wx.showModal({ title: '没成功', content: (e2 && e2.message) || '账号不对或网络不通', showCancel: false });
      });
    });
  }

  function askShare() {
    /* 1.0.1757：临时授权属于车主权限，被授权账号（副号）不允许再往下发钥匙 */
    if (denySub('没有权限：临时授权只有车主能设置')) return;
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">临时授权一把钥匙</div>' +
      '<div class="kc-modal-c">填对方登录用的手机号，选个用车时长，到点自动收回</div>' +
      /* 1.0.1773：按用户要求去掉「通讯录」按钮，改成一律手动输入手机号 */
      '<div class="usr-wrap" style="margin-top:14px"><input id="shUsr" inputmode="numeric" placeholder="对方手机号 / 账号" ' +
      'style="width:100%;height:46px;border:1px solid #dbe4f2;border-radius:12px;padding:0 12px;font-size:16px;outline:none;box-sizing:border-box">' +
      '</div>' +
      '<div class="usr-name" style="display:none"></div>' +
      '<div style="margin-top:10px"><input id="shNote" placeholder="备注：谁在用，比如 张三 · 同事" ' +
      'style="width:100%;height:44px;border:1px solid #dbe4f2;border-radius:12px;padding:0 12px;font-size:15px;outline:none;box-sizing:border-box"></div>' +
      '<div class="radius-row w4"><button data-d="259200">3 天</button><button data-d="604800">7 天</button></div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" data-x="0">取消</button></div></div>';
    document.body.appendChild(mask);
    var inp = mask.querySelector('#shUsr');
    lastUsrInput = inp;
    lastNoteInput = mask.querySelector('#shNote');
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
      /* 1.0.1772：提交前先查这个号在后台开没开通账号，没开通就别让人白忙一趟 */
      var doAuth = function () {
        mask.remove();
        wx.showLoading({ title: '提交中…', mask: true });
        /* 1.0.1758：loading 最多 12 秒自己关，绝不再出现"一直提交中"卡住整个界面 */
        var loadOff = false;
        var offLoad = function () { if (loadOff) return; loadOff = true; try { wx.hideLoading(); } catch (eL) {} };
        setTimeout(offLoad, 12000);
        api.addAuth(opt).then(function (x) {
          offLoad();
          if (x && x.ok === false) throw new Error(errText(x));
          wx.showToast({ title: '已授权', icon: 'success' });
          /* 后台列表慢，先把这条挂上去，列表立刻能看到 */
          authLocalPush(usr, opt, 'temp');
          loadAuthsSoon('temp');
          var btxt = tsDay(opt.seconds ? (Math.floor(Date.now() / 1000) + opt.seconds) : opt.end);
          var atxt = tsDay(Math.floor(Date.now() / 1000));
          sharePanel(usr, atxt, btxt);
          /* 权限位在后台补，6 秒后看一眼，没到才轻提示一句（不打断、不弹窗） */
          setTimeout(function () {
            try {
              if (window.__authRoleErr) {
                wx.showToast({ title: '权限位还没下发，点这把钥匙的「转发」可补', icon: 'none', duration: 2600 });
              }
            } catch (eR1) {}
          }, 6000);
        }).catch(function (e2) {
          offLoad();
          wx.showModal({ title: '没成功', content: (e2 && e2.message) || '账号不对或网络不通', showCancel: false });
        });
      };
      var u2 = (api.normPhone ? api.normPhone(usr) : usr) || usr;
      if (api.probeUser) {
        wx.showLoading({ title: '查号码…', mask: true });
        api.probeUser(u2).then(function (pu) {
          try { wx.hideLoading(); } catch (eH) {}
          if (pu && pu.exists === false) {
            wx.showModal({ title: '这个号还没开通',
              content: '后台查不到 ' + u2 + ' 这个账号，对方现在登不进去、领不到钥匙。\n\n先让对方在登录页点「微信一键登录」进一次，或找原厂给他开个号（初始密码 888888），再来授权。',
              confirmText: '仍要授权', cancelText: '先不开',
              success: function (mr) { if (mr.confirm) doAuth(); } });
            return;
          }
          doAuth();
        }).catch(function () { try { wx.hideLoading(); } catch (eH2) {} doAuth(); });
        return;
      }
      doAuth();
    });
  }

  /** 授权生成后的“发给对方”：可以复制，也可以直接调系统分享发到微信 */
  function sharePanel(usr, bTxt, eTxt, pwd) {
    var car = '';
    try { car = String(plateOf((api.getStatus().data) || {}) || ''); } catch (e) {}
    if (!car || car === '点这里填车牌') car = '我的车';
    /* 1.0.1754：后台新账号默认密码是 888888。对方照着这段输账号+密码就能登进来，
       所以默认把密码一起写清楚；调用方显式传了 pwd 就用传的。 */
    var pwd0 = String(pwd || '').trim() || '888888';
    var pwdLine = pwd ? pwd0 : (pwd0 + '（默认密码，改过就用你自己设的）');
    var txt = '【用车授权】\n车辆：' + car + '\n授权给：' + (usr || '') +
      '\n登录账号：' + (usr || '') +
      '\n登录密码：' + pwdLine +
      '\n有效期：' + (bTxt || '') + ' 至 ' + (eTxt || '') +
      '\n打开「智谷车联」App 或微信小程序，账号填 ' + (usr || '上面这个手机号') + '、密码填 ' + pwd0 +
      '，登录后就能看到这台车，远程开关锁、开尾箱、启动。' +
      '\n（第一次登录后建议自己改个密码）';
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">发给对方</div>' +
      '<div class="kc-modal-c" style="text-align:left">卡片只带车牌和「领车手机号」，不带账号密码：对方点开输自己的手机号就能领；卡片被转发给别人，别人不知道这个号就领不到。要看账号密码就看下面这段文字，点「发账号密码到微信」单独发一条给对方本人，别发群里</div>' +
      '<div id="shTxt" style="margin-top:12px;background:var(--card2);border-radius:12px;padding:12px;font-size:13px;line-height:1.7;color:var(--sub);white-space:pre-wrap;word-break:break-all">' + esc(txt) + '</div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" id="shCopy">复制</button>' +
      /* 1.0.1751：带上一次性小程序卡片，对方点开就落到小程序登录页，自动认这份邀请 */
      '<button class="kc-btn-main" id="shMini">发到微信</button></div>' +
      '<div class="kc-modal-b" style="margin-top:10px"><button class="kc-btn-plain" id="shSend">发账号密码到微信（文字）</button></div>' +
      '<div class="kc-modal-b" style="margin-top:10px"><button class="kc-btn-plain" data-x="0">关闭</button></div>' +
      '<div id="shSt" style="margin-top:10px;font-size:12px;line-height:1.5;color:#5f6e85;text-align:center;min-height:16px"></div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { mask.remove(); try { loadAuths(CUR_AUTH_MODE); } catch (eC0) {} return; }
      if (b.id === 'shCopy') {
        wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制', icon: 'success' }); } });
        return;
      }
      if (b.id === 'shMini') {
        if (!window.__wxMiniCard) { wx.showToast({ title: '这个版本还不支持，更新到最新版', icon: 'none' }); return; }
        var car2 = '';
        try { car2 = String(plateOf((api.getStatus().data) || {}) || ''); } catch (eM0) {}
        if (!car2 || car2 === '点这里填车牌') car2 = '我的车';
        var tid2 = '';
        try { tid2 = (api.curTid && api.curTid()) || (api.getSession() || {}).tid || ''; } catch (eM1) {}
        var dd = 0;
        try {
          var t1 = Date.parse(String(bTxt || '').replace(/-/g, '/')), t2 = Date.parse(String(eTxt || '').replace(/-/g, '/'));
          if (t1 && t2 && t2 > t1) dd = Math.round((t2 - t1) / 86400000);
        } catch (eM2) {}
        if (!dd || dd < 1) dd = 30;
        var pwdMini = '888888';
        /* 1.0.1760（小程序卡片防转发·第二档）：卡片不再带账号密码。
           以前标题直接写「账号11000 密码888888」，转发给谁，谁就能登进来；
           现在卡片只带「被授权手机号」ph，小程序必须用这个号码领取，
           转发出去的人不知道号码就领不到（卡片上也看不到完整号码）。 */
        var phRaw = String(usr || '').replace(/\s/g, '');
        var phMask = /^1\d{10}$/.test(phRaw) ? phRaw.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2') : '';
        var mPath = '/pages/login/login?share=1&days=' + dd +
          '&plate=' + encodeURIComponent(car2) + '&tid=' + encodeURIComponent(String(tid2 || '')) +
          '&ph=' + encodeURIComponent(phRaw);
        /* 标题里只留车牌 + 天数 + 打码手机号，账号密码一个字都不放 */
        var mTitle = car2 + ' · ' + dd + '天用车授权' + (phMask ? ('（限' + phMask + '领取）') : '（限指定手机号领取）');
        /* 1.0.1752：结果直接写在弹窗里，别再靠 toast——toast 会被这个弹窗压住，用户什么也看不到 */
        function say(t, col) {
          var el = document.getElementById('shSt');
          if (el) { el.textContent = t; el.style.color = col || '#5f6e85'; }
        }
        say('正在发给微信…');
        var bm = document.getElementById('shMini');
        if (bm) { bm.disabled = true; bm.style.opacity = '0.6'; }
        /* 1.0.1753：必须带上兜底网页地址，空着微信会拒收卡片 */
        window.__wxMiniCard(mTitle, '点开小程序，用车主登记给你的手机号领取（' + (phMask || '指定手机号') + '）', mPath, 'https://4mmfseq0emf2c.doubao.link/app/app_17kwq3505zu')
          .then(function () {
            if (bm) { bm.disabled = false; bm.style.opacity = '1'; }
            say('已发出：到微信里选好友，对方点开输自己的手机号就能领。卡片上没有账号密码，转发给别人也用不了', '#16a34a');
          })
          .catch(function (e2) {
            if (bm) { bm.disabled = false; bm.style.opacity = '1'; }
            /* 桥的失败回调带的是 errMsg（不是 message），以前读 message 所以永远显示默认文案 */
            var why = (e2 && (e2.errMsg || e2.message)) || '';
            say('没发出去：' + (why || '微信没接住'), '#dc2626');
          });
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

  var MAP_LIVE_T = 0;   // 1.0.1748：车辆位置页的实时同步定时器
  var TK_PICK = {};     // 1.0.1749：轨迹页勾选的行程段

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
      topbar('车辆位置', '<span style="font-size:12px;color:#5f6e85">' + (p ? '已定位' : '未定位') + '</span>') +
      '<div class="mapbox full" id="mapbox"></div>' + ctl +
      '<div class="mapbottom"><div class="poscard">' +
        '<div class="pc-h"><b>' + esc(plateOf(d) || '我的车') + '</b>' +
          '<i class="locst' + (carMoving() ? ' mv' : '') + '">' + (carMoving() ? '行驶中' : '静止') + '</i>' +
          '<span class="pc-tid">' + esc(tid) + '</span></div>' +
        '<div class="pc-r"><span>更新时间</span><em>' + esc(dash(d.lastReport)) + '</em></div>' +
        '<div class="pc-r"><span>定位时间</span><em>' + esc(dash(gpsT)) + '</em></div>' +
        /* 1.0.1748：用户要求把车速也写上——车辆位置页原来只有电压和温度 */
        '<div class="pc-r2"><div><span>电压</span><em>' + (vv === null ? '—' : vv.toFixed(1) + 'V') + '</em></div>' +
          '<div><span>温度</span><em>' + (tt === null ? '—' : tt + '°') + '</em></div>' +
          '<div><span>车速</span><em id="pcSpd">' + spdTxt() + '</em></div></div>' +
        '<div class="pc-addr" id="pcAddr">地址 ' + esc(addr) + '</div>' +
        '<div class="pc-park" id="pcParkRow" style="display:none"><span>上次停车</span><em style="color:#5f6e85">读取中…</em></div>' +
      '</div>' +
      '<div class="map5">' +
        '<button id="mTrace"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#16a34a" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.6"/><path d="M12 2.2v2.6M12 19.2v2.6M2.2 12h2.6M19.2 12h2.6"/></svg>' + '</span>实时追踪</button>' +
        '<button id="mFence"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0d5cd1" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="9" stroke-dasharray="3.2 2.6"/><circle cx="12" cy="12" r="1.4" fill="#0d5cd1" stroke="none"/></svg>' + '</span>电子围栏</button>' +
        '<button id="mNavi"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2563eb" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.2l7.4 18-7.4-4.2-7.4 4.2z"/></svg>' + '</span>导航到车</button>' +
        '<button id="mFind"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#7c3aed" stroke-width="1.8" stroke-linecap="round"><path d="M12 3.2a.9.9 0 0 1 .9.9v3.4"/><path d="M12 16.5v3.4a.9.9 0 0 1-1.8 0v-3.4"/><path d="M19.9 12a.9.9 0 0 1-.9.9h-3.4"/><path d="M8.4 12h-3.4a.9.9 0 0 1 0-1.8h3.4"/><path d="M17.6 6.4l-2.4 2.4"/><path d="M8.8 15.2l-2.4 2.4"/><path d="M17.6 17.6l-2.4-2.4"/><path d="M8.8 8.8L6.4 6.4"/></svg>' + '</span>找车</button>' +
        '<button id="mSet"><span class="i5c">' + '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"><path d="M5 14.6l1.7-4.6c.2-.6.8-1 1.4-1h7.8c.6 0 1.2.4 1.4 1L19 14.6"/><rect x="4.2" y="13.6" width="15.6" height="4.4" rx="2"/><circle cx="8.2" cy="18.6" r="1.3"/><circle cx="15.8" cy="18.6" r="1.3"/></svg>' + '</span>车辆设置</button>' +
      '</div></div></div>';

    parkFillMap();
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

    /* 1.0.1748：以前点“实时追踪”只是手动刷一下，车在走图标也不会动。
       现在做成开关：开着就每 6 秒跟一次车机上报的位置，图标和卡片跟着走；
       车机 GPS 本身是十几秒上报一次，我们能做的是每次上报都及时接住。 */
    function paintPos(q, dd2) {
      if (q) {
        LAST_CAR_PT = q;
        try { if (MAP_MARK) MAP_MARK.setLatLng([q.lat, q.lng]); } catch (e0) {}
      }
      var rows = root.querySelectorAll('.pc-r em');
      if (rows && rows[0]) rows[0].textContent = dash(dd2.lastReport);
      var gt = dd2.gpsTime || dd2.gps_time || dd2.gpstime || (api.liveCar() || {}).gpsTime || dd2.lastReport || '';
      if (rows && rows[1]) rows[1].textContent = dash(gt);
      var sp = document.getElementById('pcSpd');
      if (sp) sp.textContent = spdTxt();
      var mv = root.querySelector('.locst');
      if (mv) { if (carMoving()) mv.classList.add('mv'); else mv.classList.remove('mv'); mv.textContent = carMoving() ? '行驶中' : '静止'; }
      if (q) setAddr(q.addr || ('坐标 ' + q.lat.toFixed(5) + ', ' + q.lng.toFixed(5)));
    }
    function liveOnce(follow) {
      return api.fetchStatus().then(function () {
        var q = carPoint();
        var dd2 = (api.getStatus().data) || {};
        paintPos(q, dd2);
        if (q && follow) { try { MAP.setView([q.lat, q.lng], Math.max(15, MAP.getZoom())); } catch (e1) {} }
        return q;
      });
    }
    var tracking = false;
    function trackStep() {
      if (!tracking || cur !== 'map') return;
      liveOnce(true);
    }
    document.getElementById('mTrace').addEventListener('click', function () {
      var b = document.getElementById('mTrace');
      tracking = !tracking;
      if (b) b.classList.toggle('on', tracking);
      setBtn('mTrace', tracking);
      if (tracking) {
        wx.showToast({ title: '实时追踪已开 · 每 6 秒同步', icon: 'none', duration: 1600 });
        liveOnce(true);
        try { clearInterval(MAP_LIVE_T); } catch (eT0) {}
        MAP_LIVE_T = setInterval(trackStep, 6000);
      } else {
        try { clearInterval(MAP_LIVE_T); } catch (eT1) {}
        MAP_LIVE_T = 0;
        wx.showToast({ title: '已停止追踪', icon: 'none', duration: 1200 });
      }
    });
    /* 进页面就静默跟一次，之后每 20 秒自己同步（不抢用户手动拖动的视图） */
    try { clearInterval(MAP_LIVE_T); } catch (eT2) {}
    MAP_LIVE_T = setInterval(function () { if (cur === 'map' && !tracking) liveOnce(false); }, 20000);
    document.getElementById('mFence').addEventListener('click', function () { go('fence'); });
    document.getElementById('mNavi').addEventListener('click', function () {
      var q = LAST_CAR_PT || p;
      openNavTo(q.lat, q.lng, '我的车');
    });
    document.getElementById('mSet').addEventListener('click', function () { go('vset'); });
    document.getElementById('mFind').addEventListener('click', function () { openFinder(); });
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
      topbar('电子围栏', '<span style="font-size:12px;color:#5f6e85" id="fCount">读取中…</span>') +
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
  /* 1.0.1789：从行程账本点某一段 → 直接跳到地图看那一天、那一段的路线并回放 */
  var TK_BASE = 0;        // 指定日期 0 点（毫秒），0 = 按今天/昨天/前天算
  var TK_FOCUS = null;    // { t0, t1 } 只看这一段
  function tkMidnight(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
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
  var TK_TAB = 'ledger';   // 行驶轨迹页默认停在“行程账本”（轨迹要服务器存点，本车一直没数据）

  function trackTabsHtml() {
    /* 1.0.1746：用户要求把「车辆位置」从页面底部挪到顶部，和账本、轨迹并排成三个按钮 */
    return '<div class="tk-mtabs">' +
      '<button class="tk-mtab' + (TK_TAB === 'ledger' ? ' on' : '') + '" data-t="ledger">行程账本</button>' +
      '<button class="tk-mtab' + (TK_TAB === 'map' ? ' on' : '') + '" data-t="map">轨迹</button>' +
      '<button class="tk-mtab" data-t="pos">车辆位置</button>' +
      '</div>';
  }

  function trackTabsBind() {
    root.querySelectorAll('.tk-mtab').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-t');
        if (t === 'pos') { go('map'); return; }   // 1.0.1746：车辆位置直接进地图页
        if (t === TK_TAB) return;
        TK_TAB = t;
        viewTrack();
      });
    });
  }

  function tk2(x) { return (x < 10 ? '0' : '') + x; }
  /* 1.0.1747：浮点累加会出现 980.9999999999997 这种，统一四舍五入到一位小数 */
  function km1(v) { var n = Number(v || 0); if (!isFinite(n)) n = 0; return Math.round(n * 10) / 10; }
  function hm2(t) { var d = new Date(t); return tk2(d.getHours()) + ':' + tk2(d.getMinutes()); }
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + tk2(d.getMonth() + 1) + '-' + tk2(d.getDate()); }
  function dayLabel(t) {
    var d = new Date(t), n = new Date();
    var k = dayKey(t), kn = dayKey(n.getTime()), ky = dayKey(n.getTime() - 86400000);
    if (k === kn) return '今天';
    if (k === ky) return '昨天';
    /* 1.0.1787：不是今年的记录带上年份，免得只写“1月22日”看不出是哪一年 */
    if (d.getFullYear() !== n.getFullYear()) return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  /** 行程备注：按行程起始时间(t0)存一句话，纯本地，不上传 */
  function TN() {
    try { return JSON.parse(ls('kc_trip_note') || '{}') || {}; } catch (e) { return {}; }
  }
  function tnSave(m) {
    try { lsSet('kc_trip_note', JSON.stringify(m)); } catch (e) {}
  }
  function tnSet(t0, txt) {
    var m = TN();
    txt = String(txt || '').trim();
    if (txt) m[t0] = txt.slice(0, 40); else delete m[t0];
    tnSave(m);
  }

  /** 备注输入浮层：一句话 + 几个常用标签，点一下就能填 */
  function noteDlg(t0, cur, cb) {
    var old = document.getElementById('tnWrap');
    if (old) old.parentNode.removeChild(old);
    var tags = ['上班', '下班', '接孩子', '去保养', '加油', '出差', '购物', '回家'];
    var box = document.createElement('div');
    box.id = 'tnWrap';
    box.className = 'tn-wrap';
    box.innerHTML = '<div class="tn-sheet">' +
      '<div class="tn-title">给这段行程写个备注</div>' +
      '<input id="tnInput" class="tn-input" type="text" maxlength="40" placeholder="比如：去凯里保养" value="' + String(cur || '').replace(/"/g, '&quot;') + '">' +
      '<div class="tn-tags">' + tags.map(function (t) {
        return '<button class="tn-tag" data-t="' + t + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<div class="tn-btns"><button class="tn-cancel" id="tnCancel">取消</button><button class="tn-ok" id="tnOk">保存</button></div>' +
      '</div>';
    document.body.appendChild(box);
    var inp = document.getElementById('tnInput');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
    box.querySelectorAll('.tn-tag').forEach(function (b) {
      b.addEventListener('click', function () { inp.value = b.getAttribute('data-t'); });
    });
    function close() { if (box.parentNode) box.parentNode.removeChild(box); }
    document.getElementById('tnCancel').addEventListener('click', close);
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    document.getElementById('tnOk').addEventListener('click', function () {
      tnSet(t0, inp.value);
      close();
      wx.showToast({ title: inp.value.trim() ? '备注已存' : '备注已清空', icon: 'none', duration: 1200 });
      if (cb) cb();
    });
  }

  // ---------- 服务器同步：行程 901010 / 每日里程 901012 / 保养基准 20101109 ⇄ 103016 ----------
  var _srvTripBusy = false;
  function srvLs(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function srvLsSet(k, o) { try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} }
  function srvTid() { try { return (api.curTid && api.curTid()) || ''; } catch (e) { return ''; } }
  function srvHas() { try { return !!(api.hasSession && api.hasSession()); } catch (e) { return false; } }
  function srvDay0(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return Math.floor(d.getTime() / 1000); }

  /** 行程账本：最近 60 天读服务器，本机只当缓存（换手机、卸载重装都还在） */
  function pullTripSrv(force) {
    if (!srvHas() || _srvTripBusy) return Promise.resolve(false);
    var c = srvLs('kc_trip_srv');
    if (!force && c.ts && Date.now() - c.ts < 300000) return Promise.resolve(false);
    var tid = srvTid();
    if (!tid) return Promise.resolve(false);
    _srvTripBusy = true;
    var body = { mode: '02', bgdt: String(srvDay0(Date.now() - 59 * 86400000)), eddt: String(srvDay0(Date.now()) + 86399), tid: tid };
    var j1 = api.call('901010', body, { timeout: 12000 })
      .then(function (r) { return (r && r.ok && r.body && r.body.rows) ? r.body.rows : null; })
      .catch(function () { return null; });
    var j2 = api.call('901012', { mode: '10', bgdt: body.bgdt, eddt: body.eddt, tid: tid }, { timeout: 12000 })
      .then(function (r) { return (r && r.ok && r.body && r.body.rows) ? r.body.rows : null; })
      .catch(function () { return null; });
    return Promise.all([j1, j2]).then(function (a) {
      _srvTripBusy = false;
      if (!a[0] && !a[1]) return false;
      var rows = [];
      (a[0] || []).forEach(function (x) {
        /* 1.0.1746：901010 的 bgsdt/edsdt 是「秒」，以前直接当毫秒用，
           结果每一条都被算到 1970 年 1 月 22 日，今天的行程反而只剩本机那一条。
           这里统一乘 1000 换成毫秒，日期才对得上。 */
        var t0 = Number(x.bgsdt || 0), t1 = Number(x.edsdt || 0);
        if (t0 && t0 < 100000000000) t0 = t0 * 1000;
        if (t1 && t1 < 100000000000) t1 = t1 * 1000;
        if (!t0) return;
        if (!t1 || t1 < t0) t1 = t0;
        var km0 = Math.round(Number(x.trip || 0) / 10) / 100;
        if (!(km0 >= 0.05)) return;                 // 原地着车那种 0 公里的段不列出来
        rows.push({
          t0: t0, t1: t1, km: km0,
          sec: Math.max(0, Math.round((t1 - t0) / 1000)), mx: Number(x.top || 0) || 0,
          a1: String(x.bgaddr || ''), a2: String(x.edaddr || ''), s: 1
        });
      });
      rows.sort(function (p, q) { return p.t0 - q.t0; });
      var days = [];
      (a[1] || []).forEach(function (x) {
        var m = String(x.msg || ''), t = String(x.txndate || '');
        var km = m.match(/里程[:：]([\d.]+)\s*Km/i), mn = m.match(/行驶时间[:：]([\d.]+)\s*分钟/), sp = m.match(/最高速度[:：](\d+)/);
        if (!t || !km) return;
        days.push({ d: t, km: Number(km[1]) || 0, min: mn ? (Number(mn[1]) || 0) : 0, mx: sp ? (Number(sp[1]) || 0) : 0 });
      });
      days.sort(function (p, q) { return p.d < q.d ? 1 : -1; });
      srvLsSet('kc_trip_srv', { ts: Date.now(), tid: tid, rows: rows.slice(-600), days: days.slice(0, 31) });
      return true;
    }).catch(function () { _srvTripBusy = false; return false; });
  }

  /** 本地记的 + 服务器记的合在一起（同一段以本地为准，避免重复） */
  function mergedTrip() {
    /* 1.0.1746：旧缓存里存的是被当成毫秒的秒级时间（全落在 1970 年），
       这一版换了口径，第一次进来把旧缓存清掉重拉，免得还显示 1 月 22 日。 */
    try {
      if (!ls('kc_trip_fix1746')) {
        ls('kc_trip_srv', '');
        ls('kc_trip_fix1746', '1');
      }
    } catch (eM0) {}
    var rows = [], run = null;
    try {
      if (window.KCNotify && KCNotify.tripJson) {
        var o = JSON.parse(String(KCNotify.tripJson() || '{}'));
        rows = (o && o.rows) || [];
        run = (o && o.running) || null;
      }
    } catch (e) { rows = []; }
    var c = srvLs('kc_trip_srv');
    var tid = srvTid();
    if (c.tid && tid && String(c.tid) !== String(tid)) return { rows: rows, run: run, srv: 0, days: [] };
    var srv = c.rows || [], n = 0;
    srv.forEach(function (x) {
      /* 1.0.1747：只比起点差不够——同一次出行本地和服务器各记一段、起点差几分钟就重复算，
         今天里程会冲到 112km（服务器日报只有 93.84）。改成时间段重叠就当作同一段。 */
      for (var i = 0; i < rows.length; i++) {
        var a0 = Number(rows[i].t0 || 0), a1 = Number(rows[i].t1 || 0);
        if (!a1 || a1 < a0) a1 = a0 + 60000;
        var b0 = Number(x.t0 || 0), b1 = Number(x.t1 || 0);
        if (!b1 || b1 < b0) b1 = b0 + 60000;
        if (b0 < a1 && b1 > a0) return;
      }
      rows.push(x); n++;
    });
    rows.sort(function (p, q) { return Number(p.t0 || 0) - Number(q.t0 || 0); });
    return { rows: rows, run: run, srv: n, days: c.days || [] };
  }

  /** 地址太长，只留街道门牌那一段 */
  function shortAddr(a) {
    a = String(a || '').replace(/\[.*?\]/g, '').trim();
    var cut = Math.max(a.lastIndexOf('区'), a.lastIndexOf('市'), a.lastIndexOf('州'));
    if (cut > 0 && cut < a.length - 2) a = a.slice(cut + 1);
    return a.length > 15 ? a.slice(0, 15) + '…' : a;
  }

  /** 服务器年度/本月累计（901015 年报、901013 月报），换手机也在 */
  var _srvMileBusy = false;
  function pullMileSrv(force) {
    if (!srvHas() || _srvMileBusy) return Promise.resolve(false);
    var c = srvLs('kc_mile_srv'), y = new Date().getFullYear();
    if (!force && c.ts && c.y === y && Date.now() - c.ts < 21600000) return Promise.resolve(false);
    var tid = srvTid();
    if (!tid) return Promise.resolve(false);
    _srvMileBusy = true;
    var body = { mode: '10', bgdt: String(srvDay0(new Date(y, 0, 1).getTime())), eddt: String(srvDay0(Date.now()) + 86399), tid: tid };
    function pick(rows, key) {
      var got = null;
      (rows || []).forEach(function (x) {
        if (!key || String(x.txndate || '') === key) got = x;
      });
      if (!got) return null;
      var m = String(got.msg || '');
      var km = m.match(/里程[:：]([\d.]+)\s*Km/i), mn = m.match(/行驶时间[:：]([\d.]+)\s*分钟/);
      if (!km) return null;
      return { km: Number(km[1]) || 0, min: mn ? (Number(mn[1]) || 0) : 0 };
    }
    var yk = String(y), mk = String(y) + (new Date().getMonth() + 1 < 10 ? '0' : '') + (new Date().getMonth() + 1);
    var p1 = api.call('901015', body, { timeout: 15000 })
      .then(function (r) { return (r && r.ok && r.body) ? pick(r.body.rows, yk) : null; }).catch(function () { return null; });
    var p2 = api.call('901013', body, { timeout: 15000 })
      .then(function (r) { return (r && r.ok && r.body) ? pick(r.body.rows, mk) : null; }).catch(function () { return null; });
    return Promise.all([p1, p2]).then(function (a) {
      _srvMileBusy = false;
      if (!a[0] && !a[1]) return false;
      srvLsSet('kc_mile_srv', { ts: Date.now(), y: y, year: a[0], month: a[1] });
      return true;
    }).catch(function () { _srvMileBusy = false; return false; });
  }

  /** 累计里程卡：服务器年报/月报里现成的数 */
  function srvMileHtml() {
    var c = srvLs('kc_mile_srv'), y = new Date().getFullYear();
    if (!c.ts || c.y !== y || (!c.year && !c.month)) return '';
    function one(tag, o) {
      if (!o) return '';
      var h = Math.round(o.min / 60);
      return '<div class="trip-drow"><b>' + tag + '</b><span>' + (Math.round(o.km * 10) / 10).toLocaleString() +
        ' <em>km</em></span><i>' + h.toLocaleString() + ' 小时</i></div>';
    }
    return '<div class="trip-card"><div class="trip-card-t">服务器累计（换手机也在）</div>' +
      one(y + ' 年', c.year) + one('本月', c.month) + '</div>';
  }

  /** 服务器每日里程（901012）：里程 / 在路上多久 / 最高车速 */
  function srvDayHtml(days) {
    if (!days || !days.length) return '';
    var L = days.slice(0, 7).map(function (d) {
      return '<div class="trip-drow"><b>' + d.d.slice(4, 6) + '月' + d.d.slice(6, 8) + '日</b>' +
        '<span>' + d.km + ' <em>km</em></span>' +
        '<i>' + Math.round(d.min) + ' 分 · 最高 ' + d.mx + '</i></div>';
    }).join('');
    return '<div class="trip-card"><div class="trip-card-t">服务器每日里程</div>' + L + '</div>';
  }

  /** 行程账本：原生记的“每次开了多少 km / 多久 / 最高车速”，再并上服务器那 60 天 */
  function viewTripLedger() {
    var mm0 = mergedTrip();
    var rows = mm0.rows, run = mm0.run, srvN = mm0.srv, srvDays = mm0.days;
    try {
      pullTripSrv(false).then(function (ch) { if (ch && cur === 'track') renderCurrent(); });
      pullMileSrv(false).then(function (ch2) { if (ch2 && cur === 'track') renderCurrent(); });
    } catch (e0) {}

    var now = new Date();
    var m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    var todayK = dayKey(Date.now());
    var sKm = 0, sN = 0, sSec = 0, tKm = 0;
    rows.forEach(function (r) {
      if (r.t0 >= m0) { sKm += Number(r.km || 0); sN++; sSec += Number(r.sec || 0); }
      if (dayKey(r.t0) === todayK) tKm += Number(r.km || 0);
    });

    /* 1.0.1788：按天折叠，今天默认展开，其他日子点日期才展开 */
    var tkGroups = [], tkMap = {}, tkOrder = [], todayKt = dayKey(Date.now());
    var shown = 0;
    rows.slice().reverse().forEach(function (r) {
      if (shown >= 150) return;                     // 列表最多画 150 段，上面的汇总仍按全部算
      shown++;
      var dk = dayKey(r.t0);
      if (!tkMap[dk]) { tkMap[dk] = { dk: dk, lb: dayLabel(r.t0), tip: '', n: 0, h: '' }; tkOrder.push(dk); }
      if (!tkMap[dk].n) {
        var dkNumT = dk.replace(/-/g, ''), daySrvT = 0, dayOwnT = 0;
        (srvDays || []).forEach(function (d) { if (String(d.d) === dkNumT) daySrvT = Number(d.km) || 0; });
        rows.forEach(function (rr) { if (dayKey(rr.t0) === dk) dayOwnT += Number(rr.km || 0); });
        tkMap[dk].tip = (daySrvT > dayOwnT + 1) ? ('<i>服务器合计 ' + daySrvT + ' km</i>') : '';
      }
      tkMap[dk].n++;
      var min = Math.max(1, Math.round(Number(r.sec || 0) / 60));
      var km = Number(r.km || 0);
      var avg = Math.round((km / Math.max(1, Number(r.sec || 0) / 3600)));
      var nt = TN()[r.t0] || '';
      var addr = (r.s && r.a2) ? '<div class="trip-addr">→ ' + esc(shortAddr(r.a2)) + '</div>' : '';
      tkMap[dk].h += '<div class="trip-wrap">' +
        '<div class="trip-row">' +
        '<div class="trip-l"><b>' + hm2(r.t0) + '</b><span>' + hm2(r.t1) + '</span></div>' +
        '<div class="trip-m"><div class="trip-km">' + km1(km) + '<em>km</em></div>' +
          '<div class="trip-s">' + min + ' 分钟 · 均速 ' + (isFinite(avg) ? avg : 0) + '</div>' +
          addr +
          (nt ? '<div class="trip-note">' + esc(nt) + '</div>' : '') + '</div>' +
        '<div class="trip-r">' + (Number(r.mx || 0) > 0 ? ('最高 ' + Number(r.mx) + '<em>km/h</em>') : '') +
          '<div class="trip-nbtn" data-note="' + r.t0 + '">' + (nt ? '改备注' : '＋备注') + '</div>' +
          '<div class="trip-nbtn tk-go" data-map="' + r.t0 + '" data-mt1="' + (r.t1 || 0) + '">路线 ›</div></div>' +
        '</div></div>';
    });
    var list = tkOrder.map(function (dk) {
      var g = tkMap[dk];
      var open = (dk === todayKt) || (window.TK_OPEN && window.TK_OPEN[dk]);
      return '<div class="dy-g' + (open ? '' : ' closed') + '" data-d="' + dk + '">' +
        '<div class="trip-day dy-h"><span class="dy-n">' + g.lb + '</span>' + g.tip +
          '<span class="dy-c">' + g.n + ' 段</span><i class="dy-a">▾</i></div>' +
        '<div class="dy-b">' + g.h + '</div></div>';
    }).join('');
    if (!list) {
      list = '<div class="trip-empty">还没有记录。<br>装上这一版之后，开车跑一段、熄火，这里就会出现一条。</div>';
    }

    var runBox = '';
    if (run && run.st) {
      var mins = Math.max(0, Math.round((Date.now() - Number(run.st)) / 60000));
      runBox = '<div class="trip-run"><i></i>正在行驶中 · 已 ' + mins + ' 分钟</div>';
    }

    var hh = Math.floor(sSec / 3600), mm = Math.round((sSec % 3600) / 60);
    /* 1.0.1746：明细可能只回了少数几段，当天真实里程以服务器日里程为准，
       两个取大的，别让“今天”只显示一段的 10 km。 */
    var tKmShow = tKm;
    try {
      var dkToday = todayK.replace(/-/g, '');
      (srvDays || []).forEach(function (d) {
        if (String(d.d) === dkToday && Number(d.km) > tKmShow) tKmShow = Number(d.km);
      });
    } catch (eTk) {}

    // —— 本月小结：日均 / 最长一段 / 最高车速 / 近 7 天
    var daysIn = now.getDate();
    var avgDay = daysIn > 0 ? (sKm / daysIn) : 0;
    var maxSeg = 0, maxSpd = 0;
    rows.forEach(function (r) {
      if (r.t0 >= m0) {
        maxSeg = Math.max(maxSeg, Number(r.km || 0));
        maxSpd = Math.max(maxSpd, Number(r.mx || 0));
      }
    });
    var d7 = [], max7 = 1;
    for (var i = 6; i >= 0; i--) {
      var k7 = dayKey(Date.now() - i * 86400000), v7 = 0;
      rows.forEach(function (r) { if (dayKey(r.t0) === k7) v7 += Number(r.km || 0); });
      d7.push({ k: k7, v: v7 });
      max7 = Math.max(max7, v7);
    }
    var bars = d7.map(function (d) {
      var hpx = Math.max(2, Math.round(d.v / max7 * 44));
      var dl = ['日', '一', '二', '三', '四', '五', '六'][new Date(d.k.replace(/-/g, '/')).getDay()];
      return '<div class="trip-bar" title="' + d.k + ' ' + d.v + 'km">' +
        '<i style="height:' + hpx + 'px"></i><em>' + dl + '</em></div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('行驶轨迹', '') + trackTabsHtml() +
      '<div class="fz-entry" id="fzEntry"><span>加油账本 · 真实油耗</span><span class="chev2">›</span></div>' +
      '<div class="trip-sum">' +
        '<div class="trip-sum-1"><span>本月</span><b>' + sN + '</b><span>段 · ' + km1(sKm) + ' km</span></div>' +
        '<div class="trip-sum-s">' + (hh > 0 ? (hh + ' 小时 ' + mm + ' 分') : (mm + ' 分钟')) + '在路上 · 今天 ' + km1(tKmShow) + ' km' +
          (srvN > 0 ? (' · 服务器存 ' + srvN + ' 段') : '') + '</div>' +
      '</div>' +
      '<div class="trip-grid">' +
        '<div class="trip-g"><b>' + km1(avgDay) + '</b><span>日均 km</span></div>' +
        '<div class="trip-g"><b>' + km1(maxSeg) + '</b><span>最长一段 km</span></div>' +
        '<div class="trip-g"><b>' + maxSpd + '</b><span>本月最高 km/h</span></div>' +
      '</div>' +
      '<div class="trip-card"><div class="trip-card-t">近 7 天</div><div class="trip-bars">' + bars + '</div></div>' +
      srvMileHtml() +
      srvDayHtml(srvDays) +
      runBox +
      '<div class="trip-list">' + list + '</div>' +
      '</div>';
    trackTabsBind();
    /* 1.0.1788：点日期展开/收起当天行程 */
    root.querySelectorAll('.dy-h').forEach(function (h) {
      h.addEventListener('click', function () {
        var g = h.parentNode, dk = g.getAttribute('data-d');
        window.TK_OPEN = window.TK_OPEN || {};
        var closed = g.classList.toggle('closed');
        window.TK_OPEN[dk] = !closed;
      });
    });
    root.querySelectorAll('[data-map]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        /* 1.0.1789：点这一段 → 地图看路线 + 回放 */
        var t0 = Number(b.getAttribute('data-map')) || 0;
        var t1 = Number(b.getAttribute('data-mt1')) || 0;
        if (!t0) return;
        // 起点时间有秒/毫秒两种口径，统一按毫秒算
        var t0s = Math.floor((t0 > 1e12 ? t0 : t0 * 1000) / 1000);
        var t1s = t1 ? Math.floor((t1 > 1e12 ? t1 : t1 * 1000) / 1000) : (t0s + 1800);
        TK_BASE = tkMidnight(t0s * 1000);
        TK_FOCUS = { t0: t0s, t1: t1s, at: Date.now() };
        TK_TAB = 'map';
        viewTrack();
      });
    });
    root.querySelectorAll('.trip-nbtn[data-note]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var t0 = Number(b.getAttribute('data-note'));
        noteDlg(t0, TN()[t0] || '', function () { renderCurrent(); });
      });
    });
    var fe = document.getElementById('fzEntry');
    if (fe) fe.addEventListener('click', function () { go('fuel'); });
  }

  function viewTrack(day, tab) {
    if (tab !== undefined) TK_TAB = tab;
    if (TK_TAB === 'ledger') { viewTripLedger(); return; }
    /* 1.0.1791：从账本点“路线”进来，只看这一段——路线、时间、里程，别的都不摆。
       超时（2 分钟）或从别的入口进来时自动回到全天视图，免得一直卡在单段页。 */
    if (TK_FOCUS && Date.now() - (TK_FOCUS.at || 0) > 120000) TK_FOCUS = null;
    if (TK_FOCUS) { viewTrackSeg(); return; }
    if (day !== undefined) { TRACK_DAY = day; TK_BASE = 0; TK_FOCUS = null; }
    TK_PICK = {};   // 1.0.1749：进页面重新勾
    var labels = ['今天', '昨天', '前天'];
    var oilL = 8;
    try { oilL = Number(wx.getStorageSync('kc_oil_l100') || 8) || 8; } catch (e0) {}
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('行驶轨迹', '<span class="tk-cnt" id="tkInfo">—</span>') +
      trackTabsHtml() +
      '<div class="tk-tabs">' +
        (TK_BASE ? ('<button class="tk-tab on" data-d="-1">' +
            (new Date(TK_BASE).getMonth() + 1) + '月' + new Date(TK_BASE).getDate() + '日</button>') : '') +
        labels.map(function (x, i) {
          return '<button class="tk-tab' + (!TK_BASE && i === TRACK_DAY ? ' on' : '') + '" data-d="' + i + '">' + x + '</button>';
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
      /* 1.0.1746：底部这块“车辆位置”已挪到顶部第三个按钮，这里删掉不重复 */
      '</div>';

    trackTabsBind();   // 轨迹视图也要绑页签，否则点不回"行程账本"
    root.querySelectorAll('.tk-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dd = Number(btn.getAttribute('data-d'));
        if (dd < 0) return;                 // 1.0.1789：当前就是这一天，点了不动
        viewTrack(dd);
      });
    });

    try { killMap(); } catch (eK) {}
    var p0 = carPoint() || { lat: 26.58, lng: 107.98 };
    try { MAP = newMap(document.getElementById('tmap'), p0.lat, p0.lng, 14); afterMap(); } catch (eM) { MAP = null; }

    var now = new Date();
    var base = TK_BASE || (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - TRACK_DAY * 86400000);
    var dayName = TK_BASE ? ((new Date(TK_BASE).getMonth() + 1) + '月' + new Date(TK_BASE).getDate() + '日') : labels[TRACK_DAY];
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
        document.getElementById('tkSeg').innerHTML = '<div class="tk-empty">' + dayName + '没有轨迹，换个日期看看</div>';
        document.getElementById('tkChart').innerHTML = '<div class="tk-empty">这天车没动</div>';
        return;
      }
      // 坐标转换 + 里程 + 分速
      var ll = [], dist = 0, prev = null, focusLl = [];
      pts.forEach(function (q) {
        var g = { lat: +q.lat, lng: +q.lng };
        try { var t = api.wgs2gcj(q.lat, q.lng); if (t && isFinite(t.lat)) g = t; } catch (e) {}
        ll.push([g.lat, g.lng]);
        if (TK_FOCUS) {
          var qt = Number(q.t) || 0;
          if (qt >= TK_FOCUS.t0 - 60 && qt <= TK_FOCUS.t1 + 120) focusLl.push([g.lat, g.lng]);
        }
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
      /* 1.0.1789：从账本点进来 → 只把这一段画亮、镜头拉过去、自动回放一遍 */
      if (TK_FOCUS && MAP && focusLl.length > 1) {
        try {
          L.polyline(focusLl, { color: '#ff7a18', weight: 7, opacity: .95 }).addTo(MAP);
          L.marker(focusLl[0], { icon: stopIcon('起', '#12a05a') }).addTo(MAP);
          L.marker(focusLl[focusLl.length - 1], { icon: stopIcon('终', '#e2502b') }).addTo(MAP);
          MAP.fitBounds(focusLl, { padding: [46, 46], maxZoom: 17, animate: false });
          setTimeout(function () { try { tkReplay(focusLl); } catch (e3) {} }, 500);
        } catch (e4) {}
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
        /* 1.0.1749：每段前面加个勾，勾了再点底部“分享行程”，就只分享勾中的这几段 */
        return '<div class="seg-c" data-k="' + k + '">' +
          '<span class="seg-chk' + (TK_PICK[k] ? ' on' : '') + '" data-chk="' + k + '"></span>' +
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
          b.addEventListener('click', function (ev) {
            var tgt = ev.target;
            var ck = tgt && tgt.getAttribute ? tgt.getAttribute('data-chk') : null;
            if (ck === null && tgt && tgt.parentNode && tgt.parentNode.getAttribute) {
              var pn = tgt.parentNode;
              if (pn.classList && pn.classList.contains('seg-chk')) ck = pn.getAttribute('data-chk');
            }
            var k2 = Number(b.getAttribute('data-k'));
            if (ck !== null && ck !== undefined && ck !== '') {
              var kk = Number(ck);
              TK_PICK[kk] = !TK_PICK[kk];
              b.querySelector('.seg-chk').classList.toggle('on', !!TK_PICK[kk]);
              var snn = document.getElementById('tkSegN');
              if (snn) {
                var n2 = 0;
                for (var q in TK_PICK) if (TK_PICK[q]) n2++;
                snn.textContent = n2 ? ('已勾 ' + n2 + ' 段 / 共 ' + TK.segs.length + ' 段') : ('共 ' + TK.segs.length + ' 段');
              }
              return;
            }
            SEG_K = k2;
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
      // 分享行程：勾了段就只分享勾中的，没勾就分享当天全部
      var sb = document.getElementById('tkShare');
      if (sb) sb.addEventListener('click', function () {
        var picked = [];
        TK.segs.forEach(function (x, k) { if (TK_PICK[k]) picked.push({ x: x, k: k }); });
        var car = '';
        try { car = String(plateOf((api.getStatus().data) || {}) || ''); } catch (eC) {}
        var head = '【' + (car || '我的车') + '】' + labels[TRACK_DAY] + ' 行程';
        var lines = [], sumKm = 0, sumMin = 0;
        function addrOf(prefix, k) {
          var el = document.getElementById(prefix + k);
          var t = el ? String(el.textContent || '') : '';
          if (!t || t.indexOf('解析中') >= 0) return '';
          return t;
        }
        if (picked.length) {
          picked.forEach(function (o) {
            var km2 = o.x.dist / 1000, mm2 = Math.round(o.x.moveT / 60);
            sumKm += km2; sumMin += mm2;
            var a1 = addrOf('sa', o.k), a2 = addrOf('sb', o.k);
            lines.push('· ' + fmtHM(o.x.t0) + '-' + fmtHM(o.x.t1) + '　' + km2.toFixed(1) + ' km　' + mm2 + ' 分' +
              (o.x.avg ? '　均速 ' + o.x.avg.toFixed(0) + ' km/h' : '') +
              (a1 || a2 ? '\n　' + (a1 || '起点') + ' → ' + (a2 || '终点') : ''));
          });
          lines.push('—— 共 ' + picked.length + ' 段 · ' + sumKm.toFixed(1) + ' km · ' + sumMin + ' 分');
        } else {
          lines.push('总里程 ' + (dist / 1000).toFixed(1) + ' km，实际开了 ' +
            (moveMin >= 60 ? (Math.floor(moveMin / 60) + '时' + (moveMin % 60) + '分') : (moveMin + '分')) +
            '，平均 ' + (avg ? avg.toFixed(1) : '0') + ' km/h');
        }
        var txt = head + '\n' + lines.join('\n');
        tkSharePanel(txt, picked.length);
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

  /** 1.0.1749：行程分享面板——发到微信（系统分享面板）/ 复制 */
  function tkSharePanel(txt, nPick) {
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">分享行程</div>' +
      '<div class="kc-modal-c" style="text-align:left">' +
      (nPick ? ('已选 ' + nPick + ' 段，下面这段就是要发出去的内容') : '没勾选，按整天行程分享；上面每段左边有勾，勾了只发那几段') +
      '</div>' +
      '<div style="margin-top:12px;background:var(--card2);border-radius:12px;padding:12px;font-size:13px;line-height:1.7;color:var(--sub);white-space:pre-wrap;word-break:break-all;max-height:38vh;overflow:auto">' + esc(txt) + '</div>' +
      '<div class="kc-modal-b"><button class="kc-btn-plain" id="tkCp">复制</button>' +
      '<button class="kc-btn-main" id="tkWx">发到微信</button></div>' +
      '<div class="kc-modal-b" style="margin-top:10px"><button class="kc-btn-plain" data-x="0">关闭</button></div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-x') === '0') { mask.remove(); return; }
      if (b.id === 'tkCp') {
        wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制', icon: 'success' }); } });
        return;
      }
      if (b.id === 'tkWx') {
        if (!window.__shareText) {
          wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制，去微信粘贴', icon: 'none' }); } });
          return;
        }
        /* 1.0.1750：第三参 1 = 原生先直接发微信，发不出去才弹系统面板（why 里带原因） */
        window.__shareText(txt, '行程分享', 1).then(function (r) {
          try { mask.remove(); } catch (eR) {}
          var res = r;
          if (typeof res === 'string') { try { res = JSON.parse(res); } catch (eP) {} }
          if (res && res.wx === 0 && res.why) {
            wx.showToast({ title: '改用系统分享：' + res.why, icon: 'none', duration: 2600 });
          } else if (res && res.wx === 1) {
            wx.showToast({ title: '已发到微信，选个好友就行', icon: 'none', duration: 2000 });
          }
        }).catch(function () {
          wx.setClipboardData({ data: txt, success: function () { wx.showToast({ title: '已复制，去微信粘贴', icon: 'none' }); } });
        });
      }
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
      labels += '<text x="' + tx.toFixed(0) + '" y="' + (H - 1) + '" font-size="10" fill="#5f6e85" text-anchor="' + (m === 0 ? 'start' : (m === 1 ? 'end' : 'middle')) + '">' +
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

  /** 1.0.1791：单段行程页（从账本“路线 ›”进来）：只画这一段，只报这一段的数据 */
  function viewTrackSeg() {
    var f = TK_FOCUS;
    if (!f) { TK_TAB = 'ledger'; viewTripLedger(); return; }
    var t0m = f.t0 > 1e12 ? f.t0 : f.t0 * 1000;
    var d0 = new Date(t0m);
    var dayTxt = (d0.getMonth() + 1) + '月' + d0.getDate() + '日';
    var oilL = 8;
    try { oilL = Number(wx.getStorageSync('kc_oil_l100') || 8) || 8; } catch (e0) {}

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('这一段行程', '<span class="nav-link" id="segBack">回全天 ›</span>') +
      '<div style="font-size:13.5px;color:#41506a;margin:12px 4px 10px">' +
        dayTxt + '　' + fmtHM(f.t0) + ' → ' + fmtHM(f.t1) + '</div>' +
      '<div class="tk-map" style="height:auto"><div id="tmap" class="tk-tmap" style="height:46vh"></div></div>' +
      '<div class="tk-kpi">' +
        '<div class="tk-kpi-i"><div class="v" id="sgDist">—</div><div class="k">里程</div></div>' +
        '<div class="tk-kpi-i"><div class="v" id="sgDur">—</div><div class="k">用时</div></div>' +
        '<div class="tk-kpi-i"><div class="v" id="sgAvg">—</div><div class="k">均速</div></div>' +
      '</div>' +
      '<div class="tk-btns"><button class="tk-b tk-replay" id="sgReplay"><i></i>轨迹回放</button></div>' +
      '<div id="sgTip" style="font-size:12.5px;color:#7c8a9c;text-align:center;margin-top:12px">正在取这一段的轨迹…</div>' +
      '</div>';

    var back = document.getElementById('segBack');
    if (back) back.addEventListener('click', function () {
      TK_FOCUS = null; TK_TAB = 'ledger'; viewTripLedger();
    });

    try { killMap(); } catch (eK) {}
    var p0 = carPoint() || { lat: 26.58, lng: 107.98 };
    try { MAP = newMap(document.getElementById('tmap'), p0.lat, p0.lng, 14); } catch (eM) { MAP = null; }

    var base = tkMidnight(t0m);
    var bg = Math.floor(base / 1000), ed = Math.floor((base + 86400000) / 1000);
    var segLl = [];
    api.trackQuery(bg, ed).then(function (r) {
      var tip = document.getElementById('sgTip');
      if (!r || !r.ok || !(r.points || []).length) {
        if (tip) tip.textContent = '这一天服务器里没有轨迹点，画不出路线';
        return;
      }
      var pts = r.points.slice(), dist = 0, prev = null, moveT = 0, mx = 0;
      pts.forEach(function (q) {
        var qt = Number(q.t) || 0;
        if (qt < f.t0 - 60 || qt > f.t1 + 180) return;
        var g = { lat: +q.lat, lng: +q.lng };
        try { var t = api.wgs2gcj(q.lat, q.lng); if (t && isFinite(t.lat)) g = t; } catch (e) {}
        segLl.push([g.lat, g.lng]);
        if (prev) {
          var dd = api.haversine({ lat: prev.lat, lng: prev.lng }, { lat: +q.lat, lng: +q.lng });
          dist += dd;
          var gap = Math.max(0, qt - prev.t);
          if (dd >= Math.max(25, gap * 1.2)) moveT += gap;
        }
        var sp = Number(q.speed) || 0; if (sp > mx) mx = sp;
        prev = { lat: +q.lat, lng: +q.lng, t: qt };
      });

      if (segLl.length > 1 && MAP) {
        L.polyline(segLl, { color: '#0d5cd1', weight: 6, opacity: .95 }).addTo(MAP);
        L.marker(segLl[0], { icon: stopIcon('起', '#12a05a') }).addTo(MAP);
        L.marker(segLl[segLl.length - 1], { icon: stopIcon('终', '#e2502b') }).addTo(MAP);
        try { MAP.fitBounds(segLl, { padding: [40, 40], maxZoom: 17, animate: false }); } catch (e2) {}
      }

      var mm = Math.round((f.t1 - f.t0) / 60);
      if (mm < 1) mm = Math.max(1, Math.round(moveT / 60));
      var durTxt = mm >= 60 ? (Math.floor(mm / 60) + '时' + (mm % 60) + '分') : (mm + '分');
      var avg = moveT > 0 ? (dist / 1000) / (moveT / 3600) : (dist / 1000) / Math.max(0.02, (f.t1 - f.t0) / 3600);
      var el1 = document.getElementById('sgDist'); if (el1) el1.textContent = (dist / 1000).toFixed(1) + ' km';
      var el2 = document.getElementById('sgDur'); if (el2) el2.textContent = durTxt;
      var el3 = document.getElementById('sgAvg'); if (el3) el3.textContent = (isFinite(avg) ? avg.toFixed(1) : '0') + ' km/h';
      if (tip) tip.textContent = segLl.length ? ('这一段共 ' + segLl.length + ' 个定位点') : '这一段的定位点太少，画不出完整路线';

      var rp = document.getElementById('sgReplay');
      if (rp) rp.addEventListener('click', function () { try { tkReplay(segLl); } catch (e3) {} });
    }).catch(function () {
      var tip = document.getElementById('sgTip');
      if (tip) tip.textContent = '取轨迹失败，检查一下网络再进来';
    });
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
    try { clearTimeout(SPEED_T); SPEED_T = 0; } catch (eS) {}
    // 进首页前把头像补齐：换账号后头像不会变回默认的“我”
    if (v === 'home') { try { avatarRestore(); } catch (eAV) {} }
    // 车主专属页：车辆位置 / 亲情钥匙 / 智能服务会员，副账号一律不给进
    if ((v === 'map' || v === 'family' || v === 'recharge' || v === 'carinfo' || v === 'carmanage' || v === 'maint') && isSub()) {
      wx.showToast({ title: '没有权限：该功能仅车主账号可用', icon: 'none', duration: 2200 });
      return;
    }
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
    /* 1.0.1747：进任何页面都从顶部开始——以前会沿用上一页滚动的位置，
       看起来就像“刚进来不在顶页”。 */
    try { if (root) root.scrollTop = 0; } catch (eSc) {}
    try { window.scrollTo(0, 0); } catch (eSc2) {}
    if (timer) { clearInterval(timer); timer = null; }
    if (acTimer) { clearInterval(acTimer); acTimer = null; }
    try { if (MAP_LIVE_T) { clearInterval(MAP_LIVE_T); MAP_LIVE_T = 0; } } catch (eMv) {}
    if (v === 'login') viewLogin();
    else if (v === 'home') { homeTick = 0; viewHome(); timer = setInterval(refreshHome, 1000); }
    else if (v === 'notify') viewNotify();
    else if (v === 'notifylog') viewNotifyLog();
    else if (v === 'hblearn') viewHbLearn();
    else if (v === 'vstlog') viewVstLog();
    else if (v === 'safe') viewSafe();
    else if (v === 'fuel') viewFuel();
    else if (v === 'timer') viewTimer();
    else if (v === 'speed') viewSpeed();
    else if (v === 'timerEdit') viewTimerEdit();
    else if (v === 'maint') viewMaint();
    else if (v === 'ext') viewExt();
    else if (v === 'devcfg') viewDevCfg();
    else if (v === 'wincfg') viewWincfg();
    else if (v === 'liglearn') viewLigLearn();
    else if (v === 'widgetcfg') viewWidgetCfg();
    else if (v === 'recharge') viewRecharge();
    else if (v === 'status') {
      viewStatus();
      api.getCarState().catch(function () {}).then(function () { if (cur === 'status') { viewStatus(); refreshHome(); } });
      timer = setInterval(refreshHome, 1000);
    }
    else if (v === 'ac') {
      viewAc();
      syncAc();
      acTimer = setInterval(syncAc, 5000);
    }
    else if (v === 'ble') {
      /* 数字钥匙整页用原生（原厂就是原生页面）。这里【不能】再画一遍网页版：
         上一版先画网页再盖原生，用户按返回就掉回那张网页 —— 看起来“有两个页面、有个是隐藏的”。
         现在直接进原生，并把 cur 退回进来之前的页面，返回时回到原处。 */
      if (window.__ble && window.__yzStart) {
        var back2 = navStack.length ? navStack[navStack.length - 1] : 'home';
        navStack.pop();
        cur = (back2 && back2 !== 'ble') ? back2 : 'home';
        setTimeout(function () { try { window.__ble('openDkey', {}); } catch (eDK) {} }, 40);
      } else {
        viewBle();
      }
    }
    else if (v === 'scan') {
      viewScan();
      // 扫描页的状态行（蓝牙/授权/定位）每 1.5 秒重读一次，用户中途去设置里开了权限回来就能看到变化
      timer = setInterval(function () {
        if (cur !== 'scan') return;
        try { fillScanRows(ble.getState() || {}); } catch (e) {}
      }, 1500);
    }
    else if (v === 'pke') {
      // 只保留一份 PKE 设置：原生页就是照原厂 303461_YZ 做的那页
      if (window.AndroidUi && AndroidUi.openPke) { try { AndroidUi.openPke(); return; } catch (eP) {} }
      viewPke();
    }
    else if (v === 'nfc') viewNfc();
    else if (v === 'gps') { viewGps(); api.fetchStatus().catch(function () {}).then(function () { if (cur === 'gps') viewGps(); }); }
    else if (v === 'map') { viewMap(); }
    else if (v === 'fence') { viewFence(); }
    else if (v === 'pair') { viewPair(); }
    else if (v === 'track') { viewTrack(); }
    else if (v === 'share') { viewShare(); }
    else if (v === 'sync') { viewSync(); }
    else if (v === 'video') { viewVideo(); }
    else if (v === 'update') { viewUpdate(); }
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

  // 系统蓝牙被关 / 设备被系统断开：把连接状态和开关都清干净（以前关蓝牙后开关还显示开）
  window.__kcLinkLost = function () {
    /* 以前这里把 kc_bt_sw 写成 0：掉一次线就永久关掉自动连接，用户看到的就是“蓝牙自己关掉了”。
       原厂掉线只会重连，不会关开关。这里只标记状态，交给常驻轮询去重连。 */
    try { wx.setStorageSync('kc_blelast', '掉线 ' + new Date().toLocaleTimeString()); } catch (e0b) {}
    /* 1.0.1781：以前每次启动都强写 kc_bt_sw='1'，用户关掉的蓝牙开关会被强制改回打开，
       看着就是“自己打开了又关闭”。现在只在从来没存过值时给默认打开。 */
    try { if (cfg('kc_bt_sw', '') === '') cfgSet('kc_bt_sw', '1'); } catch (e1) {}
    try { if (ble.markOff) ble.markOff(); } catch (e2) {}
    try { wx.showToast({ title: '手机蓝牙已关，连接断了', icon: 'none', duration: 2200 }); } catch (e3) {}
    try { if (cur === 'home') viewHome(); else if (cur === 'ble') viewBle(); } catch (e4) {}
    return true;
  };

  // ================= 实时车速（蓝牙连着就读 69 帧，秒级；没蓝牙就退回后台快照） =================
  var SPEED_T = 0;

  function bleLive() {
    try {
      if (!window.AndroidBle || !AndroidBle.live) return null;
      var o = JSON.parse(String(AndroidBle.live() || '{}'));
      if (!o || !o.at) return null;
      if (Date.now() - Number(o.at) > 8000) return null;   // 8 秒没新帧，当没有
      return o;
    } catch (e) { return null; }
  }
  function speedNow() {
    var lv = bleLive();
    if (lv && Number(lv.speed) >= 0) return { v: Number(lv.speed), src: 'ble', volt: lv.volt, temp: lv.temp };
    if (lv && Number(lv.speed) < 0) return { v: 0, src: 'ble_none', volt: lv.volt, temp: lv.temp };
    var v = 0, volt = 0;
    try {
      var ex = (api.getStatus().data || {}).extra || {};
      v = Number(ex.speed || 0) || 0;
      volt = Number(ex.volt || 0) || 0;
    } catch (e) {}
    return { v: v, src: 'net', volt: volt, temp: 0 };
  }

  function viewSpeed() {
    var first = speedNow();
    var max = 0, sum = 0, n = 0, last = null, same = 0;

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('实时车速', '<span class="spd-src" id="spdSrc">' + (first.src === 'ble' ? '蓝牙实时' : '后台') + '</span>') +
      '<div class="spd-box">' +
        '<div class="spd-num"><b id="spdNum">' + first.v + '</b><em>km/h</em></div>' +
        '<div class="spd-sub" id="spdTag">—</div>' +
      '</div>' +
      '<div class="spd-grid">' +
        '<div class="spd-g"><b id="spdMax">0</b><span>本次最高</span></div>' +
        '<div class="spd-g"><b id="spdAvg">0</b><span>本次平均</span></div>' +
        '<div class="spd-g"><b id="spdVolt">—</b><span>电压 V</span></div>' +
      '</div>' +
      '<div class="spd-bt" id="spdBt">蓝牙：—</div>' +
      '<div class="spd-meta" id="spdMeta">—</div>' +
      '</div>';

    function paint() {
      if (!document.getElementById('spdNum')) { clearTimeout(SPEED_T); return; }
      var r = speedNow(), v = r.v;
      document.getElementById('spdNum').textContent = v;
      document.getElementById('spdSrc').textContent = r.src === 'ble' ? '蓝牙实时' : (r.src === 'ble_none' ? '蓝牙·无车速' : '后台');
      document.getElementById('spdSrc').className = 'spd-src' + (r.src === 'ble' ? ' on' : '');
      if (v !== last) { last = v; same = 0; } else { same++; }
      if (v > max) max = v;
      sum += v; n++;
      document.getElementById('spdMax').textContent = max;
      document.getElementById('spdAvg').textContent = n ? Math.round(sum / n) : 0;
      var volt = r.volt > 0 ? (r.volt > 100 ? (r.volt / 10).toFixed(1) : String(r.volt)) : '—';
      document.getElementById('spdVolt').textContent = volt;
      var tag = document.getElementById('spdTag');
      if (r.src === 'ble_none') tag.textContent = '车机不上报车速（这一帧是 FF）';
      else if (v > 0) tag.textContent = (r.src === 'ble' ? '行驶中 · 蓝牙直读' : '行驶中 · 车机上报');
      else if (r.src !== 'ble') tag.textContent = same >= 4 ? '还没连上车机蓝牙，看的是后台上次快照' : '车没动';
      else tag.textContent = '车没动';
      var m = document.getElementById('spdMeta');
      if (m) m.textContent = (r.src === 'ble' ? '蓝牙每秒读一帧' : '后台每 2.5 秒查一次') +
        ' · 刷新 ' + new Date().toLocaleTimeString().slice(0, 5);
      // 蓝牙诊断：连没连、最后一帧什么时候、原始帧前几位
      var bl = document.getElementById('spdBt');
      if (bl) {
        try {
          var o = (window.AndroidBle && AndroidBle.live) ? JSON.parse(String(AndroidBle.live() || '{}')) : {};
          var linked = Number(o.linked || 0) === 1;
          var at = Number(o.at || 0);
          var raw = String(o.raw || '');
          bl.className = 'spd-bt' + (linked && at ? ' on' : '');
          bl.innerHTML = '蓝牙：' + (linked ? '已连' : '未连') +
            (at ? (' · 最后帧 ' + new Date(at).toLocaleTimeString().slice(0, 8)) : ' · 还没收到状态帧') +
            (o.mileage > 0 ? (' · 车机里程 ' + o.mileage + ' km') : '') +
            (raw ? '<br><span style="font-size:10.5px;opacity:.7;word-break:break-all">' + raw.slice(0, 42) + '…</span>' : '');
        } catch (e) {}
      }
    }

    function loop() {
      if (!document.getElementById('spdNum')) return;
      var src = speedNow().src;
      if (src === 'ble' || src === 'ble_none') { paint(); SPEED_T = setTimeout(loop, 1000); }
      else {
        api.fetchExtras(['203100']).then(paint).catch(paint).then(function () {
          SPEED_T = setTimeout(loop, 2500);
        });
      }
    }
    paint();
    clearTimeout(SPEED_T);
    SPEED_T = setTimeout(loop, 1000);
  }

  // ================= 定时启动（多条；原厂 101050 预约这台车机回 TD0109，做成本机系统闹钟） =================
  var tmEditIdx = -1;

  function timersGet() {
    var arr = [];
    try {
      var a = (window.KCNotify && KCNotify.getTimers) ? JSON.parse(String(KCNotify.getTimers() || '[]')) : [];
      if (Object.prototype.toString.call(a) === '[object Array]') arr = a;
    } catch (e) { arr = []; }
    return arr.map(function (o) {
      return {
        on: Number(o.on) ? 1 : 0,
        hm: String(o.hm || '0740'),
        days: String(o.days || '1234567'),
        temp: Number(o.temp || 24),
        dur: Number(o.dur || 10)
      };
    });
  }
  function timersSave(arr) {
    var s = {};
    try { s = (api.getSession && api.getSession()) || {}; } catch (e) {}
    var out = arr.map(function (o) {
      var r = { on: o.on, hm: o.hm, days: o.days, temp: o.temp, dur: o.dur };
      if (o.ids) r.ids = String(o.ids);
      if (o.srv) r.srv = Number(o.srv);
      if (o.smsg) r.smsg = String(o.smsg);
      if (s.ssk) { r.ssk = s.ssk; r.uid = s.uid || '00000000'; r.tid = (api.curTid && api.curTid()) || s.tid || ''; }
      return r;
    });
    try { if (window.KCNotify && KCNotify.setTimers) KCNotify.setTimers(JSON.stringify(out)); } catch (e) {}
  }
  function timerDaysTxt(d) {
    if (d === '1234567') return '每天';
    if (d === '12345') return '工作日';
    if (d === '67') return '周末';
    return '自选';
  }
  function timerNextTxt() {
    try { return (window.KCNotify && KCNotify.getTimerNext) ? String(KCNotify.getTimerNext() || '') : ''; } catch (e) { return ''; }
  }
  function timerLastTxt() {
    try { return (window.KCNotify && KCNotify.getTimerLast) ? String(KCNotify.getTimerLast() || '') : ''; } catch (e) { return ''; }
  }
  function exactOk() {
    try { return !window.KCNotify || !KCNotify.exactAlarmOk ? true : !!KCNotify.exactAlarmOk(); } catch (e) { return true; }
  }
  function timerRowTxt(o) {
    return '每' + timerDaysTxt(o.days) + ' ' + o.hm.slice(0, 2) + ':' + o.hm.slice(2) +
      ' · 跑 ' + o.dur + ' 分钟后自动熄火';
  }

  function viewTimer() {
    var arr = timersGet();
    var list = arr.map(function (o, i) {
      return '<div class="tm-item' + (o.on ? '' : ' off') + '" data-i="' + i + '">' +
        '<img src="images/icons/clock.png">' +
        '<div class="tm-item-t">' +
          '<div class="tt">' + o.hm.slice(0, 2) + ':' + o.hm.slice(2) + '<em>' + timerDaysTxt(o.days) + '</em></div>' +
          '<div class="ts">' + '跑 ' + o.dur + ' 分钟后自动熄火' + (o.on ? '' : ' · 已关') +
            (o.srv ? ' · 存在服务器上' : '') +
            '</div>' +
        '</div>' +
        '<div class="tm-item-del" data-del="' + i + '">删</div>' +
      '</div>';
    }).join('');

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('定时启动', '') +
      (!exactOk() ? '<div class="tm-warn" id="tmPerm">系统没给「闹钟与提醒」权限，到点可能晚几分钟才触发 · 点这里去开</div>' : '') +
      '<div style="font-size:12px;color:#5f6e85;margin:16px 2px 0">' + (arr.length ? ('已设 ' + arr.length + ' 条' + (timerNextTxt() ? ' · 下次 ' + timerNextTxt() : '')) : '还没设过定时') + '</div>' +
      '<div style="margin-top:10px">' + (list || '<div class="tm-empty">点下面「新增一条」，到点自动启动、开空调、再熄火</div>') + '</div>' +
      '<div id="tmSrv"></div>' +
      '<button class="fz-add" id="tmAdd">+ 新增一条</button>' +
      /* 1.0.1783：用户要能主动查一下服务器上到底定了几条（本机记的和云端可能对不上），
         查到就能逐条删、也能一键清空。 */
      '<button class="fz-add" id="tmQ" style="margin-top:10px;background:#E9F0FF;color:#123C6E">重新查一次服务器</button>' +
      '<div id="tmSrvTip" style="font-size:12px;color:#5f6e85;margin:10px 2px 0">' + (window.tmSrvTipText || '') + '</div>' +
      /* 1.0.1745：用户要求定时页不要出现这种技术提示（“指令没送达”“码170℃”“风量10”这类），
         底部“上次：…”整块去掉。执行记录仍然写在本地，只是不再摆在页面上。 */
      '</div>';

    /* ---- 1.0.1784：服务器上的定时直接并进本机列表一起显示 ----
       用户的原话：点查询只弹一下就没了，看不到到底定了几条。
       所以进页面就自动问一次服务器（101052），云端有、本机没有的自动补进来，
       “已设 N 条”按合并后的数算，一眼就能看清。按钮留着只当手动刷新。 */
    if (!window.tmSrvInflight) {
      window.tmSrvInflight = 1;
      var hh2q = function (v) { return ('0' + String(v == null ? '0' : v)).slice(-2); };
      var wkd = function (w) {
        var v = String(w == null ? '0' : w).replace(/[^0-9]/g, '');
        if (!v || v === '0') return '1234567';
        return v;
      };
      var syncSrv = function (silent) {
        if (!silent) {
          var tb = document.getElementById('tmSrvTip');
          if (tb) tb.textContent = '正在问服务器…';
        }
        Promise.resolve(api.timerList()).then(function (r) {
          var rows = ((r && r.rows) || []);
          var a2 = timersGet();
          var added = 0, linked = 0;
          rows.forEach(function (x) {
            var hm = hh2q(x.hour) + hh2q(x.min);
            var days = wkd(x.week);
            var id = String(x.task_id || '');
            if (!id) return;
            var gk = hm + '|' + days;
            if (window.tmGone && window.tmGone[gk]) {
              try { var gq = api.timerDel(id); if (gq && gq.catch) gq.catch(function () {}); } catch (eg2) {}
              return;
            }
            var hit = null;
            for (var k = 0; k < a2.length; k++) {
              if (String(a2[k].hm) === hm && String(a2[k].days) === days) { hit = a2[k]; break; }
            }
            if (hit) {
              var ids = String(hit.ids || '').split(',').filter(function (z) { return z; });
              if (ids.indexOf(id) < 0) { ids.push(id); hit.ids = ids.join(','); linked++; }
            } else {
              a2.push({ on: 1, hm: hm, days: days, temp: 24, dur: 30, ids: id, srv: 1 });
              added++;
            }
          });
          if (added || linked) { try { timersSave(a2); } catch (e0) {} }
          window.tmSrvTipText = rows.length
            ? ('服务器上 ' + rows.length + ' 条，已并到上面列表' + (added ? '（新增 ' + added + ' 条）' : ''))
            : '服务器上没有定时任务（云端 0 条）';
          window.tmSrvInflight = 0;
          if (added) { try { viewTimer(); } catch (e1) {} return; }
          var tip = document.getElementById('tmSrvTip');
          if (tip) tip.textContent = window.tmSrvTipText;
          if (!silent) wx.showToast({ title: rows.length ? ('服务器 ' + rows.length + ' 条') : '云端 0 条', icon: 'none' });
        }).catch(function (e) {
          window.tmSrvInflight = 0;
          window.tmSrvTipText = '服务器没查通，先看本机的';
          var tip = document.getElementById('tmSrvTip');
          if (tip) tip.textContent = window.tmSrvTipText;
          if (!silent) wx.showToast({ title: '查询失败', icon: 'none' });
        });
      };
      window.tmSrvSync = syncSrv;
      setTimeout(function () { syncSrv(true); }, 60);
      var qb = document.getElementById('tmQ');
      if (qb) qb.addEventListener('click', function () { syncSrv(false); });
    } else {
      var qb2 = document.getElementById('tmQ');
      if (qb2) qb2.addEventListener('click', function () { if (window.tmSrvSync) window.tmSrvSync(false); });
      setTimeout(function () {
        window.tmSrvInflight = 0;
        if (window.tmSrvSync) window.tmSrvSync(true);
      }, 300);
    }

    var pm = document.getElementById('tmPerm');
    if (pm) pm.addEventListener('click', function () { try { KCNotify.askExactAlarm(); } catch (e) {} });
    document.getElementById('tmAdd').addEventListener('click', function () { tmEditIdx = -1; go('timerEdit'); });
    root.querySelectorAll('.tm-item').forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.getAttribute('data-del') !== null) return;
        var ii = Number(el.getAttribute('data-i'));
        var cur = timersGet()[ii] || {};
        if (cur.srv) {
          wx.showModal({
            title: '这条是服务器上的定时',
            content: '想改时间，先点右边「删」把这条删掉，再用「+ 新增一条」重新建，不然会堆成两条。',
            showCancel: false
          });
          return;
        }
        tmEditIdx = ii;
        go('timerEdit');
      });
    });
    root.querySelectorAll('.tm-item-del').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var i = Number(el.getAttribute('data-del'));
        var a2 = timersGet();
        wx.showModal({
          title: '删掉这一条？',
          content: timerRowTxt(a2[i] || {}),
          success: function (r) {
            if (!r.confirm) return;
            var gone = a2[i] || {};
            /* 1.0.1786：用户报了「删要点两次」——真因是删完之后自动同步又把云端那条补回来。
               这里把时间点记进“已删名单”，下次同步看到同一时间点就不再补，并且顺手把云端那条清掉。 */
            try {
              window.tmGone = window.tmGone || {};
              window.tmGone[(String(gone.hm || '') + '|' + String(gone.days || ''))] = Date.now();
            } catch (eg) {}
            var gid = String(gone.ids || gone.task_id || '').split(',').filter(function (x) { return x; });
            a2.splice(i, 1);
            timersSave(a2);
            try { viewTimer(); } catch (e1) {}
            var delIds = function (list) {
              list.forEach(function (id, k) {
                setTimeout(function () {
                  try { var q = api.timerDel(id); if (q && q.catch) q.catch(function () {}); } catch (e2) {}
                }, 300 * k);
              });
            };
            if (gid.length) { delIds(gid); return; }
            // 1.0.1727：本机这条没记云端任务号（早前自动补建留下的），就按时间点去云端找，
            // 一起删掉，免得本机删空了云端还挂着一条，看着像“删了没删掉”。
            try {
              api.timerList().then(function (r) {
                var rows = (r && r.rows) || [];
                var hh = String(gone.hm || '').slice(0, 2), mm = String(gone.hm || '').slice(2, 4);
                var hit = rows.filter(function (x) {
                  var xh = ('0' + String(x.hour == null ? '0' : x.hour)).slice(-2);
                  var xm = ('0' + String(x.min == null ? '0' : x.min)).slice(-2);
                  return xh === hh && xm === mm && x.task_id;
                }).map(function (x) { return String(x.task_id); });
                if (!hit.length) return;
                delIds(hit);
                wx.showToast({ title: '已同时清掉云端 ' + hit.length + ' 条', icon: 'none', duration: 2200 });
              }).catch(function () {});
            } catch (e3) {}
          }
        });
      });
    });

    // 服务器上的预约启动任务（101052）：平台真有任务就在这里列出来，可单条删（101051）
    // 1.0.1786：云端任务已并进主列表，这份重复列表不再渲染（免得同一条出现两遍）。
    (function loadSrv() {
      return;
      var box = document.getElementById('tmSrv');
      if (!box || !api.timerList) return;
      var tried = 0;
      // 1.0.1727：读云端任务偶发空回包，失败自动再试一次，避免明明接了却显示“云端未接”
      function run() {
      api.timerList().then(function (r) {
        var rows = (r && r.rows) || [];
        if (!rows.length) return;
        // 1.0.1724：拿云端真实任务反过来核对本机条目——云端真有这个点钟，就算接上了，
        // 不再因为“按周拆的时候有条失败”就整条显示红色“云端未接”。
        try {
          var lc = timersGet(), chg = false;
          lc.forEach(function (o) {
            if (!o || !o.on || o.srv) return;
            var hh = String(o.hm || '').slice(0, 2), mm = String(o.hm || '').slice(2, 4);
            var hit = rows.some(function (x) {
              var xh = ('0' + String(x.hour == null ? '0' : x.hour)).slice(-2);
              var xm = ('0' + String(x.min == null ? '0' : x.min)).slice(-2);
              return xh === hh && xm === mm;
            });
            if (hit) { o.srv = 1; chg = true; }
          });
          if (chg) { timersSave(lc); try { if (cur === 'timer') viewTimer(); } catch (e9) {} return; }
        } catch (e8) {}
        var wk = { '0': '每天', '12345': '工作日', '67': '周末' };
        // 1.0.1726：云端任务能删，但重复的几十上百条一条条点太费劲，这里给个一键去重
        var hh2 = function (v) { return ('0' + String(v == null ? '0' : v)).slice(-2); };
        if (rows.length > 1) {
          var seen = {}, dups = 0;
          rows.forEach(function (x) {
            var ky = hh2(x.hour) + ':' + hh2(x.min) + ':' + String(x.week == null ? '0' : x.week);
            if (seen[ky]) dups++; else seen[ky] = 1;
          });
          if (dups) {
            var hd = document.createElement('div');
            hd.style.cssText = 'text-align:right;color:#e2502b;font-size:13px;padding:6px 2px';
            hd.textContent = '重复任务 ' + dups + ' 条 · 点这里一键清理';
            hd.addEventListener('click', function () {
              wx.showModal({
                title: '清理重复的云端任务？',
                content: '同一时间只保留一条，多余的 ' + dups + ' 条会从云端删掉（本机设置不动）。',
                success: function (m) {
                  if (!m.confirm) return;
                  var keep = {}, kill = [];
                  rows.forEach(function (x) {
                    var ky = hh2(x.hour) + ':' + hh2(x.min) + ':' + String(x.week == null ? '0' : x.week);
                    if (keep[ky]) { if (x.task_id) kill.push(String(x.task_id)); } else keep[ky] = 1;
                  });
                  if (!kill.length) return;
                  wx.showLoading({ title: '正在清理 0/' + kill.length, mask: true });
                  var n = 0;
                  (function next() {
                    if (n >= kill.length) {
                      wx.hideLoading();
                      wx.showToast({ title: '已清理 ' + kill.length + ' 条', icon: 'none', duration: 2200 });
                      try { viewTimer(); } catch (e) {}
                      return;
                    }
                    var id = kill[n++];
                    try { wx.showLoading({ title: '正在清理 ' + n + '/' + kill.length, mask: true }); } catch (eL) {}
                    var q;
                    try { q = api.timerDel(id); } catch (eD) { q = null; }
                    if (q && q.then) q.then(next, next); else setTimeout(next, 200);
                  })();
                }
              });
            });
            box.parentNode.insertBefore(hd, box);
          }
        }
        /* 1.0.1741：用户要看服务器上的真实记录——把 101052 查到的任务原样列出来，
           有几条显示几条，每条都能单独删。以前这里被清空了，所以定了几个闹钟页面上什么都看不到。 */
        var wkName = function (w) {
          var v = String(w == null ? '0' : w);
          if (v === '0' || v === '') return '每天';
          if (v === '1,2,3,4,5' || v === '12345') return '工作日';
          if (v === '6,7' || v === '67') return '周末';
          return '周' + v.split(/[,，]/).filter(function (x) { return x; }).join('、周');
        };
        var rowsHtml = rows.map(function (x) {
          var id = String(x.task_id || '');
          var hh = ('0' + String(x.hour == null ? '0' : x.hour)).slice(-2);
          var mm = ('0' + String(x.min == null ? '0' : x.min)).slice(-2);
          var en = String(x.enable == null ? '1' : x.enable) !== '0';
          return '<div class="tm-item" style="background:#F1F6F2">' +
            '<img src="images/icons/clock.png">' +
            '<div class="tm-item-t">' +
              '<div class="tt">' + hh + ':' + mm + '<em>' + wkName(x.week) + '</em></div>' +
              '<div class="ts">服务器任务 · ' + (en ? '启用' : '已停用') +
                ' · 编号 ' + (id.length > 6 ? id.slice(-6) : id) + '</div>' +
            '</div>' +
            '<div class="tm-item-del" data-sdel="' + id + '">删</div>' +
          '</div>';
        }).join('');
        box.innerHTML = '<div style="font-size:12px;color:#5f6e85;margin:20px 2px 6px">' +
          '服务器上的定时（' + rows.length + ' 条，来自云端实时查询）</div>' + rowsHtml;
        box.querySelectorAll('[data-sdel]').forEach(function (el) {
          el.addEventListener('click', function (e) {
            e.stopPropagation();
            var id = el.getAttribute('data-sdel');
            var row = rows.filter(function (x) { return String(x.task_id || '') === String(id); })[0] || {};
            var rh = ('0' + String(row.hour == null ? '' : row.hour)).slice(-2);
            var rm = ('0' + String(row.min == null ? '' : row.min)).slice(-2);
            api.timerDel(id).then(function () {
              // 云端 task 删掉了，本机那条的“云端已接”也要跟着撤掉，不然显示对不上
              try {
                var lc = timersGet(), chg = false;
                lc.forEach(function (o) {
                  var oh = String(o.hm || '').slice(0, 2), om = String(o.hm || '').slice(2, 4);
                  if (o.srv && oh === rh && om === rm) { o.srv = 0; chg = true; }
                });
                if (chg) timersSave(lc);
              } catch (e5) {}
              renderCurrent();
            });
          });
        });
      }).catch(function (e1) {
        if (tried++ < 1) { setTimeout(run, 1500); return; }
        // 读不到也要说出来，不能静默什么都不显示（以前就是这个坑）
        try {
          var bx = document.getElementById('tmSrv');
          if (bx) bx.innerHTML = '<div style="font-size:12px;color:#e2502b;margin:20px 2px 0">服务器定时读取失败：' +
            String((e1 && e1.message) || e1 || '网络异常') + '</div>';
        } catch (e2) {}
      });
      }
      run();
    })();
  }

  function viewTimerEdit() {
    var arr = timersGet();
    var isNew = tmEditIdx < 0 || tmEditIdx >= arr.length;
    var o = isNew ? { on: 1, hm: '0740', days: '12345', temp: 24, dur: 10 } : arr[tmEditIdx];
    function chip(k, txt, on) { return '<button class="tm-chip' + (on ? ' on' : '') + '" data-k="' + k + '">' + txt + '</button>'; }

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar(isNew ? '新增定时' : '改定时', '') +
      '<div class="tm-card">' +
        '<div class="tm-row"><span>启用</span><span class="sw"><input type="checkbox" id="tmOn"' + (o.on ? ' checked' : '') + '><span></span></span></div>' +
        '<div class="tm-row"><span>几点</span><input type="time" id="tmTime" class="tm-time" value="' + (o.hm.slice(0, 2) + ':' + o.hm.slice(2)) + '"></div>' +
        '<div class="tm-row"><span>重复</span><div class="tm-chips">' +
          chip('1234567', '每天', o.days === '1234567') +
          chip('12345', '工作日', o.days === '12345') +
          chip('67', '周末', o.days === '67') +
        '</div></div>' +
        /* 1.0.1743：用户要求把“空调 26℃”这一行去掉——原厂预约本身不带温度字段，
           服务器也不认，摆在这里等于承诺一个做不到的事。现在只保留“运行多久然后自动熄火”。 */
        '<div class="tm-row"><span>运行后自动熄火</span><div class="tm-step"><button id="tmDd">−</button><b id="tmDur">' + o.dur + '</b><em>分钟</em><button id="tmDu">＋</button></div></div>' +
      '</div>' +
      '<button class="fz-add" id="tmSave2">保存</button>' +
      (isNew ? '' : '<button class="fz-add tm-test" id="tmTest2">现在试跑这一条</button>') +
      /* 1.0.1744：用户确认这两个测试按钮没用，删掉。
         「全面检测空调」原本传的是数字码（20101010/203180/30318D），走的却是按指令名识别的
         通道，所以每条都回“指令不认识”，从来没真正检测过，留着只会误导。 */
      '</div>';

    var cur = { on: o.on, hm: o.hm, days: o.days, temp: o.temp, dur: o.dur };
    document.getElementById('tmOn').addEventListener('change', function () { cur.on = this.checked ? 1 : 0; });
    document.getElementById('tmTime').addEventListener('change', function () {
      var v = String(this.value || '').replace(':', '');
      if (v.length === 4) cur.hm = v;
    });
    root.querySelectorAll('.tm-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        cur.days = b.getAttribute('data-k');
        root.querySelectorAll('.tm-chip').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
    });
    /* 1.0.1743：温度控件已从页面移除，绑定一并去掉，避免空节点报错 */
    /* 1.0.1785：用户要求加减按钮能长按连续变（按住不动数字自己往上/往下走），
       点一下仍然只变 1。 */
    var tmHoldT = null, tmHoldI = null;
    function tmStepShow() { document.getElementById('tmDur').textContent = cur.dur; }
    function tmBindStep(id, d) {
      var el = document.getElementById(id);
      if (!el) return;
      function apply() {
        cur.dur = Math.max(3, Math.min(40, cur.dur + d));
        tmStepShow();
      }
      function stop() {
        if (tmHoldT) { clearTimeout(tmHoldT); tmHoldT = null; }
        if (tmHoldI) { clearInterval(tmHoldI); tmHoldI = null; }
      }
      el.addEventListener('click', function (e) { e.preventDefault(); apply(); });
      el.addEventListener('touchstart', function () {
        stop();
        tmHoldT = setTimeout(function () {
          tmHoldI = setInterval(apply, 110);
        }, 420);
      }, { passive: true });
      el.addEventListener('touchend', stop);
      el.addEventListener('touchcancel', stop);
      el.addEventListener('mouseleave', stop);
      el.addEventListener('mousedown', function () {
        stop();
        tmHoldT = setTimeout(function () { tmHoldI = setInterval(apply, 110); }, 420);
      });
      el.addEventListener('mouseup', stop);
    }
    tmBindStep('tmDu', 1);
    tmBindStep('tmDd', -1);
    document.getElementById('tmSave2').addEventListener('click', function () {
      var a2 = timersGet();
      if (isNew) a2.push(cur); else a2[tmEditIdx] = cur;
      timersSave(a2);
      /* 1.0.1786：这条时间点是用户自己新存回来的，把“已删名单”里的记录去掉，
         不然同步时会被当成删掉的旧任务、连带把刚建的云端任务也删了。 */
      try {
        if (window.tmGone) delete window.tmGone[String(cur.hm) + '|' + String(cur.days)];
      } catch (eg3) {}
      // 同时提交到服务器任务表（101050）：成功就多一层保障，平台没开通也不影响本机闹钟
      try {
        var oldIds = (!isNew && arr[tmEditIdx] && arr[tmEditIdx].ids) ? String(arr[tmEditIdx].ids).split(',') : [];
        var doSync = api.timerSync || (function (o, olds) { return api.timerAdd ? api.timerAdd(o) : Promise.resolve({ ok: false }); });
        Promise.resolve(doSync(cur, oldIds)).then(function (r) {
          try {
            var a3 = timersGet();
            var idx = isNew ? (a3.length - 1) : tmEditIdx;
            if (a3[idx]) {
              a3[idx].srv = r && r.ok ? 1 : 0;
              if (r && r.task_id) a3[idx].ids = String(r.task_id);
              if (r && r.msg) a3[idx].smsg = String(r.msg);
              timersSave(a3);
            }
            if (cur === 'timer') {} 
          } catch (e2) {}
          try { wx.setStorageSync('kc_tm_srv', JSON.stringify({ ok: r && r.ok ? 1 : 0, at: Math.floor(Date.now() / 1000), code: (r && r.code) || '' })); } catch (e3) {}
          try { if (cur === 'timer') viewTimer(); } catch (e4) {}
        });
      } catch (e1) {}
      wx.showToast({ title: cur.on ? '已保存，到点自动启动' : '已保存（关闭）', icon: 'none', duration: 1800 });
      go('timer');
    });
    var bt = document.getElementById('tmTest2');
    if (bt) bt.addEventListener('click', function () {
      var a2 = timersGet(); a2[tmEditIdx] = cur; timersSave(a2);
      try { if (window.KCNotify && KCNotify.timerTest) KCNotify.timerTest(tmEditIdx); } catch (e) {}
      wx.showToast({ title: '已发试跑，40 秒左右看车', icon: 'none', duration: 2500 });
    });
  }

  // ================= 加油账本（真油耗只能靠“加满两次”算，车机不报油量） =================
  function fuelLog() { try { var a = JSON.parse(wx.getStorageSync('kc_fuel_log') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function fuelSave(a) { try { wx.setStorageSync('kc_fuel_log', JSON.stringify(a.slice(-200))); } catch (e) {} }
  function nowKm() {
    try {
      var d = (api.getStatus().data) || {};
      var k = Number(d.mileage || 0);
      if (k > 0) return Math.round(k);
      var l = api.liveCar() || {};
      k = Number(l.mileage || 0);
      if (k > 0) return Math.round(k);
    } catch (e) {}
    return 0;
  }
  /** 相邻两次加满之间：距离 = 本次里程 - 上次里程，耗油 = 本次升数 */
  function fuelStats() {
    var rows = fuelLog().slice().sort(function (a, b) { return a.km - b.km; });
    var pairs = [];
    for (var i = 1; i < rows.length; i++) {
      var d = rows[i].km - rows[i - 1].km;
      if (d > 1) {
        pairs.push({
          t: rows[i].t, km: rows[i].km, dis: d, L: rows[i].L,
          money: rows[i].money || 0, l100: rows[i].L / d * 100,
          perKm: rows[i].money > 0 ? rows[i].money / d : 0
        });
      }
    }
    var sumL = 0, sumD = 0, sumM = 0;
    pairs.forEach(function (x) { sumL += x.L; sumD += x.dis; sumM += x.money; });
    return {
      rows: rows,
      pairs: pairs,
      last: pairs.length ? pairs[pairs.length - 1] : null,
      avg: sumD > 0 ? (sumL / sumD * 100) : 0,
      perKm: sumD > 0 && sumM > 0 ? (sumM / sumD) : 0,
      totalL: sumL, totalD: sumD, totalM: sumM
    };
  }

  /** 记一次加油的小弹层 */
  function fuelAdd() {
    var st = fuelStats();
    var lastKm = st.rows.length ? st.rows[st.rows.length - 1].km : 0;
    var cur = nowKm();
    var def = cur > lastKm ? cur : lastKm;
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet fz-sheet">' +
      '<div class="sk-t">记录一次加油</div>' +
      '<div class="fz-row"><span>里程表</span><input id="fzKm" class="fz-in" type="number" inputmode="numeric" value="' + (def || '') + '"><em>km</em></div>' +
      '<div class="fz-row"><span>加了</span><input id="fzL" class="fz-in" type="number" inputmode="decimal" placeholder="多少升"><em>L</em></div>' +
      '<div class="fz-row"><span>花了</span><input id="fzM" class="fz-in" type="number" inputmode="decimal" placeholder="选填"><em>元</em></div>' +
      '<div class="fz-price" id="fzPrice">单价 —</div>' +
      '<div class="cf-btns" style="margin-top:12px"><button class="cf-no">取消</button><button class="cf-ok">保存</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) m.remove(); });
    m.querySelector('.cf-no').addEventListener('click', function () { m.remove(); });
    var inL = m.querySelector('#fzL'), inM = m.querySelector('#fzM'), pv = m.querySelector('#fzPrice');
    function priceNow() {
      var L = Number(inL.value || 0), mv = Number(inM.value || 0);
      if (!L || !mv) { pv.textContent = '单价 —'; pv.className = 'fz-price'; return 0; }
      var p = mv / L;
      pv.textContent = '单价 ' + (Math.round(p * 100) / 100) + ' 元/升';
      // 正常油价 4~15 元/升，超出就提醒（升数和金额很可能填反了）
      pv.className = (p < 4 || p > 15) ? 'fz-price bad' : 'fz-price';
      return p;
    }
    inL.addEventListener('input', priceNow);
    inM.addEventListener('input', priceNow);
    priceNow();

    function commit() {
      var km = Math.round(Number(m.querySelector('#fzKm').value || 0));
      var L = Number(inL.value || 0);
      var mv = Number(inM.value || 0);
      if (!km || km <= 0) { wx.showToast({ title: '里程不对', icon: 'none' }); return; }
      if (!L || L <= 0) { wx.showToast({ title: '升数要填', icon: 'none' }); return; }
      if (lastKm && km <= lastKm) { wx.showToast({ title: '里程要比上次大', icon: 'none' }); return; }
      var a = fuelLog();
      a.push({ t: Date.now(), km: km, L: Math.round(L * 100) / 100, money: Math.round(mv * 100) / 100 });
      fuelSave(a);
      m.remove();
      wx.showToast({ title: '已记一笔', icon: 'success' });
      viewFuel();
    }

    m.querySelector('.cf-ok').addEventListener('click', function () {
      var L = Number(inL.value || 0), mv = Number(inM.value || 0);
      var p = L > 0 && mv > 0 ? mv / L : 0;
      if (p > 0 && (p < 4 || p > 15)) {
        wx.showModal({
          title: '单价不对劲',
          content: '算出来 ' + (Math.round(p * 100) / 100) + ' 元/升，正常油价大概 6~9 元。是不是升数和金额填反了？',
          confirmText: '填反了', cancelText: '就这样存',
          success: function (r) {
            if (r.confirm) {
              // 一键对调
              var t1 = inL.value; inL.value = inM.value; inM.value = t1;
              priceNow();
              return;
            }
            commit();
          }
        });
        return;
      }
      commit();
    });
  }

  function viewFuel() {
    var st = fuelStats();
    function f1(x) { return (Math.round(x * 10) / 10); }
    function f2(x) { return (Math.round(x * 100) / 100); }
    var head = '';
    if (st.last) {
      head = '<div class="fz-hero"><div class="fz-hero-k">最近一箱</div>' +
        '<div class="fz-hero-v">' + f1(st.last.l100) + '<em>L / 100km</em></div>' +
        '<div class="fz-hero-s">跑了 ' + st.last.dis + ' km · 加 ' + st.last.L + ' L' +
          (st.last.perKm > 0 ? (' · 每公里 ' + f2(st.last.perKm) + ' 元') : '') + '</div>' +
        '<div class="fz-hero-s2">' + (function () {
          var rows = st.rows, n = rows.length;
          if (n < 2) return '';
          var a = rows[n - 1], b = rows[n - 2];
          var days = Math.max(0, Math.round((a.t - b.t) / 86400000));
          var out = '这次距上次 ' + days + ' 天 · ' + (a.km - b.km) + ' km';
          var pa = a.money > 0 && a.L > 0 ? a.money / a.L : 0;
          var pb = b.money > 0 && b.L > 0 ? b.money / b.L : 0;
          if (pa > 0) {
            out += ' · ' + f2(pa) + ' 元/升';
            if (pb > 0) {
              var dd = Math.round((pa - pb) * 100) / 100;
              if (Math.abs(dd) >= 0.01) out += (dd > 0 ? ' ↑' : ' ↓') + Math.abs(dd);
            }
          }
          return out;
        })() + '</div></div>' +
        '<div class="trip-grid">' +
          '<div class="trip-g"><b>' + f1(st.avg) + '</b><span>平均 L/100km</span></div>' +
          '<div class="trip-g"><b>' + (st.perKm > 0 ? f2(st.perKm) : '—') + '</b><span>每公里 元</span></div>' +
          '<div class="trip-g"><b>' + st.rows.length + '</b><span>次加油</span></div>' +
        '</div>';
    } else if (st.rows.length === 1) {
      head = '<div class="fz-hero"><div class="fz-hero-k">已记 1 次</div>' +
        '<div class="fz-hero-v">—</div><div class="fz-hero-s">再加满一次就能算出这一箱的真实油耗</div></div>';
    } else {
      head = '<div class="fz-hero"><div class="fz-hero-k">还没有记录</div>' +
        '<div class="fz-hero-v">—</div><div class="fz-hero-s">每次加满记一笔，第二笔就能出真油耗</div></div>';
    }

    // 原始加油记录（每一次都列出来，只有一次也看得到）
    var list = '';
    if (st.rows.length) {
      list += '<div class="fz-h">加油记录（' + st.rows.length + ' 次）</div>';
      st.rows.slice().reverse().forEach(function (x, idx) {
        var d = new Date(x.t);
        var ds = (d.getMonth() + 1) + '月' + d.getDate() + '日';
        var realIdx = st.rows.length - 1 - idx;
        var prev = realIdx > 0 ? st.rows[realIdx - 1] : null;
        var gap = '';
        if (prev) {
          var days = Math.max(0, Math.round((x.t - prev.t) / 86400000));
          gap = '距上次 ' + days + ' 天 · ' + (x.km - prev.km) + ' km';
        } else {
          gap = '第一次记录';
        }
        var price = x.money > 0 && x.L > 0 ? (x.money / x.L) : 0;
        var pTxt = price > 0 ? (' · ' + (Math.round(price * 100) / 100) + ' 元/升') : '';
        if (price > 0 && prev) {
          var pPrev = prev.money > 0 && prev.L > 0 ? (prev.money / prev.L) : 0;
          if (pPrev > 0) {
            var dd = Math.round((price - pPrev) * 100) / 100;
            if (Math.abs(dd) >= 0.01) pTxt += ' ' + (dd > 0 ? '↑' : '↓') + Math.abs(dd);
          }
        }
        list += '<div class="fz-item" data-i="' + realIdx + '"><div class="fz-l"><div class="fz-d">' + ds +
          ' · ' + x.km + ' km</div>' +
          '<div class="fz-m">加 ' + x.L + ' L' + (x.money > 0 ? (' · ' + x.money + ' 元') : '') + pTxt + '</div>' +
          '<div class="fz-gap">' + gap + '</div></div>' +
          '<div class="fz-r">' + (idx === 0 ? '<em>最近一次</em>' : '') + '</div></div>';
      });
    }
    // 每箱油耗（两次加满之间才有的真数据）
    if (st.pairs.length) {
      list += '<div class="fz-h">每箱油耗</div>';
      st.pairs.slice().reverse().forEach(function (x) {
        var d = new Date(x.t);
        var ds = (d.getMonth() + 1) + '月' + d.getDate() + '日';
        list += '<div class="fz-item"><div class="fz-l"><div class="fz-d">' + ds + '</div>' +
          '<div class="fz-m">' + x.dis + ' km · ' + x.L + ' L' +
          (x.perKm > 0 ? (' · ' + f2(x.perKm) + ' 元/km') : '') + '</div></div>' +
          '<div class="fz-r"><b>' + f1(x.l100) + '</b><em>L/100</em></div></div>';
      });
    }

    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('加油账本', '') + head +
      '<button class="fz-add" id="fzAdd">＋ 记录一次加油</button>' +
      list +
      '</div>';
    document.getElementById('fzAdd').addEventListener('click', function () { fuelAdd(); });
    // 点一条加油记录：可以删掉（记错了能自己清）
    root.querySelectorAll('.fz-item[data-i]').forEach(function (el) {
      el.addEventListener('click', function () {
        var i = Number(el.getAttribute('data-i'));
        var a = fuelLog().slice().sort(function (x, y) { return x.km - y.km; });
        wx.showModal({
          title: '删除这条记录？', content: '删掉后这条不算进油耗。',
          confirmText: '删除', cancelText: '取消',
          success: function (r) {
            if (!r.confirm) return;
            a.splice(i, 1);
            fuelSave(a);
            wx.showToast({ title: '已删除', icon: 'success' });
            viewFuel();
          }
        });
      });
    });
  }

  // ================= 安全设置：照原厂 widget.usr.loginMenu + usr.drawMenu 移植 =================
  // 原厂规则：手势密码（9 宫格）与指纹/人脸二选一，开一个自动关另一个
  function sgOn() { try { return wx.getStorageSync('kc_safe_gest') === '1'; } catch (e) { return false; } }
  function sgPat() { try { return String(wx.getStorageSync('kc_pattern') || ''); } catch (e) { return ''; } }
  function sgSave(on, pat) {
    try {
      if (on) { wx.setStorageSync('kc_safe_gest', '1'); if (pat !== undefined) wx.setStorageSync('kc_pattern', pat || ''); oldLockClear(); }
      else wx.setStorageSync('kc_safe_gest', '0');
    } catch (e) {}
    try { if (window.AndroidUi && AndroidUi.safeLock) AndroidUi.safeLock((sgOn() || bioOn()) ? '1' : '0'); } catch (eSL) {}
  }
  function bioOn() { try { return wx.getStorageSync('kc_safe_bio') === '1'; } catch (e) { return false; } }
  function bioSave(on) {
    try { wx.setStorageSync('kc_safe_bio', on ? '1' : '0'); if (on) oldLockClear(); } catch (e) {}
    try { if (window.AndroidUi && AndroidUi.safeLock) AndroidUi.safeLock((sgOn() || bioOn()) ? '1' : '0'); } catch (eSB) {}
  }
  /** 旧的 4 位数字锁（1.0.1515 那版留下的）：只在有设置时才处理，新的手势/指纹一开就自动清掉 */
  function oldLockOn() { try { return wx.getStorageSync('kc_lock') === '1' && String(wx.getStorageSync('kc_lock_pin') || '').length === 4; } catch (e) { return false; } }
  function oldLockClear() { try { wx.setStorageSync('kc_lock', '0'); wx.setStorageSync('kc_lock_pin', ''); } catch (e) {} }
  function sgRelock() { var m = 0; try { m = Number(wx.getStorageSync('kc_safe_relock') || 0); } catch (e) { m = 0; } return m > 0 ? m : 1; }
  function pat2str(a) { return a.join(','); }

  /** 9 宫格手势输入（原厂 LockPatternView 同款：点序编号 = 行*3+列） */
  function patPad(host, cb) {
    host.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'sg-wrap';
    var cv = document.createElement('canvas');
    cv.className = 'sg-cv';
    var dots = document.createElement('div');
    dots.className = 'sg-dots';
    for (var i = 0; i < 9; i++) { dots.appendChild(document.createElement('i')); }
    wrap.appendChild(cv);
    wrap.appendChild(dots);
    host.appendChild(wrap);
    var seq = [], drawing = false, cur = null;
    function cents() {
      var r = wrap.getBoundingClientRect(), out = [];
      for (var i = 0; i < 9; i++) {
        var row = Math.floor(i / 3), col = i % 3;
        out.push({ x: r.width * (col / 3 + 1 / 6), y: r.height * (row / 3 + 1 / 6) });
      }
      return out;
    }
    function paint() {
      var r = wrap.getBoundingClientRect();
      var dpr = window.devicePixelRatio || 1;
      cv.width = Math.max(1, Math.round(r.width * dpr));
      cv.height = Math.max(1, Math.round(r.height * dpr));
      cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
      var g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, r.width, r.height);
      var cs = cents();
      if (seq.length) {
        g.strokeStyle = 'rgba(79,139,255,.8)'; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(cs[seq[0]].x, cs[seq[0]].y);
        for (var i = 1; i < seq.length; i++) g.lineTo(cs[seq[i]].x, cs[seq[i]].y);
        if (cur) g.lineTo(cur.x, cur.y);
        g.stroke();
      }
      for (var k = 0; k < 9; k++) dots.children[k].className = seq.indexOf(k) >= 0 ? 'on' : '';
    }
    function pos(e) {
      var r = wrap.getBoundingClientRect();
      var t = (e.touches && e.touches.length) ? e.touches[0] : e;
      return { x: t.clientX - r.left, y: t.clientY - r.top };
    }
    function hit(e) {
      var p = pos(e), cs = cents(), best = -1, bd = 1e9;
      cs.forEach(function (c, i) {
        var dx = p.x - c.x, dy = p.y - c.y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      });
      cur = p;
      if (best >= 0 && bd <= 46 * 46 && seq.indexOf(best) < 0) seq.push(best);
      paint();
    }
    function down(e) { e.preventDefault(); drawing = true; seq = []; hit(e); }
    function move(e) { if (!drawing) return; e.preventDefault(); hit(e); }
    function up() {
      if (!drawing) return;
      drawing = false;
      var s2 = seq.slice();
      seq = []; cur = null; paint();
      if (s2.length) cb(s2);
    }
    wrap.addEventListener('touchstart', down, { passive: false });
    wrap.addEventListener('touchmove', move, { passive: false });
    wrap.addEventListener('touchend', up);
    wrap.addEventListener('touchcancel', up);
    wrap.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    setTimeout(paint, 40);
  }

  /** 手势设置/校验弹层：mode = set | check | reset */
  function patDialog(mode, done) {
    var m = document.createElement('div');
    m.className = 'sk-mask';
    m.innerHTML = '<div class="sk-sheet sg-sheet">' +
      '<div class="sk-t" id="sgT">' + (mode === 'reset' ? '修改手势密码' : (mode === 'check' ? '验证手势密码' : '设置手势密码')) + '</div>' +
      '<div class="sg-tip" id="sgTip">' + (mode === 'check' ? '画出原来的手势' : '连接至少 4 个点') + '</div>' +
      '<div id="sgPad"></div>' +
      '<div class="cf-btns" style="margin-top:12px"><button class="cf-no">取消</button></div></div>';
    document.body.appendChild(m);
    var first = '', tip = m.querySelector('#sgTip'), ttl = m.querySelector('#sgT');
    var closed = false;
    function finish(ok, str) { if (closed) return; closed = true; m.remove(); if (done) done(ok, str); }
    patPad(m.querySelector('#sgPad'), function (arr) {
      var str = pat2str(arr);
      if (mode === 'check') {
        if (str === sgPat()) finish(true, str);
        else { tip.textContent = '手势不对，再试一次'; tip.classList.add('bad'); }
        return;
      }
      if (arr.length < 4) { tip.textContent = '连接至少 4 个点'; tip.classList.add('bad'); return; }
      if (!first) {
        first = str; ttl.textContent = '再画一次'; tip.textContent = '再画一遍确认'; tip.classList.remove('bad');
        return;
      }
      if (str !== first) {
        first = ''; ttl.textContent = '设置手势密码'; tip.textContent = '两次不一样，重新画'; tip.classList.add('bad');
        return;
      }
      finish(true, str);
    });
    m.querySelector('.cf-no').addEventListener('click', function () { finish(false); });
    m.addEventListener('click', function (ev) { if (ev.target === m) finish(false); });
  }

  /** 应用内验证浮层：手势 + 指纹按钮都在自己界面里，取消就停在原地，绝不会跳到别处 */
  function authOverlay(opts) {
    opts = opts || {};
    try { if (window.AndroidUi && AndroidUi.hideNative) AndroidUi.hideNative(); } catch (eH) {}
    var hasG = sgOn() && sgPat().split(',').length >= 4;
    var hasB = bioOn() && bioCan();
    var m = document.createElement('div');
    m.className = 'sglock';
    m.innerHTML = '<div class="sglock-t">' + esc(opts.title || '解锁智谷车联') + '</div>' +
      '<div class="sglock-s">' + (hasG ? '画出手势密码' : (hasB ? '按下面的指纹按钮验证' : '')) + '</div>' +
      (hasG ? '<div id="sgPad3" class="sglock-pad"></div>' : '') +
      '<div class="sglock-err" id="sgErr3"></div>' +
      (hasB ? '<div class="sglock-bio" id="sgBio3">使用指纹 / 锁屏密码</div>' : '') +
      (opts.cancel ? '<div class="sglock-cancel" id="sgCancel">取消</div>' : '');
    document.body.appendChild(m);
    var closed = false;
    function close(ok) {
      if (closed) return;
      closed = true;
      window.__sgAuthOk = null;
      m.remove();
      if (ok) {
        try {
          if (window.AndroidUi && AndroidUi.openNative && AndroidUi.nativeWasOn && AndroidUi.nativeWasOn()) AndroidUi.openNative();
        } catch (eR) {}
        if (opts.onOk) opts.onOk();
      } else if (opts.onCancel) opts.onCancel();
    }
    window.__sgAuthOk = close;
    if (hasG) {
      var err = m.querySelector('#sgErr3');
      patPad(m.querySelector('#sgPad3'), function (arr) {
        if (pat2str(arr) === sgPat()) { close(true); return; }
        if (err) {
          err.textContent = '手势不对';
          setTimeout(function () { if (err) err.textContent = ''; }, 1200);
        }
        try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
      });
    }
    var bb = m.querySelector('#sgBio3');
    if (bb) bb.addEventListener('click', function () {
      window.__sgBioBack = function (ok) { if (ok) close(true); else wx.showToast({ title: '没验证通过', icon: 'none' }); };
      try { AndroidBio.verify('验证身份', 'bio'); } catch (e) { wx.showToast({ title: '这台手机用不了指纹', icon: 'none' }); }
    });
    var cc = m.querySelector('#sgCancel');
    if (cc) cc.addEventListener('click', function () { close(false); });
    if (!hasG && hasB && opts.autoBio !== false) {
      window.__sgBioBack = function (ok) { if (ok) close(true); };
      setTimeout(function () { try { AndroidBio.verify('验证身份', 'bio'); } catch (e) {} }, 180);
    }
    return m;
  }

  /** 进安全设置页要过一道验证：已开指纹/手势就先验，取消就停在账户管理页，不跳主页 */
  function safeOpen() {
    var needB = bioOn() && bioCan();
    var needG = sgOn() && sgPat().split(',').length >= 4;
    if (!needB && !needG) { go('safe'); return; }
    authOverlay({
      title: '进入安全设置',
      cancel: true,
      onOk: function () { go('safe'); },
      onCancel: function () { go('account', { noStack: true }); }
    });
  }

  /** 安全设置页（原厂五项：手势密码 / 验证 / 修改 / 指纹 / 绑定手机） */
  function viewSafe() {
    var acct = '';
    try { acct = wx.getStorageSync('kc_last_account') || ''; } catch (e) {}
    var masked = acct ? String(acct).replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2') : '—';
    var bioOk = bioCan();
    root.innerHTML = '<div class="page"><div class="safe-top"></div>' +
      topbar('安全设置', '') +
      '<div class="rows" style="margin-top:14px">' +
        '<label class="swrow"><img src="images/icons/gear.png">' +
          '<div><div class="t">手势密码</div><div class="s">' + (sgOn() ? ('已开启 · ' + sgRelock() + ' 分钟没操作要解锁') : '关：打开 App 直接进') + '</div></div>' +
          '<span class="sw"><input type="checkbox" id="swGest"' + (sgOn() ? ' checked' : '') + '><span></span></span></label>' +
        (sgOn() ? ('<div class="swrow" id="sgCheck"><img src="images/icons/gear.png"><div><div class="t">验证手势密码</div>' +
          '<div class="s">先验证一次，确认是本人</div></div><div class="chev">›</div></div>' +
          '<div class="swrow" id="sgReset"><img src="images/icons/gear.png"><div><div class="t">修改手势密码</div>' +
          '<div class="s">先验证原来的手势</div></div><div class="chev">›</div></div>') : '') +
      '</div>' +
      '<div class="rows" style="margin-top:12px">' +
        '<label class="swrow"><img src="images/icons/fingerprint_icon.png">' +
          '<div><div class="t">指纹 / 人脸打开</div><div class="s">' +
            (bioOk ? (bioOn() ? '已开启 · 用手机指纹或锁屏密码解锁' : '关：打开 App 直接进') : '这台手机没录指纹或没设锁屏密码') +
          '</div></div>' +
          '<span class="sw"><input type="checkbox" id="swBio"' + (bioOn() ? ' checked' : '') + (bioOk ? '' : ' disabled') + '><span></span></span></label>' +
      '</div>' +
      (oldLockOn() ? ('<div class="rows" style="margin-top:12px">' +
        '<label class="swrow"><img src="images/icons/gear.png">' +
          '<div><div class="t">数字密码锁（旧版）</div><div class="s">之前设的 4 位数字，关掉就只用手势或指纹</div></div>' +
          '<span class="sw"><input type="checkbox" id="swOld" checked><span></span></span></label>' +
      '</div>') : '') +
      '<div class="rows" style="margin-top:12px">' +
        '<div class="swrow"><img src="images/icons/gear.png">' +
          '<div><div class="t">绑定手机</div><div class="s">' + esc(masked) + ' · 当前登录账号</div></div>' +
          '<div class="chev" style="opacity:.35">›</div></div>' +
      '</div>' +
      '</div>';

    var g = document.getElementById('swGest');
    if (g) g.addEventListener('change', function () {
      if (!g.checked) {
        patDialog('check', function (ok) {
          if (!ok) return;
          sgSave(false, '');
          wx.showToast({ title: '已关闭', icon: 'success' });
          viewSafe();
        });
        return;
      }
      var doSet = function () {
        patDialog('set', function (ok, str) {
          if (!ok) return;
          bioSave(false);
          sgSave(true, str);
          wx.showToast({ title: '手势密码已开启', icon: 'success' });
          viewSafe();
        });
      };
      if (bioOn()) {
        wx.showModal({
          title: '提示', content: '继续开启手势密码，将关闭指纹解锁。',
          confirmText: '确认', cancelText: '取消',
          success: function (r) { if (r.confirm) doSet(); }
        });
      } else doSet();
    });

    var b = document.getElementById('swBio');
    if (b) b.addEventListener('change', function () {
      if (!bioOk) {
        wx.showToast({ title: '这台手机没有可用的指纹', icon: 'none' });
        return;
      }
      if (!b.checked) {
        if (sgOn()) {
          patDialog('check', function (ok) { if (ok) { bioSave(false); viewSafe(); } });
        } else { bioSave(false); viewSafe(); }
        return;
      }
      var arm = function () {
        window.__bioSafeOn = function (ok, msg) {
          if (!ok) {
            var bx = document.getElementById('swBio');
            if (bx) bx.checked = false;
            if (msg && String(msg).indexOf('取消') < 0) wx.showToast({ title: String(msg), icon: 'none' });
            else wx.showToast({ title: '没验证通过，没开启', icon: 'none' });
            return;
          }
          if (sgOn()) sgSave(false, '');
          bioSave(true);
          wx.showToast({ title: '指纹解锁已开启', icon: 'success' });
          viewSafe();
        };
        try { AndroidBio.verify('验证指纹后再开启', 'bio'); } catch (e) {}
      };
      if (sgOn()) {
        wx.showModal({
          title: '提示', content: '继续开启指纹解锁，将关闭手势密码。',
          confirmText: '确认', cancelText: '取消',
          success: function (r) { if (r.confirm) arm(); }
        });
      } else arm();
    });

    var so = document.getElementById('swOld');
    if (so) so.addEventListener('change', function () {
      if (so.checked) return;
      lkAskPin('关闭数字密码', '先输一次现在的 4 位密码', function (v) {
        if (v === null) { so.checked = true; return; }
        if (v !== lkPin()) { wx.showToast({ title: '密码不对', icon: 'none' }); so.checked = true; return; }
        oldLockClear();
        wx.showToast({ title: '已关掉数字密码', icon: 'success' });
        viewSafe();
      });
    });

    var c1 = document.getElementById('sgCheck');
    if (c1) c1.addEventListener('click', function () {
      patDialog('check', function (ok) { if (ok) wx.showToast({ title: '验证通过', icon: 'success' }); });
    });
    var c2 = document.getElementById('sgReset');
    if (c2) c2.addEventListener('click', function () {
      patDialog('check', function (ok) {
        if (!ok) return;
        patDialog('set', function (ok2, str) {
          if (!ok2) return;
          sgSave(true, str);
          wx.showToast({ title: '手势已修改', icon: 'success' });
          viewSafe();
        });
      });
    });
  }

  // 锁屏：手势 / 指纹，冷启动和后台超过 N 分钟回来都要过
  var _safeHide = 0, _safeShown = false;
  function safeLock() {
    if (_safeShown) return;
    try { if (!api.hasSession() || api.isKicked()) return; } catch (e) { return; }
    var hasG = sgOn() && sgPat().split(',').length >= 4;
    var hasB = bioOn() && bioCan();
    if (!hasG && !hasB) return;
    _safeShown = true;
    authOverlay({
      title: '解锁智谷车联',
      cancel: false,
      onOk: function () { _safeShown = false; _safeHide = 0; },
      onCancel: function () { _safeShown = false; }
    });
  }

  (function safeInit() {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { _safeHide = Date.now(); return; }
      if (_safeHide && Date.now() - _safeHide >= sgRelock() * 60000) safeLock();
    });
    try { safeLock(); } catch (e0) {}
  })();

  /* 1.0.1780：无钥匙进入默认开启（用户要求）。
     以前新装/清除数据重新登录后，这一项是关的，用户不去那页手动打开就完全不会自动开关锁。
     只在“从来没存过值”的时候打开，用户自己关过的照旧尊重，不会强开。 */
  function pkeDefaultOn() {
    try {
      /* 判据：用户从来没有亲手动过这个开关（没有 kc_pke_user 标记）就按默认开。
         这样老版本升上来的也一次到位，而他自己关过的不会被强行打开。 */
      var touched = null;
      try { touched = localStorage.getItem('kc_kc_pke_user'); } catch (e1) { touched = null; }
      if (touched === null) {
        cfgSet('kc_pke', '1');
        cfgSet('kc_pke_pending', '1');    // 连上车机后自动把 btpke=1 推给车机
      }
    } catch (e2) {}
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
  // 一次性清掉已下线功能留下的本地数据（摇一摇、蓝牙开关/振动/配对、PKE 参数）
  try {
    ['kc_bt_sw', 'kc_bt_vib',
     'kc_paired_at', 'kc_pke_unlock_old', 'kc_pke_lock_old', 'kc_pke_on'].forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
      try { localStorage.removeItem('kc_' + k.replace(/^kc_/, '')); } catch (e) {}
    });
  } catch (e) {}
  pkeDefaultOn();
  api.loadStorage();
  // 被别的设备登过：在线时立刻弹提示；冷启动时若上次已被踢，也补一次提示
  try { api.onKicked(function () { kickSay(); }); } catch (eK) {}
  if (api.isKicked()) setTimeout(function () { kickSay(); }, 600);
  try { safeLock(); } catch (eL0) {}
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
