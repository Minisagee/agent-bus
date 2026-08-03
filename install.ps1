#Requires -Version 5.1
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Install-To([string]$Dest) {
  if (Test-Path $Dest) { Remove-Item -Recurse -Force $Dest }
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  foreach ($item in @(
      "SKILL.md", "README.md", "LICENSE", "reference.md", "examples.md",
      "CURRENT_STATE.md", "package.json", "adapters", "templates", "scripts"
    )) {
    $src = Join-Path $Root $item
    if (Test-Path $src) {
      Copy-Item -Recurse -Force $src (Join-Path $Dest $item)
    }
  }
  Write-Host "Installed → $Dest"
}

Install-To (Join-Path $env:USERPROFILE ".cursor\skills\agent-bus")
Install-To (Join-Path $env:USERPROFILE ".claude\skills\agent-bus")
# Cursor MCP runtime path (global, stable mcp.json target)
Install-To (Join-Path $env:USERPROFILE ".cursor\mcp-servers\agent-bus")

$codex = Join-Path $env:USERPROFILE ".codex"
if (Test-Path $codex) {
  Install-To (Join-Path $codex "skills\agent-bus")
}
$gemini = Join-Path $env:USERPROFILE ".gemini"
if (Test-Path $gemini) {
  Install-To (Join-Path $gemini "skills\agent-bus")
}

Write-Host "Done. CLI: node `$env:USERPROFILE\.cursor\skills\agent-bus\scripts\agent-bus.mjs help"
Write-Host "MCP:  node `$env:USERPROFILE\.cursor\mcp-servers\agent-bus\scripts\mcp-server.mjs"
