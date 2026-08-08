/**
 * Database Manager - 内存数据库管理器
 * 管理表格数据，提供增删改查功能
 */

class DatabaseManager {
    constructor() {
        this.tables = new Map(); // tableName -> { fields: [], records: [], message: {} }
        this.listeners = [];
    }

    /**
     * 从解析后的proto消息创建表格
     * @param {Array} messages - 解析后的message数组
     */
    createTablesFromMessages(messages) {
        this.tables.clear();
        
        for (const msg of messages) {
            // 只创建顶级message作为表格（非嵌套）
            if (msg.parent) continue;
            
            // 过滤掉明显不是数据表的message（如Req/Resp/Ntf结尾的消息）
            const name = msg.name;
            if (name.endsWith('Req') || name.endsWith('Resp') || name.endsWith('Ntf') ||
                name.endsWith('Request') || name.endsWith('Response') || name.endsWith('Notification')) {
                continue;
            }
            
            this.createTable(msg);
        }
        
        this._notifyChange();
    }

    /**
     * 创建单个表格
     */
    createTable(message) {
        const table = {
            name: message.name,
            fullName: message.fullName,
            comment: message.comment,
            fields: message.fields.filter(f => !f.isRepeated && !f.isMap && ProtoParser.isScalarType(f.protoType)),
            nestedFields: message.fields.filter(f => !ProtoParser.isScalarType(f.protoType) && !f.isRepeated && !f.isMap),
            arrayFields: message.fields.filter(f => f.isRepeated || f.isMap),
            records: [],
            nextId: 1
        };
        
        // 添加ID字段
        table.fields.unshift({
            name: '_id',
            protoType: 'int64',
            type: 'bigint',
            comment: '自增记录ID',
            isPrimaryKey: true
        });
        
        this.tables.set(table.name, table);
    }

    /**
     * 获取所有表格名
     */
    getTableNames() {
        return Array.from(this.tables.keys());
    }

    /**
     * 获取表格信息
     */
    getTable(tableName) {
        return this.tables.get(tableName);
    }

    /**
     * 添加记录
     */
    insert(tableName, data) {
        const table = this.tables.get(tableName);
        if (!table) return null;
        
        const record = {};
        record._id = table.nextId++;
        
        for (const field of table.fields) {
            if (field.name === '_id') {
                record[field.name] = record._id;
            } else if (data.hasOwnProperty(field.name)) {
                record[field.name] = this._parseValue(data[field.name], field.protoType);
            } else {
                record[field.name] = ProtoParser.getDefaultValue(field.protoType);
            }
        }
        
        table.records.push(record);
        this._notifyChange();
        return record;
    }

    /**
     * 批量添加示例数据
     */
    insertSampleData(tableName, count = 5) {
        const table = this.tables.get(tableName);
        if (!table) return;
        
        const samples = this._generateSampleData(table, count);
        for (const data of samples) {
            table.records.push(data);
        }
        
        this._notifyChange();
    }

    /**
     * 生成示例数据
     */
    _generateSampleData(table, count) {
        const records = [];
        const names = ['张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十'];
        const vocations = ['战士', '法师', '道士'];
        
        for (let i = 0; i < count; i++) {
            const record = { _id: table.nextId++ };
            
            for (const field of table.fields) {
                if (field.name === '_id') continue;
                
                const fieldName = field.name.toLowerCase();
                
                // 根据字段名生成有意义的示例数据
                if (fieldName.includes('name') || fieldName === 'player_name' || fieldName === 'account_name' || fieldName === 'sender_name' || fieldName === 'leader_name' || fieldName === 'friend_name') {
                    record[field.name] = names[i % names.length] + (i > 7 ? i : '');
                } else if (fieldName.includes('id') || fieldName === 'account_id' || fieldName === 'player_id' || fieldName === 'guild_id' || fieldName === 'mail_id' || fieldName === 'item_id') {
                    record[field.name] = 10000 + i + Math.floor(Math.random() * 90000);
                } else if (fieldName === 'level') {
                    record[field.name] = Math.floor(Math.random() * 100) + 1;
                } else if (fieldName === 'vocation' || fieldName === 'position' || fieldName === 'status' || fieldName === 'gender' || fieldName === 'channel' || fieldName === 'bind_type' || fieldName === 'move_type') {
                    record[field.name] = Math.floor(Math.random() * 3);
                } else if (fieldName.includes('hp') || fieldName.includes('mp')) {
                    record[field.name] = fieldName.includes('max') ? 1000 : Math.floor(Math.random() * 1000);
                } else if (fieldName.includes('gold') || fieldName.includes('diamond') || fieldName.includes('funds') || fieldName.includes('contribution') || fieldName.includes('exp')) {
                    record[field.name] = Math.floor(Math.random() * 1000000);
                } else if (fieldName.includes('time')) {
                    record[field.name] = Math.floor(Date.now() / 1000) - Math.floor(Math.random() * 86400 * 30);
                } else if (fieldName.includes('pos_x') || fieldName.includes('pos_y') || fieldName.includes('pos_z') || fieldName.includes('facing')) {
                    record[field.name] = Math.round((Math.random() * 1000 + 100) * 100) / 100;
                } else if (fieldName === 'email') {
                    record[field.name] = `user${i}@example.com`;
                } else if (fieldName === 'phone') {
                    record[field.name] = `138${String(10000000 + i).padStart(8, '0')}`;
                } else if (fieldName === 'password_hash') {
                    record[field.name] = '*'.repeat(40);
                } else if (fieldName === 'title' || fieldName === 'announcement' || fieldName === 'ban_reason') {
                    record[field.name] = '示例数据-' + field.comment;
                } else if (fieldName.includes('content') || fieldName.includes('message')) {
                    record[field.name] = '这是一条示例消息内容';
                } else if (field.protoType === 'bool') {
                    record[field.name] = Math.random() > 0.5;
                } else if (field.protoType === 'string') {
                    record[field.name] = field.comment || '示例字符串';
                } else if (field.protoType.includes('int') || field.protoType.includes('fixed') || field.protoType.includes('sfixed')) {
                    record[field.name] = Math.floor(Math.random() * 10000);
                } else if (field.protoType === 'float' || field.protoType === 'double') {
                    record[field.name] = Math.round(Math.random() * 1000 * 100) / 100;
                } else {
                    record[field.name] = ProtoParser.getDefaultValue(field.protoType);
                }
            }
            
            records.push(record);
        }
        
        return records;
    }

    /**
     * 更新记录
     */
    update(tableName, id, data) {
        const table = this.tables.get(tableName);
        if (!table) return false;
        
        const recordIndex = table.records.findIndex(r => r._id === id);
        if (recordIndex === -1) return false;
        
        const record = table.records[recordIndex];
        for (const field of table.fields) {
            if (field.name === '_id') continue;
            if (data.hasOwnProperty(field.name)) {
                record[field.name] = this._parseValue(data[field.name], field.protoType);
            }
        }
        
        this._notifyChange();
        return true;
    }

    /**
     * 删除记录
     */
    delete(tableName, id) {
        const table = this.tables.get(tableName);
        if (!table) return false;
        
        const index = table.records.findIndex(r => r._id === id);
        if (index === -1) return false;
        
        table.records.splice(index, 1);
        this._notifyChange();
        return true;
    }

    /**
     * 查询记录
     */
    query(tableName, filters = {}, page = 1, pageSize = 50) {
        const table = this.tables.get(tableName);
        if (!table) return { records: [], total: 0, page: 1, pageSize };
        
        let results = table.records;
        
        // 应用过滤条件
        for (const [key, value] of Object.entries(filters)) {
            if (value === '' || value === null || value === undefined) continue;
            results = results.filter(r => {
                const fieldValue = r[key];
                if (typeof fieldValue === 'string') {
                    return fieldValue.toLowerCase().includes(String(value).toLowerCase());
                } else if (typeof fieldValue === 'number') {
                    return fieldValue === Number(value);
                } else if (typeof fieldValue === 'boolean') {
                    return fieldValue === (value === 'true' || value === true);
                }
                return String(fieldValue).includes(String(value));
            });
        }
        
        const total = results.length;
        
        // 分页
        const start = (page - 1) * pageSize;
        const paginated = results.slice(start, start + pageSize);
        
        return {
            records: paginated,
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize)
        };
    }

    /**
     * 获取所有记录（不分页）
     */
    getAllRecords(tableName) {
        const table = this.tables.get(tableName);
        return table ? table.records : [];
    }

    /**
     * 清空表数据
     */
    clearTable(tableName) {
        const table = this.tables.get(tableName);
        if (!table) return;
        table.records = [];
        table.nextId = 1;
        this._notifyChange();
    }

    /**
     * 解析值类型
     */
    _parseValue(value, protoType) {
        if (value === null || value === undefined || value === '') {
            return ProtoParser.getDefaultValue(protoType);
        }
        
        switch (protoType) {
            case 'double':
            case 'float':
                return parseFloat(value) || 0;
            case 'int32':
            case 'int64':
            case 'uint32':
            case 'uint64':
            case 'sint32':
            case 'sint64':
            case 'fixed32':
            case 'fixed64':
            case 'sfixed32':
            case 'sfixed64':
                return parseInt(value) || 0;
            case 'bool':
                return value === true || value === 'true' || value === 1 || value === '1';
            case 'string':
                return String(value);
            default:
                return value;
        }
    }

    /**
     * 导出为JSON
     */
    exportToJSON(tableName) {
        const table = this.tables.get(tableName);
        if (!table) return '';
        
        const exportData = {
            tableName: table.name,
            comment: table.comment,
            fields: table.fields.map(f => ({
                name: f.name,
                type: f.protoType,
                comment: f.comment
            })),
            records: table.records
        };
        
        return JSON.stringify(exportData, null, 2);
    }

    /**
     * 导出所有表为JSON
     */
    exportAllToJSON() {
        const data = {};
        for (const [name, table] of this.tables) {
            data[name] = {
                comment: table.comment,
                fields: table.fields.map(f => ({ name: f.name, type: f.protoType, comment: f.comment })),
                records: table.records
            };
        }
        return JSON.stringify(data, null, 2);
    }

    /**
     * 导出为SQL INSERT语句
     */
    exportToSQL(tableName) {
        const table = this.tables.get(tableName);
        if (!table || table.records.length === 0) return '';
        
        const fieldNames = table.fields.map(f => f.name);
        const sqlLines = [];
        
        sqlLines.push(`-- ${table.comment || table.name} 表数据`);
        sqlLines.push(`-- 共 ${table.records.length} 条记录`);
        sqlLines.push('');
        
        // CREATE TABLE语句
        sqlLines.push(`CREATE TABLE IF NOT EXISTS \`${table.name}\` (`);
        const fieldDefs = table.fields.map(f => {
            let def = `  \`${f.name}\` ${ProtoParser.getSqlType(f.protoType)}`;
            if (f.isPrimaryKey) {
                def += ' PRIMARY KEY AUTO_INCREMENT';
            }
            if (f.comment) {
                def += ` COMMENT '${f.comment.replace(/'/g, "''")}'`;
            }
            return def;
        });
        sqlLines.push(fieldDefs.join(',\n'));
        sqlLines.push(') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;');
        sqlLines.push('');
        
        // INSERT语句
        for (const record of table.records) {
            const values = fieldNames.map(name => {
                const val = record[name];
                if (val === null || val === undefined) return 'NULL';
                if (typeof val === 'string') return `'${String(val).replace(/'/g, "''")}'`;
                if (typeof val === 'boolean') return val ? '1' : '0';
                return val;
            });
            
            sqlLines.push(`INSERT INTO \`${table.name}\` (\`${fieldNames.join('`, `')}\`) VALUES (${values.join(', ')});`);
        }
        
        return sqlLines.join('\n');
    }

    /**
     * 导出所有表为SQL
     */
    exportAllToSQL() {
        const sqlParts = [];
        sqlParts.push('-- ========================================');
        sqlParts.push('-- Gangstar MMO Database Schema & Data');
        sqlParts.push('-- Generated by Proto DB Viewer');
        sqlParts.push('-- ========================================');
        sqlParts.push('');
        sqlParts.push('SET NAMES utf8mb4;');
        sqlParts.push('SET FOREIGN_KEY_CHECKS = 0;');
        sqlParts.push('');
        
        for (const tableName of this.tables.keys()) {
            sqlParts.push(this.exportToSQL(tableName));
            sqlParts.push('');
        }
        
        sqlParts.push('SET FOREIGN_KEY_CHECKS = 1;');
        return sqlParts.join('\n');
    }

    /**
     * 导入JSON数据
     */
    importFromJSON(jsonStr) {
        try {
            const data = JSON.parse(jsonStr);
            
            if (data.tableName) {
                // 单表导入
                const table = this.tables.get(data.tableName);
                if (table && data.records) {
                    for (const record of data.records) {
                        table.records.push(record);
                        table.nextId = Math.max(table.nextId, record._id + 1);
                    }
                }
            } else {
                // 多表导入
                for (const [tableName, tableData] of Object.entries(data)) {
                    const table = this.tables.get(tableName);
                    if (table && tableData.records) {
                        for (const record of tableData.records) {
                            table.records.push(record);
                            table.nextId = Math.max(table.nextId, record._id + 1);
                        }
                    }
                }
            }
            
            this._notifyChange();
            return true;
        } catch (e) {
            console.error('Import failed:', e);
            return false;
        }
    }

    /**
     * 添加变更监听器
     */
    addListener(callback) {
        this.listeners.push(callback);
    }

    /**
     * 通知变更
     */
    _notifyChange() {
        for (const listener of this.listeners) {
            try {
                listener();
            } catch (e) {
                console.error('Listener error:', e);
            }
        }
    }

    /**
     * 获取表格统计信息
     */
    getStats() {
        const stats = {
            tableCount: this.tables.size,
            totalRecords: 0
        };
        
        for (const table of this.tables.values()) {
            stats.totalRecords += table.records.length;
        }
        
        return stats;
    }
}
