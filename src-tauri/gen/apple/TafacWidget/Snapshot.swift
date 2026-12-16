// What the « Prochains cours » widget knows: the file the app writes into
// the App Group's folder each time the page has fresh classes
// (src-tauri/src/ios_widget.rs, plugins/widget), and what it shows of it at
// a given time. The group and the file's name are the plugin's too: keep
// them in step.
//
// Nothing here asks anything: the widget shows what the app last saw, and
// moves on by itself as classes pass (NextClassesWidget.swift, `moments`).

import Foundation

let widgetAppGroup = "group.fr.tafac.ios"
let widgetFileName = "next-classes.json"
let widgetKind = "fr.tafac.ios.next-classes"

struct Lesson: Decodable, Hashable {
  let start: Date
  let end: Date
  let title: String
  let room: String?
  // "#rrggbb", the course's colour in each theme (src/eventAccents.js).
  let accent: String
  let accentDark: String
}

struct Snapshot: Decodable {
  let version: Int
  let loadedAt: Date
  // The end of the window the page asked the planning for: past it the
  // widget knows nothing.
  let through: Date
  let classes: [Lesson]

  static func read() -> Snapshot? {
    guard
      let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: widgetAppGroup),
      let data = try? Data(contentsOf: folder.appendingPathComponent(widgetFileName))
    else { return nil }
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .secondsSince1970
    guard let snapshot = try? decoder.decode(Snapshot.self, from: data), snapshot.version == 1 else { return nil }
    return snapshot
  }
}

// What the widget shows at one time.
enum Moment: Equatable {
  // Nothing saved: signed out, or the page never had the classes.
  case unknown
  // Past the window the app saw: it has to look again.
  case outdated
  // No class to come in the window; its last day.
  case free(until: Date)
  // The next day with classes, and those of it still to come.
  case day(Day)
}

struct Day: Equatable {
  let date: Date
  let isToday: Bool
  let isTomorrow: Bool
  let classes: [Lesson]
  // The class under way, if any (the first of `classes`).
  let current: Lesson?
  // The first class of a later day, for what room is left under the day's.
  let later: Later?
}

struct Later: Equatable {
  let lesson: Lesson
  let day: Day.Label
}

extension Day {
  // What a day is called from today: « Aujourd’hui », « Demain », a date.
  struct Label: Equatable {
    let date: Date
    let isToday: Bool
    let isTomorrow: Bool
  }

  var label: Label { Label(date: date, isToday: isToday, isTomorrow: isTomorrow) }
}

// Saved more than this ago, the widget says when: rooms move.
let staleAfter: TimeInterval = 24 * 60 * 60

extension Snapshot {
  // As the page's « Prochains cours » picks its day (src/nextClassesDay.js):
  // today while one of its classes isn't over, else the first later day
  // with classes.
  func moment(at now: Date, calendar: Calendar = .current) -> Moment {
    if now >= through { return .outdated }
    let upcoming = classes.filter { $0.end > now }.sorted { ($0.start, $0.end) < ($1.start, $1.end) }
    guard let first = upcoming.first else {
      return .free(until: calendar.date(byAdding: .day, value: -1, to: through) ?? through)
    }
    let today = calendar.startOfDay(for: now)
    let tomorrow = calendar.date(byAdding: .day, value: 1, to: today)
    func label(_ lesson: Lesson) -> Day.Label {
      let date = calendar.startOfDay(for: lesson.start)
      return Day.Label(date: date, isToday: date == today, isTomorrow: date == tomorrow)
    }
    let ofDay = upcoming.filter { calendar.isDate($0.start, inSameDayAs: first.start) }
    let day = label(first)
    let later = upcoming.first { !calendar.isDate($0.start, inSameDayAs: first.start) }
    return .day(Day(
      date: day.date,
      isToday: day.isToday,
      isTomorrow: day.isTomorrow,
      classes: ofDay,
      current: first.start <= now ? first : nil,
      later: later.map { Later(lesson: $0, day: label($0)) }
    ))
  }

  func isStale(at now: Date) -> Bool {
    now.timeIntervalSince(loadedAt) > staleAfter
  }

  // When what the widget shows changes by itself: a class starting or
  // ending, midnight (« Demain » becomes « Aujourd’hui »), the saved
  // classes growing old, the window's end. Sorted, after `now`.
  func changes(after now: Date, calendar: Calendar = .current, most: Int = 80) -> [Date] {
    var times = Set<Date>()
    for lesson in classes where lesson.end > now {
      times.insert(lesson.start)
      times.insert(lesson.end)
    }
    var midnight = calendar.startOfDay(for: now)
    while let next = calendar.date(byAdding: .day, value: 1, to: midnight), next <= through {
      times.insert(next)
      midnight = next
    }
    times.insert(through)
    times.insert(loadedAt.addingTimeInterval(staleAfter))
    return Array(times.filter { $0 > now && $0 <= through }.sorted().prefix(most))
  }
}

private func < (left: (Date, Date), right: (Date, Date)) -> Bool {
  left.0 != right.0 ? left.0 < right.0 : left.1 < right.1
}

// « 8h », « 16h30 »: the page's notation.
func hourText(_ date: Date, calendar: Calendar = .current) -> String {
  let parts = calendar.dateComponents([.hour, .minute], from: date)
  let minute = parts.minute ?? 0
  return minute == 0 ? "\(parts.hour ?? 0)h" : String(format: "%dh%02d", parts.hour ?? 0, minute)
}

private let dayFormatter: DateFormatter = {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "fr_FR")
  formatter.setLocalizedDateFormatFromTemplate("EEEEdMMMM")
  return formatter
}()

private let shortDayFormatter: DateFormatter = {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "fr_FR")
  formatter.setLocalizedDateFormatFromTemplate("EEEdMMM")
  return formatter
}()

private func capitalized(_ text: String) -> String {
  text.prefix(1).uppercased(with: Locale(identifier: "fr_FR")) + text.dropFirst()
}

// « Aujourd’hui », « Demain », then « Lundi 2 novembre » (`short`:
// « Lun. 2 nov. »), as the page's card says it.
func dayText(_ day: Day.Label, short: Bool = false) -> String {
  if day.isToday { return "Aujourd’hui" }
  if day.isTomorrow { return "Demain" }
  return capitalized((short ? shortDayFormatter : dayFormatter).string(from: day.date))
}

func dayText(_ day: Day, short: Bool = false) -> String {
  dayText(day.label, short: short)
}

// « 19 déc. »
func dateText(_ date: Date) -> String {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "fr_FR")
  formatter.setLocalizedDateFormatFromTemplate("dMMM")
  return formatter.string(from: date)
}

// When the classes shown were saved: « hier », « le 27 nov. ».
func savedText(_ date: Date, now: Date, calendar: Calendar = .current) -> String {
  if calendar.date(byAdding: .day, value: -1, to: calendar.startOfDay(for: now)) == calendar.startOfDay(for: date) {
    return "hier"
  }
  return "le \(dateText(date))"
}

private let weekdayFormatter: DateFormatter = {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "fr_FR")
  formatter.setLocalizedDateFormatFromTemplate("EEEd")
  return formatter
}()

// The narrowest: « Demain », « Lun. 7 ».
func weekdayText(_ day: Day.Label) -> String {
  if day.isToday { return "Aujourd’hui" }
  if day.isTomorrow { return "Demain" }
  return capitalized(weekdayFormatter.string(from: day.date))
}
