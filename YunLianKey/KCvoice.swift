import Foundation
import AVFoundation

/// 语音播报：网页里「语音引擎 / 试听一句 / 说一句」全部落到这里，用系统自带的中文语音。
final class KCvoice {
    static let shared = KCvoice()
    private let synth = AVSpeechSynthesizer()
    var pitch: Float = 1
    var rate: Float = 1
    var rt = false
    /// 用户挑的系统声音标识（存在 UserDefaults，重启后仍是这个）
    private var chosenId: String = UserDefaults.standard.string(forKey: "kc_voice_id") ?? ""
    var ck = true
    private(set) var lastAt: TimeInterval = 0

    /// 选一个真正的普通话声音；没有就退到任意中文，最后才用系统默认
    /// 这台手机可用的中文声音清单，给「播报声音」那一页列出来让用户自己挑
    func list() -> [[String: Any]] {
        var out: [[String: Any]] = []
        for v in AVSpeechSynthesisVoice.speechVoices() {
            let lang = v.language.lowercased()
            guard lang == "zh-cn" || lang == "cmn-cn" || lang == "zh_cn" else { continue }
            out.append(["id": v.identifier, "name": v.name, "quality": v.quality == .enhanced ? "增强" : "标准"])
        }
        // 系统没有列出普通话时，把内置的婷婷补进来，至少有一个能选
        if out.isEmpty, let v = AVSpeechSynthesisVoice(identifier: "com.apple.ttsbundle.Ting-Ting-compact") {
            out.append(["id": v.identifier, "name": v.name, "quality": "标准"])
        }
        if !chosenId.isEmpty { UserDefaults.standard.set(chosenId, forKey: "kc_voice_id") }
        return out
    }

    func select(_ id: String) {
        guard !id.isEmpty else { return }
        chosenId = id
        UserDefaults.standard.set(id, forKey: "kc_voice_id")
    }

    private func zhVoice() -> AVSpeechSynthesisVoice? {
        if !chosenId.isEmpty, let v = AVSpeechSynthesisVoice(identifier: chosenId) { return v }
        /* 必须是普通话，不能退到粤语（zh-HK / yue）或台湾腔：
           上一版"任意中文"的兜底会挑到粤语声音，听起来就是粤语。 */
        let all = AVSpeechSynthesisVoice.speechVoices()
        let mandarin = all.filter { $0.language == "zh-CN" || $0.language == "zh_CN" || $0.language.lowercased() == "cmn-cn" }
        if let v = mandarin.first(where: { $0.quality == .enhanced }) { return v }
        if let v = mandarin.first { return v }
        // 手机没列出普通话时，直接点名系统内置的普通话声音（Ting-Ting / 婷婷）
        for id in ["com.apple.ttsbundle.Ting-Ting-compact", "com.apple.ttsbundle.Ting-Ting",
                   "com.apple.voice.compact.zh-CN.Ting-Ting"] {
            if let v = AVSpeechSynthesisVoice(identifier: id) { return v }
        }
        return AVSpeechSynthesisVoice(language: "zh-CN")
    }

    func info() -> [String: Any] {
        // 网页只取最后一段显示，这里直接给中文引擎名，界面上就不会再冒出英文类名
        return ["ready": 1, "eng": "中文.系统普通话",
                "lastAt": Int(lastAt * 1000)]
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
        let u = AVSpeechUtterance(string: t)
        u.voice = zhVoice()
        u.pitchMultiplier = min(2.0, max(0.5, pitch))
        u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * rate))
        synth.speak(u)
        lastAt = Date().timeIntervalSince1970
    }
}
