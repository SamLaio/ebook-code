param([switch]$Package)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$testRoot = Join-Path $repoRoot 'testFile/ultralight-integrated'
$sdkRoot = if ($env:ULTRALIGHT_SDK_ROOT) { $env:ULTRALIGHT_SDK_ROOT } else { Join-Path $repoRoot '.build-tools/ultralight/sdk' }
$cmake = 'C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe'
function Invoke-BuildTool {
    param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "建置步驟失敗：$Program（$LASTEXITCODE）" }
}
if (Get-Process -Name 'EbookCode-Ultralight','ebookcode-ultralight-backend' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($testRoot,[StringComparison]::OrdinalIgnoreCase) }) { throw '請先關閉相容性測試程式，再更新元件。' }
Push-Location $repoRoot
try {
    Invoke-BuildTool -Program python -Arguments @('desktop/ultralight/provenance.py','record')
    Invoke-BuildTool -Program python -Arguments @('desktop/ultralight/prepare.py')
    Push-Location (Join-Path $testRoot 'ui')
    try { Invoke-BuildTool -Program node -Arguments @('node_modules/@quasar/app-vite/bin/quasar.js','build') } finally { Pop-Location }
    Invoke-BuildTool -Program cargo -Arguments @('build','--release','--offline','--manifest-path','testFile/ultralight-integrated/backend/Cargo.toml','--target-dir','src-tauri/target')
    Invoke-BuildTool -Program $cmake -Arguments @('-S','desktop/ultralight','-B','testFile/ultralight-integrated/v1-host-build','-A','x64',('-DULTRALIGHT_SDK='+$sdkRoot.Replace('\','/')))
    Invoke-BuildTool -Program $cmake -Arguments @('--build','testFile/ultralight-integrated/v1-host-build','--config','Release')
    Invoke-BuildTool -Program python -Arguments @('desktop/ultralight/stage.py')
    if ($Package) {
        Invoke-BuildTool -Program python -Arguments @('desktop/ultralight/package.py')
    }
} finally { Pop-Location }
