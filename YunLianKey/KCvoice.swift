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

    func info() -> [String: Any] {
        return ["ready": 1, "eng": "AVSpeechSynthesizer", "lastAt": Int(lastAt * 1000)]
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
        let v = AVSpeechSynthesisVoice(language: "zh-CN")
        u.voice = v
        u.pitchMultiplier = min(2.0, max(0.5, pitch))
        u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * rate))
        synth.speak(u)
        lastAt = Date().timeIntervalSince1970
    }
}
