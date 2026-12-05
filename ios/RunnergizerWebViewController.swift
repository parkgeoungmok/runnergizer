import UIKit
import WebKit

/// 러너자이져(RUNNERGIZER) iOS 메인 WKWebView 컨트롤러 템플릿
/// Xcode 프로젝트 또는 Capacitor iOS 타겟에 추가하여 로컬 `www/index.html`을 로드합니다.
final class RunnergizerWebViewController: UIViewController, WKNavigationDelegate {

    private var webView: WKWebView!
    private var healthBridge: HealthKitBridge!

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 11/255, green: 14/255, blue: 23/255, alpha: 1)

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

        let contentController = WKUserContentController()
        contentController.addUserScript(HealthKitBridge.makeBridgeUserScript())
        config.userContentController = contentController

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.navigationDelegate = self

        healthBridge = HealthKitBridge(webView: webView)
        contentController.add(healthBridge, name: HealthKitBridge.handlerName)

        view.addSubview(webView)
        loadBundledWebApp()
    }

    private func loadBundledWebApp() {
        if let indexUrl = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www") {
            webView.loadFileURL(indexUrl, allowingReadAccessTo: indexUrl.deletingLastPathComponent())
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if let url = navigationAction.request.url,
           navigationAction.navigationType == .linkActivated,
           (url.scheme == "http" || url.scheme == "https") {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}
