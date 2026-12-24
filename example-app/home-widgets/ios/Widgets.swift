import AppIntents
import SwiftUI
import WidgetKit

// The app writes this: HomeWidgets.write({ snapshot: { title: 'Hello', text: 'From the app', item: '7' } })
struct Snapshot: Decodable {
    var title: String?
    var text: String?
    // Your id of what the widget shows; a tap carries it
    var item: String?
    // The taps the app has counted, and the ids of the last ones
    var taps: Int?
    var applied: [String]?
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot?
    var taps = 0
}

// A tap the app stays closed for; it reads them with HomeWidgets.getActions()
@available(iOS 17.0, *)
struct TapIntent: AppIntent {
    static let title: LocalizedStringResource = "Tap"
    static let isDiscoverable = false

    @Parameter(title: "Item")
    var item: String

    init() {}
    init(item: String) { self.item = item }

    func perform() async throws -> some IntentResult {
        try HomeWidgets.record("tap", ["item": item])
        return .result()
    }
}

struct Provider: TimelineProvider {
    // What the widget gallery shows
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), snapshot: Snapshot(title: "Home Widgets", text: "What your widget will show"))
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : current())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = current()
        // One entry now and one per coming midnight, so the widget turns with no app running
        let entries = HomeWidgets.dates().map { Entry(date: $0, snapshot: now.snapshot, taps: now.taps) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    private func current() -> Entry {
        // The taps first: one the app removes in between is already in the snapshot read after them
        let waiting = HomeWidgets.actions()
        let snapshot: Snapshot? = HomeWidgets.snapshot()
        let applied = snapshot?.applied ?? []
        let taps = (snapshot?.taps ?? 0) + waiting.filter { !applied.contains($0.id) }.count
        return Entry(date: Date(), snapshot: snapshot, taps: taps)
    }
}

struct ExampleView: View {
    let entry: Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(entry.snapshot?.title ?? "Home Widgets").font(.headline)
            Text(entry.snapshot?.text ?? "Open the app").font(.subheadline).foregroundColor(.secondary)
            if #available(iOS 17.0, *) {
                Spacer(minLength: 0)
                Button("Tap (\(entry.taps))", intent: TapIntent(item: entry.snapshot?.item ?? ""))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        // Without it the simulator can show the text of before the tap
        .contentTransition(.identity)
    }
}

struct ExampleWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ExampleWidget", provider: Provider()) { entry in
            if #available(iOS 17.0, *) {
                ExampleView(entry: entry).containerBackground(.background, for: .widget)
            } else {
                ExampleView(entry: entry).padding()
            }
        }
        .configurationDisplayName("Home Widgets")
        .description("An example widget.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct Widgets: WidgetBundle {
    var body: some Widget {
        ExampleWidget()
        DayWidget()
    }
}
