import {
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';

const modelFiles = readdirSync('public/models');
const modelBytes = modelFiles.reduce((sum, name) => sum + statSync(`public/models/${name}`).size, 0);

/**
 * The owner's flashcards. They are gitignored and only ever go into the build
 * for their private artifact, never into the normal one.
 */
const ankiFile = 'private/anki_cards.json';

function privateCards(): Plugin {
  return {
    name: 'private-cards',
    closeBundle() {
      copyFileSync(ankiFile, 'dist-artifact/data/anki_cards.json');
    },
  };
}

/** Claude artifacts do not serve .glb files to a page, so that build ships each model as text in JSON. */
function modelsAsJson(): Plugin {
  return {
    name: 'models-as-json',
    closeBundle() {
      for (const name of modelFiles) {
        const glb = readFileSync(`public/models/${name}`).toString('base64');
        writeFileSync(`dist-artifact/models/${name}.json`, JSON.stringify({ glb }));
        rmSync(`dist-artifact/models/${name}`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const forArtifact = mode === 'artifact';
  const withCards = forArtifact && existsSync(ankiFile);
  return {
    // Relative paths, so the built app works from any folder or web address.
    base: './',
    plugins: [react(), forArtifact && modelsAsJson(), withCards && privateCards()],
    define: {
      // Lets the loading bar show real progress. Base64 text is a third larger.
      __MODEL_BYTES__: forArtifact ? Math.ceil((modelBytes * 4) / 3) : modelBytes,
      __MODELS_AS_JSON__: forArtifact,
      __HAS_ANKI__: withCards,
    },
    build: {
      chunkSizeWarningLimit: 1500,
      outDir: forArtifact ? 'dist-artifact' : 'dist',
    },
  };
});
