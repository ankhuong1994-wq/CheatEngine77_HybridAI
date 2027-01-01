# Phase 3: Local AI Analysis, Tool Orchestration, and Structured Results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Local AI analysis, tool selection/orchestration, structured result processing, candidate ranking, and uncertainty explanation for CheatEngine77_HybridAI while strictly adhering to safety policy gates.

**Architecture:** 
- `ai-orchestrator.lua`: Implements the 5-step AI pipeline (`analyze_resource_names_and_metadata` -> `recommend_discovery_strategies` -> `select_registered_lua_tools` -> `interpret_structured_results` -> `rank_candidates_and_explain_uncertainty`), default-deny permission gates, state gate checks, and candidate scoring.
- `src/ce-bridge.js` & `src/schema-validator.js`: Provide the Node.js tool runner interface that receives `ToolReq` JSON objects, validates them against Draft 2020-12 schemas (`schemas/schema.json`), executes authorized Lua tools through the CE 7.7 bridge, validates output against `schemas/schema-response-1.0.0.json`, and records audited actions via `src/audit-log.js`.
- `src/cli.js`: Exposes AI orchestration capabilities to the command-line workflow (`orchestrate` command).

**Tech Stack:** Node.js (CommonJS, `node:test` runner), Lua 5.3 (Fengari compatibility), Commander.js, JSON Schema Draft 2020-12.

**Spec:** `CheatEngine77_HybridAI_architecPrompt.xml` (Phase 3 Specification).

## Global Constraints

- **NO_HALLUCINATION**: Ranks and uncertainty explanations must strictly derive from validated tool execution outputs and memory scan evidence.
- **STATE_GATE**: Tool execution is strictly denied unless CE process is attached (`processAttached == true`) and target draft exists.
- **SAFE_IO**: Forbidden operations (`generate_arbitrary_lua_code`, `execute_unrestricted_scripts`, `generate_ct_xml_directly`, `directly_write_game_memory`) must be blocked at both Lua and Node.js layers.
- **DEFAULT_DENY**: Unregistered or `BANNED` tools must be rejected with status `DENIED`.
- **SECRETS Policy**: No API keys, credentials, or personal environment values may appear in audit logs or prompt outputs.

## Review Focus

1. **Attempting execution when process is detached**: Must return `STATE_GATE_ERROR` or status `DENIED` without invoking CE API.
2. **AI selecting a BANNED or unregistered tool**: Permission gate must deny request immediately with status `DENIED` and message "Tool is BANNED or unregistered".
3. **Invalid ToolReq JSON schema payload**: Validator must catch schema mismatch before bridge invocation and return status `FAILED`.
4. **Empty or unparseable tool execution response**: Result interpreter must handle empty results gracefully, assign 0.0 confidence, and set status to `UNRESOLVED`.
5. **Secrets or sensitive tokens in tool parameters**: Audit logger must sanitize/mask parameters before writing to disk.

---

### Task 1: Provider Configuration, State Gate & Permission Enforcement in `ai-orchestrator.lua`

**Files:**
- Modify: `src/ai-orchestrator.lua`
- Test: `tests/lua/ai-orchestrator-gates.test.js`

**Interfaces:**
- Consumes: `TOOL_REGISTRY` classification table (`TESTED`, `EXPERIMENTAL`, `BANNED`) from Phase 2 Step 2.
- Produces: 
  - `AIOrchestrator.configureProvider(name, config) -> boolean`
  - `AIOrchestrator.checkStateGate(sessionState) -> boolean, string`
  - `AIOrchestrator.isToolPermitted(toolName, classification, options) -> boolean, string`

- [ ] **Step 1: Write failing test for provider config, state gate, and permission gate**

```javascript
// tests/lua/ai-orchestrator-gates.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fengari = require('fengari');
const { lua, lauxlib, lualib } = fengari;

function createLuaState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

test('AIOrchestrator - checkStateGate rejects unattached process', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local ok, err = orchestrator.checkStateGate({ processAttached = false, draftId = "d123" })
    assert(ok == false, "Should fail when process not attached")
    assert(err:find("Process not attached"), "Error should mention process")
  `);
});

test('AIOrchestrator - isToolPermitted rejects BANNED and unregistered tools', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local ok1, reason1 = orchestrator.isToolPermitted("WRITE_MEMORY_DIRECT")
    assert(ok1 == false, "BANNED tool should be rejected")
    
    local ok2, reason2 = orchestrator.isToolPermitted("UNKNOWN_TOOL")
    assert(ok2 == false, "Unregistered tool should be rejected")

    local ok3, reason3 = orchestrator.isToolPermitted("EXACT_VALUE_SCAN")
    assert(ok3 == true, "TESTED tool should be permitted")
  `);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lua/ai-orchestrator-gates.test.js`
Expected: FAIL with missing functions or assertion failures.

- [ ] **Step 3: Implement Provider Config, State Gate, and Permission Gate in `src/ai-orchestrator.lua`**

Implement `checkStateGate(sessionState)` checking `sessionState.processAttached` and `sessionState.draftId`, and `isToolPermitted(toolName, options)` verifying tool presence in `TOOL_REGISTRY` and checking status is not `BANNED`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lua/ai-orchestrator-gates.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ai-orchestrator.lua tests/lua/ai-orchestrator-gates.test.js
git commit -m "feat(ai-orchestrator): implement provider config, state gate, and permission checks"
```

---

### Task 2: Resource Analysis, Strategy Recommendation & Tool Selection (`ai-orchestrator.lua`)

**Files:**
- Modify: `src/ai-orchestrator.lua`
- Test: `tests/lua/ai-orchestrator-analysis.test.js`

**Interfaces:**
- Consumes: Resource name (e.g. "Health", "Gold"), metadata, `TOOL_REGISTRY`.
- Produces:
  - `AIOrchestrator.analyzeResource(resourceName, metadata) -> object` (table containing `suggestedType`, `description`, `category`)
  - `AIOrchestrator.recommendStrategies(analysis) -> table` (list of strategy names e.g. `{"EXACT_VALUE_SCAN", "INCREASED_VALUE_SCAN"}`)
  - `AIOrchestrator.selectTools(analysis, availableTools) -> table` (list of ToolReq specifications)

- [ ] **Step 1: Write failing test for resource analysis and tool selection**

```javascript
// tests/lua/ai-orchestrator-analysis.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fengari = require('fengari');
const { lua, lauxlib, lualib } = fengari;

function createLuaState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

test('AIOrchestrator - analyzeResource classifies health and currency', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local res1 = orchestrator.analyzeResource("PlayerHealth", { initialValue = 100 })
    assert(res1.suggestedType == "4-Byte Integer" or res1.suggestedType == "Float", "Health should suggest Int or Float")
    assert(res1.category == "STATUS_VALUE", "Health should be STATUS_VALUE")

    local res2 = orchestrator.analyzeResource("GoldCoins", { initialValue = 5000 })
    assert(res2.suggestedType == "4-Byte Integer", "Gold should suggest 4-Byte Integer")
    assert(res2.category == "CURRENCY", "Gold should be CURRENCY")
  `);
});

test('AIOrchestrator - selectTools generates valid ToolReq definitions', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local analysis = { resourceName = "Health", suggestedType = "4-Byte Integer", initialValue = 100 }
    local reqs = orchestrator.selectTools(analysis)
    assert(#reqs > 0, "Should select at least one tool")
    assert(reqs[1].tool == "EXACT_VALUE_SCAN", "First tool should be EXACT_VALUE_SCAN")
    assert(reqs[1].parameters.value == 100, "Parameter value should match initial value")
  `);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lua/ai-orchestrator-analysis.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement `analyzeResource`, `recommendStrategies`, and `selectTools` in `src/ai-orchestrator.lua`**

Map keywords (Health, MP, Mana, Gold, Coins, Ammo, Speed) to standard types (4-Byte Integer, Float, Double) and build tool selection rules targeting approved tools from `TOOL_REGISTRY`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lua/ai-orchestrator-analysis.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ai-orchestrator.lua tests/lua/ai-orchestrator-analysis.test.js
git commit -m "feat(ai-orchestrator): implement resource analysis and tool selection logic"
```

---

### Task 3: Tool Execution Bridge & Response Validation (`src/ce-bridge.js` & `src/schema-validator.js`)

**Files:**
- Modify: `src/ce-bridge.js`
- Modify: `src/schema-validator.js`
- Modify: `src/audit-log.js`
- Test: `tests/ce-bridge-ai.test.js`

**Interfaces:**
- Consumes: ToolReq JSON string or object.
- Produces:
  - `CEBridge.executeAIToolRequest(toolReq) -> ToolRes`
  - Validates `toolReq` using `schema-validator.js` (`schemas/schema.json`)
  - Validates `toolRes` using `schema-validator.js` (`schemas/schema-response-1.0.0.json`)
  - Audits execution via `audit-log.js` with parameter masking.

- [ ] **Step 1: Write failing test for ToolReq validation and execution bridge**

```javascript
// tests/ce-bridge-ai.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { executeAIToolRequest } = require('../src/ce-bridge');

test('CEBridge - executeAIToolRequest validates request schema and returns valid ToolRes', async () => {
  const validReq = {
    schemaVersion: "1.0.0",
    requestId: "req-001",
    sessionId: "sess-001",
    tool: "EXACT_VALUE_SCAN",
    parameters: {
      value: 100,
      valueType: "4-Byte Integer"
    }
  };

  const res = await executeAIToolRequest(validReq, { simulated: true });
  assert.equal(res.schemaVersion, "1.0.0");
  assert.equal(res.requestId, "req-001");
  assert.equal(res.status, "COMPLETED");
  assert.ok(Array.isArray(res.results.candidates));
});

test('CEBridge - executeAIToolRequest rejects invalid ToolReq', async () => {
  const invalidReq = {
    schemaVersion: "1.0.0",
    // missing requestId
    tool: "EXACT_VALUE_SCAN"
  };

  const res = await executeAIToolRequest(invalidReq, { simulated: true });
  assert.equal(res.status, "FAILED");
  assert.ok(res.error.message.includes("schema"));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ce-bridge-ai.test.js`
Expected: FAIL (`executeAIToolRequest` undefined or not implemented).

- [ ] **Step 3: Implement `executeAIToolRequest` in `src/ce-bridge.js`**

Validate input against request schema, check tool against registry, execute simulated or real Lua command, validate response against response schema, log audit record via `audit-log.js`, and return response.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/ce-bridge-ai.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ce-bridge.js src/schema-validator.js src/audit-log.js tests/ce-bridge-ai.test.js
git commit -m "feat(ce-bridge): add executeAIToolRequest with JSON Schema validation and audit logging"
```

---

### Task 4: Structured Result Interpretation, Candidate Ranking & Uncertainty Explanation (`ai-orchestrator.lua`)

**Files:**
- Modify: `src/ai-orchestrator.lua`
- Test: `tests/lua/ai-orchestrator-ranking.test.js`

**Interfaces:**
- Consumes: Tool execution response (`ToolRes` structure).
- Produces:
  - `AIOrchestrator.interpretResults(toolRes) -> table` (parsed results summary)
  - `AIOrchestrator.rankCandidates(interpretedData) -> table` (ranked candidates with confidence scores 0.0 - 1.0)
  - `AIOrchestrator.explainUncertainty(rankedCandidates) -> string` (human readable explanation of uncertainty)

- [ ] **Step 1: Write failing test for result interpretation, candidate ranking, and uncertainty explanation**

```javascript
// tests/lua/ai-orchestrator-ranking.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fengari = require('fengari');
const { lua, lauxlib, lualib } = fengari;

function createLuaState() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  return L;
}

test('AIOrchestrator - rankCandidates assigns confidence scores and sorts candidates', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local candidates = {
      { address = "0x00401000", value = 100, isStatic = true, pointerChain = {"base+0x10", "0x20"} },
      { address = "0x07B23040", value = 100, isStatic = false }
    }
    
    local ranked = orchestrator.rankCandidates(candidates)
    assert(#ranked == 2, "Should rank 2 candidates")
    assert(ranked[1].address == "0x00401000", "Static address with pointer chain should rank highest")
    assert(ranked[1].confidence > ranked[2].confidence, "Static address should have higher confidence")
  `);
});

test('AIOrchestrator - explainUncertainty generates descriptive text based on candidates', () => {
  const L = createLuaState();
  lauxlib.luaL_dostring(L, `
    local orchestrator = require("src/ai-orchestrator")
    local singleStatic = { { address = "0x00401000", confidence = 0.95, isStatic = true } }
    local explanation1 = orchestrator.explainUncertainty(singleStatic)
    assert(explanation1:find("High confidence"), "Single static address should yield high confidence explanation")

    local multiDynamic = {
      { address = "0x07B23040", confidence = 0.40, isStatic = false },
      { address = "0x07B23080", confidence = 0.40, isStatic = false }
    }
    local explanation2 = orchestrator.explainUncertainty(multiDynamic)
    assert(explanation2:find("Multiple dynamic addresses") or explanation2:find("Uncertainty"), "Multiple dynamic addresses should explain uncertainty")
  `);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lua/ai-orchestrator-ranking.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement `interpretResults`, `rankCandidates`, and `explainUncertainty` in `src/ai-orchestrator.lua`**

Compute candidate score factors (static base address +0.4, pointer chain resolved +0.3, value stability +0.2, aligned offset +0.1) and produce structured explanation.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lua/ai-orchestrator-ranking.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ai-orchestrator.lua tests/lua/ai-orchestrator-ranking.test.js
git commit -m "feat(ai-orchestrator): implement candidate ranking and uncertainty explanation"
```

---

### Task 5: End-to-End AI Orchestration & CLI Command Integration (`src/cli.js` & `src/main.lua`)

**Files:**
- Modify: `src/cli.js`
- Modify: `src/main.lua`
- Test: `tests/e2e-ai-orchestration.test.js`

**Interfaces:**
- Consumes: CLI options `--ai`, `--draft <id>`, `--resource <name>`, `--value <val>`.
- Produces: Complete execution flow from analysis -> strategy -> tool execution -> ranking -> draft candidate updates.

- [ ] **Step 1: Write failing E2E test for CLI orchestrate command**

```javascript
// tests/e2e-ai-orchestration.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

test('CLI - orchestrate command executes AI workflow and updates draft', () => {
  // Initialize draft first
  const initCmd = `node src/cli.js init "Mana" --value 50 --address 0x00402000`;
  const initOutput = execSync(initCmd, { encoding: 'utf8' });
  const match = initOutput.match(/Draft created: ([a-f0-9\-]+)/);
  assert.ok(match, "Draft should be created");
  const draftId = match[1];

  // Run AI orchestration
  const orchCmd = `node src/cli.js orchestrate ${draftId} --simulated`;
  const orchOutput = execSync(orchCmd, { encoding: 'utf8' });
  assert.ok(orchOutput.includes("AI Orchestration Completed"), "Output should confirm completion");
  assert.ok(orchOutput.includes("Ranked Candidates"), "Output should contain candidate ranking");

  // Verify draft updated
  const draftPath = path.join(process.cwd(), 'drafts', `${draftId}.json`);
  const draftData = JSON.parse(fs.readFileSync(draftPath, 'utf8'));
  assert.ok(draftData.candidates.length > 0, "Draft should have populated candidates");
  assert.ok(draftData.aiAnalysis, "Draft should store AI analysis metadata");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/e2e-ai-orchestration.test.js`
Expected: FAIL (`orchestrate` command missing or failing).

- [ ] **Step 3: Implement `orchestrate` command in `src/cli.js` and connect to `main.lua` / `ai-orchestrator.lua`**

Add Commander command `orchestrate <draftId>` with options `--simulated`, `--resource`, `--value`. Call `executeAIToolRequest` / `AIOrchestrator` methods to run the 5-step pipeline and update draft file.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/e2e-ai-orchestration.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/cli.js src/main.lua tests/e2e-ai-orchestration.test.js
git commit -m "feat(cli): add AI orchestrate command integrating 5-step analysis pipeline"
```

---

## Verification Plan

### Automated Tests
Run full Node.js test suite to verify zero regressions across all Phase 1, Phase 2, and Phase 3 tests:
```bash
node --test tests/**/*.test.js
```
Expected: All tests pass (including unit tests, lua compatibility tests, schema validator tests, and E2E orchestration tests).

### Manual Verification
Execute CLI commands to manually inspect AI output formatting and candidate ranking:
1. `node src/cli.js init "Stamina" --value 100 --address 0x00403000`
2. `node src/cli.js orchestrate <draftId> --simulated`
3. `node src/cli.js show <draftId>`
4. `node src/cli.js export <draftId> --path stamina_cheat.ct`
