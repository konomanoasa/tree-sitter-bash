import assert from "node:assert/strict";

function lineOffsets(bytes) {
  const offsets = [0];
  const newlineByte = 0x0a;
  for (const [index, byte] of bytes.entries()) {
    if (byte === newlineByte) offsets.push(index + 1);
  }
  return offsets;
}

function* cstRows(output) {
  for (const line of output.split("\n")) {
    const match = /^([0-9]+:[0-9]+) +- +([0-9]+:[0-9]+)( +)([^\n]*)$/.exec(
      line,
    );
    if (!match) continue;
    const [, start, end, padding, label] = match;
    const recovery = label.startsWith("•");
    const content = recovery ? label.slice(1) : label;
    if (content.startsWith("`")) continue;
    const width = line.indexOf("-") - 1;
    const depth =
      padding.length - Math.max(0, width - end.length) + Number(recovery);
    yield { start, end, depth, content, line, recovery };
  }
}

export function parseCst(output) {
  const entries = [];
  for (const { content, depth, line, start, end, recovery } of cstRows(
    output,
  )) {
    entries.push({ content, depth, line, range: `${start}-${end}`, recovery });
  }
  return entries;
}

export function nodeIdentity(entry) {
  const field = entry.content.match(/^([a-z_]+): /)?.[1];
  let type =
    field === undefined ? entry.content : entry.content.slice(field.length + 2);
  if (!type.startsWith('"')) type = type.replace(/[ ]+`[^\n]*$/, "");
  if (type.startsWith("•"))
    return { field, type: type.slice(1), recovery: true };
  return { field, type, recovery: entry.recovery };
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

export function sourceNodes(output, source) {
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source);
  const offsets = lineOffsets(bytes);
  const entries = parseCst(output);
  return entries.map((entry) => {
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

export function assertOutsideErrors(nodes, type, texts, output) {
  const errors = nodes.filter((node) => node.type === "ERROR");
  for (const text of texts) {
    const match = nodes.find(
      (node) => node.type === type && node.text === text,
    );
    assert.ok(match, output);
    assert.ok(
      errors.every(
        (error) => error.end <= match.start || error.start >= match.end,
      ),
      output,
    );
  }
}

const continuationType = "line_continuation";

function projectedCst(output) {
  const structure = [];
  const continuations = [];
  const entries = parseCst(output);
  const rootDepth = entries[0]?.depth;
  for (const entry of entries) {
    const { field, type, recovery } = nodeIdentity(entry);
    if (type === continuationType) continuations.push(entry.range);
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
  return { structure, continuations };
}

export function cstFingerprint(output) {
  return JSON.stringify(projectedCst(output));
}

export function namedStructure(output, includeFields) {
  const depths = [];
  let result = "";
  for (const entry of parseCst(output)) {
    const { field, type } = nodeIdentity(entry);
    if (type.startsWith('"') || type === continuationType) continue;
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
