// Consume a quoted URL as one token, including SVG url(#filter) expressions inside data URIs.
const URL_TOKEN = /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|((?:\\.|[^'"()\\\s])+))\s*\)/gi;

export function cssUrls(css: string): string[] {
  return [...new Set(Array.from(css.matchAll(URL_TOKEN), match => match[1] ?? match[2] ?? match[3]))];
}

export function replaceCssUrls(css: string, replacements: ReadonlyMap<string, string>): string {
  return css.replace(URL_TOKEN, (token, double: string | undefined, single: string | undefined,
    bare: string | undefined) => {
    const url = double ?? single ?? bare ?? '', replacement = replacements.get(url);
    return replacement === undefined || replacement === url ? token : `url("${replacement}")`;
  });
}

export function stripWoffFallbacks(css: string): string {
  const pair = new RegExp(`(${URL_TOKEN.source}\\s*format\\(["']woff2["']\\))\\s*,\\s*${URL_TOKEN.source}\\s*format\\(["']woff["']\\)`, 'gi');
  return css.replace(pair, '$1');
}
