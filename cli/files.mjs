import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

export class Problem extends Error {}

/** What doctor names: what is missing, and what to do about it. */
export const finding = (missing, fix = 'Run: npx capacitor-home-widgets sync') => ({ missing, fix });

export const read = (file) => readFileSync(file, 'utf8');

/** Writes only when the content differs, so a second run touches nothing. */
export function write(file, content) {
  const next = Buffer.from(content);
  if (existsSync(file) && readFileSync(file).equals(next)) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, next);
  return true;
}

/** Every file under a folder, as paths from it; a folder named by `whole` counts as one file. */
export function walk(root, whole = () => false, folder = root) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name !== '.DS_Store')
    .sort()
    .flatMap((name) => {
      const file = join(folder, name);
      if (statSync(file).isDirectory() && !whole(name)) return walk(root, whole, file);
      return [relative(root, file).split(sep).join('/')];
    });
}

/**
 * Puts the given files under `root` and takes away the ones an earlier run put there and this one does
 * not. The list of them lives in `record`. A file of someone else's is never written over.
 */
export function mirror(root, files, record) {
  const before = recorded(record);
  let changed = 0;
  for (const [path, from] of Object.entries(files)) {
    const to = join(root, path);
    const content = from.content ?? (statSync(from.file).isDirectory() ? null : readFileSync(from.file));
    if (existsSync(to) && !before.includes(path) && !same(to, content)) {
      throw new Problem(`${to} exists and was not written by this command. Rename yours in the widget folder.`);
    }
    if (content === null) {
      rmSync(to, { recursive: true, force: true });
      cpSync(from.file, to, { recursive: true });
    } else if (write(to, content)) {
      changed++;
    }
  }
  for (const path of before) {
    if (!(path in files)) {
      rmSync(join(root, path), { recursive: true, force: true });
      removeEmptyFolders(root, dirname(path));
      changed++;
    }
  }
  write(record, JSON.stringify(Object.keys(files).sort(), null, 2) + '\n');
  return changed;
}

const recorded = (record) => (existsSync(record) ? JSON.parse(read(record)) : []);

/** What `mirror` would change, for doctor. */
export function unsynced(root, files, record) {
  const differs = ([path, from]) => {
    const to = join(root, path);
    if (!existsSync(to)) return true;
    if (from.content !== undefined || !statSync(from.file).isDirectory())
      return !same(to, from.content ?? readFileSync(from.file));
    const inside = walk(from.file);
    return (
      walk(to).join() !== inside.join() ||
      inside.some((name) => !same(join(to, name), readFileSync(join(from.file, name))))
    );
  };
  const old = Object.entries(files)
    .filter(differs)
    .map(([path]) => path);
  const gone = recorded(record).filter((path) => !(path in files));
  return [
    ...(old.length > 0 ? [finding(`the latest copy of ${old.join(', ')}`)] : []),
    ...(gone.length > 0 ? [finding(`the removal of ${gone.join(', ')}, no longer in the widget folder`)] : []),
  ];
}

function removeEmptyFolders(root, folder) {
  for (let at = folder; at !== '.'; at = dirname(at)) {
    const full = join(root, at);
    if (!existsSync(full) || readdirSync(full).some((name) => name !== '.DS_Store')) return;
    rmSync(full, { recursive: true });
  }
}

/** Takes away what `mirror` put there, and its list. */
export function unmirror(root, record) {
  if (!existsSync(record)) return;
  mirror(root, {}, record);
  rmSync(record);
}

const same = (file, content) => content !== null && readFileSync(file).equals(Buffer.from(content));
