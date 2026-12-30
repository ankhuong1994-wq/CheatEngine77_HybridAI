/**
 * Tool Registry for Cheat Engine 7.7 AI-Assisted CT Generator
 * Contains the catalog of 15 tools with TESTED/EXPERIMENTAL classification
 * and default-deny permission gate logic.
 */

const TOOL_CATALOG = [
  {
    name: 'scan_exact_value',
    category: 'Scanning',
    maturity: 'EXPERIMENTAL',
    approved: true,
    requiresConfirmation: false,
    description: 'Scan memory for an exact value'
  },
  {
    name: 'scan_integer',
    category: 'Scanning',
    maturity: 'EXPERIMENTAL',
    approved: true,
    requiresConfirmation: false,
    description: 'Scan memory for integer values'
  },
  {
    name: 'scan_float',
    category: 'Scanning',
    maturity: 'EXPERIMENTAL',
    approved: true,
    requiresConfirmation: false,
    description: 'Scan memory for floating-point values'
  },
  {
    name: 'filter_candidates',
    category: 'Filtering',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Filter scan candidates by value change or condition'
  },
  {
    name: 'validate_candidates',
    category: 'Validation',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Validate candidate addresses against expected values'
  },
  {
    name: 'get_resource_config',
    category: 'Resource',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Get configuration for a target resource'
  },
  {
    name: 'get_process_info',
    category: 'Process',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Get process and architecture information'
  },
  {
    name: 'inspect_unity_metadata',
    category: 'Inspection',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Inspect Unity engine metadata and structures'
  },
  {
    name: 'inspect_unreal_properties',
    category: 'Inspection',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Inspect Unreal engine properties and classes'
  },
  {
    name: 'create_resource_table',
    category: 'CheatTable',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Create a new Cheat Table structure'
  },
  {
    name: 'add_resource_entry',
    category: 'CheatTable',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Add a resource entry to the Cheat Table'
  },
  {
    name: 'validate_table',
    category: 'CheatTable',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Validate the generated Cheat Table structure'
  },
  {
    name: 'save_ct_table',
    category: 'CheatTable',
    maturity: 'TESTED',
    approved: true,
    requiresConfirmation: false,
    description: 'Save the Cheat Table to a .ct file'
  },
  {
    name: 'write_resource_value',
    category: 'Memory',
    maturity: 'TESTED',
    approved: false,
    requiresConfirmation: true,
    description: 'Write a value to target memory address (controlled)'
  },
  {
    name: 'execute_approved_script',
    category: 'Scripting',
    maturity: 'TESTED',
    approved: false,
    requiresConfirmation: true,
    description: 'Execute an approved Lua script (controlled)'
  }
];

function getToolCatalog() {
  return TOOL_CATALOG;
}

function getTool(name) {
  const tool = TOOL_CATALOG.find(t => t.name === name);
  return tool || null;
}

function isToolApproved(name) {
  const tool = getTool(name);
  if (!tool) {
    return false;
  }
  return tool.approved === true;
}

module.exports = {
  TOOL_CATALOG,
  getToolCatalog,
  getTool,
  isToolApproved
};
