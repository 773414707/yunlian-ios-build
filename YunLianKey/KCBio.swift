import Foundation
import LocalAuthentication
import UIKit

/// 指纹 / 人脸（Face ID、Touch ID）验证。
/// 网页里的「指纹 / 人脸打开」和登录页的指纹进入都走这里；
/// 只认设备密码（.deviceOwnerAuthentication），所以手机没录人脸/指纹但有锁屏密码时也能用。
final class KCBio {
    static let shared = KCBio()

    /// 这台机器到底能不能用：
    /// ok        —— 有生物识别（人脸/指纹）
    /// passOnly  —— 没生物识别，但有锁屏密码，可以退化成密码验证
    /// type      —— face / touch / none
    func info() -> [String: Any] {
        let ctx = LAContext()
        ctx.localizedFallbackTitle = "用锁屏密码"
        var err: NSError?
        let hasBio = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        var type = "none"
        switch ctx.biometryType {
        case .faceID: type = "face"
        case .touchID: type = "touch"
        default: type = "none"
        }
        let ctx2 = LAContext()
        var err2: NSError?
        let hasPass = ctx2.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err2)
        return ["ok": hasBio, "type": type, "pass": hasPass,
                "why": err?.localizedDescription ?? ""]
    }

    /// 弹系统验证框。passOnly 也用同一个策略，系统会自己给「用锁屏密码」的入口。
    func verify(_ reason: String, done: @escaping (Bool, String) -> Void) {
        let ctx = LAContext()
        ctx.localizedFallbackTitle = "用锁屏密码"
        ctx.localizedCancelTitle = "取消"
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
            done(false, err?.localizedDescription ?? "这台手机没设锁屏密码，先在系统设置里设一个")
            return
        }
        let why = reason.isEmpty ? "验证身份" : reason
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: why) { ok, e in
            DispatchQueue.main.async {
                if ok {
                    done(true, "")
                } else {
                    let ns = e as NSError?
                    let msg = (ns?.code == LAError.userCancel.rawValue) ? "已取消" : (e?.localizedDescription ?? "没验证通过")
                    done(false, msg)
                }
            }
        }
    }
}
