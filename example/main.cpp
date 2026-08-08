/**
 * 依赖库验证程序
 * 编译此程序以确认spdlog、nlohmann_json、protobuf及common协议均已正确配置
 */

#include <iostream>
#include <string>

// spdlog
#include <spdlog/spdlog.h>
#include <spdlog/sinks/stdout_color_sinks.h>

// nlohmann_json
#include <nlohmann/json.hpp>

// protobuf common协议
#include <GameData.pb.h>
#include <message.pb.h>
#include <services.pb.h>

// 使用别名简化
using json = nlohmann::json;

int main()
{
    std::cout << "========================================" << std::endl;
    std::cout << "  Gangstar MMO - Dependency Check" << std::endl;
    std::cout << "========================================" << std::endl;
    std::cout << std::endl;

    // -------------------------------------------------------------------------
    // 测试 spdlog
    // -------------------------------------------------------------------------
    std::cout << "[1/4] Testing spdlog..." << std::endl;
    try {
        auto console = spdlog::stdout_color_mt("console");
        console->info("spdlog v{}.{}.{} is working!", SPDLOG_VER_MAJOR, SPDLOG_VER_MINOR, SPDLOG_VER_PATCH);
        spdlog::drop_all();
        std::cout << "  => spdlog: OK" << std::endl;
    } catch (const spdlog::spdlog_ex& ex) {
        std::cerr << "  => spdlog FAILED: " << ex.what() << std::endl;
        return 1;
    }
    std::cout << std::endl;

    // -------------------------------------------------------------------------
    // 测试 nlohmann_json
    // -------------------------------------------------------------------------
    std::cout << "[2/4] Testing nlohmann_json..." << std::endl;
    try {
        json j;
        j["project"] = "gangstar_mmo";
        j["version"] = "0.1.0";
        j["libraries"] = {"spdlog", "nlohmann_json", "protobuf"};
        j["protocols"] = {"GameData.proto", "message.proto", "services.proto"};

        std::cout << "  JSON output: " << j.dump(2) << std::endl;

        // 验证解析
        std::string serialized = j.dump();
        auto parsed = json::parse(serialized);
        if (parsed["project"] != "gangstar_mmo") {
            throw std::runtime_error("JSON parse mismatch");
        }
        std::cout << "  => nlohmann_json v" << NLOHMANN_JSON_VERSION_MAJOR << "."
                  << NLOHMANN_JSON_VERSION_MINOR << "."
                  << NLOHMANN_JSON_VERSION_PATCH << ": OK" << std::endl;
    } catch (const std::exception& ex) {
        std::cerr << "  => nlohmann_json FAILED: " << ex.what() << std::endl;
        return 1;
    }
    std::cout << std::endl;

    // -------------------------------------------------------------------------
    // 测试 protobuf基础
    // -------------------------------------------------------------------------
    std::cout << "[3/4] Testing protobuf..." << std::endl;
    {
        GOOGLE_PROTOBUF_VERIFY_VERSION;
        
        std::cout << "  protobuf version: " << google::protobuf::internal::VersionString(GOOGLE_PROTOBUF_VERSION) << std::endl;
        std::cout << "  => protobuf: OK" << std::endl;
    }
    std::cout << std::endl;

    // -------------------------------------------------------------------------
    // 测试 common 协议文件
    // -------------------------------------------------------------------------
    std::cout << "[4/4] Testing common protocols (GameData/message/services)..." << std::endl;
    {
        // 测试 GameData.proto - PlayerData
        gangstar::gamedata::PlayerData player;
        player.set_player_id(10001);
        player.set_account_id(5001);
        player.set_player_name("TestPlayer");
        player.set_level(1);
        player.set_vocation(1);  // 战士
        player.set_gender(0);    // 男
        player.set_hp(100);
        player.set_hp_max(100);
        player.set_mp(50);
        player.set_mp_max(50);
        player.set_gold(1000);
        player.set_scene_id(1001);
        player.set_pos_x(100.5f);
        player.set_pos_y(0.0f);
        player.set_pos_z(200.5f);

        // 序列化/反序列化测试
        std::string player_data_str;
        if (!player.SerializeToString(&player_data_str)) {
            std::cerr << "  => PlayerData serialize FAILED" << std::endl;
            return 1;
        }
        
        gangstar::gamedata::PlayerData player_parsed;
        if (!player_parsed.ParseFromString(player_data_str)) {
            std::cerr << "  => PlayerData parse FAILED" << std::endl;
            return 1;
        }
        
        if (player_parsed.player_name() != "TestPlayer" || player_parsed.level() != 1) {
            std::cerr << "  => PlayerData data mismatch" << std::endl;
            return 1;
        }
        std::cout << "  PlayerData: id=" << player_parsed.player_id() 
                  << ", name=" << player_parsed.player_name()
                  << ", level=" << player_parsed.level() << " OK" << std::endl;

        // 测试 message.proto - LoginReq/LoginResp
        gangstar::message::LoginReq login_req;
        login_req.set_account_name("testuser");
        login_req.set_password("testpass");
        login_req.set_platform("pc");
        login_req.set_client_version("0.1.0");
        
        std::cout << "  LoginReq: account=" << login_req.account_name() << " OK" << std::endl;

        gangstar::message::LoginResp login_resp;
        login_resp.set_code(0);
        login_resp.set_message("success");
        login_resp.set_account_id(5001);
        login_resp.set_session_id(99999);
        login_resp.set_server_time(1234567890);
        
        auto* player_info = login_resp.add_players();
        player_info->set_player_id(10001);
        player_info->set_player_name("TestPlayer");
        player_info->set_level(1);
        player_info->set_vocation(1);
        
        std::cout << "  LoginResp: players count=" << login_resp.players_size() << " OK" << std::endl;

        // 测试 services.proto - ServiceType枚举
        gangstar::services::ServiceType svc_type = gangstar::services::SERVICE_LOGIN;
        std::cout << "  ServiceType: SERVICE_LOGIN=" << svc_type << " OK" << std::endl;
        
        std::cout << "  => common protocols: OK" << std::endl;
    }
    std::cout << std::endl;

    // Shutdown protobuf
    google::protobuf::ShutdownProtobufLibrary();

    // -------------------------------------------------------------------------
    // 完成
    // -------------------------------------------------------------------------
    std::cout << "========================================" << std::endl;
    std::cout << "  All dependencies verified successfully!" << std::endl;
    std::cout << "  Common proto files compiled and working!" << std::endl;
    std::cout << "========================================" << std::endl;

    return 0;
}
