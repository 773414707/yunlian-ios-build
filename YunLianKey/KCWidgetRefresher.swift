import Foundation
import UIKit
import WidgetKit

/// 让桌面卡片尽量跟着车况走：
/// 手机连着车机蓝牙时，App 会被系统当作蓝牙后台程序保活，
/// 这里就趁这段时间每隔几秒自己拉一次车况写进 App Group，并让卡片立刻重画。
/// 不在车边（蓝牙没连）时不做任何事，避免白耗电；那种情况靠系统时间线 + 点卡片刷新。
final class KCWidgetRefresher {
    static let shared = KCWidgetRefresher()
    private var timer: Timer?
    private var busy = false

    /// 车边刷新节奏：6 秒一次（比安卓的 4 秒稳一点，也不至于被系统掐）
    private let interval: TimeInterval = 6

    func start() {
        guard timer == nil else { return }
        let t = Timer(timeInterval: interval, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    private func tick() {
        guard !busy else { return }
        // 只有蓝牙连着车机才拉：这时 App 有后台执行资格，拉得动
        guard KCBluetooth.shared.isConnected else { return }
        busy = true
        fetch { [weak self] in
            self?.busy = false
            /* 这是 App 在后台唯一还在跑的定时器（连着车机蓝牙时），
               提醒检查挂在它后面，否则一退后台就再也查不到异常。 */
            KCNotify.shared.guardTick()
        }
    }

    private func sess() -> (ssk: String, uid: String, tid: String) {
        let std = UserDefaults.standard
        let grp = UserDefaults(suiteName: KCWidgetStore.group)
        var ssk = std.string(forKey: "kcSsk") ?? ""
        if ssk.isEmpty { ssk = grp?.string(forKey: "ssk") ?? "" }
        var tid = std.string(forKey: "kcTid") ?? ""
        if tid.isEmpty { tid = grp?.string(forKey: "tid") ?? "" }
        var uid = std.string(forKey: "kcUid") ?? ""
        if uid.isEmpty { uid = grp?.string(forKey: "uid") ?? "" }
        if uid.isEmpty { uid = "00000000" }
        return (ssk, uid, tid)
    }

    private func fetch(done: @escaping () -> Void) {
        let s = sess()
        guard !s.ssk.isEmpty, !s.tid.isEmpty else { done(); return }

        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyyMMdd"
        let t = DateFormatter(); t.locale = Locale(identifier: "en_US_POSIX"); t.dateFormat = "HHmmss"
        let head: [String: String] = [
            "code": "20101010", "consumer_ssn": s.uid + String(Int.random(in: 10000...99999)),
            "trans_date": f.string(from: Date()), "trans_time": t.string(from: Date()),
            "build_make": "ios", "distribute": "whkc", "build_model": "ios-app",
            "build_release": "1.0.0", "chnl": "ios", "ver": "1.0"
        ]
        let app: [String: String] = ["ssk": s.ssk, "uid": s.uid, "lang": "cn", "tid": s.tid, "ver": "1.0"]
        let b: [String: String] = ["tid": s.tid, "ssk": s.ssk, "uid": s.uid]
        let root: [String: Any] = ["sys_head": head, "app_head": app, "body": b]
        guard let data = try? JSONSerialization.data(withJSONObject: root),
              let url = URL(string: UserDefaults.standard.string(forKey: "kcBase") ?? "https://www.zxy268.com/wxapp/do") else {
            done(); return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.httpBody = data
        URLSession.shared.dataTask(with: req) { [weak self] dat, _, _ in
            if let dat = dat { self?.apply(dat, tid: s.tid) }
            done()
        }.resume()
    }

    /// 照网页 pushWidgetData 的字段写进共享容器，卡片下一次重画就是新数据
    private func apply(_ data: Data, tid: String) {
        guard let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let body = root["body"] as? [String: Any],
              let grp = UserDefaults(suiteName: KCWidgetStore.group) else { return }

        var rows: [[String: Any]] = []
        if let a = body["rows"] as? [[String: Any]] { rows = a }
        else if let a = body["dev"] as? [[String: Any]] { rows = a }
        if rows.isEmpty {
            for (_, v) in body { if let a = v as? [[String: Any]] { rows = a; break } }
        }
        var row: [String: Any] = [:]
        if let first = rows.first {
            row = first
            for r in rows where (r["tid"] as? String ?? "") == tid { row = r; break }
        } else if body["lloc"] != nil || body["tid"] != nil {
            row = body
        }
        if row.isEmpty { return }

        var lloc: [String: Any] = [:]
        if let l = row["lloc"] as? [String: Any] { lloc = l }
        else if let l = row["lloc"] as? String, let ld = l.data(using: .utf8),
                let j = (try? JSONSerialization.jsonObject(with: ld)) as? [String: Any] { lloc = j }

        func g(_ keys: [String]) -> Any? {
            for k in keys {
                if let v = lloc[k], !(v is NSNull) { return v }
                if let v = row[k], !(v is NSNull) { return v }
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

        var rangeVal = num(g(["mil_left", "mil_remain", "remain_mile", "mile_left", "range", "endurance", "xhlc", "xhl", "nrange"]))
        if rangeVal == nil, let raw = try? JSONSerialization.data(withJSONObject: row),
           let txt = String(data: raw, encoding: .utf8) {
            let pat = "\"(mil_left|mil_remain|remain_mile|mile_left|range|endurance|xhlc|xhl)\"\\s*:\\s*\"?([0-9]+)"
            if let re = try? NSRegularExpression(pattern: pat),
               let m = re.firstMatch(in: txt, range: NSRange(txt.startIndex..., in: txt)),
               m.numberOfRanges > 2, let rg = Range(m.range(at: 2), in: txt) {
                rangeVal = Double(txt[rg])
            }
        }
        if let r = rangeVal, r > 0 { grp.set(Int(r), forKey: "range") }
        if let m = num(g(["mileage", "mile"])) { grp.set(Int(m), forKey: "mile") }
        var volt = num(g(["volt", "fmvolt"]))
        if let v = volt, v > 40 { volt = v / 10 }
        if let v = volt, v > 0 { grp.set(String(format: "%.1f", v), forKey: "volt") }
        var tmp = num(g(["temp"]))
        if let c = tmp, c > 60 { tmp = c / 10 }
        if let c = tmp, c > -40, c < 90 { grp.set(String(format: "%.1f", c), forKey: "inTemp") }
        if let lk = on(g(["lockst"])) { grp.set(lk, forKey: "locked") }
        if let tp = on(g(["trunk", "trunkst"])) { grp.set(tp, forKey: "trunk") }
        grp.set(["dor_lf", "dor_rf", "dor_lb", "dor_rb"].contains { on(g([$0])) == true }, forKey: "doors")
        grp.set(on(g(["wndst", "windowst"])) == true, forKey: "win")
        if let en = on(g(["eng"])) { grp.set(en, forKey: "evOn") }
        if let p = row["vel_lpn"] as? String, !p.isEmpty { grp.set(p, forKey: "plate") }
        grp.set(Date().timeIntervalSince1970, forKey: "ts")

        // 续航百分比：满续航基准沿用网页那份（缺省 700）
        let mx = grp.integer(forKey: "rangeMax")
        let base = mx >= 100 ? mx : 700
        if mx != base { grp.set(base, forKey: "rangeMax") }
        if let r = rangeVal, r > 0 {
            grp.set(max(1, min(100, Int((r / Double(base) * 100).rounded()))), forKey: "pct")
        }
        WidgetCenter.shared.reloadAllTimelines()
    }
}
