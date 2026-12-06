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

    private static func head(_ code: String, uid: String) -> [String: Any] {
        let d = Date()
        let cal = Calendar.current
        let c = cal.dateComponents([.year, .month, .day, .hour, .minute, .second], from: d)
        let ms = cal.component(.nanosecond, from: d) / 1_000_000
        let seq = Int.random(in: 0..<100000)
        let rnd = Int.random(in: 0..<1000)
        return [
            "code": code,
            "consumer_ssn": uid + pad(ms, 3) + pad(seq, 5) + pad(rnd, 3),
            "trans_date": "\(c.year ?? 2026)" + pad(c.month ?? 1, 2) + pad(c.day ?? 1, 2),
            "trans_time": pad(c.hour ?? 0, 2) + pad(c.minute ?? 0, 2) + pad(c.second ?? 0, 2),
            "build_make": "android",
            "distribute": "whkc",
            "build_model": "wechat-miniprogram",
            "build_release": "1.0.0",
            "chnl": "android",
            "ver": "1.0"
        ]
    }

    /// 发一条指令；成功返回 true
    static func send(code: String, body: [String: Any], timeout: TimeInterval = 18) -> Bool {
        guard let d = ud() else { return false }
        let ssk = d.string(forKey: "ssk") ?? ""
        let uid = d.string(forKey: "uid") ?? "00000000"
        let tid = d.string(forKey: "tid") ?? ""
        if ssk.isEmpty || tid.isEmpty { return false }

        var b = body
        b["tid"] = tid
        let payload: [String: Any] = [
            "sys_head": head(code, uid: uid),
            "app_head": ["ssk": ssk, "uid": uid, "lang": "cn", "tid": tid, "ver": "1.0"],
            "body": b
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let url = URL(string: baseUrl) else { return false }

        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = data

        let sem = DispatchSemaphore(value: 0)
        var ok = false
        URLSession.shared.dataTask(with: req) { dat, _, _ in
            defer { sem.signal() }
            guard let dat = dat,
                  let o = try? JSONSerialization.jsonObject(with: dat) as? [String: Any] else { return }
            let sh = o["sys_head"] as? [String: Any] ?? [:]
            let status = (sh["status"] as? String) ?? ""
            let retCode = (sh["ret_code"] as? String) ?? ""
            ok = (status == "S" || retCode == "000000")
        }.resume()
        _ = sem.wait(timeout: .now() + timeout + 3)
        return ok
    }

    /// 拉一次车况（设备列表 20101010），把关键状态写回共享容器
    static func refreshStatus(timeout: TimeInterval = 10) {
        guard let d = ud() else { return }
        let ssk = d.string(forKey: "ssk") ?? ""
        if ssk.isEmpty { return }
        let uid = d.string(forKey: "uid") ?? "00000000"
        let tid = d.string(forKey: "tid") ?? ""
        let payload: [String: Any] = [
            "sys_head": head("20101010", uid: uid),
            "app_head": ["ssk": ssk, "uid": uid, "lang": "cn", "tid": tid, "ver": "1.0"],
            "body": [:]
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let url = URL(string: baseUrl) else { return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = data

        let sem = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: req) { dat, _, _ in
            defer { sem.signal() }
            guard let dat = dat,
                  let o = try? JSONSerialization.jsonObject(with: dat) as? [String: Any] else { return }
            var dev: [String: Any]? = nil
            if let body = o["body"] as? [String: Any] {
                for (_, v) in body {
                    if let arr = v as? [[String: Any]], let f = arr.first { dev = f; break }
                }
                if dev == nil, body["lloc"] != nil || body["tid"] != nil { dev = body }
            }
            guard let dv = dev else { return }
            let lloc = dv["lloc"] as? [String: Any] ?? [:]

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

            if let r = num(g(["mil_left", "range", "remain"])) { d.set(Int(r), forKey: "range") }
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
        }.resume()
        _ = sem.wait(timeout: .now() + timeout + 2)
    }
}

/// 卡片按钮：在扩展里直接执行，点一下就算，不用开 App
@available(iOS 17.0, *)
struct KCCarCmd: AppIntent {
    static var title: LocalizedStringResource = "控车"
    static var openAppWhenRun: Bool = false

    @Parameter(title: "cmd")
    var cmd: String

    init() {}
    init(cmd: String) { self.cmd = cmd }

    func perform() async throws -> some IntentResult {
        let d = KCWNet.ud()
        // 数据太旧就先跟后台对一次，避免尾箱/启动这两态按旧状态发反方向指令（这就是"要点两下"的根源）
        let ts = d?.double(forKey: "ts") ?? 0
        if Date().timeIntervalSince1970 - ts > 300 { KCWNet.refreshStatus(timeout: 8) }

        var code = "303115"
        var body: [String: Any] = ["operator": "1"]
        var later: [String: Any] = [:]

        switch cmd {
        case "unlock":
            code = "303115"; body["mode"] = "0"; later["locked"] = false
        case "lock":
            code = "303110"; body["mode"] = "1"; later["locked"] = true
        case "trunk":
            // 尾箱是开关两态：按当前状态决定发开还是发关，点一下就有反应
            let open = d?.bool(forKey: "trunk") ?? false
            code = open ? "303131" : "303130"
            later["trunk"] = !open
        case "engine":
            let on = d?.bool(forKey: "evOn") ?? false
            code = on ? "303125" : "303120"
            later["evOn"] = !on
        case "horn":
            code = "303101"
        default:
            code = "303101"
        }

        // 先把卡片上的状态改掉再发，点下去立刻有反馈（跟安卓一样不等回包）
        for (k, v) in later { d?.set(v, forKey: k) }
        d?.set(Date().timeIntervalSince1970, forKey: "ts")
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }

        _ = KCWNet.send(code: code, body: body)

        // 回包后再对一次真实车况（几十秒车机才回），状态自己纠正
        if #available(iOSApplicationExtension 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        return .result()
    }
}
