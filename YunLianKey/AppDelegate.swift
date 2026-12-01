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

    func applicationDidEnterBackground(_ application: UIApplication) {
        KCNotify.shared.didEnterBackground()
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        KCNotify.shared.willEnterForeground()
    }
}
