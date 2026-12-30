# Taps

A tap in a widget can open the app, or be kept for the app while it stays closed.

## Taps that open the app

On iOS use `widgetURL` or `Link`; on Android `open(context, url)`. Either way the url reaches the `appUrlOpen` listener of `@capacitor/app`, also when the tap starts the app. Read it there: on Android `getLaunchUrl()` does not have it.

### A tap that opens a screen

[`DayWidget`](widgets.md#a-second-widget) opens `myapp://day`: `widgetURL` in Swift, `open(context, url)` in Java. The url goes to your own app only, so the scheme needs no registration. In the app, with `@capacitor/app`:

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

| Field  | What it is                                  | Swift                            | Java                            |
| ------ | ------------------------------------------- | -------------------------------- | ------------------------------- |
| `id`   | The plugin's own, another one for every tap | `action.id`                      | `action.id`                     |
| `name` | What you called it, `"tap"` here            | `action.name`                    | `action.name`                   |
| `data` | What it carries                             | `action.data["item"] as? String` | `action.data.optString("item")` |
| `at`   | The moment, ISO with the phone's offset     | `action.at`                      | `action.at`                     |

The snapshot does not change by itself: draw it together with what waits, from `HomeWidgets.actions()` in Swift and `actions(context)` in Java, so a tap shows at once. Leave out the ones the snapshot already holds, by the `applied` it names (below). In Swift read the taps first:

```swift
let waiting = HomeWidgets.actions()
let snapshot: Snapshot? = HomeWidgets.snapshot()
let applied = snapshot?.applied ?? []
let taps = (snapshot?.taps ?? 0) + waiting.filter { !applied.contains($0.id) }.count
```

```java
int taps = snapshot == null ? 0 : snapshot.optInt("taps");
String applied = snapshot == null ? "" : snapshot.optString("applied");
for (HomeWidgetAction action : actions(context)) if (!applied.contains(action.id)) taps++;
```

This is a total that runs on. For a number that belongs to a day, count only the taps of the day you draw: the first ten characters of `at` are the tap's day, to compare with the entry's date in Swift and with `LocalDate.now()` in Java. Otherwise a tap of yesterday evening counts as today's after midnight. In `save` too, book a tap on its own day.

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

A start, a resume and an `action` can come together, and so can a sign-out. Put your other calls of `write` and `clear` through `inTurn` as well, or one lands between the `write` and the `removeActions` here. Inside `save` do not call `inTurn`: it would wait for itself. A change made in the app goes the same way:

```ts
import { HomeWidgets } from 'capacitor-home-widgets';
import { inTurn } from './taps';

/** change is yours: it stores what the person did in the app, and answers the new snapshot. */
export function writeChange(change: () => Promise<Record<string, unknown>>) {
  return inTurn(async () => HomeWidgets.write({ snapshot: await change() }));
}
```

The widget leaves out the waiting taps whose `id` is in `applied`. Without that it draws a tap twice between `write` and `removeActions`, or, the other way round, not at all for a moment. Keep `applied` with your data and put it into every snapshot, also one that `writeChange` writes: a tap can still wait when a `removeActions` failed. `applied` is a name of your own, not one the plugin reads; the example that `add` writes does this on both platforms.

At most 200 taps wait; past that the oldest go.

## Clearing at sign-out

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
