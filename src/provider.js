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
            }
        });
    }

    _getHtmlForWebview(webview) {
        // 直接内联HTML，避免额外的webview.js文件
        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>C++ Runner</title>
            <style>
                body {
                    font-family: var(--vscode-font-family);
                    padding: 10px;
                    color: var(--vscode-foreground);
                }
                .input-section, .output-section {
                    margin-bottom: 15px;
                }
                label {
                    display: block;
                    margin-bottom: 5px;
                    font-weight: bold;
                }
                textarea {
                    width: 100%;
                    height: 100px;
                    background: var(--vscode-input-background);
                    color: var(--vscode-input-foreground);
                    border: 1px solid var(--vscode-input-border);
                    padding: 8px;
                    resize: vertical;
                    font-family: var(--vscode-font-family);
                }
                .output {
                    background: var(--vscode-textCodeBlock-background);
                    border: 1px solid var(--vscode-input-border);
                    padding: 10px;
                    min-height: 100px;
                    white-space: pre-wrap;
                    font-family: var(--vscode-editor-font-family);
                }
                button {
                    background: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                    border: none;
                    padding: 8px 16px;
                    cursor: pointer;
                    margin-right: 10px;
                }
                button:hover {
                    background: var(--vscode-button-hoverBackground);
                }
                button:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }
                .status {
                    margin-top: 10px;
                    font-style: italic;
                }
            </style>
        </head>
        <body>
            <div class="input-section">
                <label for="input">输入 (stdin):</label>
                <textarea id="input" placeholder="输入程序需要的数据..."></textarea>
            </div>
            
            <div class="controls">
                <button id="runButton">运行代码</button>
                <button id="clearButton">清空</button>
            </div>
            
            <div class="output-section">
                <label for="output">输出:</label>
                <div id="output" class="output"></div>
            </div>
            
            <div id="status" class="status"></div>
            
            <script>
                (function() {
                    const vscode = acquireVsCodeApi();
                    
                    const runButton = document.getElementById('runButton');
                    const clearButton = document.getElementById('clearButton');
                    const inputTextarea = document.getElementById('input');
                    const outputDiv = document.getElementById('output');
                    const statusDiv = document.getElementById('status');

                    // 运行代码
                    runButton.addEventListener('click', () => {
                        const input = inputTextarea.value;
                        runButton.disabled = true;
                        statusDiv.textContent = '准备运行...';
                        
                        vscode.postMessage({
                            type: 'runCode',
                            input: input
                        });
                    });

                    // 清空输入输出
                    clearButton.addEventListener('click', () => {
                        inputTextarea.value = '';
                        outputDiv.textContent = '';
                        statusDiv.textContent = '';
                    });

                    // 处理来自扩展的消息
                    window.addEventListener('message', event => {
                        const message = event.data;
                        
                        switch (message.type) {
                            case 'output':
                                outputDiv.textContent = message.content;
                                runButton.disabled = false;
                                break;
                                
                            case 'error':
                                outputDiv.textContent = message.content;
                                runButton.disabled = false;
                                break;
                                
                            case 'status':
                                statusDiv.textContent = message.message;
                                break;
                        }
                    });

                    // 支持Ctrl+Enter快捷键运行
                    inputTextarea.addEventListener('keydown', (event) => {
                        if (event.ctrlKey && event.key === 'Enter') {
                            runButton.click();
                        }
                    });
                })();
            </script>
        </body>
        </html>`;
    }

    async runCppCode(customInput = '') {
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

        const filePath = document.fileName;
        const fileName = path.basename(filePath, '.cpp');
        const tempDir = os.tmpdir();
        
        // 修复：使用let而不是const
        let executablePath = path.join(tempDir, `${fileName}_runner`);

        if (os.platform() === 'win32') {
            executablePath += '.exe';
        }

        try {
            // 更新状态
            this._view.webview.postMessage({ 
                type: 'status', 
                message: '正在编译...' 
            });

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