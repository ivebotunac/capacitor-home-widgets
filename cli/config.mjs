import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Problem, read, walk } from './files.mjs';

export function loadConfig(root, dir) {
  const folder = join(root, dir);
  const file = join(folder, 'config.json');
  if (!existsSync(file)) throw new Problem(`No ${dir}/config.json. Run: npx capacitor-home-widgets add`);
  const config = JSON.parse(read(file));
  if (!/^group\.[\w.-]+$/.test(config.appGroup ?? '')) {
    throw new Problem(`${dir}/config.json: appGroup must be a name like group.com.example.app`);
  }
  if (config.ios && !/^[A-Za-z][A-Za-z0-9]*$/.test(config.ios.target ?? '')) {
    throw new Problem(`${dir}/config.json: ios.target must be a name of letters and digits`);
  }
  for (const widget of config.android?.widgets ?? []) {
    if (!widget.provider || !widget.info) {
      throw new Problem(`${dir}/config.json: every android widget needs a provider and an info`);
    }
  }
  // Both platforms take these, and Android allows nothing else in a resource name
  const shared = walk(join(folder, 'shared'));
  const unfit = shared.find((name) => !/^[a-z][a-z0-9_]*\.(png|webp|jpg)$/.test(name));
  if (unfit) throw new Problem(`${dir}/shared/${unfit}: use png, webp or jpg files named with a-z, 0-9 and _`);
  return { ...config, folder, shared };
}
