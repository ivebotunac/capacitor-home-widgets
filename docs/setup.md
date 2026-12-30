# The folder and the commands

`home-widgets/` is the source of your widgets. Keep it in git; what the commands write into `ios/` and `android/` is a copy.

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

## The commands

| Command                             | What it does                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `npx capacitor-home-widgets add`    | Writes the example into an empty folder, then syncs                                      |
| `npx capacitor-home-widgets sync`   | Copies the folder into `ios/` and `android/` and wires it up                             |
| `npx capacitor-home-widgets doctor` | Names what is missing and what to do, and exits 1 if anything is; `--json` for a machine |
| `npx capacitor-home-widgets remove` | Takes out of `ios/` and `android/` what `sync` put there                                 |

`--dir <path>` uses another folder than `home-widgets`.

`sync` is safe to repeat: a second run changes nothing. It takes away the files an earlier run added and you have since removed, and it refuses to write over a file it did not add. Run it again after `npx cap add`, after changing the folder, and after changing the app's version or signing team, which the widget target copies from the app target. Until then `doctor` names a version or a bundle id that does not fit the app's, and every file that differs from its copy. A platform without its native project does not count as missing: it is named, `null` in `--json`, and the exit code stays 0.

`sync` keeps the list of what it added in `ios/App/.home-widgets-files.json` and `android/app/.home-widgets-files.json`. Where `ios/` and `android/` are in git, commit these two with them: without the list the next change of a widget stops `sync`, which takes its own copy for a file of yours.

On iOS the app's bundle id must be in the Xcode project: `sync` does not read an `.xcconfig`, and stops when it finds none. Setting names in needless quotes lose them, as when Xcode saves the project.

The commands sign, register and upload nothing.

## The Apple Developer account

For a release build, register the App Group and the widget's bundle id, `<app id>.widgets`, in your Apple Developer account and turn the App Groups capability on for both. Xcode does this with automatic signing.

## Backup

The snapshot is part of the phone's backup (the App Group's file on iOS, `SharedPreferences` on Android). If it must not be, exclude it in your app or call `clear()`.

## Removing the plugin

```bash
npx capacitor-home-widgets remove
npm uninstall capacitor-home-widgets
npx cap sync
```

Take the calls out of your code too. `remove` leaves `home-widgets/`, and the App Group in the app's entitlements, which the app may use for something else.
