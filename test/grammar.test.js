import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import language from "@konomanoasa/tree-sitter-bash";
import { grammars } from "../scripts/tree-sitter.js";
import { cstFingerprint, namedStructure, sourceNodes } from "./support/cst.js";
import {
  applyEdit,
  assertEditRoundTrip,
  createCliParser,
  createParser,
  parseNodes,
} from "./support/parser.js";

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

    for (const { name, source, expected, continuations } of [
      {
        name: "command-name brackets retain quoted expanded and continued source",
        source: 'a["x y"$p$(printf x)日本\\\n ]suffix tail\n',
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal) (pattern_bracket_source (pattern_bracket_members_source (double_quoted (double_quote_text)) (parameter_expansion (variable_name)) (command_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (literal)))))))))))) (pattern_bracket_character_source) (pattern_bracket_character_source) (pattern_bracket_character_source))) (literal)) (word (literal))))))))) (newline_list)))",
        continuations: ["0:26-0:27"],
      },
      {
        name: "logical continuation commands",
        source: "fu\\\nnction f() { ((x+\\\n+)); }; ti\\\nme -p f |\\\n& cat\n",
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (function_definition (function_keyword) (function_name) (function_body (compound_command (brace_group (compound_list (term (and_or (pipeline (pipe_sequence (command (compound_command (arithmetic_command (arithmetic_update_expression (arithmetic_variable) (arithmetic_operator)))))))) (separator (separator_op)))))))))))) (separator_op) (and_or (pipeline (timing (time_keyword) (time_option)) (pipe_sequence (command (simple_command (word (literal)))) (pipe_and) (command (simple_command (word (literal))))))))) (newline_list)))",
        continuations: ["0:2-0:3", "1:17-1:18", "2:10-2:11", "3:9-3:10"],
      },
      {
        name: "arithmetic for crossing delimiters survive nested substitution and continuation",
        source:
          "\necho $(for ((a[日\\\n本;x;y])); do :; done)\nfor (((x;$(for ((a[x;y;z])); do :; done);z))); do :; done\n",
        expected:
          "(program (linebreak (newline_list)) (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (command_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (compound_command (arithmetic_for_clause (for_keyword) (arithmetic_for_open) (arithmetic_source_expression (arithmetic_variable) (arithmetic_source_fragment) (arithmetic_source_fragment) (arithmetic_source_fragment)) (arithmetic_variable) (arithmetic_source_expression (arithmetic_variable) (arithmetic_source_fragment)) (do_group (do_keyword) (compound_list (term (and_or (pipeline (pipe_sequence (command (simple_command (word (literal))))))) (separator (separator_op)))) (done_keyword))))))))))))))))))))) (newline_list) (complete_command (list (and_or (pipeline (pipe_sequence (command (compound_command (arithmetic_for_clause (for_keyword) (arithmetic_for_open) (arithmetic_source_expression (arithmetic_source_fragment) (arithmetic_variable)) (command_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (compound_command (arithmetic_for_clause (for_keyword) (arithmetic_for_open) (arithmetic_source_expression (arithmetic_variable) (arithmetic_source_fragment) (arithmetic_variable)) (arithmetic_variable) (arithmetic_source_expression (arithmetic_variable) (arithmetic_source_fragment)) (do_group (do_keyword) (compound_list (term (and_or (pipeline (pipe_sequence (command (simple_command (word (literal))))))) (separator (separator_op)))) (done_keyword))))))))))))) (arithmetic_source_expression (arithmetic_variable) (arithmetic_source_fragment)) (do_group (do_keyword) (compound_list (term (and_or (pipeline (pipe_sequence (command (simple_command (word (literal))))))) (separator (separator_op)))) (done_keyword)))))))))) (newline_list)))",
        continuations: ["1:18-1:19"],
      },
      {
        name: "line continuations join words and operators",
        source: "ec\\\nho a\\\nb |\\\n| echo c\n",
        expected:
          "(program commands: (complete_commands command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) argument: (word (literal)))))) operator: (or_if) pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) argument: (word (literal))))))))) separator: (newline_list)))",
        continuations: ["0:2-0:3", "1:4-1:5", "2:3-2:4"],
      },
      {
        name: "arithmetic operator continuations",
        source: "echo $((2*\\\n*3)) $((a+\\\n+))\n",
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (arithmetic_expansion (arithmetic_binary_expression (arithmetic_number) (arithmetic_operator) (arithmetic_number)))) (word (arithmetic_expansion (arithmetic_update_expression (arithmetic_variable) (arithmetic_operator))))))))))) (newline_list)))",
        continuations: ["0:10-0:11", "1:10-1:11"],
      },
      {
        name: "boundary continuations",
        source: `echo <\\\n(echo hi) $\\\n"x" {1.\\\n.3} \${x/\\\n/a/b}\n`,
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (process_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (literal))))))))))))) (word (locale_quoted (double_quote_text))) (word (brace_expansion (brace_sequence (brace_endpoint) (brace_sequence_separator) (brace_endpoint)))) (word (parameter_expansion (variable_name) (parameter_replacement (parameter_replacement_operator) (parameter_pattern (literal)) (parameter_replacement_separator) (parameter_word (literal)))))))))))) (newline_list)))",
        continuations: ["0:6-0:7", "1:11-1:12", "2:7-2:8", "3:8-3:9"],
      },
      {
        name: "subscript quotations expansions and nested brackets keep source",
        source: `a[(日\\\n本[)]"("\${p}$(printf ")"))]=x\n`,
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (assignment_word (variable_name) (array_subscript (subscript_source (arithmetic_candidate_source_expression (parenthesized_arithmetic_candidate_source (subscript_text) (subscript_text) (array_subscript (subscript_source (arithmetic_candidate_source_expression (subscript_text)))) (double_quoted (double_quote_text)) (parameter_expansion (variable_name)) (command_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (double_quoted (double_quote_text))))))))))))))))) (assignment_value (literal)))))))))) (newline_list)))",
        continuations: ["0:6-0:7"],
      },
      {
        name: "array word boundaries retain nested substitutions and continuations",
        source: '\na=(["x y"$p$(b=([x y]); printf z)日本\\\n ]suffix)\n',
        expected:
          "(program (linebreak (newline_list)) (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (assignment_word (variable_name) (array_assignment (word (pattern_bracket_source (pattern_bracket_members_source (double_quoted (double_quote_text)) (parameter_expansion (variable_name)) (command_substitution (command_substitution_body (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (simple_command (assignment_word (variable_name) (array_assignment (word (pattern_bracket_source (pattern_bracket_members_source (pattern_bracket_character_source) (pattern_bracket_character_source) (pattern_bracket_character_source))))))))))) (separator_op) (and_or (pipeline (pipe_sequence (command (simple_command (word (literal)) (word (literal)))))))))))) (pattern_bracket_character_source) (pattern_bracket_character_source) (pattern_bracket_character_source))) (literal))))))))))) (newline_list)))",
        continuations: ["1:39-1:40"],
      },
      {
        name: "escaped newline before delimiter terminates Bash here document",
        source: "cat <<EOF\nbody\n\\\nEOF\necho after\n",
        expected:
          "(program commands: (complete_commands command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) redirect: (io_redirect body: (io_here operator: (dless) end: (here_end word: (word (literal)))))))))))) separator: (newline_list (here_document_sequence line_end: (here_document_line_end) document: (here_document body: (here_document_body (here_document_text)) end: (here_document_end (here_document_end_text))))) command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) argument: (word (literal))))))))) separator: (newline_list)))",
        continuations: ["2:0-2:1"],
      },
      {
        name: "escaped newline inside delimiter terminates Bash here document",
        source: "cat <<EOF\nbody\nE\\\nOF\necho after\n",
        expected:
          "(program commands: (complete_commands command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) redirect: (io_redirect body: (io_here operator: (dless) end: (here_end word: (word (literal)))))))))))) separator: (newline_list (here_document_sequence line_end: (here_document_line_end) document: (here_document body: (here_document_body (here_document_text)) end: (here_document_end (here_document_end_text))))) command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) argument: (word (literal))))))))) separator: (newline_list)))",
        continuations: ["2:1-2:2"],
      },
      {
        name: "continued variable descriptor owns its name before a here document",
        source: "cat {f\\\nd}<<EOF\nbody\nEOF\n",
        expected:
          "(program commands: (complete_commands command: (complete_command body: (list and_or: (and_or pipeline: (pipeline (pipe_sequence command: (command body: (simple_command name: (word (literal)) redirect: (io_redirect number: (io_variable name: (variable_name)) body: (io_here operator: (dless) end: (here_end word: (word (literal)))))))))))) separator: (newline_list (here_document_sequence line_end: (here_document_line_end) document: (here_document body: (here_document_body (here_document_text)) end: (here_document_end (here_document_end_text)))))))",
        continuations: ["0:6-0:7"],
      },
      {
        name: "ERE continuations retain original source within class and count",
        source: "[[ x =~ [[:di\\\ngit:]]{1\\\n2,3}?\\\n$ ]]\n",
        expected:
          "(program (complete_commands (complete_command (list (and_or (pipeline (pipe_sequence (command (compound_command (conditional_command (conditional_open) (conditional_binary_expression (word (literal)) (conditional_regex_operator) (regex_operand (extended_reg_exp (ere_branch (ere_expression (one_char_or_coll_elem_ere (bracket_expression (matching_list (bracket_list (follow_list (expression_term (single_expression (character_class (class_name))))))))) (ere_dupl_symbol (duplication_count) (duplication_count) (repetition_modifier))) (ere_expression))))) (conditional_close))))))))) (newline_list)))",
        continuations: ["0:13-0:14", "1:8-1:9", "2:5-2:6"],
      },
    ]) {
      test(name, () => {
        const result = parser.parse(source, { arguments: ["-c"] });
        assert.equal(result.status, 0, result.output);
        const actual = sourceNodes(result.tree, source);
        assert.equal(actual[0].end, Buffer.byteLength(source));
        assert.equal(
          namedStructure(result.tree, expected.includes(": ")),
          expected,
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "line_continuation")
            .map(({ range }) => range),
          continuations,
        );
      });
    }
    test("continued names use original byte ranges and retain each backslash once", () => {
      const source = "ec\\\nho $\\\n{name}\n";
      const actual = nodes(source);
      assert.equal(
        actual.find(({ type }) => type === "literal")?.text,
        "ec\\\nho",
      );
      assert.equal(
        actual.find(({ type }) => type === "variable_name")?.text,
        "name",
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end, text }) => [start, end, text]),
        [
          [2, 3, "\\"],
          [8, 9, "\\"],
        ],
      );
    });

    test("Bash operator nodes have exactly their source spelling", () => {
      const actual = nodes(
        `[[ x == @(a|b) ]]; echo \${x//a/b} \${x^^} $((a++,--b))\n`,
      );
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "extglob_operator",
              "parameter_replacement_operator",
              "parameter_case_operator",
              "arithmetic_operator",
            ].includes(type),
          )
          .map(({ text }) => text),
        ["@", "//", "^^", "++", ",", "--"],
      );
      assert.ok(actual.every(({ start, end }) => start < end));
    });

    test("Bash boundaries preserve continued source and Unicode byte ranges", () => {
      const source = `[[ 日 == @\\\n(a|b) ]]; echo $((2*\\\n*3)) \${x/\\\n/a/字}\n`;
      const bytes = Buffer.from(source);
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start }) => start),
        [...bytes.entries()]
          .filter(([index, value]) => value === 92 && bytes[index + 1] === 10)
          .map(([index]) => index),
      );
      assert.deepEqual(
        actual
          .filter(
            ({ type }) =>
              type === "arithmetic_operator" ||
              type === "parameter_replacement_operator",
          )
          .map(({ text }) => text),
        ["*\\\n*", "/\\\n/"],
      );
      assert.equal(
        actual.find(({ field }) => field === "replacement")?.text,
        "字",
      );
    });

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

    test("ERE fields retain direct ownership across static and expanded operands", () => {
      const source = `[[ x =~ ^(a|bc){2,3}?d{4}e{5,}()[[:alpha:][.ch.][=é=][.ab\${p}cd.]]$ ]]`;
      const result = parser.parse(source, { arguments: ["-c"] });
      assert.equal(result.status, 0, result.output);
      const entries = sourceNodes(result.tree, source);
      for (const { type, text, fields } of [
        {
          type: "ere_expression",
          text: "(a|bc){2,3}?",
          fields: [
            ["body", "a|bc"],
            ["quantifier", "{2,3}?"],
          ],
        },
        {
          type: "ere_expression",
          text: "()",
          fields: [],
        },
        {
          type: "ere_dupl_symbol",
          text: "{2,3}?",
          fields: [
            ["minimum", "2"],
            ["maximum", "3"],
            ["modifier", "?"],
          ],
        },
        { type: "ere_dupl_symbol", text: "{4}", fields: [["count", "4"]] },
        { type: "ere_dupl_symbol", text: "{5,}", fields: [["minimum", "5"]] },
        {
          type: "character_class",
          text: "[:alpha:]",
          fields: [["name", "alpha"]],
        },
        {
          type: "collating_symbol",
          text: "[.ch.]",
          fields: [["element", "ch"]],
        },
        {
          type: "equivalence_class",
          text: "[=é=]",
          fields: [["element", "é"]],
        },
        {
          type: "collating_symbol",
          text: `[.ab\${p}cd.]`,
          fields: [["element", `ab\${p}cd`]],
        },
      ]) {
        const index = entries.findIndex(
          (node) => node.type === type && node.text === text,
        );
        assert.ok(index >= 0, text);
        const parent = entries[index];
        const children = [];
        for (const node of entries.slice(index + 1)) {
          if (node.depth <= parent.depth) break;
          if (node.depth === parent.depth + 2 && node.field !== undefined)
            children.push([node.field, node.text]);
        }
        assert.deepEqual(children, fields, text);
      }
      for (const source of ["[[ x =~ ()*?+? ]]", `[[ x =~ "p"()*?+?\${q} ]]`]) {
        const entries = nodes(source);
        assert.deepEqual(
          entries
            .filter(({ type }) => type === "repetition_modifier")
            .map(({ text, field }) => [text, field]),
          [
            ["?", "modifier"],
            ["?", "modifier"],
          ],
        );
        const grouped = parser.query(
          source,
          '(ere_expression opening: "(" closing: ")" body: (_) @unexpected)',
        );
        assert.doesNotMatch(grouped, /capture:/);
      }
    });

    test("ERE group delimiters retain their source ranges beside quotes and expansions", () => {
      const source = `[[ x =~ "\${p}"(a|b)+\${q}(c) ]]\n`;
      const result = parser.query(
        source,
        '(ere_expression opening: "(" @opening closing: ")" @closing)',
      );
      const captures = [
        ...result.matchAll(
          /capture: [0-9]+ - (opening|closing), start: [(]0, ([0-9]+)[)], end: [(]0, ([0-9]+)[)]/g,
        ),
      ].map(([, field, start, end]) => [Number(start), Number(end), field]);
      assert.deepEqual(
        captures,
        [
          [14, 15, "opening"],
          [18, 19, "closing"],
          [24, 25, "opening"],
          [26, 27, "closing"],
        ],
        result,
      );
    });

    test("ERE collating payloads preserve logical lengths and physical continuations", () => {
      const source = `[[ x =~ [[.é.][.a\\\nb.][=日=][=ab=][.-.][.ab\${p}cd.]] ]]`;
      const entries = nodes(source);
      assert.deepEqual(
        entries
          .filter(({ field }) => field === "element")
          .map(({ type, text }) => [type, text]),
        [
          ["collating_element_single", "é"],
          ["collating_element_multi", "a\\\nb"],
          ["collating_element_single", "日"],
          ["collating_element_multi", "ab"],
          ["meta_character", "-"],
          ["regex_source_expression", `ab\${p}cd`],
        ],
      );
      const at = Buffer.byteLength(source.slice(0, source.indexOf("\\\n")));
      assert.deepEqual(
        entries
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end }) => [start, end]),
        [[at, at + 1]],
      );
    });

    test("syntax list edits preserve owners through empty single and multiple elements", () => {
      for (const [seed, remove, insert] of [
        ["for x in a b; do :; done\n", "a b", ""],
        ["select x in a; do :; done\n", "a;", ";"],
        ["case x in a);; b);; esac\n", "b);;", "b)"],
        ["case x in a);; esac\n", "a);; ", ""],
        ["case x in a) esac\n", "a)", "a);; b)"],
        ["{ :; } >a 2>b\n", ">a 2>b", ""],
        ["f() { :; } >a\n", ">a", ">a 2>b"],
        ["coproc worker { :; } >a 2>b\n", "2>b", ""],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
      }
    });
    test("eval and let argument boundaries survive edits and repair", () => {
      for (const [seed, remove, insert, valid] of [
        ["eval a=(one two) tail\n", "eval", "let", true],
        ["let n=(1 + 2)\n", "let", "eval", true],
        ["eval a=(one)\n", "eval", '"eval"', false],
        ["let a=(one)\n", "let", "builtin let", false],
        ["eval a=(one)\n", "eval", "command eval", false],
        ["eval a=(one)\n", "eval", "ev\\\nal", true],
        ["le\0t a=(one)\n", "a=", "a+=", true],
        ["eval a=(one)\n", "a=", "a+=", true],
        ["eval a=(one)tail next\n", "tail", '"tail"', true],
        ["eval a=(one)\n", "eval ", ">out eval ", true],
        ["let a=(one)\n", "let ", "x=1 let ", true],
        ["eval a=(one)\n", "eval ", "eval >out ", false],
        ["let a=(one)\n", "let ", "let <(echo x) ", false],
        ["eval pre<(echo x) a=(one)\n", "pre", "", false],
        ["eval a=(x#y\n z)\n", "x#y", "#y", true],
        ["eval a=(# c\n one)\n", "# c", '"# c"', true],
        ["eval a=({a, b})\n", " b", " # }\n b", true],
        ["eval a=(x:~user y)\n", " y", " # c\n y", true],
        ["eval a=(one\\\n two)\n", "\\\n", "\n", true],
        ["eval a=(日\0本 two)\n", "日", "山", true],
        ["eval a=($(printf x)) tail\n", "printf x", "eval b=(x)", true],
        ["eval a=([x]=y)\n", "x", " x + 1 ", true],
        ["eval a=([x;y]+=z) tail\n", "+=z", "", true],
        ["let a=([x])\n", "]", "", false],
        ["eval a=(x[ y)\n", "x[", "x[z]", true],
        ["coproc eval a=(one two)\n", "eval", "let", true],
        ["eval a=(one two)\necho AFTER\n", ")", "", false],
        ["let a=(one two)\necho AFTER\n", "one", ";", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });
    for (const entry of [
      {
        name: "arithmetic for body separators change to commented linebreaks",
        seed: "for ((;;)); do :; done\n",
        remove: "; do",
        insert: "\n# body\n do",
        valid: true,
      },
      {
        name: "function header comments change to continuations",
        seed: "function f ( ) # header\n{ :; }\n",
        remove: "# header\n",
        insert: "\\\n",
        valid: true,
      },
    ]) {
      test(entry.name, () => assertEditRoundTrip(parser, entry));
    }

    test("time remains a command after pipe layout edits and in nested sources", () => {
      for (const [seed, remove, insert] of [
        [": |\ntime x\n", "|", "|&"],
        [": |\ntime x\n", "\n", "\n\n"],
        [": | # c\ntime x\n", "# c\n", "# c\n# d\n"],
        [": |&\\\ntime x\n", "\\\n", "\n"],
        [": |\nti\\\nme x\n", "|", "|&"],
        [": |\0\nti\0me x\n", "|", "|&"],
        [': |&\n"time" x\n', '"time"', "time"],
        [": |&\nx=1 time x\n", "x=1 ", ""],
        [": |&\n>/dev/null time x\n", ">/dev/null ", ""],
        [": |\ntime() { :; }\n", "|", "|&"],
        [": <<E |\n$(time :)\nE\ntime x\n", "|", "|&"],
        [": <<'E' |\nbody\nE\ntime x\n", "|", "|&"],
        [": <<E <<F |\n$(echo x)\nE\nbody\nF\ntime x\n", "|", "|&"],
        [': "$(echo x |\ntime x)"\n', "|", "|&"],
        [": <(echo x |\ntime x)\n", "|", "|&"],
        [`: \${ echo x |\ntime x; }\n`, "|", "|&"],
        [": `echo x |\ntime x`\n", "|", "|&"],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid: true });
      }
    });
    test("conditional linebreak edits preserve operands and repair missing syntax", () => {
      for (const [seed, remove, insert, valid] of [
        ["[[ a ]]\n", "a ", "a\n", true],
        ["[[ a\n]]\n", "a\n", "a # comment\n", true],
        ["[[ ! a ]]\n", "a ", "a\n", true],
        ["[[ ( a ) ]]\n", "a ", "a\n", true],
        ["[[ a && b ]]\n", "a ", "a\n", true],
        ["[[ a || b ]]\n", "b ", "b\n", true],
        ["[[ a && b == c ]]\n", "a ", "a\n", true],
        ["[[ a\n&& b ]]\n", "b ", "", false],
        ["[[ a\n]]\necho AFTER\n", "]]", "", false],
        ["[[ a == b ]]\n", "== ", "==\n", false],
        ["[[ a =~ b ]]\n", "=~ ", "=~\n", false],
        ["[[ -n a ]]\n", "-n ", "-n\n", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });
    test("edits distinguish an empty regex operand from a missing or nonempty one", () => {
      for (const [seed, remove, insert, valid] of [
        ["[[ a =~ &&b ]]\n", "&&b", "", false],
        ["[[ a =~ &&b ]]\n", "&&", "||", true],
        ["[[ a =~ &&b ]]\n", "&&", "&\\\n&", true],
        ["[[ ( a =~ x) ]]\n", "x)", ")", true],
        ['[[ a =~ "" && b ]]\n', '"" ', "", true],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });
    test("time option lookahead survives edits after the options", () => {
      const seed = "time -p --:x\n";
      const edits = [
        { byte: 12, deleteBytes: 1, insert: "" },
        { byte: 10, deleteBytes: 0, insert: " " },
      ];
      const final = edits.reduce(applyEdit, seed);
      assert.equal(final, "time -p -- :x");
      assert.equal(
        nodes(final).filter(({ type }) => type === "time_option").length,
        2,
      );
      const options = { arguments: ["-c"] };
      const fresh = parser.parse(final, options);
      assert.equal(fresh.status, 0, fresh.output);
      const incremental = parser.parse(seed, { ...options, edits });
      assert.equal(incremental.status, 0, incremental.output);
      assert.equal(
        cstFingerprint(incremental.tree),
        cstFingerprint(fresh.tree),
      );
    });
    test("process substitutions in function names preserve their source spelling", () => {
      for (const [source, name] of [
        ["<(:)() { :; }\n", "<(:)"],
        ["function a>(:) { :; }\n", "a>(:)"],
        ["function <(:)z() { :; }\n", "<(:)z"],
        ["a<(:)>(:)=b() { :; }\n", "a<(:)>(:)=b"],
        ["if<(:)() { :; }\n", "if<(:)"],
        ["<(case x in x) :;; esac)() { :; }\n", "<(case x in x) :;; esac)"],
        ["<(cat <(echo x))() { :; }\n", "<(cat <(echo x))"],
        ["<(cat <<E\n)\nE\n)() { :; }\n", "<(cat <<E\n)\nE\n)"],
        ["<\\\n(:)() { :; }\n", "<\\\n(:)"],
      ]) {
        const actual = nodes(source);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "function_name")
            .map(({ field, text }) => [field, text]),
          [["name", name]],
          source,
        );
        assert.deepEqual(
          actual.filter(({ type }) => type === "process_substitution"),
          [],
          source,
        );
      }
    });

    test("embedded lookahead keeps process substitution function names whole", () => {
      const name = "<(case x in x) :;; esac)";
      const definition = `${name}() { :; }`;
      for (const source of [
        `if false; then ${definition}; fi\n`,
        `: $(${definition}; :)\n`,
        `: "$(${definition}; :)"\n`,
        `: \${x:-$(${definition}; :)}\n`,
        `: {a,$(${definition}; :)}\n`,
        `: <(${definition}; :)\n`,
        `: $((1 + $(${definition}; :)))\n`,
        `: \`${definition}; :\`\n`,
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ type }) => type === "function_name")
            .map(({ text }) => text),
          [name],
          source,
        );
      }
    });

    test("function name process substitutions reject extended patterns in ordinary command names", () => {
      const source =
        "<(:)@(a)() { :; }; @(a)>(:)() { :; }; function a<(:)@(b) { :; }\n";
      assert.equal(parser.parse(source, {}).status, 1);
    });

    test("process substitution function names stop at shell word boundaries", () => {
      const actual = nodes("<(:)\nx=<(:)\na<(:) word\nf<(:)() { :; } >out\n");
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "function_name")
          .map(({ text }) => text),
        ["f<(:)"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "process_substitution")
          .map(({ text }) => text),
        ["<(:)", "<(:)", "<(:)"],
      );
      assert.equal(
        actual.find(({ type }) => type === "function_body")?.text,
        "{ :; } >out",
      );
      for (const source of [
        "< (:)() { :; }\n",
        "<(:) >out () { :; }\n",
        "<(:) extra() { :; }\n",
        "x=<(:)() { :; }\n",
      ]) {
        assert.equal(parser.parse(source, {}).status, 1, source);
      }
    });

    test("process substitution function name edits match fresh parses and repair", () => {
      for (const [seed, remove, insert, valid] of [
        ["run() { :; } >out\n", "run", "a<(:)", true],
        ["<(:)() { :; }\n", "<", ">", true],
        ["<(:)() { :; }\n", ":)", ":", false],
        ["function <(:) { :; }\n", "<(:)", "run", true],
        ["<(case x in x) :;; esac)() { :; }\n", "x)", "x", false],
        ["<\\\n(:)() { :; }\n", "\\\n", " ", false],
        ["<(:)() { :; }\n", "() { :; }", "argument", true],
        ["<(:)() { :; }\n", "<(:)", "<(:)@(a)", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("function name quotation and dollar edits reject and repair", () => {
      for (const seed of [
        "print() { :; }\necho AFTER\n",
        "function print { :; }\necho AFTER\n",
        ': "$(print() { :; }; :)"\n',
        ": <(function print() { :; }; :)\n",
      ]) {
        for (const [insert, valid] of [
          ["pri\\nt", false],
          ["pr'int'", false],
          ['pr"int"', false],
          ["pr$int", false],
          ["print$", false],
          ["pri\\\nnt", true],
          ["foo-bar", true],
        ]) {
          assertEditRoundTrip(parser, { seed, remove: "print", insert, valid });
        }
      }
      for (const [seed, remove, insert] of [
        ["pri\0nt() { :; }\n", "nt", "\\nt"],
        ["a[1]() { :; }\n", "1", '"1"'],
        ["a[1]() { :; }\n", "1", "$x"],
        ["<(echo x)() { :; }\n", "x", '"x"'],
        ["<(echo x)() { :; }\n", "x", "$x"],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid: false });
      }
    });

    test("rejected implicit function names retain source escapes", () => {
      for (const [source, escaped] of [
        ["pri\\nt() { :; }\n", "\\n"],
        ["\\! () { :; }\n", "\\!"],
      ]) {
        const parsed = parser.parse(source, { arguments: ["-c"] });
        assert.equal(parsed.status, 1, parsed.output);
        const actual = sourceNodes(parsed.tree, source);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "escaped_character")
            .map(({ text }) => text),
          [escaped],
          parsed.output,
        );
        assert.equal(
          actual.some(({ type }) => type === "function_definition"),
          false,
          parsed.output,
        );
      }
    });

    test("time is a command or function name after a pipe", () => {
      const actual = nodes("time -p : | time : |& ti\\\nme() { :; }\n");
      assert.deepEqual(
        actual.filter(({ type }) => type === "timing").map(({ text }) => text),
        ["time -p"],
      );
      assert.deepEqual(
        actual
          .filter(({ type, field }) => type === "word" && field === "name")
          .map(({ text }) => text),
        [":", "time", ":"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "function_name")
          .map(({ text }) => text),
        ["ti\\\nme"],
      );
    });

    test("conditional words keep adjacent operator and closing spellings", () => {
      for (const word of [
        "x==",
        '"x"=~',
        "a[k]=~",
        "$x]]",
        `\${x}-eq`,
        "$(printf x)]]",
        "<(printf x)==",
        "x\\y-eq",
        "]]<(:)",
      ]) {
        const actual = nodes(`[[ ${word} ]]\n`);
        assert.deepEqual(
          actual
            .filter(({ field }) => field === "condition")
            .map(({ type, text }) => ({ type, text })),
          [{ type: "word", text: word }],
          word,
        );
        assert.equal(
          actual.filter(({ type }) => type === "conditional_binary_expression")
            .length,
          0,
          word,
        );
      }
      const actual = nodes('[[ -n $x]] && $x]] == "x"=~ && x < y ]]\n');
      assert.deepEqual(
        actual
          .filter(({ field }) => ["operand", "left", "right"].includes(field))
          .filter(
            ({ type }) => type === "word" || type === "conditional_pattern",
          )
          .map(({ type, field, text }) => ({ type, field, text })),
        [
          { type: "word", field: "operand", text: "$x]]" },
          { type: "word", field: "left", text: "$x]]" },
          { type: "conditional_pattern", field: "right", text: '"x"=~' },
          { type: "word", field: "left", text: "x" },
          { type: "word", field: "right", text: "y" },
        ],
      );
    });

    test("conditional word operators require a complete left word", () => {
      for (const word of ["x", '"x"', "a[k]", "$x", `\${x}`, "$(printf x)"]) {
        for (const operator of ["==", "=~", "-eq"]) {
          const source = `[[ ${word}${operator} y ]]\n`;
          const result = parser.parse(source, {});
          assert.equal(result.status, 1, result.output);
        }
      }
    });

    test("conditional closing words cannot serve as operands", () => {
      for (const prefix of [
        "",
        "-n ",
        "x == ",
        "x != ",
        "x =~ ",
        "x < ",
        "x > ",
        "x -eq ",
        "x -nt ",
      ]) {
        for (const close of ["]]", "]\\\n]"]) {
          const result = parser.parse(`[[ ${prefix}${close} ]]\n`, {});
          assert.equal(result.status, 1, result.output);
        }
        for (const word of ['"]]"', "\\]\\]", "]]x", "]]<(printf x)"]) {
          const source = `[[ ${prefix}${word} ]]\n`;
          const result = parser.parse(source, {});
          assert.equal(result.status, 0, result.output);
        }
      }
    });

    for (const source of [
      "!",
      "! ",
      "!\n",
      "! # comment",
      "!; :\n",
      "! & :\n",
      "! !;\n",
      "f() { !; }\n",
      "if !; then :; fi\n",
      "echo $(!\n)\n",
      `echo \${ !; }\n`,
      "case x in x) !\n;; esac\n",
    ]) {
      test(`empty negation retains its pipeline at ${JSON.stringify(source)}`, () => {
        const actual = nodes(source);
        assert.ok(
          actual.some(
            ({ type, text }) =>
              type === "pipeline" && /^!( *!)*$/.test(text.trim()),
          ),
        );
        assert.ok(
          actual.some(({ type, text }) => type === "bang" && text === "!"),
        );
      });
    }

    for (const boundary of [
      ">out",
      "2>out",
      "&>out",
      "{fd}>out",
      "<<<input",
      "<(echo x)",
      ">(echo x)",
    ]) {
      test(`declaration assignments end at ${boundary}`, () => {
        const actual = nodes(`declare a=(one) ${boundary} b=value c+=~/path\n`);
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "assignment_word")
            .map(({ text }) => text),
          ["a=(one)"],
        );
        assert.deepEqual(
          actual
            .filter(({ field }) => field === "argument")
            .map(({ text }) => text),
          boundary.startsWith("<(") || boundary.startsWith(">(")
            ? [boundary, "x", "b=value", "c+=~/path"]
            : ["b=value", "c+=~/path"],
        );
      });
    }

    for (const spelling of [
      "if",
      "then",
      "while",
      "!",
      "{",
      "}",
      "[[",
      "]]",
      "time",
      "function",
      "declare",
      "alias",
    ]) {
      for (const direction of ["<", ">"]) {
        test(`process substitution joined to ${spelling} is part of the command name (${direction})`, () => {
          const name = `${spelling}${direction}(echo x)`;
          const actual = nodes(`${name} a=value\n`);
          assert.equal(
            actual.filter(({ type }) => type === "declaration_name").length,
            0,
          );
          assert.equal(
            actual.filter(({ type }) => type === "assignment_word").length,
            0,
          );
          assert.equal(actual.filter(({ type }) => type === "bang").length, 0);
          assert.ok(
            actual.some(
              ({ type, field, text }) =>
                type === "word" && field === "name" && text === name,
            ),
          );
        });
      }
    }

    test("command-name subscript source retains quotes expansions and physical ranges", () => {
      const source = 'a["x y"$p$(printf x)日本\\\n ]suffix tail\n';
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type, field }) => type === "word" && field === "name")
          .map(({ text }) => text),
        ['a["x y"$p$(printf x)日本\\\n ]suffix', "printf"],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "double_quoted",
              "parameter_expansion",
              "command_substitution",
              "line_continuation",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["double_quoted", '"x y"'],
          ["parameter_expansion", "$p"],
          ["command_substitution", "$(printf x)"],
          ["line_continuation", "\\"],
        ],
      );
    });

    for (const { source, expressions, groups } of [
      {
        source: "for ((a[x;y;z])); do :; done\n",
        expressions: ["a[x", "y", "z]"],
        groups: [],
      },
      {
        source: "for (((x;(y);z))); do :; done\n",
        expressions: ["(x", "(y)", "z)"],
        groups: ["(y)"],
      },
      {
        source: "for ((((x;y);z))); do :; done\n",
        expressions: ["((x", "y)", "z)"],
        groups: [],
      },
      {
        source: "for (((x;(y;z)))); do :; done\n",
        expressions: ["(x", "(y", "z))"],
        groups: [],
      },
      {
        source: "for (((x+(y z);1;z))); do :; done\n",
        expressions: ["(x+(y z)", "1", "z)"],
        groups: ["(y z)"],
      },
      {
        source: "for ((a[日\\\n本;x;y])); do :; done\n",
        expressions: ["a[日\\\n本", "x", "y]"],
        groups: [],
      },
      {
        source: "for ((((x y)(z w);0;))); do :; done\n",
        expressions: ["((x y)(z w)", "0", ")"],
        groups: ["(x y)", "(z w)"],
      },
      {
        source: "for ((((x y);)(z w)(;))); do :; done\n",
        expressions: ["((x y)", ")(z w)(", ")"],
        groups: ["(x y)", "(z w)"],
      },
    ]) {
      test(`arithmetic for separators cross source delimiters in ${JSON.stringify(source)}`, () => {
        const actual = nodes(source);
        assert.deepEqual(
          actual
            .filter(({ field }) =>
              ["initializer", "condition", "update"].includes(field),
            )
            .map(({ field, text }) => [field, text]),
          ["initializer", "condition", "update"].map((field, index) => [
            field,
            expressions[index],
          ]),
        );
        assert.deepEqual(
          actual
            .filter(
              ({ type }) =>
                type === "parenthesized_arithmetic" ||
                type === "parenthesized_arithmetic_source",
            )
            .map(({ text }) => text),
          groups,
        );
        assert.equal(
          actual.filter(({ type }) => type === "array_subscript").length,
          0,
        );
      });
    }

    for (const key of [
      '"x;y"',
      "'x;y'",
      "x\\;y",
      "$'x;y'",
      '$"x;y"',
      `\${x:-a;b}`,
      "$(echo x; echo y)",
      "`echo x; echo y`",
      "$((x;y))",
      `\${ echo x; }`,
      `\${| echo x; }`,
    ]) {
      test(`arithmetic for retains protected subscript separators in ${JSON.stringify(key)}`, () => {
        const actual = nodes(`for ((a[${key}];0;)); do :; done\n`);
        assert.deepEqual(
          actual
            .filter(
              ({ field }) => field === "initializer" || field === "condition",
            )
            .map(({ text }) => text),
          [`a[${key}]`, "0"],
        );
        assert.deepEqual(
          actual
            .filter(({ type }) => type === "subscript_source")
            .map(({ text }) => text),
          [key],
        );
      });
    }

    test("array bracket words preserve nested words quotes expansions and physical ranges", () => {
      const outer = '["x y"$p$(b=([x y]); printf z)日本\\\n ]suffix';
      const actual = nodes(`a=(${outer} [key]=value)\n`);
      assert.deepEqual(
        actual
          .filter(({ field }) => field === "element")
          .map(({ type, text }) => [type, text]),
        [
          ["word", outer],
          ["word", "[x y]"],
          ["array_element_assignment", "[key]=value"],
        ],
      );
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "double_quoted",
              "parameter_expansion",
              "command_substitution",
              "line_continuation",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["double_quoted", '"x y"'],
          ["parameter_expansion", "$p"],
          ["command_substitution", "$(b=([x y]); printf z)"],
          ["line_continuation", "\\"],
        ],
      );
      const element = actual.find(({ field }) => field === "element");
      assert.ok(element);
      assert.equal(element.start, 3);
      assert.equal(element.end, 3 + Buffer.byteLength(outer));
    });

    test("word loops require a separator before braces but allow an adjacent do group", () => {
      for (const [source, body] of [
        ["for x do :; done\n", "do_group"],
        ["select x do :; done\n", "do_group"],
        ["for x; { :; }\n", "brace_group"],
        ["select x\n{ :; }\n", "brace_group"],
        ["for x in a; { :; }\n", "brace_group"],
        ["select x in a\n{ :; }\n", "brace_group"],
        ["for ((;;)) { :; }\n", "brace_group"],
      ]) {
        const actual = nodes(source);
        assert.ok(
          actual.some(({ type, field }) => type === body && field === "body"),
          source,
        );
      }
    });

    test("coprocess names retain source word structure and exact ranges", () => {
      for (const [name, child] of [
        ['"worker"', "double_quoted"],
        ['"$name"', "parameter_expansion"],
        ["worker-name", "literal"],
        ["w\\orker", "escaped_character"],
        ["a[ 日本 ]", "pattern_bracket_source"],
        ["$(printf worker)", "command_substitution"],
        ["<(:)", "process_substitution"],
        ["time", "literal"],
        ["declare", "literal"],
      ]) {
        const source = `coproc ${name} { :; }\n`;
        const actual = nodes(source);
        const word = actual.find(
          ({ type, field }) => type === "word" && field === "name",
        );
        assert.ok(word);
        assert.deepEqual(
          [word.start, word.end, word.text],
          [7, 7 + Buffer.byteLength(name), name],
        );
        assert.ok(
          actual.some(
            ({ type, start, end }) =>
              type === child && start >= word.start && end <= word.end,
          ),
          source,
        );
      }
    });

    test("coprocess pending command words preserve brackets and end assignment recognition", () => {
      for (const { source, arguments: arguments_ } of [
        {
          source: "coproc worker a[ ] x[ ]\n",
          arguments: ["a[ ]", "x[", "]"],
        },
        {
          source: "coproc worker x=y a[ ] a=value\n",
          arguments: ["x=y", "a[ ]", "a=value"],
        },
        {
          source: "coproc worker a[ ]=v b=(1) tail\n",
          arguments: ["a[ ]=v", "b=(1)", "tail"],
        },
        { source: "coproc worker x=y do\n", arguments: ["x=y", "do"] },
        { source: "coproc worker >out a=value\n", arguments: ["a=value"] },
        { source: "[[ x == $(coproc worker !(:)) ]]\n", arguments: ["!(:)"] },
      ]) {
        assert.deepEqual(
          nodes(source)
            .filter(({ field }) => field === "argument")
            .map(({ text }) => text),
          arguments_,
          source,
        );
      }
    });

    test("numeric descriptor bounds apply after source decoding and leading zeros", () => {
      const longDescriptorDigits = 128;
      for (const { digits, descriptor } of [
        { digits: "2147483647", descriptor: true },
        { digits: "2147483648", descriptor: false },
        { digits: "0002147483647", descriptor: true },
        { digits: "0002147483648", descriptor: false },
        { digits: "0".repeat(longDescriptorDigits), descriptor: true },
        { digits: "9".repeat(longDescriptorDigits), descriptor: false },
      ]) {
        for (const joiner of ["", "\\\n", "\0"]) {
          const spelling = digits.slice(0, 3) + joiner + digits.slice(3);
          const actual = nodes(`: ${spelling}>out\n`);
          assert.equal(
            actual.some(({ type }) => type === "io_number"),
            descriptor,
          );
          const value = actual.find(({ type, field }) =>
            descriptor ? type === "io_number" : field === "argument",
          );
          assert.equal(value?.text, spelling);
        }
      }
    });

    test("array descriptors retain names subscript source and command ownership", () => {
      const actual = nodes('{ :; } {fd["x y"]}>out\n');
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "io_redirect",
              "io_variable",
              "variable_name",
              "array_subscript",
            ].includes(type),
          )
          .map(({ type, field, start, end, text }) => [
            type,
            field,
            start,
            end,
            text,
          ]),
        [
          ["io_redirect", "redirect", 7, 22, '{fd["x y"]}>out'],
          ["io_variable", "number", 7, 18, '{fd["x y"]}'],
          ["variable_name", "name", 8, 10, "fd"],
          ["array_subscript", "subscript", 10, 17, '["x y"]'],
        ],
      );
      for (const subscript of [
        "0",
        "1/0",
        "'x y'",
        "\\ ",
        "$i",
        `\${i:-x}`,
        "$(printf x)",
        "`printf x`",
        "$((1+2))",
        "[1]",
        "<(printf x)",
        ">(:)",
      ]) {
        const source = `: {fd[${subscript}]}>out\n`;
        const parsed = nodes(source);
        assert.deepEqual(
          parsed
            .filter(({ type }) => type === "io_variable")
            .map(({ text }) => text),
          [`{fd[${subscript}]}`],
          source,
        );
        assert.deepEqual(
          parsed
            .filter(({ field }) => field === "argument")
            .map(({ text }) => text),
          subscript === "$(printf x)" || subscript === "`printf x`"
            ? ["x"]
            : [],
          source,
        );
      }
    });

    test("combined output operators remain redirects after compound commands", () => {
      for (const command of [
        "{ :; }",
        "(:)",
        "f() { :; }",
        "if :; then :; fi",
        "[[ x ]]",
        "((1))",
      ]) {
        for (const operator of ["&>", "&>>"]) {
          const source = `${command} ${operator}out\n`;
          const actual = nodes(source);
          assert.deepEqual(
            actual
              .filter(({ field }) => field === "redirect")
              .map(({ text }) => text),
            [`${operator}out`],
            source,
          );
          assert.deepEqual(
            actual
              .filter(({ type }) => ["andgreat", "anddgreat"].includes(type))
              .map(({ text }) => text),
            [operator],
            source,
          );
          assert.ok(
            !actual.some(
              ({ type, text }) => type === "separator_op" && text === "&",
            ),
            source,
          );
        }
      }
    });

    test("quoted or separated descriptor spellings remain redirect operands", () => {
      for (const source of [
        ': >"2">out\n',
        ": >2 >out\n",
        ": >'{fd}'>out\n",
        ": >{fd} >out\n",
        ": >2<(printf x)\n",
      ]) {
        assert.deepEqual(
          nodes(source).filter(({ type }) =>
            ["io_number", "io_variable"].includes(type),
          ),
          [],
          source,
        );
      }
    });

    test("variable descriptor leaves retain original ranges across continuations", () => {
      const actual = nodes(": {\\\nf\\\nd\\\n}\\\n>out\n");
      assert.deepEqual(
        actual
          .filter(({ type }) =>
            [
              "io_variable",
              "variable_name",
              '"{"',
              '"}"',
              "line_continuation",
            ].includes(type),
          )
          .map(({ type, field, start, end }) => [
            type,
            field ?? null,
            start,
            end,
          ]),
        [
          ["io_variable", "number", 2, 12],
          ['"{"', null, 2, 3],
          ["line_continuation", null, 3, 4],
          ["variable_name", "name", 5, 9],
          ["line_continuation", null, 6, 7],
          ["line_continuation", null, 9, 10],
          ['"}"', null, 11, 12],
          ["line_continuation", null, 12, 13],
        ],
      );
    });

    test("Bash command delimiters retain continuation slashes exactly once", () => {
      const source =
        "[\\\n[ x =\\\n= y ]\\\n]\nfor (\\\n(;;)) do break; done\n";
      const actual = nodes(source);
      assert.deepEqual(
        actual
          .filter(({ type }) => type === "line_continuation")
          .map(({ start, end }) => [start, end]),
        [...source.matchAll(/\\\n/g)].map(({ index }) => [index, index + 1]),
      );
      assert.ok(actual.every(({ start, end }) => start < end));
    });

    for (const entry of [
      {
        name: "an array declaration changes type without reinterpreting subscripts",
        seed: `declare -a a\n: "\${a[x+1]}" $((a[x+1]))\n`,
        remove: "-a",
        insert: "-A",
        valid: true,
      },
      {
        name: "an array comment gains closing delimiters in a brace substitution",
        seed: ": {a,$(a=(x # note\ny))}\n",
        remove: "note",
        insert: ") }",
        valid: true,
      },
      {
        name: "an array bracket word gains a parenthesis in a brace substitution",
        seed: ": {a,$(a=([x]))}\n",
        remove: "[x]",
        insert: "[)]",
        valid: true,
      },
      {
        name: "a conditional operand becomes a brace substitution closing character",
        seed: `: {a,\${ [[ x == y ]]; }}\n`,
        remove: "== y",
        insert: "== }",
        valid: true,
      },
      {
        name: "an array process substitution gains a case command in a brace",
        seed: ": {a,$(a=(<(:)))}\n",
        remove: "<(:)",
        insert: "<(case x in x) :;; esac)",
        valid: true,
      },
      {
        name: "a command after an assignment prefix gains a reserved spelling",
        seed: ": {a,$(a=1 word)}\n",
        remove: "word",
        insert: "case",
        valid: true,
      },
      {
        name: "an argument becomes a combined redirection inside a brace substitution",
        seed: ": {a,$(: out case)}\n",
        remove: "out",
        insert: "&>out",
        valid: true,
      },
      {
        name: "a case substitution gains timing options inside a brace",
        seed: ": {a,$(case x in x) :;; esac)}\n",
        remove: "$(case",
        insert: "$(time -p -- case",
        valid: true,
      },
      {
        name: "a function in a brace substitution loses optional parentheses",
        seed: ": {a,$(function f() { case x in x) :;; esac; })}\n",
        remove: "f()",
        insert: "f",
        valid: true,
      },
      {
        name: "an array element becomes a reserved spelling within a brace substitution",
        seed: ": {a,$(a=(word))}\n",
        remove: "word",
        insert: "case",
        valid: true,
      },
      {
        name: "an array word gains whitespace inside its leading bracket",
        seed: "a=([xy] tail)\n",
        remove: "xy",
        insert: "x 日本;|<\ny",
        valid: true,
      },
      {
        name: "an array word loses its required leading bracket close",
        seed: "a=([x y] tail)\n",
        remove: "]",
        insert: "",
        valid: false,
      },
      {
        name: "an array word becomes an element assignment",
        seed: "a=([x y] tail)\n",
        remove: "]",
        insert: "]=value",
        valid: true,
      },
      {
        name: "a nested array word changes its serialized lexical bound",
        seed: 'a=(["x y"$p$(b=([x y]); printf z)日本\\\n ]suffix)\n',
        remove: "[x y]",
        insert: "[x;|日本]",
        valid: true,
      },
      {
        name: "a quoted array bracket restores ordinary element boundaries",
        seed: "a=([x y])\n",
        remove: "[",
        insert: "\\[",
        valid: true,
      },
      {
        name: "moving a redirect between assignments preserves the compound value",
        seed: ">out x=y b=(one)\n",
        remove: ">out x=y",
        insert: "x=y >out",
        valid: true,
      },
      {
        name: "a redirect after an assignment preserves scalar declaration fields",
        seed: "x=y declare a=$v b+=~/p\n",
        remove: "x=y",
        insert: "x=y >out c=z",
        valid: true,
      },
      {
        name: "arithmetic for separates a subscript across its three fields",
        seed: "for ((a[x,y,z];;)); do :; done\n",
        remove: "a[x,y,z];;",
        insert: "a[x;y;z]",
        valid: true,
      },
      {
        name: "arithmetic for gains an extra separator inside a subscript",
        seed: "for ((a[x];;)); do :; done\n",
        remove: "x",
        insert: "x;y",
        valid: false,
      },
      {
        name: "arithmetic for moves a balanced group across a separator",
        seed: "for (((x);(y);z)); do :; done\n",
        remove: "(x);(y);z",
        insert: "(x;(y);z)",
        valid: true,
      },
      {
        name: "arithmetic for quotes a separator while keeping three fields",
        seed: "for ((a[x;y;z])); do :; done\n",
        remove: "a[x;y;z]",
        insert: 'a["x;y"];0;',
        valid: true,
      },
      {
        name: "arithmetic for moves a source group between crossing parentheses",
        seed: "for ((((x y)(z w);0;))); do :; done\n",
        remove: "(z w);0;)",
        insert: ";)(z w)(;)",
        valid: true,
      },
      {
        name: "nested arithmetic for repairs a separator crossing parentheses",
        seed: "echo $(for (((x;y;z))); do :; done)\n",
        remove: "x;y",
        insert: "x,y",
        valid: false,
      },
      {
        name: "an assignment subscript loses a parenthesis while remaining valid",
        seed: "a[(key)]=x\n",
        remove: ")",
        insert: "",
        valid: true,
      },
      {
        name: "a nested coprocess assignment subscript becomes an unmatched close",
        seed: "a[$(coproc worker b[key]=x)]=y\n",
        remove: "key",
        insert: ")",
        valid: true,
      },
      {
        name: "an arithmetic for subscript crosses its expression boundary",
        seed: "for ((i=a[(key)];;)); do :; done\n",
        remove: "key)",
        insert: "key",
        valid: false,
      },
      {
        name: "a coprocess name becomes a quoted expansion",
        seed: "coproc worker { :; }\n",
        remove: "worker",
        insert: 'wo"$name"',
        valid: true,
      },
      {
        name: "a named coprocess becomes a command with an array argument",
        seed: "coproc worker { :; }\n",
        remove: "{ :; }",
        insert: "a=(1)",
        valid: true,
      },
      {
        name: "a coprocess argument becomes a lexical declaration name",
        seed: "coproc worker tail a=value\n",
        remove: "tail",
        insert: "declare",
        valid: true,
      },
      {
        name: "a coprocess command becomes a declaration command",
        seed: "coproc worker a=(1)\n",
        remove: "worker",
        insert: "declare",
        valid: true,
      },
      {
        name: "a coprocess pending command word gains a bracket boundary",
        seed: "coproc worker tail x[ ]\n",
        remove: "tail",
        insert: "a[ 日本 ]",
        valid: true,
      },
      {
        name: "a select brace body gains a word list",
        seed: "select x; { :; }\n",
        remove: "x;",
        insert: "x in a b;",
        valid: true,
      },
      {
        name: "a command-name bracket becomes an ordinary argument",
        seed: "a[ ] tail\n",
        remove: "a[",
        insert: "echo a[",
        valid: true,
      },
      {
        name: "a command-name lexical bracket closes before a later bracket",
        seed: "a[ x ] tail\n",
        remove: "x",
        insert: "x] [y",
        valid: true,
      },
      {
        name: "a command-name bracket gains expansions and physical continuations",
        seed: "a[(x)] suffix\n",
        remove: "x",
        insert: '$p$(printf "]")日本\\\n ',
        valid: true,
      },
      {
        name: "a command name gains an escape",
        seed: "call arg\n",
        remove: "call",
        insert: "\\call",
        valid: true,
      },
      {
        name: "a process substitution prefix stops being pipeline negation",
        seed: "! <(echo x)\n",
        remove: "! ",
        insert: "!",
        valid: true,
      },
      {
        name: "conditional negation becomes an extglob word",
        seed: "[[ ! (x) ]]\n",
        remove: "! ",
        insert: "!",
        valid: true,
      },
      {
        name: "conditional group is added after its reserved word",
        seed: "[[ x ]]\n",
        remove: "x",
        insert: "(x)",
        valid: true,
      },
      {
        name: "negated pipeline becomes empty",
        seed: "! :\n",
        remove: ":",
        insert: "",
        valid: true,
      },
      {
        name: "redirection ends declaration assignment recognition",
        seed: "declare word a=value\n",
        remove: "word",
        insert: ">out",
        valid: true,
      },
      {
        name: "leading process substitution ends declaration assignment recognition",
        seed: "declare word a=value\n",
        remove: "word",
        insert: "<(echo x)",
        valid: true,
      },
      {
        name: "conditional pattern becomes regex",
        seed: "[[ x == @(a|b) ]]\n",
        remove: "==",
        insert: "=~",
        valid: true,
      },
      {
        name: "conditional operator joins a quoted left word",
        seed: '[[ "x" == y ]]\n',
        remove: '"x" ',
        insert: '"x"',
        valid: false,
      },
      {
        name: "conditional pattern suffix becomes a comparison",
        seed: "[[ a[k]=~ ]]\n",
        remove: "]=~",
        insert: "] =~ x",
        valid: true,
      },
      {
        name: "conditional closing spelling joins an expansion",
        seed: "[[ $x ]]\n",
        remove: "$x",
        insert: "$x]]",
        valid: true,
      },
      {
        name: "quoted conditional close becomes a reserved word",
        seed: '[[ x =~ "]]" ]]\n',
        remove: '"]]"',
        insert: "]]",
        valid: false,
      },
      {
        name: "list timing becomes an ordinary pipeline command",
        seed: ":; time :\n",
        remove: ";",
        insert: " |",
        valid: true,
      },
      {
        name: "list negation becomes invalid after a pipe",
        seed: ":; ! :\n",
        remove: ";",
        insert: " |&",
        valid: false,
      },
      {
        name: "conditional operator precedence changes",
        seed: "[[ x || y && z ]]\n",
        remove: "||",
        insert: "&&",
        valid: true,
      },
      {
        name: "conditional comparison becomes one word",
        seed: "[[ x == y ]]\n",
        remove: "x == y",
        insert: "x==y",
        valid: true,
      },
      {
        name: "arithmetic command changes to subshells",
        seed: "((x+1))\n",
        remove: "((x+1))",
        insert: "( (echo x))",
        valid: true,
      },
      {
        name: "arithmetic for inserts omitted initializer",
        seed: "for ((;;)) do break; done\n",
        remove: ";;",
        insert: "i=0;;",
        valid: true,
      },
      {
        name: "array assignment changes subscript source",
        seed: "a[x+y]=one\n",
        remove: "x+y",
        insert: '"key"',
        valid: true,
      },
      {
        name: "array element becomes ordinary word",
        seed: "a=([2]=two)\n",
        remove: "]=two",
        insert: "]",
        valid: true,
      },
      {
        name: "array assignment appends",
        seed: "a=(one)\n",
        remove: "a=",
        insert: "a+=",
        valid: true,
      },
      {
        name: "declaration becomes ordinary command",
        seed: "declare a=(one)\n",
        remove: "declare",
        insert: "echo",
        valid: false,
      },
      {
        name: "declaration changes to alias without losing assignments",
        seed: "declare a=(one) b+=two\n",
        remove: "declare",
        insert: "alias",
        valid: true,
      },
      {
        name: "alias declaration survives a name continuation",
        seed: "alias a=(one)\n",
        remove: "alias",
        insert: "ali\\\nas",
        valid: true,
      },
      {
        name: "quoted alias stops recognizing compound assignments",
        seed: "alias a=(one)\n",
        remove: "alias",
        insert: '"alias"',
        valid: false,
      },
      {
        name: "redirection ends alias compound assignment recognition",
        seed: "alias a=(one)\n",
        remove: "alias ",
        insert: "alias >out ",
        valid: false,
      },
      {
        name: "quoted declaration is repaired",
        seed: "declare a=(one)\n",
        remove: "declare",
        insert: '"declare"',
        valid: false,
      },
      {
        name: "function optional parentheses are added",
        seed: "function f { :; }\n",
        remove: "f ",
        insert: "f() ",
        valid: true,
      },
      {
        name: "removing the function keyword preserves the name @",
        seed: "function @() { :; }\n",
        remove: "function ",
        insert: "",
        valid: true,
      },
      {
        name: "coprocess name is removed",
        seed: "coproc worker { :; }\n",
        remove: "worker ",
        insert: "",
        valid: true,
      },
      {
        name: "time portability option is added",
        seed: "time : |& cat\n",
        remove: "time ",
        insert: "time -p ",
        valid: true,
      },
      {
        name: "pipe stderr becomes ordinary pipe",
        seed: "echo x |& cat\n",
        remove: "|&",
        insert: "|",
        valid: true,
      },
      {
        name: "case retest becomes fallthrough",
        seed: "case x in a) : ;;& b) : ;; esac\n",
        remove: ";;&",
        insert: ";&",
        valid: true,
      },
      {
        name: "variable descriptor becomes literal argument",
        seed: ": {fd}>out\n",
        remove: "}>",
        insert: "} >",
        valid: true,
      },
      {
        name: "array descriptor gains an unquoted word boundary",
        seed: ": {fd[x]}>out\n",
        remove: "[x]",
        insert: "[x y]",
        valid: true,
      },
      {
        name: "array descriptor loses its subscript source",
        seed: ": {fd[x]}>out\n",
        remove: "[x]",
        insert: "[]",
        valid: true,
      },
      {
        name: "array descriptor quoted source changes across a continuation",
        seed: ': {f\\\nd["日\\\n本"]}\\\n>out\n',
        remove: "日\\\n本",
        insert: "x y",
        valid: true,
      },
      {
        name: "descriptor overflow becomes an argument",
        seed: ": 2147483647>out\n",
        remove: "2147483647",
        insert: "2147483648",
        valid: true,
      },
      {
        name: "descriptor overflow after a compound command is repaired",
        seed: "{ :; } 2147483647>out\n",
        remove: "2147483647",
        insert: "0002147483648",
        valid: false,
      },
      {
        name: "numeric descriptor becomes a process substitution word prefix",
        seed: ": 2>out\n",
        remove: ">out",
        insert: ">(:)",
        valid: true,
      },
      {
        name: "variable descriptor becomes a process substitution word prefix",
        seed: ": {fd[0]}>out\n",
        remove: ">out",
        insert: ">(:)",
        valid: true,
      },
      {
        name: "combined output redirect becomes a background separator",
        seed: "{ :; } &>out\n",
        remove: "&>",
        insert: "& >",
        valid: true,
      },
      {
        name: "combined append redirect gains an invalid trailing word",
        seed: "f() { :; } &>>out\n",
        remove: "out",
        insert: "out tail",
        valid: false,
      },
      {
        name: "a numeric filename stays a word when the next redirect becomes adjacent",
        seed: ": >2 >out\n",
        remove: "2 ",
        insert: "2",
        valid: true,
      },
      {
        name: "numeric duplication operand gains a continuation before another redirect",
        seed: ": <&23>out\n",
        remove: "23",
        insert: "2\\\n3",
        valid: true,
      },
      {
        name: "a numeric operand remains a word when duplication changes to output",
        seed: ": >&2>out\n",
        remove: ">&",
        insert: ">",
        valid: true,
      },
      {
        name: "removing the first redirect turns its filename into an array descriptor",
        seed: ": >{fd[0]}>out\n",
        remove: ">{",
        insert: "{",
        valid: true,
      },
      {
        name: "variable descriptor name changes",
        seed: ": {fd}>out\n",
        remove: "fd",
        insert: "stream",
        valid: true,
      },
      {
        name: "invalid descriptor name becomes an ordinary word",
        seed: ": {fd}>out\n",
        remove: "fd",
        insert: "1fd",
        valid: true,
      },
      {
        name: "quoted descriptor becomes an ordinary word",
        seed: ": {fd}>out\n",
        remove: "{fd}",
        insert: "'{fd}'",
        valid: true,
      },
      {
        name: "variable descriptor closing brace is removed and restored",
        seed: ": {fd}>out\n",
        remove: "}",
        insert: "",
        valid: true,
      },
      {
        name: "variable descriptor name continuation is removed and restored",
        seed: ": {\\\nf\\\nd\\\n}\\\n>out\n",
        remove: "f\\\nd",
        insert: "fd",
        valid: true,
      },
      {
        name: "variable descriptor continuation before redirect is removed and restored",
        seed: ": {fd}\\\n<<EOF\nbody\nEOF\n",
        remove: "}\\\n<",
        insert: "}<",
        valid: true,
      },
      {
        name: "Bash keyword continuation is added",
        seed: "function f { :; }\n",
        remove: "function",
        insert: "fu\\\nnction",
        valid: true,
      },
      {
        name: "assignment becomes a word",
        seed: "x=one echo tail\n",
        remove: "=",
        insert: "-",
        valid: true,
      },
      {
        name: "pipeline becomes an OR list",
        seed: "echo one | cat\n",
        remove: "|",
        insert: "||",
        valid: true,
      },
      {
        name: "function name changes",
        seed: "run() { echo ok; } >log\n",
        remove: "run",
        insert: "execute",
        valid: true,
      },
      {
        name: "case terminator becomes fall through",
        seed: "case x in x) echo yes;; esac\n",
        remove: ";;",
        insert: ";&",
        valid: true,
      },
      {
        name: "redirection descriptor changes",
        seed: "echo x 2>&1\n",
        remove: "2>",
        insert: "3>",
        valid: true,
      },
    ]) {
      test(entry.name, () => assertEditRoundTrip(parser, entry));
    }

    test("compound assignments retain their values after redirects in the command prefix", () => {
      for (const [prefix, operator] of [
        ["x=y >out c=z", "="],
        [">out x=y 2>err", "="],
        ["x=() >out declare", "="],
        ["x=y >out declare a=x", "+="],
      ]) {
        const assignment = `b${operator}(one)`;
        const source = `${prefix} ${assignment}\n`;
        assert.deepEqual(
          nodes(source)
            .filter(
              ({ type }) =>
                type === "assignment_word" || type === "array_assignment",
            )
            .slice(-2)
            .map(({ field, type, text }) => [field, type, text]),
          [
            ["assignment", "assignment_word", assignment],
            ["value", "array_assignment", "(one)"],
          ],
          source,
        );
      }
    });

    test("command-name brackets stop being assignment candidates after an assignment and redirect", () => {
      for (const command of [
        "a[)]",
        "x=y a[)]",
        ">out a[)]",
        ">out x=y a[)]",
      ]) {
        const source = `${command} arg\n`;
        assert.equal(parser.parse(source, {}).status, 0, source);
      }
      for (const [prefix, suffix] of [
        ["", ""],
        [": $(", ")"],
        [": {a,$(", ")}"],
        [": <(", ")"],
        [": `", "`"],
      ]) {
        const source = `${prefix}x=y >out a[)]${suffix}\n`;
        assert.equal(parser.parse(source, {}).status, 1, source);
        const repair = {
          byte: Buffer.byteLength(prefix),
          deleteBytes: 8,
          insert: ">out x=y",
        };
        const fresh = parser.parse(applyEdit(source, repair), {});
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(
          parser.parse(source, { edits: [repair] }).tree,
          fresh.tree,
        );
      }
    });

    test("a suffix makes a compound-shaped assignment scalar", () => {
      assert.deepEqual(
        nodes(`x=(a "b c")\${suffix}`)
          .filter(({ type }) =>
            [
              "assignment_value",
              "double_quoted",
              "parameter_expansion",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["assignment_value", `(a "b c")\${suffix}`],
          ["double_quoted", '"b c"'],
          ["parameter_expansion", `\${suffix}`],
        ],
      );
      for (const source of ["x=(a;b)c", "x=(a | b)c", "x=(a (b))c"]) {
        assert.equal(parser.parse(source, {}).status, 1, source);
      }
      for (const [head, value, suffix] of [
        ["x=", "()", "0"],
        ["x+=", "(a)", "b"],
        ["x=", "(a b)", "c"],
        ["declare x=", "()", "0"],
        ["p=", "(a)", "\\"],
        ["x=", "(a)", '"b"'],
      ]) {
        const seed = head + value + suffix;
        assert.deepEqual(
          nodes(seed)
            .filter(({ field }) => field === "value")
            .map(({ type, text }) => [type, text]),
          [["assignment_value", value + suffix]],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: value + suffix,
          insert: value,
          valid: true,
        });
        assert.equal(
          nodes(`${head}${value} arg\n`).find(({ field }) => field === "value")
            ?.type,
          "array_assignment",
        );
      }
    });

    test("a continued pair of closing parentheses distinguishes commands from expansions", () => {
      const split = ")\\\n)";
      const seed = `(( 1 ${split}\n`;
      assert.equal(
        nodes(seed).filter(({ type }) => type === "subshell").length,
        2,
      );
      assert.equal(
        nodes(`echo $(( 1 ${split}\n`).filter(
          ({ type }) => type === "arithmetic_expansion",
        ).length,
        1,
      );
      assert.deepEqual(
        nodes(`: $( ((1 << 2${split} )\n`)
          .filter(({ type }) => type === "subshell" || type === "io_here")
          .map(({ type }) => type),
        ["subshell", "subshell", "io_here"],
      );
      for (const [source, valid] of [
        ["(( 1 ))\n", true],
        [": $( ((1 << 2)) )\n", true],
        ["(( ))\n", false],
        ["for ((;;)); do break; done\n", false],
      ]) {
        assertEditRoundTrip(parser, {
          seed: source,
          remove: "))",
          insert: split,
          valid,
        });
      }
    });

    test("a brace after the PID protects arithmetic for separators up to the header end", () => {
      const nested = "for ((0;0;$${$${a};})); do :; done";
      assert.equal(
        nodes(nested).find(({ field }) => field === "update")?.text,
        "$${$${a};}",
      );
      const seed = "for ((0;0;$${;;})); do break; done";
      assert.equal(
        nodes(seed).find(({ field }) => field === "update")?.text,
        "$${;;}",
      );
      assertEditRoundTrip(parser, {
        seed,
        remove: "0;0;$${;;}",
        insert: "$${;;",
        valid: false,
      });
      assertEditRoundTrip(parser, {
        seed,
        remove: ";;}",
        insert: "",
        valid: true,
      });
    });

    test("a descriptor close leaves adjacent text for the next argument", () => {
      assert.deepEqual(
        nodes("echo 3>& -2<&-x >-y")
          .filter(({ type }) => type === "word" || type === "io_number")
          .map(({ text }) => text),
        ["echo", "3", "-", "2", "-", "x", "-y"],
      );
      for (const op of ["<&", ">&"]) {
        const seed = `echo 3${op}-x`;
        assert.deepEqual(
          nodes(seed)
            .filter(({ type }) => type === "word")
            .map(({ field, text }) => [field, text]),
          [
            ["name", "echo"],
            ["filename", "-"],
            ["argument", "x"],
          ],
        );
        assertEditRoundTrip(parser, {
          seed,
          remove: "-",
          insert: '"-"',
          valid: true,
        });
        assert.equal(
          nodes(`echo 3${op}"-"x`).find(({ field }) => field === "filename")
            ?.text,
          '"-"x',
        );
      }
    });

    test("brace loop headers leave the word in available as a subsequent argument", () => {
      for (const keyword of ["for", "select"]) {
        assert.ok(
          nodes(`${keyword} x; { :; }; echo in`).some(
            ({ text, field }) => text === "in" && field === "argument",
          ),
        );
      }
    });

    test("array elements preserve escapes inside substitutions and reserved spellings in coproc", () => {
      for (const [seed, elements] of [
        [': "$(a=(\\( \\)); declare -p a)"', ["\\(", "\\)"]],
        ["coproc worker a=(for); wait", ["for"]],
      ]) {
        const parts = nodes(seed);
        const array = parts.find(({ type }) => type === "array_assignment");
        assert.ok(array);
        assert.deepEqual(
          parts
            .filter(
              ({ type, start, end }) =>
                type === "word" && start >= array.start && end <= array.end,
            )
            .map(({ text }) => text),
          elements,
        );
      }
    });

    test("empty timing prefixes end only at shell list boundaries", () => {
      for (const timing of ["time", "time -p", "time --", "time -p --"]) {
        for (const [before, after] of [
          ["", ""],
          ["", "\t"],
          ["", ";"],
          ["", "&"],
          ["", " # comment"],
          ["", "\n: next\n"],
          ["", " \\\n;\n"],
          [": `", "`\n"],
          [": $(", "; )\n"],
          [": ${ ", "\n}x\n"],
          [": ${| ", "& }x\n"],
          ["case x in x) ", "\n;; esac\n"],
        ]) {
          const source = `${before}${timing}${after}`;
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "timing")
              .map(({ text }) => text),
            [timing],
            source,
          );
        }
      }
    });

    test("empty timing prefixes reject missing pipeline and list separators", () => {
      for (const timing of ["time", "time -p", "time --", "time -p --"]) {
        for (const [before, after, insert] of [
          ["", " && :\n", " :"],
          ["", " || :\n", " :"],
          ["", " | :\n", " :"],
          [": `", " && :`\n", " :"],
          ["(", ")\n", ";"],
          [": $(", ")\n", ";"],
          [": ${ ", " }x\n", ";"],
          [": ${| ", " }x\n", ";"],
          ["{ ", " }\n", ";"],
          ["if :; then ", " fi\n", ";"],
          ["while :; do ", " done\n", ";"],
          ["if ", " then :; fi\n", ";"],
          ["while ", " do :; done\n", ";"],
          ["case x in x) ", ";; esac\n", "\n"],
          ["case x in x) ", ";& esac\n", "\n"],
          ["case x in x) ", ";;& esac\n", "\n"],
        ]) {
          const source = `${before}${timing}${after}`;
          const invalid = parser.parse(source, { arguments: ["-c"] });
          assert.equal(invalid.status, 1, source + invalid.output);
          const repair = {
            byte: before.length + timing.length,
            deleteBytes: 0,
            insert,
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

    test("empty timing and negation preserve backquote end and repeated prefixes", () => {
      for (const { source, timing, negations } of [
        { source: ": `!`\n", timing: [], negations: 1 },
        { source: ": `time -p !`\n", timing: ["time -p"], negations: 1 },
        {
          source: "! time ! time -p --",
          timing: ["time", "time -p --"],
          negations: 2,
        },
        { source: "time >out && :\n", timing: ["time"], negations: 0 },
        { source: "time &>out\n", timing: ["time"], negations: 0 },
        { source: "time -- -p\n", timing: ["time --"], negations: 0 },
        { source: "time -p -p\n", timing: ["time -p"], negations: 0 },
        { source: "time -px\n", timing: ["time"], negations: 0 },
        { source: ": time && :\n", timing: [], negations: 0 },
        { source: "x=1 time && :\n", timing: [], negations: 0 },
      ]) {
        const nodes = parseNodes(parser, source);
        assert.deepEqual(
          nodes.filter(({ type }) => type === "timing").map(({ text }) => text),
          timing,
          source,
        );
        assert.equal(
          nodes.filter(({ type }) => type === "bang").length,
          negations,
          source,
        );
      }
    });

    test("timing prefixes allow adjacent redirections and subshells", () => {
      for (const timing of ["time", "time -p", "time --", "time -p --"]) {
        for (const command of ["<in", ">out", "&>out", "&>>out", "(:)"]) {
          const source = `${timing}${command}`;
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "timing")
              .map(({ text }) => text),
            [timing],
            source,
          );
          const remove = {
            byte: timing.length,
            deleteBytes: command.length,
            insert: "",
          };
          const empty = parser.parse(source, {
            arguments: ["-c"],
            edits: [remove],
          });
          assert.equal(empty.status, 0, empty.output);
          assert.equal(
            empty.tree,
            parser.parse(timing, { arguments: ["-c"] }).tree,
          );
          const restore = {
            byte: timing.length,
            deleteBytes: 0,
            insert: command,
          };
          assert.equal(
            parser.parse(source, {
              arguments: ["-c"],
              edits: [remove, restore],
            }).tree,
            parser.parse(source, { arguments: ["-c"] }).tree,
          );
        }
      }
    });

    test("adjacent negation parentheses form a subshell or conditional group", () => {
      const command = parseNodes(parser, "!(true)\n");
      const conditional = parseNodes(parser, "[[ !(a) ]]\n");
      assert.deepEqual(
        command
          .filter(({ type }) =>
            ["bang", "subshell", "extglob_pattern"].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["bang", "!"],
          ["subshell", "(true)"],
        ],
      );
      assert.deepEqual(
        conditional
          .filter(({ type }) =>
            [
              "conditional_negation",
              "conditional_group",
              "extglob_pattern",
            ].includes(type),
          )
          .map(({ type, text }) => [type, text]),
        [
          ["conditional_negation", "!(a)"],
          ["conditional_group", "(a)"],
        ],
      );
    });

    test("process substitution suffixes prevent timing option recognition", () => {
      for (const [before, word, timing] of [
        ["time ", "-p", "time"],
        ["time ", "--", "time"],
        ["time -p ", "--", "time -p"],
        ["time -- ", "-p", "time --"],
        ["time ", "-p\\\n", "time"],
        ["", "time", ""],
      ]) {
        for (const substitution of ["<(:)", ">(:)"]) {
          const source = `${before}${word}${substitution}\n`;
          const nodes = parseNodes(parser, source);
          assert.deepEqual(
            nodes
              .filter(({ type }) => type === "timing")
              .map(({ text }) => text),
            timing === "" ? [] : [timing],
            source,
          );
          assert.ok(
            nodes.some(
              ({ type, text }) =>
                type === "word" && text === word + substitution,
            ),
            source,
          );
          const separate = {
            byte: before.length + word.length,
            deleteBytes: 0,
            insert: " ",
          };
          const expected = parser.parse(applyEdit(source, separate), {
            arguments: ["-c"],
          });
          assert.equal(expected.status, 0, expected.output);
          assert.equal(
            parser.parse(source, {
              arguments: ["-c"],
              edits: [separate],
            }).tree,
            expected.tree,
          );
        }
      }
    });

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

test("extglob and brace alternatives keep unmatched brackets in the surrounding literal", () => {
  const parser = createParser(language);
  for (const [prefix, suffix, type] of [
    ["[[ x == @(", ") ]]\n", "extglob_alternative"],
    ["printf '%s\\n' {", ",c}\n", "brace_alternative"],
  ]) {
    for (const member of ["b", "😀"]) {
      const text = `a[${member}`;
      for (const close of ["", "]"]) {
        const source = prefix + text + close + suffix;
        const start = prefix.length;
        const end = text.length;
        for (const bufferSize of [2, source.indexOf(member, start) + 2, 1024]) {
          const root = parser.parse(source, null, { bufferSize }).rootNode;
          assert.equal(root.hasError, false, source);
          const [alternative] = root.descendantsOfType(type);
          assert.deepEqual(
            alternative.children.map((child) => [
              child.type,
              child.startIndex - start,
              child.endIndex - start,
              child.text,
            ]),
            close
              ? [
                  ["literal", 0, 1, "a"],
                  ["pattern_bracket_source", 1, end + 1, `[${member}]`],
                ]
              : [["literal", 0, end, text]],
            source,
          );
        }
      }
    }
  }
});

test("paired delimiters keep physical brackets separate across NUL and line continuations", () => {
  const parser = createParser(language);
  const root = parser.parse(
    "[\0[ x ]\\\n]\nfor (\\\n(;;)); do :; done\n",
  ).rootNode;
  assert.equal(root.hasError, false);
  for (const [type, expected] of Object.entries({
    conditional_open: [
      ["[", 0, 1],
      ["[", 2, 3],
    ],
    conditional_close: [
      ["]", 0, 1],
      ["line_continuation", 1, 2],
      ["]", 3, 4],
    ],
    arithmetic_for_open: [
      ["(", 0, 1],
      ["line_continuation", 1, 2],
      ["(", 3, 4],
    ],
  })) {
    const node = root.descendantsOfType(type)[0];
    assert.deepEqual(
      node.children.map((child) => [
        child.type,
        child.startIndex - node.startIndex,
        child.endIndex - node.startIndex,
      ]),
      expected,
      type,
    );
  }
});

test("a here-document between paired brackets leaves two direct fragment fields", () => {
  const parser = createParser(language);
  const root = parser.parse(': "$(cat <<E)"; [\\\nbody\nE\n[ x ]]\n').rootNode;
  assert.equal(root.hasError, false);
  const open = root.descendantsOfType("conditional_open")[0];
  assert.deepEqual(
    open.children.map((child, index) => [
      open.fieldNameForChild(index),
      child.type,
      child.text,
    ]),
    [
      ["fragment", "lexeme_fragment", "["],
      [undefined, "line_continuation", "\\"],
      [undefined, "here_document_sequence", "body\nE\n"],
      ["fragment", "lexeme_fragment", "["],
    ],
  );
  assert.equal(open.childForFieldName("fragment")?.startIndex, open.startIndex);
});

test("brace sequences separate signs from decimal digits only in numeric operands", () => {
  const parser = createParser(language);
  const root = parser.parse("echo {-01..+3..-2} {a..z..+2} {-1,+2}\n").rootNode;
  assert.equal(root.hasError, false);
  assert.deepEqual(
    root
      .descendantsOfType([
        "brace_endpoint",
        "brace_increment",
        "brace_alternative",
      ])
      .map((n) =>
        n.children.length ? n.children.map((child) => child.text) : [n.text],
      ),
    [
      ["-", "01"],
      ["+", "3"],
      ["-", "2"],
      ["a"],
      ["z"],
      ["+", "2"],
      ["-1"],
      ["+2"],
    ],
  );
});

test("collating names stay whole between expansions while bracket members remain separate", () => {
  const parser = createParser(language);
  const root = parser.parse(
    `case x in [ch][[.ch.]][[=ch=]][[.ab\${x}cd.]]) :;; esac\n`,
  ).rootNode;
  assert.equal(root.hasError, false);
  assert.deepEqual(
    root
      .descendantsOfType([
        "pattern_bracket_character_source",
        "pattern_collating_symbol_character_source",
        "pattern_equivalence_class_character_source",
      ])
      .map((node) => node.text),
    ["c", "h", "ch", "ch", "ab", "cd"],
  );
});
