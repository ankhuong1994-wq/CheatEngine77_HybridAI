'use strict';
// Task 5 Step 5: failing test for ai-orchestrator.lua bugs under fengari.
// Covers: orchestrateAI must not die with "attempt to call a nil value
// (global 'executeTool')" — executeTool must be defined and exported, and
// must return a DENIED ToolRes when the tool is not approved.
const test = require('node:test');
const assert = require('node:assert');
const { newState, loadLuaFile, evalLua } = require('./lua-harness.js');

const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'ai-orchestrator.lua'),
  'utf8',
).replace(/^\uFEFF/, '');

test('ai-orchestrator.lua loads under fengari and exports orchestrateAI', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'ai-orchestrator.lua');
  assert.ok(r.ok, `ai-orchestrator.lua failed to load: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    return type(mod.orchestrateAI), type(mod.executeTool)
  `);
  assert.ok(run.ok, `module capture failed: ${run.error}`);
  assert.deepStrictEqual(run.values, ['function', 'function'],
    'module must export orchestrateAI and executeTool as functions');
});

test('executeTool returns a DENIED ToolRes for an unapproved tool', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'ai-orchestrator.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local res = mod.executeTool('generate_arbitrary_lua_code', { code = 'return 1' })
    return res.success, res.status, res.tool, res.error or ''
  `);
  assert.ok(run.ok, `executeTool errored: ${run.error}`);
  const [success, status, tool, err] = run.values;
  assert.strictEqual(success, false, 'unapproved tool call must not succeed');
  assert.strictEqual(status, 'DENIED', 'status must be DENIED, got ' + JSON.stringify(status));
  assert.strictEqual(tool, 'generate_arbitrary_lua_code');
  assert.ok(err && err.length > 0, 'DENIED ToolRes should carry an error message');
});

test('orchestrateAI completes without calling a nil global executeTool', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  const r = loadLuaFile(L, 'ai-orchestrator.lua');
  assert.ok(r.ok, `load failed: ${r.error}`);
  const run = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local res = mod.orchestrateAI({
      ResourceName = 'Health',
      DataType = 'Integer',
      CurrentValue = 100,
    })
    return type(res), res.status or '', res.tool or ''
  `);
  assert.ok(run.ok, `orchestrateAI errored (nil-call on executeTool?): ${run.error}`);
  assert.strictEqual(run.values[0], 'table',
    'orchestrateAI must return a ToolRes table');
});
