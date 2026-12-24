/* 微信小程序 API 的网页版替身（只实现这个工程用得到的部分）
   蓝牙部分转发给 APK 注入的原生桥 AndroidBle。 */
(function () {
  'use strict';

  var WAIT = {};
  var SEQ = 0;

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
  // 系统蓝牙开关一关，原生马上报 adapter 不可用：无条件把网页的连接状态和开关清掉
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
      try{if(window.__kcD&&/^(connect|disconnect|reset|open|startScan|stopScan|services|chars|notify|write|yzStart|yzExec|status|kick)$/.test(String(action)))window.__kcD('▸'+action)}catch(eD0){}
      WAIT[id] = { success: function (v) {
          try{if(window.__kcD&&/^(connect|disconnect|reset|open|services|chars|notify)$/.test(String(action)))window.__kcD('✔'+action)}catch(eD1){}
          res(v) }, fail: function (e) {
          try{if(window.__kcD)window.__kcD('✘'+action+' '+((e&&(e.message||e.errMsg))||''))}catch(eD2){}
          rej(e) } };
      try { window.AndroidBle.call(action, JSON.stringify(arg || {}), id); }
      catch (e) { delete WAIT[id]; rej(e); }
    });
  }

  /** 系统蓝牙配对（原厂 303457 之后由手机发起配对） */
  window.__bondDevice = function (deviceId, pin) { return ble('bond', { deviceId: deviceId, pin: pin || '' }); };
  window.__bondState = function (deviceId) { return ble('bondState', { deviceId: deviceId }); };
  /** 系统蓝牙里已配对的设备列表（判断车机有没有真的落进系统层） */
  window.__bondedList = function () { return ble('bondedList', {}); };
  /** 蓝牙总开关落到原生（原生那层以前看不见这个开关，关了还在后台重连） */
  window.__btSwitch = function (on) { return ble('btSwitch', { on: !!on }); };
  window.__unpairDevice = function (deviceId) { return ble('unpair', { deviceId: deviceId }); };
  /** 用系统播放器/浏览器打开一个地址（实时视频取到的地址交给系统去解，不猜格式） */
  window.__openUrl = function (u) { return ble('openUrl', { url: String(u || '') }); };
  /** 原生 YZ 通道：连上→发现服务→开通知→写 CCCD→立刻发首帧→每 4s 重发（照原厂 BleYZ01 时序） */
  window.__yzStart = function (o) { return ble('yzStart', o); };
  window.__yzState = function () { return ble('yzState', {}); };
  /** 让原生立刻补一次 33 握手（网页这边不能自己发 33：会和原生抢序号/密钥） */
  window.__yzHsNow = function () { return ble('hsNow', {}); };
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
  window.__openBtSettings = function () { return ble('openBtSettings', {}); };
  window.__openLocationSettings = function () { return ble('openLocationSettings', {}); };
  window.__openAppSettings = function () { return ble('openAppSettings', {}); };
  /** 当前连着的车机信号强度（原厂“当前信号强度”那一行） */
  /** 通用入口：任意原生 action 都走这个（设置页的 pkeset / voiceset / voiceinfo / voicetest 等） */
  window.__ble = function (action, arg) { return ble(action, arg || {}); };
  window.__bleRssi = function () { return ble('rssi', {}); };
  /** 调系统分享面板（把文字发到微信/QQ，或者复制） */
  /** 调分享：wxFirst=1 时先直接发微信（SDK 在包里），发不出去原生会退到系统分享面板 */
  window.__shareText = function (text, subject, wxFirst, wxScene) {
    return ble('share', { text: text, subject: subject || '', wx: wxFirst ? 1 : 0, wxscene: wxScene ? 1 : 0 });
  };
  /** 1.0.1751：发一张小程序卡片到微信（native 走微信 SDK 的 WXMiniProgramObject） */
  window.__wxMiniCard = function (title, desc, path, url) {
    return ble('wxminicard', { title: title || '', desc: desc || '', path: path || '', url: url || '' });
  };
  /* 1.0.1965：问一句原生到底有没有微信能力。
     老包（1964 及以前）没有 wxready，会走 catch → 标成「发不了卡片」，
     分享面板自动显示成文字模式，不会出现点了没反应的按钮。 */
  window.__wxReady = null;
  window.__wxProbe = function () {
    return ble('wxready', {}).then(function (v) {
      var o = (typeof v === 'string') ? (function () { try { return JSON.parse(v); } catch (e) { return {}; } })() : (v || {});
      window.__wxReady = o;
      window.__noMiniCard = (o && o.registered) ? 0 : 1;
      return o;
    }).catch(function (e) {
      window.__noMiniCard = 1;   // 原生没这个 action：按发不了卡片处理
      window.__wxReady = { registered: false, err: (e && (e.message || e.errMsg)) || '' };
      return window.__wxReady;
    });
  };
  setTimeout(function () { try { window.__wxProbe(); } catch (e) {} }, 900);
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
        platform: 'android',
        system: 'Android',
        brand: 'Android',
        model: 'APK',
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        screenWidth: window.innerWidth,
        screenHeight: window.innerHeight,
        pixelRatio: window.devicePixelRatio || 2,
        statusBarHeight: 0,
        safeArea: { top: 0, bottom: 0 }
      };
    },
    getDeviceInfo: function () { return { platform: 'android', system: 'Android', model: 'APK' }; },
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
      /* 1.0.1844：系统蓝牙明明是开的、权限也是绿的，原生却可能还停在旧状态（授权刚变好/后台回来没回调）。
         这时直接判"没开"会让开关再也打不开、也扫不到任何设备。改成先重建一次蓝牙栈再问，绝大部分一次就好。 */
      var askReset = function () {
        /* 1.0.1853：reset 会 closeConn，把刚连上的车机一起断掉（表现为"连上了 1 秒又掉"）。
           已经连着的时候绝不去重建蓝牙栈。 */
        if (wx.__connected) { o.success && o.success({}); return Promise.resolve(true); }
        return ble('reset').then(function (r2) {
          if (r2 && r2.enabled) { o.success && o.success({}); return true; }
          o.fail && o.fail({ errMsg: '蓝牙没打开' + (r2 && r2.st ? '：' + r2.st : '') });
          return true;
        }).catch(function () { return false; });
      };
      ble('open').then(function (r) {
        if (r && r.enabled) { o.success && o.success({}); return; }
        askReset().then(function (done) {
          if (done) return;
          o.fail && o.fail({ errMsg: '蓝牙没打开' + (r && r.st ? '：' + r.st : '，请到手机设置里开蓝牙') });
        });
      }).catch(function (e) {
        askReset().then(function (done) {
          if (!done) o.fail && o.fail({ errMsg: e.message || '蓝牙不可用' });
        });
      });
    },
    closeBluetoothAdapter: function (o) { o && o.success && o.success({}); },
    getBluetoothAdapterState: function (o) {
      ble('open').then(function (r) { o.success && o.success({ available: !!r.available, enabled: !!r.enabled, st: r.st || '', discovering: false }); })
        .catch(function () { o.fail && o.fail({ errMsg: '蓝牙不可用' }); });
    },
    startBluetoothDevicesDiscovery: function (o) {
      ble('startScan', { allowDuplicatesKey: false }).then(function () { o.success && o.success({}); })
        .catch(function (e) {
          // 1.0.1844：扫不动多半还是蓝牙栈停住了，重建一次再扫，别让用户看到“一个设备都没有”
          return ble('reset').then(function (r2) {
            if (!r2 || !r2.enabled) throw e;
            return ble('startScan', { allowDuplicatesKey: false }).then(function () { o.success && o.success({}); });
          });
        })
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
      box.style.cssText = 'background:var(--card,#fff);width:100%;border-radius:16px 16px 0 0;max-height:72vh;overflow:auto;padding-bottom:8px';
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
  window.__hex2ab = hex2ab;
  window.__ab2hex = ab2hex;
})();

/* ===== 1.0.1877 iOS 蓝牙对齐安卓：让网页知道「原生链路已连、已握手」，303 控车走本地蓝牙 =====
   安卓那边 yzStart/yzState/hsNow 都是原生实现的，iOS 壳里没有这三个动作，
   所以 bundle.js 永远判「state.native=false」，exec303 一律拒绝 → 蓝牙控车全落到服务器，
   表现出来就是「蓝牙用不了」。这里用 iOS 原生已有的 bondState / yzExec 两条通道把状态补齐，不动 Swift。 */
(function () {
  'use strict';
  if (!window.AndroidBle) return;
  var st = { connected: false, hs: false, at: 0, probing: false, since: 0, connAt: Date.now(), tries: 0, lastHsAt: 0 };
  function dbg(t) { try { if (window.__kcD) window.__kcD('▸' + t); } catch (e) {} }


  /* 1.0.1885：判断"连没连上"以网页自己的 ble 状态为准（界面显示的就是它）。
     之前只看原生 bondState，原生那边 conn 判断和网页不一致，导致界面明明"已连接"，
     兜底还在判"没连上"反复开扫描。 */
  function jsLinked() {
    try { var b = window.ble; if (b && b.getState) { var q = b.getState() || {}; return !!(q.connected || q.conn); } } catch (e) {}
    return false;
  }
  function probe() {
    if (st.probing) return;
    st.probing = true;
    var p = window.__bondState ? window.__bondState('') : Promise.reject(new Error('no bondState'));
    Promise.resolve(p).then(function (r) {
      var c = jsLinked() || !!(r && (Number(r.state) === 12 || r.connected));
      if (c && !st.connected) { st.since = Date.now(); st.connAt = Date.now(); }
      st.connected = c;
      if (!c) {
        st.hs = false; st.since = 0;
        /* 1.0.1887：网页还挂着"已连接"、原生 bondState 却说没连 —— 用 readRSSI 复核一次，
           真断了就立刻重建（以前只有 write 失败才触发，纯控车场景里写帧一失败就卡住不动）。 */
        if (jsLinked() && Date.now() - (window.__kcDropAt || 0) > 8000) {
          window.__kcDropAt = Date.now();
          Promise.resolve().then(function () { return window.__ble('rssi', {}); }).then(function () {
            st.connected = true; st.probing = false;
          }, function (e) {
            var m2 = String((e && (e.message || e.errMsg)) || '');
            if (!/还没连上车机|蓝牙还没连上车机/.test(m2)) { st.probing = false; return; }
            dbg('对账：原生说没连、复核也失败 → 重建');
            st.connected = false; st.hs = false;
            try { if (window.ble && window.ble.disconnect) window.ble.disconnect(); } catch (eDD) {}
            setTimeout(function () { try { window.__ble('reset', {}); } catch (eR2) {} }, 150);
            setTimeout(function () { try { window.__ble('kick', {}); } catch (eK3) {} }, 900);
            st.probing = false;
          });
          return;
        }
        st.probing = false; return;
      }
      /* 1.0.1881：不再往车机发探测帧（每发一帧车机都会亮灯回应，还会刷出「4 秒没回应」）。
         原生连上 0.5 秒后自己会做 33 握手，这里只按时序认：「连上满 2.5 秒」即认为原生通道可用；
         真没握上手，yzExec 会回「还没就绪」，下面把它降级回未就绪再等 6 秒。 */
      if (!st.hs && st.since && (Date.now() - st.since) >= 2500) {
        st.hs = true; dbg('蓝牙链路就绪（原生已接管）');
      }
      st.probing = false;
    }).catch(function () { st.probing = false; });
  }

  // yzExec 回「还没就绪」＝握手其实没完成，降级并给 6 秒冷却，别一直报就绪
  try {
    var _yz = window.__yzExec;
    window.__yzExec = function (trcd, keys) {
      return Promise.resolve(_yz ? _yz(trcd, keys) : null).catch(function (e) {
        var m = String((e && (e.message || e.errMsg)) || '');
        if (/还没就绪|正在和车机握手/.test(m)) { st.hs = false; st.since = Date.now(); }
        throw e;
      });
    };
  } catch (eZ) {}

  // 原生链路状态：bundle.js 的 syncLinkFromNative() 读的就是这个，带 hs=1 才会用本地蓝牙控车
  try {
    window.AndroidBle.linkInfo = function () {
      try {
        return JSON.stringify({ ok: true, platform: 'ios', bonded: 0,
          connected: st.connected ? 1 : 0, hs: st.hs ? 1 : 0 });
      } catch (e) { return '{"ok":true,"platform":"ios","bonded":0}'; }
    };
  } catch (e) {}

  // iOS 原生自己会在连上 0.5 秒后做 33 握手，不需要网页催
  window.__yzState = function () {
    probe();
    return Promise.resolve({ hs: st.hs ? 1 : 0, connected: st.connected ? 1 : 0, rand: '' });
  };
  window.__yzHsNow = function () { probe(); return Promise.resolve({}); };
  window.__yzKeep = function () { probe(); return Promise.resolve({}); };
  // 蓝牙总开关：iOS 不能程序化开关系统蓝牙，关的时候断链路，开的时候提示去系统设置
  window.__btSwitch = function (on) {
    if (on) return Promise.resolve({ on: '1' });
    st.connected = false; st.hs = false;
    return Promise.resolve(window.__unpairDevice ? window.__unpairDevice('') : null)
      .then(function () { return { on: '0' }; }, function () { return { on: '0' }; });
  };

  // 事件里也能拿到连接变化，省得只靠轮询
  try {
    if (window.__onBleEvent) window.__onBleEvent(function (type, d) {
      if (type === 'state') {
        var was = st.connected;
        st.connected = !!(d && d.connected);
        if (!st.connected) { st.hs = false; }
        if (was !== st.connected) { st.tries = 0; st.lastHsAt = 0; }
      }
      if (type === 'adapter' && d && d.enabled === false) { st.connected = false; st.hs = false; st.tries = 0; }
    });
  } catch (e) {}


  /* 网页还会用到这几个桥，iOS 原生没有对应动作：给等价/安全实现，页面不再报「未知操作」 */
  window.__bondedList = function () {
    return Promise.resolve({ list: st.connected ? [{ deviceId: '', name: '车机（应用内直连）', bonded: 1 }] : [] });
  };
  window.__yzStart = function () { probe(); return Promise.resolve({ ok: 1, hs: st.hs ? 1 : 0 }); };
  window.__yzSwap = function (trcd, keys) {
    return Promise.resolve(window.__yzExec ? window.__yzExec(trcd, keys || {}) : null);
  };
  window.__openUrl = function (u) { try { window.open(String(u || ''), '_blank'); } catch (e) {} return Promise.resolve({}); };

  /* 1.0.1881：安卓原生的 target（登记目标车机 + 配对密钥）和 shakeCfg（摇一摇参数）iOS 没有对应 case，
     以前每秒刷一条「未知操作 target」。这里等价落一下：target 把密钥交给原生的 setkey（原生真的用它做 33 握手），
     其余只记下来，不再报未知操作。 */
  try {
    var _bleOrig = window.__ble;
    window.__ble = function (action, arg) {
      var a = String(action || '');
      if (a === 'target') {
        var k = String((arg && arg.key) || '').toUpperCase().replace(/[^0-9A-F]/g, '');
        window.__kcBleTarget = arg || {};
        if (k.length >= 32 && typeof _bleOrig === 'function') {
          try { _bleOrig('setkey', { key: k }); } catch (eT0) {}
        }
        return Promise.resolve({ ok: 1, taken: 1 });
      }
      if (a === 'shakeCfg') { window.__kcShakeCfg = arg || {}; return Promise.resolve({ ok: 1 }); }
      return _bleOrig.apply(null, arguments);
    };
  } catch (eB) {}

  /* 1.0.1882：系统配对后 iOS 会给同一台车机换一个新的蓝牙标识，原生那边还拿着旧标识去连，
     结果就是「一直在 kick、connected 一直是 false、点连接也没反应」。
     这里在网页侧兜底：连不上时自己开一次扫描，拿扫描到的【新标识】直接 connect，逐个试。 */
  var rescue = { running: false, at: 0, scanAt: 0, tried: {} };
  function advOf(d) { try { return (d && (d.advertisServiceUUIDs || d.advertisServiceUUID) || []).join ? (d.advertisServiceUUIDs || []).join(',').toUpperCase() : String(d && d.advertisServiceUUIDs || '').toUpperCase(); } catch (e) { return ''; } }
  function nameOf(d) { return String((d && (d.name || d.localName)) || '').toUpperCase(); }
  function wantName() { try { var m = JSON.parse(wx.getStorageSync('kc_devmeta') || '{}') || {}; return String(m.bt_name || '').toUpperCase(); } catch (e) { return ''; } }
  function isCar(d) { var a = advOf(d), n = nameOf(d), w = wantName(); if (/FFE0|FFE1/.test(a)) return true; if (w && n && n.indexOf(w.slice(0, 6)) >= 0) return true; return /YZ|KONGCHE|KONG CHE|智谷|车机|KC/i.test(n); }
  function rescueTick() {
    if (rescue.running || st.connected || jsLinked()) return;
    if (window.__kcBleRescue === 0) return;
    /* 1.0.1884：以前三个循环同时在管连接（原生 kick、网页 autoConnect、这里），
       互相 stopScan/connect，链路就被反复踢断 —— 看着"通是通了，但反反复复"。
       现在这里退成最后一道：断开满 25 秒还连不上才动，且别人正在连时不插嘴。 */
    if (Date.now() - (st.connAt || 0) < 25000) return;
    if (window.__kcConnecting || window.__kcFindBusy) return;
    if (window.__kcRescueAt && Date.now() - window.__kcRescueAt < 20000) return;
    window.__kcRescueAt = Date.now();
    if (Date.now() - rescue.at < 12000) return;
    rescue.at = Date.now();
    rescue.running = true;
    dbg('没连上，网页侧重扫找车');
    Promise.resolve().then(function () {
      return window.__ble('devices', {});
    }).then(function (r) {
      var list = (r && r.list) || [];
      var cars = list.filter(function (d) { try { return isCar(d); } catch (e) { return false; } });
      cars.sort(function (a, b) { return (Number(b.RSSI) || -999) - (Number(a.RSSI) || -999); });
      if (!cars.length) {
        if (Date.now() - rescue.scanAt > 15000) {
          rescue.scanAt = Date.now();
          try { window.__ble('stopScan', {}); } catch (e1) {}
          try { window.__ble('startScan', { allowDuplicatesKey: true }); dbg('网页侧开扫描'); } catch (e2) {}
        }
        rescue.running = false; return;
      }
      var cand = null;
      for (var i = 0; i < cars.length; i++) {
        var id = String(cars[i].deviceId || '');
        if (!id) continue;
        if (rescue.tried[id]) continue;
        cand = cars[i]; break;
      }
      if (!cand) { rescue.running = false; return; }
      var cid = String(cand.deviceId || '');
      rescue.tried[cid] = 1;
      dbg('网页侧直连 ' + (cand.name || cand.localName || '') + ' / ' + cid.slice(0, 8));
      try { window.__ble('connect', { deviceId: cid }); } catch (eC) {}
      rescue.running = false;
    }).catch(function () { rescue.running = false; });
  }

  /* 1.0.1883：日志里「connected=true 但 write 一直回『还没连上车机』」＝原生链路其实已经断了，
     网页还挂着"已连接"，于是每秒往一条断链上写。这里一旦看到这类失败：
     立刻把状态改回未连接、把原生蓝牙栈重建一次、再重新找车，别让它在断链上空转。 */
  var recover = { at: 0, running: false };
  try {
    var _bleW = window.__ble;
    window.__ble = function (action, arg) {
      var a = String(action || '');
      var p = _bleW.apply(null, arguments);
      if (a === 'write' || a === 'notify' || a === 'chars' || a === 'services' || a === 'yzExec' || a === 'rssi') {
        try {
          p = Promise.resolve(p).catch(function (e) {
            var m = String((e && (e.message || e.errMsg)) || '');
            if (/还没连上车机|蓝牙还没连上车机/.test(m)) {
              /* 1.0.1886：原生 conn 空了就是真断了。网页那边可能还挂着"已连接"（很会骗人），
                 这里以原生为准：先把网页状态清掉，再重建一次蓝牙栈、重新连。 */
              st.connected = false; st.hs = false; st.since = 0;
              try { if (window.ble && window.ble.disconnect) window.ble.disconnect(); } catch (eDC) {}
              if (!recover.running && !window.__kcConnecting && Date.now() - recover.at > 8000) {
                recover.running = true; recover.at = Date.now();
                dbg('链路断了，重建蓝牙栈再连');
                try { if (window.ble && window.ble.disconnect) window.ble.disconnect(); } catch (eD) {}
                setTimeout(function () { try { window.__ble('reset', {}); } catch (eR) {} }, 150);
                setTimeout(function () {
                  recover.running = false;
                  try { window.__ble('kick', {}); } catch (eK) {}
                }, 900);
                /* 重置后 6 秒还没连上，再补一脚，别干等着用户手动点连接 */
                setTimeout(function () {
                  if (jsLinked()) return;
                  try { window.__ble('kick', {}); } catch (eK2) {}
                }, 6000);
              }
            }
            throw e;
          });
        } catch (e0) {}
      }
      return p;
    };
  } catch (eW) {}

  /* 1.0.1884：iOS 没有 logtail / logexport / logpath 这几个原生动作（安卓才有日志文件），
     诊断页每 2 秒问一次会一直刷「未知操作」。这里直接回一个空的，不再刷屏。 */
  try {
    var _bleQ = window.__ble;
    window.__ble = function (action, arg) {
      var a = String(action || '');
      if (a === 'logtail' || a === 'logexport' || a === 'logpath') return Promise.resolve({ lines: [], path: '', unsupported: 1 });
      return _bleQ.apply(null, arguments);
    };
  } catch (eQ) {}
  setInterval(rescueTick, 6000);
  setInterval(probe, 2000);
  setTimeout(probe, 600);
})();

/* ================= 1.0.1892 看门狗：页面说笑着、原生其实断了 → 退避重连 =================
   日志里「connected=true、链路就绪」之后只剩 yzExec 一直回「蓝牙还没连上车机」，
   而 1883/1887 那些钩子挂在 window.__ble 上，bundle.js 的 KCBle.exec303 走的是另一条引用，
   钩子根本没跑到 → 卡在断链上空转。这里改成独立轮询原生 yzState().linked，谁调用都不影响。 */
(function () {
  if (!window.__ble || !window.__yzState) return;
  var streak = 0, busy = false, lastAt = 0, tries = 0;
  var BACK = [2500, 6000, 15000, 30000];
  function jsConn() {
    try { var q = window.ble && window.ble.getState ? window.ble.getState() : {}; return !!(q && (q.connected || q.conn)); } catch (e) { return false; }
  }
  function drop() {
    if (busy) return;
    if (Date.now() - lastAt < 5000) return;
    busy = true; lastAt = Date.now();
    var wait = BACK[Math.min(tries, BACK.length - 1)]; tries++;
    try { window.__kcD && window.__kcD('看门狗：原生没连、页面还挂着已连接 → 重建（第 ' + tries + ' 次，' + Math.round(wait / 1000) + ' 秒后重连）'); } catch (e0) {}
    streak = 0;
    try { if (window.ble && window.ble.disconnect) window.ble.disconnect(); } catch (e1) {}
    setTimeout(function () { try { window.__ble('reset', {}); } catch (e2) {} }, 200);
    setTimeout(function () {
      busy = false;
      try { window.__ble('kick', {}); } catch (e3) {}
    }, wait);
  }
  setInterval(function () {
    if (busy) return;
    /* 1.0.1937：配对窗口里绝不重建链路 —— 车机收到 303457 会重启蓝牙、要在这条链路上弹系统配对，
       原来这个看门狗 5 秒没看到 hs 就 disconnect+reset，正好把配对窗口打断。 */
    if (window.__kcPairing) { streak = 0; return; }
    if (!jsConn()) { streak = 0; tries = 0; return; }
    Promise.resolve(window.__yzState()).then(function (s) {
      if (busy) return;
      if (s && (s.linked || Number(s.hs))) { streak = 0; tries = 0; return; }
      streak++;
      if (streak >= 2) drop();
    }).catch(function () {});
  }, 2500);
  /* 连上以后把退避清零，免得下次小抖动就等 30 秒 */
  setInterval(function () {
    if (busy) return;
    Promise.resolve(window.__yzState()).then(function (s) {
      if (s && s.linked && !busy) { tries = 0; }
    }).catch(function () {});
  }, 8000);
})();

/* ===== 1.0.1952 用户主动断开总闸 =====
   用户点「断开连接」后，App 必须真的和本地系统蓝牙一起断，并且断开期间不许任何循环再连回来。
   之前的问题：点断开只调了 wx 层 disconnect（没到原生 cancelPeripheralConnection），
   而且自愈/巡检还在不停 __ble("kick")，1 秒后又连上 → 系统层一直占着车机 → 车机不广播 → 再也扫不到。
   这里把"用户断开"做成硬状态：拦截 kick/connect/startScan，谁调都不连；用户点连接或扫描时解除。 */
(function(){
  if(window.__kcNoAutoHook)return;window.__kcNoAutoHook=1;
  var orig=window.__ble;
  if(typeof orig!=="function")return;
  window.__ble=function(a,arg){
    var k=String(a||"");
    if(window.__kcNoAuto&&(k==="kick"||k==="connect"||k==="startScan")){
      try{window.__kcD&&window.__kcD("用户已断开：拦掉自动 "+k)}catch(e){}
      return Promise.resolve({ok:0,skipped:"user-disc"});
    }
    return orig.apply(null,arguments);
  };
})();
