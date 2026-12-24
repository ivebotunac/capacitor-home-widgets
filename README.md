# capacitor-home-widgets

Home screen and lock screen widgets for Capacitor apps on iOS and Android.

- One call, `write`, stores what the widgets show and redraws them.
- One command adds your widgets to the generated `ios/` and `android/` projects from a folder you keep in git.
- You write the views, in SwiftUI and in Android layouts. The plugin does the rest: the widget extension target, the App Group, the manifest receiver and the redraw at midnight.

Capacitor 9, iOS 16 and later, Android 8 (API 26) and later.

A coding agent starts with [AGENTS.md](AGENTS.md), which is also in the package.

## Install

```bash
npm install capacitor-home-widgets
npx cap sync
npx capacitor-home-widgets add
```

`add` writes an example widget for each platform into `home-widgets/` and wires it into the native projects. Build and run the app, then put the widget on the home screen.

## The folder

```
home-widgets/
  README.md      what is here and the loop of edit, sync and build
  config.json
  shared/        images both platforms use: png, webp or jpg, named with a-z, 0-9 and _
  ios/           Swift files, asset catalogs, and optionally Info.plist and .entitlements keys to merge
  android/
    java/        providers and helpers, under their package folders
    res/         layouts, drawables and appwidget-provider files
```

```json
{
  "$schema": "../node_modules/capacitor-home-widgets/config.schema.json",
  "appGroup": "group.com.example.app",
  "ios": {
    "target": "HomeWidgets",
    "displayName": "My App",
    "bundleIdSuffix": "widgets",
    "deploymentTarget": "16.0"
  },
  "android": {
    "widgets": [{ "provider": "com.example.app.widgets.ExampleWidget", "info": "example_widget_info" }]
  }
}
```

Leave out `ios` or `android` to skip that platform. A widget of Android can also take a `label` for the widget picker, a text or a string resource such as `@string/widget_name`. With `$schema` your editor completes and explains the keys; `sync` stops at one it does not know.

## Commands

| Command | What it does |
| --- | --- |
| `npx capacitor-home-widgets add` | Writes the example into an empty folder, then syncs |
| `npx capacitor-home-widgets sync` | Copies the folder into `ios/` and `android/` and wires it up |
| `npx capacitor-home-widgets doctor` | Names what is missing and what to do, and exits 1 if anything is; `--json` for a machine |
| `npx capacitor-home-widgets remove` | Takes out of `ios/` and `android/` what `sync` put there |

`--dir <path>` uses another folder than `home-widgets`.

`sync` is safe to repeat: a second run changes nothing. It takes away the files an earlier run added and you have since removed, and it refuses to write over a file it did not add. Run it again after `npx cap add`, after changing the folder, and after changing the app's version or signing team, which the widget target copies from the app target. Until then `doctor` names a version or a bundle id that does not fit the app's, and every file that differs from its copy.

On iOS the app's bundle id must be in the Xcode project: `sync` does not read an `.xcconfig`, and stops when it finds none. Setting names in needless quotes lose them, as when Xcode saves the project.

The commands sign, register and upload nothing.

## Writing and reading

```ts
import { HomeWidgets } from 'capacitor-home-widgets';

await HomeWidgets.write({ snapshot: { title: 'Today', text: '2 of 3', day: '2030-01-31' } });
```

The snapshot is any JSON object. A widget is redrawn while your app is not running, so put finished values in it together with the date they belong to, and let the widget decide from the date whether they are still true.

On the web there are no widgets, and no call needs a guard: `write`, `clear` and `removeActions` do nothing, `read` answers `null`, `getActions` and `getWidgets` answer empty lists.

## Backup

The snapshot is part of the phone's backup (the App Group's file on iOS, `SharedPreferences` on Android). If it must not be, exclude it in your app or call `clear()`.

## iOS

Read the snapshot with a `Decodable` of your own, and ask for one timeline entry per moment at which the widget looks different. The helpers come with the command:

```swift
let snapshot: DaySnapshot? = HomeWidgets.snapshot()
```

`HomeWidgets.dates()` answers now and every coming midnight; `dates(hours: [6, 18])` adds 6:00 and 18:00. They reach four midnights ahead; with the policy `.atEnd` the system then asks for the next ones.

A widget keeps the last snapshot across an app update, so your decoder must take a missing field: `snapshot()` returns `nil` when the decoding fails, and the widget then looks as if nothing was ever written.

A widget needs a `placeholder` or a `#Preview`, which is what the gallery shows. Several widgets go into one `WidgetBundle`.

For a release build, register the App Group and the widget's bundle id, `<app id>.widgets`, in your Apple Developer account and turn the App Groups capability on for both. Xcode does this with automatic signing.

## Android

A provider extends `HomeWidgetProvider` and answers `RemoteViews` from `render`; [the second widget](#a-second-widget) is a complete one. To redraw at more hours than midnight, override `hours(snapshot)` and answer, for example, `new int[] { 6, 18 }`.

`render` runs on every write, after a resize, at midnight, at those hours and when the clock or the time zone changes. The alarm is inexact and does not wake the phone. `HomeWidgetStore.read(context)` returns the snapshot anywhere else in your code.

## Taps that open the app

On iOS use `widgetURL` or `Link`; on Android `open(context, url)`. Either way the url reaches the `appUrlOpen` listener of `@capacitor/app`, also when the tap starts the app. Read it there: on Android `getLaunchUrl()` does not have it.

## Taps that do not

A button can also leave the app closed. The tap is kept, with its name, data and time, until the app takes it.

On iOS a widget has buttons from iOS 17. The intent runs in the widget's own process. After it the system redraws the widget that was tapped, and `record` asks it to redraw the app's others too, which on a phone can come later. A value the tap carries is a `@Parameter`, which needs both `init`s:

```swift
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
```

In the view, inside `if #available(iOS 17.0, *)`:

```swift
Button("Tap (\(entry.taps))", intent: TapIntent(item: entry.snapshot?.item ?? ""))
```

On Android, in `render`; the last argument is a `JSONObject` with your data, or `null`:

```java
String item = snapshot == null ? "" : snapshot.optString("item");
views.setOnClickPendingIntent(R.id.example_tap, action(context, "tap", new JSONObject(Collections.singletonMap("item", item))));
```

A tap that waits has the same four fields everywhere. `id`, `name` and `at` are strings:

| Field | What it is | Swift | Java |
| --- | --- | --- | --- |
| `id` | The plugin's own, another one for every tap | `action.id` | `action.id` |
| `name` | What you called it, `"tap"` here | `action.name` | `action.name` |
| `data` | What it carries | `action.data["item"] as? String` | `action.data.optString("item")` |
| `at` | The moment, ISO with the phone's offset | `action.at` | `action.at` |

The snapshot does not change by itself: draw it together with what waits, from `HomeWidgets.actions()` in Swift and `actions(context)` in Java, so a tap shows at once.

In the app, read on start, on resume and on the `action` event. Save first and remove after: a crash in between then repeats a tap and never loses it. A tap is recognised by its `id`, so keep the ids you have applied with your data and skip one you have seen; two taps can be alike in all else. Name them too in the snapshot that already holds their effect.

```ts
// taps.ts
import { HomeWidgets, type WidgetAction } from 'capacitor-home-widgets';

let last: Promise<unknown> = Promise.resolve();

/** Runs one after another what touches the snapshot. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = last.then(work);
  last = turn.catch(() => undefined);
  return turn;
}

/** save is yours: it stores what the taps mean, skips an id it has seen, and answers the new snapshot. */
export function takeTaps(save: (taps: WidgetAction[]) => Promise<Record<string, unknown>>) {
  return inTurn(async () => {
    const { actions } = await HomeWidgets.getActions();
    if (actions.length === 0) return;
    const snapshot = await save(actions);
    const applied = actions.map(({ id }) => id);
    await HomeWidgets.write({ snapshot: { ...snapshot, applied } });
    await HomeWidgets.removeActions({ ids: applied });
  });
}
```

A start, a resume and an `action` can come together, and so can a sign-out. Put your other calls of `write` and `clear` through `inTurn` as well, or one lands between the `write` and the `removeActions` here. Inside `save` do not call `inTurn`: it would wait for itself.

The widget leaves out the waiting taps whose `id` is in `applied`. Without that it draws a tap twice between `write` and `removeActions`, or, the other way round, not at all for a moment. `applied` is a name of your own, not one the plugin reads; the example that `add` writes does this on both platforms. In Swift read `HomeWidgets.actions()` before `HomeWidgets.snapshot()`.

At most 200 taps wait; past that the oldest go.

## Choosing what a widget shows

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

On iOS a person holds the widget and picks Edit Widget, from iOS 17. That takes four pieces: the entity, the query that finds it, the intent with the question, and a provider that gets the answer. For [`DayWidget`](#a-second-widget) they are `home-widgets/ios/DayChoice.swift`:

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

## Recipes

They all use `DayWidget`, a second widget that shows how many things are done today. `example-app` builds it.

### Change the look

Edit the body of `ExampleView` in `home-widgets/ios/Widgets.swift` and `home-widgets/android/res/layout/example_widget.xml`, then run `sync` and build. An Android widget takes only the [views of RemoteViews](https://developer.android.com/reference/android/widget/RemoteViews): `TextView`, `ImageView`, `Button`, `ProgressBar`, `LinearLayout`, `FrameLayout` and a few more, and no `ConstraintLayout`.

### A second widget

It shows an image, so first put a `leaf.png` of your own into `home-widgets/shared/`: without it the Android build stops at `@drawable/leaf`.

On iOS add `home-widgets/ios/DayWidget.swift`, and `DayWidget()` under `ExampleWidget()` in the `WidgetBundle` of `Widgets.swift`. The `if #available` in `configuration` is for [choosing](#choosing-what-a-widget-shows) and needs its `DayChoice.swift`; leave it out if there is nothing to choose:

```swift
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
```

On Android add the provider beside `ExampleWidget.java`, with your own package in place of `com.example.homewidgets`:

```java
package com.example.homewidgets.widgets;

import ai.techprimo.homewidgets.HomeWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import com.example.homewidgets.R;
import java.time.LocalDate;
import org.json.JSONObject;

public class DayWidget extends HomeWidgetProvider {

    @Override
    protected RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp) {
        // What was done belongs to its day, so the redraw at midnight starts at 0
        boolean today = snapshot != null && LocalDate.now().toString().equals(snapshot.optString("day"));
        int done = today ? snapshot.optInt("done") : 0;
        String chosen = choice(context, widgetId);
        int goal = chosen != null ? Integer.parseInt(chosen) : snapshot == null ? 3 : snapshot.optInt("goal", 3);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.day_widget);
        views.setTextViewText(R.id.day_text, done + " of " + goal);
        views.setOnClickPendingIntent(R.id.day_root, open(context, "myapp://day"));
        return views;
    }
}
```

Its layout, `home-widgets/android/res/layout/day_widget.xml`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/day_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="?android:attr/colorBackground"
    android:gravity="center"
    android:orientation="vertical">

    <ImageView
        android:layout_width="48dp"
        android:layout_height="48dp"
        android:contentDescription="@null"
        android:src="@drawable/leaf" />

    <TextView
        android:id="@+id/day_text"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="2 of 3"
        android:textSize="16sp"
        android:textStyle="bold" />
</LinearLayout>
```

Its size and preview, `home-widgets/android/res/xml/day_widget_info.xml`. The last two lines are for [choosing](#choosing-what-a-widget-shows); leave them out if there is nothing to choose:

```xml
<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:initialLayout="@layout/day_widget"
    android:previewLayout="@layout/day_widget"
    android:minWidth="110dp"
    android:minHeight="80dp"
    android:targetCellWidth="2"
    android:targetCellHeight="2"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen"
    android:configure="ai.techprimo.homewidgets.HomeWidgetChoiceActivity"
    android:widgetFeatures="reconfigurable" />
```

And its line in `home-widgets/config.json`:

```json
{
  "$schema": "../node_modules/capacitor-home-widgets/config.schema.json",
  "appGroup": "group.com.example.homewidgets",
  "ios": {
    "target": "HomeWidgets",
    "displayName": "Home Widgets"
  },
  "android": {
    "widgets": [
      { "provider": "com.example.homewidgets.widgets.ExampleWidget", "info": "example_widget_info" },
      { "provider": "com.example.homewidgets.widgets.DayWidget", "info": "day_widget_info", "label": "Today" }
    ]
  }
}
```

### An image

Put `leaf.png` into `home-widgets/shared/`. `DayWidget` shows it with `UIImage(named: "leaf.png")` in Swift, the extension included, and with `@drawable/leaf` in the layout.

### A tap that opens a screen

`DayWidget` opens `myapp://day`: `widgetURL` in Swift, `open(context, url)` in Java. The url goes to your own app only, so the scheme needs no registration. In the app, with `@capacitor/app`:

```ts
import { App } from '@capacitor/app';

// Early in the start of the app: a tap that starts it is delivered here too
export function openScreens(go: (path: string) => void) {
  return App.addListener('appUrlOpen', ({ url }) => {
    if (url.startsWith('myapp://')) go(url.replace('myapp:/', ''));
  });
}
```

`go` is your router; it gets `/day`.

### A value that turns at midnight

Write the number with its day, in the phone's time zone. `DayWidget` compares that day with its own and shows 0 from midnight on, also when the app is not opened:

```ts
import { HomeWidgets } from 'capacitor-home-widgets';

export function writeDay(done: number, goal: number) {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  return HomeWidgets.write({ snapshot: { day, done, goal } });
}
```

`write` replaces the whole snapshot, so put in what the other widgets read too.

### Clearing at sign-out

```ts
import { HomeWidgets } from 'capacitor-home-widgets';
import { inTurn } from './taps';

export function signOut(leave: () => Promise<void>) {
  return inTurn(async () => {
    await leave();
    await HomeWidgets.clear();
  });
}
```

The widgets are redrawn with no snapshot, and the waiting taps are gone. [`inTurn`](#taps-that-do-not) lets a `takeTaps` that already runs finish first, so it cannot write the snapshot back. Do the same when another person signs in.

### The lock screen on iOS

`.accessoryCircular` in `supportedFamilies` puts `DayWidget` on the lock screen, and `DayView` draws a `Gauge` for that family. The others are `.accessoryRectangular` and `.accessoryInline`. The system draws them in one colour. On Android this plugin has no lock screen widget.

### Removing the plugin

```bash
npx capacitor-home-widgets remove
npm uninstall capacitor-home-widgets
npx cap sync
```

Take the calls out of your code too. `remove` leaves `home-widgets/`, and the App Group in the app's entitlements, which the app may use for something else.

## When something goes wrong

Run `npx capacitor-home-widgets doctor` first.

| What you see | Why | What to do |
| --- | --- | --- |
| The widget is not in the gallery | The app was not built after `sync`, or never opened | Run `sync`, build, open the app once |
| iOS always shows "Open the app" | Nothing was written, or the `Decodable` misses a field and `snapshot()` is `nil` | Make every field optional |
| `write` fails with "No App Group" | The app is signed without the App Group | `doctor`, then turn App Groups on in the Apple account or in Xcode's Signing tab |
| Xcode says a profile does not support App Groups | The group or the widget's bundle id is not registered | See the end of [iOS](#ios) |
| Yesterday's number in the morning | The number is drawn without its date | [A value that turns at midnight](#a-value-that-turns-at-midnight) |
| `getLaunchUrl()` has no url on Android | It comes to the listener only | [A tap that opens a screen](#a-tap-that-opens-a-screen) |
| An image is missing in a release build on Android | Resource shrinking took it, since it is looked up by name | Name it in a `tools:keep` file in `res/raw` |
| After a tap the iOS widget shows the number of before it | Seen on the simulator of iOS 27.3: the change of the text stands still | `.contentTransition(.identity)` on the view, as in the example |
| An image is one white shape on iOS 18 and later | The home screen is tinted or clear | `.widgetAccentedRenderingMode(.desaturated)` on the `Image` |
| Xcode says "Cycle inside App" | A script phase of the app stands before the phase that embeds the widget | Run `sync`, which puts them in order |

## API

<docgen-index>

* [`write(...)`](#write)
* [`read()`](#read)
* [`clear()`](#clear)
* [`getActions()`](#getactions)
* [`removeActions(...)`](#removeactions)
* [`getWidgets()`](#getwidgets)
* [`requestPin(...)`](#requestpin)
* [`addListener('action', ...)`](#addlisteneraction-)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

What the widgets show is one JSON object, the snapshot. The app writes it, the widgets only read it.
What a person taps in a widget waits as an action until the app takes it.
On the web every call resolves and does nothing.

### write(...)

```typescript
write(options: WriteOptions) => Promise<void>
```

Stores the snapshot and redraws every widget of the app, replacing the one before.

Put finished values in it, with their date: a widget is redrawn while the app is not running.

| Param         | Type                                                  |
| ------------- | ----------------------------------------------------- |
| **`options`** | <code><a href="#writeoptions">WriteOptions</a></code> |

**Since:** 9.0.0

--------------------


### read()

```typescript
read() => Promise<ReadResult>
```

The snapshot the widgets currently read.

**Returns:** <code>Promise&lt;<a href="#readresult">ReadResult</a>&gt;</code>

**Since:** 9.0.0

--------------------


### clear()

```typescript
clear() => Promise<void>
```

Removes the snapshot and every action that waits, and redraws, so the widgets show their state without one.

**Since:** 9.0.0

--------------------


### getActions()

```typescript
getActions() => Promise<ActionsResult>
```

The taps that wait for the app, oldest first. At most 200 wait; the oldest go first.

Read them on start and on resume, apply them, save, and only then call `removeActions`:
a crash in between repeats an action and never loses it.

**Returns:** <code>Promise&lt;<a href="#actionsresult">ActionsResult</a>&gt;</code>

**Since:** 9.0.0

--------------------


### removeActions(...)

```typescript
removeActions(options: RemoveActionsOptions) => Promise<void>
```

Removes the actions the app has applied and redraws. An unknown id is not an error.

| Param         | Type                                                                  |
| ------------- | --------------------------------------------------------------------- |
| **`options`** | <code><a href="#removeactionsoptions">RemoveActionsOptions</a></code> |

**Since:** 9.0.0

--------------------


### getWidgets()

```typescript
getWidgets() => Promise<WidgetsResult>
```

The widgets of this app on the home and lock screens. Rejects when they cannot be read.

**Returns:** <code>Promise&lt;<a href="#widgetsresult">WidgetsResult</a>&gt;</code>

**Since:** 9.0.0

--------------------


### requestPin(...)

```typescript
requestPin(options: RequestPinOptions) => Promise<RequestPinResult>
```

Asks the Android launcher to place a widget. What the person answers is not known.

| Param         | Type                                                            |
| ------------- | --------------------------------------------------------------- |
| **`options`** | <code><a href="#requestpinoptions">RequestPinOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#requestpinresult">RequestPinResult</a>&gt;</code>

**Since:** 9.0.0

--------------------


### addListener('action', ...)

```typescript
addListener(eventName: 'action', listenerFunc: () => void) => Promise<PluginListenerHandle>
```

Called when a widget is tapped while the app runs. Best effort, so still read on start and on resume.

| Param              | Type                       |
| ------------------ | -------------------------- |
| **`eventName`**    | <code>'action'</code>      |
| **`listenerFunc`** | <code>() =&gt; void</code> |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

**Since:** 9.0.0

--------------------


### Interfaces


#### WriteOptions

| Prop           | Type                | Description                                                        | Since |
| -------------- | ------------------- | ------------------------------------------------------------------ | ----- |
| **`snapshot`** | <code>object</code> | Any JSON object. Its shape is between the app and its own widgets. | 9.0.0 |


#### ReadResult

| Prop           | Type                                                                     | Description                                                              | Since |
| -------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ----- |
| **`snapshot`** | <code><a href="#record">Record</a>&lt;string, unknown&gt; \| null</code> | The stored object, or `null` when nothing was written or it was cleared. | 9.0.0 |


#### ActionsResult

| Prop          | Type                        | Since |
| ------------- | --------------------------- | ----- |
| **`actions`** | <code>WidgetAction[]</code> | 9.0.0 |


#### WidgetAction

| Prop       | Type                                                             | Description                                                                      | Since |
| ---------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----- |
| **`id`**   | <code>string</code>                                              | The plugin's own, another one for every tap: a repeated tap is recognised by it. | 9.0.0 |
| **`name`** | <code>string</code>                                              | The name the widget gave the tap.                                                | 9.0.0 |
| **`data`** | <code><a href="#record">Record</a>&lt;string, unknown&gt;</code> | What the widget sent with it, `{}` when nothing.                                 | 9.0.0 |
| **`at`**   | <code>string</code>                                              | The moment of the tap, ISO with the phone's offset.                              | 9.0.0 |


#### RemoveActionsOptions

| Prop      | Type                  | Since |
| --------- | --------------------- | ----- |
| **`ids`** | <code>string[]</code> | 9.0.0 |


#### WidgetsResult

| Prop          | Type                        | Since |
| ------------- | --------------------------- | ----- |
| **`widgets`** | <code>PlacedWidget[]</code> | 9.0.0 |


#### PlacedWidget

| Prop       | Type                | Description                                                                                        | Since |
| ---------- | ------------------- | -------------------------------------------------------------------------------------------------- | ----- |
| **`kind`** | <code>string</code> | iOS: the WidgetKit kind. Android: the simple class name of the provider.                           | 9.0.0 |
| **`size`** | <code>string</code> | iOS: the family, such as `systemSmall`. Android: the size it is drawn at in dp, such as `180x110`. | 9.0.0 |


#### RequestPinResult

| Prop            | Type                 | Description                                                            | Since |
| --------------- | -------------------- | ---------------------------------------------------------------------- | ----- |
| **`requested`** | <code>boolean</code> | `false` on iOS and where the launcher cannot place widgets for an app. | 9.0.0 |


#### RequestPinOptions

| Prop         | Type                | Description                                                            | Since |
| ------------ | ------------------- | ---------------------------------------------------------------------- | ----- |
| **`kind`**   | <code>string</code> | The simple class name of the provider.                                 | 9.0.0 |
| **`choice`** | <code>string</code> | The id of a choice from the snapshot, already made for the new widget. | 9.0.0 |


#### PluginListenerHandle

| Prop         | Type                                      |
| ------------ | ----------------------------------------- |
| **`remove`** | <code>() =&gt; Promise&lt;void&gt;</code> |


### Type Aliases


#### Record

Construct a type with a set of properties K of type T

<code>{ [P in K]: T; }</code>

</docgen-api>
