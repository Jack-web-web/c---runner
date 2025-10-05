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