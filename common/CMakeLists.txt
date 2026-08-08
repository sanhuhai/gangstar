# common/CMakeLists.txt
# Protobuf协议文件编译配置
# 将proto/目录下的.proto文件编译生成.h/.cc到generated/cpp/目录

cmake_minimum_required(VERSION 3.15)

# ==============================================================================
# 目录配置
# ==============================================================================
set(PROTO_SRC_DIR "${CMAKE_CURRENT_SOURCE_DIR}/proto")
set(PROTO_GEN_DIR "${CMAKE_CURRENT_SOURCE_DIR}/generated/cpp")

# 确保生成目录存在
file(MAKE_DIRECTORY ${PROTO_GEN_DIR})

# 转换为CMake风格路径（使用正斜杠）
file(TO_CMAKE_PATH "${PROTO_SRC_DIR}" PROTO_SRC_DIR)
file(TO_CMAKE_PATH "${PROTO_GEN_DIR}" PROTO_GEN_DIR)

# ==============================================================================
# Proto文件列表
# ==============================================================================
set(PROTO_FILES
    "${PROTO_SRC_DIR}/tdb.proto"
    "${PROTO_SRC_DIR}/GameData.proto"
    "${PROTO_SRC_DIR}/message.proto"
    "${PROTO_SRC_DIR}/services.proto"
)

# ==============================================================================
# 使用自定义命令一次性生成所有protobuf代码
# ==============================================================================
set(GENERATED_SRCS
    "${PROTO_GEN_DIR}/tdb.pb.cc"
    "${PROTO_GEN_DIR}/GameData.pb.cc"
    "${PROTO_GEN_DIR}/message.pb.cc"
    "${PROTO_GEN_DIR}/services.pb.cc"
)
set(GENERATED_HDRS
    "${PROTO_GEN_DIR}/tdb.pb.h"
    "${PROTO_GEN_DIR}/GameData.pb.h"
    "${PROTO_GEN_DIR}/message.pb.h"
    "${PROTO_GEN_DIR}/services.pb.h"
)

# 生成protoc命令参数
set(PROTO_CMD_ARGS --proto_path=${PROTO_SRC_DIR} --cpp_out=${PROTO_GEN_DIR})
foreach(PROTO_FILE ${PROTO_FILES})
    list(APPEND PROTO_CMD_ARGS "${PROTO_FILE}")
endforeach()

# 添加自定义命令：一次性调用protoc生成所有代码
add_custom_command(
    OUTPUT ${GENERATED_SRCS} ${GENERATED_HDRS}
    COMMAND $<TARGET_FILE:protoc> ${PROTO_CMD_ARGS}
    DEPENDS ${PROTO_FILES} protoc
    COMMENT "Generating C++ code from all .proto files"
    VERBATIM
)

# 自定义目标：触发生成
add_custom_target(generate_proto ALL
    DEPENDS ${GENERATED_SRCS} ${GENERATED_HDRS}
    COMMENT "Generating all protobuf files"
)

# ==============================================================================
# 创建common库（包含生成的protobuf代码）
# ==============================================================================
add_library(common STATIC
    ${GENERATED_SRCS}
)

add_dependencies(common generate_proto)

# 头文件路径
target_include_directories(common
    PUBLIC
        ${PROTO_GEN_DIR}
        ${CMAKE_SOURCE_DIR}/third_party/protobuf/src
)

# 链接protobuf库
target_link_libraries(common
    PUBLIC
        protobuf::libprotobuf
)

# 编译选项
if(MSVC)
    # 禁用protobuf生成代码的警告
    target_compile_options(common PRIVATE
        /wd4100  # unreferenced formal parameter
        /wd4244  # conversion, possible loss of data
        /wd4267  # conversion from 'size_t' to 'int'
        /wd4125  # decimal digit terminates octal escape sequence
        /wd4512  # assignment operator could not be generated
        /wd4505  # unreferenced local function has been removed
        /MP
    )
endif()

# ==============================================================================
# 方便的自定义目标：重新生成所有proto文件
# ==============================================================================
add_custom_target(regen_proto
    COMMAND $<TARGET_FILE:protoc> ${PROTO_CMD_ARGS}
    DEPENDS protoc
    COMMENT "Regenerating all protobuf files"
    VERBATIM
)

message(STATUS "  Common proto files configured:")
foreach(PROTO_FILE ${PROTO_FILES})
    get_filename_component(PROTO_NAME "${PROTO_FILE}" NAME)
    message(STATUS "    - ${PROTO_NAME}")
endforeach()
message(STATUS "  Generated output: ${PROTO_GEN_DIR}")
