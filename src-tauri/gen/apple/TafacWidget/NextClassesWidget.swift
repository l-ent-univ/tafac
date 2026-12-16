// The « Prochains cours » widget: its timeline and its sizes.
//
// The timeline is the saved classes (Snapshot.swift) seen at each time
// what it shows changes by itself (a class starting or ending, midnight,
// the classes growing old, the end of the window the app saw), so « next »
// moves on as classes pass without the app running. The app asks for a new
// one whenever it saves fresh classes (plugins/widget).

import SwiftUI
import WidgetKit

struct ClassesEntry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
}

struct ClassesProvider: TimelineProvider {
  func placeholder(in context: Context) -> ClassesEntry {
    ClassesEntry(date: .now, snapshot: .sample(at: .now))
  }

  // The gallery shows a sample day when nothing is saved yet.
  func getSnapshot(in context: Context, completion: @escaping (ClassesEntry) -> Void) {
    let saved = Snapshot.read()
    completion(ClassesEntry(date: .now, snapshot: saved ?? (context.isPreview ? .sample(at: .now) : nil)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ClassesEntry>) -> Void) {
    let now = Date.now
    guard let snapshot = Snapshot.read() else {
      // Nothing until the app saves some: it asks for a new timeline then.
      completion(Timeline(entries: [ClassesEntry(date: now, snapshot: nil)], policy: .never))
      return
    }
    let changes = snapshot.changes(after: now)
    let entries = [ClassesEntry(date: now, snapshot: snapshot)] + changes.map { ClassesEntry(date: $0, snapshot: snapshot) }
    // Past the last change, read the file again.
    completion(Timeline(entries: entries, policy: changes.last.map { .after($0) } ?? .never))
  }
}

struct NextClassesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: widgetKind, provider: ClassesProvider()) { entry in
      EntryView(entry: entry)
    }
    .configurationDisplayName("Prochains cours")
    .description("Le prochain cours, son heure et sa salle")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
  }
}

private struct EntryView: View {
  let entry: ClassesEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    NextClassesView(snapshot: entry.snapshot, family: family, now: entry.date)
      .containerBackground(for: .widget) {
        if family == .systemSmall || family == .systemMedium {
          CardBackground(snapshot: entry.snapshot, family: family, now: entry.date)
        }
      }
  }
}

@main
struct TafacWidgets: WidgetBundle {
  var body: some Widget {
    NextClassesWidget()
  }
}

#Preview("Petit", as: .systemSmall) {
  NextClassesWidget()
} timeline: {
  ClassesEntry(date: .now, snapshot: .sample(at: .now))
  ClassesEntry(date: .now, snapshot: nil)
}

#Preview("Moyen", as: .systemMedium) {
  NextClassesWidget()
} timeline: {
  ClassesEntry(date: .now, snapshot: .sample(at: .now))
}

#Preview("Écran verrouillé", as: .accessoryRectangular) {
  NextClassesWidget()
} timeline: {
  ClassesEntry(date: .now, snapshot: .sample(at: .now))
}
