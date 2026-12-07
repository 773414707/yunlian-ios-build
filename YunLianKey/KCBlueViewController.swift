import UIKit
import CoreBluetooth

/// 纯原生的「蓝牙扫描 / 连接」页（做法一）：
/// 扫描、设备列表、连接、断开、状态与信号全在原生做；握手认证那一步连上后交回网页一次。
final class KCBlueViewController: UIViewController {

    private let scroll = UIScrollView()
    private let content = UIStackView()
    private let navState = UILabel()

    private let dot = UIView()
    private let stMain = UILabel()
    private let stSub = UILabel()

    private let listBox = UIStackView()
    private let rescan = UIButton(type: .system)
    private let emptyLabel = UILabel()
    private let disBtn = UIButton(type: .system)

    private var timer: Timer?
    private var lastKey = ""
    private var connecting = false
    private var tickCount = 0
    private var shownCount = 0
    private var lastCard: UIControl?
    private var lastTitle: UILabel?
    private var lastSub: UILabel?

    private let blue = UIColor(red: 0.10, green: 0.43, blue: 0.85, alpha: 1)
    private let gray = UIColor(red: 0.58, green: 0.66, blue: 0.75, alpha: 1)
    private let bg = UIColor(red: 0.965, green: 0.973, blue: 0.988, alpha: 1)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = bg
        buildNav()
        buildBody()
        refreshState()
        let e = KCBluetooth.shared.startScanNative()
        if let e = e { stSub.text = e; stSub.textColor = UIColor(red: 0.75, green: 0.18, blue: 0.16, alpha: 1) }
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.tick()
        }
        // 像安卓那样：进页面先扫，3 秒还没看到车机、本机又记着上次那台，就直接重连
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
            guard let s = self, !s.connecting, !KCBluetooth.shared.isConnected, s.shownCount == 0 else { return }
            let id = KCBluetooth.shared.lastLinkedId
            if !id.isEmpty { s.connect(id: id, name: KCBluetooth.shared.lastLinkedName) }
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        timer?.invalidate()
        timer = nil
    }

    // MARK: - 骨架

    private func buildNav() {
        let bar = UIView()
        bar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(bar)
        let back = UIButton(type: .system)
        back.setTitle("‹ 返回", for: .normal)
        back.titleLabel?.font = .systemFont(ofSize: 17, weight: .medium)
        back.tintColor = blue
        back.addTarget(self, action: #selector(close), for: .touchUpInside)
        back.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(back)
        let title = UILabel()
        title.text = "蓝牙扫描"
        title.font = .systemFont(ofSize: 17, weight: .semibold)
        title.textColor = UIColor(white: 0.12, alpha: 1)
        title.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(title)
        navState.font = .systemFont(ofSize: 12, weight: .medium)
        navState.textColor = gray
        navState.textAlignment = .right
        navState.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(navState)

        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: 44),
            back.leadingAnchor.constraint(equalTo: bar.leadingAnchor, constant: 6),
            back.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            title.centerXAnchor.constraint(equalTo: bar.centerXAnchor),
            title.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            navState.trailingAnchor.constraint(equalTo: bar.trailingAnchor, constant: -14),
            navState.centerYAnchor.constraint(equalTo: bar.centerYAnchor)
        ])
    }

    private func buildBody() {
        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.alwaysBounceVertical = true
        view.addSubview(scroll)
        content.axis = .vertical
        content.spacing = 12
        content.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(content)

        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 50),
            scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            content.topAnchor.constraint(equalTo: scroll.topAnchor, constant: 4),
            content.leadingAnchor.constraint(equalTo: scroll.leadingAnchor, constant: 14),
            content.trailingAnchor.constraint(equalTo: scroll.trailingAnchor, constant: -14),
            content.bottomAnchor.constraint(equalTo: scroll.bottomAnchor, constant: -20)
        ])

        content.addArrangedSubview(stateCard())

        let headRow = UIView()
        let head = UILabel()
        head.text = "车机设备"
        head.font = .systemFont(ofSize: 13, weight: .medium)
        head.textColor = gray
        head.translatesAutoresizingMaskIntoConstraints = false
        headRow.addSubview(head)
        rescan.setTitle("重新扫描 ↻", for: .normal)
        rescan.titleLabel?.font = .systemFont(ofSize: 13, weight: .medium)
        rescan.tintColor = blue
        rescan.addTarget(self, action: #selector(rescanTap), for: .touchUpInside)
        rescan.translatesAutoresizingMaskIntoConstraints = false
        headRow.addSubview(rescan)
        NSLayoutConstraint.activate([
            headRow.heightAnchor.constraint(equalToConstant: 26),
            head.leadingAnchor.constraint(equalTo: headRow.leadingAnchor, constant: 4),
            head.centerYAnchor.constraint(equalTo: headRow.centerYAnchor),
            rescan.trailingAnchor.constraint(equalTo: headRow.trailingAnchor, constant: -4),
            rescan.centerYAnchor.constraint(equalTo: headRow.centerYAnchor)
        ])
        content.addArrangedSubview(headRow)

        listBox.axis = .vertical
        listBox.spacing = 0
        content.addArrangedSubview(listBox)

        emptyLabel.text = "还没扫到车机，点“重新扫描”，或让车机通电"
        emptyLabel.font = .systemFont(ofSize: 13)
        emptyLabel.textColor = gray
        emptyLabel.textAlignment = .center
        emptyLabel.numberOfLines = 0
        content.addArrangedSubview(emptyLabel)

        disBtn.setTitle("断开连接", for: .normal)
        disBtn.titleLabel?.font = .systemFont(ofSize: 16, weight: .medium)
        disBtn.tintColor = UIColor(red: 0.32, green: 0.38, blue: 0.49, alpha: 1)
        disBtn.backgroundColor = UIColor(red: 0.945, green: 0.957, blue: 0.976, alpha: 1)
        disBtn.layer.cornerRadius = 12
        disBtn.addTarget(self, action: #selector(disTap), for: .touchUpInside)
        disBtn.heightAnchor.constraint(equalToConstant: 48).isActive = true
        // 上次连过的车机：断开后本机还留着，点一下就能重连（安卓就是这个行为）
        let lc = UIControl()
        lc.backgroundColor = .white
        lc.layer.cornerRadius = 14
        lc.heightAnchor.constraint(equalToConstant: 64).isActive = true
        lc.isHidden = true
        let lt = UILabel()
        lt.font = .systemFont(ofSize: 15, weight: .medium)
        lt.textColor = UIColor(white: 0.12, alpha: 1)
        lt.translatesAutoresizingMaskIntoConstraints = false
        lc.addSubview(lt)
        let ls = UILabel()
        ls.text = "点一下重新连上"
        ls.font = .systemFont(ofSize: 12)
        ls.textColor = gray
        ls.translatesAutoresizingMaskIntoConstraints = false
        lc.addSubview(ls)
        let lch = UILabel()
        lch.text = "›"
        lch.font = .systemFont(ofSize: 16)
        lch.textColor = UIColor(red: 0.72, green: 0.77, blue: 0.84, alpha: 1)
        lch.translatesAutoresizingMaskIntoConstraints = false
        lc.addSubview(lch)
        NSLayoutConstraint.activate([
            lt.leadingAnchor.constraint(equalTo: lc.leadingAnchor, constant: 16),
            lt.topAnchor.constraint(equalTo: lc.topAnchor, constant: 12),
            lt.trailingAnchor.constraint(lessThanOrEqualTo: lch.leadingAnchor, constant: -10),
            ls.leadingAnchor.constraint(equalTo: lt.leadingAnchor),
            ls.topAnchor.constraint(equalTo: lt.bottomAnchor, constant: 3),
            lch.trailingAnchor.constraint(equalTo: lc.trailingAnchor, constant: -14),
            lch.centerYAnchor.constraint(equalTo: lc.centerYAnchor)
        ])
        lc.addTarget(self, action: #selector(lastTap), for: .touchUpInside)
        lastCard = lc
        lastTitle = lt
        lastSub = ls
        content.addArrangedSubview(lc)

        disBtn.isHidden = true
        content.addArrangedSubview(disBtn)

        let tip = UILabel()
        tip.text = "像原厂一样：手机蓝牙常开、App 留在后台，靠近车自动连上更快。"
        tip.font = .systemFont(ofSize: 12)
        tip.textColor = UIColor(red: 0.58, green: 0.65, blue: 0.74, alpha: 1)
        tip.numberOfLines = 0
        content.addArrangedSubview(tip)
    }

    private func stateCard() -> UIView {
        let card = UIView()
        card.backgroundColor = .white
        card.layer.cornerRadius = 14
        dot.layer.cornerRadius = 5
        dot.backgroundColor = UIColor(red: 0.70, green: 0.75, blue: 0.83, alpha: 1)
        dot.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(dot)
        stMain.text = "未连接"
        stMain.font = .systemFont(ofSize: 17, weight: .semibold)
        stMain.textColor = UIColor(white: 0.12, alpha: 1)
        stMain.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stMain)
        stSub.text = "正在扫描车机…"
        stSub.font = .systemFont(ofSize: 12)
        stSub.textColor = gray
        stSub.numberOfLines = 0
        stSub.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stSub)
        NSLayoutConstraint.activate([
            card.heightAnchor.constraint(equalToConstant: 78),
            dot.widthAnchor.constraint(equalToConstant: 10),
            dot.heightAnchor.constraint(equalToConstant: 10),
            dot.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 16),
            dot.topAnchor.constraint(equalTo: card.topAnchor, constant: 20),
            stMain.leadingAnchor.constraint(equalTo: dot.trailingAnchor, constant: 10),
            stMain.topAnchor.constraint(equalTo: card.topAnchor, constant: 14),
            stMain.trailingAnchor.constraint(lessThanOrEqualTo: card.trailingAnchor, constant: -16),
            stSub.leadingAnchor.constraint(equalTo: stMain.leadingAnchor),
            stSub.topAnchor.constraint(equalTo: stMain.bottomAnchor, constant: 4),
            stSub.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -16),
            stSub.bottomAnchor.constraint(lessThanOrEqualTo: card.bottomAnchor, constant: -12)
        ])
        return card
    }

    // MARK: - 刷新

    private func tick() {
        tickCount += 1
        refreshState()
        if KCBluetooth.shared.isConnected { return }
        let snap = KCBluetooth.shared.scanSnapshot()
        var key = ""
        for d in snap {
            key += String(describing: d["deviceId"] ?? "") + "|" + String(describing: d["name"] ?? "") + ";"
        }
        if key != lastKey || tickCount % 3 == 0 {
            lastKey = key
            renderList(snap)
        }
    }

    private func refreshState() {
        let bt = KCBluetooth.shared
        if bt.isConnected {
            navState.text = "已连接"
            navState.textColor = UIColor(red: 0.09, green: 0.64, blue: 0.31, alpha: 1)
            dot.backgroundColor = UIColor(red: 0.09, green: 0.64, blue: 0.31, alpha: 1)
            stMain.text = "已连接 " + bt.connectedName
            disBtn.isHidden = false
            if !connecting && stSub.text == "正在扫描车机…" { stSub.text = "车况走蓝牙实时" }
            bt.readRSSINative { [weak self] r in
                guard let s = self, let r = r else { return }
                if s.stSub.text != "已连上，正在跟车机认证…" {
                    s.stSub.text = "信号 \(r) dBm · 车况走蓝牙实时"
                }
            }
        } else {
            navState.text = connecting ? "连接中" : "未连接"
            navState.textColor = gray
            dot.backgroundColor = UIColor(red: 0.70, green: 0.75, blue: 0.83, alpha: 1)
            if !connecting { stMain.text = "未连接" }
            disBtn.isHidden = true
        }
    }

    private func renderList(_ snap: [[String: Any]]) {
        listBox.arrangedSubviews.forEach { $0.removeFromSuperview() }
        var shown = 0
        for d in snap {
            let id = (d["deviceId"] as? String) ?? ""
            let name = (d["name"] as? String) ?? ""
            let rssi = (d["RSSI"] as? Int) ?? -127
            if id.isEmpty { continue }
            if name.isEmpty && rssi < -92 && shown >= 6 { continue }
            listBox.addArrangedSubview(deviceRow(id: id, name: name, rssi: rssi, last: shown > 0 ? false : true))
            shown += 1
        }
        shownCount = shown
        emptyLabel.isHidden = shown != 0
        listBox.isHidden = shown == 0
        // 一台都没扫到、又没连着：把上次连过的那台摆出来给人点
        let lid = KCBluetooth.shared.lastLinkedId
        let lnm = KCBluetooth.shared.lastLinkedName
        let connectable = !lid.isEmpty && !KCBluetooth.shared.isConnected
        lastCard?.isHidden = !(shown == 0 && connectable)
        lastTitle?.text = lnm.isEmpty ? "上次连过的车机" : "上次连过：" + lnm
        lastSub?.text = "地址 …" + String(lid.suffix(8)) + "（断开后仍留在本机）"
    }

    private func deviceRow(id: String, name: String, rssi: Int, last: Bool) -> UIView {
        let row = UIControl()
        row.backgroundColor = UIColor(white: 1, alpha: 0.96)
        row.heightAnchor.constraint(equalToConstant: 62).isActive = true

        let shownName = name.isEmpty ? "未命名设备 " + String(id.suffix(5)) : name
        let mine = isMine(shownName)
        let t = UILabel()
        t.text = shownName
        t.font = .systemFont(ofSize: 15, weight: mine ? .semibold : .regular)
        t.textColor = UIColor(white: 0.12, alpha: 1)
        t.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(t)

        if mine {
            let tag = UILabel()
            tag.text = "本车"
            tag.font = .systemFont(ofSize: 11, weight: .medium)
            tag.textColor = UIColor(red: 0.09, green: 0.64, blue: 0.31, alpha: 1)
            tag.backgroundColor = UIColor(red: 0.91, green: 0.97, blue: 0.93, alpha: 1)
            tag.textAlignment = .center
            tag.layer.cornerRadius = 4
            tag.clipsToBounds = true
            tag.translatesAutoresizingMaskIntoConstraints = false
            row.addSubview(tag)
            NSLayoutConstraint.activate([
                tag.leadingAnchor.constraint(equalTo: t.trailingAnchor, constant: 6),
                tag.centerYAnchor.constraint(equalTo: t.centerYAnchor),
                tag.widthAnchor.constraint(equalToConstant: 34),
                tag.heightAnchor.constraint(equalToConstant: 17)
            ])
        }

        let sig = UILabel()
        sig.text = "\(rssi)"
        sig.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular)
        sig.textColor = gray
        sig.textAlignment = .right
        sig.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(sig)

        let bars = UIStackView()
        bars.axis = .horizontal
        bars.spacing = 2
        bars.alignment = .bottom
        bars.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(bars)
        let level = rssi > -65 ? 3 : (rssi > -80 ? 2 : 1)
        for i in 1...3 {
            let b = UIView()
            b.backgroundColor = i <= level ? blue : UIColor(red: 0.87, green: 0.90, blue: 0.94, alpha: 1)
            b.layer.cornerRadius = 1
            b.widthAnchor.constraint(equalToConstant: 3).isActive = true
            b.heightAnchor.constraint(equalToConstant: CGFloat(4 + i * 3)).isActive = true
            bars.addArrangedSubview(b)
        }

        let chev = UILabel()
        chev.text = "›"
        chev.font = .systemFont(ofSize: 16)
        chev.textColor = UIColor(red: 0.72, green: 0.77, blue: 0.84, alpha: 1)
        chev.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(chev)

        NSLayoutConstraint.activate([
            t.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 16),
            t.centerYAnchor.constraint(equalTo: row.centerYAnchor),
            t.trailingAnchor.constraint(lessThanOrEqualTo: sig.leadingAnchor, constant: -60),
            chev.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -14),
            chev.centerYAnchor.constraint(equalTo: row.centerYAnchor),
            bars.trailingAnchor.constraint(equalTo: chev.leadingAnchor, constant: -8),
            bars.centerYAnchor.constraint(equalTo: row.centerYAnchor),
            sig.trailingAnchor.constraint(equalTo: bars.leadingAnchor, constant: -6),
            sig.centerYAnchor.constraint(equalTo: row.centerYAnchor)
        ])

        let sep = UIView()
        sep.backgroundColor = UIColor(red: 0.92, green: 0.94, blue: 0.96, alpha: 1)
        sep.translatesAutoresizingMaskIntoConstraints = false
        row.addSubview(sep)
        NSLayoutConstraint.activate([
            sep.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 16),
            sep.trailingAnchor.constraint(equalTo: row.trailingAnchor),
            sep.bottomAnchor.constraint(equalTo: row.bottomAnchor),
            sep.heightAnchor.constraint(equalToConstant: 0.5)
        ])

        row.tag = id.hashValue
        row.accessibilityIdentifier = id
        row.addTarget(self, action: #selector(rowTap(_:)), for: .touchUpInside)
        return row
    }

    private func isMine(_ name: String) -> Bool {
        let m = (UserDefaults.standard.dictionary(forKey: "kc_devmeta")) ?? [:]
        let btName = String((m["btName"] as? String ?? "")).uppercased()
        let tid = String((m["tid"] as? String ?? "")).uppercased()
        let up = name.uppercased()
        if !tid.isEmpty && up.contains(tid) { return true }
        if btName.count >= 4 && up.contains(String(btName.prefix(8))) { return true }
        return false
    }

    // MARK: - 动作

    @objc private func lastTap() {
        guard !connecting else { return }
        let id = KCBluetooth.shared.lastLinkedId
        guard !id.isEmpty else { return }
        connect(id: id, name: KCBluetooth.shared.lastLinkedName)
    }

    @objc private func rowTap(_ sender: UIControl) {
        guard !connecting, let id = sender.accessibilityIdentifier else { return }
        let name = ((sender.subviews.first as? UILabel)?.text) ?? ""
        connect(id: id, name: name)
    }

    private func connect(id: String, name: String) {
        connecting = true
        KCBluetooth.shared.stopScanNative()
        stMain.text = "正在连接…"
        stSub.text = name
        stSub.textColor = gray
        refreshState()
        KCBluetooth.shared.connectNative(id) { [weak self] err in
            guard let s = self else { return }
            DispatchQueue.main.async {
                s.connecting = false
                if let e = err {
                    s.stMain.text = "未连接"
                    s.stSub.text = e
                    s.stSub.textColor = UIColor(red: 0.75, green: 0.18, blue: 0.16, alpha: 1)
                    s.refreshState()
                    return
                }
                s.stSub.text = "已连上，正在跟车机认证…"
                s.refreshState()
                let esc = name.replacingOccurrences(of: "'", with: "")
                KCBluetooth.shared.runJS("window.__kcNativeLinked&&window.__kcNativeLinked('\(id)','\(esc)')")
            }
        }
    }

    @objc private func rescanTap() {
        stSub.textColor = gray
        stSub.text = "正在扫描车机…"
        KCBluetooth.shared.disconnectNative()
        lastKey = ""
        renderList([])
        let e = KCBluetooth.shared.startScanNative()
        if let e = e { stSub.text = e }
    }

    @objc private func disTap() {
        KCBluetooth.shared.disconnectNative()
        stMain.text = "未连接"
        stSub.textColor = gray
        stSub.text = "正在扫描车机…"
        KCBluetooth.shared.startScanNative()
        lastKey = ""
        refreshState()
    }

    @objc private func close() {
        timer?.invalidate()
        timer = nil
        KCBluetooth.shared.stopScanNative()
        KCBluetooth.shared.runJS("window.__kcBlueClosed&&window.__kcBlueClosed()")
        dismiss(animated: true, completion: nil)
    }
}
