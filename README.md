<h1 align="center">Capacitor Home Widgets</h1>
<p align="center"><strong><code>capacitor-home-widgets</code></strong></p>
<p align="center">
  Home screen and lock screen widgets for your Capacitor app.<br>
  One call writes what they show, one command puts them into the iOS and Android projects.<br>
  Ready for coding agents: their instructions are in the package.
</p>
<p align="center">
  <a href="https://github.com/ivebotunac/capacitor-home-widgets/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/ivebotunac/capacitor-home-widgets/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status"></a>
  <a href="https://www.npmjs.com/package/capacitor-home-widgets"><img src="https://img.shields.io/npm/v/capacitor-home-widgets?style=flat-square" alt="npm version"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Capacitor-9-119eff?style=flat-square" alt="Capacitor 9"></a>
  <a href="#for-coding-agents"><img src="https://img.shields.io/badge/coding_agents-ready-7c3aed?style=flat-square" alt="Ready for coding agents"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/npm/l/capacitor-home-widgets?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ivebotunac/capacitor-home-widgets/main/.github/images/widgets-ios.webp" width="698" alt="Six widgets on iOS: counters with buttons, a level, a greeting and a week in dark colours">
</p>
<p align="center"><sub>On iOS. The buttons count while the app stays closed.</sub></p>
<p align="center">
  <img src="https://raw.githubusercontent.com/ivebotunac/capacitor-home-widgets/main/.github/images/widgets-android.webp" width="698" alt="Two widgets on Android, a list of notes and a record button with the latest notes, each in light and dark colours">
</p>
<p align="center"><sub>On Android, in light and dark. A tap on a row opens it in the app.</sub></p>

You draw the widgets, in SwiftUI and in Android layouts, and keep them in one folder in git. The plugin does the rest: the
widget extension in Xcode, the App Group, the Android manifest, the data and the redraw at midnight.

## What works where

|                                                         |  iOS   |        Android         |
| ------------------------------------------------------- | :----: | :--------------------: |
| Widgets on the home screen                              |  Yes   |          Yes           |
| Widgets on the lock screen                              |  Yes   |           -            |
| Redraw at midnight and at hours you name, app closed    |  Yes   |          Yes           |
| A tap that opens a screen of the app                    |  Yes   |          Yes           |
| A tap that is kept for the app, which stays closed      | iOS 17 |          Yes           |
| A person chooses what each widget shows                 | iOS 17 |          Yes           |
| The app offers to place a widget                        |   -    | Where the launcher can |
| The app lists the widgets that are placed               |  Yes   |          Yes           |

It has no Live Activities, no watch widgets and no updates by push. On the web every call resolves and does nothing, so
your code needs no guard.

## Install

```bash
npm install capacitor-home-widgets
npx cap sync
npx capacitor-home-widgets add
```

| Capacitor | Plugin | Minimum versions           |
| --------- | ------ | -------------------------- |
| `9.x`     | `9.x`  | iOS 16, Android 8 (API 26) |

The major version follows Capacitor's.

`add` writes an example widget for each platform into `home-widgets/` and wires it into `ios/` and `android/`. Build and run
the app, then put the widget on the home screen.

## Usage

**1. Write what the widgets show**, whenever it changes and on every start of the app:

```ts
import { HomeWidgets } from 'capacitor-home-widgets';

await HomeWidgets.write({ snapshot: { title: 'Today', text: '2 of 3' } });
```

**2. Draw it.** On iOS in `home-widgets/ios/Widgets.swift`:

```swift
Text(entry.snapshot?.title ?? "Home Widgets").font(.headline)
Text(entry.snapshot?.text ?? "Open the app").font(.subheadline).foregroundColor(.secondary)
```

On Android in `home-widgets/android/java/`, over a layout in `res/`:

```java
RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.example_widget);
views.setTextViewText(R.id.example_title, snapshot == null ? "Home Widgets" : snapshot.optString("title", "Home Widgets"));
views.setTextViewText(R.id.example_text, snapshot == null ? "Open the app" : snapshot.optString("text", "Open the app"));
```

**3. Bring the change into the native projects** and build the app:

```bash
npx capacitor-home-widgets sync
```

When something is missing, `npx capacitor-home-widgets doctor` names it and says what to do.

## Guides

| Guide                                                | What is in it                                                                     |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| [The folder and the commands](docs/setup.md)         | `config.json`, what each command does, the Apple account, removing the plugin     |
| [Drawing a widget](docs/widgets.md)                  | A complete second widget, images, a value that turns at midnight, the lock screen |
| [Taps](docs/taps.md)                                 | Opening a screen, buttons that leave the app closed, clearing at sign-out         |
| [Choosing what a widget shows](docs/choices.md)      | A widget each person sets up for themselves                                       |
| [When something goes wrong](docs/troubleshooting.md) | What you see, why, and what to do                                                 |

## For coding agents

The plugin is ready for Claude Code, Cursor, Codex and other coding agents. Its instructions, [AGENTS.md](AGENTS.md), are in
the npm package with the guides, so an agent reads the ones for the version you have: the steps, the rules a widget keeps,
and what it has to leave to you. Install the skill once and your agent finds them by itself:

```bash
npx skills add ivebotunac/capacitor-home-widgets
```

Or add this line to the `AGENTS.md` or `CLAUDE.md` of your app:

```
Before you touch a widget, read node_modules/capacitor-home-widgets/AGENTS.md.
```

Then ask for what you want, such as "add a widget with today's tasks and a button that ticks one off".

## Example app

[`example-app/`](./example-app) has two widgets, with taps, a choice and a lock screen widget.

```bash
git clone https://github.com/ivebotunac/capacitor-home-widgets.git
cd capacitor-home-widgets && npm install && npm run build
cd example-app && npm run ios     # or: npm run android
npx cap open ios                  # or: npx cap open android
```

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

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](./CONTRIBUTING.md) says how to build and check a change, and
[CHANGELOG.md](./CHANGELOG.md) lists what each version brought.

## License

[MIT](./LICENSE)
