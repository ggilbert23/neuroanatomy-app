# Neuroanatomy viewer

A clickable 3D brain, brainstem and spinal cord. Click or search for a structure to see its name, function and clinical correlates.

For learning only, not for clinical use. Checked by AI against published sources, not by a clinician. Items marked "Not confirmed" still need checking.

## Run it on a Mac

You only do steps 1 to 3 once.

1. Install Node.js: go to [nodejs.org](https://nodejs.org), download the LTS version for macOS, and open the file.
2. On this GitHub page, click **Code**, then **Download ZIP**. Double-click the ZIP to unpack it.
3. Open the **Terminal** app. Type `cd ` (with a space after it), drag the unpacked folder into the window, and press Return. Then type `npm install` and press Return.
4. Type `npm run dev` and press Return. The app opens in your browser. To stop it, go back to Terminal and press Control-C.

Next time, open Terminal, do the `cd` part of step 3, then step 4.

## Using it

- Drag to rotate, scroll or pinch to zoom, right-drag to move.
- Click a structure to select it. Click the background to clear.
- **Dissect** (D) lets you click structures away one by one to see what is underneath. **Undo** brings back the last one, and **Put all back** restores everything.
- **Hide** (H), **Transparent** (T), **Isolate** (I) and **Undo** (U) act on the selected structure.
- **Fade the rest** makes everything else see-through. It turns on by itself when you pick from the list.
- **Slice** cuts the model in the axial, coronal or sagittal plane. Axial slices have shortcuts to spinal cord levels.
- **Trace a pathway** follows each of the 49 pathways neuron by neuron, including where it crosses. The line is a schematic, and pathways that are only partly confirmed say so.
- **Explore a lesion** shows where a classic lesion sits and which side of the body has which signs. It only uses syndromes that the accuracy review cleared, listed in `src/syndromes.json`. To place a newly cleared one, add it to `src/lesions.json`.
- **Quiz yourself** gives you ten questions: find a named structure, or name a highlighted one. It uses structure names only.
- **Layers** turns whole systems on or off. Arteries, veins, white matter tracts and dura start off.

"No model" in the list means there is no 3D shape for that entry. "Part of larger" means the highlight shows the bigger structure it belongs to.

## For whoever works on the code

- `public/data/` and `public/models/` hold the structure list, model index, clinical text and GLB files. They are copies: change the originals in the project files, then run `npm run sync` (for example, when new clinical text is ready).
- `npm run build:artifact` also adds the owner's flashcards if `private/anki_cards.json` exists. That folder is gitignored. Never commit it, and never share an artifact that contains it.
- To add course material, follow [docs/LECTURE_UPDATES.md](docs/LECTURE_UPDATES.md). It needs no code changes.
- `src/atlas.ts` joins the data files. `src/viewState.ts` decides what every mesh looks like. `src/viewer.ts` draws it. `src/quiz.ts` picks and scores quiz questions. `src/routes.json` orders the pieces of each traced pathway, `src/trace.ts` reads it and `src/routeGeometry.ts` lays the line along the models.
- `npm test` checks the data and the viewing tools. `npm run build` runs those checks, then writes the app to `dist/`.
- `npm run build:artifact` writes a copy to `dist-artifact/` for hosting as a Claude artifact.

## Credits

See [CREDITS.md](CREDITS.md). The models carry several licenses, including CC BY-SA 4.0 and one noncommercial piece (the inner ear). License texts are in `public/licenses/`.
