# 第三方库清单更新脚本
# 用法: ./update_libs.ps1
# 功能: 自动扫描third_party目录下的库，获取版本信息并更新libraries.json

$ErrorActionPreference = "Continue"

# 路径配置
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$librariesFile = Join-Path $scriptDir "libraries.json"

Write-Host "=== 第三方库清单更新工具 ===" -ForegroundColor Cyan
Write-Host ""

# 读取现有清单
if (Test-Path $librariesFile) {
    $json = Get-Content $librariesFile -Raw -Encoding UTF8 | ConvertFrom-Json
    Write-Host "[INFO] 读取现有清单文件" -ForegroundColor Green
} else {
    Write-Host "[ERROR] 未找到libraries.json文件" -ForegroundColor Red
    exit 1
}

# 获取所有库目录
$libDirs = Get-ChildItem -Path $scriptDir -Directory | Where-Object { $_.Name -notmatch '^\.' }
$existingLibs = @{}
foreach ($lib in $json.libraries) {
    $existingLibs[$lib.name] = $lib
}

$updatedLibs = @()
$today = Get-Date -Format "yyyy-MM-dd"

foreach ($dir in $libDirs) {
    $libName = $dir.Name
    $libPath = $dir.FullName
    $gitDir = Join-Path $libPath ".git"
    
    Write-Host "[SCAN] 检查库: $libName" -ForegroundColor Yellow
    
    $lib = $null
    $version = ""
    $commit = ""
    $tag = ""
    $branch = ""
    $sourceUrl = ""
    $isGit = Test-Path $gitDir
    
    if ($existingLibs.ContainsKey($libName)) {
        $lib = $existingLibs[$libName]
    } else {
        # 新建库条目
        $lib = [PSCustomObject]@{
            name = $libName
            display_name = $libName
            version = ""
            source_url = ""
            license = ""
            type = "source"
            path = "third_party/$libName"
            added_date = $today
            purpose = ""
            notes = ""
        }
        Write-Host "  [NEW] 发现新库，已添加到清单" -ForegroundColor Magenta
    }
    
    if ($isGit) {
        Push-Location $libPath
        try {
            # 获取当前commit
            $commit = (git rev-parse HEAD 2>$null)?.Substring(0, 7)
            if ($LASTEXITCODE -ne 0) { $commit = "" }
            
            # 获取当前tag（如果有）
            $tag = (git describe --tags --exact-match 2>$null)
            if ($LASTEXITCODE -ne 0) { $tag = "" }
            
            # 获取当前分支
            $branch = (git rev-parse --abbrev-ref HEAD 2>$null)
            if ($LASTEXITCODE -ne 0) { $branch = "" }
            
            # 获取远程仓库URL
            $remoteUrl = (git config --get remote.origin.url 2>$null)
            if ($LASTEXITCODE -ne 0) { $remoteUrl = "" }
            
            if ($remoteUrl -and -not $lib.source_url) {
                # 转换git URL为https URL
                if ($remoteUrl -match '^git@(.+):(.+)\.git$') {
                    $sourceUrl = "https://$($matches[1])/$($matches[2])"
                } elseif ($remoteUrl -match '^https?://.+$') {
                    $sourceUrl = $remoteUrl -replace '\.git$', ''
                }
            } elseif ($lib.source_url) {
                $sourceUrl = $lib.source_url
            }
            
            # 版本优先使用tag，否则使用commit hash
            if ($tag) {
                $version = $tag
            } elseif ($commit) {
                $version = "$branch@$commit"
            }
            
            Write-Host "  [GIT] 分支: $branch | Tag: $tag | Commit: $commit" -ForegroundColor Gray
        } catch {
            Write-Host "  [WARN] 获取Git信息失败: $_" -ForegroundColor DarkYellow
        }
        Pop-Location
    } else {
        Write-Host "  [INFO] 非Git仓库" -ForegroundColor DarkGray
    }
    
    # 更新库信息
    if ($version) {
        $lib.version = $version
    }
    if ($sourceUrl) {
        $lib.source_url = $sourceUrl
    }
    if ($commit) {
        $lib | Add-Member -NotePropertyName "commit_hash" -NotePropertyValue $commit -Force
    }
    
    $updatedLibs += $lib
}

# 更新JSON
$json.libraries = $updatedLibs
$json.last_updated = $today

# 保存文件
$json | ConvertTo-Json -Depth 10 | Set-Content $librariesFile -Encoding UTF8

Write-Host ""
Write-Host "=== 更新完成 ===" -ForegroundColor Cyan
Write-Host "清单文件已更新: $librariesFile" -ForegroundColor Green
Write-Host ""

# 显示汇总表格
Write-Host "=== 第三方库汇总 ===" -ForegroundColor Cyan
$table = @()
foreach ($lib in $updatedLibs) {
    $table += [PSCustomObject]@{
        名称 = $lib.name
        版本 = $lib.version
        类型 = $lib.type
        协议 = $lib.license
        用途 = $lib.purpose
    }
}
$table | Format-Table -AutoSize

Write-Host "提示: 手动编辑libraries.json可以补充库的显示名称、用途等信息" -ForegroundColor DarkGray
