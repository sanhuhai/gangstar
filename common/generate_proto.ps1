# ============================================================================
# generate_proto.ps1
# 手动调用protoc生成C++代码的便捷脚本
# 用法：.\generate_proto.ps1
# ============================================================================

$ErrorActionPreference = "Stop"

# 路径配置
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProtoDir = Join-Path $ScriptDir "proto"
$GenDir = Join-Path $ScriptDir "generated\cpp"

# 先编译生成protoc.exe
$BuildDir = Join-Path (Split-Path -Parent $ScriptDir) "build"
$ProtocPath = Join-Path $BuildDir "third_party\protobuf\Release\protoc.exe"

Write-Host "=== Gangstar MMO - Proto Code Generator ===" -ForegroundColor Cyan
Write-Host ""

# 检查build目录是否存在
if (-not (Test-Path $BuildDir)) {
    Write-Host "[ERROR] Build directory not found: $BuildDir" -ForegroundColor Red
    Write-Host "Please run cmake configuration first:" -ForegroundColor Yellow
    Write-Host "  mkdir build; cd build; cmake .. -G `"Visual Studio 17 2022`" -A x64" -ForegroundColor Gray
    exit 1
}

# 检查protoc是否已编译
if (-not (Test-Path $ProtocPath)) {
    Write-Host "[INFO] protoc.exe not found, building protoc first..." -ForegroundColor Yellow
    
    Push-Location $BuildDir
    cmake --build . --target protoc --config Release
    Pop-Location
    
    if (-not (Test-Path $ProtocPath)) {
        Write-Host "[ERROR] Failed to build protoc.exe" -ForegroundColor Red
        exit 1
    }
}

# 确保生成目录存在
if (-not (Test-Path $GenDir)) {
    New-Item -ItemType Directory -Path $GenDir -Force | Out-Null
}

Write-Host "[INFO] Proto source dir: $ProtoDir"
Write-Host "[INFO] Generated dir:   $GenDir"
Write-Host "[INFO] protoc path:      $ProtocPath"
Write-Host ""

# 获取所有proto文件
$ProtoFiles = Get-ChildItem -Path $ProtoDir -Filter "*.proto" | Select-Object -ExpandProperty FullName

if ($ProtoFiles.Count -eq 0) {
    Write-Host "[ERROR] No .proto files found in $ProtoDir" -ForegroundColor Red
    exit 1
}

Write-Host "Found $($ProtoFiles.Count) proto file(s):" -ForegroundColor Green
foreach ($f in $ProtoFiles) {
    Write-Host "  - $(Split-Path $f -Leaf)"
}
Write-Host ""

# 执行protoc生成代码
foreach ($ProtoFile in $ProtoFiles) {
    $ProtoName = Split-Path $ProtoFile -Leaf
    Write-Host "[GEN] $ProtoName ..." -ForegroundColor White -NoNewline
    
    & $ProtocPath --proto_path="$ProtoDir" --cpp_out="$GenDir" "$ProtoFile"
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host " OK" -ForegroundColor Green
    } else {
        Write-Host " FAILED" -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "=== Generation Complete ===" -ForegroundColor Green
Write-Host ""
Write-Host "Generated files:" -ForegroundColor Cyan
Get-ChildItem -Path $GenDir -Filter "*.pb.*" | ForEach-Object {
    Write-Host "  - $($_.Name)"
}
