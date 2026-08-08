# C++ MMO 客户端 UE5.8 详细架构设计

---

## 目录

1. [UE5.8 引擎架构总览](#1-ue58-引擎架构总览)
2. [应用主循环与 GameFramework](#2-应用主循环与-gameframework)
3. [渲染引擎模块](#3-渲染引擎模块)
4. [游戏逻辑层](#4-游戏逻辑层)
5. [网络层](#5-网络层)
6. [资源管理与流式加载](#6-资源管理与流式加载)
7. [UI 系统](#7-ui-系统)
8. [音频系统](#8-音频系统)
9. [物理系统](#9-物理系统)
10. [AI 系统](#10-ai-系统)
11. [动画系统](#11-动画系统)
12. [性能与优化](#12-性能与优化)

---

## 1. UE5.8 引擎架构总览

### 1.1 核心启动流程

```
UEngine::Init()
  └→ UGameEngine::Init()
       ├→ GameInstance 初始化
       ├→ 加载启动地图
       │    └→ UWorld::InitializeActorsForPlay()
       │         ├→ AGameMode::InitGame()
       │         ├→ AGameState 创建
       │         ├→ APlayerController 创建
       │         ├→ APawn / ACharacter 生成
       │         └→ BeginPlay() 调用
       └→ UGameEngine::Tick()
            ├→ World->Tick(DeltaSeconds)
            │    ├→ TickGroups: TG_PrePhysics → TG_DuringPhysics → TG_PostPhysics
            │    └→ TG_PostUpdateWork → TG_LastDemotable → TG_NewlySpawned
            ├→ 网络复制处理
            └→ 渲染帧提交
```

### 1.2 MMOGameInstance 设计

```cpp
// 自定义 GameInstance — MMO 客户端全局单例
UCLASS(config=Game)
class UMMOGameInstance : public UGameEngine
{
    GENERATED_BODY()

public:
    // 全局管理器
    UPROPERTY()
    UMMOAssetManager* AssetManager;

    UPROPERTY()
    UMMONetworkManager* NetworkManager;

    UPROPERTY()
    UMMOEventBus* EventBus;

    // 全局配置
    UPROPERTY(Config)
    FMMOClientConfig ClientConfig;

    // 平台适配
    virtual void Init() override;
    virtual void Shutdown() override;

    // 场景切换
    UFUNCTION(BlueprintCallable)
    void TravelToLevel(const FName& LevelName, const FMMOTravelParams& Params);

    // 断线重连
    void OnNetworkDisconnected();
    void OnNetworkReconnected();
};
```

### 1.3 模块分层架构

```
┌──────────────────────────────────────────────────────────────┐
│  UE5.8 Engine Layer (不可修改)                                 │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │ Nanite  │ │  Lumen   │ │  Chaos   │ │ Enhanced Input   │ │
│  │ 虚拟几何 │ │ 动态全局光│ │  物理引擎 │ │   增强输入系统     │ │
│  └─────────┘ └──────────┘ └──────────┘ └──────────────────┘ │
├──────────────────────────────────────────────────────────────┤
│  GameFramework Layer (框架层)                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │GameMode  │ │GameState │ │PlayerCnt │ │GameInstance   │  │
│  │ 游戏模式  │ │ 游戏状态  │ │ 玩家控制器│ │   游戏实例     │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
├──────────────────────────────────────────────────────────────┤
│  业务逻辑层 (Gameplay)                                         │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │ GAS      │ │MassEntity│ │StateTree │ │ CommonUI      │  │
│  │ 技能系统  │ │ 大规模实体 │ │ 状态树   │ │  通用UI框架    │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
├──────────────────────────────────────────────────────────────┤
│  MMO 专用层 (Custom)                                          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │ 网络同步  │ │ 资源流式  │ │ 事件总线  │ │  战斗系统      │  │
│  │ Iris扩展 │ │ WorldPart│ │ EventBus │ │  CombatCore   │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

---

## 2. 应用主循环与 GameFramework

### 2.1 UE5.8 Tick 管线详解

UE5.8 的 Tick 分为多个 TickGroup，按序执行：

```cpp
// 自定义 Tick 函数注册
class UMMOActorComponent : public UActorComponent
{
    // 注册到特定 TickGroup
    PrimaryComponentTick.TickGroup = TG_DuringPhysics;

    // Tick 依赖链 — 确保执行顺序
    PrimaryComponentTick.AddPrerequisite(OtherComponent, OtherComponent->PrimaryComponentTick);
};
```

| TickGroup | 执行时机 | 典型用途 |
|-----------|---------|---------|
| TG_PrePhysics | 物理模拟前 | 输入处理、AI 决策、动画更新 |
| TG_DuringPhysics | 物理模拟中 | 物理约束、布料模拟 |
| TG_PostPhysics | 物理模拟后 | 相机更新、跟随逻辑 |
| TG_PostUpdateWork | 更新后期 | 粒子系统、特效更新 |
| TG_LastDemotable | 可降级 | 非关键视觉效果 |
| TG_NewlySpawned | 新生成 Actor | 首次 Tick 初始化 |

### 2.2 MMO GameMode 设计

```cpp
UCLASS()
class AMMOGameMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    // 登录流程
    virtual void PreLogin(const FString& Options, const FString& Address,
                          const FUniqueNetIdRepl& UniqueId, FString& ErrorMessage) override;
    virtual APlayerController* Login(UPlayer* NewPlayer, ENetRole InRemoteRole,
                                     const FString& Portal, const FString& Options,
                                     const FUniqueNetIdRepl& UniqueId, FString& ErrorMessage) override;
    virtual void PostLogin(APlayerController* NewPlayer) override;

    // 断线处理
    virtual void Logout(AController* Exiting) override;

    // 玩家重生
    virtual void RestartPlayer(AController* NewPlayer) override;
    virtual AActor* ChoosePlayerStart(AController* Player) override;

    // 世界初始化
    virtual void InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage) override;
    virtual void InitGameState() override;

protected:
    // MMO 专用：大世界玩家分布管理
    UPROPERTY()
    UMMOPlayerSpawnManager* PlayerSpawnManager;

    // 副本管理
    UPROPERTY()
    UMMODungeonManager* DungeonManager;
};
```

### 2.3 PlayerController 设计

```cpp
UCLASS()
class AMMOPlayerController : public APlayerController
{
    GENERATED_BODY()

public:
    virtual void BeginPlay() override;
    virtual void SetupInputComponent() override;
    virtual void Tick(float DeltaTime) override;

    // Enhanced Input 绑定
    UPROPERTY(EditDefaultsOnly, Category = "Input")
    UInputMappingContext* DefaultMappingContext;

    UPROPERTY(EditDefaultsOnly, Category = "Input")
    UInputAction* MoveAction;

    UPROPERTY(EditDefaultsOnly, Category = "Input")
    UInputAction* LookAction;

    UPROPERTY(EditDefaultsOnly, Category = "Input")
    UInputAction* JumpAction;

    UPROPERTY(EditDefaultsOnly, Category = "Input")
    UInputAction* AttackAction;

    // 相机管理
    UPROPERTY()
    UMMOCameraComponent* CameraComponent;

    // UI 管理
    UPROPERTY()
    UMMOHUD* MMO_HUD;

    // 网络延迟补偿
    float GetPingInMilliseconds() const;

protected:
    void OnMove(const FInputActionValue& Value);
    void OnLook(const FInputActionValue& Value);
    void OnAttack(const FInputActionValue& Value);
    void OnJump(const FInputActionValue& Value);
};
```

### 2.4 PlayerState 与 GameState 设计

```cpp
// PlayerState — 存储玩家持久数据，随网络复制
UCLASS()
class AMMOPlayerState : public APlayerState
{
    GENERATED_BODY()

public:
    UPROPERTY(Replicated)
    int32 PlayerLevel;

    UPROPERTY(Replicated)
    int32 PlayerExperience;

    UPROPERTY(Replicated)
    FString GuildName;

    UPROPERTY(Replicated)
    FMMOCharacterStats CharacterStats;

    UPROPERTY(Replicated)
    TArray<FMMOInventoryItem> Inventory;

    virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;
};

// GameState — 存储全局游戏状态
UCLASS()
class AMMOGameState : public AGameStateBase
{
    GENERATED_BODY()

public:
    UPROPERTY(Replicated)
    float GameTime;

    UPROPERTY(Replicated)
    TArray<FMMOWorldEvent> ActiveWorldEvents;

    UPROPERTY(Replicated)
    FMMOServerInfo ServerInfo;
};
```

---

## 3. 渲染引擎模块

### 3.1 Nanite 虚拟几何系统

UE5.8 的 Nanite 是 MMO 大世界渲染的核心：

```cpp
// 启用 Nanite 的静态网格体设置
UCLASS()
class UMMORenderSettings : public UDeveloperSettings
{
    // Nanite 全局开关
    UPROPERTY(Config, EditDefaultsOnly)
    bool bEnableNanite = true;

    // Nanite 像素误差阈值（越小精度越高）
    UPROPERTY(Config, EditDefaultsOnly)
    float NanitePixelError = 1.0f;

    // 回退网格体百分比（远距离回退到传统 LOD）
    UPROPERTY(Config, EditDefaultsOnly)
    float NaniteFallbackPercent = 5.0f;
};
```

**Nanite 在 MMO 中的关键配置：**

| 场景 | 像素误差 | 回退百分比 | 说明 |
|------|---------|-----------|------|
| 英雄角色 | 0.5 | 0% | 完全不回退，最高精度 |
| NPC/怪物 | 1.0 | 10% | 远距离可回退 |
| 建筑/地形 | 1.5 | 20% | 大量静态几何体 |
| 植被/装饰 | 2.0 | 30% | 非关键细节 |

**Nanite 性能优化：**

```cpp
// 运行时动态调整 Nanite 质量
void UMMORenderManager::UpdateNaniteQuality(float TargetFPS)
{
    static IConsoleVariable* NanitePixelErrorCVar =
        IConsoleManager::Get().FindConsoleVariable(TEXT("r.Nanite.MaxPixelsPerEdge"));

    float CurrentFPS = 1.0f / FApp::GetDeltaTime();
    if (CurrentFPS < TargetFPS * 0.9f)
    {
        // 降低 Nanite 精度以提升帧率
        NanitePixelErrorCVar->Set(2.0f);
    }
    else if (CurrentFPS > TargetFPS * 1.1f)
    {
        // 提高 Nanite 精度
        NanitePixelErrorCVar->Set(1.0f);
    }
}
```

### 3.2 Lumen 动态全局光照

```cpp
// Lumen 配置
UCLASS()
class UMMOLumenSettings : public UDeveloperSettings
{
    // 使用硬件光线追踪（更高精度）
    UPROPERTY(Config, EditDefaultsOnly)
    bool bUseHardwareRayTracing = true;

    // 软件光线追踪（兼容性更好）
    UPROPERTY(Config, EditDefaultsOnly)
    bool bUseSoftwareRayTracing = false;

    // Lumen 场景更新距离
    UPROPERTY(Config, EditDefaultsOnly)
    float LumenSceneUpdateDistance = 20000.0f;

    // 反射质量
    UPROPERTY(Config, EditDefaultsOnly)
    ELumenReflectionQuality ReflectionQuality = ELumenReflectionQuality::High;

    // 半透明体积光照
    UPROPERTY(Config, EditDefaultsOnly)
    bool bEnableTranslucentVolume = true;
};
```

**MMO 场景中的 Lumen 策略：**

| 区域类型 | 光照方案 | 原因 |
|---------|---------|------|
| 主城/室内 | Lumen Full | 动态光照变化多，需要高质量 |
| 野外大世界 | Lumen + 烘焙混合 | 远处用烘焙，近处用 Lumen |
| 副本/地下城 | Lumen 或 纯烘焙 | 光照环境固定，烘焙更高效 |
| 远距离 | 纯烘焙 | 性能优先，视觉差异可接受 |

### 3.3 Virtual Shadow Maps (VSM)

```cpp
// 虚拟阴影贴图配置
void UMMORenderManager::ConfigureShadowMaps()
{
    // 启用 VSM
    IConsoleManager::Get().FindConsoleVariable(TEXT("r.Shadow.Virtual.Enable"))->Set(1);

    // 阴影贴图分辨率
    // 默认 4096，MMO 大世界建议 8192
    IConsoleManager::Get().FindConsoleVariable(
        TEXT("r.Shadow.Virtual.ResolutionLodBiasDirectional"))->Set(-1);

    // 阴影缓存
    IConsoleManager::Get().FindConsoleVariable(
        TEXT("r.Shadow.Virtual.Cache.StaticSeparate"))->Set(1);

    // 仅对关键光源启用高质量阴影
    IConsoleManager::Get().FindConsoleVariable(
        TEXT("r.Shadow.Virtual.MaxPhysicalPages"))->Set(4096);
}
```

### 3.4 MMO 渲染管线定制

```cpp
// 自定义渲染 Pass
UCLASS()
class UMMORenderPipeline : public UObject
{
public:
    // 渲染优先级管理
    void SetupMMOViewFamily(FSceneViewFamily& ViewFamily);

    // 自定义后处理
    void AddMMOPostProcess(FPostProcessSettings& Settings);

    // MMO 特有：大量角色可见性管理
    void CullMMOCharacters(const TArray<AMMOCharacter*>& Characters,
                           const FConvexVolume& ViewFrustum);

    // LOD 与距离策略
    struct FMMORenderDistance
    {
        float CharacterDetail = 5000.0f;   // 角色精细渲染距离
        float NPC_Detail = 3000.0f;         // NPC 精细渲染距离
        float BuildingDetail = 15000.0f;    // 建筑精细渲染距离
        float TerrainDetail = 30000.0f;     // 地形精细渲染距离
        float FoliageCull = 8000.0f;         // 植被裁剪距离
    };

    FMMORenderDistance RenderDistance;
};
```

### 3.5 Niagara VFX 特效系统

```cpp
// MMO 技能特效管理器
UCLASS()
class UMMOVFXManager : public UObject
{
    GENERATED_BODY()

public:
    // 特效池化 — 避免频繁创建销毁
    UPROPERTY()
    TMap<FName, UNiagaraComponent*> VFXPool;

    UFUNCTION()
    UNiagaraComponent* GetPooledVFX(FName VFXName);

    UFUNCTION()
    void ReturnToPool(UNiagaraComponent* VFX);

    // 特效 LOD — 根据距离和质量设置降级
    void SetVFXLOD(UNiagaraComponent* VFX, float DistanceToCamera);

    // 屏幕空间特效数量限制
    UPROPERTY(Config)
    int32 MaxScreenVFX = 200;
};
```

---

## 4. 游戏逻辑层

### 4.1 GameplayAbilitySystem (GAS) 深度集成

GAS 是 UE5 中 MMO 技能系统的核心框架：

```cpp
// ============= AbilitySystemComponent =============
UCLASS()
class UMMOAbilitySystemComponent : public UAbilitySystemComponent
{
    GENERATED_BODY()

public:
    // 初始化属性集
    virtual void InitAbilityActorInfo(AActor* InOwnerActor, AActor* InAvatarActor) override;

    // 技能激活
    UFUNCTION(BlueprintCallable)
    bool TryActivateAbilityByTag(const FGameplayTagContainer& AbilityTags);

    // 冷却管理
    UFUNCTION(BlueprintCallable)
    float GetCooldownRemaining(const FGameplayTag& CooldownTag);

    // 资源管理（法力/怒气/能量）
    UFUNCTION(BlueprintCallable)
    bool HasEnoughResource(const FGameplayTag& ResourceTag, float Amount);

    // 伤害处理
    UFUNCTION()
    void HandleDamage(const FGameplayEffectSpec& DamageSpec);

    // Buff/Debuff 管理
    UFUNCTION(BlueprintCallable)
    int32 GetActiveBuffCountByTag(const FGameplayTag& BuffTag);

protected:
    // 属性集缓存
    UPROPERTY()
    UMMOAttributeSet* AttributeSet;
};

// ============= MMO 属性集 =============
UCLASS()
class UMMOAttributeSet : public UAttributeSet
{
    GENERATED_BODY()

public:
    // 基础属性
    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_Health)
    FGameplayAttributeData Health;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, Health)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_MaxHealth)
    FGameplayAttributeData MaxHealth;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, MaxHealth)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_Mana)
    FGameplayAttributeData Mana;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, Mana)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_MaxMana)
    FGameplayAttributeData MaxMana;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, MaxMana)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_Stamina)
    FGameplayAttributeData Stamina;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, Stamina)

    // 战斗属性
    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_AttackPower)
    FGameplayAttributeData AttackPower;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, AttackPower)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_Defense)
    FGameplayAttributeData Defense;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, Defense)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_CriticalChance)
    FGameplayAttributeData CriticalChance;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, CriticalChance)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_CriticalDamage)
    FGameplayAttributeData CriticalDamage;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, CriticalDamage)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_MoveSpeed)
    FGameplayAttributeData MoveSpeed;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, MoveSpeed)

    UPROPERTY(BlueprintReadOnly, ReplicatedUsing = OnRep_Level)
    FGameplayAttributeData Level;
    ATTRIBUTE_ACCESSORS(UMMOAttributeSet, Level)

    // 属性变化前回调（Clamp 等）
    virtual void PreAttributeChange(const FGameplayAttribute& Attribute, float& NewValue) override;

    // 属性变化后回调
    virtual void PostGameplayEffectExecute(const FGameplayEffectModCallbackData& Data) override;

    // 复制回调
    UFUNCTION()
    void OnRep_Health(const FGameplayAttributeData& OldHealth);

    UFUNCTION()
    void OnRep_MaxHealth(const FGameplayAttributeData& OldMaxHealth);

    UFUNCTION()
    void OnRep_Mana(const FGameplayAttributeData& OldMana);

    UFUNCTION()
    void OnRep_MaxMana(const FGameplayAttributeData& OldMaxMana);

    UFUNCTION()
    void OnRep_Stamina(const FGameplayAttributeData& OldStamina);

    UFUNCTION()
    void OnRep_AttackPower(const FGameplayAttributeData& OldAttackPower);

    UFUNCTION()
    void OnRep_Defense(const FGameplayAttributeData& OldDefense);

    UFUNCTION()
    void OnRep_CriticalChance(const FGameplayAttributeData& OldCriticalChance);

    UFUNCTION()
    void OnRep_CriticalDamage(const FGameplayAttributeData& OldCriticalDamage);

    UFUNCTION()
    void OnRep_MoveSpeed(const FGameplayAttributeData& OldMoveSpeed);

    UFUNCTION()
    void OnRep_Level(const FGameplayAttributeData& OldLevel);
};

// ============= GameplayAbility 基类 =============
UCLASS()
class UMMOGameplayAbility : public UGameplayAbility
{
    GENERATED_BODY()

public:
    // 技能配置
    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    FGameplayTag AbilityTag;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    FGameplayTagContainer AbilityTags;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    float CooldownDuration;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    float ManaCost;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    float CastTime;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    bool bCanMoveWhileCasting;

    // 技能阶段
    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    UAnimMontage* CastMontage;

    UPROPERTY(EditDefaultsOnly, Category = "MMO|Ability")
    UAnimMontage* ExecuteMontage;

    // 技能激活
    virtual void ActivateAbility(const FGameplayAbilitySpecHandle Handle,
                                 const FGameplayAbilityActorInfo* ActorInfo,
                                 const FGameplayAbilityActivationInfo ActivationInfo,
                                 const FGameplayEventData* TriggerEventData) override;

    // 技能结束
    virtual void EndAbility(const FGameplayAbilitySpecHandle Handle,
                            const FGameplayAbilityActorInfo* ActorInfo,
                            const FGameplayAbilityActivationInfo ActivationInfo,
                            bool bReplicateEndAbility,
                            bool bWasCancelled) override;

    // 网络策略
    virtual EGameplayAbilityNetExecutionPolicy GetNetExecutionPolicy() const override
    {
        // MMO 技能默认使用服务器权威
        return EGameplayAbilityNetExecutionPolicy::ServerInitiated;
    }

protected:
    // 技能阶段队列
    void StartCastPhase();
    void StartExecutePhase();
    void OnCastComplete();
    void OnExecuteComplete();

    // 目标选择
    UFUNCTION(BlueprintCallable)
    void SelectTarget(const FGameplayAbilityTargetDataHandle& TargetData);

    // 伤害计算
    UFUNCTION(BlueprintCallable)
    float CalculateDamage(const FGameplayAttributeData& BaseDamage,
                          const FGameplayAttributeData& TargetDefense);
};

// ============= GameplayEffect 示例 =============
// 伤害 GameplayEffect
// 在蓝图中配置：
// - Duration Policy: Instant
// - Modifiers:
//   - Health: -BaseDamage（通过 SetByCaller 动态传入）
// - GameplayCues: 播放受击特效和音效

// Buff GameplayEffect
// 在蓝图中配置：
// - Duration Policy: Has Duration（如 30秒）
// - Modifiers:
//   - AttackPower: +20%
//   - MoveSpeed: +15%
// - Period: 0（无周期效果）
// - Stacking: Aggregate by Target
```

### 4.2 MassEntity 大规模实体系统

MassEntity 是 UE5.8 中用于管理大量 NPC 实体的 ECS 框架：

```cpp
// ============= MassEntity NPC 管理器 =============
UCLASS()
class UMMOMassEntityManager : public UObject
{
    GENERATED_BODY()

public:
    // 初始化 Mass 系统
    void InitializeMassSystems();

    // 生成大量 NPC
    void SpawnNPCBatch(const TArray<FNPCSpawnData>& SpawnDataList);

    // 销毁 NPC
    void DespawnNPC(const FMassEntityHandle& Entity);

    // 批量更新
    void ProcessMassEntities(float DeltaTime);

protected:
    UPROPERTY()
    UMassEntitySubsystem* MassEntitySubsystem;

    UPROPERTY()
    TArray<UMassProcessor*> MassProcessors;
};

// ============= Mass Fragment 定义 =============
// NPC 位置 Fragment
USTRUCT()
struct FMMONPCTransformFragment : public FMassFragment
{
    GENERATED_BODY()

    UPROPERTY()
    FTransform Transform;

    UPROPERTY()
    FVector Velocity;
};

// NPC 状态 Fragment
USTRUCT()
struct FMMONPCStateFragment : public FMassFragment
{
    GENERATED_BODY()

    UPROPERTY()
    ENPCState CurrentState;  // Idle, Patrol, Combat, Dead

    UPROPERTY()
    float StateTimer;

    UPROPERTY()
    int32 PatrolPathIndex;
};

// NPC 渲染 Fragment
USTRUCT()
struct FMMONPCRenderFragment : public FMassFragment
{
    GENERATED_BODY()

    UPROPERTY()
    UStaticMesh* Mesh;

    UPROPERTY()
    TArray<UMaterialInterface*> Materials;

    UPROPERTY()
    float LODSignificance;
};

// ============= Mass Processor 示例 =============
UCLASS()
class UMMONPCMovementProcessor : public UMassProcessor
{
    GENERATED_BODY()

public:
    UMMONPCMovementProcessor()
    {
        // 设置为在物理模拟前执行
        ExecutionOrder.ExecuteInGroup = UE::Mass::ProcessorGroupNames::Movement;
    }

    virtual void ConfigureQueries() override
    {
        // 查询需要移动的 NPC
        EntityQuery.AddRequirement<FMMONPCTransformFragment>(EMassFragmentAccess::ReadWrite);
        EntityQuery.AddRequirement<FMMONPCStateFragment>(EMassFragmentAccess::ReadOnly);
        EntityQuery.AddTagRequirement<FTagNPCAlive>(EMassFragmentPresence::All);
    }

    virtual void Execute(FMassEntityManager& EntityManager, FMassExecutionContext& Context) override
    {
        EntityQuery.ForEachEntityChunk(EntityManager, Context,
            [](FMassExecutionContext& Context)
            {
                auto& Transforms = Context.GetMutableFragmentView<FMMONPCTransformFragment>();
                const auto& States = Context.GetFragmentView<FMMONPCStateFragment>();

                const int32 NumEntities = Context.GetNumEntities();
                for (int32 i = 0; i < NumEntities; ++i)
                {
                    FMMONPCTransformFragment& Transform = Transforms[i];
                    const FMMONPCStateFragment& State = States[i];

                    switch (State.CurrentState)
                    {
                    case ENPCState::Patrol:
                        UpdatePatrolMovement(Transform, State);
                        break;
                    case ENPCState::Combat:
                        UpdateCombatMovement(Transform, State);
                        break;
                    case ENPCState::Idle:
                    default:
                        break;
                    }
                }
            });
    }

private:
    void UpdatePatrolMovement(FMMONPCTransformFragment& Transform,
                              const FMMONPCStateFragment& State);
    void UpdateCombatMovement(FMMONPCTransformFragment& Transform,
                              const FMMONPCStateFragment& State);
};
```

### 4.3 Enhanced Input System 增强输入

```cpp
// ============= 输入配置 =============
UCLASS()
class UMMOInputConfig : public UDataAsset
{
    GENERATED_BODY()

public:
    // 输入映射上下文
    UPROPERTY(EditDefaultsOnly)
    UInputMappingContext* DefaultMappingContext;

    UPROPERTY(EditDefaultsOnly)
    UInputMappingContext* CombatMappingContext;

    UPROPERTY(EditDefaultsOnly)
    UInputMappingContext* UIMappingContext;

    UPROPERTY(EditDefaultsOnly)
    UInputMappingContext* VehicleMappingContext;

    // 输入动作
    UPROPERTY(EditDefaultsOnly)
    UInputAction* MoveAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* LookAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* JumpAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* SprintAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* InteractAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* AttackAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* Skill1Action;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* Skill2Action;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* Skill3Action;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* DodgeAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* InventoryAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* MapAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* MenuAction;

    UPROPERTY(EditDefaultsOnly)
    UInputAction* ChatAction;
};

// ============= 输入管理器 =============
UCLASS()
class UMMOInputManager : public UObject
{
    GENERATED_BODY()

public:
    void Initialize(APlayerController* InPlayerController);

    // 切换输入上下文
    void SwitchToCombatMode();
    void SwitchToUIMode();
    void SwitchToNormalMode();
    void SwitchToVehicleMode();

    // 输入动作绑定
    void BindInputActions();

    // 输入优先级
    void SetInputPriority(int32 Priority);

protected:
    UPROPERTY()
    APlayerController* PlayerController;

    UPROPERTY()
    UEnhancedInputLocalPlayerSubsystem* InputSubsystem;

    UPROPERTY()
    UMMOInputConfig* InputConfig;

    UPROPERTY()
    TArray<uint32> ActiveMappingContextHandles;
};
```

### 4.4 事件总线（EventBus）

```cpp
// ============= MMO 事件总线 =============
// 用于解耦各子系统之间的通信

// 事件定义
USTRUCT(BlueprintType)
struct FMMOGameEvent
{
    GENERATED_BODY()

    UPROPERTY()
    FName EventType;

    UPROPERTY()
    AActor* SourceActor;

    UPROPERTY()
    AActor* TargetActor;

    UPROPERTY()
    FVector EventLocation;

    UPROPERTY()
    TMap<FName, float> FloatParams;

    UPROPERTY()
    TMap<FName, FString> StringParams;
};

// 事件委托
DECLARE_MULTICAST_DELEGATE_OneParam(FOnMMOEvent, const FMMOGameEvent&);

UCLASS()
class UMMOEventBus : public UObject
{
    GENERATED_BODY()

public:
    // 注册事件监听
    void Subscribe(const FName& EventType, FOnMMOEvent::FDelegate Delegate);

    // 取消订阅
    void Unsubscribe(const FName& EventType, const void* UserObject);

    // 发布事件
    void Publish(const FMMOGameEvent& Event);

    // 延迟发布事件（下一帧执行）
    void PublishDeferred(const FMMOGameEvent& Event);

private:
    TMap<FName, FOnMMOEvent> EventListeners;
    TQueue<FMMOGameEvent> DeferredEvents;

    void ProcessDeferredEvents();
};

// 使用示例
// 战斗系统产生伤害事件 → 血条 UI 监听并更新
// EventBus->Subscribe("OnDamageDealt", this, &UMMOHealthBar::OnDamageReceived);
// EventBus->Publish(DamageEvent);
```

---

## 5. 网络层

### 5.1 Iris 复制系统（UE5.8 新一代网络复制）

Iris 是 UE5 中替代传统属性复制的下一代网络复制框架：

```cpp
// ============= Iris 配置 =============
UCLASS()
class UMMOIrisConfig : public UObject
{
    GENERATED_BODY()

public:
    // 启用 Iris
    UPROPERTY(Config)
    bool bUseIris = true;

    // 带宽限制
    UPROPERTY(Config)
    int32 MaxBandwidth_BytesPerSecond = 256000;  // 256KB/s

    // 丢包处理
    UPROPERTY(Config)
    ENetPacketLossMode PacketLossMode = ENetPacketLossMode::Adaptive;

    // 优先级配置
    UPROPERTY(Config)
    float PlayerReplicationPriority = 100.0f;

    UPROPERTY(Config)
    float NPCReplicationPriority = 10.0f;

    UPROPERTY(Config)
    float ItemReplicationPriority = 50.0f;
};

// ============= Iris 自定义复制过滤器 =============
UCLASS()
class UMMOReplicationFilter : public UReplicationFilter
{
    GENERATED_BODY()

public:
    // 根据距离过滤复制对象
    virtual bool FilterObject(const FNetRefHandle& ObjectHandle,
                              const UNetConnection* Connection) override;

    // 根据可见性过滤
    virtual bool ShouldReplicate(const AActor* Actor,
                                 const UNetConnection* Connection) override;

private:
    // 最大复制距离
    UPROPERTY(Config)
    float MaxReplicationDistance = 15000.0f;

    // 相关性检查
    bool IsRelevantToConnection(const AActor* Actor,
                                const UNetConnection* Connection);
};
```

### 5.2 ReplicationGraph 节点图复制

```cpp
// ============= 自定义 ReplicationGraph =============
UCLASS()
class UMMOReplicationGraph : public UReplicationGraph
{
    GENERATED_BODY()

public:
    virtual void InitGlobalActorClassSettings() override;
    virtual void InitGlobalGraphNodes() override;
    virtual void RouteAddNetworkActorToNodes(const FNewReplicatedActorInfo& ActorInfo,
                                             FGlobalActorReplicationInfo& GlobalInfo) override;
    virtual void RouteRemoveNetworkActorToNodes(const FNewReplicatedActorInfo& ActorInfo) override;

private:
    // 空间网格节点 — 按空间位置分组
    UPROPERTY()
    UReplicationGraphNode_GridSpatialization2D* GridNode;

    // 始终相关节点 — 关键 Actor 始终复制
    UPROPERTY()
    UReplicationGraphNode_ActorList* AlwaysRelevantNode;

    // 玩家相关节点
    UPROPERTY()
    UReplicationGraphNode_ActorList* PlayerNode;

    // 动态空间频率节点
    UPROPERTY()
    UReplicationGraphNode_DynamicSpatialFrequency* DynamicSpatialNode;

    // 网格单元大小
    UPROPERTY()
    float GridCellSize = 10000.0f;  // 100m 网格

    // 空间化距离
    UPROPERTY()
    float SpatialBiasDistance = 15000.0f;
};
```

### 5.3 状态同步详细设计

```cpp
// ============= MMO 状态同步策略 =============
UENUM(BlueprintType)
enum class EMMOSyncStrategy : uint8
{
    FullStateSnapshot,    // 完整状态快照（适合低频数据）
    DeltaCompression,     // 增量压缩（适合高频变化的属性）
    Interpolation,        // 插值同步（适合位置等连续数据）
    Prediction            // 客户端预测（适合移动等实时操作）
};

// ============= 移动同步 =============
UCLASS()
class UMMOMovementComponent : public UCharacterMovementComponent
{
    GENERATED_BODY()

public:
    // 移动同步配置
    UPROPERTY(Config)
    float MaxPositionError = 100.0f;  // 最大位置误差（cm）

    UPROPERTY(Config)
    float MaxRotationError = 10.0f;   // 最大旋转误差（度）

    UPROPERTY(Config)
    float ClientUpdateFrequency = 30.0f; // 客户端上传频率

    // 客户端预测
    virtual void PerformMovement(float DeltaTime) override;

    // 服务器校正
    UFUNCTION(Server, Reliable)
    void ServerMove(const FMMOClientMoveData& MoveData);

    // 客户端收到校正
    UFUNCTION(Client, Reliable)
    void ClientAdjustPosition(const FVector& CorrectedLocation,
                              const FRotator& CorrectedRotation,
                              float Timestamp);

    // 网络平滑
    void SmoothClientPosition(float DeltaTime);

private:
    UPROPERTY(Replicated)
    FVector_NetQuantize100 ServerLocation;  // 量化位置，减少带宽

    UPROPERTY(Replicated)
    FRotator ServerRotation;

    UPROPERTY(Replicated)
    FVector_NetQuantize10 ServerVelocity;

    // 插值参数
    float InterpolationSpeed = 10.0f;
    FVector TargetLocation;
    FRotator TargetRotation;
};

// ============= 战斗同步 =============
UCLASS()
class UMMOCombatSyncComponent : public UActorComponent
{
    GENERATED_BODY()

public:
    // 技能释放请求
    UFUNCTION(Server, Reliable)
    void ServerRequestAbility(FGameplayTag AbilityTag, FGameplayAbilityTargetDataHandle TargetData);

    // 伤害确认
    UFUNCTION(Client, Reliable)
    void ClientConfirmDamage(const FMMODamageResult& DamageResult);

    // 命中判定
    void PerformHitDetection(const FGameplayAbilityTargetDataHandle& TargetData);

    // 无敌帧处理
    void ProcessInvincibilityFrame(float DeltaTime);

private:
    // 服务器权威的伤害计算
    UFUNCTION(Server, Reliable, WithValidation)
    void ServerCalculateDamage(const FMMOAttackData& AttackData);

    // 防御性：防止作弊
    bool ValidateAttackData(const FMMOAttackData& AttackData) const;
};
```

### 5.4 断线重连机制

```cpp
UCLASS()
class UMMOReconnectionManager : public UObject
{
    GENERATED_BODY()

public:
    // 断线检测
    void OnConnectionLost(UNetConnection* Connection);

    // 重连流程
    void StartReconnection();

    // 状态恢复
    void RestoreGameState();

    // 重连超时
    UPROPERTY(Config)
    float ReconnectionTimeout = 30.0f;  // 30秒超时

    // 重连间隔
    UPROPERTY(Config)
    float ReconnectionInterval = 2.0f;  // 2秒重试一次

    // 重连阶段
    enum class EReconnectionPhase
    {
        Disconnected,
        Reconnecting,
        RestoringState,
        Reconnected
    };

    EReconnectionPhase GetCurrentPhase() const { return CurrentPhase; }

private:
    EReconnectionPhase CurrentPhase = EReconnectionPhase::Disconnected;
    float ReconnectionTimer = 0.0f;

    // 关键状态缓存
    FMMOPlayerStateSnapshot CachedPlayerState;
    TArray<FMMOEntitySnapshot> CachedEntityStates;

    void OnReconnectionSuccess();
    void OnReconnectionFailed();
    void OnReconnectionTimeout();
};
```

---

## 6. 资源管理与流式加载

### 6.1 AssetManager 自定义

```cpp
// ============= MMO 资源管理器 =============
UCLASS()
class UMMOAssetManager : public UAssetManager
{
    GENERATED_BODY()

public:
    virtual void StartInitialLoading() override;

    // 获取单例
    static UMMOAssetManager& Get();

    // 异步加载资源
    void AsyncLoadAsset(const FSoftObjectPath& AssetPath,
                        FStreamableDelegate OnLoaded);

    void AsyncLoadAssetBatch(const TArray<FSoftObjectPath>& AssetPaths,
                             FStreamableDelegate OnAllLoaded);

    // 资源组管理
    void RegisterAssetBundle(const FName& BundleName, const TArray<FPrimaryAssetId>& Assets);
    void UnloadAssetBundle(const FName& BundleName);

    // 预加载
    void PreloadLevelAssets(const FName& LevelName);
    void PreloadCharacterAssets(const FName& CharacterClass);

    // 卸载
    void UnloadUnusedAssets(float TimeLimit = 0.0f);

    // 资源引用计数
    void AddAssetReference(const FPrimaryAssetId& AssetId);
    void RemoveAssetReference(const FPrimaryAssetId& AssetId);

private:
    // 资源包映射
    UPROPERTY()
    TMap<FName, FMMOAssetBundle> AssetBundles;

    // 加载中的请求
    TArray<TSharedPtr<FStreamableHandle>> ActiveLoadRequests;
};

// ============= PrimaryAsset 定义 =============
// 在项目设置中定义 PrimaryAssetType：
// - Character: 角色数据（模型、动画、属性）
// - Item: 物品数据（模型、图标、属性）
// - Skill: 技能数据（特效、音效、GameplayEffect）
// - Map: 地图数据（WorldPartition、流式层）
// - NPC: NPC 数据（模型、AI、对话）
// - UI: UI 资源（Widget、纹理、字体）
```

### 6.2 World Partition 大世界分区

```cpp
// ============= World Partition 配置 =============
UCLASS()
class UMMOWorldPartitionConfig : public UDeveloperSettings
{
    GENERATED_BODY()

public:
    // 分区网格大小
    UPROPERTY(Config, EditDefaultsOnly)
    int32 PartitionGridSize = 12800;  // 128m 网格

    // 运行时流式单元格数量
    UPROPERTY(Config, EditDefaultsOnly)
    int32 RuntimeCellCount = 4;  // 加载周围 4x4 网格

    // 数据层（Data Layer）配置
    UPROPERTY(Config, EditDefaultsOnly)
    TMap<FName, FDataLayerConfig> DataLayerConfigs;

    // HLOD 配置
    UPROPERTY(Config, EditDefaultsOnly)
    bool bEnableHLOD = true;

    UPROPERTY(Config, EditDefaultsOnly)
    int32 HLODMaxDistance = 50000;  // HLOD 最大距离
};

// ============= 流式加载管理器 =============
UCLASS()
class UMMOStreamingManager : public UObject
{
    GENERATED_BODY()

public:
    void Initialize(UWorld* InWorld);

    // 玩家位置驱动流式加载
    void UpdateStreaming(const FVector& PlayerLocation);

    // 预加载指定区域
    void PreloadRegion(const FBox& Region);

    // 加载状态查询
    bool IsRegionLoaded(const FBox& Region) const;
    float GetRegionLoadProgress(const FBox& Region) const;

    // 数据层管理
    void ActivateDataLayer(const FName& DataLayerName);
    void DeactivateDataLayer(const FName& DataLayerName);

    // 事件
    DECLARE_EVENT_OneParam(UMMOStreamingManager, FOnRegionLoaded, const FBox&);
    FOnRegionLoaded OnRegionLoaded;

private:
    UPROPERTY()
    UWorld* World;

    UPROPERTY()
    UWorldPartition* WorldPartition;

    // 流式优先级
    void CalculateStreamingPriority(const FBox& Region, float& OutPriority);

    // 预算管理
    UPROPERTY(Config)
    float StreamingBudget_MB = 512.0f;  // 流式加载内存预算
};
```

### 6.3 异步加载管线

```cpp
// ============= 异步加载管线 =============
UCLASS()
class UMMOAsyncLoadPipeline : public UObject
{
    GENERATED_BODY()

public:
    // 加载优先级
    enum class ELoadPriority : uint8
    {
        Critical = 0,    // 立即加载（玩家角色、UI）
        High = 1,        // 高优先级（附近 NPC、技能特效）
        Normal = 2,      // 普通（远处建筑、装饰）
        Low = 3,         // 低优先级（远处植被、背景）
        Background = 4   // 后台（预加载、缓存预热）
    };

    // 加载请求
    struct FLoadRequest
    {
        FSoftObjectPath AssetPath;
        ELoadPriority Priority;
        FStreamableDelegate OnComplete;
        float Timeout;
    };

    // 提交加载请求
    void SubmitLoadRequest(const FLoadRequest& Request);

    // 取消加载
    void CancelLoadRequest(const FSoftObjectPath& AssetPath);

    // 批量加载
    void SubmitBatchLoad(const TArray<FLoadRequest>& Requests,
                         FStreamableDelegate OnBatchComplete);

    // 管线状态
    int32 GetPendingRequestCount() const;
    int32 GetActiveRequestCount() const;
    float GetAverageLoadTime() const;

private:
    // 优先级队列
    TArray<FLoadRequest> PendingRequests[5];  // 按优先级分桶

    // 活跃请求
    TArray<TSharedPtr<FStreamableHandle>> ActiveHandles;

    // 最大并发加载数
    UPROPERTY(Config)
    int32 MaxConcurrentLoads = 8;

    void ProcessNextRequest();
    void SortRequestsByPriority();
};
```

### 6.4 对象池系统

```cpp
// ============= 通用对象池 =============
template<typename T>
class TMMOObjectPool
{
public:
    TMMOObjectPool(int32 InitialSize = 32, int32 MaxSize = 256)
        : MaxPoolSize(MaxSize)
    {
        Pool.Reserve(InitialSize);
        for (int32 i = 0; i < InitialSize; ++i)
        {
            Pool.Add(T::Create());
        }
    }

    T* Acquire()
    {
        if (Pool.Num() > 0)
        {
            return Pool.Pop();
        }
        return T::Create();  // 池空时创建新对象
    }

    void Release(T* Object)
    {
        Object->Reset();
        if (Pool.Num() < MaxPoolSize)
        {
            Pool.Add(Object);
        }
        else
        {
            delete Object;
        }
    }

    void Prewarm(int32 Count)
    {
        while (Pool.Num() < Count && Pool.Num() < MaxPoolSize)
        {
            Pool.Add(T::Create());
        }
    }

    int32 GetPoolSize() const { return Pool.Num(); }

private:
    TArray<T*> Pool;
    int32 MaxPoolSize;
};

// ============= Actor 对象池 =============
UCLASS()
class UMMOActorPool : public UObject
{
    GENERATED_BODY()

public:
    // 预热 Actor 池
    void PrewarmPool(TSubclassOf<AActor> ActorClass, int32 Count);

    // 获取 Actor
    AActor* AcquireActor(TSubclassOf<AActor> ActorClass,
                         const FTransform& SpawnTransform);

    // 回收 Actor
    void ReleaseActor(AActor* Actor);

    // 清理
    void CleanupPool(TSubclassOf<AActor> ActorClass);

private:
    // 按类型分池
    UPROPERTY()
    TMap<UClass*, TArray<AActor*>> ActorPools;

    int32 MaxPoolSizePerClass = 64;
};
```

---

## 7. UI 系统

### 7.1 CommonUI 框架集成

```cpp
// ============= CommonUI 激活器 =============
UCLASS()
class UMMOCommonActivatableWidget : public UCommonActivatableWidget
{
    GENERATED_BODY()

public:
    // 输入配置
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
    UInputMappingContext* InputMappingContext;

    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
    int32 InputPriority = 0;

    // 激活/停用
    virtual void NativeOnActivated() override;
    virtual void NativeOnDeactivated() override;

    // 返回处理
    virtual bool NativeOnHandleBackAction() override;

protected:
    virtual void BindInputActions();
    virtual void UnbindInputActions();
};

// ============= UI 栈管理 =============
UCLASS()
class UMMOUIManager : public UGameInstanceSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    // 推送 UI 到栈
    UFUNCTION(BlueprintCallable)
    void PushWidget(TSubclassOf<UMMOCommonActivatableWidget> WidgetClass);

    // 弹出 UI
    UFUNCTION(BlueprintCallable)
    void PopWidget();

    // 替换 UI
    UFUNCTION(BlueprintCallable)
    void ReplaceWidget(TSubclassOf<UMMOCommonActivatableWidget> WidgetClass);

    // 显示/隐藏 HUD
    UFUNCTION(BlueprintCallable)
    void ShowHUD(bool bShow);

    // 显示模态对话框
    UFUNCTION(BlueprintCallable)
    void ShowModalDialog(const FText& Title, const FText& Message,
                         FOnModalDialogClosed OnClosed);

    // 获取当前顶层 Widget
    UFUNCTION(BlueprintCallable)
    UMMOCommonActivatableWidget* GetTopWidget() const;

private:
    UPROPERTY()
    UCommonActivatableWidgetStack* WidgetStack;

    UPROPERTY()
    UMMOHUDWidget* HUDWidget;

    // 预加载 Widget 类
    UPROPERTY()
    TMap<TSubclassOf<UMMOCommonActivatableWidget>, UMMOCommonActivatableWidget*> WidgetPool;
};
```

### 7.2 HUD 设计

```cpp
// ============= MMO HUD =============
UCLASS()
class UMMOHUDWidget : public UMMOCommonActivatableWidget
{
    GENERATED_BODY()

public:
    // 子面板
    UPROPERTY(meta = (BindWidget))
    UMMOHealthBar* HealthBar;

    UPROPERTY(meta = (BindWidget))
    UMMOManaBar* ManaBar;

    UPROPERTY(meta = (BindWidget))
    UMMOSkillBar* SkillBar;

    UPROPERTY(meta = (BindWidget))
    UMMOMinimap* Minimap;

    UPROPERTY(meta = (BindWidget))
    UMMOTargetInfo* TargetInfo;

    UPROPERTY(meta = (BindWidget))
    UMMOQuestTracker* QuestTracker;

    UPROPERTY(meta = (BindWidget))
    UMMOChatBox* ChatBox;

    UPROPERTY(meta = (BindWidget))
    UMMOBuffBar* BuffBar;

    UPROPERTY(meta = (BindWidget))
    UMMOActionBar* ActionBar;

    // 数据绑定
    UFUNCTION()
    void OnHealthChanged(float CurrentHealth, float MaxHealth);

    UFUNCTION()
    void OnManaChanged(float CurrentMana, float MaxMana);

    UFUNCTION()
    void OnTargetChanged(AActor* NewTarget);

    UFUNCTION()
    void OnSkillCooldownUpdated(FGameplayTag SkillTag, float RemainingTime);

    // 事件总线订阅
    virtual void NativeOnActivated() override;
    virtual void NativeOnDeactivated() override;

private:
    void SubscribeToEvents();
    void UnsubscribeFromEvents();
};
```

### 7.3 主要 UI 面板列表

| 面板 | 类名 | 功能 | 输入模式 |
|------|------|------|---------|
| HUD | `UMMOHUDWidget` | 血条/蓝条/技能栏/小地图 | Game |
| 背包 | `UMMOInventoryWidget` | 物品管理/装备/使用 | Game+UI |
| 角色面板 | `UMMOCharacterPanel` | 属性/装备/外观 | UI |
| 技能面板 | `UMMOSkillPanel` | 技能学习/升级/配置 | UI |
| 任务面板 | `UMMOQuestPanel` | 任务列表/追踪/奖励 | UI |
| 地图 | `UMMOWorldMap` | 世界地图/区域信息 | UI |
| 社交 | `UMMOSocialPanel` | 好友/公会/组队 | UI |
| 聊天 | `UMMOChatBox` | 聊天窗口 | Game |
| 商城 | `UMMOShopPanel` | 商城/充值 | UI |
| 设置 | `UMMOSettingsPanel` | 画面/声音/按键设置 | UI |
| 对话 | `UMMODialogWidget` | NPC 对话/选项 | UI |
| 加载 | `UMMOLoadingScreen` | 场景切换加载 | UI |

### 7.4 UI 材质与特效

```cpp
// ============= UI 材质参数 =============
UCLASS()
class UMMOUIMaterialHelper : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()

public:
    // 设置 UI 材质的稀有度颜色
    UFUNCTION(BlueprintCallable)
    static void SetRarityColor(UMaterialInstanceDynamic* Material,
                               EMMOItemRarity Rarity);

    // 进度条动画
    UFUNCTION(BlueprintCallable)
    static void AnimateProgressBar(UProgressBar* ProgressBar,
                                   float TargetValue, float Duration);

    // 闪烁效果
    UFUNCTION(BlueprintCallable)
    static void PlayFlashEffect(UWidget* Widget, float Duration);

    // 脉冲效果
    UFUNCTION(BlueprintCallable)
    static void PlayPulseEffect(UWidget* Widget, float Frequency, float Amplitude);
};
```

---

## 8. 音频系统

### 8.1 MetaSounds 集成

```cpp
// ============= MMO 音频管理器 =============
UCLASS()
class UMMOAudioManager : public UGameInstanceSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    // 播放音效
    UFUNCTION(BlueprintCallable)
    void PlaySFX(USoundBase* Sound, const FVector& Location,
                 float VolumeMultiplier = 1.0f, float PitchMultiplier = 1.0f);

    // 播放 2D UI 音效
    UFUNCTION(BlueprintCallable)
    void PlayUISFX(USoundBase* Sound, float VolumeMultiplier = 1.0f);

    // 播放背景音乐
    UFUNCTION(BlueprintCallable)
    void PlayBGM(USoundBase* Music, float FadeInDuration = 1.0f);

    // 停止背景音乐
    UFUNCTION(BlueprintCallable)
    void StopBGM(float FadeOutDuration = 1.0f);

    // 音频分组控制
    UFUNCTION(BlueprintCallable)
    void SetVolumeForGroup(FName GroupName, float Volume);

    UFUNCTION(BlueprintCallable)
    void MuteGroup(FName GroupName, bool bMute);

    // MetaSounds 参数控制
    UFUNCTION(BlueprintCallable)
    void SetMetaSoundParameter(FName ParameterName, float Value);

    // 音频空间化
    void ConfigureAttenuation(const FAttenuationSettings& Settings);

private:
    // 音频组件池
    UPROPERTY()
    TArray<UAudioComponent*> AudioComponentPool;

    // 背景音乐组件
    UPROPERTY()
    UAudioComponent* BGMComponent;

    // 音频组
    UPROPERTY()
    TMap<FName, USoundMix*> SoundMixes;

    UPROPERTY()
    TMap<FName, USoundClass*> SoundClasses;

    UAudioComponent* GetPooledAudioComponent();
    void ReturnToPool(UAudioComponent* Component);
};
```

### 8.2 音频分组策略

| 音频组 | SoundClass | 优先级 | 最大并发数 | 说明 |
|-------|-----------|--------|-----------|------|
| BGM | BGM_Class | High | 1 | 背景音乐 |
| SFX_Combat | Combat_Class | Normal | 32 | 战斗音效 |
| SFX_UI | UI_Class | High | 8 | UI 交互音效 |
| SFX_Environment | Env_Class | Low | 16 | 环境音效 |
| SFX_Character | Char_Class | Normal | 24 | 角色动作音效 |
| Voice | Voice_Class | High | 16 | 语音 |
| Ambient | Ambient_Class | Low | 8 | 环境氛围 |

### 8.3 音频空间化与遮挡

```cpp
// ============= 音频遮挡管理器 =============
UCLASS()
class UMMOAudioOcclusionManager : public UObject
{
    GENERATED_BODY()

public:
    // 更新音频遮挡
    void UpdateOcclusion(UAudioComponent* AudioComponent,
                         const FVector& ListenerLocation);

    // 射线检测遮挡
    float CalculateOcclusion(const FVector& SourceLocation,
                             const FVector& ListenerLocation);

    // 应用遮挡参数
    void ApplyOcclusion(UAudioComponent* AudioComponent, float OcclusionFactor);

private:
    // 遮挡参数
    UPROPERTY(Config)
    float OcclusionLowPassFrequency = 800.0f;

    UPROPERTY(Config)
    float OcclusionVolumeAttenuation = 0.5f;

    // 射线检测通道
    ECollisionChannel OcclusionTraceChannel = ECC_Visibility;
};
```

---

## 9. 物理系统

### 9.1 Chaos Physics 配置

```cpp
// ============= Chaos 物理配置 =============
UCLASS()
class UMMOPhysicsConfig : public UDeveloperSettings
{
    GENERATED_BODY()

public:
    // 物理模拟帧率
    UPROPERTY(Config, EditDefaultsOnly)
    int32 PhysicsFrameRate = 60;

    // 物理子步
    UPROPERTY(Config, EditDefaultsOnly)
    int32 MaxSubsteps = 4;

    // 碰撞通道
    UPROPERTY(Config, EditDefaultsOnly)
    TMap<FName, ECollisionChannel> CollisionChannels;

    // 物理材质
    UPROPERTY(Config, EditDefaultsOnly)
    TMap<FName, FPhysicsMaterialConfig> PhysicsMaterials;
};

// ============= MMO 物理管理器 =============
UCLASS()
class UMMOPhysicsManager : public UObject
{
    GENERATED_BODY()

public:
    // 碰撞检测
    bool CheckCollision(const FVector& Start, const FVector& End,
                        FHitResult& OutHit, ECollisionChannel Channel);

    // 球形 Overlap
    bool SphereOverlap(const FVector& Center, float Radius,
                       TArray<FOverlapResult>& OutOverlaps,
                       ECollisionChannel Channel);

    // 射线检测
    bool LineTrace(const FVector& Start, const FVector& End,
                   FHitResult& OutHit, ECollisionChannel Channel);

    // 物理对象注册
    void RegisterPhysicsObject(UPrimitiveComponent* Component);
    void UnregisterPhysicsObject(UPrimitiveComponent* Component);

    // 破坏系统
    void TriggerDestruction(AActor* Actor, const FVector& ImpactPoint,
                            float ImpactForce);

    // 布料模拟
    void EnableClothSimulation(USkeletalMeshComponent* Mesh, bool bEnable);

    // 物理 LOD
    void SetPhysicsLOD(UPrimitiveComponent* Component, int32 LODLevel);

private:
    // 物理场景
    UPROPERTY()
    UChaosScene* ChaosScene;

    // 物理预算
    UPROPERTY(Config)
    int32 MaxActivePhysicsBodies = 1000;
};
```

### 9.2 MMO 碰撞通道设计

```cpp
// 自定义碰撞通道定义（在 DefaultEngine.ini 中配置）
//
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel1, Name="Player", DefaultResponse=ECR_Block)
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel2, Name="Enemy", DefaultResponse=ECR_Block)
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel3, Name="NPC", DefaultResponse=ECR_Block)
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel4, Name="Projectile", DefaultResponse=ECR_Overlap)
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel5, Name="Interactable", DefaultResponse=ECR_Overlap)
// +DefaultChannelResponses=(Channel=ECC_GameTraceChannel6, Name="GroundOnly", DefaultResponse=ECR_Block)
```

| 碰撞通道 | 用途 | 响应类型 |
|---------|------|---------|
| Player | 玩家角色 | Block |
| Enemy | 敌方单位 | Block |
| NPC | 中立 NPC | Block |
| Projectile | 弹道/投射物 | Overlap |
| Interactable | 可交互对象 | Overlap |
| GroundOnly | 地面检测 | Block |

### 9.3 寻路系统

```cpp
// ============= 寻路管理器 =============
UCLASS()
class UMMONavigationManager : public UObject
{
    GENERATED_BODY()

public:
    // 寻路请求
    struct FPathRequest
    {
        FVector StartLocation;
        FVector EndLocation;
        AActor* QueryActor;
        float AcceptanceRadius;
        bool bAllowPartialPath;
    };

    // 异步寻路
    void FindPathAsync(const FPathRequest& Request,
                       TFunction<void(const FNavPathSharedPtr&)> OnComplete);

    // 同步寻路
    FNavPathSharedPtr FindPathSync(const FPathRequest& Request);

    // 动态障碍物
    void AddDynamicObstacle(AActor* Obstacle, const FVector& Extent);
    void RemoveDynamicObstacle(AActor* Obstacle);

    // 导航网格查询
    bool IsPositionOnNavMesh(const FVector& Location) const;
    FVector GetNearestNavMeshPoint(const FVector& Location) const;

    // 大世界导航
    void LoadNavMeshTile(const FVector& Location);
    void UnloadNavMeshTile(const FVector& Location);

private:
    UPROPERTY()
    UNavigationSystemV1* NavSystem;

    // 寻路请求队列
    TQueue<FPathRequest, EQueueMode::Mpsc> PathRequestQueue;
};
```

---

## 10. AI 系统

### 10.1 StateTree 状态树

StateTree 是 UE5.8 中替代传统 BehaviorTree 的新一代 AI 决策框架：

```cpp
// ============= StateTree 任务定义 =============
// 在 StateTree 编辑器中可视化配置：

// 根状态：NPC 行为状态机
// ├── Idle 状态（默认）
// │   ├── 条件转移：检测到玩家 → Alert
// │   ├── 条件转移：巡逻计时器到期 → Patrol
// │   └── 任务：播放 Idle 动画
// ├── Patrol 状态
// │   ├── 条件转移：检测到玩家 → Alert
// │   ├── 条件转移：巡逻完成 → Idle
// │   └── 任务：移动到巡逻点
// ├── Alert 状态
// │   ├── 条件转移：玩家进入攻击范围 → Combat
// │   ├── 条件转移：玩家离开视野 → Idle
// │   └── 任务：面向玩家
// └── Combat 状态
//     ├── 条件转移：目标死亡 → Idle
//     ├── 条件转移：目标脱离范围 → Alert
//     └── 任务：选择技能 / 攻击目标

// ============= StateTree 自定义条件 =============
USTRUCT()
struct FMMOSTCondition_IsPlayerInRange : public FStateTreeConditionBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, Category = "Parameter")
    float DetectionRange = 2000.0f;

    UPROPERTY(EditAnywhere, Category = "Parameter")
    float DetectionAngle = 120.0f;

    virtual bool TestCondition(FStateTreeExecutionContext& Context) const override;
};

// ============= StateTree 自定义任务 =============
USTRUCT()
struct FMMOSTTask_SelectSkill : public FStateTreeTaskBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, Category = "Parameter")
    FGameplayTagContainer AvailableSkills;

    virtual EStateTreeRunStatus EnterState(FStateTreeExecutionContext& Context,
                                           const FStateTreeTransitionResult& Transition) const override;
};
```

### 10.2 BehaviorTree 与 EQS 环境查询

```cpp
// ============= EQS 查询示例 =============
// 在 EQS 编辑器中配置：

// 1. 寻找最佳攻击位置
// Generators: Points: Grid（在敌人周围生成网格点）
// Tests:
//   - Distance: 距离敌人 500-800 单位（最佳攻击距离）
//   - Dot: 面向敌人（在敌人背后加分）
//   - Trace: 对目标可见（无遮挡）
//   - Score: 加权求和

// 2. 寻找掩护位置
// Generators: Points: Navigation Mesh（在当前位置周围生成导航点）
// Tests:
//   - Distance: 距离当前位置不超过 2000 单位
//   - Trace: 对敌人不可见（有遮挡）
//   - Score: 加权求和

// ============= 自定义 EQS 测试 =============
UCLASS()
class UMMOEQSTest_ThreatLevel : public UEnvQueryTest
{
    GENERATED_BODY()

public:
    virtual void RunTest(FEnvQueryInstance& QueryInstance) const override;

    UPROPERTY(EditDefaultsOnly, Category = "MMO")
    float MaxThreatLevel = 100.0f;
};
```

### 10.3 MassAI 大规模 AI

```cpp
// ============= MassAI 配置 =============
UCLASS()
class UMMOMassAIConfig : public UDeveloperSettings
{
    GENERATED_BODY()

public:
    // 最大活跃 AI 数量
    UPROPERTY(Config, EditDefaultsOnly)
    int32 MaxActiveAI = 200;

    // AI 更新距离
    UPROPERTY(Config, EditDefaultsOnly)
    float AIUpdateDistance = 10000.0f;

    // LOD 级别
    enum class EAILOD : uint8
    {
        Full = 0,      // 完整 AI（战斗、寻路、动画）
        Simplified = 1, // 简化 AI（移动、基础决策）
        Minimal = 2,    // 最小 AI（仅位置更新）
        Frozen = 3      // 冻结（完全不更新）
    };

    // 距离对应的 AI LOD
    UPROPERTY(Config, EditDefaultsOnly)
    float FullAIDistance = 3000.0f;

    UPROPERTY(Config, EditDefaultsOnly)
    float SimplifiedAIDistance = 8000.0f;

    UPROPERTY(Config, EditDefaultsOnly)
    float MinimalAIDistance = 15000.0f;
};

// ============= MassAI Processor =============
UCLASS()
class UMMOMassAIProcessor : public UMassProcessor
{
    GENERATED_BODY()

public:
    virtual void Execute(FMassEntityManager& EntityManager,
                         FMassExecutionContext& Context) override;

private:
    // 根据玩家距离设置 AI LOD
    void UpdateAILOD(FMassExecutionContext& Context, const FVector& PlayerLocation);

    // 不同类型 AI 处理
    void ProcessFullAI(FMassExecutionContext& Context);
    void ProcessSimplifiedAI(FMassExecutionContext& Context);
    void ProcessMinimalAI(FMassExecutionContext& Context);
};
```

### 10.4 AI 感知系统

```cpp
// ============= AI 感知配置 =============
UCLASS()
class UMMOAIPerceptionConfig : public UDataAsset
{
    GENERATED_BODY()

public:
    // 视觉感知
    UPROPERTY(EditDefaultsOnly)
    float SightRadius = 3000.0f;

    UPROPERTY(EditDefaultsOnly)
    float LoseSightRadius = 3500.0f;

    UPROPERTY(EditDefaultsOnly)
    float PeripheralVisionAngle = 90.0f;

    // 听觉感知
    UPROPERTY(EditDefaultsOnly)
    float HearingRange = 2000.0f;

    // 伤害感知
    UPROPERTY(EditDefaultsOnly)
    bool bEnableDamageSense = true;

    UPROPERTY(EditDefaultsOnly)
    float DamageSenseRange = 1000.0f;

    // 感知团队
    UPROPERTY(EditDefaultsOnly)
    TArray<EAITeam> DetectableTeams;
};

// ============= AI 感知组件 =============
UCLASS()
class UMMOAIPerceptionComponent : public UAIPerceptionComponent
{
    GENERATED_BODY()

public:
    virtual void BeginPlay() override;

    // 感知到目标
    UFUNCTION()
    void OnTargetPerceived(AActor* Actor, FAIStimulus Stimulus);

    // 遗忘目标
    UFUNCTION()
    void OnTargetForgotten(AActor* Actor);

    // 获取当前感知目标
    UFUNCTION(BlueprintCallable)
    AActor* GetCurrentTarget() const;

    // 获取所有感知目标
    UFUNCTION(BlueprintCallable)
    TArray<AActor*> GetAllPerceivedHostiles() const;

protected:
    UPROPERTY()
    UMMOAIPerceptionConfig* PerceptionConfig;
};
```

---

## 11. 动画系统

### 11.1 Animation Blueprint 设计

```cpp
// ============= MMO 角色动画蓝图 =============
UCLASS()
class UMMOAnimInstance : public UAnimInstance
{
    GENERATED_BODY()

public:
    virtual void NativeInitializeAnimation() override;
    virtual void NativeUpdateAnimation(float DeltaSeconds) override;

    // 运动状态
    UPROPERTY(BlueprintReadOnly)
    float Speed;

    UPROPERTY(BlueprintReadOnly)
    float Direction;

    UPROPERTY(BlueprintReadOnly)
    bool bIsInAir;

    UPROPERTY(BlueprintReadOnly)
    bool bIsCrouching;

    UPROPERTY(BlueprintReadOnly)
    bool bIsSprinting;

    // 战斗状态
    UPROPERTY(BlueprintReadOnly)
    bool bIsInCombat;

    UPROPERTY(BlueprintReadOnly)
    bool bIsAttacking;

    UPROPERTY(BlueprintReadOnly)
    bool bIsBlocking;

    UPROPERTY(BlueprintReadOnly)
    bool bIsCasting;

    // 武器状态
    UPROPERTY(BlueprintReadOnly)
    bool bHasWeaponDrawn;

    UPROPERTY(BlueprintReadOnly)
    EMMOWeaponType CurrentWeaponType;

    // 受伤状态
    UPROPERTY(BlueprintReadOnly)
    bool bIsHit;

    UPROPERTY(BlueprintReadOnly)
    FVector HitDirection;

    // 死亡状态
    UPROPERTY(BlueprintReadOnly)
    bool bIsDead;

    // 动画层
    UPROPERTY(BlueprintReadOnly)
    bool bIsUpperBodyActive;

    // IK 参数
    UPROPERTY(BlueprintReadOnly)
    FVector LeftFootIKLocation;

    UPROPERTY(BlueprintReadOnly)
    FVector RightFootIKLocation;

    UPROPERTY(BlueprintReadOnly)
    float LeftFootIKAlpha;

    UPROPERTY(BlueprintReadOnly)
    float RightFootIKAlpha;

protected:
    UPROPERTY()
    AMMOCharacter* OwnerCharacter;

    UPROPERTY()
    UCharacterMovementComponent* MovementComponent;

    UPROPERTY()
    UMMOAbilitySystemComponent* AbilitySystem;

    void UpdateMovementState();
    void UpdateCombatState();
    void UpdateIKData();
};
```

### 11.2 动画蓝图状态机

```
动画状态机结构：

├── Locomotion（运动状态机）
│   ├── Idle/Run（Idle→Walk→Run→Sprint 混合空间）
│   ├── Jump（Start→Loop→Land）
│   ├── Crouch（Idle→Walk）
│   └── Swim（Idle→Swim）
│
├── Combat（战斗状态机）
│   ├── CombatIdle（战斗待机）
│   ├── Attack（轻攻击 / 重攻击 / 技能）
│   ├── Block（格挡）
│   ├── Dodge（闪避）
│   ├── Hit（受击）
│   └── Death（死亡）
│
├── UpperBody（上半身混合层）
│   ├── Casting（施法）
│   ├── Aiming（瞄准）
│   └── Emote（表情动作）
│
└── Additive（叠加层）
    ├── LookAt（视线跟随）
    ├── Breathing（呼吸）
    └── WeaponTrail（武器拖尾）
```

### 11.3 Control Rig 程序化动画

```cpp
// ============= Control Rig 用途 =============
// 在 Control Rig 编辑器中创建：

// 1. IK Rig — 脚部 IK 贴合地面
// - 双脚 IK 目标跟踪地面
// - 骨盆调整适应坡度
// - 脚部旋转匹配地面法线

// 2. Aim Rig — 瞄准/视线 IK
// - 脊柱旋转跟随目标
// - 头部朝向目标
// - 手臂 IK 指向目标

// 3. Physics Rig — 物理动画
// - 头发/布料物理模拟
// - 挂件/武器物理摇摆
// - 受击物理反馈

// ============= Control Rig 运行时控制 =============
UCLASS()
class UMMOControlRigManager : public UObject
{
    GENERATED_BODY()

public:
    // 设置 IK 目标
    void SetIKTarget(FName TargetName, const FVector& Location, const FRotator& Rotation);

    // 设置瞄准目标
    void SetAimTarget(AActor* Target);

    // 启用/禁用物理模拟
    void SetPhysicsSimulation(FName PartName, bool bEnable);

    // 混合权重
    void SetControlRigWeight(FName ControlRigName, float Weight);

private:
    UPROPERTY()
    TMap<FName, UControlRigComponent*> ControlRigComponents;
};
```

### 11.4 Motion Warping 运动扭曲

```cpp
// ============= Motion Warping 配置 =============
UCLASS()
class UMMOMotionWarpingComponent : public UMotionWarpingComponent
{
    GENERATED_BODY()

public:
    // 添加扭曲目标
    UFUNCTION(BlueprintCallable)
    void AddWarpTarget(FName WarpTargetName, const FVector& TargetLocation,
                       const FRotator& TargetRotation);

    // 移除扭曲目标
    UFUNCTION(BlueprintCallable)
    void RemoveWarpTarget(FName WarpTargetName);

    // 扭曲配置
    UPROPERTY(EditDefaultsOnly)
    float WarpTranslationThreshold = 50.0f;

    UPROPERTY(EditDefaultsOnly)
    float WarpRotationThreshold = 30.0f;

    // 扭曲类型
    UPROPERTY(EditDefaultsOnly)
    bool bEnableTranslationWarp = true;

    UPROPERTY(EditDefaultsOnly)
    bool bEnableRotationWarp = true;
};

// Motion Warping 应用场景：
// - 攻击吸附：攻击动画自动调整位置靠近目标
// - 攀爬对齐：攀爬动画自动对齐到边缘
// - 处决技：处决动画自动匹配双方位置
// - 躲避：闪避动画自动朝向躲避方向
```

### 11.5 PoseSearch 数据库查询

```cpp
// PoseSearch 用于从动画数据库中查询匹配的动画姿势

// 数据库构建：
// 1. 将所有运动动画（走路、跑步、转向等）导入 PoseSearchDatabase
// 2. 配置查询通道：速度、方向、加速度、转角速度
// 3. 设置数据库权重和混合参数

// 使用场景：
// - 运动匹配（Motion Matching）：根据当前运动状态实时选择最合适的动画
// - 过渡动画：自动选择最平滑的过渡姿势
// - 情境动画：根据环境上下文选择动画（如从跑步到翻越障碍）
```

---

## 12. 性能与优化

### 12.1 Unreal Insights 性能分析

```cpp
// ============= 自定义 Trace 通道 =============
// 在代码中添加 Trace 标记，用于 Unreal Insights 分析

#define MMO_TRACE_CPUPROFILER_EVENT_SCOPE(Name) \
    TRACE_CPUPROFILER_EVENT_SCOPE(Name)

#define MMO_TRACE_BOOKMARK(Name) \
    TRACE_BOOKMARK(Name)

// 使用示例：
void UMMOCharacter::Tick(float DeltaTime)
{
    MMO_TRACE_CPUPROFILER_EVENT_SCOPE(MMOCharacter_Tick);

    // 细粒度标记
    {
        MMO_TRACE_CPUPROFILER_EVENT_SCOPE(UpdateAnimation);
        UpdateAnimation(DeltaTime);
    }
    {
        MMO_TRACE_CPUPROFILER_EVENT_SCOPE(UpdateMovement);
        UpdateMovement(DeltaTime);
    }
    {
        MMO_TRACE_CPUPROFILER_EVENT_SCOPE(UpdateCombat);
        UpdateCombat(DeltaTime);
    }
}
```

### 12.2 多线程架构

```cpp
// ============= UE5.8 任务图系统 =============
UCLASS()
class UMMOAsyncTaskManager : public UObject
{
    GENERATED_BODY()

public:
    // 使用 UE 任务图执行异步任务
    void ExecuteAsyncTask(TFunction<void()> Task,
                          TFunction<void()> OnComplete,
                          ENamedThreads::Type CompletionThread = ENamedThreads::GameThread);

    // 并行任务
    template<typename T>
    void ExecuteParallelFor(const TArray<T>& Items,
                            TFunction<void(const T&, int32)> Body,
                            TFunction<void()> OnComplete);

    // 任务依赖
    void ExecuteTaskWithDependencies(
        const TArray<FGraphEventRef>& Prerequisites,
        TFunction<void()> Task);

    // 线程池配置
    UPROPERTY(Config)
    int32 BackgroundThreadPoolSize = 4;

    UPROPERTY(Config)
    int32 HighPriorityThreadPoolSize = 2;
};

// ============= 并行处理示例 =============
// 并行更新大量 NPC 的可见性
void UMMOVisibilityManager::ParallelCulling(const TArray<AMMOCharacter*>& Characters,
                                             const FConvexVolume& ViewFrustum)
{
    // 使用 ParallelFor 并行处理
    ParallelFor(Characters.Num(), [&](int32 Index)
    {
        AMMOCharacter* Character = Characters[Index];
        bool bVisible = ViewFrustum.IntersectBox(
            Character->GetActorLocation(),
            Character->GetBounds().BoxExtent);

        Character->SetVisibility(bVisible);
    });
}
```

### 12.3 内存管理

```cpp
// ============= MMO 内存管理器 =============
UCLASS()
class UMMOMemoryManager : public UObject
{
    GENERATED_BODY()

public:
    // 内存统计
    void CollectMemoryStats();

    // 内存预算
    UPROPERTY(Config)
    float TotalMemoryBudget_MB = 4096.0f;  // 4GB 总预算

    UPROPERTY(Config)
    float AssetMemoryBudget_MB = 2048.0f;   // 2GB 资源预算

    UPROPERTY(Config)
    float RuntimeMemoryBudget_MB = 1024.0f; // 1GB 运行时预算

    // 垃圾回收
    void ForceGarbageCollection();

    // 内存池
    void* AllocateFromPool(size_t Size);
    void FreeToPool(void* Ptr, size_t Size);

    // 内存告警
    DECLARE_EVENT_OneParam(UMMOMemoryManager, FOnMemoryWarning, float);
    FOnMemoryWarning OnMemoryWarning;

private:
    // 内存阈值
    UPROPERTY(Config)
    float MemoryWarningThreshold = 0.85f;  // 85% 时告警

    UPROPERTY(Config)
    float MemoryCriticalThreshold = 0.95f; // 95% 时紧急处理

    void CheckMemoryPressure();
    void HandleMemoryWarning();
    void HandleMemoryCritical();
};
```

### 12.4 性能优化清单

| 优化类别 | 优化项 | 具体措施 |
|---------|-------|---------|
| **渲染** | Draw Call | 使用 ISM/HISM 合批，减少动态材质实例 |
| **渲染** | Overdraw | 减少半透明物体，优化 UI 层级 |
| **渲染** | Shader | 使用 Shader Complexity 视图，简化复杂 Shader |
| **渲染** | 阴影 | 减少动态阴影投射物数量，使用 VSM 缓存 |
| **CPU** | Tick | 减少 Tick 中 Actor 数量，用 Timer 替代 |
| **CPU** | 蓝图 | 热路径用 C++ 实现，蓝图仅用于配置和事件 |
| **CPU** | 动画 | 启用 Animation Budget Allocator，限制远距离骨骼更新 |
| **内存** | 纹理 | 使用 Virtual Texture，按需加载 Mip |
| **内存** | 资源 | 合理设置 LOD 和剔除距离，及时卸载无用资源 |
| **网络** | 带宽 | 使用 Iris 过滤，减少复制属性数量 |
| **网络** | 延迟 | 客户端预测 + 服务器校正，减少感知延迟 |
| **IO** | 加载 | 异步加载，使用 IO Store 加速 |
| **IO** | 流式 | World Partition 按需加载，HLOD 远距离替换 |

### 12.5 性能预算目标

| 平台 | 目标帧率 | CPU 预算 | GPU 预算 | 内存预算 |
|------|---------|---------|---------|---------|
| PC High | 120 FPS | 8ms | 8ms | 8GB |
| PC Mid | 60 FPS | 16ms | 16ms | 6GB |
| PC Low | 30 FPS | 33ms | 33ms | 4GB |
| Console | 60 FPS | 16ms | 16ms | 共享内存 |

### 12.6 运行时性能监控

```cpp
// ============= 性能监控组件 =============
UCLASS()
class UMMOPerformanceMonitor : public UGameInstanceSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    // 帧率统计
    UFUNCTION(BlueprintCallable)
    float GetAverageFPS() const;

    UFUNCTION(BlueprintCallable)
    float GetMinFPS() const;

    // 各模块耗时
    UFUNCTION(BlueprintCallable)
    float GetGameThreadTime() const;

    UFUNCTION(BlueprintCallable)
    float GetRenderThreadTime() const;

    UFUNCTION(BlueprintCallable)
    float GetGPUTime() const;

    // 内存使用
    UFUNCTION(BlueprintCallable)
    float GetUsedPhysicalMemory_MB() const;

    UFUNCTION(BlueprintCallable)
    float GetUsedVirtualMemory_MB() const;

    // 性能告警
    UFUNCTION()
    void OnPerformanceWarning(const FString& Category, const FString& Message);

    // 性能自适应
    void UpdateAdaptiveQuality(float DeltaTime);

private:
    // 性能历史
    TArray<float> FPSHistory;
    static constexpr int32 MaxHistorySize = 120;  // 2秒历史（60FPS）

    // 自适应质量
    enum class EQualityLevel
    {
        Ultra, High, Medium, Low, Minimum
    };

    EQualityLevel CurrentQualityLevel = EQualityLevel::High;

    void AdjustQualityLevel(EQualityLevel NewLevel);
    void ApplyQualitySettings(EQualityLevel Level);
};
```

---

## 附录：项目文件结构建议

```
Gangstar/
├── Source/
│   ├── Gangstar/                    # 主模块
│   │   ├── Gangstar.h
│   │   ├── Gangstar.cpp
│   │   └── Gangstar.Build.cs
│   │
│   ├── GangstarCore/                # 核心游戏逻辑
│   │   ├── Public/
│   │   │   ├── MMO/
│   │   │   │   ├── MMOGameInstance.h
│   │   │   │   ├── MMOGameMode.h
│   │   │   │   ├── MMOPlayerController.h
│   │   │   │   ├── MMOPlayerState.h
│   │   │   │   └── MMOCharacter.h
│   │   │   ├── Combat/
│   │   │   │   ├── MMOAbilitySystemComponent.h
│   │   │   │   ├── MMOAttributeSet.h
│   │   │   │   ├── MMOGameplayAbility.h
│   │   │   │   └── MMOCombatSyncComponent.h
│   │   │   ├── Network/
│   │   │   │   ├── MMOReplicationGraph.h
│   │   │   │   ├── MMOReconnectionManager.h
│   │   │   │   └── MMONetworkManager.h
│   │   │   ├── AI/
│   │   │   │   ├── MMOAIManager.h
│   │   │   │   ├── MMOAIPerceptionComponent.h
│   │   │   │   └── MassAI/
│   │   │   ├── UI/
│   │   │   │   ├── MMOUIManager.h
│   │   │   │   ├── MMOHUDWidget.h
│   │   │   │   └── CommonUI/
│   │   │   ├── Asset/
│   │   │   │   ├── MMOAssetManager.h
│   │   │   │   ├── MMOStreamingManager.h
│   │   │   │   └── MMOObjectPool.h
│   │   │   ├── Audio/
│   │   │   │   └── MMOAudioManager.h
│   │   │   ├── Physics/
│   │   │   │   └── MMOPhysicsManager.h
│   │   │   ├── Event/
│   │   │   │   └── MMOEventBus.h
│   │   │   └── Performance/
│   │   │       ├── MMOPerformanceMonitor.h
│   │   │       └── MMOMemoryManager.h
│   │   └── Private/
│   │       └── (对应 .cpp 文件)
│   │
│   └── GangstarEditor/              # 编辑器工具
│       ├── Public/
│       └── Private/
│
├── Content/
│   ├── Characters/                  # 角色资源
│   ├── Environments/                # 场景资源
│   ├── UI/                          # UI 资源
│   ├── Audio/                       # 音频资源
│   ├── VFX/                         # 特效资源
│   ├── Animations/                  # 动画资源
│   ├── AI/                          # AI 配置
│   │   ├── StateTrees/
│   │   ├── BehaviorTrees/
│   │   └── EQS/
│   ├── Abilities/                   # 技能配置
│   │   ├── GameplayAbilities/
│   │   └── GameplayEffects/
│   ├── Input/                       # 输入配置
│   │   ├── InputActions/
│   │   └── InputMappingContexts/
│   ├── Data/                        # 数据表
│   │   ├── Items/
│   │   ├── Quests/
│   │   └── NPC/
│   └── Maps/                        # 关卡
│       └── WorldPartition/
│
└── Config/
    ├── DefaultEngine.ini
    ├── DefaultGame.ini
    ├── DefaultInput.ini
    └── DefaultScalability.ini
```