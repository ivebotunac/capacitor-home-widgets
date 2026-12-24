import { WebPlugin } from '@capacitor/core';

import type { ActionsResult, HomeWidgetsPlugin, ReadResult, RequestPinResult, WidgetsResult } from './definitions';

/** There are no widgets on the web, so an app calls all of this without asking where it runs. */
export class HomeWidgetsWeb extends WebPlugin implements HomeWidgetsPlugin {
  async write(): Promise<void> {
    // Nothing to redraw
  }

  async read(): Promise<ReadResult> {
    return { snapshot: null };
  }

  async clear(): Promise<void> {
    // Nothing was kept
  }

  async getActions(): Promise<ActionsResult> {
    return { actions: [] };
  }

  async removeActions(): Promise<void> {
    // Nothing waits
  }

  async getWidgets(): Promise<WidgetsResult> {
    return { widgets: [] };
  }

  async requestPin(): Promise<RequestPinResult> {
    return { requested: false };
  }
}
