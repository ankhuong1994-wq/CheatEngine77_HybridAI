const test = require('node:test');
const assert = require('node:assert');
const { validateToolRequest, validateToolResponse } = require('../src/schema-validator');

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

test('schema-validator: validateToolRequest', (t) => {
  t.test('should validate a valid minimal ToolReq', () => {
    const validReq = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      sessionId: VALID_UUID,
      tool: 'scan_exact_value',
      parameters: {}
    };
    const result = validateToolRequest(validReq);
    assert.strictEqual(result.ok, true, `Should be valid: ${JSON.stringify(result.errors)}`);
  });

  t.test('should reject ToolReq with missing sessionId', () => {
    const invalidReq = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      tool: 'scan_exact_value',
      parameters: {}
    };
    const result = validateToolRequest(invalidReq);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('sessionId')), 'Error should mention sessionId');
  });

  t.test('should reject ToolReq with invalid requestId uuid', () => {
    const invalidReq = {
      schemaVersion: '1.0.0',
      requestId: 'not-a-uuid',
      sessionId: VALID_UUID,
      tool: 'scan_exact_value',
      parameters: {}
    };
    const result = validateToolRequest(invalidReq);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('requestId')), 'Error should mention requestId');
  });
});

test('schema-validator: validateToolResponse', (t) => {
  t.test('should validate a valid ToolRes', () => {
    const validRes = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      tool: 'scan_exact_value',
      success: true,
      status: 'COMPLETED',
      result: {}
    };
    const result = validateToolResponse(validRes);
    assert.strictEqual(result.ok, true, `Should be valid: ${JSON.stringify(result.errors)}`);
  });

  t.test('should reject ToolRes with status "OK"', () => {
    const invalidRes = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      tool: 'scan_exact_value',
      success: true,
      status: 'OK',
      result: {}
    };
    const result = validateToolResponse(invalidRes);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('status')), 'Error should mention status');
  });

  t.test('should reject ToolRes missing status', () => {
    const invalidRes = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      tool: 'scan_exact_value',
      success: true,
      result: {}
    };
    const result = validateToolResponse(invalidRes);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('status')), 'Error should mention status');
  });

  t.test('should reject ToolRes with unknown extra top-level property', () => {
    const invalidRes = {
      schemaVersion: '1.0.0',
      requestId: VALID_UUID,
      tool: 'scan_exact_value',
      success: true,
      status: 'COMPLETED',
      result: {},
      extraProp: 'not allowed'
    };
    const result = validateToolResponse(invalidRes);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('extraProp')), 'Error should mention extraProp');
  });
});
