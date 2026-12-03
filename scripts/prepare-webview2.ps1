$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = '158.0.4370.45'
$cache = Join-Path $root '.build-tools'
$cab = Join-Path $cache "webview2-$version-x64.cab"
$output = Join-Path $root 'src-tauri/resources/webview2-win64.zip'
$url = 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/4fe269a2-de5a-488b-b6a0-9d9a42d641b8/Microsoft.WebView2.FixedVersionRuntime.158.0.4370.45.x64.cab'
$sha256 = 'a7d41bc8b51f5594130113c8e218742a2762fbc74c4ee4c2a4e59b9ec172aff5'
New-Item -ItemType Directory -Force $cache,(Split-Path $output) | Out-Null
if (!(Test-Path -LiteralPath $cab)) { Invoke-WebRequest $url -OutFile $cab }
if ((Get-FileHash -LiteralPath $cab -Algorithm SHA256).Hash -ne $sha256) { throw 'WebView2 下載檔的 SHA-256 不符，請刪除快取後重試。' }
$stage = Join-Path $cache ('webview2-stage-' + [guid]::NewGuid())
New-Item -ItemType Directory $stage | Out-Null
& "$env:SystemRoot/System32/expand.exe" $cab '-F:*' $stage | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'WebView2 CAB 解壓失敗。' }
$runtime = Join-Path $stage "Microsoft.WebView2.FixedVersionRuntime.$version.x64"
$exe = Join-Path $runtime 'msedgewebview2.exe'
if (!(Test-Path -LiteralPath $exe)) { throw '找不到 WebView2 執行檔。' }
$signature = Get-AuthenticodeSignature -LiteralPath $exe
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike '*O=Microsoft Corporation*') { throw 'WebView2 的 Microsoft 簽章驗證失敗。' }
# 保留原始授權與完整目錄，不裁剪 Runtime 的元件。
Copy-Item -LiteralPath (Join-Path $root 'src-tauri/resources/webview2-license.html') -Destination (Join-Path $runtime 'Microsoft-WebView2-LICENSE.html')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = "$output.pending"
if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
[IO.Compression.ZipFile]::CreateFromDirectory($runtime, $archive, [IO.Compression.CompressionLevel]::Optimal, $false)
Move-Item -LiteralPath $archive -Destination $output -Force
Write-Output "已準備 WebView2 $version x64：$output"
