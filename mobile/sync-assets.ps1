# Copy the full web edition into the APK using the published file hashes.
$ErrorActionPreference = 'Stop'
$here = (Resolve-Path -LiteralPath $PSScriptRoot).ProviderPath
$src = Join-Path (Split-Path -Parent $here) 'docs'
$dst = $here
foreach ($part in @('app', 'src', 'main', 'assets', 'site')) {
    $dst = Join-Path $dst $part
    if (Test-Path -LiteralPath $dst) {
        $dir = Get-Item -LiteralPath $dst -Force
        if (-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Unexpected asset directory: $dst"
        }
    }
}

$manifest = Get-Content -LiteralPath (Join-Path $src 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
# Keep this filter in sync with WebUpdater.isAndroidAsset.
$manifest.files = @($manifest.files | Where-Object { $_.path -cnotmatch '^(simple(/|$)|\.nojekyll$|CNAME$)' })
if ($manifest.versionCode -le 0 -or 'index.html' -notin $manifest.files.path) {
    throw 'Invalid web manifest. Run node tools/web-manifest.mjs --dry first.'
}
foreach ($entry in $manifest.files) {
    if ($entry.path -notmatch '^(?!/)(?!.*(?:^|/)\.\.?(/|$))[a-zA-Z0-9._/-]+$' -or $entry.path -match '//|/$') {
        throw "Invalid manifest path: $($entry.path)"
    }
    $file = Get-Item -LiteralPath (Join-Path $src $entry.path)
    if ($file.Length -ne $entry.bytes -or (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash -ne $entry.hash) {
        throw "Stale manifest entry: $($entry.path). Regenerate docs/manifest.json first."
    }
}

# Only the verified, generated site directory may be replaced.
if (Test-Path -LiteralPath $dst) {
    $resolved = (Resolve-Path -LiteralPath $dst).ProviderPath
    if ($resolved -ine (Join-Path $here 'app\src\main\assets\site')) { throw "Unexpected sync target: $resolved" }
    if (Get-ChildItem -LiteralPath $resolved -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1) {
        throw "Asset directory contains a reparse point: $resolved"
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $dst | Out-Null
foreach ($entry in $manifest.files) {
    $file = Join-Path $dst $entry.path
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    Copy-Item -LiteralPath (Join-Path $src $entry.path) -Destination $file
}
$json = ($manifest | ConvertTo-Json -Depth 6) + "`n"
[IO.File]::WriteAllText((Join-Path $dst 'manifest.json'), $json, [Text.UTF8Encoding]::new($false))
Write-Output "Synced web $($manifest.versionCode): $($manifest.files.Count) verified files, excluding the web-only Lite edition."
