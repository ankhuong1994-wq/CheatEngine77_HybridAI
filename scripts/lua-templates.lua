--[[
  Predefined Lua discovery templates for Cheat Engine 7.7.
  These templates are versioned, hash-checked, and used by the
  DeterministicScriptGenerator to produce embedded Lua scripts.
  NEVER modify these templates at runtime; any change requires
  a new version hash.
--]]

-- Known Address Validation Template
-- Validates that a known address still reads the expected value
-- Used for address revalidation after game restarts
KNOWLEDGE_ADDRESS_VALIDATION = [[
--[[
  Known Address Validation Script
  Purpose: Verify that a known memory address still contains the expected value
  Inputs (from CE .ct table):
    - address: Memory address as hex string
    - expectedValue: Expected value as hex string
    - dataType: Data type (Integer, Float, etc.)
--]]
function validateKnownAddress(params)
  local addr = params.address
  local expected = params.expectedValue
  local dtype = params.dataType or "Integer"

  -- Read memory at the address
  local success, result = pcall(function()
    if dtype == "Integer" then
      return ce.readInteger(addr)
    elseif dtype == "Float" then
      return ce.readFloat(addr)
    elseif dtype == "Binary" then
      return ce.readByteArray(addr, 4)
    else
      return ce.readInteger(addr)
    end
  end)

  if not success then
    return { valid = false, error = "Failed to read memory at " .. tostring(addr) }
  end

  -- Compare with expected value
  local resultHex = string.format("%X", result)
  local valid = tostring(result) == tostring(expected) or resultHex == string.upper(expected)

  return {
    valid = valid,
    address = addr,
    actualValue = result,
    expectedValue = expected,
    dataType = dtype
  }
end

-- Return the validation function for CE to embed
return { validate = validateKnownAddress }
]]

-- Exact Value Discovery Template
-- Performs an exact value scan for a given value
EXACT_VALUE_DISCOVERY = [[
--[[
  Exact Value Discovery Script
  Purpose: Scan for all addresses containing an exact value
  Inputs:
    - value: The value to search for
    - dataType: Type of value (Integer, Float, String, Binary)
--]]
function discoverExactValue(params)
  local value = params.value
  local dataType = params.dataType or "Integer"

  -- Perform exact value scan
  local scanSuccess, scanResult = pcall(function()
    if dataType == "Integer" then
      return ce.scanInteger(value, ce.scanType.NewValue)
    elseif dataType == "Float" then
      return ce.scanFloat(value, ce.scanType.NewValue)
    elseif dataType == "String" then
      return ce.scanString(value)
    elseif dataType == "Binary" then
      return ce.scanBinary(value)
    else
      return ce.scanInteger(value, ce.scanType.NewValue)
    end
  end)

  if not scanSuccess then
    return { candidates = {}, count = 0, error = "Scan failed" }
  end

  -- Process candidates
  local candidates = {}
  local addresses = scanResult.addresses or {}

  for _, addr in ipairs(addresses) do
    table.insert(candidates, {
      address = string.format("0x%X", addr),
      description = "Exact value match for " .. tostring(value)
    })
  end

  return {
    candidates = candidates,
    count = #candidates
  }
end

-- Return the discovery function for CE to embed
return { discover = discoverExactValue }
]]

-- Integer Discovery Template
-- Performs incremental integer scans (increased/decreased value)
INTEGER_DISCOVERY = [[
--[[
  Integer Discovery Script
  Purpose: Scan for integer values that have changed (increased or decreased)
  Inputs:
    - value: Current known value
    - scanType: "IncreasedValue" or "DecreasedValue"
--]]
function discoverInteger(params)
  local value = params.value
  local scanType = params.scanType or "IncreasedValue"

  -- Perform incremental scan
  local scanSuccess, scanResult = pcall(function()
    if scanType == "IncreasedValue" then
      return ce.scanInteger(value, ce.scanType.IncreasedValue)
    elseif scanType == "DecreasedValue" then
      return ce.scanInteger(value, ce.scanType.DecreasedValue)
    else
      return ce.scanInteger(value, ce.scanType.IncreasedValue)
    end
  end)

  if not scanSuccess then
    return { candidates = {}, count = 0, error = "Scan failed" }
  end

  -- Process candidates
  local candidates = {}
  local addresses = scanResult.addresses or {}

  for _, addr in ipairs(addresses) do
    table.insert(candidates, {
      address = string.format("0x%X", addr),
      description = "Integer value " .. scanType .. " match for " .. tostring(value)
    })
  end

  return {
    candidates = candidates,
    count = #candidates
  }
end

-- Return the discovery function for CE to embed
return { discover = discoverInteger }
]]

-- Floating Point Discovery Template
-- Performs incremental float scans
FLOAT_DISCOVERY = [[
--[[
  Floating Point Discovery Script
  Purpose: Scan for floating point values that have changed
  Inputs:
    - value: Current known float value
    - scanType: "IncreasedValue" or "DecreasedValue"
--]]
function discoverFloat(params)
  local value = params.value
  local scanType = params.scanType or "IncreasedValue"

  -- Perform incremental scan
  local scanSuccess, scanResult = pcall(function()
    if scanType == "IncreasedValue" then
      return ce.scanFloat(value, ce.scanType.IncreasedValue)
    elseif scanType == "DecreasedValue" then
      return ce.scanFloat(value, ce.scanType.DecreasedValue)
    else
      return ce.scanFloat(value, ce.scanType.IncreasedValue)
    end
  end)

  if not scanSuccess then
    return { candidates = {}, count = 0, error = "Scan failed" }
  end

  -- Process candidates
  local candidates = {}
  local addresses = scanResult.addresses or {}

  for _, addr in ipairs(addresses) do
    table.insert(candidates, {
      address = string.format("0x%X", addr),
      description = "Float value " .. scanType .. " match for " .. tostring(value)
    })
  end

  return {
    candidates = candidates,
    count = #candidates
  }
end

-- Return the discovery function for CE to embed
return { discover = discoverFloat }
]]

-- Unity Metadata-Assisted Discovery Template
-- Uses Unity metadata to find resource fields
UNITY_METADATA_DISCOVERY = [[
--[[
  Unity Metadata-Assisted Discovery Script
  Purpose: Use Unity engine metadata to find resource/field structures
  Inputs:
    - gameAssembly: Path or reference to the game assembly
    - className: Name of the class containing the resource
    - fieldName: Name of the field to find
--]]
function discoverUnityMetadata(params)
  local className = params.className or ""
  local fieldName = params.fieldName or ""
  local gameAssembly = params.gameAssembly or ""

  -- Try to access Unity metadata
  local metadataSuccess, metadata = pcall(function()
    -- This uses CE's Unity integration
    if ce.inspectUnityMetadata then
      return ce.inspectUnityMetadata(gameAssembly, className)
    else
      error("Unity metadata inspection not available")
    end
  end)

  if not metadataSuccess then
    return { candidates = {}, count = 0, error = "Failed to inspect Unity metadata" }
  end

  -- Search for the specific field
  local candidates = {}
  local fields = metadata.fields or {}

  for _, field in ipairs(fields) do
    if field.name == fieldName then
      table.insert(candidates, {
        address = string.format("0x%X", field.offset or 0),
        description = "Unity field '" .. fieldName .. "' in class '" .. className .. "'"
      })
    end
  end

  return {
    candidates = candidates,
    count = #candidates,
    metadata = metadata
  }
end

-- Return the discovery function for CE to embed
return { discover = discoverUnityMetadata }
]]

-- Unreal Property-Assisted Discovery Template
-- Uses Unreal Engine property inspection
UNREAL_PROPERTY_DISCOVERY = [[
--[[
  Unreal Property-Assisted Discovery Script
  Purpose: Use Unreal Engine property inspection to find resource structures
  Inputs:
    - objectClass: Name of the UClass to inspect
    - propertyName: Name of the property to find
--]]
function discoverUnrealProperties(params)
  local objectClass = params.objectClass or ""
  local propertyName = params.propertyName or ""

  -- Try to access Unreal metadata
  local metadataSuccess, metadata = pcall(function()
    if ce.inspectUnrealProperties then
      return ce.inspectUnrealProperties(objectClass)
    else
      error("Unreal property inspection not available")
    end
  end)

  if not metadataSuccess then
    return { candidates = {}, count = 0, error = "Failed to inspect Unreal properties" }
  end

  -- Search for the specific property
  local candidates = {}
  local properties = metadata.properties or {}

  for _, prop in ipairs(properties) do
    if prop.name == propertyName then
      table.insert(candidates, {
        address = string.format("0x%X", prop.offset or 0),
        description = "Unreal property '" .. propertyName .. "' in class '" .. objectClass .. "'"
      })
    end
  end

  return {
    candidates = candidates,
    count = #candidates,
    metadata = metadata
  }
end

-- Return the discovery function for CE to embed
return { discover = discoverUnrealProperties }
]]

-- Address Revalidation Template
-- Revalidates an address after game restart
ADDRESS_REVALIDATION = [[
--[[
  Address Revalidation Script
  Purpose: Revalidate a known memory address after game restart
  Inputs:
    - address: Memory address to revalidate
    - expectedValue: Expected value at that address
    - dataType: Data type of the value
--]]
function revalidateAddress(params)
  local address = params.address
  local expectedValue = params.expectedValue
  local dataType = params.dataType or "Integer"

  -- Read memory at the address to check if it's still valid
  local success, result = pcall(function()
    if dataType == "Integer" then
      return ce.readInteger(address)
    elseif dataType == "Float" then
      return ce.readFloat(address)
    elseif dataType == "Binary" then
      return ce.readByteArray(address, 4)
    else
      return ce.readInteger(address)
    end
  end)

  if not success then
    return {
      valid = false,
      address = address,
      error = "Failed to read memory at " .. tostring(address)
    }
  end

  -- Compare with expected value
  local resultFormatted = string.format("%X", result)
  local valid = tostring(result) == tostring(expectedValue) or
                resultFormatted == string.upper(expectedValue)

  return {
    valid = valid,
    address = address,
    actualValue = result,
    expectedValue = expectedValue,
    dataType = dataType,
    revalidated = true
  }
end

-- Return the revalidation function for CE to embed
return { revalidate = revalidateAddress }
]]

-- Resource Value Reading Template
-- Reads a resource value from memory
RESOURCE_VALUE_READING = [[
--[[
  Resource Value Reading Script
  Purpose: Read a resource value from memory with type conversion
  Inputs:
    - address: Memory address to read from
    - dataType: Type of data to read
--]]
function readResourceValue(params)
  local address = params.address
  local dataType = params.dataType or "Integer"

  -- Read memory at the address
  local success, result = pcall(function()
    if dataType == "Integer" then
      return { value = ce.readInteger(address), type = "Integer" }
    elseif dataType == "Float" then
      return { value = ce.readFloat(address), type = "Float" }
    elseif dataType == "Binary" then
      local ba = ce.readByteArray(address, 4)
      return { value = string.format("%08X", ba), type = "Binary", length = 4 }
    elseif dataType == "String" then
      return { value = ce.readString(address, 128), type = "String" }
    else
      return { value = ce.readInteger(address), type = "Integer" }
    end
  end)

  if not success then
    return { success = false, error = "Failed to read memory at " .. tostring(address) }
  end

  return {
    success = true,
    value = result.value,
    type = result.type,
    address = address,
    dataType = dataType
  }
end

-- Return the reading function for CE to embed
return { read = readResourceValue }
]]