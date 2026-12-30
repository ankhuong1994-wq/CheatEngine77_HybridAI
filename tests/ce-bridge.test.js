const test = require('node:test');
const assert = require('node:assert');
const { createBridge } = require('../src/ce-bridge');

test('ce-bridge: scaffolding and validation', (t) => {
  t.test('executeTool("nonexistent_tool", {}) resolves DENIED', async () => {
    const bridge = createBridge();
    const result = await bridge.executeTool('nonexistent_tool', {});
    assert.strictEqual(result.status, 'DENIED');
    assert.ok(result.error?.includes?.('not in catalog') || result.detail?.error?.includes?.('not in catalog'),
      `Expected DENIED with catalog error, got: ${JSON.stringify(result)}`);
  });

  t.test('executeTool("write_resource_value", {}) resolves DENIED (requiresConfirmation)', async () => {
    const bridge = createBridge();
    const result = await bridge.executeTool('write_resource_value', {});
    assert.strictEqual(result.status, 'DENIED');
    assert.ok(result.error?.includes?.('confirmation') || result.detail?.error?.includes?.('confirmation'),
      `Expected DENIED with confirmation error, got: ${JSON.stringify(result)}`);
  });

  t.test('executeTool with unavailable bridge resolves FAILED with PENDING-LIVE', async () => {
    const bridge = createBridge();
    const result = await bridge.executeTool('scan_exact_value', {});
    assert.strictEqual(result.status, 'FAILED');
    assert.ok(result.error?.includes?.('PENDING-LIVE'),
      `Expected FAILED with PENDING-LIVE error, got: ${JSON.stringify(result)}`);
  });

  t.test('ToolRes from transport failing validation returns FAILED', async () => {
    // Transport that returns an invalid ToolRes (missing status)
    const badTransport = async () => ({ success: true });
    const bridge = createBridge({ transport: badTransport });

    const result = await bridge.executeTool('get_process_info', {});
    assert.strictEqual(result.status, 'FAILED');
    assert.ok(result.error?.includes?.('invalid ToolRes'),
      `Expected FAILED with invalid ToolRes error, got: ${JSON.stringify(result)}`);
  });

  t.test('ToolReq validation runs before transport', async () => {
    const bridge = createBridge();

    // Invalid ToolReq - missing required fields in parameters
    const result = await bridge.executeTool('', {}, { invalid: 'params' });
    assert.strictEqual(result.status, 'FAILED');
    assert.ok(result.error?.includes?.('validation') || result.detail?.error?.includes?.('validation'),
      `Expected FAILED with validation error, got: ${JSON.stringify(result)}`);
  });

  t.test('transport exceeding timeoutMs resolves FAILED with timeout', async () => {
    const neverTransport = () => new Promise(() => {}); // never resolves
    const bridge = createBridge({ transport: neverTransport, timeoutMs: 50 });

    const result = await bridge.executeTool('scan_exact_value', {});
    assert.strictEqual(result.status, 'FAILED');
    assert.ok(result.error?.includes?.('timeout'),
      `Expected FAILED with timeout error, got: ${JSON.stringify(result)}`);
  });
});