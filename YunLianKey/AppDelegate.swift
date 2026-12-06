import UIKit
import UserNotifications

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        // 通知授权在网页里点「去打开」时才申请；这里只把委托挂上，保证前台也能弹横幅
        UNUserNotificationCenter.current().delegate = KCNotify.shared
        // 关键：从小组件按钮冷启动时，深链是从 launchOptions 里递进来的，不会走 application(_:open:)，
        // 以前就漏在这里，表现为「第一下点没反应、再点一下才行」。
        if let url = launchOptions?[.url] as? URL {
            _ = handleDeepLink(url, post: false)   // 页面还没建好，只存待办，等 webView 加载完再跑
        }
        return true
    }

    private func handleDeepLink(_ url: URL, post: Bool) -> Bool {
        guard url.scheme == "kongche" else { return false }
        var cmd = ""
        if url.host == "cmd" {
            if let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
               let c = comps.queryItems?.first(where: { $0.name == "c" })?.value { cmd = c }
        }
        if !cmd.isEmpty {
            UserDefaults.standard.set(cmd, forKey: "kcPendingCmd")   // 冷启动时网页还没加载好，先存下
            if post { NotificationCenter.default.post(name: .kcWidgetCmd, object: cmd) }
        }
        return true
    }

    /// 桌面小组件点按钮：kongche://cmd?c=lock 等，交给网页执行对应指令
    /// 注意：点小组件空白区域时系统也会拉起 App（iOS 固定行为，App 侧关不掉），
    /// 那种情况下 host 不是 cmd，这里什么都不做，绝不会误发控车指令。
    func application(_ app: UIApplication, open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        handleDeepLink(url, post: true)
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        KCNotify.shared.didEnterBackground()
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        KCNotify.shared.willEnterForeground()
    }
}

extension Notification.Name {
    static let kcWidgetCmd = Notification.Name("kcWidgetCmd")
}
