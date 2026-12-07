import UIKit

/// 纯原生的蓝牙 PKE 设置页（不再走网页壳）：
/// 连接状态、读信号值、无钥匙进入开关、近车开锁 / 离车落锁、保存时直接由原生组帧写进车机。
final class KCPKEViewController: UIViewController {

    // 与网页版用同一套键，改了原生这边网页/卡片读到的也一致
    private let kOn = "kc_pke"
    private let kUn = "kc_pke_un"
    private let kLk = "kc_pke_lk"
    private let kRssi = "kc_pke_rssi"

    private var ud: UserDefaults { UserDefaults.standard }

    private let scroll = UIScrollView()
    private let stack = UIStackView()
    private let connDot = UIView()
    private let connLabel = UILabel()
    private let sigLabel = UILabel()
    private let sigSub = UILabel()
    private let sw = UISwitch()
    private let unValue = UILabel()
    private let lkValue = UILabel()
    private let status = UILabel()
    private var refreshTimer: Timer?
    private var reading = false
    private var lastSendAt: Date?
    private var sentNote = ""

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.965, green: 0.973, blue: 0.988, alpha: 1)
        buildNav()
        buildBody()
        layoutRows()
        refreshConn()
        refreshTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.refreshConn()
        }
        KCBluetooth.shared.onNotifyFrame = { [weak self] hex in
            self?.frameAck(hex)
        }
        // 自动感应的动作日志直接显示在页面底部，用户能看到到底有没有触发
        KCBluetooth.shared.pkeLog = { [weak self] t in
            guard let s = self else { return }
            s.push(s.hhmmNow() + " " + t)
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        refreshTimer?.invalidate()
        refreshTimer = nil
        KCBluetooth.shared.onNotifyFrame = nil
    }

    private func hhmmNow() -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f.string(from: Date())
    }

    /// 发完 3 秒内车机有回包，就说明帧真的进去了（这是 iOS 上唯一的确认依据）
    private func frameAck(_ hex: String) {
        guard let t = lastSendAt, Date().timeIntervalSince(t) < 3.0 else { return }
        lastSendAt = nil
        status.text = sentNote + "，车机已回包 " + String(hex.prefix(12))
        status.textColor = UIColor(red: 0.09, green: 0.53, blue: 0.31, alpha: 1)
    }

    // MARK: - 骨架

    private func buildNav() {
        let bar = UIView()
        bar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(bar)
        let back = UIButton(type: .system)
        back.setTitle("‹ 返回", for: .normal)
        back.titleLabel?.font = .systemFont(ofSize: 17, weight: .medium)
        back.tintColor = UIColor(red: 0.10, green: 0.43, blue: 0.85, alpha: 1)
        back.addTarget(self, action: #selector(close), for: .touchUpInside)
        back.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(back)
        let title = UILabel()
        title.text = "蓝牙设置"
        title.font = .systemFont(ofSize: 17, weight: .semibold)
        title.textColor = UIColor(white: 0.12, alpha: 1)
        title.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(title)

        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: 44),
            back.leadingAnchor.constraint(equalTo: bar.leadingAnchor, constant: 6),
            back.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            title.centerXAnchor.constraint(equalTo: bar.centerXAnchor),
            title.centerYAnchor.constraint(equalTo: bar.centerYAnchor)
        ])

        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.alwaysBounceVertical = true
        view.addSubview(scroll)
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(stack)
        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: bar.bottomAnchor),
            scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            stack.topAnchor.constraint(equalTo: scroll.topAnchor, constant: 6),
            stack.leadingAnchor.constraint(equalTo: scroll.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: scroll.trailingAnchor, constant: -16),
            stack.bottomAnchor.constraint(equalTo: scroll.bottomAnchor, constant: -28),
            stack.widthAnchor.constraint(equalTo: scroll.widthAnchor, constant: -32)
        ])
    }

    private func card(_ views: [UIView]) -> UIView {
        let box = UIView()
        box.backgroundColor = .white
        box.layer.cornerRadius = 18
        box.layer.shadowColor = UIColor(red: 0.09, green: 0.24, blue: 0.47, alpha: 0.08).cgColor
        box.layer.shadowOffset = CGSize(width: 0, height: 4)
        box.layer.shadowRadius = 10
        box.layer.shadowOpacity = 1
        let s = UIStackView(arrangedSubviews: views)
        s.axis = .vertical
        s.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(s)
        NSLayoutConstraint.activate([
            s.topAnchor.constraint(equalTo: box.topAnchor, constant: 4),
            s.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -4),
            s.leadingAnchor.constraint(equalTo: box.leadingAnchor),
            s.trailingAnchor.constraint(equalTo: box.trailingAnchor)
        ])
        return box
    }

    private func row(_ left: UIView, _ right: UIView?) -> UIView {
        let box = UIView()
        let s = UIStackView(arrangedSubviews: [left])
        if let r = right { s.addArrangedSubview(r) }
        s.axis = .horizontal
        s.alignment = .center
        s.spacing = 12
        s.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(s)
        NSLayoutConstraint.activate([
            s.topAnchor.constraint(equalTo: box.topAnchor, constant: 14),
            s.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -14),
            s.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 16),
            s.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -16)
        ])
        return box
    }

    private func label(_ text: String, _ size: CGFloat, _ weight: UIFont.Weight, _ color: UIColor) -> UILabel {
        let l = UILabel()
        l.text = text
        l.font = .systemFont(ofSize: size, weight: weight)
        l.textColor = color
        l.numberOfLines = 0
        return l
    }

    private func titleStack(_ t: String, _ s: String, dots: Bool = false) -> UIView {
        let box = UIView()
        let st = UIStackView()
        st.axis = .vertical
        st.spacing = 4
        st.translatesAutoresizingMaskIntoConstraints = false
        let t1 = label(t, 15.5, .semibold, UIColor(white: 0.12, alpha: 1))
        let t2 = label(s, 12, .regular, UIColor(red: 0.58, green: 0.64, blue: 0.71, alpha: 1))
        st.addArrangedSubview(t1)
        st.addArrangedSubview(t2)
        box.addSubview(st)
        NSLayoutConstraint.activate([
            st.topAnchor.constraint(equalTo: box.topAnchor),
            st.bottomAnchor.constraint(equalTo: box.bottomAnchor),
            st.leadingAnchor.constraint(equalTo: box.leadingAnchor),
            st.trailingAnchor.constraint(equalTo: box.trailingAnchor)
        ])
        return box
    }

    private func icon(_ text: String) -> UILabel {
        let l = UILabel()
        l.text = text
        l.font = .systemFont(ofSize: 20)
        l.textAlignment = .center
        l.backgroundColor = UIColor(red: 0.918, green: 0.949, blue: 1, alpha: 1)
        l.layer.cornerRadius = 12
        l.layer.masksToBounds = true
        l.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            l.widthAnchor.constraint(equalToConstant: 38),
            l.heightAnchor.constraint(equalToConstant: 38)
        ])
        return l
    }

    // MARK: - 内容

    private func buildBody() {
        // 顶部蓝色卡：连接状态 + 信号
        let hero = KCGradientView()
        hero.layer.cornerRadius = 20
        hero.layer.masksToBounds = true
        hero.colors = [UIColor(red: 0.31, green: 0.55, blue: 0.97, alpha: 1),
                       UIColor(red: 0.13, green: 0.37, blue: 0.84, alpha: 1)]

        connDot.backgroundColor = UIColor(red: 0.29, green: 0.87, blue: 0.50, alpha: 1)
        connDot.layer.cornerRadius = 3.5
        connDot.translatesAutoresizingMaskIntoConstraints = false
        connDot.widthAnchor.constraint(equalToConstant: 7).isActive = true
        connDot.heightAnchor.constraint(equalToConstant: 7).isActive = true

        connLabel.text = "正在检查车机…"
        connLabel.font = .systemFont(ofSize: 12.5)
        connLabel.textColor = UIColor(white: 1, alpha: 0.92)

        let topRow = UIStackView(arrangedSubviews: [connDot, connLabel])
        topRow.axis = .horizontal
        topRow.spacing = 7
        topRow.alignment = .center

        sigLabel.text = "还没读到"
        sigLabel.font = .systemFont(ofSize: 30, weight: .bold)
        sigLabel.textColor = .white
        sigSub.text = "点下面的按钮读一次"
        sigSub.font = .systemFont(ofSize: 12.5)
        sigSub.textColor = UIColor(white: 1, alpha: 0.78)

        let readBtn = UIButton(type: .system)
        readBtn.setTitle("读取信号值", for: .normal)
        readBtn.setTitleColor(.white, for: .normal)
        readBtn.titleLabel?.font = .systemFont(ofSize: 14.5, weight: .medium)
        readBtn.backgroundColor = UIColor(white: 1, alpha: 0.16)
        readBtn.layer.cornerRadius = 21
        readBtn.layer.borderWidth = 1
        readBtn.layer.borderColor = UIColor(white: 1, alpha: 0.34).cgColor
        readBtn.addTarget(self, action: #selector(readRSSI), for: .touchUpInside)
        readBtn.heightAnchor.constraint(equalToConstant: 42).isActive = true

        let hs = UIStackView(arrangedSubviews: [topRow, sigLabel, sigSub, readBtn])
        hs.axis = .vertical
        hs.spacing = 8
        hs.translatesAutoresizingMaskIntoConstraints = false
        hero.addSubview(hs)
        NSLayoutConstraint.activate([
            hs.topAnchor.constraint(equalTo: hero.topAnchor, constant: 20),
            hs.leadingAnchor.constraint(equalTo: hero.leadingAnchor, constant: 20),
            hs.trailingAnchor.constraint(equalTo: hero.trailingAnchor, constant: -20),
            hs.bottomAnchor.constraint(equalTo: hero.bottomAnchor, constant: -20)
        ])
        stack.addArrangedSubview(hero)

        // 无钥匙进入开关
        let swBox = UIView()
        let swRow = UIStackView(arrangedSubviews: [titleStack("无钥匙进入", "走到车边自动开锁、走开自动上锁"), swBox])
        swRow.axis = .horizontal
        swRow.alignment = .center
        swRow.spacing = 10
        swBox.addSubview(sw)
        sw.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            sw.topAnchor.constraint(equalTo: swBox.topAnchor),
            sw.bottomAnchor.constraint(equalTo: swBox.bottomAnchor),
            sw.leadingAnchor.constraint(equalTo: swBox.leadingAnchor),
            sw.trailingAnchor.constraint(equalTo: swBox.trailingAnchor)
        ])
        sw.isOn = (ud.string(forKey: kOn) ?? "0") == "1"
        sw.addTarget(self, action: #selector(togglePke), for: .valueChanged)
        stack.addArrangedSubview(card([row(swRow, nil)]))

        // 近车开锁 / 离车落锁
        let unIcon = icon("🚶")
        let unTitle = titleStack("近车开锁", "开锁信号强度 · 建议 70")
        unValue.text = String(un())
        unValue.font = .systemFont(ofSize: 15.5, weight: .semibold)
        unValue.textColor = UIColor(red: 0.10, green: 0.43, blue: 0.85, alpha: 1)
        unValue.textAlignment = .right
        unValue.widthAnchor.constraint(equalToConstant: 46).isActive = true
        let unLeft = UIStackView(arrangedSubviews: [unIcon, unTitle])
        unLeft.axis = .horizontal
        unLeft.spacing = 12
        unLeft.alignment = .center
        let unRow = row(unLeft, unValue)
        unRow.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(pickUnlock)))
        unRow.isUserInteractionEnabled = true

        let lkIcon = icon("🔒")
        let lkTitle = titleStack("离车落锁", "关锁灵敏度 · 6~10 档")
        lkValue.text = String(lockSens())
        lkValue.font = .systemFont(ofSize: 15.5, weight: .semibold)
        lkValue.textColor = UIColor(red: 0.10, green: 0.43, blue: 0.85, alpha: 1)
        lkValue.textAlignment = .right
        lkValue.widthAnchor.constraint(equalToConstant: 46).isActive = true
        let lkLeft = UIStackView(arrangedSubviews: [lkIcon, lkTitle])
        lkLeft.axis = .horizontal
        lkLeft.spacing = 12
        lkLeft.alignment = .center
        let lkRow = row(lkLeft, lkValue)
        lkRow.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(pickSens)))
        lkRow.isUserInteractionEnabled = true

        stack.addArrangedSubview(card([unRow, lkRow]))

        // 说明 + 保存
        let hint = label("走到想让车开锁的位置点「读取信号值」，读到的数填进开锁信号强度（建议 70），再点保存。关锁灵敏度就是原厂的 6~10 档。",
                         12.5, .regular, UIColor(red: 0.58, green: 0.64, blue: 0.71, alpha: 1))
        stack.addArrangedSubview(hint)

        let save = UIButton(type: .system)
        save.setTitle("保存", for: .normal)
        save.setTitleColor(.white, for: .normal)
        save.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        save.layer.cornerRadius = 15
        save.layer.masksToBounds = true
        save.backgroundColor = UIColor(red: 0.17, green: 0.49, blue: 0.94, alpha: 1)
        save.addTarget(self, action: #selector(saveCfg), for: .touchUpInside)
        save.heightAnchor.constraint(equalToConstant: 50).isActive = true
        stack.addArrangedSubview(save)

        status.text = ""
        status.font = .systemFont(ofSize: 12.5)
        status.textColor = UIColor(red: 0.18, green: 0.49, blue: 0.31, alpha: 1)
        status.textAlignment = .center
        status.numberOfLines = 0
        stack.addArrangedSubview(status)
    }

    private func layoutRows() {
        sw.onTintColor = UIColor(red: 0.13, green: 0.45, blue: 0.94, alpha: 1)
    }

    // MARK: - 状态

    private func refreshConn() {
        let c = KCBluetooth.shared.isConnected
        connDot.backgroundColor = c ? UIColor(red: 0.29, green: 0.87, blue: 0.50, alpha: 1)
                                    : UIColor(red: 1, green: 0.69, blue: 0.13, alpha: 1)
        if c {
            let nm = KCBluetooth.shared.connectedName
            connLabel.text = (nm.isEmpty ? "" : nm + " · ") + "车机已连接"
        } else {
            connLabel.text = "车机还没连上（设置只存手机）"
        }
        if sigLabel.text == "还没读到", let r = ud.object(forKey: kRssi) as? String, !r.isEmpty {
            sigLabel.text = r + " dBm"
            sigSub.text = "当前信号强度"
        }
    }

    private func un() -> Int {
        let v = ud.integer(forKey: kUn)
        return v == 0 ? 70 : min(100, max(30, v))
    }

    private func lockSens() -> Int {
        let v = ud.integer(forKey: kLk)
        return (v >= 6 && v <= 10) ? v : 8
    }

    // MARK: - 动作

    @objc private func close() {
        dismiss(animated: true, completion: nil)
    }

    @objc private func readRSSI() {
        guard !reading else { return }
        reading = true
        sigSub.text = "正在读…"
        KCBluetooth.shared.readRSSINative { [weak self] v in
            guard let self = self else { return }
            self.reading = false
            guard let rssi = v else {
                self.sigSub.text = "没读到，先确认车机已连接"
                return
            }
            self.sigLabel.text = "\(rssi) dBm"
            self.sigSub.text = "当前信号强度"
            self.ud.set(String(rssi), forKey: self.kRssi)
            self.syncGroup()
        }
    }

    @objc private func togglePke() {
        ud.set(sw.isOn ? "1" : "0", forKey: kOn)
        syncGroup()
        push("正在下发「" + (sw.isOn ? "打开" : "关闭") + "无钥匙进入」…")
        sendCfg()
        if sw.isOn { KCBluetooth.shared.startPkeWatch(unlock: un(), lockLevel: lockSens()) }
        else { KCBluetooth.shared.stopPkeWatch() }
    }

    @objc private func pickUnlock() {
        let a = UIAlertController(title: "近车开锁 · 信号强度", message: "数值越小越靠得近才开锁，建议 70", preferredStyle: .actionSheet)
        for v in [60, 65, 70, 75, 80, 85] {
            a.addAction(UIAlertAction(title: v == 70 ? "70（建议）" : "\(v)", style: .default) { [weak self] _ in
                guard let self = self else { return }
                self.ud.set(v, forKey: self.kUn)
                self.unValue.text = String(v)
                self.syncGroup()
            })
        }
        a.addAction(UIAlertAction(title: "取消", style: .cancel, handler: nil))
        if let p = a.popoverPresentationController { p.sourceView = unValue; p.sourceRect = unValue.bounds }
        present(a, animated: true, completion: nil)
    }

    @objc private func pickSens() {
        let a = UIAlertController(title: "离车落锁 · 关锁灵敏度", message: "6~10 档，数字小更灵敏", preferredStyle: .actionSheet)
        for v in 6...10 {
            a.addAction(UIAlertAction(title: v == 8 ? "8（原厂默认）" : "\(v)", style: .default) { [weak self] _ in
                guard let self = self else { return }
                self.ud.set(v, forKey: self.kLk)
                self.lkValue.text = String(v)
                self.syncGroup()
            })
        }
        a.addAction(UIAlertAction(title: "取消", style: .cancel, handler: nil))
        if let p = a.popoverPresentationController { p.sourceView = lkValue; p.sourceRect = lkValue.bounds }
        present(a, animated: true, completion: nil)
    }

    /// 把设置真正写进车机（直接由原生组 FF00 明文帧，不走网页）
    @objc private func saveCfg() {
        ud.set(sw.isOn ? "1" : "0", forKey: kOn)
        ud.set(un(), forKey: kUn)
        ud.set(lockSens(), forKey: kLk)
        syncGroup()
        sendCfg()
        if sw.isOn { KCBluetooth.shared.startPkeWatch(unlock: un(), lockLevel: lockSens()) }
    }

    /// 组 FF00 明文帧写进车机：开关和保存走同一条路，不再出现“开关只存本地”
    private func sendCfg() {
        guard KCBluetooth.shared.isConnected else {
            push("没发到车机：蓝牙还没连上车机，先去蓝牙扫描页连上", bad: true)
            return
        }
        let payload: [UInt8] = [
            sw.isOn ? 1 : 0,
            0,
            UInt8(un()),
            UInt8(lockSens()),
            0,
            0
        ]
        if let err = KCBluetooth.shared.sendPkeFrame(payload) {
            push("没发到车机：" + err, bad: true)
            return
        }
        lastSendAt = Date()
        sentNote = "已发到车机：无钥匙进入" + (sw.isOn ? "开" : "关") +
            "，开锁信号 " + String(un()) + "，关锁灵敏度 " + String(lockSens())
        push(sentNote)
        // 车机不回包时也不能一直“正在下发”，2 秒后给个兜底说法
        let sent = "已发出：无钥匙进入" + (sw.isOn ? "开" : "关") +
            "，开锁 " + String(un()) + "，关锁 " + String(lockSens()) + "（车机没回确认）"
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
            guard let s = self else { return }
            if (s.status.text ?? "").contains("正在下发") {
                s.status.text = sent
                s.status.textColor = UIColor(red: 0.62, green: 0.45, blue: 0.11, alpha: 1)
            }
        }
    }

    private func push(_ t: String) {
        DispatchQueue.main.async { [weak self] in
            self?.status.text = t
            self?.status.textColor = UIColor(red: 0.18, green: 0.49, blue: 0.31, alpha: 1)
        }
    }

    private func push(_ t: String, bad: Bool) {
        DispatchQueue.main.async { [weak self] in
            self?.status.text = t
            self?.status.textColor = bad ? UIColor(red: 0.75, green: 0.22, blue: 0.17, alpha: 1)
                                         : UIColor(red: 0.18, green: 0.49, blue: 0.31, alpha: 1)
        }
    }

    /// 网页和桌面卡片都从 App Group 读这几个值，原生改完要同步过去
    private func syncGroup() {
        guard let g = UserDefaults(suiteName: KCWidgetStore.group) else { return }
        g.set(ud.string(forKey: kOn) ?? "0", forKey: kOn)
        g.set(String(un()), forKey: kUn)
        g.set(String(lockSens()), forKey: kLk)
        if let r = ud.string(forKey: kRssi) { g.set(r, forKey: kRssi) }
    }
}


/// 蓝色渐变底，尺寸变了自动跟着改
final class KCGradientView: UIView {
    var colors: [UIColor] = [.systemBlue, .systemIndigo] {
        didSet { apply() }
    }
    private let grad = CAGradientLayer()

    override init(frame: CGRect) {
        super.init(frame: frame)
        setup()
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        setup()
    }

    private func setup() {
        grad.startPoint = CGPoint(x: 0, y: 0)
        grad.endPoint = CGPoint(x: 1, y: 1)
        layer.insertSublayer(grad, at: 0)
        apply()
    }

    private func apply() {
        grad.colors = colors.map { $0.cgColor }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        grad.frame = bounds
        CATransaction.commit()
    }
}
