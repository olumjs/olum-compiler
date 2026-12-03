const acorn = require("acorn");
const parse5 = require("parse5");

const newlines = (str) => str.replace(/[^\n]/g, "");

function stripJs(code) {
  if (!code || !/\/[/*]/.test(code)) return code;
  const comments = [];
  try {
    acorn.parse(code, {
      ecmaVersion: "latest",
      sourceType: "module",
      onComment: comments,
    });
  } catch (e) {
    return code;
  }
  let out = "";
  let cursor = 0;
  comments.forEach((c) => {
    const text = code.slice(c.start, c.end);
    out +=
      code.slice(cursor, c.start) +
      (c.type === "Block" ? newlines(text) || " " : "");
    cursor = c.end;
  });
  return out + code.slice(cursor);
}

function stripCss(css) {
  if (!css || css.indexOf("/*") === -1) return css;
  let out = "";
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch && css[j] !== "\n")
        j += css[j] === "\\" ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j + 1;
    } else if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end === -1 ? css.length : end + 2;
      out += newlines(css.slice(i, stop));
      i = stop;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function stripHtml(html) {
  if (!html || html.indexOf("<!--") === -1) return html;
  const ranges = [];
  (function walk(node) {
    for (const child of node.childNodes || []) {
      if (child.nodeName === "#comment") {
        if (child.sourceCodeLocation)
          ranges.push([
            child.sourceCodeLocation.startOffset,
            child.sourceCodeLocation.endOffset,
          ]);
        continue;
      }
      walk(child);
      if (child.content) walk(child.content);
    }
  })(
    parse5.parseFragment(html, {
      sourceCodeLocationInfo: true,
      scriptingEnabled: false,
    }),
  );
  let out = "";
  let cursor = 0;
  ranges
    .sort((a, b) => a[0] - b[0])
    .forEach(([start, end]) => {
      if (start < cursor) return;
      out += html.slice(cursor, start) + newlines(html.slice(start, end));
      cursor = end;
    });
  return out + html.slice(cursor);
}

module.exports = { stripJs, stripCss, stripHtml };
