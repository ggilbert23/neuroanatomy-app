import { useEffect, useRef } from 'react';

const BY_SA = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const BY = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
const FREESURFER = { name: 'FreeSurfer Software License', url: './licenses/FreeSurfer.txt' };

// Keep in step with CREDITS.md, which the 3D model work maintains.
const CREDITS = [
  {
    part: 'Cranial nerves, vessels and brainstem',
    credit:
      'Z-Anatomy (z-anatomy.com), the libre 3D atlas of anatomy, built on BodyParts3D, © The Database Center for Life Science. Cranial nerves in Z-Anatomy are based on a University of Dundee model (CC BY 4.0). Brainstem fit by Open Neuroanatomy Atlas (Markus Polvivaara).',
    licenses: [BY_SA],
  },
  {
    part: 'Inner ear (cochlea and semicircular canals)',
    credit: 'Z-Anatomy, crediting a University of Dundee model. Noncommercial use only.',
    licenses: [{ name: 'CC BY-NC-SA 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' }],
  },
  {
    part: 'White matter tracts',
    credit:
      'HCP1065 atlas (Yeh 2022, Nature Communications 13:4933) and HCP842 atlas (Yeh et al. 2018, NeuroImage 178:57). Data were provided [in part] by the Human Connectome Project, WU-Minn Consortium (Principal Investigators: David Van Essen and Kamil Ugurbil; 1U54MH091657) funded by the 16 NIH Institutes and Centers that support the NIH Blueprint for Neuroscience Research; and by the McDonnell Center for Systems Neuroscience at Washington University.',
    licenses: [BY_SA, { name: 'HCP Open Access terms', url: './licenses/HCP-Data-Use-Terms.txt' }],
  },
  {
    part: 'Cerebral cortex',
    credit:
      'Destrieux (2010) and Desikan (2006) atlases, FreeSurfer, on the ICBM 152 2009c brain. Meshes prepared by Planum (Joshua Duquette).',
    licenses: [FREESURFER],
  },
  {
    part: 'Deep brain and cerebellum',
    credit:
      'NextBrain (Casamitjana et al. 2025, Nature 648:678), FreeSurfer and CerebNet, on the ICBM 152 2009c brain. Meshes prepared by Planum (Joshua Duquette).',
    licenses: [FREESURFER, { ...BY, name: 'CerebNet: CC BY 4.0' }],
  },
  {
    part: 'Spinal cord',
    credit:
      'PAM50 (De Leener 2018; Lévy 2015; Frostell 2016), Spinal Cord Toolbox, © 2014 École Polytechnique, Université de Montréal.',
    licenses: [{ name: 'MIT', url: './licenses/PAM50_MIT.txt' }],
  },
  {
    part: 'Arousal nuclei',
    credit:
      'Harvard Ascending Arousal Network Atlas 2.0 (Edlow and Kinney 2023, doi:10.5061/dryad.zw3r228d2).',
    licenses: [{ name: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' }],
  },
  {
    part: 'Substantia nigra parts',
    credit: 'CIT168 subcortical atlas (Pauli, Nili and Tyszka 2018, Scientific Data 5:180063).',
    licenses: [BY],
  },
  {
    part: 'Small arteries and other extra pieces',
    credit:
      'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.',
    licenses: [{ ...BY, url: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html' }],
  },
  {
    part: 'Schematic shapes, fluid spaces and watershed zones',
    credit:
      'Simple shapes made for this project from cited descriptions, listed with each structure. Fluid spaces, falx, tentorium and midline veins drawn on the ICBM 152 2009c template (Fonov et al. 2011), © 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University. Watershed zones from the Arterial Atlas (Liu et al. 2023, Scientific Data). Olfactory epithelium cut from Z-Anatomy.',
    licenses: [BY_SA, { name: 'MNI template license', url: './licenses/MNI_template.txt' }],
  },
  {
    part: 'Structure identifiers',
    credit: 'UBERON anatomy ontology.',
    licenses: [{ name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' }],
  },
];

export function CreditsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="credits-title">
      <header>
        <h2 id="credits-title">Credits and licenses</h2>
        <button className="close" onClick={onClose}>
          Close
        </button>
      </header>
      <p>
        For learning only, not for clinical use. Every model was changed from the original: simplified,
        renamed, moved into one shared position, and in places merged or split. Colors are chosen for this
        app.
      </p>
      <dl>
        {CREDITS.map(({ part, credit, licenses }) => (
          <div key={part}>
            <dt>{part}</dt>
            <dd>
              {credit}{' '}
              {licenses.map((license) => (
                <a key={license.name} href={license.url} target="_blank" rel="noreferrer">
                  {license.name}
                </a>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}
