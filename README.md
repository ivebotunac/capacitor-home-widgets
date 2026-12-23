# capacitor-home-widgets

Home screen and lock screen widgets for Capacitor apps on iOS and Android.

- One call, `write`, stores what the widgets show and redraws them.
- One command adds your widgets to the generated `ios/` and `android/` projects from a folder you keep in git.
- You write the views, in SwiftUI and in Android layouts. The plugin does the rest: the widget extension target, the App Group, the manifest receiver and the redraw at midnight.

Capacitor 9, iOS 16 and later, Android 8 (API 26) and later.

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
  config.json
  shared/        images both platforms use: png, webp or jpg, named with a-z, 0-9 and _
  ios/           Swift files, asset catalogs, and optionally Info.plist and .entitlements keys to merge
  android/
    java/        providers and helpers, under their package folders
    res/         layouts, drawables and appwidget-provider files
```

```json
{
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

Leave out `ios` or `android` to skip that platform. A widget of Android can also take a `label`, a string resource such as `@string/widget_name`, for the widget picker.

## Commands

| Command | What it does |
| --- | --- |
| `npx capacitor-home-widgets add` | Writes the example into an empty folder, then syncs |
| `npx capacitor-home-widgets sync` | Copies the folder into `ios/` and `android/` and wires it up |
| `npx capacitor-home-widgets doctor` | Names what is missing and exits 1 if anything is |

`--dir <path>` uses another folder than `home-widgets`.

`sync` is safe to repeat: a second run changes nothing. It takes away the files an earlier run added and you have since removed, and it refuses to write over a file it did not add. Run it again after `npx cap add`, after changing the folder, and after changing the app's version or signing team, which the widget target copies from the app target. Until then `doctor` names a version or a bundle id that does not fit the app's.

On iOS the app's bundle id must be in the Xcode project: `sync` does not read an `.xcconfig`, and stops when it finds none. Setting names in needless quotes lose them, as when Xcode saves the project.

The commands sign, register and upload nothing.

## Writing and reading

```ts
import { HomeWidgets } from 'capacitor-home-widgets';

await HomeWidgets.write({ snapshot: { title: 'Today', text: '2 of 3', day: '2030-01-31' } });
```

The snapshot is any JSON object. A widget is redrawn while your app is not running, so put finished values in it together with the date they belong to, and let the widget decide from the date whether they are still true.

## Backup

The snapshot is part of the phone's backup (the App Group's file on iOS, `SharedPreferences` on Android). If it must not be, exclude it in your app or call `clear()`.

## iOS

Read the snapshot with a `Decodable` of your own, and ask for one timeline entry per moment at which the widget looks different. Both helpers come with the command:

```swift
let snapshot: Snapshot? = HomeWidgets.snapshot()
let dates = HomeWidgets.dates(hours: [6, 18]) // now, then every coming midnight, 6:00 and 18:00
```

A widget keeps the last snapshot across an app update, so your decoder must take a missing field: `snapshot()` returns `nil` when the decoding fails, and the widget then looks as if nothing was ever written.

A widget needs a `placeholder` or a `#Preview`, which is what the gallery shows. Several widgets go into one `WidgetBundle`.

For a release build, register the App Group and the widget's bundle id, `<app id>.widgets`, in your Apple Developer account and turn the App Groups capability on for both. Xcode does this with automatic signing.

## Android

A provider extends `HomeWidgetProvider` and returns `RemoteViews`:

```java
public class ExampleWidget extends HomeWidgetProvider {

    @Override
    protected RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.example_widget);
        views.setTextViewText(R.id.example_title, snapshot == null ? "Open the app" : snapshot.optString("title"));
        views.setOnClickPendingIntent(R.id.example_root, open(context, "myapp://today"));
        return views;
    }

    // Besides midnight, redraw at these hours
    @Override
    protected int[] hours(JSONObject snapshot) {
        return new int[] { 6, 18 };
    }
}
```

`render` runs on every write, after a resize, at midnight, at those hours and when the clock or the time zone changes. The alarm is inexact and does not wake the phone. `HomeWidgetStore.read(context)` returns the snapshot anywhere else in your code.

## Taps that open the app

On iOS use `widgetURL` or `Link`; on Android `open(context, url)`. Either way the url reaches the `appUrlOpen` listener of `@capacitor/app`, also when the tap starts the app. Read it there: on Android `getLaunchUrl()` does not have it.

## Taps that do not

A button can also leave the app closed. The tap is kept, with its name, data and time, until the app takes it.

On iOS a widget has buttons from iOS 17. The intent runs in the widget's own process, and the widget is redrawn after it:

```swift
@available(iOS 17.0, *)
struct DoneIntent: AppIntent {
    static let title: LocalizedStringResource = "Done"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        try HomeWidgets.record("done", ["item": "42"])
        return .result()
    }
}

// In the view, inside if #available(iOS 17.0, *)
Button("Done", intent: DoneIntent())
```

On Android, in `render`:

```java
views.setOnClickPendingIntent(R.id.done, action(context, "done", new JSONObject(Map.of("item", "42"))));
```

The snapshot does not change by itself: draw it together with what waits, from `HomeWidgets.actions()` in Swift and `actions(context)` in Java, so a tap shows at once.

In the app, read on start, on resume and on the `action` event. Save first and remove after: a crash in between then repeats a tap, which your code must allow, and never loses it. Name the applied ids in the snapshot that already holds their effect.

```ts
const { actions } = await HomeWidgets.getActions();
const ids = actions.map(({ id }) => id);
for (const action of actions) await apply(action);
await HomeWidgets.write({ snapshot: { ...numbers(), applied: ids } });
await HomeWidgets.removeActions({ ids });
```

The widget leaves out the waiting taps whose `id` is in `applied`. Without that it draws a tap twice between `write` and `removeActions`, or, the other way round, not at all for a moment. `applied` is a name of your own, not one the plugin reads; the example that `add` writes does this on both platforms. In Swift read `HomeWidgets.actions()` before `HomeWidgets.snapshot()`.

At most 200 taps wait; past that the oldest go.

## Choosing what a widget shows

Offer the choices in the snapshot, per kind of widget:

```ts
await HomeWidgets.write({ snapshot: { choices: { ExampleWidget: [{ id: '42', title: 'Garden' }] } } });
```

On Android name the plugin's screen in the widget's `appwidget-provider` file, and read the answer in `render` with `choice(context, widgetId)`. It is `null` when nothing was chosen or the choice is no longer offered.

```xml
android:configure="ai.techprimo.homewidgets.HomeWidgetChoiceActivity"
android:widgetFeatures="reconfigurable"
```

`requestPin({ kind, choice })` places the widget with that choice made. The launcher of Android and of Pixel phones does not open the choosing screen for a pinned widget, whatever `widgetFeatures` says. Another maker's launcher may.

On iOS use an `AppIntentConfiguration` of your own (iOS 17) whose `EntityQuery` answers from `HomeWidgets.choices("ExampleWidget")`.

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

| Prop       | Type                                                             | Description                                         | Since |
| ---------- | ---------------------------------------------------------------- | --------------------------------------------------- | ----- |
| **`id`**   | <code>string</code>                                              |                                                     | 9.0.0 |
| **`name`** | <code>string</code>                                              | The name the widget gave the tap.                   | 9.0.0 |
| **`data`** | <code><a href="#record">Record</a>&lt;string, unknown&gt;</code> | What the widget sent with it, `{}` when nothing.    | 9.0.0 |
| **`at`**   | <code>string</code>                                              | The moment of the tap, ISO with the phone's offset. | 9.0.0 |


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
