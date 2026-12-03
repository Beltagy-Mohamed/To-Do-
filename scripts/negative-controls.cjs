const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { stripVTControlCharacters } = require('node:util');
const root = path.resolve(__dirname, '..');
const output = path.resolve(process.env.TODO_WORK || path.join(root, 'test-results'), 'negative-controls');
fs.mkdirSync(output, { recursive: true });
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8').replace(/\r\n/g, '\n');
const storage = fs.readFileSync(path.join(root, 'storage.js'), 'utf8').replace(/\r\n/g, '\n');
const replace = (source, from, to) => {
  if (!source.includes(from) || source.indexOf(from) !== source.lastIndexOf(from)) throw new Error(`Mutation must have one exact target: ${from}`);
  return source.replace(from, to);
};
const specs = suite => [...(suite.specs || []), ...(suite.suites || []).flatMap(specs)];
const cases = [
  ['task-text', 'main', 'task markup', source => replace(source, "el.querySelector('[data-task-text]').textContent = todo.text;", "el.querySelector('[data-task-text]').innerHTML = todo.text;")],
  ['task-id', 'main', 'quoted legacy IDs', source => replace(source, "el.querySelector('[data-task-action=\"toggle\"]').onclick = () => toggleTodo(todo.id);", "el.querySelector('[data-task-action=\"toggle\"]').setAttribute('onclick', \"toggleTodo('\" + todo.id + \"')\");")],
  ['task-completion', 'main', 'quoted legacy IDs', source => replace(source, 'todo.completed = !todo.completed;', 'todo.completed = todo.completed;')],
  ['weekly-bucket', 'main', 'weekly tasks', source => replace(source, "viewMode: state.viewMode === 'Weekly' ? 'Weekly' : 'Daily',", "viewMode: 'Daily',")],
  ['task-id-collision', 'main', 'weekly tasks', source => replace(source, 'id: crypto.randomUUID(),', 'id: Date.now().toString(),')],
  ['modal-enter', 'main', 'Enter is scoped', source => replace(replace(source, " && !visibleModal()) {", ') {'), 'if (visibleModal() || storageBlocked) return;', 'if (storageBlocked) return;')],
  ['hidden-input', 'main', 'Enter does not submit', source => replace(source, ' && isVisible && !visibleModal()', ' && !visibleModal()')],
  ['reader-empty-state', 'main', 'worship view hides', source => replace(source, "\n        document.getElementById('empty-state').classList.add('hidden');", '\n        // Mutation: leave the task placeholder visible.')],
  ['task-layout', 'main', 'returning from worship', source => replace(source, "        list.className = 'w-full max-w-2xl space-y-3';", '        // Mutation: keep the worship grid.')],
  ['elapsed-timer', 'main', 'timer uses elapsed', source => replace(source, 'state.timer.deadline - Date.now()', 'state.timer.remainingMs - 250')],
  ['timer-cleanup', 'main', 'repeated timer lifecycle', source => replace(source, 'function stopTimer() {\n    state.timer.active = false;\n    clearInterval(state.timer.interval);', 'function stopTimer() {\n    state.timer.active = false;')],
  ['snapshot-validation', 'storage', 'invalid snapshot: nonboolean', source => replace(source, 'return validate(JSON.parse(saved));', 'return JSON.parse(saved);')],
  ['migration-durable', 'storage', 'quota during migration', source => replace(source, '        write(migrated);', '        // Mutation: migration not persisted.')],
  ['legacy-atomicity', 'storage', 'migration persists', source => replace(source, '        localStorage.setItem(key, JSON.stringify(serializable));', "        localStorage.setItem('beltagy_prefs', JSON.stringify(serializable.prefs));\n        localStorage.setItem(key, JSON.stringify(serializable));")],
  ['invalid-nooverwrite', 'main', 'invalid snapshot: wrong todos', source => replace(replace(source, 'if (visibleModal() || storageBlocked) return;', 'if (visibleModal()) return;'), '    if (storageBlocked) return false;', '    // Mutation: ignore blocked storage.')],
  ['native-error-retry', 'main', 'native failed first', source => replace(source, '    else if (mushafPlayback.failed || mushafAudio.error) mushafAudio.load();', '    // Mutation: failed resource is never reloaded.')],
  ['later-verse-retry', 'main', 'native later-verse', source => replace(source, '    if (mushafPlayback.page !== currentMushafPage) {', '    if (true) {')],
  ['native-resume', 'main', 'native failed first', source => replace(source, '    else if (mushafPlayback.failed || mushafAudio.error) mushafAudio.load();', '    else if (mushafPlayback.failed || mushafAudio.error) mushafAudio.load();\n    else mushafAudio.load();')],
  ['obsolete-playback', 'main', 'switching pages and leaving', source => replace(source, "        mushafAudio.pause();\n        mushafAudio.removeAttribute('src');\n        mushafAudio.load();", '        // Mutation: leave obsolete media running.')]
];
const results = [];
for (const [name, kind, grep, mutate] of cases) {
  const filename = path.join(output, `${name}.js`);
  fs.writeFileSync(filename, mutate(kind === 'main' ? main : storage));
  const syntax = spawnSync(process.execPath, ['--check', filename], { encoding: 'utf8' });
  if (syntax.status !== 0) throw new Error(`Invalid mutation syntax for ${name}: ${syntax.stderr}`);
  const run = spawnSync(process.execPath, [path.join(root, 'node_modules/playwright/cli.js'), 'test', '--grep', grep, '--timeout=12000', '--reporter=json'], {
    cwd: root, encoding: 'utf8', timeout: 90000,
    env: { ...process.env, TODO_MAIN_FILE: kind === 'main' ? filename : '', TODO_STORAGE_FILE: kind === 'storage' ? filename : '', TODO_OUTPUT: path.join(output, `${name}-results`) }
  });
  fs.writeFileSync(path.join(output, `${name}.json`), run.stdout || '');
  fs.writeFileSync(path.join(output, `${name}.stderr.txt`), run.stderr || '');
  let report;
  try { report = JSON.parse(run.stdout); } catch { throw new Error(`No valid test report for ${name}: ${run.stderr || run.error}`); }
  const stats = report.stats;
  const errors = report.errors || [];
  const failures = report.suites.flatMap(specs).flatMap(spec => spec.tests.flatMap(test => test.results.filter(result => result.status !== 'passed').map(result => ({ title: spec.title, status: result.status, error: stripVTControlCharacters(result.error?.message || '') }))));
  const killed = run.status === 1 && stats.unexpected === 1 && stats.skipped === 0 && errors.length === 0 && failures.length === 1 && failures[0].status === 'failed' && /^Error: expect(?:\(|\.)/.test(failures[0].error);
  results.push({ name, grep, exitCode: run.status, killed, stats, failures });
  console.log(`${name}: ${killed ? 'KILLED (expected assertion failure)' : 'INVALID / SURVIVED'}`);
  if (!killed) { fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(results, null, 2)); process.exit(1); }
}
fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(results, null, 2));
console.log(`${results.length}/${results.length} controls failed with one targeted test failure each; source files were not modified.`);
