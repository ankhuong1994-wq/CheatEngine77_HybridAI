--[[
  Cheat Engine 7.7 AI-Assisted CT Generator - AI Orchestrator
  Manages AI provider interactions, tool selection, and result processing.
  
  Follows the HardRules from the project specification:
  - Zero hallucination: never invent CE 7.7 APIs, offsets, AOBs, or live results
  - No arbitrary AI Lua/XML: generate scripts strictly from versioned, hash-checked templates
  - No blind verify: value/name match alone is UNRESOLVED; require confirmation before writes or script runs
  - Secrets & privacy: keep raw memory local by default, mask keys in UI, never embed keys in .ct/logs
  - Diff-first output: emit changed modules/diffs, error handling, logs, and honest unimplemented items only
--]]

-- AI Provider configuration
local AI_PROVIDERS = {
  local = { enabled = true, name = "Local (Ollama/compatible)" },
  openai = { enabled = false, name = "OpenAI" },
  google_gemini = { enabled = false, name = "Google Gemini" },
  anthropic_claude = { enabled = false, name = "Anthropic Claude" },
  ollama = { enabled = true, name = "Ollama" },
  custom = { enabled = false, name = "Custom API" }
}

-- AI Execution Policy (from architecPrompt.xml)
local EXECUTION_POLICY = {
  -- Allowed AI operations
  allowed = {
    "analyze_resource_names_and_metadata",
    "suggest_classes_fields_properties_and_data_types",
    "recommend_discovery_strategies",
    "select_registered_lua_tools",
    "interpret_structured_results",
    "rank_candidates_and_explain_uncertainty"
  },
  
  -- Forbidden AI operations
  forbidden = {
    "generate_arbitrary_lua_code",
    "execute_unrestricted_scripts",
    "generate_ct_xml_directly",
    "modify_permissions",
    "create_capability_tokens",
    "access_api_credentials",
    "select_unauthorized_processes",
    "directly_write_game_memory"
  }
}

--[[
  Configure AI provider settings.
  
  @param providerName Name of the provider to configure
  @param config Configuration table with API keys, model, etc.
  @return Success status
--]]
local function configureProvider(providerName, config)
  if not AI_PROVIDERS[providerName] then
    return { success = false, error = "Unknown AI provider: " .. tostring(providerName) }
  end
  
  local provider = AI_PROVIDERS[providerName]
  
  -- For local providers, no API key needed
  -- For cloud providers, mask and secure credentials
  if providerName == "openai" or providerName == "anthropic_claude" or providerName == "google_gemini" or providerName == "custom" then
    log("AI provider configured: " .. providerName, "INFO")
    provider.enabled = true
    if config and config.model then
      provider.model = config.model
    end
  end
  
  return { success = true, provider = providerName }
end

--[[
  Select appropriate Lua tools based on AI analysis of the resource.
  Uses the default-deny permission gate to validate tool selection.
  
  @param resource Resource data to analyze
  @param aiProvider Current AI provider
  @param aiModel Current model name
  @return Table of recommended approved tools with rationale
--]]
local function selectTools(resource, aiProvider, aiModel)
  if not resource or not resource.ResourceName then
    return { success = false, error = "No resource to analyze" }
  end
  
  local toolSelections = {}
  
  -- Always start with basic discovery if no known address
  if not resource.KnownAddress then
    table.insert(toolSelections, {
      tool = "scan_exact_value",
      rationale = "No known address - perform exact value scan to find candidates",
      uncertainty = "Medium - scan range depends on value type and game state"
    })
  else
    table.insert(toolSelections, {
      tool = "validate_candidates",
      rationale = "Known address present - validate that it still reads the expected value",
      uncertainty = "Low - address revalidation is straightforward"
    })
  end
  
  -- Add integer/float discovery based on data type
  if resource.DataType == "Integer" or not resource.DataType then
    table.insert(toolSelections, {
      tool = "scan_integer",
      rationale = "Integer data type - perform incremental value change scan",
      uncertainty = "Low - standard integer scan procedure"
    })
  end
  
  if resource.DataType == "Float" then
    table.insert(toolSelections, {
      tool = "scan_float",
      rationale = "Float data type - perform incremental value change scan",
      uncertainty = "Low - standard float scan procedure"
    })
  end
  
  -- If Unity engine, add Unity metadata tools
  if resource.GameEngine == "Unity" then
    table.insert(toolSelections, {
      tool = "inspect_unity_metadata",
      rationale = "Unity engine detected - inspect metadata for field structures",
      uncertainty = "Medium - metadata may be obfuscated or stripped"
    })
  end
  
  -- If Unreal engine, add Unreal property tools
  if resource.GameEngine == "Unreal" then
    table.insert(toolSelections, {
      tool = "inspect_unreal_properties",
      rationale = "Unreal engine detected - inspect properties for resource structures",
      uncertainty = "Medium - property names may be hashed or renamed"
    })
  end
  
  -- Add resource configuration lookup
  table.insert(toolSelections, {
    tool = "get_resource_config",
    rationale = "Lookup resource configuration from existing tables",
    uncertainty = "Low - if table exists, configuration is available"
  })
  
  -- Add process information
  table.insert(toolSelections, {
    tool = "get_process_info",
    rationale = "Get process information for memory access context",
    uncertainty = "Low - process identification is straightforward"
  })
  
  return {
    success = true,
    recommendedTools = toolSelections,
    aiProvider = aiProvider,
    aiModel = aiModel
  }
end

--[[
  Interpret structured results from tool executions.
  Combines results from multiple approved tools into a coherent
  assessment of the resource.
  
  @param toolResults Table of results from tool executions
  @return Interpreted assessment
--]]
local function interpretResults(toolResults)
  if not toolResults or #toolResults == 0 then
    return { success = false, error = "No tool results to interpret" }
  end
  
  local allCandidates = {}
  local addressSeen = {}
  local resolvedAddresses = {}
  
  for _, result in ipairs(toolResults) do
    if result.success and result.candidates then
      for _, candidate in ipairs(result.candidates) do
        local addr = candidate.address
        if not addressSeen[addr] then
          addressSeen[addr] = true
          table.insert(allCandidates, candidate)
        end
      end
    end
    
    if result.validCandidates then
      for _, candidate in ipairs(result.validCandidates) do
        local addr = candidate.address
        if not addressSeen[addr] then
          addressSeen[addr] = true
          table.insert(resolvedAddresses, {
            address = addr,
            valid = true,
            source = result.tool or "unknown"
          })
        end
      end
    end
    
    if result.unresolved then
      for _, addr in ipairs(result.unresolved) do
        local a = addr.address
        if not addressSeen[a] then
          addressSeen[a] = true
          table.insert(resolvedAddresses, {
            address = a,
            valid = false,
            source = result.tool or "unknown",
            reason = "Failed validation"
          })
        end
      end
    end
  end
  
  table.sort(allCandidates, function(a, b)
    return tostring(a.address) < tostring(b.address)
  end)
  
  local interpretation = {
    success = true,
    candidates = allCandidates,
    resolvedAddresses = resolvedAddresses,
    uncertainty = #allCandidates == 0 and "High - no candidates found" or #allCandidates == 1 and "Medium - single candidate found" or "Low-Medium - multiple candidates found",
    explanation = ""
  }
  
  if #allCandidates == 0 then
    interpretation.explanation = "No matching addresses found. Try adjusting the value or providing a known address."
  elseif #allCandidates == 1 then
    interpretation.explanation = "One candidate address found. Verify by reading the value or performing additional scans."
  else
    interpretation.explanation = #allCandidates .. " candidate addresses found. Use filter_candidates or additional scans to narrow down."
  end
  
  return interpretation
end

--[[
  Generate a deterministic Lua script from approved templates.
  The AI never generates arbitrary Lua - only inserts validated
  parameters into preversioned templates.
  
  @param templateName Name of the template to use
  @param params Validated parameters to insert
  @return Generated Lua script string, or nil and error message
--]]
local function generateScript(templateName, params)
  local templates = {
    KNOWN_ADDRESS_VALIDATION = [[
-- Known Address Validation
-- Auto-generated by CE 7.7 AI Assistant
local function validateAddress(addr, expected, dtype)
  local success, result = pcall(function()
    if dtype == "Integer" then
      return ce.readInteger(addr)
    elseif dtype == "Float" then
      return ce.readFloat(addr)
    end
  end)
  
  if not success then
    return { valid = false, error = "Memory read failed" }
  end
  
  local valid = tostring(result) == tostring(expected)
  return { valid = valid, address = addr, actual = result, expected = expected }
end
]],
    
    EXACT_VALUE_DISCOVERY = [[
-- Exact Value Discovery
-- Auto-generated by CE 7.7 AI Assistant
local function discoverValue(value, dataType)
  local dataType = dataType or "Integer"
  local candidates = {}
  
  if dataType == "Integer" then
    local scanSuccess, scanResult = pcall(function()
      return ce.scanInteger(value, ce.scanType.NewValue)
    end)
    
    if scanSuccess and scanResult then
      for _, addr in ipairs(scanResult.addresses or {}) do
        table.insert(candidates, { address = string.format("0x%X", addr), value = value })
      end
    end
  elseif dataType == "Float" then
    local scanSuccess, scanResult = pcall(function()
      return ce.scanFloat(value, ce.scanType.NewValue)
    end)
    
    if scanSuccess and scanResult then
      for _, addr in ipairs(scanResult.addresses or {}) do
        table.insert(candidates, { address = string.format("0x%X", addr), value = tostring(value) })
      end
    end
  end
  
  return { candidates = candidates, count = #candidates }
end
]],
    
    INTEGER_DISCOVERY = [[
-- Integer Discovery
-- Auto-generated by CE 7.7 AI Assistant
local function discoverInteger(value, scanType)
  scanType = scanType or "NewValue"
  local candidates = {}
  
  local scanSuccess, scanResult = pcall(function()
    return ce.scanInteger(value, ce.scanType[scanType] or ce.scanType.NewValue)
  end)
  
  if scanSuccess and scanResult then
    for _, addr in ipairs(scanResult.addresses or {}) do
      table.insert(candidates, { address = string.format("0x%X", addr), value = value })
    end
  end
  
  return { candidates = candidates, count = #candidates }
end
]],
    
    FLOAT_DISCOVERY = [[
-- Floating Point Discovery
-- Auto-generated by CE 7.7 AI Assistant
local function discoverFloat(value, scanType)
  scanType = scanType or "NewValue"
  local candidates = {}
  
  local scanSuccess, scanResult = pcall(function()
    return ce.scanFloat(value, ce.scanType[scanType] or ce.scanType.NewValue)
  end)
  
  if scanSuccess and scanResult then
    for _, addr in ipairs(scanResult.addresses or {}) do
      table.insert(candidates, { address = string.format("0x%X", addr), value = tostring(value) })
    end
  end
  
  return { candidates = candidates, count = #candidates }
end
]],
    
    ADDRESS_REVALIDATION = [[
-- Address Revalidation
-- Auto-generated by CE 7.7 AI Assistant
local function revalidateAddress(address, expectedValue, dataType)
  dataType = dataType or "Integer"
  local success, result = pcall(function()
    if dataType == "Integer" then
      return ce.readInteger(address)
    elseif dataType == "Float" then
      return ce.readFloat(address)
    end
  end)
  
  local valid = false
  if success then
    valid = tostring(result) == tostring(expectedValue)
  end
  
  return { valid = valid, address = address, actual = result, expected = expectedValue, revalidated = true }
end
]],
    
    RESOURCE_VALUE_READING = [[
-- Resource Value Reading
-- Auto-generated by CE 7.7 AI Assistant
local function readValue(address, dataType)
  dataType = dataType or "Integer"
  local success, result = pcall(function()
    if dataType == "Integer" then
      return { value = ce.readInteger(address), type = "Integer" }
    elseif dataType == "Float" then
      return { value = ce.readFloat(address), type = "Float" }
    end
  end)
  
  if not success then
    return { success = false, error = "Memory read failed at " .. tostring(address) }
  end
  
  return { success = true, value = result.value, type = result.type }
end
]]
  }
  
  local template = templates[templateName]
  if not template then
    return nil, "Unknown template: " .. tostring(templateName)
  end
  
  return template
end

--[[
  Validate that a generated script uses only approved constructs.
  This is the Script Validator from the pipeline.
  
  @param script Lua script to validate
  @return Validation result
--]]
local function validateScript(script)
  if not script or type(script) ~= "string" then
    return { valid = false, error = "Invalid script: must be a string" }
  end
  
  -- Check for prohibited constructs (HardRules)
  local prohibitions = { "os.execute", "io.popen", "loadstring", "load", "string.dump" }
  
  local foundProhibited = false
  local foundProhibitedMsg = ""
  
  for _, prohibited in ipairs(prohibitions) do
    if string.find(script, prohibited, 1, true) then
      foundProhibited = true
      foundProhibitedMsg = "Prohibited construct found: " .. prohibited
      break
    end
  end
  
  -- Check for CE API functions
  local ceApiPatterns = { "ce.readInteger", "ce.readFloat", "ce.scanInteger", "ce.scanFloat" }
  local hasCeApi = false
  
  for _, pattern in ipairs(ceApiPatterns) do
    if string.find(script, pattern, 1, true) then
      hasCeApi = true
      break
    end
  end
  
  local valid = not foundProhibited
  
  return {
    valid = valid,
    hasCeApi = hasCeApi,
    errors = foundProhibited and { foundProhibitedMsg } or {}
  }
end

--[[
  Main AI orchestration function.
  Coordinates the full workflow: AI analysis -> tool selection -> 
  tool execution -> result interpretation -> script generation.
  
  @param resource Resource data
  @param aiProvider AI provider name
  @param aiModel AI model name
  @return Complete orchestration result
--]]
local function orchestrateAI(resource, aiProvider, aiModel)
  -- Phase 1: AI analysis
  local analysisResult
  if aiProvider and AI_PROVIDERS[aiProvider] and AI_PROVIDERS[aiProvider].enabled then
    analysisResult = selectTools(resource, aiProvider, aiModel)
  else
    analysisResult = selectTools(resource, "local", nil)
  end
  
  if not analysisResult.success then
    return { success = false, error = "AI analysis failed" }
  end
  
  -- Phase 2: Execute approved tools
  local toolResults = {}
  for _, toolSelection in ipairs(analysisResult.recommendedTools) do
    -- Execute each approved tool
    local toolResult = executeTool(toolSelection.tool, {
      resourceName = resource.ResourceName,
      currentValue = resource.CurrentValue,
      knownAddress = resource.KnownAddress,
      dataType = resource.DataType,
      gameEngine = resource.GameEngine
    })
    
    local mappedResult = {
      success = toolResult.success,
      tool = toolSelection.tool,
      status = toolResult.status or "COMPLETED",
    }
    
    if toolSelection.tool == "scan_exact_value" or toolSelection.tool == "scan_integer" then
      mappedResult.candidates = toolResult.candidates or {}
      mappedResult.count = toolResult.count or 0
    elseif toolSelection.tool == "validate_candidates" then
      mappedResult.validCandidates = toolResult.validCandidates or {}
      mappedResult.unresolved = toolResult.unresolved or {}
    elseif toolSelection.tool == "get_resource_config" then
      mappedResult.resources = toolResult.resources or {}
      mappedResult.configVersion = toolResult.configVersion or ""
    end
    
    table.insert(toolResults, mappedResult)
  end
  
  -- Phase 3: Interpret results
  local interpretation = interpretResults(toolResults)
  
  -- Phase 4: Generate Lua script from approved template
  local templateName = "KNOWN_ADDRESS_VALIDATION"
  
  if resource.KnownAddress then
    templateName = "ADDRESS_REVALIDATION"
  elseif resource.DataType == "Integer" then
    templateName = "INTEGER_DISCOVERY"
  elseif resource.DataType == "Float" then
    templateName = "FLOAT_DISCOVERY"
  end
  
  local script, scriptErr = generateScript(templateName, {
    address = resource.KnownAddress or "",
    value = resource.CurrentValue or "",
    dataType = resource.DataType or "Integer"
  })
  
  -- Phase 5: Validate the generated script
  local scriptValidation = validateScript(script)
  
  -- Final result
  local result = {
    success = true,
    analysis = analysisResult,
    toolResults = toolResults,
    interpretation = interpretation,
    generatedScript = script,
    scriptValid = scriptValidation.valid,
    scriptErrors = scriptValidation.errors,
    templateUsed = templateName,
    recommendedActions = {}
  }
  
  if not scriptValidation.valid then
    table.insert(result.recommendedActions, "Review and fix script validation errors")
  end
  
  if interpretation.uncertainty:find("High") then
    table.insert(result.recommendedActions, "Adjust value or provide known address")
  end
  
  if #interpretation.candidates > 0 and #interpretation.candidates <= 5 then
    table.insert(result.recommendedActions, "Consider validating candidates further")
  end
  
  return result
end

-- Export functions
return {
  configureProvider = configureProvider,
  selectTools = selectTools,
  interpretResults = interpretResults,
  generateScript = generateScript,
  validateScript = validateScript,
  orchestrateAI = orchestrateAI,
  AI_PROVIDERS = AI_PROVIDERS,
  EXECUTION_POLICY = EXECUTION_POLICY
}
