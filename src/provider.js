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

        // 超时配置（毫秒）
        this._timeout = 10000; // 默认10秒超时
        this._currentProcess = null; // 当前运行的进程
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
                    if (data.timeout) {
                        this._timeout = data.timeout;
                    }
                    this.runCppCode(data.input);
                    break;
                case 'stopRun':
                    if (this.stopCurrentRun()) {
                        this._view.webview.postMessage({
                            type: 'runStopped'
                        });
                        vscode.window.showInformationMessage('运行已停止');
                    }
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
                min-width: 300px;
            }
            
            .container {
                max-width: 100%;
            }
            
            .header {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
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
                min-width: fit-content;
            }
            
            .title-icon {
                color: var(--primary-color);
            }
            
            .file-info {
                color: var(--text-secondary);
                font-size: 12px;
                text-align: right;
                min-width: 120px;
                flex: 1;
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
            
            /* 响应式控制栏 */
            .controls {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                margin: 16px 0;
                align-items: center;
            }
            
            .control-group {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                align-items: center;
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
                white-space: nowrap;
                min-height: 36px;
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
            
            /* 响应式状态栏 */
            .status-bar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-top: 16px;
                padding: 12px;
                background: var(--bg-secondary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                font-size: 12px;
            }
            
            .status-indicator {
                display: flex;
                align-items: center;
                gap: 6px;
                min-width: fit-content;
            }
            
            .status-dot {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: var(--text-secondary);
                flex-shrink: 0;
            }
            
            .status-dot.ready { background: var(--success-color); }
            .status-dot.compiling { background: var(--warning-color); animation: pulse 1.5s infinite; }
            .status-dot.running { background: var(--primary-color); animation: pulse 1s infinite; }
            .status-dot.error { background: var(--error-color); }
            
            .status-message {
                color: var(--text-secondary);
                white-space: nowrap;
            }
            
            .stats {
                display: flex;
                flex-wrap: wrap;
                gap: 12px;
                font-size: 11px;
                color: var(--text-secondary);
                justify-content: flex-end;
                flex: 1;
            }
            
            .stat-item {
                display: flex;
                align-items: center;
                gap: 4px;
                white-space: nowrap;
            }
            
            /* 超时设置响应式 */
            .timeout-setting {
                display: flex;
                align-items: center;
                gap: 4px;
                margin-right: 0;
            }
            
            .timeout-label {
                font-size: 12px;
                color: var(--text-secondary);
                margin: 0;
                white-space: nowrap;
            }
            
            .timeout-input {
                width: 50px;
                background: var(--bg-primary);
                color: var(--text-primary);
                border: 1px solid var(--border-color);
                border-radius: 3px;
                padding: 4px 6px;
                font-size: 12px;
                text-align: center;
            }
            
            .timeout-input:focus {
                outline: none;
                border-color: var(--primary-color);
            }
            
            .timeout-unit {
                font-size: 12px;
                color: var(--text-secondary);
                white-space: nowrap;
            }
            
            /* 响应式显示控制 */
            .running .btn-primary {
                display: none;
            }
            
            .running .btn-danger {
                display: inline-flex !important;
            }
            
            .btn-danger {
                background: var(--error-color) !important;
                border-color: var(--error-color) !important;
                color: white;
            }
            
            .btn-danger:hover {
                background: #d32f2f !important;
                border-color: #d32f2f !important;
            }
            
            /* 媒体查询 - 小屏幕适配 */
            @media (max-width: 500px) {
                body {
                    padding: 12px;
                }
                
                .header {
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 8px;
                }
                
                .file-info {
                    text-align: left;
                    width: 100%;
                }
                
                .controls {
                    flex-direction: column;
                    align-items: stretch;
                }
                
                .control-group {
                    justify-content: center;
                    width: 100%;
                }
                
                .btn {
                    flex: 1;
                    justify-content: center;
                    min-width: 120px;
                }
                
                .timeout-setting {
                    justify-content: center;
                    margin: 8px 0;
                    width: 100%;
                }
                
                .status-bar {
                    flex-direction: column;
                    align-items: stretch;
                    gap: 8px;
                }
                
                .stats {
                    justify-content: space-between;
                    width: 100%;
                }
                
                .status-indicator {
                    justify-content: center;
                }
            }
            
            @media (max-width: 350px) {
                .control-group {
                    flex-direction: column;
                }
                
                .btn {
                    width: 100%;
                }
                
                .stats {
                    flex-direction: column;
                    gap: 6px;
                }
                
                .stat-item {
                    justify-content: center;
                }
            }
            
            /* 中等屏幕适配 */
            @media (max-width: 600px) {
                .card-body {
                    padding: 12px;
                }
                
                .controls {
                    gap: 6px;
                }
                
                .btn {
                    padding: 8px 12px;
                    font-size: 12px;
                }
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
            
            /* 隐藏元素的工具类 */
            .hidden {
                display: none !important;
            }
            
            .visible {
                display: inline-flex !important;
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
                        <div class="control-group">
                            <button id="runButton" class="btn btn-primary">
                                <span class="btn-icon">▶</span>
                                <span class="btn-text">运行代码</span>
                            </button>
                            <button id="stopButton" class="btn btn-danger hidden">
                                <span class="btn-icon">⏹️</span>
                                <span class="btn-text">停止运行</span>
                            </button>
                            <button id="clearButton" class="btn">
                                <span class="btn-icon">🗑️</span>
                                <span class="btn-text">清空</span>
                            </button>
                        </div>
                        
                        <div class="control-group">
                            <!-- 超时设置 -->
                            <div class="timeout-setting">
                                <label for="timeoutInput" class="timeout-label">超时:</label>
                                <input type="number" id="timeoutInput" min="1" max="60" value="10" class="timeout-input">
                                <span class="timeout-unit">秒</span>
                            </div>
                            
                            <button id="helpButton" class="btn tooltip" data-tooltip="快捷键: Ctrl+Enter">
                                <span class="btn-icon">❓</span>
                                <span class="btn-text">帮助</span>
                            </button>
                        </div>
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
                    stopButton: document.getElementById('stopButton'),
                    clearButton: document.getElementById('clearButton'),
                    helpButton: document.getElementById('helpButton'),
                    inputTextarea: document.getElementById('input'),
                    outputDiv: document.getElementById('output'),
                    statusDot: document.getElementById('statusDot'),
                    statusMessage: document.getElementById('statusMessage'),
                    fileInfo: document.getElementById('fileInfo'),
                    lineCount: document.getElementById('lineCount'),
                    timeInfo: document.getElementById('timeInfo'),
                    saveStatus: document.getElementById('saveStatus'),
                    timeoutInput: document.getElementById('timeoutInput')
                };
                
                let startTime = 0;
                let isSaved = true;
                let isRunning = false;
                
                // 更新状态
                function updateStatus(status, message) {
                    elements.statusDot.className = 'status-dot ' + status;
                    elements.statusMessage.textContent = message;
                }
                
                // 更新运行状态
                function setRunning(running) {
                    isRunning = running;
                    if (running) {
                        document.body.classList.add('running');
                        elements.stopButton.classList.remove('hidden');
                        elements.stopButton.classList.add('visible');
                    } else {
                        document.body.classList.remove('running');
                        elements.stopButton.classList.add('hidden');
                        elements.stopButton.classList.remove('visible');
                    }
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
                    const timeoutSeconds = parseInt(elements.timeoutInput.value) || 10;
                    
                    elements.runButton.disabled = true;
                    startTime = Date.now();
                    setRunning(true);
                    
                    updateStats();
                    updateStatus('compiling', '正在保存文件...');
                    updateSaveStatus(false);
                    
                    vscode.postMessage({
                        type: 'runCode',
                        input: input,
                        timeout: timeoutSeconds * 1000
                    });
                });
                
                // 停止运行
                elements.stopButton.addEventListener('click', () => {
                    vscode.postMessage({
                        type: 'stopRun'
                    });
                });
                
                // 清空输入输出
                elements.clearButton.addEventListener('click', () => {
                    elements.inputTextarea.value = '';
                    elements.outputDiv.textContent = '';
                    updateStats();
                    updateStatus('ready', '准备就绪');
                    elements.timeInfo.textContent = '-';
                    setRunning(false);
                });
                
                // 帮助按钮
                elements.helpButton.addEventListener('click', () => {
                    vscode.postMessage({
                        type: 'showInfo',
                        message: '使用说明：\\n• 打开一个.cpp文件\\n• 在输入框中输入数据\\n• 设置超时时间（秒）\\n• 点击运行或按Ctrl+Enter\\n• 运行前会自动保存文件\\n• 长时间运行可点击停止'
                    });
                });
                
                // 处理来自扩展的消息
                window.addEventListener('message', event => {
                    const message = event.data;
                    
                    switch (message.type) {
                        case 'output':
                            elements.outputDiv.textContent = message.content;
                            elements.runButton.disabled = false;
                            setRunning(false);
                            updateStatus('ready', '运行完成');
                            updateSaveStatus(true);
                            const timeTaken = Date.now() - startTime;
                            elements.timeInfo.textContent = timeTaken + 'ms';
                            break;
                            
                        case 'error':
                            elements.outputDiv.textContent = message.content;
                            elements.runButton.disabled = false;
                            setRunning(false);
                            updateStatus('error', '运行失败');
                            updateSaveStatus(true);
                            const errorTime = Date.now() - startTime;
                            elements.timeInfo.textContent = errorTime + 'ms';
                            break;
                            
                        case 'status':
                            if (message.message.includes('保存')) {
                                updateSaveStatus(true);
                            }
                            if (message.message.includes('运行')) {
                                updateStatus('running', message.message);
                            }
                            break;
                            
                        case 'fileInfo':
                            elements.fileInfo.textContent = message.fileName || '未选择文件';
                            updateSaveStatus(true);
                            break;
                            
                        case 'showInfo':
                            console.log('Info:', message.message);
                            break;
                            
                        case 'runStopped':
                            elements.outputDiv.textContent = '运行已手动停止';
                            elements.runButton.disabled = false;
                            setRunning(false);
                            updateStatus('error', '运行已停止');
                            const stopTime = Date.now() - startTime;
                            elements.timeInfo.textContent = stopTime + 'ms';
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
                setRunning(false);
                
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
                message: `正在运行...（超时: ${this._timeout / 1000}秒）`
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
            let timeoutId;
            let processKilled = false;

            const childProcess = exec(`"${executablePath}"`, (error, stdout, stderr) => {
                // 清除超时计时器
                if (timeoutId) {
                    clearTimeout(timeoutId);
                }

                // 如果进程已经被超时杀死，不再处理结果
                if (processKilled) {
                    return;
                }

                this._currentProcess = null;

                if (error && error.code !== 0) {
                    reject(new Error(`运行时错误:\n${stderr || stdout}`));
                    return;
                }
                resolve(stdout || stderr || '程序执行完成，无输出');
            });

            // 设置超时
            timeoutId = setTimeout(() => {
                processKilled = true;
                this._currentProcess = null;

                // 杀死进程
                childProcess.kill();

                reject(new Error(`程序运行超时（${this._timeout / 1000}秒）。程序可能陷入无限循环或处理时间过长。`));
            }, this._timeout);

            // 存储当前进程引用以便可以强制终止
            this._currentProcess = childProcess;

            // 提供输入
            if (input) {
                childProcess.stdin.write(input);
                childProcess.stdin.end();
            }
        });
    }
    stopCurrentRun() {
        if (this._currentProcess) {
            this._currentProcess.kill();
            this._currentProcess = null;
            return true;
        }
        return false;
    }
}

module.exports = CppRunnerProvider;