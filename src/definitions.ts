import type { PluginListenerHandle } from '@capacitor/core';

/**
 * What the widgets show is one JSON object, the snapshot. The app writes it, the widgets only read it.
 * What a person taps in a widget waits as an action until the app takes it.
 * On the web every call resolves and does nothing.
 */
export interface HomeWidgetsPlugin {
  /**
   * Stores the snapshot and redraws every widget of the app, replacing the one before.
   *
   * Put finished values in it, with their date: a widget is redrawn while the app is not running.
   *
   * @since 9.0.0
   */
  write(options: WriteOptions): Promise<void>;

  /**
   * The snapshot the widgets currently read.
   *
   * @since 9.0.0
   */
  read(): Promise<ReadResult>;

  /**
   * Removes the snapshot and every action that waits, and redraws, so the widgets show their state without one.
   *
   * @since 9.0.0
   */
  clear(): Promise<void>;

  /**
   * The taps that wait for the app, oldest first. At most 200 wait; the oldest go first.
   *
   * Read them on start and on resume, apply them, save, and only then call `removeActions`:
   * a crash in between repeats an action and never loses it.
   *
   * @since 9.0.0
   */
  getActions(): Promise<ActionsResult>;

  /**
   * Removes the actions the app has applied and redraws. An unknown id is not an error.
   *
   * @since 9.0.0
   */
  removeActions(options: RemoveActionsOptions): Promise<void>;

  /**
   * The widgets of this app on the home and lock screens. Rejects when they cannot be read.
   *
   * @since 9.0.0
   */
  getWidgets(): Promise<WidgetsResult>;

  /**
   * Asks the Android launcher to place a widget. What the person answers is not known.
   *
   * @since 9.0.0
   */
  requestPin(options: RequestPinOptions): Promise<RequestPinResult>;

  /**
   * Called when a widget is tapped while the app runs. Best effort, so still read on start and on resume.
   *
   * @since 9.0.0
   */
  addListener(eventName: 'action', listenerFunc: () => void): Promise<PluginListenerHandle>;
}

/**
 * @since 9.0.0
 */
export interface WriteOptions {
  /**
   * Any JSON object. Its shape is between the app and its own widgets.
   *
   * @since 9.0.0
   */
  snapshot: object;
}

/**
 * @since 9.0.0
 */
export interface ReadResult {
  /**
   * The stored object, or `null` when nothing was written or it was cleared.
   *
   * @since 9.0.0
   */
  snapshot: Record<string, unknown> | null;
}

/**
 * @since 9.0.0
 */
export interface WidgetAction {
  /**
   * The plugin's own, another one for every tap: a repeated tap is recognised by it.
   *
   * @since 9.0.0
   */
  id: string;

  /**
   * The name the widget gave the tap.
   *
   * @since 9.0.0
   */
  name: string;

  /**
   * What the widget sent with it, `{}` when nothing.
   *
   * @since 9.0.0
   */
  data: Record<string, unknown>;

  /**
   * The moment of the tap, ISO with the phone's offset.
   *
   * @since 9.0.0
   */
  at: string;
}

/**
 * @since 9.0.0
 */
export interface ActionsResult {
  /**
   * @since 9.0.0
   */
  actions: WidgetAction[];
}

/**
 * @since 9.0.0
 */
export interface RemoveActionsOptions {
  /**
   * @since 9.0.0
   */
  ids: string[];
}

/**
 * @since 9.0.0
 */
export interface PlacedWidget {
  /**
   * iOS: the WidgetKit kind. Android: the simple class name of the provider.
   *
   * @since 9.0.0
   */
  kind: string;

  /**
   * iOS: the family, such as `systemSmall`. Android: the size it is drawn at in dp, such as `180x110`.
   *
   * @since 9.0.0
   */
  size: string;
}

/**
 * @since 9.0.0
 */
export interface WidgetsResult {
  /**
   * @since 9.0.0
   */
  widgets: PlacedWidget[];
}

/**
 * @since 9.0.0
 */
export interface RequestPinOptions {
  /**
   * The simple class name of the provider.
   *
   * @since 9.0.0
   */
  kind: string;

  /**
   * The id of a choice from the snapshot, already made for the new widget.
   *
   * @since 9.0.0
   */
  choice?: string;
}

/**
 * @since 9.0.0
 */
export interface RequestPinResult {
  /**
   * `false` on iOS and where the launcher cannot place widgets for an app.
   *
   * @since 9.0.0
   */
  requested: boolean;
}
