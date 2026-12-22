// The real installer script (build/installer.nsh) with a tiny stand-in app of its own name and id, so the user's
// Graphite is never touched: updating and installing again keep shortcuts, a missing drive falls back to the
// standard folder, and the user's files next to Graphite survive.
//   node test/installer.cjs       (Windows; needs the electron-builder NSIS cache)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, execFile, spawn } = require('node:child_process');
const repo = path.join(__dirname, '..');
// Each case runs in its own process with its own app name and id, all at the same time.
const CASES = 6, only = process.argv[2];
const NAME = 'GraphiteInstTest' + only, GUID = '3f0c2c7e-5a55-4f0e-9a51-7a1d3c9b4e1' + only;
const temp = only && fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-installer-'));
const std = path.join(process.env.LOCALAPPDATA, 'Programs', NAME), INST = 'HKCU:\\Software\\' + GUID;
const UNINST = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + GUID;
const ps = script => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script], { encoding: 'utf8', windowsHide: true }).trim();
const q = s => "'" + s.replace(/'/g, "''") + "'";
const desktop = only && path.join(ps("[Environment]::GetFolderPath('Desktop')"), NAME + '.lnk');
const menu = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs', NAME + '.lnk');
const target = lnk => (fs.existsSync(lnk) ? ps(`(New-Object -ComObject WScript.Shell).CreateShortcut(${q(lnk)}).TargetPath`) : null);
const state = () => JSON.parse(ps(`$i=Get-ItemProperty ${q(INST)} -EA 0;$u=Get-ItemProperty ${q(UNINST)} -EA 0;@{dir=$i.InstallLocation;version=$u.DisplayVersion;uninstall=$u.UninstallString}|ConvertTo-Json -Compress`));

function build(version, include) {
  const dir = path.join(temp, version), app = path.join(dir, 'app');
  fs.mkdirSync(path.join(app, 'resources'), { recursive: true }); fs.mkdirSync(path.join(app, 'locales'));
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32/ping.exe'), path.join(app, NAME + '.exe'));
  fs.writeFileSync(path.join(app, 'resources/app.asar'), version);
  fs.writeFileSync(path.join(dir, 'installer.nsh'), include);
  const real = require('../package.json').build.nsis;
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ appId: 'com.graphite.insttest' + only, productName: NAME, extraMetadata: { version, name: NAME.toLowerCase() },
    directories: { output: path.join(dir, 'out'), buildResources: path.join(repo, 'build') }, win: { target: ['nsis'], icon: path.join(repo, 'build/icon.png') },
    nsis: { ...real, guid: GUID, shortcutName: NAME, include: path.join(dir, 'installer.nsh'), artifactName: 'GraphiteTest-installer.exe' } }));
  return new Promise((resolve, reject) => execFile(process.execPath, [path.join(repo, 'node_modules/electron-builder/cli.js'), '--win', '--publish', 'never',
    '--prepackaged', app, '--config', config], { cwd: repo, windowsHide: true, env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } },
  (e, out, err) => (e ? reject(new Error((out + err).split(/\r?\n/).filter(l => /error|warning|script|⨯/i.test(l) && l.length < 600).join('\n'))) : resolve(path.join(dir, 'out/GraphiteTest-installer.exe')))));
}
// NSIS reads /D= as the raw rest of the command line.
const run = (exe, args, dir) => execFileSync(exe, [...args, ...(dir ? ['/D=' + dir] : [])], { windowsVerbatimArguments: true, timeout: 60000, windowsHide: true });
const versionIn = dir => fs.readFileSync(path.join(dir, 'resources/app.asar'), 'utf8');
function good(dir, version) {
  assert.deepEqual(state(), { dir, version, uninstall: `"${path.join(dir, 'Uninstall ' + NAME + '.exe')}" /currentuser` });
  assert.equal(versionIn(dir), version);
  assert.equal(target(menu)?.toLowerCase(), path.join(dir, NAME + '.exe').toLowerCase());
}
function wipe() {
  ps(`Remove-Item ${q(INST)},${q(UNINST)} -Recurse -Force -EA 0; exit 0`);
  for (const f of [menu, desktop]) fs.rmSync(f, { force: true });
  for (const d of [std, path.join(process.env.LOCALAPPDATA, NAME.toLowerCase() + '-updater')]) fs.rmSync(d, { recursive: true, force: true });
}

(async () => {
  if (!only) {
    const codes = await Promise.all(Array.from({ length: CASES }, (_, i) => new Promise(done => spawn(process.execPath, [__filename, String(i)], { stdio: 'inherit', windowsHide: true }).on('exit', done))));
    process.exitCode = codes.some(Boolean) ? 1 : 0;
    return;
  }
  // The uninstaller's file list covers the real app package.
  const nsh = fs.readFileSync(path.join(repo, 'build/installer.nsh'), 'utf8'), unpacked = path.join(repo, 'dist/win-unpacked');
  if (fs.existsSync(unpacked)) for (const f of fs.readdirSync(unpacked)) assert.ok(f === 'Graphite.exe' || nsh.includes('${DIR}\\' + f + '"'), f + ' is missing in removeGraphiteFiles');
  const old = execFileSync('git', ['show', 'dc5b8f4:build/installer.nsh'], { cwd: repo, encoding: 'utf8' });
  const [v1, v2, v3] = [await build('1.0.1', old), await build('1.0.2', nsh), await build('1.0.3', nsh)];
  let no = 0;
  const test = (name, fn) => { if (String(no++) !== only) return; wipe(); fn(); console.log('PASS ' + name); };
  try {
    test('update over the old version, then again; a deleted desktop icon stays deleted', () => {
      run(v1, ['/S']); good(std, '1.0.1'); assert.ok(target(desktop));
      run(v2, ['--updated', '/S']); good(std, '1.0.2'); assert.ok(target(desktop));
      fs.rmSync(desktop);
      run(v3, ['--updated', '/S']); good(std, '1.0.3'); assert.equal(target(desktop), null);
    });
    test('installing again by hand keeps the shortcut files (so pins stay)', () => {
      run(v2, ['/S']);
      const before = fs.statSync(menu).birthtimeMs;
      run(v3, ['/S']); good(std, '1.0.3'); assert.ok(target(desktop));
      assert.equal(fs.statSync(menu).birthtimeMs, before, 'the Start menu shortcut was deleted and made again');
    });
    test('the remembered drive is gone: the update goes to the standard folder', () => {
      run(v2, ['/S']);
      const gone = 'Q:\\资料\\' + NAME + '材料';
      assert.ok(!fs.existsSync('Q:\\'));
      ps(`Set-ItemProperty ${q(INST)} InstallLocation ${q(gone)}; Set-ItemProperty ${q(UNINST)} UninstallString ${q('"' + gone + '\\Uninstall ' + NAME + '.exe" /currentuser')}`);
      run(v3, ['--updated', '/S']); good(std, '1.0.3');
      assert.equal(target(desktop).toLowerCase(), path.join(std, NAME + '.exe').toLowerCase());
    });
    test("an old install inside the user's own folder: their files survive, Graphite gets its own folder", () => {
      const mine = path.join(temp, NAME + '决赛');
      fs.mkdirSync(path.join(mine, '讲稿'), { recursive: true });
      run(v1, ['/S'], mine); good(mine, '1.0.1');
      fs.writeFileSync(path.join(mine, '作品.pdf'), 'x'); fs.writeFileSync(path.join(mine, '讲稿/a.md'), 'y');
      run(v2, ['--updated', '/S']); good(path.join(mine, NAME), '1.0.2');
      assert.deepEqual(fs.readdirSync(mine).sort(), [NAME, '作品.pdf', '讲稿'].sort());
      assert.equal(fs.readFileSync(path.join(mine, '讲稿/a.md'), 'utf8'), 'y');
      // The new uninstaller leaves files it did not install.
      fs.writeFileSync(path.join(mine, NAME, 'my notes.txt'), 'z');
      const un = path.join(temp, 'uninstall.exe'); // as Windows does: a copy, so that it can delete itself
      fs.copyFileSync(path.join(mine, NAME, 'Uninstall ' + NAME + '.exe'), un);
      run(un, ['/S', '_?=' + path.join(mine, NAME)]);
      assert.deepEqual(fs.readdirSync(path.join(mine, NAME)), ['my notes.txt']);
      assert.equal(target(menu), null); assert.equal(state().dir, null);
    });
    test('the app still open during an update is closed and replaced', () => {
      run(v2, ['/S']);
      const p = spawn(path.join(std, NAME + '.exe'), ['-t', '127.0.0.1'], { stdio: 'ignore', windowsHide: true });
      try { run(v3, ['--updated', '/S']); good(std, '1.0.3'); } finally { p.kill(); }
    });
    test('choosing a folder like "Graphite决赛" in the installer window installs into its own folder inside it', () => {
      const mine = path.join(temp, NAME + '决赛');
      fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, '作品.pdf'), 'x');
      const script = path.join(temp, 'click.ps1');
      fs.writeFileSync(script, '\ufeff' + `param($exe, $dir)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class W {
  public delegate bool F(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, F f, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  public static IntPtr Find(IntPtr p, int id) { IntPtr r = IntPtr.Zero; EnumChildWindows(p, (h, l) => { if (GetDlgCtrlID(h) == id && IsWindowVisible(h)) { r = h; return false; } return true; }, IntPtr.Zero); return r; }
}
"@
$p = Start-Process $exe -PassThru; $typed = $false
for ($i = 0; $i -lt 90 -and -not $p.HasExited; $i++) {
  Start-Sleep -Milliseconds 500; $p.Refresh(); $w = $p.MainWindowHandle
  if ($w -eq 0) { continue }
  $edit = [W]::Find($w, 1019); $next = [W]::Find($w, 1)
  if ($edit -ne 0 -and -not $typed) { [void][W]::SendMessage($edit, 12, 0, $dir); $typed = $true; Start-Sleep -Milliseconds 300 }
  if ($next -ne 0 -and [W]::IsWindowEnabled($next)) { [void][W]::PostMessage($next, 245, 0, 0) }
}
if (-not $p.HasExited) { $p.Kill(); 'TIMEOUT' } elseif (-not $typed) { 'NO FOLDER PAGE' } else { 'OK' }
`);
      assert.equal(execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, v2, mine], { encoding: 'utf8', windowsHide: true }).trim(), 'OK');
      good(path.join(mine, NAME), '1.0.2');
      assert.deepEqual(fs.readdirSync(mine).sort(), [NAME, '作品.pdf'].sort());
    });
  } finally { wipe(); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
