# claude-agentignore

Universal `.agentignore` enforcement for Claude Code. Three-tier file access control (ignore/ban/exclude) with hardcoded security defaults.

## Why?

AI coding agents can read your private keys, `.env` files, and SSH configs. Claude Code's built-in `permissions.deny` rules are broken ([#6699](https://github.com/anthropics/claude-code/issues/6699), [#8961](https://github.com/anthropics/claude-code/issues/8961)). This plugin implements deterministic, hook-based file access control that actually works.

**What makes this different:**
- Blocks **all** file access tools (Read, Edit, Write, Bash, Grep, Glob) — not just Read
- Three enforcement tiers: soft ignore, hard ban, invisible exclude
- Hardcoded defaults for private keys (`.pem`, `.key`, `.ssh/`) — always active, can't be disabled
- Bash command analysis catches `cat .env` bypass attempts
- Gitignore-compatible syntax via the battle-tested `ignore` package

## Quick Start

### Install as Claude Code plugin

```bash
claude plugin add yurekami/claude-agentignore
```

### Or install globally via npm

```bash
npm install -g claude-agentignore
cd your-project
agentignore init
```

This creates a `.agentignore` file and configures the PreToolUse hook in `.claude/settings.json`.

## `.agentignore` Syntax

Follows `.gitignore` glob patterns with two additional tier prefixes:

```gitignore
# Standard patterns → ignore tier (soft block: read blocked, write allowed)
node_modules/
dist/
*.log

# @ban → hard block (read AND write blocked, agent sees "banned" message)
@ban .env
@ban *.key
@ban **/credentials.json

# @exclude → invisible (read AND write blocked, agent sees "File not found")
@exclude .ssh/
@exclude private/
@exclude diary/

# Negation works within a tier
*.log
!important.log
```

## Three-Tier Enforcement

| Tier | Prefix | Read | Write | Visible to Agent | Override |
|------|--------|------|-------|------------------|----------|
| **ignore** | _(none)_ | Blocked | Allowed | Yes | Yes |
| **ban** | `@ban` | Blocked | Blocked | Yes (path only) | No |
| **exclude** | `@exclude` | Blocked | Blocked | No (fake 404) | No |

## Configuration Hierarchy

Patterns are resolved in order (highest precedence first):

```
Level 0: Hardcoded defaults (*.pem, *.key, .ssh/ — IMMUTABLE)
Level 1: Global ~/.agentignore (or %APPDATA%\agentignore\config on Windows)
Level 2: Repo root .agentignore
Level 3: Subdirectory .agentignore files
Level 4: .claudeignore fallback (only if no .agentignore exists)
```

**Security invariant:** `@ban` and `@exclude` patterns are **additive-only** across levels. A subdirectory `.agentignore` cannot un-ban a pattern from a parent level.

## Hardcoded Defaults

These patterns are **always active** and cannot be disabled:

**Banned** (hard block):
- `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`
- `id_rsa`, `id_ed25519`, `id_ecdsa`, `id_dsa` (and their `.*` variants)

**Excluded** (invisible):
- `.ssh/`, `.gnupg/`

## CLI Commands

```bash
agentignore init              # Create .agentignore + configure hooks
agentignore check <path>      # Check if a file would be blocked
agentignore status            # List all active patterns with sources
agentignore lint <file>       # Validate .agentignore syntax
```

### Examples

```bash
$ agentignore check .env
BLOCKED [BAN]
  Path:    .env
  Pattern: .env
  Source:  .agentignore:2
  Message: [agentignore:ban] Cannot access '.env': banned from AI agent access

$ agentignore check src/index.ts
ALLOWED
  Path: src/index.ts
```

## How It Works

The plugin registers a `PreToolUse` hook that intercepts every file access:

```
Claude attempts tool call → PreToolUse hook fires →
  1. Extract file path(s) from tool_input
  2. Resolve .agentignore hierarchy
  3. Check path against patterns per tier
  4. Return: exit 0 (allow) | exit 2 (deny)
```

**Tool coverage:**

| Tool | Path Source |
|------|------------|
| Read, Edit, Write | `tool_input.file_path` |
| Grep, Glob | `tool_input.path` |
| Bash | Parsed from command string |

**Fail-open:** Any uncaught error in the hook results in `exit 0` (allow). The hook never breaks your workflow.

## Comparison with `claude-ignore`

| Feature | claude-ignore | **claude-agentignore** |
|---------|--------------|----------------------|
| Blocks Read | Yes | Yes |
| Blocks Edit/Write | No | **Yes** |
| Blocks Bash bypass | No | **Yes** |
| Blocks Grep/Glob | No | **Yes** |
| Tiered enforcement | No | **3 tiers** |
| Hardcoded defaults | No | **Yes** |
| Config hierarchy | Single file | **5 levels** |
| `.claudeignore` fallback | N/A | **Yes** |
| CLI tools | No | **Yes** |

## Development

```bash
git clone https://github.com/yurekami/claude-agentignore.git
cd claude-agentignore
npm install
npm run build
npm test
```

## License

MIT
