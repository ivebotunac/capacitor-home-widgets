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
  realpathSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { walk } from '../cli/files.mjs';
import { unbundled } from '../cli/swift.mjs';

const require = createRequire(import.meta.url);
const plist = require('plist');
const xcode = require('xcode');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'cli/index.mjs');
const assets = join(root, 'node_modules/@capacitor/cli/assets');

/** An app as `cap add` leaves it, from the templates Capacitor's own CLI unpacks. */
function app() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'home-widgets-')));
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
  const plugin = relative(join(folder, 'android'), join(root, 'android'));
  append(
    folder,
    'android/capacitor.settings.gradle',
    `include ':capacitor-home-widgets'\nproject(':capacitor-home-widgets').projectDir = new File('${plugin}')\n`,
  );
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

const findings = (folder) => {
  const { ios, android } = JSON.parse(run(folder, 'doctor', '--json').out);
  return [...(ios ?? []), ...(android ?? [])].map(({ missing }) => missing);
};

test('doctor names what differs between the folder and its copies', () => {
  const folder = app();
  run(folder, 'add');
  const icons = 'home-widgets/ios/Icons.xcassets/Contents.json';
  append(folder, icons, '{}');
  append(folder, 'home-widgets/ios/Extra.swift', 'let extra = 1\n');
  assert.deepEqual(findings(folder), ['the latest copy of HomeWidgets/Extra.swift, HomeWidgets/Icons.xcassets']);
  const settled = () => {
    assert.equal(run(folder, 'sync').code, 0);
    assert.deepEqual(findings(folder), []);
  };
  settled();

  append(folder, 'home-widgets/ios/Widgets.swift', '// changed\n');
  append(folder, icons, ' ');
  assert.deepEqual(findings(folder), ['the latest copy of HomeWidgets/Icons.xcassets, HomeWidgets/Widgets.swift']);
  settled();

  unlinkSync(join(folder, 'ios/App/HomeWidgets/Extra.swift'));
  unlinkSync(join(folder, 'android/app/src/main/res/layout/example_widget.xml'));
  assert.deepEqual(findings(folder).slice(0, 2), [
    'the latest copy of HomeWidgets/Extra.swift',
    'the latest copy of res/layout/example_widget.xml',
  ]);
  settled();

  unlinkSync(join(folder, 'home-widgets/ios/Extra.swift'));
  assert.deepEqual(findings(folder), ['the removal of HomeWidgets/Extra.swift, no longer in the widget folder']);
  settled();

  const config = JSON.parse(file(folder, 'home-widgets/config.json'));
  config.ios.deploymentTarget = '17.0';
  config.android.widgets[0].label = 'Other';
  writeFileSync(join(folder, 'home-widgets/config.json'), JSON.stringify(config));
  assert.deepEqual(findings(folder), [
    'the deployment target 17.0 of config.json on the widget target',
    'the widgets in the manifest as config.json has them',
  ]);
  settled();
});

test('doctor names a drawable, a layout and a string that exist nowhere', () => {
  const folder = app();
  run(folder, 'add');
  const res = 'home-widgets/android/res';
  const own = file(folder, `${res}/layout/example_widget.xml`);
  const show = (...lines) => {
    const views = lines.map((line) => `<TextView ${line} />`).join('\n');
    writeFileSync(join(folder, `${res}/layout/example_widget.xml`), own.replace(/(?=<\/LinearLayout>)/, views));
    run(folder, 'sync');
    return findings(folder);
  };
  const lost = (name) => `@${name}, which res/layout/example_widget.xml names`;
  assert.notEqual(own, own.replace(/(?=<\/LinearLayout>)/, 'x'));
  assert.deepEqual(show('android:background="@drawable/plant"', 'android:text="@string/water"'), [
    lost('drawable/plant'),
    lost('string/water'),
  ]);
  const { fix } = JSON.parse(run(folder, 'doctor', '--json').out).android[0];
  assert.match(fix, /^Put plant\.png into shared\/ of the widget folder, .* sync$/);

  // There after all: shared, in the widget folder's values, in the app, from the plugin, from the system
  append(folder, 'home-widgets/shared/plant.png', 'png');
  append(folder, `${res}/values/widgets.xml`, '<resources><string name="water">Water</string></resources>');
  assert.deepEqual(
    show(
      'android:background="@drawable/plant"',
      'android:text="@string/water"',
      'android:hint="@string/app_name"',
      'android:text="@android:string/ok"',
      'tools:text="@string/only_in_the_editor"',
    ),
    [],
  );
  assert.deepEqual(show('android:text="@string/water" /> <!-- android:src="@drawable/old" --> <TextView'), []);

  // Written and not synced yet: only the copies are behind
  append(folder, 'home-widgets/shared/later.png', 'png');
  const layout = `${res}/layout/example_widget.xml`;
  writeFileSync(join(folder, layout), file(folder, layout).replace('@string/water', '@drawable/later'));
  assert.ok(findings(folder).every((missing) => missing.startsWith('the latest copy of ')));

  const info = `${res}/xml/example_widget_info.xml`;
  const good = file(folder, info);
  writeFileSync(join(folder, info), good.replace(/previewLayout="[^"]*"/, 'previewLayout="@layout/other"'));
  run(folder, 'sync');
  assert.ok(findings(folder).includes('@layout/other, which res/xml/example_widget_info.xml names'));
  writeFileSync(join(folder, info), good);

  // From here on it may come from elsewhere, so doctor cannot know
  const gradle = join(folder, 'android/app/build.gradle');
  const before = readFileSync(gradle, 'utf8');
  const doubtful = [
    'dependencies { implementation "com.example:icons:1.0" }',
    'dependencies {\n    implementation "com.example:icons:1.0"\n}',
    'dependencies {\n    implementation files("libs/icons.aar")\n}',
    'dependencies {\n    implementation "androidx.core:core:1.0", "com.example:icons:1.0"\n}',
    'android { sourceSets { main { res.srcDirs += "../icons" } } }',
    'android { defaultConfig { resValue "string", "lost", "x" } }',
    'apply from: "icons.gradle"',
  ];
  assert.deepEqual(show('android:text="@string/lost"'), [lost('string/lost')]);
  for (const line of doubtful) {
    writeFileSync(gradle, `${before}\n${line}\n`);
    assert.deepEqual(findings(folder), [], line);
  }

  // Unless the last build listed what the libraries hold
  writeFileSync(gradle, `${before}\n${doubtful[1]}\n`);
  const built = 'android/app/build/intermediates';
  const list = `${built}/runtime_symbol_list/debug/processDebugResources/R.txt`;
  append(folder, list, 'int string app_name 0x7f010000\nint string other 0x7f010001\n');
  append(
    folder,
    `${built}/local_only_symbol_list/debug/parseDebugLocalResources/R-def.txt`,
    'R_DEF: x\nstring app_name\n',
  );
  const later = Date.now() / 1000 + 10;
  utimesSync(join(folder, list), later, later);
  assert.deepEqual(findings(folder), [lost('string/lost')]);
  append(folder, list, 'int string lost 0x7f010002\n');
  utimesSync(join(folder, list), later, later);
  assert.deepEqual(findings(folder), []);
});

test('doctor names a widget that stands in no WidgetBundle', () => {
  const folder = app();
  run(folder, 'add');
  const swift = join(folder, 'home-widgets/ios/Widgets.swift');
  writeFileSync(swift, readFileSync(swift, 'utf8').replace(/^ +ExampleWidget\(\)\n/m, '        // ExampleWidget()\n'));
  run(folder, 'sync');
  const { ios } = JSON.parse(run(folder, 'doctor', '--json').out);
  assert.deepEqual(
    ios.map(({ missing }) => missing),
    ['ExampleWidget in a WidgetBundle'],
  );
  assert.match(ios[0].fix, /^Add ExampleWidget\(\) to the body of the WidgetBundle/);
});

test('a widget is in the app in more ways than its name in the bundle', () => {
  const widget = 'struct A: Widget { var body: some WidgetConfiguration { x } }';
  const bundle = (body) => `@main struct All: WidgetBundle { var body: some Widget { ${body} } }`;
  for (const [body, lost] of [
    ['B()', ['A']],
    ['B() // A()', ['A']],
    ['B("A()")', ['A']],
    ['A()', []],
    ['if #available(iOS 17.0, *) { A() }', []],
    ['A.init()', []],
    ['Two<A>(A.self)', []],
    ['Holder<A>()', []],
    ['B() } typealias B = A; var other: some Widget { B()', []],
    ['B(kind: A.kind)', ['A']],
  ]) {
    assert.deepEqual(unbundled([widget, bundle(body)]), lost, body);
  }
  assert.deepEqual(unbundled([`@main ${widget}`]), []);
  assert.deepEqual(unbundled([`${widget}\n#Preview(as: .systemSmall) { A() } timeline: { e }`]), ['A']);
  assert.deepEqual(unbundled(['struct V: View { }', 'struct P: TimelineProvider { }']), []);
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

/** Rewrites the project file; `own` leaves out the objects this command made. */
function change(folder, edit, own = false) {
  const blocks = file(folder, PROJECT).split(/(?=^\t\t[0-9A-F]{24} )/m);
  writeFileSync(
    join(folder, PROJECT),
    blocks.map((block) => (own && block.startsWith('\t\t48574447') ? block : edit(block))).join(''),
  );
}
const quoteKeys = (text) => text.replace(/^(\t{4})([A-Z][A-Z0-9_]+) = /gm, '$1"$2" = ');
const set = (key, value) => (text) =>
  text.replaceAll(new RegExp(`(\\t${key} = )[^;]*;`, 'g'), (_, start) => `${start}${value};`);
const remove = (key) => (text) => text.replaceAll(new RegExp(`\\t+${key} = [^;]*;\\n`, 'g'), '');
const settings = (folder, key) =>
  file(folder, PROJECT)
    .split(/(?=^\t\t[0-9A-F]{24} )/m)
    .filter((block) => block.startsWith('\t\t48574447') && block.includes('isa = XCBuildConfiguration'))
    .map((block) => block.match(new RegExp(`\\t${key} = ([^;]*);`))?.[1]);

/** An app with a version, a team and entitlements of its own. */
function grownApp() {
  const folder = app();
  writeFileSync(join(folder, 'ios/App/App/Mine.entitlements'), plist.build({ 'aps-environment': 'development' }));
  change(folder, (text) =>
    set(
      'MARKETING_VERSION',
      '2.5',
    )(set('CURRENT_PROJECT_VERSION', '7')(text)).replaceAll(
      'INFOPLIST_FILE = App/Info.plist;',
      'INFOPLIST_FILE = App/Info.plist;\n\t\t\t\tDEVELOPMENT_TEAM = ABCDE12345;\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/Mine.entitlements;',
    ),
  );
  return folder;
}

test('a project with its setting names in quotes comes out as one without', () => {
  const plain = grownApp();
  run(plain, 'add');
  assert.deepEqual(settings(plain, 'DEVELOPMENT_TEAM'), ['ABCDE12345', 'ABCDE12345']);

  const quoted = grownApp();
  change(quoted, quoteKeys);
  assert.match(file(quoted, PROJECT), /"PRODUCT_BUNDLE_IDENTIFIER" = /);
  for (const command of ['add', 'sync']) {
    assert.equal(run(quoted, command).code, 0);
    assert.deepEqual(hashes(quoted), hashes(plain), command);
  }
  assert.equal(run(quoted, 'doctor').code, 0);
  lint(quoted, PROJECT);

  // What a former version left: the app's names in quotes, a second entitlements file and a widget of defaults
  change(quoted, quoteKeys, true);
  change(quoted, (text) =>
    text.startsWith('\t\t48574447')
      ? remove('DEVELOPMENT_TEAM')(
          set(
            'PRODUCT_BUNDLE_IDENTIFIER',
            'undefined.widgets',
          )(set('MARKETING_VERSION', '1.0')(set('CURRENT_PROJECT_VERSION', '1')(text))),
        )
      : text.replace(
          /("CODE_SIGN_ENTITLEMENTS" = [\s\S]*?)(\n\t{3}\};)/,
          '$1\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;$2',
        ),
  );
  const { code, out } = run(quoted, 'doctor');
  assert.equal(code, 1);
  for (const name of ['Debug', 'Release']) {
    assert.ok(
      out.includes(`a widget bundle id that starts with com.getcapacitor.myapp. (${name} has undefined.widgets)`),
    );
    assert.ok(out.includes(`the app's CFBundleShortVersionString 2.5 on the widget (${name} has 1.0)`));
    assert.ok(out.includes(`the app's CFBundleVersion 7 on the widget (${name} has 1)`));
    assert.ok(out.includes(`one value for CODE_SIGN_ENTITLEMENTS in ${name}`));
  }
  assert.equal(run(quoted, 'sync').code, 0);
  assert.deepEqual(hashes(quoted), hashes(plain));
});

test('an app without a bundle id that can be read stops the run before it writes', () => {
  for (const [edit, sentence] of [
    [remove('PRODUCT_BUNDLE_IDENTIFIER'), /PRODUCT_BUNDLE_IDENTIFIER of the app is missing \(Debug\)/],
    [
      set('PRODUCT_BUNDLE_IDENTIFIER', '"$(FROM_XCCONFIG)"'),
      /PRODUCT_BUNDLE_IDENTIFIER of the app is \$\(FROM_XCCONFIG\)/,
    ],
  ]) {
    const folder = app();
    change(folder, edit);
    const before = hashes(join(folder, 'ios'));
    const { code, out } = run(folder, 'add');
    assert.equal(code, 1);
    assert.match(out, sentence);
    assert.match(out, /Set it in the build settings of the app target\n$/);
    assert.deepEqual(hashes(join(folder, 'ios')), before);
  }
});

test('variables, the project and Info.plist are read as Xcode reads them', () => {
  const folder = app();
  // The widget sees the project's settings and not the app target's, so the value is written out
  change(folder, (text) =>
    set(
      'PRODUCT_BUNDLE_IDENTIFIER',
      '"${BASE_ID}.$(PRODUCT_NAME:rfc1034identifier)"',
    )(set('PRODUCT_NAME', '"$(TARGET_NAME) \\"One\\""')(remove('SWIFT_VERSION')(text)))
      .replaceAll(
        'INFOPLIST_FILE = App/Info.plist;',
        'INFOPLIST_FILE = "$(SRCROOT)/App/Info.plist";\n\t\t\t\tBASE_ID = com.example;\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = "$(PROJECT_DIR)/App/$(TARGET_NAME)-Mine.entitlements";',
      )
      // Only the project's own configurations have it
      .replace(
        /SDKROOT = iphoneos;([\s\S]*)name = (\w+);/,
        'SDKROOT = iphoneos;\n\t\t\t\tSWIFT_VERSION = 6.0;$1name = "$2";',
      ),
  );
  const info = 'ios/App/App/Info.plist';
  const own = { ...plist.parse(file(folder, info)), CFBundleShortVersionString: '3.1' };
  writeFileSync(join(folder, info), plist.build(own));
  // Release has an Info.plist of its own
  writeFileSync(join(folder, 'ios/App/App/Release.plist'), plist.build({ ...own, CFBundleVersion: '9' }));
  change(folder, (text) =>
    /name = Release;/.test(text) ? text.replace('$(SRCROOT)/App/Info.plist', '$(SRCROOT)/App/Release.plist') : text,
  );

  assert.equal(run(folder, 'add').code, 0);
  assert.deepEqual(settings(folder, 'PRODUCT_BUNDLE_IDENTIFIER'), Array(2).fill('"com.example.App--One-.widgets"'));
  assert.deepEqual(settings(folder, 'MARKETING_VERSION'), ['3.1', '3.1']);
  assert.deepEqual(settings(folder, 'CURRENT_PROJECT_VERSION'), ['1', '9']);
  assert.deepEqual(settings(folder, 'SWIFT_VERSION'), ['6.0', '6.0']);
  assert.ok(existsSync(join(folder, 'ios/App/App/App-Mine.entitlements')));
  for (const path of [info, 'ios/App/App/Release.plist']) {
    assert.equal(plist.parse(file(folder, path)).HomeWidgetsAppGroup, 'group.com.getcapacitor.myapp');
  }
  assert.equal(run(folder, 'doctor').code, 0);
  lint(folder, PROJECT);

  // A version kept in an .xcconfig reaches the widget by itself, so none is written
  change(folder, remove('CURRENT_PROJECT_VERSION'));
  run(folder, 'sync');
  assert.deepEqual(settings(folder, 'CURRENT_PROJECT_VERSION'), [undefined, '9']);
  assert.doesNotMatch(file(folder, PROJECT), /undefined/);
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

for (const embedded of ['13', '"13"']) {
  test(`a project with another extension keeps its one embed phase, written ${embedded}`, () => {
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
    writeFileSync(
      join(folder, PROJECT),
      set('dstSubfolderSpec', embedded)(file(folder, PROJECT).replaceAll('48574447', '11111111')),
    );
    unlinkSync(join(folder, 'ios/App/.home-widgets-files.json'));
    run(folder, 'sync', '--dir', 'other');
    assert.equal(file(folder, PROJECT).match(/isa = PBXCopyFilesBuildPhase/g).length, 1);
    assert.match(file(folder, PROJECT), /Second\.appex in Embed Foundation Extensions/);
    assert.match(file(folder, PROJECT), /HomeWidgets\.appex in Embed Foundation Extensions/);
    lint(folder, PROJECT);
  });
}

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

/** Every file but the project, and the project as its writer spells it, without the one setting `remove` leaves. */
function withoutLeft(folder) {
  const { [PROJECT]: _, ...rest } = hashes(folder);
  const project = xcode.project(join(folder, PROJECT));
  project.parseSync();
  return [rest, project.writeSync().replace(/\t+CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;\n/g, '')];
}

test('remove takes out what sync put in, and sync brings it back', () => {
  const folder = app();
  const before = withoutLeft(folder);
  run(folder, 'add');
  const synced = hashes(folder);
  const { code, out } = run(folder, 'remove');
  assert.equal(code, 0);
  assert.match(out, /Left: the App Group in ios\/App\/App\/App\.entitlements/);
  assert.match(out, /Left: home-widgets\//);
  lint(folder, PROJECT);
  const removed = hashes(folder);
  run(folder, 'remove');
  assert.deepEqual(hashes(folder), removed);

  run(folder, 'sync');
  assert.deepEqual(hashes(folder), synced);
  run(folder, 'remove');
  rmSync(join(folder, 'home-widgets'), { recursive: true });
  unlinkSync(join(folder, 'ios/App/App/App.entitlements'));
  assert.deepEqual(withoutLeft(folder), before);
});

test("remove leaves another extension, also one embedded through this command's phase", () => {
  for (const ours of [false, true]) {
    const folder = app();
    run(folder, 'add');
    const other = join(folder, 'other');
    cpSync(join(folder, 'home-widgets'), other, { recursive: true });
    const config = JSON.parse(file(folder, 'home-widgets/config.json'));
    writeFileSync(
      join(other, 'config.json'),
      JSON.stringify({ ...config, ios: { target: 'Second', bundleIdSuffix: 'second' } }),
    );
    // Make the first target someone else's, with or without the phase that embeds it
    const phase = file(folder, PROJECT).match(/(\w{24}) \/\* Embed Foundation Extensions \*\/ = /)[1];
    const text = file(folder, PROJECT).replaceAll('48574447', '11111111');
    writeFileSync(join(folder, PROJECT), ours ? text.replaceAll(phase.replace('48574447', '11111111'), phase) : text);
    unlinkSync(join(folder, 'ios/App/.home-widgets-files.json'));
    const before = hashes(folder);
    run(folder, 'sync', '--dir', 'other');
    const synced = hashes(folder);
    assert.notDeepEqual(synced, before);
    assert.equal(run(folder, 'remove', '--dir', 'other').code, 0);
    lint(folder, PROJECT);
    assert.match(file(folder, PROJECT), /HomeWidgets\.appex in Embed Foundation Extensions/);
    assert.equal(file(folder, PROJECT).includes('Second'), false);
    run(folder, 'sync', '--dir', 'other');
    assert.deepEqual(hashes(folder), synced);
  }
});

test('doctor names the next step, also for a machine', () => {
  const folder = app();
  run(folder, 'add');
  assert.deepEqual(JSON.parse(run(folder, 'doctor', '--json').out), { ios: [], android: [] });
  rmSync(join(folder, 'ios'), { recursive: true });
  writeFileSync(join(folder, MANIFEST), file(folder, MANIFEST).replace('.widgets.ExampleWidget', '.widgets.Other'));
  const { code, out } = run(folder, 'doctor', '--json');
  assert.equal(code, 1);
  const missing = 'the receiver com.getcapacitor.myapp.widgets.ExampleWidget in the manifest';
  const fix = 'Run: npx capacitor-home-widgets sync';
  assert.deepEqual(JSON.parse(out), { ios: null, android: [{ missing, fix }] });
  assert.ok(run(folder, 'doctor').out.includes(`Android: missing ${missing}. ${fix}`));
  assert.equal(run(folder, 'sync', '--json').code, 1);
});

test('a wrong config.json is told key by key, before anything is written', () => {
  const folder = app();
  run(folder, 'add');
  const good = JSON.parse(file(folder, 'home-widgets/config.json'));
  assert.ok(existsSync(join(root, good.$schema.replace('../node_modules/capacitor-home-widgets/', ''))));
  const synced = hashes(join(folder, 'ios'));
  for (const [change, sentence] of [
    [
      { AppGroup: 'x' },
      'AppGroup is not a key of this file. Did you mean appGroup? The keys here: $schema, appGroup, ios, android',
    ],
    [{ appGroup: undefined }, 'appGroup is missing: the App Group'],
    [{ appGroup: 'com.example' }, 'appGroup is "com.example", and must be the App Group'],
    [{ ios: { ...good.ios, zzz: 1 } }, 'ios.zzz is not a key of this file. The keys here: target'],
    [{ ios: { ...good.ios, deploymentTarget: 16 } }, 'ios.deploymentTarget must be the lowest iOS'],
    [{ ios: { ...good.ios, deploymentTarget: '15.0' } }, 'ios.deploymentTarget is "15.0", and must be'],
    [{ android: { widgets: {} } }, 'android.widgets must be'],
    [{ android: { widgets: [{ provider: 'com.a.B' }] } }, 'android.widgets[0].info is missing'],
  ]) {
    writeFileSync(join(folder, 'home-widgets/config.json'), JSON.stringify({ ...good, ...change }));
    const { code, out } = run(folder, 'sync');
    assert.equal(code, 1, sentence);
    assert.ok(out.includes(`home-widgets/config.json: ${sentence}`), out);
    assert.deepEqual(hashes(join(folder, 'ios')), synced);
  }
});

test('an app name with quotes and signs reaches every file whole', () => {
  const folder = app();
  const name = 'Tom & "Ana\'s" <3';
  writeFileSync(
    join(folder, 'capacitor.config.ts'),
    `export default { appId: 'com.getcapacitor.myapp', appName: \`${name}\` };\n`,
  );
  assert.equal(run(folder, 'add').code, 0);
  assert.equal(JSON.parse(file(folder, 'home-widgets/config.json')).ios.displayName, name);
  assert.equal(plist.parse(file(folder, 'ios/App/HomeWidgets/Info.plist')).CFBundleDisplayName, name);
  const quoted = JSON.stringify(name);
  assert.ok(file(folder, 'home-widgets/ios/Widgets.swift').includes(`title: ${quoted}`));
  const java = walk(join(folder, 'home-widgets')).find((path) => path.endsWith('.java'));
  assert.ok(file(folder, `home-widgets/${java}`).includes(`? ${quoted} :`));
  for (const path of walk(join(folder, 'home-widgets'))) {
    assert.doesNotMatch(file(folder, `home-widgets/${path}`), /\{\{|undefined/, path);
  }
});

test('a missing platform is said, not failed', () => {
  const folder = app();
  rmSync(join(folder, 'ios'), { recursive: true });
  const { code, out } = run(folder, 'add');
  assert.equal(code, 0);
  assert.match(out, /iOS: no native project/);
});
