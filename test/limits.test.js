import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { grammars } from "../scripts/tree-sitter.js";
import { createCliParser, parseNodes } from "./support/parser.js";

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createCliParser(grammar);
    });
    after(() => {
      parser?.close();
    });

    const nodes = (source) => parseNodes(parser, source);

    test("nested arithmetic expressions retain separate serialized boundaries", () => {
      for (const depth of [2, 32, 128]) {
        const expression = `${"$(( ".repeat(depth)}1${" ))".repeat(depth)}`;
        const actual = nodes(`: ${expression}\necho after\n`);
        assert.equal(
          actual.filter(({ type }) => type === "arithmetic_expansion").length,
          depth,
        );
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_expansion")?.text,
          expression,
        );
      }
    });
  });
}
