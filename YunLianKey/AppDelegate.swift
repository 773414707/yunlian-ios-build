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
        // 长按图标进 App：快捷项也是从 launchOptions 递进来的
        if let item = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem {
            _ = applyShortcut(item)
        }
        refreshQuickActions()
        // 上次开着无钥匙进入：冷启动就把感应恢复起来（蓝牙没连时它只是空转，连上就生效）
        let ud = UserDefaults.standard
        if ud.string(forKey: "kc_pke") == "1" {
            let un = ud.integer(forKey: "kc_pke_un")
            let lk = ud.integer(forKey: "kc_pke_lk")
            KCBluetooth.shared.startPkeWatch(unlock: un == 0 ? 70 : un, lockLevel: lk == 0 ? 8 : lk)
        }
        // PKE 开着：冷启动等网页加载完，自己连回上次那台车机（安卓就是这个行为）
        if ud.string(forKey: "kc_pke") == "1" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) {
                if !KCBluetooth.shared.isConnected { KCBluetooth.shared.autoLinkLast(nil) }
            }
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

    /// 长按桌面图标弹出的快捷项（开锁/上锁、启动、寻车、尾门）
    func application(_ application: UIApplication,
                     performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        completionHandler(applyShortcut(shortcutItem))
    }

    /// 快捷项 -> 网页路由。冷启动时网页还没好，先存待办，WebViewController 加载完再补跑。
    @discardableResult
    private func applyShortcut(_ item: UIApplicationShortcutItem) -> Bool {
        let map = ["kc.quick.unlock": "cmd:unlock",
                   "kc.quick.lock": "cmd:lock",
                   "kc.quick.engine": "cmd:engineOn",
                   "kc.quick.find": "cmd:find",
                   "kc.quick.trunk": "cmd:trunk"]
        guard let route = map[item.type] else { return false }
        if route.hasPrefix("cmd:") {
            // 还没登录过（没票据）：没法静默发，交回网页弹提示，别让用户点了没反应
            let grp = UserDefaults(suiteName: KCWidgetStore.group)
            var ssk = UserDefaults.standard.string(forKey: "kcSsk") ?? ""
            if ssk.isEmpty { ssk = grp?.string(forKey: "ssk") ?? "" }
            var tid = UserDefaults.standard.string(forKey: "kcTid") ?? ""
            if tid.isEmpty { tid = grp?.string(forKey: "tid") ?? "" }
            if ssk.isEmpty || tid.isEmpty {
                UserDefaults.standard.set(route, forKey: "kcPendingRoute")
                NotificationCenter.default.post(name: .kcQuickRoute, object: route)
                return true
            }
            // 控车快捷项：由原生直接发请求，不加载网页、不显示任何页面，
            // 请求一发出 0.3 秒就退回桌面（系统那一下拉起动画去不掉，这是 iOS 的硬限制）
            let k = String(route.dropFirst(4))
            coverWindow()
            UserDefaults.standard.set(true, forKey: "kcQuickOnly")
            bgQuick = UIApplication.shared.beginBackgroundTask(withName: "quickCmd") { [weak self] in
                self?.endQuick()
            }
            KCNotify.shared.sendQuickCmd(k) { [weak self] in self?.endQuick() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                self?.leaveApp()
            }
            return true
        }
        UserDefaults.standard.set(route, forKey: "kcPendingRoute")
        NotificationCenter.default.post(name: .kcQuickRoute, object: route)
        return true
    }

    private var bgQuick: UIBackgroundTaskIdentifier = .invalid

    /// 纯黑一层盖住窗口：热启动时也不让旧界面露出来
    private func coverWindow() {
        guard let w = window else { return }
        if w.viewWithTag(99) != nil { return }
        let v = UIView(frame: w.bounds)
        v.backgroundColor = .black
        v.tag = 99
        v.isUserInteractionEnabled = false
        v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        w.addSubview(v)
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // 回到前台：PKE 开着就把上次的车机连回来（断过的话）
        if UserDefaults.standard.string(forKey: "kc_pke") == "1" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                if !KCBluetooth.shared.isConnected { KCBluetooth.shared.autoLinkLast(nil) }
            }
        }
        // 静默控车那一趟已经结束了：撤掉黑幕，App 正常可用
        if UserDefaults.standard.bool(forKey: "kcQuickDone"),
           UserDefaults.standard.bool(forKey: "kcQuickOnly") {
            window?.viewWithTag(99)?.removeFromSuperview()
            UserDefaults.standard.set(false, forKey: "kcQuickDone")
        }
    }

    private func endQuick() {
        guard bgQuick != .invalid else { return }
        UIApplication.shared.endBackgroundTask(bgQuick)
        bgQuick = .invalid
    }

    /// 让 App 自己退到后台（用户看到的就是回到桌面）
    private func leaveApp() {
        // 记一笔“这一趟静默控车结束了”，下次用户真正打开 App 时才把界面还回来
        UserDefaults.standard.set(true, forKey: "kcQuickDone")
        // 用 ObjC selector 字面量：字符串会真进二进制，避免被 Swift 小字符串优化掉
        let sel = Selector(("suspend"))
        if UIApplication.shared.responds(to: sel) {
            UIApplication.shared.perform(sel)
        }
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // 进后台时按车的真实锁状态刷新“开锁/上锁”那一项
        refreshQuickActions()
        KCNotify.shared.didEnterBackground()
    }

    /// iOS 长按菜单最多 4 项，所以开锁/上锁合成一项，按车当前状态自动变成该用的那个：
    /// 车锁着 → 显示「开锁」；车开着 → 显示「上锁」。另外三项固定为启动/寻车/尾门。
    func refreshQuickActions() {
        // 开锁/上锁/启动/寻车 四项都用 Info.plist 里的静态项（图标是主页那套原厂图标），
        // 系统上限就是 4 项，这里再塞动态项会把其中一个挤掉，所以动态项清空。
        UIApplication.shared.shortcutItems = []
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        KCNotify.shared.willEnterForeground()
    }
}

extension Notification.Name {
    static let kcWidgetCmd = Notification.Name("kcWidgetCmd")
    static let kcQuickRoute = Notification.Name("kcQuickRoute")
}
