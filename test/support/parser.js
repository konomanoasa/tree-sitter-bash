import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import Parser from "tree-sitter";
import {
  buildParser,
  createTreeSitter,
  grammars,
} from "../../scripts/tree-sitter.js";
import { cstFingerprint, sourceNodes } from "./cst.js";

export function createParser(language) {
  const parser = new Parser();
  parser.setLanguage(language);
  return parser;
}

function applyEdits(source, edits) {
  let bytes = Buffer.from(source);
  for (const edit of edits) {
    const { byte, deleteBytes, insert } = edit;
    const description = JSON.stringify(edit);
    assert.ok(
      Number.isSafeInteger(byte) && byte >= 0,
      `invalid byte offset: ${description}`,
    );
    assert.ok(
      Number.isSafeInteger(deleteBytes) && deleteBytes >= 0,
      `invalid deletion length: ${description}`,
    );
    assert.equal(typeof insert, "string", `invalid insertion: ${description}`);
    assert.ok(
      byte <= bytes.length && deleteBytes <= bytes.length - byte,
      `edit exceeds ${bytes.length} source bytes: ${description}`,
    );
    bytes = Buffer.concat([
      bytes.subarray(0, byte),
      Buffer.from(insert),
      bytes.subarray(byte + deleteBytes),
    ]);
  }
  return bytes;
}

function formatEdit({ byte, deleteBytes, insert }) {
  return `${byte} ${deleteBytes} ${insert}`;
}

const parseTimeoutMs = 30_000;

export function createCliParser(grammar = grammars[0]) {
  const runner = createTreeSitter();
  let library;
  try {
    library = buildParser(runner);
  } catch (error) {
    runner.close();
    throw error;
  }
  let sequence = 0;

  function runParse(source, flags, edits = []) {
    const file = join(runner.directory, `${sequence++}.${grammar.name}`);
    writeFileSync(file, source);
    const result = runner.run(
      [
        "parse",
        "--lib-path",
        library,
        "--lang-name",
        grammar.name,
        ...flags,
        ...edits.flatMap((edit) => ["--edits", formatEdit(edit)]),
        "--",
        file,
      ],
      { timeout: parseTimeoutMs },
    );
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return { file, result };
  }

  return {
    close: runner.close,
    query(source, query) {
      const file = join(runner.directory, `${sequence++}.${grammar.name}`);
      const queryFile = join(runner.directory, "query.scm");
      writeFileSync(file, source);
      writeFileSync(queryFile, query);
      const result = runner.run(
        [
          "query",
          "--lib-path",
          library,
          "--lang-name",
          grammar.name,
          queryFile,
          file,
        ],
        { timeout: parseTimeoutMs },
      );
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      return result.stdout;
    },
    parse(source, options) {
      const { edits = [], arguments: extra = [] } = options;
      const { file, result } = runParse(source, extra, edits);
      assert.ok(result.status === 0 || result.status === 1, result.stderr);
      return {
        status: result.status,
        debugOutput: result.stderr,
        output: result.stdout,
        tree: result.stdout.split(`${file}\t`)[0].trimEnd(),
      };
    },
  };
}

export function applyEdit(source, edit) {
  return applyEdits(source, [edit]).toString();
}

export function parseNodes(parser, source) {
  const result = parser.parse(source, { arguments: ["-c"] });
  assert.equal(result.status, 0, result.output);
  return sourceNodes(result.tree, source).map(
    ({ type, field, start, end, text }) => ({ type, field, start, end, text }),
  );
}

export function assertEditRoundTrip(parser, { seed, remove, insert, valid }) {
  const index = seed.indexOf(remove);
  assert.ok(index >= 0);
  const edit = {
    byte: Buffer.byteLength(seed.slice(0, index)),
    deleteBytes: Buffer.byteLength(remove),
    insert,
  };
  const undo = {
    byte: edit.byte,
    deleteBytes: Buffer.byteLength(insert),
    insert: remove,
  };
  const changed = applyEdit(seed, edit);
  assert.equal(applyEdit(changed, undo), seed);
  const options = { arguments: ["-c"] };
  const original = parser.parse(seed, options);
  assert.equal(original.status, 0, original.output);
  const fresh = parser.parse(changed, options);
  assert.equal(fresh.status, valid ? 0 : 1, fresh.output);
  assert.equal(parser.parse(changed, options).tree, fresh.tree);
  const incremental = parser.parse(seed, { ...options, edits: [edit] });
  if (valid) {
    assert.equal(incremental.status, 0, incremental.output);
    assert.equal(cstFingerprint(incremental.tree), cstFingerprint(fresh.tree));
  }
  const repaired = parser.parse(seed, { ...options, edits: [edit, undo] });
  assert.equal(repaired.status, 0, repaired.output);
  assert.equal(cstFingerprint(repaired.tree), cstFingerprint(original.tree));
}
