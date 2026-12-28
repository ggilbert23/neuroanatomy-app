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
  url: string;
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
}

export interface MeshInfo {
  id: string;
  side: Side;
  pack: string;
  source: string;
  quality: 'good' | 'approx';
  note: string;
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
}

export interface ClinicalFile {
  meta?: { version?: string; date?: string };
  sources: Record<string, Source>;
  entries: Record<string, ClinicalEntry>;
}
