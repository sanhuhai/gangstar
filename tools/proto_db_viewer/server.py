#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Proto DB Viewer - Flask Backend Server
提供Proto解析、MySQL数据库管理API和静态文件服务
"""

import os
import re
import json
import pymysql
from flask import Flask, request, jsonify, send_from_directory, send_file
from flask_cors import CORS

app = Flask(__name__, static_folder='.', static_url_path='')
CORS(app)

# MySQL配置
MYSQL_CONFIG = {
    'host': '127.0.0.1',
    'port': 3306,
    'user': 'root',
    'password': '15012277049yqz@',
    'database': 'gangstar',
    'charset': 'utf8mb4',
    'cursorclass': pymysql.cursors.DictCursor
}

# Proto类型到SQL类型映射
PROTO_TO_SQL = {
    'double': 'DOUBLE',
    'float': 'FLOAT',
    'int32': 'INT',
    'int64': 'BIGINT',
    'uint32': 'INT UNSIGNED',
    'uint64': 'BIGINT UNSIGNED',
    'sint32': 'INT',
    'sint64': 'BIGINT',
    'fixed32': 'INT',
    'fixed64': 'BIGINT',
    'sfixed32': 'INT',
    'sfixed64': 'BIGINT',
    'bool': 'TINYINT(1)',
    'string': 'VARCHAR(255)',
    'bytes': 'BLOB'
}

PROTO_DEFAULTS = {
    'double': 0.0, 'float': 0.0,
    'int32': 0, 'int64': 0, 'uint32': 0, 'uint64': 0,
    'sint32': 0, 'sint64': 0, 'fixed32': 0, 'fixed64': 0,
    'sfixed32': 0, 'sfixed64': 0,
    'bool': 0, 'string': '', 'bytes': None
}

def get_db_connection():
    """获取数据库连接"""
    return pymysql.connect(**MYSQL_CONFIG)

def sanitize_identifier(name):
    """清理SQL标识符（表名、字段名）"""
    return re.sub(r'[^\w]', '_', name)

def strip_comments(code):
    """移除proto注释（替换为空格保持位置）"""
    result = code
    result = re.sub(r'/\*[\s\S]*?\*/', lambda m: ' ' * len(m.group()), result)
    result = re.sub(r'//[^\n]*', lambda m: ' ' * len(m.group()), result)
    return result

def extract_comment_before(raw_code, pos):
    """提取位置前的注释"""
    before = raw_code[:pos].rstrip()
    comments = []
    while True:
        before = before.rstrip('; \t')
        if before.endswith('*/'):
            start = before.rfind('/*')
            if start == -1:
                break
            comment = before[start+2:-2]
            comment = re.sub(r'^\s*\*\s?', '', comment, flags=re.MULTILINE).strip()
            comments.insert(0, comment)
            before = before[:start]
        elif '\n' in before:
            last_nl = before.rfind('\n')
            last_line = before[last_nl+1:].strip()
            if last_line.startswith('//'):
                comments.insert(0, last_line[2:].strip())
                before = before[:last_nl]
            elif last_line == '':
                before = before[:last_nl]
                continue
            else:
                break
        else:
            last_line = before.strip()
            if last_line.startswith('//'):
                comments.insert(0, last_line[2:].strip())
            break
    return ' '.join(comments).strip()

def find_matching_brace(code, open_pos):
    """找到匹配的大括号位置"""
    if code[open_pos] != '{':
        return -1
    depth = 1
    in_str = False
    str_ch = ''
    for i in range(open_pos + 1, len(code)):
        ch = code[i]
        prev = code[i-1] if i > 0 else ''
        if in_str:
            if ch == str_ch and prev != '\\':
                in_str = False
        else:
            if ch in ('"', "'"):
                in_str = True
                str_ch = ch
            elif ch == '{':
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    return i
    return -1

def parse_proto(content):
    """解析proto文件，提取messages"""
    raw_code = content
    code = strip_comments(content)
    
    # 提取syntax
    syntax_match = re.search(r'syntax\s*=\s*"(proto[23])"', code)
    syntax = syntax_match.group(1) if syntax_match else 'proto2'
    
    # 提取package
    pkg_match = re.search(r'package\s+([\w.]+)\s*;', code)
    package = pkg_match.group(1) if pkg_match else ''
    
    messages = []
    processed_ranges = []
    
    # 解析message
    msg_pattern = re.compile(r'message\s+(\w+)\s*\{')
    for match in msg_pattern.finditer(code):
        start = match.start()
        name = match.group(1)
        
        skip = False
        for s, e in processed_ranges:
            if s <= start <= e:
                skip = True
                break
        if skip:
            continue
        
        body_start = code.index('{', start) + 1
        body_end = find_matching_brace(code, body_start - 1)
        if body_end == -1:
            continue
        processed_ranges.append((start, body_end))
        
        body_raw = raw_code[body_start:body_end]
        body_code = code[body_start:body_end]
        
        # 过滤通信消息
        if name.endswith(('Req', 'Resp', 'Ntf', 'Request', 'Response', 'Notification')):
            continue
        
        comment = extract_comment_before(raw_code, start)
        
        # 解析字段
        fields = []
        field_pattern = re.compile(
            r'(?:(repeated)\s+)?(required\s+|optional\s+)?([\w.]+)\s+(\w+)\s*=\s*(\d+)(?:\s*\[(.*?)\])?\s*;'
        )
        for fm in field_pattern.finditer(body_code):
            if fm.group(3) == 'map':
                continue
            f_repeated = bool(fm.group(1))
            f_type = fm.group(3)
            f_name = fm.group(4)
            f_number = int(fm.group(5))
            f_comment = extract_comment_before(body_raw, fm.start())
            
            is_scalar = f_type in PROTO_TO_SQL
            if f_repeated or not is_scalar:
                continue
            
            fields.append({
                'name': f_name,
                'number': f_number,
                'protoType': f_type,
                'sqlType': PROTO_TO_SQL.get(f_type, 'TEXT'),
                'comment': f_comment
            })
        
        # Map字段 (跳过，放入复杂字段)
        map_pattern = re.compile(r'map\s*<\s*([\w.]+)\s*,\s*([\w.]+)\s*>\s+(\w+)\s*=\s*(\d+)')
        
        messages.append({
            'name': name,
            'comment': comment,
            'fields': fields
        })
    
    return messages


# ==================== API Routes ====================

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/api/health')
def health():
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT 1')
        conn.close()
        return jsonify({'status': 'ok', 'mysql': 'connected'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/tables', methods=['GET'])
def list_tables():
    """列出所有数据表"""
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute("SHOW TABLES")
            tables = []
            for row in cur.fetchall():
                table_name = list(row.values())[0]
                # 获取表注释
                cur.execute(f"SELECT TABLE_COMMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s AND TABLE_NAME=%s", 
                           (MYSQL_CONFIG['database'], table_name))
                comment_row = cur.fetchone()
                comment = comment_row['TABLE_COMMENT'] if comment_row else ''
                
                # 获取字段信息
                cur.execute(f"DESCRIBE `{table_name}`")
                fields = []
                for col in cur.fetchall():
                    fields.append({
                        'name': col['Field'],
                        'type': col['Type'],
                        'null': col['Null'] == 'YES',
                        'key': col['Key'],
                        'default': col['Default'],
                        'extra': col['Extra']
                    })
                
                # 获取记录数
                cur.execute(f"SELECT COUNT(*) as cnt FROM `{table_name}`")
                count = cur.fetchone()['cnt']
                
                tables.append({
                    'name': table_name,
                    'comment': comment,
                    'fields': fields,
                    'recordCount': count
                })
        conn.close()
        return jsonify({'tables': tables})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/parse-proto', methods=['POST'])
def parse_proto_api():
    """解析Proto文件内容"""
    try:
        data = request.get_json()
        content = data.get('content', '')
        messages = parse_proto(content)
        return jsonify({'messages': messages})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables', methods=['POST'])
def create_table():
    """根据proto message创建MySQL表"""
    try:
        data = request.get_json()
        table_name = sanitize_identifier(data['name'])
        fields = data.get('fields', [])
        comment = data.get('comment', '')
        
        conn = get_db_connection()
        with conn.cursor() as cur:
            # 检查表是否存在
            cur.execute(f"SHOW TABLES LIKE '{table_name}'")
            if cur.fetchone():
                conn.close()
                return jsonify({'error': f'表 {table_name} 已存在'}), 400
            
            # 构建CREATE TABLE
            field_defs = ['`_id` BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT \'自增记录ID\'']
            for f in fields:
                fname = sanitize_identifier(f['name'])
                sql_type = PROTO_TO_SQL.get(f['protoType'], 'TEXT')
                fcomment = (f.get('comment', '') or '').replace("'", "''")
                null = 'NULL' if f.get('nullable', True) else 'NOT NULL'
                default = ''
                if f['protoType'] in PROTO_DEFAULTS and not f.get('nullable'):
                    dv = PROTO_DEFAULTS[f['protoType']]
                    if dv is not None:
                        if isinstance(dv, str):
                            default = f"DEFAULT '{dv}'"
                        else:
                            default = f"DEFAULT {dv}"
                field_defs.append(f"`{fname}` {sql_type} {null} {default} COMMENT '{fcomment}'")
            
            table_comment = comment.replace("'", "''")
            sql = f"CREATE TABLE `{table_name}` ({', '.join(field_defs)}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='{table_comment}'"
            cur.execute(sql)
        
        conn.commit()
        conn.close()
        return jsonify({'success': True, 'table': table_name})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/drop', methods=['POST'])
def drop_table(table_name):
    """删除表"""
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{sanitize_identifier(table_name)}`")
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>', methods=['GET'])
def get_table_data(table_name):
    """查询表数据"""
    try:
        table_name = sanitize_identifier(table_name)
        page = int(request.args.get('page', 1))
        page_size = int(request.args.get('pageSize', 50))
        search = request.args.get('search', '').strip()
        
        conn = get_db_connection()
        with conn.cursor() as cur:
            # 获取字段信息
            cur.execute(f"DESCRIBE `{table_name}`")
            fields = cur.fetchall()
            field_names = [f['Field'] for f in fields]
            
            # 构建WHERE
            where = ''
            params = []
            if search:
                conditions = []
                for f in fields:
                    ftype = f['Type'].lower()
                    if 'int' in ftype or 'bigint' in ftype or 'float' in ftype or 'double' in ftype or 'tinyint' in ftype:
                        try:
                            num_val = int(search) if 'int' in ftype or 'bigint' in ftype else float(search)
                            conditions.append(f"`{f['Field']}` = %s")
                            params.append(num_val)
                        except ValueError:
                            pass
                    elif 'char' in ftype or 'text' in ftype or 'varchar' in ftype:
                        conditions.append(f"`{f['Field']}` LIKE %s")
                        params.append(f'%{search}%')
                if conditions:
                    where = 'WHERE ' + ' OR '.join(conditions)
            
            # 总数
            cur.execute(f"SELECT COUNT(*) as cnt FROM `{table_name}` {where}", params)
            total = cur.fetchone()['cnt']
            
            # 分页查询
            offset = (page - 1) * page_size
            cur.execute(f"SELECT * FROM `{table_name}` {where} ORDER BY `_id` LIMIT %s OFFSET %s", 
                       params + [page_size, offset])
            records = cur.fetchall()
            
            # 获取表注释
            cur.execute("SELECT TABLE_COMMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s AND TABLE_NAME=%s",
                       (MYSQL_CONFIG['database'], table_name))
            comment_row = cur.fetchone()
            comment = comment_row['TABLE_COMMENT'] if comment_row else ''
        
        conn.close()
        
        total_pages = (total + page_size - 1) // page_size if total > 0 else 1
        
        return jsonify({
            'tableName': table_name,
            'comment': comment,
            'fields': fields,
            'records': records,
            'total': total,
            'page': page,
            'pageSize': page_size,
            'totalPages': total_pages
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/records', methods=['POST'])
def insert_record(table_name):
    """插入记录"""
    try:
        table_name = sanitize_identifier(table_name)
        data = request.get_json()
        
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(f"DESCRIBE `{table_name}`")
            columns = [f['Field'] for f in cur.fetchall() if f['Field'] != '_id']
            
            values = []
            cols = []
            for col in columns:
                if col in data:
                    cols.append(f"`{col}`")
                    val = data[col]
                    if isinstance(val, bool):
                        val = 1 if val else 0
                    values.append(val)
            
            placeholders = ', '.join(['%s'] * len(cols))
            sql = f"INSERT INTO `{table_name}` ({', '.join(cols)}) VALUES ({placeholders})"
            cur.execute(sql, values)
            new_id = cur.lastrowid
        
        conn.commit()
        conn.close()
        return jsonify({'success': True, 'id': new_id})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/records/<int:record_id>', methods=['PUT'])
def update_record(table_name, record_id):
    """更新记录"""
    try:
        table_name = sanitize_identifier(table_name)
        data = request.get_json()
        
        conn = get_db_connection()
        with conn.cursor() as cur:
            sets = []
            values = []
            for key, val in data.items():
                if key == '_id':
                    continue
                col = sanitize_identifier(key)
                sets.append(f"`{col}` = %s")
                if isinstance(val, bool):
                    val = 1 if val else 0
                values.append(val)
            values.append(record_id)
            
            sql = f"UPDATE `{table_name}` SET {', '.join(sets)} WHERE `_id` = %s"
            cur.execute(sql, values)
        
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/records/<int:record_id>', methods=['DELETE'])
def delete_record(table_name, record_id):
    """删除记录"""
    try:
        table_name = sanitize_identifier(table_name)
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(f"DELETE FROM `{table_name}` WHERE `_id` = %s", (record_id,))
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/clear', methods=['POST'])
def clear_table(table_name):
    """清空表"""
    try:
        table_name = sanitize_identifier(table_name)
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(f"TRUNCATE TABLE `{table_name}`")
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tables/<table_name>/sample', methods=['POST'])
def add_sample_data(table_name):
    """添加示例数据"""
    try:
        table_name = sanitize_identifier(table_name)
        count = int(request.args.get('count', 5))
        
        names = ['张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十']
        
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(f"DESCRIBE `{table_name}`")
            columns_info = cur.fetchall()
            columns = [c for c in columns_info if c['Field'] != '_id']
            
            for i in range(count):
                cols = []
                values = []
                placeholders = []
                
                for c in columns:
                    col_name = c['Field']
                    col_type = c['Type'].lower()
                    cols.append(f"`{col_name}`")
                    placeholders.append('%s')
                    
                    name_lower = col_name.lower()
                    
                    if 'name' in name_lower or col_name in ('player_name', 'account_name', 'sender_name', 'leader_name', 'friend_name'):
                        values.append(names[i % len(names)] + (str(i) if i >= len(names) else ''))
                    elif 'id' in name_lower or col_name in ('account_id', 'player_id', 'guild_id', 'mail_id', 'item_id'):
                        values.append(10000 + i + __import__('random').randint(0, 90000))
                    elif col_name == 'level':
                        values.append(__import__('random').randint(1, 100))
                    elif col_name in ('vocation', 'position', 'status', 'gender', 'channel', 'bind_type', 'move_type'):
                        values.append(__import__('random').randint(0, 2))
                    elif 'hp' in name_lower or 'mp' in name_lower:
                        values.append(1000 if 'max' in name_lower else __import__('random').randint(100, 1000))
                    elif any(k in name_lower for k in ('gold', 'diamond', 'funds', 'contribution', 'exp')):
                        values.append(__import__('random').randint(0, 1000000))
                    elif 'time' in name_lower:
                        import time
                        values.append(int(time.time()) - __import__('random').randint(0, 86400 * 30))
                    elif 'pos_' in name_lower or 'facing' in name_lower:
                        values.append(round(__import__('random').random() * 1000 + 100, 2))
                    elif col_name == 'email':
                        values.append(f'user{i}@example.com')
                    elif col_name == 'phone':
                        values.append(f'138{str(10000000 + i).zfill(8)}')
                    elif 'bool' in col_type or 'tinyint(1)' in col_type:
                        values.append(1 if __import__('random').random() > 0.5 else 0)
                    elif 'int' in col_type or 'bigint' in col_type:
                        values.append(__import__('random').randint(0, 10000))
                    elif 'float' in col_type or 'double' in col_type or 'decimal' in col_type:
                        values.append(round(__import__('random').random() * 1000, 2))
                    elif 'char' in col_type or 'text' in col_type or 'varchar' in col_type:
                        values.append('示例数据')
                    else:
                        values.append(None)
                
                sql = f"INSERT INTO `{table_name}` ({', '.join(cols)}) VALUES ({', '.join(placeholders)})"
                cur.execute(sql, values)
        
        conn.commit()
        conn.close()
        return jsonify({'success': True, 'count': count})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/export/sql', methods=['GET'])
def export_sql():
    """导出所有表为SQL"""
    try:
        conn = get_db_connection()
        sql_parts = [
            '-- ========================================',
            '-- Gangstar MMO Database Export',
            f'-- Generated: {__import__("datetime").datetime.now().strftime("%Y-%m-%d %H:%M:%S")}',
            '-- ========================================',
            '',
            'SET NAMES utf8mb4;',
            'SET FOREIGN_KEY_CHECKS = 0;',
            ''
        ]
        
        with conn.cursor() as cur:
            cur.execute("SHOW TABLES")
            for row in cur.fetchall():
                table_name = list(row.values())[0]
                # 获取CREATE TABLE
                cur.execute(f"SHOW CREATE TABLE `{table_name}`")
                create_row = cur.fetchone()
                create_sql = list(create_row.values())[1]
                sql_parts.append(f'-- Table: {table_name}')
                sql_parts.append(f'DROP TABLE IF EXISTS `{table_name}`;')
                sql_parts.append(create_sql + ';')
                sql_parts.append('')
                
                # 获取数据
                cur.execute(f"SELECT * FROM `{table_name}`")
                records = cur.fetchall()
                if records:
                    cols = [f'`{k}`' for k in records[0].keys()]
                    for rec in records:
                        vals = []
                        for v in rec.values():
                            if v is None:
                                vals.append('NULL')
                            elif isinstance(v, (int, float)):
                                vals.append(str(v))
                            elif isinstance(v, bool):
                                vals.append('1' if v else '0')
                            else:
                                vals.append("'" + str(v).replace("'", "''") + "'")
                        sql_parts.append(f"INSERT INTO `{table_name}` ({', '.join(cols)}) VALUES ({', '.join(vals)});")
                    sql_parts.append('')
        
        sql_parts.append('SET FOREIGN_KEY_CHECKS = 1;')
        conn.close()
        
        return jsonify({'sql': '\n'.join(sql_parts)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/export/json', methods=['GET'])
def export_json():
    """导出所有表为JSON"""
    try:
        conn = get_db_connection()
        data = {}
        with conn.cursor() as cur:
            cur.execute("SHOW TABLES")
            for row in cur.fetchall():
                table_name = list(row.values())[0]
                cur.execute(f"SELECT * FROM `{table_name}`")
                data[table_name] = cur.fetchall()
        conn.close()
        return jsonify(data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    print("=" * 60)
    print("  Proto DB Viewer Server")
    print("  Starting on http://0.0.0.0:5000")
    print("  Access from Windows: http://<WSL_IP>:5000")
    print("=" * 60)
    app.run(host='0.0.0.0', port=5000, debug=True)
