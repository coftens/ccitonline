import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cssUrls, replaceCssUrls, stripWoffFallbacks } from '../../apps/client/src/net/cssUrls';

const doubleSvg = `url("data:image/svg+xml,%3csvg filter='url(%23n)' fill='url(%23b)'/%3e")`;
const singleSvg = `url('data:image/svg+xml,%3csvg filter="url(%23l)"/%3e')`;
const css = `.a{background:${doubleSvg}}.b{background:${singleSvg}}@font-face{src:url(./font.woff2)}.c{filter:url(#local)}`;
assert.deepEqual(cssUrls(css), [
  "data:image/svg+xml,%3csvg filter='url(%23n)' fill='url(%23b)'/%3e",
  'data:image/svg+xml,%3csvg filter="url(%23l)"/%3e', './font.woff2', '#local',
]);
assert.equal(replaceCssUrls(css, new Map([['./font.woff2', 'blob:font']])),
  css.replace('url(./font.woff2)', 'url("blob:font")'));
assert.deepEqual(cssUrls(`.x{background:url("blob:keep"),url('image.png'),url(image.png)}`), ['blob:keep', 'image.png']);
const inlineFont = 'url(data:font/woff2;base64,QUJD) format("woff2")';
assert.equal(stripWoffFallbacks(`src:${inlineFont},url(font.woff) format("woff");`), `src:${inlineFont};`);
assert.equal(stripWoffFallbacks('src:url("font.woff2") format("woff2"),url("font.woff") format("woff");'),
  'src:url("font.woff2") format("woff2");');
if (process.argv[2]) {
  const releaseCss = readFileSync(process.argv[2], 'utf8'), urls = cssUrls(releaseCss);
  assert(urls.some(url => url.startsWith('data:image/svg+xml,') && url.includes('url(%23')));
  assert(!urls.some(url => /^%23[bnl]$/.test(url)), 'SVG filter fragments must never become downloads');
  assert.equal(replaceCssUrls(releaseCss, new Map()), releaseCss);
  assert(!cssUrls(stripWoffFallbacks(releaseCss)).some(url => url.endsWith('.woff')));
}
console.log('PASS quoted SVG data URLs stay intact; only complete external URLs are rewritten');
