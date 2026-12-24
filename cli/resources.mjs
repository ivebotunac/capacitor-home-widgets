import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { finding, read, walk } from './files.mjs';

const TYPES = ['drawable', 'layout', 'string'];
const SYNC = 'or correct the name, and run: npx capacitor-home-widgets sync';
const FIXES = {
  drawable: (name) => `Put ${name}.png into shared/ of the widget folder, ${SYNC}`,
  layout: (name) => `Write android/res/layout/${name}.xml in the widget folder, ${SYNC}`,
  string: (name) => `Write it in android/res/values/ of the widget folder, ${SYNC}`,
};
const DOTS = /\./g;
// The libraries of a new Capacitor app, and what they and Google's Gradle plugin name their resources
const USUAL =
  /project\s*\(|\.jar\b|["'](androidx\.(activity|appcompat|coordinatorlayout|core|fragment|webkit|window)|com\.capacitorjs|org\.apache\.cordova|org\.jetbrains\.kotlin):/;
const THEIRS =
  /^(abc|androidx|btn|call|compat|firebase|gcm|google|ic_call|ime|notification|notify|select_dialog|tooltip)_|^(custom_dialog|default_web_client_id|icon_background|project_id|search_menu_title|splash_screen_view|status_bar_notification_info_overflow|support_simple_spinner_dropdown_item|test_level_drawable)$/;

const uncommented = (xml) => xml.replace(/<!--[\s\S]*?-->/g, '');
const texts = (files) =>
  files
    .filter(existsSync)
    .map((file) => read(file).replace(/^\s*\/\/.*$/gm, ''))
    .join('\n');

/** What a res folder holds, as type/name. A name in a values file counts for every type. */
function held(res) {
  return walk(res).flatMap((file) => {
    const type = file.split(/[-/]/)[0];
    if (type !== 'values') return [`${type}/${file.split('/').pop().split('.')[0]}`];
    const names = uncommented(read(join(res, file))).matchAll(/\bname\s*=\s*["']([\w.]+)["']/g);
    return [...names].flatMap(([, name]) => TYPES.map((each) => `${each}/${name.replace(DOTS, '_')}`));
  });
}

/** The folders of the Gradle projects the app is built from, or null when they cannot be told. */
function projects(android) {
  const text = texts(
    ['settings.gradle', 'settings.gradle.kts', 'capacitor.settings.gradle'].map((name) => join(android, name)),
  );
  if (/includeBuild|apply\s*\(?\s*from(?!\s*[:=]\s*["']capacitor\.settings\.gradle)/.test(text)) return null;
  const placed = Object.fromEntries(
    [...text.matchAll(/project\(\s*["']:([^"']+)["']\s*\)\.projectDir\s*=\s*\w[\w ]*\(\s*["']([^"']+)["']\s*\)/g)].map(
      ([, name, path]) => [name, path],
    ),
  );
  const names = [...text.matchAll(/\binclude\b\s*\(?((?:\s*["'][^"']+["']\s*,?)+)/g)].flatMap(([, list]) =>
    [...list.matchAll(/["']:?([^"']+)["']/g)].map(([, name]) => name),
  );
  const folders = names.map((name) => join(android, placed[name] ?? name.replaceAll(':', '/')));
  return folders.every(existsSync) ? folders : null;
}

/** What the libraries hold: from the lists of the last build, else nothing when they are the usual ones, else null. */
function fromLibraries(android, gradle) {
  const built = join(android, 'app/build/intermediates');
  const listed = (kind, file, line) =>
    walk(join(built, kind))
      .filter((name) => name.endsWith(`/${file}`))
      .map((name) => join(built, kind, name))
      .map((path) => ({ path, names: [...read(path).matchAll(line)].map(([, type, name]) => `${type}/${name}`) }));
  const all = listed('runtime_symbol_list', 'R.txt', /^int (\w+) (\w+) /gm);
  const own = new Set(listed('local_only_symbol_list', 'R-def.txt', /^(\w+) (\w+)$/gm).flatMap(({ names }) => names));
  const app = ['build.gradle', 'build.gradle.kts'].map((name) => join(android, 'app', name)).find(existsSync);
  const changed = app ? statSync(app).mtimeMs : Infinity;
  if (all.length > 0 && own.size > 0 && all.every(({ path }) => statSync(path).mtimeMs > changed)) {
    return all.flatMap(({ names }) => names).filter((name) => !own.has(name));
  }
  const lines = [...gradle.matchAll(/(?:^|[{;])[ \t]*(\w*(?:implementation|api|runtimeOnly))\b([^\n;]*)/gim)];
  const usual = ([, kind, rest]) =>
    /^(androidTest|test)/.test(kind) || (USUAL.test(rest) && !/\.aar\b|,\s*["']/.test(rest));
  return lines.every(usual) ? [] : null;
}

/** The drawables, layouts and strings the widgets name and the app has nowhere; none where that is not certain. */
export function lostResources(root, config) {
  const android = join(root, 'android');
  const folders = projects(android);
  if (!folders) return [];
  const gradle = texts(
    [android, ...folders].flatMap((folder) => [join(folder, 'build.gradle'), join(folder, 'build.gradle.kts')]),
  );
  const app = texts(['build.gradle', 'build.gradle.kts'].map((name) => join(android, 'app', name)));
  // Resources from elsewhere, or a build file this does not read
  if (/\bsrcDirs?\b|apply\s*\(?\s*from(?!\s*[:=]\s*["']capacitor\.build\.gradle)/.test(app)) return [];
  const libraries = fromLibraries(android, gradle);
  if (!libraries) return [];

  const source = join(config.folder, 'android/res');
  const sets = folders.map((folder) => join(folder, 'src')).filter(existsSync);
  const known = new Set([
    ...libraries,
    ...held(source),
    ...config.shared.map((name) => `drawable/${name.split('.')[0]}`),
    ...sets.flatMap((src) => readdirSync(src).flatMap((set) => held(join(src, set, 'res')))),
  ]);
  const lost = [];
  for (const file of walk(source).filter((name) => /^(layout|xml)[^/]*\/.+\.xml$/.test(name))) {
    // The build drops what stands in tools:
    const named = uncommented(read(join(source, file))).matchAll(
      /(?<!\btools:\w+)\s*=\s*["']@(drawable|layout|string)\/([\w.]+)["']/g,
    );
    for (const key of new Set([...named].map(([, type, name]) => `${type}/${name}`))) {
      const [type, name] = key.split('/');
      const plain = name.replace(DOTS, '_');
      // A name in a Gradle file may be a resValue
      if (known.has(`${type}/${plain}`) || THEIRS.test(plain) || new RegExp(`\\b${name}\\b`).test(gradle)) continue;
      lost.push(finding(`@${key}, which res/${file} names`, FIXES[type](name)));
    }
  }
  return lost;
}
