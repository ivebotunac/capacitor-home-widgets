import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Problem, read, walk, write } from './files.mjs';

const templates = join(dirname(fileURLToPath(import.meta.url)), '../templates');

function appIdentity(root) {
  const file = ['capacitor.config.ts', 'capacitor.config.js', 'capacitor.config.json']
    .map((name) => join(root, name))
    .find(existsSync);
  const value = (key) => file && read(file).match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`))?.[1];
  const appId = value('appId');
  if (!appId) throw new Problem('No appId found: run this in the folder of capacitor.config');
  const gradle = join(root, 'android/app/build.gradle');
  const namespace = existsSync(gradle) && read(gradle).match(/namespace\s*=?\s*["']([^"']+)["']/)?.[1];
  return { appId, appName: value('appName') ?? 'App', namespace: namespace || appId };
}

/** Writes the example widget into the tracked folder; an existing one is left alone. */
export function scaffold(root, dir) {
  const folder = join(root, dir);
  if (existsSync(join(folder, 'config.json'))) return false;
  const { appId, appName, namespace } = appIdentity(root);
  const fill = (text) =>
    text.replaceAll('{{appId}}', appId).replaceAll('{{appName}}', appName).replaceAll('{{package}}', namespace);
  for (const name of walk(templates)) {
    const to = name.replace('android/java/', `android/java/${namespace.replaceAll('.', '/')}/widgets/`);
    write(join(folder, to), fill(read(join(templates, name))));
  }
  return true;
}
