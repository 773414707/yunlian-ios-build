import Foundation
import AVFoundation

/// 语音播报：网页里「语音引擎 / 试听一句 / 说一句」全部落到这里，用系统自带的中文语音。
final class KCvoice {
    static let shared = KCvoice()
    private let synth = AVSpeechSynthesizer()
    var pitch: Float = 1
    /// 和安卓一致：安卓默认 0.95 语速、1.0 音调
    var rate: Float = 0.95
    var rt = false
    /// 用户挑的系统声音标识（存在 UserDefaults，重启后仍是这个）
    private var chosenId: String = UserDefaults.standard.string(forKey: "kc_voice_id") ?? ""
    var ck = true
    private(set) var lastAt: TimeInterval = 0
    private(set) var lastSrc = ""
    private(set) var lastVid = ""
    private(set) var lastVlang = ""
    private(set) var lastTxt = ""

    /// 选一个真正的普通话声音；没有就退到任意中文，最后才用系统默认
    /// 这台手机可用的中文声音清单，给「播报声音」那一页列出来让用户自己挑
    /// Apple 报出来的声音名是拼音（Ting-Ting / Yu-shu 之类），这里统一换成中文名，界面上不再出现英文
    private func cnName(_ v: AVSpeechSynthesisVoice) -> String {
        let raw = v.name.lowercased()
        if raw.contains("ting") { return "婷婷（女声）" }
        if raw.contains("yu-shu") || raw.contains("yushu") || raw.contains("yu shu") { return "语舒（女声）" }
        if raw.contains("li-mu") || raw.contains("limu") || raw.contains("li mu") { return "李慕（男声）" }
        if raw.contains("mei-jia") || raw.contains("meijia") { return "美佳（女声）" }
        if raw.contains("sin-ji") || raw.contains("sinji") { return "善怡（女声）" }
        if v.name.range(of: "[\\u4e00-\\u9fa5]", options: .regularExpression) != nil { return v.name }
        return "普通话声音"
    }

    func list() -> [[String: Any]] {
        var out: [[String: Any]] = []
        var seen = Set<String>()
        for v in AVSpeechSynthesisVoice.speechVoices() {
            let lang = v.language.lowercased()
            // 只要普通话，粤语 zh-HK/yue、台湾 zh-TW 一律不进清单
            guard lang == "zh-cn" || lang == "cmn-cn" || lang == "zh_cn" else { continue }
            if seen.contains(v.identifier) { continue }
            seen.insert(v.identifier)
            out.append(["id": v.identifier, "name": cnName(v),
                        "quality": v.quality == .enhanced ? "增强音质" : "标准音质",
                        "lang": "普通话"])
        }
        // 系统没列出普通话时，把内置的婷婷补进来，至少有一个能选
        if out.isEmpty, let v = AVSpeechSynthesisVoice(identifier: "com.apple.ttsbundle.Ting-Ting-compact") {
            out.append(["id": v.identifier, "name": "婷婷（女声）", "quality": "标准音质", "lang": "普通话"])
        }
        return out
    }

    func select(_ id: String) {
        guard !id.isEmpty else { return }
        chosenId = id
        UserDefaults.standard.set(id, forKey: "kc_voice_id")
    }

    private func zhVoice() -> AVSpeechSynthesisVoice? {
        if !chosenId.isEmpty, let v = AVSpeechSynthesisVoice(identifier: chosenId) {
            let l = v.language.lowercased()
            if l == "zh-cn" || l == "cmn-cn" || l == "zh_cn" { return v }
        }
        /* 必须是普通话，不能退到粤语（zh-HK / yue）或台湾腔：
           上一版"任意中文"的兜底会挑到粤语声音，听起来就是粤语。 */
        // 直接点名系统内置的普通话声音（婷婷 Ting-Ting）。这些标识一定是对应 zh-CN 的，
        // 比从 speechVoices() 里"扫一遍"更可靠：扫出来的声音可能是系统按地区做的替换，听着就是粤语。
        for id in ["com.apple.ttsbundle.Ting-Ting-compact", "com.apple.ttsbundle.Ting-Ting",
                   "com.apple.voice.compact.zh-CN.Ting-Ting",
                   "com.apple.ttsbundle.Yu-shu-compact", "com.apple.ttsbundle.Yu-shu"] {
            if let v = AVSpeechSynthesisVoice(identifier: id), v.language.lowercased().hasPrefix("zh-cn") {
                return v
            }
        }
        let all = AVSpeechSynthesisVoice.speechVoices()
        let mandarin = all.filter { $0.language.lowercased() == "zh-cn" }
        if let v = mandarin.first(where: { $0.quality == .enhanced }) { return v }
        if let v = mandarin.first { return v }
        // 一个真正的普通话声音都没有：宁可不念，也不交给系统默认音（默认音会被念成粤语）
        return nil
    }

    func info() -> [String: Any] {
        // 网页只取最后一段显示，这里直接给中文引擎名，界面上就不会再冒出英文类名
        let v = zhVoice()
        let vn = v.map { cnName($0) } ?? "未找到普通话"
        var d: [String: Any] = ["ready": v == nil ? 0 : 1,
                                "eng": "中文.系统普通话（" + vn + "）",
                                "vid": v?.identifier ?? "",
                                "lang": v?.language ?? "",
                                "src": lastSrc, "txt": lastTxt,
                                "said": lastVid, "saidLang": lastVlang,
                                "lastAt": Int(lastAt * 1000)]
        if v == nil { d["err"] = "这台手机没装普通话声音" }
        return d
    }

    /// 试听不受「45 秒同一句不重复」限制
    func sayForced(_ text: String) {
        lastTxt = ""
        lastAt = 0
        say(text)
    }

    func say(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        do {
            // 和安卓一致：能盖过音乐、锁屏也能念
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
            try AVAudioSession.sharedInstance().setActive(true)
        } catch { }
        if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
        /* 和安卓一致：45 秒内同一句话不重复念 */
        let nw = Date().timeIntervalSince1970
        if t == lastTxt, nw - lastAt < 45, lastAt > 0 { return }
        let v = zhVoice()
        let u = AVSpeechUtterance(string: t)
        // 一定把普通话声音钉死在 utterance 上；拿不到就明确报错，绝不交给系统默认音（默认音会被念成粤语）
        guard let vv = v else { lastSrc = "none"; lastTxt = t; return }
        u.voice = vv
        lastSrc = "system"
        lastVid = vv.identifier
        lastVlang = vv.language
        lastTxt = t
        u.pitchMultiplier = min(2.0, max(0.5, pitch))
        u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * rate))
        synth.speak(u)
        lastAt = Date().timeIntervalSince1970
    }
}
