const fs = require('fs');
const path = require('path');

const SENSITIVE_KEYS = [
  'apikey',
  'api_key',
  'authorization',
  'token',
  'password',
  'secret',
  'credential',
  'cookie'
];

function maskSensitiveData(obj) {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => maskSensitiveData(item));
  }

  const masked = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.some(sk => lowerKey.includes(sk))) {
      masked[key] = '[MASKED]';
    } else if (typeof value === 'object' && value !== null) {
      masked[key] = maskSensitiveData(value);
    } else {
      masked[key] = value;
    }
  }
  return masked;
}

function createAuditLog(filePath) {
  // Ensure directory exists
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return {
    append(entry) {
      const record = {
        ts: new Date().toISOString(),
        ...maskSensitiveData(entry)
      };
      const line = JSON.stringify(record) + '\n';
      fs.appendFileSync(filePath, line, 'utf8');
      return record;
    }
  };
}

module.exports = {
  createAuditLog,
  SENSITIVE_KEYS,
  maskSensitiveData
};
