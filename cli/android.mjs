import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Problem, mirror, read, walk, write } from './files.mjs';

const START = '<!-- capacitor-home-widgets: start -->';
const END = '<!-- capacitor-home-widgets: end -->';

const paths = (root) => ({
  app: join(root, 'android/app'),
  main: join(root, 'android/app/src/main'),
  manifest: join(root, 'android/app/src/main/AndroidManifest.xml'),
});

const receiver = ({ provider, info, label }) => `        <receiver
            android:name="${provider}"
            android:exported="false"${label ? `\n            android:label="${label}"` : ''}>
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

export function syncAndroid(root, config) {
  const { app, main, manifest } = paths(root);
  if (!existsSync(manifest)) return null;
  const widgets = config.android.widgets ?? [];
  const source = join(config.folder, 'android');

  const files = {};
  for (const folder of ['java', 'res']) {
    for (const name of walk(join(source, folder))) {
      files[`${folder}/${name}`] = { file: join(source, folder, name) };
    }
  }
  for (const name of config.shared) files[`res/drawable-nodpi/${name}`] = { file: join(config.folder, 'shared', name) };
  mirror(main, files, join(app, '.home-widgets-files.json'));

  const text = read(manifest);
  const block = `${START}\n${widgets.map(receiver).join('')}        ${END}`;
  const at = text.indexOf(START);
  if (at >= 0) {
    write(manifest, text.slice(0, at) + block + text.slice(text.indexOf(END) + END.length));
  } else {
    const end = text.lastIndexOf('</application>');
    if (end < 0) throw new Problem(`${manifest} has no <application> to add the widgets to`);
    const line = text.lastIndexOf('\n', end) + 1;
    write(manifest, `${text.slice(0, line)}        ${block}\n${text.slice(line)}`);
  }
  return widgets.length;
}

export function checkAndroid(root, config) {
  const { main, manifest } = paths(root);
  if (!existsSync(manifest)) return null;
  const missing = [];
  const text = read(manifest);
  const resources = walk(join(main, 'res'));
  for (const { provider, info } of config.android.widgets ?? []) {
    const name = provider.split('.').pop();
    if (!text.includes(`android:name="${provider}"`)) missing.push(`the receiver ${provider} in the manifest`);
    if (
      !walk(join(main, 'java')).some(
        (file) =>
          file
            .split('/')
            .pop()
            .replace(/\.(java|kt)$/, '') === name,
      )
    ) {
      missing.push(`the class ${provider}`);
    }
    const found = resources.filter((file) => /^xml[^/]*\//.test(file) && file.endsWith(`/${info}.xml`));
    if (found.length === 0) missing.push(`res/xml/${info}.xml`);
    else if (!found.some((file) => /android:preview(Layout|Image)=/.test(read(join(main, 'res', file))))) {
      missing.push(`a preview: res/xml/${info}.xml has neither previewLayout nor previewImage`);
    }
  }
  const settings = join(root, 'android/capacitor.settings.gradle');
  if (existsSync(settings) && !read(settings).includes('capacitor-home-widgets')) {
    missing.push('the plugin in the app: run npx cap sync android');
  }
  return missing;
}
