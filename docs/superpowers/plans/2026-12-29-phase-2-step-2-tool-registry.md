# Phase 2 Step 2: Tool Registry, ToolRes Schema + Validator, Audit Log, CE Bridge Scaffolding, Lua Bug Fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local CE 7.7 bridge + Tool Registry (TESTED auto / EXPERIMENTAL opt-in), the ToolRes JSON Schema with a validator wired into cli.js, a JSONL audit log, and fix the known Lua runtime bugs — per MasterPrompt ExecutionSteps Step 2.

**Architecture:** Node.js CLI (cli.js) gains three modules — schema-validator.js (validates ToolReq and ToolRes against the JSON Schemas), tool-registry.js (the 16-tool catalog with TESTED/EXPERIMENTAL classification and default-deny), audit-log.js (append-only JSONL, no credentials) — plus ce-bridge.js scaffolding that spawns the Lua side via stdin/stdout JSON lines ([PENDING-LIVE]: real CE 7.7 process attach). The Lua side (main.lua, ai-orchestrator.lua, draft-manager.lua) gets its forward-reference and parser bugs fixed under fengari-driven tests. Tool Registry data is defined ONCE in src/tool-registry.js; the Lua side does not duplicate the catalog (Lua reads tools from the bridge JSON).

**Tech Stack:** Node.js >= 18 (commander ^12 only, runtime), fengari (pure-JS Lua 5.3, devDependency) for testing Lua modules without a native Lua interpreter, JSON Schema Draft 2020-12 validated by a hand-rolled minimal validator (no new runtime deps per package.json dependency limit).

**Spec:** CheatEngine77_HybridAI_MasterPrompt.md (root of this repo). Conflicts inside this plan resolve against the spec.

## Global Constraints

From the spec, verbatim:

- Limits: `concurrentScans=1, timeoutSec=15, maxScans=20, maxCandidates=100, maxMeta=100, maxEntries=500, maxIterPerResource=10`
- ToolRes status enum: `COMPLETED|PARTIAL|UNRESOLVED|CANCELLED|DENIED|FAILED`
- ToolReq fields: `schemaVersion, requestId (uuid), sessionId (uuid), tool, parameters (JSON Schema Draft 2020-12)`
- NonNegotiables: `NO_HALLUCINATION ([VERIFIED-STATIC]/[PENDING-LIVE] tags), NO_AI_EXEC, STATE_GATE, SAFE_IO (export blocked if 0 VERIFIED; no credentials in .ct/logs), CLEANUP, SECRETS (default-deny, mask API keys, Cloud AI opt-in only)`
- Scope: `Authorized offline single-player only; no anti-cheat/DRM bypass`
- TESTED tools run automatically; EXPERIMENTAL tools require explicit user opt-in per session
- AI (NO_AI_EXEC) may only: analyze_resource_names_and_metadata, suggest_classes_fields_properties_and_data_types, recommend_discovery_strategies, select_registered_lua_tools, interpret_structured_results, rank_candidates_and_explain_uncertainty — never generate_arbitrary_lua_code, execute_unrestricted_scripts, generate_ct_xml_directly, directly_write_game_memory
- Permission gate is default-deny (approvedTools whitelist); write_resource_value and execute_approved_script are CONFIRM_PENDING (user confirmation required)
- Only runtime dependency allowed in package.json is commander ^12.0.0; devDependencies for testing are acceptable
- Lua 5.3 target (CE 7.7 embeds Lua 5.3); `bit` library is CE-specific — Lua modules must run without it in plain interpreters
- schemaVersion for both ToolReq and ToolRes is "1.0.0"
- Audit log: JSONL, one event per line, MUST NOT contain API keys, tokens, credentials, or memory values that could contain credentials; no network I/O

## Review Focus

- **Malformed ToolRes from a compromised/buggy bridge:** a ToolRes missing `status` or carrying an unknown status string ("OK") must be rejected by the validator, not coerced — a reasonable person expects the gate to fail closed. Pinned in Task 1.
- **Unknown tool name in a ToolReq:** registry must return DENIED-style classification for a tool not in the catalog, not throw — a reasonable person expects an unrecognized tool to be reported, never executed. Pinned in Task 2.
- **Audit log credential leakage:** a payload object containing a field named like an API key (apiKey, authorization, token, password) must be masked/replaced before the line is written — a reasonable person expects logs to be safe to share. Pinned in Task 3.
- **JSON parser resilience in draft-manager.lua:** whitespace-prefixed JSON (`  {"a":1}`) and strings containing escaped quotes (`"say \"hi\""`) must round-trip — a reasonable person expects save/load to preserve data. Pinned in Task 5.
- **CE bridge absent (no CE running):** ce-bridge must return status FAILED with a clear error, not hang — a reasonable person expects a timeout, not a silent stall. Pinned in Task 4.

---

### Task 1: ToolRes JSON Schema + schema-validator.js (both ToolReq and ToolRes)

**Files:**
- Create: `schemas/schema-response-1.0.0.json`
- Create: `src/schema-validator.js`
- Test: `tests/schema-validator.test.js`
- Modify: `package.json` (add `test` script only)

**Interfaces:**
- Consumes: existing `schemas/schema.json` (ToolReq, unmodified)
- Produces: `validateToolRequest(obj) -> {ok: boolean, errors: string[]}` and `validateToolResponse(obj) -> {ok: boolean, errors: string[]}` (CommonJS exports). Later tasks and cli.js call these.

- [ ] **Step 1: Write the failing test** — `tests/schema-validator.test.js` with node:test/node asserts:
  - valid minimal ToolReq `{schemaVersion:"1.0.0", requestId:uuid, sessionId:uuid, tool:"scan_exact_value", parameters:{}}` → ok
  - ToolReq with missing sessionId → not ok, error mentions sessionId
  - ToolReq with requestId "not-a-uuid" → not ok
  - ToolRes valid: `{schemaVersion:"1.0.0", requestId:uuid, tool:"scan_exact_value", success:true, status:"COMPLETED", result:{}}` → ok
  - ToolRes with status "OK" → not ok (enum is COMPLETED|PARTIAL|UNRESOLVED|CANCELLED|DENIED|FAILED)
  - ToolRes missing status → not ok
  - ToolRes with unknown extra top-level property → not ok (additionalProperties false at top level of ToolRes)
- [ ] **Step 2: Run test to verify it fails** — `node --test tests/schema-validator.test.js`; Expected: FAIL, validateToolResponse not defined
- [ ] **Step 3: Implement** `src/schema-validator.js`: load both schema files, hand-rolled Draft 2020-12 subset validator (type, required, properties, enum, const, pattern for uuid format via regex `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` case-insensitive, additionalProperties, minItems/maxItems, minimum/maximum). No external validator dependency.
- [ ] **Step 4: Run test to verify it passes** — Expected: PASS
- [ ] **Step 5: Commit** — `git add schemas/schema-response-1.0.0.json src/schema-validator.js tests/schema-validator.test.js package.json && git commit -m "feat: ToolRes schema + schema-validator with ToolReq/ToolRes validation"`

### Task 2: Tool Registry (Node + default-deny gate integration point)

**Files:**
- Create: `src/tool-registry.js`
- Test: `tests/tool-registry.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: `getToolCatalog() -> [{name, category, maturity: "TESTED"|"EXPERIMENTAL", approved: boolean, requiresConfirmation: boolean, description}]`, `isToolApproved(name) -> boolean`, `getTool(name) -> entry|null`, `TOOL_CATALOG` (the raw array). cli.js and ce-bridge consume; catalog must contain exactly the 16 tools named in main.lua's approvedTools (14 approved true, write_resource_value and execute_approved_script approved with requiresConfirmation true); scan_exact_value/scan_integer/scan_float are EXPERIMENTAL (simulation executors — real CE verification pending), the other 12 TESTED.

- [ ] **Step 1: Write the failing test**:
  - getToolCatalog() returns exactly 16 entries
  - getTool("scan_exact_value").maturity === "EXPERIMENTAL"
  - getTool("validate_candidates").maturity === "TESTED" && approved === true
  - getTool("write_resource_value").requiresConfirmation === true
  - isToolApproved("scan_integer") === true; isToolApproved("nonexistent_tool") === false (default-deny)
  - getTool("nonexistent_tool") === null
  - every catalog entry has non-empty description and category
- [ ] **Step 2: Run test to verify it fails** — Expected: FAIL (module missing)
- [ ] **Step 3: Implement** `src/tool-registry.js` exporting the 4 items; keep data and logic in one module
- [ ] **Step 4: Run test to verify it passes** — Expected: PASS
- [ ] **Step 5: Commit** — `git add src/tool-registry.js tests/tool-registry.test.js && git commit -m "feat: tool registry with TESTED/EXPERIMENTAL classification and default-deny"`

### Task 3: Audit Log (JSONL, credential masking)

**Files:**
- Create: `src/audit-log.js`
- Test: `tests/audit-log.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: `createAuditLog(filePath) -> {append(event)}; append({event, requestId, tool, status, detail})` writes one JSON line `{ts, event, requestId, tool, status, detail}` (ts = ISO 8601) and returns the written object; SENSITIVE_KEYS = [apikey, api_key, authorization, token, password, secret, credential, cookie] — values replaced with "[MASKED]" (case-insensitive key match, nested objects/arrays too).

- [ ] **Step 1: Write the failing test** (use a temp file path under tests/tmp):
  - append returns the event object with ts matching ISO format
  - file after two appends has exactly 2 lines, each parseable JSON
  - append with detail containing `{apiKey: "sk-123", nested: {token: "abc"}}` → written line has "[MASKED]" in both places, no "sk-123"/"abc" anywhere in the file
  - append with no optional fields still writes valid JSON line
- [ ] **Step 2: Run test to verify it fails** — Expected: FAIL
- [ ] **Step 3: Implement** `src/audit-log.js` (fs.appendFileSync, recursive mask function)
- [ ] **Step 4: Run test to verify it passes** — Expected: PASS
- [ ] **Step 5: Commit** — `git add src/audit-log.js tests/audit-log.test.js && git commit -m "feat: JSONL audit log with credential masking (SECRETS nonnegotiable)"`

### Task 4: CE 7.7 bridge scaffolding (ce-bridge.js)

**Files:**
- Create: `src/ce-bridge.js`
- Test: `tests/ce-bridge.test.js`

**Interfaces:**
- Consumes: validateToolRequest/validateToolResponse (Task 1), getTool/isToolApproved (Task 2), createAuditLog (Task 3)
- Produces: `createBridge({luaPath?, timeoutMs?}) -> {executeTool(toolName, parameters) -> Promise<ToolRes>}`. Mode detection: if no CE Lua host is available, executors are UNAVAILABLE and executeTool resolves a DENIED ToolRes with error "CE bridge unavailable ([PENDING-LIVE]: requires Cheat Engine 7.7 with main.lua loaded)". Validation: invalid ToolReq-shaped input → FAILED ToolRes with validator errors; unapproved tool → DENIED. timeoutMs default 15000 (spec timeoutSec=15); if the underlying executor exceeds the timeout → FAILED ToolRes "timeout".

- [ ] **Step 1: Write the failing test**:
  - executeTool("nonexistent_tool", {}) resolves DENIED
  - executeTool("write_resource_value", {}) resolves status DENIED (not approved without confirmation flow)
  - executeTool("scan_exact_value", {}) with bridge unavailable resolves FAILED and error contains "PENDING-LIVE"
  - a ToolRes-shaped object that fails schema validation never escapes (bridge validates before returning — tested by injecting a fake transport that returns `{success:true}` with no status → bridge returns FAILED "invalid ToolRes from bridge")
- [ ] **Step 2: Run test to verify it fails** — Expected: FAIL
- [ ] **Step 3: Implement** `src/ce-bridge.js` with injectable transport (constructor param `transport` = async (toolName, parameters) => ToolRes) defaulting to a unavailable-transport stub; audit every executeTool call
- [ ] **Step 4: Run test to verify it passes** — Expected: PASS
- [ ] **Step 5: Commit** — `git add src/ce-bridge.js tests/ce-bridge.test.js && git commit -m "feat: CE 7.7 bridge scaffolding with validation, timeout, audit ([PENDING-LIVE])"`

### Task 5: Lua bug fixes under fengari tests

**Files:**
- Modify: `src/draft-manager.lua` (parseString forward reference, skipWhitespace anchor, string escaping in _serializeJSON, loadFromFile resourceName loss, generateUUID without bit)
- Modify: `src/ai-orchestrator.lua` (define executeTool before use)
- Modify: `src/main.lua` (forward references executeApprovedTool/analyzeResourceFallback/determineRecommendedActions/validateGeneratedScript, undefined log(), undeclared count)
- Create: `tests/lua/` harness + test files
- Modify: `scripts/lua-templates.lua` (align template name to KNOWN_ADDRESS_VALIDATION — the name main.lua and ai-orchestrator already use)

**Interfaces:**
- Consumes: fengari (devDependency) — tests run Lua sources under Node
- Produces: draft-manager.lua exports unchanged API (DraftManager, generateUUID, state constants) but with working JSON round-trip; ai-orchestrator.lua exports a working executeTool; main.lua requires work with a log shim (tests inject a global log before loading main.lua)

- [ ] **Step 1: Write the failing test** `tests/lua/draft-manager.test.js`:
  - load src/draft-manager.lua in fengari; DraftManager exists
  - generateUUID() returns a string matching the UUID pattern, twice, different values
  - round-trip: create a draft table with resourceName containing quotes/backslashes, serialize with DraftManager._serializeJSON, parse with _deserializeJSON, assert equality
  - skipWhitespace: parse JSON string with leading whitespace `\n  {"x":1}` succeeds
  - loadFromFile-style JSON (lowercase resourceName) preserves resourceName after round trip through newDraft
- [ ] **Step 2: Run test to verify it fails** — Expected: FAIL (parseString nil call / whitespace bug / bit.band absent)
- [ ] **Step 3: Fix draft-manager.lua**: declare parseString before parseValue (or forward-declare locals); fix skipWhitespace to `s:match("^%s", i)`; add JSON string escaping (`\\`, `\"`, control chars as \n/\r/\t or \uXXXX) in _serializeJSON; make newDraft read both `resource.ResourceName` and `resource.resourceName`; replace bit.band usage in generateUUID with arithmetic (math.floor(v % 16))
- [ ] **Step 4: Run test to verify it passes** — Expected: PASS
- [ ] **Step 5: Write the failing test** `tests/lua/ai-orchestrator.test.js`: loading ai-orchestrator.lua and calling orchestrateAI with a stub does not error with "attempt to call a nil value (global 'executeTool')" — executeTool must be defined (an exported function that returns a DENIED ToolRes when tool not approved)
- [ ] **Step 6: Run test to verify it fails** — Expected: FAIL with nil-call error
- [ ] **Step 7: Fix ai-orchestrator.lua**: define local executeTool before orchestrateAI; export it
- [ ] **Step 8: Run test to verify it passes** — Expected: PASS
- [ ] **Step 9: Write the failing test** `tests/lua/main-load.test.js`: with a `log` shim and `ce` stub injected as globals, loading src/main.lua runs to completion without error and APP_CONFIG.cheatEngineVersion === "7.7"; the file contains no undeclared-global write of `count` (test asserts loading + calling the affected code path does not set global `count` — check `_G.count == nil` after invoking the template-render path)
- [ ] **Step 10: Run test to verify it fails** — Expected: FAIL (nil calls during load or count global)
- [ ] **Step 11: Fix main.lua**: move the 4 forward-referenced functions above their first use (or convert to forward local declarations `local fn` at top); define local log shim fallback (`local log = log or function() end` — never overwrite an injected global log); declare `local count` in the two template loops
- [ ] **Step 12: Run test to verify it passes** — Expected: PASS
- [ ] **Step 13: Fix scripts/lua-templates.lua**: rename KNOWLEDGE_ADDRESS_VALIDATION → KNOWN_ADDRESS_VALIDATION (grep main.lua/ai-orchestrator.lua for the exact consumed name first; align template to the consumer)
- [ ] **Step 14: Run the full test suite** — `node --test tests/`; Expected: ALL PASS
- [ ] **Step 15: Commit** — `git add -A && git commit -m "fix: Lua forward references, JSON parser bugs, undefined log/count; align template names"`

## Closing Checks

- [ ] Full suite green: `node --test tests/` — Expected: all files PASS
- [ ] No credentials in any test fixture or log output (grep tests/ for sk-, apiKey, token)
- [ ] cli.js still runs: `node src/cli.js --help` — Expected: help text, exit 0
- [ ] package.json runtime deps still only commander; fengari only in devDependencies
