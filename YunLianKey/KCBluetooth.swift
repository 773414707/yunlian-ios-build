import Foundation
import CommonCrypto
import CoreBluetooth
import UIKit
import WebKit

/// iOS 版蓝牙桥：对网页暴露与安卓同名的 AndroidBle.call(action, json, cbId)，
/// 内部用 CoreBluetooth 实现，回调走 window.__blecb / 事件走 window.__bleev。
final class KCBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {

    static let shared = KCBluetooth()

    private var central: CBCentralManager?
    private weak var web: WKWebView?

    private var devices: [String: CBPeripheral] = [:]          // id -> peripheral
    private var found: [String: [String: Any]] = [:]           // 已发现的设备快照
    private var conn: CBPeripheral?
    private var connId = ""

    private var waitConnect: [String] = []
    private var waitSvc: [String] = []
    private var waitChars: [String: String] = [:]              // serviceUUID -> cbId
    private var waitRssi: [String] = []
    private var writeQ: [(CBUUID, CBUUID, Data, String, Bool)] = []
    private var writingNow = false
    private var waitWrite: String = ""
    private var waitNotify: String = ""

    func attach(_ web: WKWebView) {
        self.web = web
        ensureCentral()
    }

    private func ensureCentral() {
        guard central == nil else { return }
        // 日志第一行先报版本：以后一看日志就知道跑的是哪一版，不会再拿旧包日志当新结果
        let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let b = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
        bleLog("=== App 启动 v" + v + " (" + b + ")")
        // 传恢复标识：系统因内存把 App 收走时，车机侧的蓝牙事件能把 App 唤回来接着连，
        // 用户不用打开 App 也能保持近场钥匙可用（willRestoreState 已实现，不会崩）。
        central = CBCentralManager(delegate: self, queue: .main, options: [
            CBCentralManagerOptionShowPowerAlertKey: false,
            CBCentralManagerOptionRestoreIdentifierKey: "com.kongche.app.kc.central"
        ])
    }

    /// 兜底：万一哪天又开了状态恢复，系统回调这个方法来交接旧连接，不实现会崩
    func centralManager(_ central: CBCentralManager, willRestoreState dict: [String: Any]) {
        if let list = dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral] {
            for p in list {
                p.delegate = self
                devices[p.identifier.uuidString.uppercased()] = p
                // 系统把那台车机的连接一起交接回来：直接接着用，别让它断了
                if p.state == .connected {
                    conn = p
                    connId = p.identifier.uuidString.uppercased()
                    p.discoverServices(nil)
                }
            }
        }
    }

    var isPoweredOn: Bool { central?.state == .poweredOn }

    // MARK: - 网页入口

    func handle(action: String, argJSON: String, cb: String) {
        ensureCentral()
        let arg = (try? JSONSerialization.jsonObject(with: Data((argJSON.isEmpty ? "{}" : argJSON).utf8))) as? [String: Any] ?? [:]
        let deviceId = (arg["deviceId"] as? String ?? "").uppercased()
        let serviceId = normalize(arg["serviceId"] as? String ?? "")
        let charId = normalize(arg["characteristicId"] as? String ?? "")

        switch action {
        case "open":
            // 刚初始化时系统状态还没回来，先等一拍再答，免得网页误判“蓝牙没开”
            answerPower(cb, tries: 0)

        case "reset":
            // 系统里蓝牙明明是开的、权限也是绿的，网页却一直判“没开”：
            // 多半是 central 还停在旧状态（授权刚变好、系统收回过内存、或从后台回来没回调）。
            // 这里把蓝牙栈整个重建一次再答状态，等于给蓝牙做一次重新握手。
            bleLog("reset：重建 CBCentralManager")
            closeConn()
            central?.delegate = nil
            central = nil
            wasPoweredOn = false
            ensureCentral()
            answerPower(cb, tries: 0)

        case "kick":
            /* 1.0.1845 照安卓 "kick" 移植：网页只喊一声，扫描/直连/续扫全在原生里做。
               安卓注释写得很清楚——网页和原生两个扫描器同时扫会互相抢广播，命中率掉一半，
               在 iOS 上就表现为“一直显示正在自动连接、扫描页一个设备都没有”。 */
            kickNative(cb)

        case "startScan":
            guard let c = central else { fail(cb, "蓝牙初始化失败"); return }
            if c.state != .poweredOn { fail(cb, "手机蓝牙没开"); return }
            stopScan()
            found.removeAll()
            // 车机广播很稀、且连着时会停广播，必须允许重复上报，网页才不用等下一轮
            let dup = (arg["allowDuplicatesKey"] as? Bool) ?? true
            c.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: dup])
            ok(cb, [:])

        case "stopScan":
            stopScan()
            ok(cb, [:])

        case "devices":
            ok(cb, ["list": Array(found.values)])

        case "connect":
            guard !deviceId.isEmpty else { fail(cb, "没有设备地址"); return }
            if let p = conn, p.identifier.uuidString.uppercased() == deviceId, p.state == .connected {
                ok(cb, [:]); return
            }
            guard let p = device(deviceId) else { fail(cb, "没找到这台车机，请重新扫描"); return }
            waitConnect.append(cb)
            connId = deviceId
            stopScan()
            conn = p
            p.delegate = self
            central?.connect(p, options: nil)
            // 25 秒没连上就报错，和安卓时限一致
            DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in
                guard let s = self, !s.waitConnect.isEmpty else { return }
                for c0 in s.waitConnect { s.fail(c0, "连不上车机：请确认手机蓝牙已开、离车 1 米内") }
                s.waitConnect.removeAll()
            }

        case "disconnect":
            closeConn()
            ok(cb, [:])

        case "services":
            guard let p = conn, p.state == .connected else { fail(cb, "还没连上车机"); return }
            waitSvc.append(cb)
            p.discoverServices(nil)

        case "chars":
            guard let p = conn, p.state == .connected else { fail(cb, "还没连上车机"); return }
            guard let s = p.services?.first(where: { full($0.uuid) == serviceId }) else {
                fail(cb, "找不到这个服务"); return
            }
            waitChars[serviceId] = cb
            p.discoverCharacteristics(nil, for: s)

        case "notify":
            guard let p = conn, p.state == .connected else { fail(cb, "还没连上车机"); return }
            guard let ch = charOf(p, serviceId, charId) else { fail(cb, "找不到这个通道"); return }
            let on = (arg["state"] as? Bool) ?? true
            waitNotify = cb
            p.setNotifyValue(on, for: ch)
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
                guard let s = self, !s.waitNotify.isEmpty else { return }
                let c0 = s.waitNotify; s.waitNotify = ""
                s.ok(c0, [:])
            }

        case "write":
            guard let p = conn, p.state == .connected else { fail(cb, "还没连上车机"); return }
            guard let ch = charOf(p, serviceId, charId) else { fail(cb, "找不到这个通道"); return }
            let hex = (arg["hex"] as? String ?? "").filter { $0.isHexDigit }
            guard let data = Data(hexString: hex) else { fail(cb, "数据格式不对"); return }
            let noResp = ch.properties.contains(.writeWithoutResponse) || !ch.properties.contains(.write)
            writeQ.append((CBUUID(string: serviceId), CBUUID(string: charId), data, cb, noResp))
            pump()

        case "rssi":
            guard let p = conn, p.state == .connected else { fail(cb, "还没连上车机"); return }
            waitRssi.append(cb)
            p.readRSSI()

        case "mtu":
            ok(cb, [:])

        case "status":
            answerStatus(cb, tries: 0)

        case "setkey":
            // 服务器 20101010 里的 dev.btkey 才是本车真正的 16 字节密钥（原厂 UtilsField.btkey(null)）。
            // 之前用的是内置那把，握手解不开 33 应答，所以 3F 永远发不进车机 —— 配对框自然不弹。
            let raw = String((arg["key"] as? String ?? "").uppercased().filter { "0123456789ABCDEF".contains($0) })
            guard raw.count >= 32 else { fail(cb, "服务器没下发配对密钥 btkey"); return }
            let k32 = String(raw.prefix(32))
            if UserDefaults.standard.string(forKey: "kc_yz_key") != k32 {
                UserDefaults.standard.set(k32, forKey: "kc_yz_key")
                yzRandKeyHex = ""
                yzHsDone = false
                yzHsTried = 0
            }
            ok(cb, ["key": k32])

        case "setkeys":
            // 网页把本地缓存里所有 32 位 hex 都捞过来：服务器把 btkey 塞在哪个字段没人知道，
            // 与其猜字段名，不如全丢进来逐个试，由 33 应答自己把对的挑出来。
            let list = (arg["keys"] as? [String] ?? []).map { k -> String in
                String(k.uppercased().filter { "0123456789ABCDEF".contains($0) })
            }.filter { $0.count >= 32 }.map { String($0.prefix(32)) }
            yzExtraKeys = Array(list.prefix(12))
            bleLog("候选钥匙 " + String(yzKeyCandidates.count) + " 把：" + yzKeyCandidates.map { String($0.prefix(4)) }.joined(separator: ","))
            // 拿到新钥匙就立刻重新握手一轮，不用等下次重连
            if !yzHsDone && isConnected {
                yzHsTried = 0
                yzHandshakeStart()
            }
            ok(cb, ["n": yzExtraKeys.count])

        case "nlog":
            bleLog("网页 " + (arg["t"] as? String ?? ""))
            ok(cb, [:])

        case "bleLogOn":
            /* 1.0.1838：网页「蓝牙日志」开关 → 原生真停写（网页存在 localStorage，原生读不到，必须过桥） */
            let onv = (arg["on"] as? Bool) ?? ((arg["on"] as? String) == "1")
            bleLog("蓝牙日志开关 → " + (onv ? "开" : "关"))
            UserDefaults.standard.set(onv ? "1" : "0", forKey: "kc_ble_log")
            ok(cb, ["on": onv ? "1" : "0"])

        case "pairnow":
            let pforce = (arg["force"] as? Bool) ?? ((arg["force"] as? String) == "1")
            pairNow(cb, force: pforce)

        case "yzExec":
            // 原厂 303xxx 走本地蓝牙（网页 window.__yzExec → 这里）
            let trcd = String((arg["trcd"] as? String) ?? "")
            var ks: [String: Any] = [:]
            if let k0 = arg["keys"] as? [String: Any] { ks = k0 }
            else if let k1 = arg["keys"] as? [String] { for (i, v) in k1.enumerated() { ks[String(i)] = v } }
            yzExec(trcd: trcd, keys: ks, cb: cb)

        case "bond":
            // iOS 没有系统级配对入口，BLE 走应用层加密，按“已配对”回
            ok(cb, ["state": 12])

        case "bondState":
            ok(cb, ["state": (conn?.state == .connected) ? 12 : 10])

        case "unpair":
            closeConn()
            ok(cb, [:])

        case "openBtSettings":
            // iOS 不允许程序开蓝牙开关，只能跳到本 App 的系统设置页
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            ok(cb, [:])

        case "openLocationSettings":
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            ok(cb, [:])

        case "openAppSettings":
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            ok(cb, [:])

        case "share":
            share(arg["text"] as? String ?? "", subject: arg["subject"] as? String ?? "",
                  url: arg["url"] as? String ?? "",
                  scene: Int(arg["wxscene"] as? String ?? "0") ?? 0,
                  cb: cb)
            return

        // 1.0.1965：真·微信小程序卡片。以前这里是 default 分支回的「未知操作 wxminicard」，
        // 所以苹果端只能退化成发纯文字。现在走微信 SDK 的 WXMiniProgramObject，和安卓一致。
        case "wxminicard":
            KCWeChat.shared.shareMiniProgram(title: arg["title"] as? String ?? "",
                                             desc: arg["desc"] as? String ?? "",
                                             path: arg["path"] as? String ?? "",
                                             webpageUrl: arg["url"] as? String ?? "") { [weak self] sent, why in
                guard let s = self else { return }
                if sent { s.ok(cb, ["sent": true]) } else { s.fail(cb, why) }
            }
            return

        // 诊断用：网页/自检里问一句「微信这套接好没有」
        case "wxready":
            ok(cb, ["registered": KCWeChat.shared.registered,
                    "installed": KCWeChat.shared.installed(),
                    "appid": KCWeChat.appId,
                    "mini": KCWeChat.miniUserName])

        // 语音播报：iOS 用系统 AVSpeechSynthesizer，网页那边问 voiceinfo / 试听 / 说一句都走这里
        case "voiceinfo":
            ok(cb, KCvoice.shared.info())

        case "voicelist":
            ok(cb, ["list": KCvoice.shared.list()])

        case "voicesel":
            KCvoice.shared.select(arg["id"] as? String ?? "")
            ok(cb, KCvoice.shared.info())

        case "voiceset":
            KCvoice.shared.rt = (arg["rt"] as? String ?? "0") == "1"
            KCvoice.shared.ck = (arg["ck"] as? String ?? "1") == "1"
            ok(cb, [:])

        case "voicepitch":
            KCvoice.shared.pitch = Float(Double(arg["p"] as? String ?? "1") ?? 1)
            KCvoice.shared.rate = Float(Double(arg["r"] as? String ?? "1") ?? 1)
            ok(cb, [:])

        case "voicetest":
            KCvoice.shared.sayForced("语音已就绪，开锁成功")
            ok(cb, KCvoice.shared.info())

        case "say":
            KCvoice.shared.say(arg["text"] as? String ?? "")
            ok(cb, [:])

        // 语音播报：iOS 用系统 AVSpeechSynthesizer，网页那边问 voiceinfo / 试听 / 说一句都走这里
        case "voiceinfo":
            ok(cb, KCvoice.shared.info())

        case "voicelist":
            ok(cb, ["list": KCvoice.shared.list()])

        case "voicesel":
            KCvoice.shared.select(arg["id"] as? String ?? "")
            ok(cb, KCvoice.shared.info())

        case "voiceset":
            KCvoice.shared.rt = (arg["rt"] as? String ?? "0") == "1"
            KCvoice.shared.ck = (arg["ck"] as? String ?? "1") == "1"
            ok(cb, [:])

        case "voicepitch":
            KCvoice.shared.pitch = Float(Double(arg["p"] as? String ?? "1") ?? 1)
            KCvoice.shared.rate = Float(Double(arg["r"] as? String ?? "1") ?? 1)
            ok(cb, [:])

        case "voicetest":
            KCvoice.shared.sayForced("语音已就绪，开锁成功")
            ok(cb, KCvoice.shared.info())

        case "say":
            KCvoice.shared.say(arg["text"] as? String ?? "")
            ok(cb, [:])

        default:
            fail(cb, "未知操作 " + action)
        }
    }

    /// iOS 的 CBCentralManager 刚起来时 state 是 unknown，这时直接回“已关闭”会误导界面
    private func answerStatus(_ cb: String, tries: Int) {
        guard let c = central else { ok(cb, ["bt": false, "auth": true, "authLoc": true, "loc": true]); return }
        if c.state == .unknown && tries < 4 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                self?.answerStatus(cb, tries: tries + 1)
            }
            return
        }
        ok(cb, ["bt": c.state == .poweredOn, "auth": (CBManager.authorization == .allowedAlways), "authLoc": true, "loc": true, "st": stateText(c.state)])
    }

    private func answerPower(_ cb: String, tries: Int) {
        guard let c = central else { fail(cb, "蓝牙初始化失败"); return }
        if c.state == .unknown && tries < 4 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                self?.answerPower(cb, tries: tries + 1)
            }
            return
        }
        ok(cb, ["available": c.state != .unsupported, "enabled": c.state == .poweredOn,
                "st": stateText(c.state), "auth": (CBManager.authorization == .allowedAlways)])
    }

    /// 把 CoreBluetooth 的状态翻成一句人话，弹窗和日志里直接显示，省得再猜
    private func stateText(_ st: CBManagerState) -> String {
        switch st {
        case .poweredOn: return "已开启"
        case .poweredOff: return "系统蓝牙是关的"
        case .unauthorized: return "App 没拿到蓝牙权限"
        case .unsupported: return "这台设备不支持蓝牙"
        case .resetting: return "蓝牙正在重置"
        case .unknown: return "系统还没回状态"
        @unknown default: return "未知"
        }
    }

    // MARK: - 工具

    private func normalize(_ s: String) -> String {
        let u = s.uppercased().replacingOccurrences(of: " ", with: "")
        if u.count == 4 { return "0000" + u + "-0000-1000-8000-00805F9B34FB" }
        if u.count == 8 { return u + "-0000-1000-8000-00805F9B34FB" }
        return u
    }

    private func full(_ u: CBUUID) -> String { normalize(u.uuidString) }

    /// 取 UUID 的 4 位短码。iOS 给标准 16 位 UUID 补全成 "0000FFE0-0000-1000-8000-00805F9B34FB"，
    /// 用 hasPrefix("FFE0") 去比永远比不到 —— 原生写通道就这么一直返回 nil，33 握手/3F 配对/PKE 一条都发不出去。
    private func shortId(_ u: CBUUID) -> String {
        let s = u.uuidString.uppercased().replacingOccurrences(of: " ", with: "")
        if s.count == 4 { return s }
        if s.count == 8 { return String(s.prefix(4)) }
        if s.hasPrefix("0000") && s.hasSuffix("-0000-1000-8000-00805F9B34FB") {
            return String(s.dropFirst(4).prefix(4))
        }
        return s
    }

    private func device(_ id: String) -> CBPeripheral? {
        if let p = devices[id.uppercased()] { return p }
        if let uuid = UUID(uuidString: id), let p = central?.retrievePeripherals(withIdentifiers: [uuid]).first {
            devices[id.uppercased()] = p
            return p
        }
        return nil
    }

    private func charOf(_ p: CBPeripheral, _ svc: String, _ chr: String) -> CBCharacteristic? {
        guard let s = p.services?.first(where: { full($0.uuid) == svc }) else { return nil }
        return s.characteristics?.first(where: { full($0.uuid) == chr })
    }

    private func stopScan() {
        if central?.state == .poweredOn { central?.stopScan() }
    }

    private func closeConn() {
        if let p = conn { central?.cancelPeripheralConnection(p) }
        conn = nil
        connId = ""
        writingNow = false
        writeQ.removeAll()
        /* 断开即复位握手状态：以前不断开清，重连后 yzHsDone 还是 true 就跳过握手直接发执行帧，
           车机解密失败立刻再踢一次 —— 日志里“连上 3 秒就被断”的连环就是这么来的。 */
        yzHsDone = false
        yzHsTried = 0
        waitTicks = 0
    }

    private func share(_ text: String, subject: String, url: String = "", scene: Int = 0, cb: String = "") {
        guard !text.isEmpty || !url.isEmpty else {
            if !cb.isEmpty { fail(cb, "没有要分享的内容") }
            return
        }
        guard let vc = KCBluetooth.topVC() else {
            if !cb.isEmpty { fail(cb, "界面还没准备好") }
            return
        }

        /* 1.0.1965：带链接的一律先走微信 SDK（发出去是链接/小程序卡片，不是纯文字气泡）。
           微信没装、或者 SDK 没接住，再退回系统分享，保证任何情况下都发得出去。 */
        let hasUrl = url.hasPrefix("http://") || url.hasPrefix("https://")
        if hasUrl && KCWeChat.shared.installed() {
            KCWeChat.shared.shareLink(title: subject.isEmpty ? "智谷车联" : subject,
                                      desc: text, url: url) { [weak self] sent, why in
                guard let s = self else { return }
                if sent {
                    if !cb.isEmpty { s.ok(cb, ["wx": 1]) }
                    return
                }
                if !cb.isEmpty { s.ok(cb, ["wx": 0, "why": why]) }
                s.systemShare(text: text, subject: subject, url: hasUrl ? url : "") { }
            }
            return
        }

        systemShare(text: text, subject: subject, url: hasUrl ? url : "") { [weak self] done in
            guard let s = self, !cb.isEmpty else { return }
            if done { s.ok(cb, ["wx": 0]) }
        }
    }

    /// 系统分享面板：URL 作为链接项传进去，微信收到的是可点的链接而不是纯文本
    private func systemShare(text: String, subject: String, url: String,
                             completion: @escaping (Bool) -> Void) {
        guard let vc = KCBluetooth.topVC() else { completion(false); return }
        var items: [Any] = []
        if !text.isEmpty { items.append(text) }
        if !subject.isEmpty { items.append(subject) }
        // 有链接就把 NSURL 放进去：微信对 NSURL 才会渲染成链接卡片
        if !url.isEmpty, let u = URL(string: url) { items.append(u) }
        guard !items.isEmpty else { completion(false); return }
        let a = UIActivityViewController(activityItems: items, applicationActivities: nil)
        if let pop = a.popoverPresentationController {
            pop.sourceView = vc.view
            pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 40, width: 1, height: 1)
        }
        a.completionWithItemsHandler = { _, done, _, _ in
            DispatchQueue.main.async { completion(done) }
        }
        vc.present(a, animated: true)
    }

    private static func topVC() -> UIViewController? {
        var vc = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first(where: { $0.isKeyWindow })?.rootViewController
        while let p = vc?.presentedViewController { vc = p }
        return vc
    }

    private func pump() {
        guard !writingNow, !writeQ.isEmpty, let p = conn, p.state == .connected else { return }
        let item = writeQ.removeFirst()
        guard let ch = charOf(p, item.0.uuidString, item.1.uuidString) else {
            fail(item.3, "找不到这个通道"); pump(); return
        }
        writingNow = true
        waitWrite = item.3
        p.writeValue(item.2, for: ch, type: item.4 ? .withoutResponse : .withResponse)
        if item.4 {
            // 无响应写：系统不回调，等 12ms 就当成功，继续发下一条
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.012) { [weak self] in
                guard let s = self, s.waitWrite == item.3 else { return }
                s.waitWrite = ""
                s.ok(item.3, [:])
                s.writingNow = false
                s.pump()
            }
        }
    }

    // MARK: - 回调网页

    private func jsLit(_ o: Any) -> String {
        if let d = try? JSONSerialization.data(withJSONObject: [o], options: []),
           let s = String(data: d, encoding: .utf8) {
            return String(s.dropFirst().dropLast())
        }
        return "{}"
    }

    private func eval(_ js: String) {
        DispatchQueue.main.async { [weak self] in
            self?.web?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func ok(_ cb: String, _ obj: [String: Any]) {
        guard !cb.isEmpty else { return }
        let js = "window.__blecb && window.__blecb('\(cb)', true, \(jsLit(obj)));"
        eval(js)
    }

    private func fail(_ cb: String, _ msg: String) {
        guard !cb.isEmpty else { return }
        let js = "window.__blecb && window.__blecb('\(cb)', false, \(jsLit(["errMsg": msg])));"
        eval(js)
    }

    private func event(_ type: String, _ obj: [String: Any]) {
        eval("window.__bleev && window.__bleev('\(type)', \(jsLit(obj)));")
    }

    // MARK: - CBCentralManagerDelegate

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        event("adapter", ["available": central.state == .poweredOn, "enabled": central.state == .poweredOn])
        // 手机蓝牙被关掉/被系统收回：连接已经没了，必须立刻把“已连接”清掉，
        // 否则首页还挂着绿标，用户以为还连着呢
        if central.state == .poweredOn {
            // 蓝牙从“关”重新打开：不用等用户打开 App，自己把上次那台车机连回来
            if !wasPoweredOn {
                wasPoweredOn = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
                    guard let s0 = self, !s0.isConnected else { return }
                    s0.autoLinkLast(nil)
                }
            }
        } else {
            wasPoweredOn = false
        }
        if central.state != .poweredOn {
            if let p = conn {
                central.cancelPeripheralConnection(p)
            }
            conn = nil
            connId = ""
            writingNow = false
            writeQ.removeAll()
            if let d = nativeWait { nativeWait = nil; d("手机蓝牙已关闭") }
            event("state", ["deviceId": "", "connected": false])
            // iOS 关蓝牙＝手机这一侧彻底没有发射通道，一帧都发不出去；
            // 这时车会不会自己锁，取决于车机里的“近场钥匙”是否已经被启用（安卓就是靠这个）
            if pkeWatchOn {
                pkeLog?("手机蓝牙已经关了：手机发不出任何指令，接下来只能看车机自己锁不锁")
            }
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let id = peripheral.identifier.uuidString.uppercased()
        devices[id] = peripheral
        var name = peripheral.name ?? ""
        if name.isEmpty, let ln = advertisementData[CBAdvertisementDataLocalNameKey] as? String { name = ln }
        var uuids: [String] = []
        if let list = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] {
            uuids = list.map { full($0) }
        }
        let o: [String: Any] = [
            "deviceId": id,
            "name": name,
            "localName": (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "",
            "RSSI": RSSI.intValue,
            "advertisServiceUUIDs": uuids
        ]
        found[id] = o
        event("found", o)
        kickMaybeConnect(id, name: name)
        // PKE 开着且就是这台车机：把广播的 RSSI 也喂进判定（安卓就是这么攒样本的，每秒好几个）
        if pkeWatchTimer != nil, !connId.isEmpty, id == connId { pkeFeed(RSSI.intValue) }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        bleLog("=== 连接上 " + peripheral.identifier.uuidString)
        // iOS 只有在系统配对关系建立/重建之后才会给同一个车机换新标识。
        // 标识一变 → 说明系统配对已经成了，车机已经把手机记进本地。
        let pidKey = "kc_last_pair_pid"
        let lastPid = UserDefaults.standard.string(forKey: pidKey) ?? ""
        if !lastPid.isEmpty && lastPid != peripheral.identifier.uuidString.uppercased() {
            bleLog("车机临时地址变了（iOS 每次重连会随机化，不代表系统已配对）" + String(lastPid.prefix(8)) + " → " + String(peripheral.identifier.uuidString.prefix(8)))
        }
        UserDefaults.standard.set(peripheral.identifier.uuidString.uppercased(), forKey: pidKey)
        conn = peripheral
        connId = peripheral.identifier.uuidString.uppercased()
        peripheral.delegate = self
        event("state", ["deviceId": connId, "connected": true])
        UserDefaults.standard.set(connId, forKey: "kc_ble_last")
        // 连着一次就记下来（名字/地址/时间），断了以后还能从这里重连，安卓就是这个行为
        UserDefaults.standard.set(connId, forKey: "kc_ble_last_id")
        UserDefaults.standard.set(peripheral.name ?? "", forKey: "kc_ble_last_name")
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "kc_ble_last_at")
        for c in waitConnect { ok(c, [:]) }
        waitConnect.removeAll()
        if let d = nativeWait { nativeWait = nil; d(nil) }
        peripheral.discoverServices(nil)
        probedPairing = false
        readOnce.removeAll()
        // 照原厂：连上就先做 33 握手，握手成功车机才把这台手机当“已匹配”
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.yzHandshakeStart() }
        runJS("window.__kcKeepOn && window.__kcKeepOn()")
        // 连上就把车机交给网页：网页要发现服务/特征、拿写通道、自己握手
        let n0 = (peripheral.name ?? "").replacingOccurrences(of: "'", with: "")
        runJS("window.__kcNativeLinked && window.__kcNativeLinked('" + connId + "','" + n0 + "')")

        // 新链路：RSSI 窗口重新攒（安卓 pkeLinkAt = now; pkeWin.clear()）
        pkeWin.removeAll()
        pkeLinkAt = Date()
        // 原厂 PKE 是车机自己按 RSSI 判定，App 只把参数下发下去，不主动发解锁。
        // 之前"连上就开 PKE 感应、信号一达标就发开锁"，用户看到的就是"一进主页自己解锁"，这个已经去掉。
        let ud = UserDefaults.standard
        /* 连上就按“App 里当前的开关状态”把参数写进车机一次：
           开 -> 写 btpke=1，关 -> 写 btpke=0。这样 App 上关掉以后，重连也不会被车机旧的“开”状态顶回来。 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
            guard let s = self, s.isConnected else { return }
            s.pushPkeCfg()
        }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        bleLog("=== 连接失败 " + (error?.localizedDescription ?? "未知"))
        event("state", ["deviceId": peripheral.identifier.uuidString.uppercased(), "connected": false])
        if let d = nativeWait { nativeWait = nil; d("连不上（" + (error?.localizedDescription ?? "未知") + "）") }
        for c in waitConnect { fail(c, "连不上（" + (error?.localizedDescription ?? "未知") + "）") }
        waitConnect.removeAll()
        conn = nil; connId = ""
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        bleLog("=== 断开 " + (error?.localizedDescription ?? "正常断开"))
        runJS("window.__kcKeepOff && window.__kcKeepOff()")
        event("state", ["deviceId": peripheral.identifier.uuidString.uppercased(), "connected": false])
        if let d = nativeWait { nativeWait = nil; d("连接断开了") }
        if !waitConnect.isEmpty {
            for c in waitConnect { fail(c, "连接断开了（" + (error?.localizedDescription ?? "") + "）") }
            waitConnect.removeAll()
        }
        if conn?.identifier == peripheral.identifier { conn = nil; connId = "" }
        writingNow = false
        writeQ.removeAll()
        /* 断开即复位握手状态：以前不断开清，重连后 yzHsDone 还是 true 就跳过握手直接发执行帧，
           车机解密失败立刻再踢一次 —— 日志里“连上 3 秒就被断”的连环就是这么来的。 */
        yzHsDone = false
        yzHsTried = 0
        waitTicks = 0
        // 意外断开分两种走法：
        // 1）PKE 开着 → 断开本身就是“人走远”的信号（这条在锁屏/后台也会被系统唤醒），
        //    立刻尝试连回来确认；连得回来且信号弱就落锁，连不回来就是真走了。
        // 2）PKE 没开 → 单纯把连接补回来。
        if !manualClose {
            // 照安卓：断了就一直往连，永不收工（安卓那边是后台服务无限重连，所以重开蓝牙也能自己连回去）。
            // 以前这里 PKE 开着走 awayCheck，连不回来就彻底放弃，设备就从“我的设备”掉到“其他设备”，
            // 再也不回来 —— 用户看到的就是“一断开就没了”。
            let pid0 = peripheral.identifier.uuidString.uppercased()
            if Date().timeIntervalSince(last33At) < 3.0 {
                bleLog("发过 33 就被踢：车机解密失败直接断链，30 秒后再试")
                scheduleReconnect(pid0, 1)
            } else if true {
                scheduleReconnect(pid0, 1)
            } else if reconnectTries < 3 {
                reconnectTries += 1
                let pid = peripheral.identifier.uuidString.uppercased()
                DispatchQueue.main.asyncAfter(deadline: .now() + 6.0) { [weak self] in
                    guard let s = self, !s.manualClose, !s.isConnected else { return }
                    s.doConnect(pid) { _ in }
                }
            }
        }
    }

    /// 永久重连：间隔 3s→6s→12s→24s→48s→60s 封顶，一直连到连上或用户手动断开为止。
    /// iOS 上没有任何“系统帮我连”的机制，App 不主动连，车机就永远躺在“其他设备”里。
    private func scheduleReconnect(_ pid: String, _ n: Int) {
        guard !manualClose else { return }
        if isConnected { return }
        /* 1.0.1829：照原厂 checkAutoConnect 的做法——一直重试，不再“5 次就收工”。
           车机要靠这条蓝牙链路测手机远近，链路断了 PKE 就等于没有（人走远回来就不开锁）。
           间隔封顶 60 秒，日志每 10 次记一行，免得刷屏。 */
        if n > 0, n % 10 == 0 { bleLog("自动重连第 \(n) 次，继续（60 秒一轮）") }
        if n > 600 { bleLog("自动重连已 600 次，仍继续等蓝牙可用"); return }
        let delays: [Double] = [1, 5, 15, 30, 60]
        let d = delays[min(n, delays.count - 1)]
        DispatchQueue.main.asyncAfter(deadline: .now() + d) { [weak self] in
            guard let s = self, !s.manualClose, !s.isConnected else { return }
            s.doConnect(pid) { _ in }
            // 不管回调来不来，8 秒一次统一检查：没连上就排下一轮（蓝牙关着也不会把链条卡死）
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
                guard let s2 = self, !s2.manualClose else { return }
                if s2.isConnected { s2.pkeLog?("已自动连回 " + pid) }
                else { s2.scheduleReconnect(pid, n + 1) }
            }
        }
    }

    /// 断开后确认“人是不是真走了”：连回来连续看 6 秒信号，弱就锁；连不回来就收工
    private func awayCheck(_ p: CBPeripheral) {
        pkeLog?("连接断了，确认一下人是不是走远了…")
        let pid = p.identifier.uuidString.uppercased()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            guard let s = self, !s.manualClose, !s.isConnected else { return }
            s.awayTimer?.invalidate()
            var settled = false
            let t = Timer.scheduledTimer(withTimeInterval: 8.0, repeats: false) { [weak s] _ in
                guard let s = s, !settled else { return }
                settled = true
                s.central?.cancelPeripheralConnection(p)
                if let d = s.nativeWait { s.nativeWait = nil; d("连不回来") }
                s.pkeLog?("连不回来了，人可能走远了：回到范围再连上，落锁由车机判")
                s.pendingLock = true
                s.retryLockWhenBack(pid, 0)
            }
            RunLoop.main.add(t, forMode: .common)
            s.awayTimer = t
            s.doConnect(pid) { [weak s] err in
                guard let s = s else { return }
                settled = true
                s.awayTimer?.invalidate()
                if let err = err {
                    s.pkeLog?("没连回来（" + err + "）")
                } else {
                    s.pkeLog?("断了一下又连上了，盯着信号 6 秒")
                    s.pkeProbe(6)
                }
            }
        }
    }

    /// 原厂没有“回来补发上锁”这一说：落锁由车机自己判。
    /// 这里只负责把连接重新拉起来（车机需要一条连着蓝牙才能测信号），不发任何指令。
    private func retryLockWhenBack(_ pid: String, _ n: Int) {
        guard pendingLock, n < 6 else { pendingLock = false; return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20.0) { [weak self] in
            guard let s = self, s.pendingLock else { return }
            s.doConnect(pid) { err in
                if err == nil {
                    s.pendingLock = false
                    s.pkeLog?("连回车上，继续把链路保持住（不补发指令，落锁由车机判）")
                } else {
                    s.retryLockWhenBack(pid, n + 1)
                }
            }
        }
    }

    /// 连回来之后的短时探测：只记录信号，判距在车机主控，见 pkeDecide
    private func pkeProbe(_ n: Int) {
        guard n > 0, isConnected else { return }
        readRSSINative { [weak self] r in
            guard let s = self else { return }
            if let v = r { s.pkeDecide(Double(v)) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { s.pkeProbe(n - 1) }
        }
    }

    // MARK: - CBPeripheralDelegate

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        var list: [[String: Any]] = []
        for s in peripheral.services ?? [] {
            list.append(["uuid": full(s.uuid), "isPrimary": true])
        }
        for c in waitSvc { ok(c, ["list": list]) }
        waitSvc.removeAll()
        // 以前只发现第一个服务的特征：车机要是把 FFE0 排在后面，就永远找不到 FFE1 写通道
        // —— “没找到车机的写入通道”就是这么来的。全部服务都查一遍。
        for s in peripheral.services ?? [] {
            peripheral.discoverCharacteristics(nil, for: s)
        }
        bleLog("服务清单 " + (peripheral.services ?? []).map { shortId($0.uuid) }.joined(separator: ",") + " 写通道=" + (writableChar(peripheral).map { shortId($0.uuid) } ?? "无"))
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        let key = full(service.uuid)
        var list: [[String: Any]] = []
        for c in service.characteristics ?? [] {
            let p = c.properties
            list.append([
                "uuid": full(c.uuid),
                "properties": [
                    "write": p.contains(.write),
                    "writeNoResponse": p.contains(.writeWithoutResponse),
                    "read": p.contains(.read),
                    "notify": p.contains(.notify),
                    "indicate": p.contains(.indicate)
                ]
            ])
        }
        if let cb = waitChars[key] { ok(cb, ["list": list]); waitChars.removeValue(forKey: key) }
        // FFE0 下的通知特征全部打开：不开就收不到车机的 33 握手应答和 69 状态帧
        let sid = shortId(service.uuid)
        if sid == "FFE0" || sid == "FFF0" || service.characteristics?.contains(where: { shortId($0.uuid) == "FFE1" }) == true {
            for c in service.characteristics ?? [] {
                if c.properties.contains(.notify) || c.properties.contains(.indicate) {
                    if !c.isNotifying { peripheral.setNotifyValue(true, for: c) }
                }
            }
            bleLog("通知已开 " + sid + " 共" + String((service.characteristics ?? []).count) + "个特征")
        }
        // 主动“碰”一遍车机的特征：iOS 只有在访问到需要配对的属性时，才会弹那次「蓝牙配对请求」。
        // 官方 App 就是靠这一步，让 88880000 系列设备出现在系统「我的装置」里（带 ⓘ，可忽略此设备）。
        // 我们以前从不碰，所以系统里永远存不住。只读不写，不会动到车里的任何状态。
        if !probedPairing {
            probedPairing = true
            let reads = (service.characteristics ?? []).filter { $0.properties.contains(.read) }
            for c in reads {
                let kk = key + "|" + full(c.uuid)
                if readOnce.contains(kk) { continue }
                readOnce.insert(kk)
                peripheral.readValue(for: c)
            }
            let notifyNeedEnc = (service.characteristics ?? []).contains {
                $0.properties.contains(.notifyEncryptionRequired) || $0.properties.contains(.indicateEncryptionRequired)
            }
            if notifyNeedEnc {
                pkeLog?("车机有个必须配对的通道，系统应该会弹「蓝牙配对请求」，请点配对")
            }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard writingNow else { return }
        let cb = waitWrite
        waitWrite = ""
        writingNow = false
        if let e = error { fail(cb, e.localizedDescription) } else { ok(cb, [:]) }
        pump()
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard !waitNotify.isEmpty else { return }
        let cb = waitNotify; waitNotify = ""
        if let e = error { fail(cb, e.localizedDescription) } else { ok(cb, [:]) }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let d = characteristic.value, !d.isEmpty {
            bleLog("RX " + full(characteristic.service?.uuid ?? CBUUID()) + " " + hexOf(d))
        }
        // 读/收数据失败都从这里出来：如果是“加密不足”，iOS 这时候已经在自动弹「蓝牙配对请求」了
        if let e = error as NSError? {
            if e.code == CBATTError.insufficientEncryption.rawValue {
                pkeLog?("车机要求先配对才能读，系统会弹「蓝牙配对请求」，点配对就行")
            }
            return
        }
        guard let d = characteristic.value else { return }
        let svc = characteristic.service.map { full($0.uuid) } ?? ""
        event("value", [
            "deviceId": peripheral.identifier.uuidString.uppercased(),
            "serviceId": svc,
            "characteristicId": full(characteristic.uuid),
            "value": d.hexUpper
        ])
        let h = d.hexUpper
        // 33 握手应答：FF11/FF12 + 33 + 32hex 密文 + 校验；用本车密钥解出 32 hex 就是会话密钥
        if (h.hasPrefix("FF11") || h.hasPrefix("FF12")), h.count >= 38 {
            let ty33 = String(h.dropFirst(4).prefix(2))
            if ty33 == "33", !yzHsDone {
                yzTryResolve33(h)
            }
        }
        // 3F 应答 = 车机确认“这台手机已配对，记到本地了”
        if (h.hasPrefix("FF12") || h.hasPrefix("FF00")), h.count >= 8 {
            let ty3f = String(h.dropFirst(4).prefix(2))
            if ty3f == "3F" {
                UserDefaults.standard.set("1", forKey: "kc_pair_done")
                pairSay("车机已确认：这台手机配对成功，记在车机本地了")
            }
        }
        // 旁听车机对 PKE 参数的应答：车机回了 11/10，就说明参数真进了主控
        if (h.hasPrefix("FF00") || h.hasPrefix("FF12")), h.count >= 22 {
            let ty = String(h.dropFirst(4).prefix(2))
            if ty == "11" || ty == "10" || ty == "3D" {
                // 照安卓 parseMsg：整帧去头(4)去校验(2) 去序号(2) 后 7 字节
                // [00][btpke][btpkerate][rssi_unlock][rssi_lock][key_303130][key_powdey]
                let pay = Array(h.dropFirst(8).prefix(14))
                if pay.count >= 14, pay[0] == "0", pay[1] == "0" {
                    let pk = U8(pay, 2) ?? 0, rate = U8(pay, 4) ?? 0
                    let un = U8(pay, 6) ?? 0, lk = U8(pay, 8) ?? 0
                    carPkeReadback = true
                    carPkeArmed = true
                    pkeLog?("主控回读 PKE：已启用\(pk) 周期\(rate) 近车-\(un) 离车档\(lk) —— 参数在主控里，距离由车机自己判")
                }
            }
        }
        yzDispatch303(h)
        if let cb = onNotifyFrame { DispatchQueue.main.async { cb(h) } }
        // 锁屏时系统靠车机上报唤醒 App，这里顺手判一次远近（每秒最多一次）
        if pkeWatchOn, Date().timeIntervalSince(lastPkePoll) > 1.0 {
            lastPkePoll = Date()
            pkeTick()
        }
    }

    // MARK: - 给原生页面用（PKE 设置页，不经过网页）

    var isConnected: Bool { (conn?.state ?? .disconnected) == .connected }
    var connectedName: String { conn?.name ?? conn?.identifier.uuidString.uppercased() ?? "" }

    private var pendingRssiNative: [(Int?) -> Void] = []

    /// 原生页监听车机回包（PKE 页用它判断参数到底写进去没有）
    var onNotifyFrame: ((String) -> Void)?

    // MARK: - 原生「蓝牙扫描 / 连接」页（做法一：界面与连接在原生，认证那一步交回网页一次）

    private var nativeWait: ((String?) -> Void)?
    /// 用户主动点了“断开”：这种情况不要自动重连
    private var manualClose = false
    private var wasPoweredOn = false
    private var reconnectTries = 0
    private var awayTimer: Timer?
    private var lastRssiLog = Date(timeIntervalSince1970: 0)
    /// 网页每 3 秒报上来的链路握手状态（密钥/收发帧数/握手是否完成）
    var lastDiag = ""
    private var lastDiagLog = Date(timeIntervalSince1970: 0)
    private var lastPkePoll = Date(timeIntervalSince1970: 0)

    var connectedIdNative: String { connId }

    /// 扫到的设备快照：有名字的排前面，同组按信号强弱
    func scanSnapshot() -> [[String: Any]] {
        return found.values.sorted { a, b in
            let na = (a["name"] as? String) ?? ""
            let nb = (b["name"] as? String) ?? ""
            if na.isEmpty != nb.isEmpty { return !na.isEmpty }
            return ((a["RSSI"] as? Int) ?? -127) > ((b["RSSI"] as? Int) ?? -127)
        }
    }

    @discardableResult
    func startScanNative() -> String? {
        ensureCentral()
        guard let c = central else { return "蓝牙初始化失败" }
        if c.state != .poweredOn { return "手机蓝牙没开" }
        stopScan()
        found.removeAll()
        c.scanForPeripherals(withServices: nil,
                             options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
        return nil
    }

    func stopScanNative() { stopScan() }

    func connectNative(_ id: String, _ done: @escaping (String?) -> Void) {
        manualClose = false
        reconnectTries = 0
        doConnect(id, done)
    }

    /// 真正建连（自动重连也走这里，但不重置重试计数，避免无限连）
    private func doConnect(_ id: String, _ done: @escaping (String?) -> Void) {
        ensureCentral()
        let up = id.uppercased()
        if let p = conn, p.identifier.uuidString.uppercased() == up, p.state == .connected {
            done(nil); return
        }
        guard let p = device(up) else { done("没找到这台车机，请重新扫描"); return }
        nativeWait = done
        connId = up
        stopScan()
        conn = p
        p.delegate = self
        central?.connect(p, options: nil)
    }

    func disconnectNative() {
        manualClose = true
        reconnectTries = 0
        closeConn()
    }

    private var kickTimer: Timer?
    private var kickRound = 0

    /// 照安卓 kickNative：有上次的车机就直接连；连不上/没有就按 6 秒一轮续扫，扫到同名车机立刻连
    private func kickNative(_ cb: String) {
        if isConnected { ok(cb, ["linked": 1]); return }
        guard let c = central else { fail(cb, "蓝牙初始化失败"); return }
        if c.state != .poweredOn { fail(cb, "手机蓝牙没开"); return }
        let ud = UserDefaults.standard
        let lastId = ud.string(forKey: "kc_ble_last_id") ?? ""
        let target = ud.string(forKey: "kc_ble_last_name") ?? ""
        if !lastId.isEmpty {
            connectNative(lastId) { [weak self] err in
                guard let s = self else { return }
                if err == nil { s.ok(cb, ["linked": 1]); return }
                s.kickScanStart(target)
                s.ok(cb, ["scan": 1])
            }
            return
        }
        // 没有上次记录：只开扫描，网页的扫描页/自动连接从 found 事件里自己挑
        kickScanStart(target)
        ok(cb, ["scan": 1])
    }

    private func kickScanStart(_ target: String) {
        guard central?.state == .poweredOn else { return }
        kickRound = 0
        kickTimer?.invalidate()
        kickRoundRun(target)
    }

    private func kickRoundRun(_ target: String) {
        guard let c = central, c.state == .poweredOn, !isConnected else {
            kickTimer?.invalidate(); kickTimer = nil; return
        }
        kickRound += 1
        // 车机广播是低占空比，一轮只扫 6 秒，扫不到就续一轮（安卓也是这个节奏）
        c.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
        kickTimer?.invalidate()
        kickTimer = Timer.scheduledTimer(withTimeInterval: 6.0, repeats: false) { [weak self] _ in
            guard let s = self else { return }
            guard !s.isConnected else { s.kickTimer = nil; return }
            s.stopScan()
            if s.kickRound >= 10 { s.kickTimer = nil; return }   // 一分钟还没影就先歇着，等下一次 kick
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak s] in
                guard let s2 = s else { return }
                s2.kickRoundRun(target)
            }
        }
    }

    /// 扫到车机时：如果这一轮是在等它、名字又对得上，立刻停扫直接连（安卓 oscan 命中即连）
    private func kickMaybeConnect(_ id: String, name: String) {
        guard kickTimer != nil, !isConnected else { return }
        let target = UserDefaults.standard.string(forKey: "kc_ble_last_name") ?? ""
        if target.isEmpty { return }
        if name == target {
            stopScan()
            kickTimer?.invalidate(); kickTimer = nil
            bleLog("kick：扫到车机「" + name + "」，直接连")
            connectNative(id) { _ in }
        }
    }

    /// 冷启动/回前台：像安卓一样自己把上次那台车机连回来（PKE 要靠这一步才“进车就解锁”）
    func autoLinkLast(_ done: ((String?) -> Void)? = nil) {
        if isConnected { done?(nil); return }
        guard let id = UserDefaults.standard.string(forKey: "kc_ble_last_id"), !id.isEmpty else {
            done?("没有上次的车机"); return
        }
        connectNative(id) { [weak self] err in
            guard let s = self else { done?(err); return }
            if err == nil {
                s.pkeLog?("自动连回上次的车机")
                // 必须把车机 id/名字一起传过去：网页那边要靠它去发现服务、拿写通道，
                // 不传就是空 id，网页永远找不到写通道（“参数没写进车机”就是这么来的）
                let idNow = s.connId.isEmpty ? id : s.connId
                let nameNow = s.conn?.name ?? ""
                s.runJS("window.__kcNativeLinked && window.__kcNativeLinked('" + idNow + "','" + nameNow.replacingOccurrences(of: "'", with: "") + "')")
            }
            done?(err)
        }
    }

    /// 上次连过的车机（断开后仍留在本机，重进页面能直接重连）
    var lastLinkedId: String {
        let ud = UserDefaults.standard
        let v = ud.string(forKey: "kc_ble_last_id") ?? ""
        return v.isEmpty ? (ud.string(forKey: "kc_ble_last") ?? "") : v
    }

    var lastLinkedName: String {
        return UserDefaults.standard.string(forKey: "kc_ble_last_name") ?? ""
    }

    var lastLinkedAt: Date? {
        let t = UserDefaults.standard.double(forKey: "kc_ble_last_at")
        return t > 0 ? Date(timeIntervalSince1970: t) : nil
    }

    func forgetLastLink() {
        let ud = UserDefaults.standard
        ud.removeObject(forKey: "kc_ble_last_id")
        ud.removeObject(forKey: "kc_ble_last")
        ud.removeObject(forKey: "kc_ble_last_name")
        ud.removeObject(forKey: "kc_ble_last_at")
    }

    func runJS(_ js: String) { eval(js) }

    func readRSSINative(_ done: @escaping (Int?) -> Void) {
        guard let p = conn, p.state == .connected else { done(nil); return }
        pendingRssiNative.append(done)
        p.readRSSI()
    }

    private var pkeSeq: UInt8 = 0
    /// 刚发过配对帧的时间点：这段窗口里断开就别等 30 秒，1 秒就重连
    private var pairWindowAt: Date?

    // MARK: - 手机侧 PKE：原厂是车机自己判定，iOS 缺 39 信标帧，只能手机自己看远近

    private var pkeWatchTimer: Timer?
    private var pkeUnlockDbm: Double = -70
    private var pkeLockDbm: Double = -86
    private var pkeLocked = true
    /// 人走远时连接已断、帧发不出去：记一笔，等它重新回到范围立刻补发上锁
    private var pendingLock = false
    /// 车在行驶/发动机启动时冻结自动感应（手机在车内信号忽强忽弱，会来回乱锁）
    private var carMoving = false
    private var carMoveTimer: Timer?
    private var pkePausedLogged = false
    /// 主控已经回读确认“无钥匙进入已启用”：接下来距离判定交还主控，手机不再插手
    private var carPkeArmed = false
    /// 主控把参数回读回来了（真正确认写进去了）
    private var carPkeReadback = false
    /// 只打一次“车机已接管”的日志
    private var pkeCarOwnedLogged = false
    private var pkeNearSince: Date?
    private var pkeFarSince: Date?
    /// 安卓 pkeFeed 的五个状态量，1:1 搬过来
    private var pkeWin: [Int] = []
    private var pkeSensLevel = 8
    private var pkeFarSeen = true
    private var pkeNearSeen = false
    private var pkeActAt = Date(timeIntervalSince1970: 0)
    private var pkeUnlockAt = Date(timeIntervalSince1970: 0)
    private var pkeLockAt = Date(timeIntervalSince1970: 0)
    private var pkeLinkAt = Date()
    private var pkeLastAct: Date?
    private var pkeUnlockCool = Date(timeIntervalSince1970: 0)
    private var pkeLockCool = Date(timeIntervalSince1970: 0)
    /// 自动感应的动作日志（PKE 页直接显示，用户能看到到底有没有触发）
    var pkeLog: ((String) -> Void)?
    var pkeWatchOn: Bool { pkeWatchTimer != nil }

    /// 开锁阈值 70 → -70 dBm；落锁灵敏度 6~10 档 → -80 ~ -92 dBm
    func startPkeWatch(unlock: Int, lockLevel: Int) {
        pkeUnlockDbm = -Double(abs(unlock))
        let lv = min(10, max(6, lockLevel))
        // 提前 4 dBm：等信号掉到 -86 才判“走远”，人往往已经先出范围断连了，
        // 断了就再也发不出上锁帧——这是上一版“人走了车没锁”的直接原因
        pkeLockDbm = -(76.0 + Double(lv - 6) * 3.0)
        stopPkeWatch()
        pkeNearSince = nil
        pkeFarSince = nil
        pkeLastAct = nil
        let t = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in
            self?.pkeTick()
        }
        RunLoop.main.add(t, forMode: .common)
        pkeWatchTimer = t
        // 每 2 秒问一次网页：车是不是在启动/行驶
        carMoveTimer?.invalidate()
        let cm = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            guard let s0 = self else { return }
            DispatchQueue.main.async {
                s0.web?.evaluateJavaScript("Boolean(window.__kcMoving)") { r, _ in
                    if let b0 = r as? Bool { s0.carMoving = b0 }
                }
            }
        }
        RunLoop.main.add(cm, forMode: .common)
        carMoveTimer = cm
        pkeWatchTimer = t
        pkeSensLevel = lv
        pkeCarOwnedLogged = false
        pkeWin.removeAll()
        pkeLinkAt = Date()
        pkeActAt = Date(timeIntervalSince1970: 0)
        // 安卓靠“常驻扫描广播”给 PKE 供样本（每秒好几个），只读 GATT RSSI 太稀、判定必抖。
        // 这里连上以后保持一路扫描，didDiscover 里把本车的 RSSI 喂进判定（和安卓一模一样）。
        if isConnected {
            central?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
        }
        pkeLog?(UserDefaults.standard.string(forKey: "kc_pke_phone") == "1" ? "自动感应已开（备用手机代判）：走近 \(Int(abs(pkeUnlockDbm))) dBm 开锁，走远 \(Int(abs(pkeLockDbm))) dBm 上锁" : "自动感应已开：参数只下发给车机，距离由车机自己判，手机不插手")
    }

    func stopPkeWatch() {
        pkeWatchTimer?.invalidate()
        pkeWatchTimer = nil
        carMoveTimer?.invalidate()
        carMoveTimer = nil
        pkePausedLogged = false
        pkeNearSince = nil
        pkeFarSince = nil
    }

    private func pkeTick() {
        guard isConnected else { return }
        readRSSINative { [weak self] r in
            guard let s = self, let v = r else { return }
            let dbm = Double(v)
            // 每 3 秒把当前信号写进日志：用户能自己看到“我站在车边到底读多少”
            if Date().timeIntervalSince(s.lastDiagLog) > 15, !s.lastDiag.isEmpty {
                s.lastDiagLog = Date()
                s.pkeLog?("链路：" + s.lastDiag)
            }
            if Date().timeIntervalSince(s.lastRssiLog) > 3 {
                s.lastRssiLog = Date()
                s.pkeLog?("当前信号 \(Int(dbm)) dBm")
            }
            s.pkeDecide(dbm)
        }
    }

    /// 蓝牙收发日志：每条 TX/RX 原样落盘到 Documents/ble.txt。
    /// 「文件」App → 我的 iPhone → 智谷车联 → 就能把这个文件导出来。
    /// 原厂 BleYZ01 的收发就是靠这个对齐的（握手 33、配对 3F、PKE 10/11）。
    private func bleLog(_ line: String) {
        /* 1.0.1838：原厂 bt_mng「蓝牙日志」开关真生效——关掉就不再往 ble.txt 写（默认开，行为不变） */
        if UserDefaults.standard.string(forKey: "kc_ble_log") == "0" { return }
        let df = DateFormatter()
        df.dateFormat = "HH:mm:ss.SSS"
        let s = df.string(from: Date()) + " " + line + "\n"
        DispatchQueue.global(qos: .utility).async {
            let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("ble.txt")
            if let h = try? FileHandle(forWritingTo: url) {
                h.seekToEndOfFile()
                h.write(s.data(using: .utf8) ?? Data())
                try? h.close()
            } else {
                try? s.write(to: url, atomically: true, encoding: .utf8)
            }
        }
    }

    private func hexOf(_ d: Data) -> String {
        return d.map { String(format: "%02X", $0) }.joined()
    }

    /// 配对过程中的每一句话都同时推到网页的配对页（用户不切页也能看到卡在哪一步）
    private func pairSay(_ t: String) {
        pkeLog?(t)
        var q = t
        q = q.replacingOccurrences(of: "\\", with: "\\\\")
        q = q.replacingOccurrences(of: "\"", with: "\\\"")
        q = q.replacingOccurrences(of: "\n", with: " ")
        runJS("window.__kcPairSay && window.__kcPairSay(\"" + q + "\")")
    }

    /// 「蓝牙手机配对」手动入口：先保证 33 密钥通道通了，再发 3F 让车机自己发起系统配对。
    /// 原厂 303457 就是 getCmd("3F","010000", btencode=true)；车机收到后会主动发配对请求，
    /// iPhone 这时才弹「蓝牙配对请求 —— 88880157 想与你的 iPhone 配对」，配完就进系统「我的设备」。
    /// 上一次发「手机配对」3F 的时间。网页侧会反复调 pairnow（进首页、状态变化都调），
    /// 一次能连发 9 条 3F，车机就反复进配对、反复动作，所以这里兜一层 60 秒。
    private var lastPair3FAt = Date(timeIntervalSince1970: 0)

    func pairNow(_ cb: String, force: Bool = false) {
        /* 1.0.1829：配对成功后记一笔，之后只握手、不再反复让车机发配对请求
           （用户看到的就是“一开 App 就弹配对框”）。网页上的「手机配对」按钮带 force=1 仍然可以强制重配。 */
        if !force, UserDefaults.standard.string(forKey: "kc_pair_done") == "1", yzHsDone {
            pairSay("这台手机已经配对过了，不再重复弹配对框")
            ok(cb, ["sent": false, "skip": true])
            return
        }
        let pairGap = Date().timeIntervalSince(lastPair3FAt)
        if pairGap < 60 {
            ok(cb, ["sent": false, "skip": true])
            return
        }
        lastPair3FAt = Date()
        if !isConnected {
            pairSay("还没连上车机，先连上再配对")
            ok(cb, ["sent": false, "err": "还没连上车机"])
            return
        }
        if !yzHsDone && yzHsTried == 0 { yzHandshakeStart() }
        var n = 0
        func attempt() {
            n += 1
            if yzSendCmd("3F", "010000") {
                pairSay(yzHsDone ? "已发「手机配对」（会话密钥）" : "已发「手机配对」（本车固定密钥）")
                ok(cb, ["sent": true, "enc": yzHsDone ? 1 : 0])
                // 原厂发完 3F 车机会要求加密重连；这里补一条 33 走一次加密写入，
                // iOS 才会把「88880157 想与你的 iPhone 配对」弹出来
                DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
                    guard let s = self, s.isConnected else { return }
                    _ = s.yzSendCmd("33", "303030303030")
                }
                return
            }
            if n < 6 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { attempt() }
            } else {
                pairSay("配对指令没发出去：写不进车机（通道没就绪）")
                ok(cb, ["sent": false, "err": "写不进车机"])
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { attempt() }
    }

    /// PKE 页「加密链路」开关：开了才用 FF12 加密发 39，默认关（明文那条现在是能用的）
    private var encLinkOn: Bool { UserDefaults.standard.string(forKey: "kc_pke_enc") == "1" }

    /// 走加密通道直接开/上锁（原厂 39：开锁 01 00 00 00、上锁 00 01 00 00）
    func encFire(_ unlock: Bool) -> Bool {
        guard yzHsDone else {
            pkeLog?("还没握手成功，加密链路暂时发不出去（先用明文）")
            return false
        }
        let ok = yzSendEnc("39", unlock ? "01000000" : "00010000")
        pkeLog?(ok ? "（加密链路）已发" + (unlock ? "开锁" : "上锁") : "（加密链路）没发出去")
        return ok
    }

    /// 1.0.1828：手机侧自动开锁/上锁已停用，只保留给手动控车复用；自动感应不再调它
    func pkeFire(_ unlock: Bool) {
        if encLinkOn, encFire(unlock) { return }
        let js = "window.__kcPkeAct ? window.__kcPkeAct(" + (unlock ? "true" : "false") + ") : false"
        if Thread.isMainThread { runJS(js) } else { DispatchQueue.main.async { [weak self] in self?.runJS(js) } }
    }

    /// 距离判定：照安卓 BleBridge.pkeFeed 逐条搬（5 帧窗口投票 + 走远/走近各一张票 + 灵敏度间隔）
    /// 安卓原文注释：说明书原话是“站左前门 3 米点查询，把信号值填进开锁信号强度（建议 70），
    /// 自动关锁灵敏度选 6-10，数字小灵敏、数字大间隔长”。这里就是同一套。
    private func pkeDecide(_ rssiDouble: Double) {
        pkeFeed(Int(rssiDouble))
    }

    private func pkeFeed(_ rssi: Int) {
        guard pkeWatchTimer != nil else { return }
        /* 1.0.1828：按用户要求，手机侧的距离判定整体去掉。
           手机只负责：连接车机、把 PKE 参数下发进主控、显示当前信号强度。
           走近开锁 / 离开上锁 一律由车机主控按自己的 RSSI 判定，手机不再看远近、不再发 39 开锁上锁帧。
           （以前的 5 帧投票 + pkeFire 全部停用；函数留着只为兼容调用点，不再有任何动作。） */
        if !pkeCarOwnedLogged {
            pkeCarOwnedLogged = true
            pkeLog?("手机只看信号、不判距离：走近/离开由车机自己判，手机不发开锁上锁")
        }
    }

    /// 组一帧 FF00 明文（FF00 + 类型 + 序号 + 15 字节数据 + 字节和）直接写进车机
    func sendPlain(type: String, data: String) -> String? {
        guard let p = conn, p.state == .connected else { return "蓝牙还没连上车机" }
        guard let ch = writableChar(p) else { return "没找到车机的写入通道" }
        pkeSeq = pkeSeq &+ 1
        var payload = data.uppercased()
        while payload.count < 30 { payload += "0" }
        payload = String(payload.prefix(30))
        let head = "FF00" + type.uppercased() + String(format: "%02X", pkeSeq) + payload
        var bytes: [UInt8] = []
        var i = head.startIndex
        while i < head.endIndex {
            let j = head.index(i, offsetBy: 2)
            let b = UInt8(head[i..<j], radix: 16) ?? 0
            bytes.append(b)
            i = j
        }
        let sum = UInt8(bytes.reduce(0) { ($0 + Int($1)) & 0xFF })
        bytes.append(sum)
        let wt: CBCharacteristicWriteType = ch.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        p.writeValue(Data(bytes), for: ch, type: wt)
        return nil
    }

    /// 直接给车机写一帧 FF00 明文（PKE 参数帧），完全不经过网页。
    /// payload 6 字节：无钥匙进入开关 / 速率 / 开锁信号 / 关锁灵敏度 / 两个钥匙位。返回 nil 表示已写出去。
    /// 车机里的“近场钥匙”要一直处于启用状态：靠近车机才认手机、手机消失车机才自己落锁。
    /// 安卓每次 pkeArm 都会写 303461；iOS 没有 303 驱动，只能把同一组参数用 FF00 11 写进去。
    /* 1.0.1829：照原厂模型——手机里的 PKE 只是“设置”，只在用户改设置时下发一次；车机记住后自己判。
       以前每次握手成功都用原生默认值(btpke=0)重发一遍，等于把用户刚在网页里打开的车机 PKE 又关掉。 */
    private var lastPkeSig = ""
    private var lastPkeAt = Date(timeIntervalSince1970: 0)

    func pushPkeCfg(force: Bool = false) {
        let ud = UserDefaults.standard
        guard ud.object(forKey: "kc_pke") != nil else {
            pkeLog?("还没在 App 里设置过无钥匙进入：这次不下发，绝不用默认值去覆盖车机里的设置")
            return
        }
        let pkeOn = (ud.string(forKey: "kc_pke") == "1")
        let un = ud.integer(forKey: "kc_pke_un")
        let lk = ud.integer(forKey: "kc_pke_lk")
        let unV = UInt8(un == 0 ? 70 : un)
        let lkV = UInt8(lk == 0 ? 8 : lk)
        // 照原厂原包日志（ble.log 23:01:21）抓到的真实帧：FF00 11 seq 01 00 50 08 00 00
        // = btpke=1 / btpkerate=0（0 表示“不动，车机自己保持 2”）/ rssi_unlock / rssi_lock / 两个钥匙位
        // 安卓 pkePush 发的就是 01 00 xx xx 00 00，这里逐字节照抄。
        // 第一个字节就是 btpke（开关），1=启用、0=彻底关闭无钥匙进入
        let payload: [UInt8] = [pkeOn ? 1 : 0, 0, unV, lkV, 0, 0]
        // 参数没变就不重复写车机：反复改写会把主控的 PKE 状态机重置，正是在车里来回锁的源头
        let sig = "\(pkeOn ? 1 : 0)|\(unV)|\(lkV)"
        if !force, sig == lastPkeSig, Date().timeIntervalSince(lastPkeAt) < 900 {
            pkeLog?("车机里已经是这组参数（开\(pkeOn ? 1 : 0) 近车\(unV) 离车\(lkV)），不重复下发")
            return
        }
        if let e = sendPkeFrame(payload) {
            pkeLog?("无钥匙进入参数没写进车机：" + e)
            return
        }
        lastPkeSig = sig
        lastPkeAt = Date()
        pkeLog?(pkeOn ? "已把无钥匙进入参数写进车机（开 \(unV) / 关 \(lkV)），车机应保持启用"
                     : "已把“关闭无钥匙进入”写进车机，靠近不会再自动开锁")
        // 主控接管：安卓这边根本没有“手机判距离”的逻辑，全靠车机模块。
        // iOS 从写下参数这一刻起也不再自己判远近，避免和车机抢着开锁/落锁（行驶中来回乱锁就是这么来的）。
        // 只有车机回读确认（收到 11/10 应答）才算接管，写成功不算
        // 照安卓：30 秒内没回应就换个序号再补发，最多补 2 次
        let retryAt: [Double] = [1.0, 2.2, 3.6]
        for (idx, d) in retryAt.enumerated() {
            DispatchQueue.main.asyncAfter(deadline: .now() + d) { [weak self] in
                guard let s0 = self, !s0.carPkeReadback, let p0 = s0.conn, p0.state == .connected else { return }
                if idx < 2 { _ = s0.sendPkeFrame(payload) }
                s0.askPkeReadback()
            }
        }
        /* 1.0.1827：这一段原来每次连上/握手成功都会让网页发一轮 39 信标（lock→unlock→shake），
           等于手机自己开关一次门锁，和“车机判距离”对着干（当前 bridge 里没有 pkeBeacon，只报
           “信标通道没就绪”，属于空转；但一旦补上就是真会动锁）。改成默认不发，要发需显式开启。 */
        if UserDefaults.standard.string(forKey: "kc_pke_beacon") == "1" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
                self?.runJS("window.__kcPkeBeacon && window.__kcPkeBeacon()")
            }
        }
    }

    /// 问主控“你存的参数是多少”（type 10）。车机回了 11/10 就说明参数确实在主控里。
    private func askPkeReadback() {
        guard let p0 = conn, p0.state == .connected, let ch0 = writableChar(p0) else { return }
        pkeSeq = pkeSeq &+ 1
        var q: [UInt8] = [0xFF, 0x00, 0x10, pkeSeq]
        for _ in 0..<15 { q.append(0) }
        q.append(UInt8(q.reduce(0) { ($0 + Int($1)) & 0xFF }))
        enqueuePke(q, ch0)
    }

    func sendPkeFrame(_ payload: [UInt8]) -> String? {
        guard let p = conn, p.state == .connected else { return "蓝牙还没连上车机" }
        guard let ch = writableChar(p) else { return "没找到车机的写入通道，断开后重连一次" }
        var body = Array(payload.prefix(15))
        while body.count < 15 { body.append(0) }
        pkeSeq = pkeSeq &+ 1
        var bytes: [UInt8] = [0xFF, 0x00, 0x11, pkeSeq]
        bytes.append(contentsOf: body)
        let sum = UInt8(bytes.reduce(0) { ($0 + Int($1)) & 0xFF })
        bytes.append(sum)
        enqueuePke(bytes, ch)
        return nil
    }


    // MARK: - 303 指令通道（照安卓 BleBridge.yzTrcd 移植，1.0.1837）
    // 原厂 iOS 的 303xxx 全走本地蓝牙：组 FF00/FF12 帧 → 写 FFE1 → 车机回同类型帧。
    // 以前 iOS 缺这一段，网页 exec303 全部落到网络通道（要车机 4G 在线），
    // 所以「读信号强度 / 蓝牙主机设置」这类必须在 iOS 上永远是空的。这里补上。

    private struct YzPending { let token: String; let cb: String; let types: [String]; let at: Date }
    private var yzPending: [YzPending] = []

    /// 网页 window.__yzExec → 原生 __ble('yzExec') 的落点
    func yzExec(trcd: String, keys: [String: Any], cb: String) {
        let code = trcd.uppercased()
        guard let p0 = conn, p0.state == .connected, writableChar(p0) != nil else {
            fail(cb, "蓝牙还没连上车机"); return
        }
        guard yzHsDone, yzRandKeyHex.count >= 32 else {
            yzHandshakeStart()
            fail(cb, "蓝牙通道还没就绪（正在和车机握手，稍后重试）"); return
        }
        if let pl = yzPayload303(code, keys) {
            sendYzFrame(type: "3A", payloadHex: pl, plain: false, cb: cb, wait: ["3A"])
            return
        }
        if code == "303461" {
            // 原厂 BleYZ01：查询 type 10 / 0x00，设置 type 11 / 6 个参数，都是明文 FF00
            if numOf(keys["operator"]) == 1 {
                let p3 = String(format: "%02X%02X%02X%02X%02X%02X",
                                numOf(keys["btpke"]), numOf(keys["btpkerate"]),
                                numOf(keys["rssi_unlock"]), numOf(keys["rssi_lock"]),
                                numOf(keys["key_303130"]), numOf(keys["key_powdey"]))
                sendYzFrame(type: "11", payloadHex: p3, plain: true, cb: cb, wait: ["11", "10"])
            } else {
                sendYzFrame(type: "10", payloadHex: "00", plain: true, cb: cb, wait: ["11", "10"])
            }
            return
        }
        if code == "303463" {
            // 原厂 BleYZ01: getCmd("34","FFFF")，默认明文
            sendYzFrame(type: "34", payloadHex: "FFFF", plain: true, cb: cb, wait: ["34"])
            return
        }
        if code == "303457" {
            sendYzFrame(type: "3F", payloadHex: "010000", plain: false, cb: cb, wait: ["3F"])
            return
        }
        if code == "303112" || code == "303113" {
            sendYzFrame(type: "39", payloadHex: "00010000", plain: false, cb: cb, wait: ["39"]); return
        }
        if code == "303117" || code == "303118" {
            sendYzFrame(type: "39", payloadHex: "01000000", plain: false, cb: cb, wait: ["39"]); return
        }
        if code == "303119" {
            sendYzFrame(type: "39", payloadHex: "80000000", plain: false, cb: cb, wait: ["39"]); return
        }
        if code == "303167" || code == "303168" {
            /* 1.0.1839：NFC 写卡 / 删卡。照安卓 BleBridge.yzSendFrame("3C"...)：
               写卡 93 01 + idx、删卡 93 02 + idx，加密帧；车机自己进写卡模式，手机不碰 NFC。 */
            let idx = String(format: "%02X", numOf(keys["idx"]))
            sendYzFrame(type: "3C", payloadHex: (code == "303167" ? "9301" : "9302") + idx, plain: false, cb: cb, wait: ["3C"])
            return
        }
        fail(cb, "这条不走蓝牙：" + code)
    }

    /// 303xxx → 3A 载荷，逐条照安卓 yzPayload（原厂 BleYZ01.getCmd）抄
    private func yzPayload303(_ code: String, _ k: [String: Any]) -> String? {
        let lockMode = String(numOf(k["mode"]))
        switch code {
        case "303130": return "08000000"
        case "303131": return "00080000"
        case "303124": return "00002000"
        case "303125": return "00020000"
        case "303126": return "00030000"
        case "303127": return "00070000"
        case "303120": return "020000" + startCfg(k)
        case "303121": return "030000" + startCfg(k)
        case "303122": return "070000" + startCfg(k)
        case "303101": return "00000100"
        case "303103": return "00004000"
        case "303110": return lockMode == "1" ? "00800000" : "00010000"
        case "303111": return "00050000"
        case "303115": return lockMode == "1" ? "80000000" : "01000000"
        case "303116": return "05000000"
        case "303119": return "80000000"
        case "303132": return "00040000"
        case "303133": return "04000000"
        default: return nil
        }
    }

    /// 303120/121/122 远程启动：保管时间 + 点火时间（defs.xml 默认 1E / 08）
    private func startCfg(_ k: [String: Any]) -> String {
        var hold = String(format: "%02X", numOf(k["303413"]))
        if hold == "00" { hold = "1E" }
        let ign = String(format: "%02X", numOf(k["303410"]) == 0 ? 0x08 : numOf(k["303410"]))
        return hold + ign
    }

    private func numOf(_ v: Any?) -> Int {
        if let n = v as? Int { return n & 0xFF }
        if let n = v as? NSNumber { return n.intValue & 0xFF }
        if let s = v as? String { return (Int(s.trimmingCharacters(in: .whitespaces)) ?? 0) & 0xFF }
        if let b = v as? Bool { return b ? 1 : 0 }
        return 0
    }

    /// 组一帧 303：明文 FF00，握手后密文 FF12；序号和 PKE 帧共用一个计数器
    private func yzFrameHex303(type: String, payloadHex: String, plain: Bool) -> String? {
        pkeSeq = pkeSeq &+ 1
        let seqHex = String(format: "%02X", pkeSeq)
        let t30 = pad30Hex(payloadHex)
        let head = plain ? "FF00" : (yzHsDone ? "FF12" : "FF11")
        let plainFrame = head + type.uppercased() + seqHex + t30
        let sumHex = String(format: "%02X", yzSum(plainFrame))
        if plain { return plainFrame + sumHex }
        guard let enc = aesECB(true, keyHex: yzRandKeyHex, dataHex: seqHex + t30), enc.count == 32 else { return nil }
        return head + type.uppercased() + enc + sumHex
    }

    private func sendYzFrame(type: String, payloadHex: String, plain: Bool, cb: String, wait: [String]) {
        guard let p0 = conn, p0.state == .connected else { fail(cb, "蓝牙还没连上车机"); return }
        guard let ch = writableChar(p0) else { fail(cb, "没找到车机的写入通道，断开重连一次"); return }
        guard let f = yzFrameHex303(type: type, payloadHex: payloadHex, plain: plain) else {
            fail(cb, "组帧失败（加密没成）"); return
        }
        let token = UUID().uuidString
        yzPending.append(YzPending(token: token, cb: cb, types: wait.map { $0.uppercased() }, at: Date()))
        enqueuePke(hexBytes(f), ch)
        bleLog("TX303 " + f)
        DispatchQueue.main.asyncAfter(deadline: .now() + 4.0) { [weak self] in
            guard let s0 = self else { return }
            if let i = s0.yzPending.firstIndex(where: { $0.token == token }) {
                s0.yzPending.remove(at: i)
                s0.fail(cb, "车机没回应这条指令（4 秒）")
            }
        }
    }

    /// 车机回包 → 认领正在等的那条 303
    private func yzDispatch303(_ h: String) {
        guard !yzPending.isEmpty, h.count >= 10 else { return }
        let up = h.uppercased()
        guard up.hasPrefix("FF00") || up.hasPrefix("FF12") || up.hasPrefix("FF11") else { return }
        let ty = String(up.dropFirst(4).prefix(2))
        guard let i = yzPending.firstIndex(where: { $0.types.contains(ty) }) else { return }
        let e = yzPending.remove(at: i)
        var body = String(up.dropFirst(6).dropLast(2))
        if up.hasPrefix("FF12"), body.count >= 32 {
            let seqHex = String(body.prefix(2))
            if let pl = aesECB(false, keyHex: yzRandKeyHex, dataHex: String(body.dropFirst(2))), !pl.isEmpty {
                body = seqHex + pl
            }
        }
        bleLog("RX303 " + ty + " " + body)
        ok(e.cb, ["type": ty, "raw": up, "body": body, "via": "ble"])
    }

    // MARK: - 车机 33 握手（AES-ECB，照原厂 BleYZ01 / 安卓 BleBridge 逐字节一致）
    // 原厂连接后先做这一步（每 900ms 重发一条 33，直到车机回包），拿到会话随机数才算“匹配上了”，
    // 之后车机才认这台手机。以前 iOS 从来不做这一步 —— 这就是“匹配过了但没保存、PKE 用不了”的根。

    private let yzDefaultKeyHex = "43705A09A356FE8EF4EB57E15A005529"
    /// 官方 ble.xml 的 YZ 节点 mask 值（32 hex），作为第二把候选本车密钥
    private let yzMaskKeyHex = "2D9AC39628A585AE69FEC312797725BD"
    private var yzRandKeyHex = ""
    private var yzHsDone = false
    private var probedPairing = false
    private var readOnce = Set<String>()
    private var yzHsTried = 0
    /// 网页丢过来的候选钥匙（服务器下发字段不确定，全捞过来逐个试）
    private var yzExtraKeys: [String] = []
    /// 每把钥匙上一次解出的明文，用来判断车机序号是不是连续
    private var yzSeqByKey: [String: String] = [:]
    private var last33At = Date(timeIntervalSince1970: 0)
    private var waitTicks = 0

    /// 手里的候选钥匙：下发/缓存的 → 原厂内置 → 官方 mask → 网页捞来的
    private var yzKeyCandidates: [String] {
        var out: [String] = []
        for k in [yzKeyHex, yzDefaultKeyHex, yzMaskKeyHex] + yzExtraKeys {
            let c = String(k.uppercased().prefix(32))
            if c.count == 32, !out.contains(c) { out.append(c) }
        }
        return out
    }

    /// 收到车机的 33 加密应答：几把候选钥匙逐个解，按“解出来像不像”打分挑最对的。
    /// 关键在以前这里只要 AES 解出 16 字节就算成功 —— 任何 16 字节密文都能解出 16 字节，
    /// 于是错钥匙也被当成对，拿一堆乱码当会话密钥去发 3F，车机解不开，配对框永远不弹。
    private func yzTryResolve33(_ h: String) {
        let body = String(h.dropFirst(6).dropLast(2))
        let tail = String(h.suffix(2)).uppercased()
        // 照安卓 BleBridge（已经在这台车上跑通的那套）：只要是在我们发过 33 的 3 秒窗口内收到的应答，
        // 就直接用服务器下发的 btkey 解，解出 32 个 hex 就是会话密钥 —— 不校验、不猜、不换钥匙。
        // 原厂 parseMsgYZ 也不校验，我们之前那套"打分 + 校验和"是自己加的门槛，反而把真应答全挡掉了。
        let recent = Date().timeIntervalSince(last33At) < 3.0
        var diag: [String] = []
        for k in yzKeyCandidates {
            guard k.count == 32, let d0 = aesECB(false, keyHex: k, dataHex: body) else { continue }
            let pl = d0.uppercased()
            let chkOK = (yzSum("FF11" + "33" + pl) == UInt8(tail, radix: 16) ?? 0)
            diag.append(String(k.prefix(4)) + "→" + String(pl.prefix(4)) + (chkOK ? "√" : ""))
        }
        bleLog("33 尾" + tail + (recent ? " 窗口内" : " 窗口外") + " 试" + String(yzKeyCandidates.count) + "把：" + diag.joined(separator: " | "))
        if yzHsDone {
            bleLog("33 已握手，忽略")
            return
        }
        guard recent, let d0 = aesECB(false, keyHex: yzKeyHex, dataHex: body) else {
            bleLog("33 不用：不是我们发 33 后 3 秒内的应答")
            return
        }
        let pl = d0.uppercased()
        guard pl.count == 32 else { bleLog("33 解不出 32 位"); return }
        yzRandKeyHex = pl
        yzHsDone = true
        // 车机用 trsq 作为这次会话的序号基点：下一帧必须 = trsq + 1，否则被当成跨会话旧帧直接丢
        if let t = UInt8(pl.prefix(2), radix: 16) { pkeSeq = t }
        UserDefaults.standard.set(yzKeyHex, forKey: "kc_yz_key")
        bleLog("33 通了：钥匙" + String(yzKeyHex.prefix(4)) + "… 会话密钥" + pl)
        pairSay("车机已连接，可以控车")
        // 配对只做一次：第一次连上车机时自动发一次配对命令（车机据此让系统弹"想与你的 iPhone 配对"），
        // 弹过就把标记记死在手机里，以后开 App 只握手、不再发，也就不会再反复弹。
        // 标记不能带车机地址：iOS 每次重连都会给车机换临时地址，带上就等于每次都当"第一次"，又会反复弹
        // 首次配对改由网页"自动替用户按一次蓝牙手机配对"触发（和手点完全同一条路径），
        // 原生这边不再单独发本地配对帧，避免开 App 就断链，也避免和网页重复发。
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
            self?.pushPkeCfg()
        }
    }

    /// 本车固定密钥：服务器下发过就用下发的（存 UserDefaults），没有就用原厂内置那把
    private var yzKeyHex: String {
        let raw = (UserDefaults.standard.string(forKey: "kc_yz_key") ?? "").uppercased()
        let clean = String(raw.filter { "0123456789ABCDEF".contains($0) })
        return clean.count >= 32 ? String(clean.prefix(32)) : yzDefaultKeyHex
    }

    private func hexBytes(_ s: String) -> [UInt8] {
        let u = s.uppercased()
        var out: [UInt8] = []
        var i = u.startIndex
        while i < u.endIndex, out.count < 128 {
            guard let j = u.index(i, offsetBy: 2, limitedBy: u.endIndex), u.distance(from: i, to: j) == 2 else { break }
            if let b = UInt8(u[i..<j], radix: 16) { out.append(b) } else { break }
            i = j
        }
        return out
    }

    private func hexString(_ b: [UInt8]) -> String {
        return b.map { String(format: "%02X", $0) }.joined()
    }

    /// 校验：整帧按字节累加取低 8 位（原厂 Hex.hex2char 的做法）
    private func yzSum(_ hex: String) -> UInt8 {
        let bs = hexBytes(hex)
        return UInt8(bs.reduce(0) { ($0 + Int($1)) & 0xFF })
    }

    /// 补到 30 个 hex 字符（15 字节），不够补 0
    private func pad30Hex(_ payload: String) -> String {
        var v = payload.uppercased()
        while v.count < 30 { v += "0" }
        return String(v.prefix(30))
    }

    /// AES/ECB/NoPadding，key 取 hex 前 32 字符（16 字节）
    private func aesECB(_ enc: Bool, keyHex: String, dataHex: String) -> String? {
        let key = hexBytes(String(keyHex.uppercased().prefix(32)))
        let dat = hexBytes(dataHex)
        guard key.count == 16, dat.count > 0, dat.count % 16 == 0 else { return nil }
        var out = Data(count: dat.count + kCCBlockSizeAES128)
        var moved = 0
        let st = out.withUnsafeMutableBytes { ob -> Int32 in
            Data(dat).withUnsafeBytes { db -> Int32 in
                Data(key).withUnsafeBytes { kb -> Int32 in
                    CCCrypt(CCOperation(enc ? kCCEncrypt : kCCDecrypt),
                            CCAlgorithm(kCCAlgorithmAES),
                            CCOptions(kCCOptionECBMode),
                            kb.baseAddress, key.count, nil,
                            db.baseAddress, dat.count,
                            ob.baseAddress, ob.count, &moved)
                }
            }
        }
        guard st == kCCSuccess, moved > 0 else { return nil }
        return hexString(Array(out.prefix(moved)))
    }

    /// 直写一帧，不进写队列（原厂握手就是直接写，失败下一轮再来）
    @discardableResult
    private func yzWriteRaw(_ hex: String) -> Bool {
        guard let p = conn, p.state == .connected else { bleLog("TX失败 没连上车机"); return false }
        guard let ch = writableChar(p) else {
            bleLog("TX失败 没有写通道（服务发现了" + String((p.services ?? []).count) + "个，FFE1还没就绪）")
            return false
        }
        let bytes = hexBytes(hex)
        guard !bytes.isEmpty else { return false }
        let wt: CBCharacteristicWriteType = ch.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        bleLog("TX " + hex.uppercased() + " →" + shortId(ch.uuid) + (wt == .withoutResponse ? " nore" : " resp"))
        p.writeValue(Data(bytes), for: ch, type: wt)
        return true
    }

    /// 原厂 getCmd 的 btmode 分支：没握手时是 FF11 + 本车固定密钥，握手后升级成 FF12 + 会话随机数。
    /// 关键：配对(3F) 在没握手时也必须走 FF11 加密，不能用 FF00 明文 —— 明文车机直接丢弃。
    @discardableResult
    func yzSendCmd(_ type: String, _ payloadHex: String) -> Bool {
        pkeSeq = pkeSeq &+ 1
        let seqH = String(format: "%02X", pkeSeq)
        let t30 = pad30Hex(payloadHex)
        let useRand = yzHsDone && yzRandKeyHex.count == 32
        let keyHex = useRand ? yzRandKeyHex : yzKeyHex
        let pre = useRand ? "FF12" : "FF11"
        guard let enc = aesECB(true, keyHex: keyHex, dataHex: seqH + t30), enc.count == 32 else { return false }
        let plain = pre + type.uppercased() + seqH + t30
        let sum = yzSum(plain)
        bleLog("发帧 " + pre + type.uppercased() + " seq=" + seqH + " plain=" + plain + " sum=" + String(format: "%02X", sum))
        let frame = pre + type.uppercased() + enc + String(format: "%02X", sum)
        return yzWriteRaw(frame)
    }

    /// 发一条 FF12 加密帧（用握手拿到的会话密钥）。原厂 3A/39/3F 都走这里。
    @discardableResult
    func yzSendEnc(_ type: String, _ payloadHex: String) -> Bool {
        guard yzHsDone, yzRandKeyHex.count == 32 else { return false }
        pkeSeq = pkeSeq &+ 1
        let seqH = String(format: "%02X", pkeSeq)
        let t30 = pad30Hex(payloadHex)
        let plain = "FF12" + type.uppercased() + seqH + t30
        let sum = yzSum(plain)
        bleLog("发帧 FF12" + type.uppercased() + " plain=" + plain + " sum=" + String(format: "%02X", sum))
        guard let enc = aesECB(true, keyHex: yzRandKeyHex, dataHex: seqH + t30), enc.count == 32 else { return false }
        let frame = "FF12" + type.uppercased() + enc + String(format: "%02X", sum)
        pairWindowAt = Date()
        /* 发完 3F 不再自己断链。以前这里 0.6 秒主动 cancelPeripheralConnection，
           断→自动重连→重连后又发 3F→再断，一直循环；每发一帧车机就进一次配对/钥匙流程，
           用户看到的就是"连接之后来回自动锁车解锁"，日志里还是一片重连和 33 失败。
           原厂就是保持这条链不断，等系统弹配对框。 */
        return yzWriteRaw(frame)
    }

    /// 原厂 303457「蓝牙手机配对」= FF12 3F 01 00 00（加密）。
    /// 发出去车机才把这台手机记到它的本地，这就是“匹配过后保存到本地”那一步。
    @discardableResult
    func yzPhonePair() -> Bool {
        defer { pairWindowAt = Date() }
        let ok = yzSendCmd("3F", "010000")
        pkeLog?(ok ? "已向车机发「手机配对」：车机正在把这台手机记到本地" : "配对帧没发出去（还没握手或没有写通道）")
        return ok
    }

    /// 握手：FF11 33 <AES(seq+15字节0) 32hex> <校验>，每 900ms 一条，最多 25 次
    func yzHandshakeStart() {
        yzHsDone = false
        yzHsTried = 0
        waitTicks = 0
        yzHandshakeTick()
    }

    private func yzHandshakeTick() {
        guard isConnected else { return }
        if yzHsDone { return }
        // 写通道还没就绪先别发，也不耗次数 —— 日志里 36 次"TX失败 没有写通道"全是硬发撞出来的
        if conn == nil || writableChar(conn!) == nil {
            waitTicks += 1
            if waitTicks > 60 { bleLog("等写通道超时（18秒），停下"); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.yzHandshakeTick() }
            return
        }
        waitTicks = 0
        yzHsTried += 1
        if yzHsTried > 25 {
            bleLog("握手套数用完（25 次），停下等重连")
            pairSay("车机没回握手包，停下等重连")
            return
        }
        pkeSeq = pkeSeq &+ 1
        let seqH = String(format: "%02X", pkeSeq)
        let t30 = pad30Hex("303030303030")
        // 候选钥匙轮着用：一把不对也不会一直卡在同一把上，车机认得哪把就会回包
        let cands = yzKeyCandidates
        let keyHex = cands[(yzHsTried - 1) % max(cands.count, 1)]
        guard let enc = aesECB(true, keyHex: keyHex, dataHex: seqH + t30), enc.count == 32 else { return }
        let plain = "FF11" + "33" + seqH + t30
        let frame = "FF11" + "33" + enc + String(format: "%02X", yzSum(plain))
        last33At = Date()
        let wrote = yzWriteRaw(frame)
        if yzHsTried == 1 {
            pairSay(wrote ? "开始和车机握手（第 1 次）" : "握手帧没写出去：没找到车机写入通道")
            bleLog("握手起点 key=" + String(keyHex.prefix(4)) + "… 候选" + String(cands.count) + "把")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { [weak self] in self?.yzHandshakeTick() }
    }

    private func U8(_ hex: [Character], _ at: Int) -> Int? {
        guard at + 1 < hex.count else { return nil }
        return Int(String(hex[at...at+1]), radix: 16)
    }

    /// PKE 帧也走同一条写队列：一次只挂一条，等写回调再发下一条，避免和网页指令抢 GATT 丢帧
    private func enqueuePke(_ bytes: [UInt8], _ ch: CBCharacteristic) {
        let svc = ch.service.map { full($0.uuid) } ?? ""
        let noResp = ch.properties.contains(.writeWithoutResponse) || !ch.properties.contains(.write)
        writeQ.append((CBUUID(string: svc), CBUUID(string: ch.uuid.uuidString), Data(bytes), "__pke", noResp))
        pump()
    }

    private func writableChar(_ p: CBPeripheral) -> CBCharacteristic? {
        // 照安卓 BleBridge 的绑定规则：只认 FFE0 服务里的 FFE1；FFE1 不可写时用 FFE3。
        // FFE2 是只写不通知的口子，往那儿发帧等于石沉大海 —— 以前“第一个能写的”会挑到它。
        let svcs = p.services ?? []
        for s in svcs where shortId(s.uuid) == "FFE0" || shortId(s.uuid) == "FFF0" {
            let cs = s.characteristics ?? []
            for c in cs where shortId(c.uuid) == "FFE1" || shortId(c.uuid) == "FFF4" {
                if c.properties.contains(.write) || c.properties.contains(.writeWithoutResponse) { return c }
            }
            for c in cs where shortId(c.uuid) == "FFE3" || shortId(c.uuid) == "FFF1" {
                if c.properties.contains(.write) || c.properties.contains(.writeWithoutResponse) { return c }
            }
        }
        // 兜底：任何服务里第一个能写的特征（有些固件把写口放在别的服务下）
        for s in svcs {
            for c in s.characteristics ?? [] where c.properties.contains(.write) || c.properties.contains(.writeWithoutResponse) {
                return c
            }
        }
        return nil
    }

    func peripheral(_ peripheral: CBPeripheral, didReadRSSI RSSI: NSNumber, error: Error?) {
        if !pendingRssiNative.isEmpty {
            let d = pendingRssiNative.removeFirst()
            d(RSSI.intValue)
            return
        }
        guard !waitRssi.isEmpty else { return }
        let c = waitRssi.removeFirst()
        ok(c, ["rssi": RSSI.intValue])
    }
}

extension Data {
    init?(hexString: String) {
        let s = hexString.filter { $0.isHexDigit }
        guard s.count % 2 == 0 else { return nil }
        var d = Data(capacity: s.count / 2)
        var i = s.startIndex
        while i < s.endIndex {
            let j = s.index(i, offsetBy: 2)
            guard let b = UInt8(s[i..<j], radix: 16) else { return nil }
            d.append(b)
            i = j
        }
        self = d
    }

    var hexUpper: String { map { String(format: "%02X", $0) }.joined() }
}
