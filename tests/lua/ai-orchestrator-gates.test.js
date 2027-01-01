'use strict';
// Task 1: tests for checkStateGate and isToolPermitted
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

test('checkStateGate - rejects unattached process', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, err = mod.checkStateGate({ processAttached = false, draftId = "d123" })
    return ok, err
  `);
  
  assert.ok(r.ok, `checkStateGate errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Should fail when process not attached');
  assert.ok(r.values[1] && typeof r.values[1] === 'string', 'Error should be a string');
});

test('checkStateGate - accepts attached process with valid draftId', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, err = mod.checkStateGate({ processAttached = true, draftId = "d123" })
    return ok, err
  `);
  
  assert.ok(r.ok, `checkStateGate errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'Should pass when process is attached');
});

test('checkStateGate - rejects missing draftId', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, err = mod.checkStateGate({ processAttached = true })
    return ok, err
  `);
  
  assert.ok(r.ok, `checkStateGate errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Should fail when draftId is missing');
});

test('isToolPermitted - rejects BANNED tools', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, reason = mod.isToolPermitted("direct_memory_write")
    return ok, reason
  `);
  
  assert.ok(r.ok, `isToolPermitted errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'BANNED tool should be rejected');
  assert.ok(r.values[1] && r.values[1].includes("BANNED"), 'Reason should mention BANNED');
});

test('isToolPermitted - rejects unregistered tools', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, reason = mod.isToolPermitted("UNKNOWN_TOOL_XYZ")
    return ok, reason
  `);
  
  assert.ok(r.ok, `isToolPermitted errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Unregistered tool should be rejected');
  assert.ok(r.values[1] && r.values[1].toLowerCase().includes("unregistered"), 'Reason should mention unregistered');
});

test('isToolPermitted - accepts TESTED tools', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, reason = mod.isToolPermitted("scan_exact_value")
    return ok, reason
  `);
  
  assert.ok(r.ok, `isToolPermitted errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'TESTED tool should be permitted');
});

test('isToolPermitted - rejects EXPERIMENTAL tools without confirmation', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, reason = mod.isToolPermitted("inspect_unity_metadata")
    return ok, reason
  `);
  
  assert.ok(r.ok, `isToolPermitted errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'EXPERIMENTAL tool without confirmation should be rejected');
});

test('isToolPermitted - accepts EXPERIMENTAL tools with confirmation', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local ok, reason = mod.isToolPermitted("inspect_unity_metadata", {}, { confirmation = "user-confirmed" })
    return ok, reason
  `);
  
  assert.ok(r.ok, `isToolPermitted errored: ${r.error}`);
  assert.strictEqual(r.values[0], true, 'EXPERIMENTAL tool with confirmation should be permitted');
});

test('configureProvider - returns false for unknown provider', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  const r = evalLua(L, `
    local mod = (function()
${SRC}
    end)()
    local result = mod.configureProvider("unknown_provider", {})
    return result.success, result.error
  `);
  
  assert.ok(r.ok, `configureProvider errored: ${r.error}`);
  assert.strictEqual(r.values[0], false, 'Unknown provider should fail');
});