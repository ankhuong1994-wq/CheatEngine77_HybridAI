'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { newState, loadLuaFile, evalLua } = require('./lua-harness.js');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main.lua'), 'utf8').replace(/^\uFEFF/, '');

test('main.lua loads without forward-reference errors', () => {
  const L = newState();
  evalLua(L, 'log = log or function(msg, level) end');
  
  // Wrap source in an IIFE to capture the module return if it returns one,
  // or just run it to check for load-time errors (forward references).
  const run = evalLua(L, `
    local ok, res = pcall(function()
      return (function()
${SRC}
      end)()
    end)
    return tostring(ok), tostring(res)
  `);
  
  assert.strictEqual(run.values[0], 'true', `main.lua failed to load/init: ${run.values[1]}`);
});
