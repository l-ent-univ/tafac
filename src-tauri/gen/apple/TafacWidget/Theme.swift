// Tafac's look in the widget: the page's colours (src/tokens.css, sand and
// cocoa by day, night and fog by night), its two faces (Collab Sans for
// text, SN Pro for the hour, bundled in Fonts/ and named in Info.plist),
// and a course's colour as the planning wears it (src/overrides.css,
// .latest-grade-wash and .planning-bar).

import SwiftUI

extension Color {
  init(hex: String) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    let value = UInt32(digits, radix: 16) ?? 0x0095D6
    self.init(
      .sRGB,
      red: Double((value >> 16) & 0xFF) / 255,
      green: Double((value >> 8) & 0xFF) / 255,
      blue: Double(value & 0xFF) / 255
    )
  }
}

struct Palette {
  let dark: Bool

  // --surface-card: the « Accueil » cards' white, the night's raised grey.
  var card: Color { dark ? Color(hex: "#1C1C1C") : Color(hex: "#FFFFFF") }
  // --ink, and its steps (--ink-secondary 70 %, --ink-muted 50 %).
  var ink: Color { dark ? Color(hex: "#E4E4E4") : Color(hex: "#491D11") }
  var inkSecondary: Color { ink.opacity(0.7) }
  var inkMuted: Color { dark ? Color.white.opacity(0.5) : ink.opacity(0.5) }
  var inkFaint: Color { ink.opacity(0.3) }
  // --brand: the cocoa by day, the fog by night.
  var brand: Color { ink }

  func accent(_ lesson: Lesson) -> Color {
    Color(hex: dark ? lesson.accentDark : lesson.accent)
  }

  // The course's wash over a card (.latest-grade-wash): its colour at 16 %
  // (24 % by night) across the top, fading out.
  func wash(_ lesson: Lesson, reach: Double = 0.7) -> LinearGradient {
    let color = accent(lesson)
    return LinearGradient(
      stops: [
        .init(color: color.opacity(dark ? 0.24 : 0.16), location: 0),
        .init(color: color.opacity(0), location: reach),
      ],
      startPoint: .top,
      endPoint: .bottom
    )
  }

  // A class's tile in a list: the same wash, reaching its bottom, over a
  // faint step of the colour so its edge reads on the card.
  func tile(_ lesson: Lesson) -> LinearGradient {
    let color = accent(lesson)
    return LinearGradient(
      colors: [color.opacity(dark ? 0.26 : 0.17), color.opacity(dark ? 0.1 : 0.06)],
      startPoint: .top,
      endPoint: .bottom
    )
  }

  // The bar beside a class (.planning-bar): vivid at the top, lightening
  // the further down it runs.
  func bar(_ lesson: Lesson) -> LinearGradient {
    let color = accent(lesson)
    return LinearGradient(
      stops: dark
        ? [.init(color: color, location: 0), .init(color: color.mix(white: 0.2), location: 0.4), .init(color: color.mix(white: 0.55), location: 1)]
        : [.init(color: color.mix(black: 0.06), location: 0), .init(color: color, location: 0.35), .init(color: color.mix(white: 0.6), location: 1)],
      startPoint: .top,
      endPoint: .bottom
    )
  }
}

extension Color {
  // In sRGB, near enough to the page's oklch mixes at these amounts.
  fileprivate func mix(white amount: Double) -> Color { mixed(with: (1, 1, 1), amount) }
  fileprivate func mix(black amount: Double) -> Color { mixed(with: (0, 0, 0), amount) }

  private func mixed(with other: (Double, Double, Double), _ amount: Double) -> Color {
    let resolved = UIColor(self)
    var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
    resolved.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    return Color(
      .sRGB,
      red: Double(red) * (1 - amount) + other.0 * amount,
      green: Double(green) * (1 - amount) + other.1 * amount,
      blue: Double(blue) * (1 - amount) + other.2 * amount
    )
  }
}

// The faces, by their PostScript names, scaled with the reader's text size
// from the size the widget is drawn at.
enum Face {
  static func text(_ size: CGFloat, _ weight: Weight = .medium, relativeTo style: Font.TextStyle = .body) -> Font {
    .custom(weight == .semibold ? "CollabSans-SemiBold" : "CollabSans-Medium", size: size, relativeTo: style)
  }

  static func hour(_ size: CGFloat, relativeTo style: Font.TextStyle = .title) -> Font {
    .custom("SNPro-SemiBold", size: size, relativeTo: style)
  }

  enum Weight { case medium, semibold }
}
