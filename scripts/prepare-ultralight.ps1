param([string]$SdkArchive,[string]$JdkArchive)
$ErrorActionPreference='Stop'
$repoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$cacheRoot=Join-Path $repoRoot '.build-tools/ultralight'
New-Item -ItemType Directory -Force $cacheRoot | Out-Null
$sevenZip='C:/Program Files/7-Zip/7z.exe'
function Invoke-Tool {
    param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "元件準備失敗：$Program（$LASTEXITCODE）" }
}
function Copy-VerifiedArchive {
    param([string]$Source,[string]$Target,[string]$Hash)
    if ($Source) {
        if ((Get-FileHash -LiteralPath $Source -Algorithm SHA256).Hash -ne $Hash) { throw '元件雜湊不符，未複製。' }
        if ([IO.Path]::GetFullPath($Source) -ne [IO.Path]::GetFullPath($Target)) { Copy-Item -LiteralPath $Source -Destination $Target }
    }
    if (-not (Test-Path -LiteralPath $Target)) { throw '請由 https://ultralig.ht/download 取得 ul-sdk-2.0.0-beta.3-win-x64-free.7z，再以 -SdkArchive 指定檔案。' }
    if ((Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash -ne $Hash) { throw '快取元件雜湊不符。' }
}
$sdkFile=Join-Path $cacheRoot 'ul-sdk-2.0.0-beta.3-win-x64-free.7z'
Copy-VerifiedArchive -Source $SdkArchive -Target $sdkFile -Hash '2F35C93CFE898C960225EEA9E8135594E7ACA1617C4EFDB94E9DE1319B881994'
if (-not (Test-Path (Join-Path $cacheRoot 'sdk/include/AppCore/App.h'))) {
    Invoke-Tool -Program $sevenZip -Arguments @('x',$sdkFile,('-o'+(Join-Path $cacheRoot 'sdk')),'-y','-bso0','-bsp0')
}
$jdkFile=Join-Path $cacheRoot 'OpenJDK21U-jdk_x64_windows_hotspot_21.0.13.1_2.zip'
if (-not $JdkArchive -and -not (Test-Path -LiteralPath $jdkFile)) {
    Invoke-WebRequest -Uri 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13.1_2.zip' -OutFile $jdkFile
}
Copy-VerifiedArchive -Source $JdkArchive -Target $jdkFile -Hash 'BBEBEA1469996B276683C9299C227B294F85C847039C82633218186A4AD4FBF2'
$jdkRoot=Join-Path $cacheRoot 'jdk/jdk-21.0.13.1+2'
if (-not (Test-Path (Join-Path $jdkRoot 'bin/jlink.exe'))) { Invoke-Tool -Program $sevenZip -Arguments @('x',$jdkFile,('-o'+(Join-Path $cacheRoot 'jdk')),'-y','-bso0','-bsp0') }
$javaRoot=Join-Path $cacheRoot 'java'
if (-not (Test-Path (Join-Path $javaRoot 'bin/java.exe'))) {
    Invoke-Tool -Program (Join-Path $jdkRoot 'bin/jlink.exe') -Arguments @('--module-path',(Join-Path $jdkRoot 'jmods'),'--add-modules','java.base,java.compiler,java.desktop,java.security.jgss,java.sql,jdk.unsupported,jdk.xml.dom','--strip-debug','--no-header-files','--no-man-pages','--compress=2','--output',$javaRoot)
}
$lzmaFile=Join-Path $cacheRoot 'lzma2606.7z'
if (-not (Test-Path -LiteralPath $lzmaFile)) { Invoke-WebRequest -Uri 'https://github.com/ip7z/7zip/releases/download/26.06/lzma2606.7z' -OutFile $lzmaFile }
if ((Get-FileHash -LiteralPath $lzmaFile -Algorithm SHA256).Hash -ne '1D9DA340870B12712E9068BE178A4436FBAD785486B62AED6E2AA88EA1E3BB65') { throw 'LZMA SDK 雜湊不符。' }
if (-not (Test-Path (Join-Path $cacheRoot 'lzma/bin/x64/7zdec.exe'))) { Invoke-Tool -Program $sevenZip -Arguments @('x',$lzmaFile,('-o'+(Join-Path $cacheRoot 'lzma')),'-y','-bso0','-bsp0') }
Write-Output 'Ultralight、Java 與內嵌解壓器已準備完成。'
