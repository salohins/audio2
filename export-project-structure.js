// generate-project-structure.mjs
import fs from "fs";
import path from "path";

const OUTPUT_FILE = "project-structure.json";
const INCLUDE_FILE_CONTENT = true;

// Exact directory names to skip everywhere
const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-ssr",
  "logs",
  ".idea",
  ".pytest_cache",
  "__pycache__",
  ".venv",
]);

// Exact file names to skip
const IGNORE_FILES = new Set([
  ".gitignore",
  ".DS_Store",
  OUTPUT_FILE,
]);

function shouldIgnore(name, relPath, isDirectory) {
  const normalized = relPath.replace(/\\/g, "/");

  if (isDirectory && IGNORE_DIRS.has(name)) return true;
  if (isDirectory && normalized === "work/.venv") return true;
  if (!isDirectory && IGNORE_FILES.has(name)) return true;

  // .vscode/* except .vscode/extensions.json
  if (normalized.startsWith(".vscode/") && normalized !== ".vscode/extensions.json") {
    return true;
  }

  // log files
  if (!isDirectory) {
    if (name.endsWith(".log")) return true;
    if (name.startsWith("npm-debug.log")) return true;
    if (name.startsWith("yarn-debug.log")) return true;
    if (name.startsWith("yarn-error.log")) return true;
    if (name.startsWith("pnpm-debug.log")) return true;
    if (name.startsWith("lerna-debug.log")) return true;
  }

  // local env-ish files
  if (!isDirectory && name.endsWith(".local")) return true;

  // editor/system files
  if (!isDirectory && name.endsWith(".suo")) return true;
  if (!isDirectory && name.includes(".ntvs")) return true;
  if (!isDirectory && name.endsWith(".njsproj")) return true;
  if (!isDirectory && name.endsWith(".sln")) return true;
  if (!isDirectory && /\.sw.$/.test(name)) return true;

  return false;
}

function getFileType(filename) {
  return path.extname(filename).replace(".", "") || "file";
}

function addLineNumbers(content) {
  return content
    .split("\n")
    .map((line, i) => `${String(i + 1).padStart(4, "0")}: ${line}`)
    .join("\n");
}

function isProbablyBinary(buffer) {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8000));
  for (const byte of sample) {
    if (byte === 0) return true;
  }
  return false;
}

function readFileSafely(fullPath) {
  try {
    const buffer = fs.readFileSync(fullPath);

    if (isProbablyBinary(buffer)) {
      return {
        content: "[binary file skipped]",
        lineCount: 0,
        encoding: null,
      };
    }

    const text = buffer.toString("utf8");
    return {
      content: addLineNumbers(text),
      lineCount: text.split("\n").length,
      encoding: "utf8",
    };
  } catch {
    return {
      content: "[unreadable]",
      lineCount: 0,
      encoding: null,
    };
  }
}

function scanDir(dirPath, basePath) {
  const items = fs.readdirSync(dirPath).sort((a, b) => a.localeCompare(b));

  return items
    .map((name) => {
      const fullPath = path.join(dirPath, name);
      const relPath = path.relative(basePath, fullPath);
      const stat = fs.statSync(fullPath);

      if (shouldIgnore(name, relPath, stat.isDirectory())) {
        return null;
      }

      if (stat.isDirectory()) {
        return {
          type: "folder",
          name,
          path: relPath.replace(/\\/g, "/"),
          children: scanDir(fullPath, basePath),
        };
      }

      let fileMeta = {
        content: undefined,
        lineCount: 0,
        encoding: null,
      };

      if (INCLUDE_FILE_CONTENT) {
        fileMeta = readFileSafely(fullPath);
      }

      return {
        type: getFileType(name),
        name,
        path: relPath.replace(/\\/g, "/"),
        size: stat.size,
        lineCount: fileMeta.lineCount,
        encoding: fileMeta.encoding,
        ...(INCLUDE_FILE_CONTENT ? { content: fileMeta.content } : {}),
      };
    })
    .filter(Boolean);
}

function main() {
  const projectRoot = process.cwd();

  const structure = {
    name: path.basename(projectRoot),
    type: "folder",
    path: ".",
    generatedAt: new Date().toISOString(),
    children: scanDir(projectRoot, projectRoot),
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(structure, null, 2), "utf8");
  console.log(`✅ Project structure saved to ${OUTPUT_FILE}`);
}

main();
