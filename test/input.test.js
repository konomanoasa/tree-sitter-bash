import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import language from "@konomanoasa/tree-sitter-bash";
import { grammars } from "../scripts/tree-sitter.js";
import { createCliParser, createParser, parseNodes } from "./support/parser.js";

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createCliParser(grammar);
    });
    after(() => {
      parser?.close();
    });

    test("invalid UTF-8 triggers recovery at token boundaries and inside tokens", () => {
      for (const [prefix, suffix] of [
        ["", ""],
        [": a", "b\n"],
        [": 'a", "b'\n"],
        [': "a', 'b"\n'],
        [": \\", "\n"],
        ["# a", "b\n"],
        ["cat <<E\na", "b\nE\n"],
      ]) {
        const bytes = Buffer.concat([
          Buffer.from(prefix),
          Buffer.from([0xff]),
          Buffer.from(suffix),
        ]);
        const result = parser.parse(bytes, {});
        assert.equal(result.status, 1, result.output);
      }
    });

    test("NUL between source characters preserves syntax and source ownership", () => {
      for (const source of [
        "if :; then :; fi\n",
        ": a && : b || : c\n",
        `: \${v:-word} $((1+2)) \`: a\`\n`,
        "cat <<END\na\\\nb\nEND\n",
        "cat <<-'END'\n\tbody\n\tEND\n",
        ": ab\\\ncd\n",
        "[[ x == @(a|b) ]]\n",
        ": $((echo a)#b) $((echo a);#)\n",
      ]) {
        const decorated = `\0${Array.from(source).join("\0")}\0`;
        const projection = (nodes) =>
          nodes.map(({ type, field, text }) => ({
            type,
            field,
            text: text.replaceAll("\0", ""),
          }));
        assert.deepEqual(
          projection(parseNodes(parser, decorated)),
          projection(parseNodes(parser, source)),
          JSON.stringify(source),
        );
      }
    });

    test("NUL removal keeps lexical classifications and original source ranges", () => {
      for (const { source, type, spelling, start } of [
        {
          source: "\0: ab\0cd\0\n\0",
          type: "literal",
          spelling: "ab\0cd",
          start: 3,
        },
        {
          source: ": \\\0x\n",
          type: "escaped_character",
          spelling: "\\\0x",
          start: 2,
        },
        {
          source: "i\0f :; then :; fi\n",
          type: "if_keyword",
          spelling: "i\0f",
          start: 0,
        },
        {
          source: ": 'a\0b'\n",
          type: "single_quote_content",
          spelling: "a\0b",
          start: 3,
        },
        {
          source: ': "a\0b"\n',
          type: "double_quote_text",
          spelling: "a\0b",
          start: 3,
        },
        {
          source: ": $'a\0b'\n",
          type: "dollar_single_quote_text",
          spelling: "a\0b",
          start: 4,
        },
        {
          source: ": $'\\0'\n",
          type: "dollar_single_quote_escape",
          spelling: "\\0",
          start: 4,
        },
        {
          source: ": $\0name\n",
          type: "variable_name",
          spelling: "name",
          start: 4,
        },
        {
          source: ": $((1\0+2))\n",
          type: "arithmetic_number",
          spelling: "1",
          start: 5,
        },
        {
          source: ": $\0[1\0+2]\n",
          type: "arithmetic_number",
          spelling: "1",
          start: 5,
        },
        {
          source: ": a\\\0\0\nb\n",
          type: "line_continuation",
          spelling: "\\",
          start: 3,
        },
        {
          source: "#\0x\n",
          type: "comment_text",
          spelling: "x",
          start: 2,
        },
        {
          source: ": a #\0b\n: `#\0c\n`\n",
          type: "comment_text",
          spelling: "b",
          start: 6,
        },
        {
          source: "cat <<E\0ND\na\0b\nEN\0D\n",
          type: "here_document_end_text",
          spelling: "EN\0D",
          start: 15,
        },
        {
          source: "cat <<-'E\0ND'\n\0\tab\n\tE\0ND\n",
          type: "here_document_end_text",
          spelling: "E\0ND",
          start: 20,
        },
      ]) {
        const nodes = parseNodes(parser, source);
        assert.ok(
          nodes.some(
            (node) =>
              node.type === type &&
              node.text === spelling &&
              node.start === start &&
              node.end === start + Buffer.byteLength(spelling),
          ),
          JSON.stringify({ source, type, spelling, start, nodes }),
        );
      }
      const nulRunBytes = 4096;
      for (const source of [
        "\0",
        "\0".repeat(nulRunBytes),
        ": '\0'\n",
        ": \\\0",
      ]) {
        assert.equal(
          parser.parse(source, {}).status,
          0,
          JSON.stringify(source),
        );
      }
    });

    test("undecodable bytes after dollar quote escapes trigger recovery", () => {
      for (const [prefix, suffix] of [
        [": $'a\\", "b'\n"],
        ["f$'\\", "'() { :; }\n"],
        ["[[ $'\\", "' == x ]]\n"],
        [": ${x:-$'\\", "'}\n"],
      ]) {
        const source = Buffer.concat([
          Buffer.from(prefix),
          Buffer.from([0xff]),
          Buffer.from(suffix),
        ]);
        const parsed = parser.parse(source, {});
        assert.equal(parsed.status, 1, parsed.output);
      }
    });
  });
}

test("isolated UTF-16 surrogates trigger recovery while U+FFFD is ordinary text", () => {
  const parser = createParser(language);
  for (const [value, hasError] of [
    ["\ud800", true],
    ["\udfff", true],
    ["\ufffd", false],
  ]) {
    const source = `echo "a${value}b"\n`;
    assert.equal(
      parser.parse(source).rootNode.hasError,
      hasError,
      JSON.stringify(source),
    );
  }
});

test("a UTF-16 buffer boundary inside a character preserves one quoted text run", () => {
  const parser = createParser(language);
  const source = 'echo "a😀b"\n';
  const index = source.indexOf("😀");
  const root = parser.parse(source, null, { bufferSize: index + 2 }).rootNode;
  assert.equal(root.hasError, false, source);
  assert.equal(root.descendantForIndex(index).text, "a😀b", source);
});
