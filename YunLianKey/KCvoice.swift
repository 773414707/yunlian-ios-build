import Foundation
import AVFoundation

/// 语音播报：网页里「语音引擎 / 试听一句 / 说一句」全部落到这里，用系统自带的中文语音。
final class KCvoice {
    static let shared = KCvoice()
    private let synth = AVSpeechSynthesizer()
    var pitch: Float = 1
    var rate: Float = 1
    var rt = false
    var ck = true
    private(set) var lastAt: TimeInterval = 0

    /// 选一个真正的普通话声音；没有就退到任意中文，最后才用系统默认
    private func zhVoice() -> AVSpeechSynthesisVoice? {
        let all = AVSpeechSynthesisVoice.speechVoices()
        if let v = all.first(where: { $0.language == "zh-CN" }) { return v }
        if let v = all.first(where: { $0.language.hasPrefix("zh") }) { return v }
        return AVSpeechSynthesisVoice(language: "zh-CN")
    }

    func info() -> [String: Any] {
        let name = zhVoice()?.name ?? "系统语音"
        // 网页只取最后一段显示，这里直接给中文引擎名，界面上就不会再冒出英文类名
        return ["ready": 1, "eng": "中文." + (name.contains("Chinese") || name.contains("Ting") ? "系统中文语音" : "系统中文语音"),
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
