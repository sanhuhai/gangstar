# C++ MMO 项目根CMakeLists.txt
cmake_minimum_required(VERSION 3.15)

# ==============================================================================
# 注意：CMAKE_MSVC_RUNTIME_LIBRARY必须在project()之前设置才能对所有目标生效
# ==============================================================================
if(POLICY CMP0091)
    cmake_policy(SET CMP0091 NEW)
endif()

# 使用静态运行时库（MT/MTd）- 与protobuf默认一致
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>" CACHE STRING "" FORCE)

project(gangstar_mmo
    VERSION 0.1.0
    LANGUAGES C CXX
)

# ==============================================================================
# 全局编译配置
# ==============================================================================
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# 输出目录配置
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
set(CMAKE_LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)
set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)

# 默认Release构建
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE "Release" CACHE STRING "Build type" FORCE)
endif()

# MSVC配置
if(MSVC)
    add_compile_options(/W4 /Zc:__cplusplus /MP /utf-8)
    add_compile_definitions(_CRT_SECURE_NO_WARNINGS NOMINMAX)
endif()

# ==============================================================================
# 第三方库
# ==============================================================================
message(STATUS "=== Configuring Third Party Libraries ===")
add_subdirectory(third_party)
message(STATUS "=== Third Party Libraries Configured ===")

# ==============================================================================
# Common公共模块（protobuf协议定义）
# ==============================================================================
message(STATUS "=== Configuring Common Module ===")
add_subdirectory(common)
message(STATUS "=== Common Module Configured ===")

# ==============================================================================
# 头文件路径（别名方便使用）
# ==============================================================================
# 第三方库头文件可以通过以下方式使用：
# #include <spdlog/spdlog.h>
# #include <nlohmann/json.hpp>
# #include <google/protobuf/message.h>
# #include <GameData.pb.h>
# #include <message.pb.h>
# #include <services.pb.h>

# ==============================================================================
# 项目子目录（预留）
# ==============================================================================
# TODO: 当有实际源码时添加
# add_subdirectory(src)
# add_subdirectory(server)
# add_subdirectory(client)

# ==============================================================================
# 示例/测试程序（验证第三方库是否正确配置）
# ==============================================================================
option(BUILD_EXAMPLE "Build example program to verify dependencies" ON)

if(BUILD_EXAMPLE)
    add_executable(dependency_check example/main.cpp)

    # 链接spdlog
    target_link_libraries(dependency_check PRIVATE spdlog::spdlog)

    # 链接nlohmann_json (header-only，INTERFACE库)
    target_link_libraries(dependency_check PRIVATE nlohmann_json::nlohmann_json)

    # 链接common库（包含protobuf协议生成代码）
    target_link_libraries(dependency_check PRIVATE common)
endif()

# ==============================================================================
# 打印配置信息
# ==============================================================================
message(STATUS "")
message(STATUS "=== Build Configuration Summary ===")
message(STATUS "  Project:        ${PROJECT_NAME} v${PROJECT_VERSION}")
message(STATUS "  Build type:     ${CMAKE_BUILD_TYPE}")
message(STATUS "  C++ Standard:   ${CMAKE_CXX_STANDARD}")
message(STATUS "  Compiler:       ${CMAKE_CXX_COMPILER_ID} ${CMAKE_CXX_COMPILER_VERSION}")
message(STATUS "  Runtime:        Static (MT/MTd)")
message(STATUS "  Output dir:     ${CMAKE_BINARY_DIR}")
message(STATUS "")
message(STATUS "=== Third Party Libraries ===")
message(STATUS "  spdlog:         v1.12.0 (header-only)")
message(STATUS "  nlohmann_json:  v3.11.3 (header-only)")
message(STATUS "  protobuf:       v3.19.6")
message(STATUS "")
