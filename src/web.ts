import { WebPlugin } from '@capacitor/core';

import type { ActionsResult, HomeWidgetsPlugin, ReadResult, RequestPinResult, WidgetsResult } from './definitions';

export class HomeWidgetsWeb extends WebPlugin implements HomeWidgetsPlugin {
  async write(): Promise<void> {
    throw this.unimplemented('Widgets exist on iOS and Android only.');
  }

  async read(): Promise<ReadResult> {
    throw this.unimplemented('Widgets exist on iOS and Android only.');
  }

  async clear(): Promise<void> {
    throw this.unimplemented('Widgets exist on iOS and Android only.');
  }

  async getActions(): Promise<ActionsResult> {
    return { actions: [] };
  }

  async removeActions(): Promise<void> {
    // Nothing waits on the web
  }

  async getWidgets(): Promise<WidgetsResult> {
    return { widgets: [] };
  }

  async requestPin(): Promise<RequestPinResult> {
    return { requested: false };
  }
}
