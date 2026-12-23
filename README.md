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

`sync` is safe to repeat: a second run changes nothing. It takes away the files an earlier run added and you have since removed, and it refuses to write over a file it did not add. Run it again after `npx cap add`, after changing the folder, and after changing the app's version or signing team, which the widget target copies from the app target.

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
    protected RemoteViews render(Context context, JSONObject snapshot, int widthDp, int heightDp) {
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

## Taps

On iOS use `widgetURL` or `Link`; on Android `open(context, url)`. Either way the url reaches the `appUrlOpen` listener of `@capacitor/app`.

## API

<docgen-index>

* [`write(...)`](#write)
* [`read()`](#read)
* [`clear()`](#clear)
* [`getWidgetCount()`](#getwidgetcount)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

What the widgets show is one JSON object, the snapshot. The app writes it, the widgets only read it.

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

Removes the snapshot and redraws, so the widgets show their state without one.

**Since:** 9.0.0

--------------------


### getWidgetCount()

```typescript
getWidgetCount() => Promise<WidgetCountResult>
```

How many widgets of this app are on the home and lock screens.

**Returns:** <code>Promise&lt;<a href="#widgetcountresult">WidgetCountResult</a>&gt;</code>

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


#### WidgetCountResult

| Prop        | Type                | Since |
| ----------- | ------------------- | ----- |
| **`count`** | <code>number</code> | 9.0.0 |


### Type Aliases


#### Record

Construct a type with a set of properties K of type T

<code>{ [P in K]: T; }</code>

</docgen-api>
