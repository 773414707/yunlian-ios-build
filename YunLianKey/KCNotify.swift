import Foundation
import UIKit
import UserNotifications
import WebKit
import PhotosUI
import UniformTypeIdentifiers

/// iOS 版状态通知：把网页侧的「状态通知」设置接到系统本地通知上。
/// 说明：iOS 不允许第三方 App 常驻后台轮询，所以熄火巡查只在 App 前台（以及退后台后的几十秒宽限期内）进行，
/// 熄火后彻底退出 App 的情况收不到——这是系统限制，不是开关问题。
final class KCNotify: NSObject, UNUserNotificationCenterDelegate {

    static let shared = KCNotify()

    private let d = UserDefaults.standard
    private var tick: Timer?
    private var bgTask: UIBackgroundTaskIdentifier = .invalid
    private weak var webView: WKWebView?
    private var checking = false
    private var lastGuardAt: TimeInterval = 0
    /// 1.0.1819 诊断：授权到底给没给、发出去几条、上次查询什么时候，都摊在「状态通知」页上
    private var firedCount = 0
    private var lastErr = ""
    private var lastCheckAt: TimeInterval = 0
    private var authDesc = "还没问过"
    private var selfCheckDone = false

    // MARK: - 与网页握手

    func attach(_ web: WKWebView) {
        webView = web
        UNUserNotificationCenter.current().delegate = self
        refreshPerm { _, _ in }
        /* 页面每次加载完，把已经拿到的设备 Token 再交给网页一次：换页、重进 App 都能把登记补齐 */
        if let t = d.string(forKey: "kcApnsToken"), !t.isEmpty {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
                self?.evalApns("window.__kcApns && window.__kcApns(\(self?.jsString(t) ?? "\"\""), \"\");")
            }
        }
    }

    // MARK: - APNs 远程推送（1.0.1822）

    /// 系统给的设备 Token：存本地 + 交给网页，由网页调平台 102101 登记
    func setApnsToken(_ hex: String) {
        guard !hex.isEmpty else { return }
        d.set(hex, forKey: "kcApnsToken")
        d.removeObject(forKey: "kcApnsErr")
        evalApns("window.__kcApns && window.__kcApns(\(jsString(hex)), \"\");")
        pushState()
        registerPush()
        /* 1.0.1821 排查版：把 Token 也写进「提醒记录」，截图就能带走 */
        AlertStore.append(title: "推送自检 Token", text: hex)
    }

    /// 把设备 Token 登记到平台：102101 设备推送注册；已绑车再用 102106 补上 tid
    func registerPush() {
        let tok = d.string(forKey: "kcApnsToken") ?? ""
        guard !tok.isEmpty else { return }
        let ssk = quickSess("ssk", "kcSsk")
        let tid = quickSess("tid", "kcTid")
        var uid = quickSess("uid", "kcUid")
        if uid.isEmpty { uid = "00000000" }
        guard !ssk.isEmpty else { return }          // 还没登录：等登录完再登记
        /* 1.0.1821 通道对齐版：照原厂 sync_pushtoken 的做法，每次启动/登录都静默重报一次，
           不再按「已发过」跳过——原厂就是这个节奏 */
        let mark = tok + "|" + uid + "|" + tid
        var b: [String: String] = ["luid": uid, "pushchnl": "apns",
                                   "pushid": tok, "timezone": "28800"]
        let code = tid.isEmpty ? "102101" : "102106"
        if !tid.isEmpty { b["tid"] = tid }
        let url = d.string(forKey: "kcBase") ?? "https://www.zxy268.com/wxapp/do"
        post(url, pushBody(code: code, tid: tid, ssk: ssk, uid: uid, b: b)) { [weak self] raw in
            guard let self = self else { return }
            if raw.contains("000000") {
                self.d.set(mark, forKey: "kcApnsReg")
                self.d.removeObject(forKey: "kcApnsErr")
                AlertStore.append(title: "推送自检 上报成功", text: "\(code) 回 000000，平台已收下这台手机的 Token")
            } else {
                self.d.set("登记失败：" + String(raw.prefix(120)), forKey: "kcApnsErr")
                AlertStore.append(title: "推送自检 上报失败", text: "\(code) 回：\(String(raw.prefix(200)))")
            }
        }
    }

    private func pushBody(code: String, tid: String, ssk: String, uid: String,
                          b: [String: String]) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd"
        let t = DateFormatter()
        t.locale = Locale(identifier: "en_US_POSIX")
        t.dateFormat = "HHmmss"
        let rnd = String(Int.random(in: 10000...99999))
        /* 1.0.1821 通道对齐版：报文头照原厂「格航控车」和接口文档来，
           不再自造 build_make=ios / build_model=ios-app，平台侧才认得出这是 iOS 客户端 */
        let dev = UIDevice.current
        let head: [String: String] = [
            "ver": "1.0", "aver": "1.1.5.1", "lver": "0.0.0", "caver": "", "skeng": "1.0.0",
            "code": code, "consumer_ssn": uid + rnd,
            "trans_date": f.string(from: Date()), "trans_time": t.string(from: Date()),
            "build_make": "iPhone", "distribute": "whkc",
            "build_model": dev.model, "build_release": dev.systemVersion,
            "chnl": "ios", "devcfg": ""
        ]
        let app: [String: String] = ["ssk": ssk, "uid": uid, "lang": "cn", "tid": tid,
                                     "timezone": "28800", "chnl": "ios", "devcfg": "", "ver": "1.0"]
        let root: [String: Any] = ["sys_head": head, "app_head": app, "body": b]
        if let data = try? JSONSerialization.data(withJSONObject: root),
           let s = String(data: data, encoding: .utf8) { return s }
        return "{}"
    }

    /// 拿不到 Token 的原因（描述文件没开推送、用户关了通知等）
    func setApnsError(_ msg: String) {
        d.set(msg, forKey: "kcApnsErr")
        evalApns("window.__kcApns && window.__kcApns(\"\", \(jsString(msg)));")
        pushState()
    }

    /// 远程推送到达：落一条提醒记录（和本地提醒同一套存储），并让页面刷新
    func receiveRemote(_ userInfo: [AnyHashable: Any]) {
        let aps = (userInfo["aps"] as? [String: Any]) ?? [:]
        let alert = (aps["alert"] as? [String: Any]) ?? [:]
        let title = (alert["title"] as? String) ?? (userInfo["kcTitle"] as? String) ?? "车辆提醒"
        let body = (alert["body"] as? String) ?? (userInfo["kcBody"] as? String) ?? ""
        guard !body.isEmpty else { return }
        AlertStore.append(title: title, text: body)
        evalApns("window.__kcRemoteAlert && window.__kcRemoteAlert(\(jsString(title)), \(jsString(body)));")
        pushState()
    }

    private func evalApns(_ js: String) {
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func handle(_ body: [String: Any]) {
        let m = (body["m"] as? String) ?? ""
        let a = (body["a"] as? String) ?? ""
        switch m {
        case "askNotif":  askNotif()
        case "askBattery": askNotif()           // iOS 无电池优化白名单，等同再确认一次授权
        case "test":      test()
        case "start":     start(a)
        case "stop":      stop()
        case "setStable": d.set(a == "1", forKey: "kcStable")
        case "push":      KCWidgetStore.saveSnapshot(a)   // 车况快照 -> App Group -> 桌面小组件
        case "mtSet":     d.set(a, forKey: "kcMaint")
        case "widgetCfg": KCWidgetStore.saveCfg(a)
        case "widgetSess": KCWidgetStore.saveSession(a)   // 登录票据给小组件用，卡片按钮才不用开 App
        case "saveCarPhoto": saveCarPhotoBase64(a)
        case "pickCarFile": pickCarFile()
        case "pickCarPhoto": pickCarPhoto()
        case "clearCarPhoto": KCWidgetStore.clearCarPhoto()
        // ---- 1.0.1760：对齐安卓 NotifyBridge 的其余入口 ----
        case "setWash":     setWash(a)
        case "setHbBit":    setHbBit(a)
        case "diag":        d.set(a, forKey: "kcNotifyDiag")
        case "alertClear":  AlertStore.clear()
        case "tripClear":   d.set("[]", forKey: "kcTrip")
        case "setTimers":   setTimers(a)
        case "timerTest":   d.set(Date().timeIntervalSince1970, forKey: "kcTimerTestAt")
        case "openSettings": openSettings()
        default: break
        }
        pushState()
    }

    /// 供外部（页面加载完）主动推一次状态给网页
    func syncToWeb() {
        pushState()
    }

    /// 把内核状态写回网页，供 viewNotify 渲染「后台守护：运行中 / 未运行」
    private func pushState() {
        let running = (tick != nil)
        let perm = d.bool(forKey: "kcPermOn")
        let js = "window.__kcSet && window.__kcSet('state','\(running ? "on" : "off")');" +
                 "window.__kcSet && window.__kcSet('perm', \(perm ? "true" : "false"));" +
                 "window.__kcSet && window.__kcSet('stable', \(d.bool(forKey: "kcStable") ? "true" : "false"));" +
                 "window.__kcSet && window.__kcSet('alerts', \(jsString(AlertStore.json())));" +
                 "window.__kcSet && window.__kcSet('timers', \(jsString(d.string(forKey: "kcTimers") ?? "[]")));" +
                 "window.__kcSet && window.__kcSet('timerNext', \(jsString(d.string(forKey: "kcTimerNext") ?? "")));" +
                 "window.__kcSet && window.__kcSet('timerLast', \(jsString(d.string(forKey: "kcTimerLast") ?? "")));" +
                 "window.__kcSet && window.__kcSet('diagInfo', \(jsString(d.string(forKey: "kcNotifyDiag") ?? "")));" +
                 "window.__kcSet && window.__kcSet('trip', \(jsString(d.string(forKey: "kcTrip") ?? "[]")));" +
                 "window.__kcSet && window.__kcSet('diagLine', \(jsString(diagLine())));" +
                 "window.__kcDiag && window.__kcDiag(\(jsString(diagLine())));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - 1.0.1760 新增：洗车/心跳位/定时（与安卓 NotifyBridge 同名同参）

    private func jsString(_ s: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [s], options: []),
           let out = String(data: data, encoding: .utf8) {
            return String(out.dropFirst().dropLast())
        }
        return "\"\""
    }

    /// arg 形如 "1|1765..." -> on / 时间戳
    private func setWash(_ a: String) {
        let parts = a.split(separator: "|")
        let on = parts.count > 0 && parts[0] == "1"
        let ts = parts.count > 1 ? (Double(parts[1]) ?? 0) : 0
        d.set(on, forKey: "kcWashOn")
        d.set(ts, forKey: "kcWashAt")
    }

    /// arg 形如 "字节位|位号"：心跳位标记，仅本地留存，供诊断显示
    private func setHbBit(_ a: String) {
        d.set(a, forKey: "kcHbBit")
    }

    /// 定时预约：iOS 不申请后台常驻，执行交给云端预约，这里只留存展示用的那条记录
    private func setTimers(_ a: String) {
        d.set(a, forKey: "kcTimers")
        var next = ""
        var last = ""
        if let data = a.data(using: .utf8),
           let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] {
            let fmt = DateFormatter()
            fmt.dateFormat = "HH:mm"
            let now = Date()
            for it in arr {
                let onNum = (it["on"] as? NSNumber)?.intValue ?? 0
                let on = (onNum == 1)
                let hh = (it["hh"] as? Int) ?? Int((it["time"] as? String)?.prefix(2) ?? "") ?? -1
                let mm = (it["mm"] as? Int) ?? 0
                if !on || hh < 0 { continue }
                var comp = Calendar.current.dateComponents([.year, .month, .day], from: now)
                comp.hour = hh
                comp.minute = mm
                comp.second = 0
                if let t = Calendar.current.date(from: comp) {
                    let txt = fmt.string(from: t)
                    if t > now { if next.isEmpty { next = txt } } else if last.isEmpty { last = txt }
                }
            }
        }
        d.set(next, forKey: "kcTimerNext")
        d.set(last, forKey: "kcTimerLast")
    }

    // MARK: - 自定义车模（从相册选一张图给桌面卡片用）

    private var picker: PHPickerViewController?
    private var filePicker: UIDocumentPickerViewController?

    /// 文件 App 里的车模图：网页读不到别的 App 容器里的文件（沙箱拦着），只能原生取。
    func pickCarFile() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let host = self.topVC() else {
                self.backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
                return
            }
            let p = UIDocumentPickerViewController(forOpeningContentTypes: [.image], asCopy: true)
            p.delegate = self
            p.allowsMultipleSelection = false
            self.filePicker = p
            host.present(p, animated: true, completion: nil)
        }
    }

    /// 读选中的图 -> 缩图存进卡片共享区 -> 回调网页
    fileprivate func finishCarFile(_ url: URL?) {
        guard let url = url else {
            backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
            return
        }
        let scoped = url.startAccessingSecurityScopedResource()
        var img: UIImage? = UIImage(contentsOfFile: url.path)
        if img == nil, let d = try? Data(contentsOf: url) { img = UIImage(data: d) }
        if scoped { url.stopAccessingSecurityScopedResource() }
        guard let pic = img else {
            backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
            return
        }
        let ok = KCWidgetStore.saveCarPhoto(pic) && KCWidgetStore.hasCarPhoto()
        backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(\(ok ? 1 : 0));}catch(e){}")
    }

    /// 网页里选好图、缩到 1200 宽后丢 base64 过来，这里解码写进卡片共享区。
    /// 走这条路不用弹原生相册控制器，选完页面也不会变成"点不动"。
    func saveCarPhotoBase64(_ b64: String) {
        let s = b64.contains(",") ? String(b64.split(separator: ",").last ?? "") : b64
        guard !s.isEmpty,
              let data = Data(base64Encoded: s, options: .ignoreUnknownCharacters),
              let img = UIImage(data: data) else {
            backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
            return
        }
        let ok = KCWidgetStore.saveCarPhoto(img) && KCWidgetStore.hasCarPhoto()
        backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(\(ok ? 1 : 0));}catch(e){}")
    }

    func pickCarPhoto() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let host = self.topVC() else {
                self.backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
                return
            }
            var cfg = PHPickerConfiguration(photoLibrary: .shared())
            cfg.filter = .images
            cfg.selectionLimit = 1
            let p = PHPickerViewController(configuration: cfg)
            p.delegate = self
            self.picker = p
            host.present(p, animated: true, completion: nil)
        }
    }

    private func topVC() -> UIViewController? {
        var vc = webView?.window?.rootViewController
        if vc == nil {
            vc = UIApplication.shared.connectedScenes
                .compactMap { ($0 as? UIWindowScene)?.keyWindow }
                .first?.rootViewController
        }
        while let p = vc?.presentedViewController { vc = p }
        return vc
    }

    private func backToJS(_ js: String) {
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - 权限

    private func refreshPerm(_ done: @escaping (Bool, Bool) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let on = (s.authorizationStatus == .authorized || s.authorizationStatus == .provisional)
            let st = s.authorizationStatus
            DispatchQueue.main.async {
                self.authDesc = (st == .authorized || st == .provisional) ? "已允许"
                    : (st == .denied ? "被拒绝（要去设置里打开）"
                    : (st == .notDetermined ? "还没问过" : "未知"))
                self.d.set(on, forKey: "kcPermOn")
                done(on, s.authorizationStatus == .denied)
                self.pushState()
                self.webView?.evaluateJavaScript("window.__permBack && window.__permBack();", completionHandler: nil)
            }
        }
    }

    /// App 一启动就试着要一次授权。iOS 的授权框一个 App 只弹一次，
    /// 以前只在网页里点「去打开」才申请，用户没点过就永远是「未授权」，通知一条也发不出来。
    func askNotifIfNeeded() {
        refreshPerm { ok, denied in
            if ok { return }
            if denied { self.warnDenied(); return }
            self.askNotif()
        }
    }

    /// 授权被拒过：iOS 不会再弹框，只能当面提示一次，并给一个直接去设置的按钮
    private func warnDenied() {
        guard !d.bool(forKey: "kcDeniedWarned1819") else { return }
        d.set(true, forKey: "kcDeniedWarned1819")
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.6) {
            guard let vc = self.topVC() else { return }
            let a = UIAlertController(title: "通知被关掉了",
                                      message: "「智谷车联」的通知在系统里是关闭状态，所以一条提醒都弹不出来。点「去打开」，把「允许通知」打开就正常了。",
                                      preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "去打开", style: .default) { _ in self.openSettings() })
            a.addAction(UIAlertAction(title: "以后再说", style: .cancel))
            vc.present(a, animated: true)
        }
    }

    /// 1.0.1819：App 一起来就把整条通知链路自己撑起来 —— 不靠用户先点进「状态通知」页，
    /// 也不靠网页来 start()。安卓就是这样开机自巡的，苹果这边以前少了这一步，所以一条都不弹。
    func bootstrap() {
        // 1) 先把授权问一次（iOS 一个 App 只给一次机会）
        askNotifIfNeeded()
        // 2) 网页没 start 过：从 App Group（登录时网页写进去的那份票据）把会话捞回来
        if (d.string(forKey: "kcSsk") ?? "").isEmpty || (d.string(forKey: "kcTid") ?? "").isEmpty {
            let g = UserDefaults(suiteName: KCWidgetStore.group)
            let ssk = g?.string(forKey: "ssk") ?? ""
            let tid = g?.string(forKey: "tid") ?? ""
            let uid = g?.string(forKey: "uid") ?? ""
            if !ssk.isEmpty && !tid.isEmpty {
                d.set(ssk, forKey: "kcSsk")
                d.set(tid, forKey: "kcTid")
                if !uid.isEmpty { d.set(uid, forKey: "kcUid") }
                if d.integer(forKey: "kcIv") == 0 { d.set(60, forKey: "kcIv") }
                if d.integer(forKey: "kcWait") == 0 { d.set(60, forKey: "kcWait") }
                if d.integer(forKey: "kcVolt") == 0 { d.set(120, forKey: "kcVolt") }
                if d.object(forKey: "kcAlerts") == nil { d.set(1, forKey: "kcAlerts") }
            }
        }
        // 3) 有票据就自己把巡查跑起来（前台一直查，退后台靠蓝牙保活那段）
        if tick == nil,
           !(d.string(forKey: "kcSsk") ?? "").isEmpty,
           !(d.string(forKey: "kcTid") ?? "").isEmpty {
            reschedule()
        }
        // 4) 授权到手就发一条「通知已开启」，让用户当场看见通知通不通
        readyPing()
        // 1.0.1822：按用户要求隐藏「推送自检」弹窗，不再自动弹出；上报结果仍写入本地状态，需要时再查
        // （原排查用：启动 5 秒后调用 showSelfCheck()）
    }

    // MARK: - 1.0.1821 排查版：推送自检
    /// 弹出设备 Token 与上报结果，用户整屏截图即可，不需要连电脑看日志
    func showSelfCheck() {
        if selfCheckDone { return }
        selfCheckDone = true
        let tok = d.string(forKey: "kcApnsToken") ?? ""
        let reg = d.string(forKey: "kcApnsReg") ?? ""
        let err = d.string(forKey: "kcApnsErr") ?? ""
        var lines: [String] = []
        if tok.isEmpty {
            lines.append("Token：还没拿到")
            lines.append("（系统没下发：多半是通知没允许，或装机后没重开 App）")
        } else {
            lines.append("Token：")
            lines.append(tok)
        }
        lines.append("")
        lines.append(reg.isEmpty ? "上报平台：还没成功" : "上报平台：已经成功")
        if !err.isEmpty { lines.append("错误：\(err)") }
        lines.append("")
        lines.append("这一屏截图发出来就行")
        let msg = lines.joined(separator: "\n")
        DispatchQueue.main.async {
            guard let vc = KCNotify.topVC() else { return }
            let a = UIAlertController(title: "推送自检（排查版）", message: msg, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "好", style: .default))
            vc.present(a, animated: true)
        }
    }

    private static func topVC() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes
        for s in scenes {
            guard let ws = s as? UIWindowScene else { continue }
            for w in ws.windows where w.isKeyWindow {
                var t = w.rootViewController
                while let p = t?.presentedViewController { t = p }
                if let t = t { return t }
            }
        }
        return nil
    }

    /// 装完第一次打开、授权通过后发一条示例通知（只发一次）
    private func readyPing() {
        refreshPerm { ok, _ in
            guard ok, !self.d.bool(forKey: "kcReadyPing1819") else { return }
            self.d.set(true, forKey: "kcReadyPing1819")
            let c = UNMutableNotificationContent()
            c.title = "通知已开启"
            c.body = "车辆异常、车门没关、电压低这些，以后都会在这里提醒你。"
            c.sound = .default
            let req = UNNotificationRequest(identifier: "kc-ready-1819", content: c,
                                            trigger: UNTimeIntervalNotificationTrigger(timeInterval: 5, repeats: false))
            UNUserNotificationCenter.current().add(req) { [weak self] err in
                DispatchQueue.main.async {
                    if let e = err { self?.lastErr = "发送失败：" + e.localizedDescription }
                    else { self?.firedCount += 1 }
                    self?.pushState()
                }
            }
        }
    }

    func openSettings() {
        DispatchQueue.main.async {
            if let u = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(u)
            }
        }
    }

    /// 车况刷新时顺手查一次提醒（由蓝牙保活的那条 6 秒链驱动），
    /// 这样 App 在后台连着车机时也能像安卓一样弹提醒。
    func guardTick() {
        guard tick == nil || !(tick?.isValid ?? false) else { return }
        let now = Date().timeIntervalSince1970
        guard now - lastGuardAt >= 25 else { return }
        lastGuardAt = now
        check()
    }

    func askNotif() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            DispatchQueue.main.async {
                self.d.set(ok, forKey: "kcPermOn")
                if !ok {
                    // 被拒过就只能去系统设置里开
                    if let u = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(u)
                    }
                }
                self.pushState()
                self.webView?.evaluateJavaScript("window.__permBack && window.__permBack();", completionHandler: nil)
            }
        }
    }

    /// 授权状态给网页（notifOn）
    func permOn() -> Bool { d.bool(forKey: "kcPermOn") }

    // MARK: - 发通知

    private func fire(_ title: String, _ body: String) {
        // 1.0.1760：每发一条通知同时落一条提醒记录，网页「提醒记录」页才和安卓一样有内容
        AlertStore.append(title: title, text: body)
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        c.sound = .default
        let req = UNNotificationRequest(identifier: "kc-" + UUID().uuidString, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(req) { [weak self] err in
            guard let self = self else { return }
            DispatchQueue.main.async {
                if let e = err { self.lastErr = "发送失败：" + e.localizedDescription }
                else { self.firedCount += 1; self.lastErr = "" }
                self.pushState()
            }
        }
        pushState()
    }

    func test() {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            DispatchQueue.main.async {
                switch s.authorizationStatus {
                case .notDetermined:
                    self.askNotif()
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                        self.fire("云联数字钥匙", "这是一条测试通知：能收到说明通知已经通了。")
                    }
                case .denied:
                    self.lastErr = "通知权限被关了，去 设置→智谷车联→通知 打开"
                    self.pushState()
                    if let vc = self.topVC() {
                        let a = UIAlertController(title: "通知权限被关了",
                                                  message: "系统里「智谷车联」的通知是关闭的，测试通知发不出来。现在去打开？",
                                                  preferredStyle: .alert)
                        a.addAction(UIAlertAction(title: "去打开", style: .default) { _ in self.openSettings() })
                        a.addAction(UIAlertAction(title: "知道了", style: .cancel))
                        vc.present(a, animated: true)
                    }
                default:
                    self.fire("云联数字钥匙", "这是一条测试通知：能收到说明通知已经通了。")
                }
            }
        }
    }

    /// 系统给的后台刷新机会里跑一次巡查（BGAppRefreshTask 调这里）。
    /// 这一条不依赖 App 常驻，是真能在后台查到车况的路径。
    func runBackgroundCheck(_ done: @escaping () -> Void) {
        let ssk = d.string(forKey: "kcSsk") ?? ""
        let tid = d.string(forKey: "kcTid") ?? ""
        guard !ssk.isEmpty, !tid.isEmpty else { done(); return }
        post(d.string(forKey: "kcBase") ?? "https://www.zxy268.com/wxapp/do",
             body(tid: tid, ssk: ssk, uid: d.string(forKey: "kcUid") ?? "00000000")) { [weak self] raw in
            guard let self = self else { done(); return }
            self.lastCheckAt = Date().timeIntervalSince1970
            self.evaluate(raw)
            done()
        }
    }

    /// 页面上那行小字：授权 / 发了几条 / 上次查车况 / 守护状态
    func diagLine() -> String {
        var s = "通知：" + authDesc
        if firedCount > 0 { s += " · 已发出 \(firedCount) 条" }
        if lastCheckAt > 0 {
            let f = DateFormatter(); f.dateFormat = "HH:mm"
            s += " · 上次查车况 " + f.string(from: Date(timeIntervalSince1970: lastCheckAt))
        }
        s += " · 守护 " + ((tick != nil) ? "运行中" : "未运行")
        if !lastErr.isEmpty { s += " · ⚠ " + lastErr }
        return s
    }

    /// 前台也弹横幅（iOS 默认前台不显示）
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if #available(iOS 14.0, *) { completionHandler([.banner, .sound, .list]) }
        else { completionHandler([.alert, .sound]) }
    }

    // MARK: - 守护

    func start(_ json: String) {
        guard let data = json.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
        d.set(o["base"] as? String ?? "https://www.zxy268.com/wxapp/do", forKey: "kcBase")
        d.set(o["ssk"] as? String ?? "", forKey: "kcSsk")
        d.set(o["uid"] as? String ?? "00000000", forKey: "kcUid")
        d.set(o["tid"] as? String ?? "", forKey: "kcTid")
        d.set(o["plate"] as? String ?? "", forKey: "kcPlate")
        /* 登录完成、票据和车号都进来了：立刻把设备 Token 登记到平台（102101/102106），
           之后服务器就能直接把车门没关、电压低这类提醒推到这台手机 */
        registerPush()
        d.set(o["interval"] as? Int ?? 60, forKey: "kcIv")
        d.set(o["wait"] as? Int ?? 60, forKey: "kcWait")
        d.set(o["voltMin"] as? Int ?? 120, forKey: "kcVolt")
        d.set(o["lockgap"] as? Int ?? 10, forKey: "kcLockGap")
        d.set(o["alerts"] as? Int ?? 1, forKey: "kcAlerts")
        var items: [String] = []
        if let arr = o["items"] as? [Any] {
            for x in arr { if let s = x as? String { items.append(s) } }
        }
        d.set(items, forKey: "kcItems")
        reschedule()
        pushState()
    }

    func stop() {
        tick?.invalidate()
        tick = nil
        endBg()
        pushState()
    }

    private func reschedule() {
        tick?.invalidate()
        tick = nil
        guard !(d.string(forKey: "kcSsk") ?? "").isEmpty,
              !(d.string(forKey: "kcTid") ?? "").isEmpty else { pushState(); return }
        let iv = max(30, d.integer(forKey: "kcIv"))
        let t = Timer(timeInterval: TimeInterval(iv), repeats: true) { [weak self] _ in
            self?.check()
        }
        RunLoop.main.add(t, forMode: .common)
        tick = t
        check()
    }

    /// 退后台时申请一段宽限期，让巡查多活一会儿（最长约 30 秒，系统说了算）
    func didEnterBackground() {
        guard tick != nil, bgTask == .invalid else { return }
        bgTask = UIApplication.shared.beginBackgroundTask(withName: "kcGuard") { [weak self] in
            self?.endBg()
        }
    }

    /* 清图标角标：角标是推送报文 aps.badge 带下来的，App 不清就一直挂着 1 */
    func clearBadge() {
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(0) { _ in }
        } else {
            DispatchQueue.main.async { UIApplication.shared.applicationIconBadgeNumber = 0 }
        }
    }

    func willEnterForeground() {
        clearBadge()
        endBg()
        if tick != nil { check() }
        pushState()
    }

    private func endBg() {
        if bgTask != .invalid {
            UIApplication.shared.endBackgroundTask(bgTask)
            bgTask = .invalid
        }
    }

    // MARK: - 查一次车况

    private func check() {
        guard !checking else { return }
        let ssk = d.string(forKey: "kcSsk") ?? ""
        let tid = d.string(forKey: "kcTid") ?? ""
        guard !ssk.isEmpty, !tid.isEmpty else { return }
        checking = true
        post(d.string(forKey: "kcBase") ?? "https://www.zxy268.com/wxapp/do", body(tid: tid, ssk: ssk, uid: d.string(forKey: "kcUid") ?? "00000000")) { [weak self] raw in
            guard let self = self else { return }
            self.checking = false
            self.lastCheckAt = Date().timeIntervalSince1970
            self.evaluate(raw)
        }
    }

    /// 长按快捷项直接控车：不经过网页，App 一启动就由原生发请求，
    /// 发出去就可以立刻退回桌面，用户看不到任何自定义界面。
    func sendQuickCmd(_ key: String, done: (() -> Void)? = nil) {
        let codes: [String: String] = ["unlock": "303115", "lock": "303110",
                                       "engineOn": "303120", "engineOff": "303125",
                                       "find": "303101", "trunk": "303130", "trunkClose": "303131"]
        guard let code = codes[key] else { done?(); return }
        let ssk = quickSess("ssk", "kcSsk")
        let tid = quickSess("tid", "kcTid")
        var uid = quickSess("uid", "kcUid")
        if uid.isEmpty { uid = "00000000" }
        guard !ssk.isEmpty, !tid.isEmpty else { done?(); return }
        let payload = cmdBody(code: code, tid: tid, ssk: ssk, uid: uid, key: key)
        post(d.string(forKey: "kcBase") ?? "https://www.zxy268.com/wxapp/do", payload) { _ in
            done?()
        }
        // 兜底：网络再慢也不能把用户留在 App 里
        DispatchQueue.global().asyncAfter(deadline: .now() + 2.0) { done?() }
    }

    /// 票据优先从后台守护那份读，没有就读 App Group（登录时网页写进去的那份）
    private func quickSess(_ groupKey: String, _ stdKey: String) -> String {
        let a = d.string(forKey: stdKey) ?? ""
        if !a.isEmpty { return a }
        let g = UserDefaults(suiteName: KCWidgetStore.group)
        return g?.string(forKey: groupKey) ?? ""
    }

    private func cmdBody(code: String, tid: String, ssk: String, uid: String, key: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd"
        let t = DateFormatter()
        t.locale = Locale(identifier: "en_US_POSIX")
        t.dateFormat = "HHmmss"
        let rnd = String(Int.random(in: 10000...99999))
        let head: [String: String] = [
            "code": code, "consumer_ssn": uid + rnd,
            "trans_date": f.string(from: Date()), "trans_time": t.string(from: Date()),
            "build_make": "ios", "distribute": "whkc", "build_model": "ios-app",
            "build_release": "1.0.0", "chnl": "ios", "ver": "1.0"
        ]
        let app: [String: String] = ["ssk": ssk, "uid": uid, "lang": "cn", "tid": tid, "ver": "1.0"]
        var b: [String: String] = ["operator": "1", "tid": tid]
        if key == "unlock" { b["mode"] = "0" }
        if key == "lock" { b["mode"] = "1" }
        let root: [String: Any] = ["sys_head": head, "app_head": app, "body": b]
        if let data = try? JSONSerialization.data(withJSONObject: root),
           let s = String(data: data, encoding: .utf8) { return s }
        return "{}"
    }

    private func body(tid: String, ssk: String, uid: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd"
        let t = DateFormatter()
        t.locale = Locale(identifier: "en_US_POSIX")
        t.dateFormat = "HHmmss"
        let rnd = String(Int.random(in: 10000...99999))
        let head: [String: String] = [
            "code": "20101010", "consumer_ssn": uid + rnd,
            "trans_date": f.string(from: Date()), "trans_time": t.string(from: Date()),
            "build_make": "ios", "distribute": "whkc", "build_model": "ios-app",
            "build_release": "1.0.0", "chnl": "ios", "ver": "1.0"
        ]
        let app: [String: String] = ["ssk": ssk, "uid": uid, "lang": "cn", "tid": tid, "ver": "1.0"]
        let b: [String: String] = ["tid": tid, "ssk": ssk, "uid": uid]
        let root: [String: Any] = ["sys_head": head, "app_head": app, "body": b]
        if let data = try? JSONSerialization.data(withJSONObject: root),
           let s = String(data: data, encoding: .utf8) { return s }
        return "{}"
    }

    private func post(_ urlStr: String, _ payload: String, done: @escaping (String) -> Void) {
        guard let url = URL(string: urlStr) else { done(""); return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.httpBody = payload.data(using: .utf8)
        URLSession.shared.dataTask(with: req) { data, _, _ in
            let s = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            DispatchQueue.main.async { done(s) }
        }.resume()
    }

    // MARK: - 判定（与安卓侧同一套规则）

    private func evaluate(_ raw: String) {
        guard let data = raw.data(using: .utf8),
              let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let body = root["body"] as? [String: Any] else { return }
        let tid = d.string(forKey: "kcTid") ?? ""
        var rows: [[String: Any]] = []
        if let a = body["rows"] as? [[String: Any]] { rows = a }
        else if let a2 = body["dev"] as? [[String: Any]] { rows = a2 }
        guard !rows.isEmpty else { return }
        var row = rows[0]
        for r in rows { if (r["tid"] as? String ?? "") == tid { row = r; break } }

        var lloc: [String: Any] = [:]
        if let l = row["lloc"] as? [String: Any] { lloc = l }
        else if let ls = row["lloc"] as? String, let ld = ls.data(using: .utf8),
                let j = (try? JSONSerialization.jsonObject(with: ld)) as? [String: Any] { lloc = j }
        guard !lloc.isEmpty else { return }

        let vst = lloc["vst"] as? String ?? ""
        var volt = (lloc["volt"] as? NSNumber)?.doubleValue ?? 0
        var sdt = lloc["sdt"] as? String ?? ""
        if sdt.isEmpty { sdt = lloc["tdt"] as? String ?? "" }

        // 熄火判定：vst 第 3 字节 0x18（ACC / 发动机）都灭
        var b2v = -1
        if vst.count >= 6, let v = Int(vst.dropFirst(4).prefix(2), radix: 16) { b2v = v }
        let engineOff = (b2v >= 0 && (b2v & 0x18) == 0)
        guard engineOff else {
            d.set(0.0, forKey: "kcOffAt")
            d.set("", forKey: "kcLastSig")
            return
        }

        let now = Date().timeIntervalSince1970
        let sdtT = KCNotify.parseTime(sdt)
        var offAt = d.double(forKey: "kcOffAt")
        var offSdt = d.double(forKey: "kcOffSdt")
        if offAt == 0 {
            offAt = (sdtT > 0 && sdtT <= now) ? sdtT : now
            d.set(offAt, forKey: "kcOffAt")
            d.set(sdtT, forKey: "kcOffSdt")
            d.set("", forKey: "kcLastSig")
            return
        }
        let wait = TimeInterval(max(30, d.integer(forKey: "kcWait")))
        if now - offAt < wait { return }
        let fresh = (sdtT > 0 && offSdt > 0 && sdtT - offSdt >= 20)
        if !fresh && (now - offAt < wait * 2) { return }
        if fresh { d.set(sdtT, forKey: "kcOffSdt") }

        var issues: [String] = []
        var keys: [String] = []
        if vst.count >= 16 {
            let b0 = Int(vst.prefix(2), radix: 16) ?? 0
            let b1 = Int(vst.dropFirst(2).prefix(2), radix: 16) ?? 0
            var doors = ""
            if b0 & 0x08 != 0 { doors += "左前门 " }
            if b0 & 0x04 != 0 { doors += "右前门 " }
            if b0 & 0x02 != 0 { doors += "左后门 " }
            if b0 & 0x01 != 0 { doors += "右后门 " }
            if !doors.isEmpty { issues.append("车门未关：" + doors.trimmingCharacters(in: .whitespaces)); keys.append("door") }
            if b0 & 0x10 != 0 { issues.append("尾箱未关"); keys.append("trunk") }
            if b1 & 0x08 != 0 { issues.append("车窗未关"); keys.append("win") }
            if b1 & 0x10 != 0 { issues.append("天窗未关"); keys.append("top") }
        }
        if b2v >= 0 && (b2v & 0x20) == 0 { issues.append("车辆未锁，注意财物安全"); keys.append("lock") }
        if volt > 40 { volt /= 10 }
        if volt > 0 && volt < Double(d.integer(forKey: "kcVolt")) / 10.0 {
            issues.append(String(format: "电瓶电压偏低 %.1fV", volt)); keys.append("volt")
        }
        if sdtT > 0 && now - sdtT > 1800 {
            issues.append("车辆已 \(Int((now - sdtT) / 60)) 分钟没上报（可能停在地下/断电）"); keys.append("offline")
        }

        // 按开关过滤
        let items = d.stringArray(forKey: "kcItems") ?? []
        var i = issues.count - 1
        while i >= 0 {
            if !items.contains(keys[i]) { issues.remove(at: i); keys.remove(at: i) }
            i -= 1
        }

        let sig = keys.joined(separator: "|")
        let last = d.string(forKey: "kcLastSig") ?? ""
        let lockIssue = keys.contains("lock")
        var lockAt = d.double(forKey: "kcLockAlertAt")
        if !lockIssue && lockAt != 0 { d.set(0.0, forKey: "kcLockAlertAt"); lockAt = 0 }
        if lockIssue && lockAt == 0 && last.contains("lock") { d.set(now, forKey: "kcLockAlertAt"); lockAt = now }
        let gap = Double(max(2, d.integer(forKey: "kcLockGap"))) * 60
        let relock = lockIssue && lockAt > 0 && now - lockAt >= gap

        if sig != last {
            if issues.isEmpty { d.set(sig, forKey: "kcLastSig") }
            if !issues.isEmpty && d.integer(forKey: "kcAlerts") == 1 {
                d.set(sig, forKey: "kcLastSig")
                if lockIssue { d.set(now, forKey: "kcLockAlertAt") }
                let plate = d.string(forKey: "kcPlate") ?? ""
                fire(plate.isEmpty ? "车辆提醒" : plate + " 提醒", issues.joined(separator: "；"))
            }
        } else if relock && d.integer(forKey: "kcAlerts") == 1 {
            d.set(now, forKey: "kcLockAlertAt")
            let plate = d.string(forKey: "kcPlate") ?? ""
            fire(plate.isEmpty ? "车辆提醒" : plate + " 提醒", "车辆还是没锁，注意财物安全（\(Int(gap / 60)) 分钟提醒一次）")
        }

        // 保养到期（JS 写进来的「还剩百分之几」），一天最多一次
        if let mt = d.string(forKey: "kcMaint"), !mt.isEmpty,
           let md = mt.data(using: .utf8),
           let j = (try? JSONSerialization.jsonObject(with: md)) as? [String: Any] {
            if (j["on"] as? Int ?? 1) == 1, let arr = j["items"] as? [[String: Any]], !arr.isEmpty {
                let day = f_day()
                if (d.string(forKey: "kcMtDay") ?? "") != day {
                    var parts: [String] = []
                    for o in arr {
                        let t = o["t"] as? String ?? ""
                        let over = (o["o"] as? Int ?? 0) == 1
                        let p = o["p"] as? Int ?? 0
                        parts.append(t + (over ? "已超期" : "剩\(p)%"))
                    }
                    if !parts.isEmpty {
                        d.set(day, forKey: "kcMtDay")
                        let plate = d.string(forKey: "kcPlate") ?? ""
                        fire((plate.isEmpty ? "" : plate + " ") + "保养提醒", parts.joined(separator: "；") + "，该安排保养了")
                    }
                }
            }
        }
    }

    private func f_day() -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd"
        return f.string(from: Date())
    }

    /// sdt 可能是 "2026-11-29 00:00:00" / 20261129000000 / 秒 / 毫秒
    static func parseTime(_ s: String) -> TimeInterval {        let digits = s.filter { $0.isNumber }
        if digits.count >= 14 {
            let f = DateFormatter()
            f.locale = Locale(identifier: "en_US_POSIX")
            f.dateFormat = "yyyyMMddHHmmss"
            f.timeZone = TimeZone(identifier: "Asia/Shanghai")
            if let dt = f.date(from: String(digits.prefix(14))) { return dt.timeIntervalSince1970 }
        }
        if digits.count >= 13, let v = Double(String(digits.prefix(13))), v > 1_000_000_000_000 { return v / 1000 }
        if digits.count >= 10, let v = Double(String(digits.prefix(10))), v > 1_000_000_000 { return v }
        return 0
    }
}

// MARK: - 相册选图（自定义车模）

extension KCNotify: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let first = urls.first
        controller.dismiss(animated: true) { [weak self] in
            guard let self = self else { return }
            self.filePicker = nil
            self.webView?.endEditing(true)   // 弹层关掉后把焦点还给网页，别让它"点不动"
            self.finishCarFile(first)
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        controller.dismiss(animated: true) { [weak self] in
            guard let self = self else { return }
            self.filePicker = nil
            self.webView?.endEditing(true)
            self.backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
        }
    }
}

extension KCNotify: PHPickerViewControllerDelegate {
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true) { [weak self] in
            guard let self = self else { return }
            self.picker = nil
            self.webView?.endEditing(true)      // 弹层关掉后把焦点还给网页，别让它"点不动"
            guard let first = results.first else {
                self.backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
                return
            }
            self.loadPickedImage(first.itemProvider)
        }
    }

    /// 相册照片多半是 HEIC：先按 UIImage 取；取不到就退回原始数据再解一次，
    /// 都不行才报失败（以前只走第一条，HEIC 解不出来就一律失败）
    private func loadPickedImage(_ provider: NSItemProvider) {
        if provider.canLoadObject(ofClass: UIImage.self) {
            provider.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
                guard let self = self else { return }
                if let img = obj as? UIImage {
                    self.storeCarImage(img)
                    return
                }
                self.loadRawImage(provider)
            }
            return
        }
        loadRawImage(provider)
    }

    private func loadRawImage(_ provider: NSItemProvider) {
        let ids = provider.registeredTypeIdentifiers
        let want = ids.first { $0.contains("heic") || $0.contains("heif") }
            ?? ids.first { UTType($0)?.conforms(to: .image) == true }
        if let id = want {
            provider.loadDataRepresentation(forTypeIdentifier: id) { [weak self] data, _ in
                guard let self = self else { return }
                if let d = data, let img = UIImage(data: d) {
                    self.storeCarImage(img)
                    return
                }
                self.backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
            }
            return
        }
        backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(0);}catch(e){}")
    }

    private func storeCarImage(_ img: UIImage) {
        let ok = KCWidgetStore.saveCarPhoto(img) && KCWidgetStore.hasCarPhoto()
        backToJS("try{window.__wgPhotoBack&&window.__wgPhotoBack(\(ok ? 1 : 0));}catch(e){}")
    }
}

// MARK: - 1.0.1760 提醒记录（对齐安卓 AlertLog 的用途）

/// 本地留存车辆提醒，最多 500 条；网页「提醒记录」页读 KCNotify.alertJson(limit)
enum AlertStore {
    private static let key = "kcAlertLog"

    static func load() -> [[String: Any]] {
        guard let str = UserDefaults.standard.string(forKey: key),
              let data = str.data(using: .utf8),
              let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return [] }
        return arr
    }

    /// 字段与安卓 AlertLog 保持一致：t 毫秒时间戳、ti 标题、tx 正文，外层包一层 rows
    static func json() -> String {
        let wrap: [String: Any] = ["rows": load()]
        if let data = try? JSONSerialization.data(withJSONObject: wrap, options: []),
           let s = String(data: data, encoding: .utf8) { return s }
        return "{\"rows\":[]}"
    }

    static func append(title: String, text: String) {
        var arr = load()
        arr.insert(["t": Int(Date().timeIntervalSince1970 * 1000), "ti": title, "tx": text], at: 0)
        if arr.count > 300 { arr = Array(arr.prefix(300)) }
        if let data = try? JSONSerialization.data(withJSONObject: arr, options: []),
           let s = String(data: data, encoding: .utf8) {
            UserDefaults.standard.set(s, forKey: key)
        }
    }

    static func clear() {
        UserDefaults.standard.set("[]", forKey: key)
    }
}
