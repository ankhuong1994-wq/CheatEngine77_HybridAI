'use strict';
// Fengari test harness: loads Lua source files into a fresh Lua 5.3 state
// (fengari), with injectable globals (log shim, ce stub) set BEFORE load.
const fs = require('fs');
const path = require('path');
const fengari = require('fengari');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;

const SRC_DIR = path.join(__dirname, '..', '..', 'src');

function newState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

// Load a Lua source file by name (relative to src/), stripping any UTF-8 BOM.
// Returns { ok, error } — error is the Lua error string when ok is false.
function loadLuaFile(L, relPath) {
  let src = fs.readFileSync(path.join(SRC_DIR, relPath), 'utf8');
  src = src.replace(/^\uFEFF/, '');
  const status = lauxlib.luaL_dostring(L, to_luastring(src));
  if (status !== lua.LUA_OK) {
    const error = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_settop(L, 0); // drop error object
    return { ok: false, error };
  }
  lua.lua_settop(L, 0); // luaL_dostring is MULTRET: chunk results remain on stack — clear them
  return { ok: true, error: null };
}

// Run a Lua expression and return { ok, value(s) }.
// Lua code should `return` the values to observe.
function evalLua(L, code) {
  const status = lauxlib.luaL_dostring(L, to_luastring(code));
  if (status !== lua.LUA_OK) {
    const error = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_settop(L, 0); // drop error object
    return { ok: false, error };
  }
  const n = lua.lua_gettop(L);
  const values = [];
  for (let i = 1; i <= n; i++) {
    values.push(luaValueToJs(L, i));
  }
  lua.lua_settop(L, 0); // MULTRET: clear values now that they're converted
  return { ok: true, values };
}

function luaValueToJs(L, idx) {
  const t = lua.lua_type(L, idx);
  switch (t) {
    case lua.LUA_TNIL: return null;
    case lua.LUA_TBOOLEAN: return lua.lua_toboolean(L, idx);
    case lua.LUA_TNUMBER: return lua.lua_tonumber(L, idx);
    case lua.LUA_TSTRING: return lua.lua_tojsstring(L, idx);
    case lua.LUA_TTABLE: {
      // Convert table to a plain JS object/array (shallow-safe via JSON-ish walk)
      return luaTableToJs(L, idx, new Set());
    }
    default: return `<${to_jsstring(lua.lua_typename(L, t))}>`;
  }
}

function luaTableToJs(L, idx, seen) {
  // Cycle detection must key on table identity, not stack index: the same
  // table reached via two paths has different indices but one pointer.
  const ptr = lua.lua_topointer(L, idx);
  if (seen.has(ptr)) return '[circular]';
  seen.add(ptr);
  const len = lua.lua_rawlen(L, idx);
  const isSeq = len > 0;
  const out = isSeq ? new Array(len) : {};
  // iterate
  lua.lua_pushnil(L);
  const absIdx = lua.lua_absindex(L, idx); // stable index relative to stack top after our push
  while (lua.lua_next(L, absIdx) !== 0) {
    const k = luaValueToJsKey(L, -2);
    const v = luaTableToJsValue(L, -1, seen);
    if (isSeq && typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= len) {
      out[k - 1] = v;
    } else {
      if (!isSeq) out[k] = v;
      else out[k] = v; // keep out-of-range keys too
    }
    lua.lua_pop(L, 1);
  }
  return out;
}

function luaTableToJsValue(L, idx, seen) {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TTABLE) return luaTableToJs(L, idx, seen);
  return luaValueToJs(L, idx);
}

function luaValueToJsKey(L, idx) {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TSTRING) return lua.lua_tojsstring(L, idx);
  if (t === lua.LUA_TNUMBER) return lua.lua_tonumber(L, idx);
  if (t === lua.LUA_TBOOLEAN) return lua.lua_toboolean(L, idx);
  return `[${to_jsstring(lua.lua_typename(L, t))}]`;
}

// Check whether a global exists (and is not nil)
function hasGlobal(L, name) {
  lua.lua_getglobal(L, to_luastring(name));
  const t = lua.lua_type(L, -1);
  lua.lua_pop(L, 1);
  return t !== lua.LUA_TNIL;
}

// Get a global value as JS (nil → null)
function getGlobal(L, name) {
  lua.lua_getglobal(L, to_luastring(name));
  if (lua.lua_type(L, -1) === lua.LUA_TNIL) {
    lua.lua_pop(L, 1);
    return null;
  }
  const v = luaValueToJs(L, -1);
  lua.lua_pop(L, 1);
  return v;
}

module.exports = { newState, loadLuaFile, evalLua, hasGlobal, getGlobal, to_luastring, to_jsstring, lua, lauxlib, lualib };
