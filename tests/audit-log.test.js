const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createAuditLog, SENSITIVE_KEYS } = require('../src/audit-log');

test('audit-log: SENSITIVE_KEYS and masking', (t) => {
  t.test('should have expected sensitive keys', () => {
    assert.ok(SENSITIVE_KEYS.includes('password'));
    assert.ok(SENSITIVE_KEYS.includes('token'));
    assert.ok(SENSITIVE_KEYS.includes('apikey'));
    assert.ok(SENSITIVE_KEYS.includes('authorization'));
  });

  t.test('should mask sensitive keys recursively', () => {
    const logPath = path.join(__dirname, 'test-audit.jsonl');
    if (fs.existsSync(logPath)) {
      fs.unlinkSync(logPath);
    }

    const audit = createAuditLog(logPath);
    audit.append({
      event: 'TOOL_CALL',
      requestId: '123',
      tool: 'test_tool',
      status: 'success',
      detail: {
        password: 'my-secret-password',
        nested: {
          token: 'secret-token-123',
          apiKey: 'key-abc'
        },
        publicField: 'safe-value'
      }
    });

    assert.ok(fs.existsSync(logPath));
    const content = fs.readFileSync(logPath, 'utf8');
    const line = JSON.parse(content.trim());

    assert.strictEqual(line.event, 'TOOL_CALL');
    assert.strictEqual(line.detail.password, '[MASKED]');
    assert.strictEqual(line.detail.nested.token, '[MASKED]');
    assert.strictEqual(line.detail.nested.apiKey, '[MASKED]');
    assert.strictEqual(line.detail.publicField, 'safe-value');
    assert.ok(line.ts, 'Should have timestamp ts');

    // Clean up
    if (fs.existsSync(logPath)) {
      fs.unlinkSync(logPath);
    }
  });
});
