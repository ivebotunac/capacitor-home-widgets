#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { checkAndroid, removeAndroid, syncAndroid } from './android.mjs';
import { loadConfig } from './config.mjs';
import { Problem } from './files.mjs';
import { checkIos, removeIos, syncIos } from './ios.mjs';
import { scaffold } from './scaffold.mjs';

const USAGE = `capacitor-home-widgets <command> [--dir home-widgets]

  add     write an example widget into the folder when it is missing, then sync
  sync    copy the folder into ios/ and android/ and wire it up; safe to repeat
  doctor  name what is missing and what to do; --json for a machine
  remove  take out of ios/ and android/ what sync put there

Run it in the app's folder. It signs, registers and uploads nothing.`;

export function run(argv, root = process.cwd(), log = console.log) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: { dir: { type: 'string', default: 'home-widgets' }, json: { type: 'boolean' }, help: { type: 'boolean' } },
    allowPositionals: true,
  });
  const [command] = positionals;
  if (values.help || (values.json && command !== 'doctor') || !['add', 'sync', 'doctor', 'remove'].includes(command)) {
    log(USAGE);
    return values.help ? 0 : 1;
  }
  if (command === 'remove') {
    for (const [name, step] of [
      ['iOS', removeIos],
      ['Android', removeAndroid],
    ]) {
      const left = step(root);
      if (left === null) continue;
      log(`${name}: widgets taken out`);
      for (const file of left) log(`Left: the App Group in ios/App/${file}, which the app itself may use`);
    }
    log(`Left: ${values.dir}/, which is yours. Now run: npm uninstall capacitor-home-widgets && npx cap sync`);
    return 0;
  }
  if (command === 'add' && scaffold(root, values.dir)) log(`Wrote an example widget to ${values.dir}/`);
  const config = loadConfig(root, values.dir);
  const platforms = [
    ['iOS', config.ios, command === 'doctor' ? checkIos : syncIos],
    ['Android', config.android, command === 'doctor' ? checkAndroid : syncAndroid],
  ];
  let failed = false;
  const report = {};
  for (const [name, wanted, step] of platforms) {
    if (!wanted) continue;
    const result = step(root, config);
    if (values.json) {
      report[name.toLowerCase()] = result;
      failed ||= result?.length > 0;
    } else if (result === null) {
      log(`${name}: no native project, run npx cap add ${name.toLowerCase()} first`);
    } else if (command !== 'doctor') {
      log(`${name}: widgets in place`);
    } else if (result.length === 0) {
      log(`${name}: nothing missing`);
    } else {
      failed = true;
      for (const { missing, fix } of result) log(`${name}: missing ${missing}. ${fix}`);
    }
  }
  // null is a platform without its native project
  if (values.json) log(JSON.stringify(report, null, 2));
  return failed ? 1 : 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Problem)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
