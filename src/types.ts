export type Side = 'left' | 'right' | 'midline';

export interface Structure {
  id: string;
  name: string;
  synonyms: string[];
  region: string;
  parent: string | null;
  kind: string;
  sides: 'left_and_right' | 'midline';
  priority: 'step1_core' | 'course_detail';
  mesh_names: string[];
  /** Lectures that teach it, filled in from the lecture files. */
  lectures?: string[];
  added_by?: string;
}

export interface TractNeuron {
  order: number;
  cell_body: string;
  location?: string;
  axon_course: string;
}

export interface TractDetail {
  id: string;
  carries: string;
  origin: string;
  neurons: TractNeuron[];
  decussation: { crosses: string; site: string | null; detail: string | null };
  termination: { text: string };
  side_relative_to_body: string | null;
  spinal_extent: string | null;
  sources: string[];
  uncertain: string[];
  source_check: string;
}

export interface CranialNerveDetail {
  id: string;
  number: string;
  function_types: string;
  motor_or_parasympathetic_nuclei: string[];
  sensory_nuclei: string[];
  brainstem_attachment: string;
  skull_exit: string;
}

export interface Source {
  title: string;
  /** Lectures have no web address. */
  url?: string;
  /** False when the writer could not open the page to check it. */
  opened?: boolean;
}

export interface StructureFile {
  meta: { version: string };
  sources: Record<string, Source>;
  structures: Structure[];
  tract_details: TractDetail[];
  cranial_nerve_details: CranialNerveDetail[];
  review_flags: { id: string; issue: string }[];
}

export type ModelStatus = 'own_model' | 'highlight_group' | 'inside_bigger_model' | 'missing';

export interface ModelEntry {
  status: ModelStatus;
  meshes?: string[];
  /** One ID for inside_bigger_model, a list of IDs for highlight_group. */
  show?: string | string[];
  message?: string;
  also_show?: string[];
  also_show_note?: string;
  /** Big layers and overlapping copies: shown only when picked, and see-through. */
  hide_by_default?: boolean;
}

export interface MeshInfo {
  id: string;
  side: Side;
  pack: string;
  source: string;
  /** schematic = a simple shape drawn from a description. */
  quality: 'good' | 'approx' | 'schematic';
  note: string;
  /** Web addresses the shape was drawn from. */
  sources?: string[];
}

export interface ModelFile {
  version: string;
  packs: Record<string, { file: string; licence: string; credit: string; meshes: number }>;
  structures: Record<string, ModelEntry>;
  meshes: Record<string, MeshInfo>;
}

export interface Correlate {
  title: string;
  signs: string;
  side?: string | null;
  sources?: string[];
}

export interface ClinicalEntry {
  function?: string;
  blood_supply?: string | null;
  correlates?: Correlate[];
  sources?: string[];
  unverified?: string[];
  /** Filled in from the lecture files. */
  lecture_notes?: { text: string; lecture: string }[];
  changed_by?: { function?: string; blood_supply?: string };
}

type LectureCorrelate = Pick<Correlate, 'title' | 'signs' | 'side'>;

/** One file in the lectures folder. See docs/LECTURE_UPDATES.md. */
export interface LectureFile {
  id: string;
  title: string;
  week: number;
  covers?: string[];
  add_structures?: (Omit<Structure, 'synonyms' | 'mesh_names' | 'lectures' | 'added_by'> & {
    synonyms?: string[];
    /** The one modeled structure it sits in. */
    show_in?: string;
    /** Modeled structures that together show it. */
    show?: string[];
    function: string;
    blood_supply?: string;
    correlates?: LectureCorrelate[];
  })[];
  update?: Record<
    string,
    {
      add_synonyms?: string[];
      priority?: Structure['priority'];
      function?: string;
      blood_supply?: string;
      add_correlates?: LectureCorrelate[];
      notes?: string[];
    }
  >;
}

export interface ClinicalFile {
  meta?: { version?: string; date?: string };
  sources: Record<string, Source>;
  entries: Record<string, ClinicalEntry>;
}
