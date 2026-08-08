# Third Party Libraries CMakeLists.txt
# 统一管理所有第三方依赖

cmake_minimum_required(VERSION 3.15)

# ==============================================================================
# spdlog - Header-only日志库
# ==============================================================================
set(SPDLOG_BUILD_EXAMPLE OFF CACHE BOOL "" FORCE)
set(SPDLOG_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(SPDLOG_BUILD_BENCH OFF CACHE BOOL "" FORCE)
set(SPDLOG_INSTALL OFF CACHE BOOL "" FORCE)
add_subdirectory(spdlog)

# ==============================================================================
# nlohmann_json - Header-only JSON库
# ==============================================================================
set(JSON_BuildTests OFF CACHE BOOL "" FORCE)
set(JSON_Install OFF CACHE BOOL "" FORCE)
add_subdirectory(nlohmann_json)

# ==============================================================================
# protobuf - Protocol Buffers
# ==============================================================================
# protobuf v3.19.x的cmake_minimum_required是3.1.3，与新版CMake不兼容
# 临时设置policy版本以允许配置
set(CMAKE_POLICY_VERSION_MINIMUM 3.5)

# protobuf的CMakeLists.txt在cmake子目录下，需要设置正确的源码路径
set(protobuf_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(protobuf_BUILD_CONFORMANCE OFF CACHE BOOL "" FORCE)
set(protobuf_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(protobuf_BUILD_PROTOC_BINARIES ON CACHE BOOL "" FORCE)
set(protobuf_WITH_ZLIB OFF CACHE BOOL "" FORCE)
set(protobuf_MSVC_STATIC_RUNTIME OFF CACHE BOOL "" FORCE)

# 设置protobuf源码目录为cmake目录的父目录
set(protobuf_SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/protobuf" CACHE PATH "" FORCE)
add_subdirectory(protobuf/cmake ${CMAKE_CURRENT_BINARY_DIR}/protobuf)

unset(CMAKE_POLICY_VERSION_MINIMUM)
