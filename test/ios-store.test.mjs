import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { walk } from '../cli/files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('the Swift the widget and the app share', { skip: process.platform !== 'darwin' && 'needs swiftc' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'home-widgets-swift-'));
  const program = join(folder, 'checks');
  const sources = ['ios/Sources/HomeWidgetsPlugin/HomeWidgetsShared.swift', 'test/ios/main.swift'];
  const swiftc = (...args) => execFileSync('xcrun', ['swiftc', ...args], { cwd: folder, stdio: 'pipe' });
  const library = ['-emit-library', '-static', '-emit-module', '-parse-as-library', '-module-name', 'WidgetKit'];
  swiftc(...library, join(root, 'test/ios/WidgetKit.swift'), '-o', 'libWidgetKit.a');
  swiftc('-I', '.', '-L', '.', '-lWidgetKit', ...sources.map((path) => join(root, path)), '-o', program);
  mkdirSync(join(folder, 'group'));
  assert.match(execFileSync(program, [join(folder, 'group')], { encoding: 'utf8' }), /all checks passed/);
});

// https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype
const NEEDS_A_REASON = new RegExp(
  '\\b(' +
    'creationDate(Key)?|modificationDate|fileModificationDate|contentModificationDate(Key)?|[fl]?stat|fstatat|' +
    'f?getattrlist|getattrlist(bulk|at)|systemUptime|mach_absolute_time|volumeAvailableCapacity\\w*|' +
    'volumeTotalCapacity(Key)?|systemFreeSize|systemSize|f?statv?fs|activeInputModes|UserDefaults|AppStorage' +
    ')\\b',
);

const names = (swift) => swift.replace(/^\s*\/\/.*$/gm, '').match(NEEDS_A_REASON)?.[0];

test('no Swift here needs a privacy manifest in the app', () => {
  assert.equal(names('// UserDefaults\nlet date = values.contentModificationDate'), 'contentModificationDate');
  for (const folder of ['ios/Sources', 'templates/ios']) {
    const files = walk(join(root, folder)).filter((path) => path.endsWith('.swift'));
    assert.ok(files.length > 0, folder);
    for (const path of files) {
      assert.equal(names(readFileSync(join(root, folder, path), 'utf8')), undefined, path);
    }
  }
});
