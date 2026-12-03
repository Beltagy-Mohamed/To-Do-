// One setItem commits a whole snapshot. Legacy strings are never rewritten or removed.
window.TaskStorage = (() => {
    const key = 'beltagy_state_v1';
    const legacyKeys = ['beltagy_todos', 'beltagy_prefs', 'beltagy_ibadah', 'beltagy_counts', 'beltagy_lang', 'beltagy_theme'];
    const categories = ['Essence', 'Work', 'Purchases', 'Health', 'Interests', 'Finance'];
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    const integer = value => Number.isSafeInteger(value) && value >= 0;
    const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    const page = value => integer(value) && value >= 1 && value <= 604;
    const countMap = (value, validKey) => record(value) && Object.entries(value).every(([key, count]) => validKey(key) && integer(count));
    const counts = value => countMap(value, key => /^\d+$/.test(key));
    const history = value => countMap(value, date);
    const requireValid = condition => { if (!condition) throw new Error('Invalid saved data shape'); };

    function validateTodos(todos) {
        requireValid(Array.isArray(todos));
        const ids = new Set();
        todos.forEach(todo => {
            requireValid(record(todo) && typeof todo.id === 'string' && todo.id.length > 0 && !ids.has(todo.id));
            ids.add(todo.id);
            requireValid(typeof todo.text === 'string' && typeof todo.completed === 'boolean' && categories.includes(todo.category) && ['Daily', 'Weekly'].includes(todo.viewMode));
            requireValid(todo.createdAt === undefined || (typeof todo.createdAt === 'string' && !Number.isNaN(Date.parse(todo.createdAt))));
            requireValid(todo.reminderTime === undefined || todo.reminderTime === null || (Number.isFinite(todo.reminderTime) && !Number.isNaN(new Date(todo.reminderTime).getTime())));
            requireValid(todo.reminded === undefined || typeof todo.reminded === 'boolean');
        });
    }

    function validateIbadah(ibadah) {
        requireValid(record(ibadah) && Array.isArray(ibadah.kahf) && ibadah.kahf.every(date) && history(ibadah.athkar) && history(ibadah.tasbih));
        requireValid(ibadah.khatmah === undefined || ibadah.khatmah === 0 || page(ibadah.khatmah));
        if (ibadah.khatmahDaily === undefined) return;
        const daily = ibadah.khatmahDaily;
        requireValid(record(daily) && date(daily.date) && integer(daily.read) && Array.isArray(daily.readPages) && daily.readPages.every(page));
        requireValid(new Set(daily.readPages).size === daily.readPages.length && daily.read === daily.readPages.length);
        requireValid(daily.target === undefined || integer(daily.target));
        requireValid(daily.time === undefined || daily.time === '' || (typeof daily.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(daily.time)));
        requireValid(daily.lastReminded === undefined || typeof daily.lastReminded === 'string');
    }

    /** Validate parsed storage before it reaches rendering; throws without writing on invalid data. */
    function validate(snapshot) {
        requireValid(record(snapshot) && snapshot.version === 1);
        validateTodos(snapshot.todos);
        requireValid(record(snapshot.prefs) && typeof snapshot.prefs.appName === 'string' && ['All', ...categories].includes(snapshot.prefs.selectedCategory));
        validateIbadah(snapshot.ibadah);
        requireValid(record(snapshot.counts) && counts(snapshot.counts.athkar) && counts(snapshot.counts.tasbih));
        requireValid(['en', 'ar'].includes(snapshot.language) && ['dark', 'light'].includes(snapshot.theme));
        return snapshot;
    }

    function defaults() {
        return { version: 1, todos: [], prefs: { appName: '', selectedCategory: 'Essence' }, ibadah: { kahf: [], athkar: {}, tasbih: {} }, counts: { athkar: {}, tasbih: {} }, language: 'en', theme: 'dark' };
    }

    function migrateLegacy() {
        const raw = Object.fromEntries(legacyKeys.map(key => [key, localStorage.getItem(key)]));
        const parse = (key, fallback) => raw[key] === null ? fallback : JSON.parse(raw[key]);
        const snapshot = defaults();
        snapshot.todos = parse('beltagy_todos', snapshot.todos);
        const prefs = parse('beltagy_prefs', snapshot.prefs);
        const oldCounts = parse('beltagy_counts', snapshot.counts);
        requireValid(record(prefs) && record(oldCounts) && Array.isArray(snapshot.todos));
        snapshot.prefs = { appName: prefs.appName === undefined ? '' : prefs.appName, selectedCategory: prefs.selectedCategory === undefined ? 'Essence' : prefs.selectedCategory };
        snapshot.ibadah = parse('beltagy_ibadah', snapshot.ibadah);
        snapshot.counts = { athkar: oldCounts.athkar === undefined ? {} : oldCounts.athkar, tasbih: oldCounts.tasbih === undefined ? {} : oldCounts.tasbih };
        snapshot.language = raw.beltagy_lang === null ? 'en' : raw.beltagy_lang;
        snapshot.theme = raw.beltagy_theme === null ? 'dark' : raw.beltagy_theme;
        const category = value => ['Ideas', 'Personal'].includes(value) ? 'Essence' : value;
        snapshot.todos.forEach(todo => { requireValid(record(todo)); todo.category = category(todo.category); });
        snapshot.prefs.selectedCategory = category(snapshot.prefs.selectedCategory);
        return validate(snapshot);
    }

    /** Read an authoritative v1 snapshot, or persist valid legacy migration before returning it. */
    function read() {
        const saved = localStorage.getItem(key);
        if (saved !== null) return validate(JSON.parse(saved));
        const migrated = migrateLegacy();
        write(migrated);
        return migrated;
    }

    function write(snapshot) {
        const serializable = JSON.parse(JSON.stringify(snapshot));
        validate(serializable);
        localStorage.setItem(key, JSON.stringify(serializable));
    }

    /** Export raw private strings, including malformed data; fail closed if any read is denied. */
    function backup() {
        return { format: 'b-task-private-backup-v1', storage: Object.fromEntries([key, ...legacyKeys].map(key => [key, localStorage.getItem(key)])) };
    }

    return { read, write, defaults, backup };
})();
