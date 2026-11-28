import assert from "node:assert/strict";

function parseCst(output) {
  const entries = [];
  for (const line of output.split("\n")) {
    const match = line.match(
      /^([0-9]+:[0-9]+)[ ]+-[ ]+([0-9]+:[0-9]+)([ ]+)([^\n]*)$/,
    );
    if (match === null) continue;
    let content = match[4];
    const rangeWidth = line.indexOf("-") - 1;
    let depth = match[3].length - Math.max(0, rangeWidth - match[2].length);
    const recovery = content.startsWith("•");
    if (recovery) {
      content = content.slice(1);
      depth += 1;
    }
    if (content.startsWith("`")) continue;
    entries.push({
      content,
      depth,
      line,
      range: `${match[1]}-${match[2]}`,
      recovery,
    });
  }
  return entries;
}

function nodeIdentity(entry) {
  const field = entry.content.match(/^([a-z_]+): /)?.[1];
  let type =
    field === undefined ? entry.content : entry.content.slice(field.length + 2);
  if (!type.startsWith('"')) type = type.replace(/[ ]+`[^\n]*$/, "");
  return { field, type, recovery: entry.recovery };
}

function lineOffsets(bytes) {
  const offsets = [0];
  for (const [index, byte] of bytes.entries()) {
    if (byte === 10) offsets.push(index + 1);
  }
  return offsets;
}

function pointOffset(bytes, offsets, point) {
  const [row, column] = point.split(":").map(Number);
  const offset = offsets[row];
  assert.notEqual(offset, undefined, `point exceeds source: ${point}`);
  const lineEnd =
    row + 1 < offsets.length ? offsets[row + 1] - 1 : bytes.length;
  assert.ok(column <= lineEnd - offset, `column exceeds source: ${point}`);
  return offset + column;
}

function sourceNodes(output, source) {
  const bytes = Buffer.from(source);
  const offsets = lineOffsets(bytes);
  return parseCst(output).map((entry) => {
    const [start, end] = entry.range
      .split("-")
      .map((point) => pointOffset(bytes, offsets, point));
    assert.ok(end >= start, `reversed source range: ${entry.range}`);
    return {
      ...entry,
      ...nodeIdentity(entry),
      start,
      end,
      text: bytes.subarray(start, end).toString(),
    };
  });
}

function namedStructure(output, includeFields) {
  const depths = [];
  let result = "";
  for (const entry of parseCst(output)) {
    const { field, type } = nodeIdentity(entry);
    if (type.startsWith('"') || type === "line_continuation") continue;
    while (depths.at(-1) >= entry.depth) {
      result += ")";
      depths.pop();
    }
    if (result) result += " ";
    if (includeFields && field !== undefined) result += `${field}: `;
    result += `(${type}`;
    depths.push(entry.depth);
  }
  return result + ")".repeat(depths.length);
}

function cstFingerprint(output) {
  const structure = [];
  const continuations = [];
  const entries = parseCst(output);
  const rootDepth = entries[0]?.depth;
  for (const entry of entries) {
    const { field, type, recovery } = nodeIdentity(entry);
    if (type === "line_continuation") continuations.push(entry.range);
    else
      structure.push([
        entry.depth - rootDepth,
        field ?? null,
        type,
        recovery,
        entry.range,
      ]);
  }
  assert.notEqual(structure.length, 0, "CST projection is empty");
  return JSON.stringify({ structure, continuations });
}

function assertCommandsOutsideErrors(nodes, labels, output) {
  const errors = nodes.filter((node) => node.type === "ERROR");
  for (const label of labels) {
    const command = nodes.find(
      (node) => node.type === "simple_command" && node.text === `echo ${label}`,
    );
    assert.ok(command, output);
    assert.ok(
      errors.every(
        (error) => error.end <= command.start || error.start >= command.end,
      ),
      output,
    );
  }
}

export {
  assertCommandsOutsideErrors,
  cstFingerprint,
  namedStructure,
  nodeIdentity,
  parseCst,
  sourceNodes,
};
