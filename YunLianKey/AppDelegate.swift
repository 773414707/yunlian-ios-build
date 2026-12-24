import UIKit
import UserNotifications
import BackgroundTasks

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // 通知授权在网页里点「去打开」时才申请；这里先把委托挂上
        UNUserNotificationCenter.current().delegate = KCNotify.shared
        /* 1.0.1965：注册微信开放平台移动应用（智谷车联 wx019386dc1a829f9b）。
           必须在最早期注册，网页点「发到微信」时 SDK 才是就绪状态。 */
        KCWeChat.shared.register()
        /* 一装一启动就把通知授权问一次：iOS 只给一次机会，不问就等于永远收不到提醒 */
        KCNotify.shared.bootstrap()
        /* 远程推送（APNs）：启动后向系统要一次 deviceToken。拿到后网页会把它登记到平台（102101），
           之后车门没关、电压低、超速这些由服务器直接推，不再靠 App 常驻去轮询。 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
            UIApplication.shared.registerForRemoteNotifications()
        }
        /* 系统给的后台刷新（BGAppRefreshTask）：不靠 App 常驻，系统隔一段时间给几十秒，
           我们就在这几十秒里查一次车况、该弹就弹。安卓靠常驻服务，苹果只能靠这条。 */
        BGTaskScheduler.shared.register(forTaskWithIdentifier: "com.kongche.app.refresh", using: nil) { task in
            guard let t = task as? BGAppRefreshTask else { task.setTaskCompleted(success: false); return }
            self.scheduleBgRefresh()
            let work = DispatchWorkItem { t.setTaskCompleted(success: false) }
            t.expirationHandler = { work.cancel() }
            KCNotify.shared.runBackgroundCheck {
                if work.isCancelled { t.setTaskCompleted(success: false) }
                else { t.setTaskCompleted(success: true) }
            }
        }
        scheduleBgRefresh()
        /* 车边实时：App 连着车机蓝牙时会被系统保活，趁这段时间每 6 秒拉一次车况喂给桌面卡片。
           不在车边时它自己什么都不做。 */
        KCWidgetRefresher.shared.start()
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification,
                                               object: nil, queue: .main) { _ in
            KCWidgetRefresher.shared.start()
            self.scheduleBgRefresh()
        }
        /* 长按桌面图标的快捷项：用户要求“点一下静默执行，直接留在桌面，不许进 App”。
           这里在还没建界面的最早期把指令原生发出去，然后立刻退到后台 —— 屏幕上不会出现 App 页面。 */
        if let item = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem,
           applyShortcutSilent(item) {
            refreshQuickActions()
            return true
        }
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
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
        /* 1.0.1829：照原厂 MyApplication → checkAutoConnect 的做法——
           只要绑过车机，冷启动就自己连回来，不再由“无钥匙进入开关”决定。
           车机要靠这条蓝牙链路测手机远近，链路不连上，PKE 等于没有（走近不开锁就是这么来的）。
           手机侧不再启动任何距离感应（startPkeWatch），距离只由车机判。 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) {
            if !KCBluetooth.shared.isConnected { KCBluetooth.shared.autoLinkLast(nil) }
        }
        return true
    }

    /* ---------- APNs 远程推送（1.0.1822） ---------- */

    /// 系统把设备 Token 交给这里：存下来并立刻交给网页去平台登记
    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        KCNotify.shared.setApnsToken(hex)
    }

    /// 没拿到 Token（描述文件没开推送 / 用户关了通知 / 模拟器）：记下原因，页面上能看到
    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {
        KCNotify.shared.setApnsError(error.localizedDescription)
    }

    /// 收到远程推送（App 在前台或后台）：落一条提醒记录，并让页面刷新
    func application(_ application: UIApplication,
                     didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        KCNotify.shared.receiveRemote(userInfo)
        completionHandler(.newData)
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
        // 微信 SDK 从微信带回来的回调（wx019386dc1a829f9b://...）
        if KCWeChat.shared.handleOpen(url) { return true }
        handleDeepLink(url, post: true)
    }

    /// Universal Link 回调：微信分享完成/取消后从这里回到 App
    func application(_ application: UIApplication,
                     continue userActivity: NSUserActivity,
                     restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        if KCWeChat.shared.handleUniversalLink(userActivity) { return true }
        return false
    }

    /// 长按桌面图标弹出的快捷项（开锁/上锁、启动、寻车、尾门）
    func application(_ application: UIApplication,
                     performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        /* App 在后台时点长按快捷：同样静默直发 + 马上退回桌面，不给用户看到任何界面 */
        if applyShortcutSilent(shortcutItem) { completionHandler(true); return }
        completionHandler(applyShortcut(shortcutItem))
    }

    /// 静默执行快捷项：原生直接调后台（不经过网页、不建界面），发完自己退到后台。
    /// 只有从没登录过、连票据都没有时才返回 false，交回网页去引导登录。
    @discardableResult
    private func applyShortcutSilent(_ item: UIApplicationShortcutItem) -> Bool {
        let map = ["kc.quick.unlock": "unlock", "kc.quick.lock": "lock",
                   "kc.quick.engine": "engineOn", "kc.quick.find": "find",
                   "kc.quick.trunk": "trunk"]
        guard let key = map[item.type] else { return false }
        let grp = UserDefaults(suiteName: KCWidgetStore.group)
        var ssk = UserDefaults.standard.string(forKey: "kcSsk") ?? ""
        if ssk.isEmpty { ssk = grp?.string(forKey: "ssk") ?? "" }
        var tid = UserDefaults.standard.string(forKey: "kcTid") ?? ""
        if tid.isEmpty { tid = grp?.string(forKey: "tid") ?? "" }
        guard !ssk.isEmpty, !tid.isEmpty else { return false }
        bgQuick = UIApplication.shared.beginBackgroundTask(withName: "kcQuickSilent") { }
        KCNotify.shared.sendQuickCmd(key) { [weak self] in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { self?.leaveApp() }
        }
        /* 兜底：网络再慢也不能把用户晾在 App 里。
           这段时间屏幕上就是启动画面（黑的），用户会觉得"进了个黑屏"，
           所以压到 0.7 秒，尽量一闪就回到桌面。 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in self?.leaveApp() }
        return true
    }

    /// 快捷项 -> 网页路由。冷启动时网页还没好，先存待办，WebViewController 加载完再补跑。
    @discardableResult
    private func applyShortcut(_ item: UIApplicationShortcutItem) -> Bool {
        /* 老版本留下的“静默控车”标记清掉：不清的话冷启动会被 WebViewController 铺整屏黑、把网页藏起来 */
        UserDefaults.standard.removeObject(forKey: "kcQuickOnly")
        /* 长按快捷一律“静默执行”：只闪一下“指令已发出，马上回到桌面”，约 3 秒自动退回桌面，
           绝不把用户留在 App 里（这是用户明确要求的行为） */
        UserDefaults.standard.set(true, forKey: "kcQuiet")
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
            // 走网页执行：网页侧 control() 是双通道（蓝牙已连且握手过优先发本地 303 帧，失败自动转服务器），
            // 而且会弹「发送中…／已发送／车机没回，稍后再点一次」的提示，点了能看见结果。
            // 原生静默发云、0.3 秒立刻退回桌面的老做法已停用：失败时用户看不到任何反馈，实测就是“点了没反应”。
            UserDefaults.standard.set(route, forKey: "kcPendingRoute")
            NotificationCenter.default.post(name: .kcQuickRoute, object: route)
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
        /* 图标角标清零：推送报文里只要带了 aps.badge，系统就会把数字一直挂在图标上，
           而 App 自己不清就永远下不去（用户会看到"多了个 1、找不到来源"）。进一次 App 就清掉。 */
        KCNotify.shared.clearBadge()
        // 回到前台：断过就把上次的车机连回来（车机要靠这条链路测距离，和 PKE 开关无关）
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            if !KCBluetooth.shared.isConnected { KCBluetooth.shared.autoLinkLast(nil) }
        }
        /* 车锁了/开了以后长按菜单第一项要跟着变（开锁↔上锁），每次回到前台重算一次 */
        refreshQuickActions()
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

    /// 让 App 自己退到桌面（用户看到的就是直接回桌面，没有任何页面、没有任何弹窗）
    private func leaveApp() {
        // 记一笔“这一趟静默控车结束了”，下次用户真正打开 App 时才把界面还回来
        UserDefaults.standard.set(true, forKey: "kcQuickDone")
        endQuick()
        /* 老写法 UIApplication.shared.perform(Selector("suspend")) 在 iOS 13 之后已被系统移除，
           调了等于没调 —— 这才是「点了快捷还是停在 App 里」的真正原因。
           现在改为发完指令直接结束本进程：真机上表现就是立刻回到桌面，干净退出、无提示、无弹窗。 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            exit(0)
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
        /* 系统长按菜单只认 4 项，而我们要放 5 个功能：开锁/上锁按车当前状态合成一条，
           再固定带 启动、寻车、尾门。这样寻车和尾门就不会互相挤掉。 */
        let grp = UserDefaults(suiteName: KCWidgetStore.group)
        let locked = (grp?.object(forKey: "locked") as? Bool) ?? true
        let lockItem = UIApplicationShortcutItem(
            type: locked ? "kc.quick.unlock" : "kc.quick.lock",
            localizedTitle: locked ? "开锁" : "上锁",
            localizedSubtitle: locked ? "点一下直接开锁" : "点一下直接上锁",
            icon: UIApplicationShortcutIcon(templateImageName: locked ? "qk_unlock" : "qk_lock"))
        let engItem = UIApplicationShortcutItem(
            type: "kc.quick.engine", localizedTitle: "启动",
            localizedSubtitle: "远程启动车辆",
            icon: UIApplicationShortcutIcon(templateImageName: "qk_start"))
        let findItem = UIApplicationShortcutItem(
            type: "kc.quick.find", localizedTitle: "寻车",
            localizedSubtitle: "鸣笛闪灯找车",
            icon: UIApplicationShortcutIcon(templateImageName: "qk_horn"))
        let trunkItem = UIApplicationShortcutItem(
            type: "kc.quick.trunk", localizedTitle: "尾门",
            localizedSubtitle: "点一下开关尾门",
            icon: UIApplicationShortcutIcon(templateImageName: "qk_trunk"))
        UIApplication.shared.shortcutItems = [lockItem, engItem, findItem, trunkItem]
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        KCNotify.shared.willEnterForeground()
    }

    /// 排下一次后台刷新（系统自己决定什么时候真给，通常十几分钟到几小时一次）
    func scheduleBgRefresh() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: "com.kongche.app.refresh")
        let req = BGAppRefreshTaskRequest(identifier: "com.kongche.app.refresh")
        req.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        do { try BGTaskScheduler.shared.submit(req) } catch { }
    }
}

extension Notification.Name {
    static let kcWidgetCmd = Notification.Name("kcWidgetCmd")
    static let kcQuickRoute = Notification.Name("kcQuickRoute")
}
