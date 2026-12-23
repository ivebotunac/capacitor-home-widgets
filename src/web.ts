import { WebPlugin } from '@capacitor/core';

import type { HomeWidgetsPlugin, ReadResult, WidgetCountResult } from './definitions';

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

  async getWidgetCount(): Promise<WidgetCountResult> {
    throw this.unimplemented('Widgets exist on iOS and Android only.');
  }
}
