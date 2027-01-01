# Cheat Engine 7.7 Hybrid AI Table Designer & Builder

AI-Assisted Cheat Table (.ct) Generator for Cheat Engine 7.7

## Overview

This project provides an AI-assisted workflow for generating Cheat Engine tables (.ct files) with a focus on **Unity Mono** memory analysis. It follows strict safety, verification, and no-hallucination principles.

## Features

- **AI-Assisted Resource Discovery**: Analyzes memory resources for game values
- **Unity Mono Integration**: Discovers Unity class metadata for accurate memory scanning
- **User Confirmation Queue**: EXPERIMENTAL tools require user approval before execution
- **Three-State Resource Model**: UNRESOLVED → VALUE_MATCHED → VERIFIED
- **Deterministic Template Generation**: Hash-verified Lua templates for safe script generation
- **CT Export Verification**: Generates valid XML Cheat Engine tables with integrity checks

## Prerequisites

- **Node.js** >= 18.0.0
- **Cheat Engine 7.7** (for table execution)
- Target process running (Unity Mono-based application)

## Installation

```bash
npm install
```

## Usage

### CLI Commands

```bash
# Start the interactive CLI
npm start

# Initialize a new project
npm run init

# List available resources
npm run list

# Run the workflow for CT generation
npm run workflow

# Run tests
npm test
```

### Command Line Interface

```bash
ce-ai init        # Initialize a new CT project
ce-ai list        # List discovered resources
ce-ai analyze     # Run AI analysis on resources
ce-ai workflow    # Execute full CT generation workflow
```

## Development

### Project Structure

```
CheatEngine77_HybridAI/
├── src/
│   ├── ai-orchestrator.lua     # Core AI orchestration logic
│   ├── draft-manager.lua       # Draft state management
│   ├── main.lua                # Main application entry point
│   ├── cli.js                  # Node.js CLI interface
│   └── templates.lua           # Versioned Lua templates
├── tests/
│   └── lua/                    # Fengari Lua test suite
├── docs/
│   └── superpowers/              # Planning documents
└── scripts/
    └── lua-templates.lua       # Template definitions
```

### Running Tests

```bash
npm test
```

Test suite includes:
- Tool registry validation
- Resource state machine tests
- Unity metadata discovery tests
- CT export verification tests
- Template hash verification

## Architecture

### Three-State Resource Model

1. **UNRESOLVED**: Initial state, no known address
2. **VALUE_MATCHED**: Known address matches current value
3. **VERIFIED**: User-confirmed, bound to process identity (PID + StartTime + Executable SHA256)

### Tool Registry Classifications

| Classification | Description | Confirmation Required |
|----------------|-------------|----------------------|
| TESTED | Auto-approved tools | No |
| EXPERIMENTAL | Opt-in tools | Yes |
| BANNED | Blocked tools | No |

### Core Security Rules

- **NO_HALLUCINATION**: Never invent CE 7.7 APIs, offsets, or test results
- **STATE_GATE**: Resources only enter VERIFIED state with process-bound identity
- **SAFE_IO**: Design/draft operations never scan memory
- **DEFAULT_DENY**: All tools must be explicitly registered and approved

## Tool Registry

### TESTED Tools (Auto-approved)
- `list_unity_monos` - List Unity Mono assemblies
- `discoverUnityClassesForAssembly` - Discover Unity classes
- `discoverUnrealProperties` - Unreal engine property discovery

### EXPERIMENTAL Tools (Require confirmation)
- `inspect_unity_metadata` - Unity metadata inspection
- `inspect_unreal_properties` - Unreal property inspection
- `get_resource_config` - Resource configuration

### BANNED Tools
- `direct_memory_write` - Direct memory writes

## Draft Format

Drafts are JSON files containing resource states and tool execution history:

```json
{
  "draftId": "req_20270101175620_7793_886237119",
  "schemaVersion": "1.0.0",
  "tableName": "ExampleTable",
  "createdAt": "2027-01-01T17:56:20Z",
  "updatedAt": "2027-01-01T17:56:20Z",
  "resources": [
    {
      "resourceId": "health",
      "name": "Player Health",
      "currentValue": 100,
      "knownAddress": "0x12345678",
      "dataType": "Integer",
      "state": "VERIFIED"
    }
  ],
  "settings": {
    "gameEngine": "Unity"
  }
}
```

## Verification Checklist

Before exporting a Cheat Table:

- [ ] All resources reach VERIFIED state
- [ ] Process identity validated (PID, StartTime, Executable)
- [ ] Address format verified (hex pattern)
- [ ] No EXPERIMENTAL tools pending confirmation
- [ ] Template hash verification passed
- [ ] XML structure validated

## License

MIT License

## Author

Cheat Engine 7.7 AI Team

## Version

1.0.0