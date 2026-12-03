const parser = require("../lib/parser");

let passed = 0;
let failed = 0;

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = (s) => paint("32", s);
const red = (s) => paint("31", s);
const dim = (s) => paint("2", s);
const bold = (s) => paint("1", s);
const yellow = (s) => paint("33", s);
const cyan = (s) => paint("36", s);
const PASS_ICON = green("✔");
const FAIL_ICON = red("✖");

let _idSeq = 1000;
function compile(template) {
  return parser(template, _idSeq++, "App.html");
}

function parses(out) {
  const body = out
    .replace(/^\s*import .*$/gm, "")
    .replace(
      /import __olumPkg from "olum";const olum=__olumPkg\.__olum\|\|window\.olum;/g,
      "",
    )
    .replace(/^\s*export\s+default\s+/m, "const __x=");
  new Function(body);
  return true;
}

function tmpl(out) {
  const m = out.match(/innerHTML = `([\s\S]*?)`;\s*olum\.injectStyle/);
  return m ? m[1] : "";
}

let currentSection = "(no section)";
const failedSections = [];

function recordFail(name) {
  failed++;
  failedSections.push({ section: currentSection, name });
}

function check(name, template, assertion) {
  let out;
  try {
    out = compile(template);
  } catch (e) {
    recordFail(name);
    console.log(
      "  " + FAIL_ICON + " " + name + dim("  (threw: " + e.message + ")"),
    );
    console.log("      " + dim("↳ in " + currentSection));
    return;
  }
  let ok = false;
  let detail = "";
  try {
    ok = assertion(out);
  } catch (e) {
    detail = " (" + e.message + ")";
  }
  if (ok) {
    passed++;
    console.log("  " + PASS_ICON + " " + name);
  } else {
    recordFail(name);

    if (!detail) {
      try {
        const snippet = tmpl(out).trim().replace(/\s+/g, " ").slice(0, 140);
        if (snippet) detail = "\n      " + dim("template: " + snippet);
      } catch (_) {}
    } else {
      detail = dim(detail);
    }
    console.log("  " + FAIL_ICON + " " + red(name) + detail);
    console.log("      " + dim("↳ in " + currentSection));
  }
}

function section(title) {
  currentSection = title;
  console.log("\n" + bold(cyan(title)));
}

const STATE = `const state = { count: 0, name: "Ann", cls: "on", items: [{ id: 1, name: "a" }], settings: { a: 1 }, html: "<b>x</b>", color: "#fff" };`;
function comp(template, extraScript) {
  return `<script>\n${STATE}\n${extraScript || ""}\n</script>\n${template}`;
}

console.log(
  "\n" + bold("🧪 OlumJS compiler fixtures") + "\n========================",
);

section("§1 Component file structure");

check(
  "compiles to a parseable JS module",
  comp(`<div class="box">{state.count}</div>`),
  (out) => parses(out),
);

check("exports a default factory", comp(`<div></div>`), (out) =>
  /export default \(_instanceKey\) =>/.test(out),
);

section("§3 State & reactivity");

check(
  "state is wrapped in olum.proxyHandler (reactive)",
  comp(`<div></div>`),
  (out) => /state = olum\.proxyHandler\(state,/.test(out) && parses(out),
);

section("§4 Text interpolation");

check(
  "{expr} in text is wrapped in olum.esc",
  comp(`<p>{state.name}</p>`),
  (out) => /\$\{olum\.esc\(state\.name\)\}/.test(tmpl(out)),
);

check(
  "expression with operators interpolates as-is (escaped)",
  comp(`<p>{state.count + 1}</p>`),
  (out) =>
    /\$\{olum\.esc\(state\.count \+ 1\)\}/.test(tmpl(out)) && parses(out),
);

check(
  "comparison operators in a text {expr} survive the parse5 round-trip",
  comp(`<p>{state.width > 380 && state.width < 800 ? 'mid' : 'other'}</p>`),
  (out) =>
    /olum\.esc\(state\.width > 380 && state\.width < 800 \? 'mid' : 'other'\)/.test(
      tmpl(out),
    ) && parses(out),
);

section("§5 String attributes");

check(
  "static attribute stays a literal string (no esc)",
  comp(`<img alt="avatar" src="/logo.png" />`),
  (out) =>
    /alt="avatar"/.test(tmpl(out)) && !/olum\.esc\('avatar'\)/.test(tmpl(out)),
);

check(
  "{expr} inside a string attribute interpolates",
  comp(`<div class="card {state.cls}"></div>`),
  (out) =>
    /class="card \$\{olum\.esc\(state\.cls\)\}"/.test(tmpl(out)) && parses(out),
);

check(
  "dynamic string style interpolates",
  comp(`<div style="color:{state.color}; padding:8px;"></div>`),
  (out) =>
    /style="color:\$\{olum\.esc\(state\.color\)\}; padding:8px;"/.test(
      tmpl(out),
    ) && parses(out),
);

check(
  "textarea value attribute becomes text content",
  comp(`<textarea value="{state.cls}"></textarea>`),
  (out) =>
    /<textarea[^>]*>\$\{olum\.esc\(state\.cls\)\}<\/textarea>/.test(
      tmpl(out),
    ) &&
    !/value=/.test(tmpl(out)) &&
    parses(out),
);

check(
  "textarea value attribute wins over authored content",
  comp(`<textarea value="{state.cls}">stale</textarea>`),
  (out) =>
    /<textarea[^>]*>\$\{olum\.esc\(state\.cls\)\}<\/textarea>/.test(
      tmpl(out),
    ) &&
    !/stale/.test(tmpl(out)) &&
    parses(out),
);

check(
  "boolean attribute compiles to a presence toggle (checked)",
  comp(`<input type="checkbox" checked="{state.count}" />`),
  (out) =>
    /\$\{\(state\.count\) \? "checked" : ""\}/.test(tmpl(out)) &&
    !/checked="\$\{olum\.esc/.test(tmpl(out)) &&
    parses(out),
);

check(
  "boolean attribute with an expression (disabled)",
  comp(`<button disabled="{!state.count}">Go</button>`),
  (out) =>
    /\$\{\(!state\.count\) \? "disabled" : ""\}/.test(tmpl(out)) && parses(out),
);

check(
  "static boolean attribute is left alone",
  comp(`<input type="text" disabled />`),
  (out) =>
    /disabled/.test(tmpl(out)) &&
    !/\? "disabled"/.test(tmpl(out)) &&
    parses(out),
);

check(
  "boolean attribute inside <for> stays a presence toggle",
  comp(
    `<for each="x of state.items"><option selected="{x.id === state.count}">{x.name}</option></for>`,
  ),
  (out) =>
    /\$\{\(x\.id === state\.count\) \? "selected" : ""\}/.test(tmpl(out)) &&
    parses(out),
);

section("§6 Events");

check(
  "method-call handler compiles to data-o-event",
  comp(
    `<button onclick="inc()">+</button>`,
    `const inc = () => state.count++;`,
  ),
  (out) => /data-o-event=[^>]*onclick\|inc/.test(tmpl(out)) && parses(out),
);

check(
  "multiple handlers in one attribute",
  comp(
    `<button onclick="a(), b()">x</button>`,
    `const a = () => 0; const b = () => 0;`,
  ),
  (out) => /onclick\|a=[^&]*&b=/.test(tmpl(out)) && parses(out),
);

check(
  "several on* attributes on ONE element all survive, joined by OLUM_EVT_SEP",
  comp(
    `<input oninput="draft($event)" onblur="save()" />`,
    `const draft = (e) => 0; const save = () => 0;`,
  ),
  (out) => {
    const t = tmpl(out);
    return (
      /oninput\|draft=/.test(t) &&
      /onblur\|save=/.test(t) &&
      t.split("OLUM_EVT_SEP").length === 2 &&
      parses(out)
    );
  },
);

check(
  "a third event on the same element is appended too (2 separators)",
  comp(
    `<div onmousedown="down()" onmousemove="move()" onmouseup="up()"></div>`,
    `const down = () => 0; const move = () => 0; const up = () => 0;`,
  ),
  (out) => {
    const t = tmpl(out);
    return (
      /onmousedown\|down=/.test(t) &&
      /onmousemove\|move=/.test(t) &&
      /onmouseup\|up=/.test(t) &&
      t.split("OLUM_EVT_SEP").length === 3 &&
      parses(out)
    );
  },
);

check(
  "$event is forwarded to the handler",
  comp(`<input oninput="setVal($event)" />`, `const setVal = (e) => 0;`),
  (out) =>
    /oninput\|setVal=\$\{encodeURIComponent\(JSON\.stringify\(\['\$event'\]\)\)/.test(
      tmpl(out),
    ) && parses(out),
);
check(
  "inline arrow handler becomes a named __olumAnon_ method",
  comp(`<input oninput="(e) => state.name = e.target.value" />`),
  (out) =>
    /__olumAnon_\w+/.test(out) && /data-o-event/.test(tmpl(out)) && parses(out),
);

check(
  "anon handler inside <for> receives the loop variable as an argument",
  comp(
    `<for each="flavour of state.items"><input type="checkbox" onchange="toggle(flavour)($event)" /></for>`,
    `const toggle = (f) => (e) => 0;`,
  ),
  (out) =>
    /const __olumAnon_\w+ = \(\$event, flavour\) => \{ toggle\(flavour\)\(\$event\) \}/.test(
      out,
    ) &&
    /JSON\.stringify\(\['\$event', flavour\]\)/.test(tmpl(out)) &&
    parses(out),
);

check(
  "inline arrow handler inside <for> receives the loop variable as an argument",
  comp(
    `<for each="(x, i) of state.items"><button onclick="(e) => state.count = i">x</button></for>`,
  ),
  (out) =>
    /const __olumAnon_\w+ = \(\$event, i\) =>/.test(out) &&
    /JSON\.stringify\(\['\$event', i\]\)/.test(tmpl(out)) &&
    parses(out),
);

section("§7 Conditionals");

check(
  "if/else-if/else compiles to a raw (un-escaped) ternary",
  comp(
    `<if when="state.count === 1"><p>a</p></if><else-if when="state.count === 2"><p>b</p></else-if><else><p>c</p></else>`,
  ),
  (out) =>
    /\$\{state\.count === 1\?/.test(tmpl(out)) &&
    out.indexOf("olum.esc(state.count === 1)") === -1 &&
    parses(out),
);

check(
  "comparison operators survive in a condition (no &gt;)",
  comp(`<if when="state.count > 0"><p>x</p></if>`),
  (out) =>
    /\$\{state\.count > 0\?/.test(tmpl(out)) &&
    !/state\.count &gt; 0/.test(tmpl(out)) &&
    parses(out),
);

section("§8 Show");

check(
  "<show> emits ONE stable wrapper whose display toggles (contents/none)",
  comp(`<show when="state.count"><span>v</span></show>`),
  (out) =>
    /data-o-show/.test(tmpl(out)) &&
    /display:\$\{\(state\.count\)\?'contents':'none'\}/.test(tmpl(out)) &&
    (tmpl(out).match(/<span>v<\/span>/g) || []).length === 1 &&
    parses(out),
);

check(
  "a double-quoted string inside the <show> condition survives the attribute context",
  comp(`<show when='state.tab === "a"'><span>v</span></show>`),

  (out) =>
    /display:\$\{\(state\.tab === "a"\)\?'contents':'none'\}/.test(tmpl(out)) &&
    parses(out),
);

section("§9 Loops");

check(
  'array loop "x of arr" compiles to .map()',
  comp(`<for each="item of state.items"><li>{item.name}</li></for>`),
  (out) => /state\.items\.map\(function\(item\)/.test(tmpl(out)) && parses(out),
);

check(
  'numeric loop "i of N" is 1-based new Array(N)',
  comp(`<for each="i of 6"><span>{i}</span></for>`),
  (out) => /new Array\(6\)\.fill\(\)\.map/.test(tmpl(out)) && parses(out),
);

check(
  'object loop "key in obj" compiles to Object.keys().map',
  comp(`<for each="key in state.settings"><i>{key}</i></for>`),
  (out) =>
    /Object\.keys\(state\.settings\)\.map/.test(tmpl(out)) && parses(out),
);

check(
  "keyed loop stamps data-o-key on a component placeholder",
  comp(
    `<for each="item of state.items" key="item.id"><Row item="{item}" /></for>`,
    `import Row from "./Row";`,
  ),
  (out) => /data-o-key/.test(tmpl(out)) && parses(out),
);

check(
  "<for> inside <select> survives the parse and scopes the loop variable",
  comp(
    `<select><for each="q of state.questions"><option value="{q.id}">{q.text}</option></for></select>`,
  ),
  (out) =>
    /<select>\$\{state\.questions\.map\(function\(q\)/.test(tmpl(out)) &&
    !/<olum-select/.test(tmpl(out)) &&
    parses(out),
);

check(
  "<for> inside <table>/<tbody> is not foster-parented out",
  comp(
    `<table><tbody><for each="row of state.rows"><tr><td>{row.a}</td></tr></for></tbody></table>`,
  ),
  (out) =>
    /<tbody>\$\{state\.rows\.map\(function\(row\)/.test(tmpl(out)) &&
    /<tr><td>/.test(tmpl(out)) &&
    parses(out),
);

section("§10 Raw HTML");

check(
  'html="expr" sets unescaped ${expr} content, other attrs kept',
  comp(`<div class="rich" html="state.html">fallback</div>`),
  (out) =>
    /<div class="rich">\$\{state\.html\}<\/div>/.test(tmpl(out)) &&
    !/olum\.esc\(state\.html\)/.test(tmpl(out)) &&
    parses(out),
);

check(
  "olum.html(...) inline opt-out is preserved (esc detects it at runtime)",
  comp(`<p>{olum.html(state.html)}</p>`),
  (out) =>
    /olum\.esc\(olum\.html\(state\.html\)\)/.test(tmpl(out)) && parses(out),
);

section("§11 Components & props");

check(
  "PascalCase component compiles to an <olum> placeholder",
  comp(`<Badge />`, `import Badge from "./Badge";`),
  (out) => /<olum name="Badge"/.test(tmpl(out)) && parses(out),
);

check(
  "literal prop is a string",
  comp(`<C title="Hello" />`, `import C from "./C";`),
  (out) => /title: 'Hello'/.test(out) && parses(out),
);

check(
  'whole-value prop "{expr}" keeps the expression type',
  comp(
    `<C count="{state.count + 1}" data="{state.settings}" />`,
    `import C from "./C";`,
  ),
  (out) =>
    /count: state\.count \+ 1/.test(out) &&
    /data: state\.settings/.test(out) &&
    parses(out),
);

check(
  "mixed-text prop becomes a template literal (string)",
  comp(`<C greet="Hi {state.name}" />`, `import C from "./C";`),
  (out) => /greet: `Hi \$\{state\.name\}`/.test(out) && parses(out),
);

check(
  "passing state.X records a write-back source",
  comp(`<C v="{state.count}" />`, `import C from "./C";`),
  (out) => /data-o-props-src="v:state:count"/.test(out) && parses(out),
);

check(
  "a slash in an attribute value still yields an <olum> placeholder",
  comp(`<Item returnTo="#/top/1" />`, `import Item from "./Item";`),
  (out) =>
    /<olum name="Item"/.test(out) && !/<item\b/.test(tmpl(out)) && parses(out),
);

check(
  "an interpolated URL attribute compiles to a template literal prop",
  comp(`<Item returnTo="#/top/{state.page}" />`, `import Item from "./Item";`),
  (out) =>
    /returnTo: `#\/top\/\$\{state\.page\}`/.test(out) &&
    /<olum name="Item"/.test(out) &&
    parses(out),
);

check(
  "object prop encoding escapes single quotes to survive the single-quoted attribute",
  comp(`<C data="{state.settings}" />`, `import C from "./C";`),
  (out) =>
    /encodeURIComponent\(JSON\.stringify\([\s\S]*\)\)\.replace\(\/'\/g,'%27'\)/.test(
      out,
    ) && parses(out),
);

section("§11a Nested components");

check(
  "a component nested directly inside another of the same name (both normal pairs)",
  comp(
    `<Spinner><Spinner></Spinner></Spinner>`,
    `import Spinner from "./Spinner";`,
  ),
  (out) =>
    /<olum name="Spinner"><olum name="Spinner"><\/olum><\/olum>/.test(
      tmpl(out),
    ) && parses(out),
);

check(
  "a component wrapping multiple same-named children pairs with its OWN close tag",
  comp(
    `<KbdGroup><Kbd>Ctrl</Kbd><Kbd>Alt</Kbd><Kbd>Del</Kbd></KbdGroup>`,
    `import KbdGroup from "./KbdGroup";\nimport Kbd from "./Kbd";`,
  ),
  (out) =>
    /<olum name="KbdGroup">\s*<olum name="Kbd">Ctrl<\/olum>\s*<olum name="Kbd">Alt<\/olum>\s*<olum name="Kbd">Del<\/olum>\s*<\/olum>/.test(
      tmpl(out),
    ) && parses(out),
);

check(
  "a component wrapping differently-named children (each with its own props) nests correctly",
  comp(
    `<Card variant="outline"><CardHeader>Title</CardHeader><CardContent>Body</CardContent></Card>`,
    `import Card from "./Card";\nimport CardHeader from "./CardHeader";\nimport CardContent from "./CardContent";`,
  ),
  (out) =>
    /<olum name="Card" data-o-props/.test(tmpl(out)) &&
    /<olum name="CardHeader">Title<\/olum>/.test(tmpl(out)) &&
    /<olum name="CardContent">Body<\/olum>/.test(tmpl(out)) &&
    parses(out),
);

check(
  "a child component name that is a PREFIX of the parent's name doesn't confuse pairing (Card / CardHeader)",
  comp(
    `<Card><CardHeader>Hi</CardHeader></Card>`,
    `import Card from "./Card";\nimport CardHeader from "./CardHeader";`,
  ),
  (out) =>
    /<olum name="Card">\s*<olum name="CardHeader">Hi<\/olum>\s*<\/olum>/.test(
      tmpl(out),
    ) && parses(out),
);

check(
  "same-name recursive nesting depth-tracks correctly (Tree > Tree > Tree)",
  comp(
    `<Tree label="root"><Tree label="child"><Tree label="grandchild" /></Tree></Tree>`,
    `import Tree from "./Tree";`,
  ),
  (out) =>
    /<olum name="Tree"[\s\S]*<olum name="Tree"[\s\S]*<olum name="Tree"[\s\S]*<\/olum>\s*<\/olum>\s*<\/olum>/.test(
      tmpl(out),
    ) && parses(out),
);

check(
  "three levels of different-named nesting all convert (Accordion > AccordionItem > AccordionTrigger/Content)",
  comp(
    `<Accordion multiple="{true}"><AccordionItem value="a"><AccordionTrigger>Q</AccordionTrigger><AccordionContent>A</AccordionContent></AccordionItem></Accordion>`,
    `import Accordion from "./Accordion";\nimport AccordionItem from "./AccordionItem";\nimport AccordionTrigger from "./AccordionTrigger";\nimport AccordionContent from "./AccordionContent";`,
  ),
  (out) =>
    /<olum name="Accordion"/.test(tmpl(out)) &&
    /<olum name="AccordionItem"/.test(tmpl(out)) &&
    /<olum name="AccordionTrigger">Q<\/olum>/.test(tmpl(out)) &&
    /<olum name="AccordionContent">A<\/olum>/.test(tmpl(out)) &&
    parses(out),
);

check(
  "self-closing and normal component siblings mix correctly inside plain HTML",
  comp(
    `<div class="row"><Button variant="outline">Click</Button><Badge /><Button>Second</Button></div>`,
    `import Button from "./Button";\nimport Badge from "./Badge";`,
  ),
  (out) =>
    /<olum name="Button" data-o-props[\s\S]*>Click<\/olum>/.test(tmpl(out)) &&
    /<olum name="Badge"><\/olum>/.test(tmpl(out)) &&
    /<olum name="Button">Second<\/olum>/.test(tmpl(out)) &&
    parses(out),
);

check(
  "attributes split across lines and indented with tabs keep the component name intact",
  comp(
    `<div>\n\t<Foo\n\t\tbar="1"\n\t\tbaz="2">x</Foo>\n</div>`,
    `import Foo from "./Foo";`,
  ),
  (out) =>
    /<olum name="Foo" data-o-props=/.test(tmpl(out)) &&
    /bar: '1', baz: '2'/.test(tmpl(out)) &&
    parses(out),
);

check(
  "an unbalanced component tag is left alone, but the components inside it still convert",
  comp(
    `<div><Foo>a<Bar>b</Bar></div>`,
    `import Foo from "./Foo";\nimport Bar from "./Bar";`,
  ),
  (out) =>
    !/<olum name="Foo"/.test(tmpl(out)) &&
    /<olum name="Bar">b<\/olum>/.test(tmpl(out)) &&
    parses(out),
);

section("§11b Function props");

check(
  "a prop naming a top-level function is a method source, not a JSON entry",
  comp(
    `<C todo="{state.items}" toggle="{toggle}" />`,
    `import C from "./C";\nconst toggle = (id) => id;`,
  ),
  (out) =>
    /toggle:method:toggle/.test(out) &&
    /todo: state\.items/.test(out) &&
    !/toggle: toggle/.test(out) &&
    parses(out),
);

check(
  "function prop can be renamed on the child",
  comp(
    `<C onToggle="{toggle}" />`,
    `import C from "./C";\nfunction toggle(id) { return id; }`,
  ),
  (out) => /data-o-props-src="onToggle:method:toggle"/.test(out) && parses(out),
);

check(
  "function-only props emit data-o-props-src without data-o-props",
  comp(
    `<C toggle="{toggle}" remove="{remove}" />`,
    `import C from "./C";\nconst toggle = (id) => id;\nconst remove = (id) => id;`,
  ),
  (out) =>
    /data-o-props-src="toggle:method:toggle\|remove:method:remove"/.test(out) &&
    !/data-o-props=/.test(tmpl(out)) &&
    parses(out),
);

check(
  "a bare identifier NOT naming a function (e.g. loop var) stays a JSON prop",
  comp(
    `<for each="item of state.items" key="item.id"><C item="{item}" /></for>`,
    `import C from "./C";`,
  ),
  (out) => /item: item/.test(out) && !/item:method/.test(out) && parses(out),
);

check(
  "forwarding a destructured prop emits a kind-props source (function props survive nesting)",
  comp(
    `<C onMessage="{onMessage}" />`,
    `import C from "./C";\nconst { onMessage } = props();`,
  ),
  (out) =>
    /data-o-props-src="onMessage:props:onMessage"/.test(out) &&
    /onMessage: __props\.onMessage/.test(out) &&
    !/onMessage:method/.test(out) &&
    parses(out),
);

check(
  "forwarding a RENAMED destructured prop keys the source by the original prop name",
  comp(
    `<C onMessage="{om}" />`,
    `import C from "./C";\nconst { onMessage: om } = props();`,
  ),
  (out) =>
    /data-o-props-src="onMessage:props:onMessage"/.test(out) && parses(out),
);

check(
  "calling a destructured prop in an event handler wraps it in an anon method",
  comp(
    `<button onclick="onclick()">x</button>`,
    `const { onclick } = props();`,
  ),

  (out) =>
    /__olumAnon_\w+ = \(\$event\) => \{ __props\.onclick\(\) \}/.test(out) &&
    /onclick\|__olumAnon_/.test(out) &&
    parses(out),
);

check(
  "forwarding a function prop records a props source (resolved live at runtime)",
  comp(
    `<C fn="{props().onSave}" />`,
    `import C from "./C";\nimport { props } from "../core/olum.js";`,
  ),
  (out) => /fn:props:onSave/.test(out) && parses(out),
);

check(
  "calling a function prop in an event compiles to an anon handler",
  comp(
    `<button onclick="props().toggle(props().todo.id)">x</button>`,
    `import { props } from "../core/olum.js";`,
  ),
  (out) =>
    /const __olumAnon_\w+ = \(\$event\) => \{ props\(_storeKey\)\.toggle\(props\(_storeKey\)\.todo\.id\) \};/.test(
      out,
    ) && parses(out),
);

check(
  "plain method-call events still use the direct call-list path (no anon wrapper)",
  comp(
    `<button onclick="inc(), dec($event)">x</button>`,
    `const inc = () => {};\nconst dec = (e) => {};`,
  ),
  (out) =>
    !/__olumAnon_/.test(out) &&
    /onclick\|inc=/.test(out) &&
    /dec=/.test(out) &&
    parses(out),
);

section("§12 Slots");

check(
  "{children} compiles to the slot interpolation",
  comp(`<div class="slot">{children}</div>`),
  (out) =>
    /<div class="slot">\$\{children\}<\/div>/.test(tmpl(out)) && parses(out),
);

section("§14 Watchers");

check(
  "a watcher is wired into proxyHandler",
  comp(`<div></div>`, `const watcher = { count(o, n) {} };`),
  (out) => /olum\.proxyHandler\(state, ?watcher,/.test(out) && parses(out),
);

check(
  "no watcher -> proxyHandler gets null",
  comp(`<div></div>`),
  (out) => /olum\.proxyHandler\(state, ?null,/.test(out) && parses(out),
);

section("§15 Lifecycle hooks");

check(
  "mounted hook is resolved at runtime via a typeof guard",
  comp(`<div></div>`, `const mounted = () => 0; const unMounted = () => 0;`),
  (out) =>
    /mounted: ?typeof mounted !== "undefined" \? mounted : null/.test(out) &&
    parses(out),
);

check(
  "unMounted is emitted as a null placeholder (assigned at runtime)",
  comp(`<div></div>`),
  (out) => /unMounted: ?null/.test(out) && parses(out),
);

section("§16 Scoped CSS");

check(
  "styles are scoped onto the selector's last compound and injected",
  comp(`<div class="box"></div>`).replace(
    "</script>",
    "</script>\n<style>.box{color:red}\np:hover{color:blue}</style>",
  ),
  (out) =>
    /\.box\[data-o-\w+\]/.test(out) &&
    /p\[data-o-\w+\]:hover/.test(out) &&
    /olum\.injectStyle\(/.test(out) &&
    parses(out),
);

section("§17 Imports");

check(
  "component import is preserved (resolved to .js) and registered",
  comp(`<Badge />`, `import Badge from "./Badge";`),
  (out) =>
    /import Badge from "\.\/Badge\.js"/.test(out) &&
    /components:\s*\{[^}]*Badge\s*:\s*Badge/.test(out) &&
    parses(out),
);

check(
  '"import" inside strings and names is not touched',
  comp(
    `<Badge />`,
    `import Badge from "./Badge";\nimport { track } from "../utils/track";\nconst importBook = () => track("library_import");\nconst k = "import-epub-file";`,
  ),
  (out) =>
    !out.includes("olum:toBeRemoved") &&
    out.includes(`const importBook = () => track("library_import");`) &&
    out.includes(`const k = "import-epub-file";`) &&
    /import \{ track \} from "\.\.\/utils\/track\.js"/.test(out) &&
    parses(out),
);

check(
  "code after an import is kept when a block comment follows",
  comp(
    `<Badge />`,
    `import Badge from "./Badge";\nconst importBook = 1; /* note */\nconst after = 2;`,
  ),
  (out) =>
    out.includes("const importBook = 1;") &&
    !out.includes("/* note */") &&
    out.includes("const after = 2;") &&
    parses(out),
);

check(
  "import paths with regex characters are removed from the body",
  comp(
    `<Club /><Post />`,
    `import Club from "./(main)/club/page";\nimport Post from "./[slug]/page";`,
  ),
  (out) => {
    const body = out.slice(out.indexOf("export default"));
    return (
      /^import Club from "\.\/\(main\)\/club\/page\.js";$/m.test(out) &&
      /^import Post from "\.\/\[slug\]\/page\.js";$/m.test(out) &&
      !/import\s/.test(body.replace(/import __olumPkg[^;]*;/, "")) &&
      parses(out)
    );
  },
);

check(
  "a comment after an import on the same line goes with it (line numbers kept)",
  `<script>\nimport A from "./A"; // the A\nimport "./x.css"; /* styles */\nconst marker = 1;\n</script>\n<A />`,
  (out) =>
    !out.includes("// the A") &&
    !out.includes("/* styles */") &&
    out.split("\n").findIndex((l) => l.includes("const marker = 1;")) === 3 &&
    parses(out),
);

check(
  "/* olum:toBeRemoved */ comments are removed, the same text in a string is not",
  `<script>\n/* olum:toBeRemoved */\nconst s = "/* olum:toBeRemoved */";\nconst t = 1; /* olum:toBeRemoved note\n  over two lines */ const u = 2;\nconst marker = 1;\n</script>\n<div></div>`,
  (out) =>
    out.includes(`const s = "/* olum:toBeRemoved */";`) &&
    (out.match(/olum:toBeRemoved/g) || []).length === 1 &&
    /const t = 1;\s+const u = 2;/.test(out) &&
    out.split("\n").findIndex((l) => l.includes("const marker = 1;")) === 5 &&
    parses(out),
);

check(
  "code on the same line after an import is kept",
  comp(`<Badge />`, `import Badge from "./Badge"; const sameLine = 1;`),
  (out) => out.includes("const sameLine = 1;") && parses(out),
);

check(
  "multi-line and side-effect imports are removed and keep line numbers",
  `<script>\nimport {\n  a,\n  b\n} from "./ab";\nimport "./side.css";\nconst marker = 1;\n</script>\n<div></div>`,
  (out) =>
    /^import \{ a, b \} from "\.\/ab\.js";$/m.test(out) &&
    /^import "\.\/side\.css";?$/m.test(out) &&
    out.split("\n").findIndex((l) => l.includes("const marker = 1;")) === 6 &&
    parses(out),
);

{
  const name =
    "a syntax error in <script> names the file, the real line and a code frame";
  let message = "";
  try {
    compile(`<script>\nconst = 1;\n</script>\n<div></div>`);
  } catch (e) {
    message = e.message;
  }

  if (
    /at .*App\.html:2:7\n/.test(message) &&
    message.includes("> 2 | const = 1;") &&
    message.includes("^")
  ) {
    passed++;
    console.log("  " + PASS_ICON + " " + name);
  } else {
    recordFail(name);
    console.log(
      "  " +
        FAIL_ICON +
        " " +
        red(name) +
        dim("  (message: " + (message || "did not throw") + ")"),
    );
    console.log("      " + dim("↳ in " + currentSection));
  }
}

section("§19 Unsupported prop syntax");

check(
  "naked-brace prop shorthand <Comp {a}/> is ignored (no props)",
  comp(`<C {state} />`, `import C from "./C";`),

  (out) =>
    /<olum name="C"/.test(tmpl(out)) &&
    !/data-o-props=/.test(tmpl(out)) &&
    parses(out),
);

check(
  "unquoted brace prop <Comp a={a}/> is ignored (no props)",
  comp(`<C a={state} />`, `import C from "./C";`),
  (out) =>
    /<olum name="C"/.test(tmpl(out)) &&
    !/data-o-props=/.test(tmpl(out)) &&
    parses(out),
);

section("§20 File-based routing (compileRoutes)");

const { compileRoutes } = require("../lib/helpers");
const fs = require("fs");
const os = require("os");
const nodePath = require("path");

function checkFn(name, producer, assertion) {
  let out;
  try {
    out = producer();
  } catch (e) {
    recordFail(name);
    console.log(
      "  " + FAIL_ICON + " " + name + dim("  (threw: " + e.message + ")"),
    );
    console.log("      " + dim("↳ in " + currentSection));
    return;
  }
  let ok = false;
  let detail = "";
  try {
    ok = assertion(out);
  } catch (e) {
    detail = dim(" (" + e.message + ")");
  }
  if (ok) {
    passed++;
    console.log("  " + PASS_ICON + " " + name);
  } else {
    recordFail(name);
    if (!detail)
      detail = "\n      " + dim(String(out).replace(/\s+/g, " ").slice(0, 200));
    console.log("  " + FAIL_ICON + " " + red(name) + detail);
    console.log("      " + dim("↳ in " + currentSection));
  }
}

function withRouteTree(files, fn) {
  const root = fs.mkdtempSync(nodePath.join(os.tmpdir(), "olum-routes-"));
  try {
    files.forEach((f) => {
      const abs = nodePath.join(root, f);
      fs.mkdirSync(nodePath.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, "<div></div>");
    });
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

checkFn(
  "route tree compiles: / first, /404 last, [param] -> :param, (group) stripped and NN- kept as an identifier suffix",
  () =>
    withRouteTree(
      [
        "page.html",
        "not-found.html",
        "about/page.html",
        "(main)/club/page.html",
        "01-blog/[slug]/page.html",
        "components/Widget.html",
        "_drafts/page.html",
      ],
      (root) => compileRoutes(root),
    ),
  (out) => {
    const paths = [...out.matchAll(/path: "([^"]+)"/g)].map((m) => m[1]);
    return (
      /import App from "\.\/page\.js";/.test(out) &&
      /import NotFound from "\.\/not-found\.js";/.test(out) &&
      /import About from "\.\/about\/page\.js";/.test(out) &&
      /import Club from "\.\/\(main\)\/club\/page\.js";/.test(out) &&
      /import BlogSlug_01 from "\.\/01-blog\/\[slug\]\/page\.js";/.test(out) &&
      /\{ path: "\/club", comp: Club \}/.test(out) &&
      /\{ path: "\/blog\/:slug", comp: BlogSlug_01 \}/.test(out) &&
      /\{ path: "\/about", comp: About \}/.test(out) &&
      paths[0] === "/" &&
      paths[paths.length - 1] === "/404" &&
      /err: "\/404",/.test(out) &&
      !/Widget|_drafts|Drafts/.test(out) &&
      /new Router\(config\)/.test(out) &&
      /new Olum\(\)\.\$\("#olum-app"\)\.use\(router\)/.test(out)
    );
  },
);

checkFn(
  "NN- siblings get distinct identifiers instead of colliding",
  () =>
    withRouteTree(["01-blog/page.html", "02-blog/page.html"], (root) =>
      compileRoutes(root),
    ),
  (out) =>
    /import Blog_01 from "\.\/01-blog\/page\.js";/.test(out) &&
    /import Blog_02 from "\.\/02-blog\/page\.js";/.test(out) &&
    /comp: Blog_01 \}/.test(out) &&
    /comp: Blog_02 \}/.test(out),
);

checkFn(
  "no not-found.html -> no /404 route and no err in the router config",
  () =>
    withRouteTree(["page.html", "about/page.html"], (root) =>
      compileRoutes(root),
    ),
  (out) =>
    !/\/404/.test(out) &&
    !/err:/.test(out) &&
    /\{ path: "\/", comp: App \}/.test(out) &&
    /\{ path: "\/about", comp: About \}/.test(out),
);

section("§21 Live destructured props");

const LIVE_FIXTURE = `<script>
  import { props } from "olum";
  const { color, size = "md", theme: t } = props();
  const shout = () => color + "!";
  const shadowed = (color) => color.trim();
  const payload = () => ({ color });
  const keyed = { color: 1 };
  const member = (o) => o.color;
</script>
<p>{color} {size} {t}</p>
<for each="color of [1,2]"><i>{color}</i></for>`;

check("template reference becomes a live read", LIVE_FIXTURE, (out) =>
  /esc\(__props\.color\)/.test(tmpl(out)),
);

check("method body reference is rewritten too", LIVE_FIXTURE, (out) =>
  /__props\.color \+ "!"/.test(out),
);

check("a default becomes an undefined-guarded ternary", LIVE_FIXTURE, (out) =>
  /__props\.size === undefined \? \("md"\) : __props\.size/.test(out),
);

check("an alias reads its original prop key", LIVE_FIXTURE, (out) =>
  /esc\(__props\.theme\)/.test(tmpl(out)),
);

check("a shadowing param is left alone", LIVE_FIXTURE, (out) =>
  /\(color\) => color\.trim\(\)/.test(out),
);

check(
  "a loop variable shadowing the prop is left alone",
  LIVE_FIXTURE,
  (out) =>
    /map\(function\(color\)/.test(tmpl(out)) &&
    /<i>\$\{olum\.esc\(color\)\}<\/i>/.test(tmpl(out)),
);

check(
  "object-expression shorthand expands with its key; keys and members untouched",
  LIVE_FIXTURE,
  (out) =>
    /\(\{ color: __props\.color \}\)/.test(out) &&
    /\{ color: 1 \}/.test(out) &&
    /o\.color/.test(out),
);

check(
  "the declaration is kept and the output still parses",
  LIVE_FIXTURE,
  (out) =>
    /\{ color, size = "md", theme: t \} = props\(_storeKey\)/.test(out) &&
    parses(out),
);

section("§22 <log> debug tag");

check(
  "<log>{expr}</log> compiles to console.log(expr) rendering nothing",
  "<log>{state.user}</log>",
  (out) =>
    /\$\{\(console\.log\(state\.user\), ''\)\}/.test(tmpl(out)) &&
    !/<log>/.test(out),
);

check(
  "the logged state key becomes a template dep (so it re-fires on change)",
  "<script>\n  const state = { n: 0, user: {} };\n</script>\n<div>{state.n}</div>\n<log>{state.user}</log>",
  (out) => /deps:\s*\[[^\]]*"user"[^\]]*\]/.test(out),
);

check(
  "multiple comma-separated args pass straight through to console.log",
  "<log>{state.a, state.b}</log>",
  (out) => /console\.log\(state\.a, state\.b\)/.test(tmpl(out)),
);

check(
  "an object-literal argument keeps its braces",
  "<log>{ {name: state.user} }</log>",
  (out) =>
    /console\.log\(\{name: state\.user\}\)/.test(tmpl(out)) && parses(out),
);

check(
  "a comment containing the text <script> doesn't wipe the template",
  `<!-- put this in <script> -->\n<script>\n  const state = { n: 0 };\n</script>\n<p>{state.n}</p>`,
  (out) => /olum\.esc\(state\.n\)/.test(tmpl(out)) && parses(out),
);

section("§23 <transition> tag");

check(
  "<transition> dissolves and stamps data-o-trans on its child",
  comp(`<transition in="fly({ y: 200 })" out="fade"><p>hi</p></transition>`),
  (out) =>
    /<p[^>]*data-o-trans=/.test(tmpl(out)) &&
    !/<transition/.test(tmpl(out)) &&
    parses(out),
);

check(
  "in and out defs are encoded with render-time params",
  comp(`<transition in="fly({ y: 200 })" out="fade"><p>hi</p></transition>`),
  (out) =>
    /in:fly=\$\{JSON\.stringify\(\[\{ y: 200 \}\]\)\}/.test(out) &&
    /out:fade=\$\{JSON\.stringify\(\[\]\)\}/.test(out),
);

check(
  "transition shorthand applies the same fn to in and out",
  comp(`<transition transition="fade"><p>hi</p></transition>`),
  (out) => /in:fade=/.test(out) && /out:fade=/.test(out) && parses(out),
);

check(
  "flip attribute encodes a flip= segment with render-time params",
  comp(`<transition flip="{ duration: 300 }"><li>x</li></transition>`),
  (out) =>
    /flip=\$\{JSON\.stringify\(\[\{ duration: 300 \}\]\)\}/.test(out) &&
    /<li[^>]*data-o-trans=/.test(tmpl(out)) &&
    parses(out),
);

check(
  "bare flip (no params) encodes flip= with an empty arg list",
  comp(`<transition flip><li>x</li></transition>`),
  (out) => /flip=\$\{JSON\.stringify\(\[\]\)\}/.test(out) && parses(out),
);

check(
  "flip composes with in/out on the same wrapper (crossfade + flip)",
  comp(
    `<transition in="receive({ key: id })" out="send({ key: id })" flip><li>x</li></transition>`,
  ),
  (out) =>
    /in:receive=/.test(out) &&
    /out:send=/.test(out) &&
    /flip=/.test(out) &&
    parses(out),
);

section("§24 Barrel splitting");

const splitBarrels = require("../lib/barrelSplit");

const fixtureRoot = fs.mkdtempSync(nodePath.join(os.tmpdir(), "olum-barrel-"));

function pkg(name, files) {
  Object.keys(files).forEach((rel) => {
    const file = nodePath.join(fixtureRoot, "node_modules", name, rel);
    fs.mkdirSync(nodePath.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      typeof files[rel] === "string"
        ? files[rel]
        : JSON.stringify(files[rel], null, 2),
    );
  });
}

const split = (name, statement, assertion) =>
  checkFn(name, () => splitBarrels(statement, fixtureRoot), assertion);

const BARREL = `export { A } from "./A.js";\nexport { B } from "./B.js";\n`;
const untouched = (statement) => (out) => out === statement;

pkg("legacy-barrel", {
  "package.json": { name: "legacy-barrel", main: "./index.js" },
  "index.js": BARREL,
  "A.js": "export const A = 1;",
  "B.js": "export const B = 2;",
});

split(
  "splits a barrel in a package with no exports field",
  `import { A } from "legacy-barrel";`,
  (out) => /^import \{ A as A \} from "legacy-barrel\/A\.js";$/.test(out),
);

pkg("guarded-barrel", {
  "package.json": {
    name: "guarded-barrel",
    exports: { ".": "./dist/index.js", "./extra": "./dist/extra/index.js" },
  },
  "dist/index.js": BARREL,
  "dist/A.js": "export const A = 1;",
  "dist/B.js": "export const B = 2;",
});

split(
  "leaves the barrel alone when the target isn't in the exports map",
  `import { A } from "guarded-barrel";`,
  untouched(`import { A } from "guarded-barrel";`),
);

pkg("wildcard-barrel", {
  "package.json": {
    name: "wildcard-barrel",
    exports: { ".": "./dist/index.js", "./dist/*": { import: "./dist/*" } },
  },
  "dist/index.js": BARREL,
  "dist/A.js": "export const A = 1;",
  "dist/B.js": "export const B = 2;",
});

split(
  "splits when a wildcard subpath exposes the target",
  `import { A, B } from "wildcard-barrel";`,
  (out) =>
    /from "wildcard-barrel\/dist\/A\.js"/.test(out) &&
    /from "wildcard-barrel\/dist\/B\.js"/.test(out),
);

pkg("blocked-barrel", {
  "package.json": {
    name: "blocked-barrel",
    exports: { ".": "./dist/index.js", "./dist/*": null },
  },
  "dist/index.js": BARREL,
  "dist/A.js": "export const A = 1;",
  "dist/B.js": "export const B = 2;",
});

split(
  "leaves the barrel alone when a wildcard maps the target to null",
  `import { A } from "blocked-barrel";`,
  untouched(`import { A } from "blocked-barrel";`),
);

pkg("escaping-barrel", {
  "package.json": {
    name: "escaping-barrel",
    exports: { ".": "./dist/index.js", "./dist/*": "./dist/*" },
  },
  "dist/index.js": `export { A } from "../outside.js";\n`,
  "outside.js": "export const A = 1;",
});

split(
  "leaves the barrel alone when a re-export escapes the package root",
  `import { A } from "escaping-barrel";`,
  untouched(`import { A } from "escaping-barrel";`),
);

pkg("shifted-barrel", {
  "package.json": {
    name: "shifted-barrel",
    exports: { ".": "./dist/index.js", "./*.js": "./dist/*.js" },
  },
  "dist/index.js": BARREL,
  "dist/A.js": "export const A = 1;",
  "dist/B.js": "export const B = 2;",
});

split(
  "names the target through the pattern, not by its path on disk",
  `import { A } from "shifted-barrel";`,
  (out) => /^import \{ A as A \} from "shifted-barrel\/A\.js";$/.test(out),
);

pkg("flat-barrel", {
  "package.json": {
    name: "flat-barrel",
    exports: { ".": "./index.js", "./*.js": "./*.js" },
  },
  "index.js": BARREL,
  "A.js": "export const A = 1;",
  "B.js": "export const B = 2;",
});

split(
  "splits when the substituted pattern lands on a real file",
  `import { A } from "flat-barrel";`,
  (out) => /^import \{ A as A \} from "flat-barrel\/A\.js";$/.test(out),
);

split(
  "leaves a subpath import alone when it isn't a barrel",
  `import { A } from "wildcard-barrel/dist/A.js";`,
  untouched(`import { A } from "wildcard-barrel/dist/A.js";`),
);

pkg("nested-barrel", {
  "package.json": {
    name: "nested-barrel",
    exports: {
      ".": "./dist/index.js",
      "./sub": "./dist/sub/index.js",
      "./*.js": "./dist/*.js",
    },
  },
  "dist/index.js": BARREL,
  "dist/A.js": "export const A = 1;",
  "dist/B.js": "export const B = 2;",
  "dist/sub/index.js": `export { C } from "./C.js";\n`,
  "dist/sub/C.js": "export const C = 3;",
});

split(
  "splits a barrel reached through a subpath",
  `import { C } from "nested-barrel/sub";`,
  (out) => /^import \{ C as C \} from "nested-barrel\/sub\/C\.js";$/.test(out),
);

pkg("legacy-nested-barrel", {
  "package.json": { name: "legacy-nested-barrel", main: "./index.js" },
  "index.js": BARREL,
  "A.js": "export const A = 1;",
  "B.js": "export const B = 2;",
  "sub/index.js": `export { C } from "./C.js";\n`,
  "sub/C.js": "export const C = 3;",
});

split(
  "splits a subpath barrel in a package with no exports field",
  `import { C } from "legacy-nested-barrel/sub";`,
  (out) =>
    /^import \{ C as C \} from "legacy-nested-barrel\/sub\/C\.js";$/.test(out),
);

pkg("opaque-barrel", {
  "package.json": {
    name: "opaque-barrel",
    exports: { ".": "./index.js", "./icons/*": "./dist/icons/*.js" },
  },
  "index.js": `export { A } from "./dist/icons/A.js";\n`,
  "dist/icons/A.js": "export const A = 1;",
});

split(
  "leaves the barrel alone when the import map can't express the pattern",
  `import { A } from "opaque-barrel";`,
  untouched(`import { A } from "opaque-barrel";`),
);

fs.rmSync(fixtureRoot, { recursive: true, force: true });

section("§25 Import map subpaths");

const { subpathImports } = require("../lib/importMap");

const mapOf = (name, exports, assertion) =>
  checkFn(name, () => subpathImports({ exports }, "pkg"), assertion);

mapOf(
  "falls back to a prefix mapping when there is no exports field",
  undefined,
  (out) => out["pkg/"] === "/node_modules/pkg/",
);

mapOf(
  "maps each subpath alias to its real file and drops the prefix mapping",
  { ".": "./dist/index.js", "./lucide": "./dist/lucide/index.js" },
  (out) =>
    out["pkg/lucide"] === "/node_modules/pkg/dist/lucide/index.js" &&
    !("pkg/" in out),
);

mapOf(
  "resolves a subpath given as a conditions object",
  { "./lucide": { browser: "./dist/lucide/index.js", default: "./x.js" } },
  (out) => out["pkg/lucide"] === "/node_modules/pkg/dist/lucide/index.js",
);

mapOf(
  "turns a trailing wildcard into a prefix mapping",
  { "./dist/*": "./dist/*" },
  (out) => out["pkg/dist/"] === "/node_modules/pkg/dist/",
);

mapOf(
  "turns a wildcard with a matching suffix into a prefix mapping",
  { "./*.js": "./dist/*.js" },
  (out) => out["pkg/"] === "/node_modules/pkg/dist/",
);

mapOf(
  "skips a wildcard an import map can't express",
  { ".": "./index.js", "./icons/*": "./dist/icons/*.js" },
  (out) => Object.keys(out).length === 0,
);

mapOf(
  "skips a subpath the package blocks with null",
  { ".": "./index.js", "./internal": null },
  (out) => Object.keys(out).length === 0,
);

section("§26 <style> extraction vs malformed markup");

const CSS_BLOCK = `<style>\n  main#home {\n    padding: 20px;\n  }\n</style>`;
function styleOf(out) {
  const m = out.match(/__style__\(\) \{ return `([\s\S]*?)`;\}/);
  return m ? m[1] : "";
}
function styleSplit(name, template) {
  check(name, comp(template + "\n" + CSS_BLOCK), (out) => {
    const html = tmpl(out);
    return (
      !/<style/i.test(html) &&
      !/olum\.esc\(\s*padding/.test(html) &&
      /padding: 20px/.test(styleOf(out)) &&
      parses(out)
    );
  });
}

const realWarn = console.warn;
console.warn = () => {};

styleSplit(
  "keeps a plain <style> out of the markup",
  `<main id="home">\n</main>`,
);
styleSplit(
  "survives a self-closing <textarea />",
  `<main id="home">\n  <textarea />\n</main>`,
);
styleSplit(
  "survives a self-closing <title />",
  `<main id="home">\n  <title />\n</main>`,
);
styleSplit(
  "survives a self-closing <script src=... />",
  `<script src="a.js" />\n<main id="home"></main>`,
);
styleSplit(
  "survives an unterminated attribute quote",
  `<main class="home>\n</main>`,
);
styleSplit(
  "survives an unclosed <textarea>",
  `<main id="home">\n  <textarea>hi\n</main>`,
);
styleSplit(
  "survives a literal <script> written in text",
  `<main id="home"><code><script></code></main>`,
);

check(
  "a <style> inside a JS template literal stays in the script",
  "<script>\n" +
    STATE +
    '\nconst t = `<style>x</style>`;\n</script>\n<main id="home"></main>\n' +
    CSS_BLOCK,
  (out) =>
    /padding: 20px/.test(styleOf(out)) &&
    !/<style/i.test(tmpl(out)) &&
    parses(out),
);

console.warn = realWarn;

section("§27 <head> page metadata");

function compilePage(template, file) {
  return parser(template, _idSeq++, file || "/app/src/match/[slug]/page.html");
}
function headOf(out) {
  const m = out.match(/__head__\(\) \{ return `([\s\S]*?)`;\},/);
  return m ? m[1] : "";
}
function checkHead(name, template, assertion, file) {
  let out;
  try {
    out = compilePage(template, file);
  } catch (e) {
    recordFail(name);
    console.log(
      "  " + FAIL_ICON + " " + name + dim("  (threw: " + e.message + ")"),
    );
    console.log("      " + dim("↳ in " + currentSection));
    return;
  }
  let ok = false;
  try {
    ok = assertion(out);
  } catch (e) {}
  if (ok) {
    passed++;
    console.log("  " + PASS_ICON + " " + name);
  } else {
    recordFail(name);
    console.log(
      "  " +
        FAIL_ICON +
        " " +
        red(name) +
        "\n      " +
        dim("head: " + headOf(out).replace(/\s+/g, " ").slice(0, 140)),
    );
    console.log("      " + dim("↳ in " + currentSection));
  }
}

const PAGE_HEAD = `<head>\n  <title>Hi</title>\n  <meta name="description" content="d" />\n</head>`;

checkHead(
  "moves the head out of the markup and into __head__",
  PAGE_HEAD + `\n<script>${STATE}</script>\n<main>{state.name}</main>`,
  (out) =>
    !/<meta|<title/i.test(tmpl(out)) &&
    /<title>Hi<\/title>/.test(headOf(out)) &&
    parses(out),
);

checkHead(
  "a head written BELOW the script is still extracted",
  `<script>${STATE}</script>\n` + PAGE_HEAD + `\n<main>x</main>`,
  (out) =>
    !/<meta|<title/i.test(tmpl(out)) &&
    /content="d"/.test(headOf(out)) &&
    parses(out),
);

checkHead(
  "compiles {expr} in the head against the script scope",
  `<head>\n  <title>{state.name}</title>\n</head>\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    /<title>\$\{olum\.esc\(state\.name\)\}<\/title>/.test(headOf(out)) &&
    parses(out),
);

checkHead(
  "leaves JSON-LD braces alone",
  `<head>\n  <script type="application/ld+json">\n    { "@type": "WebSite", "name": "Site" }\n  </script>\n</head>\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    /\{ "@type": "WebSite", "name": "Site" \}/.test(headOf(out)) &&
    !/olum\.esc/.test(headOf(out)) &&
    parses(out),
);

checkHead(
  "interpolates JSON-LD only inside a quoted string, and raw (no esc)",
  `<head>\n  <script type="application/ld+json">\n    { "@type": "Thing", "name": "{state.name}" }\n  </script>\n</head>\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    /"name": "\$\{state\.name\}"/.test(headOf(out)) &&
    /\{ "@type": "Thing"/.test(headOf(out)) &&
    parses(out),
);

checkHead(
  "escapes a backtick and a backslash typed in the head",
  '<head>\n  <meta name="a" content="`x` C:\\path" />\n</head>\n<script>' +
    STATE +
    "</script>\n<main>x</main>",
  (out) => /\\`x\\` C:\\\\path/.test(headOf(out)) && parses(out),
);

checkHead(
  "a ${expr} in the head interpolates like it does in the markup",
  "<head>\n  <title>${state.name}</title>\n</head>\n<script>" +
    STATE +
    "</script>\n<main>${state.name}</main>",
  (out) =>
    /<title>\$\$\{olum\.esc\(state\.name\)\}<\/title>/.test(headOf(out)) &&
    /\$\$\{olum\.esc\(state\.name\)\}/.test(tmpl(out)) &&
    parses(out),
);

checkHead(
  "keeps the script's original line number under a multi-line head",
  `<head>\n  <title>Hi</title>\n</head>\n\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    out
      .split("\n")
      .slice(0, 4)
      .every((line) => line === "//") && !/^\/\//.test(out.split("\n")[4]),
);

checkHead(
  "a component with no head emits no __head__",
  `<script>${STATE}</script>\n<main>x</main>`,
  (out) => !/__head__/.test(out) && parses(out),
);

console.warn = () => {};

checkHead(
  "ignores a <head> in a component that is not a page",
  PAGE_HEAD + `\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    !/__head__/.test(out) && !/<meta|<title/i.test(tmpl(out)) && parses(out),
  "/app/src/components/Card.html",
);

checkHead(
  "ignores an unclosed <head> instead of swallowing the file",
  `<head>\n  <title>Hi</title>\n<script>${STATE}</script>\n<main id="home">x</main>`,
  (out) => !/__head__/.test(out) && /id="home"/.test(tmpl(out)) && parses(out),
);

checkHead(
  "compiles only the FIRST head and drops the second",
  PAGE_HEAD +
    `\n<head>\n  <meta name="robots" content="noindex" />\n</head>\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    /<title>Hi<\/title>/.test(headOf(out)) &&
    !/robots/.test(headOf(out)) &&
    !/robots/.test(tmpl(out)) &&
    parses(out),
);

checkHead(
  "a <head> inside a JS string stays in the script",
  `<script>${STATE}\nconst t = "<head><title>no</title></head>";</script>\n<main>x</main>`,
  (out) =>
    !/__head__/.test(out) &&
    /<head><title>no<\/title><\/head>/.test(out) &&
    parses(out),
);

console.warn = realWarn;

section("§28 Path aliases");

const resolveAlias = require("../lib/alias");
const toJs = require("../lib/toJs");

const aliasRoot = fs.mkdtempSync(nodePath.join(os.tmpdir(), "olum-alias-"));
const plainRoot = fs.mkdtempSync(nodePath.join(os.tmpdir(), "olum-noalias-"));

fs.writeFileSync(
  nodePath.join(aliasRoot, "package.json"),
  JSON.stringify({
    olum: {
      SITE_URL: "https://example.com",
      alias: {
        "@": "./src",
        "#": "./src/utils",
        "@components": "./src/components",
        "@app": "./src",
        "@app/ui": "./src/design/ui",
      },
    },
  }),
);
fs.writeFileSync(
  nodePath.join(plainRoot, "package.json"),
  JSON.stringify({ olum: { SITE_URL: "https://example.com" } }),
);

const inSrc = (rel) => nodePath.join(aliasRoot, "src", rel);

const alias = (name, spec, importer, assertion) =>
  checkFn(name, () => resolveAlias(spec, importer, aliasRoot), assertion);

const same = (spec) => (out) => out === spec;

alias(
  "a single alias resolves against the project root",
  "@/utils/foo.js",
  inSrc("page.js"),
  (out) => out === "./utils/foo.js",
);

alias(
  "a second alias points at its own directory",
  "#/foo.js",
  inSrc("page.js"),
  (out) => out === "./utils/foo.js",
);

alias(
  "a nested importer walks back up to the target",
  "@/utils/foo.js",
  inSrc("pages/blog/post.html"),
  (out) => out === "../../utils/foo.js",
);

alias(
  "a nested target keeps its whole subpath",
  "@/a/b/c/foo.js",
  inSrc("page.js"),
  (out) => out === "./a/b/c/foo.js",
);

alias(
  "the bare alias itself resolves to its directory",
  "#",
  inSrc("page.js"),
  (out) => out === "./utils",
);

alias(
  "a relative import is left to the existing resolver",
  "./foo.js",
  inSrc("page.js"),
  same("./foo.js"),
);

alias(
  "a parent-relative import is left to the existing resolver",
  "../foo.js",
  inSrc("pages/post.js"),
  same("../foo.js"),
);

alias(
  "a package import is left to the existing resolver",
  "lodash",
  inSrc("page.js"),
  same("lodash"),
);

alias(
  'a scoped package is not an alias match for "@"',
  "@scope/pkg",
  inSrc("page.js"),
  same("@scope/pkg"),
);

alias(
  "an alias only matches on an exact name or a following slash",
  "@foo",
  inSrc("page.js"),
  same("@foo"),
);

alias(
  "overlapping aliases pick the longest match",
  "@app/ui/Button.js",
  inSrc("page.js"),
  (out) => out === "./design/ui/Button.js",
);

alias(
  "@components wins over @ for @components/Button.js",
  "@components/Button.js",
  inSrc("page.js"),
  (out) => out === "./components/Button.js",
);

checkFn(
  "no alias config leaves every specifier untouched",
  () =>
    resolveAlias(
      "@/utils/foo.js",
      nodePath.join(plainRoot, "src/page.js"),
      plainRoot,
    ),
  same("@/utils/foo.js"),
);

const jsOf = (name, statement, importer, assertion) =>
  checkFn(name, () => toJs(statement, importer, aliasRoot), assertion);

jsOf(
  "an aliased component import comes out as a relative .js path",
  `import Foo from "@/comps/Foo.html"`,
  inSrc("page.html"),
  (out) => out === `import Foo from "./comps/Foo.js";`,
);

jsOf(
  "an aliased import with no extension still gets .js",
  `import foo from "#/foo"`,
  inSrc("page.html"),
  (out) => out === `import foo from "./utils/foo.js";`,
);

jsOf(
  "a relative import keeps the behaviour it had",
  `import foo from "./a"`,
  inSrc("page.html"),
  (out) => out === `import foo from "./a.js";`,
);

jsOf(
  "a package import keeps the behaviour it had",
  `import foo from "lodash"`,
  inSrc("page.html"),
  (out) => out === `import foo from "lodash";`,
);

jsOf(
  "a side-effect import resolves its alias and keeps its extension",
  `import "@/styles/app.css"`,
  inSrc("page.html"),
  (out) => out === `import "./styles/app.css"`,
);

checkFn(
  "a plain .js file has its aliased imports rewritten, strings left alone",
  () =>
    resolveAlias.rewriteImports(
      `import foo from "@/utils/foo.js";\nimport bar from "./bar.js";\nexport { baz } from "#/baz.js";\nconst snippet = \`import x from "@/x.js";\`;\n`,
      inSrc("api.js"),
      aliasRoot,
    ),
  (out) =>
    /import foo from "\.\/utils\/foo\.js";/.test(out) &&
    /import bar from "\.\/bar\.js";/.test(out) &&
    /export \{ baz \} from "\.\/utils\/baz\.js";/.test(out) &&
    /const snippet = `import x from "@\/x\.js";`;/.test(out),
);

checkFn(
  "the import map scan knows an aliased path is not a package",
  () => [
    resolveAlias.isAlias("@/utils/foo.js", aliasRoot),
    resolveAlias.isAlias("@scope/pkg", aliasRoot),
    resolveAlias.isAlias("lodash", aliasRoot),
    resolveAlias.isAlias("@/utils/foo.js", plainRoot),
  ],
  (out) => String(out) === "true,false,false,false",
);

fs.rmSync(aliasRoot, { recursive: true, force: true });
fs.rmSync(plainRoot, { recursive: true, force: true });

section("§29 Comments are stripped before the AST step");

const lineOf = (out, text) =>
  out.split("\n").findIndex((l) => l.includes(text));

check(
  "js line, block and multi-line comments are removed; later lines keep their numbers",
  `<script>\n// cmt_one\nconst a = 1; // cmt_two\n/* cmt_three */ const b = 2;\n/*\n  cmt_four\n  cmt_five\n*/\nconst marker = 3;\n</script>\n<div></div>`,
  (out) =>
    !out.includes("cmt_") &&
    out.includes("const a = 1;") &&
    out.includes("const b = 2;") &&
    lineOf(out, "const marker = 3;") === 8 &&
    parses(out),
);

check(
  "comment-like text in strings, regex literals and template literals is kept",
  `<script>\nconst url = "http://x.com/*a*/";\nconst re = /\\/\\/ not a comment/;\nconst tpl = \`// kept /* too */\`;\nconst c = 1; // gone\n</script>\n<div></div>`,
  (out) =>
    out.includes(`"http://x.com/*a*/"`) &&
    out.includes("/\\/\\/ not a comment/") &&
    out.includes("`// kept /* too */`") &&
    !out.includes("// gone") &&
    parses(out),
);

check(
  "a block comment between tokens doesn't fuse them",
  `<script>\nlet x = 1;\nconst t = typeof/**/x;\n</script>\n<div></div>`,
  (out) => /typeof\s+x/.test(out) && !out.includes("typeofx") && parses(out),
);

check(
  "commented-out onMount( / props() / params( are not rewritten",
  `<script>\n// onMount(() => {})\n/* const { a } = props(); params() */\nconst ok = 1;\n</script>\n<div></div>`,
  (out) =>
    !out.includes("var mounted") &&
    !out.includes("props(_storeKey)") &&
    !out.includes('params("') &&
    parses(out),
);

check(
  "a script that doesn't parse still reports its syntax error (file named)",
  `<div></div>`,
  () => {
    try {
      compile(`<script>\n// fine\nconst = ;\n</script>\n<div></div>`);
      return false;
    } catch (e) {
      return /App\.html/.test(e.message);
    }
  },
);

check(
  "css comments are removed, a /* inside a string is kept",
  `<script>const state = {};</script>\n<div></div>\n<style>\n/* top */\np { content: "/* x */"; /* inline */ color: red; }\n</style>`,
  (out) =>
    out.includes(`content: "/* x */"`) &&
    !out.includes("top */") &&
    !out.includes("inline */") &&
    out.includes("color: red;") &&
    parses(out),
);

check(
  "a commented-out @keyframes doesn't rename a real animation reference",
  `<script>const state = {};</script>\n<div></div>\n<style>\n/* @keyframes spin { to { opacity: 0 } } */\np { animation: spin 1s; }\n</style>`,
  (out) =>
    /animation: spin 1s/.test(out) &&
    !/spin-App/.test(out) &&
    !out.includes("@keyframes spin"),
);

check(
  "html comments are removed from the template",
  `<script>const state = {};</script>\n<div><!-- gone --><p>hi</p></div>`,
  (out) => !out.includes("gone") && /<p>hi<\/p>/.test(tmpl(out)),
);

checkHead(
  "a comment in <head> is removed; <!-- inside a JSON-LD script is data and stays",
  `<head>\n  <!-- internal note -->\n  <title>T</title>\n  <script type="application/ld+json">{ "note": "<!-- keep -->" }</script>\n</head>\n<script>${STATE}</script>\n<main>x</main>`,
  (out) =>
    !headOf(out).includes("internal note") &&
    headOf(out).includes("<title>T</title>") &&
    headOf(out).includes("<!-- keep -->") &&
    parses(out),
);

console.log("\n========================");
const summary = `${passed} passed, ${failed} failed`;
console.log((failed ? red(bold(summary)) : green(bold(summary))) + "\n");

if (failed) {
  const bySection = {};
  failedSections.forEach(({ section, name }) => {
    (bySection[section] = bySection[section] || []).push(name);
  });
  console.log(bold("Failed in:"));
  Object.keys(bySection).forEach((sec) => {
    console.log("  " + red(sec));
    bySection[sec].forEach((name) => console.log("    " + dim("• " + name)));
  });
  console.log("");
}

const EXPECTED_CHECKS = 169;
const total = passed + failed;
if (total !== EXPECTED_CHECKS) {
  console.log(
    yellow(
      `⚠ ran ${total} checks but expected ${EXPECTED_CHECKS} — did a test get dropped?`,
    ) + "\n",
  );
  process.exit(1);
}

process.exit(failed ? 1 : 0);
