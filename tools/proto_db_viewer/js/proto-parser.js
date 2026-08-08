/**
 * Proto Parser - Protocol Buffers .proto文件解析器
 * 解析.proto文件，提取message、field、enum等定义
 */

class ProtoParser {
    constructor() {
        this.messages = new Map();
        this.enums = new Map();
        this.package = '';
        this.imports = [];
        this.syntax = 'proto2';
        this.rawCode = '';
    }

    /**
     * 解析proto文件内容
     * @param {string} content - .proto文件内容
     * @param {string} fileName - 文件名
     * @returns {Object} 解析结果
     */
    parse(content, fileName = '') {
        this.messages = new Map();
        this.enums = new Map();
        this.imports = [];
        this.rawCode = content;
        
        const code = this._stripCommentsForParsing(content);
        
        // 提取syntax
        const syntaxMatch = code.match(/syntax\s*=\s*"(proto[23])"/);
        if (syntaxMatch) {
            this.syntax = syntaxMatch[1];
        }
        
        // 提取package
        const packageMatch = code.match(/package\s+([\w.]+)\s*;/);
        if (packageMatch) {
            this.package = packageMatch[1];
        }
        
        // 提取imports
        const importRegex = /import\s+(?:public\s+|weak\s+)?"([^"]+)"/g;
        let importMatch;
        while ((importMatch = importRegex.exec(code)) !== null) {
            this.imports.push(importMatch[1]);
        }
        
        // 解析所有顶级message和enum
        this._parseDefinitions(content, code, null, 0);
        
        return {
            fileName,
            syntax: this.syntax,
            package: this.package,
            imports: this.imports,
            messages: Array.from(this.messages.values()),
            enums: Array.from(this.enums.values())
        };
    }

    /**
     * 移除注释但保留原始代码结构（用于正则匹配，注释替换为空格）
     */
    _stripCommentsForParsing(code) {
        let result = code;
        // 多行注释替换为空格
        result = result.replace(/\/\*[\s\S]*?\*\//g, (match) => ' '.repeat(match.length));
        // 单行注释替换为空格（保留换行）
        result = result.replace(/\/\/[^\n]*/g, (match) => ' '.repeat(match.length));
        return result;
    }

    /**
     * 递归解析message和enum定义
     */
    _parseDefinitions(rawCode, code, parentMessage, depth) {
        if (depth > 10) return;

        const messageRegex = /message\s+(\w+)\s*\{/g;
        const enumRegex = /enum\s+(\w+)\s*\{/g;
        
        let match;
        const processedRanges = [];
        
        // 找所有顶级message
        while ((match = messageRegex.exec(code)) !== null) {
            const startPos = match.index;
            const name = match[1];
            const bodyStart = code.indexOf('{', startPos) + 1;
            const bodyEnd = this._findMatchingBrace(code, bodyStart - 1);
            
            if (bodyEnd === -1) continue;
            
            // 检查是否在已处理的范围内（避免嵌套被重复处理）
            let skip = false;
            for (const [s, e] of processedRanges) {
                if (startPos >= s && startPos <= e) { skip = true; break; }
            }
            if (skip) continue;
            
            processedRanges.push([startPos, bodyEnd]);
            
            const bodyRaw = rawCode.substring(bodyStart, bodyEnd);
            const bodyCode = code.substring(bodyStart, bodyEnd);
            
            const fullName = parentMessage ? `${parentMessage.fullName}.${name}` : 
                             (this.package ? `${this.package}.${name}` : name);
            
            const message = {
                name,
                fullName,
                parent: parentMessage ? parentMessage.fullName : null,
                fields: [],
                oneofs: [],
                nestedMessages: [],
                nestedEnums: [],
                options: {},
                comment: this._extractCommentBefore(rawCode, startPos)
            };
            
            // 解析message options
            this._parseMessageOptions(bodyCode, message);
            
            // 解析fields
            this._parseFields(bodyRaw, bodyCode, message);
            
            // 解析oneof
            this._parseOneofs(bodyRaw, bodyCode, message);
            
            // 递归解析嵌套的message和enum（在子parser中处理）
            const nestedParser = new ProtoParser();
            nestedParser.package = this.package;
            nestedParser.syntax = this.syntax;
            nestedParser.rawCode = bodyRaw;
            nestedParser._parseDefinitions(bodyRaw, bodyCode, message, depth + 1);
            
            message.nestedMessages = Array.from(nestedParser.messages.values()).filter(m => m.parent === message.fullName);
            message.nestedEnums = Array.from(nestedParser.enums.values()).filter(e => e.parent === message.fullName);
            
            this.messages.set(fullName, message);
        }
        
        // 解析顶级enum
        let enumMatch;
        while ((enumMatch = enumRegex.exec(code)) !== null) {
            const startPos = enumMatch.index;
            
            // 跳过已经在message内部处理过的enum
            let skip = false;
            for (const [s, e] of processedRanges) {
                if (startPos >= s && startPos <= e) { skip = true; break; }
            }
            if (skip) continue;
            
            const name = enumMatch[1];
            const bodyStart = code.indexOf('{', startPos) + 1;
            const bodyEnd = this._findMatchingBrace(code, bodyStart - 1);
            
            if (bodyEnd === -1) continue;
            
            processedRanges.push([startPos, bodyEnd]);
            
            const bodyRaw = rawCode.substring(bodyStart, bodyEnd);
            const bodyCode = code.substring(bodyStart, bodyEnd);
            
            const fullName = parentMessage ? `${parentMessage.fullName}.${name}` :
                             (this.package ? `${this.package}.${name}` : name);
            
            const enumDef = {
                name,
                fullName,
                parent: parentMessage ? parentMessage.fullName : null,
                values: [],
                comment: this._extractCommentBefore(rawCode, startPos)
            };
            
            this._parseEnumValues(bodyRaw, bodyCode, enumDef);
            this.enums.set(fullName, enumDef);
        }
    }

    /**
     * 找到匹配的大括号
     */
    _findMatchingBrace(code, openBracePos) {
        if (code[openBracePos] !== '{') return -1;
        
        let depth = 1;
        let inString = false;
        let stringChar = '';
        
        for (let i = openBracePos + 1; i < code.length; i++) {
            const ch = code[i];
            const prev = code[i - 1];
            
            if (inString) {
                if (ch === stringChar && prev !== '\\') {
                    inString = false;
                }
            } else {
                if (ch === '"' || ch === "'") {
                    inString = true;
                    stringChar = ch;
                } else if (ch === '{') {
                    depth++;
                } else if (ch === '}') {
                    depth--;
                    if (depth === 0) return i;
                }
            }
        }
        return -1;
    }

    /**
     * 提取位置前的注释
     */
    _extractCommentBefore(rawCode, pos) {
        const beforeCode = rawCode.substring(0, pos);
        
        // 移除尾部空白
        let trimmed = beforeCode.replace(/\s+$/, '');
        
        const comments = [];
        
        // 持续提取末尾的注释
        while (true) {
            // 移除尾部空白和分号
            trimmed = trimmed.replace(/[;\s]+$/, '');
            
            if (trimmed.endsWith('*/')) {
                // 多行注释
                const start = trimmed.lastIndexOf('/*');
                if (start === -1) break;
                const comment = trimmed.substring(start + 2, trimmed.length - 2);
                comments.unshift(comment.replace(/^\s*\*\s?/gm, '').trim());
                trimmed = trimmed.substring(0, start);
            } else if (trimmed.includes('\n')) {
                const lastNewline = trimmed.lastIndexOf('\n');
                const lastLine = trimmed.substring(lastNewline + 1).trim();
                
                if (lastLine.startsWith('//')) {
                    comments.unshift(lastLine.substring(2).trim());
                    trimmed = trimmed.substring(0, lastNewline);
                } else if (lastLine === '') {
                    trimmed = trimmed.substring(0, lastNewline);
                    continue;
                } else {
                    break;
                }
            } else {
                const lastLine = trimmed.trim();
                if (lastLine.startsWith('//')) {
                    comments.unshift(lastLine.substring(2).trim());
                }
                break;
            }
        }
        
        return comments.join(' ').trim();
    }

    /**
     * 解析message options
     */
    _parseMessageOptions(body, message) {
        const optionRegex = /option\s+\(([\w.]+)\)\s*=\s*([\w"]+)\s*;/g;
        let match;
        while ((match = optionRegex.exec(body)) !== null) {
            message.options[match[1]] = match[2].replace(/"/g, '');
        }
    }

    /**
     * 解析字段
     */
    _parseFields(rawBody, codeBody, message) {
        // 普通字段: [repeated] [required/optional] type name = number [options];
        const fieldRegex = /(?:(repeated)\s+)?(required\s+|optional\s+)?([\w.]+(?:\.[\w.]+)*)\s+(\w+)\s*=\s*(\d+)(?:\s*\[(.*?)\])?\s*;/g;
        
        let match;
        while ((match = fieldRegex.exec(codeBody)) !== null) {
            // 跳过map类型
            if (match[3] === 'map') continue;
            
            const isRepeated = !!match[1];
            const isRequired = match[2] ? match[2].trim() === 'required' : (this.syntax === 'proto3' ? false : true);
            const type = match[3];
            const name = match[4];
            const number = parseInt(match[5]);
            const optionsStr = match[6] || '';
            
            // 计算在rawBody中的位置（近似：使用codeBody的位置）
            const posInCode = match.index;
            
            const field = {
                name,
                number,
                type: this._mapProtoType(type),
                protoType: type,
                isRepeated,
                isMap: false,
                isRequired,
                options: this._parseFieldOptions(optionsStr),
                comment: this._extractCommentBefore(rawBody, this._findPosInRaw(rawBody, codeBody, posInCode))
            };
            
            // 检测是否是主键字段（ID字段通常作为主键）
            if (name === 'id' || name.endsWith('_id') || name === 'player_id' || name === 'account_id') {
                field.isPrimaryKey = false; // _id作为主键，proto中的id作为普通字段
            }
            
            message.fields.push(field);
        }
        
        // 解析map字段
        const mapRegex = /map\s*<\s*([\w.]+)\s*,\s*([\w.]+)\s*>\s+(\w+)\s*=\s*(\d+)(?:\s*\[(.*?)\])?\s*;/g;
        while ((match = mapRegex.exec(codeBody)) !== null) {
            const keyType = match[1];
            const valueType = match[2];
            const name = match[3];
            const number = parseInt(match[4]);
            const posInCode = match.index;
            
            const field = {
                name,
                number,
                type: 'map',
                protoType: `map<${keyType}, ${valueType}>`,
                keyType: this._mapProtoType(keyType),
                valueType: this._mapProtoType(valueType),
                isRepeated: false,
                isMap: true,
                options: {},
                comment: this._extractCommentBefore(rawBody, this._findPosInRaw(rawBody, codeBody, posInCode))
            };
            
            message.fields.push(field);
        }
    }

    /**
     * 由于codeBody是替换注释后的，需要找到在rawBody中对应的位置（简单近似）
     */
    _findPosInRaw(rawBody, codeBody, posInCode) {
        // 简单处理：如果长度差不多就直接返回，否则尝试逐字符匹配
        if (Math.abs(rawBody.length - codeBody.length) < 100) {
            return posInCode;
        }
        // 更复杂的场景：从后往前找，但简单起见直接返回posInCode
        return posInCode;
    }

    /**
     * 解析oneof
     */
    _parseOneofs(rawBody, codeBody, message) {
        const oneofRegex = /oneof\s+(\w+)\s*\{/g;
        let match;
        while ((match = oneofRegex.exec(codeBody)) !== null) {
            const name = match[1];
            const start = codeBody.indexOf('{', match.index) + 1;
            const end = this._findMatchingBrace(codeBody, start - 1);
            if (end === -1) continue;
            
            const oneofBodyCode = codeBody.substring(start, end);
            const oneof = {
                name,
                fields: []
            };
            
            const fieldRegex = /([\w.]+)\s+(\w+)\s*=\s*(\d+)(?:\s*\[(.*?)\])?\s*;/g;
            let fieldMatch;
            while ((fieldMatch = fieldRegex.exec(oneofBodyCode)) !== null) {
                oneof.fields.push({
                    name: fieldMatch[2],
                    number: parseInt(fieldMatch[3]),
                    type: this._mapProtoType(fieldMatch[1]),
                    protoType: fieldMatch[1]
                });
            }
            
            message.oneofs.push(oneof);
        }
    }

    /**
     * 解析字段选项
     */
    _parseFieldOptions(optionsStr) {
        const options = {};
        if (!optionsStr) return options;
        
        const pairs = optionsStr.split(',');
        for (const pair of pairs) {
            const kv = pair.split('=').map(s => s.trim());
            if (kv.length === 2) {
                options[kv[0]] = kv[1].replace(/"/g, '');
            }
        }
        return options;
    }

    /**
     * 解析enum值
     */
    _parseEnumValues(rawBody, codeBody, enumDef) {
        const valueRegex = /(\w+)\s*=\s*(-?\d+)(?:\s*\[(.*?)\])?\s*;/g;
        let match;
        while ((match = valueRegex.exec(codeBody)) !== null) {
            const posInCode = match.index;
            enumDef.values.push({
                name: match[1],
                number: parseInt(match[2]),
                options: this._parseFieldOptions(match[3] || ''),
                comment: this._extractCommentBefore(rawBody, posInCode)
            });
        }
    }

    /**
     * 映射proto类型到SQL/JS类型
     */
    _mapProtoType(protoType) {
        const typeMap = {
            'double': 'double',
            'float': 'float',
            'int32': 'int',
            'int64': 'bigint',
            'uint32': 'int',
            'uint64': 'bigint',
            'sint32': 'int',
            'sint64': 'bigint',
            'fixed32': 'int',
            'fixed64': 'bigint',
            'sfixed32': 'int',
            'sfixed64': 'bigint',
            'bool': 'boolean',
            'string': 'varchar',
            'bytes': 'blob'
        };
        return typeMap[protoType] || protoType;
    }

    /**
     * 生成protobuf类型的默认值
     */
    static getDefaultValue(protoType) {
        const defaults = {
            'double': 0.0,
            'float': 0.0,
            'int32': 0,
            'int64': 0,
            'uint32': 0,
            'uint64': 0,
            'sint32': 0,
            'sint64': 0,
            'fixed32': 0,
            'fixed64': 0,
            'sfixed32': 0,
            'sfixed64': 0,
            'bool': false,
            'string': '',
            'bytes': null
        };
        return defaults.hasOwnProperty(protoType) ? defaults[protoType] : null;
    }

    /**
     * 判断是否为基础类型
     */
    static isScalarType(protoType) {
        return ['double', 'float', 'int32', 'int64', 'uint32', 'uint64', 'sint32', 'sint64',
                'fixed32', 'fixed64', 'sfixed32', 'sfixed64', 'bool', 'string', 'bytes'].includes(protoType);
    }

    /**
     * 获取类型的SQL映射
     */
    static getSqlType(protoType) {
        const sqlMap = {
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
        };
        return sqlMap[protoType] || 'TEXT';
    }
}

// 导出
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ProtoParser;
}
