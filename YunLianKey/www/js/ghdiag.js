/* 外壳自检：只在被原生壳（第三方控车壳一类）加载、带 __GH 参数时启用。
   右下角一个小点，点开能看到：渠道、会话、网关、最近几次请求的状态码和回包片段。
   目的是"哪里空"能直接截图定位，不用靠猜。独立运行（我们自己的 App）时完全不生效。 */
(function () {
  if (!window.__GH) return;
  var LOG = window.__DIAG = [];
  var MAX = 8;

  function push(o) {
    try {
      LOG.push(o);
      if (LOG.length > MAX) LOG.shift();
    } catch (e) {}
  }

  /* XHR 全量记账：我们的网页在没有原生桥时会退到 XHR 直连，这里能看到真实结果 */
  try {
    var open = XMLHttpRequest.prototype.open;
    var send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) {
      this.__d = { m: m, u: String(u || ''), t: Date.now() };
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (b) {
      var x = this, d = x.__d || {};
      d.bodyLen = (b && b.length) || 0;
      x.addEventListener('loadend', function () {
        d.status = x.status;
        d.text = String(x.responseText || '').slice(0, 120);
        d.ms = Date.now() - (d.t || Date.now());
        push(d);
      });
      return send.apply(this, arguments);
    };
  } catch (e) {}

  function has(n) {
    try { return !!(window[n] && typeof window[n] === 'object'); } catch (e) { return false; }
  }

  function panel() {
    var g = window.__GH || {};
    var rows = [];
    rows.push('渠道 dis：' + (g.dis || '—'));
    rows.push('登录票据 ssk：' + (g.ssk ? ('有（' + g.ssk.length + ' 位）') : '没有'));
    rows.push('用户号 uid：' + (g.uid || '—') + '　设备 tid：' + (g.tid || '—'));
    rows.push('网关：' + (g.base || '—'));
    rows.push('原生桥：蓝牙 ' + (has('AndroidBle') ? '有' : '无') +
      '／界面 ' + (has('AndroidUi') ? '有' : '无') +
      '／通知 ' + (has('KCNotify') ? '有' : '无'));
    rows.push('本机登录态：' + (function () {
      try {
        var s = JSON.parse(localStorage.getItem('kc_session') || '{}');
        return s && s.ssk ? '有' : '无';
      } catch (e) { return '读不到'; }
    })());
    rows.push('最近请求：');
    var arr = LOG.slice(-6);
    if (!arr.length) rows.push('　（还没有发过请求）');
    arr.forEach(function (o, i) {
      var u = String(o.u || '').replace(/^https?:\/\//, '');
      if (u.length > 46) u = u.slice(0, 46) + '…';
      rows.push('　' + (i + 1) + '. ' + (o.status || '?') + ' · ' + (o.ms || 0) + 'ms · ' + u);
      if (o.text) rows.push('　　 ' + String(o.text).replace(/\s+/g, ' ').slice(0, 70));
    });
    return rows.join('<br>');
  }

  function boot() {
    var dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;right:6px;bottom:120px;width:14px;height:14px;border-radius:50%;' +
      'background:rgba(46,199,201,.75);z-index:2147483647;box-shadow:0 0 6px rgba(0,0,0,.35)';
    var box = document.createElement('div');
    box.style.cssText = 'display:none;position:fixed;left:8px;right:8px;bottom:150px;max-height:52vh;overflow:auto;' +
      'background:#111;color:#eee;font:12px/1.55 -apple-system,monospace;padding:12px 14px;border-radius:12px;' +
      'z-index:2147483646;box-shadow:0 8px 24px rgba(0,0,0,.45)';
    var close = document.createElement('div');
    close.textContent = '关闭';
    close.style.cssText = 'margin-top:8px;text-align:right;color:#4cd0d2';
    box.appendChild(close);
    dot.addEventListener('click', function () {
      var on = box.style.display === 'block';
      if (on) { box.style.display = 'none'; return; }
      box.innerHTML = panel();
      box.appendChild(close);
      box.style.display = 'block';
    });
    close.addEventListener('click', function () { box.style.display = 'none'; });
    document.body.appendChild(box);
    document.body.appendChild(dot);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();