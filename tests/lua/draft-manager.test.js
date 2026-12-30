'use strict';
// Task 5 Step 1: failing test for draft-manager.lua bugs under fengari.
// Covers: module load, generateUUID (no bit library), JSON string escaping
// round-trip, skipWhitespace anchor bug, lowercase resourceName preservation.
const test = require('node:test');
const assert = require('node:assert');
const { newState, loadLuaFile, evalLua, getGlobal } = require('./lua-harness.js');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Read draft-manager.lua source (BOM-stripped) for capture-wrapping: the
// module is a chunk returning its export table, and luaL_dostring discards
// nothing but we capture via an IIFE wrapper to reach the table in Lua.
const SRC = (() => {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'draft-manager.lua'),
    'utf8',
  ).replace(/^\uFEFF/, '');
})();

test('draft-manager.lua loads under fengari and DraftManager exists', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'draft-manager.lua');
  assert.ok(r.ok, `draft-manager.lua failed to load: ${r.error}`);
  // Load again via a capture wrapper and inspect the returned module table.
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    return type(mod), type(mod.DraftManager), type(mod.DraftManager.newDraft)
  `);
  assert.ok(run.ok, `module capture failed: ${run.error}`);
  assert.deepStrictEqual(run.values, ['table', 'table', 'function'],
    'module must export DraftManager with newDraft');
});

test('generateUUID returns valid UUID v4 strings, twice, different', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'draft-manager.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  // Execute the module source inside a capture wrapper: the chunk returns
  // the module table, which we store in a global for repeated calls.
  const wcode = `local mod = (function()\n${SRC}\nend)()\nDM_MODULE = mod\nreturn type(mod)`;
  const run = evalLua(L, wcode);
  assert.ok(run.ok, `module exec failed: ${run.error}`);
  assert.strictEqual(run.values[0], 'table', 'module should be a table');
  const u1 = evalLua(L, 'return DM_MODULE.generateUUID()');
  const u2 = evalLua(L, 'return DM_MODULE.generateUUID()');
  assert.ok(u1.ok, `generateUUID #1 errored: ${u1.error}`);
  assert.ok(u2.ok, `generateUUID #2 errored: ${u2.error}`);
  assert.match(u1.values[0], UUID_RE, `first UUID not v4-shaped: ${u1.values[0]}`);
  assert.match(u2.values[0], UUID_RE, `second UUID not v4-shaped: ${u2.values[0]}`);
  assert.notStrictEqual(u1.values[0], u2.values[0], 'two UUIDs must differ');
});

test('JSON round-trip preserves strings with quotes and backslashes', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'draft-manager.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local dm = mod.DraftManager
    local tricky = 'He said "hi" \\\\ path\\\\to\\\\file \ttab'
    local serialized = dm._serializeJSON(tricky)
    local parsed = dm._deserializeJSON(serialized)
    return serialized, parsed
  `);
  assert.ok(run.ok, `round-trip errored: ${run.error}`);
  const [serialized, parsed] = run.values;
  assert.strictEqual(parsed, 'He said "hi" \\ path\\to\\file \ttab',
    `round-trip mismatch — serialized as ${serialized}`);
});

test('parser handles leading whitespace before JSON value', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'draft-manager.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local dm = mod.DraftManager
    local parsed = dm._deserializeJSON("\\n  {\\"x\\":1}")
    return parsed ~= nil and parsed.x or "PARSE_FAILED"
  `);
  assert.ok(run.ok, `parse errored: ${run.error}`);
  assert.strictEqual(run.values[0], 1,
    'parsing "\\n  {\\"x\\":1}" should yield {x:1}, got ' + JSON.stringify(run.values));
});

test('newDraft preserves lowercase resourceName from loadFromFile-style JSON', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'draft-manager.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local dm = mod.DraftManager
    local data = dm._deserializeJSON('{"resourceName": "Cheat Engine", "resourceAddress": "0x00401000"}')
    local draft = dm.newDraft(data)
    return draft.resourceName, draft.resourceAddress
  `);
  assert.ok(run.ok, `newDraft errored: ${run.error}`);
  assert.strictEqual(run.values[0], 'Cheat Engine',
    'lowercase resourceName must survive newDraft, got ' + JSON.stringify(run.values));
  assert.strictEqual(run.values[1], '0x00401000');
});
