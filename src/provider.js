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
        this._isRunning = false; // 运行状态标志
    }

    resolveWebviewView(webviewView, context, _token) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        try {
            webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
        } catch (error) {
            console.error('创建Webview HTML失败:', error);
            webviewView.webview.html = this._getErrorHtml('初始化界面失败');
        }

        webviewView.webview.onDidReceiveMessage(async (data) => {
            try {
                switch (data.type) {
                    case 'runCode':
                        if (data.timeout) {
                            this._timeout = data.timeout;
                        }
                        await this.runCppCode(data.input, data.expectedOutput, data.groupId);
                        break;
                    case 'runTestGroup':
                        if (data.timeout) {
                            this._timeout = data.timeout;
                        }
                        await this.runTestGroup(data.groupId, data.input, data.expectedOutput);
                        break;
                    case 'stopRun':
                        if (this.stopCurrentRun()) {
                            this._postMessageSafe({
                                type: 'runStopped'
                            });
                            vscode.window.showInformationMessage('运行已停止');
                        }
                        break;
                    case 'showError':
                        vscode.window.showErrorMessage(data.message);
                        break;
                    case 'getFileInfo':
                        await this.sendFileInfo();
                        break;
                    case 'showInfo':
                        vscode.window.showInformationMessage(data.message);
                        break;
                }
            } catch (error) {
                console.error('处理Webview消息错误:', error);
                this._postMessageSafe({
                    type: 'error',
                    content: `处理请求时发生错误: ${error.message}`
                });
            }
        });
    }

    // 安全发送消息到Webview
    _postMessageSafe(message) {
        if (this._view && this._view.webview) {
            try {
                this._view.webview.postMessage(message);
            } catch (error) {
                console.error('发送消息到Webview失败:', error);
            }
        }
    }

    // 错误页面HTML
    _getErrorHtml(message) {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body { 
                        font-family: 'Segoe UI', sans-serif; 
                        padding: 20px; 
                        color: var(--vscode-foreground);
                        background: var(--vscode-editor-background);
                    }
                    .error { color: #f44336; }
                </style>
            </head>
            <body>
                <h1 class="error">C++ Runner 错误</h1>
                <p>${message}</p>
                <p>请检查控制台输出获取详细信息。</p>
            </body>
            </html>
        `;
    }

    async sendFileInfo() {
        if (!this._view) return;

        try {
            const editor = vscode.window.activeTextEditor;
            let fileName = '未选择文件';

            if (editor && editor.document.languageId === 'cpp') {
                fileName = `当前文件: ${path.basename(editor.document.fileName)}`;
            }

            this._postMessageSafe({
                type: 'fileInfo',
                fileName: fileName
            });
        } catch (error) {
            console.error('发送文件信息失败:', error);
        }
    }

    _getHtmlForWebview(webview) {
        try {
            // 获取CSS文件的URI
            const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(
                this._extensionUri,
                'src',
                'webview',
                'style.css'
            ));

            // 读取HTML文件内容
            const htmlPath = path.join(
                this._extensionUri.fsPath,
                'src',
                'webview',
                'index.html'
            );

            let htmlContent = fs.readFileSync(htmlPath, 'utf8');

            // 替换CSS URI占位符
            htmlContent = htmlContent.replace('%CSS_URI%', styleUri.toString());

            return htmlContent;
        } catch (error) {
            console.error('加载Webview HTML失败:', error);
            return this._getErrorHtml('加载界面资源失败');
        }
    }

    async runCppCode(customInput = '', expectedOutput = '', groupId = null) {
        if (this._isRunning) {
            vscode.window.showWarningMessage('已有程序正在运行，请等待完成');
            return;
        }

        this._isRunning = true;

        try {
            // 更新文件信息显示
            await this.sendFileInfo();

            if (!this._view) {
                throw new Error('C++ Runner视图未初始化');
            }

            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                throw new Error('请先打开一个C++文件');
            }

            const document = editor.document;
            if (document.languageId !== 'cpp') {
                throw new Error('当前文件不是C++文件');
            }

            // 保存文件
            try {
                await document.save();
                this._postMessageSafe({
                    type: 'status',
                    message: '文件已保存，正在编译...'
                });
            } catch (saveError) {
                throw new Error(`保存文件失败: ${saveError.message}`);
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

                this._postMessageSafe({
                    type: 'status',
                    message: `正在运行...（超时: ${this._timeout / 1000}秒）`
                });

                // 运行编译后的程序
                const output = await this.runExecutable(executablePath, customInput);

                // 显示输出
                this._postMessageSafe({
                    type: 'output',
                    content: output,
                    expectedOutput: expectedOutput,
                    groupId: groupId
                });

                this._postMessageSafe({
                    type: 'status',
                    message: '运行完成'
                });

            } catch (error) {
                this._postMessageSafe({
                    type: 'error',
                    content: error.message,
                    groupId: groupId
                });
                this._postMessageSafe({
                    type: 'status',
                    message: '运行失败'
                });
            } finally {
                // 清理临时文件
                await this._cleanupFile(executablePath);
            }

        } catch (error) {
            console.error('运行C++代码失败:', error);
            this._postMessageSafe({
                type: 'error',
                content: error.message
            });
        } finally {
            this._isRunning = false;
        }
    }

    // 运行测试组（批量测试）
    async runTestGroup(groupId, input, expectedOutput) {
        if (this._isRunning) {
            return;
        }

        this._isRunning = true;

        try {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                throw new Error('没有活动的编辑器');
            }

            const document = editor.document;
            if (document.languageId !== 'cpp') {
                throw new Error('当前文件不是C++文件');
            }

            // 保存文件
            try {
                await document.save();
            } catch (saveError) {
                this._postMessageSafe({
                    type: 'testGroupResult',
                    groupId: groupId,
                    actualOutput: `保存文件失败: ${saveError.message}`,
                    expectedOutput: expectedOutput,
                    isError: true
                });
                return;
            }

            const filePath = document.fileName;
            const fileName = path.basename(filePath, '.cpp');
            const tempDir = os.tmpdir();

            let executablePath = path.join(tempDir, `${fileName}_runner_${groupId}`);

            if (os.platform() === 'win32') {
                executablePath += '.exe';
            }

            try {
                // 编译C++代码
                await this.compileCpp(filePath, executablePath);

                // 运行编译后的程序
                const output = await this.runExecutable(executablePath, input);

                // 发送测试结果
                this._postMessageSafe({
                    type: 'testGroupResult',
                    groupId: groupId,
                    actualOutput: output,
                    expectedOutput: expectedOutput,
                    isError: false
                });

            } catch (error) {
                this._postMessageSafe({
                    type: 'testGroupResult',
                    groupId: groupId,
                    actualOutput: error.message,
                    expectedOutput: expectedOutput,
                    isError: true
                });
            } finally {
                // 清理临时文件
                await this._cleanupFile(executablePath);
            }

        } catch (error) {
            console.error('运行测试组失败:', error);
            this._postMessageSafe({
                type: 'testGroupResult',
                groupId: groupId,
                actualOutput: `运行失败: ${error.message}`,
                expectedOutput: expectedOutput,
                isError: true
            });
        } finally {
            this._isRunning = false;
        }
    }

    // 清理临时文件
    async _cleanupFile(filePath) {
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        } catch (e) {
            console.warn('清理临时文件失败:', e);
            // 忽略清理错误
        }
    }

    compileCpp(sourcePath, executablePath) {
        return new Promise((resolve, reject) => {
            const compileCommand = `g++ -std=c++11 "${sourcePath}" -o "${executablePath}"`;

            exec(compileCommand, (error, stdout, stderr) => {
                if (error) {
                    reject(new Error(`编译错误:\n${stderr || error.message}`));
                    return;
                }
                if (stderr && !stderr.includes('warning')) {
                    console.warn('编译警告:', stderr);
                }
                resolve();
            });
        });
    }

    runExecutable(executablePath, input = '') {
        return new Promise((resolve, reject) => {
            if (!fs.existsSync(executablePath)) {
                reject(new Error('可执行文件未找到，编译可能失败'));
                return;
            }

            const options = {
                timeout: this._timeout,
                maxBuffer: 1024 * 1024 // 1MB buffer
            };

            this._currentProcess = exec(`"${executablePath}"`, options, (error, stdout, stderr) => {
                this._currentProcess = null;

                if (error) {
                    if (error.killed) {
                        reject(new Error(`程序运行超时（${this._timeout / 1000}秒）`));
                    } else {
                        const errorOutput = stderr || stdout || error.message;
                        reject(new Error(`运行错误:\n${errorOutput}`));
                    }
                    return;
                }

                // 合并stdout和stderr，因为有些程序可能使用stderr输出
                const output = (stdout || '') + (stderr ? '\n' + stderr : '');
                resolve(output || '程序执行完成，无输出');
            });

            // 如果提供了输入，则写入到进程的stdin
            if (input && this._currentProcess.stdin) {
                this._currentProcess.stdin.write(input);
                this._currentProcess.stdin.end();
            }

            // 处理进程错误
            this._currentProcess.on('error', (error) => {
                reject(new Error(`进程执行错误: ${error.message}`));
            });

        });
    }

    stopCurrentRun() {
        if (this._currentProcess) {
            try {
                this._currentProcess.kill();
                this._currentProcess = null;
                this._isRunning = false;
                return true;
            } catch (error) {
                console.error('停止进程失败:', error);
                return false;
            }
        }
        return false;
    }
}

module.exports = CppRunnerProvider;