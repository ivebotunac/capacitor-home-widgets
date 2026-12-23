import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Problem, mirror, read, walk, write } from './files.mjs';

const require = createRequire(import.meta.url);
const xcode = require('xcode');
const plist = require('plist');

const here = dirname(fileURLToPath(import.meta.url));
const GROUP_KEY = 'com.apple.security.application-groups';
const INFO_KEY = 'HomeWidgetsAppGroup';
// Every object this command owns in the project file starts with these eight hex digits
const PREFIX = '48574447';
const APPLICATION = '"com.apple.product-type.application"';

const unquote = (value) => (typeof value === 'string' ? value.replace(/^"(.*)"$/, '$1') : value);
const quote = (value) => (/^[A-Za-z0-9_./]+$/.test(value) ? value : `"${value.replace(/["\\]/g, '\\$&')}"`);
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

export function openProject(root) {
  const path = join(root, 'ios/App/App.xcodeproj/project.pbxproj');
  if (!existsSync(path)) return null;
  const project = xcode.project(path);
  project.parseSync();
  const objects = project.hash.project.objects;
  const rootId = project.hash.project.rootObject;
  const pbx = objects.PBXProject[rootId];
  const apps = pbx.targets.filter(({ value }) => objects.PBXNativeTarget[value]?.productType === APPLICATION);
  const app = apps.find(({ comment }) => comment === 'App') ?? apps[0];
  if (!app) throw new Problem(`${path} has no app target`);
  const configurations = (listId) =>
    objects.XCConfigurationList[listId].buildConfigurations.map(({ value }) => objects.XCBuildConfiguration[value]);
  return {
    path,
    folder: join(root, 'ios/App'),
    project,
    objects,
    rootId,
    pbx,
    appId: app.value,
    app: objects.PBXNativeTarget[app.value],
    appConfigurations: configurations(objects.PBXNativeTarget[app.value].buildConfigurationList),
    projectConfigurations: configurations(pbx.buildConfigurationList),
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

// A script that reads the built Info.plist, as Crashlytics does, makes a build cycle when it runs first
function embedBeforeScripts(objects, app) {
  const at = (test) => app.buildPhases.findIndex(({ value }) => test(value));
  const embed = at((value) => Number(objects.PBXCopyFilesBuildPhase[value]?.dstSubfolderSpec) === 13);
  const resources = at((value) => objects.PBXResourcesBuildPhase?.[value]);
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
  const inherited = (configuration, key) =>
    configuration.buildSettings[key] ??
    ios.projectConfigurations.find(({ name }) => name === configuration.name)?.buildSettings[key];
  const list = ios.appConfigurations.map((configuration) => {
    const bundleId = unquote(inherited(configuration, 'PRODUCT_BUNDLE_IDENTIFIER'));
    const settings = {
      CODE_SIGN_ENTITLEMENTS: quote(`${target}/${target}.entitlements`),
      CODE_SIGN_STYLE: inherited(configuration, 'CODE_SIGN_STYLE') ?? 'Automatic',
      CURRENT_PROJECT_VERSION: inherited(configuration, 'CURRENT_PROJECT_VERSION') ?? 1,
      DEVELOPMENT_TEAM: inherited(configuration, 'DEVELOPMENT_TEAM'),
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: quote(`${target}/Info.plist`),
      IPHONEOS_DEPLOYMENT_TARGET: deploymentTarget,
      LD_RUNPATH_SEARCH_PATHS: [
        '"$(inherited)"',
        '"@executable_path/Frameworks"',
        '"@executable_path/../../Frameworks"',
      ],
      MARKETING_VERSION: inherited(configuration, 'MARKETING_VERSION') ?? '1.0',
      PRODUCT_BUNDLE_IDENTIFIER: quote(`${bundleId}.${bundleIdSuffix}`),
      PRODUCT_NAME: '"$(TARGET_NAME)"',
      SDKROOT: 'iphoneos',
      SKIP_INSTALL: 'YES',
      SWIFT_VERSION: inherited(configuration, 'SWIFT_VERSION') ?? '5.0',
      TARGETED_DEVICE_FAMILY: inherited(configuration, 'TARGETED_DEVICE_FAMILY') ?? '"1,2"',
    };
    if (settings.DEVELOPMENT_TEAM === undefined) delete settings.DEVELOPMENT_TEAM;
    const name = unquote(configuration.name);
    set(
      'XCBuildConfiguration',
      id(`configuration:${name}`),
      { buildSettings: settings, name: configuration.name },
      name,
    );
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
  let embed = app.buildPhases.find(
    ({ value }) => Number(objects.PBXCopyFilesBuildPhase[value]?.dstSubfolderSpec) === 13,
  )?.value;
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

export function appEntitlements(ios) {
  return ios.appConfigurations.map((configuration) => unquote(configuration.buildSettings.CODE_SIGN_ENTITLEMENTS));
}

export function appInfoPlist(ios) {
  const path = unquote(ios.appConfigurations[0].buildSettings.INFOPLIST_FILE) ?? 'App/Info.plist';
  return join(ios.folder, path.replace('$(SRCROOT)/', ''));
}

function shareWithApp(ios, appGroup) {
  const fallback = `${dirname(unquote(ios.appConfigurations[0].buildSettings.INFOPLIST_FILE) ?? 'App/Info.plist')}/App.entitlements`;
  for (const configuration of ios.appConfigurations) {
    configuration.buildSettings.CODE_SIGN_ENTITLEMENTS ??= quote(fallback);
  }
  for (const path of new Set(appEntitlements(ios))) {
    const file = join(ios.folder, path.replace('$(SRCROOT)/', ''));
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

  const info = appInfoPlist(ios);
  const value = plist.parse(read(info))[INFO_KEY];
  if (value === appGroup) return;
  if (value === undefined) insertBeforeEnd(info, `\t<key>${INFO_KEY}</key>\n\t<string>${escape(appGroup)}</string>\n`);
  else {
    write(info, read(info).replace(new RegExp(`(<key>${INFO_KEY}</key>\\s*<string>)[^<]*`), `$1${escape(appGroup)}`));
  }
}

export function syncIos(root, config) {
  const ios = openProject(root);
  if (!ios) return null;
  const settings = { deploymentTarget: '16.0', bundleIdSuffix: 'widgets', ...config.ios };
  const { target } = settings;
  const source = join(config.folder, 'ios');

  const own = {};
  for (const name of walk(source, (folder) => folder.endsWith('.xcassets'))) {
    if (name !== 'Info.plist' && !name.endsWith('.entitlements')) own[name] = { file: join(source, name) };
  }
  if (!Object.keys(own).some((name) => name.endsWith('.swift'))) {
    throw new Problem(`${source} holds no Swift file, so there is no widget to add`);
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

  const files = Object.fromEntries(Object.entries(own).map(([name, from]) => [`${target}/${name}`, from]));
  mirror(ios.folder, files, join(ios.folder, '.home-widgets-files.json'));
  const before = read(ios.path);
  addTarget(ios, settings, Object.keys(own).sort());
  shareWithApp(ios, config.appGroup);
  const after = ios.project.writeSync();
  if (after !== before) write(ios.path, after);
  return target;
}

export function checkIos(root, config) {
  const ios = openProject(root);
  if (!ios) return null;
  const missing = [];
  const { target } = config.ios;
  const has = (file, test) => existsSync(file) && test(plist.parse(read(file)));
  const grouped = (value) => value[GROUP_KEY]?.includes(config.appGroup);
  const native = Object.values(ios.objects.PBXNativeTarget).find((item) => unquote(item.name) === target);
  if (!native) missing.push(`the widget extension target ${target}`);
  if (!appEntitlements(ios).every((path) => path && has(join(ios.folder, path), grouped))) {
    missing.push(`the App Group ${config.appGroup} on the app target`);
  }
  if (!has(join(ios.folder, target, `${target}.entitlements`), grouped)) {
    missing.push(`the App Group ${config.appGroup} on the widget target`);
  }
  if (!has(appInfoPlist(ios), (value) => value[INFO_KEY] === config.appGroup)) {
    missing.push(`${INFO_KEY} in the app's Info.plist`);
  }
  const swift = walk(join(config.folder, 'ios'))
    .filter((name) => name.endsWith('.swift'))
    .map((name) => read(join(config.folder, 'ios', name)));
  if (!swift.some((text) => /func placeholder|#Preview/.test(text))) {
    missing.push('a preview: no Swift file has a placeholder or a #Preview');
  }
  const spm = join(ios.folder, 'CapApp-SPM/Package.swift');
  if (existsSync(spm) && !read(spm).includes('CapacitorHomeWidgets')) {
    missing.push('the plugin in the app: run npx cap sync ios');
  }
  return missing;
}
