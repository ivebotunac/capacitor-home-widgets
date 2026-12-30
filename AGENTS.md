# capacitor-home-widgets, for a coding agent

Read this before you add or change a widget in an app. The [README](README.md) next to this file has the API, and `docs/` the complete recipes: [drawing a widget](docs/widgets.md), [taps](docs/taps.md), [choosing what it shows](docs/choices.md), [the folder and the commands](docs/setup.md), [when something goes wrong](docs/troubleshooting.md). To change the plugin itself, read [CONTRIBUTING.md](https://github.com/ivebotunac/capacitor-home-widgets/blob/main/CONTRIBUTING.md).

## What it does

- `HomeWidgets.write({ snapshot })` in the app stores one JSON object and redraws every widget from it.
- `npx capacitor-home-widgets sync` copies `home-widgets/` into `ios/` and `android/` and wires it up: the extension target, the App Group, the manifest receivers.
- A tap can open the app with a url, or be kept for the app while it stays closed.

It does not draw: you write the views, in SwiftUI and in Android layouts. It has no Live Activities, no watch widgets, no updates by push, and nothing to show on the web.

## Steps

Run them in the folder of `capacitor.config`, with `ios/` and `android/` already added.

1. Look at the app's Capacitor: `npm ls @capacitor/core`. The plugin needs 9. Then `npm install capacitor-home-widgets && npx cap sync`.
2. `npx capacitor-home-widgets add`, once. It writes an example into `home-widgets/`.
3. Edit the views in `home-widgets/`, and call `HomeWidgets.write` in the app wherever the numbers change and on every start.
4. `npx capacitor-home-widgets sync` after every change in `home-widgets/`.
5. `npx capacitor-home-widgets doctor`, or `doctor --json`. It exits 1 and names each thing missing with its fix. A platform with no native project is only named.
6. Build both platforms, then say what is left for a person.

## Which file for what

| To change | Edit |
| --- | --- |
| What a widget looks like | `home-widgets/ios/*.swift`, `home-widgets/android/res/layout/*.xml` |
| What it reads and works out | the `TimelineProvider` in Swift, `render` in the Java provider ([the helpers](docs/widgets.md#the-helpers)) |
| What a person can choose for it | `choices` in the snapshot; the `AppIntentConfiguration` in Swift, `android:configure` in `*_info.xml` ([how](docs/choices.md)) |
| Its name and sizes in the gallery | the `Widget` in Swift, `home-widgets/android/res/xml/*_info.xml` |
| Images of both platforms | `home-widgets/shared/` |
| Colours and texts on Android | a file of a new name, not `strings.xml`, in `home-widgets/android/res/values/`; `values-night/` for dark |
| Which widgets there are | the `WidgetBundle` in Swift, `android.widgets` in `home-widgets/config.json` |

Never edit what `sync` copied into `ios/App/<target>/` or `android/app/src/main/`: the next `sync` writes over it.

## Rules a widget keeps

- Write finished values and texts. A widget does not call your API or your app's code.
- Write a number with the date it belongs to and compare it with today when drawing. The widget is redrawn at midnight with the app closed, and must not show yesterday's number as today's. On iOS `HomeWidgets.dates()` gives the entries, four midnights ahead. The same goes for a tap that waits: its day is in `at`.
- Every field can be missing: before the first `write`, and after an update that adds a field. In Swift make the fields optional.
- `write` replaces the whole snapshot, which all widgets share.
- Write a signed-out snapshot or call `clear()` at sign-out.
- Taps that wait may come twice, and are recognised by `id`. Save first, remove after, name the applied ids in the snapshot, and run `takeTaps`, `write` and `clear` one at a time.
- Buttons inside an iOS widget need iOS 17; put them in `if #available(iOS 17.0, *)`.

## Checking without a phone

- `npx capacitor-home-widgets doctor`
- iOS: `xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS Simulator' CODE_SIGN_IDENTITY=- build` (`-workspace ios/App/App.xcworkspace` with CocoaPods)
- Android: `cd android && ./gradlew assembleDebug`
- On a simulator or an emulator: start the app once, then add the widget from the gallery.

## What only a person can do

- In the Apple Developer account, for a phone or a release: register the App Group of `config.json` and the bundle id `<app id>.<bundleIdSuffix>`, and turn App Groups on for it and for the app's own. Xcode does this by itself with automatic signing and a signed-in team.
- Look at the widget on a phone, also on a dark and a tinted home screen.

Google Play needs nothing.
