// Adds new structure IDs to published-ids.json. IDs are never taken off the list,
// so the content check can catch one that was removed or renamed by mistake.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const recorded = read('published-ids.json');
const current = [
  ...read('public/data/structures.json').structures,
  ...readdirSync('lectures')
    .filter((name) => name.endsWith('.json'))
    .flatMap((name) => read(`lectures/${name}`).add_structures ?? []),
].map((structure) => structure.id);
const added = [...new Set(current)].filter((id) => !recorded.includes(id));

writeFileSync('published-ids.json', `${JSON.stringify([...recorded, ...added], null, 1)}\n`);
console.log(added.length ? `Recorded: ${added.join(', ')}` : 'Nothing new to record.');
