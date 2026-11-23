const { spawn } = require('node:child_process');
const { loadPlatformEnvironment } = require('./platform-env.cjs');
const [environment, platform, ...command] = process.argv.slice(2);
if (!command.length) {
  throw new Error('用法：node scripts/with-env.cjs <test|prod> <android|ios|web> <command...>');
}
const env = loadPlatformEnvironment(environment, platform);
const child = spawn(command[0], command.slice(1), {
  cwd: require('node:path').resolve(__dirname, '..'),
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
child.on('exit', (code, signal) => { if (signal) { process.kill(process.pid, signal); } else { process.exitCode = code ?? 1; } });
