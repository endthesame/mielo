import SwiftUI
import WidgetKit
import UIKit

struct Word: Codable {
    let id: String
    let text: String
    let translation: String
    let example: String?
    let meaning: String?
    let highlight: String?
}

struct CollectionSnapshot: Decodable {
    let deckId: String
    let name: String
    let glyph: String
    let paper: Int
    let ink: Int
    let start: Double
    let minutes: Int
    let lock: Bool
    let translate: Bool
    let fitLock: Bool?
    let reserve: [Word]?
    let words: [Word]
    let more: Bool
}

struct Entry: TimelineEntry {
    let date: Date
    let url: URL?
    let text: String
    var translation: String?
    var home: Word?
    var deck = "Mielo"
    var glyph = "한"
    var paper = 0xDCE7D8
    var ink = 0x33583F
}

// Use the same native fonts when measuring and displaying a single line.
enum LockText {
    static var title: UIFont { .preferredFont(forTextStyle: .headline) }
    static var subtitle: UIFont { .preferredFont(forTextStyle: .subheadline) }

    static func candidates(_ words: [Word], width: CGFloat, translate: Bool) -> [Word] {
        let fonts = (title, subtitle)
        func fits(_ text: String, _ font: UIFont) -> Bool {
            guard !text.isEmpty, text.rangeOfCharacter(from: .newlines) == nil else { return false }
            let measured = (text as NSString).size(withAttributes: [.font: font])
            return ceil(measured.width) <= width - 2
        }
        return words.filter { fits($0.text, fonts.0) && (!translate || fits($0.translation, fonts.1)) }
    }
}

extension CollectionSnapshot {
    func scheduledWords(from first: Int, lockWidth: CGFloat?) -> [Word] {
        // Keep the home timeline intact. Replacing a word must never shift later slots.
        let count = more ? words.count - first : (words.count == 1 ? 1 : 24)
        let schedule = (first..<(first + count)).map { words[$0 % words.count] }
        guard let lockWidth, fitLock != false else { return schedule }

        let fitting = LockText.candidates(words, width: lockWidth, translate: translate)
        guard fitting.count < words.count else { return schedule }
        let replacements = fitting.isEmpty
            ? LockText.candidates(reserve ?? [], width: lockWidth, translate: translate)
            : fitting
        guard !replacements.isEmpty else { return [] }

        // Stable IDs and absolute time keep the fallback consistent across app opens.
        let ids = Set(fitting.map(\.id))
        let pool = replacements.sorted { $0.id < $1.id }
        let phase = Int(start / Double(minutes * 60)) + first
        return schedule.enumerated().map { position, word in
            ids.contains(word.id) ? word : pool[(phase + position) % pool.count]
        }
    }
}

struct Provider: TimelineProvider {
    let settings = URL(string: "mielo:///settings/widgets")

    func placeholder(in context: Context) -> Entry {
        Entry(date: .now, url: settings, text: "기억하다", translation: String(localized: "Remember"))
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : entries(context)[0])
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let items = entries(context)
        completion(Timeline(entries: items, policy: items.count == 1 ? .never : .atEnd))
    }

    private func entries(_ context: Context) -> [Entry] {
        let now = Date()
        let locked = context.family == .accessoryRectangular
        let defaults = UserDefaults(suiteName: "group.com.mielo.vocabulary")
        guard let json = defaults?.string(forKey: "words.v1"),
              let data = try? JSONDecoder().decode(CollectionSnapshot.self, from: Data(json.utf8)),
              !data.words.isEmpty, [30, 60, 180, 1440].contains(data.minutes),
              !locked || data.lock else {
            return [Entry(date: now, url: settings, text: "Mielo", translation: String(localized: "Set up widget"))]
        }

        let interval = Double(data.minutes * 60)
        let start = Date(timeIntervalSince1970: data.start)
        let slot = max(0, Int(now.timeIntervalSince(start) / interval))
        let first = data.more ? min(slot, data.words.count - 1) : slot
        let words = data.scheduledWords(from: first, lockWidth: locked ? context.displaySize.width : nil)
        guard !words.isEmpty else {
            return [Entry(date: now, url: settings, text: String(localized: "No short words"),
                          translation: String(localized: "Set up widget"))]
        }
        return words.enumerated().map { position, word in
            let index = first + position
            let url = URL(string: "mielo:///word?deck=\(data.deckId)&id=\(word.id)&source=\(locked ? "lock" : "home")")
            var entry = Entry(date: start.addingTimeInterval(Double(index) * interval), url: url, text: word.text)
            if !locked || data.translate { entry.translation = word.translation }
            if !locked {
                entry.home = word
                entry.deck = data.name
                entry.glyph = data.glyph
                entry.paper = data.paper
                entry.ink = data.ink
            }
            return entry
        }
    }
}

private extension Color {
    init(rgb: Int) {
        self.init(red: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}

struct PaperCard: View {
    let entry: Entry
    let small: Bool
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var hasBackground
    private var ink: Color { mode == .fullColor && hasBackground ? Color(rgb: entry.ink) : .primary }

    private func sentence(_ example: String) -> Text {
        var value = AttributedString(example)
        if let focus = entry.home?.highlight, let range = value.range(of: focus) {
            value[range].font = .footnote.bold()
        }
        return Text(value)
    }

    private var heading: some View {
        HStack {
            Text(entry.deck).font(.caption.weight(.medium)).lineLimit(1)
            if !small {
                Spacer(minLength: 22)
                Text(entry.glyph).font(.caption.bold()).accessibilityHidden(true)
                    .background {
                        ForEach([34, 46, 58], id: \.self) { size in
                            Circle().stroke(ink.opacity(0.13), lineWidth: 0.8)
                                .frame(width: CGFloat(size), height: CGFloat(size))
                        }
                    }
            }
        }.padding(.bottom, 3)
    }

    // Measure both strings at their full height before giving space to context.
    private func layout(header: Bool, example: Bool = false, meaning: Bool = false) -> some View {
        VStack(alignment: small ? .center : .leading, spacing: 4) {
            if header { heading }
            Text(entry.text).font(small ? .headline : .title2.bold())
            if let translation = entry.translation {
                Text(translation).font(small ? .footnote : .subheadline)
            }
            if example, let text = entry.home?.example {
                sentence(text).font(.footnote).padding(.top, 4)
                if meaning, let translation = entry.home?.meaning {
                    Text(translation).font(.caption).opacity(0.86)
                }
            }
        }.fixedSize(horizontal: false, vertical: true)
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            if !small, entry.home?.example != nil {
                if entry.home?.meaning != nil {
                    layout(header: true, example: true, meaning: true)
                }
                layout(header: true, example: true)
            }
            layout(header: true)
            layout(header: false)
            WordPair(entry: entry, centered: small)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: small ? .center : .leading)
        .multilineTextAlignment(small ? .center : .leading)
        .foregroundStyle(ink)
        .containerBackground(Color(rgb: entry.paper), for: .widget)
    }
}

struct WordPair: View {
    let entry: Entry
    let centered: Bool

    private func pair(compact: Bool, lines: Int? = nil) -> some View {
        VStack(alignment: centered ? .center : .leading, spacing: 4) {
            Text(entry.text)
                .font(compact ? .subheadline.bold() : .headline)
                .lineLimit(lines)
            if let translation = entry.translation {
                Text(translation).font(compact ? .footnote : .subheadline).lineLimit(lines)
            }
        }
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            pair(compact: false).fixedSize(horizontal: false, vertical: true)
            pair(compact: true).fixedSize(horizontal: false, vertical: true)
            pair(compact: true, lines: 2)
        }
    }
}

struct LockCard: View {
    let entry: Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(entry.text).font(Font(LockText.title))
            if let translation = entry.translation {
                Text(translation).font(Font(LockText.subtitle))
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.9)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct WordView: View {
    let entry: Entry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            if family == .accessoryRectangular {
                LockCard(entry: entry)
                    .containerBackground(.clear, for: .widget)
            } else {
                PaperCard(entry: entry, small: family == .systemSmall)
            }
        }
        .privacySensitive()
        .widgetURL(entry.url)
    }
}

@main
struct MieloWords: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MieloWords", provider: Provider()) { WordView(entry: $0) }
            .configurationDisplayName("Deck words")
            .description("See words from your selected deck.")
            .supportedFamilies([.accessoryRectangular, .systemSmall, .systemMedium])
    }
}
