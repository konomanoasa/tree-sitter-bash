import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import language from "@konomanoasa/tree-sitter-bash";
import { grammars, root } from "../scripts/tree-sitter.js";
import {
  cstFingerprint,
  namedStructure,
  nodeIdentity,
  parseCst,
  sourceNodes,
} from "./support/cst.js";
import { createCliParser, createParser } from "./support/parser.js";

test("CST parsing ignores multiline source display fragments", () => {
  const output = [
    "0:0 - 2:0   program",
    "0:0 - 1:1     single_quote_content `a",
    "1:0 - 1:1       `b`",
  ].join("\n");
  assert.deepEqual(
    parseCst(output).map(({ content }) => content),
    ["program", "single_quote_content `a"],
  );
});

test("CST identity retains fields and Unicode separators without treating literal bullets as recovery", () => {
  const output = [
    "0:0 - 0:12   program",
    "0:0 - 0:12     word: literal `a\u2028b\u2029c•`",
    "0:0 - 0:12    •ERROR",
  ].join("\n");
  const entries = parseCst(output);
  assert.deepEqual(entries.map(nodeIdentity), [
    { field: undefined, type: "program", recovery: false },
    { field: "word", type: "literal", recovery: false },
    { field: undefined, type: "ERROR", recovery: true },
  ]);
  assert.deepEqual(
    entries.map(({ depth }) => depth),
    [3, 5, 5],
  );
});

test("CST source ranges use original UTF-8 byte offsets across physical lines", () => {
  const output = [
    "0:0 - 1:2   program",
    "0:2 - 0:6     word: literal `🙂`",
    "1:0 - 1:2     literal `é`",
  ].join("\n");
  assert.deepEqual(
    sourceNodes(output, "é🙂\né").map(({ field, type, start, end, text }) => [
      field,
      type,
      start,
      end,
      text,
    ]),
    [
      [undefined, "program", 0, 9, "é🙂\né"],
      ["word", "literal", 2, 6, "🙂"],
      [undefined, "literal", 7, 9, "é"],
    ],
  );
});

test("CST source ranges reject missing rows, overflowing columns and reversed bounds", () => {
  for (const [range, message] of [
    ["2:0 - 2:0", "point exceeds source"],
    ["0:0 - 0:3", "column exceeds source"],
    ["1:0 - 1:5", "column exceeds source"],
    ["1:4 - 1:0", "reversed source range"],
  ]) {
    assert.throws(
      () => sourceNodes(`${range}   literal`, "é\n🙂"),
      new RegExp(message),
      range,
    );
  }
});

test("CST comparisons preserve structure and fields independently of continuation ownership", () => {
  const original = [
    "0:0 - 1:1   program",
    "0:0 - 1:1     name: word",
    "0:0 - 0:1       literal `a`",
    "0:1 - 0:2       line_continuation `\\\\`",
    "1:0 - 1:1       argument: literal `b`",
    '1:1 - 1:1      •MISSING ";"',
  ].join("\n");
  const relocated = original.replace(
    "       line_continuation",
    "     line_continuation",
  );
  assert.equal(cstFingerprint(original), cstFingerprint(relocated));
  for (const changed of [
    original.replace("argument:", "name:"),
    original.replace("       argument:", "     argument:"),
    original.replace("1:0 - 1:1", "1:0 - 1:0"),
    original.replace('MISSING ";"', 'MISSING ")"'),
    original.replace("0:1 - 0:2", "0:1 - 0:1"),
  ]) {
    assert.notEqual(cstFingerprint(original), cstFingerprint(changed));
  }
  const normal = original.split("\n").slice(0, -1).join("\n");
  assert.equal(
    namedStructure(normal, true),
    "(program name: (word (literal) argument: (literal)))",
  );
  assert.equal(
    namedStructure(normal, false),
    "(program (word (literal) (literal)))",
  );
});

function corpusCases() {
  const directory = join(root, "test", "corpus");
  const header = "==================\n";
  const separator = "\n---\n";
  return readdirSync(directory)
    .sort()
    .flatMap((file) => {
      const parts = readFileSync(join(directory, file), "utf8").split(header);
      assert.equal(parts.shift(), "", file);
      assert.equal(parts.length % 2, 0, file);
      const cases = [];
      for (let index = 0; index < parts.length; index += 2) {
        const [name, ...attributes] = parts[index].trimEnd().split("\n");
        for (const attribute of attributes) {
          assert.ok(attribute === ":cst" || attribute === ":error", name);
        }
        const end = parts[index + 1].lastIndexOf(separator);
        assert.notEqual(end, -1, name);
        cases.push({
          name: `${file}: ${name}`,
          source: parts[index + 1].slice(0, end),
          status: attributes.includes(":error") ? 1 : 0,
        });
      }
      return cases;
    });
}

const examples = corpusCases();

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createCliParser(grammar);
    });
    after(() => {
      parser?.close();
    });

    test("syntax lists expose one owner field and required repeated elements", () => {
      const definitions = JSON.parse(
        readFileSync(join(root, grammar.path, "src/node-types.json"), "utf8"),
      );
      for (const { type, field, element, owners } of [
        {
          type: "word_list",
          field: "word",
          element: "word",
          owners: [
            ["for_clause", "words"],
            ["select_clause", "words"],
          ],
        },
        {
          type: "case_list",
          field: "item",
          element: "case_item",
          owners: [["case_clause", "items"]],
        },
        {
          type: "redirect_list",
          field: "redirect",
          element: "io_redirect",
          owners: [
            ["command", "redirects"],
            ["function_body", "redirects"],
            ["coproc", "redirects"],
          ],
        },
      ]) {
        const definition = definitions.find(
          (node) => node.type === type && node.named,
        );
        assert.deepEqual(definition?.fields, {
          [field]: {
            multiple: true,
            required: true,
            types: [{ type: element, named: true }],
          },
        });
        assert.deepEqual(
          definition?.children,
          type === "case_list"
            ? undefined
            : {
                multiple: true,
                required: false,
                types: [{ type: "here_document_sequence", named: true }],
              },
        );
        for (const [owner, ownerField] of owners) {
          const parent = definitions.find(
            (node) => node.type === owner && node.named,
          );
          assert.deepEqual(parent?.fields[ownerField], {
            multiple: false,
            required: false,
            types: [{ type, named: true }],
          });
          assert.equal(parent?.fields[field], undefined);
          assert.equal(parent?.fields.terminated, undefined);
        }
      }
    });
    test("arithmetic for metadata requires its header children", () => {
      const definitions = JSON.parse(
        readFileSync(join(root, grammar.path, "src/node-types.json"), "utf8"),
      );
      assert.equal(
        definitions.find(
          ({ type, named }) => type === "arithmetic_for_clause" && named,
        )?.children?.required,
        true,
      );
    });
    for (const { name, source, status } of examples) {
      test(`${name}: source ranges and fresh determinism`, () => {
        const options = { arguments: ["-c"] };
        const first = parser.parse(source, options);
        const actual = sourceNodes(first.tree, source);
        assert.notEqual(actual.length, 0);
        assert.equal(actual[0].recovery, status !== 0, first.output);
        assert.equal(actual[0].end, Buffer.byteLength(source));
        const repeated = parser.parse(source, options);
        assert.equal(repeated.status, first.status);
        assert.equal(repeated.tree, first.tree);
      });
    }
  });
}

test("field lookups return the first direct child with the field and nothing below an aliased or repeated child", () => {
  const parser = createParser(language);
  const fields = new Set(
    JSON.parse(
      readFileSync(join(root, grammars[0].path, "src/node-types.json"), "utf8"),
    ).flatMap((type) => Object.keys(type.fields ?? {})),
  );
  for (const [source, lookups] of Object.entries({
    "cat <<-E\n\tE\n": { "io_here.word": null, "here_end.word": "E" },
    "echo $((a[1]))\n": { "arithmetic_array_reference.source": null },
    "coproc p x=1 cmd arg\n": {
      "coproc.name": null,
      "coproc.argument": null,
      "coproc.body": "p x=1 cmd arg",
      "simple_command.name": "p",
    },
    "case x in a) :;; b) :\nesac\n": {
      "case_list.body": null,
      "case_list.patterns": null,
    },
    "[[ x == []-a] ]]\n": { "pattern_bracket_members_source.end": null },
    "[[ x =~ []-a] ]]\n": { "expression_term.end": null },
    '[[ x =~ "$p"(a|b) ]]\n': { "regex_source_expression.opening": null },
    "[[ x =~ .{,2}{1,} ]]\n": { "regex_source_expression.opening": null },
    "[[ x =~ $((1+2)) ]]\n": { "regex_source_expression.expression": null },
  })) {
    const tree = parser.parse(source).rootNode;
    assert.equal(tree.hasError, false, source);
    for (const [lookup, expected] of Object.entries(lookups)) {
      const [type, field] = lookup.split(".");
      assert.equal(
        tree.descendantsOfType(type)[0].childForFieldName(field)?.text ?? null,
        expected,
        `${lookup} in ${JSON.stringify(source)}`,
      );
    }
    const visit = (parent) => {
      for (const name of fields) {
        const index = parent.children.findIndex(
          (_, at) => parent.fieldNameForChild(at) === name,
        );
        assert.equal(
          parent.childForFieldName(name)?.id,
          parent.children[index]?.id,
          `${parent.type}.${name} in ${JSON.stringify(source)}`,
        );
      }
      parent.children.forEach(visit);
    };
    visit(tree);
  }
});
