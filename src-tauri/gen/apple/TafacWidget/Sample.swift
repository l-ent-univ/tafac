// A day of classes for the widget gallery and the previews.

import Foundation

extension Snapshot {
  // A day as the demo account's (src/demoAccount.js), for the gallery and
  // the previews: the colours are the planning's first three.
  static func sample(at now: Date, calendar: Calendar = .current) -> Snapshot {
    let today = calendar.startOfDay(for: now)
    func at(_ hour: Int, _ minute: Int = 0, day: Int = 0) -> Date {
      calendar.date(byAdding: DateComponents(day: day, hour: hour, minute: minute), to: today) ?? now
    }
    let day = calendar.component(.hour, from: now) >= 15 ? 1 : 0
    return Snapshot(
      version: 1,
      loadedAt: now,
      through: at(0, day: 21),
      classes: [
        Lesson(start: at(9, day: day), end: at(11, day: day), title: "R5.07 Stratégie de communication", room: "B03 - Salle Atelier", accent: "#0095D6", accentDark: "#1CA4E6"),
        Lesson(start: at(11, 15, day: day), end: at(12, 45, day: day), title: "R5.02 Anglais", room: "B12 - Langues", accent: "#E84646", accentDark: "#E84646"),
        Lesson(start: at(14, day: day), end: at(16, day: day), title: "R5.12 Communication interne", room: "B04 - TD 1", accent: "#00B3A4", accentDark: "#00B3A4"),
      ]
    )
  }
}
