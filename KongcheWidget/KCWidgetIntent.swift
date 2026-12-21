import Foundation
import AppIntents
import WidgetKit

/// 小组件里直接执行控车：不打开 App，在扩展进程里自己请求后台。
/// 需要的登录票据（ssk / uid / tid）由主 App 通过 App Group 共享过来。

enum KCWNet {
    static let group = "group.com.kongche.app"
    static let baseUrl = "https://www.zxy268.com/wxapp/do"

    static func ud() -> UserDefaults? { UserDefaults(suiteName: group) }

    private static func pad(_ n: Int, _ w: Int) -> String {
        var s = String(n)
        while s.count < w { s = "0" + s }
        return s
    }

    /// plat: "ios"（App 原生用的通道，已在真机跑通）/ "android"（兜底再试一遍）
    private static func head(_ code: String, uid: String, plat: String) -> [String: Any] {
        let d = Date()
        let cal = Calendar.current
        let c = cal.dateComponents([.year, .month, .day, .hour, .minute, .second], from: d)
        let rnd = String(Int.random(in: 10000...99999))
        return [
            "code": code,
            "consumer_ssn": uid + rnd,
            "trans_date": "\(c.year ?? 2026)" + pad(c.month ?? 1, 2) + pad(c.day ?? 1, 2),
            "trans_time": pad(c.hour ?? 0, 2) + pad(c.minute ?? 0, 2) + pad(c.second ?? 0, 2),
            "build_make": plat,
            "distribute": "whkc",
            "build_model": plat + "-app",
            "build_release": "1.0.0",
            "chnl": plat,
            "ver": "1.0"
        ]
    }

    /// 可用票据：优先安卓通道（sskA），再退回普通 ssk
    static func tokens() -> [(String, String)] {
        guard let d = ud() else { return [] }
        let uid = d.string(forKey: "uid") ?? "00000000"
        let a = d.string(forKey: "sskA") ?? ""
        let b = d.string(forKey: "ssk") ?? ""
        var out: [(String, String)] = []
        if !a.isEmpty { out.append((a, uid)) }
        if !b.isEmpty, b != a { out.append((b, uid)) }
        return out
    }

    private static func payload(_ code: String, _ body: [String: Any], token: String, plat: String) -> Data? {
        guard let d = ud() else { return nil }
        let uid = d.string(forKey: "uid") ?? "00000000"
        let tid = d.string(forKey: "tid") ?? ""
        if token.isEmpty || tid.isEmpty { return nil }
        var b = body
        b["tid"] = tid
        let root: [String: Any] = [
            "sys_head": head(code, uid: uid, plat: plat),
            "app_head": [
                "ssk": token,
                "uid": uid,
                "lang": "cn",
                "tid": tid,
                "ver": "1.0"
            ],
            "body": b
        ]
        return try? JSONSerialization.data(withJSONObject: root)
    }

    /// 发一条控车指令。不等车机执行完，只等服务器接单（通常 1~3 秒）。
    static func cmd(_ code: String, _ body: [String: Any], timeout: TimeInterval = 6) async -> Bool {
        for plat in ["ios", "android"] {
            for (tk, _) in tokens() {
                if await cmdOnce(code, body, token: tk, plat: plat, timeout: timeout) { return true }
            }
        }
        return false
    }

    private static func cmdOnce(_ code: String, _ body: [String: Any], token: String, plat: String, timeout: TimeInterval) async -> Bool {
        guard let data = payload(code, body, token: token, plat: plat), let url = URL(string: baseUrl) else { return false }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = data
        guard let (dat, _) = try? await URLSession.shared.data(for: req),
              let o = try? JSONSerialization.jsonObject(with: dat) as? [String: Any] else { return false }
        let sh = o["sys_head"] as? [String: Any] ?? [:]
        let status = (sh["status"] as? String) ?? ""
        let retCode = (sh["ret_code"] as? String) ?? ""
        return status == "S" || retCode == "000000"
    }

    /// 拉一次车况（设备列表 20101010），把关键状态写回共享容器
    static func refreshStatus(timeout: TimeInterval = 8) async {
        for plat in ["ios", "android"] {
            for (tk, _) in tokens() {
                if await refreshOnce(token: tk, plat: plat, timeout: timeout) { return }
            }
        }
    }

    private static func refreshOnce(token: String, plat: String, timeout: TimeInterval) async -> Bool {
        guard let d = ud() else { return false }
        let myTid = d.string(forKey: "tid") ?? ""
        guard let data = payload("20101010", ["ssk": token, "uid": (d.string(forKey: "uid") ?? "00000000")], token: token, plat: plat),
              let url = URL(string: baseUrl) else { return false }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = data
        guard let (dat, _) = try? await URLSession.shared.data(for: req),
              let o = try? JSONSerialization.jsonObject(with: dat) as? [String: Any] else { return false }

        var dev: [String: Any]? = nil
        if let body = o["body"] as? [String: Any] {
            var rows: [[String: Any]] = []
            if let a = body["rows"] as? [[String: Any]] { rows = a }
            else if let a = body["dev"] as? [[String: Any]] { rows = a }
            if rows.isEmpty {
                for (_, v) in body { if let arr = v as? [[String: Any]] { rows = arr; break } }
            }
            if !rows.isEmpty {
                dev = rows.first
                for r in rows where !myTid.isEmpty && (r["tid"] as? String ?? "") == myTid { dev = r; break }
            }
            if dev == nil, body["lloc"] != nil || body["tid"] != nil { dev = body }
        }
        guard let dv = dev else { return false }
        /* 后台有时把 lloc 作为 JSON 字符串给，以前这里只认字典，状态就永远读不到 */
        var lloc: [String: Any] = [:]
        if let l = dv["lloc"] as? [String: Any] { lloc = l }
        else if let l = dv["lloc"] as? String, let ld = l.data(using: .utf8),
                let j = (try? JSONSerialization.jsonObject(with: ld)) as? [String: Any] { lloc = j }

        func g(_ keys: [String]) -> Any? {
            for k in keys {
                if let v = lloc[k], !(v is NSNull) { return v }
                if let v = dv[k], !(v is NSNull) { return v }
            }
            return nil
        }
        func num(_ v: Any?) -> Double? {
            if let n = v as? NSNumber { return n.doubleValue }
            if let s = v as? String { return Double(s) }
            return nil
        }
        func on(_ v: Any?) -> Bool? {
            guard let v = v else { return nil }
            if let b = v as? Bool { return b }
            if let n = v as? NSNumber { return n.intValue == 1 }
            let s = String(describing: v)
            return s == "1" || s.lowercased() == "true"
        }

        /* 续航字段顺序照安卓 hy.a：先 mil_left，再一路退到 nrange；都对不上就从整行 JSON 里正则捞 */
        var rangeVal = num(g(["mil_left", "mil_remain", "remain_mile", "mile_left", "range", "endurance", "xhlc", "xhl", "nrange"]))
        if rangeVal == nil, let raw = try? JSONSerialization.data(withJSONObject: dv),
           let txt = String(data: raw, encoding: .utf8) {
            let pat = "\"(mil_left|mil_remain|remain_mile|mile_left|range|endurance|xhlc|xhl)\"\\s*:\\s*\"?([0-9]+)"
            if let re = try? NSRegularExpression(pattern: pat),
               let m = re.firstMatch(in: txt, range: NSRange(txt.startIndex..., in: txt)),
               m.numberOfRanges > 2, let rg = Range(m.range(at: 2), in: txt) {
                rangeVal = Double(txt[rg])
            }
        }
        if let r = rangeVal, r > 0 { d.set(Int(r), forKey: "range") }
        if let m = num(g(["mileage", "mile"])) { d.set(Int(m), forKey: "mile") }
        var volt = num(g(["volt", "fmvolt"]))
        if let vv = volt, vv > 40 { volt = vv / 10 }
        if let vv = volt, vv > 0 { d.set(String(format: "%.1f", vv), forKey: "volt") }
        var tmp = num(g(["temp"]))
        if let t = tmp, t > 60 { tmp = t / 10 }
        if let t = tmp, t > -40, t < 90 { d.set(String(format: "%.1f", t), forKey: "inTemp") }
        if let lk = on(g(["lockst"])) { d.set(lk, forKey: "locked") }
        if let tp = on(g(["trunk", "trunkst"])) { d.set(tp, forKey: "trunk") }
        let doors = ["dor_lf", "dor_rf", "dor_lb", "dor_rb"].contains { on(g([$0])) == true }
        d.set(doors, forKey: "doors")
        d.set(on(g(["wndst", "windowst"])) == true, forKey: "win")
        if let en = on(g(["eng"])) { d.set(en, forKey: "evOn") }
        if let plate = dv["vel_lpn"] as? String, !plate.isEmpty { d.set(plate, forKey: "plate") }
        d.set(Date().timeIntervalSince1970, forKey: "ts")
        return true
    }
}

// MARK: - 二次确认（照搬安卓：启动/熄火、尾门必须点两下）

/// 安卓里点第一下不发指令，只在卡片上把提示点亮，第二下才真发。
/// 安卓窗口是启动 3 秒 / 尾门 5 秒；iOS 每次点按钮都要冷启一次扩展、比安卓慢，
/// 窗口收紧就会出现"第二下又被当成第一下"，所以统一放宽到 10 秒。
enum KCWArm {
    /// 逻辑待确认窗口：照安卓 —— 启动/熄火 3 秒、尾门 5 秒内点第二下才真执行
    static let window: Double = 3
    static let trunkWindow: Double = 5
    static func window(for cmd: String) -> Double { cmd == "trunk" ? trunkWindow : window }
    /// 视觉高亮窗口：只亮很短一下。iOS 小组件不能定时自刷新，
    /// 所以“红框消失”不靠等系统，而靠这次点击自己等完再强制重画一次（进程还活着，必执行）。
    static let flashWindow: Double = 3

    /// “按下”视觉：手指离开后按钮保持一小段内陷暗态，回弹感就来自这一下
    static let pressWindow: Double = 0.55

    static func armed(_ cmd: String) -> Bool {
        guard let d = KCWNet.ud() else { return false }
        let c = d.string(forKey: "armCmd") ?? ""
        let at = d.double(forKey: "armAt")
        guard c == cmd, at > 0 else { return false }
        return Date().timeIntervalSince1970 - at <= window(for: cmd)
    }

    /// 点击闪光：一按下就让卡片上这个按钮亮一下（3 秒），给用户“点到了”的反馈。
    /// 和 arm（防误触待确认，10 秒）分开存，避免一次点击被误当成要再点第二下。
    static func flash(_ cmd: String) {
        guard let d = KCWNet.ud() else { return }
        let now = Date().timeIntervalSince1970
        d.set(cmd, forKey: "flashCmd")
        d.set(now, forKey: "flashAt")
        d.set(now, forKey: "tapAt")
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    static func flashing(_ cmd: String) -> Bool {
        guard let d = KCWNet.ud() else { return false }
        let c = d.string(forKey: "flashCmd") ?? ""
        let at = d.double(forKey: "flashAt")
        guard c == cmd, at > 0 else { return false }
        return Date().timeIntervalSince1970 - at <= window(for: cmd)
    }

    /// 点亮待确认：只写状态 + 重画卡片，不发任何控车指令
    static func arm(_ cmd: String) {
        guard let d = KCWNet.ud() else { return }
        let now = Date().timeIntervalSince1970
        d.set(cmd, forKey: "armCmd")
        d.set(now, forKey: "armAt")
        d.set(now, forKey: "tapAt")   // 刚点过：这次重画不要卡在网络请求上
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    /// 只清视觉高亮（不动待确认逻辑），配合随后的 reload 让红框立刻收回
    static func clearFlash() {
        guard let d = KCWNet.ud() else { return }
        d.set("", forKey: "flashCmd")
        d.set(0.0, forKey: "flashAt")
        d.set(Date().timeIntervalSince1970, forKey: "tapAt")
    }

    /// 3 秒后把自己这一笔“高亮/待确认”清掉，并主动请求系统重画卡片。
    /// iOS 小组件不会因为改了本地状态就自己刷新，必须调 reloadTimelines，否则红框会一直挂着。
    static func holdAndClear(_ cmd: String) async {
        guard let d = KCWNet.ud() else { return }
        let armBase = d.double(forKey: "armAt")
        let flashBase = d.double(forKey: "flashAt")
        let w = window(for: cmd)
        try? await Task.sleep(nanoseconds: UInt64((w + 0.2) * 1_000_000_000))
        // 只清自己那一笔：如果这中间用户又点了第二下（值变了），就别把新状态抹掉
        if d.double(forKey: "armAt") == armBase, (d.string(forKey: "armCmd") ?? "") == cmd {
            d.set("", forKey: "armCmd")
            d.set(0.0, forKey: "armAt")
        }
        if d.double(forKey: "flashAt") == flashBase, (d.string(forKey: "flashCmd") ?? "") == cmd {
            d.set("", forKey: "flashCmd")
            d.set(0.0, forKey: "flashAt")
        }
        d.set(Date().timeIntervalSince1970, forKey: "tapAt")
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadTimelines(ofKind: "KongcheWidget")
        }
    }

    static func clear() {
        guard let d = KCWNet.ud() else { return }
        d.set("", forKey: "armCmd")
        d.set(0.0, forKey: "armAt")
        d.set(Date().timeIntervalSince1970, forKey: "tapAt")
    }
}

// MARK: - 按钮执行体

/// 注意：这里每个按钮都是一个"无参数"的独立 Intent。
/// 带 @Parameter 的 Intent 放进小组件按钮时，系统解析参数经常悄悄失败，表现就是点了完全没反应。
@available(iOS 17.0, *)
enum KCWRun {
    static func unlock() async {
        write(["locked": false])
        await send("303115", ["operator": "1", "mode": "0"])
    }
    static func lock() async {
        write(["locked": true])
        await send("303110", ["operator": "1", "mode": "1"])
    }
    static func trunk() async {
        let d = KCWNet.ud()
        let open = d?.bool(forKey: "trunk") ?? false
        write(["trunk": !open])
        await send(open ? "303131" : "303130", ["operator": "1"])
    }
    static func engine() async {
        let d = KCWNet.ud()
        let on = d?.bool(forKey: "evOn") ?? false
        write(["evOn": !on])
        await send(on ? "303125" : "303120", ["operator": "1"])
    }

    /// 先把卡片上的状态改掉再重画，点下去立刻能看到变化
    private static func write(_ kv: [String: Any]) {
        guard let d = KCWNet.ud() else { return }
        for (k, v) in kv { d.set(v, forKey: k) }
        d.set(Date().timeIntervalSince1970, forKey: "ts")
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    private static func send(_ code: String, _ body: [String: Any]) async {
        var ok = await KCWNet.cmd(code, body)
        if !ok { ok = await KCWNet.cmd(code, body) }
        /* 照安卓：指令发出后在状态行回一句“XX指令已发出 · 等车机回”，3 秒后自己收 */
        if let d = KCWNet.ud() {
            d.set(ok ? "\(KCWRun.name(of: code))指令已发出 · 等车机回" : "\(KCWRun.name(of: code))下发失败", forKey: "msg")
            d.set(Date().timeIntervalSince1970, forKey: "msgAt")
        }
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    static func name(of code: String) -> String {
        switch code {
        case "303115": return "解锁"
        case "303110": return "上锁"
        case "303120": return "启动"
        case "303125": return "熄火"
        case "303130": return "开尾门"
        case "303131": return "关尾门"
        default: return ""
        }
    }
}

@available(iOS 17.0, *)
struct KCUnlockIntent: AppIntent {
    static var title: LocalizedStringResource = "解锁"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        KCWArm.clear()
        KCWArm.flash("unlock")     /* 按下立刻亮一下，按钮不再是“点了没反应” */
        /* 3 秒计时和发指令同时跑：这样高亮是从“点击那一刻”开始算 3 秒，
           不会因为网络慢拖成十几秒都还红着。 */
        /* 3 秒收红由时间线兜底（卡片自己到点换画面），这里后台清状态即可，
           绝不让这次点击被卡住，连点第二下不用等。 */
        Task.detached { await KCWArm.holdAndClear("unlock") }
        await KCWRun.unlock()
        return .result()
    }
}

@available(iOS 17.0, *)
struct KCLockIntent: AppIntent {
    static var title: LocalizedStringResource = "锁车"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        KCWArm.clear()
        KCWArm.flash("lock")
        Task.detached { await KCWArm.holdAndClear("lock") }
        await KCWRun.lock()
        return .result()
    }
}

@available(iOS 17.0, *)
struct KCTrunkIntent: AppIntent {
    static var title: LocalizedStringResource = "尾门"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        // 第一下只点亮"再点一下开尾门"，第二下才真发（跟安卓一致，防误触）
        if KCWArm.armed("trunk") {
            KCWArm.clear()
            await KCWRun.trunk()
        } else {
            /* 第一下：标红 + “再点一下开尾门（5 秒内）”，立刻返回，让卡片当场重画 */
            KCWArm.arm("trunk")
            KCWArm.flash("trunk")
            WidgetCenter.shared.reloadAllTimelines()
            Task.detached { await KCWArm.holdAndClear("trunk") }
        }
        return .result()
    }
}

@available(iOS 17.0, *)
struct KCEngineIntent: AppIntent {
    static var title: LocalizedStringResource = "启动/熄火"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        let need = (KCWNet.ud()?.bool(forKey: "evOn") ?? false) ? "stop" : "start"
        // 第一下只点亮"再点一下启动车辆"，第二下才真发（跟安卓一致，防误触）
        if KCWArm.armed(need) {
            KCWArm.clear()
            await KCWRun.engine()
        } else {
            /* 第一下：只标红 + 出“再点一下…”，立刻返回让系统重画卡片。
               以前在 perform 里睡 3 秒，系统要等 intent 结束才重画，红字等于没出现。 */
            KCWArm.arm(need)
            KCWArm.flash(need)
            WidgetCenter.shared.reloadAllTimelines()
            Task.detached { await KCWArm.holdAndClear(need) }
        }
        return .result()
    }
}

/// 空白区域：点一下卡片空白处 = 立刻拉一次车况并重画（不打开 App）。
/// iOS 小组件本身没法像安卓那样常驻轮询，给它一个"手动即刷新"的入口，点一下 1 秒出结果。
@available(iOS 17.0, *)
struct KCRefreshIntent: AppIntent {
    static var title: LocalizedStringResource = "刷新车况"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        await KCWNet.refreshStatus(timeout: 8)
        KCWArm.clear()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

/// 空白区域专用：什么都不做，只用来挡住"点卡片就打开 App"的系统默认行为
@available(iOS 17.0, *)
struct KCNoopIntent: AppIntent {
    static var title: LocalizedStringResource = "无操作"
    static var openAppWhenRun: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        return .result()
    }
}
