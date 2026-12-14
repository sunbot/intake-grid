import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

// Exercise the actual react-native-svg dependency chain. css-select 5 normally uses
// css-what 6, so check the parser override against the selector forms used in SVG.
test('SVG styles still match child, class, attribute and pseudo selectors with the patched parser', () => {
  const fromSvg = createRequire(import.meta.resolve('react-native-svg'));
  const select = fromSvg('css-select').default;
  const group = { type: 'tag', name: 'g', attribs: {}, children: [] };
  const path = { type: 'tag', name: 'path', attribs: { class: 'line', fill: 'red' }, parent: group, children: [] };
  const hidden = { ...path, attribs: { ...path.attribs, class: 'line hidden' } };
  group.children.push(path, hidden);
  const matches = select('g > path.line[fill="red"]:not(.hidden)', [group]);
  assert.equal(matches.length, 1);
  assert.equal(matches[0], path);
});
