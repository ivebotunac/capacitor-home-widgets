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
    static let example = DayEntry(date: Date(), done: 2, goal: 3)

    func placeholder(in context: Context) -> DayEntry { Self.example }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(context.isPreview ? Self.example : Self.entry(Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        completion(Timeline(entries: HomeWidgets.dates().map { Self.entry($0) }, policy: .atEnd))
    }

    // What was done belongs to its day, so the entry of the coming midnight starts at 0
    static func entry(_ date: Date, goal: Int? = nil) -> DayEntry {
        let snapshot: DaySnapshot? = HomeWidgets.snapshot()
        let day = Date.ISO8601FormatStyle(timeZone: .current).year().month().day().format(date)
        let done = snapshot?.day == day ? snapshot?.done ?? 0 : 0
        return DayEntry(date: date, done: done, goal: max(goal ?? snapshot?.goal ?? 3, 1))
    }
}

struct DayView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View {
        let view = content.widgetURL(URL(string: "myapp://day"))
        if #available(iOS 17.0, *) {
            view.containerBackground(.background, for: .widget)
        } else {
            view
        }
    }

    @ViewBuilder private var content: some View {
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
        configuration
            .configurationDisplayName("Today")
            .description("What is done today.")
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }

    private var configuration: some WidgetConfiguration {
        // Only for choosing, with DayChoice.swift
        if #available(iOS 17.0, *) {
            return AppIntentConfiguration(kind: "DayWidget", intent: ChooseGoal.self, provider: GoalProvider()) {
                DayView(entry: $0)
            }
        }
        return StaticConfiguration(kind: "DayWidget", provider: DayProvider()) { DayView(entry: $0) }
    }
}
