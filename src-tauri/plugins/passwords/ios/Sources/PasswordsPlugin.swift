// A login the university accepted, offered to the system to save for
// tafac.fr (src-tauri/src/bridge.rs, ios.rs): the system's own question,
// as after a form in Safari, and Passwords then has it for the QuickType bar
// of the app's sign-in and of tafac.fr.
//
// The system offers to save nothing typed in a web view, whatever the
// page's autocomplete says (Apple, WWDC 2018 « Automatic Strong Passwords
// and Security Code AutoFill »): the app has to ask. Apple lets it only for
// a domain that names the app back: the app's entitlement lists
// webcredentials:tafac.fr, and tafac.fr's
// /.well-known/apple-app-site-association lists the app (APPLE_APP_IDS).
// Without that, the system refuses and nothing shows.
//
// The password is handed to the system and kept nowhere here; only the
// error's domain and code are logged.

import AuthenticationServices
import Security
import SwiftRs
import Tauri
import UIKit
import WebKit

struct OfferArgs: Decodable {
  let username: String
  let password: String
  let title: String?
}

// The site the logins are saved for, as Safari saves the ones typed on it.
private let domain = "tafac.fr"

class PasswordsPlugin: Plugin {
  private weak var webview: WKWebView?

  override func load(webview: WKWebView) {
    self.webview = webview
  }

  @objc public func offer(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(OfferArgs.self)
    // The app waits for this answer, not for the student's.
    invoke.resolve()
    DispatchQueue.main.async {
      if #available(iOS 26.2, *) {
        guard let window = self.webview?.window ?? self.manager.viewController?.view.window else { return }
        Task { @MainActor in
          do {
            // The system asks the student, as after a form in Safari. The
            // title names the university, where a password manager shows
            // one.
            try await ASCredentialDataManager().save(
              password: ASPasswordCredential(user: args.username, password: args.password),
              for: ASAutoFillURLScope(host: domain),
              title: args.title,
              anchor: window)
          } catch {
            let error = error as NSError
            Logger.error("[tafac] password not offered for \(domain): \(error.domain) \(error.code)")
          }
        }
      } else {
        // Before iOS 26.2: the older call for the same (deprecated since),
        // without a title.
        SecAddSharedWebCredential(domain as CFString, args.username as CFString, args.password as CFString) { error in
          if let error = error {
            let error = error as Error as NSError
            Logger.error("[tafac] password not offered for \(domain): \(error.domain) \(error.code)")
          }
        }
      }
    }
  }
}

@_cdecl("init_plugin_passwords")
func initPlugin() -> Plugin {
  return PasswordsPlugin()
}
