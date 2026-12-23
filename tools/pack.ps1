# Builds dist/ai-brain/: a clean copy of mods/ai-brain (only the files the panel needs), ready to copy to
# <Herdr home>/mods/ai-brain. The repository itself is what herdr.dev/mods lists: RECIPE.md, preview.png
# and mods/ai-brain/; this copy only leaves out what a check or development mode adds to that folder.
#
#   pwsh -File tools/pack.ps1        (or: powershell -ExecutionPolicy Bypass -File tools\pack.ps1)
#
# What goes in is a list (below), not "everything but": editor files (gpui-kit.d.ts, jsconfig.json),
# the development-mode file .dev and anything new stay out until added here.
# Every module main.js imports must be in the list: the script stops if one is missing.
# A previous dist/ai-brain is moved to the Recycle Bin on Windows (removed elsewhere).
# Publishes nothing: it only writes dist/.
# Note: `herdr-app check` writes gpui-kit.d.ts and jsconfig.json into the folder it checks; after
# checking dist/ai-brain, run this script again before copying it anywhere.

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path (Join-Path $repo 'mods') 'ai-brain'
$out = Join-Path (Join-Path $repo 'dist') 'ai-brain'

$files = @(
  'mod.json', 'main.js', 'force.js', 'helper.js', 'palette.js', 'labels.js', 'legend.js',
  'settings-store.js', 'settings.js', 'states.js', 'panel-logic.js',
  'ai-brain-helper', 'LICENSE', 'NOTICE'
)
$folders = @('icons')

foreach ($f in $files + $folders) {
  if (-not (Test-Path (Join-Path $root $f))) { throw "missing: $f" }
}

# Each "./x.js" a packed module imports must be packed too.
foreach ($f in $files | Where-Object { $_ -like '*.js' }) {
  $text = Get-Content -Raw -Encoding UTF8 (Join-Path $root $f)
  foreach ($m in [regex]::Matches($text, 'from\s+"\./([^"]+)"')) {
    $dep = $m.Groups[1].Value
    if ($files -notcontains $dep) { throw "$f imports ./$dep, which is not in the list" }
  }
}

if (Test-Path $out) {
  if ($IsWindows -or $env:OS -eq 'Windows_NT') {
    Add-Type -AssemblyName Microsoft.VisualBasic
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($out, 'OnlyErrorDialogs', 'SendToRecycleBin')
  } else {
    Remove-Item -Recurse -Force $out
  }
}
New-Item -ItemType Directory -Force $out | Out-Null

foreach ($f in $files) { Copy-Item (Join-Path $root $f) (Join-Path $out $f) }
foreach ($d in $folders) { Copy-Item -Recurse (Join-Path $root $d) (Join-Path $out $d) }

$version = (Get-Content -Raw -Encoding UTF8 (Join-Path $root 'mod.json') | ConvertFrom-Json).version
$count = (Get-ChildItem -Recurse -File $out).Count
Write-Output "AI Brain ${version}: $count files in $out"
Write-Output "Check it with: herdr-app check `"$out`" (it adds editor files there: pack again afterwards)"
