import WidgetKit
import SwiftUI
import UIKit
import ImageIO

private let kGroup = "group.com.kongche.app"

// MARK: - 数据（主 App 写入，组件只读，键名与安卓 WidgetSave 一致）

struct CarData {
    var plate: String = ""
    var range: Int = 0
    var rangeMax: Int = 0
    var mile: Int = 0
    var volt: String = ""
    var inTemp: String = ""
    var model: String = ""
    var locked: Bool? = nil
    var doors: Bool = false
    var win: Bool = false
    var trunk: Bool = false
    var evOn: Bool = false
    var updated: Date? = nil
    var show: String = "111111"
    var skin: Int = 0
    var carMode: Int = 1
    var everSynced: Bool = false
    var armCmd: String = ""
    var armAt: Double = 0
    var msg: String = ""
    var msgAt: Double = 0

    /// 待确认态：安卓点第一下会把这句橙色提示顶到状态行上，第二下才真发
    /// 注意窗口必须和 KCWArm.window 用同一个值：这里以前硬编码 10 秒，
    /// 所以即使别处改成 3 秒，这句“再点一下启动车辆”和红框仍然挂 10 秒不消失 —— 这就是一直红的根因。
    var armedTip: String? {
        guard !armCmd.isEmpty, armAt > 0 else { return nil }
        guard Date().timeIntervalSince1970 - armAt <= KCWArm.window(for: armCmd) else { return nil }
        /* 只有"要连点两下"的三个动作才出提示；开锁/上锁一点就执行，不能顶着"再点一下启动车辆" */
        switch armCmd {
        case "trunk": return "再点一下开尾门"
        case "stop": return "再点一下熄火"
        case "start": return "再点一下启动"
        default: return nil
        }
    }

    /// 指令回执（照安卓“XX指令已发出 · 等车机回”），3 秒后自己收
    var sendTip: String? {
        guard !msg.isEmpty, msgAt > 0 else { return nil }
        guard Date().timeIntervalSince1970 - msgAt <= 3 else { return nil }
        return msg
    }

    /// 安卓 Widgets.build 的状态优先级，照搬：
    /// 车门 → 车窗 → 尾箱 → 运行中 → 已上锁 → 未同步 → 已解锁
    var stateText: String {
        if doors { return "车门未关" }
        if win { return "车窗未关" }
        if trunk { return "尾箱未关" }
        if evOn { return "车辆运行中" }
        if let lk = locked { return lk ? "已上锁" : "已解锁" }
        if !everSynced { return "未同步" }
        return "已解锁"
    }

    var stateBad: Bool {
        if doors || win || trunk { return true }
        if evOn { return false }
        if let lk = locked { return !lk }
        return false
    }

    var pct: Int {
        let mx = rangeMax >= 100 ? rangeMax : 800
        guard range > 0 else { return 0 }
        let p = Int((Double(range) * 100.0 / Double(mx)).rounded())
        return min(100, max(0, p))
    }
}

func loadCarData() -> CarData {
    var d = CarData()
    guard let ud = UserDefaults(suiteName: kGroup) else { return d }
    d.plate = ud.string(forKey: "plate") ?? ""
    d.range = ud.integer(forKey: "range")
    d.rangeMax = ud.integer(forKey: "rangeMax")
    d.mile = ud.integer(forKey: "mile")
    d.volt = ud.string(forKey: "volt") ?? ""
    d.inTemp = ud.string(forKey: "inTemp") ?? ""
    d.model = ud.string(forKey: "model") ?? ""
    if ud.object(forKey: "locked") != nil { d.locked = ud.bool(forKey: "locked") }
    d.doors = ud.bool(forKey: "doors")
    d.win = ud.bool(forKey: "win")
    d.trunk = ud.bool(forKey: "trunk")
    d.evOn = ud.bool(forKey: "evOn")
    let t = ud.double(forKey: "ts")
    if t > 0 { d.updated = Date(timeIntervalSince1970: t) }
    let s = ud.string(forKey: "show") ?? "111111"
    d.show = String((s + "111111").prefix(6))
    d.skin = ud.integer(forKey: "skin")
    // 0 = 不显示，是个有效选择，不能再被当成"没设置过"顶回 1
    if ud.object(forKey: "carMode") != nil { d.carMode = ud.integer(forKey: "carMode") }
    else { d.carMode = 1 }
    d.everSynced = ud.object(forKey: "locked") != nil || ud.object(forKey: "range") != nil
        || ud.object(forKey: "volt") != nil
    /* 卡片上的红框和“再点一下…”提示，只看“刚按下”这一笔（flash），窗口很短。
       逻辑上的待确认（3 秒内点第二下执行）另存在 armCmd，卡片不展示它 ——
       这样红框由这次点击自己收回，不会因为 iOS 不能自刷新而一直挂着。 */
    d.msg = ud.string(forKey: "msg") ?? ""
    d.msgAt = ud.double(forKey: "msgAt")
    let fc = ud.string(forKey: "flashCmd") ?? ""
    let fa = ud.double(forKey: "flashAt")
    if !fc.isEmpty, fa > 0 {
        d.armCmd = fc
        d.armAt = fa
    } else {
        d.armCmd = ""
        d.armAt = 0
    }
    return d
}

// MARK: - 皮肤：逐项照搬安卓 PAL 与底色 drawable

struct Skin {
    var bg1: Color
    var bg2: Color
    var radius: CGFloat
    var stroke: Color
    var strokeW: CGFloat
    var title: Color
    var sub: Color
    var volt: Color
    var btnText: Color
    var warn: Color
    var ok: Color
    var dark: Bool
}

func skinOf(_ i: Int, square: Bool) -> Skin {
    let idx: Int
    if i < 0 { idx = square ? 1 : 0 }
    else if i >= 10 { idx = 0 }
    else { idx = i }
    let darkFlag = (idx == 1 || idx == 2 || idx == 3 || idx == 8 || idx == 9)
    let w13 = Color(hex: 0xFFFFFF, alpha: 0.13)
    switch idx {
    case 1:  // 深蓝 zxyz
        return Skin(bg1: Color(hex: 0x17334F), bg2: Color(hex: 0x0A1522), radius: 18, stroke: w13, strokeW: 1,
                    title: Color(hex: 0xDCE6F5), sub: Color(hex: 0x8FA0BB), volt: Color(hex: 0x7FB2FF),
                    btnText: Color(hex: 0x9CC0FF), warn: Color(hex: 0xFF7B6B), ok: Color(hex: 0x47D98A), dark: true)
    case 2:  // 墨绿 cg4k
        return Skin(bg1: Color(hex: 0x17453A), bg2: Color(hex: 0x071D17), radius: 18, stroke: w13, strokeW: 1,
                    title: Color(hex: 0xDCF3E4), sub: Color(hex: 0x8FBBA4), volt: Color(hex: 0x7CD9A6),
                    btnText: Color(hex: 0xA7E3C2), warn: Color(hex: 0xFF8A7A), ok: Color(hex: 0x63E6A6), dark: true)
    case 3:  // 深紫 tg73
        return Skin(bg1: Color(hex: 0x37284F), bg2: Color(hex: 0x17102A), radius: 18, stroke: w13, strokeW: 1,
                    title: Color(hex: 0xEAE2FF), sub: Color(hex: 0xA99BC9), volt: Color(hex: 0xB79CFF),
                    btnText: Color(hex: 0xC8BAFF), warn: Color(hex: 0xFF8A9B), ok: Color(hex: 0x9AD8FF), dark: true)
    case 4:  // 米黄 td7d
        return Skin(bg1: Color(hex: 0xFFFDF7), bg2: Color(hex: 0xF8E4C0), radius: 18, stroke: w13, strokeW: 1,
                    title: Color(hex: 0x3A3226), sub: Color(hex: 0xA2937C), volt: Color(hex: 0xB07B2E),
                    btnText: Color(hex: 0x8A6A2F), warn: Color(hex: 0xC7341F), ok: Color(hex: 0x1F7A45), dark: darkFlag)
    case 5:  // 天蓝 jnjh
        return Skin(bg1: Color(hex: 0xF3F8FF), bg2: Color(hex: 0xCBDEFF), radius: 20, stroke: Color(hex: 0x1D4E8F), strokeW: 1,
                    title: Color(hex: 0x15304F), sub: Color(hex: 0x7D93AE), volt: Color(hex: 0x1F7CF6),
                    btnText: Color(hex: 0x1B62C4), warn: Color(hex: 0xD93B2B), ok: Color(hex: 0x128A50), dark: darkFlag)
    case 6:  // 薄荷 gyui
        return Skin(bg1: Color(hex: 0xF0FBFA), bg2: Color(hex: 0xC6F0EE), radius: 20, stroke: Color(hex: 0x0F5F5C), strokeW: 1,
                    title: Color(hex: 0x123C3A), sub: Color(hex: 0x7EA9A6), volt: Color(hex: 0x0E8C88),
                    btnText: Color(hex: 0x0B7370), warn: Color(hex: 0xC7341F), ok: Color(hex: 0x0F8C57), dark: darkFlag)
    case 7:  // 樱花 bshq
        return Skin(bg1: Color(hex: 0xFFF4F7), bg2: Color(hex: 0xFCC9D8), radius: 20, stroke: Color(hex: 0xA63A55), strokeW: 1,
                    title: Color(hex: 0x4A1F2C), sub: Color(hex: 0xB38794), volt: Color(hex: 0xC2405E),
                    btnText: Color(hex: 0xA32645), warn: Color(hex: 0xC7341F), ok: Color(hex: 0x1F7A45), dark: darkFlag)
    case 8:  // 石墨 yk55
        return Skin(bg1: Color(hex: 0x34363C), bg2: Color(hex: 0x1E2023), radius: 20, stroke: .clear, strokeW: 0,
                    title: Color(hex: 0xE6E8EE), sub: Color(hex: 0x9AA0AC), volt: Color(hex: 0x7FB2FF),
                    btnText: Color(hex: 0xC2C7D4), warn: Color(hex: 0xFF7B6B), ok: Color(hex: 0x52D98C), dark: true)
    case 9:  // 黑金 ltbe
        return Skin(bg1: Color(hex: 0x2E2618), bg2: Color(hex: 0x14100A), radius: 20, stroke: Color(hex: 0x3A2C12), strokeW: 1,
                    title: Color(hex: 0xF0DFC0), sub: Color(hex: 0xA08F72), volt: Color(hex: 0xE0B25A),
                    btnText: Color(hex: 0xE8C87A), warn: Color(hex: 0xFF7B6B), ok: Color(hex: 0xC9A855), dark: true)
    default: // 0 素白 nrt2
        return Skin(bg1: Color(hex: 0xFFFFFF), bg2: Color(hex: 0xF0F3F8), radius: 20, stroke: Color(hex: 0xE3E8F1), strokeW: 1,
                    title: Color(hex: 0x1D2430), sub: Color(hex: 0x8B98AC), volt: Color(hex: 0x2F7CF6),
                    btnText: Color(hex: 0x2F6BD8), warn: Color(hex: 0xD93B2B), ok: Color(hex: 0x1F8B4C), dark: false)
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: alpha)
    }
}

// MARK: - 时间线

struct Entry: TimelineEntry {
    let date: Date
    let car: CarData
}

struct Provider: TimelineProvider {
    private func demo() -> CarData {
        CarData(plate: "贵A12345", range: 410, mile: 156736, volt: "12.3", inTemp: "19.0",
                model: "英仕派", locked: true, updated: Date(), skin: 0)
    }
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), car: demo())
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), car: context.isPreview ? demo() : loadCarData()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            // 刚点过按钮 / 正在等第二次确认：立刻按本地状态画卡片，
            // 不能在这里等网络，否则"点了没反应"。其余情况才跟后台对一次车况。
            let ud = UserDefaults(suiteName: kGroup)
            let now = Date().timeIntervalSince1970
            let armAt = ud?.double(forKey: "armAt") ?? 0
            let tapAt = ud?.double(forKey: "tapAt") ?? 0
            let armCmd = ud?.string(forKey: "armCmd") ?? ""
            /* 按下高亮（开锁/锁车）单独存一套，窗口同样是 3 秒；
               以前这里只认 armAt，普通点击的高亮算不出过点，卡片就一直是红的 —— 高亮不消失的根因。 */
            let flashAt = ud?.double(forKey: "flashAt") ?? 0
            let flashCmd = ud?.string(forKey: "flashCmd") ?? ""
            let win = KCWArm.window(for: armCmd.isEmpty ? "start" : armCmd)
            let armWin = KCWArm.window(for: armCmd.isEmpty ? "start" : armCmd)
            let flashWin = KCWArm.window(for: flashCmd.isEmpty ? "start" : flashCmd)
            let armed = !armCmd.isEmpty && armAt > 0 && now - armAt <= armWin
            let flashing = flashAt > 0 && now - flashAt <= flashWin
            let justTapped = tapAt > 0 && now - tapAt <= 20
            // 刚换过车模：立刻按本地状态画，别在网络上等 6 秒，否则看着像"没换"
            let photoAt = ud?.double(forKey: "carPhotoAt") ?? 0
            let justPhoto = photoAt > 0 && now - photoAt <= 120
            if !armed && !justTapped && !justPhoto {
                await KCWNet.refreshStatus(timeout: 6)
            }
            let entry = Entry(date: Date(), car: loadCarData())
            /* 和安卓一样“到点自己消失”：这里交给系统按时间切换两个状态去画，
               而不是只等一次 reload —— 小组件改本地状态不会自己刷新，多给一条到点的画面才稳。 */
            var entries: [Entry] = [entry]
            var next: Date
            let msgAt = ud?.double(forKey: "msgAt") ?? 0
            let msgFresh = msgAt > 0 && now - msgAt <= 3
            if armed || flashing || msgFresh {
                let base = armed ? armAt : (flashing ? flashAt : msgAt)
                let exp = base + (armed ? armWin : (flashing ? flashWin : 3)) + 0.2
                var cleared = entry.car
                cleared.armCmd = ""
                cleared.armAt = 0
                cleared.msg = ""
                cleared.msgAt = 0
                entries.append(Entry(date: Date(timeIntervalSince1970: exp), car: cleared))
                next = Date(timeIntervalSince1970: exp)
            } else {
                /* 安卓是秒级推送；iOS 小组件只能靠系统按时间线重画，最快给到 1 分钟一次，
                   系统会按使用频率节流（实测多在 1~15 分钟之间）。仍比原来的 5 分钟快。 */
                next = Date().addingTimeInterval(60)
            }
            /* “按下”只在约半秒内是压暗态：补一帧同数据的画面，让按钮自己弹回来。
               没有这一帧，系统要等下一条时间线才重画，按下去就一直暗着。 */
            if flashAt > 0, now - flashAt >= 0, now - flashAt <= 3 {
                let pd = Date(timeIntervalSince1970: flashAt + KCWArm.pressWindow + 0.1)
                if pd > Date(), !entries.contains(where: { abs($0.date.timeIntervalSince(pd)) < 0.3 }) {
                    entries.append(Entry(date: pd, car: entry.car))
                }
                if next > pd { next = pd }
            }
            entries.sort { $0.date < $1.date }
            completion(Timeline(entries: entries, policy: .after(next)))
        }
    }
}

// MARK: - 卡片

struct CardView: View {
    var entry: Entry
    @Environment(\.widgetFamily) var family

    private var car: CarData { entry.car }
    private var isSmall: Bool { family == .systemSmall }
    private var skin: Skin { skinOf(car.skin, square: isSmall) }

    private func bit(_ i: Int) -> Bool {
        let s = car.show
        if s.count <= i { return true }
        return Array(s)[i] != "0"
    }

    private var timeText: String {
        guard let t = car.updated else { return "" }
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        let s = f.string(from: t)
        return isSmall ? s : s + " 上报"
    }

    private var plateText: String {
        if !car.plate.isEmpty && car.plate.count >= 5 { return car.plate }
        return car.model.isEmpty ? "控车" : car.model
    }

    private var carImage: String {
        if car.carMode == 2 { return "wg_car_icon" }
        if car.carMode == 3 { return "wg_car_alt" }
        return "wg_car"
    }

    /// 自定义车模：用户选的那张图。
    /// 先读共享容器里的文件（按需降采样，别把扩展内存撑爆），读不到再读共享偏好里的小图。
    private var customCar: UIImage? {
        guard car.carMode == 3 else { return nil }
        if let url = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: kGroup)?
            .appendingPathComponent("custom_car.png"),
           let img = downsample(url, maxSide: 700) {
            return img
        }
        if let ud = UserDefaults(suiteName: kGroup),
           let d = ud.data(forKey: "carPhotoThumb"),
           let img = UIImage(data: d) {
            return img
        }
        return nil
    }

    private func downsample(_ url: URL, maxSide: CGFloat) -> UIImage? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxSide
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        return UIImage(cgImage: cg)
    }

    @ViewBuilder
    private var carArt: some View {
        if let img = customCar {
            Image(uiImage: img)
                .resizable()
                .aspectRatio(contentMode: .fit)
        } else {
            Image(carImage)
                .resizable()
                .aspectRatio(contentMode: .fit)
        }
    }

    private var icons: (String, String, String, String) {
        return skin.dark
            ? ("wg_btn_unlock_d", "wg_btn_lock_d", "wg_btn_trunk_d", "wg_btn_start_d")
            : ("wg_btn_unlock", "wg_btn_lock", "wg_btn_trunk", "wg_btn_start")
    }

    private func link(_ c: String) -> URL { URL(string: "kongche://cmd?c=\(c)")! }

    private var stateColor: Color { car.stateBad ? skin.warn : skin.ok }
    private var armColor: Color { Color(hex: 0xE2502B) }   // 安卓待确认橙红
    private var statusText: String { car.armedTip ?? car.sendTip ?? car.stateText }
    private var statusColor: Color { car.armedTip != nil ? armColor : (car.sendTip != nil ? skin.ok : stateColor) }

    /// 哪个按钮处于"等你点第二下"的状态
    /// 刚按下（3 秒内）就点亮这个按钮，作为点击视觉反馈
    private func isFlash(_ cmd: String) -> Bool {
        /* 红框/高亮只在 3 秒待确认窗口里亮，时间线里有到点的那一帧负责收回，不会常驻 */
        return isArmed(cmd)
    }

    /// 刚按下（0.55 秒内）：按钮压暗 + 略缩小，模拟按下去的反馈
    private func isPress(_ cmd: String) -> Bool {
        guard !car.armCmd.isEmpty, car.armAt > 0 else { return false }
        guard Date().timeIntervalSince1970 - car.armAt <= KCWArm.pressWindow else { return false }
        switch cmd {
        case "trunk": return car.armCmd == "trunk"
        case "start", "stop": return car.armCmd == "start" || car.armCmd == "stop"
        default: return car.armCmd == cmd
        }
    }

    private func isArmed(_ cmd: String) -> Bool {
        guard car.armedTip != nil else { return false }
        switch cmd {
        case "trunk": return car.armCmd == "trunk"
        case "start", "stop": return car.armCmd == "start" || car.armCmd == "stop"
        default: return false   // 开锁/上锁不进入待确认，按钮也不标红
        }
    }

    var body: some View {
        ZStack {
            // 空白区域垫一个"什么都不做"的按钮：点空白没有任何反应，也不会把 App 拉起来
            if #available(iOSApplicationExtension 17.0, *) {
                Button(intent: KCRefreshIntent()) {
                    Color.clear
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            Group {
                if isSmall { smallCard } else { mediumCard }
            }
            .padding(isSmall ? 6 : 10)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .modifier(CardBackground(skin: skin))
        }
    }

    // MARK: 中号 = 安卓大卡片（xe3n / aag9）

    private var mediumCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Text(plateText)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(skin.title)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                Spacer(minLength: 0)
                if bit(3) {
                    Text(timeText)
                        .font(.system(size: 10.5))
                        .foregroundColor(skin.sub)
                        .lineLimit(1)
                }
            }
            .frame(height: 20)

            HStack(alignment: .center, spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    if bit(1) {
                        HStack(alignment: .bottom, spacing: 3) {
                            Text(car.range > 0 ? "\(car.range)" : "--")
                                .font(.system(size: 24, weight: .bold))
                                .foregroundColor(skin.title)
                            Text("km")
                                .font(.system(size: 10))
                                .foregroundColor(skin.sub)
                                .padding(.bottom, 3)
                        }
                        HStack(spacing: 7) {
                            ProgressTrack(pct: car.pct, skin: skin)
                                .frame(width: 56, height: 7)
                            Text(car.range > 0 ? "\(car.pct)%" : "--%")
                                .font(.system(size: 12, weight: .bold))
                                .foregroundColor(skin.sub)
                        }
                        .padding(.top, 5)
                    }
                    HStack(spacing: 9) {
                        if bit(0) {
                            Text(car.volt.isEmpty ? "--V" : "\(car.volt)V")
                                .font(.system(size: 11))
                                .foregroundColor(skin.volt)
                        }
                        Text(statusText)
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(statusColor)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                    }
                    .padding(.top, 4)
                }
                Spacer(minLength: 6)
                if bit(5) && car.carMode > 0 {
                    carArt
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
                }
            }
            .frame(maxHeight: .infinity)
            .padding(.top, 2)

            /* 与 1.0.1200 卡片一致：图标按钮 + 虚线分隔（开锁 / 上锁 / 尾门 / 启动）。
               点一下只是高亮一瞬，不再常驻红框，也不会一直挂着“再点一下”。 */
            HStack(spacing: 0) {
                iconButton(icons.0, "unlock")
                DashedDivider(skin: skin)
                iconButton(icons.1, "lock")
                DashedDivider(skin: skin)
                iconButton(icons.2, "trunk")
                DashedDivider(skin: skin)
                iconButton(icons.3, "start")
            }
            .frame(height: 32)
            .padding(.top, 2)
        }
    }

    // MARK: 小号 = 安卓方块卡（soj6）

    private var smallCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 1) {
                Text(plateText)
                    .font(.system(size: 10.5, weight: .bold))
                    .foregroundColor(skin.title)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Spacer(minLength: 2)
                if bit(1) {
                    Text(car.range > 0 ? "\(car.range)" : "--")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundColor(skin.title)
                    Text("km")
                        .font(.system(size: 8))
                        .foregroundColor(skin.sub)
                }
            }
            .frame(height: 15)

            if bit(5) && car.carMode > 0 {
                carArt
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                    .padding(.top, 1)
            } else {
                Spacer(minLength: 0)
            }

            HStack(alignment: .center, spacing: 4) {
                Text(statusText)
                    .font(.system(size: 17, weight: .bold))
                    .foregroundColor(statusColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.55)
                Spacer(minLength: 2)
                VStack(alignment: .trailing, spacing: 0) {
                    if bit(0) {
                        Text(car.volt.isEmpty ? "--V" : "\(car.volt)V")
                            .font(.system(size: 10.5))
                            .foregroundColor(skin.volt)
                    }
                    if bit(3) {
                        Text(timeText)
                            .font(.system(size: 9))
                            .foregroundColor(skin.sub)
                    }
                }
            }
            .frame(minHeight: 21)

            HStack(spacing: 0) {
                iconButton(icons.0, "unlock")
                DashedDivider(skin: skin)
                iconButton(icons.1, "lock")
            }
            .frame(height: 26)
        }
    }

    // MARK: 零件

    @ViewBuilder
    private func iconButton(_ img: String, _ cmd: String) -> some View {
        if #available(iOS 17.0, *) {
            let art = iconArt(img)
                .modifier(ArmMark(on: isArmed(cmd) || isFlash(cmd), color: armColor))
                .scaleEffect(isPress(cmd) ? 0.86 : 1)
                .brightness(isPress(cmd) ? -0.14 : 0)
                .opacity(isPress(cmd) ? 0.72 : 1)
            switch cmd {
            case "unlock":
                Button(intent: KCUnlockIntent()) { art }.buttonStyle(.plain)
            case "lock":
                Button(intent: KCLockIntent()) { art }.buttonStyle(.plain)
            case "trunk":
                Button(intent: KCTrunkIntent()) { art }.buttonStyle(.plain)
            default:
                Button(intent: KCEngineIntent()) { art }.buttonStyle(.plain)
            }
        } else {
            Link(destination: link(cmd)) { iconArt(img) }
        }
    }

    private func iconArt(_ img: String) -> some View {
        Image(img)
            .resizable()
            .aspectRatio(contentMode: .fit)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
    }

    @ViewBuilder
    private func textButton(_ title: String, _ cmd: String) -> some View {
        if #available(iOS 17.0, *) {
            let art = textArt(title)
                .modifier(ArmMark(on: isArmed(cmd) || isFlash(cmd), color: armColor))
                .scaleEffect(isPress(cmd) ? 0.88 : 1)
                .brightness(isPress(cmd) ? -0.12 : 0)
                .opacity(isPress(cmd) ? 0.76 : 1)
            switch cmd {
            case "unlock":
                Button(intent: KCUnlockIntent()) { art }.buttonStyle(.plain)
            case "lock":
                Button(intent: KCLockIntent()) { art }.buttonStyle(.plain)
            case "trunk":
                Button(intent: KCTrunkIntent()) { art }.buttonStyle(.plain)
            default:
                Button(intent: KCEngineIntent()) { art }.buttonStyle(.plain)
            }
        } else {
            Link(destination: link(cmd)) { textArt(title) }
        }
    }

    /// 安卓卡片同款按钮块：圆角 10、浅蓝底、蓝字 12sp，内边距上下 8
    @ViewBuilder
    private func textBlock(_ title: String, _ cmd: String) -> some View {
        let art = Text(title)
            .font(.system(size: 12, weight: .medium))
            .foregroundColor(Color(red: 0.18, green: 0.42, blue: 0.85))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(Color(red: 0.85, green: 0.90, blue: 0.98))
            )
            .contentShape(Rectangle())
            .scaleEffect(isPress(cmd) ? 0.9 : 1)
            .brightness(isPress(cmd) ? -0.1 : 0)
            .opacity(isPress(cmd) ? 0.78 : 1)
        if #available(iOS 17.0, *) {
            switch cmd {
            case "unlock": Button(intent: KCUnlockIntent()) { art }.buttonStyle(.plain)
            case "lock": Button(intent: KCLockIntent()) { art }.buttonStyle(.plain)
            case "trunk": Button(intent: KCTrunkIntent()) { art }.buttonStyle(.plain)
            default: Button(intent: KCEngineIntent()) { art }.buttonStyle(.plain)
            }
        } else {
            Link(destination: link(cmd)) { art }
        }
    }

    private func textArt(_ title: String) -> some View {
        Text(title)
            .font(.system(size: 12))
            .foregroundColor(skin.btnText)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
    }
}

// MARK: - 进度条（qpyb：底 #D5E0F3，填充 #63A4FF→#2F7CF6→#1B55C8，圆角 4）

struct ProgressTrack: View {
    var pct: Int
    var skin: Skin
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 4)
                    .fill(Color(hex: 0xD5E0F3))
                RoundedRectangle(cornerRadius: 4)
                    .fill(LinearGradient(gradient: Gradient(colors: [Color(hex: 0x63A4FF), Color(hex: 0x2F7CF6), Color(hex: 0x1B55C8)]),
                                         startPoint: .leading, endPoint: .trailing))
                    .frame(width: geo.size.width * CGFloat(pct) / 100.0)
            }
        }
    }
}

/// zx15：1dp 虚线竖线 #9DB2D2
struct DashedDivider: View {
    var skin: Skin
    var body: some View {
        Rectangle()
            .fill(Color.clear)
            .frame(width: 2, height: 22)
            .overlay(
                Rectangle()
                    .stroke(Color(hex: 0x9DB2D2).opacity(skin.dark ? 0.5 : 1),
                            style: StrokeStyle(lineWidth: 1, dash: [2, 3]))
            )
    }
}

struct CardBackground: ViewModifier {
    var skin: Skin
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: skin.radius, style: .continuous) }

    func body(content: Content) -> some View {
        let gradient = LinearGradient(gradient: Gradient(colors: [skin.bg1, skin.bg2]),
                                      startPoint: .topLeading, endPoint: .bottomTrailing)
        if #available(iOSApplicationExtension 17.0, *) {
            content.containerBackground(for: .widget) {
                ZStack {
                    gradient
                    if skin.strokeW > 0 {
                        shape.strokeBorder(skin.stroke, lineWidth: skin.strokeW)
                    }
                }
            }
        } else {
            content.background(
                ZStack {
                    gradient
                    if skin.strokeW > 0 {
                        shape.strokeBorder(skin.stroke, lineWidth: skin.strokeW)
                    }
                }
            )
        }
    }
}

/// 待确认态：按钮描红边 + 淡红底（安卓 sj97 的效果），提示"再点一下才执行"
struct ArmMark: ViewModifier {
    var on: Bool
    var color: Color

    func body(content: Content) -> some View {
        if on {
            content
                .background(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(color.opacity(0.13))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(color.opacity(0.85), lineWidth: 1.2)
                )
        } else {
            content
        }
    }
}

// MARK: - 入口

@main
struct KongcheWidget: Widget {
    let kind: String = "KongcheWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            CardView(entry: entry)
        }
        .configurationDisplayName("智谷车联")
        .description("与安卓完全一致：车牌、续航、电压、车况与一键控车")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
