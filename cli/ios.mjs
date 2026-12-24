import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Problem, finding, mirror, read, unmirror, unsynced, walk, write } from './files.mjs';
import { unbundled } from './swift.mjs';

const require = createRequire(import.meta.url);
const xcode = require('xcode');
const plist = require('plist');

const here = dirname(fileURLToPath(import.meta.url));
const GROUP_KEY = 'com.apple.security.application-groups';
const INFO_KEY = 'HomeWidgetsAppGroup';
// Every object this command owns in the project file starts with these eight hex digits
const PREFIX = '48574447';
const APPLICATION = '"com.apple.product-type.application"';
const VERSIONS = { CFBundleShortVersionString: 'MARKETING_VERSION', CFBundleVersion: 'CURRENT_PROJECT_VERSION' };

const unquote = (value) =>
  typeof value === 'string' ? value.replace(/^"(.*)"$/s, (_, inner) => inner.replace(/\\(["\\])/g, '$1')) : value;
const quote = (value) => (/^[A-Za-z0-9_./]+$/.test(value) ? value : `"${value.replace(/["\\]/g, '\\$&')}"`);
const unread = (value) => /\$[({]/.test(value);
const fileType = (name) =>
  ({
    swift: 'sourcecode.swift',
    xcassets: 'folder.assetcatalog',
    png: 'image.png',
    jpg: 'image.jpeg',
    webp: 'image.webp',
    plist: 'text.plist.xml',
    xcprivacy: 'text.xml',
    xcstrings: 'text.json.xcstrings',
    json: 'text.json',
    ttf: 'file',
    otf: 'file',
  })[name.split('.').pop()] ?? 'file';

/** Takes the quotes off setting names that need none, as Xcode writes them; answers the names given twice. */
function plainKeys(objects) {
  const doubled = new Set();
  for (const configuration of Object.values(objects.XCBuildConfiguration)) {
    if (!configuration.buildSettings) continue;
    const settings = {};
    for (const [name, value] of Object.entries(configuration.buildSettings)) {
      const key = name.replace(/^"(\w+)"$/, '$1');
      if (key in settings) {
        doubled.add(`${key} in ${unquote(configuration.name)}`);
        // Xcode takes the last, but of these the first is the app's own and the second one this command once added
        if (key === 'CODE_SIGN_ENTITLEMENTS') continue;
      }
      settings[key] = value;
    }
    configuration.buildSettings = settings;
  }
  return [...doubled];
}

export function openProject(root) {
  const path = join(root, 'ios/App/App.xcodeproj/project.pbxproj');
  if (!existsSync(path)) return null;
  const project = xcode.project(path);
  project.parseSync();
  const objects = project.hash.project.objects;
  const doubled = plainKeys(objects);
  const rootId = project.hash.project.rootObject;
  const pbx = objects.PBXProject[rootId];
  const apps = pbx.targets.filter(({ value }) => objects.PBXNativeTarget[value]?.productType === APPLICATION);
  const app = apps.find(({ comment }) => comment === 'App') ?? apps[0];
  if (!app) throw new Problem(`${path} has no app target`);
  const folder = join(root, 'ios/App');
  const listed = (listId) =>
    objects.XCConfigurationList[listId].buildConfigurations.map(({ value }) => objects.XCBuildConfiguration[value]);
  const shared = listed(pbx.buildConfigurationList);

  /** A target's configurations, each reading a setting as Xcode does: its own, else the project's, variables filled in. */
  const configurations = (target) =>
    listed(target.buildConfigurationList).map(({ name: quoted, buildSettings }) => {
      const name = unquote(quoted);
      const project = shared.find((item) => unquote(item.name) === name)?.buildSettings;
      const builtIn = { TARGET_NAME: target.name, SRCROOT: '.', PROJECT_DIR: '.' };
      const raw = (key) => builtIn[key] ?? buildSettings[key] ?? project?.[key];
      const expand = (value, within = []) =>
        String(unquote(value)).replace(/\$[({](\w+)(:rfc1034identifier)?[)}]/g, (all, key, modifier) => {
          if (within.includes(key) || raw(key) === undefined) return all;
          const text = expand(raw(key), [...within, key]);
          return modifier ? text.replace(/[^A-Za-z0-9.-]/g, '-') : text;
        });
      const get = (key) => (raw(key) === undefined ? undefined : expand(raw(key), [key]));
      const need = (key, fallback) => {
        const value = get(key) || fallback;
        if (value && !unread(value)) return value;
        const found = value ? `is ${value}, with a variable this command does not find` : 'is missing';
        throw new Problem(
          `${path}: ${key} of the app ${found} (${name}). Set it in the build settings of the app target`,
        );
      };
      return { name, buildSettings, expand, get, need, file: (key, fallback) => join(folder, need(key, fallback)) };
    });
  return {
    path,
    folder,
    doubled,
    project,
    objects,
    rootId,
    pbx,
    appId: app.value,
    app: objects.PBXNativeTarget[app.value],
    configurations,
    appConfigurations: configurations(objects.PBXNativeTarget[app.value]),
  };
}

function setObject(objects, isa, id, object, comment) {
  objects[isa] ??= {};
  objects[isa][id] = { isa, ...object };
  if (comment) objects[isa][`${id}_comment`] = comment;
}

const addOnce = (list, value, comment) => {
  if (!list.some((item) => item.value === value)) list.push({ value, comment });
};

const embeds = (objects, { value }) => Number(unquote(objects.PBXCopyFilesBuildPhase[value]?.dstSubfolderSpec)) === 13;

// A script that reads the built Info.plist, as Crashlytics does, makes a build cycle when it runs first
function embedBeforeScripts(objects, app) {
  const embed = app.buildPhases.findIndex((phase) => embeds(objects, phase));
  const resources = app.buildPhases.findIndex(({ value }) => objects.PBXResourcesBuildPhase?.[value]);
  const script = app.buildPhases.findIndex(
    ({ value }, index) => index > resources && objects.PBXShellScriptBuildPhase?.[value],
  );
  if (script >= 0 && script < embed) app.buildPhases.splice(script, 0, ...app.buildPhases.splice(embed, 1));
}

/** Adds or refreshes the widget extension target; every id derives from its name, so a rerun is a no-op. */
function addTarget(ios, { target, deploymentTarget, bundleIdSuffix }, files) {
  const { objects, pbx, app, appId, rootId } = ios;
  const id = (key) => PREFIX + createHash('sha1').update(`${target}/${key}`).digest('hex').slice(0, 16).toUpperCase();

  const made = new Set();
  const set = (isa, key, object, comment) => {
    made.add(key);
    setObject(objects, isa, key, object, comment);
  };

  const product = id('product');
  const appex = `${target}.appex`;
  set(
    'PBXFileReference',
    product,
    {
      explicitFileType: '"wrapper.app-extension"',
      includeInIndex: 0,
      path: quote(appex),
      sourceTree: 'BUILT_PRODUCTS_DIR',
    },
    appex,
  );

  const children = [];
  const sources = [];
  const resources = [];
  for (const name of files) {
    const base = name.split('/').pop();
    set(
      'PBXFileReference',
      id(`file:${name}`),
      { lastKnownFileType: fileType(name), path: quote(name), sourceTree: '"<group>"' },
      base,
    );
    children.push({ value: id(`file:${name}`), comment: base });
    if (/(^|\/)Info\.plist$|\.entitlements$/.test(name)) continue;
    const phase = name.endsWith('.swift') ? 'Sources' : 'Resources';
    set(
      'PBXBuildFile',
      id(`build:${name}`),
      { fileRef: id(`file:${name}`), fileRef_comment: base },
      `${base} in ${phase}`,
    );
    (phase === 'Sources' ? sources : resources).push({ value: id(`build:${name}`), comment: `${base} in ${phase}` });
  }

  set('PBXGroup', id('group'), { children, path: quote(target), sourceTree: '"<group>"' }, target);
  addOnce(objects.PBXGroup[pbx.mainGroup].children, id('group'), target);
  addOnce(objects.PBXGroup[pbx.productRefGroup].children, product, appex);

  const phases = [
    ['Sources', sources],
    ['Frameworks', []],
    ['Resources', resources],
  ].map(([name, list]) => {
    set(
      `PBX${name}BuildPhase`,
      id(name),
      { buildActionMask: 2147483647, files: list, runOnlyForDeploymentPostprocessing: 0 },
      name,
    );
    return { value: id(name), comment: name };
  });

  // One configuration per app configuration, with the version and signing the app has
  const list = ios.appConfigurations.map((configuration) => {
    const { name } = configuration;
    const taken = (key, fallback) => {
      const value = configuration.get(key) ?? fallback;
      return value === undefined ? undefined : quote(value);
    };
    // One this command cannot read is left out, so that of the project's .xcconfig reaches the widget
    const version = (key) => {
      const value = versionOf(configuration, key, appInfoPlist(configuration));
      return unread(value) ? undefined : quote(value);
    };
    const settings = {
      CODE_SIGN_ENTITLEMENTS: quote(`${target}/${target}.entitlements`),
      CODE_SIGN_STYLE: taken('CODE_SIGN_STYLE', 'Automatic'),
      CURRENT_PROJECT_VERSION: version('CFBundleVersion'),
      DEVELOPMENT_TEAM: taken('DEVELOPMENT_TEAM'),
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: quote(`${target}/Info.plist`),
      IPHONEOS_DEPLOYMENT_TARGET: deploymentTarget,
      LD_RUNPATH_SEARCH_PATHS: [
        '"$(inherited)"',
        '"@executable_path/Frameworks"',
        '"@executable_path/../../Frameworks"',
      ],
      MARKETING_VERSION: version('CFBundleShortVersionString'),
      PRODUCT_BUNDLE_IDENTIFIER: quote(`${configuration.need('PRODUCT_BUNDLE_IDENTIFIER')}.${bundleIdSuffix}`),
      PRODUCT_NAME: '"$(TARGET_NAME)"',
      SDKROOT: 'iphoneos',
      SKIP_INSTALL: 'YES',
      SWIFT_VERSION: taken('SWIFT_VERSION', '5.0'),
      TARGETED_DEVICE_FAMILY: taken('TARGETED_DEVICE_FAMILY', '1,2'),
    };
    for (const key of Object.keys(settings)) if (settings[key] === undefined) delete settings[key];
    set('XCBuildConfiguration', id(`configuration:${name}`), { buildSettings: settings, name: quote(name) }, name);
    return { value: id(`configuration:${name}`), comment: name };
  });
  const listComment = `Build configuration list for PBXNativeTarget "${target}"`;
  set(
    'XCConfigurationList',
    id('configurations'),
    { buildConfigurations: list, defaultConfigurationIsVisible: 0, defaultConfigurationName: 'Release' },
    listComment,
  );

  set(
    'PBXNativeTarget',
    id('target'),
    {
      buildConfigurationList: id('configurations'),
      buildConfigurationList_comment: listComment,
      buildPhases: phases,
      buildRules: [],
      dependencies: [],
      name: quote(target),
      productName: quote(target),
      productReference: product,
      productReference_comment: appex,
      productType: '"com.apple.product-type.app-extension"',
    },
    target,
  );
  addOnce(pbx.targets, id('target'), target);

  set(
    'PBXContainerItemProxy',
    id('proxy'),
    {
      containerPortal: rootId,
      containerPortal_comment: 'Project object',
      proxyType: 1,
      remoteGlobalIDString: id('target'),
      remoteInfo: quote(target),
    },
    'PBXContainerItemProxy',
  );
  set(
    'PBXTargetDependency',
    id('dependency'),
    {
      target: id('target'),
      target_comment: target,
      targetProxy: id('proxy'),
      targetProxy_comment: 'PBXContainerItemProxy',
    },
    'PBXTargetDependency',
  );
  app.dependencies ??= [];
  addOnce(app.dependencies, id('dependency'), 'PBXTargetDependency');

  // Xcode allows one copy phase for extensions, so another extension's is reused
  objects.PBXCopyFilesBuildPhase ??= {};
  let embed = app.buildPhases.find((phase) => embeds(objects, phase))?.value;
  if (!embed) {
    embed = id('embed');
    const name = 'Embed Foundation Extensions';
    set(
      'PBXCopyFilesBuildPhase',
      embed,
      {
        buildActionMask: 2147483647,
        dstPath: '""',
        dstSubfolderSpec: 13,
        files: [],
        name: quote(name),
        runOnlyForDeploymentPostprocessing: 0,
      },
      name,
    );
    app.buildPhases.push({ value: embed, comment: name });
  }
  embedBeforeScripts(objects, app);
  const comment = `${appex} in Embed Foundation Extensions`;
  set(
    'PBXBuildFile',
    id('embedded'),
    { fileRef: product, fileRef_comment: appex, settings: { ATTRIBUTES: ['RemoveHeadersOnCopy'] } },
    comment,
  );
  addOnce(objects.PBXCopyFilesBuildPhase[embed].files, id('embedded'), comment);

  removeStale(ios, made);
}

/**
 * Takes away what an earlier run made and this one did not: a file that left the folder, or a whole
 * target after ios.target was renamed. The copy phase stays, since another extension may use it.
 */
function removeStale({ objects, pbx }, made) {
  const stale = new Set();
  for (const [isa, section] of Object.entries(objects)) {
    if (isa === 'PBXCopyFilesBuildPhase') continue;
    for (const key of Object.keys(section)) {
      if (!key.startsWith(PREFIX) || key.endsWith('_comment') || made.has(key)) continue;
      stale.add(key);
      delete section[key];
      delete section[`${key}_comment`];
      delete pbx.attributes?.TargetAttributes?.[key];
    }
  }
  for (const section of Object.values(objects)) {
    for (const object of Object.values(section)) {
      for (const [property, list] of Object.entries(object)) {
        if (Array.isArray(list)) object[property] = list.filter((item) => !stale.has(item?.value));
      }
    }
  }
}

const XML_HEAD =
  '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n';
const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Adds to the app's own property lists by text, so nothing else in them moves. */
function insertBeforeEnd(file, block) {
  const text = read(file);
  const at = text.lastIndexOf('</dict>');
  if (at < 0) throw new Problem(`${file} is not a property list this command can add to`);
  write(file, text.slice(0, at) + block + text.slice(at));
}

const appInfoPlist = (configuration) => configuration.file('INFOPLIST_FILE', 'App/Info.plist');
const once = (list) => [...new Set(list)];
const record = (ios) => join(ios.folder, '.home-widgets-files.json');

/** What an Info.plist says, which is a number of its own in some apps and a build setting in others. */
function versionOf(configuration, key, info) {
  return configuration.expand((existsSync(info) && plist.parse(read(info))[key]) || `$(${VERSIONS[key]})`);
}

function shareWithApp(ios, appGroup) {
  const fallback = `${relative(ios.folder, dirname(appInfoPlist(ios.appConfigurations[0])))}/App.entitlements`;
  for (const { get, buildSettings } of ios.appConfigurations) {
    if (!get('CODE_SIGN_ENTITLEMENTS')) buildSettings.CODE_SIGN_ENTITLEMENTS = quote(fallback);
  }
  for (const file of once(ios.appConfigurations.map((configuration) => configuration.file('CODE_SIGN_ENTITLEMENTS')))) {
    if (!existsSync(file)) write(file, `${XML_HEAD}<plist version="1.0">\n<dict>\n</dict>\n</plist>\n`);
    const groups = plist.parse(read(file))[GROUP_KEY];
    if (groups?.includes(appGroup)) continue;
    if (groups) {
      const text = read(file);
      const at = text.indexOf('<array', text.indexOf(`<key>${GROUP_KEY}</key>`));
      const filled = text
        .slice(at)
        .replace(
          /^<array\s*\/>|^<array>/,
          `<array>\n\t\t<string>${escape(appGroup)}</string>${text[at + 6] === '>' ? '' : '\n\t</array>'}`,
        );
      write(file, text.slice(0, at) + filled);
    } else {
      insertBeforeEnd(
        file,
        `\t<key>${GROUP_KEY}</key>\n\t<array>\n\t\t<string>${escape(appGroup)}</string>\n\t</array>\n`,
      );
    }
  }

  for (const info of once(ios.appConfigurations.map(appInfoPlist))) {
    const value = plist.parse(read(info))[INFO_KEY];
    if (value === appGroup) continue;
    if (value === undefined) {
      insertBeforeEnd(info, `\t<key>${INFO_KEY}</key>\n\t<string>${escape(appGroup)}</string>\n`);
    } else {
      write(info, read(info).replace(new RegExp(`(<key>${INFO_KEY}</key>\\s*<string>)[^<]*`), `$1${escape(appGroup)}`));
    }
  }
}

const settingsOf = (config) => ({ deploymentTarget: '16.0', bundleIdSuffix: 'widgets', ...config.ios });

/** What the folder of the widget target holds. */
function contents(config) {
  const settings = settingsOf(config);
  const { target } = settings;
  const source = join(config.folder, 'ios');

  const own = {};
  for (const name of walk(source, (folder) => folder.endsWith('.xcassets'))) {
    if (name !== 'Info.plist' && !name.endsWith('.entitlements')) own[name] = { file: join(source, name) };
  }
  for (const name of config.shared) own[name] = { file: join(config.folder, 'shared', name) };
  own['HomeWidgetsShared.swift'] = { file: join(here, '../ios/Sources/HomeWidgetsPlugin/HomeWidgetsShared.swift') };

  const info = join(source, 'Info.plist');
  own['Info.plist'] = {
    content:
      plist.build({
        CFBundleDevelopmentRegion: '$(DEVELOPMENT_LANGUAGE)',
        CFBundleDisplayName: settings.displayName ?? target,
        CFBundleExecutable: '$(EXECUTABLE_NAME)',
        CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
        CFBundleInfoDictionaryVersion: '6.0',
        CFBundleName: '$(PRODUCT_NAME)',
        CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
        CFBundleShortVersionString: '$(MARKETING_VERSION)',
        CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
        NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
        [INFO_KEY]: config.appGroup,
        ...(existsSync(info) ? plist.parse(read(info)) : {}),
      }) + '\n',
  };
  const extra = walk(source).filter((name) => name.endsWith('.entitlements'));
  own[`${target}.entitlements`] = {
    content:
      plist.build(
        Object.assign(
          { [GROUP_KEY]: [config.appGroup] },
          ...extra.map((name) => plist.parse(read(join(source, name)))),
        ),
      ) + '\n',
  };

  return own;
}

const under = (target, own) =>
  Object.fromEntries(Object.entries(own).map(([name, from]) => [`${target}/${name}`, from]));
const swiftFiles = (config) => walk(join(config.folder, 'ios')).filter((name) => name.endsWith('.swift'));

export function syncIos(root, config) {
  const ios = openProject(root);
  if (!ios) return null;
  const settings = settingsOf(config);
  const { target } = settings;
  // Both asked before anything is written, since a missing one stops the run
  for (const { need } of ios.appConfigurations) need('PRODUCT_BUNDLE_IDENTIFIER');
  if (swiftFiles(config).length === 0) {
    throw new Problem(`${join(config.folder, 'ios')} holds no Swift file, so there is no widget to add`);
  }

  const own = contents(config);
  mirror(ios.folder, under(target, own), record(ios));
  addTarget(ios, settings, Object.keys(own).sort());
  shareWithApp(ios, config.appGroup);
  write(ios.path, ios.project.writeSync());
  return target;
}

/** Answers what it leaves: the App Group of the app, which the app may use for more than its widgets. */
export function removeIos(root) {
  const ios = openProject(root);
  if (!ios) return null;
  const { app, objects } = ios;
  unmirror(ios.folder, record(ios));
  removeStale(ios, new Set());
  // Another extension's may have been embedded through the phase this command made
  const spent = ({ value }) => value.startsWith(PREFIX) && objects.PBXCopyFilesBuildPhase[value].files.length === 0;
  for (const { value } of app.buildPhases.filter(spent)) {
    delete objects.PBXCopyFilesBuildPhase[value];
    delete objects.PBXCopyFilesBuildPhase[`${value}_comment`];
  }
  app.buildPhases = app.buildPhases.filter(
    ({ value }) => objects.PBXCopyFilesBuildPhase?.[value] || !value.startsWith(PREFIX),
  );
  for (const isa of Object.keys(objects)) if (Object.keys(objects[isa]).length === 0) delete objects[isa];
  for (const info of once(ios.appConfigurations.map(appInfoPlist))) {
    write(info, read(info).replace(new RegExp(`[ \\t]*<key>${INFO_KEY}</key>\\s*<string>[^<]*</string>\\n?`), ''));
  }
  write(ios.path, ios.project.writeSync());
  return once(ios.appConfigurations.map(({ get }) => get('CODE_SIGN_ENTITLEMENTS')).filter(Boolean));
}

/** What Xcode or the App Store refuses when the widget target differs from the app's. */
function unlikeApp(ios, target, info) {
  const missing = [];
  for (const widget of ios.configurations(target)) {
    const { name } = widget;
    const app = ios.appConfigurations.find((configuration) => configuration.name === name);
    if (!app) continue;
    const appId = app.need('PRODUCT_BUNDLE_IDENTIFIER');
    const id = widget.get('PRODUCT_BUNDLE_IDENTIFIER') ?? 'none';
    if (!id.startsWith(`${appId}.`)) {
      missing.push(finding(`a widget bundle id that starts with ${appId}. (${name} has ${id})`));
    }
    for (const key of Object.keys(VERSIONS)) {
      const wanted = versionOf(app, key, appInfoPlist(app));
      const found = versionOf(widget, key, info);
      if (found !== wanted) missing.push(finding(`the app's ${key} ${wanted} on the widget (${name} has ${found})`));
    }
  }
  return missing;
}

export function checkIos(root, config) {
  const ios = openProject(root);
  if (!ios) return null;
  const { target, deploymentTarget } = settingsOf(config);
  const missing = unsynced(ios.folder, under(target, contents(config)), record(ios));
  const has = (file, test) => existsSync(file) && test(plist.parse(read(file)));
  const grouped = (value) => value[GROUP_KEY]?.includes(config.appGroup);
  const native = Object.values(ios.objects.PBXNativeTarget).find((item) => unquote(item.name) === target);
  if (!native) missing.push(finding(`the widget extension target ${target}`));
  else {
    missing.push(...unlikeApp(ios, native, join(ios.folder, target, 'Info.plist')));
    if (ios.configurations(native).some(({ get }) => get('IPHONEOS_DEPLOYMENT_TARGET') !== deploymentTarget)) {
      missing.push(finding(`the deployment target ${deploymentTarget} of config.json on the widget target`));
    }
  }
  for (const item of ios.doubled) missing.push(finding(`one value for ${item}, which the project names twice`));
  const signed = ({ get, file }) => get('CODE_SIGN_ENTITLEMENTS') && has(file('CODE_SIGN_ENTITLEMENTS'), grouped);
  if (!ios.appConfigurations.every(signed)) {
    missing.push(finding(`the App Group ${config.appGroup} on the app target`));
  }
  if (!has(join(ios.folder, target, `${target}.entitlements`), grouped)) {
    missing.push(finding(`the App Group ${config.appGroup} on the widget target`));
  }
  const named = (value) => value[INFO_KEY] === config.appGroup;
  if (!ios.appConfigurations.every((configuration) => has(appInfoPlist(configuration), named))) {
    missing.push(finding(`${INFO_KEY} in the app's Info.plist`));
  }
  const swift = swiftFiles(config).map((name) => read(join(config.folder, 'ios', name)));
  for (const name of unbundled(swift)) {
    missing.push(
      finding(
        `${name} in a WidgetBundle`,
        `Add ${name}() to the body of the WidgetBundle in ios/ of the widget folder and run: npx capacitor-home-widgets sync`,
      ),
    );
  }
  if (!swift.some((text) => /func placeholder|#Preview/.test(text))) {
    missing.push(
      finding(
        'a preview: no Swift file has a placeholder or a #Preview',
        'Give the TimelineProvider a placeholder(in:) and run: npx capacitor-home-widgets sync',
      ),
    );
  }
  const spm = join(ios.folder, 'CapApp-SPM/Package.swift');
  if (existsSync(spm) && !read(spm).includes('CapacitorHomeWidgets')) {
    missing.push(finding('the plugin in the app', 'Run: npx cap sync ios'));
  }
  return missing;
}
