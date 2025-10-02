const vscode = require('vscode');
const path = require('path');

// 使用相对路径导入
const CppRunnerProvider = require('./src/provider.js');

function activate(context) {
    const provider = new CppRunnerProvider(context.extensionUri);
    
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(
            'cppRunnerView', // 直接使用字符串而不是静态属性
            provider
        )
    );

    let runCommand = vscode.commands.registerCommand('cpp-runner.runCode', () => {
        provider.runCppCode();
    });

    context.subscriptions.push(runCommand);
}

function deactivate() {}

module.exports = {
    activate,
    deactivate
};