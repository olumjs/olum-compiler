const acorn = require("acorn");
const { isFullArr } = require("./helpers");
const { explainSyntaxError } = require("./errorFrame");

function getImports(str, filePath, ctx = {}) {
  let finalImports = [];
  let arr;
  try {
    arr = acorn.parse(str, {
      ecmaVersion: "latest",
      sourceType: "module",
    }).body;
  } catch (e) {
    throw explainSyntaxError(e, filePath, { ...ctx, code: str });
  }
  arr.forEach((obj) => {
    if (obj.type === "ImportDeclaration") {
      const range = { start: obj.start, end: obj.end };
      if (obj.specifiers) {
        if (isFullArr(obj.specifiers)) {
          if (obj.specifiers.length === 1) {
            if (obj.specifiers[0].type == "ImportDefaultSpecifier") {
              const name = obj.specifiers[0].local.name;
              const statement = "import " + name + " from " + obj.source.raw;
              finalImports.push({ statement, ...range });
            } else {
              const name = obj.specifiers[0].local.name;
              const statement =
                "import { " + name + " } from " + obj.source.raw;
              finalImports.push({ statement, ...range });
            }
          } else {
            let defaultItem = null;
            let nonDefaultArr = [];
            obj.specifiers.forEach((item) => {
              if (item.type === "ImportDefaultSpecifier")
                defaultItem = item.local.name;
              if (item.type === "ImportSpecifier")
                nonDefaultArr.push(item.local.name);
            });
            const statement =
              "import " +
              (defaultItem ? defaultItem + ", " : "") +
              "{ " +
              nonDefaultArr.join(", ") +
              " } from " +
              obj.source.raw;
            finalImports.push({ statement, ...range });
          }
        } else {
          const statement = "import " + obj.source.raw;
          finalImports.push({ statement, ...range });
        }
      }
    }
  });
  return finalImports.length ? finalImports : null;
}

module.exports = getImports;
