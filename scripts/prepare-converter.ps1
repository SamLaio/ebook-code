param([string]$Source = "$PSScriptRoot/../third_party/epub223")
$ErrorActionPreference = 'Stop'
$taskRoot = (Resolve-Path "$PSScriptRoot/..").Path
$taskStage = "$taskRoot/portable/build-tools/converter-stage"
New-Item -ItemType Directory -Force $taskStage | Out-Null
$taskPythonZip = "$taskRoot/portable/build-tools/python-embed.zip"
if (!(Test-Path -LiteralPath $taskPythonZip)) {
    Invoke-WebRequest 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embed-amd64.zip' -OutFile $taskPythonZip
}
Expand-Archive -LiteralPath $taskPythonZip -DestinationPath "$taskStage/python" -Force
python -m pip install --target "$taskStage/python/Lib/site-packages" --upgrade --platform win_amd64 --python-version 3.13 --implementation cp --abi cp313 --only-binary=:all: lxml==6.0.2 pillow==12.0.0 tinycss2==1.4.0 webencodings==0.5.1 --disable-pip-version-check
if ($LASTEXITCODE -ne 0) { throw '無法安裝轉換核心相依套件' }
@"
python313.zip
.
Lib/site-packages
"@ | Set-Content "$taskStage/python/python313._pth" -Encoding ascii
foreach ($taskFile in Get-ChildItem -LiteralPath $Source -File -Recurse | Where-Object { $_.FullName -notmatch '__pycache__' }) {
    $taskRelative = [IO.Path]::GetRelativePath((Resolve-Path $Source).Path, $taskFile.FullName)
    $taskTarget = Join-Path "$taskStage/epub223" $taskRelative
    New-Item -ItemType Directory -Force (Split-Path $taskTarget -Parent) | Out-Null
    Copy-Item -LiteralPath $taskFile.FullName -Destination $taskTarget -Force
}
Copy-Item -LiteralPath "$PSScriptRoot/converter-bridge.py" -Destination "$taskStage/bridge.py" -Force
# Preserve the exact source and all dependency license files inside the distributed bundle.
@{python='3.13.17'; epub223='1.12'; pythonZipSHA256=(Get-FileHash $taskPythonZip -Algorithm SHA256).Hash} | ConvertTo-Json | Set-Content "$taskStage/versions.json" -Encoding utf8
Compress-Archive -Path "$taskStage/*" -DestinationPath "$taskRoot/src-tauri/resources/converter-win64.zip" -Force
Get-FileHash "$taskRoot/src-tauri/resources/converter-win64.zip" -Algorithm SHA256
