# Home screen widgets of this app

The widgets of `capacitor-home-widgets`. This folder is the source; keep it in git.

| File | What it is |
| --- | --- |
| `config.json` | The App Group, the iOS target and the list of Android widgets |
| `ios/` | The widgets in SwiftUI; the `WidgetBundle` lists them |
| `android/java/` | One provider per widget; `render` fills the layout |
| `android/res/` | The layouts, and the size and preview of each widget in `xml/` |
| `shared/` | Images for both, when you add some: png, webp or jpg, named with a-z, 0-9 and _ |

After every change here:

1. `npx capacitor-home-widgets sync`
2. Build and run the app.
3. When something is not right: `npx capacitor-home-widgets doctor`

If this folder is not `home-widgets`, add `--dir {{dir}}` to both commands. Do not edit the copies in `ios/` and `android/`: `sync` writes over them.

The app fills the widgets with `HomeWidgets.write({ snapshot })`. Rules, for people and for coding agents: `node_modules/capacitor-home-widgets/AGENTS.md`. Recipes: the `docs/` folder beside it.
