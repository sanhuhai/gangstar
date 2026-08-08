# Third Party Libraries

本目录用于存放项目使用的所有第三方开源库，**以库为单位**进行组织管理。

## 目录结构

```
third_party/
├── protobuf/         # Protocol Buffers - Google的数据序列化库
├── spdlog/           # 快速C++日志库
├── nlohmann_json/    # JSON for Modern C++
├── ...               # 其他第三方库，每个库一个独立文件夹
├── libraries.json    # 第三方库版本清单（核心文件）
├── update_libs.ps1   # PowerShell脚本：自动更新版本清单
├── .gitignore        # Git忽略规则
└── README.md         # 本说明文件
```

每个第三方库都有自己独立的目录，库内部保持其原生的目录结构。

## 版本清单管理 (libraries.json)

**[libraries.json](file:///e:/code/trae/gangstar/third_party/libraries.json)** 是第三方库的版本清单文件，记录所有库的详细信息，用于：

- **项目迁移**：快速在新环境中重新拉取所有依赖库
- **版本追踪**：记录每个库使用的具体版本
- **团队协作**：统一团队成员使用的库版本

### 清单字段说明

每个库条目包含以下字段：

| 字段 | 说明 | 示例 |
|------|------|------|
| `name` | 库目录名 | `protobuf` |
| `display_name` | 显示名称 | `Protocol Buffers` |
| `version` | 版本号（tag或commit） | `v3.25.3` 或 `main@abc1234` |
| `source_url` | 源码仓库地址 | `https://github.com/protocolbuffers/protobuf` |
| `license` | 开源协议 | `BSD-3-Clause` |
| `type` | 库类型：source/header-only/prebuilt | `source` |
| `path` | 相对路径 | `third_party/protobuf` |
| `added_date` | 添加日期 | `2026-08-09` |
| `purpose` | 用途说明 | `数据序列化/反序列化` |
| `notes` | 备注 | |

### 自动更新清单

添加完新库后，运行PowerShell脚本自动更新版本信息：

```powershell
# 在third_party目录下执行
.\update_libs.ps1
```

脚本会自动：
- 扫描所有库目录
- 获取Git仓库的tag、commit hash、分支信息
- 更新libraries.json中的版本信息
- 发现新库时自动添加条目
- 显示汇总表格

### 手动补充信息

自动脚本只能获取版本和URL信息，请手动编辑[libraries.json](file:///e:/code/trae/gangstar/third_party/libraries.json)补充：
- `display_name` - 库的显示名称
- `license` - 开源协议类型
- `type` - 库类型
- `purpose` - 在项目中的用途
- `notes` - 特殊说明

## 使用规范

### 1. 添加新库（Git子模块方式，推荐）

使用Git子模块添加新库，然后运行更新脚本：

```bash
# 1. 添加子模块到对应目录
git submodule add https://github.com/protocolbuffers/protobuf.git third_party/protobuf

# 2. （可选）切换到指定版本tag
cd third_party/protobuf
git checkout v3.25.3
cd ../..

# 3. 运行更新脚本，自动记录版本
cd third_party
.\update_libs.ps1

# 4. 手动编辑libraries.json补充协议、用途等信息
```

### 2. 添加新库（直接克隆方式）

如果不使用子模块，可以直接克隆：

```bash
# 1. 克隆到对应目录
git clone https://github.com/gabime/spdlog.git third_party/spdlog
cd third_party/spdlog
git checkout v1.13.0

# 2. 删除.git目录（如果不希望嵌套Git仓库）
# Remove-Item -Recurse -Force .git

# 3. 运行更新脚本
cd ..
.\update_libs.ps1
```

### 3. 预编译库

对于使用预编译二进制的库，同样以库名创建目录，内部按平台组织：

```
third_party/
└── some_lib/
    ├── include/          # 头文件
    ├── lib/
    │   ├── win64/        # Windows 64位库文件
    │   ├── linux64/      # Linux 64位库文件
    │   └── macos/        # macOS库文件
    └── LICENSE           # 开源协议文件
```

然后手动在libraries.json中添加条目。

### 4. Header-Only库

纯头文件库也直接以库名创建目录，保持其原生结构：

```
third_party/
└── nlohmann_json/
    ├── include/
    │   └── nlohmann/
    │       └── json.hpp
    └── LICENSE
```

### 5. 项目迁移：重新拉取所有库

根据[libraries.json](file:///e:/code/trae/gangstar/third_party/libraries.json)在新环境中恢复所有库：

```powershell
# PowerShell脚本示例：批量拉取所有库
$libs = Get-Content third_party/libraries.json -Raw | ConvertFrom-Json
foreach ($lib in $libs.libraries) {
    if ($lib.source_url -and -not (Test-Path $lib.path)) {
        Write-Host "Cloning $($lib.name)..."
        git clone $lib.source_url $lib.path
        if ($lib.version -match '^v\d') {
            Push-Location $lib.path
            git checkout $lib.version
            Pop-Location
        }
    }
}
```

### 6. CMake集成示例

在项目根目录的CMakeLists.txt中按需添加各个库：

```cmake
# 方式1：使用find_package（如果库已安装在系统中）
find_package(Protobuf REQUIRED)
target_link_libraries(your_target protobuf::libprotobuf)

# 方式2：直接指定路径
# protobuf
include_directories(${CMAKE_SOURCE_DIR}/third_party/protobuf/src)
add_subdirectory(third_party/protobuf/cmake)
target_link_libraries(your_target libprotobuf libprotoc)

# spdlog (header-only)
include_directories(${CMAKE_SOURCE_DIR}/third_party/spdlog/include)

# nlohmann_json (header-only)
include_directories(${CMAKE_SOURCE_DIR}/third_party/nlohmann_json/include)
```

## 注意事项

- 所有第三方库请遵循其对应的开源协议
- 建议在每个库目录中保留LICENSE文件
- 不要将编译生成的中间文件、构建目录（build/、out/等）提交到版本控制
- **添加新库后务必运行 `.\update_libs.ps1` 更新版本清单**
- **升级库版本后也要运行 `.\update_libs.ps1` 更新记录**
- 更新第三方库版本时请做好兼容性测试
