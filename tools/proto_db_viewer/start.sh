#!/bin/bash
# Proto DB Viewer - WSL启动脚本

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "============================================"
echo "  Proto DB Viewer - 启动服务"
echo "============================================"
echo ""

# 检查Python3
if ! command -v python3 &> /dev/null; then
    echo "错误: 未找到python3，请先安装Python3"
    exit 1
fi

# 安装依赖（如果未安装）
echo "检查Python依赖..."
pip3 show flask flask-cors pymysql &> /dev/null || {
    echo "正在安装依赖..."
    pip3 install -r requirements.txt
}

# 获取WSL IP
WSL_IP=$(hostname -I | awk '{print $1}')
echo ""
echo "WSL IP地址: $WSL_IP"
echo "Windows访问地址: http://$WSL_IP:5000"
echo "本地访问地址: http://127.0.0.1:5000"
echo ""
echo "按 Ctrl+C 停止服务"
echo "============================================"
echo ""

# 启动Flask服务器
python3 server.py
