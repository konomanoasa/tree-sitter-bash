import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { grammars } from "../scripts/tree-sitter.js";
import {
  assertOutsideErrors,
  cstFingerprint,
  sourceNodes,
} from "./support/cst.js";
import {
  applyEdit,
  assertEditRoundTrip,
  createCliParser,
  parseNodes,
} from "./support/parser.js";
import { nestedHereDocuments } from "./support/workloads.js";

const delimiterCases = [
  {
    name: "delimiter-quoted-value",
    word: `"\${x:-$'ab'}"`,
    end: `\${x:-ab}`,
  },
  {
    name: "delimiter-unquoted-value",
    word: `\${x:-$'ab'}`,
    end: `\${x:-'ab'}`,
  },
  {
    name: "delimiter-quoted-pattern",
    word: `"\${x#$'ab'}"`,
    end: `\${x#'ab'}`,
  },
  {
    name: "delimiter-quoted-subscript",
    word: `"\${a[$'ab']}"`,
    end: `\${a[ab]}`,
  },
  {
    name: "delimiter-quoted-substring",
    word: `"\${x:$'0'}"`,
    end: `\${x:0}`,
  },
  {
    name: "delimiter-nested-pattern",
    word: `"\${x:-\${y#$'ab'}}"`,
    end: `\${x:-\${y#'ab'}}`,
  },
  {
    name: "delimiter-nested-value",
    word: `"\${x#\${y:-$'ab'}}"`,
    end: `\${x#\${y:-ab}}`,
  },
  {
    name: "delimiter-replacement",
    word: `"\${x/a/$'ab'}"`,
    end: `\${x/a/'ab'}`,
  },
  {
    name: "delimiter-locale-value",
    word: `"\${x:-$"ab"}"`,
    end: `\${x:-ab}`,
  },
  {
    name: "delimiter-locale-subscript",
    word: `"\${a[$"ab"]}"`,
    end: `\${a[ab]}`,
  },
  {
    name: "delimiter-ansi-inner-quote",
    word: `"\${x:-$'a\\"b'}"`,
    end: `\${x:-ab}`,
  },
  {
    name: "delimiter-ansi-inner-escape",
    word: `"\${x:-$'a\\tb'}"`,
    end: `\${x:-a\tb}`,
  },
  {
    name: "delimiter-ansi-backslash",
    word: `"\${x:-$'a\\\\b'}"`,
    end: `\${x:-a\\b}`,
  },
  {
    name: "delimiter-ansi-brace",
    word: `"\${x:-$'a}b'}"`,
    end: `\${x:-a}b}`,
  },
  {
    name: "delimiter-lone-quote-quoted-pattern",
    word: `"\${x#$'\\''}"`,
    end: `\${x#\\'}`,
  },
  {
    name: "delimiter-lone-quote-unquoted-value",
    word: `\${x:-$'\\x27'}`,
    end: `\${x:-\\'}`,
  },
  {
    name: "delimiter-lone-quote-after-nul",
    word: `\${x#$'\\'\\0'}`,
    end: `\${x#\\'}`,
  },
  {
    name: "delimiter-two-quotes-quoted-pattern",
    word: `"\${x#$'\\'\\''}"`,
    end: `\${x#''\\'''\\'''}`,
  },
  {
    name: "delimiter-ordinary-ansi",
    word: "$'ab'",
    end: "ab",
  },
  {
    name: "delimiter-ordinary-locale",
    word: '$"ab"',
    end: "ab",
  },
  {
    name: "delimiter-pid-parameter-before-single-quote",
    word: "$$'a'",
    end: "$$a",
  },
  {
    name: "delimiter-pid-parameter-before-double-quote",
    word: '$$"a"',
    end: "$$a",
  },
  {
    name: "delimiter-pid-parameter-before-brace",
    word: `$\${`,
    end: `$\${`,
  },
  {
    name: "delimiter-quoted-pid-parameter-before-single-quote",
    word: `"\${v:-$$'a'}"`,
    end: `\${v:-$$'a'}`,
  },
  {
    name: "delimiter-nested-command",
    word: `"$(printf \${x:-$'ab'})"`,
    end: `$(printf \${x:-ab})`,
  },
  {
    name: "delimiter-array-lines-in-parameter-and-command-words",
    word: `\${v:-$(a=(x\\\\\ny))}$(echo \${v:-$(a=(x\\\\\ny))})`,
    end: `\${v:-$(a=(x\\\\ y))}$(echo \${v:-$(a=(x\\y))})`,
    nestedEnd: `\${v:-$(a=(x\\y))}$(echo \${v:-$(a=(x\\y))})`,
  },
  {
    name: "delimiter-combined-conditions",
    word: `@("\${x:-$'ab'}"|c)`,
    end: `@("\${x:-ab}"|c)`,
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-crossing-parameter",
    word: `@(\${x-)}`,
    end: `@(\${x-)}`,
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-command-spaces",
    word: "@($(printf  A)|q)",
    end: "@($(printf  A)|q)",
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-command-redirection",
    word: "@($(printf >f A)|q)",
    end: "@($(printf >f A)|q)",
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-quoted-suffix",
    word: '@($(printf  A)|q)""',
    end: "@($(printf  A)|q)",
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-enclosed-in-double-quotes",
    word: '"@($(printf  A)|q)"',
    end: "@($(printf A)|q)",
  },
  {
    name: "delimiter-extglob-enclosing-double-quotes",
    word: '@("$(printf  A)"|q)',
    end: '@("$(printf A)"|q)',
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-enclosing-parameter",
    word: `@(\${x:-$(printf  A)}|q)`,
    end: `@(\${x:-$(printf  A)}|q)`,
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-enclosed-in-parameter",
    word: `\${x:-@($(printf  A)|q)}`,
    end: `\${x:-@($(printf A)|q)}`,
  },
  {
    name: "delimiter-extglob-nested-command-quotes",
    word: '@($(printf  "$(printf  A)")|q)',
    end: '@($(printf  "$(printf A)")|q)',
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-nested-pattern-and-following-command",
    word: "@(@($(printf  A)|q)|r)$(printf  B)",
    end: "@(@($(printf  A)|q)|r)$(printf B)",
    requiresPatternContext: true,
  },
  {
    name: "delimiter-extglob-enclosed-in-command",
    word: "$(printf @($(printf  A)|q))",
    end: "$(printf @($(printf  A)|q))",
    requiresPatternContext: true,
  },
  {
    name: "delimiter-arithmetic-command-start",
    word: "$( ((1)) )",
    end: "$( ((1)))",
  },
  {
    name: "delimiter-arithmetic-quoted-parameter-renders-process-redirection",
    word: `$(("\${x#>(printf >f $(printf  y))}"))`,
    end: `$(("\${x#>(printf $(printf y) > f)}"))`,
  },
  {
    name: "delimiter-cancelled-negation-subshell",
    word: "$(! ! (a) | b)",
    end: "$( ( a ) | b)",
  },
  {
    name: "delimiter-conditional-double-negation",
    word: "$([[ ! ! -n a || ! ! ! -z b ]])",
    end: "$([[ -n a || ! -z b ]])",
  },
  {
    name: "delimiter-conditional-empty-regex-operands",
    word: "$([[ a =~ &&\n( b =~ ) ]])",
    end: "$([[ a =~  && ( b =~  ) ]])",
  },
  {
    name: "delimiter-regex-group-closes-inside-a-parameter-before-a-conjunction",
    word: `$([[ x =~ (\${x:-)}&&a ]])`,
    end: `$([[ x =~ (\${x:-)} && -n a ]])`,
  },
  {
    name: "delimiter-regex-group-retains-inner-conjunction",
    word: "$([[ ( a =~ (x&&y))&&b ]])",
    end: "$([[ ( a =~ (x&&y) ) && -n b ]])",
  },
  {
    name: "delimiter-regex-group-and-process-substitution-around-conjunction",
    word: "$([[ a =~ (x|&&y)|&&>(:) ]])",
    end: "$([[ a =~ (x|&&y)| && -n >(:) ]])",
  },
  {
    name: "delimiter-regex-bar-and-stderr-pipeline-before-append-redirection",
    word: "$([[ a =~ |&&b ]]|&&>>out)",
    end: "$([[ a =~ | && -n b ]] 2>&1 | &>> out)",
  },
  {
    name: "delimiter-regex-hash-before-adjacent-conditional-negation",
    word: "$([[ a =~ |#x|&&!(b) ]])",
    end: "$([[ a =~ |#x| && ! ( -n b ) ]])",
  },
  {
    name: "delimiter-conditional-comment-after-empty-regex-and-logical-or",
    word: "$([[ a =~ && b||# comment\nc ]])",
    end: "$([[ a =~  && -n b || -n c ]])",
  },
  {
    name: "delimiter-leading-newline-subshell",
    word: "$(\n(a))",
    end: "$( ( a ))",
  },
  {
    name: "delimiter-background-brace-group",
    word: "$({ a &})",
    end: "$({ a & })",
  },
  {
    name: "delimiter-descriptor-move-word",
    word: "$(a <&x-)",
    end: "$(a 0<&x-)",
  },
  {
    name: "delimiter-descriptor-close-followed-by-an-argument",
    word: "$(echo 3<&-x)",
    end: "$(echo x 3>&-)",
  },
  {
    name: "delimiter-scalar-assignment-after-parentheses",
    word: "$(x=(a b)c)",
    end: "$(x=(a b)c)",
  },
];

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createCliParser(grammar);
    });
    after(() => {
      parser?.close();
    });
    for (const [name, source, bodies] of [
      [
        "parameter closing parenthesis",
        `: "$((cat) <<'E'\n\${x-)}\n)"\n`,
        ["${x-"],
      ],
      [
        "parameter opening parenthesis",
        `: "$((cat) <<'E'\n\${x-(}\n)\n)"\n`,
        [`\${x-(}\n)\n`],
      ],
      ["multibyte body", ': "$((cat) <<E\n日本語\n)"\n', ["日本語\n"]],
      ["partial body line", ': "$((cat) <<E\nx)"\n', ["x"]],
      ["plain body", ': "$((cat) <<E\nx\n)"\n', ["x\n"]],
      ["operator body", ': "$((cat) <<E\n;\n)"\n', [";\n"]],
      ["comment parentheses", ': "$((cat) <<E\n# )\n)"\n', ["# )\n"]],
      [
        "hash before an unmatched parenthesis",
        ': "$((cat) <<E\n# (\n)"\n',
        ["# (\n"],
      ],
      [
        "hash before an unmatched quote",
        ': "$((cat) <<E\n# "\n)"\n',
        ['# "\n'],
      ],
      ["quoted body", ": \"$((cat) <<'E'\n$x\n)\"\n", ["$x\n"]],
      [
        "nested substitution",
        ': "$(printf "%s" "$((cat) <<E\nx\n)")"\n',
        ["x\n"],
      ],
      ["parameter value", `: "\${v:-$((cat) <<E\nx\n)}"\n`, ["x\n"]],
      ["terminated body", ': "$((cat) <<E\nx\nE\n)"\n', ["x\n"]],
      ["pending at close", ': "$((cat) <<E)"\n', []],
      ["ordinary inherited body", ': "$(cat <<E)"\nx\nE\n', ["x\n"]],
      ["multiple bodies", ': "$((cat) <<A <<B\nx\nA\ny\n)"\n', ["x\n", "y\n"]],
    ]) {
      test(`here-document ranges and following commands survive editing for ${name}`, () => {
        const seed = `echo BEFORE\n${source}echo AFTER\n`;
        const parsed = parser.parse(seed, { arguments: ["-c"] });
        assert.equal(parsed.status, 0, parsed.output);
        const nodes = sourceNodes(parsed.tree, seed);
        assert.deepEqual(
          nodes
            .filter(
              ({ type }) =>
                type === "here_document_body" ||
                type === "quoted_here_document_body",
            )
            .map(({ text }) => text),
          bodies,
        );
        assertOutsideErrors(
          nodes,
          "simple_command",
          ["echo BEFORE", "echo AFTER"],
          parsed.output,
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "AFTER",
          insert: "FINAL",
          valid: true,
        });
        if (seed.includes("\nx\n"))
          assertEditRoundTrip(parser, {
            seed,
            remove: "\nx\n",
            insert: "\ny\n",
            valid: true,
          });
      });
    }
    test("a substitution inside an outer document bounds only its own body", () => {
      for (const ending of ["", "E\n"]) {
        const candidate = `$((cat) <<E\nx\n${ending})`;
        const seed = `cat <<OUT\n${candidate} tail\nOUT\necho AFTER\n`;
        const parsed = parser.parse(seed, { arguments: ["-c"] });
        assert.equal(parsed.status, 0, parsed.output);
        const nodes = sourceNodes(parsed.tree, seed);
        assert.deepEqual(
          nodes
            .filter((n) => n.type === "here_document_body")
            .map((n) => n.text),
          [`${candidate} tail\n`, "x\n"],
        );
        assert.deepEqual(
          nodes
            .filter((n) => n.type === "here_document_end_text")
            .map((n) => n.text),
          ending ? ["E", "OUT"] : ["OUT"],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "x\n",
          insert: "日本語\n",
          valid: true,
        });
      }
    });
    test("an outer delimiter match uses the entire physical line", () => {
      const seed = "cat <<OUT\n$((cat) <<E\nOUT) tail\nOUT\necho AFTER\n";
      const parsed = parser.parse(seed, { arguments: ["-c"] });
      assert.equal(parsed.status, 0, parsed.output);
      const nodes = sourceNodes(parsed.tree, seed);
      assert.deepEqual(
        nodes.filter((n) => n.type === "here_document_body").map((n) => n.text),
        ["$((cat) <<E\nOUT) tail\n", "OUT"],
      );
      assert.deepEqual(
        nodes
          .filter((n) => n.type === "here_document_end_text")
          .map((n) => n.text),
        ["OUT"],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: "OUT) tail",
        insert: "E) tail",
        valid: true,
      });
    });
    test("a bounded delimiter substitution keeps expansion fields only outside its document body", () => {
      for (const [contents, substitution, bodies, parameters] of [
        ["$[1)]", "$[1)", ["$[1", ")\nBODY\n"], []],
        [`\${x-)}`, `\${x-)`, [`\${x-`, ")\nBODY\n"], []],
        [`\${x-`, `\${x-\n)`, [`\${x-\n`, "BODY\n"], []],
        [
          `\${x-\${y:-v}`,
          `\${x-\${y:-v}\n)`,
          [`\${x-\${y:-v}\n`, "BODY\n"],
          [],
        ],
        [
          `\${p:-v}\${x-)}`,
          `\${p:-v}\${x-)`,
          [`\${p:-v}\${x-`, ")\nBODY\n"],
          [],
        ],
        [`x\nE\n\${x-)}`, `x\nE\n\${x-)`, ["x\n", ")\nBODY\n"], []],
        [
          `\${x-\nE\n\${y:-v}`,
          `\${x-\nE\n\${y:-v}\n)`,
          [`\${x-\n`, "BODY\n"],
          ["y"],
        ],
        [
          `\${x-$(printf  hi))}`,
          `\${x-$(printf  hi))`,
          [`\${x-$(printf  hi)`, ")\nBODY\n"],
          [],
        ],
      ]) {
        const head = "$((cat) <<E\n";
        const seed = `cat <<${head}${contents}\n)\nBODY\n`;
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(matchingTexts(nodes, "command_substitution"), [
          head + substitution,
        ]);
        assert.deepEqual(matchingTexts(nodes, "here_document_body"), bodies);
        assert.deepEqual(
          nodes.filter((n) => n.field === "parameter").map((n) => n.text),
          parameters,
        );
      }
      const seed = `cat <<$((cat) <<E\n\${x-v}\n)\nBODY\n`;
      for (const insert of [`\${x-)}`, `\${x-`, `\${x-\${y:-v}`])
        assertEditRoundTrip(parser, {
          seed,
          remove: `\${x-v}`,
          insert,
          valid: true,
        });
    });
    function matchingTexts(nodes, ...types) {
      return nodes
        .filter(({ type }) => types.includes(type))
        .map(({ text }) => text);
    }
    for (const delimiter of ["':'", ":"]) {
      test(`a substitution candidate matches <<${delimiter} after rendering the nested command`, () => {
        const nested = "$(\n:\n)";
        const candidate = `$((cat) <<${delimiter}\n${nested}\n:\nprintf AFTER\n)`;
        const seed = `printf '<%s>\\n' "${candidate}"`;
        const nodes = parseNodes(parser, seed);
        const quoted = delimiter === "':'";
        const body = quoted
          ? "quoted_here_document_body"
          : "here_document_body";
        assert.deepEqual(
          matchingTexts(nodes, "command_substitution"),
          quoted ? [candidate] : [candidate, nested],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === body || type === "here_document_end")
            .map(({ field, text }) => [field, text]),
          [
            ["body", `${nested}\n`],
            ["end", ":\n"],
          ],
        );
        assert.ok(
          matchingTexts(nodes, "simple_command").includes("printf AFTER"),
        );
      });
    }
    test("ordinary substitutions and protected dollar signs keep the original terminator", () => {
      for (const start of ["$( (cat) <<':'\n$(", "$((cat) <<':'\n\\$("]) {
        const seed = `echo "${start}\n:\n)\n:\nprintf AFTER\n)"`;
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(
          matchingTexts(nodes, "command_substitution", "double_quote_text"),
          [`${start}\n:\n)`, "\n:\nprintf AFTER\n)"],
        );
      }
    });
    test("candidate quoting controls array line joining in a rendered terminator", () => {
      const line = "$(a=(x\\\\\ny))";
      for (const [quote, delimiter] of [
        ["", "$(a=(x\\y))"],
        ['"', "$(a=(x\\\\ y))"],
      ]) {
        const seed = `echo ${quote}$((cat) <<'${delimiter}'\n${line}\nprintf AFTER\n)${quote}\n`;
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(matchingTexts(nodes, "here_document_end_text"), [
          line,
        ]);
        assert.ok(
          matchingTexts(nodes, "simple_command").includes("printf AFTER"),
        );
      }
    });
    test("rendered terminators retain the entire source of the matching line", () => {
      for (const [redirect, body, end, text = end] of [
        ["<<'$(:)'", "A\n", "$(\n:\n)"],
        ["<<'# $(:)'", "", "# $(\n:\n)"],
        ["<<'X$(printf ok)Y'", "", "X$(printf    ok)Y"],
        ["<<'$(printf a)'", "$(printf a) \n", "$(printf \\\na)"],
        ["<<'b)'", "$(printf a\n", "b\n)"],
        ["<<'b)'", "$(printf a\n", "\nb\n)"],
        [`<<'b")'`, '$(echo  "a\n', 'b"\n)'],
        ["<<-'$(:)'", "", "\t$(\n\t:\n\t)", "$(\n\t:\n\t)"],
      ]) {
        const seed = `echo "$((cat) ${redirect}\n${body}${end}\nprintf AFTER\n)"`;
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(
          matchingTexts(nodes, "quoted_here_document_body"),
          body ? [body] : [],
          seed,
        );
        assert.deepEqual(
          matchingTexts(nodes, "here_document_end", "here_document_end_text"),
          [`${end}\n`, text],
          seed,
        );
        assert.ok(
          matchingTexts(nodes, "simple_command").includes("printf AFTER"),
          seed,
        );
      }
    });
    test("a removed inner terminator leaves the candidate bounded by its own closer", () => {
      const seed = `echo "$((cat) <<':'\n$(\n:\n)\n) tail"\n`;
      const nodes = parseNodes(parser, seed);
      assert.deepEqual(
        matchingTexts(
          nodes,
          "quoted_here_document_body",
          "here_document_end_text",
          "double_quote_text",
        ),
        ["$(\n:\n)\n", " tail"],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: ") tail",
        insert: ":\n) tail",
        valid: true,
      });
    });
    test("an outer document reads candidates directly until another command input intervenes", () => {
      const candidate = `$((cat) <<'$(:)'\n$(\n:\n)\nprintf AFTER\n)`;
      for (const [input, expected] of [
        [candidate, ["$(\n:\n)\nprintf AFTER\n", "OUT"]],
        [`\${x:-${candidate}}`, ["$(\n:\n)\nprintf AFTER\n", "OUT"]],
        [`$(printf %s "${candidate}")`, ["$(\n:\n)", "OUT"]],
      ]) {
        const nodes = parseNodes(parser, `cat <<OUT\n${input}\nOUT\n`);
        assert.deepEqual(
          matchingTexts(
            nodes,
            "quoted_here_document_body",
            "here_document_end_text",
          ),
          expected,
        );
      }
    });
    test("edits to nested commands and candidate openers recompute the terminator", () => {
      const seed = `echo "$((cat) <<':'\n$(\n:\n)\n:\nprintf AFTER\n)"\n`;
      for (const [remove, insert] of [
        ["$((", "$( ("],
        ["$(\n:\n)", "$(printf a\n:\n)"],
        ["':'", "'$(:)'"],
      ])
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
    });
    test("a process substitution starting with a subshell closes after the here document", () => {
      for (const direction of ["<", ">"]) {
        const substitution = `${direction}((:); : <<E\n)\nE\n)`;
        const nodes = parseNodes(parser, `: ${substitution}\n`);
        assert.deepEqual(
          matchingTexts(
            nodes,
            "process_substitution",
            "subshell",
            "here_document_text",
            "here_document_end",
          ),
          [substitution, "(:)", ")", "E\n"],
          substitution,
        );
      }
    });

    test("an ambiguous substitution restores its bounded input after delimiter and closer edits", () => {
      const seed = 'echo BEFORE\n: "$((cat) <<E\nx\nE\n)"\necho AFTER\n';
      for (const [remove, insert, valid] of [
        ["\nE\n", "\n", true],
        ['\n)"', '\n"', false],
        ["$((", "$( (", true],
      ])
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
    });
    for (const { name, body, ends = [], following = true } of [
      {
        name: "a quoted delimiter before a substitution close",
        ends: ["E\n"],
        body: ": \"$(cat <<'E')\"\nbody\nE\n",
      },
      {
        name: "a continued substitution close",
        ends: ["E\n"],
        body: ': "$(cat <<E\\\n)"\nbody\nE\n',
      },
      {
        name: "a NUL before a substitution close",
        ends: ["E\n"],
        body: ': "$(cat <<E\0)"\nbody\nE\n',
      },
      {
        name: "pending documents in both substitutions",
        ends: ["IN\n", "OUT\n"],
        body: ': "$(cat <<OUT $(cat <<IN))"\ninner\nIN\nouter\nOUT\n',
      },
      {
        name: "a pending outer document",
        following: false,
        body: ': <<OUT "$(echo $(cat <<IN))"\nouter\nOUT\n',
      },
      {
        name: "two pending outer documents",
        following: false,
        body: ': <<OUT1 <<OUT2 "$(echo $(cat <<IN))"\nfirst\nOUT1\nsecond\nOUT2\n',
      },
      {
        name: "an active outer document",
        body: "cat <<OUT\n$(echo $(cat <<IN))\ninner\nIN\nOUT\n",
        ends: ["OUT\n"],
      },
      {
        name: "a nested substitution in a backquote",
        body: ": `echo $(echo $(cat <<IN))`\nbody\nIN\n",
      },
      {
        name: "a nested process substitution",
        ends: ["IN\n"],
        body: ': "$(echo <(cat <<IN))"\nbody\nIN\n',
      },
      {
        name: "a nested substitution in a parameter",
        ends: ["IN\n"],
        body: `: "\${v:-$(echo $(cat <<IN))}"\nbody\nIN\n`,
      },
      {
        name: "a parenthesized substitution body before the close",
        ends: ["E\n"],
        body: ": $((cat) <<E\nE\n)\n",
      },
    ]) {
      test(`${name} preserves input ownership and document ends`, () => {
        const source = `echo BEFORE\n${body}echo AFTER\necho FINAL\n`;
        const parsed = parser.parse(source, { arguments: ["-c"] });
        const nodes = sourceNodes(parsed.tree, source);
        assert.equal(parsed.status, 0, parsed.output);
        assertOutsideErrors(
          nodes,
          "simple_command",
          following
            ? ["echo BEFORE", "echo AFTER", "echo FINAL"]
            : ["echo BEFORE"],
          parsed.output,
        );
        if (!following)
          assert.ok(
            nodes.some(
              ({ type, text }) =>
                type === "here_document_body" &&
                text.endsWith("echo AFTER\necho FINAL\n"),
            ),
            parsed.output,
          );
        assert.deepEqual(
          nodes
            .filter((node) => node.type === "here_document_end")
            .map(({ start, text }) => [start, text]),
          ends.map((end) => [source.indexOf(`\n${end}`) + 1, end]),
          parsed.output,
        );
      });
    }

    for (const [name, body] of [
      ["inside a subshell", ": $((cat <<E\n); :)\nbody\nE\n"],
      ["inside a brace group", ": $(({ cat <<E\n}; :) )\nbody\nE\n"],
      ["inside a conditional", ": $((cat) <<E; [[ x\n]])\nbody\nE\n"],
      ["with a closer before the terminator", ": $((:); : <<E\n)\nE\n)\n"],
    ])
      test(`a substitution candidate whose body starts ${name} is rejected`, () => {
        const source = `${body}echo AFTER\n`;
        const parsed = parser.parse(source, { arguments: ["-c"] });
        assert.equal(parsed.status, 1, parsed.output);
      });

    for (const depth of [1, 2, 4, 8]) {
      for (const quoted of depth === 1 ? [false] : [false, true]) {
        test(`${depth} nested ${quoted ? "quoted" : "unquoted"} substitutions read following source as the inherited body after deletion and repair`, () => {
          const prefix = `echo BEFORE\n: "$(${(quoted ? 'echo "$(' : "echo $(").repeat(depth - 1)}cat <<E`;
          const body = "\nbody\nE\n";
          const suffix = `${(quoted ? ')"' : ")").repeat(depth - 1)})"\necho AFTER\n`;
          const source = prefix + body + suffix;
          const options = { arguments: ["-c"] };
          const original = parser.parse(source, options);
          assert.equal(original.status, 0, original.output);
          const remove = {
            byte: Buffer.byteLength(prefix),
            deleteBytes: body.length,
            insert: "",
          };
          const restore = { byte: remove.byte, deleteBytes: 0, insert: body };
          const broken = applyEdit(source, remove);
          for (const parsed of [
            parser.parse(broken, options),
            parser.parse(source, { ...options, edits: [remove] }),
          ]) {
            const nodes = sourceNodes(parsed.tree, broken);
            assert.equal(parsed.status, 0, parsed.output);
            assertOutsideErrors(
              nodes,
              "simple_command",
              ["echo BEFORE"],
              parsed.output,
            );
            assert.ok(
              nodes.some(
                ({ type, text }) =>
                  type === "here_document_body" && text === "echo AFTER\n",
              ),
              parsed.output,
            );
            assert.ok(
              nodes.every((node) => node.type !== "here_document_end"),
              parsed.output,
            );
          }
          const repaired = parser.parse(source, {
            ...options,
            edits: [remove, restore],
          });
          assert.equal(repaired.status, 0, repaired.output);
          assert.equal(
            cstFingerprint(repaired.tree),
            cstFingerprint(original.tree),
          );
        });
      }
    }

    test("moving a substitution close before its body preserves incremental parsing", () => {
      for (const [open, close] of [
        ["$(", ")"],
        ["`", "`"],
        ["<(", ")"],
        [">(", ")"],
        [`\${ `, "}"],
        [`\${| `, "}"],
      ]) {
        for (const [before, after] of [
          ["echo BEFORE\n: ", "\necho AFTER\n"],
          ["cat <<OUT\n$(: ", ")\nOUT\necho AFTER\n"],
        ]) {
          const body = "cat <<E\nbody\nE\n";
          const seed = `${before}${open}${body}${close}${after}`;
          assertEditRoundTrip(parser, {
            seed,
            remove: body + close,
            insert: `cat <<E${close === "}" ? "; " : ""}${close}\nbody\nE\n`,
            valid: true,
          });
        }
      }
    });

    test("substitution boundaries retain pending documents and allow local completion", () => {
      for (const [name, prefix, closer] of [
        ["command", ": $(cat <<E", ")"],
        ["quoted command", ': "$(cat <<E', ')"'],
        ["nested command", ": $(: $(cat <<E", "))"],
        ["input process", ": <(cat <<E", ")"],
        ["output process", ": >(cat <<E", ")"],
        ["backquote", ": `cat <<E", "`"],
        ["quoted backquote", ': "`cat <<E', '`"'],
        ["current shell", `: \${ cat <<E;`, " }"],
        ["reply", `: \${| cat <<E;`, " }"],
        ["current shell list", `: \${ cat <<E; :;`, " }"],
        ["reply pipeline", `: \${| cat <<E | :;`, " }"],
      ]) {
        const incomplete = `${prefix}${closer}\n`;
        const completion = "\nbody\nE\n";
        const complete = `${prefix}${completion}${closer}\n`;
        const options = { arguments: ["-c"] };
        const fresh = parser.parse(incomplete, options);
        assert.equal(fresh.status, 0, name);
        assert.equal(parser.parse(`${incomplete}E\n`, options).status, 0, name);
        assert.ok(!fresh.tree.includes("here_document_end"));
        const original = parser.parse(complete, options);
        assert.equal(original.status, 0, `${name}\n${original.output}`);
        const insert = {
          byte: Buffer.byteLength(prefix),
          deleteBytes: 0,
          insert: completion,
        };
        const remove = {
          byte: insert.byte,
          deleteBytes: Buffer.byteLength(completion),
          insert: "",
        };
        const broken = parser.parse(complete, { ...options, edits: [remove] });
        assert.equal(broken.status, 0, `${name}\n${broken.output}`);
        for (const [source, edits] of [
          [incomplete, [insert]],
          [complete, [remove, insert]],
        ]) {
          const repaired = parser.parse(source, { ...options, edits });
          assert.equal(repaired.status, 0, `${name}\n${repaired.output}`);
          assert.equal(repaired.tree, original.tree, name);
        }
      }
      const source = "cat <<OUT $(:) `:`\nbody\nOUT\n";
      assert.equal(parser.parse(source, {}).status, 0);
    });

    test("documents declared inside delimiter substitutions accept incomplete expansions as text", () => {
      for (const [declaration, close] of [
        ["$(cat <<E", ")"],
        ["$(echo $(cat <<E)", ")"],
        ["<(cat <<E", ")"],
        ["${ cat <<E", "}"],
        ["${|cat <<E", "}"],
      ]) {
        const seed = `cat << ${declaration}\n$(if)\n\${\n$(x\n\`if\`\nE\n${close}\n$outer\n`;
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(matchingTexts(nodes, "here_document_text"), [
          "$(if)",
          "${",
          "$(x",
          "`if`",
        ]);
        assert.deepEqual(matchingTexts(nodes, "here_document_end_text"), ["E"]);
        assert.deepEqual(matchingTexts(nodes, "parameter_expansion"), [
          "$outer",
        ]);
      }
    });
    test("carried delimiter documents retain quoting, tab stripping and continued terminators", () => {
      const line = "$x $(echo x) $((1+2)) \\$x `echo x`";
      const seed = `cat <<$(cat <<-END <<'Q')\n\t${line}\n\tE\\\nND\n$(if)\nQ\n$outer\n`;
      const nodes = parseNodes(parser, seed);
      assert.deepEqual(matchingTexts(nodes, "here_document_body"), [
        `${line}\n`,
        "$outer\n",
      ]);
      assert.deepEqual(matchingTexts(nodes, "here_document_text"), [line]);
      assert.deepEqual(matchingTexts(nodes, "quoted_here_document_text"), [
        "$(if)",
      ]);
      assert.deepEqual(matchingTexts(nodes, "here_document_end_text"), [
        "E\\\nND",
        "Q",
      ]);
      assert.deepEqual(matchingTexts(nodes, "parameter_expansion"), ["$outer"]);
      assertEditRoundTrip(parser, {
        seed,
        remove: "<<$(",
        insert: "$(",
        valid: true,
      });
      assertEditRoundTrip(parser, {
        seed,
        remove: "$outer",
        insert: "$(if)",
        valid: false,
      });
    });
    test("delimiter rendering and source ownership use the same nested document order", () => {
      for (const [seed, bodies, ends] of [
        [
          ': <<"$(cat <<A)$(cat <<B)"\nONE\nA\nTWO\nB\nLAST\n',
          ["ONE\n", "TWO\n", "LAST\n"],
          ["A", "B"],
        ],
        [
          ': <<A <<"$(cat <<B)"\nONE\nB\nTWO\nA\nLAST\n',
          ["ONE\n", "TWO\n", "LAST\n"],
          ["B", "A"],
        ],
        [
          ': <<"$(cat <<A $(cat <<B))"\nONE\nB\nTWO\nA\nLAST\n',
          ["ONE\n", "TWO\n", "LAST\n"],
          ["B", "A"],
        ],
        [
          ': <<"$( ((cat) <<E\nONE\nE\n) )"\nLAST\n',
          ["ONE\n", "LAST\n"],
          ["E"],
        ],
      ]) {
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(
          nodes
            .filter(
              ({ type }) =>
                type === "here_document_body" ||
                type === "quoted_here_document_body",
            )
            .map(({ text }) => text),
          bodies,
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          ends,
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "ONE",
          insert: "CHANGED",
          valid: true,
        });
      }
    });
    test("arithmetic command fallback defers only newlines consumed by the arithmetic candidate", () => {
      for (const [seed, body] of [
        ["((cat) <<E\nBODY\nE\n)\nprintf AFTER\n", "BODY\n"],
        ["((cat <<E\n)\nBODY\nE\n)\nprintf AFTER\n", "BODY\n"],
        ["((cat) <<E # comment\nBODY\nE\n)\nprintf AFTER\n", "BODY\n"],
        ["v=$( ((cat) <<E\nBODY\nE\n) )\nprintf AFTER\n", "BODY\n"],
        ["v=`((cat) <<E\nBODY\nE\n)`\nprintf AFTER\n", "BODY\n"],
        ["((cat) <<-'E'\n\tBODY\n\tE\n)\nprintf AFTER\n", "BODY\n"],
        ["((cat <<E\n); :)\nBODY\nE\nprintf AFTER\n", "BODY\n"],
        ["( (cat <<E\nBODY\nE\n); :)\nprintf AFTER\n", "BODY\n"],
        ["((cat <<E\nBODY\nE\n); :)\nprintf AFTER\n", "printf AFTER\n"],
        ["((echo $(cat <<E\nBODY\nE\n)); :)\nprintf AFTER\n", "printf AFTER\n"],
        ["((echo `cat <<E\nBODY\nE\n`); :)\nprintf AFTER\n", "BODY\n"],
        ["((: <<E); :)\nBODY\nE\nprintf AFTER\n", "BODY\n"],
      ]) {
        const nodes = parseNodes(parser, seed);
        assert.deepEqual(
          nodes
            .filter(
              ({ type }) =>
                type === "here_document_body" ||
                type === "quoted_here_document_body",
            )
            .map(({ text }) => text),
          [body],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          body.includes("BODY") ? ["E"] : [],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "BODY",
          insert: "CHANGED",
          valid: true,
        });
      }
    });
    test("arithmetic command fallback keeps queued bodies in declaration order", () => {
      const source = "((cat <<A\n) <<B\nONE\nA\nTWO\nB\n)\nprintf AFTER\n";
      const nodes = parseNodes(parser, source);
      assert.deepEqual(
        nodes
          .filter(({ type }) => type === "here_document_body")
          .map(({ text }) => text),
        ["ONE\n", "TWO\n"],
      );
      assert.deepEqual(
        nodes
          .filter(({ type }) => type === "here_document_end_text")
          .map(({ text }) => text),
        ["A", "B"],
      );
      assertEditRoundTrip(parser, {
        seed: source,
        remove: "ONE",
        insert: "CHANGED",
        valid: true,
      });
    });
    test("arithmetic command fallback does not parse quoted body punctuation as commands", () => {
      for (const [source, enclosing] of [
        ["((cat) <<'E'\nBODY ) \" $(\nE\n)\nprintf AFTER\n", "subshell"],
        [
          ": {a,$( ((cat) <<'E'\nBODY ) \" $(\nE\n) )}\nprintf AFTER\n",
          "brace_expansion",
        ],
        [
          "cat <( ((cat) <<'E'\nBODY ) \" $(\nE\n) )\nprintf AFTER\n",
          "process_substitution",
        ],
      ]) {
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "quoted_here_document_body")
            .map(({ text }) => text),
          ['BODY ) " $(\n'],
        );
        assert.ok(nodes.some(({ type }) => type === enclosing));
        assert.equal(
          nodes.filter(({ type }) => type === "simple_command").at(-1)?.text,
          "printf AFTER",
        );
        assertEditRoundTrip(parser, {
          seed: source,
          remove: "BODY",
          insert: "CHANGED",
          valid: true,
        });
      }
    });
    test("arithmetic command fallback restores body ownership after boundary repair", () => {
      for (const [seed, remove, insert] of [
        ["((cat) <<E\nBODY\nE\n)\nprintf AFTER\n", "cat)", "cat"],
        ["((cat <<E\n); :)\nBODY\nE\nprintf AFTER\n", "((", "( ("],
        ["((cat) <<E\nBODY\nE\n)\nprintf AFTER\n", "E\n)", ")"],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid: false });
      }
    });
    test("delimiter-only unexpanded forms preserve nested structure and restore ordinary parameter parsing", () => {
      for (const [word, end, required] of [
        [`\${x y}`, `\${x y}`, "unexpanded_parameter_source"],
        [`\${x:-\${}}`, `\${x:-\${}}`, "parameter_word"],
        ["`if`", "`if`", "unexpanded_backquote_text"],
        [`\${a"b"}`, `\${a"b"}`, "double_quoted"],
        [`$(printf \${})`, `$(printf \${})`, "command_substitution"],
      ]) {
        const seed = `cat <<${word}\nBODY\n${end}\nprintf "\${x:-ok}"\n`;
        const nodes = parseNodes(parser, seed);
        assert.ok(
          nodes.some(({ type }) => type === required),
          word,
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          [end],
        );
        assert.ok(
          nodes.some(
            ({ type, field, text }) =>
              type === "variable_name" && field === "parameter" && text === "x",
          ),
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "BODY",
          insert: `\${x:-value}`,
          valid: true,
        });
      }
      assert.equal(parser.parse("cat <<$(if)\nBODY\n", {}).status, 1);
      assert.equal(parser.parse(`: \${x y}\n`, {}).status, 1);
      for (const [remove, insert, valid] of [
        ["x:-ok", "x y", true],
        ["x:-ok", "", true],
        ["}", "", false],
      ]) {
        assertEditRoundTrip(parser, {
          seed: `cat <<\${x:-ok}\nBODY\n\${x:-ok}\nprintf "\${x:-ok}"\n`,
          remove,
          insert,
          valid,
        });
      }
      assertEditRoundTrip(parser, {
        seed: "cat <<$(printf A)\nBODY\n$(printf A)\nprintf AFTER\n",
        remove: "printf A",
        insert: "if",
        valid: false,
      });
    });
    test("inherited bodies interrupt one lexeme in declaration order and resume before the next command", () => {
      const seed =
        'printf "%s" "$(cat <<A)$(cat <<B)na\\\nONE\nA\nTWO\nB\nme"\necho AFTER\n';
      const selected = parseNodes(parser, seed).filter(({ type }) =>
        [
          "lexeme_fragment",
          "here_document_text",
          "here_document_end_text",
        ].includes(type),
      );
      assert.deepEqual(
        selected.map(({ type, text }) => [type, text]),
        [
          ["lexeme_fragment", "na"],
          ["here_document_text", "ONE"],
          ["here_document_end_text", "A"],
          ["here_document_text", "TWO"],
          ["here_document_end_text", "B"],
          ["lexeme_fragment", "me"],
        ],
      );
      for (const [remove, insert] of [
        ["ONE", '"$x)'],
        ["na", "first"],
        ["me", "last"],
      ])
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
    });
    test("inherited bodies preserve lexical and layout contexts across edits", () => {
      const prefix = ': "$(cat <<E)" ';
      for (const suffix of [
        "$foo\\\nbody\nE\nbar",
        `\${foo\\\nbody\nE\nbar}`,
        "foo\\\nbody\nE\nbar",
        "'foo\nbody\nE\nbar'",
        "$'foo\nbody\nE\nbar'",
        '"foo\nbody\nE\nbar"',
        "$((1 +\nbody\nE\n2))",
        "`printf \\\nbody\nE\nvalue`",
      ]) {
        const seed = `${prefix}${suffix}\necho AFTER\n`;
        assertEditRoundTrip(parser, {
          seed,
          remove: "body",
          insert: '"$x)',
          valid: true,
        });
      }
    });
    test("delimiter metadata overflow finishes and whole-source repair matches fresh parsing", () => {
      const delimiterBytes = 2048;
      const repaired = "cat <<EOF\nx\nEOF\n";
      for (const source of [
        `cat <<${"a".repeat(delimiterBytes)}\n`,
        `cat << \${|printf ${"x".repeat(delimiterBytes)}; }\nx\n`,
      ]) {
        const original = parser.parse(source, {});
        assert.equal(original.status, 1, original.output);
        assert.ok(
          original.tree
            .split("\n")[0]
            .endsWith(`[${source.split("\n").length - 1}, 0]`),
        );
        const fresh = parser.parse(repaired, { arguments: ["-c"] });
        const incremental = parser.parse(source, {
          arguments: ["-c"],
          edits: [
            {
              byte: 0,
              deleteBytes: Buffer.byteLength(source),
              insert: repaired,
            },
          ],
        });
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(incremental.status, 0, incremental.output);
        assert.equal(incremental.tree, fresh.tree);
      }
    });

    test("local here document source ownership survives edits and suspension", () => {
      const fixtures = [
        "cat <<E\n\\$HOME\nE\n",
        "printf %s `cat <<E\n\\\\\\$HOME\nE\n`\n",
        "cat <<OUT\n$(cat <<IN\n\\$HOME\nIN\n)\nOUT\n",
        ': <<OUT "$(cat <<IN\n\\$HOME\nIN\n)"\n$HOME\nOUT\n',
        "cat <<OUT\n`cat <<-'IN'\n\t$HOME\n\tIN\n`\nOUT\n",
      ];
      for (const seed of fixtures) {
        assertEditRoundTrip(parser, {
          seed,
          remove: "HOME",
          insert: "other",
          valid: true,
        });
      }
    });
    test("edits before nested here documents preserve fresh trees after insertion and undo", () => {
      for (const depth of [5, 6, 8]) {
        for (const [open, close] of [
          ["$(", ")"],
          ["$( { ", "}; )"],
          [`\${ `, "}"],
        ]) {
          for (const following of ["", "echo next\n"]) {
            const seed = nestedHereDocuments(depth, { open, close, following });
            for (const remove of ["echo BEFORE", "cat <<OUT"]) {
              assertEditRoundTrip(parser, {
                seed,
                remove,
                insert: ` ${remove}`,
                valid: true,
              });
            }
          }
        }
      }
    });
    const nodes = (source) => parseNodes(parser, source);
    test("stripped tabs on a final line without a newline end an empty delimiter", () => {
      const seed = "cat <<-''\n\tx\n\t\t";
      assert.deepEqual(
        nodes(seed)
          .filter(({ type }) =>
            ["quoted_here_document_body", "here_document_end"].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["quoted_here_document_body", "x\n"],
          ["here_document_end", "\t\t"],
        ],
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: "\t\t",
        insert: "\t\t\n",
        valid: true,
      });
      assertEditRoundTrip(parser, {
        seed,
        remove: "\n\t\t",
        insert: "\n",
        valid: true,
      });
    });
    test("here document Unicode escapes use C locale spelling independently of the environment", () => {
      const source =
        ": <<$'\\u00e9\\U0001f600'\nbody\né😀\n\\u00E9\\U0001F600\n";
      const originalLocale = process.env.LC_ALL;
      try {
        for (const locale of ["C", "C.UTF-8"]) {
          process.env.LC_ALL = locale;
          const actual = nodes(source);
          assert.deepEqual(
            actual
              .filter(({ type }) =>
                [
                  "dollar_single_quote_escape",
                  "quoted_here_document_body",
                  "here_document_end_text",
                ].includes(type),
              )
              .map(({ type, text }) => [type, text]),
            [
              ["dollar_single_quote_escape", "\\u00e9"],
              ["dollar_single_quote_escape", "\\U0001f600"],
              ["quoted_here_document_body", "body\né😀\n"],
              ["here_document_end_text", "\\u00E9\\U0001F600"],
            ],
            locale,
          );
        }
      } finally {
        if (originalLocale === undefined) delete process.env.LC_ALL;
        else process.env.LC_ALL = originalLocale;
      }
    });

    test("a joined here document delimiter retains its original spelling", () => {
      const actual = nodes("cat <<EOF\nbody\nE\\\nOF\n");
      assert.equal(
        actual.find(({ type }) => type === "here_document_end_text")?.text,
        "E\\\nOF",
      );
      assert.equal(
        actual.find(({ type }) => type === "here_document_body")?.text,
        "body\n",
      );
    });

    test("nested here document ends retain continued and Unicode source ranges", () => {
      const source = "cat <<OUT\n$(cat <<IN\n日$x\nI\\\nN\n)\nOUT\n";
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "here_document_end_text")
          .map(({ text }) => text),
        ["I\\\nN", "OUT"],
      );
      const start = Buffer.from(source).indexOf("日$x\n");
      assert.ok(
        actual.some(
          ({ type, field, text, start: begin, end }) =>
            type === "here_document_body" &&
            field === "body" &&
            text === "日$x\n" &&
            begin === start &&
            end === start + 6,
        ),
      );
      const slash = Buffer.from(source).indexOf("\\");
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end, text }) => [start, end, text]),
        [[slash, slash + 1, "\\"]],
      );
    });

    test("delimiter quoting changes only body expansion recognition", () => {
      const unquoted = nodes("cat <<EOF\n$x\nEOF\n");
      const quoted = nodes("cat <<'EOF'\n$x\nEOF\n");
      assert.equal(
        unquoted.find(({ type }) => type === "parameter_expansion")?.text,
        "$x",
      );
      assert.equal(
        quoted.filter(({ type }) => type === "parameter_expansion").length,
        0,
      );
      assert.equal(
        quoted.find(({ type }) => type === "quoted_here_document_text")?.text,
        "$x",
      );
    });

    test("here strings inside substitutions preserve surrounding arithmetic and braces", () => {
      const source = ": $(( $(cat <<<1) + 2 )) {a,$(cat <<\\\n<x)}\n";
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "arithmetic_binary_expression")
          .map(({ text }) => text),
        ["$(cat <<<1) + 2"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "brace_expansion")
          .map(({ text }) => text),
        ["{a,$(cat <<\\\n<x)}"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "here_string_operator")
          .map(({ text }) => text),
        ["<<<", "<<\\\n<"],
      );
      assert.ok(!actual.some(({ type }) => type === "here_document"));
    });

    test("here document delimiter: continued reply prefix preserves the source word", () => {
      const word = `\${|\\\n \tprintf x; }`;
      const delimiter = `\${|printf x; }`;
      const source = `cat << ${word}\n$body\n${delimiter}\nprintf after\n`;
      const actual = nodes(source);
      assert.equal(actual.find(({ type }) => type === "here_end")?.text, word);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "here_document_body")
          .map(({ field, text }) => [field, text]),
        [["body", "$body\n"]],
      );
      assert.equal(
        actual.find(({ type }) => type === "here_document_end_text")?.text,
        delimiter,
      );
      assert.ok(
        actual.some(
          ({ type, text }) =>
            type === "parameter_expansion" && text === "$body",
        ),
      );
      assert.ok(
        actual.some(({ field, text }) => field === "name" && text === "printf"),
      );
    });

    for (const source of [
      '[[ x == $(cat << @("a b"|c)) ]]\n$body\n@(a b|c)\n',
      'cat << ""$(printf "a b")\n$body\n$(printf "a b")\n',
      `cat << '\${| :; }'\n$body\n\${|:; }\n`,
    ]) {
      test(`an altered delimiter spelling remains unterminated: ${JSON.stringify(source)}`, () => {
        const actual = nodes(source);
        assert.ok(!actual.some(({ type }) => type === "here_document_end"));
      });
    }

    for (const entry of [
      {
        name: "quoting a here delimiter disables a backquote inside a parameter word",
        seed: `cat <<E\n\${x:-"\`echo \\"1\\"\`"}\nE\n`,
        remove: "<<E",
        insert: "<<'E'",
        valid: true,
      },
      {
        name: "unquoting a here delimiter restores inherited backquote quoting",
        seed: `cat <<'E'\n\${x:-"\`echo \\"1\\"\`"}\nE\n`,
        remove: "<<'E'",
        insert: "<<E",
        valid: true,
      },
      {
        name: "a locale assignment changes without changing a Unicode here delimiter",
        seed: "LC_ALL=C\n: <<$'\\u00e9'\nbody\n\\u00E9\n",
        remove: "LC_ALL=C",
        insert: "LC_ALL=C.UTF-8",
        valid: true,
      },
      {
        name: "a here document at a conditional newline gains closing delimiters",
        seed: `: {a,\${ cat <<E && [[\ntext\nE\nx == x ]]; }}\n`,
        remove: "text",
        insert: "]] }",
        valid: true,
      },
      {
        name: "an arithmetic substitution changes a here document to a here string",
        seed: ": $(( $(cat <<E\n1\nE\n) + 2 ))\n",
        remove: "<<E\n1\nE\n",
        insert: "<<<1\n",
        valid: true,
      },
      {
        name: "bracket arithmetic retains a here document containing its closing bracket",
        seed: ": $[ $(cat <<E\n]\nE\n) + 2 ]\n",
        remove: "<<E\n]\nE\n",
        insert: "<<<']'\n",
        valid: true,
      },
      {
        name: "quoting a here delimiter disables bracket arithmetic in its body",
        seed: "cat <<E\n$[1+2]\nE\n",
        remove: "<<E",
        insert: "<<'E'",
        valid: true,
      },
      {
        name: "changing an arithmetic delimiter exposes the substitution in its old terminator",
        seed: "cat <<$(( '$(if)' ))\nbody\n$(( '$(if)' ))\n",
        remove: "<<$(( '$(if)' ))",
        insert: "<<E",
        valid: false,
      },
      {
        name: "a bracket arithmetic delimiter changes spelling without evaluating its value",
        seed: "cat <<$[1+2]\nbody\n$[1+2]\n",
        remove: "<<$[1+2]",
        insert: "<<$[1 + 2]",
        valid: true,
      },
      {
        name: "a brace delimiter gains a newline and becomes unterminated",
        seed: `cat << \${ :; }\n$x\n\${ :; }\n`,
        remove: `<< \${ `,
        insert: `<< \${\n\t `,
        valid: true,
      },
      {
        name: "a reply delimiter normalizes layout without changing its terminator",
        seed: `cat << \${| \t:; }\n$x\n\${|:; }\n`,
        remove: `<< \${| \t`,
        insert: `<< \${|`,
        valid: true,
      },
      {
        name: "a brace delimiter changes kind before its terminator",
        seed: `cat << \${ :; }\n$x\n\${ :; }\n`,
        remove: `<< \${ `,
        insert: `<< \${| `,
        valid: true,
      },
      {
        name: "an inner reply delimiter gains a newline while an outer document is pending",
        seed: `: <<OUT "$(cat << \${|:; }\n日$x\n\${|:; }\n)"\n$y\nOUT\n`,
        remove: `<< \${|`,
        insert: `<< \${|\n\t`,
        valid: true,
      },
      {
        name: "a process substitution delimiter becomes quoted",
        seed: "cat << <(:)\n$x\n<(:)\n",
        remove: "<< <(:)",
        insert: '<< ""<(:)',
        valid: true,
      },
      {
        name: "a process substitution delimiter changes direction before its terminator",
        seed: "cat << <(:)\n$x\n<(:)\n",
        remove: "<< <",
        insert: "<< >",
        valid: true,
      },
      {
        name: "an outer delimiter quote changes removal inside extglob",
        seed: '[[ x == $(cat << @("a b"|c)) ]]\n$x\n@("a b"|c)\n',
        remove: "<< ",
        insert: '<< ""',
        valid: true,
      },
      {
        name: "an ANSI-C delimiter escape changes without changing its value",
        seed: "[[ x == $(cat << @($'a\\tb'|c)) ]]\n$x\n@('a\tb'|c)\n",
        remove: "\\t",
        insert: "\\x09",
        valid: true,
      },
      {
        name: "a locale quote prefix changes without changing delimiter spelling",
        seed: 'cat << $(printf $"a b")\n$x\n$(printf "a b")\n',
        remove: '$"',
        insert: '"',
        valid: true,
      },
      {
        name: "a process substitution delimiter gains a continued terminator",
        seed: "cat << <(printf 日本)\n$x\n<(printf 日本)\n",
        remove: "$x\n<(printf 日本)",
        insert: "$x\n<(printf 日\\\n本)",
        valid: true,
      },
      {
        name: "an inner process substitution delimiter changes quoting with an outer document pending",
        seed: ': <<OUT "$(cat << <(:)\n$x\n<(:)\n)"\n$y\nOUT\n',
        remove: "<< <(:)",
        insert: '<< ""<(:)',
        valid: true,
      },
      {
        name: "locale quoted delimiter prefix is removed and restored",
        seed: 'cat <<[$"x"]\n$x\n[x]\n',
        remove: '$"',
        insert: '"',
        valid: true,
      },
      {
        name: "here string becomes here document",
        seed: "cat <<<EOF\nEOF\n",
        remove: "<<<",
        insert: "<<",
        valid: true,
      },
      {
        name: "extglob here document delimiter becomes quoted",
        seed: "[[ x == $(cat <<@(a|b)) ]]\n$x\n@(a|b)\n",
        remove: "<<@(a|b)",
        insert: "<<'@(a|b)'",
        valid: true,
      },
      {
        name: "here document current shell substitution changes kind",
        seed: `cat <<EOF\n\${ printf hi; }\nEOF\n`,
        remove: `\${ `,
        insert: `\${| `,
        valid: true,
      },
      {
        name: "quoted delimiter changes expansion ownership",
        seed: "cat <<EOF\n$x\nEOF\n",
        remove: "<<EOF",
        insert: "<<'EOF'",
        valid: true,
      },
      {
        name: "here document becomes input redirection",
        seed: "cat <<EOF\nbody\nEOF\n",
        remove: "<<",
        insert: "<",
        valid: true,
      },
      {
        name: "here document end is lost then repaired",
        seed: "cat <<EOF\nbody\nEOF\n",
        remove: "body\nEOF",
        insert: "body\nOTHER",
        valid: true,
      },
      {
        name: "joining a delimiter line",
        seed: "cat <<EOF\nbody\nEOF\n",
        remove: "body\nEOF",
        insert: "body\nE\\\nOF",
        valid: true,
      },
      {
        name: "literal body becomes a substitution",
        seed: "cat <<EOF\nbody\nEOF\n",
        remove: "body",
        insert: "$(echo $x)",
        valid: true,
      },
      {
        name: "nested here document delimiter changes",
        seed: "cat <<EOF\n$(cat <<INNER\nx\nINNER\n)\nEOF\n",
        remove: "INNER",
        insert: "'INNER'",
        valid: true,
      },
      {
        name: "an inner quoted delimiter changes while an outer document is pending",
        seed: ': <<OUT "$(cat <<IN\n$x\nIN\n)"\n$y\nOUT\n',
        remove: "<<IN",
        insert: "<<'IN'",
        valid: true,
      },
      {
        name: "a suspended outer here document loses its terminator",
        seed: "cat <<OUT\n$(cat <<IN\n$x\nIN\n)\nOUT\n",
        remove: ")\nOUT",
        insert: ")\n",
        valid: true,
      },
      {
        name: "a backquote here document gains a continued terminator",
        seed: "echo `cat <<EOF\n$x\nEOF\n`\n",
        remove: "$x\nEOF",
        insert: "$x\nE\\\\\nOF",
        valid: true,
      },
      {
        name: "tab stripping exposes a later delimiter line as a command",
        seed: "cat <<EOF\n\tEOF\nEOF\n",
        remove: "<<",
        insert: "<<-",
        valid: true,
      },
      {
        name: "an empty delimiter becomes a quoted nonempty delimiter",
        seed: "cat <<'' <<EOF\n$v\n\n$w\nEOF\n",
        remove: "'' <<EOF\n$v\n",
        insert: "'END' <<EOF\n$v\nEND",
        valid: true,
      },
    ]) {
      test(entry.name, () => assertEditRoundTrip(parser, entry));
    }

    test("delimiter quote removal retains the newline in a parameter dollar quote", () => {
      const end = `\${x:-ab}`;
      for (const [prefix, suffix] of [
        ["", ""],
        [": $(", ")\n"],
        [": {a,$(", ")}\n"],
      ]) {
        const source = `${prefix}: <<"\${x:-$'\\\nab'}"\nbody\n${end}\n${suffix}`;
        const parsed = parser.parse(source, {});
        assert.equal(parsed.status, prefix === "" ? 0 : 1, source);
        assert.ok(!parsed.tree.includes("(here_document_end "));
        const repair = {
          byte: source.indexOf("\\\n"),
          deleteBytes: 2,
          insert: "",
        };
        const fresh = parser.parse(applyEdit(source, repair), {});
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(
          parser.parse(source, { edits: [repair] }).tree,
          fresh.tree,
        );
      }
    });

    test("more than sixteen pending documents keep declaration order and input ownership", () => {
      for (const count of [16, 17, 32]) {
        const declarations = " <<E".repeat(count);
        const terminators = "E\n".repeat(count);
        const local = `:${declarations}\n${terminators}`;
        for (const source of [
          local,
          `: "$(${local})"\n`,
          `: <<OUT\n$(${local})\nOUT\n`,
          `${": <<E; ".repeat(count)}\n${terminators}`,
        ]) {
          assert.equal(parser.parse(source, {}).status, 0, source);
        }
        const bodies = Array.from(
          { length: count },
          (_, index) => `body ${index}\n`,
        );
        const actual = nodes(
          `:${declarations}\n${bodies.map((body) => `${body}E\n`).join("")}`,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "here_document_body")
            .map(({ text }) => text),
          bodies,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          Array(count).fill("E"),
        );
        const source = ": $(: <<E\nE\n); ".repeat(count);
        assert.equal(parser.parse(source, {}).status, 0, source);
        assert.equal(parser.parse(": <<E\nE\n".repeat(count), {}).status, 0);
      }
      const outer = " <<OUT".repeat(16);
      const ends = "OUT\n".repeat(16);
      const nested = `:${outer} "$(:${" <<IN".repeat(16)}\n${"IN\n".repeat(16)})"\n${ends}`;
      assert.equal(parser.parse(nested, {}).status, 0, nested);
      assert.equal(
        parser.parse(`:${outer}; { : <<IN; }\n${ends}IN\n`, {}).status,
        0,
      );
      assertEditRoundTrip(parser, {
        seed: `:${outer}\n${ends}`,
        remove: "\n",
        insert: " <<OUT\nOUT\n",
        valid: true,
      });
    });

    test("arithmetic delimiters resume preserving process spelling after a quoted parameter", () => {
      const word = `$(("\${x:-<(printf  x)}"+\${y:->(printf  y)}))`;
      const end = `$(("\${x:-<(printf x)}"+\${y:->(printf  y)}))`;
      const seed = `cat <<${word}\n${word}\n${end}\necho AFTER\n`;
      const actual = nodes(seed);
      assert.deepEqual(matchingTexts(actual, "here_end"), [word]);
      assert.deepEqual(matchingTexts(actual, "process_substitution"), [
        "<(printf  x)",
        ">(printf  y)",
      ]);
      assert.deepEqual(matchingTexts(actual, "here_document_body"), [
        `${word}\n`,
      ]);
      assert.deepEqual(matchingTexts(actual, "here_document_end_text"), [end]);
      assert.ok(matchingTexts(actual, "simple_command").includes("echo AFTER"));
      assertEditRoundTrip(parser, {
        seed,
        remove: `"\${x:-<(printf  x)}"`,
        insert: `\${x:-<(printf  x)}`,
        valid: true,
      });
    });

    test("the substitution host controls delimiter spelling independently of body expansion", () => {
      const value = `\${x:-$'ab'}`;
      const inherited = `\${x:-ab}`;
      const plain = `\${x:-'ab'}`;
      const pattern = `\${x#$'a\\x42'}`;
      const quotedPattern = `\${x#'aB'}`;
      for (const [open, close, word, end] of [
        ["$(", ")", value, plain],
        ['"$(', ')"', value, inherited],
        [`"\${ `, '}"', value, inherited],
        [`"\${|`, '}"', value, inherited],
        ['"$(echo $(', '))"', value, plain],
        ['$(echo "$(', ')")', value, inherited],
        [`"$(echo \${v:-$(`, ')})"', value, inherited],
        ['"$(a=([$(', ')]=v))"', value, inherited],
        ['"$(a=([x]=$(', ')))"', value, plain],
        ['"$( (( $(', ') )) )"', value, inherited],
        ['"$(echo $(( $(', ') )))"', value, plain],
        ['"$(', ')"', `\${x:-$'a\\0b'}Z`, `\${x:-a`],
        ['"$(', ')"', pattern, quotedPattern],
        ['"$(', ')"', `\${a[$'ab']}`, `\${a[ab]}`],
        ['"$(', ')"', "$(( $'ab' ))", "$(( ab ))"],
        ["$(", ")", `$(( "${value}" ))`, `$(( "${inherited}" ))`],
        ['"$(', ')"', `$(( ${pattern} ))`, `$(( \${x#aB} ))`],
        ['"$(', ')"', `$(( "${pattern}" ))`, `$(( "${quotedPattern}" ))`],
        ['"$(', ')"', `$(echo ${value})`, `$(echo ${plain})`],
      ]) {
        const source = `echo ${open}cat <<${word}\n$v\n${end}\nprintf AFTER\n${close}\n`;
        const actual = nodes(source);
        assert.deepEqual(
          matchingTexts(
            actual,
            "here_end",
            "here_document_body",
            "here_document_end_text",
          ),
          [word, "$v\n", end],
          source,
        );
        assert.ok(
          matchingTexts(actual, "parameter_expansion").includes("$v"),
          source,
        );
        assert.ok(
          matchingTexts(actual, "simple_command").includes("printf AFTER"),
          source,
        );
      }
      const quoted = nodes(`echo "$(cat <<$'a\\x42'\n$v\naB\n)"\n`);
      assert.deepEqual(matchingTexts(quoted, "quoted_here_document_body"), [
        "$v\n",
      ]);
      assert.deepEqual(matchingTexts(quoted, "parameter_expansion"), []);
      const command = `$(cat <<${value})`;
      const seed = `echo "${command}"\n$v\n${inherited}\n${plain}\nprintf AFTER\n`;
      assertEditRoundTrip(parser, {
        seed,
        remove: `"${command}"`,
        insert: command,
        valid: true,
      });
    });

    test("a quoted substitution in a delimiter matches its own document while rendering", () => {
      const word = `\${x:-$'ab'}`;
      const end = `\${x:-ab}`;
      const outer = `"$(cat <<${word}\n$v\n${end}\n)"`;
      const actual = nodes(`cat <<${outer}\n`);
      assert.deepEqual(matchingTexts(actual, "here_end"), [outer, word]);
      assert.deepEqual(matchingTexts(actual, "here_document_text"), ["$v"]);
      assert.deepEqual(matchingTexts(actual, "here_document_end_text"), [end]);
    });

    test("array delimiter matching joins lines while retaining both source elements", () => {
      const word = "$(a=(x\\\\\ny))";
      const seed = `cat <<${word}\nBODY\n$(a=(x\\y))\necho AFTER\n`;
      const actual = nodes(seed);
      assert.deepEqual(matchingTexts(actual, "here_end"), [word]);
      assert.deepEqual(
        actual
          .filter(({ field }) => field === "element")
          .map(({ text }) => text),
        ["x\\\\", "y"],
      );
      assert.deepEqual(
        matchingTexts(actual, "escaped_character", "line_continuation"),
        ["\\\\"],
      );
      assert.deepEqual(matchingTexts(actual, "here_document_body"), ["BODY\n"]);
      assert.deepEqual(matchingTexts(actual, "here_document_end_text"), [
        "$(a=(x\\y))",
      ]);
      assert.ok(matchingTexts(actual, "simple_command").includes("echo AFTER"));
      for (const insert of ["\\\n", "\\\\\\\n", "\\\\\n "])
        assertEditRoundTrip(parser, {
          seed,
          remove: "\\\\\n",
          insert,
          valid: true,
        });
    });

    test("a substitution closer on the delimiter line leaves the suffix outside the document", () => {
      for (const [open, close] of [
        ["$(", ")"],
        ["${ ", "}"],
        ["${| ", "}"],
        ["<(", ")"],
      ]) {
        const seed = `echo ${open}cat <<E\nbody\nE${close} after\n`;
        assert.deepEqual(
          nodes(seed)
            .filter(
              ({ type, text }) =>
                type === "here_document_end_text" ||
                type === "here_document_body" ||
                (text === "after" && type === "word"),
            )
            .map(({ type, text }) => [type, text]),
          [
            ["here_document_body", "body\n"],
            ["here_document_end_text", "E"],
            ["word", "after"],
          ],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: `E${close}`,
          insert: `E\n${close}`,
          valid: true,
        });
      }
      const outside = nodes("cat <<E\nbody\nE) after\nE\n");
      assert.equal(
        outside.find(({ type }) => type === "here_document_body")?.text,
        "body\nE) after\n",
      );
    });

    test("inline terminators use the active substitution including empty and inherited delimiters", () => {
      for (const [seed, end, suffix] of [
        ["echo $(cat <<''\nbody\n) after\n", "", ") after"],
        ["echo $(echo $(cat <<E)\nbody\nE) after\n", "E", ") after"],
        ["echo $(cat <<E\nbody\nE echo ok) after\n", "E", " echo ok"],
        ["echo $(cat <<-'E'\nbody\n\tE) after\n", "\tE", ") after"],
      ]) {
        const parts = nodes(seed);
        assert.deepEqual(
          parts
            .filter(({ type }) =>
              [
                "here_document_body",
                "quoted_here_document_body",
                "here_document_end",
              ].includes(type),
            )
            .map(({ text }) => text),
          ["body\n", end],
        );
        assert.equal(
          parts.filter(({ type }) => type === "word").at(-1)?.text,
          "after",
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: suffix,
          insert: `\n${suffix}`,
          valid: true,
        });
      }
    });

    test("bodies after an inline terminator start after its logical line", () => {
      for (const [seed, bodies, ends, edit] of [
        [
          "echo $(cat <<A <<B\na\nA) after\nb\nB\n",
          ["a\n", "b\n"],
          ["A", "B"],
          [") after", ") \\\nafter"],
        ],
        [
          "echo $(cat <<A; cat <<B; cat <<C\na\nAecho mid) after\nb\nB\nc\nC\n",
          ["a\n", "b\n", "c\n"],
          ["A", "B", "C"],
          ["Aecho mid", "A echo mid"],
        ],
        [
          "echo $(cat <<A <<B\na\nA) x \\\nafter\nb\nB\n",
          ["a\n", "b\n"],
          ["A", "B"],
          ["x \\\n", "x "],
        ],
        [
          "echo $(cat <<'A' <<B\na\nA) x \\\nb\nB\nafter\n",
          ["a\n", "b\n"],
          ["A", "B"],
          ["x \\\n", "x\n"],
        ],
        [
          'echo $(cat <<A <<B\na\nA echo ")" "p\nb\nB\nafter")\n',
          ["a\n", "b\n"],
          ["A", "B"],
          ['"p\n', '"p q\n'],
        ],
        [
          "echo $(cat <<A <<B\na\nA) $(cat <<C\nb\nB\nc\nC\n) after\n",
          ["a\n", "b\n", "c\n"],
          ["A", "B", "C"],
          ["b\n", "b\nb\n"],
        ],
        [
          "echo $(cat <<A <<B\na\nA) after\nb\nB) y\nB\n",
          ["a\n", "b\nB) y\n"],
          ["A", "B"],
          ["B) y", "B ) y"],
        ],
      ]) {
        const parts = nodes(seed);
        assert.deepEqual(
          matchingTexts(
            parts,
            "here_document_body",
            "quoted_here_document_body",
          ),
          bodies,
        );
        assert.deepEqual(matchingTexts(parts, "here_document_end_text"), ends);
        assert.ok(
          parts.some(
            ({ type, text }) =>
              text === "after" && ["literal", "lexeme_fragment"].includes(type),
          ),
        );
        const [remove, insert] = edit;
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
      }
    });

    test("delimiter spelling preserves control bytes and layout through edits", () => {
      for (const [word, end, nonEnd] of [
        ['"$(a=(x\\\\\ny))"', "$(a=(x\\ y))", "$(a=(x\\y))"],
        ["$(a=([0]=x\\\\\ny))", "$(a=([0]=x\\y))", "$(a=([0]=x\\\\ y))"],
        ["\x01", "\x01", "\x01\x01"],
        ["\x7f", "\x7f", "\x01\x7f"],
        ["'\x01'", "\x01\x01", "\x01"],
        ['"\x7f"', "\x01\x7f", "\x7f"],
        ['""\x01', "\x01\x01", "\x01"],
        ["\x7f''", "\x01\x7f", "\x7f"],
        ["\\\x01''", "\x01", "\x01\x01"],
        ['"\\\x7f"', "\\\x7f", "\\\x01\x7f"],
        ["\\\x01\x7f''", "\x01\x01\x7f", "\x01\x7f"],
        ["'\\\x01'", "\\\x01\x01", "\\\x01"],
        ["$'\x01'", "\x01\x01", "\x01"],
        ["$'\\x01'", "\x01\x01", "\x01"],
        ["$'\\177'", "\x01\x7f", "\x7f"],
        ["$'\\u0001'", "\x01\x01", "\x01"],
        ["$'\\c?'", "\x01\x7f", "\x7f"],
        ["A$'\\x01'B", "A\x01\x01B", "A\x01B"],
        ["$'\\x01\\x7f\\x01'", "\x01\x01\x01\x7f\x01\x01", "\x01\x7f\x01"],
        ["$'A\\0\\x01'$'\\x7f'", "A\x01\x7f", "A\x7f"],
        [`"\${x:-$'\\x01'}"`, `\${x:-\x01\x01}`, `\${x:-\x01}`],
        [`\${x:-$'\\x01'}`, `\${x:-'\x01'}`, `\${x:-'\x01\x01'}`],
        [`"$(printf $'\\x7f')"`, `$(printf '\x01\x7f')`, `$(printf '\x7f')`],
        ["$(printf $'\\x7f')", "$(printf '\x7f')", "$(printf '\x01\x7f')"],
        [`\${x:-'\x7f'}`, `\${x:-'\x7f'}`, `\${x:-'\x01\x7f'}`],
        [`\${\t :; }`, `\${ :; }`, `\${\t :; }`],
        [`\${| \t:; }`, `\${|:; }`, `\${| \t:; }`],
        [`\${|\\\n \t:; }`, `\${|:; }`, `\${| \t:; }`],
        [`""\${| \tprintf "x"; }`, `\${|printf x; }`, `\${| \tprintf x; }`],
        [`"\${\tprintf $'x'; }"`, `\${ printf 'x'; }`, `\${\tprintf 'x'; }`],
      ]) {
        const body = `body\n${nonEnd}\n`;
        const seed = `cat <<${word}\n${body}${end}\necho AFTER\n`;
        const actual = nodes(seed);
        const delimiter = actual.find(({ type }) => type === "here_end");
        assert.equal(delimiter?.text, word);
        assert.equal(delimiter?.start, 6);
        assert.equal(delimiter?.end, 6 + Buffer.byteLength(word));
        assert.deepEqual(
          actual
            .filter(({ type }) =>
              ["here_document_body", "quoted_here_document_body"].includes(
                type,
              ),
            )
            .map(({ text }) => text),
          [body],
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text, start, end: endByte }) => [text, start, endByte]),
          [
            [
              end,
              Buffer.byteLength(`cat <<${word}\n${body}`),
              Buffer.byteLength(`cat <<${word}\n${body}${end}`),
            ],
          ],
        );
        assert.ok(
          actual.some(
            ({ type, text }) =>
              type === "simple_command" && text === "echo AFTER",
          ),
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: word,
          insert: "E",
          valid: true,
        });
      }
    });

    test("decoded delimiter edits change terminators and restore matching", () => {
      for (const [word, end, remove] of [
        ["$'\\x{41}'", "A", "{"],
        ["$'\\xc3\\xa9'", "é", "\\xa9"],
        ["$'\\303\\251'", "é", "\\251"],
        ["$'\\xc3'$'\\xa9'", "é", "\\xa9"],
        ["$'\\xc3'\"\"$'\\xa9'", "é", "\\xa9"],
        ["$'\\xc3\\0'$'\\xa9'", "é", "\\xa9"],
        ["$'\\xe3\\x81\\x82'", "あ", "\\x82"],
        ["$'\\xf0\\x9f\\x98\\x80'", "😀", "\\x80"],
        [`"\${x:-$'\\xc3\\xa9'}"`, `\${x:-é}`, "\\xa9"],
        ["$'\\u00e9'", "\\u00E9", "e9"],
        ["$'\\U0001f600'", "\\U0001F600", "1f600"],
        ["$'A\\U80000000Z'", "AZ", "8"],
        [`"\${x:-$'\\u00e9'}"`, `\${x:-\\u00E9}`, "e9"],
      ]) {
        const seed = `cat <<${word}\nbody\n${end}\necho AFTER\n`;
        const actual = nodes(seed);
        assert.equal(
          actual.find(({ type }) => type === "here_end")?.text,
          word,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          [end],
        );
        assert.ok(
          actual.some(
            ({ type, text }) =>
              type === "simple_command" && text === "echo AFTER",
          ),
        );
        const incomplete = nodes(seed.replace(remove, ""));
        assert.equal(
          incomplete.find(({ type }) => type === "here_end")?.text,
          word.replace(remove, ""),
        );
        assert.ok(!incomplete.some(({ type }) => type === "here_document_end"));
        assert.equal(
          incomplete.find(({ type }) => type === "quoted_here_document_body")
            ?.text,
          `body\n${end}\necho AFTER\n`,
        );
        assertEditRoundTrip(parser, { seed, remove, insert: "", valid: true });
      }
    });

    test("multibyte control escapes preserve source and do not invent terminators", () => {
      for (const [word, asciiWord, end] of [
        ["$'\\cé'", "$'\\cI'", "\t"],
        ["$'\\cあ'", "$'\\cB'", "\u0002"],
        ["$'\\c😀'", "$'\\c@'", ""],
        [`"\${x:-$'\\cé'}"`, `"\${x:-$'\\cI'}"`, `\${x:-\t}`],
      ]) {
        const body = `body\n${end}\n�\necho AFTER\n`;
        const source = `cat <<${word}\n${body}`;
        const actual = nodes(source);
        const delimiter = actual.find(({ type }) => type === "here_end");
        assert.equal(delimiter?.text, word);
        assert.equal(delimiter?.start, 6);
        assert.equal(delimiter?.end, 6 + Buffer.byteLength(word));
        assert.ok(!actual.some(({ type }) => type === "here_document_end"));
        assert.equal(
          actual.find(({ type }) => type === "quoted_here_document_body")?.text,
          body,
        );
        const seed = `cat <<${asciiWord}\n${body}`;
        assert.deepEqual(
          nodes(seed)
            .filter(({ type }) => type === "here_document_end")
            .map(({ text }) => text),
          [`${end}\n`],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: asciiWord,
          insert: word,
          valid: true,
        });
      }
    });

    test("undecodable delimiter bytes trigger recovery until repaired", () => {
      for (const byte of [0xff, 0x80, 0xe3]) {
        for (const [open, close, end] of [
          ["", "", "E"],
          ["'", "'", "E"],
          ['"', '"', "E"],
          ["\\", "", "E"],
          ["$'", "'", "E"],
          ["$'\\c", "'", "\x05"],
          ["$'\\0", "'", ""],
          ["$(echo ", ")", "$(echo E)"],
          ["`echo ", "`", "`echo E`"],
          ['"${x:-', '}"', `\${x:-E}`],
          ["\"${x:-$'", "'}\"", `\${x:-E}`],
        ]) {
          const prefix = Buffer.from(`cat <<${open}`);
          const suffix = Buffer.from(`${close}\nbody\n${end}\n`);
          const source = Buffer.concat([prefix, Buffer.from([byte]), suffix]);
          const rejected = parser.parse(source, {});
          assert.equal(rejected.status, 1, rejected.output);
          const repaired = parser.parse(source, {
            arguments: ["-c"],
            edits: [{ byte: prefix.length, deleteBytes: 1, insert: "E" }],
          });
          const fresh = parser.parse(
            Buffer.concat([prefix, Buffer.from("E"), suffix]),
            { arguments: ["-c"] },
          );
          assert.equal(fresh.status, 0, fresh.output);
          assert.equal(repaired.status, 0, repaired.output);
          assert.equal(repaired.tree, fresh.tree);
        }
      }
    });

    test("undecodable body bytes trigger recovery in quoted and unquoted here-documents", () => {
      for (const delimiter of ["E", "'E'"]) {
        const prefix = Buffer.from(`cat <<${delimiter}\n`);
        const suffix = Buffer.from("\nE\n");
        for (const byte of [0xff, 0x80, 0xe3]) {
          const source = Buffer.concat([prefix, Buffer.from([byte]), suffix]);
          const result = parser.parse(source, {});
          assert.equal(result.status, 1, result.output);
        }
        const valid = Buffer.concat([prefix, Buffer.from("\ufffd"), suffix]);
        assert.equal(parser.parse(valid, {}).status, 0);
      }
      assert.equal(parser.parse("cat <<�\nbody\n�\n", {}).status, 0);
    });

    test("EOF acceptance depends on shell structure rather than here-document terminators", () => {
      const declarations = [
        ["declaration", "cat <<EOF"],
        ["trailing blank", "cat <<EOF \t"],
        ["trailing comment", "cat <<EOF # comment"],
        ["trailing continuation", "cat <<EOF \\\n"],
        ["quoted delimiter", "cat <<'EOF'"],
        ["ANSI-C delimiter", "cat <<$'EOF'"],
        ["tab stripping", "cat <<-EOF"],
        ["multiple declarations", "cat <<FIRST <<SECOND"],
        ["following command", "cat <<EOF; echo after"],
        ["background command", "cat <<EOF &"],
        ["pipeline", "cat <<EOF | cat"],
        ["stderr pipeline", "cat <<EOF |& cat"],
        ["and-list", "cat <<EOF && echo after"],
        ["brace group", "{ cat <<EOF; }"],
        ["subshell", "(cat <<EOF)"],
        ["function", "f() { cat <<EOF; }"],
        ["timed command", "time cat <<EOF"],
        ["coprocess", "coproc cat <<EOF"],
      ];
      for (const [name, source] of [
        ...declarations.flatMap(([name, header]) =>
          ["", "\n", "\nbody", "\nbody\n"].map((suffix) => [
            `${name}, suffix ${JSON.stringify(suffix)}`,
            header + suffix,
          ]),
        ),
        ["empty delimiter", "cat <<''"],
        ["empty delimiter, newline", "cat <<''\n"],
        ["empty delimiter, body", "cat <<''\nbody\n"],
        ["second body", "cat <<FIRST <<SECOND\nFIRST\n"],
        ["later declaration", "cat <<FIRST\nFIRST\ncat <<SECOND"],
      ]) {
        const parsed = parser.parse(source, {});
        assert.equal(parsed.status, 0, `${name}\n${parsed.output}`);
        assert.doesNotMatch(parsed.tree, /\((ERROR|MISSING)[ \n]/, name);
      }
    });

    test("a backslash before physical EOF stays in the delimiter", () => {
      for (const [source, delimiter] of [
        ["cat <<EOF\\", "EOF\\"],
        ["cat <<\\", "\\"],
        ["cat <<'EOF'\\", "'EOF'\\"],
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) => type === "here_end")
            .map(({ text }) => text),
          [delimiter],
          source,
        );
      }
    });

    test("omitted terminators preserve bodies and enclosing document queues", () => {
      for (const { source, bodies, ends, names } of [
        {
          source: "cat <<''\n  a\n  b\n  ''\n",
          bodies: ["  a\n  b\n  ''\n"],
          ends: [],
          names: ["cat"],
        },
        {
          source: "cat <<A <<B\nA\nbody\n",
          bodies: ["body\n"],
          ends: ["A"],
          names: ["cat"],
        },
        {
          source: ': <<OUT "$(cat <<IN\ninner\nIN\n)"\n$x\n',
          bodies: ["inner\n", "$x\n"],
          ends: ["IN"],
          names: [":", "cat"],
        },
        {
          source: "cat <<OUT\n`cat <<IN\nbody\nIN\n`\n",
          bodies: ["`cat <<IN\nbody\nIN\n`\n", "body\n"],
          ends: ["IN"],
          names: ["cat", "cat"],
        },
      ]) {
        const actual = parseNodes(parser, source);
        assert.deepEqual(
          actual
            .filter(({ type }) =>
              ["here_document_body", "quoted_here_document_body"].includes(
                type,
              ),
            )
            .map(({ text }) => text),
          bodies,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          ends,
        );
        assert.equal(
          actual.filter(({ type }) => type === "here_document_end").length,
          ends.length,
        );
        assert.deepEqual(
          actual
            .filter(({ field, type }) => field === "name" && type === "word")
            .map(({ text }) => text),
          names,
        );
      }
    });

    test("removed EOF tails stay inside here documents through completion and undo", () => {
      for (const body of ["", "x\n"]) {
        for (const [tail, continuations] of [
          ["\t", 0],
          ["\\\n", 1],
          ["\\\n\t", 1],
          ["\t\\\n", 1],
          ["\t\\\n\t\\\n\t", 2],
        ]) {
          const seed = `cat <<-E\n${body}${tail}`;
          const actual = nodes(seed);
          const document = actual.find(({ type }) => type === "here_document");
          assert.ok(document, seed);
          assert.equal(document.text, body + tail, seed);
          assert.deepEqual(
            actual
              .filter(({ type }) =>
                ["here_document_body", "quoted_here_document_body"].includes(
                  type,
                ),
              )
              .map(({ field, text }) => [field, text]),
            body === "" ? [] : [["body", body]],
            seed,
          );
          assert.equal(
            actual.filter(({ type }) => type === "here_document_end").length,
            0,
            seed,
          );
          const removed = actual.filter(
            ({ type }) => type === "line_continuation",
          );
          assert.equal(removed.length, continuations, seed);
          for (const node of removed) {
            assert.equal(node.text, "\\", seed);
            assert.ok(
              node.start >= document.start && node.end <= document.end,
              seed,
            );
          }
          assertEditRoundTrip(parser, {
            seed,
            remove: tail,
            insert: `${tail}E\necho after\n`,
            valid: true,
          });
        }
      }
    });

    test("pending here-documents preserve fresh trees through EOF edits and completion", () => {
      for (const [name, header, ending] of [
        ["plain", "cat <<EOF", "\nbody\nEOF"],
        ["quoted", "cat <<'EOF'", "\n$literal\nEOF\n"],
        ["empty delimiter", "cat <<''", "\nbody\n\n"],
        ["tabs", "cat <<-EOF", "\n\tbody\n\tEOF\n"],
        ["comment", "cat <<EOF # comment", "\nbody\nEOF\n"],
        ["continuation", "cat <<EOF \\\n", "\nbody\nEOF\n"],
        ["following command", "cat <<EOF; echo after", "\nbody\nEOF\n"],
        ["multiple", "cat <<FIRST <<SECOND", "\nFIRST\nSECOND\n"],
        ["extquote delimiter", `cat <<"\${x:-$'ab'}"`, `\nbody\n\${x:-ab}\n`],
      ]) {
        const source = header + ending;
        const options = { arguments: ["-c"] };
        const original = parser.parse(source, options);
        assert.equal(original.status, 0, `${name}\n${original.output}`);
        const remove = {
          byte: Buffer.byteLength(header),
          deleteBytes: Buffer.byteLength(ending),
          insert: "",
        };
        const restore = { byte: remove.byte, deleteBytes: 0, insert: ending };
        const incomplete = parser.parse(source, {
          ...options,
          edits: [remove],
        });
        assert.equal(incomplete.status, 0, `${name}\n${incomplete.output}`);
        assert.equal(incomplete.tree, parser.parse(header, options).tree);
        for (const [initial, edits] of [
          [header, [restore]],
          [source, [remove, restore]],
        ]) {
          const repaired = parser.parse(initial, { ...options, edits });
          assert.equal(repaired.status, 0, `${name}\n${repaired.output}`);
          assert.equal(repaired.tree, original.tree, name);
        }
      }
    });

    test("edits after a delimiter regex bar distinguish a conjunction from a lone ampersand", () => {
      const end = "$([[ a =~ | && -n b ]])";
      const seed = `cat <<$([[ a =~ |&&b ]])\nBODY\n${end}\nprintf AFTER\n`;
      for (const [insert, valid] of [
        ["| &&b", true],
        ["|&b", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove: "|&&b", insert, valid });
      }
    });

    for (const entry of delimiterCases) {
      test(entry.name, () => {
        const end = entry.end;
        const redirect = (terminator) =>
          `: <<${entry.word}\n$body\n${terminator}\n`;
        if (entry.requiresPatternContext)
          assert.equal(parser.parse(redirect(end), {}).status, 1);
        const document = (terminator) =>
          entry.requiresPatternContext
            ? `[[ x == $(${redirect(terminator)}) ]]\n`
            : redirect(terminator);
        const source = document(end);
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          [end],
        );
        assert.deepEqual(
          nodes
            .filter(({ type }) => type === "here_end")
            .map(({ text }) => text),
          [entry.word],
        );
        const nestedEnd = entry.nestedEnd ?? end;
        const nested = `: {a,$(${document(nestedEnd)})}\n`;
        const nestedNodes = parseNodes(parser, nested);
        assert.ok(nestedNodes.some(({ type }) => type === "brace_expansion"));
        assert.deepEqual(
          nestedNodes
            .filter(({ type }) => type === "here_document_end_text")
            .map(({ text }) => text),
          [nestedEnd],
        );
        const prefix = "shopt -s extquote\n";
        const seed = prefix + source;
        const edit = { byte: 7, deleteBytes: 1, insert: "u" };
        const original = parser.parse(seed, {});
        const fresh = parser.parse(applyEdit(seed, edit), {});
        const incremental = parser.parse(seed, { edits: [edit] });
        assert.equal(fresh.status, 0);
        assert.equal(incremental.tree, fresh.tree);
        assert.equal(fresh.tree, original.tree);
        const undo = { ...edit, insert: "s" };
        assert.equal(
          parser.parse(seed, { edits: [edit, undo] }).tree,
          original.tree,
        );
        const at = seed.indexOf("$", prefix.length);
        if (at >= 0) {
          const remove = { byte: at, deleteBytes: 1, insert: "" };
          const fresh = parser.parse(applyEdit(seed, remove), {});
          const incremental = parser.parse(seed, { edits: [remove] });
          if (fresh.status === 0) assert.equal(incremental.tree, fresh.tree);
          assert.equal(
            parser.parse(seed, {
              edits: [remove, { ...remove, deleteBytes: 0, insert: "$" }],
            }).tree,
            original.tree,
          );
        }
      });
    }
  });
}
