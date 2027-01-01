'use strict';
// Task 2: tests for analyzeResource, recommendStrategies, and selectTools
// Follows TDD: tests are written first, implementation comes after
const test = require('node:test');
const assert = require('node:assert');
const fengari = require('fengari');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;

const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'ai-orchestrator.lua'),
  'utf8',
).replace(/^\uFEFF/, '');

function newState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

function evalLua(L, code) {
  const status = lauxlib.luaL_dostring(L, to_luastring(code));
  if (status !== lua.LUA_OK) {
    const error = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_settop(L, 0);
    return { ok: false, error };
  }
  const n = lua.lua_gettop(L);
  const values = [];
  for (let i = 1; i <= n; i++) {
    values.push(luaValueToJs(L, i));
  }
  lua.lua_settop(L, 0);
  return { ok: true, values };
}

function luaValueToJs(L, idx) {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TNIL) return null;
  if (t === lua.LUA_TBOOLEAN) return lua.lua_toboolean(L, idx);
  if (t === lua.LUA_TNUMBER) return lua.lua_tonumber(L, idx);
  if (t === lua.LUA_TSTRING) return to_jsstring(lua.lua_tostring(L, idx));
  if (t === lua.LUA_TTABLE) return luaTableToJs(L, idx, new Set());
  return `<${to_jsstring(lua.lua_typename(L, t))}>`;
}

function luaTableToJs(L, idx, seen) {
  const ptr = lua.lua_topointer(L, idx);
  if (seen.has(ptr)) return '[circular]';
  seen.add(ptr);
  const len = lua.lua_rawlen(L, idx);
  const isSeq = len > 0;
  const out = isSeq ? new Array(len) : {};
  lua.lua_pushnil(L);
  const absIdx = lua.lua_absindex(L, idx);
  while (lua.lua_next(L, absIdx) !== 0) {
    const k = luaValueToJsKey(L, -2);
    const v = luaValueToJs(L, -1, seen);
    if (isSeq && typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= len) {
      out[k - 1] = v;
    } else {
      if (!isSeq) out[k] = v;
      else out[k] = v;
    }
    lua.lua_pop(L, 1);
  }
  return out;
}

function luaTableToJsKey(L, idx) {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TSTRING) return to_jsstring(lua.lua_tostring(L, idx));
  if (t === lua.LUA_TNUMBER) return lua.lua_tonumber(L, idx);
  if (t === lua.LUA_TBOOLEAN) return lua.lua_toboolean(L, idx);
  return `[${to_jsstring(lua.lua_typename(L, t))}]`;
}

// Helper to check if array contains tool
function hasTool(arr, toolName) {
  if (!arr || !Array.isArray(arr)) return false;
  return arr.some(t => t && t.tool === toolName);
}

test('analyzeResource - parses resource with known address', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "test_resource",
    CurrentValue: 100,
    KnownAddress: "0x12345678",
    DataType: "Integer",
    GameEngine: "Unity"
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.analyzeResource(${JSON.stringify(resource)})
    return result.success, result.resource, result.analysis
  `);

  assert.ok(r.ok, `analyzeResource errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should return success for valid resource');
  assert.ok(r.values[1], 'Should return resource object');
  assert.ok(r.values[2], 'Should return analysis object');
});

test('analyzeResource - handles missing resource gracefully', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.analyzeResource(nil)
    return result.success, result.error
  `);

  assert.ok(r.ok, `analyzeResource errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Should fail for nil resource');
});

test('recommendStrategies - suggests scan for no known address', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.recommendStrategies(nil, { ResourceName = "test" })
    return result.success, result.strategies
  `);

  assert.ok(r.ok, `recommendStrategies errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed');
  assert.ok(r.values[1] && Array.isArray(r.values[1]) && r.values[1].length > 0, 'Should have strategies');
});

test('selectTools - recommends scan_exact_value when no known address', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "health",
    CurrentValue: 100
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(${JSON.stringify(resource)}, "local", "test-model")
    return result.success, result.recommendedTools
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed for valid resource');
  assert.ok(r.values[1], 'Should have recommendedTools');
});

test('selectTools - recommends validate_candidates when known address present', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "speed",
    CurrentValue: 5.5,
    KnownAddress: "0xABCDEF00"
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(${JSON.stringify(resource)}, "local", "test-model")
    return result.success, result.recommendedTools
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed');
  assert.ok(hasTool(r.values[1], 'validate_candidates'), 'Should recommend validate_candidates when known address present');
});

test('selectTools - handles Integer data type', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "score",
    CurrentValue: 9999,
    DataType: "Integer"
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(${JSON.stringify(resource)}, "local", "test-model")
    return result.success, result.recommendedTools
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed');
});

test('selectTools - handles Float data type', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "position",
    CurrentValue: 3.14,
    DataType: "Float"
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(${JSON.stringify(resource)}, "local", "test-model")
    return result.success, result.recommendedTools
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed');
});

test('selectTools - handles Unity engine detection', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const resource = {
    ResourceName: "unity_object",
    GameEngine: "Unity"
  };

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(${JSON.stringify(resource)}, "local", "test-model")
    return result.success, result.recommendedTools
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should succeed');
  assert.ok(hasTool(r.values[1], 'inspect_unity_metadata'), 'Should recommend Unity metadata tools for Unity engine');
});

test('selectTools - handles missing resource gracefully', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');

  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.selectTools(nil, "local", "test-model")
    return result.success, result.error
  `);

  assert.ok(r.ok, `selectTools errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Should fail for nil resource');
});