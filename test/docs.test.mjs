import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import ts from 'typescript';

import { loadConfig } from '../cli/config.mjs';
import { walk } from '../cli/files.mjs';
import { scaffold } from '../cli/scaffold.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const guides = walk(join(root, 'docs')).map((name) => `docs/${name}`);
const texts = ['README.md', ...guides];
const all = texts.map(read).join('\n');
const blocks = (language) =>
  [...all.matchAll(new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\``, 'gm'))].map(([, code]) => code.trim());
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** What does not compile when each piece is a file of an app that has the plugin. */
function errors(pieces) {
  const files = new Map(
    pieces.map((code, at) => [join(root, code.match(/^\/\/ ([\w-]+\.ts)\n/)?.[1] ?? `readme-${at}.ts`), code]),
  );
  const options = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    paths: { 'capacitor-home-widgets': [join(root, 'src/index.ts')] },
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (path) => files.has(path) || fileExists(path);
  host.readFile = (path) => files.get(path) ?? readFile(path);
  host.getSourceFile = (path, ...rest) =>
    files.has(path) ? ts.createSourceFile(path, files.get(path), ...rest) : getSourceFile(path, ...rest);
  const program = ts.createProgram([...files.keys()], options, host);
  return ts.getPreEmitDiagnostics(program).map((found) => ts.flattenDiagnosticMessageText(found.messageText, '\n'));
}

test('the native code of the README and the guides is in the example, which is built', () => {
  const sources = walk(join(root, 'example-app/home-widgets')).filter((path) => /\.(swift|java|xml)$/.test(path));
  const built = sources.map((path) => ({ path, text: flat(read(`example-app/home-widgets/${path}`)) }));
  for (const language of ['swift', 'java', 'xml']) {
    const found = blocks(language);
    assert.ok(found.length > 0, language);
    for (const code of found) {
      const isThere = built.some(({ path, text }) => path.endsWith(`.${language}`) && text.includes(flat(code)));
      assert.ok(isThere, code);
    }
  }
});

test('the helpers the guide lists are in the native code', () => {
  const swift = read('ios/Sources/HomeWidgetsPlugin/HomeWidgetsShared.swift');
  const java = flat(read('android/src/main/java/ai/techprimo/homewidgets/HomeWidgetProvider.java'));
  const list = read('docs/widgets.md').match(/^## The helpers\n([\s\S]*?)^## /m)[1];
  const rows = [...list.matchAll(/^\| `([^`]+)`/gm)].map(([, call]) => call);
  assert.equal(rows.length, 11);
  for (const call of rows) {
    if (call.includes('Context') || call.includes('JSONObject')) assert.ok(java.includes(call), call);
    else assert.match(swift, new RegExp(`static func ${call.match(/^\w+/)[0]}\\b`), call);
  }
});

test('the example is what add writes, and the second widget', () => {
  const folder = mkdtempSync(join(tmpdir(), 'docs-'));
  writeFileSync(
    join(folder, 'capacitor.config.json'),
    '{ "appId": "com.example.homewidgets", "appName": "Home Widgets" }',
  );
  scaffold(folder, 'home-widgets');
  for (const path of walk(join(folder, 'home-widgets')).filter((name) => /\.(swift|java|xml)$/.test(name))) {
    const example = read(`example-app/home-widgets/${path}`).replace('        DayWidget()\n', '');
    assert.equal(example, readFileSync(join(folder, 'home-widgets', path), 'utf8'), path);
  }
});

test('the configs of the guides are ones sync takes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'docs-'));
  mkdirSync(join(folder, 'home-widgets'));
  const found = blocks('json');
  assert.ok(found.length > 0);
  for (const code of found) {
    writeFileSync(join(folder, 'home-widgets/config.json'), code);
    assert.ok(loadConfig(folder, 'home-widgets').appGroup);
  }
});

test('the TypeScript of the README and the guides compiles', () => {
  const wrong = "import { HomeWidgets } from 'capacitor-home-widgets';\nawait HomeWidgets.write({ snapshots: {} });";
  assert.equal(errors([wrong]).length, 1);
  const found = blocks('ts');
  assert.ok(found.length > 0);
  assert.deepEqual(errors(found), []);
});

test('taps are taken one at a time, and a sign-out waits for them', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'docs-'));
  const code = (part) => blocks('ts').find((text) => text.includes(part));
  const js = (text) =>
    ts
      .transpile(text, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext })
      .replace("'capacitor-home-widgets'", "'./plugin.mjs'")
      .replace("'./taps'", "'./taps.mjs'");
  writeFileSync(
    join(folder, 'plugin.mjs'),
    `export const state = { waiting: [{ id: 'a' }], snapshot: null, log: [] };
    const step = (name, work) => async (options) => {
      state.log.push(name);
      await new Promise((done) => setTimeout(done, 2));
      return work?.(options);
    };
    export const HomeWidgets = {
      getActions: step('get', () => ({ actions: [...state.waiting] })),
      write: step('write', ({ snapshot }) => void (state.snapshot = snapshot)),
      removeActions: step('remove', ({ ids }) => void (state.waiting = state.waiting.filter(({ id }) => !ids.includes(id)))),
      clear: step('clear', () => void Object.assign(state, { snapshot: null, waiting: [] })),
    };`,
  );
  writeFileSync(join(folder, 'taps.mjs'), js(code('function takeTaps')));
  writeFileSync(join(folder, 'out.mjs'), js(code('function signOut')));
  const load = (name) => import(pathToFileURL(join(folder, name)));
  const [{ state }, { takeTaps }, { signOut }] = await Promise.all(['plugin.mjs', 'taps.mjs', 'out.mjs'].map(load));

  const seen = [];
  const save = async (taps) => {
    seen.push(...taps.map(({ id }) => id));
    return { taps: seen.length };
  };
  const failed = takeTaps(async () => {
    throw new Error('offline');
  });
  await Promise.all([assert.rejects(failed, /offline/), takeTaps(save), takeTaps(save), signOut(async () => {})]);
  assert.deepEqual(seen, ['a']);
  assert.deepEqual(state.log, ['get', 'get', 'write', 'remove', 'get', 'clear']);
  assert.equal(state.snapshot, null);
});

test('on the web every call resolves', async () => {
  const { HomeWidgetsWeb } = await import('../src/web.ts');
  const web = new HomeWidgetsWeb();
  await web.write({ snapshot: {} });
  await web.clear();
  await web.removeActions({ ids: [] });
  assert.deepEqual(await web.read(), { snapshot: null });
  assert.deepEqual(await web.getActions(), { actions: [] });
  assert.deepEqual(await web.getWidgets(), { widgets: [] });
  assert.deepEqual(await web.requestPin({ kind: 'DayWidget' }), { requested: false });
});

test('Package.swift names Capacitor by its repository', () => {
  // cap sync in example-app writes a local path here, which must not be packed
  const [dependency] = read('Package.swift').match(/\.package\(.*\)/);
  assert.equal(dependency, '.package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")');
});

test('links, commands and files the texts name exist', () => {
  const { bin, files, name: plugin } = JSON.parse(read('package.json'));
  for (const name of ['AGENTS.md', 'config.schema.json', 'docs/', 'skills/']) assert.ok(files.includes(name), name);
  const skill = `skills/${plugin}/SKILL.md`;
  assert.match(read(skill), new RegExp(`^---\\nname: ${plugin}\\ndescription: .{1,1024}\\n`));
  const usage = read('cli/index.mjs');
  const anchors = (path) =>
    [...read(path).matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
      title
        .toLowerCase()
        .replace(/[^\w\- ]/g, '')
        .replaceAll(' ', '-'),
    );
  for (const guide of guides) {
    for (const path of ['README.md', 'AGENTS.md']) assert.ok(read(path).includes(`](${guide})`), `${path}: ${guide}`);
  }
  for (const path of [...texts, 'AGENTS.md', skill, 'CONTRIBUTING.md', 'templates/README.md']) {
    const text = read(path);
    for (const [, name] of text.matchAll(/npx ([\w-]+) (?=add|sync|doctor|remove)/g)) {
      if (name !== 'cap' && name !== 'skills') assert.ok(bin[name], `${path}: ${name}`);
    }
    for (const [, command] of text.matchAll(/npx capacitor-home-widgets (\w+)/g)) {
      assert.match(usage, new RegExp(`\\b${command}\\b`), `${path}: ${command}`);
    }
    for (const [, target, anchor] of text.matchAll(/\]\((?!http)([^)#]*)(?:#([^)]+))?\)/g)) {
      const file = target ? join(dirname(path), target) : path;
      assert.ok(existsSync(join(root, file)), `${path}: ${target}`);
      if (anchor) assert.ok(anchors(file).includes(anchor), `${path}: ${target}#${anchor}`);
    }
  }
});
