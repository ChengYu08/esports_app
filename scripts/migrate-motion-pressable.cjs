const fs = require("node:fs");
const path = require("node:path");
const parser = require("@babel/parser");

const sourceRoot = path.resolve(__dirname, "../src");
const motionImport =
  'import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";';

function collectFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return collectFiles(absolutePath);
    }
    if (!entry.name.endsWith(".tsx") || entry.name.endsWith(".test.tsx")) {
      return [];
    }
    if (absolutePath.endsWith("src/shared/motion/MotionPressable.tsx")) {
      return [];
    }
    return [absolutePath];
  });
}

function printSpecifier(specifier) {
  if (specifier.type === "ImportDefaultSpecifier") {
    return specifier.local.name;
  }
  if (specifier.type === "ImportNamespaceSpecifier") {
    return `* as ${specifier.local.name}`;
  }
  const imported = specifier.imported.name;
  const typePrefix = specifier.importKind === "type" ? "type " : "";
  const alias = specifier.local.name === imported ? "" : ` as ${specifier.local.name}`;
  return `${typePrefix}${imported}${alias}`;
}

function printReactNativeImport(specifiers) {
  const defaultSpecifier = specifiers.find(
    (specifier) => specifier.type === "ImportDefaultSpecifier",
  );
  const namespaceSpecifier = specifiers.find(
    (specifier) => specifier.type === "ImportNamespaceSpecifier",
  );
  const namedSpecifiers = specifiers.filter(
    (specifier) => specifier.type === "ImportSpecifier",
  );
  const clauses = [];
  if (defaultSpecifier) {
    clauses.push(printSpecifier(defaultSpecifier));
  }
  if (namespaceSpecifier) {
    clauses.push(printSpecifier(namespaceSpecifier));
  }
  if (namedSpecifiers.length > 0) {
    clauses.push(`{ ${namedSpecifiers.map(printSpecifier).join(", ")} }`);
  }
  if (clauses.length === 0) {
    return "";
  }
  return `import ${clauses.join(", ")} from "react-native";`;
}

let changedCount = 0;
for (const filePath of collectFiles(sourceRoot)) {
  const source = fs.readFileSync(filePath, "utf8");
  if (source.includes(motionImport)) {
    continue;
  }
  const ast = parser.parse(source, {
    sourceType: "module",
    plugins: ["typescript", "jsx"],
  });
  const declaration = ast.program.body.find(
    (node) =>
      node.type === "ImportDeclaration" &&
      node.source.value === "react-native" &&
      node.specifiers.some(
        (specifier) =>
          specifier.type === "ImportSpecifier" &&
          specifier.imported.name === "Pressable",
      ),
  );
  if (!declaration) {
    continue;
  }
  const remainingSpecifiers = declaration.specifiers.filter(
    (specifier) =>
      !(
        specifier.type === "ImportSpecifier" &&
        specifier.imported.name === "Pressable"
      ),
  );
  const reactNativeImport = printReactNativeImport(remainingSpecifiers);
  const replacement = reactNativeImport
    ? `${reactNativeImport}\n${motionImport}`
    : motionImport;
  const nextSource =
    source.slice(0, declaration.start) +
    replacement +
    source.slice(declaration.end);
  fs.writeFileSync(filePath, nextSource);
  changedCount += 1;
}

console.log(`已迁移 ${changedCount} 个组件文件。`);
