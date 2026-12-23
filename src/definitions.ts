/**
 * What the widgets show is one JSON object, the snapshot. The app writes it, the widgets only read it.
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
   * Removes the snapshot and redraws, so the widgets show their state without one.
   *
   * @since 9.0.0
   */
  clear(): Promise<void>;

  /**
   * How many widgets of this app are on the home and lock screens.
   *
   * @since 9.0.0
   */
  getWidgetCount(): Promise<WidgetCountResult>;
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
export interface WidgetCountResult {
  /**
   * @since 9.0.0
   */
  count: number;
}
