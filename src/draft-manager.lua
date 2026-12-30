-- Draft Manager Module
-- Cheat Engine 7.7 AI-Assisted CT Generator
-- Manages versioned draft persistence, resource status tracking, and execution history

local DraftManager = {}
DraftManager.__index = DraftManager

-- Resource state machine constants
DraftManager.STATE_UNRESOLVED = "UNRESOLVED"
DraftManager.STATE_VALUE_MATCHED = "VALUE_MATCHED"
DraftManager.STATE_VERIFIED = "VERIFIED"

-- Draft status constants
DraftManager.DRAFT_PENDING = "PENDING"
DraftManager.DRAFT_CONFIRMED = "CONFIRMED"
DraftManager.DRAFT_EXPORTED = "EXPORTED"

-- Generate UUID v4
local function generateUUID()
  local template = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx"
  return string.gsub(template, "[xy]", function(c)
    if c == "x" then
      return string.format("%x", math.random(0, 15))
    else
      local v = math.random(8, 11) -- variant bits: 8, 9, 10, 11 -> hex 8, 9, a, b
      return string.format("%x", v)
    end
  end)
end

-- Create new draft
function DraftManager.newDraft(resource, initialStatus)
  local draft = {
    id = generateUUID(),
    resourceName = resource.ResourceName or resource.resourceName or "Unknown",
    resourceAddress = resource.ResourceAddress or resource.resourceAddress
      or resource.KnownAddress or "",
    currentValue = resource.CurrentValue or 0,
    dataType = resource.DataType or "Integer",
    gameEngine = resource.GameEngine or "",
    createdAt = os.date("!%Y-%m-%dT%H:%M:%SZ"),
    updatedAt = os.date("!%Y-%m-%dT%H:%M:%SZ"),
    status = initialStatus or DraftManager.DRAFT_PENDING,
    resourceStatus = DraftManager.STATE_UNRESOLVED,
    toolHistory = {},
    candidateCount = 0,
    candidates = {},
    confirmedCandidates = {},
    metadata = {
      version = "1.0.0",
      schemaVersion = "2020-12"
    }
  }
  setmetatable(draft, DraftManager)
  return draft
end

-- Add tool execution to history
function DraftManager:addToolExecution(toolName, params, result, timestamp)
  local execution = {
    id = generateUUID(),
    tool = toolName,
    params = params or {},
    result = result,
    timestamp = timestamp or os.date("!%Y-%m-%dT%H:%M:%SZ"),
    status = result and result.success and "COMPLETED" or "FAILED"
  }
  table.insert(self.toolHistory, execution)
  self.updatedAt = os.date("!%Y-%m-%dT%H:%M:%SZ")
  return execution
end

-- Update resource status through state machine
function DraftManager:updateResourceStatus(newStatus, reason)
  local validTransitions = {
    [DraftManager.STATE_UNRESOLVED] = {DraftManager.STATE_VALUE_MATCHED, DraftManager.STATE_VERIFIED},
    [DraftManager.STATE_VALUE_MATCHED] = {DraftManager.STATE_VERIFIED, DraftManager.STATE_UNRESOLVED},
    [DraftManager.STATE_VERIFIED] = {DraftManager.STATE_UNRESOLVED}
  }
  
  local allowed = validTransitions[self.resourceStatus] or {}
  local isValidTransition = false
  for _, status in ipairs(allowed) do
    if status == newStatus then
      isValidTransition = true
      break
    end
  end
  
  if newStatus ~= self.resourceStatus and not isValidTransition then
    -- Log invalid transition, but allow it for flexibility
    log("Invalid status transition: " .. self.resourceStatus .. " -> " .. newStatus, "WARN")
  end
  
  local oldStatus = self.resourceStatus
  self.resourceStatus = newStatus
  self.status = newStatus
  self.updatedAt = os.date("!%Y-%m-%dT%H:%M:%SZ")
  
  if reason then
    self.statusReason = reason
  end
  
  log("Resource status updated: " .. oldStatus .. " -> " .. newStatus .. " (" .. (reason or "no reason") .. ")", "INFO")
end

-- Add candidates from discovery
function DraftManager:setCandidates(candidates)
  self.candidates = {}
  self.confirmedCandidates = {}
  self.candidateCount = 0
  
  if candidates then
    for _, candidate in ipairs(candidates) do
      local c = {
        address = candidate.address or candidate.addr or "",
        value = candidate.value or 0,
        score = candidate.score or 0,
        metadata = candidate.metadata or {}
      }
      table.insert(self.candidates, c)
      self.candidateCount = self.candidateCount + 1
    end
  end
  
  self.updatedAt = os.date("!%Y-%m-%dT%H:%M:%SZ")
end

-- Confirm specific candidates
function DraftManager:confirmCandidates(candidateAddresses)
  for _, addr in ipairs(candidateAddresses) do
    for _, candidate in ipairs(self.candidates) do
      if candidate.address == addr and not self.confirmedCandidates[addr] then
        local copy = { address = candidate.address, value = candidate.value, score = candidate.score }
        self.confirmedCandidates[addr] = copy
      end
    end
  end
  self.updatedAt = os.date("!%Y-%m-%dT%H:%M:%SZ")
end

-- Export draft to JSON
function DraftManager:exportJSON()
  local json = {
    id = self.id,
    resourceName = self.resourceName,
    resourceAddress = self.resourceAddress,
    currentValue = self.currentValue,
    dataType = self.dataType,
    gameEngine = self.gameEngine,
    createdAt = self.createdAt,
    updatedAt = self.updatedAt,
    status = self.status,
    resourceStatus = self.resourceStatus,
    candidateCount = self.candidateCount,
    candidates = self.candidates,
    confirmedCandidates = self.confirmedCandidates,
    toolHistory = self.toolHistory,
    metadata = self.metadata
  }
  
  if self.statusReason then
    json.statusReason = self.statusReason
  end
  
  return json
end

-- Save draft to file (JSON format)
function DraftManager:saveToFile(filePath)
  local json = self:exportJSON()
  local jsonStr = self._serializeJSON(json)
  
  local file = io.open(filePath, "w")
  if not file then
    return { success = false, error = "Cannot open file for writing: " .. tostring(filePath) }
  end
  
  file:write(jsonStr)
  file:close()
  
  log("Draft saved to: " .. tostring(filePath), "INFO")
  return { success = true, path = filePath }
end

-- Load draft from file
function DraftManager.loadFromFile(filePath)
  local file = io.open(filePath, "r")
  if not file then
    return nil, "Cannot open file: " .. tostring(filePath)
  end
  
  local content = file:read("*all")
  file:close()
  
  local ok, data = pcall(self._deserializeJSON, content)
  if not ok then
    return nil, "Parse error: " .. tostring(data)
  end
  
  local draft = DraftManager.newDraft(data)
  draft.id = data.id or generateUUID()
  draft.createdAt = data.createdAt or os.date("!%Y-%m-%dT%H:%M:%SZ")
  draft.updatedAt = data.updatedAt or draft.createdAt
  draft.status = data.status or DraftManager.DRAFT_PENDING
  draft.resourceStatus = data.resourceStatus or DraftManager.STATE_UNRESOLVED
  draft.candidates = data.candidates or {}
  draft.confirmedCandidates = data.confirmedCandidates or {}
  draft.candidateCount = data.candidateCount or #draft.candidates
  draft.toolHistory = data.toolHistory or {}
  
  return draft
end

-- Serialize JSON (simple implementation)
function DraftManager._serializeJSON(obj)
  if type(obj) == "table" then
    local isArray = true
    local maxIndex = 0
    for k, v in pairs(obj) do
      if type(k) ~= "number" then
        isArray = false
      elseif k > maxIndex then
        maxIndex = k
      end
    end
    if maxIndex > 0 and maxIndex ~= #obj then
      isArray = false
    end
    
    if isArray then
      local items = {}
      for i = 1, maxIndex do
        table.insert(items, DraftManager._serializeJSON(obj[i]))
      end
      return "[" .. table.concat(items, ",") .. "]"
    else
      local items = {}
      for k, v in pairs(obj) do
        table.insert(items, "\"" .. tostring(k) .. "\":" .. DraftManager._serializeJSON(v))
      end
      return "{" .. table.concat(items, ",") .. "}"
    end
  elseif type(obj) == "string" then
    -- Escape special characters for JSON string
    local escaped = obj:gsub('\\', '\\\\')
    escaped = escaped:gsub('"', '\\"')
    escaped = escaped:gsub('\n', '\\n')
    escaped = escaped:gsub('\r', '\\r')
    escaped = escaped:gsub('\t', '\\t')
    return "\"" .. escaped .. "\""
  elseif type(obj) == "number" then
    return tostring(obj)
  elseif type(obj) == "boolean" then
    return obj and "true" or "false"
  elseif obj == nil then
    return "null"
  else
    return "null"
  end
end

-- Deserialize JSON (simple implementation)
function DraftManager._deserializeJSON(str)
  local parseValue, parseString

  local function skipWhitespace(s, i)
    while i <= #s and s:match("^%s", i) do
      i = i + 1
    end
    return i
  end

  parseString = function(s, i)
    if s:sub(i, i) ~= '"' then return nil, i end
    local result = ""
    i = i + 1
    while i <= #s do
      local c = s:sub(i, i)
      if c == '"' then
        return result, i + 1
      elseif c == "\\" and i + 1 <= #s then
        local nextC = s:sub(i+1, i+1)
        if nextC == "n" then result = result .. "\n"
        elseif nextC == "t" then result = result .. "\t"
        elseif nextC == "r" then result = result .. "\r"
        elseif nextC == "\\" then result = result .. "\\"
        elseif nextC == '"' then result = result .. '"'
        else result = result .. nextC
        end
        i = i + 2
      else
        result = result .. c
        i = i + 1
      end
    end
    return result, i
  end

  parseValue = function(s, i)
    i = skipWhitespace(s, i)
    if i > #s then return nil, i end

    local c = s:sub(i, i)

    if c == "{" then
      local obj = {}
      i = i + 1
      i = skipWhitespace(s, i)
      if s:sub(i, i) == "}" then
        return obj, i + 1
      end

      while i <= #s do
        i = skipWhitespace(s, i)
        if s:sub(i, i) == '"' then
          local key, newI = parseString(s, i)
          i = newI
          i = skipWhitespace(s, i)
          if s:sub(i, i) == ":" then i = i + 1 end
          local val, newI = parseValue(s, i)
          obj[key] = val
          i = newI
          i = skipWhitespace(s, i)
          if s:sub(i, i) == "}" then
            return obj, i + 1
          elseif s:sub(i, i) == "," then
            i = i + 1
          end
        else
          break
        end
      end
      return obj, i
    elseif c == "[" then
      local arr = {}
      i = i + 1
      i = skipWhitespace(s, i)
      if s:sub(i, i) == "]" then
        return arr, i + 1
      end

      local idx = 1
      while i <= #s do
        local val, newI = parseValue(s, i)
        arr[idx] = val
        idx = idx + 1
        i = newI
        i = skipWhitespace(s, i)
        if s:sub(i, i) == "]" then
          return arr, i + 1
        elseif s:sub(i, i) == "," then
          i = i + 1
        end
      end
      return arr, i
    elseif c == '"' then
      return parseString(s, i)
    elseif c == "t" then
      if s:sub(i, i+3) == "true" then
        return true, i + 4
      end
    elseif c == "f" then
      if s:sub(i, i+4) == "false" then
        return false, i + 5
      end
    elseif c == "n" then
      if s:sub(i, i+3) == "null" then
        return nil, i + 4
      end
    else
      local numStr = s:match("^-?%d*%.?%d+", i)
      if numStr and #numStr > 0 then
        return tonumber(numStr), i + #numStr
      end
      return nil, i + 1
    end
  end

  local result, finalI = parseValue(str, 1)
  return result
end

-- Get draft summary
function DraftManager:getSummary()
  return {
    id = self.id,
    resourceName = self.resourceName,
    status = self.status,
    resourceStatus = self.resourceStatus,
    candidateCount = self.candidateCount,
    createdAt = self.createdAt,
    updatedAt = self.updatedAt
  }
end

-- Export module
return {
  DraftManager = DraftManager,
  generateUUID = generateUUID,
  STATE_UNRESOLVED = DraftManager.STATE_UNRESOLVED,
  STATE_VALUE_MATCHED = DraftManager.STATE_VALUE_MATCHED,
  STATE_VERIFIED = DraftManager.STATE_VERIFIED,
  DRAFT_PENDING = DraftManager.DRAFT_PENDING,
  DRAFT_CONFIRMED = DraftManager.DRAFT_CONFIRMED,
  DRAFT_EXPORTED = DraftManager.DRAFT_EXPORTED
}
