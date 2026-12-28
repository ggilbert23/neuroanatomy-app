// Copies the structure list, 3D models and clinical text from the project's
// shared folder into this app. Run: npm run sync -- /path/to/project-files
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const source = process.argv[2] ?? '/mnt/project-files';
const files = [
  ['curriculum/structures.json', 'public/data/structures.json'],
  ['models/manifest.json', 'public/data/models.json'],
  ['content/clinical_content.json', 'public/data/clinical_content.json'],
  ...readdirSync(join(source, 'models'))
    .filter((name) => name.endsWith('.glb'))
    .map((name) => [`models/${name}`, `public/models/${name}`]),
];

for (const [from, to] of files) {
  const path = join(source, from);
  if (!existsSync(path)) {
    console.warn(`Skipped, not found: ${from}`);
    continue;
  }
  cpSync(path, to);
  console.log(`Copied ${from}`);
}
