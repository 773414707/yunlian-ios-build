import UIKit
import WebKit

/// 用 WKWebView 承载 www/ 下的网页版界面，保持与安卓/小程序一致的体验。
final class WebViewController: UIViewController, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {

    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        // 安卓 WebView 默认允许 file:// 页面跨域请求，iOS 默认禁止，这里放开
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.preferences.setValue(true, forKey: "allowUniversalAccessFromFileURLs")

        // 原生 HTTP 桥：跨域被拦时由 Swift 代发请求
        let content = WKUserContentController()
        content.add(self, name: "iosHttp")
        config.userContentController = content

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        view.addSubview(webView)

        loadIndex()
    }

    private func loadIndex() {
        guard let dir = Bundle.main.url(forResource: "www", withExtension: nil) else {
            showFallback("资源目录 www 未打包进 App")
            return
        }
        let index = dir.appendingPathComponent("index.html")
        webView.loadFileURL(index, allowingReadAccessTo: dir)
    }

    private func showFallback(_ text: String) {
        let label = UILabel(frame: view.bounds)
        label.numberOfLines = 0
        label.textAlignment = .center
        label.textColor = .darkGray
        label.text = text
        view.addSubview(label)
    }

    // 外部链接交给系统 Safari 处理，避免在 App 内跳出
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url,
           navigationAction.navigationType == .linkActivated,
           !url.isFileURL {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // MARK: - 原生 HTTP 桥

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "iosHttp",
              let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let urlStr = body["url"] as? String,
              let url = URL(string: urlStr) else { return }

        let method = (body["method"] as? String) ?? "GET"
        let headers = body["headers"] as? [String: Any] ?? [:]
        let rawBody = body["body"] as? String

        weak var weakSelf = self
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            var req = URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 60)
            req.httpMethod = method
            for (k, v) in headers {
                if let s = v as? String { req.setValue(s, forHTTPHeaderField: k) }
            }
            if req.value(forHTTPHeaderField: "Cookie") == nil, !cookies.isEmpty {
                let str = cookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
                req.setValue(str, forHTTPHeaderField: "Cookie")
            }
            if let b = rawBody, method != "GET" { req.httpBody = b.data(using: .utf8) }

            URLSession.shared.dataTask(with: req) { data, resp, err in
                let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
                var text = ""
                if let d = data, let s = String(data: d, encoding: .utf8) { text = s }
                if status == 0, let e = err { text = e.localizedDescription }
                if let hresp = resp as? HTTPURLResponse {
                    let store = weakSelf?.webView.configuration.websiteDataStore.httpCookieStore
                    for (k, v) in hresp.allHeaderFields {
                        if let name = k as? String, name.lowercased() == "set-cookie", let val = v as? String {
                            let parts = val.components(separatedBy: ";")
                            let kv = parts[0].components(separatedBy: "=")
                            if kv.count >= 2, let host = url.host {
                                let props: [HTTPCookiePropertyKey: Any] = [
                                    .name: kv[0],
                                    .value: kv.dropFirst().joined(separator: "="),
                                    .domain: host,
                                    .path: "/"
                                ]
                                if let c = HTTPCookie(properties: props) {
                                    store?.setCookie(c, completionHandler: nil)
                                }
                            }
                        }
                    }
                }
                DispatchQueue.main.async {
                    guard let self = weakSelf else { return }
                    let js = "window.__iosHttpDone(\(self.jsLiteral(id)), \(status), \(self.jsLiteral(text)));"
                    self.webView.evaluateJavaScript(js, completionHandler: nil)
                }
            }.resume()
        }
    }

    private func jsLiteral(_ s: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [s], options: []),
           let str = String(data: data, encoding: .utf8) {
            return String(str.dropFirst().dropLast())
        }
        return "\"\""
    }
}
