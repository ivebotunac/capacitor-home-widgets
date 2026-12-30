# Choosing what a widget shows

A person can choose for each widget what it shows, such as a goal, a list or a city. On iOS that needs iOS 17.

Offer the choices in the snapshot, per kind of widget:

```ts
import { HomeWidgets } from 'capacitor-home-widgets';

const goals = [
  { id: '3', title: '3 a day' },
  { id: '5', title: '5 a day' },
];
await HomeWidgets.write({ snapshot: { choices: { DayWidget: goals } } });
```

The ids are strings of yours. A widget whose choice you no longer offer draws as one where nothing was chosen, and gets its choice back when you offer it again. So decide what it shows then; `DayWidget` falls back to the `goal` of the snapshot.

On Android name the plugin's screen in the widget's `appwidget-provider` file, and read the answer in `render` with `choice(context, widgetId)`. It is `null` when nothing was chosen or the choice is no longer offered.

```xml
android:configure="ai.techprimo.homewidgets.HomeWidgetChoiceActivity"
android:widgetFeatures="reconfigurable"
```

`requestPin({ kind, choice })` places the widget with that choice made. The launcher of Android and of Pixel phones does not open the choosing screen for a pinned widget, whatever `widgetFeatures` says. Another maker's launcher may.

On iOS a person holds the widget and picks Edit Widget, from iOS 17. That takes four pieces: the entity, the query that finds it, the intent with the question, and a provider that gets the answer. For [`DayWidget`](widgets.md#a-second-widget) they are `home-widgets/ios/DayChoice.swift`:

```swift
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
```

`DayWidget` has one `kind` for both systems: its `configuration` returns the `AppIntentConfiguration` on iOS 17 and the `StaticConfiguration` on iOS 16, which shows the `goal` of the snapshot. Two ways are shorter:

- Set `deploymentTarget` to `17.0` in `config.json` and leave out every `@available` and `#available`. The app still runs on iOS 16, without widgets.
- Keep a widget for iOS 17 only, marked `@available(iOS 17.0, *)`, and list it in the `WidgetBundle` inside `if #available(iOS 17.0, *) { }`. An `else` there does not compile.
