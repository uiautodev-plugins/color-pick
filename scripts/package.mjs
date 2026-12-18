// 将插件打包为可上传到插件市场的 zip。
// 运行前请先执行 npm run build（npm run package 会自动执行）。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(root, 'plugin.json');

function fail(message) {
  console.error(`打包失败：${message}`);
  process.exit(1);
}

if (!existsSync(manifestPath)) {
  fail('找不到 plugin.json');
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  fail(`plugin.json 不是合法的 JSON（${err.message}）`);
}

const version = typeof manifest.version === 'string' ? manifest.version.trim() : '';
if (!version) {
  fail('plugin.json 缺少 version');
}
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  fail(`version 必须是 semver（例如 1.0.0），当前为 ${JSON.stringify(manifest.version)}`);
}

const id = typeof manifest.id === 'string' ? manifest.id.trim() : '';
if (!id) {
  fail('plugin.json 缺少 id');
}
// 与插件市场的 id 校验规则保持一致
if (!/^[a-z0-9_-][a-z0-9._-]*$/.test(id)) {
  fail(`id 只能包含小写字母、数字、点、下划线和短横线，当前为 ${JSON.stringify(manifest.id)}`);
}

// 打包进 zip 的运行时文件（位于压缩包根目录）。如果插件新增了资源文件，在这里追加。
const files = ['plugin.json', 'index.html', 'app.js', 'app.css'];
const missing = files.filter((file) => !existsSync(join(root, file)));
if (missing.length > 0) {
  fail(`缺少文件 ${missing.join(', ')}，请先执行 npm run build`);
}

const outDir = join(root, 'dist');
const zipPath = join(outDir, `${id}-${version}.zip`);
mkdirSync(outDir, { recursive: true });
rmSync(zipPath, { force: true });

const result = spawnSync('zip', ['-q', '-X', '-D', zipPath, ...files], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) {
  fail(`无法执行 zip 命令：${result.error.message}`);
}
if (result.status !== 0) {
  fail(`zip 退出码 ${result.status}`);
}

const size = statSync(zipPath).size;
console.log(`已生成 ${relative(root, zipPath)}（${(size / 1024).toFixed(1)} KB）`);
console.log(`包含：${files.join(', ')}`);
if (size > 10 * 1024 * 1024) {
  console.warn('警告：压缩包超过 10 MiB，插件市场可能拒绝上传。');
}
