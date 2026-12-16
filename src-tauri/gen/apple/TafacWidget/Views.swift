// « Prochains cours » on the home screen and the lock screen: the sibling
// of « Accueil »'s card (src/components/WidgetNextClasses.jsx). The same
// day picked, the same « 8h30 » hours, each class wearing its course's
// colour as the planning draws it: a wash over a white card, a bar beside
// its title, the room under it.
//
//   small        the next class: its day, its hour large, its title, its
//                room, the card washed in its colour
//   medium       the card itself: its title row, then the day's classes,
//                each its hours beside a tile of its colour
//   rectangular  the lock screen's: hour, title, room, in the system's ink
//   inline       one line over the clock: hour and title
//
// The views take the family and the time they're drawn for, so that a
// preview or a render of them needs no WidgetKit timeline.

import SwiftUI
import WidgetKit

struct NextClassesView: View {
  let snapshot: Snapshot?
  let family: WidgetFamily
  let now: Date

  @Environment(\.colorScheme) private var scheme

  private var moment: Moment { snapshot?.moment(at: now) ?? .unknown }
  // When the classes shown were saved, once that's old enough to say.
  private var savedNote: String? {
    guard let snapshot, case .day = moment, snapshot.isStale(at: now) else { return nil }
    return "Mis à jour \(savedText(snapshot.loadedAt, now: now))"
  }

  var body: some View {
    let palette = Palette(dark: scheme == .dark)
    switch family {
    case .accessoryRectangular:
      LockRectangular(moment: moment)
    case .accessoryInline:
      LockInline(moment: moment)
    case .systemMedium:
      MediumCard(moment: moment, savedNote: savedNote, palette: palette)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    default:
      // A card of a fixed size: past this, nothing fits but the hour.
      SmallCard(moment: moment, savedNote: savedNote, palette: palette)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }
  }
}

// The card's ground: white (the night's grey), washed in the colour of the
// class the small widget shows.
struct CardBackground: View {
  let snapshot: Snapshot?
  let family: WidgetFamily
  let now: Date

  @Environment(\.colorScheme) private var scheme
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    let palette = Palette(dark: scheme == .dark)
    ZStack {
      palette.card
      // Not on a tinted or clear home screen: the system draws the ground.
      if renderingMode == .fullColor, family == .systemSmall, case .day(let day)? = snapshot?.moment(at: now), let lesson = day.classes.first {
        palette.wash(lesson, reach: 0.78)
      }
    }
  }
}

// MARK: - Pieces

// « Accueil »'s calendar, the card's own icon. On a tinted or clear home
// screen, where a picture turns into a flat silhouette, the system's in
// its tint.
private struct CalendarIcon: View {
  var size: CGFloat = 18
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    Group {
      if renderingMode == .fullColor {
        Image("Calendar")
          .resizable()
          .interpolation(.high)
      } else {
        Image(systemName: "calendar")
          .resizable()
          .scaledToFit()
          .fontWeight(.semibold)
          .padding(size * 0.08)
          .widgetAccentable()
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

private struct AccentBar: View {
  let lesson: Lesson
  let palette: Palette
  var width: CGFloat = 4

  var body: some View {
    Capsule(style: .continuous)
      .fill(palette.bar(lesson))
      .frame(width: width)
      .widgetAccentable()
  }
}

private struct RoomLabel: View {
  let room: String
  let palette: Palette
  var size: CGFloat = 13

  var body: some View {
    HStack(spacing: 3) {
      Image(systemName: "mappin")
        .font(.system(size: size * 0.82, weight: .medium))
        .accessibilityHidden(true)
      Text(room)
        .font(Face.text(size, relativeTo: .footnote))
        .lineLimit(1)
    }
    // What a class is read for: ink at 70 % by day (50 % reads under 4.5:1
    // on white), muted by night.
    .foregroundStyle(palette.dark ? palette.inkMuted : palette.inkSecondary)
  }
}

private func hours(_ lesson: Lesson) -> String {
  lesson.end > lesson.start ? "\(hourText(lesson.start)) – \(hourText(lesson.end))" : hourText(lesson.start)
}

// For VoiceOver: the class as one sentence.
private func spoken(_ lesson: Lesson, day: Day) -> String {
  spoken(lesson, on: day.label, underWay: day.current == lesson)
}

private func spoken(_ lesson: Lesson, on day: Day.Label, underWay: Bool = false) -> String {
  var parts = [underWay ? "En cours" : dayText(day), hours(lesson), lesson.title]
  if let room = lesson.room { parts.append("salle \(room)") }
  return parts.joined(separator: ", ")
}

// A state with no class to show, as the card's (WidgetListStatus): what it
// is, then a line of muted text.
private struct StatusBlock: View {
  let title: String
  let detail: String?
  let palette: Palette
  var titleSize: CGFloat = 15

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title)
        .font(Face.text(titleSize, .semibold, relativeTo: .headline))
        .foregroundStyle(palette.ink)
      if let detail {
        Text(detail)
          .font(Face.text(13, relativeTo: .footnote))
          .foregroundStyle(palette.dark ? palette.inkMuted : palette.inkSecondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct Status {
  let title: String
  let detail: String

  init?(_ moment: Moment) {
    switch moment {
    case .day:
      return nil
    case .unknown:
      title = "Aucun cours enregistré"
      detail = "Disponibles après la connexion à Tafac"
    case .outdated:
      title = "Cours à actualiser"
      detail = "Mis à jour à l’ouverture de Tafac"
    case .free(let until):
      title = "Aucun cours à venir"
      detail = "Rien de prévu jusqu’au \(dateText(until))"
    }
  }
}

// MARK: - Small

private struct SmallCard: View {
  let moment: Moment
  let savedNote: String?
  let palette: Palette

  var body: some View {
    if case .day(let day) = moment, let lesson = day.classes.first {
      // The day at the top, the class at the bottom: the room left between.
      VStack(alignment: .leading, spacing: 0) {
        header(day: day, lesson: lesson)
        Spacer(minLength: 4)
        hour(lesson)
          .padding(.bottom, 5)
        HStack(alignment: .top, spacing: 7) {
          AccentBar(lesson: lesson, palette: palette)
          VStack(alignment: .leading, spacing: 3) {
            Text(lesson.title)
              .font(Face.text(14, .semibold, relativeTo: .subheadline))
              .foregroundStyle(palette.ink)
              .lineLimit(savedNote == nil ? 3 : 2)
            if let room = lesson.room {
              RoomLabel(room: room, palette: palette)
            }
          }
          .padding(.vertical, 1)
        }
        .fixedSize(horizontal: false, vertical: true)
        if let savedNote {
          Text(savedNote)
            .font(Face.text(11, relativeTo: .caption2))
            .foregroundStyle(palette.inkMuted)
            .lineLimit(1)
            .padding(.top, 6)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(spoken(lesson, day: day))
    } else if let status = Status(moment) {
      VStack(alignment: .leading, spacing: 0) {
        CalendarIcon(size: 26)
        Spacer(minLength: 8)
        StatusBlock(title: status.title, detail: status.detail, palette: palette)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
  }

  @ViewBuilder
  private func header(day: Day, lesson: Lesson) -> some View {
    HStack(spacing: 5) {
      CalendarIcon(size: 17)
      if day.current == lesson {
        Text("En cours")
          .font(Face.text(13, .semibold, relativeTo: .footnote))
          .foregroundStyle(palette.brand)
      } else {
        Text(dayText(day, short: true))
          .font(Face.text(13, .semibold, relativeTo: .footnote))
          .foregroundStyle(palette.inkSecondary)
      }
    }
    .lineLimit(1)
  }

  // The start large, its end beside it while there's room: the start is
  // never cut.
  private func hour(_ lesson: Lesson) -> some View {
    let start = Text(hourText(lesson.start))
      .font(Face.hour(30))
      .foregroundStyle(palette.ink)
    return ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        start
        if lesson.end > lesson.start {
          Text("– \(hourText(lesson.end))")
            .font(Face.text(14, relativeTo: .subheadline))
            .foregroundStyle(palette.inkMuted)
        }
      }
      start
    }
    .monospacedDigit()
    .lineLimit(1)
  }
}

// MARK: - Medium

private struct MediumCard: View {
  let moment: Moment
  let savedNote: String?
  let palette: Palette

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      header
      if case .day(let day) = moment {
        ClassRows(day: day, palette: palette)
      } else if let status = Status(moment) {
        // In the room left, as the card's.
        StatusBlock(title: status.title, detail: status.detail, palette: palette, titleSize: 16)
          .frame(maxHeight: .infinity, alignment: .center)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  // The card's title row: its icon, « Prochains cours » (when the classes
  // were saved, once that's old), the day.
  private var header: some View {
    HStack(spacing: 6) {
      CalendarIcon(size: 19)
      Text(savedNote ?? "Prochains cours")
        .font(Face.text(savedNote == nil ? 15 : 13, relativeTo: .subheadline))
        .foregroundStyle(palette.inkMuted)
        .lineLimit(1)
      Spacer(minLength: 4)
      if case .day(let day) = moment {
        Text(dayText(day, short: true))
          .font(Face.text(13, .semibold, relativeTo: .footnote))
          .foregroundStyle(palette.inkSecondary)
          .lineLimit(1)
      }
    }
  }
}

// The day's first two classes, each its hours beside its tile. A day with
// one left: then the next day's first, its day in place of its end.
private struct ClassRows: View {
  let day: Day
  let palette: Palette

  // Wide enough for « En cours » and « 11h15 » at the reader's text size.
  @ScaledMetric(relativeTo: .subheadline) private var timeColumn: CGFloat = 46
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    // A last class with nothing after it in the window takes the room
    // left, as the card's blocks grow to fill their cell.
    let alone = day.classes.count == 1 && day.later == nil
    VStack(spacing: 6) {
      ForEach(Array(day.classes.prefix(2)), id: \.self) { lesson in
        row(lesson, under: nil, spoken: spoken(lesson, day: day), tall: alone)
      }
      if day.classes.count == 1, let later = day.later {
        row(later.lesson, under: weekdayText(later.day), spoken: spoken(later.lesson, on: later.day), tall: false)
      }
    }
    .frame(maxHeight: .infinity, alignment: .top)
  }

  // `under`: what the time column says under the start, the end otherwise.
  private func row(_ lesson: Lesson, under: String?, spoken: String, tall: Bool) -> some View {
    HStack(spacing: 10) {
      VStack(spacing: 1) {
        Text(hourText(lesson.start))
          .font(Face.text(15, .semibold, relativeTo: .subheadline))
          .foregroundStyle(palette.ink)
        Text(under ?? hourText(lesson.end))
          .font(Face.text(12, relativeTo: .caption))
          .foregroundStyle(palette.inkMuted)
        if day.current == lesson {
          Text("En cours")
            .font(Face.text(11, .semibold, relativeTo: .caption2))
            .foregroundStyle(palette.brand)
        }
      }
      .monospacedDigit()
      .lineLimit(1)
      .minimumScaleFactor(0.75)
      .frame(width: timeColumn)

      HStack(spacing: 8) {
        AccentBar(lesson: lesson, palette: palette)
          .padding(.vertical, 2)
        VStack(alignment: .leading, spacing: 2) {
          Text(lesson.title)
            .font(Face.text(14, .semibold, relativeTo: .subheadline))
            .foregroundStyle(palette.ink)
            .lineLimit(tall ? 2 : 1)
          if let room = lesson.room {
            RoomLabel(room: room, palette: palette, size: 12)
          }
        }
        Spacer(minLength: 0)
      }
      .padding(.leading, 8)
      .padding(.trailing, 6)
      .padding(.vertical, 7)
      .frame(minHeight: 50, maxHeight: tall ? 104 : 50)
      .background(tile(lesson), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(spoken)
  }

  // On a tinted or clear home screen the course's colour isn't drawn: a
  // tile of the system's ink, its bar in the tint.
  private func tile(_ lesson: Lesson) -> AnyShapeStyle {
    renderingMode == .fullColor ? AnyShapeStyle(palette.tile(lesson)) : AnyShapeStyle(Color.primary.opacity(0.1))
  }
}

// MARK: - Lock screen

private struct LockRectangular: View {
  let moment: Moment

  var body: some View {
    if case .day(let day) = moment, let lesson = day.classes.first {
      VStack(alignment: .leading, spacing: 0) {
        // The longest that fits at the reader's text size: the lock screen
        // has no cap on it.
        let lines = headlines(lesson, day: day)
        ViewThatFits(in: .horizontal) {
          Text(lines.0)
          Text(lines.1)
          Text(lines.2)
        }
        .font(.system(.headline, design: .default).weight(.semibold))
        .monospacedDigit()
        .lineLimit(1)
        .widgetAccentable()
        Text(lesson.title)
          .font(.system(.body))
          .lineLimit(lesson.room == nil ? 2 : 1)
        if let room = lesson.room {
          Label {
            Text(room)
          } icon: {
            Image(systemName: "mappin")
          }
          .labelStyle(TightLabel())
          .font(.system(.body))
          .foregroundStyle(.secondary)
          .lineLimit(1)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(spoken(lesson, day: day))
    } else if let status = Status(moment) {
      // The detail goes first when both don't fit.
      ViewThatFits(in: .vertical) {
        VStack(alignment: .leading, spacing: 0) {
          Text(status.title)
            .font(.system(.headline))
            .widgetAccentable()
          Text(status.detail)
            .font(.system(.body))
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }
        Text(status.title)
          .font(.system(.headline))
          .lineLimit(2)
          .widgetAccentable()
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  // Longest first.
  private func headlines(_ lesson: Lesson, day: Day) -> (String, String, String) {
    let start = hourText(lesson.start)
    if day.current == lesson {
      return ("En cours · \(hours(lesson))", "En cours · \(start)", hours(lesson))
    }
    if day.isToday {
      return (hours(lesson), start, start)
    }
    return ("\(dayText(day, short: true)) · \(start)", "\(weekdayText(day.label)) · \(start)", start)
  }
}

private struct TightLabel: LabelStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 2) {
      configuration.icon.imageScale(.small)
      configuration.title
    }
  }
}

private struct LockInline: View {
  let moment: Moment

  var body: some View {
    if case .day(let day) = moment, let lesson = day.classes.first {
      let when = day.isToday ? hourText(lesson.start) : "\(dayText(day, short: true)) \(hourText(lesson.start))"
      Label("\(when) · \(lesson.title)", systemImage: "calendar")
    } else {
      Label(Status(moment)?.title ?? "Prochains cours", systemImage: "calendar")
    }
  }
}
