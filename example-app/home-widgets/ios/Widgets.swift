import SwiftUI
import WidgetKit

// The app writes this: HomeWidgets.write({ snapshot: { title: 'Hello', text: 'From the app' } })
struct Snapshot: Decodable {
    let title: String
    let text: String
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
    // What the widget gallery shows
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), snapshot: Snapshot(title: "Home Widgets", text: "What your widget will show"))
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : Entry(date: Date(), snapshot: HomeWidgets.snapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let snapshot: Snapshot? = HomeWidgets.snapshot()
        // One entry now and one per coming midnight, so the widget turns with no app running
        let entries = HomeWidgets.dates().map { Entry(date: $0, snapshot: snapshot) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct ExampleView: View {
    let entry: Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(entry.snapshot?.title ?? "Home Widgets").font(.headline)
            Text(entry.snapshot?.text ?? "Open the app").font(.subheadline).foregroundColor(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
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
    }
}
