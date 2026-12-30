/**
 * CE 7.7 Bridge — scaffolding for the local Cheat Engine bridge
 *
 * Modes:
 *  - Default (no transport injected): bridge is unavailable; every approved
 *    tool call resolves a FAILED ToolRes with a [PENDING-LIVE] error.
 *  - Injected transport: an async (toolName, parameters) => ToolRes function
 *    (e.g. backed by a live CE Lua host). Its ToolRes is schema-validated
 *    before it is allowed to escape; an invalid ToolRes becomes FAILED.
 *
 * Security posture:
 *  - Default-deny: tools not in the catalog resolve DENIED.
 *  - Tools with requiresConfirmation=true resolve DENIED unless the caller
 *    supplies a confirmation token in options.
 *  - Every executeTool call is audited via the JSONL audit log
 *    (credentials masked by audit-log; memory values are never logged).
 */

const { validateToolRequest, validateToolResponse } = require('./schema-validator');
const { getTool, isToolApproved } = require('./tool-registry');
const { createAuditLog } = require('./audit-log');

const SCHEMA_VERSION = '1.0.0';
const DEFAULT_TIMEOUT_MS = 15000; // spec: timeoutSec = 15
const PENDING_LIVE_ERROR = 'CE bridge unavailable ([PENDING-LIVE]: requires Cheat Engine 7.7 with main.lua loaded)';

function unavailableTransport() {
  throw new Error(PENDING_LIVE_ERROR);
}

/**
 * Build a valid ToolRes envelope.
 */
function makeToolRes(requestId, tool, status, success, result, error) {
  const res = {
    schemaVersion: SCHEMA_VERSION,
    requestId,
    tool,
    success,
    status,
    result: result || {}
  };
  if (error !== undefined) {
    res.error = error;
  }
  return res;
}

/**
 * @param {object} [options]
 * @param {number} [options.timeoutMs] - execution timeout, default 15000 (spec timeoutSec=15)
 * @param {(toolName: string, parameters: object) => Promise<object>} [options.transport]
 *        async transport producing a ToolRes; defaults to an unavailable stub
 * @param {string} [options.auditPath] - audit log file path
 * @param {boolean} [options.audit] - set false to disable audit logging (tests)
 */
function createBridge(options = {}) {
  const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const transport = options.transport !== undefined ? options.transport : unavailableTransport;
  const auditEnabled = options.audit !== false;
  const auditPath = options.auditPath !== undefined ? options.auditPath : 'logs/audit.jsonl';
  const auditLog = auditEnabled ? createAuditLog(auditPath) : null;

  function fail(requestId, tool, error) {
    return makeToolRes(requestId, tool, 'FAILED', false, {}, error);
  }

  async function withTimeout(promise, requestId, tool) {
    if (!(timeoutMs > 0)) {
      return promise;
    }
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('timeout')), timeoutMs);
      })
    ]).catch((err) => {
      if (err.message === 'timeout') {
        return fail(requestId, tool, `execution exceeded ${timeoutMs}ms timeout`);
      }
      throw err;
    });
  }

  /**
   * Execute a registered tool.
   *
   * @param {string} toolName - tool name from the catalog
   * @param {object} parameters - tool parameters
   * @param {object} [callOptions] - { requestId?, sessionId?, confirmation? }
   * @returns {Promise<object>} ToolRes
   */
  async function executeTool(toolName, parameters, callOptions = {}) {
    const requestId = callOptions.requestId || generateUuid();
    const sessionId = callOptions.sessionId || generateUuid();
    const auditEntry = {
      event: 'TOOL_CALL',
      requestId,
      tool: typeof toolName === 'string' ? toolName : String(toolName),
      parameters: parameters || {}
    };

    // 1. ToolReq shape validation — runs before any catalog lookup.
    const toolReq = {
      schemaVersion: SCHEMA_VERSION,
      requestId,
      sessionId,
      tool: toolName,
      parameters: parameters || {}
    };
    const reqCheck = validateToolRequest(toolReq);
    if (!reqCheck.ok) {
      const error = `ToolReq validation failed: ${reqCheck.errors.join('; ')}`;
      auditLog && auditLog.append({ ...auditEntry, status: 'FAILED', error });
      return fail(requestId, toolName, error);
    }
    // Semantic check the schema does not express: an empty/non-string tool
    // name is meaningless, treat it as a validation failure rather than
    // letting it fall through to the default-deny catalog path.
    if (typeof toolName !== 'string' || toolName.length === 0) {
      const error = 'ToolReq validation failed: tool must be a non-empty string';
      auditLog && auditLog.append({ ...auditEntry, status: 'FAILED', error });
      return fail(requestId, toolName, error);
    }

    const safeToolName = toolName; // validated as string

    // 2. Catalog lookup — default deny.
    const toolDef = getTool(safeToolName);
    if (!toolDef) {
      const error = `tool '${safeToolName}' is not in catalog`;
      auditLog && auditLog.append({ ...auditEntry, status: 'DENIED', error });
      return makeToolRes(requestId, safeToolName, 'DENIED', false, {}, error);
    }

    // 3. Permission gate — approved tools only; requiresConfirmation tools
    //    resolve DENIED unless a confirmation token is provided.
    if (!isToolApproved(safeToolName)) {
      const needsConfirmation = toolDef.requiresConfirmation === true;
      const hasConfirmation =
        callOptions.confirmation !== undefined &&
        callOptions.confirmation !== null &&
        callOptions.confirmation !== '';
      if (needsConfirmation && !hasConfirmation) {
        const error = `tool '${safeToolName}' requires confirmation and none was provided`;
        auditLog && auditLog.append({ ...auditEntry, status: 'DENIED', error });
        return makeToolRes(requestId, safeToolName, 'DENIED', false, {}, error);
      }
      if (!needsConfirmation) {
        const error = `tool '${safeToolName}' is not approved (default-deny)`;
        auditLog && auditLog.append({ ...auditEntry, status: 'DENIED', error});
        return makeToolRes(requestId, safeToolName, 'DENIED', false, {}, error);
      }
    }

    // 4. Execute via transport with timeout, then validate the ToolRes.
    let toolRes;
    try {
      const raw = await withTimeout(
        Promise.resolve().then(() => transport(safeToolName, toolReq.parameters)),
        requestId,
        safeToolName
      );
      toolRes = raw;
    } catch (err) {
      const isUnavailable = err && err.message && err.message.includes('PENDING-LIVE');
      const error = isUnavailable ? PENDING_LIVE_ERROR : `tool execution failed: ${err.message}`;
      auditLog && auditLog.append({ ...auditEntry, status: 'FAILED', error });
      return fail(requestId, safeToolName, error);
    }

    // 5. Validate the ToolRes before it is allowed to escape.
    const resCheck = validateToolResponse(toolRes);
    if (!resCheck.ok) {
      const error = `invalid ToolRes from bridge: ${resCheck.errors.join('; ')}`;
      auditLog && auditLog.append({ ...auditEntry, status: 'FAILED', error });
      return fail(requestId, safeToolName, error);
    }

    auditLog && auditLog.append({ ...auditEntry, status: toolRes.status });
    return toolRes;
  }

  return {
    executeTool,
    timeoutMs,
    isAvailable: transport !== unavailableTransport
  };
}

/**
 * UUID v4 via crypto (works on all supported Node versions).
 */
function generateUuid() {
  const { randomUUID } = require('crypto');
  if (typeof randomUUID === 'function') {
    return randomUUID();
  }
  // Fallback for very old Node: RFC4122 v4 from crypto.randomBytes
  const { randomBytes } = require('crypto');
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

module.exports = {
  createBridge,
  DEFAULT_TIMEOUT_MS,
  PENDING_LIVE_ERROR
};
