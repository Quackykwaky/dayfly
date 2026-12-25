import AVFoundation
import Photos
import UIKit
import UserNotifications

/// window.DayflyNative for app/src/state/native.ts. The same methods as the Android shell.
final class NativeBridge {
  static let key = "dayfly-native"
  static let script = """
  (() => {
    const call = (method, ...args) => JSON.parse(window.prompt('\(key)', JSON.stringify({ method, args })) ?? 'null');
    window.DayflyNative = {
      platform: 'ios',
      beginFile: (name, mime) => call('beginFile', name, mime) ?? '',
      appendChunk: (id, data) => call('appendChunk', id, data) === true,
      finishSave: (id) => call('finishSave', id) === true,
      finishShare: (id) => call('finishShare', id) === true,
      hasCamera: () => call('hasCamera') === true,
      haptic: (kind) => { call('haptic', kind); },
      scheduleSealReminder: (hour) => { call('scheduleSealReminder', hour); },
      keepAwake: (on) => { call('keepAwake', on); },
    };
  })();
  """

  private weak var host: UIViewController?
  private var files: [String: URL] = [:]

  init(host: UIViewController) { self.host = host }

  func handle(_ json: String, reply: @escaping (String?) -> Void) {
    guard let object = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any], let method = object["method"] as? String else {
      reply("null")
      return
    }
    let args = object["args"] as? [Any] ?? []
    let text = { (i: Int) -> String in i < args.count ? args[i] as? String ?? "" : "" }
    let answer = { (ok: Bool) in DispatchQueue.main.async { reply(ok ? "true" : "false") } }

    switch method {
    case "beginFile":
      let id = UUID().uuidString
      let safe = text(0).replacingOccurrences(of: "[^A-Za-z0-9 ._-]", with: "_", options: .regularExpression)
      let folder = FileManager.default.temporaryDirectory.appendingPathComponent(id, isDirectory: true)
      let file = folder.appendingPathComponent(safe.isEmpty ? "dayfly.mp4" : safe)
      do {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data().write(to: file)
        files[id] = file
        reply("\"\(id)\"")
      } catch { reply("\"\"") }

    case "appendChunk":
      guard let file = files[text(0)], let data = Data(base64Encoded: text(1)), let handle = try? FileHandle(forWritingTo: file) else { answer(false); return }
      defer { try? handle.close() }
      do { try handle.seekToEnd(); try handle.write(contentsOf: data); answer(true) } catch { answer(false) }

    case "finishSave":
      guard let file = files.removeValue(forKey: text(0)) else { answer(false); return }
      PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
        guard status == .authorized || status == .limited else { Self.discard(file); answer(false); return }
        PHPhotoLibrary.shared().performChanges({
          PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: file)
        }, completionHandler: { ok, _ in Self.discard(file); answer(ok) })
      }

    case "finishShare":
      guard let file = files.removeValue(forKey: text(0)), let host else { answer(false); return }
      let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
      sheet.completionWithItemsHandler = { _, _, _, _ in Self.discard(file) }
      sheet.popoverPresentationController?.sourceView = host.view // iPad needs somewhere to point
      sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.maxY - 60, width: 1, height: 1)
      reply("true") // answer first: the page must not stay blocked while the sheet is open
      DispatchQueue.main.async { host.present(sheet, animated: true) }

    case "hasCamera":
      answer(AVCaptureDevice.authorizationStatus(for: .video) == .authorized)

    case "haptic":
      switch text(0) {
      case "accept", "film": UINotificationFeedbackGenerator().notificationOccurred(.success)
      case "start", "full": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
      case "stop": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      default: UISelectionFeedbackGenerator().selectionChanged()
      }
      reply("null")

    case "scheduleSealReminder":
      Self.schedule(hour: (args.first as? NSNumber)?.intValue ?? -1)
      reply("null")

    case "keepAwake":
      UIApplication.shared.isIdleTimerDisabled = args.first as? Bool ?? false
      reply("null")

    default:
      reply("null")
    }
  }

  private static func discard(_ file: URL) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }

  /// One quiet notification a day. A negative hour cancels it.
  private static func schedule(hour: Int) {
    let center = UNUserNotificationCenter.current(), id = "day-ready"
    center.removePendingNotificationRequests(withIdentifiers: [id])
    guard (0...23).contains(hour) else { return }
    center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
      guard granted else { return }
      let content = UNMutableNotificationContent()
      content.title = "Your day is ready"
      content.body = "Take a look, then let it become a film."
      content.sound = .default
      let daily = UNCalendarNotificationTrigger(dateMatching: DateComponents(hour: hour, minute: 0), repeats: true)
      center.add(UNNotificationRequest(identifier: id, content: content, trigger: daily))
    }
  }
}
