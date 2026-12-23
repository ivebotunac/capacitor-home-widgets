import { registerPlugin } from '@capacitor/core';

import type { HomeWidgetsPlugin } from './definitions';

const HomeWidgets = registerPlugin<HomeWidgetsPlugin>('HomeWidgets', {
  web: () => import('./web').then((m) => new m.HomeWidgetsWeb()),
});

export * from './definitions';
export { HomeWidgets };
