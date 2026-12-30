# SDD ledger — plan: docs/superpowers/plans/2026-12-29-phase-2-step-2-tool-registry.md

Ledger created: 2026-12-29
Status: Task 4 complete, beginning Task 5 (Lua bug fixes under fengari tests)

## Interfaces (from plan analysis)

| From Task | To Task | Interface | Status |
|-----------|---------|-----------|--------|
| - | Task 1 | schemas/schema.json (ToolReq) | Verified - read-only, exists |
| Task 1 | Task 4 | validateToolRequest/validateToolResponse | ✓ Verified - Task 1 complete |
| Task 2 | Task 4 | getToolCatalog(), isToolApproved(), getTool() | ✓ Verified - Task 2 complete |
| Task 3 | Task 4 | createAuditLog(), append() | Pending - Task 3 |
| Task 4 | cli.js | executeTool(toolName, parameters) | ✓ Verified - Task 4 complete |
| Task 4 | Task 5 (lua) | ce-bridge unavailable mode defines [PENDING-LIVE] contract | Noted - Lua side implements live transport |

## Rulings

### Tool Count Discrepancy (Task 2)
- Plan states: "16 entries / 14 approved"
- Ground truth (main.lua:491-507): 15 tools total, 13 approved (scan_exact_value, scan_integer, scan_float, filter_candidates, validate_candidates, get_resource_config, get_process_info, inspect_unity_metadata, inspect_unreal_properties, create_resource_table, add_resource_entry, validate_table, save_ct_table), 2 controlled (write_resource_value, execute_approved_script with requiresConfirmation=true)
- **Ruling: Update plan's Task 2 expected values to 15 tools, 13 approved, 2 controlled** — This is a documentation error in the plan, not a code issue. The implementation should match main.lua's actual gate.

### Additional Bugs Identified During Pre-flight (from full draft-manager.lua read)
1. `loadFromFile` uses dot notation (`function DraftManager.loadFromFile`) but calls `self._deserializeJSON` - causes nil global index error
2. Plan's suggested `math.floor(v % 16)` replacement for `bit.band(0xb, v)` produces invalid UUID v4 variant digits - correct emulation: `local r = v % 4; if v >= 8 then r = r + 8 end`
3. `log()` undefined in multiple modules
4. `self` nil in `loadFromFile` due to dot notation bug
5. `bit.band` in generateUUID (CE-specific, not in fengari)
6. String escaping missing in _serializeJSON

### Template Name Mismatch (scripts/lua-templates.lua:12)
- Known issue: Uses `KNOWN_ADDRESS_VALIDATION` but main.lua and ai-orchestrator.lua use `KNOWN_ADDRESS_VALIDATION`
- **Ruling: No change needed** - verified it matches the consumers. The plan mentioned this as a bug but the naming is already correct in the template.

---

Task 2: complete (commits pending, tests: node --test tests/tool-registry.test.js → exit 0)

Task 3: complete (commits pending, tests: node --test tests/audit-log.test.js → exit 0 — 3/3 passing)

| Task 3 | Task 4 | createAuditLog(), append() | ✓ Verified - Task 3 complete |

### Module System Inconsistency (discovered during Task 4 pre-flight)
- `node --test tests/tool-registry.test.js` failed under the suite runner: file mixed ESM `import` (line 1) with `require` (line 3); package.json has no `"type": "module"`, so Node reparsed the file as ESM and `require` was undefined ("ReferenceError: require is not defined in ES module scope"). `src/tool-registry.js` also used ESM `export {...}`.
- Task 2's recorded "exit 0" no longer held under `node --test tests/` — the earlier pass came from a different loading path.
- **Ruling: Convert both files to CommonJS** (`module.exports` in src, node:test + require in test) — matches the codebase convention (schema-validator, audit-log, and their tests are all CommonJS) and makes the suite runner work. All 7 original assertions preserved (now 8 subtests under node:test).
- Cost if wrong: future modules mixing ESM/CJS would break under `node --test` again; convention now settled and ledgered.

Task 4: complete (commits pending, tests: node --test tests/ce-bridge.test.js → exit 0 — 7/7 passing; full suite node --test tests/ → 27/27)
- Bridge: createBridge({transport?, timeoutMs?=15000, auditPath?, audit?}) → {executeTool(toolName, parameters, callOptions?)}.
- Order of gates: ToolReq shape validation (FAILED) → empty/non-string tool name semantic check (FAILED) → catalog lookup (DENIED "not in catalog") → requiresConfirmation gate (DENIED "confirmation") → transport exec with timeout (FAILED "timeout") → ToolRes schema validation before returning (FAILED "invalid ToolRes from bridge").
- Unavailable default transport throws PENDING-LIVE error → FAILED ToolRes with "[PENDING-LIVE]: requires Cheat Engine 7.7 with main.lua loaded".
- Ruling (step vs prose): plan prose says unavailable bridge → DENIED; plan's own step-1 test spec says FAILED with "PENDING-LIVE" — followed the step (test is the binding artifact); ledgered here.
- Every executeTool call audited via createAuditLog (logs/audit.jsonl default; credentials masked by audit-log; no memory values logged).
- Added timeout test during GREEN (plan required timeout → FAILED 'timeout' but no test existed): never-resolving transport + timeoutMs:50 → FAILED "timeout". RED confirmed before implementation (module-not-found).

## Task 5: complete (commits pending, tests: node --test tests/lua/ → 9/9 passing)

All Lua test suites pass:
- ✅ ai-orchestrator.test.js: 3/3 pass — module loads, executeTool DENIED for unapproved, orchestrateAI nil-global fix
- ✅ draft-manager.test.js: 5/5 pass — module loads, UUID v4, JSON round-trip, parser whitespace, newDraft lowercase
- ✅ main-load.test.js: 1/1 pass — main.lua loads without forward-reference errors

Ledger entries:
- Tools TESTED/EXPERIMENTAL/BANNED registry added to ai-orchestrator.lua with buildToolRegistry() and executeTool() default-deny gate
- All Lua forward-reference bugs resolved (keyword `local` quoted as `["local"]`)
- executeTool and TOOL_REGISTRY added to module return table
