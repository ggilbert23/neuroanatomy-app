import { useEffect, useState } from 'react';
import { type Atlas, buildAtlas } from './atlas';
import { loadLectures } from './lectures';
import type { ClinicalFile, ModelFile, StructureFile } from './types';

async function getJson<T>(name: string): Promise<T> {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(`${name}.json: ${response.status}`);
  return response.json() as Promise<T>;
}

export function useAtlas(): { atlas: Atlas | null; failed: boolean } {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    Promise.all([
      getJson<StructureFile>('structures'),
      getJson<ModelFile>('models'),
      // The app still works as a 3D atlas if the clinical text is missing.
      getJson<ClinicalFile>('clinical_content').catch((): ClinicalFile => ({ sources: {}, entries: {} })),
    ])
      .then(
        ([list, models, clinical]) => current && setAtlas(buildAtlas(list, models, clinical, loadLectures())),
      )
      .catch((error) => {
        console.error(error);
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, []);
  return { atlas, failed };
}
