import Foundation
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
        if let v = obj["mile"] as? Int { d.set(v, forKey: "mile") }
        else if let v = obj["mile"] as? Double { d.set(Int(v), forKey: "mile") }
        if let v = obj["volt"] { d.set(String(describing: v), forKey: "volt") }
        if let v = obj["inTemp"] { d.set(String(describing: v), forKey: "inTemp") }
        if let v = obj["model"] as? String { d.set(v, forKey: "model") }
        if let v = obj["locked"] as? Bool { d.set(v, forKey: "locked") }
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

    private static func reload() {
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
