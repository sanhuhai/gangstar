/**
 * Proto DB Viewer - 主应用逻辑 (API版本 - 连接后端MySQL)
 */

const API_BASE = window.location.origin + '/api';

class APIClient {
    constructor(baseUrl) {
        this.baseUrl = baseUrl;
    }

    async request(method, path, data = null, params = {}) {
        let url = this.baseUrl + path;
        const paramStr = Object.entries(params)
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
            .join('&');
        if (paramStr) url += '?' + paramStr;

        const options = {
            method,
            headers: { 'Content-Type': 'application/json' }
        };
        if (data) options.body = JSON.stringify(data);

        const resp = await fetch(url, options);
        const result = await resp.json();
        if (!resp.ok) {
            throw new Error(result.error || `HTTP ${resp.status}`);
        }
        return result;
    }

    // Health check
    health() { return this.request('GET', '/health'); }
    
    // Tables
    listTables() { return this.request('GET', '/tables'); }
    createTable(data) { return this.request('POST', '/tables', data); }
    dropTable(name) { return this.request('POST', `/tables/${name}/drop`); }
    getTableData(name, page = 1, pageSize = 50, search = '') {
        return this.request('GET', `/tables/${name}`, null, { page, pageSize, search });
    }
    clearTable(name) { return this.request('POST', `/tables/${name}/clear`); }
    addSampleData(name, count = 5) { return this.request('POST', `/tables/${name}/sample`, null, { count }); }
    
    // Records
    insertRecord(table, data) { return this.request('POST', `/tables/${table}/records`, data); }
    updateRecord(table, id, data) { return this.request('PUT', `/tables/${table}/records/${id}`, data); }
    deleteRecord(table, id) { return this.request('DELETE', `/tables/${table}/records/${id}`); }
    
    // Proto
    parseProto(content) { return this.request('POST', '/parse-proto', { content }); }
    
    // Export
    exportSQL() { return this.request('GET', '/export/sql'); }
    exportJSON() { return this.request('GET', '/export/json'); }
}

class App {
    constructor() {
        this.api = new APIClient(API_BASE);
        this.tables = [];
        this.currentTable = null;
        this.currentPage = 1;
        this.pageSize = 50;
        this.tableData = null;
        this.currentTab = 'data';
        this.loadedFiles = [];
        this.exportFormat = 'sql';
        this.serverConnected = false;
        
        this.init();
    }

    async init() {
        this.bindEvents();
        await this.checkConnection();
    }

    async checkConnection() {
        try {
            const health = await this.api.health();
            this.serverConnected = true;
            this.showToast('已连接到MySQL服务器: ' + (health.mysql || 'connected'), 'success');
            await this.refreshTableList();
        } catch (e) {
            this.serverConnected = false;
            console.warn('Server not available:', e);
            this.showToast('后端服务未连接，点击"加载GameData.proto"或拖拽proto文件时将使用内存模式', 'warning');
        }
    }

    bindEvents() {
        const dropZone = document.getElementById('drop-zone');
        const mainContent = document.getElementById('main-content');
        
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            mainContent.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
        });

        mainContent.addEventListener('dragenter', () => dropZone.classList.add('dragover'));
        mainContent.addEventListener('dragleave', (e) => {
            if (e.target === mainContent || !mainContent.contains(e.relatedTarget)) {
                dropZone.classList.remove('dragover');
            }
        });
        mainContent.addEventListener('drop', (e) => {
            dropZone.classList.remove('dragover');
            this.handleFiles(e.dataTransfer.files);
        });

        document.getElementById('btn-select-file').addEventListener('click', () => {
            document.getElementById('file-input').click();
        });
        document.getElementById('file-input').addEventListener('change', (e) => {
            this.handleFiles(e.target.files);
        });

        document.getElementById('btn-load-game-data').addEventListener('click', () => {
            this.loadGameDataProto();
        });

        document.getElementById('btn-add-sample').addEventListener('click', () => this.addSampleData());
        document.getElementById('btn-add-row').addEventListener('click', () => this.addRow());
        document.getElementById('btn-clear-table').addEventListener('click', () => this.clearTable());

        let searchTimeout;
        document.getElementById('search-input').addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                this.currentPage = 1;
                this.loadTableData(e.target.value);
            }, 300);
        });

        document.getElementById('btn-export-sql').addEventListener('click', () => this.showExport('sql'));
        document.getElementById('btn-export-json').addEventListener('click', () => this.showExport('json'));
        document.getElementById('btn-export-all').addEventListener('click', () => this.showExport('sql-all'));

        document.getElementById('modal-close').addEventListener('click', () => this.hideExportModal());
        document.getElementById('modal-copy').addEventListener('click', () => this.copyExport());
        document.getElementById('modal-download').addEventListener('click', () => this.downloadExport());
        document.getElementById('export-modal').addEventListener('click', (e) => {
            if (e.target.id === 'export-modal') this.hideExportModal();
        });

        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.hideExportModal();
        });
    }

    async handleFiles(files) {
        const protoFiles = Array.from(files).filter(f => f.name.endsWith('.proto'));
        if (protoFiles.length === 0) {
            this.showToast('请选择.proto文件', 'error');
            return;
        }

        let allParsedTables = [];
        this.loadedFiles = [];

        for (const file of protoFiles) {
            try {
                const content = await this.readFile(file);
                this.loadedFiles.push(file.name);
                
                if (this.serverConnected) {
                    const result = await this.api.parseProto(content);
                    allParsedTables = allParsedTables.concat(result.messages);
                } else {
                    // Fallback to client-side parser
                    if (!this.clientParser) this.clientParser = new ProtoParser();
                    if (!this.clientDb) this.clientDb = new DatabaseManager();
                    const result = this.clientParser.parse(content, file.name);
                    this.clientDb.createTablesFromMessages(result.messages);
                }
            } catch (e) {
                console.error('Parse error:', e);
                this.showToast(`解析 ${file.name} 失败: ${e.message}`, 'error');
            }
        }

        if (this.serverConnected && allParsedTables.length > 0) {
            // 显示创建表对话框
            this.showCreateTablesDialog(allParsedTables);
        } else if (!this.serverConnected) {
            this.showDataView();
            this.renderTableListClient();
            const names = this.clientDb.getTableNames();
            if (names.length > 0) this.selectTableClient(names[0]);
            this.showToast(`内存模式: 解析 ${protoFiles.length} 个文件，${names.length} 个表（后端未连接，数据不保存到MySQL）`, 'warning');
        }
    }

    async loadGameDataProto() {
        try {
            const response = await fetch('common/proto/GameData.proto');
            if (!response.ok) throw new Error('无法加载');
            const content = await response.text();
            
            if (this.serverConnected) {
                const result = await this.api.parseProto(content);
                this.loadedFiles = ['GameData.proto'];
                this.showCreateTablesDialog(result.messages);
            } else {
                if (!this.clientParser) this.clientParser = new ProtoParser();
                if (!this.clientDb) this.clientDb = new DatabaseManager();
                const result = this.clientParser.parse(content, 'GameData.proto');
                this.clientDb.createTablesFromMessages(result.messages);
                this.loadedFiles = ['GameData.proto'];
                this.showDataView();
                this.renderTableListClient();
                const names = this.clientDb.getTableNames();
                if (names.length > 0) this.selectTableClient(names[0]);
                this.showToast(`内存模式: 加载GameData.proto，${names.length} 个表`, 'success');
            }
        } catch (e) {
            this.showToast('无法自动加载GameData.proto，请手动拖拽文件到页面', 'warning');
            document.getElementById('file-input').click();
        }
    }

    readFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = reject;
            reader.readAsText(file);
        });
    }

    async showCreateTablesDialog(messages) {
        // 过滤掉已存在的表
        const existing = await this.api.listTables();
        const existingNames = new Set(existing.tables.map(t => t.name));
        const newMessages = messages.filter(m => !existingNames.has(m.name));
        
        if (newMessages.length === 0) {
            this.showToast('所有表已存在于数据库中', 'info');
            this.showDataView();
            await this.refreshTableList();
            if (this.tables.length > 0) {
                this.selectTable(this.tables[0].name);
            }
            return;
        }

        // 创建简单的选择界面
        let tableListHtml = newMessages.map((m, i) => `
            <label style="display:flex;align-items:center;gap:8px;padding:6px 0;cursor:pointer;">
                <input type="checkbox" checked data-idx="${i}" style="width:16px;height:16px;">
                <span style="font-weight:500;">${m.name}</span>
                <span style="color:#94a3b8;font-size:12px;">${m.fields.length}个字段</span>
                <span style="color:#64748b;font-size:12px;margin-left:auto;">${m.comment || ''}</span>
            </label>
        `).join('');

        const modalHtml = `
            <div class="modal-overlay show" id="create-modal">
                <div class="modal" style="max-width:600px;">
                    <div class="modal-header">
                        <span class="modal-title">🗃️ 选择要创建的数据表</span>
                        <button class="modal-close" onclick="document.getElementById('create-modal').remove()">×</button>
                    </div>
                    <div class="modal-body" style="max-height:400px;overflow-y:auto;">
                        <div style="margin-bottom:12px;color:#64748b;font-size:13px;">
                            从Proto文件中识别到以下 ${newMessages.length} 个新表，选择要在MySQL中创建的表：
                        </div>
                        ${tableListHtml}
                    </div>
                    <div class="modal-footer">
                        <button class="btn" onclick="document.getElementById('create-modal').remove()">取消</button>
                        <button class="btn btn-primary" id="btn-create-selected">创建选中表</button>
                    </div>
                </div>
            </div>
        `;
        
        const div = document.createElement('div');
        div.innerHTML = modalHtml;
        document.body.appendChild(div.firstElementChild);

        window._createMessages = newMessages;

        document.getElementById('btn-create-selected').addEventListener('click', async () => {
            const checkboxes = document.querySelectorAll('#create-modal input[type="checkbox"]:checked');
            const selected = Array.from(checkboxes).map(cb => newMessages[parseInt(cb.dataset.idx)]);
            
            let created = 0;
            for (const msg of selected) {
                try {
                    await this.api.createTable({
                        name: msg.name,
                        fields: msg.fields,
                        comment: msg.comment
                    });
                    created++;
                } catch (e) {
                    this.showToast(`创建 ${msg.name} 失败: ${e.message}`, 'error');
                }
            }
            
            document.getElementById('create-modal').remove();
            this.showDataView();
            await this.refreshTableList();
            if (this.tables.length > 0) {
                this.selectTable(this.tables[0].name);
            }
            this.showToast(`成功创建 ${created} 个数据表`, 'success');
        });
    }

    showDataView() {
        document.getElementById('drop-zone').classList.add('hidden');
        document.getElementById('data-view').classList.remove('hidden');
        document.getElementById('data-view').style.display = 'flex';
        document.getElementById('btn-add-sample').disabled = false;
        document.getElementById('btn-export-all').disabled = false;
        document.getElementById('loaded-files').classList.remove('hidden');
        
        const filesContainer = document.getElementById('loaded-files');
        filesContainer.innerHTML = this.loadedFiles.map(f => 
            `<span class="file-badge">📄 ${f}</span>`
        ).join('');
    }

    async refreshTableList() {
        if (this.serverConnected) {
            const result = await this.api.listTables();
            this.tables = result.tables;
        }
        this.renderTableList();
        this.updateStats();
    }

    renderTableList() {
        const listEl = document.getElementById('table-list');
        document.getElementById('sidebar-empty').classList.add('hidden');
        
        listEl.innerHTML = this.tables.map(t => `
            <div class="table-item ${t.name === this.currentTable ? 'active' : ''}" data-table="${t.name}">
                <span class="table-name">
                    <span class="table-icon">🗃️</span>
                    ${t.name}
                </span>
                <span class="table-count">${t.recordCount}</span>
            </div>
        `).join('');

        listEl.querySelectorAll('.table-item').forEach(item => {
            item.addEventListener('click', () => this.selectTable(item.dataset.table));
        });
    }

    renderTableListClient() {
        const listEl = document.getElementById('table-list');
        document.getElementById('sidebar-empty').classList.add('hidden');
        const names = this.clientDb.getTableNames();
        this.tables = names.map(n => {
            const t = this.clientDb.getTable(n);
            return { name: n, comment: t.comment, fields: t.fields, recordCount: t.records.length };
        });
        
        listEl.innerHTML = names.map(name => `
            <div class="table-item ${name === this.currentTable ? 'active' : ''}" data-table="${name}">
                <span class="table-name"><span class="table-icon">🗃️</span>${name}</span>
                <span class="table-count">${this.clientDb.getTable(name).records.length}</span>
            </div>
        `).join('');

        listEl.querySelectorAll('.table-item').forEach(item => {
            item.addEventListener('click', () => this.selectTableClient(item.dataset.table));
        });
    }

    async selectTable(tableName) {
        this.currentTable = tableName;
        this.currentPage = 1;
        document.getElementById('search-input').value = '';
        
        const table = this.tables.find(t => t.name === tableName);
        document.getElementById('current-table-name').textContent = tableName;
        document.getElementById('current-table-comment').textContent = table.comment || '';
        
        this.renderTableList();
        await this.loadTableData();
        this.renderSchema(table);
    }

    selectTableClient(tableName) {
        this.currentTable = tableName;
        this.currentPage = 1;
        document.getElementById('search-input').value = '';
        
        const table = this.clientDb.getTable(tableName);
        document.getElementById('current-table-name').textContent = tableName;
        document.getElementById('current-table-comment').textContent = table.comment || '';
        
        this.renderTableListClient();
        this.renderGridHeaderClient(table);
        this.renderTableDataClient();
        this.renderSchemaClient(table);
    }

    async loadTableData(search = '') {
        if (!this.currentTable) return;
        
        try {
            this.tableData = await this.api.getTableData(this.currentTable, this.currentPage, this.pageSize, search);
            this.renderGridHeader();
            this.renderTableData();
            this.renderPagination();
            
            // 更新记录数
            const t = this.tables.find(t => t.name === this.currentTable);
            if (t) t.recordCount = this.tableData.total;
            this.renderTableList();
            this.updateStats();
        } catch (e) {
            this.showToast(`加载数据失败: ${e.message}`, 'error');
        }
    }

    renderGridHeader() {
        if (!this.tableData) return;
        const headerEl = document.getElementById('grid-header');
        
        let html = '<th style="width:60px;">ID</th>';
        for (const f of this.tableData.fields) {
            if (f.Field === '_id') continue;
            html += `<th title="${f.Comment || ''}">${f.Field} <span style="opacity:0.5;font-weight:normal">${f.Type}</span></th>`;
        }
        html += '<th style="width:80px;text-align:center;">操作</th>';
        headerEl.innerHTML = html;
    }

    renderGridHeaderClient(table) {
        const headerEl = document.getElementById('grid-header');
        let html = '<th style="width:60px;">ID</th>';
        for (const f of table.fields) {
            if (f.name === '_id') continue;
            html += `<th>${f.name} <span style="opacity:0.5;font-weight:normal">${f.protoType}</span></th>`;
        }
        html += '<th style="width:80px;text-align:center;">操作</th>';
        headerEl.innerHTML = html;
    }

    renderTableData() {
        const bodyEl = document.getElementById('grid-body');
        const data = this.tableData;
        
        if (!data.records || data.records.length === 0) {
            bodyEl.innerHTML = `<tr><td colspan="${data.fields.length + 1}">
                <div class="empty-state">
                    <div class="empty-state-icon">📭</div>
                    <div class="empty-state-text">暂无数据，点击"+ 新增"或"+ 示例数据"添加记录</div>
                </div>
            </td></tr>`;
            return;
        }

        bodyEl.innerHTML = data.records.map(rec => {
            let html = `<tr><td class="id-cell">${rec._id}</td>`;
            for (const f of data.fields) {
                if (f.Field === '_id') continue;
                const val = rec[f.Field];
                const isBool = f.Type.includes('tinyint(1)') || f.Type === 'boolean';
                
                if (isBool) {
                    html += `<td class="bool-cell">
                        <input type="checkbox" data-id="${rec._id}" data-field="${f.Field}" ${val ? 'checked' : ''}>
                    </td>`;
                } else {
                    html += `<td><input type="text" data-id="${rec._id}" data-field="${f.Field}" 
                        value="${String(val == null ? '' : val).replace(/"/g, '&quot;')}" 
                        title="${val == null ? '' : val}"></td>`;
                }
            }
            html += `<td><div class="row-actions">
                <button class="btn btn-sm btn-danger btn-delete" data-id="${rec._id}" title="删除">🗑️</button>
            </div></td></tr>`;
            return html;
        }).join('');

        bodyEl.querySelectorAll('input[data-field]').forEach(input => {
            const id = parseInt(input.dataset.id);
            const field = input.dataset.field;
            
            const saveHandler = async () => {
                try {
                    const val = input.type === 'checkbox' ? input.checked : input.value;
                    await this.api.updateRecord(this.currentTable, id, { [field]: val });
                    this.showToast('数据已保存', 'success');
                } catch (e) {
                    this.showToast(`保存失败: ${e.message}`, 'error');
                    await this.loadTableData(document.getElementById('search-input').value);
                }
            };
            
            input.addEventListener('change', saveHandler);
            input.addEventListener('blur', () => {
                if (input.type !== 'checkbox') saveHandler();
            });
        });

        bodyEl.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = parseInt(btn.dataset.id);
                if (confirm(`确定删除 ID=${id} 的记录吗？`)) {
                    try {
                        await this.api.deleteRecord(this.currentTable, id);
                        this.showToast('记录已删除', 'success');
                        await this.loadTableData(document.getElementById('search-input').value);
                    } catch (e) {
                        this.showToast(`删除失败: ${e.message}`, 'error');
                    }
                }
            });
        });
    }

    renderTableDataClient() {
        // Client-side rendering (fallback)
        const table = this.clientDb.getTable(this.currentTable);
        const bodyEl = document.getElementById('grid-body');
        const searchTerm = document.getElementById('search-input').value;
        
        let records = table.records;
        if (searchTerm) {
            records = records.filter(r => {
                return Object.values(r).some(v => String(v).toLowerCase().includes(searchTerm.toLowerCase()));
            });
        }
        
        const start = (this.currentPage - 1) * this.pageSize;
        const paged = records.slice(start, start + this.pageSize);
        const total = records.length;
        
        this.tableData = { records: paged, fields: table.fields, total, totalPages: Math.ceil(total / this.pageSize), page: this.currentPage };
        
        if (paged.length === 0) {
            bodyEl.innerHTML = `<tr><td colspan="${table.fields.length + 1}">
                <div class="empty-state"><div class="empty-state-icon">📭</div>
                <div class="empty-state-text">暂无数据</div></div></td></tr>`;
            this.renderPagination();
            return;
        }
        
        bodyEl.innerHTML = paged.map(rec => {
            let html = `<tr><td class="id-cell">${rec._id}</td>`;
            for (const f of table.fields) {
                if (f.name === '_id') continue;
                const val = rec[f.name];
                if (f.protoType === 'bool') {
                    html += `<td class="bool-cell"><input type="checkbox" data-id="${rec._id}" data-field="${f.name}" ${val ? 'checked' : ''}></td>`;
                } else {
                    html += `<td><input type="text" data-id="${rec._id}" data-field="${f.name}" value="${String(val || '').replace(/"/g, '&quot;')}"></td>`;
                }
            }
            html += `<td><div class="row-actions"><button class="btn btn-sm btn-danger btn-delete" data-id="${rec._id}">🗑️</button></div></td></tr>`;
            return html;
        }).join('');
        
        bodyEl.querySelectorAll('input[data-field]').forEach(input => {
            input.addEventListener('change', () => {
                const id = parseInt(input.dataset.id);
                const field = input.dataset.field;
                const val = input.type === 'checkbox' ? input.checked : input.value;
                this.clientDb.update(this.currentTable, id, { [field]: val });
                this.showToast('数据已更新', 'success');
            });
        });
        
        bodyEl.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.id);
                if (confirm(`确定删除 ID=${id} 的记录吗？`)) {
                    this.clientDb.delete(this.currentTable, id);
                    this.showToast('记录已删除', 'success');
                }
            });
        });
        
        this.renderPagination();
    }

    renderPagination() {
        if (!this.tableData) return;
        const infoEl = document.getElementById('pagination-info');
        const controlsEl = document.getElementById('pagination-controls');
        
        const { total, page, pageSize, totalPages } = this.tableData;
        const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
        const end = Math.min(page * pageSize, total);
        
        infoEl.textContent = `显示 ${start}-${end} 条，共 ${total} 条记录`;
        
        let html = `<button class="page-btn" ${page <= 1 ? 'disabled' : ''} data-page="${page - 1}">上一页</button>`;
        
        const maxButtons = 5;
        let startPage = Math.max(1, page - Math.floor(maxButtons / 2));
        let endPage = Math.min(totalPages, startPage + maxButtons - 1);
        if (endPage - startPage < maxButtons - 1) startPage = Math.max(1, endPage - maxButtons + 1);
        
        for (let i = startPage; i <= endPage; i++) {
            html += `<button class="page-btn ${i === page ? 'active' : ''}" data-page="${i}">${i}</button>`;
        }
        
        html += `<button class="page-btn" ${page >= totalPages ? 'disabled' : ''} data-page="${page + 1}">下一页</button>`;
        controlsEl.innerHTML = html;
        
        controlsEl.querySelectorAll('.page-btn:not(:disabled)').forEach(btn => {
            btn.addEventListener('click', async () => {
                this.currentPage = parseInt(btn.dataset.page);
                if (this.serverConnected) {
                    await this.loadTableData(document.getElementById('search-input').value);
                } else {
                    this.renderTableDataClient();
                }
            });
        });
    }

    renderSchema(table) {
        const schemaEl = document.getElementById('tab-schema');
        if (!table) { schemaEl.innerHTML = ''; return; }
        
        let html = `<div class="schema-card">
            <div class="schema-card-header">
                <div class="schema-card-title">🗃️ ${table.name}</div>
                <div class="schema-card-subtitle">${table.comment || '数据库表结构'} | 字段数: ${table.fields.length} | 记录数: ${table.recordCount}</div>
            </div>
            <div class="schema-section-title">📝 字段列表</div>
            <table class="data-table">
                <thead><tr><th style="width:40px">#</th><th>字段名</th><th class="type-col">类型</th><th>允许NULL</th><th>键</th><th>默认值</th><th>额外</th></tr></thead>
                <tbody>`;
        
        table.fields.forEach((f, idx) => {
            html += `<tr>
                <td>${idx + 1}</td>
                <td><span class="field-name">${f.Field}</span></td>
                <td><span class="field-type">${f.Type}</span></td>
                <td>${f.Null === 'YES' ? '✅' : '❌'}</td>
                <td>${f.Key === 'PRI' ? '🔑' : (f.Key === 'UNI' ? '🔒' : '-')}</td>
                <td>${f.Default ?? '-'}</td>
                <td><span class="field-comment">${f.Extra || '-'}</span></td>
            </tr>`;
        });
        
        html += '</tbody></table></div>';
        schemaEl.innerHTML = html;
    }

    renderSchemaClient(table) {
        const schemaEl = document.getElementById('tab-schema');
        let html = `<div class="schema-card">
            <div class="schema-card-header">
                <div class="schema-card-title">🗃️ ${table.name}</div>
                <div class="schema-card-subtitle">${table.comment || ''} | 字段数: ${table.fields.length} | 记录数: ${table.records.length}</div>
            </div>
            <div class="schema-section-title">📝 字段列表</div>
            <table class="data-table">
                <thead><tr><th>#</th><th>字段名</th><th>Proto类型</th><th>SQL类型</th><th>说明</th><th>主键</th></tr></thead><tbody>`;
        
        table.fields.forEach((f, idx) => {
            html += `<tr>
                <td>${f.number || idx}</td>
                <td><span class="field-name">${f.name}</span></td>
                <td><span class="field-type">${f.protoType}${f.isRepeated ? ' (repeated)' : ''}</span></td>
                <td><span class="field-type">${ProtoParser.getSqlType(f.protoType)}</span></td>
                <td><span class="field-comment">${f.comment || '-'}</span></td>
                <td style="text-align:center">${f.isPrimaryKey ? '🔑' : '-'}</td>
            </tr>`;
        });
        html += '</tbody></table></div>';
        schemaEl.innerHTML = html;
    }

    switchTab(tabName) {
        this.currentTab = tabName;
        document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
        document.getElementById('tab-data').classList.toggle('hidden', tabName !== 'data');
        document.getElementById('tab-schema').classList.toggle('hidden', tabName !== 'schema');
        
        if (tabName === 'data') {
            document.getElementById('tab-data').style.display = 'block';
            document.getElementById('tab-data').style.flex = '1';
            document.getElementById('tab-schema').style.display = 'none';
        } else {
            document.getElementById('tab-data').style.display = 'none';
            document.getElementById('tab-schema').style.display = 'block';
            document.getElementById('tab-schema').style.flex = '1';
            document.getElementById('tab-schema').style.overflowY = 'auto';
        }
    }

    async addRow() {
        if (!this.currentTable) return;
        try {
            await this.api.insertRecord(this.currentTable, {});
            this.showToast('已新增空记录，请编辑数据', 'success');
            this.currentPage = 1;
            await this.loadTableData(document.getElementById('search-input').value);
        } catch (e) {
            this.showToast(`新增失败: ${e.message}`, 'error');
        }
    }

    async addSampleData() {
        if (!this.currentTable) return;
        try {
            await this.api.addSampleData(this.currentTable, 5);
            this.showToast('已添加5条示例数据', 'success');
            await this.loadTableData(document.getElementById('search-input').value);
        } catch (e) {
            this.showToast(`添加示例数据失败: ${e.message}`, 'error');
        }
    }

    async clearTable() {
        if (!this.currentTable) return;
        if (confirm(`确定清空 "${this.currentTable}" 表的所有数据吗？此操作不可恢复！`)) {
            try {
                await this.api.clearTable(this.currentTable);
                this.showToast('表已清空', 'warning');
                await this.loadTableData();
            } catch (e) {
                this.showToast(`清空失败: ${e.message}`, 'error');
            }
        }
    }

    async showExport(format) {
        try {
            let content = '';
            let title = '';
            
            if (format === 'sql') {
                const result = await this.api.exportSQL();
                content = result.sql;
                title = `导出 ${this.currentTable} (SQL)`;
                this.exportFormat = 'sql';
            } else if (format === 'json') {
                const result = await this.api.exportJSON();
                const tableData = result[this.currentTable] || [];
                content = JSON.stringify({ [this.currentTable]: tableData }, null, 2);
                title = `导出 ${this.currentTable} (JSON)`;
                this.exportFormat = 'json';
            } else if (format === 'sql-all') {
                const result = await this.api.exportSQL();
                content = result.sql;
                title = '导出所有表 (SQL)';
                this.exportFormat = 'sql';
            }
            
            document.getElementById('export-modal-title').textContent = title;
            document.getElementById('export-textarea').value = content;
            document.getElementById('export-modal').classList.add('show');
        } catch (e) {
            this.showToast(`导出失败: ${e.message}`, 'error');
        }
    }

    hideExportModal() {
        document.getElementById('export-modal').classList.remove('show');
    }

    copyExport() {
        const ta = document.getElementById('export-textarea');
        ta.select();
        document.execCommand('copy');
        this.showToast('已复制到剪贴板', 'success');
    }

    downloadExport() {
        const content = document.getElementById('export-textarea').value;
        const filename = `${this.exportFormat === 'sql-all' ? 'gangstar_db_all' : this.currentTable}_${new Date().toISOString().slice(0,10)}.${this.exportFormat === 'json' ? 'json' : 'sql'}`;
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        this.showToast(`已下载 ${filename}`, 'success');
    }

    updateStats() {
        let totalRecords = 0;
        for (const t of this.tables) totalRecords += t.recordCount || 0;
        document.getElementById('stat-tables').textContent = this.tables.length;
        document.getElementById('stat-records').textContent = totalRecords;
    }

    showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
        toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(100%)';
            toast.style.transition = 'all 0.3s';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});
