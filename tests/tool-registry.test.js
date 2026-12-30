const test = require('node:test');
const assert = require('node:assert');
const { getToolCatalog, getTool, isToolApproved } = require('../src/tool-registry');

test('tool-registry: catalog, lookup, approval', (t) => {
  // Test 1: getToolCatalog() returns exactly 15 entries
  // Ruling: Plan stated 16, but main.lua shows 15 tools (13 approved + 2 controlled)
  t.test('getToolCatalog returns 15 entries', () => {
    const catalog = getToolCatalog();
    assert.strictEqual(catalog.length, 15, `Expected 15 tools, got ${catalog.length}`);
  });

  t.test('getTool("scan_exact_value").maturity === "EXPERIMENTAL"', () => {
    const tool = getTool('scan_exact_value');
    assert.ok(tool, 'scan_exact_value should exist');
    assert.strictEqual(tool.maturity, 'EXPERIMENTAL', `Expected EXPERIMENTAL, got ${tool.maturity}`);
  });

  t.test('getTool("validate_candidates").maturity === "TESTED" && approved === true', () => {
    const tool = getTool('validate_candidates');
    assert.ok(tool, 'validate_candidates should exist');
    assert.strictEqual(tool.maturity, 'TESTED', `Expected TESTED, got ${tool.maturity}`);
    assert.strictEqual(tool.approved, true, `Expected approved=true, got ${tool.approved}`);
  });

  t.test('getTool("write_resource_value").requiresConfirmation === true', () => {
    const tool = getTool('write_resource_value');
    assert.ok(tool, 'write_resource_value should exist');
    assert.strictEqual(tool.requiresConfirmation, true, `Expected requiresConfirmation=true, got ${tool.requiresConfirmation}`);
  });

  t.test('isToolApproved("scan_integer") === true and isToolApproved("nonexistent_tool") === false', () => {
    assert.strictEqual(isToolApproved('scan_integer'), true, 'scan_integer should be approved');
    assert.strictEqual(isToolApproved('nonexistent_tool'), false, 'nonexistent_tool should not be approved (default-deny)');
  });

  t.test('getTool("nonexistent_tool") === null', () => {
    assert.strictEqual(getTool('nonexistent_tool'), null, 'nonexistent_tool should return null');
  });

  t.test('every catalog entry has non-empty description and category', () => {
    const catalog = getToolCatalog();
    for (const tool of catalog) {
      assert.ok(tool.description && tool.description.trim().length > 0, `Tool ${tool.name} has empty description`);
      assert.ok(tool.category && tool.category.trim().length > 0, `Tool ${tool.name} has empty category`);
    }
  });
});
