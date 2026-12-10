/* 微信小程序 API 的网页版替身（只实现这个工程用得到的部分）
   蓝牙部分转发给 APK 注入的原生桥 AndroidBle。 */
(function () {
  'use strict';

  var WAIT = {};
  var SEQ = 0;

  /* 跑在哪个壳里：iOS 的 WKWebView 与安卓 APK 共用这套网页，
     平台必须如实上报，否则 bundle.js 会按安卓去走“MAC 直连 / 系统配对 / 配对表”，
     iOS 上这三样都不存在，蓝牙一连就废。 */
  var IS_IOS = (function () {
    try {
      var ua = String(navigator.userAgent || '');
      if (/iPad|iPhone|iPod/.test(ua)) return true;
      if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
    } catch (e) {}
    return false;
  })();

  /* 原生 YZ 通道（yzStart/yzCmd/yzExec…）只有安卓壳实现。
     iOS 壳没有这些 action，挂出来会被 connect() 当成“原生接管”，
     直接报“未知操作 yzStart”，整条蓝牙链路连不上。 */
  var NATIVE_YZ = !(IS_IOS || (window.AndroidBle && window.AndroidBle.yzSupported === false));

  /* iOS 原生 HTTP 桥：WKWebView 里 file:// 页面直接请求 https 会被跨域拦，
     这里交给 Swift 用 URLSession 去请求，结果再回填给 JS。 */
  var IOS_SEQ = 0;
  var IOS_WAIT = {};
  window.__iosHttpDone = function (id, status, text) {
    var cb = IOS_WAIT[id];
    if (!cb) return;
    delete IOS_WAIT[id];
    cb(status, text);
  };
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.iosHttp) {
    window.iosHttpRequest = function (method, url, headers, body, cb) {
      var id = String(++IOS_SEQ);
      IOS_WAIT[id] = cb;
      window.webkit.messageHandlers.iosHttp.postMessage({
        id: id, method: method, url: url, headers: headers || {}, body: body || null
      });
    };
  }

  window.__blecb = function (id, ok, data) {
    var o = WAIT[id];
    if (!o) return;
    delete WAIT[id];
    var d = data;
    if (typeof data === 'string') {
      try { d = JSON.parse(data); } catch (e) { d = data; }
    }
    if (ok) {
      o.success && o.success(d);
      o.complete && o.complete(d);
    } else {
      var err = { errMsg: (d && (d.errMsg || d.message)) || String(d) };
      o.fail && o.fail(err);
      o.complete && o.complete(err);
    }
  };

  var EV = {};
  window.__bleev = function (type, o) {
    var fns = EV[type];
    if (!fns) return;
    fns.forEach(function (f) { try { f(o); } catch (e) {} });
  };
  function on(type, fn) {
    (EV[type] = EV[type] || []).push(fn);
  }
  // iOS 壳：系统蓝牙一关，原生立刻报 adapter 不可用 + 断开，这里无条件把网页的连接状态清掉
  on('adapter', function (o) {
    if (!o || o.available === false || o.enabled === false) {
      wx.__connected = false;
      try { if (window.__kcLinkLost) window.__kcLinkLost(); } catch (e) {}
    }
  });
  on('state', function (o) {
    if (!o || o.connected) return;
    wx.__connected = false;
    try { if (window.__kcLinkLost) window.__kcLinkLost(); } catch (e) {}
  });

  function ble(action, arg) {
    return new Promise(function (res, rej) {
      if (!window.AndroidBle) { rej(new Error('当前不是 APK 环境，蓝牙用不了')); return; }
      var id = 'c' + (++SEQ);
      WAIT[id] = { success: res, fail: rej };
      try { window.AndroidBle.call(action, JSON.stringify(arg || {}), id); }
      catch (e) { delete WAIT[id]; rej(e); }
    });
  }

  /** 系统蓝牙配对（原厂 303457 之后由手机发起配对） */
  window.__bondDevice = function (deviceId, pin) { return ble('bond', { deviceId: deviceId, pin: pin || '' }); };
  window.__bondState = function (deviceId) { return ble('bondState', { deviceId: deviceId }); };
  /** 系统蓝牙里已配对的设备列表（判断车机有没有真的落进系统层）
      iOS 没有这个概念（BLE 不落系统配对表），给个空表兜底，别让调用方拿到 reject */
  window.__bondedList = NATIVE_YZ
    ? function () { return ble('bondedList', {}); }
    : function () { return Promise.resolve({ list: [] }); };
  /** 蓝牙总开关落到原生（原生那层以前看不见这个开关，关了还在后台重连） */
  window.__btSwitch = NATIVE_YZ
    ? function (on) { return ble('btSwitch', { on: !!on }); }
    : function () { return Promise.resolve({ ok: true }); };
  window.__unpairDevice = function (deviceId) { return ble('unpair', { deviceId: deviceId }); };
  /** 原生 YZ 通道：连上→发现服务→开通知→写 CCCD→立刻发首帧→每 4s 重发（照原厂 BleYZ01 时序） */
  if (NATIVE_YZ) {
  window.__yzStart = function (o) { return ble('yzStart', o); };
  window.__yzState = function () { return ble('yzState', {}); };
  window.__yzWrite = function (hex) { return ble('yzWrite', { hex: hex }); };
  /** 原生控车通道：密钥/序号都在原生维护，照原厂 getCmdYZ 组 FF12 帧 */
  window.__yzCmd = function (name) { return ble('yzCmd', { name: name }); };
  /** 303xxx 指令码走本地蓝牙（原厂 BLESend 路由：能连蓝牙就不绕服务器） */
  window.__yzExec = function (trcd, keys) { return ble('yzExec', { trcd: trcd, keys: keys || {} }); };
  /** E0 多帧：303420 读写数据块 / 303402 读固件版本（回包按包号拼好再返回） */
  window.__yzSwap = function (trcd, keys) { return ble('yzSwap', { trcd: trcd, keys: keys || {} }); };
  /** 35 通道：原厂 cmdMake（AA55+长度+数据+校验） */
  window.__yzMake = function (data) { return ble('yzMake', { data: data || '' }); };
  /** 发任意类型的帧（39 信标 / 3D PKE 参数），返回帧文本，可原样重发 */
  window.__yzRaw = function (type, payload, plain) { return ble('yzRaw', { type: type, payload: payload || '', plain: !!plain }); };
  /** 34 保活开关（原生空闲 8 秒自动补 34，读 RSSI 给 PKE 判距离） */
  window.__yzKeep = function (on) { return ble('yzKeep', { on: on !== false }); };
  window.__onBleEvent = on;
  }
  window.__openBtSettings = function () { return ble('openBtSettings', {}); };
  window.__openLocationSettings = function () { return ble('openLocationSettings', {}); };
  window.__openAppSettings = function () { return ble('openAppSettings', {}); };
  /** 当前连着的车机信号强度（原厂“当前信号强度”那一行） */
  /** 通用入口：任意原生 action 都走这个（设置页的 pkeset / voiceset / voiceinfo / voicetest 等） */
  window.__ble = function (action, arg) { return ble(action, arg || {}); };
  window.__bleRssi = function () { return ble('rssi', {}); };
  /** 调系统分享面板（把文字发到微信/QQ，或者复制） */
  window.__shareText = function (text, subject) { return ble('share', { text: text, subject: subject || '' }); };
  /** 蓝牙状态 / 授权 / 定位状态 / 定位授权（原厂蓝牙扫描页那几行） */
  window.__bleStatus = function () { return ble('status', {}); };

  // ---------- 二进制工具 ----------
  function ab2hex(buf) {
    var u8 = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < u8.length; i++) s += ('0' + u8[i].toString(16)).slice(-2);
    return s.toUpperCase();
  }
  function hex2ab(hex) {
    var s = String(hex).replace(/[^0-9a-fA-F]/g, '');
    var u8 = new Uint8Array(s.length / 2);
    for (var i = 0; i < u8.length; i++) u8[i] = parseInt(s.substr(i * 2, 2), 16);
    return u8.buffer;
  }

  // ---------- 存储 ----------
  function getStore(k) {
    try { var v = localStorage.getItem('kc_' + k); return v === null ? '' : JSON.parse(v); }
    catch (e) { return ''; }
  }
  function setStore(k, v) {
    try { localStorage.setItem('kc_' + k, JSON.stringify(v === undefined ? '' : v)); } catch (e) {}
  }
  function delStore(k) { try { localStorage.removeItem('kc_' + k); } catch (e) {} }

  // ---------- 界面提示 ----------
  var toastEl, toastTimer;
  function toast(title, icon) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'kc-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = title;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  var loadEl;
  var loadTimer = null;
  function loading(title) {
    if (!loadEl) {
      loadEl = document.createElement('div');
      loadEl.className = 'kc-loading';
      loadEl.innerHTML = '<div class="kc-loading-box"><div class="kc-spin"></div><span></span></div>';
      document.body.appendChild(loadEl);
    }
    loadEl.querySelector('span').textContent = title || '处理中';
    loadEl.classList.add('show');
    if (loadTimer) clearTimeout(loadTimer);
    loadTimer = setTimeout(function () { loadTimer = null; hideLoading(); }, 6000);
  }
  function hideLoading() {
    if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
    if (loadEl) loadEl.classList.remove('show');
  }

  function modal(o) {
    var mask = document.createElement('div');
    mask.className = 'kc-mask';
    var cancel = o.showCancel === false ? '' : '<button class="kc-btn-plain" data-x="0">' + (o.cancelText || '取消') + '</button>';
    mask.innerHTML = '<div class="kc-modal"><div class="kc-modal-t">' + (o.title || '提示') +
      '</div><div class="kc-modal-c">' + (o.content || '') + '</div><div class="kc-modal-b">' +
      cancel + '<button class="kc-btn-main" data-x="1">' + (o.confirmText || '确定') + '</button></div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var yes = b.getAttribute('data-x') === '1';
      mask.remove();
      var r = { confirm: yes, cancel: !yes };
      if (yes && o.success) o.success(r);
      if (!yes && o.cancel) o.cancel(r);
      o.complete && o.complete(r);
    });
  }

  // ---------- Java 直连兜底 ----------
  var HTTPW = {}, HS = 0;
  function httpPost(url, header, body) {
    return new Promise(function (res, rej) {
      if (!window.AndroidHttp) { rej(new Error('没有直连通道')); return; }
      var id = 'h' + (++HS);
      HTTPW[id] = { ok: res, no: rej };
      try { window.AndroidHttp.post(url, JSON.stringify(header || {}), body || '', id); }
      catch (e) { delete HTTPW[id]; rej(e); }
    });
  }
  window.__httpcb = function (id, ok, text) {
    var p = HTTPW[id];
    if (!p) return;
    delete HTTPW[id];
    if (ok) p.ok(text); else p.no(new Error(text || '直连失败'));
  };

  // ---------- wx ----------
  var wx = {
    // 存储
    getStorageSync: getStore,
    setStorageSync: setStore,
    removeStorageSync: delStore,
    clearStorageSync: function () { try { localStorage.clear(); } catch (e) {} },
    getStorageInfoSync: function () { return { keys: [], currentSize: 0, limitSize: 10240 }; },

    // 提示
    showToast: function (o) { toast(o.title || '', o.icon); o.success && o.success({}); o.complete && o.complete({}); },
    hideToast: function () {},
    showLoading: function (o) {
      loading(o.title);
      try {
        if (window.__lgT) clearTimeout(window.__lgT);
        window.__lgT = setTimeout(function () {
          window.__lgT = null;
          try { hideLoading(); } catch (e) {}
          try { wx.showToast({ title: '操作超时了，再试一次', icon: 'none', duration: 2500 }); } catch (e) {}
        }, 30000);
      } catch (e) {}
    },
    hideLoading: function () {
      try { if (window.__lgT) { clearTimeout(window.__lgT); window.__lgT = null; } } catch (e) {}
      hideLoading();
    },
    showModal: function (o) { modal(o); },
    vibrateShort: function (o) {
      try { if (navigator.vibrate) navigator.vibrate(20); } catch (e) {}
      o && o.success && o.success({});
    },
    vibrateLong: function (o) { try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) {} },

    // 系统信息
    getSystemInfoSync: function () {
      return {
        platform: IS_IOS ? 'ios' : 'android',
        system: IS_IOS ? 'iOS' : 'Android',
        brand: IS_IOS ? 'Apple' : 'Android',
        model: IS_IOS ? 'iPhone' : 'APK',
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        screenWidth: window.innerWidth,
        screenHeight: window.innerHeight,
        pixelRatio: window.devicePixelRatio || 2,
        statusBarHeight: 0,
        safeArea: { top: 0, bottom: 0 }
      };
    },
    getDeviceInfo: function () { return { platform: IS_IOS ? 'ios' : 'android', system: IS_IOS ? 'iOS' : 'Android', model: IS_IOS ? 'iPhone' : 'APK' }; },
    getWindowInfo: function () {
      return { windowWidth: window.innerWidth, windowHeight: window.innerHeight, statusBarHeight: 0 };
    },
    getAccountInfoSync: function () { return { miniProgram: { appId: 'wx6a9451564fbc6d51', envVersion: 'release' } }; },

    // 网络
    request: function (o) {
      // 原生壳里网页层的 XHR 会被整站跨域挡掉，以前要等它超时（8~60 秒）才退回 Java 直连，
      // 这就是“点了半天没反应”。有原生通道就直接走原生，不再先撞 XHR。
      if (window.AndroidHttp) {
        var m0 = (o.method || 'GET').toUpperCase();
        var h0 = o.header || {};
        var b0 = o.data;
        if (b0 && typeof b0 === 'object' && !(b0 instanceof ArrayBuffer)) {
          if (!h0['content-type'] && !h0['Content-Type']) h0['content-type'] = 'application/json';
          b0 = JSON.stringify(b0);
        }
        httpPost(o.url, h0, b0).then(function (t) {
          var d = t; try { d = JSON.parse(t); } catch (e) {}
          o.success && o.success({ data: d, statusCode: 200, header: {} });
          o.complete && o.complete({});
        }, function (e) {
          o.fail && o.fail({ errMsg: 'request:fail ' + ((e && e.message) || '网络错误') });
          o.complete && o.complete({});
        });
        return;
      }
      if (window.iosHttpRequest) {
        var h1 = o.header || {}, b1 = o.data;
        if (b1 && typeof b1 === 'object' && !(b1 instanceof ArrayBuffer)) {
          if (!h1['content-type'] && !h1['Content-Type']) h1['content-type'] = 'application/json';
          b1 = JSON.stringify(b1);
        }
        window.iosHttpRequest((o.method || 'GET').toUpperCase(), o.url, h1, b1, function (status, text) {
          if (status > 0) { var d1 = text; try { d1 = JSON.parse(text); } catch (e) {} o.success && o.success({ data: d1, statusCode: status, header: {} }); }
          else o.fail && o.fail({ errMsg: 'request:fail 网络错误' });
          o.complete && o.complete({});
        });
        return;
      }
      var method = (o.method || 'GET').toUpperCase();
      var h = o.header || {};
      var body = o.data;
      if (body && typeof body === 'object' && !(body instanceof ArrayBuffer)) {
        if (!h['content-type'] && !h['Content-Type']) h['content-type'] = 'application/json';
        body = JSON.stringify(body);
      }
      function done(text, status) {
        var d = text;
        try { d = JSON.parse(text); } catch (e) {}
        o.success && o.success({ data: d, statusCode: status || 200, header: {} });
        o.complete && o.complete({});
      }
      function hardFail(msg) {
        // 网页里 XHR 被跨域挡了就换 Java 直连，一定能通
        if (window.AndroidHttp) {
          httpPost(o.url, h, body).then(function (t) { done(t, 200); }, function (e) {
            o.fail && o.fail({ errMsg: 'request:fail ' + (e.message || msg) });
            o.complete && o.complete({});
          });
        } else if (window.iosHttpRequest) {
          window.iosHttpRequest(method, o.url, h, body, function (status, text) {
            if (status > 0) { done(text, status); }
            else { o.fail && o.fail({ errMsg: 'request:fail ' + msg }); o.complete && o.complete({}); }
          });
        } else {
          o.fail && o.fail({ errMsg: 'request:fail ' + msg });
          o.complete && o.complete({});
        }
      }
      try {
        var xhr = new XMLHttpRequest();
        xhr.open(method, o.url, true);
        Object.keys(h).forEach(function (k) { try { xhr.setRequestHeader(k, h[k]); } catch (e) {} });
        xhr.timeout = o.timeout || 60000;
        xhr.onload = function () {
          if (xhr.status === 0) { hardFail('被跨域拦住'); return; }
          done(xhr.responseText, xhr.status);
        };
        xhr.onerror = function () { hardFail('网络错误'); };
        xhr.ontimeout = function () { hardFail('超时'); };
        xhr.send(method === 'GET' ? null : (body || null));
      } catch (e) { hardFail(e.message || '请求出错'); }
    },

    // ---------- 蓝牙 ----------
    openBluetoothAdapter: function (o) {
      ble('open').then(function (r) {
        if (!r.enabled) { o.fail && o.fail({ errMsg: '蓝牙没打开，请到手机设置里开蓝牙' }); return; }
        o.success && o.success({});
      }).catch(function (e) { o.fail && o.fail({ errMsg: e.message || '蓝牙不可用' }); });
    },
    closeBluetoothAdapter: function (o) { o && o.success && o.success({}); },
    getBluetoothAdapterState: function (o) {
      ble('open').then(function (r) { o.success && o.success({ available: !!r.available, discovering: false }); })
        .catch(function () { o.fail && o.fail({ errMsg: '蓝牙不可用' }); });
    },
    startBluetoothDevicesDiscovery: function (o) {
      ble('startScan', { allowDuplicatesKey: true }).then(function () { o.success && o.success({}); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message || '扫描失败' }); });
    },
    stopBluetoothDevicesDiscovery: function (o) {
      ble('stopScan').then(function () { o.success && o.success({}); }).catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    getBluetoothDevices: function (o) {
      ble('devices').then(function (r) { o.success && o.success({ devices: r.list || [] }); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    onBluetoothDeviceFound: function (fn) {
      on('found', function (o) { fn({ devices: [o] }); });
    },
    onBluetoothAdapterStateChange: function () {},

    createBLEConnection: function (o) {
      ble('connect', { deviceId: o.deviceId }).then(function () { o.success && o.success({}); })
        .catch(function (e) { o.fail && o.fail({ errMsg: 'connect:fail ' + (e.message || '') }); });
    },
    closeBLEConnection: function (o) {
      ble('disconnect').then(function () { o.success && o.success({}); }).catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    getBLEConnectionState: function (o) {
      o.success && o.success({ connected: !!wx.__connected, deviceId: wx.__connId || '' });
    },
    getBLEDeviceServices: function (o) {
      ble('services', { deviceId: o.deviceId }).then(function (r) { o.success && o.success({ services: r.list || [] }); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    getBLEDeviceCharacteristics: function (o) {
      ble('chars', { deviceId: o.deviceId, serviceId: o.serviceId }).then(function (r) {
        o.success && o.success({ characteristics: r.list || [] });
      }).catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    notifyBLECharacteristicValueChange: function (o) {
      ble('notify', {
        deviceId: o.deviceId, serviceId: o.serviceId,
        characteristicId: o.characteristicId, state: o.state !== false
      }).then(function () { o.success && o.success({}); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    writeBLECharacteristicValue: function (o) {
      ble('write', {
        deviceId: o.deviceId, serviceId: o.serviceId,
        characteristicId: o.characteristicId, hex: ab2hex(o.value)
      }).then(function () { o.success && o.success({}); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    setBLEMTU: function (o) {
      ble('mtu', { mtu: o.mtu || 256 }).then(function () { o.success && o.success({ mtu: o.mtu }); })
        .catch(function (e) { o.fail && o.fail({ errMsg: e.message }); });
    },
    onBLECharacteristicValueChange: function (fn) {
      on('value', function (o) {
        fn({
          deviceId: o.deviceId, serviceId: o.serviceId,
          characteristicId: o.characteristicId, value: hex2ab(o.value)
        });
      });
    },
    onBLEConnectionStateChange: function (fn) {
      on('state', function (o) {
        wx.__connected = !!o.connected;
        wx.__connId = o.deviceId;
        fn({ deviceId: o.deviceId, connected: !!o.connected });
      });
    },

    // 系统配对相关：APK 里不需要，给个安全兜底
    isBluetoothDevicePaired: function (o) { o.success && o.success({ paired: false }); },
    makeBluetoothPair: function (o) { o.fail && o.fail({ errMsg: 'APK 不需要系统配对' }); },
    openSystemBluetoothSetting: function (o) { o.fail && o.fail({ errMsg: '不支持' }); },

    // 其它用到的杂项
    getLocation: function (o) { o.fail && o.fail({ errMsg: '定位未接入' }); },
    chooseImage: function (o) { o.fail && o.fail({ errMsg: '不支持' }); },
    previewImage: function (o) {},
    setClipboardData: function (o) {
      var txt = String((o && o.data) || '');
      try {
        var ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {}
      try { if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) {}
      o.success && o.success({});
    },
    getClipboardData: function (o) { o.success && o.success({ data: '' }); },
    showActionSheet: function (o) {
      var list = o.itemList || [];
      var m = document.createElement('div');
      m.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:flex-end';
      var rows = list.map(function (t, i) {
        return '<div data-i="' + i + '" style="padding:17px 20px;font-size:16px;color:#1b2434;border-bottom:1px solid #eef1f5;text-align:center">' + t + '</div>';
      }).join('');
      var box = document.createElement('div');
      box.style.cssText = 'background:#fff;width:100%;border-radius:16px 16px 0 0;max-height:72vh;overflow:auto;padding-bottom:8px';
      box.innerHTML = rows + '<div data-i="-1" style="padding:17px 20px;font-size:16px;color:#8a94a6;text-align:center">取消</div>';
      m.appendChild(box);
      document.body.appendChild(m);
      box.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-i]') : null;
        if (!t) return;
        var i = Number(t.getAttribute('data-i'));
        if (m.parentNode) m.parentNode.removeChild(m);
        if (i >= 0) { o.success && o.success({ tapIndex: i }); }
        else { o.fail && o.fail({ errMsg: 'cancel' }); }
      });
    },
    navigateTo: function () {},
    navigateBack: function () {},
    reLaunch: function () {},
    switchTab: function () {}
  };

  wx.base64ToArrayBuffer = function (b64) {
    var s = atob(b64);
    var u8 = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8.buffer;
  };
  wx.arrayBufferToBase64 = function (buf) {
    var u8 = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  };

  window.wx = wx;
  /* ===== 全局提示闸门 =====
     用户要求：页面上不要出现"已连接/已断开/正在连接/保存成功"这类状态和操作提示，
     只在 App 内真正点动作、动作结束后给一句结果：执行完成 / 执行失败。
     这里统一拦截所有旧的 showToast：状态类、成功类一律静默；只放行校验/失败类（否则按钮点了没反应更糟）。 */
  var __KEEP_RE = /失败|错误|请先|请选择|请填|不能|不支持|超时|异常|格式|输入|无效|拒绝|没有/;
  var __DROP_RE = /成功|完成|已保存|已应用|已切换|已连接|已断开|正在|连接|蓝牙|信号|握手|扫描|读取|同步|更新|设置/;
  var __toast0 = wx.showToast;
  wx.showToast = function (o) {
    var t = (o && (o.title || '')) + '';
    if (t === '执行完成' || t === '执行失败') {
      try { o.icon = 'none'; o.duration = 900; } catch (e) {}
      return __toast0.call(wx, o);
    }
    if (__KEEP_RE.test(t) && !__DROP_RE.test(t)) return __toast0.call(wx, o);
    try { if (o && o.success) o.success({}); if (o && o.complete) o.complete({}); } catch (e) {}
    return;
  };
  /* App 内动作结束统一结果提示：ok=true -> 执行完成，false -> 执行失败 */
  window.KCResult = function (ok) {
    try { wx.showToast({ title: ok ? '执行完成' : '执行失败', icon: 'none', duration: 900 }); } catch (e) {}
  };

  window.__hex2ab = hex2ab;
  window.__ab2hex = ab2hex;
})();
