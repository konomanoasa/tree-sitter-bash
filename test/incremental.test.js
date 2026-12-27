import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import bash from "@konomanoasa/tree-sitter-bash";
import Parser from "tree-sitter";
import { grammars } from "../scripts/tree-sitter.js";
import {
  applyEdit,
  assertEditRoundTrip,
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
    const parser = new Parser();
    parser.setLanguage(bash);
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
    const parser = new Parser();
    parser.setLanguage(bash);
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
  const parser = new Parser();
  parser.setLanguage(bash);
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
      parser = createParser(grammar);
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
  });
}
