# Common 公共模块

公共协议定义和通用工具模块。

## 目录结构

```
common/
├── proto/              # .proto源文件（手动编写，提交到Git）
│   ├── GameData.proto  # 数据库表结构定义
│   ├── message.proto   # 通信消息协议
│   └── services.proto  # 服务RPC接口定义
├── generated/          # protoc生成的C++代码（自动生成，不提交Git）
│   └── cpp/
│       ├── *.pb.h      # 生成的头文件
│       └── *.pb.cc     # 生成的源文件
├── CMakeLists.txt      # CMake构建配置
├── generate_proto.ps1  # 手动生成脚本（Windows）
└── README.md
```

## Proto文件说明

### GameData.proto (`gangstar::gamedata`命名空间)
定义存储在数据库中的数据表结构：
- `AccountData` - 账号表
- `PlayerData` - 玩家基础信息
- `ItemData` - 物品数据
- `BagData` - 背包
- `EquipData` - 装备栏
- `FriendData`/`FriendListData` - 好友
- `GuildData`/`GuildMemberData` - 公会
- `MailData` - 邮件
- `QuestData`/`PlayerQuestData` - 任务

### message.proto (`gangstar::message`命名空间)
定义模块间通信消息：
- 基础消息：`MsgHeader`, `CommonResp`
- 登录相关(100-199)：`LoginReq/Resp`, `SelectPlayerReq/Resp`, `CreatePlayerReq/Resp`, `LogoutReq`, `Heartbeat`
- 场景移动(200-299)：`MoveReq/Ntf`, `PlayerEnterSceneNtf`
- 战斗(300-399)：`AttackReq/Ntf`, `CastSkillReq/Ntf`, `AttrChangeNtf`
- 聊天(400-499)：`ChatReq/Ntf`
- 背包物品(500-599)：`UseItemReq`, `MoveItemReq`, `BagUpdateNtf`
- 服务器内部(10000+)：`LoadPlayerDataReq/Resp`, `SavePlayerDataReq`

### services.proto (`gangstar::services`命名空间)
定义服务RPC接口（以message为参数）：
- `LoginService` - 登录服务（Login/CreatePlayer/SelectPlayer/Logout）
- `SceneService` - 场景服务
- `BattleService` - 战斗服务
- `ChatService` - 聊天服务
- `ItemService` - 物品服务
- `DBProxyService` - 数据库代理服务
- `GuildService` - 公会服务
- `MailService` - 邮件服务
- `SocialService` - 社交服务
- `ServiceType` - 服务类型枚举

## 编译

### 自动生成（推荐）
CMake构建时会自动调用protoc生成代码：
```bash
cd build
cmake --build . --target common --config Release
```

### 手动生成（使用脚本）
```powershell
cd common
.\generate_proto.ps1
```

### 手动生成（使用cmake target）
```bash
cd build
cmake --build . --target regen_proto --config Release
```

## 使用方法

在代码中引入头文件即可使用：
```cpp
#include <GameData.pb.h>
#include <message.pb.h>
#include <services.pb.h>

// 使用示例
gangstar::gamedata::PlayerData player;
player.set_player_id(10001);
player.set_player_name("PlayerName");

gangstar::message::LoginReq login_req;
login_req.set_account_name("testuser");

gangstar::services::ServiceType type = gangstar::services::SERVICE_LOGIN;
```

在CMake中链接common库：
```cmake
target_link_libraries(your_target PRIVATE common)
```
