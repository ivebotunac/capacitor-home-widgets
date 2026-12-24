import SwiftUI
import WidgetKit

struct DaySnapshot: Decodable {
    var day: String?
    var done: Int?
    var goal: Int?
}

struct DayEntry: TimelineEntry {
    let date: Date
    let done: Int
    let goal: Int
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayEntry(date: Date(), done: 2, goal: 3) }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : entry(Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        completion(Timeline(entries: HomeWidgets.dates().map(entry), policy: .atEnd))
    }

    // What was done belongs to its day, so the entry of the coming midnight starts at 0
    private func entry(_ date: Date) -> DayEntry {
        let snapshot: DaySnapshot? = HomeWidgets.snapshot()
        let day = Date.ISO8601FormatStyle(timeZone: .current).year().month().day().format(date)
        return DayEntry(date: date, done: snapshot?.day == day ? snapshot?.done ?? 0 : 0, goal: max(snapshot?.goal ?? 3, 1))
    }
}

struct DayView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View {
        if family == .accessoryCircular {
            Gauge(value: Double(min(entry.done, entry.goal)), in: 0...Double(entry.goal)) {
                Text("Today")
            } currentValueLabel: {
                Text("\(entry.done)")
            }
            .gaugeStyle(.accessoryCircularCapacity)
        } else {
            VStack(spacing: 8) {
                Image(uiImage: UIImage(named: "leaf.png") ?? UIImage()).resizable().scaledToFit().frame(height: 48)
                Text("\(entry.done) of \(entry.goal)").font(.headline)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

struct DayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DayWidget", provider: DayProvider()) { entry in
            let view = DayView(entry: entry).widgetURL(URL(string: "myapp://day"))
            if #available(iOS 17.0, *) {
                view.containerBackground(.background, for: .widget)
            } else {
                view
            }
        }
        .configurationDisplayName("Today")
        .description("What is done today.")
        .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
