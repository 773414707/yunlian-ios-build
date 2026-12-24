import Foundation
import UIKit
import WechatOpenSDK

/// 微信开放平台「智谷车联」移动应用（已审核通过）
/// APPID  wx019386dc1a829f9b      Universal Links  https://www.zxy268.com/ul/
/// 关联小程序「智谷车联」原始 ID  gh_15dfca6edf76
///
/// 说明：之前苹果包只有系统分享（UIActivityViewController 发纯文字），
/// 因为二进制里根本没编进微信 SDK。本文件把 SDK 接进来，网页层 window.__wxMiniCard(...)
/// 就能真的发小程序卡片，和安卓一致。
final class KCWeChat: NSObject, WXApiDelegate {

    static let shared = KCWeChat()

    static let appId = "wx019386dc1a829f9b"
    static let universalLink = "https://www.zxy268.com/ul/"
    /// 小程序原始 ID（不是 AppID），发卡片必须用它
    static let miniUserName = "gh_15dfca6edf76"
    /// 老版本微信打不开小程序时用的兜底网页
    static let fallbackWebUrl = "https://www.zxy268.com/"

    private(set) var registered = false

    /// 冷启动就注册一次。返回 true 表示微信 SDK 接受了 appid + universalLink
    @discardableResult
    func register() -> Bool {
        let ok = WXApi.registerApp(Self.appId, universalLink: Self.universalLink)
        registered = ok
        return ok
    }

    func installed() -> Bool {
        if !registered { register() }
        return WXApi.isWXAppInstalled()
    }

    // MARK: - 发小程序卡片

    /// - Parameters:
    ///   - path: 小程序页面路径，例如 pages/share/share?tid=88880157&from=ios
    ///   - webpageUrl: 低版本微信兜底链接（不能超过 1024 字节）
    func shareMiniProgram(title: String,
                          desc: String,
                          path: String,
                          webpageUrl: String,
                          completion: @escaping (Bool, String) -> Void) {
        if !registered { register() }
        guard WXApi.isWXAppInstalled() else {
            completion(false, "手机没装微信")
            return
        }
        let obj = WXMiniProgramObject()
        var web = webpageUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if web.isEmpty || !(web.hasPrefix("http://") || web.hasPrefix("https://")) {
            web = Self.fallbackWebUrl
        }
        obj.webpageUrl = web
        obj.userName = Self.miniUserName
        // 微信要求 path 不带前导斜杠（网页那边给的是 /pages/login/login?...）
        var p = path.trimmingCharacters(in: .whitespacesAndNewlines)
        while p.hasPrefix("/") { p.removeFirst() }
        obj.path = p.isEmpty ? "pages/home/home" : p
        // 小程序必须是正式版，对方点开才能用
        obj.miniProgramType = .release
        // 卡片封面（≤128KB）；取不到就不传，微信会用小程序自己的头像
        obj.hdImageData = cardImageData()

        let msg = WXMediaMessage()
        msg.title = title.isEmpty ? "智谷车联 · 用车授权" : String(title.prefix(120))
        msg.description = desc.isEmpty ? "点开小程序，用车主登记的手机号领取" : String(desc.prefix(300))
        msg.mediaObject = obj
        msg.thumbData = thumbData()

        let req = SendMessageToWXReq()
        req.bText = false
        req.message = msg
        req.scene = 0   // WXSceneSession：发给微信好友（聊天界面）

        WXApi.send(req) { ok in
            DispatchQueue.main.async {
                completion(ok, ok ? "" : "微信没接住，请确认手机已安装微信并登录")
            }
        }
    }

    // MARK: - 分享链接（发到微信是链接卡片，不是纯文字）

    /// 给「行程分享」「诊断导出」这类只发一段文字的地方用：
    /// 带上 URL 走 WXWebpageObject，微信显示成可点的卡片；没有 URL 就发纯文本。
    func shareLink(title: String, desc: String, url: String,
                   completion: @escaping (Bool, String) -> Void) {
        if !registered { register() }
        guard WXApi.isWXAppInstalled() else { completion(false, "手机没装微信"); return }

        let req = SendMessageToWXReq()
        if url.hasPrefix("http://") || url.hasPrefix("https://") {
            let web = WXWebpageObject()
            web.webpageUrl = url
            let msg = WXMediaMessage()
            msg.title = title
            msg.description = desc
            msg.mediaObject = web
            msg.thumbData = thumbData()
            req.bText = false
            req.message = msg
        } else {
            req.bText = true
            req.text = title.isEmpty ? desc : title + "\n" + desc
        }
        req.scene = 0
        WXApi.send(req) { ok in
            DispatchQueue.main.async { completion(ok, ok ? "" : "微信没接住") }
        }
    }

    // MARK: - 回调（微信处理完回到 App）

    func onReq(_ req: BaseReq) { }

    func onResp(_ resp: BaseResp) {
        // 发送结果网页那边已经由 sendReq 的 completion 拿到，这里只做兜底记录
        guard resp.errCode != 0 else { return }
        NotificationCenter.default.post(name: .kcWxResp,
                                        object: nil,
                                        userInfo: ["code": Int(resp.errCode),
                                                   "msg": resp.errStr ?? ""])
    }

    /// 微信通过 URL Scheme 回 App：wx019386dc1a829f9b://...
    @discardableResult
    func handleOpen(_ url: URL) -> Bool {
        if url.scheme?.lowercased() == Self.appId.lowercased() {
            return WXApi.handleOpen(url, delegate: self)
        }
        return false
    }

    /// 微信通过 Universal Link 回 App
    @discardableResult
    func handleUniversalLink(_ activity: NSUserActivity) -> Bool {
        if activity.activityType == NSUserActivityTypeBrowsingWeb {
            return WXApi.handleOpenUniversalLink(activity, delegate: self)
        }
        return false
    }

    // MARK: - 图片

    private func cardImageData() -> Data? {
        guard let img = UIImage(named: "wxcard") else { return nil }
        let d = img.jpegData(compressionQuality: 0.92)
        guard let data = d, data.count < 128 * 1024 else { return nil }
        return data
    }

    private func thumbData() -> Data? {
        guard let img = UIImage(named: "wxcard") else { return nil }
        for q in [CGFloat(0.8), 0.6, 0.4] {
            if let d = img.jpegData(compressionQuality: q), d.count < 60 * 1024 { return d }
        }
        return nil
    }
}

extension Notification.Name {
    static let kcWxResp = Notification.Name("kcWxResp")
}
