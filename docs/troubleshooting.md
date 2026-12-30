# When something goes wrong

Run `npx capacitor-home-widgets doctor` first.

| What you see                                             | Why                                                                              | What to do                                                                       |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| The widget is not in the gallery                         | The app was not built after `sync`, or never opened                              | Run `sync`, build, open the app once                                             |
| iOS always shows "Open the app"                          | Nothing was written, or the `Decodable` misses a field and `snapshot()` is `nil` | Make every field optional                                                        |
| `write` fails with "No App Group"                        | The app is signed without the App Group                                          | `doctor`, then turn App Groups on in the Apple account or in Xcode's Signing tab |
| Xcode says a profile does not support App Groups         | The group or the widget's bundle id is not registered                            | [The Apple Developer account](setup.md#the-apple-developer-account)              |
| Yesterday's number in the morning                        | The number is drawn without its date                                             | [A value that turns at midnight](widgets.md#a-value-that-turns-at-midnight)      |
| `getLaunchUrl()` has no url on Android                   | It comes to the listener only                                                    | [A tap that opens a screen](taps.md#a-tap-that-opens-a-screen)                   |
| An image is missing in a release build on Android        | Resource shrinking took it, since it is looked up by name                        | Name it in a `tools:keep` file in `res/raw`                                      |
| After a tap the iOS widget shows the number of before it | Seen on the simulator of iOS 27.3: the change of the text stands still           | `.contentTransition(.identity)` on the view, as in the example                   |
| An image is one white shape on iOS 18 and later          | The home screen is tinted or clear                                               | `.widgetAccentedRenderingMode(.desaturated)` on the `Image`                      |
| Xcode says "Cycle inside App"                            | A script phase of the app stands before the phase that embeds the widget         | Run `sync`, which puts them in order                                             |
