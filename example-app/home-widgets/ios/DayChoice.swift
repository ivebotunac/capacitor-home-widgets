import AppIntents
import WidgetKit

// One of the goals the app offers, choices.DayWidget in the snapshot
@available(iOS 17.0, *)
struct Goal: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Goal"
    static let defaultQuery = GoalQuery()

    let id: String
    let title: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
}

@available(iOS 17.0, *)
struct GoalQuery: EntityQuery {
    // What the list shows when a person edits the widget
    func suggestedEntities() async throws -> [Goal] { offered() }

    // The system asks again for what was chosen; one that is gone is left out
    func entities(for ids: [String]) async throws -> [Goal] { offered().filter { ids.contains($0.id) } }

    private func offered() -> [Goal] { HomeWidgets.choices("DayWidget").map { Goal(id: $0.id, title: $0.title) } }
}

@available(iOS 17.0, *)
struct ChooseGoal: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Choose a goal"

    @Parameter(title: "Goal")
    var goal: Goal?
}

@available(iOS 17.0, *)
struct GoalProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayProvider.example }

    func snapshot(for intent: ChooseGoal, in context: Context) async -> DayEntry {
        context.isPreview ? DayProvider.example : DayProvider.entry(Date(), goal: chosen(intent))
    }

    func timeline(for intent: ChooseGoal, in context: Context) async -> Timeline<DayEntry> {
        let goal = chosen(intent)
        return Timeline(entries: HomeWidgets.dates().map { DayProvider.entry($0, goal: goal) }, policy: .atEnd)
    }

    // nil when nothing was chosen or the choice is gone: the widget then shows the goal of the snapshot
    private func chosen(_ intent: ChooseGoal) -> Int? {
        HomeWidgets.choices("DayWidget").first { $0.id == intent.goal?.id }.flatMap { Int($0.id) }
    }
}
