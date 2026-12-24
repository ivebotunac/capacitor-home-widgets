import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Problem, read, walk } from './files.mjs';

const schema = JSON.parse(read(join(dirname(fileURLToPath(import.meta.url)), '../config.schema.json')));
const typeOf = (value) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value);

const like = (key, known) => {
  const near = known.find((name) => name.slice(0, 3) === key.slice(0, 3).toLowerCase());
  return near ? ` Did you mean ${near}?` : '';
};

/** What does not fit the schema, for the few keywords config.schema.json uses. */
function faults(value, rule, at) {
  const name = at || 'the file';
  if (typeOf(value) !== rule.type) return [`${name} must be ${rule.description}`];
  if (rule.pattern && !new RegExp(rule.pattern).test(value)) {
    return [`${name} is ${JSON.stringify(value)}, and must be ${rule.description}`];
  }
  if (rule.items) return value.flatMap((item, index) => faults(item, rule.items, `${at}[${index}]`));
  if (!rule.properties) return [];
  const path = (key) => (at ? `${at}.${key}` : key);
  const known = Object.keys(rule.properties);
  return [
    ...rule.required
      .filter((key) => !(key in value))
      .map((key) => `${path(key)} is missing: ${rule.properties[key].description}`),
    ...Object.entries(value).flatMap(([key, item]) =>
      known.includes(key)
        ? faults(item, rule.properties[key], path(key))
        : [`${path(key)} is not a key of this file.${like(key, known)} The keys here: ${known.join(', ')}`],
    ),
  ];
}

export function loadConfig(root, dir) {
  const folder = join(root, dir);
  const file = join(folder, 'config.json');
  if (!existsSync(file)) throw new Problem(`No ${dir}/config.json. Run: npx capacitor-home-widgets add`);
  let config;
  try {
    config = JSON.parse(read(file));
  } catch (error) {
    throw new Problem(`${dir}/config.json is not JSON: ${error.message}`);
  }
  const wrong = faults(config, schema, '');
  if (wrong.length > 0) throw new Problem(wrong.map((fault) => `${dir}/config.json: ${fault}`).join('\n'));
  // Both platforms take these, and Android allows nothing else in a resource name
  const shared = walk(join(folder, 'shared'));
  const unfit = shared.find((name) => !/^[a-z][a-z0-9_]*\.(png|webp|jpg)$/.test(name));
  if (unfit) throw new Problem(`${dir}/shared/${unfit}: use png, webp or jpg files named with a-z, 0-9 and _`);
  return { ...config, folder, shared };
}
