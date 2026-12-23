import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { walk } from '../cli/files.mjs';

const require = createRequire(import.meta.url);
const plist = require('plist');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'cli/index.mjs');
const assets = join(root, 'node_modules/@capacitor/cli/assets');

/** An app as `cap add` leaves it, from the templates Capacitor's own CLI unpacks. */
function app() {
  const folder = mkdtempSync(join(tmpdir(), 'home-widgets-'));
  writeFileSync(
    join(folder, 'capacitor.config.ts'),
    "export default { appId: 'com.getcapacitor.myapp', appName: 'My App' };\n",
  );
  for (const [platform, template] of [
    ['ios', 'ios-spm-template'],
    ['android', 'android-template'],
  ]) {
    mkdirSync(join(folder, platform));
    execFileSync('tar', ['-xzf', join(assets, `${template}.tar.gz`), '-C', join(folder, platform)]);
  }
  // What `cap add` and `cap sync` write on top of the template
  const project = join(folder, 'ios/App/App.xcodeproj/project.pbxproj');
  writeFileSync(project, readFileSync(project, 'utf8').replaceAll('com.getcapacitor.App;', 'com.getcapacitor.myapp;'));
  append(folder, 'ios/App/CapApp-SPM/Package.swift', '// CapacitorHomeWidgets\n');
  append(folder, 'android/capacitor.settings.gradle', "include ':capacitor-home-widgets'\n");
  return folder;
}

function append(folder, path, text) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  appendFileSync(join(folder, path), text);
}

function run(folder, ...args) {
  try {
    return { code: 0, out: execFileSync('node', [cli, ...args], { cwd: folder, encoding: 'utf8', stdio: 'pipe' }) };
  } catch (error) {
    return { code: error.status, out: error.stdout + error.stderr };
  }
}

const file = (folder, path) => readFileSync(join(folder, path), 'utf8');
const hashes = (folder) =>
  Object.fromEntries(
    walk(folder).map((path) => [
      path,
      createHash('sha1')
        .update(readFileSync(join(folder, path)))
        .digest('hex'),
    ]),
  );
const PROJECT = 'ios/App/App.xcodeproj/project.pbxproj';
const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
const lint = (folder, path) => {
  if (process.platform === 'darwin') execFileSync('plutil', ['-lint', join(folder, path)], { stdio: 'pipe' });
};

test('add writes the example and wires both platforms', () => {
  const folder = app();
  assert.equal(run(folder, 'add').code, 0);

  const project = file(folder, PROJECT);
  assert.match(project, /com\.apple\.product-type\.app-extension/);
  assert.match(project, /HomeWidgetsShared\.swift in Sources/);
  assert.match(project, /Widgets\.swift in Sources/);
  assert.match(project, /HomeWidgets\.appex in Embed Foundation Extensions/);
  assert.match(project, /PRODUCT_BUNDLE_IDENTIFIER = com\.getcapacitor\.myapp\.widgets;/);
  assert.doesNotMatch(project, /Info\.plist in (Sources|Resources)/);
  lint(folder, PROJECT);

  for (const path of ['ios/App/App/App.entitlements', 'ios/App/HomeWidgets/HomeWidgets.entitlements']) {
    assert.deepEqual(plist.parse(file(folder, path))['com.apple.security.application-groups'], [
      'group.com.getcapacitor.myapp',
    ]);
    lint(folder, path);
  }
  assert.equal(plist.parse(file(folder, 'ios/App/App/Info.plist')).HomeWidgetsAppGroup, 'group.com.getcapacitor.myapp');
  const info = plist.parse(file(folder, 'ios/App/HomeWidgets/Info.plist'));
  assert.equal(info.NSExtension.NSExtensionPointIdentifier, 'com.apple.widgetkit-extension');
  assert.equal(info.HomeWidgetsAppGroup, 'group.com.getcapacitor.myapp');

  assert.match(file(folder, MANIFEST), /android:name="com\.getcapacitor\.myapp\.widgets\.ExampleWidget"/);
  assert.ok(existsSync(join(folder, 'android/app/src/main/java/com/getcapacitor/myapp/widgets/ExampleWidget.java')));
  assert.ok(existsSync(join(folder, 'android/app/src/main/res/xml/example_widget_info.xml')));
});

test('a second sync changes no byte', () => {
  const folder = app();
  run(folder, 'add');
  const before = hashes(folder);
  assert.equal(run(folder, 'sync').code, 0);
  assert.equal(run(folder, 'add').code, 0);
  assert.deepEqual(hashes(folder), before);
});

test('doctor is quiet on a synced app and names what was taken away', () => {
  const folder = app();
  run(folder, 'add');
  assert.equal(run(folder, 'doctor').code, 0);

  writeFileSync(join(folder, 'ios/App/App/App.entitlements'), plist.build({}));
  writeFileSync(join(folder, MANIFEST), file(folder, MANIFEST).replace('.widgets.ExampleWidget', '.widgets.Other'));
  const info = 'android/app/src/main/res/xml/example_widget_info.xml';
  writeFileSync(join(folder, info), file(folder, info).replace(/android:previewLayout="[^"]*"/, ''));

  const { code, out } = run(folder, 'doctor');
  assert.equal(code, 1);
  assert.match(out, /App Group group\.com\.getcapacitor\.myapp on the app target/);
  assert.match(out, /the receiver com\.getcapacitor\.myapp\.widgets\.ExampleWidget/);
  assert.match(out, /a preview: res\/xml\/example_widget_info\.xml/);
});

test('a file taken out of the folder leaves both projects', () => {
  const folder = app();
  run(folder, 'add');
  const extra = join(folder, 'home-widgets/ios/Extra.swift');
  writeFileSync(extra, 'let extra = 1\n');
  append(folder, 'home-widgets/shared/leaf.png', 'not a real image');
  run(folder, 'sync');
  assert.match(file(folder, PROJECT), /Extra\.swift in Sources/);
  assert.match(file(folder, PROJECT), /leaf\.png in Resources/);
  assert.ok(existsSync(join(folder, 'android/app/src/main/res/drawable-nodpi/leaf.png')));

  unlinkSync(extra);
  rmSync(join(folder, 'home-widgets/shared'), { recursive: true });
  run(folder, 'sync');
  assert.doesNotMatch(file(folder, PROJECT), /Extra\.swift|leaf\.png/);
  assert.ok(!existsSync(join(folder, 'ios/App/HomeWidgets/Extra.swift')));
  assert.ok(!existsSync(join(folder, 'android/app/src/main/res/drawable-nodpi/leaf.png')));
  lint(folder, PROJECT);
});

test("the app's own files are added to, never replaced", () => {
  const folder = app();
  const entitlements = 'ios/App/App/Mine.entitlements';
  writeFileSync(
    join(folder, entitlements),
    plist.build({ 'aps-environment': 'development', 'com.apple.security.application-groups': ['group.mine'] }),
  );
  writeFileSync(
    join(folder, PROJECT),
    file(folder, PROJECT).replaceAll(
      'INFOPLIST_FILE = App/Info.plist;',
      'INFOPLIST_FILE = App/Info.plist;\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/Mine.entitlements;',
    ),
  );
  run(folder, 'add');
  const value = plist.parse(file(folder, entitlements));
  assert.equal(value['aps-environment'], 'development');
  assert.deepEqual(value['com.apple.security.application-groups'], ['group.com.getcapacitor.myapp', 'group.mine']);
  lint(folder, entitlements);

  writeFileSync(join(folder, 'home-widgets/android/res/layout/activity_main.xml'), '<View />');
  const { code, out } = run(folder, 'sync');
  assert.equal(code, 1);
  assert.match(out, /activity_main\.xml exists and was not written by this command/);
});

test('the version and team the app has when synced reach the widget target', () => {
  const folder = app();
  run(folder, 'add');
  writeFileSync(
    join(folder, PROJECT),
    file(folder, PROJECT).replaceAll('MARKETING_VERSION = 1.0;', 'MARKETING_VERSION = 2.5;'),
  );
  run(folder, 'sync');
  assert.equal(file(folder, PROJECT).match(/MARKETING_VERSION = 2\.5;/g).length, 4);
});

test('the extension is embedded before a run script of the app, also one already there', () => {
  const folder = app();
  const script = 'AAAAAAAAAAAAAAAAAAAAAAAA /* Upload dSYMs */';
  const project = file(folder, PROJECT)
    .replace(
      '/* Begin PBXSourcesBuildPhase section */',
      `/* Begin PBXShellScriptBuildPhase section */\n\t\t${script} = {\n\t\t\tisa = PBXShellScriptBuildPhase;\n\t\t\tshellPath = /bin/sh;\n\t\t\tshellScript = "true";\n\t\t};\n/* End PBXShellScriptBuildPhase section */\n\n/* Begin PBXSourcesBuildPhase section */`,
    )
    .replace(/(\t+)(504EC3021FED79650016851F \/\* Resources \*\/,\n)/, `$1$2$1${script},\n`);
  writeFileSync(join(folder, PROJECT), project);
  const order = () => file(folder, PROJECT).match(/buildPhases = \(([^)]*Embed Foundation[^)]*)\)/)[1];
  run(folder, 'add');
  assert.match(order(), /Resources[\s\S]*Embed Foundation Extensions[\s\S]*Upload dSYMs/);
  lint(folder, PROJECT);
  run(folder, 'sync');
  assert.match(order(), /Resources[\s\S]*Embed Foundation Extensions[\s\S]*Upload dSYMs/);
});

test('a project with another extension keeps its one embed phase', () => {
  const folder = app();
  run(folder, 'add');
  const other = join(folder, 'other');
  cpSync(join(folder, 'home-widgets'), other, { recursive: true });
  const config = JSON.parse(file(folder, 'home-widgets/config.json'));
  writeFileSync(
    join(other, 'config.json'),
    JSON.stringify({ ...config, ios: { target: 'Second', bundleIdSuffix: 'second' } }),
  );
  // Make the first target someone else's: other ids and no record of its files
  writeFileSync(join(folder, PROJECT), file(folder, PROJECT).replaceAll('48574447', '11111111'));
  unlinkSync(join(folder, 'ios/App/.home-widgets-files.json'));
  run(folder, 'sync', '--dir', 'other');
  assert.equal(file(folder, PROJECT).match(/isa = PBXCopyFilesBuildPhase/g).length, 1);
  assert.match(file(folder, PROJECT), /Second\.appex in Embed Foundation Extensions/);
  assert.match(file(folder, PROJECT), /HomeWidgets\.appex in Embed Foundation Extensions/);
  lint(folder, PROJECT);
});

test('a renamed target leaves nothing of the old one', () => {
  const folder = app();
  run(folder, 'add');
  const config = JSON.parse(file(folder, 'home-widgets/config.json'));
  config.ios.target = 'OtherWidgets';
  writeFileSync(join(folder, 'home-widgets/config.json'), JSON.stringify(config));
  assert.equal(run(folder, 'sync').code, 0);

  const project = file(folder, PROJECT);
  assert.doesNotMatch(project, /(?<!Other)HomeWidgets(?!Shared)/);
  // Every id of this command that is named anywhere still has its object
  const defined = new Set(
    [...project.matchAll(/^\t\t(48574447[0-9A-F]{16}) (?:\/\*.*?\*\/ )?= \{/gm)].map((m) => m[1]),
  );
  const named = new Set(project.match(/48574447[0-9A-F]{16}/g));
  assert.deepEqual(
    [...named].filter((id) => !defined.has(id)),
    [],
  );
  assert.ok(!existsSync(join(folder, 'ios/App/HomeWidgets')));
  lint(folder, PROJECT);
});

test('a missing platform is said, not failed', () => {
  const folder = app();
  rmSync(join(folder, 'ios'), { recursive: true });
  const { code, out } = run(folder, 'add');
  assert.equal(code, 0);
  assert.match(out, /iOS: no native project/);
});
