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
    }

    // MARK: - 自定义车模

    /// 共享容器里的自定义车模文件
    static func carPhotoURL() -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("custom_car.png")
    }

    /// 把相册选的图缩放后存进共享容器，并把卡片车模切到"我的车模"（carMode = 3）
    /// 返回是否真的写进去了：写不进去就不能把卡片切到 3，否则卡片会变成空白车模
    @discardableResult
    static func saveCarPhoto(_ img: UIImage) -> Bool {
        guard let url = carPhotoURL() else { return false }
        // 卡片里车模那块最大也就 200pt 上下，用 1200 宽足够清晰，也不至于把容器撑爆
        var out: UIImage? = nil
        autoreleasepool {
            // 按最长边缩到 1200：竖拍的照片也不会被拉成超长条
            let maxSide: CGFloat = 1200
            let longSide = max(img.size.width, img.size.height, 1)
            let scale = min(1, maxSide / longSide)
            let size = CGSize(width: max(1, img.size.width * scale), height: max(1, img.size.height * scale))
            let r = UIGraphicsImageRenderer(size: size)
            // 保持透明底：只有原图真有透明通道才会保留
            out = r.image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        }
        guard let png = out?.pngData() else { return false }
        do {
            try png.write(to: url, options: .atomic)
        } catch {
            return false
        }
        let ok = FileManager.default.fileExists(atPath: url.path)
        if ok {
            shared()?.set(3, forKey: "carMode")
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

    private static func reload() {
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
