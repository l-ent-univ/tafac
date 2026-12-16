// The classes of the home screen's « Prochains cours » widget
// (gen/apple/TafacWidget), as the app made them (src-tauri/src/ios_widget.rs):
// written into the App Group's folder the app shares with its extension,
// then WidgetKit asked to draw the widget again. Removed on sign-out.
//
// The group and the file's name are the extension's too
// (TafacWidget/Snapshot.swift): keep them in step.

import SwiftRs
import Tauri
import UIKit
import WebKit
import WidgetKit

private let appGroup = "group.fr.tafac.ios"
private let fileName = "next-classes.json"
private let widgetKind = "fr.tafac.ios.next-classes"

struct SaveArgs: Decodable {
  let json: String
}

class WidgetPlugin: Plugin {
  private var file: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent(fileName)
  }

  @objc public func save(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(SaveArgs.self)
    // No group: the app was signed without it (docs/IOS.md, « Widget »).
    guard let file = file else {
      invoke.reject("no App Group container")
      return
    }
    do {
      try Data(args.json.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    } catch {
      invoke.reject("could not write the widget's file: \(error.localizedDescription)")
      return
    }
    WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
    invoke.resolve()
  }

  @objc public func clear(_ invoke: Invoke) {
    if let file = file, FileManager.default.fileExists(atPath: file.path) {
      try? FileManager.default.removeItem(at: file)
      WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
    }
    invoke.resolve()
  }
}

@_cdecl("init_plugin_widget")
func initPlugin() -> Plugin {
  return WidgetPlugin()
}
