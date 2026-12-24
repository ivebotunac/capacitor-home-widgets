const TEXTS_AND_COMMENTS = /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|\/\/.*|\/\*[\s\S]*?\*\//g;

/** Takes out the #Preview macros: a widget that stands only there is not in the app. */
function withoutPreviews(swift) {
  const at = swift.indexOf('#Preview');
  if (at < 0) return swift;
  let depth = 0;
  let end = at;
  for (; end < swift.length; end++) {
    if ('({'.includes(swift[end])) depth++;
    if (')}'.includes(swift[end]) && --depth === 0 && !/^\s*\{/.test(swift.slice(end + 1))) break;
  }
  return swift.slice(0, at) + withoutPreviews(swift.slice(end + 1));
}

/** The widgets no other code names, so that no WidgetBundle can hold them. */
export function unbundled(sources) {
  const swift = withoutPreviews(
    sources.map((text) => text.replace(TEXTS_AND_COMMENTS, (found) => (found[0] === '"' ? '""' : ' '))).join('\n'),
  );
  return [...swift.matchAll(/\bstruct\s+(\w+)\s*(?:<[^{]*?>)?\s*:([^{]*)\{/g)]
    .filter(([, , kinds]) => kinds.split(/,|\bwhere\b/).some((kind) => /^\s*(SwiftUI\.)?Widget\s*$/.test(kind)))
    .filter(({ index }) => !/@main\b[^{};]*$/.test(swift.slice(0, index)))
    .map(([, name]) => name)
    .filter(
      (name) =>
        !new RegExp(`(?<!\\b(struct|extension)\\s+)\\b${name}\\b(?!\\s*\\.\\s*(?!init\\b|self\\b))`).test(swift),
    );
}
