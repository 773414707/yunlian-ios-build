import WidgetKit
import SwiftUI

private let kGroup = "group.com.kongche.app"

// MARK: - 数据模型（主 App 写入，组件只读）

struct CarData {
    var plate: String = ""
    var range: Int = 0
    var mile: Int = 0
    var volt: String = ""
    var inTemp: String = ""
    var model: String = ""
    var locked: Bool? = nil
    var updated: Date? = nil
    var show: String = "111111"
    var skin: Int = 2
}

func loadCarData() -> CarData {
    var d = CarData()
    guard let ud = UserDefaults(suiteName: kGroup) else { return d }
    d.plate = ud.string(forKey: "plate") ?? ""
    d.range = ud.integer(forKey: "range")
    d.mile = ud.integer(forKey: "mile")
    d.volt = ud.string(forKey: "volt") ?? ""
    d.inTemp = ud.string(forKey: "inTemp") ?? ""
    d.model = ud.string(forKey: "model") ?? ""
    if ud.object(forKey: "locked") != nil { d.locked = ud.bool(forKey: "locked") }
    let t = ud.double(forKey: "ts")
    if t > 0 { d.updated = Date(timeIntervalSince1970: t) }
    let s = ud.string(forKey: "show") ?? "111111"
    d.show = String((s + "111111").prefix(6))
    d.skin = ud.integer(forKey: "skin")
    return d
}

// MARK: - 皮肤（与 App 里 10 种皮肤一一对应）

struct Skin {
    var bg: [Color]
    var sub: Color
    var accent: Color
}

func skinOf(_ i: Int) -> Skin {
    switch i {
    case 1:  return Skin(bg: [Color(hex: 0x0B2A4A), Color(hex: 0x123E66)], sub: .white.opacity(0.72), accent: Color(hex: 0x7CC4FF))
    case 2:  return Skin(bg: [Color(hex: 0x0D3A22), Color(hex: 0x14502F)], sub: .white.opacity(0.72), accent: Color(hex: 0x8FE3A8))
    case 3:  return Skin(bg: [Color(hex: 0x241535), Color(hex: 0x3A2050)], sub: .white.opacity(0.72), accent: Color(hex: 0xC9A6FF))
    case 4:  return Skin(bg: [Color(hex: 0xEFE6D2), Color(hex: 0xE2D5BB)], sub: Color(hex: 0x6B6152), accent: Color(hex: 0x8A6E3C))
    case 5:  return Skin(bg: [Color(hex: 0x0E3B57), Color(hex: 0x1D6891)], sub: .white.opacity(0.72), accent: Color(hex: 0x9CE6FF))
    case 6:  return Skin(bg: [Color(hex: 0xE8F6F0), Color(hex: 0xD2EDE2)], sub: Color(hex: 0x4C6B5F), accent: Color(hex: 0x1F9B74))
    case 7:  return Skin(bg: [Color(hex: 0xFDEDF1), Color(hex: 0xF7D9E3)], sub: Color(hex: 0x7A5560), accent: Color(hex: 0xD45C82))
    case 8:  return Skin(bg: [Color(hex: 0x2A2D31), Color(hex: 0x3A3E44)], sub: .white.opacity(0.7), accent: Color(hex: 0xC9CDD4))
    case 9:  return Skin(bg: [Color(hex: 0x14110C), Color(hex: 0x2A2418)], sub: Color(hex: 0xC9B98A), accent: Color(hex: 0xE8C97A))
    default: return Skin(bg: [Color(hex: 0xF7F8FA), Color(hex: 0xE9EDF3)], sub: Color(hex: 0x6E7B8C), accent: Color(hex: 0x1D2430))
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: 1)
    }
}

// MARK: - 时间线

struct Entry: TimelineEntry {
    let date: Date
    let car: CarData
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), car: CarData(plate: "贵A12345", range: 410, mile: 156736, volt: "12.3", inTemp: "19", model: "英仕派"))
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), car: context.isPreview
                         ? CarData(plate: "贵A12345", range: 410, mile: 156736, volt: "12.3", inTemp: "19", model: "英仕派")
                         : loadCarData()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let entry = Entry(date: Date(), car: loadCarData())
        let next = Calendar.current.date(byAdding: .minute, value: 15, to: Date()) ?? Date().addingTimeInterval(900)
        completion(Timeline(entries: [entry], policy: .after(next)))
    }
}

// MARK: - 视图

struct CardView: View {
    var entry: Entry
    @Environment(\.widgetFamily) var family

    private var skin: Skin { skinOf(entry.car.skin) }

    private func link(_ c: String) -> URL { URL(string: "kongche://cmd?c=\(c)")! }

    var body: some View {
        content
            .padding(family == .systemSmall ? 12 : 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .modifier(CardBackground(skin: skin))
    }

    @ViewBuilder private var content: some View {
        if family == .systemSmall { small } else { medium }
    }

    private var plateText: some View {
        Text(entry.car.plate.isEmpty ? "云联数字钥匙" : entry.car.plate)
            .font(.system(size: 16, weight: .semibold))
            .foregroundColor(skin.accent)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }

    private var rangeText: some View {
        HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text(entry.car.range > 0 ? "\(entry.car.range)" : "--")
                .font(.system(size: 30, weight: .bold))
                .foregroundColor(skin.accent)
            Text("km").font(.system(size: 12)).foregroundColor(skin.sub)
        }
    }

    private var voltText: some View {
        HStack(spacing: 8) {
            Text(entry.car.volt.isEmpty ? "--V" : "\(entry.car.volt)V")
            if let lk = entry.car.locked {
                Text(lk ? "已上锁" : "已解锁")
            } else if entry.car.inTemp.isEmpty == false {
                Text("\(entry.car.inTemp)℃")
            }
        }
        .font(.system(size: 12))
        .foregroundColor(skin.sub)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            plateText
            rangeText
            voltText
            Spacer(minLength: 0)
            HStack(spacing: 10) {
                Image(systemName: "car.side.fill").font(.system(size: 18)).foregroundColor(skin.sub)
                Spacer(minLength: 0)
                Text(timeText).font(.system(size: 10)).foregroundColor(skin.sub.opacity(0.8))
            }
        }
    }

    private var medium: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                plateText
                Spacer(minLength: 0)
                Text(timeText).font(.system(size: 11)).foregroundColor(skin.sub)
            }
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 8) {
                    rangeText
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(skin.accent.opacity(0.18))
                            Capsule().fill(skin.accent.opacity(0.55))
                                .frame(width: geo.size.width * CGFloat(min(100, max(0, pct)))/100)
                        }
                    }
                    .frame(height: 6)
                    .padding(.trailing, 8)
                    voltText
                }
                Spacer(minLength: 6)
                Image(systemName: "car.side.fill")
                    .font(.system(size: 54))
                    .foregroundColor(skin.accent.opacity(0.85))
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .padding(.top, 6)
            Spacer(minLength: 4)
            HStack(spacing: 0) {
                button("lock", "lock.fill")
                divider
                button("unlock", "lock.open.fill")
                divider
                button("trunk", "shippingbox.fill")
                divider
                button("start", "power")
            }
            .frame(height: 28)
        }
    }

    private var pct: Int {
        guard entry.car.range > 0 else { return 0 }
        let maxRange = 800
        return min(100, Int((Double(entry.car.range) * 100.0 / Double(maxRange)).rounded()))
    }

    private var timeText: String {
        guard let t = entry.car.updated else { return "--:--" }
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f.string(from: t) + " 上报"
    }

    private var divider: some View {
        Rectangle().fill(skin.sub.opacity(0.25)).frame(width: 1, height: 18).padding(.horizontal, 4)
    }

    private func button(_ cmd: String, _ symbol: String) -> some View {
        Link(destination: link(cmd)) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .medium))
                .foregroundColor(skin.accent)
                .frame(maxWidth: .infinity)
        }
    }
}

struct CardBackground: ViewModifier {
    var skin: Skin
    func body(content: Content) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            content.containerBackground(for: .widget) {
                LinearGradient(gradient: Gradient(colors: skin.bg), startPoint: .topLeading, endPoint: .bottomTrailing)
            }
        } else {
            content.background(
                LinearGradient(gradient: Gradient(colors: skin.bg), startPoint: .topLeading, endPoint: .bottomTrailing)
            )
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
        .configurationDisplayName("云联数字钥匙")
        .description("车牌、续航、电压与一键控车")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
