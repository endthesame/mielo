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
    var clippedText: Bool?
    var clippedTranslation: Bool?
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
    let display: WidgetDisplay?
    let translate: Bool?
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

struct DisplayOptions: Decodable {
    let translate: Bool
    let fit: Bool
}

struct WidgetDisplay: Decodable {
    let wide: DisplayOptions
    let square: DisplayOptions
    let lockScreen: DisplayOptions
}

struct WordLayout {
    let family: WidgetFamily
    let size: CGSize
    let options: DisplayOptions
    static let homeInset: CGFloat = 16
    static var title: UIFont { .preferredFont(forTextStyle: .headline) }
    static var subtitle: UIFont { .preferredFont(forTextStyle: .subheadline) }
    static var compactTitle: UIFont {
        let font = subtitle
        return UIFont.systemFont(ofSize: font.pointSize, weight: .bold)
    }
    static var compactSubtitle: UIFont { .preferredFont(forTextStyle: .footnote) }

    func fits(_ word: Word) -> Bool {
        guard !word.text.isEmpty, word.clippedText != true else { return false }
        if options.translate && (word.translation.isEmpty || word.clippedTranslation == true) { return false }
        if family == .accessoryRectangular {
            func singleLine(_ text: String, _ font: UIFont) -> Bool {
                guard text.rangeOfCharacter(from: .newlines) == nil else { return false }
                return ceil((text as NSString).size(withAttributes: [.font: font]).width) <= size.width - 2
            }
            return singleLine(word.text, Self.title) &&
                (!options.translate || singleLine(word.translation, Self.subtitle))
        }

        // Match the smallest full-text layout, after hiding the example and heading.
        let width = max(1, size.width - 2 * Self.homeInset - 2)
        func height(_ text: String, font: UIFont) -> CGFloat {
            let rect = (text as NSString).boundingRect(
                with: CGSize(width: width, height: .greatestFiniteMagnitude),
                options: [.usesLineFragmentOrigin, .usesFontLeading],
                attributes: [.font: font], context: nil)
            return ceil(rect.height)
        }
        let title = height(word.text, font: Self.compactTitle)
        let subtitle = options.translate ? 4 + height(word.translation, font: Self.compactSubtitle) : 0
        return title + subtitle <= size.height - 2 * Self.homeInset - 2
    }
}

extension CollectionSnapshot {
    func options(for family: WidgetFamily) -> DisplayOptions {
        switch family {
        case .accessoryRectangular:
            return display?.lockScreen ?? DisplayOptions(translate: translate == true, fit: fitLock != false)
        case .systemSmall:
            return display?.square ?? DisplayOptions(translate: true, fit: true)
        default:
            return display?.wide ?? DisplayOptions(translate: true, fit: false)
        }
    }

    func scheduledWords(from first: Int, layout: WordLayout) -> [Word] {
        let count = more ? words.count - first : (words.count == 1 ? 1 : 24)
        let schedule = (first..<(first + count)).map { words[$0 % words.count] }
        guard layout.options.fit else { return schedule }

        let fitting = words.filter(layout.fits)
        guard fitting.count < words.count else { return schedule }
        let ids = Set(fitting.map(\.id))
        var pool = fitting
        if fitting.count < 3 {
            pool += (reserve ?? []).filter { !ids.contains($0.id) && layout.fits($0) }
        }
        guard !pool.isEmpty else { return [] }

        // All sizes walk the same candidate order; only the fit check differs.
        // Exclude the last shown and next scheduled card when alternatives exist.
        let eligible = Set(pool.map(\.id))
        let allIDs = Set(words.map(\.id))
        let ranked = (words + (reserve ?? []).filter { !allIDs.contains($0.id) }).sorted { $0.id < $1.id }
        let phase = Int(start / Double(minutes * 60))
        var result: [Word] = []
        let begin = max(0, first - words.count)
        var previous: String?
        for slot in begin..<(first + count) {
            var word = words[slot % words.count]
            if !ids.contains(word.id) {
                let next = words[(slot + 1) % words.count].id
                let offset = (phase + slot) % ranked.count
                let choices = ranked.indices.lazy.map { ranked[($0 + offset) % ranked.count] }
                    .filter { eligible.contains($0.id) }
                word = choices.first { $0.id != previous && $0.id != next }
                    ?? choices.first { $0.id != previous } ?? pool[0]
            }
            previous = word.id
            if slot >= first { result.append(word) }
        }
        return result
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
        let options = data.options(for: context.family)
        let layout = WordLayout(family: context.family, size: context.displaySize, options: options)
        let words = data.scheduledWords(from: first, layout: layout)
        guard !words.isEmpty else {
            return [Entry(date: now, url: settings, text: String(localized: "No short words"),
                          translation: String(localized: "Set up widget"))]
        }
        return words.enumerated().map { position, word in
            let index = first + position
            let url = URL(string: "mielo:///word?deck=\(data.deckId)&id=\(word.id)&source=\(locked ? "lock" : "home")")
            var entry = Entry(date: start.addingTimeInterval(Double(index) * interval), url: url, text: word.text)
            if options.translate { entry.translation = word.translation }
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

    // Match the compact deck cover without implying review progress.
    private var rings: some View {
        ZStack {
            ForEach([52, 70, 88, 106], id: \.self) { size in
                Circle().strokeBorder(ink.opacity(0.19), lineWidth: 1)
                    .frame(width: CGFloat(size), height: CGFloat(size))
            }
            Text(entry.glyph).font(.system(size: 23, weight: .semibold))
                .rotationEffect(.degrees(-9))
        }
        .offset(x: 19 + WordLayout.homeInset, y: -20 - WordLayout.homeInset)
        .accessibilityHidden(true)
    }

    // Measure both strings at their full height before giving space to context.
    private func layout(header: Bool, example: Bool = false, meaning: Bool = false) -> some View {
        VStack(alignment: small ? .center : .leading, spacing: 4) {
            if header {
                Text(entry.deck).font(.caption.weight(.medium)).lineLimit(1)
                    .padding(.bottom, 3)
                    .padding(.trailing, small ? 0 : 76)
            }
            Text(entry.text).font(small ? .headline : .title2.bold())
                .padding(.trailing, header && !small ? 76 : 0)
            if let translation = entry.translation {
                Text(translation).font(small ? .footnote : .subheadline)
            }
            if example, let text = entry.home?.example {
                sentence(text).font(.footnote).padding(.top, 4)
                if meaning, entry.translation != nil, let translation = entry.home?.meaning {
                    Text(translation).font(.caption).opacity(0.86)
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: small ? .center : .leading)
        .background(alignment: .topTrailing) {
            if header && !small { rings }
        }
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            if !small, entry.home?.example != nil {
                if entry.translation != nil, entry.home?.meaning != nil {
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
        .padding(WordLayout.homeInset)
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
                .font(compact ? Font(WordLayout.compactTitle) : .headline)
                .lineLimit(lines)
            if let translation = entry.translation {
                Text(translation).font(compact ? Font(WordLayout.compactSubtitle) : .subheadline).lineLimit(lines)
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
            Text(entry.text).font(Font(WordLayout.title))
            if let translation = entry.translation {
                Text(translation).font(Font(WordLayout.subtitle))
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
            .contentMarginsDisabled()
            .supportedFamilies([.accessoryRectangular, .systemSmall, .systemMedium])
    }
}
