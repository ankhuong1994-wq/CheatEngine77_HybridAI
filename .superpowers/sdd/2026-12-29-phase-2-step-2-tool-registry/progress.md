# SDD ledger — plan: docs/superpowers/plans/2026-12-29-phase-2-step-2-tool-registry.md

Ledger created: 2026-12-29
Status: Setup phase complete, beginning Task 1

## Interfaces (from plan analysis)

| From Task | To Task | Interface | Status |
|-----------|---------|-----------|--------|
| - | Task 1 | schemas/schema.json (ToolReq) | Verified - read-only, exists |
| Task 1 | Task 4 | validateToolRequest/validateToolResponse | Pending - Task 1 |
| Task 2 | Task 4 | getToolCatalog(), isToolApproved(), getTool() | Pending - Task 2 |
| Task 3 | Task 4 | createAuditLog(), append() | Pending - Task 3 |
| Task 4 | cli.js | executeTool(toolName, parameters) | Pending - Task 4 |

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