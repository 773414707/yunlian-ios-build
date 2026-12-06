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

    private static func scaled(_ img: UIImage, maxSide: CGFloat) -> UIImage? {
        let longSide = max(img.size.width, img.size.height, 1)
        let scale = min(1, maxSide / longSide)
        let size = CGSize(width: max(1, img.size.width * scale), height: max(1, img.size.height * scale))
        var out: UIImage? = nil
        autoreleasepool {
            let r = UIGraphicsImageRenderer(size: size)
            out = r.image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        }
        return out
    }

    /// 是否真有透明通道：抠图车模走 PNG，普通照片走 JPEG（体积小一个量级，
    /// 小组件里解码也不会因为图太大被系统掐掉）
    private static func hasAlpha(_ img: UIImage) -> Bool {
        guard let cg = img.cgImage else { return false }
        switch cg.alphaInfo {
        case .first, .last, .premultipliedFirst, .premultipliedLast, .alphaOnly: return true
        default: return false
        }
    }

    /// 把相册选的图缩放后存进共享容器 + 再存一份小图到共享偏好，
    /// 卡片哪条路能读到就用哪条；并把车模切到"我的车模"（carMode = 3）
    @discardableResult
    static func saveCarPhoto(_ img: UIImage) -> Bool {
        guard let url = carPhotoURL() else { return false }
        var full: UIImage? = nil
        var thumb: UIImage? = nil
        autoreleasepool {
            full = scaled(img, maxSide: 900)
            thumb = scaled(img, maxSide: 600)
        }
        guard let f = full, let t = thumb else { return false }
        let alpha = hasAlpha(f)
        let fullData = alpha ? f.pngData() : f.jpegData(compressionQuality: 0.92)
        guard let d1 = fullData else { return false }
        do {
            try d1.write(to: url, options: .atomic)
        } catch {
            return false
        }
        // 第二份：小图直接进共享偏好，绕开"扩展读不到容器文件"的情况
        let tData = alpha ? t.pngData() : t.jpegData(compressionQuality: 0.9)
        if let d2 = tData { shared()?.set(d2, forKey: "carPhotoThumb") }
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

    private static func reload() {
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadTimelines(ofKind: "KongcheWidget")
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
