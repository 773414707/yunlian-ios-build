import UIKit
import WebKit
import ContactsUI
import Contacts
import AudioToolbox

/// 用 WKWebView 承载 www/ 下的网页版界面，保持与安卓/小程序一致的体验。
final class WebViewController: UIViewController, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler, CNContactPickerDelegate {

    private var webView: WKWebView!
    /// 长按快捷项执行时盖住界面的那层：点完自动回桌面，不让用户看见 App 界面
    private var quietOverlay: UIView?
    private var quietTimer: DispatchWorkItem?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        // 原生 HTTP 桥：跨域被拦时由 Swift 代发请求
        let content = WKUserContentController()
        content.add(self, name: "iosHttp")
        content.add(self, name: "kcNotify")
        content.add(self, name: "kcBle")
        content.add(self, name: "kcUi")
        content.add(self, name: "kcAvatar")   // 头像上传：网页里 fetch 会被跨域挡，走原生 multipart
        // 通知桥 + 蓝牙桥：网页里的 KCNotify / AndroidBle 在文档开始就挂上，避免页面判断成「没有能力」
        content.addUserScript(WKUserScript(source: WebViewController.kcNotifyJS + "\n" + WebViewController.kcBleJS + "\n" + WebViewController.androidUiJS,
                                           injectionTime: .atDocumentStart,
                                           forMainFrameOnly: true))
        config.userContentController = content

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        view.addSubview(webView)

        NotificationCenter.default.addObserver(self, selector: #selector(onWidgetCmd(_:)),
                                               name: .kcWidgetCmd, object: nil)
        // 长按图标快捷项 -> 网页路由
        NotificationCenter.default.addObserver(self, selector: #selector(onQuickRoute(_:)),
                                               name: .kcQuickRoute, object: nil)
        loadIndex()
        KCNotify.shared.attach(webView)
        KCBluetooth.shared.attach(webView)

        // 从长按快捷项控车冷启动：整屏纯黑、网页先藏起来，用户看不见任何界面，0.3 秒就回桌面
        if UserDefaults.standard.bool(forKey: "kcQuickOnly") {
            view.backgroundColor = .black
            webView.isHidden = true
            NotificationCenter.default.addObserver(self, selector: #selector(onAppActive),
                                                   name: UIApplication.didBecomeActiveNotification, object: nil)
            // 万一本机 suspend 不生效，1.5 秒后自己把界面还回来，绝不让用户对着黑屏
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                guard let self = self else { return }
                if UIApplication.shared.applicationState == .active,
                   UserDefaults.standard.bool(forKey: "kcQuickOnly") {
                    self.restoreUI()
                }
            }
        }
    }

    /// 桌面小组件按钮 -> 让网页执行对应控车指令
    @objc private func onWidgetCmd(_ note: Notification) {
        guard let c = note.object as? String, !c.isEmpty else { return }
        UserDefaults.standard.removeObject(forKey: "kcPendingCmd")   // 已经在跑了，别再被下次加载重放一遍
        runWidgetCmd(c)
    }

    private func runWidgetCmd(_ c: String) {
        let js = "window.__wgCmd && window.__wgCmd('" + c.replacingOccurrences(of: "'", with: "") + "')"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    /// 长按图标快捷项：蓝牙控车 / 蓝牙设置 / 桌面卡片
    @objc private func onQuickRoute(_ note: Notification) {
        guard let r = note.object as? String, !r.isEmpty else { return }
        UserDefaults.standard.removeObject(forKey: "kcPendingRoute")
        runQuickRoute(r)
    }

    private func runQuickRoute(_ r: String) {
        let quiet = UserDefaults.standard.bool(forKey: "kcQuiet")
        UserDefaults.standard.removeObject(forKey: "kcQuiet")
        if quiet {
            showQuietOverlay(quietTitle(r))
            // 兜底：网页万一没回调，3 秒后也自己退回桌面，绝不把用户卡在这一屏
            let t = DispatchWorkItem { [weak self] in self?.leaveQuiet() }
            quietTimer = t
            DispatchQueue.main.asyncAfter(deadline: .now() + 3.0, execute: t)
        }
        let safe = r.replacingOccurrences(of: "'", with: "")
        let js = "window.__kcQuick && window.__kcQuick('" + safe + "')"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func quietTitle(_ r: String) -> String {
        let k = r.hasPrefix("cmd:") ? String(r.dropFirst(4)) : r
        switch k {
        case "unlock": return "正在开锁…"
        case "lock": return "正在上锁…"
        case "engineOn": return "正在启动…"
        case "engineOff": return "正在熄火…"
        case "find": return "正在寻车…"
        case "trunk": return "正在开尾门…"
        default: return "正在执行…"
        }
    }

    /// 深色一屏：只有一句“正在开锁…”，看不到 App 界面
    private func showQuietOverlay(_ title: String) {
        guard quietOverlay == nil else { return }
        let v = UIView(frame: view.bounds)
        v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        v.backgroundColor = UIColor(red: 0.055, green: 0.075, blue: 0.11, alpha: 1.0)
        let icon = UIImageView(image: UIImage(named: "AppIcon60") ?? UIImage(named: "qk_unlock"))
        icon.contentMode = .scaleAspectFit
        icon.tintColor = .white
        icon.translatesAutoresizingMaskIntoConstraints = false
        let t = UILabel()
        t.text = title
        t.textColor = .white
        t.font = .systemFont(ofSize: 30, weight: .semibold)
        t.textAlignment = .center
        t.translatesAutoresizingMaskIntoConstraints = false
        let s = UILabel()
        s.text = "指令已发出，马上回到桌面"
        s.textColor = UIColor(white: 1, alpha: 0.55)
        s.font = .systemFont(ofSize: 14)
        s.textAlignment = .center
        s.translatesAutoresizingMaskIntoConstraints = false
        v.addSubview(icon); v.addSubview(t); v.addSubview(s)
        NSLayoutConstraint.activate([
            icon.centerXAnchor.constraint(equalTo: v.centerXAnchor),
            icon.centerYAnchor.constraint(equalTo: v.centerYAnchor, constant: -70),
            icon.widthAnchor.constraint(equalToConstant: 72),
            icon.heightAnchor.constraint(equalToConstant: 72),
            t.centerXAnchor.constraint(equalTo: v.centerXAnchor),
            t.topAnchor.constraint(equalTo: icon.bottomAnchor, constant: 22),
            s.centerXAnchor.constraint(equalTo: v.centerXAnchor),
            s.topAnchor.constraint(equalTo: t.bottomAnchor, constant: 10)
        ])
        view.addSubview(v)
        quietOverlay = v
    }

    /// 恢复正常界面（快捷控车那一趟结束、或用户下次真的打开 App 时）
    private func restoreUI() {
        UserDefaults.standard.set(false, forKey: "kcQuickOnly")
        webView?.isHidden = false
        view.backgroundColor = .white
    }

    @objc private func onAppActive() {
        // 只有“静默控车那一趟”收完（kcQuickDone）才还原；否则刚启动这一下会把黑屏撤掉、露出网页
        if UserDefaults.standard.bool(forKey: "kcQuickOnly"),
           UserDefaults.standard.bool(forKey: "kcQuickDone") {
            UserDefaults.standard.set(false, forKey: "kcQuickDone")
            restoreUI()
        }
    }

    /// 卸掉遮罩并让 App 自己退到后台（用户看到的就是回到了桌面）
    private func leaveQuiet() {
        quietTimer?.cancel()
        quietTimer = nil
        guard quietOverlay != nil else { return }
        quietOverlay?.removeFromSuperview()
        quietOverlay = nil
        let sel = NSSelectorFromString("suspend")
        if UIApplication.shared.responds(to: sel) {
            UIApplication.shared.perform(sel)
        }
    }

    private func loadIndex() {
        guard let dir = Bundle.main.url(forResource: "www", withExtension: nil) else {
            showFallback("资源目录 www 未打包进 App")
            return
        }
        let index = dir.appendingPathComponent("index.html")
        webView.loadFileURL(index, allowingReadAccessTo: dir)
    }

    private func showFallback(_ text: String) {
        let label = UILabel(frame: view.bounds)
        label.numberOfLines = 0
        label.textAlignment = .center
        label.textColor = .darkGray
        label.text = text
        view.addSubview(label)
    }

    // 外部链接交给系统 Safari 处理，避免在 App 内跳出
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url,
           navigationAction.navigationType == .linkActivated,
           !url.isFileURL {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    /// 页面加载完：告诉网页"这台机器有桌面小组件"，并补执行冷启动时点的那条指令
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("window.__kcSet && window.__kcSet('widget', true)", completionHandler: nil)
        if let c = UserDefaults.standard.string(forKey: "kcPendingCmd"), !c.isEmpty {
            UserDefaults.standard.removeObject(forKey: "kcPendingCmd")
            runWidgetCmd(c)
        }
        if let r = UserDefaults.standard.string(forKey: "kcPendingRoute"), !r.isEmpty {
            UserDefaults.standard.removeObject(forKey: "kcPendingRoute")
            // 页面刚加载完，给它一拍初始化再切路由
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                self?.runQuickRoute(r)
            }
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // MARK: - 原生 HTTP 桥

    /// 注入网页的通知桥，接口名与安卓侧 KCNotify 对齐
    static let kcNotifyJS = """
    (function(){
      if (window.KCNotify) return;
      var st = { state:'off', perm:false, stable:false, widget:false };
      function post(m,a){
        try { window.webkit.messageHandlers.kcNotify.postMessage({m:m, a:(a===undefined||a===null)?'':String(a)}); } catch(e){}
      }
      window.__kcSet = function(k,v){ st[k]=v; };
      window.KCNotify = {
        ok: function(){ return true; },
        state: function(){ return st.state; },
        notifOn: function(){ return !!st.perm; },
        batteryOn: function(){ return true; },
        stableOn: function(){ return !!st.stable; },
        hasWidget: function(){ return !!st.widget; },
        askNotif: function(){ post('askNotif'); },
        askBattery: function(){ post('askBattery'); },
        test: function(){ post('test'); },
        start: function(j){ post('start', j); },
        stop: function(){ post('stop'); },
        setStable: function(b){ post('setStable', b?1:0); },
        push: function(j){ post('push', j); },
        mtSet: function(j){ post('mtSet', j); },
        widgetCfg: function(j){ post('widgetCfg', j); },
        widgetSess: function(j){ post('widgetSess', j); },
        saveCarPhoto: function(j){ post('saveCarPhoto', j); },
        pickCarFile: function(){ post('pickCarFile'); },
        pickCarPhoto: function(){ post('pickCarPhoto'); },
        clearCarPhoto: function(){ post('clearCarPhoto'); },
        hasCarPhoto: function(){ return !!st.carPhoto; }
      };
    })();
    """

    /// 注入网页的蓝牙桥：名字与安卓的 AndroidBle 一致，签名 call(action, argJSON, cbId)
    static let kcBleJS = """
    (function(){
      if (window.AndroidBle) return;
      window.AndroidBle = {
        // iOS 壳没有原生的 YZ / 配对表 / 蓝牙总开关通道，
        // 这里如实告诉网页，别让 bundle.js 误判成“原生接管”后整条链路报错
        yzSupported: false,
        platform: 'ios',
        call: function(action, arg, cb){
          try {
            window.webkit.messageHandlers.kcBle.postMessage({
              action: String(action || ''),
              arg: (arg === undefined || arg === null) ? '{}' : String(arg),
              cb: String(cb || '')
            });
          } catch (e) {}
        }
      };
    })();
    """

    /// 注入网页的 UI 桥：名字与安卓的 AndroidUi 一致（深色、震动、摇一摇、相机、通讯录）
    static let androidUiJS = """
    (function(){
      if (window.AndroidUi) return;
      function post(m,a){
        try { window.webkit.messageHandlers.kcUi.postMessage({m:m, a:(a===undefined||a===null)?'':String(a)}); } catch(e){}
      }
      window.AndroidUi = {
        dark: function(v){ post('dark', v); },
        vibrate: function(ms){ post('vibrate', ms); },
        shake: function(on, lv){ post('shake', String(on)); },
        askCamera: function(){ post('askCamera'); },
        pickContact: function(){ post('pickContact'); },
        quickDone: function(){ post('quickDone'); },
        openPke: function(){ post('openPke'); },
        openBlue: function(){ post('openBlue'); },
        pinWidget: function(k){ post('pinWidget', k); },
        pkeReport: function(s){ post('pkeReport', s); },
        diagUpdate: function(s){ post('diag', s); }
      };
      // 每 3 秒把链路握手状态报给原生，PKE 页日志里能看到到底有没有握手
      setInterval(function(){
        try{
          if(!window.ble || !window.ble.pairDiag) return;
          var d = window.ble.pairDiag();
          if(!d) return;
          var t = '密钥' + (d.key ? '有' : '无') + ' 已发' + d.sent + '帧 已收' + d.got + '帧 握手' +
            (d.ready ? '完成' : '未完成') + ' 连接' + (d.connected ? '是' : '否');
          if (window.AndroidUi && window.AndroidUi.diagUpdate) window.AndroidUi.diagUpdate(t);
        }catch(e){}
      }, 3000);
      function rp(t){ try { if (window.AndroidUi && window.AndroidUi.pkeReport) window.AndroidUi.pkeReport(t); } catch (e) {} }
      window.__kcPkeBeacon = function(){
        if (!window.ble || !window.ble.pkeBeacon) { rp('信标通道没就绪'); return false; }
        var seq = ['lock', 'unlock', 'shake'];
        var i = 0;
        function step(){
          if (i >= seq.length) { rp('39 信标全部发完'); return; }
          var k = seq[i++];
          try {
            Promise.resolve(window.ble.pkeBeacon(k)).then(
              function(){ rp('信标 ' + k + ' 已发'); setTimeout(step, 900); },
              function(e){ rp('信标 ' + k + ' 没发：' + ((e && e.message) || e)); setTimeout(step, 900); });
          } catch (e) { rp('信标出错：' + ((e && e.message) || e)); }
        }
        step();
        return true;
      };
      var kcKeepT = null;
      function kcKeepStart(){
        if (kcKeepT) return;
        kcKeepT = setInterval(function(){
          try {
            var st = (window.ble && window.ble.state) ? window.ble.state : {};
            if (st && st.connected === true && st.ready === true && window.ble.keepTouch) window.ble.keepTouch();
          } catch (e) {}
        }, 6000);
      }
      function kcKeepStop(){ if (kcKeepT) { clearInterval(kcKeepT); kcKeepT = null; } }
      window.__kcKeepOn = kcKeepStart;
      window.__kcKeepOff = kcKeepStop;
      window.__kcPkeAct = function(unlock){
        var fn = unlock ? 'unlock' : 'lock';
        // bundle 顶层原来只导出了 pke.lock/pke.unlock，没有 lock/unlock，自动感应一直卡在
        // “控车通道没就绪”——这一版两个入口都认，哪个在就用哪个
        function act(){
          if (window.ble && typeof window.ble[fn] === 'function') return window.ble[fn]();
          if (window.ble && window.ble.pke && typeof window.ble.pke[fn] === 'function') return window.ble.pke[fn]();
          throw new Error('控车通道没就绪');
        }
        function fire(){
          try {
            var p = act();
            Promise.resolve(p).then(
              function(){ rp((unlock ? '开锁' : '上锁') + '已送达（车机回包）'); },
              function(e){ rp((unlock ? '开锁' : '上锁') + '没送达：' + ((e && e.message) || e)); }
            );
            return true;
          } catch (e2) { rp('调用失败：' + ((e2 && e2.message) || e2)); return false; }
        }
        var st = (window.ble && window.ble.state) ? window.ble.state : {};
        if (!st || st.connected !== true) {
          rp('网页这边还没连上车机，先补一次连接');
          try { if (window.__kcNativeLinked) window.__kcNativeLinked(); } catch (e0) {}
          setTimeout(fire, 2600);
          return true;
        }
        return fire();
      };
    })();
    """


    /// 头像上传：把网页压好的 160×160 JPEG(base64) 用 multipart 传到免费图床，
    /// 只把 7~8 位图片 id 回调给网页（车辆备注位只有 52 个字符，存不下整条网址）。
    private func uploadAvatar(b64: String, cb: String) {
        guard let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) else {
            webView.evaluateJavaScript("window.__avatarUp&&window.__avatarUp(\(jsLiteral(cb)),0,\"\",\"\")", completionHandler: nil)
            return
        }
        let boundary = "----kcav\(Int(Date().timeIntervalSince1970 * 1000))"
        var body = Data()
        func add(_ s: String) { if let d = s.data(using: .utf8) { body.append(d) } }
        add("--\(boundary)\r\nContent-Disposition: form-data; name=\"key\"\r\n\r\n6d207e02198a847aa98d0a2a901485a5\r\n")
        add("--\(boundary)\r\nContent-Disposition: form-data; name=\"format\"\r\n\r\njson\r\n")
        add("--\(boundary)\r\nContent-Disposition: form-data; name=\"source\"; filename=\"av.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n")
        body.append(data)
        add("\r\n--\(boundary)--\r\n")

        var req = URLRequest(url: URL(string: "https://freeimage.host/api/1/upload")!)
        req.httpMethod = "POST"
        req.timeoutInterval = 60
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.setValue("kongche-app", forHTTPHeaderField: "User-Agent")
        req.httpBody = body

        weak var weakSelf = self
        URLSession.shared.dataTask(with: req) { d, _, _ in
            var id = "", url = ""
            if let d = d,
               let obj = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
               let img = obj["image"] as? [String: Any] {
                id = (img["id_encoded"] as? String) ?? ""
                url = (img["url"] as? String) ?? ""
            }
            let js = "window.__avatarUp&&window.__avatarUp(\(weakSelf?.jsLiteral(cb) ?? "\"\""),\(id.isEmpty ? 0 : 1),\(weakSelf?.jsLiteral(id) ?? "\"\""),\(weakSelf?.jsLiteral(url) ?? "\"\""))"
            DispatchQueue.main.async { weakSelf?.webView.evaluateJavaScript(js, completionHandler: nil) }
        }.resume()
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        if message.name == "kcNotify" {
            if let body = message.body as? [String: Any] { KCNotify.shared.handle(body) }
            return
        }
        if message.name == "kcBle" {
            if let body = message.body as? [String: Any] {
                KCBluetooth.shared.handle(action: body["action"] as? String ?? "",
                                          argJSON: body["arg"] as? String ?? "{}",
                                          cb: body["cb"] as? String ?? "")
            }
            return
        }
        if message.name == "kcAvatar" {
            if let body = message.body as? [String: Any],
               let b64 = body["b64"] as? String,
               let cb = body["cb"] as? String {
                uploadAvatar(b64: b64, cb: cb)
            }
            return
        }
        if message.name == "kcUi" {
            if let body = message.body as? [String: Any] { handleUi(body) }
            return
        }
        guard message.name == "iosHttp",
              let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let urlStr = body["url"] as? String,
              let url = URL(string: urlStr) else { return }

        let method = (body["method"] as? String) ?? "GET"
        let headers = body["headers"] as? [String: Any] ?? [:]
        let rawBody = body["body"] as? String

        weak var weakSelf = self
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            var req = URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 60)
            req.httpMethod = method
            for (k, v) in headers {
                if let s = v as? String { req.setValue(s, forHTTPHeaderField: k) }
            }
            if req.value(forHTTPHeaderField: "Cookie") == nil, !cookies.isEmpty {
                let str = cookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
                req.setValue(str, forHTTPHeaderField: "Cookie")
            }
            if let b = rawBody, method != "GET" { req.httpBody = b.data(using: .utf8) }

            URLSession.shared.dataTask(with: req) { data, resp, err in
                let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
                var text = ""
                if let d = data, let s = String(data: d, encoding: .utf8) { text = s }
                if status == 0, let e = err { text = e.localizedDescription }
                if let hresp = resp as? HTTPURLResponse {
                    let store = weakSelf?.webView.configuration.websiteDataStore.httpCookieStore
                    for (k, v) in hresp.allHeaderFields {
                        if let name = k as? String, name.lowercased() == "set-cookie", let val = v as? String {
                            let parts = val.components(separatedBy: ";")
                            let kv = parts[0].components(separatedBy: "=")
                            if kv.count >= 2, let host = url.host {
                                let props: [HTTPCookiePropertyKey: Any] = [
                                    .name: kv[0],
                                    .value: kv.dropFirst().joined(separator: "="),
                                    .domain: host,
                                    .path: "/"
                                ]
                                if let c = HTTPCookie(properties: props) {
                                    store?.setCookie(c, completionHandler: nil)
                                }
                            }
                        }
                    }
                }
                DispatchQueue.main.async {
                    guard let self = weakSelf else { return }
                    let js = "window.__iosHttpDone(\(self.jsLiteral(id)), \(status), \(self.jsLiteral(text)));"
                    self.webView.evaluateJavaScript(js, completionHandler: nil)
                }
            }.resume()
        }
    }

    // MARK: - UI 桥（震动 / 通讯录）

    private func handleUi(_ body: [String: Any]) {
        let m = body["m"] as? String ?? ""
        switch m {
        case "vibrate":
            AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        case "pickContact":
            let picker = CNContactPickerViewController()
            picker.delegate = self
            present(picker, animated: true, completion: nil)
        case "openPke":
            // 原生 PKE 设置页：不再用网页壳，蓝牙/组帧全在原生里做
            let vc = KCPKEViewController()
            vc.modalPresentationStyle = .fullScreen
            present(vc, animated: true, completion: nil)
        case "openBlue":
            // 原生「蓝牙扫描 / 连接」页：扫描、连接、断开、状态全在原生做
            let bvc = KCBlueViewController()
            bvc.modalPresentationStyle = .fullScreen
            present(bvc, animated: true, completion: nil)
        case "pinWidget":
            // iPhone 没有“一键上图”这回事，只能走系统的添加小组件流程
            let a = UIAlertController(title: "添加桌面卡片",
                                      message: "回到桌面，长按空白处 → 点左上角「+」→ 搜索「云联数字钥匙」→ 选尺寸 → 添加。",
                                      preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "知道了", style: .default, handler: nil))
            present(a, animated: true, completion: nil)
        case "diag":
            KCBluetooth.shared.lastDiag = body["a"] as? String ?? ""
        case "pkeReport":
            KCBluetooth.shared.pkeLog?("车机：" + (body["a"] as? String ?? ""))
        case "encset":
            // PKE 页的“加密链路”开关：开了才把开锁/上锁走 FF12 加密，默认关，随时能关回来
            let on = (body["on"] as? Bool) ?? ((body["on"] as? String) == "1")
            UserDefaults.standard.set(on ? "1" : "0", forKey: "kc_pke_enc")
            KCBluetooth.shared.pkeLog?(on ? "加密链路已打开（控车走 FF12，需要先握手成功）" : "加密链路已关闭，回到明文通道")
        case "quickDone":
            // 指令已经发出去：闪一下状态就退回桌面
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                self?.leaveQuiet()
            }
        default:
            break
        }
    }

    func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        let name = CNContactFormatter.string(from: contact, style: .fullName) ?? ""
        var num = ""
        if let p = contact.phoneNumbers.first { num = p.value.stringValue }
        let js = "window.__contactPicked&&window.__contactPicked(\(jsLiteral(name)),\(jsLiteral(num)))"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private func jsLiteral(_ s: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [s], options: []),
           let str = String(data: data, encoding: .utf8) {
            return String(str.dropFirst().dropLast())
        }
        return "\"\""
    }
}
