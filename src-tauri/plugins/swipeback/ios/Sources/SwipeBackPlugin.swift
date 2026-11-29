// The swipe from the screen's left edge that leaves a view for the one it
// was opened from, as a navigation controller's does: the view follows the
// finger with its shadow, the one it came from slides in under it, a
// little behind and in the shade; let go past the middle or with speed it
// goes, otherwise it springs back.
//
// The page is one web view, so the two views can't both be live. As the
// finger starts, the app takes a picture of the view shown and lays it
// over the page; the page then shows what the view came from in its
// place (src/iosSwipeBack.js), live, under the picture. The motion is the
// app's, on the finger's own frames: the page only changes what it shows,
// twice at most (that view, then the step back or the view again).
//
// The page says whether a swipe can start (`enabled`, through the app:
// src-tauri/src/ios_chrome.rs) and when what it now shows is drawn
// (`ready`, the mark of that frame: its theme colour, src/iosFrameMark.js).
// Until then the page under the picture is the view's own frame, so it is
// covered in the page's colour.

import SwiftRs
import Tauri
import UIKit
import WebKit

struct SwipeBackArgs: Decodable {
  let enabled: Bool?
  // "#rrggbb": the mark of the page's frame that shows what was asked; ""
  // where the page couldn't mark it.
  let ready: String?
  // The step that frame answers: "began" or "cancelled".
  let phase: String?
  // There was no view to leave after all.
  let refused: Bool?
}

class SwipeBackPlugin: Plugin, UIGestureRecognizerDelegate {
  private weak var webview: WKWebView?
  private var edge: UIScreenEdgePanGestureRecognizer?
  private var enabled = false

  private enum Phase {
    case idle
    // The finger is on it.
    case tracking
    // Let go: on its way out, or back in place.
    case leaving
    case staying
  }

  private var phase = Phase.idle
  // Over the web view, in this order: the page's colour until its new
  // frame is drawn, the shade over the view coming in, the picture of the
  // view leaving.
  private var cover: UIView?
  private var shade: UIView?
  private var picture: UIView?
  private var animator: UIViewPropertyAnimator?
  // The page has drawn the view put back (a swipe let go of), and the
  // picture has come back over it: both, and the picture goes.
  private var stayDrawn = false
  private var stayPlaced = false

  // The marks of the page's last frames, and what waits for one.
  private var marks: [String] = []
  private var waiting: (mark: String, then: () -> Void)?
  private var marking: NSKeyValueObservation?

  // As UIKit's: the view coming in starts a third of the width behind, under
  // a shade that lifts as it comes.
  private static let behind: CGFloat = 0.3
  private static let shadeAlpha: CGFloat = 0.1
  // Let go with this speed (points a second) it goes, or comes back.
  private static let flick: CGFloat = 500
  // What a page that doesn't answer is waited for.
  private static let longestWait: TimeInterval = 0.5

  override func load(webview: WKWebView) {
    self.webview = webview
    let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(swiped(_:)))
    edge.edges = .left
    edge.delegate = self
    edge.isEnabled = false
    webview.addGestureRecognizer(edge)
    self.edge = edge
    marking = webview.observe(\.themeColor) { [weak self] page, _ in
      guard let self = self, let mark = self.hex(page.themeColor) else { return }
      self.marks.append(mark)
      if self.marks.count > 16 { self.marks.removeFirst() }
      if mark == self.waiting?.mark { self.endWait() }
    }
  }

  @objc public func update(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(SwipeBackArgs.self)
    DispatchQueue.main.async {
      if let enabled = args.enabled {
        self.enabled = enabled
        // A swipe under way goes on: the page answers for it.
        if self.phase == .idle { self.edge?.isEnabled = enabled }
      }
      if args.refused == true {
        self.refused()
      }
      if let mark = args.ready {
        self.drawn(mark, phase: args.phase)
      }
    }
    invoke.resolve()
  }

  // MARK: The finger

  // Only along the edge, and only one swipe at a time.
  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    return enabled && phase == .idle && webview?.superview != nil
  }

  // What scrolls in the page (the page itself, a wide table in a mail, a
  // row of pills) waits for the swipe to fail: a touch that doesn't start
  // on the edge fails it at once.
  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool {
    guard let page = webview, let view = other.view else { return false }
    return other is UIPanGestureRecognizer && view.isDescendant(of: page)
  }

  @objc private func swiped(_ recognizer: UIScreenEdgePanGestureRecognizer) {
    guard let page = webview else { return }
    let width = max(page.bounds.width, 1)
    let moved = recognizer.translation(in: page).x
    switch recognizer.state {
    case .began:
      guard start(page) else {
        recognizer.isEnabled = false
        recognizer.isEnabled = enabled
        return
      }
      place(min(max(moved / width, 0), 1))
    case .changed:
      guard phase == .tracking else { return }
      place(min(max(moved / width, 0), 1))
    case .ended:
      guard phase == .tracking else { return }
      let speed = recognizer.velocity(in: page).x
      let progress = min(max(moved / width, 0), 1)
      let goes = speed > SwipeBackPlugin.flick || (progress > 0.5 && speed > -SwipeBackPlugin.flick)
      finish(goes: goes, speed: speed)
    case .cancelled, .failed:
      guard phase == .tracking else { return }
      finish(goes: false, speed: 0)
    default:
      break
    }
  }

  // The picture of the view as it is, over the page; the page is asked to
  // show what the view came from under it.
  private func start(_ page: WKWebView) -> Bool {
    guard let holder = page.superview, let picture = page.snapshotView(afterScreenUpdates: false) else { return false }
    picture.frame = page.frame
    // Its shadow on the page coming in, along its left edge.
    picture.layer.shadowColor = UIColor.black.cgColor
    picture.layer.shadowOpacity = 0.22
    picture.layer.shadowRadius = 9
    picture.layer.shadowOffset = CGSize(width: -2, height: 0)
    picture.layer.shadowPath = UIBezierPath(rect: picture.bounds).cgPath
    let shade = UIView(frame: page.frame)
    shade.backgroundColor = .black
    shade.isUserInteractionEnabled = false
    let cover = UIView(frame: page.frame)
    cover.backgroundColor = holder.backgroundColor ?? .systemBackground
    cover.isUserInteractionEnabled = false
    holder.insertSubview(picture, aboveSubview: page)
    holder.insertSubview(shade, aboveSubview: page)
    holder.insertSubview(cover, aboveSubview: page)
    self.picture = picture
    self.shade = shade
    self.cover = cover
    phase = .tracking
    stayDrawn = false
    stayPlaced = false
    tell("began")
    // A page that never says it drew: the cover goes anyway.
    DispatchQueue.main.asyncAfter(deadline: .now() + SwipeBackPlugin.longestWait) { [weak self, weak cover] in
      guard let self = self, let cover = cover, cover === self.cover else { return }
      self.uncover()
    }
    return true
  }

  // Everything where `progress` (0: the view in place, 1: gone) puts it.
  private func place(_ progress: CGFloat) {
    guard let page = webview else { return }
    let width = page.bounds.width
    picture?.transform = CGAffineTransform(translationX: progress * width, y: 0)
    let under = CGAffineTransform(translationX: -SwipeBackPlugin.behind * width * (1 - progress), y: 0)
    page.transform = under
    cover?.transform = under
    shade?.alpha = SwipeBackPlugin.shadeAlpha * (1 - progress)
  }

  // Let go: the rest of the way, on a spring that takes the finger's
  // speed, without overshoot (a critically damped one, as UIKit's).
  private func finish(goes: Bool, speed: CGFloat) {
    guard let page = webview, let picture = picture else { return }
    let width = max(page.bounds.width, 1)
    let at = picture.transform.tx / width
    let distance = goes ? 1 - at : at
    let relative = distance > 0.01 ? (goes ? speed : -speed) / (distance * width) : 0
    phase = goes ? .leaving : .staying
    tell(goes ? "ended" : "cancelled")
    let spring = UISpringTimingParameters(
      dampingRatio: 1, initialVelocity: CGVector(dx: min(max(relative, 0), 30), dy: 0))
    let animator = UIViewPropertyAnimator(duration: goes ? 0.34 : 0.3, timingParameters: spring)
    animator.addAnimations { self.place(goes ? 1 : 0) }
    animator.addCompletion { [weak self] _ in
      guard let self = self else { return }
      self.animator = nil
      if goes {
        // What the view came from is the page now, in place: done, once
        // it is uncovered (the page's frame, or its time).
        if self.cover == nil { self.clear() }
      } else {
        self.stayPlaced = true
        self.settleStay()
      }
    }
    self.animator = animator
    animator.startAnimation()
    if !goes {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.3 + SwipeBackPlugin.longestWait) { [weak self] in
        guard let self = self, self.phase == .staying else { return }
        self.stayDrawn = true
        self.settleStay()
      }
    }
  }

  // MARK: The page's answers

  private func drawn(_ mark: String, phase step: String?) {
    let then: () -> Void
    switch step {
    case "began":
      guard phase == .tracking || phase == .leaving || phase == .staying, cover != nil else { return }
      then = { [weak self] in self?.uncover() }
    case "cancelled":
      guard phase == .staying else { return }
      then = { [weak self] in
        self?.stayDrawn = true
        self?.settleStay()
      }
    default:
      return
    }
    // At once if that frame is on screen already, or carries no mark.
    if mark.isEmpty || marks.contains(mark) || hex(webview?.themeColor) == mark {
      then()
      return
    }
    endWait()
    waiting = (mark, then)
    DispatchQueue.main.asyncAfter(deadline: .now() + SwipeBackPlugin.longestWait) { [weak self] in
      if self?.waiting?.mark == mark { self?.endWait() }
    }
  }

  private func endWait() {
    let then = waiting?.then
    waiting = nil
    then?()
  }

  // No view to leave after all: the picture goes back, and the page under
  // it never changed.
  private func refused() {
    guard phase == .tracking else { return }
    stayDrawn = true
    edge?.isEnabled = false
    edge?.isEnabled = enabled
    if phase == .tracking { finish(goes: false, speed: 0) }
  }

  // The page under the picture is what the view came from: shown, in a
  // blink rather than at once (a finger already some way in).
  private func uncover() {
    guard let cover = cover else { return }
    self.cover = nil
    UIView.animate(withDuration: 0.12, delay: 0, options: [.curveEaseOut, .beginFromCurrentState]) {
      cover.alpha = 0
    } completion: { [weak self] _ in
      cover.removeFromSuperview()
      if self?.phase == .leaving && self?.animator == nil { self?.clear() }
    }
  }

  // Back in place over the view put back, once the page has drawn it.
  private func settleStay() {
    guard phase == .staying, stayDrawn, stayPlaced else { return }
    clear()
  }

  private func clear() {
    animator?.stopAnimation(true)
    animator = nil
    waiting = nil
    webview?.transform = .identity
    for view in [picture, shade, cover] { view?.removeFromSuperview() }
    picture = nil
    shade = nil
    cover = nil
    phase = .idle
    edge?.isEnabled = enabled
  }

  private func tell(_ step: String) {
    guard let data = try? JSONEncoder().encode(["phase": step]),
      let detail = String(data: data, encoding: .utf8)
    else { return }
    webview?.evaluateJavaScript(
      "window.dispatchEvent(new CustomEvent('tafac:swipe-back', { detail: \(detail) }))", completionHandler: nil)
  }

  // "#rrggbb", as the page writes its theme colour.
  private func hex(_ color: UIColor?) -> String? {
    guard let color = color else { return nil }
    var red: CGFloat = 0
    var green: CGFloat = 0
    var blue: CGFloat = 0
    var alpha: CGFloat = 0
    guard color.getRed(&red, green: &green, blue: &blue, alpha: &alpha) else { return nil }
    let channel = { (value: CGFloat) in Int((min(max(value, 0), 1) * 255).rounded()) }
    return String(format: "#%02x%02x%02x", channel(red), channel(green), channel(blue))
  }
}

@_cdecl("init_plugin_swipeback")
func initPlugin() -> Plugin {
  return SwipeBackPlugin()
}
