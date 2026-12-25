import Foundation
import UniformTypeIdentifiers
import WebKit

/// Serves the files in the app's `www` folder, with byte ranges so that video can seek and loop.
final class BundleFiles: NSObject, WKURLSchemeHandler {
  static let scheme = "dayfly"
  private let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true).standardizedFileURL

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
    let file = root.appendingPathComponent(path).standardizedFileURL
    guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
      send(task, url, 404, ["Content-Type": "text/plain"], Data())
      return
    }
    var headers = ["Content-Type": Self.mime(file.pathExtension), "Cache-Control": "no-cache", "Accept-Ranges": "bytes"]
    if let range = task.request.value(forHTTPHeaderField: "Range"), range.hasPrefix("bytes=") {
      guard let bytes = Self.parse(range, count: data.count) else {
        send(task, url, 416, ["Content-Range": "bytes */\(data.count)"], Data())
        return
      }
      headers["Content-Range"] = "bytes \(bytes.lowerBound)-\(bytes.upperBound)/\(data.count)"
      send(task, url, 206, headers, data.subdata(in: bytes.lowerBound..<(bytes.upperBound + 1)))
    } else {
      send(task, url, 200, headers, data)
    }
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {} // every answer is sent in one go

  private func send(_ task: WKURLSchemeTask, _ url: URL, _ status: Int, _ headers: [String: String], _ data: Data) {
    var all = headers
    all["Content-Length"] = String(data.count)
    task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: all)!)
    task.didReceive(data)
    task.didFinish()
  }

  static func parse(_ header: String, count: Int) -> ClosedRange<Int>? {
    let first = header.dropFirst("bytes=".count).split(separator: ",").first ?? ""
    let parts = first.split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false).map { Int($0) }
    guard parts.count == 2, count > 0 else { return nil }
    let from: Int, to: Int
    switch (parts[0], parts[1]) {
    case let (a?, b): from = a; to = min(b ?? count - 1, count - 1)
    case let (nil, b?): from = max(0, count - b); to = count - 1
    default: return nil
    }
    return from <= to ? from...to : nil
  }

  private static func mime(_ ext: String) -> String {
    switch ext.lowercased() {
    case "js", "mjs": return "text/javascript"
    case "html": return "text/html; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "json": return "application/json"
    case "webmanifest": return "application/manifest+json"
    case "woff2": return "font/woff2"
    default: return UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
    }
  }
}
