// Six Days: the Field Journal (pure logic, no three.js). It collects the
// photos of every mission across the days, keeping the best of each entry,
// in localStorage. Entry: { id, title, caption, tag, stars, q, day, level, kind, color }.
const KEY = 'webworks3d.sixDays.journal';

export function loadJournal(storage) {
    try {
        const s = storage || globalThis.localStorage;
        const j = JSON.parse(s.getItem(KEY) || '{}');
        return j && typeof j === 'object' && j.entries ? j : { entries: {} };
    } catch (e) { return { entries: {} }; }
}

// merge a run's entries; returns { journal, added: [ids], improved: [ids] }
export function addToJournal(entries, storage) {
    const journal = loadJournal(storage);
    const added = [], improved = [];
    for (const e of entries || []) {
        if (!e || !e.id || !(e.stars > 0)) continue;
        const cur = journal.entries[e.id];
        if (!cur) { added.push(e.id); journal.entries[e.id] = { ...e }; }
        else if (e.q > cur.q) { improved.push(e.id); journal.entries[e.id] = { ...cur, ...e, stars: Math.max(cur.stars, e.stars) }; }
    }
    try { (storage || globalThis.localStorage).setItem(KEY, JSON.stringify(journal)); } catch (e) { /* storage unavailable */ }
    return { journal, added, improved };
}

// entries of one level, in a stable order
export const journalFor = (journal, level) => Object.values(journal.entries).filter((e) => e.level === level).sort((a, b) => (a.time || 0) - (b.time || 0));
