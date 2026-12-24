import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { grammars } from "../scripts/tree-sitter.js";
import {
  applyEdit,
  assertEditRoundTrip,
  createParser,
  parseNodes,
} from "./support/parser.js";

const cases = [
  {
    name: "ordinary argument",
    source: ": @(a|b)",
    error: true,
  },
  {
    name: "assignment value",
    source: "x=@(a|b)",
    error: true,
  },
  {
    name: "case pattern",
    source: "case a in @(a|b)) :;; esac",
    error: true,
  },
  {
    name: "case selector",
    source: "case @(a|b) in a) :;; esac",
    error: true,
  },
  {
    name: "conditional left operand",
    source: "[[ @(a|b) == a ]]",
    error: true,
  },
  {
    name: "conditional unary operand",
    source: "[[ -n @(a|b) ]]",
    error: true,
  },
  {
    name: "conditional match operand",
    source: "[[ a == @(a|b) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "conditional not-match operand",
    source: "[[ a != @(a|b) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "conditional equals operand",
    source: "[[ a = @(a|b) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "quoted pattern stays quoted",
    source: '[[ a == "@(a|b)" ]]',
    pattern: null,
  },
  {
    name: "parameter value",
    source: `: \${x:-@(a|b)}`,
    pattern: null,
  },
  {
    name: "parameter removal",
    source: `: \${x#@(a|b)}`,
    pattern: null,
  },
  {
    name: "parameter replacement",
    source: `: \${x/@(a|b)/v}`,
    pattern: null,
  },
  {
    name: "parameter replacement value",
    source: `: \${x/a/@(a|b)}`,
    pattern: null,
  },
  {
    name: "parameter value in conditional match operand",
    source: `[[ a == \${x:-@(a|b)} ]]`,
    pattern: "@(a|b)",
  },
  {
    name: "parameter value in conditional left operand",
    source: `[[ \${x:-@(a|b)} == a ]]`,
    pattern: null,
  },
  {
    name: "subscript stays unresolved",
    source: `: \${a[@(a|b)]}`,
    pattern: null,
  },
  {
    name: "adjacent function parentheses",
    source: "@() { :; }",
    pattern: null,
  },
  {
    name: "separated function parentheses",
    source: "@ () { :; }",
    pattern: null,
  },
  {
    name: "command substitution",
    source: ": $(: @(a|b))",
    error: true,
  },
  {
    name: "quoted command substitution",
    source: ': "$(: @(a|b))"',
    error: true,
  },
  {
    name: "current shell substitution",
    source: `: \${ : @(a|b); }`,
    error: true,
  },
  {
    name: "process substitution",
    source: ": <(: @(a|b))",
    error: true,
  },
  {
    name: "conditional RHS command substitution",
    source: "[[ a == $(: @(a|b)) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "conditional RHS quoted substitution",
    source: '[[ a == "$(: @(a|b))" ]]',
    pattern: "@(a|b)",
  },
  {
    name: "conditional RHS current shell substitution",
    source: `[[ a == \${ : @(a|b); } ]]`,
    pattern: "@(a|b)",
  },
  {
    name: "conditional RHS process substitution",
    source: "[[ a == <(: @(a|b)) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "regex does not enable nested extglob",
    source: "[[ a =~ $(: @(a|b)) ]]",
    error: true,
  },
  {
    name: "conditional pattern condition ends with its word",
    source: "[[ a == @(a|b) ]]; : @(a|b)",
    error: true,
  },
  {
    name: "conditional left word does not consume the enclosing pattern condition",
    source: "[[ a == $([[ x == x ]]; : @(a|b)) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "here delimiter",
    source: ": <<@(a|b)\nbody\n@(a|b)\n",
    error: true,
  },
  {
    name: "here delimiter in conditional RHS",
    source: "[[ a == $(: <<@(a|b)\nbody\n@(a|b)\n) ]]",
    pattern: "@(a|b)",
  },
  {
    name: "brace and extglob source",
    source: ": {a,@(b|c)}",
    error: true,
  },
  {
    name: "brace lookahead preserves a conditional RHS delimiter",
    source: ": {x,$([[ a == $( : <<@(a|b)\n@(a|b)\n) ]])}",
    pattern: "@(a|b)",
    brace: true,
  },
  {
    name: "arithmetic lookahead preserves a conditional RHS delimiter",
    source: ": {x,$([[ a == $(( $( : <<@(a|b)\n@(a|b)\n) )) ]])}",
    pattern: "@(a|b)",
    brace: true,
  },
  {
    name: "brace lookahead preserves disabled extglob function syntax",
    source: ": {x,$(@() { :; }; @)}",
    pattern: null,
    brace: true,
  },
];

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createParser(grammar);
    });
    after(() => {
      parser?.close();
    });
    const nodes = (source) => parseNodes(parser, source);
    test("a crossed extglob preserves the command and process substitution containing a case arm", () => {
      const body = "case x in x) printf x;; esac";
      for (const [open, kind] of [
        ["$(", "command_substitution"],
        ["<(", "process_substitution"],
      ]) {
        const word = `${open}${body})`;
        for (const prefix of ["", "@("]) {
          const source = `[[ z == ${prefix}${word} ]]\n`;
          assert.deepEqual(
            nodes(source)
              .filter(({ type }) =>
                [kind, "case_clause", "extglob_pattern"].includes(type),
              )
              .map(({ type, text }) => [type, text]),
            [
              [kind, word],
              ["case_clause", body],
            ],
            source,
          );
        }
      }
    });
    test("nested extglobs leave structural closes for enclosing groups when the lexical close is missing", () => {
      const value = `\${x-(}`;
      const inner = `+(${value})`;
      const bracket = `\${u#[+(]}`;
      const middle = `!(@(${bracket}))`;
      for (const [pattern, nested, alternatives, parameter] of [
        [`+(${inner})`, [inner], [inner, value], value],
        [
          `@(a|${middle}|b)`,
          [middle, `@(${bracket})`],
          ["a", middle, `@(${bracket})`, bracket, "b"],
          bracket,
        ],
        [`@((${inner})|b)`, [inner], [`(${inner})`, inner, value, "b"], value],
        [`+(${inner}))`, [], [`${inner})`], value],
      ]) {
        const source = `[[ z == ${pattern} ]]\n`;
        const actual = nodes(source);
        for (const [kind, expected] of [
          ["extglob_pattern", [pattern, ...nested]],
          ["extglob_alternative", alternatives],
          ["parameter_expansion", [parameter]],
        ]) {
          assert.deepEqual(
            actual.filter(({ type }) => type === kind).map(({ text }) => text),
            expected,
            source,
          );
        }
      }
    });
    test("editing a nested extglob switches between missing, structural and lexical closes", () => {
      const seed = `[[ z == +(+(\${x-(})) ]]\n`;
      assertEditRoundTrip(parser, {
        seed,
        remove: "))",
        insert: ")",
        valid: false,
      });
      assertEditRoundTrip(parser, {
        seed,
        remove: "))",
        insert: ")))",
        valid: true,
      });
    });
    test("source option commands do not change brace pattern or replacement classification", () => {
      const source = `echo {a,b} *.txt "\${x/a/&}"\n`;
      const kinds = [
        "brace_expansion",
        "pattern_star_source",
        "parameter_replacement_reference",
      ];
      for (const prefix of [
        "",
        "set -f +B\nshopt -u patsub_replacement\n",
        "set +f -B\nshopt -s patsub_replacement\n",
      ]) {
        assert.deepEqual(
          nodes(prefix + source)
            .filter(({ type }) => kinds.includes(type))
            .map(({ type, start, end, text }) => [
              type,
              start - Buffer.byteLength(prefix),
              end - Buffer.byteLength(prefix),
              text,
            ]),
          [
            ["brace_expansion", 5, 10, "{a,b}"],
            ["pattern_star_source", 11, 12, "*"],
            ["parameter_replacement_reference", 24, 25, "&"],
          ],
        );
      }
    });
    for (const { name, seed, remove, insert } of [
      {
        name: "outer quoting",
        seed: `: \${x/a/&}\n`,
        remove: `\${x/a/&}`,
        insert: `"\${x/a/&}"`,
      },
      {
        name: "local quoting",
        seed: `: "\${x/a/&}"\n`,
        remove: "&",
        insert: '"&"',
      },
      { name: "escaping", seed: `: \${x/a/&&}\n`, remove: "&&", insert: "\\&" },
      {
        name: "pattern bracket",
        seed: `: \${x/a/[&]}\n`,
        remove: "&",
        insert: "\\&",
      },
      {
        name: "range endpoint",
        seed: `: \${x/a/[a-&]}\n`,
        remove: "&",
        insert: "Z",
      },
      {
        name: "character class",
        seed: `: \${x/a/[[:a&:]]}\n`,
        remove: "&",
        insert: "b",
      },
      {
        name: "collating symbol",
        seed: `: \${x/a/[[.&.]]}\n`,
        remove: "&",
        insert: "a",
      },
      {
        name: "incomplete bracket",
        seed: `: \${x/a/[&}\n`,
        remove: "[&",
        insert: "[&]",
      },
      {
        name: "nested parameter word",
        seed: `: \${x/a/\${y:-&}}\n`,
        remove: ":-",
        insert: "/b/",
      },
      {
        name: "continued source",
        seed: `: \${x/a/\\\n&}\n`,
        remove: "\\\n",
        insert: "\\",
      },
      {
        name: "backquote decoding",
        seed: `echo \`: \${x/a/\\\\&}\`\n`,
        remove: "\\\\",
        insert: "",
      },
      {
        name: "extglob source",
        seed: `: \${x/a/@(a&|b)}\n`,
        remove: "&",
        insert: "\\&",
      },
    ]) {
      test(`replacement reference edits preserve fresh equivalence: ${name}`, () => {
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
      });
    }
    test("bracket elements and range endpoints keep their classification across word and pattern contexts", () => {
      for (const [prefix, suffix] of [
        [": ", ""],
        ["x=", ""],
        ["case x in ", ") :;; esac"],
        [': "${s#', '}"'],
        [': "${s/', '/q}"'],
        [": ${s:-", "}"],
        ["[[ x == ", " ]]"],
        ["[[ x == @(", "|q) ]]"],
      ]) {
        for (const [pattern, bracket, ranges, elements] of [
          ["[A-[:digit:]]", "[A-[:digit:]", ["A-["], []],
          ["[A-[=Z=]]", "[A-[=Z=]", ["A-["], []],
          [
            "[A-[.Z.]]",
            "[A-[.Z.]]",
            ["A-[.Z.]"],
            [["pattern_collating_symbol_source", "[.Z.]"]],
          ],
          ["[A-[:]", "[A-[:]", ["A-["], []],
          ["[A-[=]", "[A-[=]", ["A-["], []],
          ["[A-[.]", "[A-[.]", ["A-["], []],
          ["[A-[.abc]", "[A-[.abc]", ["A-["], []],
          [
            "[A-Z-[:digit:]]",
            "[A-Z-[:digit:]]",
            ["A-Z"],
            [["pattern_character_class_source", "[:digit:]"]],
          ],
          [
            "[-[:digit:]]",
            "[-[:digit:]]",
            [],
            [["pattern_character_class_source", "[:digit:]"]],
          ],
          [
            "[[.A.]-[:digit:]]",
            "[[.A.]-[:digit:]",
            ["[.A.]-["],
            [["pattern_collating_symbol_source", "[.A.]"]],
          ],
          [
            "[[:digit:]-[]",
            "[[:digit:]-[]",
            [],
            [["pattern_character_class_source", "[:digit:]"]],
          ],
          [
            "[[::]]",
            "[[::]]",
            [],
            [["pattern_character_class_source", "[::]"]],
          ],
          [
            "[[..]]",
            "[[..]]",
            [],
            [["pattern_collating_symbol_source", "[..]"]],
          ],
          [
            "[[==]]",
            "[[==]]",
            [],
            [["pattern_equivalence_class_source", "[==]"]],
          ],
          [
            "[[::]a]",
            "[[::]a]",
            [],
            [["pattern_character_class_source", "[::]"]],
          ],
          [
            "[[..]a]",
            "[[..]a]",
            [],
            [["pattern_collating_symbol_source", "[..]"]],
          ],
          [
            "[[==]a]",
            "[[==]a]",
            [],
            [["pattern_equivalence_class_source", "[==]"]],
          ],
          [
            "[A-[..]]",
            "[A-[..]]",
            ["A-[..]"],
            [["pattern_collating_symbol_source", "[..]"]],
          ],
          [
            "[[..]-Z]",
            "[[..]-Z]",
            ["[..]-Z"],
            [["pattern_collating_symbol_source", "[..]"]],
          ],
          ["[A-[::]]", "[A-[::]", ["A-["], []],
          ["[A-[==]]", "[A-[==]", ["A-["], []],
          [
            "[[:\\\n:]]",
            "[[:\\\n:]]",
            [],
            [["pattern_character_class_source", "[:\\\n:]"]],
          ],
          [
            "[[.\\\n.]]",
            "[[.\\\n.]]",
            [],
            [["pattern_collating_symbol_source", "[.\\\n.]"]],
          ],
          [
            "[[=\\\n=]]",
            "[[=\\\n=]]",
            [],
            [["pattern_equivalence_class_source", "[=\\\n=]"]],
          ],
        ]) {
          const source = `${prefix}${pattern}${suffix}\necho AFTER\n`;
          const actual = nodes(source);
          for (const [type, expected] of [
            ["pattern_bracket_source", [bracket]],
            ["pattern_bracket_range_source", ranges],
          ]) {
            assert.deepEqual(
              actual
                .filter((node) => node.type === type)
                .map(({ text }) => text),
              expected,
              `${type}: ${source}`,
            );
          }
          const specials = actual.filter(({ type }) =>
            [
              "pattern_character_class_source",
              "pattern_collating_symbol_source",
              "pattern_equivalence_class_source",
            ].includes(type),
          );
          assert.deepEqual(
            specials.map(({ type, text }) => [type, text]),
            elements,
            source,
          );
          for (const element of specials) {
            if (!["[::]", "[..]", "[==]"].includes(element.text)) continue;
            assert.equal(
              actual.some(
                ({ field, start, end }) =>
                  ["content", "value"].includes(field) &&
                  start >= element.start &&
                  end <= element.end,
              ),
              false,
              source,
            );
          }
        }
      }
    });

    test("bracket element and range edits invalidate boundaries within their source contexts", () => {
      const incompleteCollatingElements = 128;
      for (const part of [
        "[A-[.abc][A-[.def]",
        '[A-[.abc]"q"[A-[.def]',
        `[A-[.abc]\${s:-[A-[.Z.]]}[A-[.def]`,
        "[A-[.abc]$(printf %s [A-[.Z.]])[A-[.def]",
        "[A-[.abc]`printf %s [A-[.Z.]]`[A-[.def]",
        "[A-[.abc]\\\n[A-[.def]",
        "[A-[.abc]\0[A-[.def]",
        "[A-[.あいう][A-[.def]",
        `"\${s#[A-[.abc]/[A-[.def]}"`,
        `${"[A-[.abc]".repeat(incompleteCollatingElements)}[A-[.def]`,
      ]) {
        const seed = `: ${part}\necho AFTER\n`;
        assertEditRoundTrip(parser, {
          seed,
          remove: "def",
          insert: "Z.]",
          valid: true,
        });
      }
      for (const [seed, remove, insert, valid] of [
        [": [A-[:digit:]]\n", ":digit:", ".Z.", true],
        [": [A-[.Z.]A-[.abc]\n", "Z.", "Z", true],
        [": [A-[.abc]\n", "]", "", true],
        [': [A-[.abc]"q"[A-[.abc]\n', '"q"', '"q', false],
        ["[[ x == [A-[.abc] ]]\n", " ]]", "", false],
        ["[[ x == @(@([A-[.abc]|q)|r) ]]\n", "abc", "Z.]", true],
        [": [[.a.]]\necho AFTER\n", "a", "", true],
        [": [[::]]\necho AFTER\n", "::", ":alpha:", true],
        [": [[==]]\necho AFTER\n", "==", "=a=", true],
        [": [A-[.Z.]]\necho AFTER\n", "Z", "", true],
        [": [A-[..]]\necho AFTER\n", "..]", ".]", true],
        [": [[::]]\necho AFTER\n", "::]", ":]", true],
        [": [[==]]\necho AFTER\n", "==]", "=]", true],
        [": [[..]]\necho AFTER\n", "..", ".\\\n.", true],
        [": [[::]]\necho AFTER\n", "::", ":\\\n:", true],
        [": [[==]]\necho AFTER\n", "==", "=\\\n=", true],
        [": [A-[.missing][A-[..]][A-[.tail]\necho AFTER\n", "..", ".Z.", true],
        [": [A-[..]][A-[.missing][A-[..]]\necho AFTER\n", "..]", ".]", true],
        [": [[.あ.]]\necho AFTER\n", "あ", "", true],
        [`: "\${s#[A-[..]]}"\necho AFTER\n`, "..", ".Z.", true],
        ["x=[[::]]\necho AFTER\n", "::", ":alpha:", true],
        [": [[:]]\necho AFTER\n", "[:", "[::", true],
        [": [[.]]\necho AFTER\n", "[.", "[..", true],
        [": [[=]]\necho AFTER\n", "[=", "[==", true],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("declaration and coprocess argument braces follow the assignment context", () => {
      for (const command of [
        "alias",
        "declare",
        "typeset",
        "export",
        "readonly",
        "local",
        "coproc worker",
        "coproc worker declare",
      ]) {
        for (const [argument, braces] of [
          ["x[{0,1}]={a,b}", ["{0,1}", "{a,b}"]],
          ["x[{0,1}]=({a,b} [2]={c,d})", ["{a,b}"]],
          [`x=\${v:-{a,b}}`, []],
          ["x[$(echo {0,1})]={a,b}", ["{0,1}", "{a,b}"]],
          ["x=$(y={a,b}; echo $y) z={c,d}", ["{c,d}"]],
        ]) {
          const source = `${command} ${argument}\nafter={e,f}\n`;
          assert.deepEqual(
            nodes(source)
              .filter(({ type }) => type === "brace_expansion")
              .map(({ text }) => text),
            braces,
            source,
          );
        }
      }
    });

    test("declaration and coprocess braces follow edits to command names values and subscript boundaries", () => {
      for (const [seed, remove, insert, valid] of [
        ["declare x={a,b}\n", "declare", "printf", true],
        ["declare x={a,b}\n", ",", "", true],
        ["declare x={a,b}\n", "{a,b}", '"{a,b}"', true],
        ["declare x[{0,1}]=v\n", "{0,1}", "0", true],
        ["declare x[{0,1}]=v\n", "v", "({a,b})", true],
        ["declare x[{0,1}]=v\n", "{0,1}]=v", "{0]=a,1]=b}", true],
        ["declare x={a,b}\necho AFTER\n", "{a,b}", `\${bad!word}`, false],
        ["coproc worker x={a,b}\n", "coproc worker ", "", true],
        ["coproc worker x={a,b}\n", "worker", "declare", true],
        ["coproc worker x={a,b}\n", "worker", "worker tail", true],
        ["coproc worker x={a,b}\n", "worker", "worker >out", true],
        ["coproc worker x={a,b}\n", "{a,b}", '"{a,b}"', true],
        ["coproc worker x[{0,1}]=v z=(one)\n", "{0,1}]=v", "{0]=a,1]=b}", true],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("brace suppression follows edits across the parameter syntax boundary", () => {
      const seed = `echo BEFORE\n: \${x:-{a}{b,c}}{d,e}\necho AFTER\n`;
      for (const [remove, insert, valid] of [
        ["{a}", "a}", true],
        ["{a}", "\\{a}", true],
        ["{a}", '"{a"}', true],
        ["{a}", "{あ}\\\n", true],
        ["}{d,e}", "{d,e}", true],
        [`\${x:-`, `\${:`, false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
      assertEditRoundTrip(parser, {
        seed: `: {L,\${x:-{a}<(:){b,c}}}{d,e}\necho AFTER\n`,
        remove: "<(:)",
        insert: "<(:",
        valid: false,
      });
      assertEditRoundTrip(parser, {
        seed: `: {L,\${x:-{a}\${y:-a b}{b,c}}}{d,e}\n`,
        remove: `\${y:-a b}`,
        insert: `\${y:-{a b}}`,
        valid: true,
      });
    });

    test("parameter brace suppression stays local across words and nested substitutions", () => {
      for (const [prefix, suffix] of [
        [": ", ""],
        ["declare v=", ""],
        ["echo $(: ", ")"],
        ['echo "$(: ', ')"'],
      ]) {
        for (const [part, innerBraces] of [
          [`\${y:-{z}}`, []],
          [`\${y:-a b}`, []],
          [`\${y:-a|b}`, []],
          [`\${y:-\${z:-{a b}}}`, []],
          ["$((1 + 2))", []],
          ["$(printf '%s' {i,j})", ["{i,j}"]],
          ["`printf '%s' {i,j}`", ["{i,j}"]],
          ["<(printf '%s' {i,j})", ["{i,j}"]],
          [`\${ printf '%s' {i,j}; }`, ["{i,j}"]],
        ]) {
          const source = `${prefix}\${x:-{あ}\\\n${part}{b,c}}{d,e}${suffix}\n: {f,g}\n`;
          assert.deepEqual(
            nodes(source)
              .filter(({ type }) => type === "brace_expansion")
              .map(({ text }) => text),
            [...innerBraces, "{d,e}", "{f,g}"],
            source,
          );
        }
      }
    });

    test("declaration braces preserve logical source inside coprocesses and substitutions", () => {
      for (const [prefix, suffix] of [
        ["", ""],
        ["coproc ", ""],
        ["coproc worker ", ""],
        ["echo $(", ")"],
        ["echo `", "`"],
        ['echo "$(', ')"'],
      ]) {
        const source = `${prefix}de\\\nclare x[{0,1}]={あ,\\\nい\0}${suffix}\n`;
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          ["{0,1}", "{あ,\\\nい\0}"],
          source,
        );
      }
    });

    test("array element tilde classification changes with assignment context and repairs", () => {
      for (const [seed, remove, insert, valid] of [
        ["a=(x=~:~)\n", "x", "[0]", true],
        ["a=(x=one:~)\n", "x=one:", "", true],
        ["a=([0]+=~)\n", "[0]", "x", true],
        ["a=(x=~)\n", "x=", "x=\\\n", true],
        ["a=(x=one:~)\n", "one", '"one"', true],
        ["a=(x=~)\n", "~", `\${v:-~}`, true],
        ["a=(x=~)\n", "~", "$(printf x=~)", true],
        ["a=(x=~)\n", "x=", "x={a,b}", true],
        ["a=(x=~)\necho AFTER\n", ")", "", false],
        ["a=([0]=~)\necho AFTER\n", "~", '"', false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("subscripted argument tilde positions follow edits to word boundaries and repair", () => {
      for (const [seed, remove, insert, valid] of [
        ["echo x[$(printf 0)]=~:~\necho AFTER\n", "]", "", true],
        ["echo x[0]=~:~\necho AFTER\n", "[0]", "", true],
        ["echo x[0]=~:~\necho AFTER\n", "[0]", "[1 + 2]", true],
        ['echo x["a b"]=~\necho AFTER\n', '"a b"', "a b", true],
        ["echo x[$(printf 0)]=~\necho AFTER\n", ")", "", false],
        ["echo x[0]=~\necho AFTER\n", "=", "", true],
        ["echo x[0]=~\necho AFTER\n", "=", "=\\\n", true],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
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

    test("literal words preserve structure when edited into quotes, expansions and patterns", () => {
      const replacements = [
        { insert: 'a"aa"a', type: "double_quoted", text: '"aa"' },
        { insert: `aa\${x}a`, type: "parameter_expansion", text: `\${x}` },
        { insert: "a{b,c}d", type: "brace_expansion", text: "{b,c}" },
        { insert: "a[bc]d", type: "pattern_bracket_source", text: "[bc]" },
        { insert: "a<(:)d", type: "process_substitution", text: "<(:)" },
        { insert: "a$[1+2]d", type: "arithmetic_expansion", text: "$[1+2]" },
        { insert: "~user", type: "tilde_expansion", text: "~user" },
      ];
      for (const seed of ["aaaa\n", "echo aaaa\n"]) {
        for (const { insert, type, text } of replacements) {
          assert.deepEqual(
            nodes(seed.replace("aaaa", insert))
              .filter((node) => node.type === type)
              .map((node) => node.text),
            [text],
            insert,
          );
          assertEditRoundTrip(parser, {
            seed,
            remove: "aaaa",
            insert,
            valid: true,
          });
        }
      }
    });
    test("arithmetic hashes preserve fresh trees through operator and newline edits", () => {
      for (const seed of [
        "echo $(( 1 # c\n + 2 ))\n",
        "echo $[ 1 # c\n + 2 ]\n",
        "(( 1 # c\n + 2 ))\n",
      ]) {
        for (const [remove, insert] of [
          ["#", "+"],
          ["c\n", "c"],
        ]) {
          assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
        }
      }
      assertEditRoundTrip(parser, {
        seed: "echo $(( 1 + $(printf 2 # c\n) ))\n",
        remove: "c\n",
        insert: "c",
        valid: false,
      });
    });

    test("the command close leaves the next parenthesis in double-quoted text", () => {
      const seed = ': "$((printf ok) # (\n))"\n';
      assert.deepEqual(
        nodes(seed)
          .filter(({ type }) =>
            ["command_substitution", "comment", "double_quote_text"].includes(
              type,
            ),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["command_substitution", "$((printf ok) # (\n)"],
          ["comment", "# ("],
          ["double_quote_text", ")"],
        ],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: '))"',
        insert: ')"',
        valid: true,
      });
    });

    test("a substitution in a parameter value keeps its command comment across quote contexts", () => {
      const command = "$((printf ok) # )\n)";
      const parameter = `\${x:-${command}}`;
      for (const word of [parameter, `"${parameter}"`]) {
        assert.deepEqual(
          nodes(`: ${word}\n`)
            .filter(({ type }) =>
              [
                "parameter_expansion",
                "command_substitution",
                "comment",
              ].includes(type),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["parameter_expansion", parameter],
            ["command_substitution", command],
            ["comment", "# )"],
          ],
          word,
        );
      }
    });

    for (const [name, spelling, replacement] of [
      ["a blank between quotes", '"x"', '" x "'],
      ["an unclosed backquote", "`x`", "`x"],
      ["an unclosed parameter", `\${x}`, `\${x`],
    ]) {
      test(`${name} in a command comment leaves the substitution intact`, () => {
        assertEditRoundTrip(parser, {
          seed: `: "$((:) # )${spelling}\n)"\n`,
          remove: spelling,
          insert: replacement,
          valid: true,
        });
      });
    }

    for (const [opener, kind] of [
      ["$(", "command_substitution"],
      ["<(", "process_substitution"],
      [">(", "process_substitution"],
    ]) {
      test(`${opener} retains the subshell and closes after the complete command body`, () => {
        for (const [subshell, suffix] of [
          ["(case x in x) :;; esac)", "; :"],
          ["(a[(]+1)", ""],
          ["(a[)]+1)", ""],
          ["(:)", " # )\n"],
          ["(:)", `; : \${x-(}`],
          ["(:)", `; : \${x:0:)}`],
          ["(:)", "; : $[1)]"],
        ]) {
          const body = subshell + suffix;
          const substitution = `${opener}${body})`;
          assert.deepEqual(
            nodes(`: ${substitution} tail\n`)
              .filter(({ type }) =>
                [kind, "command_substitution_body", "subshell"].includes(type),
              )
              .map(({ type, text }) => [type, text]),
            [
              [kind, substitution],
              ["command_substitution_body", body],
              ["subshell", subshell],
            ],
            substitution,
          );
        }
      });

      test(`${opener} preserves a nested process substitution containing a parameter parenthesis`, () => {
        const parameter = `\${x-(}`;
        const inner = `<(: ${parameter})`;
        const outer = `${opener}(:); : ${inner})`;
        assert.deepEqual(
          nodes(`: ${outer}\n`)
            .filter(({ type }) =>
              [kind, "process_substitution", "parameter_expansion"].includes(
                type,
              ),
            )
            .map(({ type, text }) => [type, text]),
          [
            [kind, outer],
            ["process_substitution", inner],
            ["parameter_expansion", parameter],
          ],
          outer,
        );
      });

      test(`${opener} still requires a closing parenthesis and a command after &&`, () => {
        const seed = `: ${opener}(:); : \${x-)} && :)\n`;
        for (const [remove, insert] of [
          [")\n", "\n"],
          ["&& :", "&&"],
        ]) {
          assertEditRoundTrip(parser, { seed, remove, insert, valid: false });
        }
      });
    }

    test("repeated arithmetic signs keep their boundaries across contexts and logical layout", () => {
      for (const [expression, operators] of [
        ["++1", ["+", "+"]],
        ["--(x)", ["-", "-"]],
        ["+++x", ["+", "++"]],
        ["1++1", ["+", "+"]],
        ["x++++1", ["++", "+", "+"]],
        ["++ x", ["++"]],
        ["++\nx", ["++"]],
        ["++\\\n1", ["+", "+"]],
        ["+\\\n+x", ["++"]],
        ["+\0+1", ["+", "+"]],
        ["++$x", ["++"]],
        ["1++x", ["++"]],
      ]) {
        for (const source of [
          `: $(( ${expression} ))\n`,
          `: $[${expression}]\n`,
          `(( ${expression} ))\n`,
          `: "\${a[${expression}]}"\n`,
          `: "\${x: ${expression}}"\n`,
          `for (( ${expression};0; )); do :; done\n`,
        ]) {
          assert.deepEqual(
            nodes(source)
              .filter(
                ({ type }) =>
                  type === "arithmetic_operator" ||
                  type === "arithmetic_candidate_operator",
              )
              .map(({ text }) =>
                text.replaceAll("\\\n", "").replaceAll("\0", ""),
              ),
            operators,
            JSON.stringify(source),
          );
        }
      }
    });

    test("arithmetic sign edits switch between unary updates and source without stale structure", () => {
      for (const [remove, insert] of [
        ["++1", "++x"],
        ["++x", "++(x)"],
        ["++x", "+++x"],
        ["++1", "++$x"],
        ["1++1", "1++x"],
        ["x+++1", "1+++1"],
        ["++1", "++"],
      ]) {
        for (const seed of [
          `: $(( ${remove} ))\necho after\n`,
          `: "\${a[${remove}]}"\necho after\n`,
        ]) {
          assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
        }
      }
    });

    test("arithmetic layout is only space, tab, and newline", () => {
      for (const [blank, structured] of [
        [" ", true],
        ["\t", true],
        ["\n", true],
        ["\v", false],
        ["\f", false],
        ["\r", false],
      ]) {
        for (const source of [
          `: $((1${blank}+ 2))\n`,
          `: $[1${blank}+ 2]\n`,
          `((1${blank}+ 2))\n`,
          `: \${a[1${blank}+ 2]}\n`,
        ]) {
          const types = nodes(source).map(({ type }) => type);
          assert.equal(
            types.includes("arithmetic_binary_expression") ||
              types.includes("arithmetic_candidate_binary_expression"),
            structured,
            JSON.stringify(source),
          );
          assert.equal(
            types.includes("arithmetic_source_expression") ||
              types.includes("arithmetic_candidate_source_expression"),
            !structured,
            JSON.stringify(source),
          );
        }
      }
    });

    test("hexadecimal prefixes are numbers across arithmetic contexts", () => {
      for (const [prefix, suffix, kind] of [
        [": $((", "))\n", "arithmetic"],
        [": $[", "]\n", "arithmetic"],
        ["((", "))\n", "arithmetic"],
        ["for ((", "; 0; )); do :; done\n", "arithmetic"],
        [": ${s:", "}\n", "arithmetic"],
        [": ${s:1:", "}\n", "arithmetic"],
        [": ${a[", "]}\n", "arithmetic_candidate"],
        ["a[", "]=value\n", "arithmetic_candidate"],
        [": $((a[", "]))\n", "arithmetic_candidate"],
      ]) {
        for (const { expression, expected } of [
          { expression: "0x+0X", expected: ["0x", "0X"] },
          {
            expression: "0\\\nx+0\\\nX",
            expected: ["0\\\nx", "0\\\nX"],
          },
        ]) {
          const seed = prefix + expression + suffix;
          const actual = nodes(seed).filter(
            ({ start, end }) =>
              start >= Buffer.byteLength(prefix) &&
              end <= Buffer.byteLength(prefix + expression),
          );
          assert.deepEqual(
            actual
              .filter(({ type }) => type === `${kind}_number`)
              .map(({ text }) => text),
            expected,
            seed,
          );
          assert.deepEqual(
            actual
              .filter(({ type }) => type === `${kind}_binary_expression`)
              .map(({ text }) => text),
            [expression],
            seed,
          );
          assertEditRoundTrip(parser, {
            seed,
            remove: expression,
            insert: "0x$y+0Xg",
            valid: true,
          });
        }
      }
    });

    test("invalid arithmetic constants stay in one fragment up to quotes escapes and expansions", () => {
      for (const [expression, fragment] of [
        ["1@2", "1@2"],
        ["10#12#3", "10#12#3"],
        ["12##3", "12##3"],
        ["64#@#3", "64#@#3"],
        ["1a#2", "1a#2"],
        ["1@\\\n2$y", "1@\\\n2"],
        ["0xg", "0xg"],
        ["0XG", "0XG"],
        ["0x$y", "0x"],
        ["0X$y", "0X"],
        ["0x$(printf f)", "0x"],
        ["0x`printf f`", "0x"],
        ['0x"f"', "0x"],
        ["0x'f'", "0x"],
        ["0x\\f", "0x"],
        ["0x\\\n$y", "0x"],
      ]) {
        for (const [prefix, suffix, type] of [
          [": $((", "))\n", "arithmetic_source_fragment"],
          [": ${a[", "]}\n", "subscript_text"],
        ]) {
          const source = prefix + expression + suffix;
          const actual = nodes(source);
          assert.deepEqual(
            actual.filter((node) => node.type === type).map(({ text }) => text),
            [fragment],
            source,
          );
          assert.ok(
            !actual.some(({ type }) =>
              ["arithmetic_number", "arithmetic_candidate_number"].includes(
                type,
              ),
            ),
            source,
          );
        }
      }
    });

    for (const [expression, parameter] of [
      [`\${x:-(1} + 2 )`, `\${x:-(1}`],
      [`\${x:-((1} + 2 ))`, `\${x:-((1}`],
      [`( \${x:-1)} + 2`, `\${x:-1)}`],
      [`\${x:-\${y:-(1}} + 2 )`, `\${x:-\${y:-(1}}`],
      [`\${x:-$[(1]} + 2 )`, `\${x:-$[(1]}`],
      [`$[\${x:-(1}] + 2 )`, `\${x:-(1}`],
      [`\${x#z(} + 2 )`, `\${x#z(}`],
      [`\${x%z(} + 2 )`, `\${x%z(}`],
      [`\${x/z/(} + 2 )`, `\${x/z/(}`],
      [`\${a[(1]} + 2 )`, `\${a[(1]}`],
      [`( \${a[1)]} + 2`, `\${a[1)]}`],
      [`\${x:-(1$((0))} + 2 )`, `\${x:-(1$((0))}`],
      [
        `\${x:-(1$(( \${y:-(0} + 1 )))} + 2 )`,
        `\${x:-(1$(( \${y:-(0} + 1 )))}`,
      ],
      [`\${x:-(1$(printf '')} + 2 )`, `\${x:-(1$(printf '')}`],
    ]) {
      test(`parameter parentheses determine the arithmetic end in ${expression}`, () => {
        const expansion = `$(( ${expression}))`;
        const actual = nodes(`: "${expansion}"\necho after\n`);
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_expansion")?.text,
          expansion,
        );
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_source_expression")
            ?.text,
          expression,
        );
        assert.equal(
          actual.find(({ type }) => type === "parameter_expansion")?.text,
          parameter,
        );
        assert.equal(
          actual.filter(({ type }) => type === "simple_command").at(-1)?.text,
          "echo after",
        );
      });
    }

    test("crossing arithmetic boundaries retain raw ranges through logical source views", () => {
      const expansion = `$(( \${x:-(あ\\\n1} + 2 )))`;
      for (const source of [
        `: "${expansion}"\necho after\n`,
        `: \`${expansion}\`\necho after\n`,
        `cat <<E\n${expansion}\nE\necho after\n`,
      ]) {
        const actual = nodes(source);
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_expansion")?.text,
          expansion,
        );
        assertEditRoundTrip(parser, {
          seed: source,
          remove: "あ",
          insert: "い",
          valid: true,
        });
      }
    });

    test("protected and balanced parentheses in expansions preserve arithmetic operators", () => {
      for (const operand of [
        `\${x:-(1+2)}`,
        `\${x:-"("}`,
        `\${x:-\\(}`,
        `\${x:-$(printf '(')}`,
        `\${x:-\`printf '('\`}`,
        `\${x:-"\${y:-(1}"}`,
        "$[(1+2)]",
        '$["("]',
        "$[\\(]",
        "$[$(printf '(')]",
        '$["$[(1]"]',
      ]) {
        const expansion = `$(( ${operand} + 2 ))`;
        const actual = nodes(`: "${expansion})"\n`);
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_expansion")?.text,
          expansion,
        );
        assert.equal(
          actual.find(({ type }) => type === "arithmetic_binary_expression")
            ?.text,
          `${operand} + 2`,
        );
        assert.equal(
          actual.filter(({ type }) => type === "double_quote_text").at(-1)
            ?.text,
          ")",
        );
      }
    });

    test("bracket arithmetic shares parentheses with its enclosing expansion and command", () => {
      const expression = "$p $[(1$q] + 2 )";
      const expansion = `$(( ${expression} ))`;
      const command = `(( n = ${expression} ))`;
      const actual = nodes(
        `p='(' q=')'; echo ${expansion}\n${command}; echo $n\n`,
      );
      assert.deepEqual(
        actual
          .filter(
            ({ type }) =>
              type === "arithmetic_expansion" || type === "arithmetic_command",
          )
          .map(({ type, text }) => [type, text]),
        [
          ["arithmetic_expansion", expansion],
          ["arithmetic_expansion", "$[(1$q]"],
          ["arithmetic_command", command],
          ["arithmetic_expansion", "$[(1$q]"],
        ],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_source_fragment")
          .map(({ text }) => text),
        ["(", ")", "(", ")"],
      );
    });

    test("bracket arithmetic carries parenthesis depth across subscripts and for fields", () => {
      const seed = "for (( i=$[a[(0]]; i<1; i++ ) )); do :; done\n";
      const actual = nodes(
        `${seed}for (( (i=0; $[i)]; i++ )); do :; done\n(( a[$[(0]]=0 )))\n`,
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_source_expression")
          .map(({ field, text }) => [field, text]),
        [
          ["initializer", "i=$[a[(0]]"],
          ["update", "i++ )"],
          ["initializer", "(i=0"],
          ["condition", "$[i)]"],
          ["expression", "i)"],
          ["expression", "a[$[(0]]=0 )"],
          ["expression", "(0"],
        ],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: " ) ))",
        insert: " ))",
        valid: false,
      });
      assert.equal(
        parser.parse("for (( a[$[(0]]=0; 0; i++ )); do :; done\n", {}).status,
        1,
      );
    });

    test("bracket arithmetic preserves the subshell when the arithmetic close no longer matches", () => {
      const candidate = "$(( $[(1] + 2 ))";
      const actual = nodes(`: ${candidate}\necho after\n`);
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "command_substitution",
              "subshell",
              "arithmetic_expansion",
            ].includes(type),
          )
          .map(({ text }) => text),
        [candidate, "( $[(1] + 2 )", "$[(1]"],
      );
      assertEditRoundTrip(parser, {
        seed: ": $(( $[(1] + 2 )))\necho after\n",
        remove: ")))",
        insert: "))",
        valid: true,
      });
    });

    test("nested parentheses select the outer substitution without moving its close", () => {
      const opening = `$(: \${x:-(})`;
      const closing = `$(: \${x:-)})`;
      for (const [suffix, expected] of [
        [opening, "command_substitution"],
        [closing, "command_substitution"],
        [`\`: \${x:-)}\``, "command_substitution"],
        ['`: # ( "\n:`', "command_substitution"],
        ['`: # " (\n:`', "arithmetic_expansion"],
        [`\${ : \${x:-(}; }`, "command_substitution"],
        [`\${| : \${x:-)}; }`, "command_substitution"],
        [`\${x:-$(: \${y:-)})}`, "command_substitution"],
        [`$(: \${x:-()})`, "arithmetic_expansion"],
        [opening + closing, "arithmetic_expansion"],
        [closing + opening, "command_substitution"],
        ["$(: \\))", "arithmetic_expansion"],
        ["`: '('`", "arithmetic_expansion"],
        ['"$(: ")")"', "arithmetic_expansion"],
        ['$(: "$( : ")" )")', "arithmetic_expansion"],
      ]) {
        const group = `(probe${suffix})`;
        const candidate = `$(${group})`;
        const source = `: "${candidate})"\n`;
        const actual = nodes(source);
        assert.equal(
          actual.find(({ text }) => text === candidate)?.type,
          expected,
          source,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "subshell")
            .map(({ text }) => text),
          expected === "command_substitution" ? [group] : [],
          source,
        );
        assert.equal(
          actual.filter(({ type }) => type === "double_quote_text").at(-1)
            ?.text,
          ")",
          source,
        );
      }
    });

    test("only reconstructed commands discard comments and optional case openers during arithmetic selection", () => {
      for (const [body, rendered, original] of [
        [": # )\n", "arithmetic_expansion", "command_substitution"],
        [
          "case x in (x) :;; esac",
          "command_substitution",
          "arithmetic_expansion",
        ],
      ]) {
        const nested = `$(${body})`;
        const backquote = `\`${body}\``;
        const candidate = `$((probe${nested}))`;
        const raw = `$((probe${backquote}))`;
        for (const [source, outer, inner, expected] of [
          [`: "${candidate}"`, candidate, nested, rendered],
          [`: "${raw}"`, raw, backquote, original],
          [`cat <<E\n${candidate}\nE\n`, candidate, nested, original],
          [`cat <<E\n$(echo "${candidate}")\nE\n`, candidate, nested, rendered],
        ]) {
          const actual = nodes(source);
          assert.ok(
            actual.some(
              ({ type, text }) => type === expected && text === outer,
            ),
            source,
          );
          const nestedType =
            inner === backquote
              ? "backquote_substitution"
              : "command_substitution";
          assert.ok(
            actual.some(
              ({ type, text }) => type === nestedType && text === inner,
            ),
            source,
          );
        }
      }
    });

    test("only the ambiguous dollar opener can switch to a subshell", () => {
      const expression = `probe$(: \${x:-)})`;
      for (const [source, expected] of [
        [`: $((${expression}))`, "command_substitution"],
        [`: $[${expression}]`, "arithmetic_expansion"],
        [`((${expression}))`, "arithmetic_command"],
        [`for ((${expression};0;)); do :; done`, "arithmetic_for_clause"],
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) =>
              [
                "command_substitution",
                "arithmetic_expansion",
                "arithmetic_command",
                "arithmetic_for_clause",
              ].includes(type),
            )
            .map(({ type }) => type),
          [expected, "command_substitution"],
          source,
        );
      }
    });

    test("balancing a nested parameter changes a subshell substitution to arithmetic and back", () => {
      assertEditRoundTrip(parser, {
        seed: `: "$((probe$(: \${x:-)})))"\necho after\n`,
        remove: `\${x:-)}`,
        insert: `\${x:-()}`,
        valid: true,
      });
    });

    test("crossing arithmetic command and for fields retain their boundaries", () => {
      const actual = nodes(
        `(( \${x:-(1} + 2 )))\nfor (( i=\${x:-(1} + 2 ); i<4; i++ )); do :; done\necho after\n`,
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_source_expression")
          .map(({ field, text }) => [field, text]),
        [
          ["expression", `\${x:-(1} + 2 )`],
          ["initializer", `i=\${x:-(1} + 2 )`],
        ],
      );
      assert.deepEqual(
        actual
          .filter(({ field }) => field === "condition" || field === "update")
          .map(({ field, text }) => [field, text]),
        [
          ["condition", "i<4"],
          ["update", "i++"],
        ],
      );
      assert.equal(
        actual.filter(({ type }) => type === "simple_command").at(-1)?.text,
        "echo after",
      );
    });

    test("parameter parentheses carried across for fields and subscripts keep the header close", () => {
      const actual = nodes(
        `for (( \${x:-(i}=0; i<1; i++ ))); do :; done\nfor (( (i=0; \${x:-i)}; i++ )); do :; done\n(( a[\${x:-(0}]=0 ))); echo $(( a[\${x:-(0}] + 1 )))\n`,
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_source_expression")
          .map(({ field, text }) => [field, text]),
        [
          ["initializer", `\${x:-(i}=0`],
          ["update", "i++ )"],
          ["initializer", "(i=0"],
          ["condition", `\${x:-i)}`],
          ["expression", `a[\${x:-(0}]=0 )`],
          ["expression", `a[\${x:-(0}] + 1 )`],
        ],
      );
      assert.deepEqual(
        nodes(
          `for (( \${x?(}; 0; \${x:-1)} )); do :; done\nfor (( (i=0; \${x:-i)} + (1; 1) )); do :; done\n`,
        )
          .filter(({ type }) => type === "arithmetic_source_expression")
          .map(({ field, text }) => [field, text]),
        [
          ["initializer", `\${x?(}`],
          ["update", `\${x:-1)} `],
          ["initializer", "(i=0"],
          ["condition", `\${x:-i)} + (1`],
          ["update", "1)"],
        ],
      );
      assert.equal(
        parser.parse(
          `cat <<$(for (( (i=0; \${x:-i)}; i++ )); do :; done)\n`,
          {},
        ).status,
        0,
      );
      assert.deepEqual(
        nodes(`: \${x:a[\${y:-(0}]:1}\n`)
          .filter(({ type }) => type === "arithmetic_array_reference")
          .map(({ text }) => text),
        [`a[\${y:-(0}]`],
      );
      for (const source of [
        `for (( \${x:-(i}=0; i<1; i++ )); do :; done\n`,
        `for (( \${x:-(i}=0; i<1; i++ )) ); do :; done\n`,
        `for (( a[\${x:-(0}]=0; i<1; i++ )); do :; done\n`,
        `(( a[\${x:-(0}]=0 )) )\n`,
        `for (( 1; (0; \${x:-1)} ))); do :; done\n`,
      ])
        assert.equal(parser.parse(source, {}).status, 1, source);
    });

    test("Bash arithmetic rejection does not discard ordinary source structure", () => {
      const source = `x=1; printf '%s\\n' $(( \${x:-)} + 2 ))\necho after\n`;
      const actual = nodes(source);
      assert.equal(
        actual.find(({ type }) => type === "parameter_expansion")?.text,
        `\${x:-)}`,
      );
      assert.equal(
        actual.filter(({ type }) => type === "simple_command").at(-1)?.text,
        "echo after",
      );
    });

    test("parameter parentheses retain their fields at EOF and before a newline", () => {
      for (const [parameter, field, part, text, atEof] of [
        [
          `\${x[(]}`,
          "subscript",
          "array_subscript",
          "[(]",
          "arithmetic_expansion",
        ],
        [
          `\${x:0:(}`,
          "length",
          "substring_source",
          "(",
          "arithmetic_expansion",
        ],
        [
          `\${x[)]}`,
          "subscript",
          "array_subscript",
          "[)]",
          "command_substitution",
        ],
      ]) {
        const expansion = `$(( ${parameter} ))`;
        for (const [end, kind] of [
          ["", atEof],
          ["\n", "command_substitution"],
        ]) {
          const source = `: ${expansion}${end}`;
          assert.deepEqual(
            nodes(source)
              .filter(
                (node) =>
                  node.type === kind ||
                  node.type === "parameter_expansion" ||
                  node.field === field,
              )
              .map((node) => [node.type, node.text]),
            [
              [kind, expansion],
              ["parameter_expansion", parameter],
              [part, text],
            ],
            source,
          );
        }
      }
      assertEditRoundTrip(parser, {
        seed: `: $(( \${x[(]} ))\n`,
        remove: "\n",
        insert: "",
        valid: true,
      });
    });

    for (const [field, child, opening, closing] of [
      ["word", "parameter_word", `\${x:-(}`, `\${x:-)}`],
      ["pattern", "parameter_pattern", `\${x#(}`, `\${x#)}`],
      ["replacement", "parameter_word", `\${x/a/(}`, `\${x/a/)}`],
    ]) {
      test(`parentheses in the parameter ${field} preserve the substitution candidate's close`, () => {
        for (const [parameter, parenthesis] of [
          [opening, "("],
          [closing, ")"],
        ]) {
          const substitution = `$((printf ok); : ${parameter})`;
          const actual = nodes(`printf "<%s>\\n" ${substitution}\n`);
          assert.deepEqual(
            actual
              .filter(
                (node) =>
                  node.type === "command_substitution" ||
                  node.type === "parameter_expansion" ||
                  node.field === field,
              )
              .map(({ type, field, text }) => [type, field, text]),
            [
              ["command_substitution", undefined, substitution],
              ["parameter_expansion", undefined, parameter],
              [child, field, parenthesis],
            ],
            parameter,
          );
        }
      });
    }

    test("single quotes expose substitutions in arithmetic fields and retain text in subscripts", () => {
      for (const [prefix, suffix, expected] of [
        [": $((", "))", "command_substitution"],
        [": $[", "]", "command_substitution"],
        ["((", "))", "command_substitution"],
        ["for ((", "; 0; )); do :; done", "command_substitution"],
        [": ${x:", "}", "command_substitution"],
        [": ${x:1:", "}", "command_substitution"],
        [": $((a[", "]))", "single_quote_content"],
        [": ${a[", "]}", "single_quote_content"],
      ]) {
        const seed = `${prefix}'$(echo 2)'${suffix}\n`;
        assert.deepEqual(
          nodes(seed)
            .filter(({ text }) => text === "$(echo 2)")
            .map(({ type }) => type),
          [expected],
          seed,
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "echo 2",
          insert: "if",
          valid: expected === "single_quote_content",
        });
      }
    });

    test("arithmetic boundary edits and repairs agree with fresh parsing", () => {
      const seed = `: "$(( \${x:-(1$((0))} + 2 )))"\necho after\n`;
      for (const [remove, insert, valid] of [
        ["-(1", "-1", true],
        ["-(1", "-\\(1", true],
        ["-(1", '-"("1', true],
        [')))"', '))"', true],
        [')))"', ')"', false],
        ["} +", " +", false],
        [')"\n', ")\n", false],
        ["$((0))", `\${y:-0}`, true],
      ])
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
    });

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

    test("a line continuation at the end of input becomes a trailing backslash", () => {
      assertEditRoundTrip(parser, {
        seed: "echo a\\\nb\n",
        remove: "\nb\n",
        insert: "",
        valid: true,
      });
    });

    for (const { name, prefixes, source, types, expected } of [
      {
        name: "array types and values leave subscript interpretation unresolved",
        prefixes: [
          "declare -a a\n",
          "declare -A a\n",
          "declare -i a\n",
          "declare -n a=other\n",
          "a=other\n",
        ],
        source: `: "\${a[x+1]}" $((a[x+1]))\n`,
        types: [
          "array_reference",
          "arithmetic_array_reference",
          "arithmetic_candidate_binary_expression",
        ],
        expected: [
          ["array_reference", "a[x+1]"],
          ["arithmetic_candidate_binary_expression", "x+1"],
          ["arithmetic_array_reference", "a[x+1]"],
          ["arithmetic_candidate_binary_expression", "x+1"],
        ],
      },
      {
        name: "replacement settings preserve ampersand source and quoting",
        prefixes: [
          "shopt -s patsub_replacement\n",
          "shopt -u patsub_replacement\n",
        ],
        source: `: "\${x/a/&}" "\${x/a/\\&}" "\${x/a/"&"}"\n`,
        types: ["parameter_word", "escaped_character", "double_quote_text"],
        expected: [
          ["parameter_word", "&"],
          ["parameter_word", "\\&"],
          ["escaped_character", "\\&"],
          ["parameter_word", '"&"'],
          ["double_quote_text", "&"],
        ],
      },
      {
        name: "expansion settings retain brace and pattern candidates",
        prefixes: [
          "set -B +f; shopt -s globstar nocaseglob globasciiranges\n",
          "set +B -f; shopt -u globstar nocaseglob globasciiranges\n",
        ],
        source: ": {a,b} **/[a-z]\n",
        types: [
          "brace_expansion",
          "pattern_star_source",
          "pattern_bracket_source",
        ],
        expected: [
          ["brace_expansion", "{a,b}"],
          ["pattern_star_source", "*"],
          ["pattern_star_source", "*"],
          ["pattern_bracket_source", "[a-z]"],
        ],
      },
      {
        name: "translation settings retain untranslated locale quote source",
        prefixes: [
          "shopt -s noexpand_translation\n",
          "shopt -u noexpand_translation\n",
        ],
        source: ': $"$x"\n',
        types: ["locale_quoted", "parameter_expansion"],
        expected: [
          ["locale_quoted", '$"$x"'],
          ["parameter_expansion", "$x"],
        ],
      },
      {
        name: "conditional match operands recognize extglob after either setting command",
        prefixes: ["shopt -s extglob\n", "shopt -u extglob\n"],
        source: "[[ x == @(a|b) ]]\n",
        types: ["extglob_pattern", "extglob_alternative"],
        expected: [
          ["extglob_pattern", "@(a|b)"],
          ["extglob_alternative", "a"],
          ["extglob_alternative", "b"],
        ],
      },
      {
        name: "extquote boundaries follow the fixed enabled parsing condition",
        prefixes: ["shopt -s extquote\n", "shopt -u extquote\n"],
        source: `: "\${x:-$'}'}" "\${x:-$"$v"}"\n`,
        types: ["dollar_single_quoted", "locale_quoted"],
        expected: [
          ["dollar_single_quoted", "$'}'"],
          ["locale_quoted", '$"$v"'],
        ],
      },
      {
        name: "keyword settings do not resolve argument words into assignments",
        prefixes: ["set -k\n", "set +k\n"],
        source: ": x=$value\n",
        types: ["word", "assignment_word", "parameter_expansion"],
        expected: [
          ["word", ":"],
          ["word", "x=$value"],
          ["parameter_expansion", "$value"],
        ],
      },
    ]) {
      test(name, () => {
        let previous;
        for (const prefix of prefixes) {
          const offset = Buffer.byteLength(prefix);
          const actual = nodes(prefix + source)
            .filter(({ start }) => start >= offset)
            .map(({ start, end, ...node }) => ({
              ...node,
              start: start - offset,
              end: end - offset,
            }));
          assert.deepEqual(
            actual
              .filter(({ type }) => types.includes(type))
              .map(({ type, text }) => [type, text]),
            expected,
            prefix,
          );
          if (previous !== undefined)
            assert.deepEqual(actual, previous, prefix);
          previous = actual;
        }
      });
    }

    test("ERE groups and alternatives extend a word starting with closing brackets", () => {
      for (const expression of [
        "]](a)",
        "]]\\\n(a)",
        "]]()",
        "]]|x",
        "]]||x",
      ]) {
        const actual = nodes(`[[ x =~ ${expression} ]]\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "regex_operand")
            .map(({ text }) => text),
          [expression],
        );
      }
    });

    test("arithmetic source retains every operator without imposing precedence", () => {
      const expression =
        "0x$y + - ! ~ = += -= *= /= %= <<= >>= &= ^= |= ? : || && | ^ & == != <= >= < > << >> * / % ** , ++ --";
      for (const source of [
        `echo $((${expression}))\n`,
        `((${expression}))\n`,
        `for ((${expression};0;)); do :; done\n`,
      ]) {
        const actual = nodes(source);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "arithmetic_operator")
            .map(({ text }) => text),
          [
            "+",
            "-",
            "!",
            "~",
            "=",
            "+=",
            "-=",
            "*=",
            "/=",
            "%=",
            "<<=",
            ">>=",
            "&=",
            "^=",
            "|=",
            "?",
            ":",
            "||",
            "&&",
            "|",
            "^",
            "&",
            "==",
            "!=",
            "<=",
            ">=",
            "<",
            ">",
            "<<",
            ">>",
            "*",
            "/",
            "%",
            "**",
            ",",
            "++",
            "--",
          ],
        );
        assert.equal(
          actual.filter(({ type }) => type === "arithmetic_source_expression")
            .length,
          1,
        );
        assert.equal(
          actual.filter(({ type }) => type === "arithmetic_binary_expression")
            .length,
          0,
        );
      }
    });

    test("arithmetic source uses the longest operator across line continuations", () => {
      const actual = nodes(
        "echo $((0x$y +++ --- **= <<<= +\\\n= &\\\n& >\\\n>\\\n=))\n",
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_operator")
          .map(({ text }) => text),
        [
          "++",
          "+",
          "--",
          "-",
          "**",
          "=",
          "<<",
          "<=",
          "+\\\n=",
          "&\\\n&",
          ">\\\n>\\\n=",
        ],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ text }) => text),
        ["\\", "\\", "\\", "\\"],
      );
    });

    test("continued arithmetic quote prefixes preserve Unicode source ranges", () => {
      const source = "echo $(( $\\\n'日' + $\\\n\"本\" ))\n";
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            ["dollar_single_quoted", "locale_quoted"].includes(type),
          )
          .map(({ text }) => text),
        ["$\\\n'日'", '$\\\n"本"'],
      );
      const first = Buffer.from(source).indexOf("\\"),
        second = Buffer.from(source).lastIndexOf("\\");
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end, text }) => [start, end, text]),
        [
          [first, first + 1, "\\"],
          [second, second + 1, "\\"],
        ],
      );
    });

    for (const { name, body, cases } of [
      { name: "timed case", body: "time case x in x) :;; esac", cases: 1 },
      {
        name: "timing options",
        body: "time -p -- case x in x) :;; esac",
        cases: 1,
      },
      {
        name: "unnamed coprocess",
        body: "coproc case x in x) :;; esac",
        cases: 1,
      },
      {
        name: "quoted coprocess name",
        body: 'coproc "worker" case x in x) :;; esac',
        cases: 1,
      },
      {
        name: "function without parentheses",
        body: "function f { case x in x) :;; esac; }",
        cases: 1,
      },
      {
        name: "reserved spelling in a function name",
        body: "function case { case x in x) :;; esac; }",
        cases: 1,
      },
      { name: "array element", body: "a=(case)", cases: 0 },
      {
        name: "declaration array element",
        body: "declare a=(case)",
        cases: 0,
      },
      { name: "array comment", body: "a=(x # ) }\ny)", cases: 0 },
      { name: "array bracket word", body: "a=([)])", cases: 0 },
      { name: "array element subscript", body: "a=([)]=x)", cases: 0 },
      {
        name: "process substitution in an array",
        body: "a=(<(case x in x) :;; esac))",
        cases: 1,
      },
      { name: "assignment prefix", body: "a=1 case", cases: 0 },
      { name: "redirect prefix", body: ">out case", cases: 0 },
      {
        name: "coprocess redirect",
        body: "coproc worker >out case",
        cases: 0,
      },
      {
        name: "coprocess assignment",
        body: "coproc worker x=y case",
        cases: 0,
      },
      { name: "timed assignment subscript", body: "time a[)]=1 :", cases: 0 },
      {
        name: "coprocess assignment subscript",
        body: "coproc worker a[)]=x",
        cases: 0,
      },
      { name: "command after a pipe", body: ": | time case", cases: 0 },
      {
        name: "simple coprocess arguments",
        body: "coproc worker time case",
        cases: 0,
      },
      {
        name: "ordinary command arguments",
        body: ": time -p case",
        cases: 0,
      },
      { name: "extglob leading hash", body: "[[ x == @(#|a) ]]", cases: 0 },
      { name: "extglob alternative hash", body: "[[ x == @(a|#) ]]", cases: 0 },
      {
        name: "extglob case pattern",
        body: "[[ x == $(case x in @(a|#)) :;; esac) ]]",
        cases: 1,
      },
      {
        name: "process substitution command",
        body: "<(printf x) case",
        cases: 0,
      },
      {
        name: "process substitution argument",
        body: ": <(printf x) case",
        cases: 0,
      },
      { name: "combined redirection", body: ": &>out case", cases: 0 },
      {
        name: "combined append redirection",
        body: ": &>>out case",
        cases: 0,
      },
      {
        name: "command after a combined pipe",
        body: ": |& time case",
        cases: 0,
      },
    ]) {
      test(`substitution lookahead preserves brace structure around ${name}`, () => {
        const word = `{a,$(${body})}`;
        const actual = nodes(`: ${word}\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          [word],
        );
        assert.equal(
          actual.filter(({ type }) => type === "case_clause").length,
          cases,
        );
      });
    }

    for (const prefix of ["time ", "coproc ", "coproc worker ", ": | "]) {
      test(`braced substitution tracks group closing braces after ${prefix.trim()}`, () => {
        const words = [" ", "| "].map(
          (opener) => `{a,\${${opener}${prefix}{ :; }; }}`,
        );
        const actual = nodes(
          `${words.map((word) => `: ${word}`).join("\n")}\n`,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          words,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "brace_group")
            .map(({ text }) => text),
          ["{ :; }", "{ :; }"],
        );
      });
    }

    for (const condition of [
      "x == }",
      "x < y && -n }",
      "( x == } )",
      'x == "]]"',
      "x == ]]suffix",
      "x == <(case x in x) :;; esac)",
      "x =~ (]]|})",
      "x =~ (} ]] )",
      "( # ) ]]\nx == } )",
    ]) {
      test(`conditional lookahead retains enclosing braces for ${condition}`, () => {
        const word = `{a,\${ [[ ${condition} ]]; }}`;
        const actual = nodes(`: ${word}\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          [word],
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "conditional_command")
            .map(({ text }) => text),
          [`[[ ${condition} ]]`],
        );
      });
    }

    for (const parameter of [
      "x[0]#'\"'",
      "!x#'\"'",
      "x/'\"'",
      "x/y/'\"'",
      "x^'\"'",
      "x,'\"'",
      "x['\"']#'}'",
      "x[\\}]#'\"'",
      "#x['\"']",
    ]) {
      test(`quoted parameter lookahead preserves braces around ${parameter}`, () => {
        const expansion = `\${${parameter}}`;
        const word = `{a,"${expansion}"}`;
        const actual = nodes(`: ${word}\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          [word],
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "parameter_expansion")
            .map(({ text }) => text),
          [expansion],
        );
      });
    }

    for (const [source, expected] of [
      [
        "1?2:3:4",
        [
          ["offset", "1?2:3"],
          ["length", "4"],
        ],
      ],
      [
        "1?0?2:3:4:2",
        [
          ["offset", "1?0?2:3:4"],
          ["length", "2"],
        ],
      ],
      [
        "1?(2?3:4):5:2",
        [
          ["offset", "1?(2?3:4):5"],
          ["length", "2"],
        ],
      ],
      [
        "(1?2):3",
        [
          ["offset", "(1?2)"],
          ["length", "3"],
        ],
      ],
      [
        "a[1:2]",
        [
          ["offset", "a[1"],
          ["length", "2]"],
        ],
      ],
      [
        "a[(1:2)]:3",
        [
          ["offset", "a[(1:2)]"],
          ["length", "3"],
        ],
      ],
      [
        'a["1:2"]:3',
        [
          ["offset", 'a["1:2"]'],
          ["length", "3"],
        ],
      ],
      [
        "1\\:2:3",
        [
          ["offset", "1\\:2"],
          ["length", "3"],
        ],
      ],
      [":1:2", [["length", "1:2"]]],
      ["1?2:3", [["offset", "1?2:3"]]],
    ]) {
      test(`substring source boundaries follow literal spelling in ${source}`, () => {
        const actual = nodes(`: \${x:${source}}\n`);
        assert.deepEqual(
          actual
            .filter(({ field }) => field === "offset" || field === "length")
            .map(({ field, text }) => [field, text]),
          expected,
        );
      });
    }

    test("substring source preserves continued Unicode ranges around its separator", () => {
      const source = `: "\${x:(1?\${n:-2}:3)\\\n:\\\n\${y:-日\\\n本:5}}"\n`;
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ field }) => field === "offset" || field === "length")
          .map(({ field, text, start, end }) => [field, text, start, end]),
        [
          ["offset", `(1?\${n:-2}:3)\\\n`, 7, 22],
          ["length", `\${y:-日\\\n本:5}`, 25, 41],
        ],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end, text }) => [start, end, text]),
        [
          [20, 21, "\\"],
          [23, 24, "\\"],
          [33, 34, "\\"],
        ],
      );
      assert.equal(
        actual.find(({ type }) => type === "double_quote_text")?.text,
        "2",
      );
      assert.ok(
        actual.some(
          ({ type, text }) =>
            type === "double_quote_text" && text === "日\\\n本:5",
        ),
      );
    });

    test("subscripts keep nested brackets quotes expansions and physical source ranges", () => {
      const source = `a[(日\\\n本[)]"("\${p}$(printf ")"))]=x\n`;
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "subscript_text")
          .map(({ text }) => text),
        ["日", "本", ")"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "double_quoted",
              "parameter_expansion",
              "command_substitution",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["double_quoted", '"("'],
          ["parameter_expansion", `\${p}`],
          ["command_substitution", '$(printf ")")'],
          ["double_quoted", '")"'],
        ],
      );
      const subscript = actual.find(({ type }) => type === "array_subscript");
      assert.ok(subscript);
      assert.equal(subscript.start, 1);
      assert.equal(
        subscript.end,
        Buffer.byteLength(source.slice(0, source.indexOf("=x"))),
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ text }) => text),
        ["\\"],
      );
    });

    test("arithmetic boundaries take precedence over crossing subscript spellings", () => {
      const actual = nodes(
        "echo $((a[(]+1))) $((a[)(]+1)); ((a[(]+1)); echo $((a[$((1+2))]+1))\n",
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_source_expression")
          .map(({ text }) => text),
        ["a[(]+1)"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "command_substitution")
          .map(({ text }) => text),
        ["$((a[)(]+1))"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "subshell")
          .map(({ text }) => text),
        ["(a[)(]+1)", "((a[(]+1))", "(a[(]+1)"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_array_reference")
          .map(({ text }) => text),
        ["a[$((1+2))]"],
      );
      for (const source of [
        "((a[(((]+1))\n",
        "for ((i=a[(];;)); do :; done\n",
        "declare a[)]=x\n",
        "a[(=x\n",
      ])
        assert.equal(parser.parse(source, {}).status, 1, source);
    });

    for (const [pattern, expectedPattern, replacement] of [
      ["[a/]/X", "[a", "]/X"],
      ["[a\\/]/X", "[a\\/]", "X"],
      ['[a"/"]/X', '[a"/"]', "X"],
      [`[a\${p:-/}]/X`, `[a\${p:-/}]`, "X"],
      ["@(a/b)/X", "@(a", "b)/X"],
      ["@(a[)]b)/X", "@(a[)]b)", "X"],
      ["@(a[)/X", "@(a[)", "X"],
    ]) {
      test(`parameter replacement respects source boundaries in ${pattern}`, () => {
        const actual = nodes(`echo \${x/${pattern}}; echo next\n`);
        assert.deepEqual(
          actual
            .filter(
              ({ field }) => field === "pattern" || field === "replacement",
            )
            .map(({ field, text }) => [field, text]),
          [
            ["pattern", expectedPattern],
            ["replacement", replacement],
          ],
        );
      });
    }

    test("brace list boundaries follow edits before the first comma", () => {
      const seed = "echo {a}d,b}\n";
      for (const { remove, insert, expected } of [
        { remove: "a", insert: "a}c", expected: ["{a}c}d,b}"] },
        { remove: "a", insert: "", expected: [] },
        { remove: "{a", insert: "x{", expected: ["{}d,b}"] },
        { remove: "{a", insert: "{x,y}{", expected: ["{x,y}"] },
        { remove: "a", insert: "a..", expected: ["{a..}d,b}"] },
        { remove: "a", insert: "a..b", expected: ["{a..b}"] },
        { remove: "a", insert: "a,z", expected: ["{a,z}"] },
        { remove: "d", insert: "{x,y}", expected: ["{a}{x,y},b}", "{x,y}"] },
        { remove: ",b}", insert: "{x,y}", expected: ["{x,y}"] },
        { remove: "d", insert: `\${x:-q,r}`, expected: [`{a}\${x:-q,r},b}`] },
        { remove: ",", insert: "\\,", expected: [] },
        { remove: ",", insert: '","', expected: [] },
        { remove: ",", insert: "$(printf ,)", expected: [] },
        { remove: "b}", insert: "b", expected: [] },
      ]) {
        const changed = seed.replace(remove, insert);
        assert.deepEqual(
          nodes(changed)
            .filter(({ type }) => type === "brace_expansion")
            .map(({ text }) => text),
          expected,
          changed,
        );
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
      }
    });

    test("brace alternatives retain process substitutions across continuations", () => {
      const source = ": pre{日,<\\\n(printf 'x,}'),>(:)}post\n";
      const actual = nodes(source);
      assert.equal(
        actual.find(({ type }) => type === "brace_expansion")?.text,
        "{日,<\\\n(printf 'x,}'),>(:)}",
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "brace_alternative")
          .map(({ field, text }) => [field, text]),
        [
          ["alternative", "日"],
          ["alternative", "<\\\n(printf 'x,}')"],
          ["alternative", ">(:)"],
        ],
      );
      const continuation = Buffer.from(source).indexOf("\\");
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end, text }) => [start, end, text]),
        [[continuation, continuation + 1, "\\"]],
      );
    });

    test("process substitution contents do not complete surrounding brace candidates", () => {
      for (const source of [
        ": {<(printf 'a,b}')}\n",
        ": {<(:)},x\n",
        ": {a,<(:)\n",
        ": {a,<out}\n",
        ': "{a,<(:)}"\n',
      ]) {
        assert.ok(
          !nodes(source).some(({ type }) => type === "brace_expansion"),
          source,
        );
      }
    });

    test("ERE groups count unquoted parentheses without splitting parameter expansions", () => {
      for (const [operand, expansion, value] of [
        [`(\${x:-(}))`, `\${x:-(}`, "("],
        [`(\${x:-)}`, `\${x:-)}`, ")"],
        [`((\${x#(})))`, `\${x#(}`, "("],
        [`(\${x/a/)}`, `\${x/a/)}`, ")"],
      ]) {
        const source = `[[ x =~ ${operand} ]]; echo next\n`;
        assert.deepEqual(
          nodes(source)
            .filter(
              ({ type, text }) =>
                type === "regex_operand" ||
                type === "parameter_expansion" ||
                (type === "literal" && text === value) ||
                type === "simple_command",
            )
            .map(({ type, text }) => [type, text]),
          [
            ["regex_operand", operand],
            ["parameter_expansion", expansion],
            ["literal", value],
            ["simple_command", "echo next"],
          ],
          source,
        );
      }
      const bracket = `[\${x:-(}) ]`;
      assert.equal(
        nodes(`[[ x =~ (${bracket}) ]]\n`).find(
          ({ type }) => type === "bracket_expression",
        )?.text,
        bracket,
      );
    });

    test("ERE line continuations retain count, class name and delimiter ranges", () => {
      const actual = nodes("[[ x =~ [[:di\\\ngit:]]{1\\\n2,3}?\\\n$ ]]\n");
      assert.equal(
        actual.find(({ type }) => type === "class_name")?.text,
        "di\\\ngit",
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "duplication_count")
          .map(({ text }) => text),
        ["1\\\n2", "3"],
      );
      assert.equal(
        actual.filter(({ type }) => type === "line_continuation").length,
        3,
      );
      assert.ok(
        actual
          .filter(({ type }) => type === "line_continuation")
          .every(({ text }) => text === "\\"),
      );
    });

    for (const [name, pattern, ...commands] of [
      ["unclosed bracket", "[a-z"],
      ["unclosed interval", "a{2"],
      ["empty alternative", "a|"],
      ["adjacent alternatives", "a||b"],
      ["shared range endpoint", "[a-c-e]"],
      ["class as range endpoint", "[[:alpha:]-z]"],
      ["bracket ending a lexical group", "([a)]b"],
      ["bracket starting a lexical group", "[a(]b)"],
      ["parameter outside a group", `\${x:-(}`],
      ["parameter in double quotes", `("\${x:-(}")`],
      ["quoted parameter text in a group", `(\${x:-'('}\${y:-"("})`],
      ["nested parameter opening another group", `(\${x:-\${y:-(}}))`],
      [
        "parameter inside a command substitution",
        `($(printf \${x:-(})))`,
        "printf",
      ],
      [
        "parameter inside a process substitution",
        `(<(printf \${x:-)})`,
        "printf",
      ],
      [
        "parameter quoted inside a command substitution",
        `($(printf "\${x:-(}"))`,
        "printf",
      ],
      ["empty collating symbol", "[[..]]"],
      ["empty character class", "[[:]]"],
    ]) {
      test(`ERE ${name} stays shell source and ends before the next command`, () => {
        const actual = nodes(`[[ x =~ ${pattern} ]]; echo next\n`);
        assert.equal(
          actual.find(({ type }) => type === "regex_operand")?.text,
          pattern,
        );
        assert.deepEqual(
          actual
            .filter(({ type, field }) => type === "word" && field === "name")
            .map(({ text }) => text),
          [...commands, "echo"],
        );
      });
    }

    for (const endpoint of [
      `\${p}`,
      '"z"',
      "'z'",
      "\\z",
      "$(echo z)",
      "<(echo z)",
      "$'z'",
      '$"z"',
    ]) {
      test(`ERE range boundaries retain ${endpoint} without inventing a collating element`, () => {
        const actual = nodes(`[[ s =~ [a-${endpoint}b-c] ]]; echo next\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "range_expression")
            .map(({ text }) => text),
          ["b-c"],
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "regex_source_fragment")
            .map(({ text }) => text),
          ["-"],
        );
        assert.equal(
          actual.find(({ type }) => type === "bracket_expression")?.text,
          `[a-${endpoint}b-c]`,
        );
        assert.ok(
          actual.some(({ field, text }) => field === "name" && text === "echo"),
        );
      });
    }

    for (const [name, pattern, singles, multiples, meta, fragments] of [
      [
        "Unicode payloads count code points",
        "[[.é.][=日=][.é日.]]",
        ["é", "日"],
        ["é日"],
        [],
        [],
      ],
      [
        "collating meta characters retain their classification",
        "[[.-.][.].][.^.]]",
        ["^"],
        [],
        ["-", "]"],
        [],
      ],
      [
        "equivalence meta characters remain unclassified source",
        "[[=-=][=]=]]",
        [],
        [],
        [],
        ["-", "]"],
      ],
      [
        "nonmatching compound terminators remain payload",
        "[[.=].][=.]=]]",
        [],
        ["=]", ".]"],
        [],
        [],
      ],
    ]) {
      test(`ERE ${name}`, () => {
        const actual = nodes(`[[ x =~ ${pattern} ]]; echo next\n`);
        const texts = (type) =>
          actual.filter((node) => node.type === type).map(({ text }) => text);
        assert.deepEqual(texts("collating_element_single"), singles);
        assert.deepEqual(texts("collating_element_multi"), multiples);
        assert.deepEqual(texts("meta_character"), meta);
        assert.deepEqual(texts("regex_source_fragment"), fragments);
        assert.deepEqual(
          actual
            .filter(({ field, type }) => field === "name" && type === "word")
            .map(({ text }) => text),
          ["echo"],
        );
      });
    }

    for (const entry of [
      {
        name: "editing the setting command preserves extglob in a match operand",
        seed: "shopt -s extglob\n[[ x == @(a|b) ]]\n",
        remove: "-s",
        insert: "-u",
        valid: true,
      },
      {
        name: "a setting command disables extquote without changing quote boundaries",
        seed: `shopt -s extquote\n: "\${x:-$'}'}"\n`,
        remove: "-s",
        insert: "-u",
        valid: true,
      },
      {
        name: "a quoted pattern parameter gains an array subscript",
        seed: `: {a,"\${x#'"'}"}\n`,
        remove: "${x#",
        insert: "${x[0]#",
        valid: true,
      },
      {
        name: "a quoted parameter changes pattern removal to replacement",
        seed: `: {a,"\${x#'"'}"}\n`,
        remove: "${x#",
        insert: "${x/y/",
        valid: true,
      },
      {
        name: "a conditional regex group gains conditional closing characters",
        seed: `: {a,\${ [[ x =~ (a|b) ]]; }}\n`,
        remove: "a|b",
        insert: "]]|}",
        valid: true,
      },
      {
        name: "a group inside a braced substitution gains timing",
        seed: `: {a,\${ { :; }; }}\n`,
        remove: "${ {",
        insert: "${ time {",
        valid: true,
      },
      {
        name: "an extglob gains a literal hash in a brace substitution",
        seed: ": {a,$([[ x == @(a|b) ]])}\n",
        remove: "a|b",
        insert: "a|#",
        valid: true,
      },
      {
        name: "a process substitution argument changes direction inside a brace",
        seed: ": {a,$(: <(:) case)}\n",
        remove: "<(",
        insert: ">(",
        valid: true,
      },
      {
        name: "an arithmetic shift followed by a newline preserves the enclosing brace",
        seed: ": {a,$( ((1 << 2)); : )}\n",
        remove: "; ",
        insert: "\n",
        valid: true,
      },
      {
        name: "a nested extglob gains a brace within a previously brace-free word",
        seed: "[[ x == $(: @(@(x)|y)) ]]\n",
        remove: "x",
        insert: "{a,b}",
        valid: true,
      },
      {
        name: "an escaped bracket comma becomes a brace separator",
        seed: ": {a,[日\\,本]}\n",
        remove: "\\,",
        insert: ",",
        valid: true,
      },
      {
        name: "a crossed parameter becomes nested inside an extglob",
        seed: `[[ z == @(\${x-)} ]]\n# @(\${y-)} )\n`,
        remove: ")}",
        insert: "()})",
        valid: true,
      },
      {
        name: "a later parenthesis changes the end of an unfinished extglob",
        seed: `[[ z == @(\${x-(}) ]]\n`.repeat(4),
        remove: " ]]",
        insert: ") ]]",
        valid: true,
      },
      {
        name: "an extglob crossing a brace gains a protected comma",
        seed: "[[ x == $(: {@(a,b)} tail) ]]\n",
        remove: ",",
        insert: "\\,",
        valid: true,
      },
      {
        name: "a brace crossing an extglob becomes nested",
        seed: "[[ x == $(: @({a,b),c}) ]]\n",
        remove: "),c}",
        insert: ",c})",
        valid: true,
      },
      {
        name: "a nested brace loses its closing delimiter",
        seed: ": [{a,b}]\n",
        remove: "}",
        insert: "",
        valid: true,
      },
      {
        name: "a brace within an extglob gains a continued opener",
        seed: "[[ x == $(: @({日,本 c})) ]]\n",
        remove: "@(",
        insert: "@\\\n(",
        valid: true,
      },
      {
        name: "a brace within an array word retains a control character",
        seed: "a=([{a,b c}])\n",
        remove: "b c",
        insert: "b|c",
        valid: true,
      },
      {
        name: "an extglob around a brace loses its lexical close",
        seed: "[[ x == $(: @({a,b c})) ]]\n",
        remove: ")",
        insert: "",
        valid: false,
      },
      {
        name: "a brace alternative process substitution changes direction",
        seed: ": {a,<(printf 日)}\n",
        remove: "<",
        insert: ">",
        valid: true,
      },
      {
        name: "a brace close is lost after a complete process substitution",
        seed: ": pre{a,>(:)}post\n",
        remove: "}",
        insert: "",
        valid: true,
      },
      {
        name: "a brace alternative process substitution gains a continued opener",
        seed: ": {a,<(printf x)}\n",
        remove: "<(",
        insert: "<\\\n(",
        valid: true,
      },
      {
        name: "a brace alternative process substitution loses its close",
        seed: ": {a,<(printf x)}\n",
        remove: ")}",
        insert: "}",
        valid: false,
      },
      {
        name: "an arithmetic single quote becomes ANSI-C quoting",
        seed: "echo $(( '1' ))\n",
        remove: "'1'",
        insert: "$'1'",
        valid: true,
      },
      {
        name: "an arithmetic double quote becomes locale quoting",
        seed: '(( "1" )); echo after\n',
        remove: '"1"',
        insert: '$"1"',
        valid: true,
      },
      {
        name: "an arithmetic ANSI-C escaped quote is lost then repaired",
        seed: "echo $(( $'a\\'b' ))\n",
        remove: "\\'",
        insert: "'",
        valid: false,
      },
      {
        name: "an arithmetic quote prefix gains a physical continuation",
        seed: "echo $(( $'日' ))\n",
        remove: "$'",
        insert: "$\\\n'",
        valid: true,
      },
      {
        name: "an arithmetic quote prefix gains separating whitespace",
        seed: "echo $(( $'1' ))\n",
        remove: "$'",
        insert: "$\n'",
        valid: true,
      },
      {
        name: "a parameter subscript gains unmatched parentheses around expansion",
        seed: `echo \${a[key]}\n`,
        remove: "key",
        insert: `)\${p}(`,
        valid: true,
      },
      {
        name: "an arithmetic array reference becomes a command substitution",
        seed: "echo $((a[()]+1))\n",
        remove: "()",
        insert: ")(",
        valid: true,
      },
      {
        name: "a subshell becomes arithmetic source with a crossing bracket",
        seed: "((a[(]+1))\n",
        remove: "+1))",
        insert: "+1)))",
        valid: true,
      },
      {
        name: "removing a subscript parenthesis changes arithmetic to command substitution",
        seed: "echo $((a[(key)]+1))\n",
        remove: "key)",
        insert: "key",
        valid: true,
      },
      {
        name: "ERE range endpoint becomes a parameter expansion",
        seed: "[[ x =~ [a-zb-c] ]]\n",
        remove: "z",
        insert: `\${p}`,
        valid: true,
      },
      {
        name: "ERE range endpoint becomes a quoted word",
        seed: "[[ x =~ [a-zb-c] ]]\n",
        remove: "z",
        insert: '"z"',
        valid: true,
      },
      {
        name: "ERE bracket member becomes a process substitution",
        seed: "[[ x =~ [ab]{2} ]]\n",
        remove: "b",
        insert: '<(printf "]")',
        valid: true,
      },
      {
        name: "ERE interval payload becomes a process substitution",
        seed: "[[ x =~ a{2} ]]\n",
        remove: "2",
        insert: "<(printf 2)",
        valid: true,
      },
      {
        name: "ERE quote replaces a static repetition operand",
        seed: "[[ x =~ ab+ ]]\n",
        remove: "ab",
        insert: '"ab"',
        valid: true,
      },
      {
        name: "ERE expansion splits a static branch",
        seed: "[[ x =~ ^ab[[:digit:]]+$ ]]\n",
        remove: "ab",
        insert: `a\${p}b`,
        valid: true,
      },
      {
        name: "ERE bracket close becomes valid shell source",
        seed: "[[ x =~ [a-z] ]]\n",
        remove: "z]",
        insert: "z",
        valid: true,
      },
      {
        name: "ERE interval count becomes opaque",
        seed: "[[ x =~ a{2,4} ]]\n",
        remove: "2",
        insert: `\${n}`,
        valid: true,
      },
      {
        name: "ERE interval close is removed and restored",
        seed: "[[ x =~ a{2,4} ]]\n",
        remove: "4}",
        insert: "4",
        valid: true,
      },
      {
        name: "ERE alternation loses a branch",
        seed: "[[ x =~ (a|b) ]]\n",
        remove: "|b",
        insert: "|",
        valid: true,
      },
      {
        name: "ERE range changes to a shared endpoint source",
        seed: "[[ x =~ [a-c] ]]\n",
        remove: "a-c",
        insert: "a-c-e",
        valid: true,
      },
      {
        name: "ERE group loses the close required by a parameter value",
        seed: `[[ x =~ (\${x:-(})) ]]\n`,
        remove: "}))",
        insert: "})",
        valid: false,
      },
      {
        name: "ERE group already closed inside a parameter gains an extra close",
        seed: `[[ x =~ (\${x:-)} ]]\n`,
        remove: "}",
        insert: "})",
        valid: false,
      },
      {
        name: "ERE parameter gains an escaped close inside a command substitution",
        seed: `: "$( [[ x =~ (\${x:-)} ]] )"\n`,
        remove: ")}",
        insert: "\\)})",
        valid: true,
      },
      {
        name: "ERE bracket gains a lexical parenthesis pair",
        seed: "[[ x =~ [ab] ]]\n",
        remove: "ab",
        insert: "()",
        valid: true,
      },
      {
        name: "ERE parenthesis crosses a bracket boundary",
        seed: "[[ x =~ (ab) ]]\n",
        remove: "ab",
        insert: "[a)]b(",
        valid: true,
      },
      {
        name: "ERE class name gains a continuation",
        seed: "[[ x =~ [[:digit:]] ]]\n",
        remove: "digit",
        insert: "di\\\ngit",
        valid: true,
      },
      {
        name: "ERE source quote close is repaired",
        seed: '[[ x =~ "ab"+ ]]\n',
        remove: 'ab"',
        insert: "ab",
        valid: false,
      },
      {
        name: "ERE opaque command substitution is repaired",
        seed: "[[ x =~ ^$(printf a)$ ]]\n",
        remove: "a)",
        insert: "a",
        valid: false,
      },
      {
        name: "ERE switches nested condition operands",
        seed: "[[ x =~ $( [[ y =~ (a|b) ]] ) ]]\n",
        remove: "a|b",
        insert: "[a-z]",
        valid: true,
      },
      {
        name: "ERE group keeps closing bracket spelling within its operand",
        seed: "[[ x =~ ]](a) ]]\n",
        remove: "]](a)",
        insert: "]]|a",
        valid: true,
      },
      {
        name: "conditional regex close is repaired",
        seed: "[[ x =~ (a|b) ]]\n",
        remove: ")",
        insert: "",
        valid: false,
      },
      {
        name: "locale quotation becomes ordinary quotation",
        seed: 'echo $"hello $name"\n',
        remove: '$"',
        insert: '"',
        valid: true,
      },
      {
        name: "ANSI-C Unicode escape loses closing quote",
        seed: "echo $'\\u3042'\n",
        remove: "3042'",
        insert: "3042",
        valid: false,
      },
      {
        name: "brace alternatives become literal source",
        seed: "echo {a,b}\n",
        remove: ",",
        insert: "-",
        valid: true,
      },
      {
        name: "brace sequence becomes mixed endpoint literal",
        seed: "echo {1..3}\n",
        remove: "3",
        insert: "x",
        valid: true,
      },
      {
        name: "brace sequence increment changes",
        seed: "echo {1..9..2}\n",
        remove: "2",
        insert: "3",
        valid: true,
      },
      {
        name: "nested brace close is removed and repaired",
        seed: "echo {a,{b,c}}\n",
        remove: "c}}",
        insert: "c}",
        valid: true,
      },
      {
        name: "extglob operator changes",
        seed: "[[ x == @(a|+(b|c)) ]]\n",
        remove: "@",
        insert: "!",
        valid: true,
      },
      {
        name: "extglob alternative separator is quoted",
        seed: "[[ x == @(a|b) ]]\n",
        remove: "|",
        insert: "\\|",
        valid: true,
      },
      {
        name: "extglob close is lost and repaired",
        seed: "[[ x == @(a|b) ]]\n",
        remove: ")",
        insert: "",
        valid: false,
      },
      {
        name: "plain group inside extglob is edited",
        seed: "[[ x == @(a(b|c)) ]]\n",
        remove: "b",
        insert: "d",
        valid: true,
      },
      {
        name: "process substitution direction changes",
        seed: "cat <(echo hi)\n",
        remove: "<",
        insert: ">",
        valid: true,
      },
      {
        name: "process substitution loses its close",
        seed: "cat <(echo hi)\n",
        remove: ")",
        insert: "",
        valid: false,
      },
      {
        name: "current shell substitution becomes reply substitution",
        seed: `echo \${ printf hi; }\n`,
        remove: `\${ `,
        insert: `\${| `,
        valid: true,
      },
      {
        name: "current shell substitution becomes a parameter",
        seed: `echo \${ printf hi; }\n`,
        remove: " printf hi; ",
        insert: "value",
        valid: true,
      },
      {
        name: "current shell substitution loses its terminator",
        seed: `echo \${ printf hi; }\n`,
        remove: ";",
        insert: "",
        valid: false,
      },
      {
        name: "empty current shell substitution gains a command",
        seed: `echo \${ }\n`,
        remove: `\${ }`,
        insert: `\${ printf hi; }`,
        valid: true,
      },
      {
        name: "indirection becomes a direct parameter",
        seed: `echo \${!value}\n`,
        remove: "!",
        insert: "",
        valid: true,
      },
      {
        name: "substring offset changes from structured arithmetic to source",
        seed: `: "\${s: (n > 0 ? 1 : 0):2}"\n`,
        remove: ">",
        insert: " ",
        valid: true,
      },
      {
        name: "substring hexadecimal number gains a digit",
        seed: `: \${s:0x:2+3}\n`,
        remove: "0x",
        insert: "0x1",
        valid: true,
      },
      {
        name: "substring length gains a source operand beside a complete group",
        seed: `: \${s:1:(a+2)*3}\n`,
        remove: "*",
        insert: " ",
        valid: true,
      },
      {
        name: "substring becomes a default-value expansion",
        seed: `echo \${x:2}\n`,
        remove: ":2",
        insert: ":-2",
        valid: true,
      },
      {
        name: "substring conditional colon becomes its field separator",
        seed: `: "\${x:1?\${n:-2}:3:4}"\n`,
        remove: "1?",
        insert: "1+",
        valid: true,
      },
      {
        name: "substring group loses its close while retaining source",
        seed: `: \${x:(1?2):3}\n`,
        remove: ")",
        insert: "",
        valid: true,
      },
      {
        name: "substring subscript loses quotes protecting its colon",
        seed: `: \${x:a["1:2"]:3}\n`,
        remove: '"1:2"',
        insert: "1:2",
        valid: true,
      },
      {
        name: "nested replacement loses its enclosing close",
        seed: `: \${x/\${y:-a\\/b}/"\${z:-c}d"}; : after\n`,
        remove: 'd"}',
        insert: 'd"',
        valid: false,
      },
      {
        name: "nested substring changes to a replacement inside a default word",
        seed: `: \${x:-\${y:1:2}:suffix}\n`,
        remove: "y:1:2",
        insert: "y/a/b",
        valid: true,
      },
      {
        name: "backquote substring length gains another source colon",
        seed: `: \`printf '%s' \${x:1?2:3:4}\`\n`,
        remove: ":4}",
        insert: ":4:5}",
        valid: true,
      },
      {
        name: "replacement switches between first and all matches",
        seed: `echo \${x/a/b}\n`,
        remove: "x/",
        insert: "x//",
        valid: true,
      },
      {
        name: "replacement pattern gains an escaped slash",
        seed: `echo \${x//a/b}\n`,
        remove: "a/b",
        insert: "a\\/c/b",
        valid: true,
      },
      {
        name: "parameter transform changes",
        seed: `echo \${x@Q}\n`,
        remove: "Q",
        insert: "U",
        valid: true,
      },
      {
        name: "array subscript quote changes",
        seed: `echo \${a["x+y"]}\n`,
        remove: '"x+y"',
        insert: "x+y",
        valid: true,
      },
      {
        name: "array subscript loses its close",
        seed: `echo \${a[x+y]}\n`,
        remove: "]",
        insert: "",
        valid: false,
      },
      {
        name: "arithmetic multiplication becomes exponentiation",
        seed: "echo $((2*3+1))\n",
        remove: "2*3",
        insert: "2**3",
        valid: true,
      },
      {
        name: "bracket arithmetic becomes a literal bracket pattern",
        seed: ": $[1+2]\n",
        remove: "$",
        insert: "",
        valid: true,
      },
      {
        name: "bracket arithmetic loses its close and repairs it",
        seed: ': "$[1+2]"; : after\n',
        remove: "]",
        insert: "",
        valid: false,
      },
      {
        name: "bracket arithmetic keeps unmatched parentheses as source",
        seed: ": $[(1+2)*3]\n",
        remove: ")",
        insert: "",
        valid: true,
      },
      {
        name: "bracket arithmetic changes structure around a nested expansion",
        seed: ": $[1+$((2*3))]\n",
        remove: "1+",
        insert: "1 ",
        valid: true,
      },
      {
        name: "bracket arithmetic changes an inner bracket into its terminator",
        seed: ': $["1]"+2]\n',
        remove: '"1]"',
        insert: "1]",
        valid: true,
      },
      {
        name: "bracket arithmetic changes an array subscript into raw brackets",
        seed: ": $[a[1]+2]\n",
        remove: "a",
        insert: "",
        valid: true,
      },
      {
        name: "bracket arithmetic becomes empty",
        seed: ": $[1+2]\n",
        remove: "1+2",
        insert: "",
        valid: true,
      },
      {
        name: "bracket arithmetic and substring extents survive nested edits",
        seed: `: "\${s:$[a[1]+2]:\${n:1:2}}"\n`,
        remove: "a[1]",
        insert: `\${v:-3}`,
        valid: true,
      },
      {
        name: "bracket arithmetic opener gains a line continuation",
        seed: ": $[1+2]\n",
        remove: "$[",
        insert: "$\\\n[",
        valid: true,
      },
      {
        name: "arithmetic update changes from prefix to postfix",
        seed: "echo $((++a+1))\n",
        remove: "++a",
        insert: "a++",
        valid: true,
      },
      {
        name: "base constant becomes an evaluation error",
        seed: "echo $((2#10+1))\n",
        remove: "2#10",
        insert: "2#20",
        valid: true,
      },
      {
        name: "arithmetic digits containing @ lose their explicit base",
        seed: ": $((64#@2))\n",
        remove: "64#",
        insert: "1",
        valid: true,
      },
      {
        name: "a subscript base constant gains a second hash",
        seed: `: \${a[10#12]}\n`,
        remove: "12",
        insert: "12#3",
        valid: true,
      },
      {
        name: "arithmetic array subscript gains substitution",
        seed: "echo $((a[x]+1))\n",
        remove: "[x]",
        insert: "[$(echo 1)]",
        valid: true,
      },
      {
        name: "assignment argument loses tilde position",
        seed: "echo a=~:~/bin\n",
        remove: "a=",
        insert: "a-",
        valid: true,
      },
      {
        name: "structured arithmetic becomes source fragments",
        seed: "echo $((1+2))\n",
        remove: "1+2",
        insert: "0x$y",
        valid: true,
      },
      {
        name: "an assignment operator switches between structured and source arithmetic",
        seed: "echo $((x<<\\\n=1))\n",
        remove: "x",
        insert: "0x$y",
        valid: true,
      },
      {
        name: "arithmetic becomes a subshell substitution",
        seed: "echo $((printf hi))\n",
        remove: "hi)",
        insert: "hi);:",
        valid: true,
      },
      {
        name: "arithmetic closing parenthesis is lost then repaired",
        seed: "echo $((1+2))\n",
        remove: "))",
        insert: ")",
        valid: false,
      },
      {
        name: "arithmetic evaluation error retains expansion",
        seed: "echo $((x=1))\n",
        remove: "x=1",
        insert: "(x)=1",
        valid: true,
      },
      {
        name: "double quote is lost then repaired",
        seed: 'echo "hello $x"\n',
        remove: '"hello',
        insert: "hello",
        valid: false,
      },
      {
        name: "parameter brace is lost then repaired",
        seed: `echo \${x:-yes}\n`,
        remove: "}",
        insert: "",
        valid: false,
      },
      {
        name: "substitution closing parenthesis is lost then repaired",
        seed: "echo $(printf ok)\n",
        remove: ")",
        insert: "",
        valid: false,
      },
      {
        name: "backquote is lost then repaired",
        seed: "echo `printf ok`\n",
        remove: "ok`",
        insert: "ok",
        valid: false,
      },
      {
        name: "changing name enumeration to indirection restores backquote syntax checks",
        seed: `: \${!x\`if\`*}\n`,
        remove: "!x",
        insert: "!x:-",
        valid: false,
      },
      {
        name: "a quoted backquote value becomes an error word",
        seed: `: "\${x:-"\`echo \\"1\\"\`"}"\n`,
        remove: ":-",
        insert: ":?",
        valid: true,
      },
      {
        name: "a quoted backquote value becomes a pattern",
        seed: `: "\${x:-"\`echo \\"1\\"\`"}"\n`,
        remove: ":-",
        insert: "#",
        valid: true,
      },
      {
        name: "a backquote substring becomes a quoted value",
        seed: `: "\${x:"\`echo \\"1\\"\`"}"\n`,
        remove: "x:",
        insert: "x:-",
        valid: true,
      },
      {
        name: "a backquote replacement becomes a quoted value",
        seed: `: "\${x/"\`echo \\"1\\"\`"/X}"\n`,
        remove: "x/",
        insert: "x:-",
        valid: true,
      },
      {
        name: "a parameter pattern with a backquote gains a continued operator",
        seed: `: "\${x##"\`echo \\"1\\"\`"}"\n`,
        remove: "##",
        insert: "#\\\n#",
        valid: true,
      },
      {
        name: "a parameter error word with a backquote gains a continued operator",
        seed: `: "\${x:?"\`echo \\"1\\"\`"}"\n`,
        remove: ":?",
        insert: ":\\\n?",
        valid: true,
      },
      {
        name: "an inner backquote edit preserves inherited parameter quoting",
        seed: `: "\${x:-"\`echo \\"1\\"\`"}"\n`,
        remove: "1",
        insert: "2",
        valid: true,
      },
      {
        name: "a bracket arithmetic backquote gains an error-word quote context",
        seed: `: "\${x:-$[ "\`echo \\"1\\"\`" ]}"\n`,
        remove: ":-",
        insert: ":?",
        valid: true,
      },
      {
        name: "arithmetic delimiters change inherited backquote quote removal",
        seed: `: "\${x:-$[ "\`echo \\"1\\"\`" ]}"\n`,
        remove: '$[ "`echo \\"1\\"`" ]',
        insert: '$(( "`echo \\"1\\"`" ))',
        valid: true,
      },
      {
        name: "removing an outer quote changes backquote quote removal",
        seed: `: "\${x:-"\`echo \\"1\\"\`"}"\n`,
        remove: `"\${x:-"\`echo \\"1\\"\`"}"`,
        insert: `\${x:-"\`echo \\"1\\"\`"}`,
        valid: true,
      },
      {
        name: "word gains a line continuation",
        seed: "echo hello\n",
        remove: "echo",
        insert: "ec\\\nho",
        valid: true,
      },
      {
        name: "bracket range grows without sharing endpoints",
        seed: "echo [a-c]\n",
        remove: "a-c",
        insert: "a-c-e",
        valid: true,
      },
    ]) {
      test(entry.name, () => assertEditRoundTrip(parser, entry));
    }

    test("indirection rejects PID targets and accepts other special parameters after repair", () => {
      for (const [seed, remove, insert, valid] of [
        [`: \${!?}\n`, "?", "!", false],
        [`: "\${!ref}"\n`, "ref", "$", false],
        [`: \${!?:-x}\n`, "?", "$", false],
        [`: \${!?@Q}\n`, "?", "$", false],
        [`: \${!@}\n`, "@", "\\\n$", false],
        [`: \${!\0?}\n`, "?", "$", false],
        [`: \${!*}\n`, "*", "@", true],
        [`: \${!?}\necho AFTER\n`, "}", "", false],
        [`: \${!?}\necho AFTER\n`, "}", "()}", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("a substring requires offset source or a length separator", () => {
      for (const part of [" ", ":", ":1", "1:"]) {
        assertEditRoundTrip(parser, {
          seed: `: \${x:${part}}\n`,
          remove: `x:${part}`,
          insert: "x:",
          valid: false,
        });
      }
    });

    test("ordinary tilde prefixes stop at colons while assignments restart expansion", () => {
      const seed = "echo ~:~ ~+:x a=~:~";
      assert.deepEqual(
        nodes(seed)
          .filter(({ type }) => type === "tilde_expansion")
          .map(({ text }) => text),
        ["~", "~+", "~", "~"],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: "a=",
        insert: "",
        valid: true,
      });
    });

    test("SOH and DEL runs preserve inner quotes without introducing expansions", () => {
      for (const byte of ["\x01", "\x7f", "\x7f\x01", "\x01\\\n\x7f"]) {
        for (const [open, close] of [
          ["{", "}"],
          ["(", ")"],
          ["[", "]"],
        ]) {
          const seed = `echo "$${byte}${open}x "ab cd"${close}"`;
          assert.deepEqual(
            nodes(seed)
              .filter(({ type }) =>
                [
                  "word",
                  "double_quoted",
                  "parameter_expansion",
                  "command_substitution",
                  "arithmetic_expansion",
                ].includes(type),
              )
              .map(({ type, text }) => [type, text]),
            [
              ["word", "echo"],
              ["word", seed.slice(5)],
              ["double_quoted", seed.slice(5)],
              ["double_quoted", '"ab cd"'],
            ],
          );
          assertEditRoundTrip(parser, {
            seed,
            remove: close,
            insert: "",
            valid: false,
          });
          assertEditRoundTrip(parser, {
            seed,
            remove: byte,
            insert: "\x02",
            valid: true,
          });
        }
        const nested = `echo $"$${byte}{x:-$${byte}{y:-"x y"}"a b"}"`;
        assert.deepEqual(
          nodes(nested)
            .filter(({ type }) => type === "double_quoted")
            .map(({ text }) => text),
          ['"x y"', '"a b"'],
        );
      }
    });

    test("name enumeration prefixes keep stars and switch to indirection at operators", () => {
      for (const [seed, remove, insert, valid] of [
        [`: \${!x*y*}\n`, "*y*", ":-y*", true],
        [`: \${!x[a:b]*}\n`, "[a:b]", "[1]:-", true],
        [`: \${!-*}\n`, "-", "x", true],
        [`: "\${!x*!x@}"\n`, "*!x", "~", true],
        [`: \${!x*y*}\n`, "*y", "\\\n*y", true],
        [`: \${!x\0*y*}\n`, "*y*", ":-y*", true],
        [`: \${!x.y*}\n`, "*}", ":-*}", false],
        [`: "\${!x*!x@}"\n`, "@", "-", false],
        [`: \${!x*y*}\necho AFTER\n`, "*}", "}", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("case toggle operator and pattern edits match fresh parses and repair", () => {
      for (const [seed, remove, insert, valid] of [
        [`: \${x^}\n`, "^", "~", true],
        [`: "\${x~?}"\n`, "~", "~~", true],
        [`: \${x~~~}\n`, "~~~", "~", true],
        [`: \${x~\${p~~}}\n`, "~~", "^^", true],
        [`: \${x~~[ab]}\n`, "[ab]", "$(printf a)", true],
        [`: \${x~~}\n`, "~~", "~\\\n~", true],
        [`: \${x~\0~}\n`, "x", "y", true],
        [`: \${x~}\necho AFTER\n`, "}", "", false],
        [`: \${x~$(printf a)}\necho AFTER\n`, "printf a", ";", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("a brace after $$ protects the inner closing brace in parameter words", () => {
      const replacement = `: \${x//$\${p/abc}x/$\${ x}tail}`;
      assert.deepEqual(
        nodes(replacement)
          .filter(
            ({ type }) =>
              type === "parameter_pattern" || type === "parameter_word",
          )
          .map(({ type, text }) => [type, text]),
        [
          ["parameter_pattern", "$${p/abc}x"],
          ["parameter_word", "$${ x}tail"],
        ],
      );
      assertEditRoundTrip(parser, {
        seed: replacement,
        remove: "p/abc",
        insert: "p",
        valid: true,
      });
      for (const seed of [
        `echo \${x:-$\${a:-$\${b}}tail}`,
        `echo "\${x:-$\${a:-$\${b}}tail}"`,
      ]) {
        assert.equal(
          nodes(seed).find(({ type }) => type === "parameter_word")?.text,
          "$${a:-$${b}}tail",
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "$${b}",
          insert: "b",
          valid: true,
        });
      }
      const value = `\${x:-$\${y}`;
      const pattern = `\${x#$\${y}`;
      for (const [source, expansion, wordType, textType] of [
        [`"${value}tail}"`, value, "parameter_word", "double_quote_text"],
        [`${value}tail}`, value, "parameter_word", "literal"],
        [`${pattern}tail}`, pattern, "parameter_pattern", "literal"],
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) =>
              [
                "parameter_expansion",
                "special_parameter",
                wordType,
                textType,
              ].includes(type),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["parameter_expansion", `${expansion}tail}`],
            [wordType, "$${y}tail"],
            ["parameter_expansion", "$$"],
            ["special_parameter", "$"],
            [textType, "{y}tail"],
          ],
          source,
        );
      }
      assertEditRoundTrip(parser, {
        seed: `: "${value}tail}"\n`,
        remove: "tail}",
        insert: "",
        valid: false,
      });
    });

    test("parameter subscripts protect closing braces through edits", () => {
      for (const source of [
        `: \${x[}]}\n`,
        `: "\${x[}]}"\n`,
        `: {a,"\${x[}]#'"'}"}\n`,
      ]) {
        assert.ok(
          nodes(source).some(
            ({ type, text }) => type === "array_subscript" && text === "[}]",
          ),
        );
        assertEditRoundTrip(parser, {
          seed: source,
          remove: "[}",
          insert: "[\\}",
          valid: true,
        });
      }
      for (const subscript of [
        "' } '",
        '"}"',
        "\\}",
        "$(printf '}')",
        `\${y:-'}'}`,
        "a['}']",
      ]) {
        const source = `: "\${x[${subscript}]}"\n`;
        assert.equal(parser.parse(source, {}).status, 0, source);
      }
    });

    test("parameter values in regex operands and name prefixes inherit the surrounding quotes", () => {
      const values = `\${x:-~}\${y:-\\.}`;
      const names = `\${!a[${values}]*}`;
      for (const [seed, part] of [
        [`[[ z =~ ${values} ]]\n`, values],
        [`: ${names}\n`, names],
        [`[[ z =~ ^(${names})$ ]]\n`, names],
        [`: \${!a[${values}]@}\n`, values],
      ]) {
        const quoted = `"${part}"`;
        for (const [source, tildeType, escapeType] of [
          [seed, "tilde_expansion", "escaped_character"],
          [
            seed.replace(part, quoted),
            "double_quote_text",
            "double_quote_text",
          ],
        ]) {
          assert.deepEqual(
            nodes(source)
              .filter(({ type }) =>
                [
                  "parameter_word",
                  "tilde_expansion",
                  "escaped_character",
                  "double_quote_text",
                ].includes(type),
              )
              .map(({ type, text }) => [type, text]),
            [
              ["parameter_word", "~"],
              [tildeType, "~"],
              ["parameter_word", "\\."],
              [escapeType, "\\."],
            ],
            source,
          );
        }
        assertEditRoundTrip(parser, {
          seed,
          remove: part,
          insert: quoted,
          valid: true,
        });
      }
    });

    test("name enumeration retains arbitrary prefix source without classifying it as a variable", () => {
      for (const prefix of [
        "x",
        "x.y",
        ".x",
        "x y",
        "x[",
        "x[@]",
        "x\\ y",
        "x' y'",
        `x\${y}`,
        `x[\${y}]`,
        "x$(printf x)",
        "x$(printf '}')",
        "x$((1+2))",
        "x' } '",
        'x" } "',
        "x`printf x`",
        "x`a\\`b`",
        'x"`(`"',
        "x`$(if)`",
        "x$(echo `if`)",
        "x\\}",
        "x\\",
        "x\\\\",
        "x\\\\\\",
        "x\\*y",
        "x\\@y",
        "x\\\ny",
      ]) {
        for (const operator of ["@", "*"]) {
          const source = `: \${!${prefix}${operator}} "\${!${prefix}${operator}}"\n`;
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "parameter_name_prefix")
              .map(({ field, text }) => [field, text]),
            [
              ["prefix", prefix],
              ["prefix", prefix],
            ],
          );
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "parameter_names_operator")
              .map(({ text }) => text),
            [operator, operator],
          );
          const edit = {
            byte: source.indexOf(prefix),
            deleteBytes: 1,
            insert: "z",
          };
          const fresh = parser.parse(applyEdit(source, edit), {});
          assert.equal(
            parser.parse(source, { edits: [edit] }).tree,
            fresh.tree,
          );
        }
      }
      const nodes = parseNodes(
        parser,
        `: \${!x} \${!x[@]} \${!x:-y@} \${!x#y*} \${!@}\n`,
      );
      assert.equal(
        nodes.filter(({ type }) => type === "parameter_name_prefix").length,
        0,
      );
      for (const prefix of ["x", "x.y", "x[0]"]) {
        const source = `: \${!${prefix}@}\n`;
        const original = parser.parse(source, {});
        const remove = {
          byte: source.indexOf("@"),
          deleteBytes: 1,
          insert: "",
        };
        const fresh = parser.parse(applyEdit(source, remove), {});
        const edited = parser.parse(source, { edits: [remove] });
        if (fresh.status === 0) assert.equal(edited.tree, fresh.tree);
        const restore = { ...remove, deleteBytes: 0, insert: "@" };
        assert.equal(
          parser.parse(source, { edits: [remove, restore] }).tree,
          original.tree,
        );
      }
    });

    test("name enumeration operator edits preserve escape boundaries", () => {
      for (const [seed, remove, insert, valid] of [
        [`: \${!x\\**}\n`, "**", "*", true],
        [`: \${!x\\*}\n`, "*", "@", true],
        [`: \${!x\\\\*}\n`, "\\\\", "\\", true],
        [`: \${!x\\*}\n`, "*", "*x", false],
        [`: "\${!x\\@}"\n`, "@", "@*", true],
        [`: "\${!x\\@}"\n`, "}", "", false],
        [`: \${!x\\*}\n`, "*", "*\\\n", true],
        [`: \${!x\\\0*}\n`, "*", "@", true],
        [`echo \`: \${!x\\\\*}\`\n`, "\\\\", "\\", true],
        [`cat <<E\n\${!x\\*}\nE\n`, "*", "@", true],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("complete brackets take precedence over extglobs only within parameter words", () => {
      for (const [word, brackets, groups] of [
        [`\${u#[@(]x)}`, ["[@(]"], []],
        [`\${u:-@([+(]x|b)}`, ["[+(]"], ["@([+(]x|b)"]],
        [`\${u/[@(x|y)]/+(z)}`, ["[@(x|y)]"], ["+(z)"]],
        [`\${u-!(\${x-(})[)]}`, ["[)]"], [`!(\${x-(})`]],
        [`\${u#@(\${x}[)]|b)}`, ["[)]"], [`@(\${x}[)]|b)`]],
        [`\${u#?(!(\${x-(}[(])))}`, ["[(]"], [`?(!(\${x-(}[(])))`]],
        [`\${u/!(\${x-(})[)/x]}`, [], []],
        [`\${u#[[:a@(x:]b)]}`, ["[[:a@(x:]b)]"], []],
        [`\${u#@(a[+(x))}`, [], ["@(a[+(x))", "+(x)"]],
        [`\${u/[@(/]x)}`, [], []],
        [`\${u#[@(}x]`, [], []],
        [`@(\${u#[+(]})`, ["[+(]"], [`@(\${u#[+(]})`]],
        ["[@(]x)", [], ["@(]x)"]],
      ]) {
        const source = `[[ x == ${word} ]]\n`;
        const actual = nodes(source);
        for (const [kind, expected] of [
          ["pattern_bracket_source", brackets],
          ["extglob_pattern", groups],
        ]) {
          assert.deepEqual(
            actual.filter(({ type }) => type === kind).map(({ text }) => text),
            expected,
            source,
          );
        }
      }
      assert.equal(parser.parse("[[ x == @([)]) ]]\n", {}).status, 1);
    });
    test("editing a parameter bracket switches between members and nested extglobs", () => {
      for (const seed of [
        `[[ x = \${u-?(!(\${x-(}))[)]} ]]\n`,
        `[[ x == \${u#[@(]x)} ]]\n`,
      ]) {
        assertEditRoundTrip(parser, {
          seed,
          remove: "]",
          insert: "",
          valid: true,
        });
      }
      assertEditRoundTrip(parser, {
        seed: `[[ x == \${u#@(a[+(x))} ]]\n`,
        remove: "[+(x)",
        insert: "[+(]x",
        valid: true,
      });
    });
    test("dollar-prefixed extglobs retain lexical patterns in word contexts", () => {
      for (const operator of ["@", "?", "*", "!", "+"]) {
        const pattern = `${operator}(a|b)`;
        for (const { name, source, enabled, accepted = enabled } of [
          { name: "argument", source: `: $${pattern}\n`, enabled: false },
          { name: "assignment", source: `v=$${pattern}\n`, enabled: false },
          {
            name: "case selector",
            source: `case $${pattern} in a) :;; esac\n`,
            enabled: false,
          },
          {
            name: "case pattern",
            source: `case a in $${pattern}) :;; esac\n`,
            enabled: false,
          },
          {
            name: "delimiter",
            source: `cat <<$${pattern}\nbody\n$${pattern}\n`,
            enabled: false,
          },
          {
            name: "nested command",
            source: `: $(: $${pattern})\n`,
            enabled: false,
          },
          {
            name: "nested pattern",
            source: `: @(c|$${pattern})\n`,
            enabled: false,
          },
          {
            name: "brace alternative",
            source: `: {x,$${pattern}}\n`,
            enabled: false,
          },
          {
            name: "conditional pattern",
            source: `[[ a == $${pattern} ]]\n`,
            enabled: true,
          },
          {
            name: "conditional nested command",
            source: `[[ a == $(: $${pattern}) ]]\n`,
            enabled: true,
          },
          {
            name: "parameter value",
            source: `: \${v:-$${pattern}}\n`,
            enabled: false,
            accepted: true,
          },
          {
            name: "parameter pattern",
            source: `: \${v#$${pattern}}\n`,
            enabled: false,
            accepted: true,
          },
        ]) {
          const result = parser.parse(source, {});
          assert.equal(
            result.status,
            accepted ? 0 : 1,
            `${name}\n${result.output}`,
          );
          if (!accepted) continue;
          const nodes = parseNodes(parser, source);
          if (!enabled) {
            assert.equal(
              nodes.some((node) => node.type === "extglob_pattern"),
              false,
              name,
            );
            assert.equal(
              nodes.some(
                (node) =>
                  node.type === "special_parameter" && node.text === operator,
              ),
              operator !== "+",
              name,
            );
            continue;
          }
          assert.ok(
            nodes.some(
              (node) =>
                node.type === "extglob_pattern" && node.text === pattern,
            ),
            name,
          );
          assert.ok(
            nodes.some((node) => node.type === "literal" && node.text === "$"),
            name,
          );
          assert.equal(
            nodes.some((node) => node.type === "special_parameter"),
            false,
            name,
          );
        }
      }
      for (const source of [': "$@(a|b)"\n', ': "$?(a|b)"\n']) {
        const nodes = parseNodes(parser, source);
        assert.equal(
          nodes.some((node) => node.type === "extglob_pattern"),
          false,
        );
        assert.equal(
          nodes.filter((node) => node.type === "special_parameter").length,
          1,
        );
      }
      const escaped = parseNodes(parser, ": $\\@\\(a\\)\n");
      assert.equal(
        escaped.some((node) => node.type === "extglob_pattern"),
        false,
      );
      assert.equal(
        escaped.some((node) => node.type === "special_parameter"),
        false,
      );
    });

    test("editing a dollar-prefixed extglob switches to command substitution and back", () => {
      const source = "[[ a == $@(a|b) ]]\n";
      const options = { arguments: ["-c"] };
      const remove = { byte: source.indexOf("@"), deleteBytes: 1, insert: "" };
      const restore = { byte: remove.byte, deleteBytes: 0, insert: "@" };
      const original = parser.parse(source, options);
      const fresh = parser.parse(applyEdit(source, remove), options);
      const incremental = parser.parse(source, { ...options, edits: [remove] });
      assert.equal(original.status, 0, original.output);
      assert.equal(fresh.status, 0, fresh.output);
      assert.equal(incremental.status, 0, incremental.output);
      assert.equal(incremental.tree, fresh.tree);
      const repaired = parser.parse(source, {
        ...options,
        edits: [remove, restore],
      });
      assert.equal(repaired.status, 0, repaired.output);
      assert.equal(repaired.tree, original.tree);
    });

    test("whole-subscript all-element candidates stay under the neutral source in every context", () => {
      for (const { source, expected } of [
        {
          source: `: "\${a[@]}" "\${a[*]}" "\${#a[@]}" "\${!a[*]}"`,
          expected: ["@", "*", "@", "*"],
        },
        {
          source: "a[@]=v; a=([*]=v); declare -a a[@]=v; declare -A a[*]=v",
          expected: ["@", "*", "@", "*"],
        },
        {
          source: `{a[@]}>out; : "\${a[b[*]]}"; : $((a[@])); for ((a[*];;)); do :; done`,
          expected: ["@", "*", "@", "*"],
        },
        {
          source: `: "\${a[\\\n@\\\n]}" "\${a[\\\n*\\\n]}"`,
          expected: ["@", "*"],
        },
      ]) {
        const nodes = parseNodes(parser, source);
        const candidates = nodes.filter(
          ({ type }) => type === "subscript_all_elements_candidate",
        );
        assert.deepEqual(
          candidates.map(({ text }) => text),
          expected,
          source,
        );
        for (const candidate of candidates) {
          assert.equal(candidate.field, "candidate");
          assert.equal(candidate.end - candidate.start, 1);
          assert.ok(
            nodes.some(
              ({ type, start, end }) =>
                type === "subscript_source" &&
                start <= candidate.start &&
                candidate.end <= end,
            ),
          );
        }
      }
    });

    test("all-element candidates do not trim, unquote, expand, or split other subscript sources", () => {
      for (const subscript of [
        " @",
        "@ ",
        "\t*\n",
        '"@"',
        "'*'",
        "$'@'",
        "\\@",
        "\\*",
        "@x",
        "x@",
        "@+1",
        "*x",
        "**",
        "(*)",
        "2*3",
        "$x",
        `\${x}`,
        "$(printf @)",
      ]) {
        const source = `: "\${a[${subscript}]}"`;
        assert.deepEqual(
          parseNodes(parser, source).filter(
            ({ type }) => type === "subscript_all_elements_candidate",
          ),
          [],
          source,
        );
      }
    });

    test("all-element candidate boundary edits and EOF repairs match fresh parsing", () => {
      const source = `: "\${a[@]}"`;
      const options = { arguments: ["-c"] };
      const original = parser.parse(source, options);
      assert.equal(original.status, 0, original.output);
      for (const edit of [
        { byte: 7, deleteBytes: 1, insert: "*" },
        { byte: 7, deleteBytes: 1, insert: "i" },
        { byte: 7, deleteBytes: 1, insert: "" },
        { byte: 7, deleteBytes: 0, insert: " " },
        { byte: 8, deleteBytes: 0, insert: " " },
        { byte: 8, deleteBytes: 0, insert: "+1" },
        { byte: 8, deleteBytes: 0, insert: "x" },
        { byte: 7, deleteBytes: 0, insert: "\\\n" },
        { byte: 8, deleteBytes: 0, insert: "\\\n" },
        { byte: 8, deleteBytes: 3, insert: "" },
      ]) {
        const edited = applyEdit(source, edit);
        const fresh = parser.parse(edited, options);
        const incremental = parser.parse(source, { ...options, edits: [edit] });
        assert.equal(incremental.status, fresh.status, edited);
        if (fresh.status === 0) assert.equal(incremental.tree, fresh.tree);
        const undo = {
          byte: edit.byte,
          deleteBytes: Buffer.byteLength(edit.insert),
          insert: Buffer.from(source)
            .subarray(edit.byte, edit.byte + edit.deleteBytes)
            .toString(),
        };
        assert.equal(
          parser.parse(source, { ...options, edits: [edit, undo] }).tree,
          original.tree,
        );
      }
    });

    test("subscript candidate edits and repairs match fresh parsing", () => {
      for (const [before, after] of [
        ["x+1", "x+"],
        ["(x+1)", "(x+1"],
        ["(x+1)", ")x+1("],
        ["b[i]+1", "b[)]+1"],
        ["x+1", '"x+1"'],
        ["x+1", "$(printf 2)+1"],
        ["x+1", "$((1+2))+1"],
        ["x+1", "[x]+1"],
        ["x+1", "x\\\n+1"],
        ["x+1", "日+1"],
        ["x+1", "  "],
        ["x+1", ""],
      ]) {
        const source = `: "\${a[${before}]}"; : tail\n`;
        const edit = {
          byte: 7,
          deleteBytes: Buffer.byteLength(before),
          insert: after,
        };
        const undo = {
          byte: 7,
          deleteBytes: Buffer.byteLength(after),
          insert: before,
        };
        const options = { arguments: ["-c"] };
        const original = parser.parse(source, options);
        const fresh = parser.parse(applyEdit(source, edit), options);
        assert.equal(original.status, 0, original.output);
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(
          parser.parse(source, { ...options, edits: [edit] }).tree,
          fresh.tree,
        );
        assert.equal(
          parser.parse(source, { ...options, edits: [edit, undo] }).tree,
          original.tree,
        );
      }
    });

    test("fixed quote conditions retain dollar-quote source without rescanning", () => {
      const source = `: $'a\\n' $"x" "\${v:-$'\${p}'}" "\${v:-$"x"}" "\${a[$'0']}" "\${v: $'0'}"`;
      const nodes = parseNodes(parser, source);
      assert.deepEqual(
        nodes
          .filter(({ type }) =>
            ["dollar_single_quoted", "locale_quoted"].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["dollar_single_quoted", "$'a\\n'"],
          ["locale_quoted", '$"x"'],
          ["dollar_single_quoted", `$'\${p}'`],
          ["locale_quoted", '$"x"'],
          ["dollar_single_quoted", "$'0'"],
          ["dollar_single_quoted", "$'0'"],
        ],
      );
      assert.ok(
        !nodes.some(
          ({ type, text }) =>
            type === "parameter_expansion" && text === `\${p}`,
        ),
      );
    });

    test("parameter words keep leading angle brackets separate from process substitutions", () => {
      for (const [header, field, prefix, substitution] of [
        ["x:-", "word", "<", "<(echo })"],
        ["x:-", "word", "<", ">(echo })"],
        ["x:-", "word", ">", "<(echo })"],
        ["x:-", "word", ">", ">(echo })"],
        ["x:-", "word", "<<", "<(echo })"],
        ["x#", "pattern", "<", ">(echo })"],
        ["x/a/", "replacement", ">", "<(echo })"],
      ]) {
        const word = prefix + substitution;
        const expansion = `\${${header}${word}}`;
        const actual = nodes(`: ${expansion}\n`);
        assert.equal(
          actual.find((node) => node.field === field)?.text,
          word,
          expansion,
        );
        assert.deepEqual(
          actual
            .filter(
              ({ type, text }) =>
                type === "parameter_expansion" ||
                type === "process_substitution" ||
                type === "command_substitution_body" ||
                (type === "literal" && text === prefix),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["parameter_expansion", expansion],
            ["literal", prefix],
            ["process_substitution", substitution],
            ["command_substitution_body", "echo }"],
          ],
          expansion,
        );
      }
    });

    test("editing adjacent angle brackets preserves separate process and parameter closers", () => {
      const seed = `: \${x:-<<(echo })}\n`;
      for (const [remove, insert, valid] of [
        ["<<", "<", true],
        ["<<", "<>", true],
        [")}", "}", false],
        [")}", ")", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("quoted parameter values protect braces inside complete process spellings", () => {
      for (const [header, word] of [
        ["x:-", "<(echo })tail"],
        ["x:-", "<<(echo })"],
        ["x-", "<(echo })>(echo a}b)"],
        ["x[0]:=", "<(echo >(echo }) })tail"],
        ["x=", ">((echo }) && echo })t"],
        ["!x:+", "<(case a in a) echo };; esac)end"],
        ["x+", "prefix>(echo a}b)"],
      ]) {
        const expansion = `\${${header}${word}}`;
        const source = `: "${expansion}"\n`;
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) =>
              [
                "parameter_expansion",
                "parameter_word",
                "double_quote_text",
                "process_substitution",
              ].includes(type),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["parameter_expansion", expansion],
            ["parameter_word", word],
            ["double_quote_text", word],
          ],
          source,
        );
      }
    });

    test("quoted process text preserves nested quotes, expansions and surrounding braces", () => {
      const value = `a<(echo } '"' \${y:-Y}} $(printf X)})tail`;
      const expansion = `\${x:-${value}}`;
      const word = `{a,"${expansion}"}`;
      assert.deepEqual(
        nodes(`: ${word}\n`)
          .filter(({ type }) =>
            [
              "brace_expansion",
              "parameter_expansion",
              "parameter_word",
              "single_quoted",
              "command_substitution",
              "process_substitution",
              "double_quote_text",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["brace_expansion", word],
          ["parameter_expansion", expansion],
          ["parameter_word", value],
          ["double_quote_text", "a<(echo } "],
          ["single_quoted", "'\"'"],
          ["double_quote_text", " "],
          ["parameter_expansion", `\${y:-Y}`],
          ["parameter_word", "Y"],
          ["double_quote_text", "Y"],
          ["double_quote_text", "} "],
          ["command_substitution", "$(printf X)"],
          ["double_quote_text", "})tail"],
        ],
      );
    });

    test("quoted process boundaries stay local to each inherited parameter word", () => {
      const inner = `\${y:-<(echo } \${z:-Z}})end}`;
      const outer = `\${x:-${inner}}`;
      assert.deepEqual(
        nodes(`cat <<E\n${outer}\nE\n`)
          .filter(({ type }) => type === "parameter_expansion")
          .map(({ text }) => text),
        [outer, inner, `\${z:-Z}`],
      );
      for (const [source, expected] of [
        [`: "\${x:-\\<(echo })tail}"`, `\${x:-\\<(echo }`],
        [`: "\${x:-<(echo }tail}"`, `\${x:-<(echo }`],
        [`: "\${x:-<(}"`, `\${x:-<(}`],
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) => type === "parameter_expansion")
            .map(({ text }) => text),
          [expected],
          source,
        );
      }
    });

    test("editing a quoted process boundary changes which brace closes the parameter", () => {
      const seed = `: "\${x:-<(echo $v})tail}"\n`;
      assertEditRoundTrip(parser, {
        seed,
        remove: ")",
        insert: "",
        valid: true,
      });
      assertEditRoundTrip(parser, {
        seed,
        remove: "tail}",
        insert: "tail",
        valid: false,
      });
      assertEditRoundTrip(parser, {
        seed: `: "\${a:-<(}"\n: "\${b:-<(echo }end}"\n`,
        remove: "end",
        insert: ")end",
        valid: true,
      });
    });

    test("quoted parameter value words preserve single-quoted source boundaries", () => {
      for (const header of [
        "x:-",
        "x-",
        "x:+",
        "x+",
        "x:=",
        "x=",
        "x:?",
        "x?",
        "x[0]:-",
        "!x:-",
        "10:-",
        "@:-",
      ]) {
        const expansion = `\${${header}'"'}`;
        const source = `: {a,"${expansion}"}; : tail\n`;
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes
            .filter(({ type }) =>
              [
                "brace_expansion",
                "parameter_expansion",
                "single_quoted",
                "single_quote_content",
              ].includes(type),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["brace_expansion", `{a,"${expansion}"}`],
            ["parameter_expansion", expansion],
            ["single_quoted", "'\"'"],
            ["single_quote_content", '"'],
          ],
          source,
        );
      }
    });

    test("single-quoted parameter source retains braces and expansion spellings", () => {
      for (const content of [
        "",
        "a}b",
        `\${y} $(printf Y) \`printf Y\``,
        '\\"',
        "日}😀",
      ]) {
        const expansion = `\${x:-'${content}'}`;
        const source = `: "${expansion}"; : tail\n`;
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "single_quoted")
            .map(({ text }) => text),
          [`'${content}'`],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "single_quote_content")
            .map(({ text }) => text),
          content === "" ? [] : [content],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "parameter_expansion")
            .map(({ text }) => text),
          [expansion],
        );
        assert.ok(
          !nodes.some(({ type }) =>
            ["command_substitution", "backquote_substitution"].includes(type),
          ),
        );
      }
    });

    test("quoted parameter single-quote boundaries respect backslash parity", () => {
      const source = `: "\${x:-\\'}"\n`;
      const original = parser.parse(source, { arguments: ["-c"] });
      assert.equal(original.status, 0, original.output);
      for (const { insert, status } of [
        { insert: "", status: 0 },
        { insert: "\\", status: 1 },
        { insert: "\\\\", status: 0 },
        { insert: "\\\\\\", status: 1 },
      ]) {
        const edit = { byte: source.indexOf("\\"), deleteBytes: 0, insert };
        const editedSource = applyEdit(source, edit);
        const fresh = parser.parse(editedSource, { arguments: ["-c"] });
        assert.equal(fresh.status, status, editedSource + fresh.output);
        const edited = parser.parse(source, {
          arguments: ["-c"],
          edits: [edit],
        });
        assert.equal(edited.status, status, edited.output);
        if (status === 0) {
          assert.equal(edited.tree, fresh.tree);
          const nodes = parseNodes(parser, editedSource);
          assert.ok(
            nodes.some(
              ({ type, text }) =>
                type === "double_quote_escape" && text === "\\'",
            ),
          );
          assert.ok(!nodes.some(({ type }) => type === "single_quoted"));
        }
        const restore = {
          byte: edit.byte,
          deleteBytes: Buffer.byteLength(insert),
          insert: "",
        };
        assert.equal(
          parser.parse(editedSource, { arguments: ["-c"], edits: [restore] })
            .tree,
          original.tree,
        );
      }
      const ordinary = parseNodes(parser, ': "\\\'"\n');
      assert.deepEqual(
        ordinary
          .filter(({ type }) => type === "double_quote_text")
          .map(({ text }) => text),
        ["\\'"],
      );
    });

    for (const { name, body, quoted, suffix = "" } of [
      { name: "closing brace argument", body: ": };" },
      { name: "closing brace word prefix", body: ": }x;" },
      { name: "closing brace case pattern", body: "case x in }) :;; esac;" },
      { name: "closing brace redirect operand", body: ": >};" },
      { name: "closing brace inside a group", body: "{ : }; :; };" },
      { name: "opening brace input process prefix", body: "{<(:); :;" },
      { name: "opening brace output process prefix", body: "{>(:); :;" },
      {
        name: "opening brace in a later case pattern",
        body: "case x in x) :;; {) :;; esac;",
      },
      { name: "single quoted double quote", body: ": '\"';", quoted: true },
      { name: "adjacent substitution suffix", body: ":;", suffix: "x" },
    ]) {
      test(`command lookahead boundaries preserve ${name}`, () => {
        for (const [opener, closer, type] of [
          ["$(", ")", "command_substitution"],
          ["${ ", "}", "current_shell_substitution"],
          ["${| ", "}", "reply_substitution"],
        ]) {
          const substitution = `${opener}${body} ${closer}`;
          const word = `{a,${quoted ? `"${substitution}"` : substitution}${suffix}}`;
          const source = `: ${word}\n`;
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "brace_expansion")
              .map(({ text }) => text),
            [word],
          );
          assert.deepEqual(
            nodes.filter((node) => node.type === type).map(({ text }) => text),
            [substitution],
          );
          const remove = {
            byte: source.indexOf(substitution) + substitution.length - 1,
            deleteBytes: 1,
            insert: "",
          };
          const undo = { byte: remove.byte, deleteBytes: 0, insert: closer };
          const fresh = parser.parse(source, { arguments: ["-c"] });
          assert.equal(
            parser.parse(source, { arguments: ["-c"], edits: [remove, undo] })
              .tree,
            fresh.tree,
          );
        }
      });
    }

    test("braced substitution endings remain fixed across surrounding commands", () => {
      const source = `: {a,\${ : }; }}\n: {a,"\${| : '"'; }"}\n: \${ :; }x; :\n`;
      const nodes = parseNodes(parser, source);
      assert.deepEqual(
        nodes
          .filter(({ type }) =>
            ["current_shell_substitution", "reply_substitution"].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["current_shell_substitution", `\${ : }; }`],
          ["reply_substitution", `\${| : '"'; }`],
          ["current_shell_substitution", `\${ :; }`],
        ],
      );
      const remove = {
        byte: source.lastIndexOf("}x"),
        deleteBytes: 1,
        insert: "",
      };
      const restore = { byte: remove.byte, deleteBytes: 0, insert: "}" };
      const repaired = parser.parse(source, {
        arguments: ["-c"],
        edits: [remove, restore],
      });
      assert.equal(repaired.status, 0, repaired.output);
      assert.equal(
        repaired.tree,
        parser.parse(source, { arguments: ["-c"] }).tree,
      );
    });

    test("reserved closing braces cannot become braced substitution commands", () => {
      for (const body of [
        ":; }x; :;",
        "}x;",
        ": && }x;",
        ": | }x;",
        "! }x;",
        "time }x;",
        "coproc }x;",
        "if :; then }x; fi;",
        "while :; do }x; done;",
        "{ :; }x; };",
        "( :; }x; );",
        "case x in x) }x;; esac;",
        "f() { }x; };",
        "$( :; }x; :);",
        '"$( :; }x; :)";',
      ]) {
        for (const opener of ["${ ", "${| "]) {
          const source = `: ${opener}${body} }\n`;
          const fresh = parser.parse(source, { arguments: ["-c"] });
          assert.equal(fresh.status, 1, source + fresh.output);
          const repair = {
            byte: source.indexOf("}x"),
            deleteBytes: 0,
            insert: "\\",
          };
          const expected = parser.parse(applyEdit(source, repair), {
            arguments: ["-c"],
          });
          assert.equal(expected.status, 0, expected.output);
          const repaired = parser.parse(source, {
            arguments: ["-c"],
            edits: [repair],
          });
          assert.equal(repaired.status, 0, repaired.output);
          assert.equal(repaired.tree, expected.tree);
        }
      }
    });

    test("braced substitution context preserves literal closing-brace words", () => {
      for (const source of [
        `: \${ : }x; }\n`,
        `: \${ x=1 }x; }\n`,
        `: \${ >x }x; }\n`,
        `: \${ : >}x; }\n`,
        `: \${ case }x in }x) :;; esac; }\n`,
        `: \${ for x in }x; do :; done; }\n`,
        `: \${ \`}x; :\`; }\n`,
        "{ :; }x; }\n",
      ]) {
        const nodes = parseNodes(parser, source);
        assert.ok(
          nodes.some(({ type, text }) => type === "literal" && text === "}x"),
          source,
        );
      }
    });

    test("combined prefix and postfix updates retain arithmetic source", () => {
      for (const expression of ["++x++", "++x--", "--x++", "--x--"]) {
        for (const source of [
          `: $((${expression}))\n`,
          `((${expression}))\n`,
          `for ((${expression};0;)); do :; done\n`,
          `: \${x: ${expression}}\n`,
          `: \${x:0:${expression}}\n`,
        ]) {
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "arithmetic_source_expression")
              .map(({ text }) => text),
            [expression],
          );
          const remove = {
            byte: source.indexOf(expression),
            deleteBytes: 2,
            insert: "",
          };
          const edited = parser.parse(source, {
            arguments: ["-c"],
            edits: [remove],
          });
          assert.equal(edited.status, 0, edited.output);
          assert.equal(
            edited.tree,
            parser.parse(applyEdit(source, remove), { arguments: ["-c"] }).tree,
          );
          const undo = {
            byte: remove.byte,
            deleteBytes: 0,
            insert: expression.slice(0, 2),
          };
          assert.equal(
            parser.parse(source, { arguments: ["-c"], edits: [remove, undo] })
              .tree,
            parser.parse(source, { arguments: ["-c"] }).tree,
          );
        }
      }
    });

    test("ERE source fragments preserve process substitutions inside groups", () => {
      for (const [pattern, substitution, fragment] of [
        ["([a<(:))", "<(:)", "[a"],
        ["({a>(:)})", ">(:)", "{a"],
        ["([a<\\\n(:))", "<\\\n(:)", "[a"],
      ]) {
        const source = `[[ x =~ ${pattern} ]]; : tail\n`;
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "process_substitution")
            .map(({ text }) => text),
          [substitution],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "regex_source_fragment")
            .map(({ text }) => text),
          [fragment],
        );
        const remove = {
          byte: source.indexOf(substitution),
          deleteBytes: 1,
          insert: "",
        };
        const edited = parser.parse(source, {
          arguments: ["-c"],
          edits: [remove],
        });
        assert.equal(edited.status, 0, edited.output);
        assert.equal(
          edited.tree,
          parser.parse(applyEdit(source, remove), { arguments: ["-c"] }).tree,
        );
        const undo = {
          byte: remove.byte,
          deleteBytes: 0,
          insert: substitution[0],
        };
        assert.equal(
          parser.parse(source, { arguments: ["-c"], edits: [remove, undo] })
            .tree,
          parser.parse(source, { arguments: ["-c"] }).tree,
        );
      }
    });

    for (const entry of cases) {
      test(entry.name, () => {
        const accepted = !entry.error;
        const parsed = parser.parse(entry.source, {});
        assert.equal(parsed.status, accepted ? 0 : 1, parsed.output);
        if (!accepted) return;
        const nodes = parseNodes(parser, entry.source);
        const patterns = nodes.filter(({ type }) => type === "extglob_pattern");
        if (entry.pattern === null) assert.deepEqual(patterns, []);
        else
          assert.ok(
            patterns.some(({ text }) => text === entry.pattern),
            parsed.tree,
          );
        if (entry.brace)
          assert.ok(
            nodes.some(({ type }) => type === "brace_expansion"),
            parsed.tree,
          );
        const at = entry.source.indexOf("(");
        if (at >= 0) {
          const remove = { byte: at, deleteBytes: 1, insert: "" };
          const damaged = applyEdit(entry.source, remove);
          const fresh = parser.parse(damaged, {});
          const edited = parser.parse(entry.source, { edits: [remove] });
          if (fresh.status === 0) assert.equal(edited.tree, fresh.tree);
          const undo = { byte: at, deleteBytes: 0, insert: "(" };
          assert.equal(
            parser.parse(entry.source, { edits: [remove, undo] }).tree,
            parsed.tree,
          );
        }
      });
    }

    test("source setting commands do not switch fixed parsing conditions", () => {
      const source = "shopt -s extglob extquote\n: @(a|b)\n";
      const edit = { byte: 7, deleteBytes: 1, insert: "u" };
      const original = parser.parse(source, {});
      const fresh = parser.parse(applyEdit(source, edit), {});
      assert.equal(original.status, 1);
      assert.equal(fresh.status, original.status);
      assert.equal(fresh.tree, original.tree);
    });
  });
}
