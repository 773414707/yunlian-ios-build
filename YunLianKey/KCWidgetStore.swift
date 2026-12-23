import Foundation
import UIKit
import WidgetKit

/// 把网页推来的车况写进 App Group，供桌面小组件读取；主 App 与小组件通过这个共享容器交换数据。
enum KCWidgetStore {
    static let group = "group.com.kongche.app"

    private static func shared() -> UserDefaults? { UserDefaults(suiteName: group) }

    /// 网页 KCNotify.push(JSON) -> 车况快照
    static func saveSnapshot(_ json: String) {
        guard let d = shared(),
              let obj = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
        if let v = obj["plate"] as? String, !v.isEmpty { d.set(v, forKey: "plate") }
        if let v = obj["range"] as? Int { d.set(v, forKey: "range") }
        else if let v = obj["range"] as? Double { d.set(Int(v), forKey: "range") }
        if let v = obj["rangeMax"] as? Int { d.set(v, forKey: "rangeMax") }
        else if let v = obj["rangeMax"] as? Double { d.set(Int(v), forKey: "rangeMax") }
        if let v = obj["mile"] as? Int { d.set(v, forKey: "mile") }
        else if let v = obj["mile"] as? Double { d.set(Int(v), forKey: "mile") }
        if let v = obj["volt"] { d.set(String(describing: v), forKey: "volt") }
        if let v = obj["inTemp"] { d.set(String(describing: v), forKey: "inTemp") }
        if let v = obj["model"] as? String { d.set(v, forKey: "model") }
        // 安卓卡片那几项：锁车 / 车门 / 车窗 / 尾箱 / 发动机（网页传 0/1 或 true/false 都认）
        if let v = obj["locked"] as? Bool { d.set(v, forKey: "locked") }
        else if let v = obj["locked"] as? Int { d.set(v == 1, forKey: "locked") }
        for (k, key) in [("doors", "doors"), ("win", "win"), ("trunk", "trunk"), ("evOn", "evOn")] {
            if let v = obj[k] as? Bool { d.set(v, forKey: key) }
            else if let v = obj[k] as? Int { d.set(v == 1, forKey: key) }
        }
        d.set(Date().timeIntervalSince1970, forKey: "ts")
        reload()
    }

    /// 网页 KCNotify.widgetCfg(JSON) -> 卡片显示项 / 皮肤
    static func saveCfg(_ json: String) {
        guard let d = shared(),
              let obj = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
        if let v = obj["show"] as? String { d.set(v, forKey: "show") }
        if let v = obj["carMode"] as? Int { d.set(v, forKey: "carMode") }
        else if let v = obj["carMode"] as? String, let n = Int(v) { d.set(n, forKey: "carMode") }
        if let v = obj["skin"] as? Int { d.set(v, forKey: "skin") }
        else if let v = obj["skin"] as? String, let n = Int(v) { d.set(n, forKey: "skin") }
        reload()
    }

    /// 网页登录票据 -> App Group，让小组件能自己调后台下控车指令（不用开 App）
    static func saveSession(_ json: String) {
        guard let d = shared(),
              let obj = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
        if let v = obj["ssk"] as? String, !v.isEmpty { d.set(v, forKey: "ssk") }
        if let v = obj["uid"] as? String, !v.isEmpty { d.set(v, forKey: "uid") }
        if let v = obj["tid"] as? String, !v.isEmpty { d.set(v, forKey: "tid") }
        // 安卓通道票据：后台对 APP 通道校验更严，有了它控车指令才不会回 SE0002
        if let v = obj["sskA"] as? String, !v.isEmpty { d.set(v, forKey: "sskA") }
    }

    // MARK: - 自定义车模

    /// 共享容器里的自定义车模文件
    static func carPhotoURL() -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("custom_car.png")
    }

    /// 把任意比例的照片摆到固定 1200×500 的透明画布上（安卓卡片就是按这个尺寸做的）。
    /// 不这么做的话，竖拍/方图进卡片会被压成一条细缝，看着就像"没换成功"。
    private static func fitCanvas(_ img: UIImage, canvas: CGSize) -> UIImage? {
        var out: UIImage? = nil
        autoreleasepool {
            let fmt = UIGraphicsImageRendererFormat.default()
            fmt.opaque = false
            fmt.scale = 1
            let r = UIGraphicsImageRenderer(size: canvas, format: fmt)
            out = r.image { _ in
                let iw = max(img.size.width, 1)
                let ih = max(img.size.height, 1)
                let sc = min(canvas.width / iw, canvas.height / ih)
                let w = iw * sc
                let h = ih * sc
                img.draw(in: CGRect(x: (canvas.width - w) / 2, y: (canvas.height - h) / 2, width: w, height: h))
            }
        }
        return out
    }

    /// 把选中的图规范化后存两处：容器文件 + 共享偏好小图；
    /// 卡片哪条路能读到就用哪条；并把车模切到"我的车模"（carMode = 3）
    @discardableResult
    static func saveCarPhoto(_ img: UIImage) -> Bool {
        guard let url = carPhotoURL() else { return false }
        var full: UIImage? = nil
        var thumb: UIImage? = nil
        autoreleasepool {
            full = fitCanvas(img, canvas: CGSize(width: 1200, height: 500))
            thumb = fitCanvas(img, canvas: CGSize(width: 600, height: 250))
        }
        guard let f = full, let t = thumb,
              let d1 = f.pngData(), let d2 = t.pngData() else { return false }
        do {
            try d1.write(to: url, options: .atomic)
        } catch {
            return false
        }
        shared()?.set(d2, forKey: "carPhotoThumb")
        let ok = FileManager.default.fileExists(atPath: url.path)
        if ok {
            shared()?.set(3, forKey: "carMode")
            shared()?.set(Date().timeIntervalSince1970, forKey: "carPhotoAt")
            reload()
        }
        return ok
    }

    static func clearCarPhoto() {
        if let url = carPhotoURL() { try? FileManager.default.removeItem(at: url) }
        reload()
    }

    static func hasCarPhoto() -> Bool {
        guard let url = carPhotoURL() else { return false }
        return FileManager.default.fileExists(atPath: url.path)
    }

    private static var lastReloadAt: TimeInterval = 0

    /// 统一个刷新入口，2 秒内重复请求只发一次：iOS 的卡片刷新有配额，喊多了会被限流，
    /// 表现就是"换了几张图，后面几张卡片不动"。
    private static func reload() {
        if #available(iOS 14.0, *) {
            let now = Date().timeIntervalSince1970
            if now - lastReloadAt < 2 { return }
            lastReloadAt = now
            WidgetCenter.shared.reloadTimelines(ofKind: "KongcheWidget")
        }
    }
}
