'use strict';
const fengari = require('fengari');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;

const fs = require('fs');
const SRC = fs.readFileSync('src/ai-orchestrator.lua', 'utf8').replace(/^\uFEFF/, '');

function newState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

function luaValueToJs(L, idx) {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TNIL) return null;
  if (t === lua.LUA_TBOOLEAN) return lua.lua_toboolean(L, idx);
  if (t === lua.LUA_TNUMBER) return lua.lua_tonumber(L, idx);
  if (t === lua.LUA_TSTRING) return lua.lua_tojsstring(L, idx);
  if (t === lua.LUA_TTABLE) return luaTableToJs(L, idx, new Set());
  return '<' + to_jsstring(lua.lua_typename(L, t)) + '>';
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
  let k = null;
  while (lua.lua_next(L, absIdx) !== 0) {
    const kt = lua.lua_type(L, -2);
    k = kt === lua.LUA_TSTRING ? lua.lua_tojsstring(L, -2) : (kt === lua.LUA_TNUMBER ? lua.lua_tonumber(L, -2) : '[' + to_jsstring(lua.lua_typename(L, kt)) + ']');
    const vt = lua.lua_type(L, -1);
    out[k] = vt === lua.LUA_TNIL ? null : (vt === lua.LUA_TTABLE ? luaTableToJs(L, -1, seen) : (vt === lua.LUA_TBOOLEAN ? lua.lua_toboolean(L, -1) : (vt === lua.LUA_TNUMBER ? lua.lua_tonumber(L, -1) : (vt === lua.LUA_TSTRING ? lua.lua_tojsstring(L, -1) : '<' + to_jsstring(lua.lua_typename(L, vt)) + '>'))));
    lua.lua_pop(L, 1);
  }
  return out;
}

function evalLua(L, code) {
  const status = lauxlib.luaL_dostring(L, to_luastring(code));
  if (status !== lua.LUA_OK) {
    const error = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_settop(L, 0);
    return { ok: false, error, values: [] };
  }
  const n = lua.lua_gettop(L);
  const values = [];
  for (let i = 1; i <= n; i++) {
    values.push(luaValueToJs(L, i));
  }
  lua.lua_settop(L, 0);
  return { ok: true, values };
}

const L = newState();

// Set up log function that prints to console
evalLua(L, 'log = function(msg, level) print("LOG-" .. (level or "INFO") .. ": " .. msg) end');

// Load the source
const loadCode = 'local SRC = [[\n' + SRC + '\n]]\nlocal mod = (function() SRC end)()';
const loadStatus = lauxlib.luaL_dostring(L, to_luastring(loadCode));
if (loadStatus !== lua.LUA_OK) {
  console.log('Load error:', to_jsstring(lua.lua_tostring(L, -1)));
  process.exit(1);
}

const code = `
  local res = mod.orchestrateAI({
    ResourceName = "PlayerHealth",
    DataType = "Integer",
    CurrentValue = 100,
    state = mod.ResourceStateMachine.State.VERIFIED,
    processSession = mod.ResourceStateMachine.generateProcessIdentity({
      ProcessId = 1234,
      ProcessStartTime = 1000,
      Architecture = "x86_64",
      ExePath = [[C:\\\\Games\\\\Game.exe]],
      Engine = "Unity"
    })
  }, nil, nil, {
    ProcessId = 1234,
    ProcessStartTime = 1000,
    Architecture = "x86_64",
    ExePath = [[C:\\\\Games\\\\Game.exe]],
    Engine = "Unity"
  })
  
  return res.resourceState, res.success
`;

const run = evalLua(L, code);
console.log('Result:', JSON.stringify(run, null, 2));