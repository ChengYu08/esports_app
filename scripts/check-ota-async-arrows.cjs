#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

/** 检查最终 Metro JS，防止后续压缩重新引入 Hermes #1761 的触发语法。 */
function inspectAsyncArrows(source, filename = 'bundle.js') {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  if (file.parseDiagnostics.length > 0) {
    const diagnostic = file.parseDiagnostics[0];
    const position = file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    throw new Error(`${filename}:${position.line + 1}:${position.character + 1} 无法解析 JS：${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`);
  }

  let arrowCount = 0;
  let unsafeCount = 0;
  const violations = [];
  const pending = [file];
  while (pending.length > 0) {
    const node = pending.pop();
    if (ts.isArrowFunction(node) && node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) {
      arrowCount += 1;
      const reasons = new Set();
      for (const parameter of node.parameters) {
        if (parameter.initializer) {
          reasons.add('默认参数');
        }
        if (parameter.dotDotDotToken) {
          reasons.add('rest 参数');
        }
        if (!ts.isIdentifier(parameter.name)) {
          reasons.add('解构参数');
        }
      }
      if (reasons.size > 0) {
        unsafeCount += 1;
        if (violations.length < 10) {
          const position = file.getLineAndCharacterOfPosition(node.getStart(file));
          violations.push({ line: position.line + 1, column: position.character + 1, reasons: [...reasons] });
        }
      }
    }
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return { arrowCount, unsafeCount, violations };
}

function checkBundle(filename) {
  const result = inspectAsyncArrows(fs.readFileSync(filename, 'utf8'), filename);
  if (result.unsafeCount > 0) {
    const locations = result.violations.map((item) => `${filename}:${item.line}:${item.column}（${item.reasons.join('、')}）`);
    throw new Error(`发现 ${result.unsafeCount} 个危险 async 箭头函数，已中止 Hermes 编译/PPK 打包。\n${locations.join('\n')}\n参见 https://github.com/facebook/hermes/issues/1761；必须保持 Metro minify=false。`);
  }
  console.log(`[ppk] async 箭头函数检查通过：${result.arrowCount} 个，危险语法 0 个`);
  return result;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('用法：node scripts/check-ota-async-arrows.cjs <Metro JS 文件>');
    process.exitCode = 1;
  } else {
    try {
      checkBundle(path.resolve(args[0]));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

module.exports = { inspectAsyncArrows, checkBundle };
