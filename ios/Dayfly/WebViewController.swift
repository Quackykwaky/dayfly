import AVFoundation
import UIKit
import WebKit

/// A thin native shell, the twin of android/. The app runs from bundled files on its own private origin, dayfly://app.
final class WebViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
  private var web: WKWebView!
  private lazy var bridge = NativeBridge(host: self)

  override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .white
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(BundleFiles(), forURLScheme: BundleFiles.scheme)
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.userContentController.addUserScript(
      WKUserScript(source: NativeBridge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))

    web = WKWebView(frame: .zero, configuration: config)
    web.uiDelegate = self
    web.navigationDelegate = self
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.allowsLinkPreview = false
    #if DEBUG
    if #available(iOS 16.4, *) { web.isInspectable = true }
    #endif
    web.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(web)
    let safe = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: safe.topAnchor), web.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
      web.leadingAnchor.constraint(equalTo: safe.leadingAnchor), web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
    ])
    // `-sim` opens straight into a simulated day: the iOS Simulator has no camera.
    let sim = ProcessInfo.processInfo.arguments.contains("-sim")
    web.load(URLRequest(url: URL(string: "\(BundleFiles.scheme)://app/index.html" + (sim ? "?sim=1" : ""))!))
  }

  // MARK: Camera and microphone. iOS still shows its own permission dialogs; this only skips a second, web-style one.
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
               type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    decisionHandler(origin.protocol == BundleFiles.scheme ? .grant : .deny)
  }

  // MARK: The bridge. window.prompt() is the one call from the page that can wait for a native answer.
  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
    guard frame.isMainFrame, frame.securityOrigin.protocol == BundleFiles.scheme, prompt == NativeBridge.key, let call = defaultText else {
      completionHandler(nil)
      return
    }
    bridge.handle(call, reply: completionHandler)
  }

  // MARK: Only the bundled app may load here.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { decisionHandler(.cancel); return }
    if url.scheme == BundleFiles.scheme || url.scheme == "blob" || url.absoluteString == "about:blank" { decisionHandler(.allow); return }
    if url.scheme == "https", action.navigationType == .linkActivated { UIApplication.shared.open(url) }
    decisionHandler(.cancel)
  }

  /// iOS may end the web process to save memory; clips are already stored, so start again.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}
