import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import bash from "@konomanoasa/tree-sitter-bash";
import { grammars } from "../scripts/tree-sitter.js";
import {
  applyEdit,
  assertEditRoundTrip,
  createCliParser,
  createParser,
} from "./support/parser.js";
import { editingWorkloads, workloads } from "./support/workloads.js";

for (const { context, source, commandRange } of [
  {
    context: "after a here-document",
    source: "cat <<E\nx\nE\n(( 1 ))\\\n \n",
    commandRange: [12, 19],
  },
  {
    context: "inside a command substitution",
    source: "echo $(\n(( 1 ))\\\n \n)\n",
    commandRange: [8, 15],
  },
]) {
  test(`resuming ${context} preserves the last command's range and trailing continuation`, () => {
    const parser = createParser(bash);
    const fresh = parser.parse(source);
    assert.equal(
      parser.parse(source, null, { progressCallback: () => true }),
      null,
    );
    const resumed = parser.parse(source);
    for (const { rootNode } of [fresh, resumed]) {
      assert.equal(rootNode.hasError, false);
      const command = rootNode.descendantsOfType("complete_command").at(-1);
      assert.ok(command);
      assert.deepEqual([command.startIndex, command.endIndex], commandRange);
    }
    assert.equal(resumed.rootNode.toString(), fresh.rootNode.toString());
  });
}

const pendingDocument = '"$(cat <<E)" \\\nb\nE\n ';
const repeated = (count, element) =>
  Array.from({ length: count }, (_, index) => element(index));

function childFields(node) {
  const counts = new Map();
  for (let index = 0; index < node.childCount; index += 1) {
    const field = node.fieldNameForChild(index);
    const type = node.child(index)?.type;
    const key = field ? `${field}: ${type}` : `${type}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
}

for (const { context, type, source, fields } of [
  {
    context: "a pipeline with a newline after each `|`",
    type: "pipe_sequence",
    source: repeated(25, (index) => `c${index}`).join(" |\n"),
    fields: { "command: command": 25, "operator: |": 24, linebreak: 24 },
  },
  {
    context: "an AND-OR list with a blank line after each `||`",
    type: "and_or",
    source: repeated(13, (index) => `c${index}`).join(" ||\n\n"),
    fields: { "pipeline: pipeline": 13, "operator: or_if": 12, linebreak: 12 },
  },
  {
    context: "a list with a pending here-document before each `;`",
    type: "list",
    source: repeated(13, (index) => `c${index} ${pendingDocument}`).join("; "),
    fields: {
      "and_or: and_or": 13,
      "separator: separator_op": 12,
      line_continuation: 12,
      here_document_sequence: 12,
    },
  },
  {
    context: "a brace group with a pending here-document before each `;`",
    type: "term",
    source: `{ ${repeated(13, (index) => `c${index} ${pendingDocument}`).join("; ")}; }`,
    fields: {
      "and_or: and_or": 13,
      "separator: separator": 13,
      line_continuation: 13,
      here_document_sequence: 13,
    },
  },
  {
    context: "a `for` word list with a pending here-document before each word",
    type: "word_list",
    source: `for i in w${repeated(8, (index) => ` ${pendingDocument}w${index}`).join("")}; do :; done`,
    fields: {
      "word: word": 17,
      line_continuation: 8,
      here_document_sequence: 8,
    },
  },
  {
    context: "a `case` pattern list",
    type: "pattern_list",
    source: `case x in ${repeated(23, (index) => `p${index}`).join("|")}) : ;; esac`,
    fields: { "alternative: word": 23, "|": 22 },
  },
  {
    context: "arguments with a pending here-document before each argument",
    type: "simple_command",
    source: `cmd${repeated(8, (index) => ` ${pendingDocument}a${index}`).join("")}`,
    fields: {
      "name: word": 1,
      "argument: word": 16,
      line_continuation: 8,
      here_document_sequence: 8,
    },
  },
  {
    context:
      "a command's assignments with a pending here-document before each assignment",
    type: "simple_command",
    source: `u=1${repeated(14, (index) => ` v${index}=${pendingDocument}w${index}=1`).join("")} cmd`,
    fields: {
      "assignment: assignment_word": 29,
      "name: word": 1,
      line_continuation: 14,
      here_document_sequence: 14,
    },
  },
  {
    context:
      "assignments without a command with a pending here-document before each assignment",
    type: "simple_command",
    source: `u=1${repeated(8, (index) => ` v${index}=${pendingDocument}w${index}=1`).join("")}`,
    fields: {
      "assignment: assignment_word": 17,
      line_continuation: 8,
      here_document_sequence: 8,
    },
  },
  {
    context:
      "a compound command's redirections with a pending here-document before each redirection",
    type: "redirect_list",
    source: `{ c; }${repeated(11, (index) => ` >${pendingDocument}>f${index}`).join("")}`,
    fields: {
      "redirect: io_redirect": 22,
      line_continuation: 11,
      here_document_sequence: 11,
    },
  },
  {
    context: "an array assignment with one element per line",
    type: "array_assignment",
    source: `a=(\n${repeated(17, (index) => `[${index}]=e${index}`).join("\n")}\n)`,
    fields: {
      "(": 1,
      "element: array_element_assignment": 17,
      linebreak: 18,
      ")": 1,
    },
  },
  {
    context: "a brace expansion",
    type: "brace_expansion",
    source: `echo {${repeated(13, (index) => `b${index}`).join(",")}}`,
    fields: {
      "opening: {": 1,
      "alternative: brace_alternative": 13,
      ",": 12,
      "closing: }": 1,
    },
  },
  {
    context: "an extglob pattern",
    type: "extglob_pattern",
    source: `[[ x == @(${repeated(40, (index) => `p${index}`).join("|")}) ]]`,
    fields: {
      "operator: extglob_operator": 1,
      "opening: (": 1,
      "alternative: extglob_alternative": 40,
      "|": 39,
      "closing: )": 1,
    },
  },
]) {
  test(`resuming ${context} keeps each field on its element at every cancellation point`, () => {
    const original = `# first\n${source}\n`;
    const edited = `#x${original.slice(1)}`;
    const parser = createParser(bash);
    const listFields = (tree) =>
      childFields(tree.rootNode.descendantsOfType(type)[0]);
    let callbacks = 0;
    const fresh = parser.parse(original, null, {
      progressCallback: () => {
        callbacks += 1;
        return false;
      },
    });
    assert.equal(fresh.rootNode.hasError, false);
    assert.deepEqual(listFields(fresh), fields);
    assert.ok(callbacks > 0);
    for (let first = 1; first <= callbacks; first += 1) {
      for (const everyLater of [false, true]) {
        let calls = 0;
        let cancelled = first;
        const options = {
          progressCallback: () => {
            calls += 1;
            return calls === cancelled;
          },
        };
        let resumed = parser.parse(original, null, options);
        while (resumed === null) {
          cancelled = everyLater ? calls + 1 : 0;
          resumed = parser.parse(original, null, options);
        }
        const point = `cancelled at callback ${first}${everyLater ? " and every later one" : ""}`;
        assert.deepEqual(listFields(resumed), fields, point);
        resumed.edit({
          startIndex: 1,
          oldEndIndex: 1,
          newEndIndex: 2,
          startPosition: { row: 0, column: 1 },
          oldEndPosition: { row: 0, column: 1 },
          newEndPosition: { row: 0, column: 2 },
        });
        assert.deepEqual(
          listFields(parser.parse(edited, resumed)),
          fields,
          `${point}, then edited before the list`,
        );
      }
    }
  });
}

test("resuming at every cancellation point reads the command after a here-document redirect and a blank", () => {
  const source = `if $( a ) $$$  \${x[1]} <<-'E' | cat\n\tx $(\n\tE\nthen # c\n\${#x} <<E; a\n$x \`echo \\\`a\\\`\`\nE\nfi\n`;
  const parser = createParser(bash);
  let callbacks = 0;
  const fresh = parser.parse(source, null, {
    progressCallback: () => {
      callbacks += 1;
      return false;
    },
  });
  assert.equal(fresh.rootNode.hasError, false);
  const names = (tree) =>
    tree.rootNode
      .descendantsOfType("simple_command")
      .map((command) => command.childForFieldName("name")?.text);
  assert.deepEqual(names(fresh), [
    "$( a )",
    "a",
    "cat",
    `\${#x}`,
    "a",
    "echo",
    "a",
  ]);
  assert.ok(callbacks > 1);
  for (let first = 1; first <= callbacks; first += 1) {
    for (const everyLater of [false, true]) {
      let calls = 0;
      let cancelled = first;
      const options = {
        progressCallback: () => {
          calls += 1;
          return calls === cancelled;
        },
      };
      let resumed = parser.parse(source, null, options);
      while (resumed === null) {
        cancelled = everyLater ? calls + 1 : 0;
        resumed = parser.parse(source, null, options);
      }
      assert.equal(
        resumed.rootNode.toString(),
        fresh.rootNode.toString(),
        `cancelled at callback ${first}${everyLater ? " and every later one" : ""}`,
      );
    }
  }
});

for (const grammar of grammars) {
  describe(grammar.name, () => {
    let parser;
    before(() => {
      parser = createCliParser(grammar);
    });
    after(() => {
      parser?.close();
    });
    function checkWorkload(name, source, edit, status = 0, reuse = false) {
      const edits = Array.isArray(edit) ? edit : [edit];
      const edited = edits.reduce(applyEdit, source);
      const fresh = parser.parse(edited, {});
      const incremental = parser.parse(source, {
        edits,
        arguments: reuse ? ["--debug"] : [],
      });
      assert.equal(fresh.status, status, fresh.output);
      assert.equal(incremental.status, status, incremental.output);
      if (status === 0) {
        assert.equal(incremental.tree, fresh.tree, name);
      } else {
        const end = ` - [${edited.split("\n").length - 1}, 0]`;
        for (const result of [fresh, incremental]) {
          assert.ok(result.tree.split("\n")[0].includes(end), result.tree);
        }
      }
      if (reuse)
        assert.match(incremental.debugOutput, /reuse_node symbol:/, name);
    }
    test("deleting and restoring hexadecimal digits changes the escape boundary", () => {
      checkWorkload("remove digits", ": $'\\x41\\n'\n", {
        byte: 6,
        deleteBytes: 2,
        insert: "",
      });
      checkWorkload("restore digits", ": $'\\x\\n'\n", {
        byte: 6,
        deleteBytes: 0,
        insert: "41",
      });
    });
    for (const {
      name,
      sizes,
      source: createSource,
      editTarget = "x",
    } of workloads) {
      for (const size of sizes) {
        test(`${name}/${size}: edits preserve fresh trees`, () => {
          const source = createSource(size);
          const index = source.indexOf(editTarget);
          assert.ok(index >= 0);
          checkWorkload(`${name}/${size}`, source, {
            byte: Buffer.byteLength(source.slice(0, index)),
            deleteBytes: 1,
            insert: "y",
          });
        });
      }
    }
    for (const { name, run } of editingWorkloads()) {
      test(name, () => run(checkWorkload));
    }
    test("declaration value edits reuse later commands and quoted expansions", () => {
      const partCount = 64;
      for (const { source, reuse } of [
        {
          source: "declare x=value\n".repeat(partCount),
          reuse: /^reuse_node symbol:complete_command$/m,
        },
        {
          source: `declare x="value${"$y-x".repeat(partCount)}"\n`,
          reuse: /^reuse_node symbol:parameter_expansion$/m,
        },
      ]) {
        const edit = {
          byte: source.indexOf("value"),
          deleteBytes: 1,
          insert: "b",
        };
        const fresh = parser.parse(applyEdit(source, edit), {});
        const incremental = parser.parse(source, {
          arguments: ["--debug"],
          edits: [edit],
        });
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(incremental.status, 0, incremental.output);
        assert.equal(incremental.tree, fresh.tree);
        const trace = incremental.debugOutput.split("parse_after_edit").at(-1);
        assert.notEqual(trace, undefined);
        assert.match(trace, reuse);
      }
    });

    test("editing one side of a paired delimiter reproduces the fresh tree on repair", () => {
      for (const [seed, remove, insert, valid] of [
        ["[[ x ]]\n", "[[", "[\\\n[", true],
        ["[[ x ]]\n", "]]", "]\\\n]", true],
        ["[[ x ]]\n", "]]", "]", false],
        ["for ((;;)); do :; done\n", "((", "(\\\n(", true],
        ["for ((;;)); do :; done\n", "((", "(", false],
      ]) {
        assertEditRoundTrip(parser, { seed, remove, insert, valid });
      }
    });

    test("repairing a nested command substitution restores the entire conditional pattern", () => {
      for (const operator of ["==", "=~"]) {
        assertEditRoundTrip(parser, {
          seed: `[[ x ${operator} $(a=([{a,b c}]) ) ]]`,
          remove: "]) ) ]]",
          insert: "",
          valid: false,
        });
      }
    });

    test("removing and restoring a bracket changes the literal boundary in alternatives", () => {
      for (const seed of ["[[ x == @(a[b]|c) ]]\n", "echo {a[b],c}\n"]) {
        assertEditRoundTrip(parser, {
          seed,
          remove: "b]",
          insert: "b",
          valid: true,
        });
      }
    });

    test("Unicode edits use byte offsets", () => {
      assertEditRoundTrip(parser, {
        seed: "echo 日本語\n",
        remove: "本",
        insert: "本é",
        valid: true,
      });
    });
    test("removing the last comment character preserves its marker", () => {
      assertEditRoundTrip(parser, {
        seed: "#x\n",
        remove: "x",
        insert: "",
        valid: true,
      });
    });

    test("comment becomes a command", () => {
      assertEditRoundTrip(parser, {
        seed: "# echo yes\n",
        remove: "# ",
        insert: "",
        valid: true,
      });
    });

    test("closing blanks retain list ownership when nearby commands are edited", () => {
      for (const entry of [
        { seed: "echo a ", remove: "a ", insert: "a b " },
        { seed: "echo a\n ", remove: "\n ", insert: " b\n " },
        { seed: "{ a; }\n", remove: "a; ", insert: "a b; " },
        { seed: "{ a;\n }\n", remove: "a;\n ", insert: "a b;\n " },
        { seed: "( a )\n", remove: "a ", insert: "a b " },
        { seed: "echo $( a )\n", remove: "a ", insert: "a b " },
        { seed: "echo ` a `\n", remove: "a ", insert: "a b " },
        { seed: "if a; then b; fi\n", remove: "b; ", insert: "b c; " },
        { seed: "echo $(a \\\n)\n", remove: "a ", insert: "a b " },
        { seed: "{ a; \0}\n", remove: "a; ", insert: "a b; " },
      ]) {
        assertEditRoundTrip(parser, { ...entry, valid: true });
      }
    });
    test("NUL edits and restoration preserve fresh parsing after token boundaries change", () => {
      for (const source of [
        "i\0f :; then :; fi\n",
        "[\0[ x ]]\n",
        "[[ x ]\0]\n",
        "for (\0(;;)); do :; done\n",
        ": \\\0x\n",
        ": a\\\0\nb\n",
        "cat <<END\nE\0ND\n",
        ": $\0{v}\n",
      ]) {
        const byte = Buffer.byteLength(source.slice(0, source.indexOf("\0")));
        const options = { arguments: ["-c"] };
        const remove = { byte, deleteBytes: 1, insert: "" };
        const fresh = parser.parse(applyEdit(source, remove), options);
        const incremental = parser.parse(source, {
          ...options,
          edits: [remove],
        });
        assert.equal(fresh.status, 0, fresh.output);
        assert.equal(incremental.status, 0, incremental.output);
        assert.equal(incremental.tree, fresh.tree);
        const replace = { byte, deleteBytes: 1, insert: "z" };
        const repaired = parser.parse(source, {
          ...options,
          edits: [replace, remove],
        });
        assert.equal(repaired.status, 0, repaired.output);
        assert.equal(repaired.tree, fresh.tree);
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

    test("balancing a nested parameter changes a subshell substitution to arithmetic and back", () => {
      assertEditRoundTrip(parser, {
        seed: `: "$((probe$(: \${x:-)})))"\necho after\n`,
        remove: `\${x:-)}`,
        insert: `\${x:-()}`,
        valid: true,
      });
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

    test("a line continuation at the end of input becomes a trailing backslash", () => {
      assertEditRoundTrip(parser, {
        seed: "echo a\\\nb\n",
        remove: "\nb\n",
        insert: "",
        valid: true,
      });
    });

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
  });
}
