$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cache = Join-Path $root 'portable/build-tools'
$output = Join-Path $root 'src-tauri/resources/epubcheck-win64.zip'
New-Item -ItemType Directory -Force $cache,(Split-Path $output) | Out-Null
$packages = @(
    @{ File='epubcheck.zip'; Url='https://github.com/w3c/epubcheck/releases/download/v5.4.0/epubcheck-5.4.0.zip'; Hash='33350c61038e71dfb3d45a76aed04bf5481e6d5500cb780f6e98db8bbd15a28c' },
    @{ File='java.zip'; Url='https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jre_x64_windows_hotspot_21.0.13.1_2.zip'; Hash='e15ee1e54a5a3b38027a09cedfa87bc3348d7dd3ce50866dd3d9671d7fffc6c1' }
)
foreach ($package in $packages) {
    $path = Join-Path $cache $package.File
    if (!(Test-Path -LiteralPath $path)) { Invoke-WebRequest $package.Url -OutFile $path }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $package.Hash) { throw "Checksum mismatch: $path" }
}
$stage = Join-Path $cache ('stage-' + [guid]::NewGuid())
New-Item -ItemType Directory -Force $stage | Out-Null
Expand-Archive -LiteralPath (Join-Path $cache 'epubcheck.zip') -DestinationPath (Join-Path $cache 'epubcheck') -Force
Expand-Archive -LiteralPath (Join-Path $cache 'java.zip') -DestinationPath (Join-Path $cache 'java') -Force
Copy-Item -LiteralPath (Join-Path $cache 'epubcheck/epubcheck-5.4.0') -Destination (Join-Path $stage 'epubcheck') -Recurse -Force
$javaRoot = Get-ChildItem -LiteralPath (Join-Path $cache 'java') -Directory | Select-Object -First 1
Copy-Item -LiteralPath $javaRoot.FullName -Destination (Join-Path $stage 'java') -Recurse -Force
Compress-Archive -LiteralPath (Join-Path $stage 'epubcheck'),(Join-Path $stage 'java') -DestinationPath $output -Force
Write-Output "Prepared $output"
