# Drawing a widget

You write the views: SwiftUI on iOS, a layout and a provider on Android. Every example here is in `example-app`, which CI builds.

## The snapshot

The snapshot is any JSON object. A widget is redrawn while your app is not running, so put finished values in it together with the date they belong to, and let the widget decide from the date whether they are still true.

## iOS

Read the snapshot with a `Decodable` of your own, and ask for one timeline entry per moment at which the widget looks different. The helpers come with the command:

```swift
let snapshot: DaySnapshot? = HomeWidgets.snapshot()
```

`HomeWidgets.dates()` answers now and every coming midnight; `dates(hours: [6, 18])` adds 6:00 and 18:00. They reach four midnights ahead; with the policy `.atEnd` the system then asks for the next ones.

A widget keeps the last snapshot across an app update, so your decoder must take a missing field: `snapshot()` returns `nil` when the decoding fails, and the widget then looks as if nothing was ever written.

A widget needs a `placeholder` or a `#Preview`, which is what the gallery shows. Several widgets go into one `WidgetBundle`.

## Android

A provider extends `HomeWidgetProvider` and answers `RemoteViews` from `render`; [the second widget](#a-second-widget) is a complete one. To redraw at more hours than midnight, override `hours(snapshot)` and answer, for example, `new int[] { 6, 18 }`.

`render` runs on every write, after a resize, at midnight, at those hours and when the clock or the time zone changes. The alarm is inexact and does not wake the phone. `HomeWidgetStore.read(context)` returns the snapshot anywhere else in your code.

## The helpers

In Swift `HomeWidgets`, which `sync` copies beside your files, so there is nothing to import:

| Swift                                                  | What it gives                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| `snapshot()`                                           | The snapshot as your `Decodable`, or `nil`                       |
| `dates(hours: [Int])`                                  | The moments of the timeline: now, midnights and the hours        |
| `record(_ name: String, _ data: [String: Any]) throws` | Keeps a tap, from the `AppIntent` of a [button](taps.md)         |
| `actions() -> [HomeWidgets.Action]`                    | The taps that wait, oldest first                                 |
| `choices(_ kind: String) -> [HomeWidgets.Choice]`      | What the snapshot offers to [choose](choices.md) for that widget |

In Java the methods of `ai.techprimo.homewidgets.HomeWidgetProvider`, which your provider extends:

| Java                                                                                                | What it does                                                                               |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp)` | Yours: draws one widget; `snapshot` is `null` without one                                  |
| `int[] hours(JSONObject snapshot)`                                                                  | Yours, if you like: hours to redraw at besides midnight; `snapshot` can be `null` here too |
| `PendingIntent open(Context context, String url)`                                                   | A tap that opens the app; `url` may be `null`                                              |
| `PendingIntent action(Context context, String name, JSONObject data)`                               | A tap that is kept; `data` may be `null`                                                   |
| `static List<HomeWidgetAction> actions(Context context)`                                            | The taps that wait, oldest first                                                           |
| `static String choice(Context context, int widgetId)`                                               | The id chosen for this widget, or `null`                                                   |

`HomeWidgetAction` and `HomeWidgetStore` are in the same package, `ai.techprimo.homewidgets`.

## Change the look

Edit the body of `ExampleView` in `home-widgets/ios/Widgets.swift` and `home-widgets/android/res/layout/example_widget.xml`, then run `sync` and build. An Android widget takes only the [views of RemoteViews](https://developer.android.com/reference/android/widget/RemoteViews): `TextView`, `ImageView`, `Button`, `ProgressBar`, `LinearLayout`, `FrameLayout` and a few more, and no `ConstraintLayout`.

## A second widget

`DayWidget` shows how many things are done today. It shows an image, so first put a `leaf.png` of your own into `home-widgets/shared/`: without it the Android build stops at `@drawable/leaf`.

On iOS add `home-widgets/ios/DayWidget.swift`, and `DayWidget()` under `ExampleWidget()` in the `WidgetBundle` of `Widgets.swift`. The `if #available` in `configuration` is for [choosing](choices.md) and needs its `DayChoice.swift`; leave it out if there is nothing to choose:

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

Its size and preview, `home-widgets/android/res/xml/day_widget_info.xml`. The last two lines are for [choosing](choices.md); leave them out if there is nothing to choose:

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

## An image

Put `leaf.png` into `home-widgets/shared/`. `DayWidget` shows it with `UIImage(named: "leaf.png")` in Swift, the extension included, and with `@drawable/leaf` in the layout.

## A value that turns at midnight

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

## The lock screen on iOS

`.accessoryCircular` in `supportedFamilies` puts `DayWidget` on the lock screen, and `DayView` draws a `Gauge` for that family. The others are `.accessoryRectangular` and `.accessoryInline`. The system draws them in one colour. On Android this plugin has no lock screen widget.
