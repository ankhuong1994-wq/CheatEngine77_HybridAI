# Cheat Engine 7.7 Hybrid AI Table Designer & Builder (Unified Spec)

```xml
<AgentSpec language="en" version="9.2-ai-ready">
  <Meta>
    <Target>Standalone Windows x64 Table Designer -> Cheat Engine 7.7 (.ct)</Target>
    <Scope>Authorized offline single-player only; no anti-cheat/DRM bypass</Scope>
    <Order>Unity Mono -> Unity IL2CPP -> Generic Fallback (Unreal = Phase 3)</Order>
  </Meta>

  <NonNegotiables>
    <Rule id="NO_HALLUCINATION">Never invent CE 7.7 APIs, offsets, AOBs, or test results. Tag every claim [VERIFIED-STATIC] or [PENDING-LIVE].</Rule>
    <Rule id="NO_AI_EXEC">AI only analyzes, ranks, and selects registered read-only tools. Never execute AI-generated Lua/XML.</Rule>
    <Rule id="STATE_GATE">States: UNRESOLVED -> VALUE_MATCHED -> VERIFIED (user-only, bound to PID+StartTime+Exe). Only VERIFIED enters .ct; auto-invalidate on process change.</Rule>
    <Rule id="SAFE_IO">Design/Draft = no AI, no scan. Export = block if 0 VERIFIED, no credentials in .ct/logs. Edit = confirm + revalidate + backup + read-back + Undo.</Rule>
    <Rule id="CLEANUP">Enforce syntaxcheck guard, NULL checks, bounded loops; on DISABLE restore bytes/hooks and free caFree/_G/symbols.</Rule>
    <Rule id="SECRETS">Default-deny permissions; raw memory stays local; Cloud AI requires opt-in preview; mask API keys in UI.</Rule>
  </NonNegotiables>

  <Contracts>
    <DraftJSON>draftId, schemaVersion, tableName, createdAt, updatedAt, resources[resourceId,name,currentValue?,knownAddress?,dataType?,notes?,state,validity], settings</DraftJSON>
    <ToolReq>schemaVersion, requestId, sessionId, tool, parameters (JSON Schema 2020-12)</ToolReq>
    <ToolRes>schemaVersion, requestId, tool, success, status[COMPLETED|PARTIAL|UNRESOLVED|CANCELLED|DENIED|FAILED], result, error</ToolRes>
    <Limits>concurrentScans=1, timeoutSec=15, maxScans=20, maxCandidates=100, maxMeta=100, maxEntries=500, maxIterPerResource=10</Limits>
  </Contracts>

  <ExecutionSteps>
    <Step n="1">Build UI + versioned Draft JSON + ResourceStateMachine + ProcessSessionIdentity.</Step>
    <Step n="2">Build local CE 7.7 bridge + Tool Registry (TESTED auto, EXPERIMENTAL opt-in) + JSON Schema validator + audit log.</Step>
    <Step n="3">Implement Local AI orchestration + Unity Mono discovery + user confirmation queue.</Step>
    <Step n="4">Implement deterministic Lua template generator (hash-checked) + static/XML/ID gate + .ct export &amp; reopen check.</Step>
    <Step n="5">Add read-back editor/Undo, Unity IL2CPP, opt-in Cloud AI, then Unreal.</Step>
  </ExecutionSteps>

  <OutputFormat>
    1. Changed files / unified diffs only (no unchanged boilerplate).
    2. Schema &amp; permission gate summary (1 compact table).
    3. Unimplemented items &amp; [PENDING-LIVE] CE 7.7 verification checklist.
  </OutputFormat>
</AgentSpec>
```

## Core Rules & Gates
* **Token & Diff Discipline:** Không in lại toàn bộ XML/script không đổi; chỉ xuất diff hoặc khối `<CheatEntry>` thay đổi.
* **Safety & Verification:** Kiểm tra XML và tính duy nhất của `<ID>`, bật `if syntaxcheck then return end` trong mọi khối `{$lua}`, tách phạm vi local giữa `[ENABLE]` và `[DISABLE]`, kiểm tra con trỏ `NULL`, và gắn nhãn `[VERIFIED-STATIC]` hoặc `[PENDING-LIVE]`.
* **Lifecycle Gate:** `Preview` (chỉ đọc) -> `Apply` (xác nhận, kiểm tra giới hạn, sao lưu, read-back) -> `Undo` (khôi phục) -> `DISABLE` (khôi phục byte/hook, `caFree`, dọn `_G` và symbols)[cite: 6, 7, 8].
* **Delivery & Scope:** Phân loại read-only và target-changing; tuân thủ cổng xác nhận, định dạng phản hồi tối thiểu và giới hạn phạm vi offline hợp pháp[cite: 7, 8].

## Unified Tooling & Notebook Alignment
* **Core `ce_table_maker_v3` Bridge:** Hợp nhất tầng kiểm tra/điều phối (`main.rs`, `ct_check.py`, `mcp_server.py`, `gui.py`, `hook_maker.lua`) với luồng sinh `.ct` chuẩn XML và kiểm thử vòng đời[cite: 2, 3, 6, 8].
* **Analysis & Runtime Stack:** Kết hợp phân tích tĩnh/metadata (Il2CppDumper/Cpp2IL, dnSpyEx/ILSpyCmd, Capstone/Keystone), runtime/bridge (CE MCP/Lua Bridge, pymem, Frida) và đóng gói `.ct` (`lxml`/`xml.etree.ElementTree`)[cite: 9].
* **Logging & Mindmap Targets:** Ghi nhận tiến trình vào nhật ký chuyên biệt và hợp nhất lỗi/cách khắc phục vào sơ đồ quy trình khi làm việc trên các bảng mục tiêu[cite: 5, 6].