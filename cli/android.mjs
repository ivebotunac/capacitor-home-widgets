import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Problem, finding, mirror, read, unmirror, unsynced, walk, write } from './files.mjs';
import { lostResources } from './resources.mjs';

const START = '<!-- capacitor-home-widgets: start -->';
const END = '<!-- capacitor-home-widgets: end -->';

const paths = (root) => ({
  record: join(root, 'android/app/.home-widgets-files.json'),
  main: join(root, 'android/app/src/main'),
  manifest: join(root, 'android/app/src/main/AndroidManifest.xml'),
});

const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const receiver = ({ provider, info, label }) => `        <receiver
            android:name="${provider}"
            android:exported="false"${label ? `\n            android:label="${escape(label)}"` : ''}>
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/${info}" />
        </receiver>
`;

const receivers = (config) => `${START}\n${(config.android.widgets ?? []).map(receiver).join('')}        ${END}`;

/** Where each file of the widget folder goes in the app. */
function copies(config) {
  const source = join(config.folder, 'android');
  const files = {};
  for (const folder of ['java', 'res']) {
    for (const name of walk(join(source, folder))) {
      files[`${folder}/${name}`] = { file: join(source, folder, name) };
    }
  }
  for (const name of config.shared) files[`res/drawable-nodpi/${name}`] = { file: join(config.folder, 'shared', name) };
  return files;
}

export function syncAndroid(root, config) {
  const { main, manifest, record } = paths(root);
  if (!existsSync(manifest)) return null;
  mirror(main, copies(config), record);

  const text = read(manifest);
  const block = receivers(config);
  const at = text.indexOf(START);
  if (at >= 0) {
    write(manifest, text.slice(0, at) + block + text.slice(text.indexOf(END) + END.length));
  } else {
    const end = text.lastIndexOf('</application>');
    if (end < 0) throw new Problem(`${manifest} has no <application> to add the widgets to`);
    const line = text.lastIndexOf('\n', end) + 1;
    write(manifest, `${text.slice(0, line)}        ${block}\n${text.slice(line)}`);
  }
  return true;
}

export function removeAndroid(root) {
  const { main, manifest, record } = paths(root);
  if (!existsSync(manifest)) return null;
  unmirror(main, record);
  const text = read(manifest);
  const at = text.indexOf(START);
  if (at >= 0) {
    const line = text.lastIndexOf('\n', at) + 1;
    write(manifest, text.slice(0, line) + text.slice(text.indexOf('\n', text.indexOf(END)) + 1));
  }
  return [];
}

export function checkAndroid(root, config) {
  const { main, manifest, record } = paths(root);
  if (!existsSync(manifest)) return null;
  const missing = unsynced(main, copies(config), record);
  const text = read(manifest);
  const resources = walk(join(main, 'res'));
  const widgets = config.android.widgets ?? [];
  const flat = (xml) => xml.replace(/\s+/g, '');
  const there = widgets.every(({ provider }) => text.includes(`android:name="${provider}"`));
  if (there && (widgets.length > 0 || text.includes(START)) && !flat(text).includes(flat(receivers(config)))) {
    missing.push(finding('the widgets in the manifest as config.json has them'));
  }
  for (const { provider, info } of widgets) {
    const name = provider.split('.').pop();
    if (!text.includes(`android:name="${provider}"`)) missing.push(finding(`the receiver ${provider} in the manifest`));
    if (
      !walk(join(main, 'java')).some(
        (file) =>
          file
            .split('/')
            .pop()
            .replace(/\.(java|kt)$/, '') === name,
      )
    ) {
      missing.push(
        finding(
          `the class ${provider}`,
          `Write it in android/java of the widget folder, or correct provider in config.json, and run: npx capacitor-home-widgets sync`,
        ),
      );
    }
    const found = resources.filter((file) => /^xml[^/]*\//.test(file) && file.endsWith(`/${info}.xml`));
    if (found.length === 0) {
      missing.push(
        finding(
          `res/xml/${info}.xml`,
          'Write it in android/res/xml of the widget folder, or correct info in config.json, and run: npx capacitor-home-widgets sync',
        ),
      );
    } else if (!found.some((file) => /android:preview(Layout|Image)=/.test(read(join(main, 'res', file))))) {
      missing.push(
        finding(
          `a preview: res/xml/${info}.xml has neither previewLayout nor previewImage`,
          `Add android:previewLayout="@layout/<its layout>" there and run: npx capacitor-home-widgets sync`,
        ),
      );
    }
  }
  missing.push(...lostResources(root, config));
  const settings = join(root, 'android/capacitor.settings.gradle');
  if (existsSync(settings) && !read(settings).includes('capacitor-home-widgets')) {
    missing.push(finding('the plugin in the app', 'Run: npx cap sync android'));
  }
  return missing;
}
