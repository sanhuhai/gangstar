# C++ MMO 双端共享模块详细设计

---

## 目录

1. [设计目标与原则](#1-设计目标与原则)
2. [目录结构](#2-目录结构)
3. [构建系统](#3-构建系统)
4. [消息协议层](#4-消息协议层)
5. [表格数据模块](#5-表格数据模块)
6. [通用基础类型](#6-通用基础类型)
7. [工具类](#7-工具类)
8. [代码生成工具](#8-代码生成工具)
9. [双端集成方式](#9-双端集成方式)

---

## 1. 设计目标与原则

### 1.1 核心目标

| 目标 | 说明 |
|------|------|
| **双端复用** | 服务器和客户端共享同一份代码，避免重复维护 |
| **零引擎依赖** | 纯 C++17 实现，不依赖 UE5 或任何游戏引擎 |
| **零第三方依赖** | 核心模块不依赖 Protobuf/FlatBuffers 等外部库（可选增强） |
| **头文件优先** | 模板和内联函数尽量 Header-Only，减少链接复杂度 |
| **跨平台** | 同时支持 Windows（服务器/客户端）和 Linux（服务器） |
| **可测试** | 每个模块独立可测，附带单元测试 |

### 1.2 设计原则

```
┌─────────────────────────────────────────────────────────────┐
│                    共享模块 (Shared)                         │
│                                                             │
│  ┌─────────┐  ┌──────────┐  ┌──────────┐  ┌────────────┐  │
│  │ 消息协议  │  │ 表格数据  │  │ 基础类型  │  │  工具类    │  │
│  │Protocol │  │TableData │  │  Core    │  │  Utils    │  │
│  └────┬────┘  └────┬─────┘  └────┬─────┘  └─────┬──────┘  │
│       │            │             │               │          │
├───────┴────────────┴─────────────┴───────────────┴──────────┤
│                                                             │
│  ┌──────────────────────┐    ┌──────────────────────────┐  │
│  │     UE5 客户端        │    │      C++ 游戏服务器        │  │
│  │  (Gangstar/Client)   │    │  (Gangstar/Server)       │  │
│  │                      │    │                          │  │
│  │  链接 Shared.lib     │    │  链接 Shared.a           │  │
│  │  #include "Shared/"  │    │  #include "Shared/"      │  │
│  └──────────────────────┘    └──────────────────────────┘  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 1.3 禁止依赖

- ❌ 禁止 `#include "CoreMinimal.h"` 或任何 UE 头文件
- ❌ 禁止 `FString` / `TArray` / `TMap` 等 UE 容器（用 STL 替代）
- ❌ 禁止 `UCLASS` / `USTRUCT` / `UPROPERTY` 等 UE 宏
- ❌ 禁止依赖任何第三方库（Protobuf 等作为可选增强，非必需）

### 1.4 命名规范

| 类别 | 规范 | 示例 |
|------|------|------|
| 命名空间 | `Gangstar::Shared::` | `Gangstar::Shared::Protocol` |
| 类名 | PascalCase | `MessageSerializer`, `DataTable` |
| 函数名 | PascalCase | `SerializeMessage()`, `LoadTable()` |
| 成员变量 | camelCase_ | `messageId_`, `tableData_` |
| 枚举 | PascalCase | `ErrorCode::InvalidMessage` |
| 宏 | UPPER_SNAKE_CASE | `SHARED_VERSION_MAJOR` |
| 文件名 | PascalCase | `MessageSerializer.h`, `DataTable.h` |

---

## 2. 目录结构

```
Gangstar/
├── Shared/                              # 共享模块根目录
│   ├── CMakeLists.txt                   # 顶层 CMake
│   │
│   ├── Include/                         # 公共头文件
│   │   └── Shared/
│   │       ├── SharedCore.h             # 汇总头文件
│   │       │
│   │       ├── Core/                    # 基础类型
│   │       │   ├── Types.h              # 基础类型定义
│   │       │   ├── IDGenerator.h        # ID 生成器
│   │       │   ├── ErrorCode.h          # 错误码枚举
│   │       │   ├── Result.h             # Result<T, E> 类型
│   │       │   └── Singleton.h          # 单例模板
│   │       │
│   │       ├── Protocol/                # 消息协议
│   │       │   ├── MessageID.h          # 消息 ID 枚举
│   │       │   ├── MessageBase.h        # 消息基类
│   │       │   ├── MessageSerializer.h  # 序列化器
│   │       │   ├── MessageDispatcher.h  # 消息分发器
│   │       │   ├── MessageFactory.h     # 消息工厂
│   │       │   ├── ByteBuffer.h         # 二进制缓冲区
│   │       │   └── Messages/            # 具体消息定义
│   │       │       ├── LoginMessages.h  # 登录相关
│   │       │       ├── GameMessages.h   # 游戏相关
│   │       │       ├── ChatMessages.h   # 聊天相关
│   │       │       ├── CombatMessages.h # 战斗相关
│   │       │       └── SystemMessages.h # 系统消息
│   │       │
│   │       ├── TableData/               # 表格数据
│   │       │   ├── DataTable.h          # 表格基类模板
│   │       │   ├── TableLoader.h        # 表格加载器
│   │       │   ├── TableQuery.h         # 表格查询器
│   │       │   ├── TableValidator.h     # 表格校验器
│   │       │   └── Tables/              # 具体表格定义
│   │       │       ├── ItemTable.h      # 物品表
│   │       │       ├── SkillTable.h     # 技能表
│   │       │       ├── CharacterTable.h # 角色属性表
│   │       │       ├── MonsterTable.h   # 怪物表
│   │       │       ├── QuestTable.h     # 任务表
│   │       │       └── DropTable.h      # 掉落表
│   │       │
│   │       └── Utils/                   # 工具类
│   │           ├── MathUtils.h          # 数学工具
│   │           ├── StringUtils.h        # 字符串工具
│   │           ├── TimeUtils.h          # 时间工具
│   │           ├── CryptoUtils.h        # 加密/哈希
│   │           ├── RandomUtils.h        # 随机数
│   │           ├── FileUtils.h          # 文件工具
│   │           └── CompressUtils.h      # 压缩工具
│   │
│   ├── Source/                          # 实现文件
│   │   ├── Protocol/
│   │   │   ├── ByteBuffer.cpp
│   │   │   ├── MessageSerializer.cpp
│   │   │   ├── MessageDispatcher.cpp
│   │   │   └── MessageFactory.cpp
│   │   ├── TableData/
│   │   │   ├── TableLoader.cpp
│   │   │   └── TableValidator.cpp
│   │   └── Utils/
│   │       ├── StringUtils.cpp
│   │       ├── TimeUtils.cpp
│   │       ├── CryptoUtils.cpp
│   │       └── CompressUtils.cpp
│   │
│   ├── Tests/                           # 单元测试
│   │   ├── CMakeLists.txt
│   │   ├── CoreTests.cpp
│   │   ├── ProtocolTests.cpp
│   │   ├── TableDataTests.cpp
│   │   └── UtilsTests.cpp
│   │
│   └── Tools/                           # 代码生成工具
│       ├── MessageGen/                   # 消息ID自动生成
│       │   └── generate_message_ids.py
│       └── TableGen/                     # 表格→C++代码生成
│           ├── generate_table_code.py
│           └── validate_tables.py
│
├── Client/                              # UE5 客户端
│   └── ...
│
└── Server/                              # C++ 游戏服务器
    └── ...
```

---

## 3. 构建系统

### 3.1 顶层 CMakeLists.txt

```cmake
# Shared/CMakeLists.txt
cmake_minimum_required(VERSION 3.20)
project(GangstarShared VERSION 1.0.0 LANGUAGES CXX)

# C++17 标准
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# 编译选项
if(MSVC)
    add_compile_options(/W4 /WX /utf-8)
    add_compile_options(/wd4251)
else()
    add_compile_options(-Wall -Wextra -Wpedantic -Werror)
endif()

# 共享库或静态库（根据需求切换）
option(BUILD_SHARED_LIBS "Build shared library" OFF)
option(BUILD_TESTS "Build unit tests" ON)

# 源文件收集
file(GLOB_RECURSE SHARED_HEADERS
    "${CMAKE_CURRENT_SOURCE_DIR}/Include/Shared/*.h"
)

file(GLOB_RECURSE SHARED_SOURCES
    "${CMAKE_CURRENT_SOURCE_DIR}/Source/*.cpp"
)

# 创建静态库
add_library(GangstarShared STATIC ${SHARED_SOURCES} ${SHARED_HEADERS})
target_include_directories(GangstarShared
    PUBLIC
        $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/Include>
        $<INSTALL_INTERFACE:include>
)
target_compile_features(GangstarShared PUBLIC cxx_std_17)

# 平台定义
if(WIN32)
    target_compile_definitions(GangstarShared PUBLIC SHARED_PLATFORM_WINDOWS)
elseif(UNIX)
    target_compile_definitions(GangstarShared PUBLIC SHARED_PLATFORM_LINUX)
endif()

# Debug 模式下启用地址消毒器
if(CMAKE_BUILD_TYPE STREQUAL "Debug" AND NOT MSVC)
    target_compile_options(GangstarShared PRIVATE -fsanitize=address)
    target_link_options(GangstarShared PRIVATE -fsanitize=address)
endif()

# 测试
if(BUILD_TESTS)
    enable_testing()
    add_subdirectory(Tests)
endif()

# 安装
install(TARGETS GangstarShared
    EXPORT GangstarSharedTargets
    ARCHIVE DESTINATION lib
    LIBRARY DESTINATION lib
)
install(DIRECTORY Include/ DESTINATION include)
```

### 3.2 测试 CMakeLists.txt

```cmake
# Shared/Tests/CMakeLists.txt
find_package(GTest REQUIRED)

file(GLOB TEST_SOURCES "${CMAKE_CURRENT_SOURCE_DIR}/*.cpp")

add_executable(GangstarSharedTests ${TEST_SOURCES})
target_link_libraries(GangstarSharedTests PRIVATE GangstarShared GTest::GTest GTest::Main)
target_include_directories(GangstarSharedTests PRIVATE ${CMAKE_SOURCE_DIR}/Include)

include(GoogleTest)
gtest_discover_tests(GangstarSharedTests)
```

---

## 4. 消息协议层

### 4.1 设计思路

```
┌──────────────────────────────────────────────────────────────┐
│                      消息协议层架构                            │
│                                                              │
│  ┌─────────────┐    ┌──────────────┐    ┌─────────────────┐ │
│  │ MessageID.h  │    │  MessageBase │    │   ByteBuffer    │ │
│  │  消息ID枚举   │───→│   消息基类    │───→│  二进制读写缓冲  │ │
│  └─────────────┘    └──────────────┘    └─────────────────┘ │
│                              │                                │
│         ┌────────────────────┼────────────────────┐          │
│         ▼                    ▼                    ▼          │
│  ┌──────────────┐  ┌──────────────────┐  ┌──────────────┐  │
│  │  Serializer  │  │   Dispatcher     │  │   Factory    │  │
│  │  序列化/反序列 │  │   消息分发/订阅   │  │  消息工厂     │  │
│  └──────────────┘  └──────────────────┘  └──────────────┘  │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │                  Messages/ (具体消息)                   │   │
│  │  LoginMessages │ GameMessages │ ChatMessages │ ...    │   │
│  └──────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────┘
```

### 4.2 消息帧格式

```
完整的消息帧格式：
┌──────────┬──────────┬──────────┬──────────────┐
│  Magic   │  Length  │  MsgID   │   Payload    │
│  2 bytes │  4 bytes │  2 bytes │  N bytes     │
└──────────┴──────────┴──────────┴──────────────┘

Magic: 0xABCD (用于校验)
Length: Payload 长度（不含头部）
MsgID: 消息 ID
Payload: 消息体
```

### 4.3 MessageID — 消息 ID 枚举

```cpp
// Shared/Include/Shared/Protocol/MessageID.h
#pragma once
#include <cstdint>

namespace Gangstar {
namespace Shared {
namespace Protocol {

/**
 * 消息 ID 枚举
 *
 * 分段规则：
 *   0000 - 0FFF : 系统消息（心跳、错误、时间同步）
 *   1000 - 1FFF : 登录/认证消息
 *   2000 - 2FFF : 游戏逻辑消息（移动、交互）
 *   3000 - 3FFF : 战斗消息
 *   4000 - 4FFF : 聊天/社交消息
 *   5000 - 5FFF : 物品/背包消息
 *   6000 - 6FFF : 任务消息
 *   7000 - 7FFF : 队伍/公会消息
 *   8000 - 8FFF : 交易/拍卖消息
 *   9000 - 9FFF : 邮件/通知消息
 *   A000 - EFFF : 预留
 *   F000 - FFFF : 内部/调试消息
 */
enum class MessageID : uint16_t
{
    // ===== 系统消息 (0x0000 - 0x0FFF) =====
    HeartbeatRequest    = 0x0001,
    HeartbeatResponse   = 0x0002,
    TimeSyncRequest     = 0x0003,
    TimeSyncResponse    = 0x0004,
    ErrorNotify         = 0x0005,
    KickNotify          = 0x0006,
    ServerShutdownNotify = 0x0007,

    // ===== 登录消息 (0x1000 - 0x1FFF) =====
    LoginRequest        = 0x1001,
    LoginResponse       = 0x1002,
    LogoutRequest       = 0x1003,
    LogoutResponse      = 0x1004,
    CreateCharacterReq  = 0x1011,
    CreateCharacterRes  = 0x1012,
    DeleteCharacterReq  = 0x1013,
    DeleteCharacterRes  = 0x1014,
    SelectCharacterReq  = 0x1015,
    SelectCharacterRes  = 0x1016,
    CharacterListReq    = 0x1017,
    CharacterListRes    = 0x1018,
    EnterWorldRequest   = 0x1021,
    EnterWorldResponse  = 0x1022,
    ReconnectRequest    = 0x1031,
    ReconnectResponse   = 0x1032,

    // ===== 游戏逻辑消息 (0x2000 - 0x2FFF) =====
    MoveRequest         = 0x2001,
    MoveNotify          = 0x2002,
    TeleportNotify      = 0x2003,
    InteractRequest     = 0x2011,
    InteractResponse    = 0x2012,
    UseItemRequest      = 0x2021,
    UseItemResponse     = 0x2022,
    EquipItemRequest    = 0x2023,
    EquipItemResponse   = 0x2024,

    // ===== 战斗消息 (0x3000 - 0x3FFF) =====
    AttackRequest       = 0x3001,
    AttackNotify        = 0x3002,
    SkillCastRequest    = 0x3011,
    SkillCastNotify     = 0x3012,
    DamageNotify        = 0x3021,
    HealNotify          = 0x3022,
    BuffApplyNotify     = 0x3023,
    BuffRemoveNotify    = 0x3024,
    DeathNotify         = 0x3031,
    RespawnRequest      = 0x3032,
    RespawnResponse     = 0x3033,

    // ===== 聊天/社交消息 (0x4000 - 0x4FFF) =====
    ChatSendRequest     = 0x4001,
    ChatBroadcastNotify = 0x4002,
    PrivateChatRequest  = 0x4003,
    PrivateChatNotify   = 0x4004,
    EmoteRequest        = 0x4011,
    EmoteNotify         = 0x4012,

    // ===== 物品/背包消息 (0x