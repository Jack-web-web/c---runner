const vscode = require('vscode');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

class CppRunnerProvider {
    constructor(extensionUri) {
        this._extensionUri = extensionUri;
        this._view = null;
        this._outputChannel = vscode.window.createOutputChannel('C++ Runner');
    }

    resolveWebviewView(webviewView, context, _token) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(data => {
            switch (data.type) {
                case 'runCode':
                    this.runCppCode(data.input);
                    break;
                case 'showError':
                    vscode.window.showErrorMessage(data.message);
                    break;
                case 'getFileInfo':
                    this.sendFileInfo();
                    break;
                case 'showInfo':
                    vscode.window.showInformationMessage(data.message);
                    break;
            }
        });
    }
    sendFileInfo() {
        if (!this._view) return;

        const editor = vscode.window.activeTextEditor;
        let fileName = '未选择文件';

        if (editor && editor.document.languageId === 'cpp') {
            fileName = `当前文件: ${path.basename(editor.document.fileName)}`;
        }

        this._view.webview.postMessage({
            type: 'fileInfo',
            fileName: fileName
        });
    }
    _getHtmlForWebview(webview) {
        return `<!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>C++ Runner</title>
        <style>
            :root {
                --primary-color: var(--vscode-button-background);
                --primary-hover: var(--vscode-button-hoverBackground);
                --bg-primary: var(--vscode-editor-background);
                --bg-secondary: var(--vscode-input-background);
                --text-primary: var(--vscode-foreground);
                --text-secondary: var(--vscode-descriptionForeground);
                --border-color: var(--vscode-input-border);
                --success-color: #4CAF50;
                --error-color: #F44336;
                --warning-color: #FF9800;
            }
            
            * {
                margin: 0;
                padding: 0;
                box-sizing: border-box;
            }
            
            body {
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                background: var(--bg-primary);
                color: var(--text-primary);
                padding: 16px;
                line-height: 1.5;
            }
            .save-status {
    transition: color 0.3s ease;
}

            .stat-item {
                display: flex;
                align-items: center;
                gap: 4px;
                transition: all 0.3s ease;
            }

            /* 运行按钮的保存状态提示 */
            .btn-saving {
                background: var(--warning-color) !important;
                border-color: var(--warning-color) !important;
            }

            .btn-saving:hover {
                background: var(--warning-color) !important;
                opacity: 0.8;
            }
            .container {
                max-width: 100%;
            }
            
            .header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 20px;
                padding-bottom: 12px;
                border-bottom: 1px solid var(--border-color);
            }
            
            .title {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 16px;
                font-weight: 600;
            }
            
            .title-icon {
                color: var(--primary-color);
            }
            
            .card {
                background: var(--bg-secondary);
                border: 1px solid var(--border-color);
                border-radius: 6px;
                margin-bottom: 16px;
                overflow: hidden;
                transition: all 0.2s ease;
            }
            
            .card:hover {
                border-color: var(--primary-color);
            }
            
            .card-header {
                padding: 12px 16px;
                background: rgba(255, 255, 255, 0.05);
                border-bottom: 1px solid var(--border-color);
                font-weight: 600;
                font-size: 13px;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            
            .card-body {
                padding: 16px;
            }
            
            .input-group {
                margin-bottom: 12px;
            }
            
            label {
                display: block;
                margin-bottom: 6px;
                font-weight: 500;
                font-size: 13px;
                color: var(--text-secondary);
            }
            
            textarea {
                width: 100%;
                min-height: 80px;
                background: var(--bg-primary);
                color: var(--text-primary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                padding: 12px;
                resize: vertical;
                font-family: 'Cascadia Code', 'Consolas', monospace;
                font-size: 13px;
                line-height: 1.4;
                transition: border-color 0.2s ease;
            }
            
            textarea:focus {
                outline: none;
                border-color: var(--primary-color);
                box-shadow: 0 0 0 2px var(--primary-color)20;
            }
            
            .controls {
                display: flex;
                gap: 8px;
                margin: 16px 0;
            }
            
            .btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 8px 16px;
                border: none;
                border-radius: 4px;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s ease;
                background: var(--bg-secondary);
                color: var(--text-primary);
                border: 1px solid var(--border-color);
            }
            
            .btn:hover {
                background: var(--bg-primary);
                border-color: var(--primary-color);
            }
            
            .btn-primary {
                background: var(--primary-color);
                color: white;
                border-color: var(--primary-color);
            }
            
            .btn-primary:hover {
                background: var(--primary-hover);
                border-color: var(--primary-hover);
                transform: translateY(-1px);
            }
            
            .btn:disabled {
                opacity: 0.6;
                cursor: not-allowed;
                transform: none !important;
            }
            
            .btn-icon {
                font-size: 14px;
            }
            
            .output-container {
                position: relative;
            }
            
            .output {
                background: var(--bg-primary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                padding: 16px;
                min-height: 120px;
                max-height: 300px;
                overflow-y: auto;
                white-space: pre-wrap;
                font-family: 'Cascadia Code', 'Consolas', monospace;
                font-size: 13px;
                line-height: 1.4;
            }
            
            .output:empty::before {
                content: "运行结果将显示在这里...";
                color: var(--text-secondary);
                font-style: italic;
            }
            
            .status-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-top: 16px;
                padding: 8px 12px;
                background: var(--bg-secondary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                font-size: 12px;
            }
            
            .status-indicator {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            
            .status-dot {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: var(--text-secondary);
            }
            
            .status-dot.ready { background: var(--success-color); }
            .status-dot.compiling { background: var(--warning-color); animation: pulse 1.5s infinite; }
            .status-dot.running { background: var(--primary-color); animation: pulse 1s infinite; }
            .status-dot.error { background: var(--error-color); }
            
            .status-message {
                color: var(--text-secondary);
            }
            
            .file-info {
                color: var(--text-secondary);
                font-size: 11px;
            }
            
            .stats {
                display: flex;
                gap: 12px;
                font-size: 11px;
                color: var(--text-secondary);
            }
            
            .stat-item {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            
            @keyframes pulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.5; }
            }
            
            .tooltip {
                position: relative;
            }
            
            .tooltip:hover::after {
                content: attr(data-tooltip);
                position: absolute;
                bottom: 100%;
                left: 50%;
                transform: translateX(-50%);
                background: var(--bg-primary);
                color: var(--text-primary);
                padding: 6px 10px;
                border-radius: 4px;
                font-size: 12px;
                white-space: nowrap;
                border: 1px solid var(--border-color);
                z-index: 1000;
            }
            
            .code-snippet {
                background: rgba(255, 255, 255, 0.05);
                padding: 2px 6px;
                border-radius: 3px;
                font-family: monospace;
                font-size: 12px;
                border: 1px solid var(--border-color);
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div class="title">
                    <span class="title-icon">⚡</span>
                    <span>C++ 代码运行器</span>
                </div>
                <div class="file-info" id="fileInfo">未选择文件</div>
            </div>
            
            <div class="card">
                <div class="card-header">
                    <span>输入</span>
                    <span class="tooltip" data-tooltip="程序通过 stdin 读取的输入数据">ℹ️</span>
                </div>
                <div class="card-body">
                    <div class="input-group">
                        <label for="input">标准输入 (stdin)</label>
                        <textarea 
                            id="input" 
                            placeholder="请输入程序需要的数据...&#10;例如：&#10;5&#10;1 2 3 4 5"
                            spellcheck="false"
                        ></textarea>
                    </div>
                    
                    <div class="controls">
                        <button id="runButton" class="btn btn-primary">
                            <span class="btn-icon">▶</span>
                            运行代码
                        </button>
                        <button id="clearButton" class="btn">
                            <span class="btn-icon">🗑️</span>
                            清空
                        </button>
                        <div style="flex: 1"></div>
                        <button id="helpButton" class="btn tooltip" data-tooltip="快捷键: Ctrl+Enter">
                            <span class="btn-icon">❓</span>
                            帮助
                        </button>
                    </div>
                </div>
            </div>
            
            <div class="card">
                <div class="card-header">
                    <span>输出</span>
                    <span class="tooltip" data-tooltip="程序运行的标准输出和错误输出">ℹ️</span>
                </div>
                <div class="card-body">
                    <div class="output-container">
                        <div id="output" class="output"></div>
                    </div>
                </div>
            </div>
            
            <div class="status-bar">
                <div class="status-indicator">
                    <div id="statusDot" class="status-dot ready"></div>
                        <span id="statusMessage" class="status-message">准备就绪</span>
                    </div>
                    <div class="stats">
                        <div class="stat-item">
                            <span>💾</span>
                            <span id="saveStatus">已保存</span>
                        </div>
                        <div class="stat-item">
                            <span>📝</span>
                            <span id="lineCount">0 行</span>
                        </div>
                        <div class="stat-item">
                            <span>⏱️</span>
                        <span id="timeInfo">-</span>
                    </div>
                </div>
            </div>
        </div>
        
        <script>
            (function() {
                const vscode = acquireVsCodeApi();
                
                // 获取DOM元素
                const elements = {
                    runButton: document.getElementById('runButton'),
                    clearButton: document.getElementById('clearButton'),
                    helpButton: document.getElementById('helpButton'),
                    inputTextarea: document.getElementById('input'),
                    outputDiv: document.getElementById('output'),
                    statusDot: document.getElementById('statusDot'),
                    statusMessage: document.getElementById('statusMessage'),
                    fileInfo: document.getElementById('fileInfo'),
                    lineCount: document.getElementById('lineCount'),
                    timeInfo: document.getElementById('timeInfo'),
                    saveStatus: document.getElementById('saveStatus')
                };
                
                let startTime = 0;
                let isSaved = true;
                
                // 更新状态
                function updateStatus(status, message) {
                    elements.statusDot.className = 'status-dot ' + status;
                    elements.statusMessage.textContent = message;
                }
                
                // 更新保存状态
                function updateSaveStatus(saved) {
                    isSaved = saved;
                    elements.saveStatus.textContent = saved ? '已保存' : '未保存';
                    elements.saveStatus.style.color = saved ? 'var(--success-color)' : 'var(--warning-color)';
                }
                
                // 更新统计信息
                function updateStats() {
                    const lines = elements.inputTextarea.value.split('\\n').length;
                    elements.lineCount.textContent = lines + ' 行';
                }
                
                // 运行代码
                elements.runButton.addEventListener('click', () => {
                    const input = elements.inputTextarea.value;
                    elements.runButton.disabled = true;
                    startTime = Date.now();
                    
                    updateStats();
                    updateStatus('compiling', '正在保存文件...');
                    updateSaveStatus(false); // 先标记为未保存，等待保存完成
                    
                    vscode.postMessage({
                        type: 'runCode',
                        input: input
                    });
                });
                
                // 清空输入输出
                elements.clearButton.addEventListener('click', () => {
                    elements.inputTextarea.value = '';
                    elements.outputDiv.textContent = '';
                    updateStats();
                    updateStatus('ready', '准备就绪');
                    elements.timeInfo.textContent = '-';
                });
                
                // 帮助按钮
                elements.helpButton.addEventListener('click', () => {
                    vscode.postMessage({
                        type: 'showInfo',
                        message: '使用说明：\\n• 打开一个.cpp文件\\n• 在输入框中输入数据\\n• 点击运行或按Ctrl+Enter\\n• 运行前会自动保存文件\\n• 查看输出结果'
                    });
                });
                
                // 处理来自扩展的消息
                window.addEventListener('message', event => {
                    const message = event.data;
                    
                    switch (message.type) {
                        case 'output':
                            elements.outputDiv.textContent = message.content;
                            elements.runButton.disabled = false;
                            updateStatus('ready', '运行完成');
                            updateSaveStatus(true); // 运行完成，文件已保存
                            const timeTaken = Date.now() - startTime;
                            elements.timeInfo.textContent = timeTaken + 'ms';
                            break;
                            
                        case 'error':
                            elements.outputDiv.textContent = message.content;
                            elements.runButton.disabled = false;
                            updateStatus('error', '运行失败');
                            updateSaveStatus(true); // 即使运行失败，文件也已保存
                            const errorTime = Date.now() - startTime;
                            elements.timeInfo.textContent = errorTime + 'ms';
                            break;
                            
                        case 'status':
                            if (message.message.includes('保存')) {
                                updateSaveStatus(true); // 文件保存成功
                            }
                            if (message.message === '正在运行...') {
                                updateStatus('running', '正在运行...');
                            }
                            break;
                            
                        case 'fileInfo':
                            elements.fileInfo.textContent = message.fileName || '未选择文件';
                            // 重置保存状态
                            updateSaveStatus(true);
                            break;
                            
                        case 'showInfo':
                            // 在实际扩展中，这里可以显示信息消息
                            console.log('Info:', message.message);
                            break;
                    }
                });
                
                // 支持Ctrl+Enter快捷键运行
                elements.inputTextarea.addEventListener('keydown', (event) => {
                    if (event.ctrlKey && event.key === 'Enter') {
                        elements.runButton.click();
                    }
                });
                
                // 实时更新行数统计
                elements.inputTextarea.addEventListener('input', updateStats);
                
                // 初始化
                updateStats();
                updateStatus('ready', '准备就绪');
                updateSaveStatus(true);
                
                // 请求文件信息
                vscode.postMessage({ type: 'getFileInfo' });
                
            })();
        </script>
    </body>
    </html>`;
    }

    async runCppCode(customInput = '') {
        // 更新文件信息显示
        this.sendFileInfo();

        if (!this._view) {
            vscode.window.showErrorMessage('C++ Runner视图未初始化');
            return;
        }

        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage('请先打开一个C++文件');
            return;
        }

        const document = editor.document;
        if (document.languageId !== 'cpp') {
            vscode.window.showErrorMessage('当前文件不是C++文件');
            return;
        }

        // 保存文件
        try {
            await document.save();
            this._view.webview.postMessage({
                type: 'status',
                message: '文件已保存，正在编译...'
            });
        } catch (saveError) {
            vscode.window.showErrorMessage('保存文件失败: ' + saveError.message);
            this._view.webview.postMessage({
                type: 'status',
                message: '保存失败'
            });
            return;
        }

        const filePath = document.fileName;
        const fileName = path.basename(filePath, '.cpp');
        const tempDir = os.tmpdir();

        let executablePath = path.join(tempDir, `${fileName}_runner`);

        if (os.platform() === 'win32') {
            executablePath += '.exe';
        }

        try {
            // 编译C++代码
            await this.compileCpp(filePath, executablePath);

            this._view.webview.postMessage({
                type: 'status',
                message: '正在运行...'
            });

            // 运行编译后的程序
            const output = await this.runExecutable(executablePath, customInput);

            // 显示输出
            this._view.webview.postMessage({
                type: 'output',
                content: output
            });

            this._view.webview.postMessage({
                type: 'status',
                message: '运行完成'
            });

        } catch (error) {
            this._view.webview.postMessage({
                type: 'error',
                content: error.message
            });
            this._view.webview.postMessage({
                type: 'status',
                message: '运行失败'
            });
        } finally {
            // 清理临时文件
            try {
                if (fs.existsSync(executablePath)) {
                    fs.unlinkSync(executablePath);
                }
            } catch (e) {
                // 忽略清理错误
            }
        }
    }

    compileCpp(sourcePath, executablePath) {
        return new Promise((resolve, reject) => {
            const compileCommand = `g++ -std=c++11 "${sourcePath}" -o "${executablePath}"`;

            exec(compileCommand, (error, stdout, stderr) => {
                if (error) {
                    reject(new Error(`编译错误:\n${stderr}`));
                    return;
                }
                if (stderr) {
                    console.warn('编译警告:', stderr);
                }
                resolve();
            });
        });
    }

    runExecutable(executablePath, input) {
        return new Promise((resolve, reject) => {
            const childProcess = exec(`"${executablePath}"`, (error, stdout, stderr) => {
                if (error && error.code !== 0) {
                    reject(new Error(`运行时错误:\n${stderr || stdout}`));
                    return;
                }
                resolve(stdout || stderr || '程序执行完成，无输出');
            });

            // 提供输入
            if (input) {
                childProcess.stdin.write(input);
                childProcess.stdin.end();
            }
        });
    }
}

module.exports = CppRunnerProvider;