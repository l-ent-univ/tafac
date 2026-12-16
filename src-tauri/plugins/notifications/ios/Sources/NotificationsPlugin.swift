// A notification when the student gets a new grade or a new mail, checked in
// the background: the system's side (src/lib.rs says the app's).
//
// - The check's wake-ups are the system's background refresh
//   (BGAppRefreshTask): the handler is registered as the plugin is made,
//   while the app is built, before iOS has finished launching it (it must
//   be by then). The system wakes the app when it sees fit, not at a time:
//   the request only says « not before half an hour ». Each wake-up asks
//   for the next one.
// - A wake-up goes to the app through its channel ({ kind: "check", task });
//   the app asks the university, then says `finish` with what to post. The
//   system's time for it runs out at about 30 s: what is left then is
//   ended as failed (expirationHandler).
// - A notification pressed opens the page it is about (« Mes notes », the
//   Messagerie), as its tab would: a `tafac:tab` event on window, once the
//   page has its tabs.

import BackgroundTasks
import SwiftRs
import Tauri
import UIKit
import UserNotifications
import WebKit

struct ListenArgs: Decodable {
  let channel: Channel
}

struct PermissionArgs: Decodable {
  let ask: Bool?
}

struct ScheduleArgs: Decodable {
  let on: Bool
}

struct Notice: Decodable {
  let id: String
  let title: String
  let body: String
  let target: String
}

struct FinishArgs: Decodable {
  let task: Int
  let notices: [Notice]
  let success: Bool
}

class NotificationsPlugin: Plugin, UNUserNotificationCenterDelegate {
  // In Info.plist's BGTaskSchedulerPermittedIdentifiers: registering an
  // identifier that isn't there stops the app.
  static let taskIdentifier = "fr.tafac.ios.check"
  static let every: TimeInterval = 30 * 60
  // The pages a notification may open (src/App.jsx, `tafac:open-page`).
  static let targets: Set<String> = ["grades", "assiduity", "mail", "moodle", "planning"]

  private let lock = NSLock()
  private var channel: Channel?
  // Wake-ups before the app listens, given to it then.
  private var waiting: [Int] = []
  private var tasks: [Int: BGTask] = [:]
  private var lastTask = 0
  private var on = false
  private weak var webview: WKWebView?
  // A notification pressed, until the page has its tabs to open it.
  private var opening: String?
  private var openTries = 0

  override init() {
    super.init()
    BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.taskIdentifier, using: nil) { [weak self] task in
      guard let self = self else {
        task.setTaskCompleted(success: false)
        return
      }
      self.began(task)
    }
    // Set before launch ends, for a press that launched the app.
    UNUserNotificationCenter.current().delegate = self
    let center = NotificationCenter.default
    center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.say(["kind": "active", "active": true])
    }
    center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.say(["kind": "active", "active": false])
    }
    center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
      guard let self = self else { return }
      self.lock.lock()
      let on = self.on
      self.lock.unlock()
      if on { self.submit() }
    }
  }

  override func load(webview: WKWebView) {
    self.webview = webview
  }

  // MARK: The app's commands

  @objc public func listen(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ListenArgs.self)
    lock.lock()
    channel = args.channel
    let early = waiting
    waiting = []
    lock.unlock()
    DispatchQueue.main.async {
      let active = UIApplication.shared.applicationState == .active
      args.channel.send(["kind": "active", "active": active])
      for task in early {
        args.channel.send(["kind": "check", "task": task])
      }
    }
    invoke.resolve()
  }

  @objc public func permission(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(PermissionArgs.self)
    let center = UNUserNotificationCenter.current()
    center.getNotificationSettings { settings in
      if settings.authorizationStatus == .notDetermined && args.ask == true {
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
          Self.answer(invoke, permission: granted ? "granted" : "denied")
        }
      } else {
        Self.answer(invoke, permission: Self.word(settings.authorizationStatus))
      }
    }
  }

  // The app's page in Réglages: its notifications and its background
  // refresh, where the student switched them off.
  @objc public func openSettings(_ invoke: Invoke) throws {
    DispatchQueue.main.async {
      if let url = URL(string: UIApplication.openSettingsURLString) {
        UIApplication.shared.open(url)
      }
      invoke.resolve()
    }
  }

  @objc public func schedule(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ScheduleArgs.self)
    lock.lock()
    on = args.on
    lock.unlock()
    if args.on {
      submit()
    } else {
      BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: Self.taskIdentifier)
    }
    invoke.resolve()
  }

  @objc public func finish(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(FinishArgs.self)
    post(args.notices) { [weak self] in
      self?.complete(args.task, success: args.success)
    }
    invoke.resolve()
  }

  // MARK: The check

  private func began(_ task: BGTask) {
    // The next one, whatever this one finds.
    submit()
    lock.lock()
    lastTask += 1
    let id = lastTask
    tasks[id] = task
    let channel = self.channel
    if channel == nil { waiting.append(id) }
    lock.unlock()
    task.expirationHandler = { [weak self] in
      self?.complete(id, success: false)
    }
    channel?.send(["kind": "check", "task": id])
  }

  private func complete(_ id: Int, success: Bool) {
    lock.lock()
    let task = tasks.removeValue(forKey: id)
    lock.unlock()
    task?.setTaskCompleted(success: success)
  }

  // Not before half an hour. The simulator has no background refresh: the
  // request is refused there.
  private func submit() {
    let request = BGAppRefreshTaskRequest(identifier: Self.taskIdentifier)
    request.earliestBeginDate = Date(timeIntervalSinceNow: Self.every)
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      NSLog("[tafac] notifications: next check not asked: \(error)")
    }
  }

  private func post(_ notices: [Notice], then done: @escaping () -> Void) {
    let center = UNUserNotificationCenter.current()
    let group = DispatchGroup()
    for notice in notices {
      let content = UNMutableNotificationContent()
      content.title = notice.title
      content.body = notice.body
      content.sound = .default
      content.threadIdentifier = notice.target
      content.userInfo = ["target": notice.target]
      group.enter()
      center.add(UNNotificationRequest(identifier: notice.id, content: content, trigger: nil)) { error in
        if let error = error {
          NSLog("[tafac] notifications: not posted: \(error)")
        }
        group.leave()
      }
    }
    group.notify(queue: .main, execute: done)
  }

  private func say(_ message: JsonObject) {
    lock.lock()
    let channel = self.channel
    lock.unlock()
    channel?.send(message)
  }

  // MARK: A notification pressed

  // In the foreground too (a check that ended as the app came back): shown
  // as anywhere else.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .list, .sound])
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let target = response.notification.request.content.userInfo["target"] as? String
    DispatchQueue.main.async {
      if let target = target, Self.targets.contains(target) {
        self.opening = target
        self.openTries = 0
        self.open()
      }
    }
    completionHandler()
  }

  // Its page, once the page shows its tabs (it may only be starting: the
  // press launched the app). Tried for 15 s at most.
  private func open() {
    guard let target = opening else { return }
    guard let page = webview, openTries < 30 else {
      opening = nil
      return
    }
    openTries += 1
    let script = """
      (() => {
        if (!document.querySelector('[data-native-bar]')) return false
        window.dispatchEvent(new CustomEvent('tafac:open-page', { detail: { id: '\(target)' } }))
        return true
      })()
      """
    page.evaluateJavaScript(script) { [weak self] result, _ in
      guard let self = self else { return }
      if result as? Bool == true {
        self.opening = nil
      } else {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.open() }
      }
    }
  }

  // MARK: Words

  private static func word(_ status: UNAuthorizationStatus) -> String {
    switch status {
    case .notDetermined: return "undetermined"
    case .denied: return "denied"
    default: return "granted"
    }
  }

  // With the system's background refresh switch (Réglages › Général ›
  // Actualisation en arrière-plan): off, no check ever runs.
  private static func answer(_ invoke: Invoke, permission: String) {
    DispatchQueue.main.async {
      let refresh: String
      switch UIApplication.shared.backgroundRefreshStatus {
      case .available: refresh = "available"
      case .denied: refresh = "denied"
      default: refresh = "restricted"
      }
      invoke.resolve(["permission": permission, "refresh": refresh])
    }
  }
}

@_cdecl("init_plugin_notifications")
func initPlugin() -> Plugin {
  return NotificationsPlugin()
}
