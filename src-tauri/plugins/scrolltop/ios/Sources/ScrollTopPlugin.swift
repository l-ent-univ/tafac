// A part of the page taken back to its top as UIKit takes a list there: for
// the status bar tapped, and for the selected tab pressed again
// (src/iosPageTop.js).
//
// WebKit gives the status bar's tap to the web view's own scroll view: the
// document. What scrolls by itself in the page (a sheet's content, the
// column on a wide screen, the mail's reader beside the list) stayed where
// it was. So the tap goes to the page (a `tafac:status-bar` event on
// window), which says what goes to its top (`scroll`, through the app:
// src-tauri/src/ios_chrome.rs). Each part of the page that scrolls by
// itself is a scroll view of WebKit's in the app, under the document's: the
// plugin finds it by its box and moves it as UIKit moves a list to its top.

import SwiftRs
import Tauri
import UIKit
import WebKit

struct ScrollArgs: Decodable {
  // The part's box in the web view, in points, as the page measures it, and
  // its content's height; none: the document.
  let x: Double?
  let y: Double?
  let width: Double?
  let height: Double?
  let contentHeight: Double?
}

// The web view's scroll view asks its delegate whether the status bar's tap
// may take it to its top. WebKit keeps its own delegate and asks this one
// too, whose answer stands. Anything else this one is asked goes to a
// delegate set before it, if any.
class StatusBarTap: NSObject, UIScrollViewDelegate {
  weak var previous: UIScrollViewDelegate?
  let tapped: () -> Void

  init(previous: UIScrollViewDelegate?, tapped: @escaping () -> Void) {
    self.previous = previous
    self.tapped = tapped
  }

  // The page moves what it shows itself.
  func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool {
    tapped()
    return false
  }

  override func responds(to selector: Selector!) -> Bool {
    return super.responds(to: selector) || previous?.responds(to: selector) == true
  }

  override func forwardingTarget(for selector: Selector!) -> Any? {
    return previous?.responds(to: selector) == true ? previous : nil
  }
}

class ScrollTopPlugin: Plugin {
  private weak var webview: WKWebView?
  // The scroll view holds its delegate weakly.
  private var tap: StatusBarTap?

  // A box's size and its content's height are the page's measure, to the
  // point; a scroll view whose box is that far off isn't that part.
  private static let slack: CGFloat = 2

  override func load(webview: WKWebView) {
    self.webview = webview
    let scroller = webview.scrollView
    let tap = StatusBarTap(previous: scroller.delegate) { [weak webview] in
      webview?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('tafac:status-bar'))", completionHandler: nil)
    }
    self.tap = tap
    scroller.delegate = tap
  }

  @objc public func scroll(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ScrollArgs.self)
    DispatchQueue.main.async {
      guard let scroller = self.find(args) else {
        invoke.resolve(["found": false])
        return
      }
      // UIKit's own move to the top, as a list's at the status bar's tap.
      let top = CGPoint(x: scroller.contentOffset.x, y: -scroller.adjustedContentInset.top)
      if scroller.contentOffset.y > top.y {
        scroller.setContentOffset(top, animated: true)
      }
      invoke.resolve(["found": true])
    }
  }

  private func find(_ args: ScrollArgs) -> UIScrollView? {
    guard let webview = webview else { return nil }
    guard let x = args.x, let y = args.y, let width = args.width, let height = args.height else {
      return webview.scrollView
    }
    let scale = webview.scrollView.zoomScale
    let box = CGRect(x: x * scale, y: y * scale, width: width * scale, height: height * scale)
    let contentHeight = args.contentHeight.map { CGFloat($0) * scale }

    // The part's scroll view: of its size and its content's height, the
    // nearest to its place (the page's box and the app's may be a few
    // points apart where the document is pulled past its end).
    var best: (scroller: UIScrollView, distance: CGFloat)?
    for scroller in innerScrollers(of: webview.scrollView) {
      guard scroller.window != nil, !scroller.isHidden else { continue }
      let frame = scroller.convert(scroller.bounds, to: webview)
      guard abs(frame.width - box.width) <= Self.slack, abs(frame.height - box.height) <= Self.slack else { continue }
      if let contentHeight = contentHeight, abs(scroller.contentSize.height - contentHeight) > Self.slack { continue }
      let distance = hypot(frame.minX - box.minX, frame.minY - box.minY)
      if distance < best?.distance ?? .infinity {
        best = (scroller, distance)
      }
    }
    return best?.scroller
  }

  private func innerScrollers(of view: UIView) -> [UIScrollView] {
    return view.subviews.flatMap { subview -> [UIScrollView] in
      let inner = innerScrollers(of: subview)
      guard let scroller = subview as? UIScrollView else { return inner }
      return [scroller] + inner
    }
  }
}

@_cdecl("init_plugin_scrolltop")
func initPlugin() -> Plugin {
  return ScrollTopPlugin()
}
