---
name: capacitor-home-widgets
description: Add or change a home screen or lock screen widget in a Capacitor or Ionic app with the capacitor-home-widgets plugin - SwiftUI WidgetKit widgets on iOS and app widgets on Android, the data they show, buttons that work while the app stays closed, and widgets a person sets up. Use when an app needs a widget, when a widget shows old, empty or yesterday's data, or when it is missing from the gallery or from the Xcode project. Not for Live Activities, watch widgets or updates by push.
license: MIT
---

# Capacitor Home Widgets

The instructions ship with the plugin, so they always match the version the app has.

1. Look for `node_modules/capacitor-home-widgets/AGENTS.md`. When the plugin is not installed, check the app's Capacitor (`npm ls @capacitor/core`): the plugin needs 9. Then run `npm install capacitor-home-widgets && npx cap sync`.
2. Read that `AGENTS.md` whole and work by its steps and rules. It names the guide in `docs/` for each task.
3. End with `npx capacitor-home-widgets doctor`, with what was built, and with what a person still has to do in the Apple Developer account and on a phone.
