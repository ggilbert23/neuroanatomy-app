# Adding lecture material

For whoever updates the app from the owner's course folder. No viewer code changes are needed: each lecture is one data file, and the app picks it up by itself.

## Rules

- **This repository is public.** Never commit slides, handouts, recordings, images, screenshots or copied sentences. Read the lecture, then write each fact in your own words. Do not name the school, the lecturer or classmates.
- **IDs never change.** Do not rename or remove an ID, even if the lecture uses another name. Add the lecture's name as a synonym.
- **Do not edit `public/data/`.** Those files are refreshed from the project files, and lecture files are laid over them.
- **Do not guess.** If a slide is unclear or disagrees with the existing text, leave the text as it is and tell the owner.
- **Do not invent anatomy.** A structure without a 3D model can point to the larger structure it sits in, or have no highlight.

## Steps

1. Read the lecture. List every structure, function, blood supply and clinical correlate it teaches.
2. Search `public/data/structures.json` for each structure by name and by synonym. Most will already exist.
3. Read the existing text for those IDs in `public/data/clinical_content.json`. Note only what the lecture adds or contradicts.
4. Create `lectures/<id>.json` in the format below. The file name must match its `id`.
5. If you added structures, run `npm run record-ids`.
6. Run `npm run check`. It lists every broken or duplicate entry in plain words. Fix them all.
7. Run `npm run build`. It runs all tests first and stops if anything fails.
8. Open a pull request. In it, list what was added, what was changed (old and new wording), and what disagreed with the lecture.
9. Update the hosted viewer. The steps are in the project files, in `viewer/UPDATING.md`.

## File format

Only `id`, `title` and `week` are required, plus at least one of `covers`, `update` or `add_structures`.

```json
{
  "id": "w03-example-lecture",
  "title": "Example lecture",
  "week": 3,
  "covers": ["existing_id_taught_without_changes"],
  "update": {
    "existing_id": {
      "notes": ["A point from the lecture that the entry does not have yet."],
      "add_synonyms": ["name used in class"],
      "add_correlates": [
        { "title": "Syndrome name", "signs": "What the patient shows.", "side": "Same side" }
      ],
      "function": "Replaces the existing function text.",
      "blood_supply": "Replaces the existing blood supply text.",
      "priority": "step1_core"
    }
  },
  "add_structures": [
    {
      "id": "new_structure_id",
      "name": "New structure",
      "synonyms": [],
      "region": "A region already used in structures.json",
      "parent": "existing_parent_id",
      "kind": "solid",
      "sides": "left_and_right",
      "priority": "course_detail",
      "show_in": "existing_id_with_a_3d_model",
      "function": "What it does.",
      "blood_supply": "What supplies it.",
      "correlates": []
    }
  ]
}
```

| Field | Use it for |
|---|---|
| `covers` | Structures the lecture teaches that need no change. This is what makes the lecture filter and lecture quiz work, so be complete. |
| `notes` | New points. Prefer this over replacing text. They appear under "From your lectures". |
| `function`, `blood_supply` | Replacing text that the lecture shows to be wrong or too thin. Only one lecture can replace a given text. |
| `show_in` | The one modeled structure a new structure sits in. The app says it is not modeled on its own. |
| `show` | A list of modeled structures that together show it, instead of `show_in`. Leave both out if nothing fits. |

Everything from a lecture is credited to it automatically in the app, by week and title. Text is plain, without HTML or Markdown, and at most 700 characters per field.

## New 3D models

A new model is a bigger job than a lecture update. It needs an openly licensed source, a `.glb` file in the project's `models/` folder, an entry in `models/manifest.json`, and a credit in `CREDITS.md` and `src/components/CreditsDialog.tsx`. Then run `npm run sync`.
