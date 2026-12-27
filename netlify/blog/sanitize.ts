/**
 * Cleans the article HTML HeyCatch sends before it goes into a page. It is someone else's HTML, so only a short list of
 * tags and attributes comes out the other side: headings, paragraphs, lists, tables, links, blockquotes and the usual
 * inline marks, with the `id` on an h2 (the table of contents links to it). Scripts, styles, frames, forms, images,
 * event attributes and javascript: links are dropped.
 *
 * This is written on htmlparser2 directly instead of the sanitize-html package on purpose: that package is CommonJS and
 * `require`s htmlparser2, which is ES-module-only from version 12, and Netlify ships this function's node_modules as
 * they are (the project is "type": "module"), so on a Node that can't `require()` an ES module the whole function
 * answered 502. htmlparser2 imported from our own ES module works on every Node Netlify runs.
 */
import { Parser } from "htmlparser2";

const TAGS = new Set(["h2", "h3", "h4", "p", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "a", "strong", "em", "b", "i", "code", "pre", "br", "hr", "sup", "sub"]);
const VOID = new Set(["br", "hr"]);
/** Tags whose insides are thrown away with them; any other tag that isn't listed above loses only its own markup. */
const DROP_WITH_CONTENT = new Set(["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed", "template", "svg", "math", "head", "title", "select", "button"]);
const HEADING_ID = /^[A-Za-z][A-Za-z0-9_:.-]{0,100}$/;
const SCHEMES = new Set(["http", "https", "mailto"]);
const SCOPES = new Set(["col", "row", "colgroup", "rowgroup"]);

const escapeText = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const escapeAttr = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A link a reader may follow: http, https, mailto, or an address on this site (not protocol-relative). Else null. */
function safeHref(value: string): string | null {
  // A browser ignores control characters and tabs and newlines anywhere in an address, so they go before it is judged.
  const href = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  if (!href || /^[/\\]{2}/.test(href) || /^\/\\/.test(href)) return null;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href);
  if (scheme) return SCHEMES.has(scheme[1].toLowerCase()) ? href : null;
  return href;
}

function attributesOf(tag: string, attribs: Record<string, string>): string {
  const out: [string, string][] = [];
  const has = (k: string) => Object.prototype.hasOwnProperty.call(attribs, k);
  if (tag === "a") {
    const href = has("href") ? safeHref(attribs.href) : null;
    if (href) out.push(["href", href]);
    if (has("title") && attribs.title.trim()) out.push(["title", attribs.title]);
  } else if (tag === "h2") {
    // An id that couldn't be a heading's anchor is dropped; a good one is kept exactly as written.
    if (has("id") && HEADING_ID.test(attribs.id)) out.push(["id", attribs.id]);
  } else if (tag === "th" || tag === "td") {
    for (const k of ["colspan", "rowspan"]) if (has(k) && /^\d{1,3}$/.test(attribs[k])) out.push([k, attribs[k]]);
    if (tag === "th" && has("scope") && SCOPES.has(attribs.scope.toLowerCase())) out.push(["scope", attribs.scope.toLowerCase()]);
  }
  return out.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
}

export function sanitizeArticle(html: string): string {
  let out = "";
  /** One entry per element the parser has open: the tag we wrote for it (null when its markup is dropped), and whether it is thrown away with its insides. */
  const open: { tag: string | null; dropped: boolean }[] = [];
  let dropping = 0;
  const parser = new Parser({
    onopentag(name, attribs) {
      // Everything inside a dropped element goes with it. The parser closes every element it opens, so the count balances.
      const dropped = dropping > 0 || DROP_WITH_CONTENT.has(name);
      if (dropped) dropping++;
      const tag = !dropped && TAGS.has(name) ? name : null;
      open.push({ tag, dropped });
      if (tag) out += `<${tag}${attributesOf(tag, attribs)}${VOID.has(tag) ? " /" : ""}>`;
    },
    onclosetag() {
      const el = open.pop();
      if (!el) return;
      if (el.dropped) dropping--;
      else if (el.tag && !VOID.has(el.tag)) out += `</${el.tag}>`;
    },
    ontext(data) {
      if (dropping === 0) out += escapeText(data);
    },
  });
  parser.write(html);
  parser.end();
  return out;
}
