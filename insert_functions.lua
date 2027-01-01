local fs = require("io")
local file = io.open("src/ai-orchestrator.lua", "r")
local content = file:read("*all")
file:close()

local newFunctions = [[
	--[[
	  Analyze a resource for Cheat Engine target generation.
	  Validates the resource structure and extracts key metadata for AI processing.

	  @param resource Resource table with ResourceName, CurrentValue, etc.
	  @return Table with success, resource (validated), and analysis
	--]]
	local function analyzeResource(resource)
		if not resource then
			return { success = false, error = "No resource provided for analysis" }
		end

		if not resource.ResourceName then
			return { success = false, error = "Resource missing required ResourceName field" }
		end

		-- Extract and validate resource metadata
		local analysis = {
			hasValidAddress = resource.KnownAddress and #resource.KnownAddress > 0,
			hasCurrentVal = resource.CurrentValue ~= nil,
			dataType = resource.DataType or "Integer",
			gameEngine = resource.GameEngine or "Unknown",
			resourceClass = resource.ResourceClass or "Unknown",
			valueType = type(resource.CurrentValue)
		}

		-- Analyze value characteristics
		if analysis.hasCurrentVal then
			if type(resource.CurrentValue) == "number" then
				if resource.CurrentValue == math.floor(resource.CurrentValue) then
					analysis.isInteger = true
				else
					analysis.isFloat = true
				end
			end
		end

		return {
			success = true,
			resource = resource,
			analysis = analysis
		}
	end

	--[[
	  Recommend discovery strategies based on resource characteristics.
	  Provides a prioritized list of approaches for finding and validating the resource.

	  @param analysis Result from analyzeResource
	  @param resource Original resource data
	  @return Table with success, strategies (list of recommended approaches)
	--]]
	local function recommendStrategies(analysis, resource)
		if not resource then
			return { success = false, error = "No resource provided" }
		end

		local strategies = {}

		-- Strategy 1: Address validation if known address exists
		if analysis and analysis.hasValidAddress then
			table.insert(strategies, {
				priority = 1,
				strategy = "validate_known_address",
				action = "validate_candidates",
				reason = "Known address detected - revalidation is fastest",
				uncertainty = "Low"
			})
		end

		-- Strategy 2: Value scan
		table.insert(strategies, {
			priority = 2,
			strategy = "exact_value_scan",
			action = "scan_exact_value",
			reason = "Initial value scan to discover candidate addresses",
			uncertainty = "Medium"
		})

		-- Strategy 3: Integer/Float specific scan
		if resource.DataType == "Integer" or (analysis and analysis.isInteger) then
			table.insert(strategies, {
				priority = 3,
				strategy = "integer_scan",
				action = "scan_integer",
				reason = "Integer data type - use integer scan for precision",
				uncertainty = "Low"
			})
		elseif resource.DataType == "Float" or (analysis and analysis.isFloat) then
			table.insert(strategies, {
				priority = 3,
				strategy = "float_scan",
				action = "scan_float",
				reason = "Float data type - use float scan for precision",
				uncertainty = "Low"
			})
		end

		-- Strategy 4: Engine-specific inspection
		if resource.GameEngine == "Unity" then
			table.insert(strategies, {
				priority = 4,
				strategy = "unity_metadata",
				action = "inspect_unity_metadata",
				reason = "Unity engine detected - may have structured metadata",
				uncertainty = "Medium"
			})
		elseif resource.GameEngine == "Unreal" then
			table.insert(strategies, {
				priority = 4,
				strategy = "unreal_properties",
				action = "inspect_unreal_properties",
				reason = "Unreal engine detected - may have hashed property names",
				uncertainty = "Medium"
			})
		end

		return {
			success = true,
			strategies = strategies,
			recommendedAction = strategies[1] and strategies[1].action or "scan_exact_value"
		}
	end

]]

-- Find the position right before selectTools function
local marker = "\t--[[%f[%n]\t  Select appropriate Lua tools based on AI analysis of the resource."
local pos = content:find("\tlocal function selectTools(resource, aiProvider, aiModel)", 1, true)
if pos then
  -- Insert before selectTools
  local newContent = content:sub(1, pos - 1) .. newFunctions .. "\tlocal function selectTools(resource, aiProvider, aiModel)" .. content:sub(pos + #"\tlocal function selectTools(resource, aiProvider, aiModel)")
  local out = io.open("src/ai-orchestrator.lua", "w")
  out:write(newContent)
  out:close()
  print("Functions inserted successfully")
else
  print("Marker not found")
end
