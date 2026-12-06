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
        return true
    }

    /// 桌面小组件点按钮：kongche://cmd?c=lock 等，交给网页执行对应指令
    /// 注意：点小组件空白区域时系统也会拉起 App（iOS 固定行为，App 侧关不掉），
    /// 那种情况下 host 不是 cmd，这里什么都不做，绝不会误发控车指令。
    func application(_ app: UIApplication, open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        guard url.scheme == "kongche" else { return false }
        var cmd = ""
        if url.host == "cmd" {
            if let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
               let c = comps.queryItems?.first(where: { $0.name == "c" })?.value { cmd = c }
        }
        if !cmd.isEmpty {
            UserDefaults.standard.set(cmd, forKey: "kcPendingCmd")   // 冷启动时网页还没加载好，先存下
            NotificationCenter.default.post(name: .kcWidgetCmd, object: cmd)
        }
        return true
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
