const { getToolCatalog, getTool, isToolApproved } = require('../src/tool-registry.js');

try {
  const catalog = getToolCatalog();
  console.log('Catalog length:', catalog.length);

  const scanTool = getTool('scan_exact_value');
  console.log('scan_exact_value:', scanTool ? scanTool.maturity : 'null');

  const validateTool = getTool('validate_candidates');
  console.log('validate_candidates:', validateTool ? `${validateTool.maturity}, approved=${validateTool.approved}` : 'null');

  const writeTool = getTool('write_resource_value');
  console.log('write_resource_value:', writeTool ? `requiresConfirmation=${writeTool.requiresConfirmation}` : 'null');

  console.log('isToolApproved(scan_integer):', isToolApproved('scan_integer'));
  console.log('isToolApproved(nonexistent_tool):', isToolApproved('nonexistent_tool'));
  console.log('getTool(nonexistent_tool):', getTool('nonexistent_tool'));

  // Check descriptions and categories
  for (const tool of catalog) {
    console.log(`Tool: ${tool.name}, desc: "${tool.description}", category: "${tool.category}"`);
  }
} catch (err) {
  console.error('Error:', err.message);
}