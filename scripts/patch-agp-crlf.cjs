#!/usr/bin/env node
/**
 * Patch AGP's ExecuteProcessCommand.class so the Windows batch scripts it
 * writes (e.g. prefab_command.bat) use CRLF line endings instead of LF.
 *
 * Why: cmd.exe misparses LF-only batch scripts that contain non-ASCII
 * (e.g. CJK) project paths - every line-continuation breaks and the script
 * is executed as garbage ('...\java" ^' is not recognized...). AGP hardcodes
 * LF line endings ("^<LF>" etc.) in the class constants; with CRLF the same
 * scripts run fine even when paths contain Chinese characters.
 *
 * Usage: node scripts/patch-agp-crlf.cjs [path-to-agp-jar]
 * The jar defaults to every gradle-*.jar found in the Gradle cache under
 * com.android.tools.build/gradle (all versions, so whichever the build
 * resolves is covered). Idempotent: re-running is a no-op.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const CLASS_NAME = 'com/android/build/gradle/internal/cxx/process/ExecuteProcessCommand.class';
const LF_VALUES = ['\n', '^\n', '\\\n'];

// constant pool entry sizes for tags we must skip over
const FIXED_SIZE = { 3: 4, 4: 4, 5: 8, 6: 8, 7: 2, 8: 2, 9: 4, 10: 4, 11: 4, 12: 4, 15: 3, 16: 2, 17: 4, 18: 4, 19: 2, 20: 2 };

function patchClassFile(buf) {
  const count = buf.readUInt16BE(8);
  let pos = 10;
  const parts = [];
  let patched = 0;
  for (let i = 1; i < count; i++) {
    const tag = buf[pos];
    if (tag === 1) {
      const len = buf.readUInt16BE(pos + 1);
      const value = buf.slice(pos + 3, pos + 3 + len).toString('latin1');
      if (LF_VALUES.includes(value)) {
        // insert \r before the trailing \n: "\n"->"\r\n", "^\n"->"^\r\n", "\\\n"->"\\\r\n"
        // (a leading \r produces "\r^\n" which cmd.exe cannot parse)
        const replacement = Buffer.from(value.slice(0, -1) + '\r\n', 'latin1');
        const head = Buffer.alloc(3);
        head.writeUInt8(1, 0);
        head.writeUInt16BE(replacement.length, 1);
        parts.push(head, replacement);
        patched++;
      } else {
        parts.push(buf.slice(pos, pos + 3 + len));
      }
      pos += 3 + len;
    } else {
      const size = FIXED_SIZE[tag];
      if (!size) throw new Error(`Unknown constant pool tag ${tag} at entry ${i}`);
      parts.push(buf.slice(pos, pos + 1 + size));
      pos += 1 + size;
      if (tag === 5 || tag === 6) i++; // long/double take two slots
    }
  }
  if (pos >= buf.length) throw new Error('Malformed class file');
  // reassemble: header (magic, version, pool count) + pool entries + rest
  return { out: Buffer.concat([buf.slice(0, 10), ...parts, buf.slice(pos)]), patched };
}

function walkJars(dir, found) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJars(full, found);
    else if (/^gradle-\d+\.\d+\.\d+\.jar$/.test(entry.name)) found.push(full);
  }
}

function resolveJarTool() {
  const candidates = [
    process.env.JAVA_HOME && path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar'),
    process.platform === 'win32' ? 'D:\\Java\\jdk-17\\bin\\jar.exe' : 'jar',
  ].filter(Boolean);
  for (const c of candidates) {
    if (!c.includes(path.sep) || fs.existsSync(c)) return c;
  }
  return 'jar';
}

const jarTool = resolveJarTool();
const jars = process.argv[2]
  ? [path.resolve(process.argv[2])]
  : (() => {
      const base = path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1/com.android.tools.build/gradle');
      const found = [];
      walkJars(base, found);
      return found;
    })();

if (jars.length === 0) throw new Error('No AGP jar found; pass its path as an argument');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'agp-crlf-'));
for (const jar of jars) {
  const classFile = path.join(work, CLASS_NAME);
  fs.rmSync(path.join(work, 'com'), { recursive: true, force: true });
  execSync(`"${jarTool}" xf "${jar}" ${CLASS_NAME}`, { cwd: work });
  if (!fs.existsSync(classFile)) {
    console.log(`${jar}: no ExecuteProcessCommand.class, skipped`);
    continue;
  }
  const { out, patched } = patchClassFile(fs.readFileSync(classFile));
  if (patched === 0) {
    console.log(`${jar}: already patched, nothing to do`);
    continue;
  }
  fs.writeFileSync(classFile, out);
  fs.copyFileSync(jar, jar + '.bak');
  execSync(`"${jarTool}" uf "${jar}" ${CLASS_NAME}`, { cwd: work });
  console.log(`${jar}: patched ${patched} constants to CRLF (backup at ${jar}.bak)`);
}
console.log('Done. Restart Gradle daemons to pick up the change: cd android && ./gradlew.bat --stop');
