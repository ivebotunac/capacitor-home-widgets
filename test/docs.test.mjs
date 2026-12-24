import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { loadConfig } from '../cli/config.mjs';
import { walk } from '../cli/files.mjs';
import { scaffold } from '../cli/scaffold.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const readme = read('README.md');
const blocks = (language) =>
  [...readme.matchAll(new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\``, 'gm'))].map(([, code]) => code.trim());
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** What does not compile when each piece is a file of an app that has the plugin. */
function errors(pieces) {
  const files = new Map(pieces.map((code, at) => [join(root, `readme-${at}.ts`), code]));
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

test('the native code of the README is in the example, which is built', () => {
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

test('the configs of the README are ones sync takes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'docs-'));
  mkdirSync(join(folder, 'home-widgets'));
  const found = blocks('json');
  assert.ok(found.length > 0);
  for (const code of found) {
    writeFileSync(join(folder, 'home-widgets/config.json'), code);
    assert.ok(loadConfig(folder, 'home-widgets').appGroup);
  }
});

test('the TypeScript of the README compiles', () => {
  const wrong = "import { HomeWidgets } from 'capacitor-home-widgets';\nawait HomeWidgets.write({ snapshots: {} });";
  assert.equal(errors([wrong]).length, 1);
  const found = blocks('ts');
  assert.ok(found.length > 0);
  assert.deepEqual(errors(found), []);
});

test('links, commands and files the texts name exist', () => {
  const { bin, files } = JSON.parse(read('package.json'));
  assert.ok(files.includes('AGENTS.md') && files.includes('config.schema.json'));
  const usage = read('cli/index.mjs');
  const anchors = [...readme.matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
    title
      .toLowerCase()
      .replace(/[^\w\- ]/g, '')
      .replaceAll(' ', '-'),
  );
  for (const path of ['README.md', 'AGENTS.md', 'templates/README.md']) {
    const text = read(path);
    for (const [, name] of text.matchAll(/npx ([\w-]+) (?=add|sync|doctor|remove)/g)) {
      if (name !== 'cap') assert.ok(bin[name], `${path}: ${name}`);
    }
    for (const [, command] of text.matchAll(/npx capacitor-home-widgets (\w+)/g)) {
      assert.match(usage, new RegExp(`\\b${command}\\b`), `${path}: ${command}`);
    }
    for (const [, target] of text.matchAll(/\]\((?!http)([^)#]+)\)/g)) assert.ok(read(target), `${path}: ${target}`);
    for (const [, anchor] of text.matchAll(/\]\(#([^)]+)\)/g))
      assert.ok(anchors.includes(anchor), `${path}: #${anchor}`);
  }
});
