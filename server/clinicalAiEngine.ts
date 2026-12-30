import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  buildLiveHospitalKnowledgeSnapshot,
  matchBasicPatientFaq,
} from './hospitalLiveKnowledge.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLINICAL_MODEL_PATH = path.resolve(__dirname, '..', 'hospital_python', 'trained_clinical_model.json');

export const MANDATORY_DOCTOR_CONSULT_NOTICE =
  'Important: AI can make mistakes — please consult a qualified doctor for an accurate medical evaluation.';

export type ConversationIntent =
  | 'Greeting'
  | 'General conversation'
  | 'Medical symptoms'
  | 'Medical diagnosis assistance'
  | 'Medicine-related question'
  | 'Disease information'
  | 'Health advice'
  | 'Mental and emotional support'
  | 'Medical emergency'
  | 'Follow-up question'
  | 'General knowledge'
  | 'Goodbye';

export type VoiceEmotionStyle =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'scared'
  | 'pain'
  | 'normal'
  | 'serious';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  intent?: ConversationIntent;
}

export interface ConversationMemoryState {
  activeTopic?: string;
  activeIntent?: ConversationIntent;
  symptoms: string[];
  duration?: string;
  severity?: string;
  frequency?: string;
  location?: string;
  associatedSymptoms: string[];
  existingConditions?: string;
  currentMedications?: string;
  age?: number;
  questionsAsked: string[];
}

export interface SymptomProfileInput {
  fever?: boolean;
  cough?: boolean;
  fatigue?: boolean;
  difficultyBreathing?: boolean;
  bloodPressure?: 'Low' | 'Normal' | 'High';
  cholesterol?: 'Low' | 'Normal' | 'High';
  age?: number;
  stressLevel?: number;
  moodScore?: number;
  visionConcern?: boolean;
  diabetesConcern?: boolean;
  smoker?: boolean;
  tumorConcern?: boolean;
}

export interface TrainedDiseaseEntry {
  disease: string;
  sample_count: number;
  positive_rate: number;
  avg_age: number;
  department_id: string;
  urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
  symptom_probs: {
    fever: number;
    cough: number;
    fatigue: number;
    difficulty_breathing: number;
    bp_high: number;
    bp_low: number;
    cholesterol_high: number;
  };
}

export interface TrainedMentalHealthEntry {
  diagnosis: string;
  sample_count: number;
  avg_symptom_severity: number;
  avg_stress_level: number;
  avg_mood_score: number;
  avg_sleep_quality: number;
  high_severity_share_pct: number;
  improved_outcome_pct: number;
  top_therapies: string[];
  top_medications: string[];
  common_emotional_states: string[];
  department_id: string;
}

export interface TrainedEyeCancerEntry {
  cancer_type: string;
  sample_count: number;
  avg_age: number;
  avg_survival_months: number;
  bilateral_pct: number;
  genetic_marker_pct: number;
  family_history_pct: number;
  stage_distribution: Record<string, number>;
  top_treatments: string[];
  outcome_distribution: Record<string, number>;
  recommended_department_id: string;
}

export interface TrainedClinicalArtifact {
  model_version: string;
  trained_at: string;
  total_unique_clinical_records: number;
  datasets_trained: number;
  disease_symptom_profiles: {
    deduplicated_records: number;
    unique_diseases: number;
    risk_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
    diseases: TrainedDiseaseEntry[];
  };
  mental_health_triage: {
    total_records: number;
    severity_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
    diagnoses: TrainedMentalHealthEntry[];
  };
  eye_cancer_oncology: {
    total_records: number;
    staging_urgency_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
    cancer_types: TrainedEyeCancerEntry[];
  };
  appointment_crowd: {
    total_records: number;
    quietest_hours: string[];
    peak_hours: string[];
  };
  cancer_diagnostics?: {
    total_records: number;
    malignant_count: number;
    benign_count: number;
    malignant_pct: number;
    malignancy_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
  };
  brain_stroke_risk?: {
    total_records: number;
    stroke_positive_count: number;
    overall_stroke_pct: number;
    hypertension_stroke_pct: number;
    heart_disease_stroke_pct: number;
    high_glucose_stroke_pct: number;
    senior_60_plus_stroke_pct: number;
    stroke_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
  };
  diabetes_clinical?: {
    total_records: number;
    early_readmission_30d_pct: number;
    any_readmission_pct: number;
    high_a1c_readmission_pct: number;
    high_glucose_readmission_pct: number;
    insulin_therapy_readmission_pct: number;
    prior_emergency_readmission_pct: number;
    top_specialties: string[];
    readmission_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
  };
  heart_disease_indicators?: {
    total_records: number;
    cardiac_positive_count: number;
    overall_cardiac_pct: number;
    high_bp_cardiac_pct: number;
    high_chol_cardiac_pct: number;
    both_bp_chol_cardiac_pct: number;
    diabetes_cardiac_pct: number;
    prior_stroke_cardiac_pct: number;
    cardiac_classifier: {
      engine: string;
      training_accuracy_pct: number;
      weights: number[];
    };
  };
}

export interface LiveDoctorMatch {
  doctor_id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  department_name: string;
  status: string;
  experience_years: number;
  consultation_fee: number;
  photo_url: string;
  estimated_wait_minutes: number;
  next_available_date: string;
  next_available_slots: string[];
}

export type ClinicalDatasetSource =
  | 'Disease & Symptom Profiles'
  | 'Mental Health Triage'
  | 'Ocular Oncology Clinical'
  | 'Cancer Tumor Morphology'
  | 'Brain Stroke Clinical'
  | 'Diabetes Clinical Encounters'
  | 'Heart Disease Indicators';

export interface ClinicalTriageResult {
  reply: string;
  detected_intent: ConversationIntent;
  voice_emotion: VoiceEmotionStyle;
  show_clinical_details: boolean;
  requires_follow_up?: boolean;
  updated_memory: ConversationMemoryState;
  urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
  risk_score_pct: number;
  critical_red_flags: string[];
  matched_conditions: Array<{
    name: string;
    source_dataset: ClinicalDatasetSource;
    confidence_pct: number;
    urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
    summary: string;
  }>;
  trained_dataset_insights: string[];
  recommended_department: {
    department_id: string;
    name: string;
    estimated_wait_minutes: number;
  } | null;
  recommended_doctors: LiveDoctorMatch[];
  model_summary: {
    total_unique_records: number;
    datasets_trained: number;
    trained_at: string;
    quietest_hours: string[];
  };
  powered_by: 'gemini' | 'trained-clinical-model';
  disclaimer: string;
}

// Single module-scope Gemini clients (never instantiated inside handlers)
const geminiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export type AiVoiceGender = 'female' | 'male';

let cachedArtifact: TrainedClinicalArtifact | null = null;
let diseaseByNameMap: Map<string, TrainedDiseaseEntry> | null = null;

interface NarrativeCacheEntry {
  reply: string;
  poweredBy: 'gemini' | 'trained-clinical-model';
  expiresAt: number;
}
const MAX_NARRATIVE_CACHE = 80;
const NARRATIVE_TTL_MS = 3 * 60 * 1000;
const narrativeCache = new Map<string, NarrativeCacheEntry>();

interface TtsCacheEntry {
  audioBase64: string;
  mimeType: string;
  spokenText: string;
  voiceGender: AiVoiceGender;
  emotion: VoiceEmotionStyle;
  voiceProfile: { rate: number; pitchOffset: number; label: string };
  expiresAt: number;
}
const MAX_TTS_CACHE = 40;
const TTS_TTL_MS = 10 * 60 * 1000;
const ttsAudioCache = new Map<string, TtsCacheEntry>();

export function clearClinicalAiNarrativeCache(): void {
  narrativeCache.clear();
  ttsAudioCache.clear();
}

export function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key) && !key.startsWith('MY_');
}

export function loadTrainedClinicalArtifact(): TrainedClinicalArtifact | null {
  if (cachedArtifact) return cachedArtifact;
  if (!fs.existsSync(CLINICAL_MODEL_PATH)) return null;
  try {
    const raw = fs.readFileSync(CLINICAL_MODEL_PATH, 'utf8');
    cachedArtifact = JSON.parse(raw) as TrainedClinicalArtifact;
    diseaseByNameMap = new Map<string, TrainedDiseaseEntry>();
    for (const d of cachedArtifact.disease_symptom_profiles?.diseases ?? []) {
      diseaseByNameMap.set(d.disease.toLowerCase(), d);
    }
    return cachedArtifact;
  } catch {
    return null;
  }
}

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-Math.min(z, 30)));
  const ez = Math.exp(Math.max(z, -30));
  return ez / (1 + ez);
}

// ---------------------------------------------------------------------------
// Voice STT & Typo Normalization
// ---------------------------------------------------------------------------
export function normalizeSpokenOrTypedText(raw: string): string {
  let s = raw.trim().toLowerCase();
  const replacements: Array<[RegExp, string]> = [
    [/\bhedake\b|\bheadake\b|\bhead ache\b|\bhed ache\b/g, 'headache'],
    [/\bbrethe\b/g, 'breathe'],
    [/\bbrething\b|\bbreatheing\b|\bbreth\b|\bbreating\b/g, 'breathing'],
    [/\bshortnes\b/g, 'shortness'],
    [/\bcant\b/g, "can't"],
    [/\bwhats\b/g, "what's"],
    [/\bhows\b/g, "how's"],
    [/\bim\b/g, "i'm"],
    [/\bhepl\b|\bhelpp\b|\bhlp\b|\bhlep\b/g, 'help'],
    [/\bwat\b|\bwht\b|\bwhay\b/g, 'what'],
    [/\bhw\b|\bhwo\b/g, 'how'],
    [/\byuo\b|\byu\b/g, 'you'],
    [/\bplz\b|\bpls\b|\bplese\b|\bpleas\b/g, 'please'],
    [/\bthnks\b|\bthanku\b|\btysm\b|\bthx\b|\bthnx\b|\btq\b/g, 'thank you'],
    [/\bokie\b|\bokey\b|\bokk\b/g, 'okay'],
    [/\bhelo\b|\bhelloo\b|\bhelllo\b|\bhlo\b|\bhiii\b|\bhii\b|\bheyy\b/g, 'hello'],
    [/\bgud\b/g, 'good'],
    [/\bmornng\b|\bmrng\b/g, 'morning'],
    [/\bevng\b/g, 'evening'],
    [/\bnyte\b|\bnite\b/g, 'night'],
    [/\bbyee\b|\bgoodby\b/g, 'goodbye'],
    [/\bsymtoms\b|\bsymtom\b|\bsymptomps\b|\bsymptons\b/g, 'symptoms'],
    [/\bdisese\b|\bdesease\b|\bdiseas\b/g, 'disease'],
    [/\bdoctr\b|\bdocter\b|\bdctr\b/g, 'doctor'],
    [/\bavalable\b|\bavailble\b|\bavilable\b/g, 'available'],
    [/\babt\b|\babaut\b/g, 'about'],
    [/\bhospitl\b|\bhosptal\b/g, 'hospital'],
    [/\btemprature\b|\btemparature\b/g, 'temperature'],
    [/\bsuger\b|\bsugr\b/g, 'sugar'],
    [/\bpresure\b|\bpressur\b/g, 'pressure'],
    [/\bparacetmol\b|\bparacetomal\b|\bparacetemol\b|\bparacitamol\b/g, 'paracetamol'],
    [/\bacetaminofen\b/g, 'acetaminophen'],
    [/\bibuprofin\b|\bibuprufen\b|\bibuprophen\b/g, 'ibuprofen'],
    [/\bsudenly\b|\bsuddenlly\b|\bsuden\b|\bsuddnly\b/g, 'suddenly'],
    [/\bgradualy\b|\bgraduallyy\b|\bgraduelly\b/g, 'gradually'],
    [/\bdirently\b|\bdrectly\b|\bdirecty\b/g, 'directly'],
    [/\bfeaver\b|\bfevr\b|\bfiver\b/g, 'fever'],
    [/\bcoff\b|\bcaugh\b|\bkough\b/g, 'cough'],
    [/\bpane\b/g, 'pain'],
    [/\bstomac\b|\btummy\b/g, 'stomach'],
    [/\bdiabities\b|\bdiabates\b|\bdiabtes\b/g, 'diabetes'],
    [/\bhypertention\b|\bhigh beepee\b|\bhigh bp\b/g, 'high blood pressure'],
    [/\bdizy\b|\bdizzines\b|\bdizzyness\b/g, 'dizziness'],
    [/\bsuiside\b/g, 'suicide'],
    [/\bsuisidal\b/g, 'suicidal'],
    [/\balergy\b/g, 'allergy'],
    [/\balergic\b|\ballargic\b/g, 'allergic'],
    [/\bdroping\b/g, 'drooping'],
    [/\bslured\b|\bslurd\b/g, 'slurred'],
    [/\bseizur\b|\bseisure\b|\bsiezure\b/g, 'seizure'],
    [/\bunconcious\b|\bunconsious\b/g, 'unconscious'],
    [/\bmedicin\b|\bmedicne\b/g, 'medicine'],
    [/\bdizzy\b/g, 'dizzy'],
    [/\bmigrane\b/g, 'migraine'],
    [/\basthama\b/g, 'asthma'],
    [/\bcomon cold\b|\bcolld\b|\bcoldd\b|\bkold\b/g, 'common cold'],
    [/\brunny\s*noze\b|\bruny nose\b|\brunning nose\b/g, 'runny nose'],
    [/\bstufy nose\b|\bstuffed nose\b|\bblocked nose\b/g, 'stuffy nose'],
    [/\bsnezing\b|\bsnezzing\b|\bsneez\b/g, 'sneezing'],
    [/\bsore throt\b|\bsore throth\b|\bthroth pain\b/g, 'sore throat'],
    [/\bbronkitis\b|\bbronchitus\b/g, 'bronchitis'],
    [/\bsinusitus\b|\bsinisitis\b/g, 'sinusitis'],
    [/\btonsilitis\b|\btonsillitus\b/g, 'tonsillitis'],
    [/\bconjuctivitis\b|\bpinkeye\b/g, 'conjunctivitis'],
    [/\bdiarhea\b|\bdiarrhoea\b|\bloose motions?\b/g, 'diarrhea'],
    [/\bacidity\b|\bgas trouble\b/g, 'acid reflux'],
    [/\bjaundis\b/g, 'jaundice'],
    [/\btyfoid\b/g, 'typhoid'],
    [/\bmaleria\b/g, 'malaria'],
    [/\bdengu\b/g, 'dengue'],
    [/\bpneumonea\b|\bnumonia\b/g, 'pneumonia'],
    [/\beczemaa\b/g, 'eczema'],
    [/\bpsorasis\b/g, 'psoriasis'],
    [/\bchikenpox\b|\bchicken pox\b/g, 'chickenpox'],
    [/\bvertgo\b|\bvartigo\b/g, 'vertigo'],
    [/\bsciatca\b|\bsiatica\b/g, 'sciatica'],
    [/\bchikungunia\b|\bchikangunya\b|\bchikungunaya\b/g, 'chikungunya'],
    [/\bthyriod\b|\bthroid\b/g, 'thyroid'],
    [/\bcholestrol\b|\bcolesterol\b/g, 'cholesterol'],
    [/\bvitamen\b|\bvitmin\b/g, 'vitamin'],
    [/\bmigrain\b/g, 'migraine'],
    [/\bbronchits\b/g, 'bronchitis'],
    [/\bringwrm\b|\bring worm\b/g, 'ringworm'],
    [/\bgallstones?\b|\bgall bladder stones?\b/g, 'gallstones'],
    [/\bappendecitis\b/g, 'appendicitis'],
    [/\bosteoporisis\b/g, 'osteoporosis'],
    [/\banaemia\b/g, 'anemia'],
    [/\bshingels\b/g, 'shingles'],
    [/\btooth ache\b/g, 'toothache'],
    [/\bbody pain\b|\bbody pains\b/g, 'body ache'],
    [/\bblood suger\b/g, 'blood sugar'],
    [/\bulser\b|\bpeptic ulser\b/g, 'ulcer'],
    [/\bheat stroke\b/g, 'heatstroke'],
    [/\bwhooping caugh\b|\bwhooping coff\b/g, 'whooping cough'],
    [/\balzheimers\b/g, "alzheimer's"],
    [/\bparkinsons\b/g, "parkinson's"],
    [/\b(?:jvara|jwara|bukhar|bukhaar|ಜ್ವರ|बुखार)\b/gi, 'fever'],
    [/\b(?:kemmu|khansi|khaansi|ಕೆಮ್ಮು|खांसी)\b/gi, 'cough'],
    [/\b(?:shita|sheeta|sardi|jukham|zukaam|ಶೀತ|जुकाम|सर्दी)\b/gi, 'common cold'],
    [/\b(?:tale novu|talenovu|sar dard|sir dard|ತಲೆನೋವು|सिर दर्द)\b/gi, 'headache'],
    [/\b(?:hotte novu|hottenovu|pet dard|ಹೊಟ್ಟೆ ನೋವು|पेट दर्द)\b/gi, 'stomach pain'],
    [/\b(?:usirata tondare|saans phoolna|ಉಸಿರಾಟ ತೊಂದರೆ|सांस फूलना)\b/gi, 'difficulty breathing'],
  ];
  for (const [pattern, target] of replacements) {
    s = s.replace(pattern, target);
  }
  return s.replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Module 3: Medical Safety & Emergency Detection (Zero False Negatives)
// ---------------------------------------------------------------------------
function isPureTextbookDefinitionQuery(norm: string): boolean {
  const isQuestionPrefix =
    /^(what is|what are|define|explain|tell me about|what causes|causes of|what does .* mean|how does .* happen|symptoms? of|signs? of)\b/.test(
      norm
    ) ||
    (/^[a-z0-9\s'-]{2,42}\s+(?:symptoms?|signs?)[?!.\s]*$/.test(norm) &&
      !/\b(chest pain|heart attack|stroke|seizure|unconscious|bleeding)\b/.test(norm));
  const hasPersonalOrActiveMarkers =
    /\b(i am|i'm|i have|ive|i feel|my |having|experiencing|right now|sudden|cannot|can't|won't wake|uncontrolled|bleeding heavily|help me|someone is|my dad|my mom|my child|my friend|collapsed|passed out|he has|she has)\b/.test(
      norm
    );
  return isQuestionPrefix && !hasPersonalOrActiveMarkers;
}

export function detectMedicalEmergencyFlags(rawText: string): string[] {
  const norm = normalizeSpokenOrTypedText(rawText);
  if (isPureTextbookDefinitionQuery(norm)) {
    return [];
  }

  const flags: string[] = [];

  if (
    /\b(chest pain|chest pressure|crushing chest|chest tightness|heart attack|myocardial|angina)\b/.test(norm) ||
    /\bchest\b.*\b(pain|tight|pressure|heavy|squeez|radiat)\b/.test(norm) ||
    /\b(left arm|jaw)\b.*\bpain\b.*\bchest\b/.test(norm)
  ) {
    flags.push('Possible acute cardiac emergency (chest pain, pressure, or tightness)');
  }

  if (
    /\b(can't breathe|cannot breathe|trouble breathing|severe breathing|difficulty breathing|gasping|choking|suffocating|anaphylaxis)\b/.test(
      norm
    ) ||
    (/\b(shortness of breath|breathless)\b/.test(norm) &&
      /\b(severe|rest|sudden|chest|dizzy|blue|cannot speak|can't talk|worst)\b/.test(norm))
  ) {
    flags.push('Severe breathing difficulty or airway distress');
  }

  if (
    /\b(face drooping|facial drooping|arm weakness|one side weak|weakness on one side|slurred speech|trouble speaking|cannot speak|can't speak)\b/.test(
      norm
    ) ||
    (/\bstroke\b/.test(norm) &&
      /\b(sign|symptom|sudden|weak|droop|slur|numb|suspected|having|think)\b/.test(norm))
  ) {
    flags.push('Acute neurological / possible stroke warning signs');
  }

  if (
    /\b(uncontrolled bleeding|heavy bleeding|won't stop bleeding|severe bleeding|coughing up blood|vomiting blood|bleeding heavily)\b/.test(
      norm
    )
  ) {
    flags.push('Severe or uncontrolled bleeding');
  }

  if (
    /\b(loss of consciousness|lost consciousness|unconscious|unresponsive|passed out|won't wake|not waking up)\b/.test(
      norm
    )
  ) {
    flags.push('Loss of consciousness or unresponsiveness');
  }

  if (/\b(seizure|seizures|convulsion|convulsions|fitting|epileptic fit)\b/.test(norm)) {
    flags.push('Active or recent seizure / convulsion');
  }

  if (
    /\b(severe allergic reaction|anaphylaxis|throat swelling|tongue swelling|lips swelling|swollen throat)\b/.test(
      norm
    )
  ) {
    flags.push('Possible severe allergic reaction (anaphylaxis / airway swelling)');
  }

  if (
    /\b(sudden severe confusion|suddenly confused|delirium|worst headache of my life|thunderclap headache|poisoning|overdose)\b/.test(
      norm
    )
  ) {
    flags.push('Acute confusion, overdose, or severe neurological emergency');
  }

  if (
    /\b(suicide|suicidal|kill myself|end my life|self-harm|self harm|hurt myself|want to die|don't want to live)\b/.test(
      norm
    )
  ) {
    flags.push('Immediate mental health safety crisis — urgent crisis care required');
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Module 1: Intent & Emotion Classification
// ---------------------------------------------------------------------------
const MEDICINE_REGEX =
  /\b(paracetamol|acetaminophen|ibuprofen|aspirin|metformin|insulin|amoxicillin|azithromycin|cetirizine|omeprazole|pantoprazole|atorvastatin|amlodipine|losartan|antibiotic|antibiotics|antacid|painkiller|pain reliever|medication|medicine|medicines|tablet|tablets|pill|pills|capsule|syrup|inhaler|dosage|dose|side effect|side effects|over-the-counter|otc|prescription|rx)\b/;

const DISEASE_NOUNS_REGEX =
  /\b(fever|viral fever|cold|common cold|head cold|dengue|malaria|typhoid|chikungunya|cholera|sepsis|diabetes|hypertension|hypotension|high blood pressure|low blood pressure|asthma|migraine|headache|cough|whooping cough|pertussis|pneumonia|bronchitis|sinusitis|sinus infection|sinus|tonsillitis|pharyngitis|strep throat|laryngitis|allergy|allergies|hay fever|allergic rhinitis|anaphylaxis|arthritis|osteoarthritis|rheumatoid arthritis|stroke|heart attack|heart disease|coronary|arrhythmia|palpitations|atrial fibrillation|dvt|deep vein thrombosis|varicose veins?|anemia|iron deficiency|vitamin d|vitamin b12|b12 deficiency|thyroid|hypothyroidism|hyperthyroidism|tuberculosis|tb|covid|coronavirus|influenza|flu|depression|anxiety|bipolar|schizophrenia|epilepsy|glaucoma|cataract|cataracts|dry eyes?|eye strain|stye|chalazion|retinoblastoma|melanoma|lymphoma|cancer|tumor|ulcer|peptic ulcer|stomach ulcer|gastric ulcer|mouth ulcers?|canker sores?|gastritis|gerd|acid reflux|gastroenteritis|food poisoning|ibs|irritable bowel|gallstones?|kidney stone|kidney stones|kidney disease|kidney infection|pyelonephritis|liver disease|fatty liver|cirrhosis|pancreatitis|appendicitis|cholecystitis|diverticulitis|hernia|cholesterol|hyperlipidemia|obesity|metabolic syndrome|pcod|pcos|polycystic ovary|endometriosis|dysmenorrhea|menstrual cramps|period pain|bph|enlarged prostate|prostate|jaundice|hepatitis|uti|urinary tract infection|eczema|dermatitis|psoriasis|acne|ringworm|fungal infection|tinea|athlete's foot|urticaria|hives|scabies|alopecia|hair fall|hair loss|gout|fibromyalgia|osteoporosis|sciatica|low back pain|lower back pain|slipped disc|herniated disc|cervical spondylosis|spondylosis|neck pain|sprain|muscle strain|plantar fasciitis|heel pain|carpal tunnel|scoliosis|parkinson's?|alzheimer's?|dementia|multiple sclerosis|sleep apnea|insomnia|dehydration|heatstroke|heat exhaustion|meningitis|measles|mumps|chickenpox|shingles|herpes zoster|hand foot and mouth|hfmd|rabies|tetanus|zika|ebola|hiv|aids|conjunctivitis|pink eye|otitis media|ear infection|vertigo|bppv|toothache|dental cavity|gingivitis|copd|hypoglycemia|low blood sugar|diarrhea|constipation|cystic fibrosis|hemophilia|hemorrhoids|piles|lupus|tourette)\b/;

const SYMPTOM_WORDS_REGEX =
  /\b(headache|fever|cough|fatigue|tired|tiredness|weakness|pain|ache|hurts|hurting|sore|dizzy|dizziness|vertigo|spinning|nausea|vomiting|diarrhea|constipation|rash|itch|itching|hives|swelling|swollen|blurry|blurred|vision|blind|floaters|dry eyes?|eye strain|red eye|stye|lump|mass|bleeding|cramp|cramps|feverish|chills|cold|flu|runny nose|stuffy nose|nasal congestion|sneezing|sore throat|hoarse|phlegm|mucus|wheezing|shortness of breath|breathless|breathing|palpitation|palpitations|numb|numbness|tingling|insomnia|can't sleep|stomach|throat|earache|ear pain|backache|back pain|neck pain|heel pain|toothache|mouth ulcer|chest|joint|knee|nauseous|sick|unwell|bloating|heartburn|acid reflux|watery eyes|hair fall|hair loss|burning urination|painful urination|frequent urination|excessive thirst)\b/;

const GREETING_PATTERNS = [
  /^(hi|hello|hey|namaste|good morning|good afternoon|good evening|greetings|hi there|hello there|hey there)[!.,?\s]*$/,
  /^(hi|hello|hey|good morning|good afternoon|good evening)[,!.\s]+(how are you|how are you doing|how's it going|how do you do|feeling great|great day|everyone|there|assistant|lifepulse|friend).*$/,
];

const GOODBYE_PATTERNS = [
  /^(bye|goodbye|bye bye|see you|see you later|see ya|take care|have a good day|have a nice day|talk later|talk to you later|good night|goodnight|signing off)[!.,?\s]*$/,
];

const GENERAL_CONV_PATTERNS = [
  /^(?:how are you|how are you doing|how are you today|how are you doing today|how's it going|how is it going|what's up|how do you do|how's your day|how is your day)[?!.,\s]*$/,
  /^(?:i am doing |i'm doing |i am |i'm |doing )?(?:fine|good|great|well|okay|ok|alright|not bad|pretty good|feeling good|feeling great)(?:\s+(?:thank you|thanks|and you|how about you))?[?!.,\s]*$/,
  /^(thank you|thanks|thanks a lot|thank you so much|much appreciated|appreciate it|great thanks|ok thanks|okay thank you|thanks for (?:your )?help|thank you for helping(?: me)?|you are (?:so )?helpful|very helpful)\b[!.,\s]*(that (?:really )?helped|so much|for helping|very much)?[!.,\s]*$/,
  /^(ok|okay|alright|got it|understood|sounds good|fine|cool|nice|great|awesome|sure|yes thanks|no problem|good job|well done|nice to meet you|nice talking to you|nothing much|just checking|just testing|testing|test|never mind|no worries|sorry)[!.,\s]*$/,
  /\b(how can you help|how could you help|how do you help|what can you help|what can you do|how do you work|how does this work|how does lifepulse work|can you help me|can you help|i need (?:your )?help|please help me|what do you do|what services do you (?:offer|provide)|who are you|what are you|what is your name|what's your name|tell me about yourself|introduce yourself|are you (?:a |an )?(?:ai|bot|robot|assistant|doctor|human|real)|who made you|who created you|tell me about lifepulse|what is lifepulse|can you hear me|do you understand me)\b/,
];

function hasActiveProfileFlags(profile?: SymptomProfileInput): boolean {
  if (!profile) return false;
  return Boolean(
    profile.fever ||
      profile.cough ||
      profile.fatigue ||
      profile.difficultyBreathing ||
      profile.visionConcern ||
      profile.diabetesConcern ||
      profile.smoker ||
      profile.tumorConcern ||
      profile.bloodPressure === 'High' ||
      profile.bloodPressure === 'Low' ||
      profile.cholesterol === 'High' ||
      (profile.stressLevel !== undefined && profile.stressLevel >= 7) ||
      (profile.moodScore !== undefined && profile.moodScore <= 4)
  );
}

function hasPreviousContext(history?: ConversationTurn[], memory?: Partial<ConversationMemoryState>): boolean {
  const hasUserHistory = Boolean(history && history.some((h) => h.role === 'user'));
  const hasTopicOrSymptoms = Boolean(
    memory?.activeTopic || (memory?.symptoms && memory.symptoms.length > 0) || (memory?.questionsAsked && memory.questionsAsked.length > 0)
  );
  return hasUserHistory || hasTopicOrSymptoms;
}

interface ConversationHistoryAnalysis {
  previousUserQuestions: string[];
  previousAssistantAnswers: string[];
  lastAssistantAnswer: string;
  lastAssistantQuestion: string;
  lastAssistantIntent?: ConversationIntent;
  answeredPairs: Array<{ assistantQuestion: string; userAnswer: string }>;
  isHistoryRecallQuery: boolean;
  isAnsweringLastQuestion: boolean;
  formattedTranscript: string;
  structuredSummary: string;
}

function extractLastQuestionFromText(text: string): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean.includes('?')) return '';
  const parts = clean.match(/[^.!?\n]*\?/g);
  if (!parts || parts.length === 0) return '';
  return parts[parts.length - 1].trim().slice(0, 260);
}

function summarizeAssistantTurn(text: string): string {
  const clean = String(text || '')
    .replace(/Important:\s*AI can make mistakes[\s\S]*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= 220) return clean;
  return `${clean.slice(0, 217).trim()}...`;
}

function isExplicitHistoryRecallQuery(norm: string): boolean {
  return /\b(what did i ask|my previous question|previous questions|earlier question|earlier questions|last question|what did you say|what did you answer|previous answer|previous answers|earlier answer|earlier reply|repeat (?:your|the) (?:last )?(?:answer|reply|message)|summari[sz]e (?:our|the|this) (?:chat|conversation|discussion)|recap (?:our|the|this)|analyze (?:my|our) (?:previous|earlier)|based on (?:my|our) (?:previous|earlier)|why did you ask|what have we (?:discussed|talked about)|remind me what)\b/.test(
    norm
  );
}

function analyzeConversationHistory(
  history: ConversationTurn[] | undefined,
  memory: ConversationMemoryState,
  currentQuery: string
): ConversationHistoryAnalysis {
  const turns = Array.isArray(history) ? history.filter((t) => t && t.text && t.text.trim()) : [];
  const norm = normalizeSpokenOrTypedText(currentQuery);

  const previousUserQuestions: string[] = [];
  const previousAssistantAnswers: string[] = [];
  const answeredPairs: Array<{ assistantQuestion: string; userAnswer: string }> = [];

  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    if (t.role === 'user') {
      previousUserQuestions.push(t.text.trim());
    } else if (t.role === 'assistant') {
      previousAssistantAnswers.push(summarizeAssistantTurn(t.text));
      const q = extractLastQuestionFromText(t.text);
      if (q && i + 1 < turns.length && turns[i + 1].role === 'user') {
        answeredPairs.push({
          assistantQuestion: q,
          userAnswer: turns[i + 1].text.trim().slice(0, 200),
        });
      }
    }
  }

  let lastAssistantTurn: ConversationTurn | undefined;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'assistant') {
      lastAssistantTurn = turns[i];
      break;
    }
  }

  const lastAssistantAnswer = lastAssistantTurn ? summarizeAssistantTurn(lastAssistantTurn.text) : '';
  const lastAssistantQuestion = lastAssistantTurn ? extractLastQuestionFromText(lastAssistantTurn.text) : '';
  const lastAssistantIntent = lastAssistantTurn?.intent;

  const isHistoryRecallQuery = isExplicitHistoryRecallQuery(norm);

  const looksLikeAnswerToPreviousQ =
    Boolean(lastAssistantQuestion) &&
    !isHistoryRecallQuery &&
    !GOODBYE_PATTERNS.some((re) => re.test(norm)) &&
    !GREETING_PATTERNS.some((re) => re.test(norm)) &&
    !/^(what is the capital|who invented|who is the|calculate|what is \d+)\b/.test(norm) &&
    (/^(yes|no|nope|yeah|yep|none|neither|nothing|not really|normal|healthy|adult|child|kid|me|myself|my \w+|i have|i am|i'm|i take|taking|no allergies|no medications|no conditions|no existing|since |for |about |\d+|mild|moderate|severe|both|sometimes|always|never|daily|weekly|getting |sudden|suddenly|gradual|gradually|slow|slowly|direct|directly|abrupt|abruptly|all at once|all of a sudden|over time|today|yesterday|tonight|this morning|last night|last week|just now|right now|a few|couple|sharp|dull|throbbing|burning|stabbing|aching|constant|intermittent|on and off|comes and goes|left|right|front|back|top|whole)/.test(
      norm
    ) ||
      norm.split(/\s+/).length <= 12);

  const formattedTranscript = turns
    .slice(-16)
    .map((t, idx) => `${idx + 1}. ${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text.trim().slice(0, 420)}`)
    .join('\n');

  const summaryLines: string[] = [];
  if (previousUserQuestions.length > 0) {
    summaryLines.push(
      `Previously asked user questions (${previousUserQuestions.length}): ${previousUserQuestions
        .slice(-6)
        .map((q, idx) => `Q${idx + 1}: "${q.slice(0, 140)}"`)
        .join(' | ')}`
    );
  }
  if (answeredPairs.length > 0) {
    summaryLines.push(
      `Previous Q&A follow-ups already answered: ${answeredPairs
        .slice(-4)
        .map((p) => `[AI asked: "${p.assistantQuestion.slice(0, 110)}" -> User answered: "${p.userAnswer.slice(0, 110)}"]`)
        .join(' | ')}`
    );
  }
  if (lastAssistantQuestion) {
    summaryLines.push(`Most recent assistant question pending answer: "${lastAssistantQuestion}"`);
  }
  if (lastAssistantAnswer) {
    summaryLines.push(`Summary of assistant's immediately previous answer: "${lastAssistantAnswer}"`);
  }
  if (memory.symptoms.length > 0) {
    summaryLines.push(`Accumulated symptoms: ${[...memory.symptoms, ...memory.associatedSymptoms].join(', ')}`);
  }
  if (memory.existingConditions) summaryLines.push(`Existing conditions reported: ${memory.existingConditions}`);
  if (memory.currentMedications) summaryLines.push(`Current medications reported: ${memory.currentMedications}`);

  return {
    previousUserQuestions,
    previousAssistantAnswers,
    lastAssistantAnswer,
    lastAssistantQuestion,
    lastAssistantIntent,
    answeredPairs,
    isHistoryRecallQuery,
    isAnsweringLastQuestion: looksLikeAnswerToPreviousQ,
    formattedTranscript,
    structuredSummary: summaryLines.join('\n'),
  };
}

function buildHistoryRecallReply(
  analysis: ConversationHistoryAnalysis,
  memory: ConversationMemoryState,
  normQuery: string,
  allDoctorNames: string[]
): string {
  if (analysis.previousUserQuestions.length === 0) {
    return "This is the start of our conversation, so you haven't asked any previous questions yet. Feel free to ask about symptoms, medications, diseases, doctors, or hospital services anytime!";
  }

  if (/\bwhy did you ask\b/.test(normQuery) && analysis.lastAssistantQuestion) {
    return sanitizeProseNoDoctorNames(
      `I asked "${analysis.lastAssistantQuestion}" because details such as duration, severity, existing health conditions, or current medications help me give safer, more relevant guidance tailored to what you shared earlier. You can answer briefly whenever you're ready, or ask another question.\n\n${MANDATORY_DOCTOR_CONSULT_NOTICE}`,
      allDoctorNames
    );
  }

  if (/\brepeat (?:your|the) (?:last )?(?:answer|reply|message)\b/.test(normQuery) && analysis.lastAssistantAnswer) {
    return sanitizeProseNoDoctorNames(
      `Here is a recap of my previous answer:\n\n${analysis.lastAssistantAnswer}${
        analysis.lastAssistantQuestion
          ? `\n\nPending question from my last reply: ${analysis.lastAssistantQuestion}`
          : ''
      }`,
      allDoctorNames
    );
  }

  const lines: string[] = ['Here is a clear summary analyzing your previous questions and my answers so far:'];
  lines.push(
    `\nPreviously asked questions (${analysis.previousUserQuestions.length}):\n${analysis.previousUserQuestions
      .slice(-6)
      .map((q, i) => `${i + 1}. "${q.slice(0, 160)}"`)
      .join('\n')}`
  );

  if (analysis.previousAssistantAnswers.length > 0) {
    lines.push(
      `\nKey points from my previous answers:\n${analysis.previousAssistantAnswers
        .slice(-4)
        .map((a, i) => `${i + 1}. ${a}`)
        .join('\n')}`
    );
  }

  if (analysis.answeredPairs.length > 0) {
    lines.push(
      `\nDetails gathered from your follow-up answers:\n${analysis.answeredPairs
        .slice(-4)
        .map((p) => `• Asked: "${p.assistantQuestion.slice(0, 100)}" → You answered: "${p.userAnswer.slice(0, 120)}"`)
        .join('\n')}`
    );
  }

  const rememberedParts: string[] = [];
  if (memory.symptoms.length > 0) rememberedParts.push(`symptoms (${memory.symptoms.join(', ')})`);
  if (memory.duration) rememberedParts.push(`duration (${memory.duration})`);
  if (memory.severity) rememberedParts.push(`severity (${memory.severity})`);
  if (memory.existingConditions) rememberedParts.push(`conditions (${memory.existingConditions})`);
  if (memory.currentMedications) rememberedParts.push(`medications (${memory.currentMedications})`);
  if (rememberedParts.length > 0) {
    lines.push(`\nKey health context tracked: ${rememberedParts.join(', ')}.`);
  }

  if (analysis.lastAssistantQuestion) {
    lines.push(
      `\nNext helpful step: If you'd like to continue, you can reply to my earlier question — "${analysis.lastAssistantQuestion}" — or ask a new question.`
    );
  } else {
    lines.push('\nWould you like me to go deeper on any of your earlier questions or check available specialists?');
  }

  const finalReply = lines.join('\n');
  return memory.symptoms.length > 0
    ? ensureConsultDoctorNoticeForClinical(sanitizeProseNoDoctorNames(finalReply, allDoctorNames))
    : sanitizeProseNoDoctorNames(finalReply, allDoctorNames);
}

function buildContextAcknowledgment(
  analysis: ConversationHistoryAnalysis,
  currentQuery: string,
  memory: ConversationMemoryState
): string | null {
  if (analysis.previousUserQuestions.length === 0) return null;

  const norm = normalizeSpokenOrTypedText(currentQuery);
  const parts: string[] = [];

  if (analysis.isAnsweringLastQuestion && analysis.lastAssistantQuestion) {
    const qLower = analysis.lastAssistantQuestion.toLowerCase();
    if (/condition|medication|medicine|prescription|allerg|liver|kidney|pregnant|blood pressure|diabetes/.test(qLower)) {
      if (/\b(no|none|nope|nothing|healthy|no allergies|no medications|no conditions|no existing)\b/.test(norm)) {
        parts.push(
          `Noted from your answer to my previous question ("${analysis.lastAssistantQuestion.slice(0, 120)}"): you reported no relevant conditions or daily medications.`
        );
      } else {
        parts.push(
          `Thank you for answering my previous question ("${analysis.lastAssistantQuestion.slice(0, 120)}"). Taking "${currentQuery.trim().slice(0, 120)}" into account alongside your earlier question is important for safe guidance — please double-check any drug interactions or condition-specific risks with your doctor.`
        );
      }
    } else if (/gradual|sudden|onset|how long|duration|when did|started|symptom|worse|better|adult or child|who is this/.test(qLower)) {
      const onsetNote = /\b(sudden|suddenly|abrupt|abruptly|directly|all at once|all of a sudden)\b/.test(norm)
        ? ` — noted as sudden onset${memory.activeTopic ? ` for your ${memory.activeTopic}` : ''}. Because sudden onset can sometimes need closer medical attention if severe or worsening, I've tailored the guidance below directly to that.`
        : /\b(gradual|gradually|slow|slowly|over time|built up)\b/.test(norm)
          ? ` — noted as gradual onset${memory.activeTopic ? ` for your ${memory.activeTopic}` : ''}. I've updated the guidance below directly for this pattern.`
          : `, I've updated the guidance below for ${memory.activeTopic || 'your current symptoms'}.`;
      parts.push(
        `Thank you for answering my previous question ("${analysis.lastAssistantQuestion.slice(0, 120)}") with "${currentQuery.trim().slice(0, 120)}"${onsetNote}`
      );
    } else {
      parts.push(
        `Building on my previous answer and your reply to "${analysis.lastAssistantQuestion.slice(0, 110)}":`
      );
    }
  } else if (memory.activeTopic && analysis.previousUserQuestions.length >= 1) {
    const prior = analysis.previousUserQuestions[analysis.previousUserQuestions.length - 1];
    if (prior && normalizeSpokenOrTypedText(prior) !== norm) {
      parts.push(
        `Following up on your earlier question ("${prior.slice(0, 100)}${prior.length > 100 ? '...' : ''}"):`
      );
    }
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

export function classifyIntent(params: {
  query: string;
  profile?: SymptomProfileInput;
  history?: ConversationTurn[];
  memory?: Partial<ConversationMemoryState>;
}): ConversationIntent {
  const norm = normalizeSpokenOrTypedText(params.query);
  const emergencyFlags = detectMedicalEmergencyFlags(params.query);
  if (emergencyFlags.length > 0) {
    return 'Medical emergency';
  }

  // Exact casual turns BEFORE anything else
  if (GOODBYE_PATTERNS.some((re) => re.test(norm))) {
    return 'Goodbye';
  }
  if (GREETING_PATTERNS.some((re) => re.test(norm))) {
    return 'Greeting';
  }
  if (GENERAL_CONV_PATTERNS.some((re) => re.test(norm))) {
    return 'General conversation';
  }

  // Profile flags explicitly submitted -> diagnosis assistance
  if (hasActiveProfileFlags(params.profile)) {
    return 'Medical diagnosis assistance';
  }

  const hasContext = hasPreviousContext(params.history, params.memory);

  if (!hasContext && /^(yes|no|nope|yeah|yep|maybe|not now)[?!.,\s]*$/.test(norm)) {
    return 'General conversation';
  }

  // Follow-up answers / continuations when prior context exists
  if (hasContext) {
    const lastAssistantMsg = [...(params.history || [])]
      .reverse()
      .find((t) => t.role === 'assistant');
    const lastAiAskedQuestion = Boolean(lastAssistantMsg && /\?/.test(lastAssistantMsg.text));

    const isShortFollowUpAnswer =
      /^(yes|no|nope|yeah|yep|not really|none|neither|it is |it's |mine is |the pain is |mild|moderate|severe|very severe|since |for |about |started |around |maybe |getting |worse|better|still |only |just |no other|nothing else|no fever|no vomiting|no allergies|no medications|no conditions|sudden|suddenly|gradual|gradually|slow|slowly|direct|directly|abrupt|abruptly|all at once|all of a sudden|over time|today|yesterday|tonight|this morning|last night|last week|just now|right now|a few|couple|sharp|dull|throbbing|burning|stabbing|aching|constant|continuous|intermittent|on and off|comes and goes|left|right|both|front|back|top|whole|\d+(\s*\/\s*10|\s+out of\s+10)?(\s+pain)?)/.test(
        norm
      ) ||
      /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(hour|hours|day|days|week|weeks|month|months)\b/.test(
        norm
      ) ||
      /^(what about|how about|and what if|should i|could it be|is it|how long|what tests|what treatment|how to prevent|tell me more|can i take anything|do i need|and |also |what else|anything else|compare|earlier|previously)/.test(
        norm
      ) ||
      (lastAiAskedQuestion &&
        /\b(sudden|suddenly|gradual|gradually|slow|slowly|direct|directly|abrupt|abruptly|all at once|all of a sudden|over time|yesterday|today|this morning|last night|just now|right now|mild|moderate|severe|i have|i take|i am taking|for myself|for my |adult|child|no known|allergic to|diabetes|hypertension|asthma|thyroid|liver|kidney|pregnant|blood thinner)\b/.test(
          norm
        ));

    const hasNewFullTopic =
      /^(what is the capital|who invented|who is the|calculate|what is \d+|hi|hello|bye|visiting hours?|how to pay|qr code|download|family doctor|campus guide|where is )/.test(norm);

    const isDirectShortReplyToAgentQuestion =
      lastAiAskedQuestion &&
      !hasNewFullTopic &&
      norm.split(/\s+/).length <= 8 &&
      !/\b(what|where|when|who|why|how)\b.*\?/.test(norm);

    if ((isShortFollowUpAnswer || isDirectShortReplyToAgentQuestion) && !hasNewFullTopic) {
      return 'Follow-up question';
    }
  }

  // Medicine-related question
  if (
    MEDICINE_REGEX.test(norm) &&
    !/\b(chest pain|difficulty breathing|severe bleeding)\b/.test(norm)
  ) {
    return 'Medicine-related question';
  }

  // Mental & emotional support
  const isEmotionalDistress =
    /\b(sad|depressed|hopeless|lonely|crying|overwhelmed|panic attack|severe anxiety|anxious|stressed out|scared|terrified|afraid|grief|heartbroken|burnout|burnt out|mentally exhausted)\b/.test(
      norm
    ) &&
    !/^(what is|explain|tell me about)\b/.test(norm);
  if (isEmotionalDistress) {
    return 'Mental and emotional support';
  }

  // Disease information (catch "symptoms of X", "X symptoms", "what is X", "tell me about X" BEFORE personal symptom capture)
  const hasPersonalSymptomPrefix =
    /\b(i have|i am having|i've got|i got|i feel|my |experiencing|suffering from)\b/.test(norm) &&
    !/\b(symptoms of|symptom of|what are the symptoms|tell me about)\b/.test(norm);

  const asksDiseaseSymptoms =
    !hasPersonalSymptomPrefix &&
    (/\b(symptoms? of|signs? of|what are (?:the )?symptoms|what is (?:the )?symptom|give me.*symptoms|tell me.*symptoms|show.*symptoms|list.*symptoms)\b/.test(
      norm
    ) ||
      /^[a-z0-9\s'-]{2,40}\s+symptoms?[?!.\s]*$/.test(norm));

  const isExplicitNonMedicalFact =
    /\b(capital of|prime minister|president|planet|solar system|photosynthesis|gravity|continent|ocean|population|currency|programming|javascript|python|math|history|geography|physics|chemistry|telephone|calculate|normal (?:blood pressure|bp|heart rate|pulse|body temperature|temperature|blood sugar|glucose)|emergency number|ambulance number)\b/.test(
      norm
    ) || /^\s*(?:what is )?\d+\s*[\+\-\*\/]\s*\d+/.test(norm);

  const isStandaloneDiseaseLookup =
    !hasPersonalSymptomPrefix &&
    !isExplicitNonMedicalFact &&
    !/\b(i|i'm|im|my|me|having|experiencing|feel|feeling|hurts|hurting|help|doctor|doctors|specialist|slots?|available|how to|tips)\b/.test(
      norm
    ) &&
    DISEASE_NOUNS_REGEX.test(norm) &&
    norm.split(' ').length <= 4;

  if (
    asksDiseaseSymptoms ||
    (!hasPersonalSymptomPrefix &&
      !isExplicitNonMedicalFact &&
      (/^(what is|what are|explain|tell me about|define|what causes|causes of|is .* contagious|how is .* diagnosed|how does .* affect)\b/.test(
        norm
      ) &&
        (DISEASE_NOUNS_REGEX.test(norm) ||
          SYMPTOM_WORDS_REGEX.test(norm) ||
          /\b(disease|condition|syndrome|disorder|infection|virus|bacteria|illness|blood pressure|cholesterol)\b/.test(
            norm
          )))) ||
    isStandaloneDiseaseLookup
  ) {
    return 'Disease information';
  }

  // Health advice (preventive / wellness / diet / sleep / fitness)
  if (
    (/\b(how to|tips for|tips to|best way to|how can i|recommend.*diet|healthy|nutrition|prevent|prevention|lower cholesterol|reduce stress|sleep better|better sleep|hydration|how much water|exercise|immunity|workout|diet for|lifestyle)\b/.test(
      norm
    ) &&
      !/\b(i have|i am having|hurts|bleeding|severe|fever|rash|lump)\b/.test(norm))
  ) {
    return 'Health advice';
  }

  // Medical diagnosis assistance (multi-symptom or diagnostic asking)
  const symptomMatchCount = (norm.match(new RegExp(SYMPTOM_WORDS_REGEX.source, 'g')) || []).length;
  const asksDiagnosis =
    /\b(what could this be|what could be wrong|could it be|possible cause|possible causes|diagnos|what do i have|do i have|check my symptoms|evaluate my symptoms|screening)\b/.test(
      norm
    );
  if (asksDiagnosis || symptomMatchCount >= 3) {
    return 'Medical diagnosis assistance';
  }

  // Medical symptoms (single or active symptoms, first-person discomfort)
  if (
    SYMPTOM_WORDS_REGEX.test(norm) ||
    /\b(i feel sick|don't feel well|not feeling well|feeling unwell|something is wrong|feeling awful|unwell|my body|throat hurts|ear hurts|toothache)\b/.test(
      norm
    )
  ) {
    return 'Medical symptoms';
  }

  // Ambiguous short health check or pronoun follow-up if context exists
  if (hasContext && /\b(it|that|this|they|symptom|pain|doctor|medicine)\b/.test(norm)) {
    return 'Follow-up question';
  }

  // General knowledge (explicit non-medical factual queries)
  if (
    /^(what is|who is|who was|who invented|when was|where is|how many|how far|how tall|how old|why is the sky|define|calculate|convert|\d+\s*[\+\-\*\/]\s*\d+)/.test(
      norm
    ) ||
    /\b(capital of|prime minister|president|planet|solar system|photosynthesis|gravity|continent|ocean|population|currency|programming|javascript|python|math|history|geography|physics|chemistry)\b/.test(
      norm
    )
  ) {
    return 'General knowledge';
  }

  // Vague/ambiguous single phrase without medical words -> General conversation or gentle clarification
  if (norm.split(' ').length <= 4 && !DISEASE_NOUNS_REGEX.test(norm)) {
    return 'General conversation';
  }

  return 'General knowledge';
}

export function detectVoiceEmotion(
  query: string,
  intent: ConversationIntent,
  criticalRedFlags: string[]
): VoiceEmotionStyle {
  const norm = normalizeSpokenOrTypedText(query);

  if (intent === 'Medical emergency' || criticalRedFlags.length > 0) {
    return 'serious';
  }
  if (
    /\b(angry|furious|frustrated|annoyed|useless|ridiculous|terrible|waste of time|stupid|mad at)\b/.test(norm)
  ) {
    return 'angry';
  }
  if (
    /\b(scared|afraid|terrified|worried|anxious|panic|panicking|nervous|frightened|freaking out)\b/.test(norm)
  ) {
    return 'scared';
  }
  if (
    /\b(sad|depressed|hopeless|crying|lonely|heartbroken|miserable|grief|overwhelmed|down)\b/.test(norm) ||
    intent === 'Mental and emotional support'
  ) {
    return 'sad';
  }
  if (
    /\b(pain|hurts|hurting|ache|headache|throbbing|agony|cramps|burning|stabbing|sore|8\/10|9\/10|10\/10|unbearable)\b/.test(
      norm
    )
  ) {
    return 'pain';
  }
  if (
    intent === 'Greeting' ||
    intent === 'Goodbye' ||
    /\b(happy|great|better|thank|thanks|awesome|wonderful|relieved|good news)\b/.test(norm)
  ) {
    return 'happy';
  }
  if (intent === 'Medical diagnosis assistance') {
    return 'serious';
  }
  return 'normal';
}

export function getVoiceProfileForEmotion(emotion: VoiceEmotionStyle): {
  ttsStyle: string;
  rate: number;
  pitchOffset: number;
  label: string;
} {
  switch (emotion) {
    case 'happy':
      return {
        ttsStyle: 'Warm, cheerful, natural, and welcoming conversational English healthcare tone',
        rate: 1.02,
        pitchOffset: 0.05,
        label: 'Warm & Friendly',
      };
    case 'sad':
      return {
        ttsStyle: 'Gentle, soft, empathetic, unhurried, and comforting conversational English tone',
        rate: 0.9,
        pitchOffset: -0.05,
        label: 'Gentle & Comforting',
      };
    case 'angry':
      return {
        ttsStyle: 'Calm, patient, respectful, steady, and de-escalating English tone',
        rate: 0.93,
        pitchOffset: -0.03,
        label: 'Calm & Steady',
      };
    case 'scared':
      return {
        ttsStyle: 'Calm, soothing, reassuring, steady, and clear English medical tone',
        rate: 0.91,
        pitchOffset: -0.02,
        label: 'Calm & Reassuring',
      };
    case 'pain':
      return {
        ttsStyle: 'Gentle, caring, concise, calm, and supportive English medical tone',
        rate: 0.92,
        pitchOffset: -0.03,
        label: 'Caring & Gentle',
      };
    case 'serious':
      return {
        ttsStyle: 'Calm, clear, firm, steady, and supportive urgent care English tone',
        rate: 0.95,
        pitchOffset: -0.04,
        label: 'Clear & Urgent',
      };
    case 'normal':
    default:
      return {
        ttsStyle: 'Natural, warm, clear conversational English healthcare assistant tone',
        rate: 0.98,
        pitchOffset: 0,
        label: 'Clear & Natural',
      };
  }
}

// ---------------------------------------------------------------------------
// Module 6: Conversation Memory & Clinical Entity Extraction
// ---------------------------------------------------------------------------
function extractSymptomsFromText(norm: string): string[] {
  const known: Array<[RegExp, string]> = [
    [/\bheadache\b/, 'headache'],
    [/\bmigraine\b/, 'migraine headache'],
    [/\bfever\b|\bfeverish\b/, 'fever'],
    [/\bcough\b/, 'cough'],
    [/\bfatigue\b|\btired\b|\btiredness\b|\bexhausted\b/, 'fatigue'],
    [/\bdizzy\b|\bdizziness\b|\blightheaded\b/, 'dizziness'],
    [/\bnausea\b|\bnauseous\b/, 'nausea'],
    [/\bvomiting\b|\bvomit\b/, 'vomiting'],
    [/\bdiarrhea\b/, 'diarrhea'],
    [/\bstomach pain\b|\bstomach hurts\b|\bstomach ache\b|\btummy pain\b|\babdominal pain\b/, 'stomach pain'],
    [/\bacid reflux\b|\bheartburn\b|\bgerd\b/, 'acid reflux'],
    [/\bback pain\b|\bbackache\b/, 'back pain'],
    [/\bjoint pain\b/, 'joint pain'],
    [/\bsore throat\b|\bthroat is sore\b|\bthroat hurts\b/, 'sore throat'],
    [/\bshortness of breath\b|\bbreathless\b/, 'shortness of breath'],
    [/\bdifficulty breathing\b|\btrouble breathing\b/, 'difficulty breathing'],
    [/\bchest pain\b/, 'chest pain'],
    [/\bchest tightness\b|\bchest feels tight\b/, 'chest tightness'],
    [/\brash\b/, 'skin rash'],
    [/\bitching\b|\bitchy\b|\bitch\b/, 'itching'],
    [/\bblurry vision\b|\bblurred vision\b/, 'blurry vision'],
    [/\beye pain\b|\beye irritation\b|\beye swelling\b/, 'eye irritation'],
    [/\blump\b/, 'lump'],
    [/\binsomnia\b|\bcan't sleep\b/, 'insomnia'],
    [/\banxiety\b/, 'anxiety'],
    [/\bpanic attack\b/, 'panic attack'],
    [/\bhigh blood pressure\b/, 'high blood pressure'],
    [/\bhigh blood sugar\b|\bexcessive thirst\b/, 'high blood sugar'],
    [/\bchills\b/, 'chills'],
    [/\bweakness\b/, 'weakness'],
    [/\bnumbness\b/, 'numbness'],
    [/\bbody ache\b|\bbody aches\b/, 'body ache'],
    [/\bcommon cold\b|\bcold\b/, 'common cold / nasal congestion'],
    [/\brunny nose\b/, 'runny nose'],
    [/\bstuffy nose\b|\bnasal congestion\b/, 'nasal congestion'],
    [/\bsneezing\b/, 'sneezing'],
    [/\bphlegm\b|\bmucus\b/, 'phlegm'],
    [/\bwheezing\b/, 'wheezing'],
    [/\bearache\b|\bear pain\b/, 'ear pain'],
    [/\bconstipation\b/, 'constipation'],
    [/\bbloating\b/, 'bloating'],
    [/\bwatery eyes\b/, 'watery eyes'],
    [/\bburning urination\b|\bpainful urination\b|\bfrequent urination\b/, 'urinary discomfort'],
    [/\bvertigo\b|\bspinning\b/, 'vertigo / spinning sensation'],
    [/\bneck pain\b|\bstiff neck\b/, 'neck pain'],
    [/\bsciatica\b|\bheel pain\b/, 'radiating or orthopedic pain'],
    [/\btoothache\b/, 'toothache'],
    [/\bmouth ulcer\b|\bcanker sore\b/, 'mouth ulcer'],
    [/\bpalpitation\b|\bpalpitations\b|\bfast heartbeat\b/, 'heart palpitations'],
    [/\btingling\b/, 'tingling'],
    [/\bhair fall\b|\bhair loss\b/, 'hair fall'],
    [/\bhoarse\b|\blost voice\b/, 'hoarse voice'],
    [/\bdry eyes?\b/, 'dry eyes'],
    [/\beye strain\b/, 'eye strain'],
    [/\bred eyes?\b/, 'red eye'],
    [/\bstye\b|\bchalazion\b/, 'eyelid bump / stye'],
    [/\bhives\b|\bringworm\b/, 'skin rash / hives'],
  ];
  const found: string[] = [];
  for (const [re, label] of known) {
    if (re.test(norm) && !found.includes(label)) found.push(label);
  }
  return found;
}

function extractDurationFromText(norm: string): string | undefined {
  const match =
    norm.match(
      /\b(since\s+(?:yesterday|today|this morning|last night|last week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d+\s+(?:day|days|week|weeks|hour|hours|month|months)))\b/
    ) ||
    norm.match(
      /\b((?:for|about|past|over)\s+(?:\d+|a few|two|three|four|five|six|seven|several)\s+(?:hour|hours|day|days|week|weeks|month|months))\b/
    ) ||
    norm.match(/\b(\d+\s+(?:hour|hours|day|days|week|weeks|month|months)(?:\s+ago)?)\b/) ||
    norm.match(/\b(started\s+(?:today|yesterday|this morning|last night|\d+\s+\w+\s+ago))\b/);
  return match?.[1]?.trim();
}

function extractSeverityFromText(norm: string): string | undefined {
  const scaleMatch = norm.match(/\b([1-9]|10)\s*(?:\/|out of)\s*10\b/);
  if (scaleMatch) return `${scaleMatch[1]}/10`;
  if (/\b(very severe|unbearable|extreme|excruciating)\b/.test(norm)) return 'severe';
  if (/\b(severe|intense|bad|terrible|strong|pretty bad)\b/.test(norm)) return 'severe';
  if (/\b(moderate|medium|somewhat bad|noticeable)\b/.test(norm)) return 'moderate';
  if (/\b(mild|slight|light|minor|a little)\b/.test(norm)) return 'mild';
  return undefined;
}

export function mergeConversationMemory(params: {
  query: string;
  intent: ConversationIntent;
  previous?: Partial<ConversationMemoryState>;
  history?: ConversationTurn[];
  profile?: SymptomProfileInput;
}): ConversationMemoryState {
  const norm = normalizeSpokenOrTypedText(params.query);
  const prev = params.previous;
  const resetForFreshTopic =
    params.intent === 'Greeting' ||
    params.intent === 'Goodbye';

  const base: ConversationMemoryState = resetForFreshTopic
    ? {
        symptoms: [],
        associatedSymptoms: [],
        questionsAsked: [],
      }
    : {
        activeTopic: prev?.activeTopic,
        activeIntent: prev?.activeIntent,
        symptoms: [...(prev?.symptoms ?? [])],
        duration: prev?.duration,
        severity: prev?.severity,
        frequency: prev?.frequency,
        location: prev?.location,
        associatedSymptoms: [...(prev?.associatedSymptoms ?? [])],
        existingConditions: prev?.existingConditions,
        currentMedications: prev?.currentMedications,
        age: params.profile?.age ?? prev?.age,
        questionsAsked: [...(prev?.questionsAsked ?? [])],
      };

  if (resetForFreshTopic) {
    base.activeIntent = params.intent;
    return base;
  }

  // Track previous assistant questions from history so we never re-ask answered questions
  if (Array.isArray(params.history)) {
    for (const turn of params.history) {
      if (turn.role === 'assistant') {
        const askedQ = extractLastQuestionFromText(turn.text);
        if (askedQ && !base.questionsAsked.includes(askedQ.slice(0, 120))) {
          base.questionsAsked.push(askedQ.slice(0, 120));
        }
        if (/when did it start|gradually or suddenly|how long/i.test(turn.text) && !base.questionsAsked.includes('duration')) {
          base.questionsAsked.push('duration');
        }
        if (/how severe|severity|mild, moderate, or severe|red[- ]flag/i.test(turn.text) && !base.questionsAsked.includes('severity_red_flags')) {
          base.questionsAsked.push('severity_red_flags');
        }
        if (/existing.*condition|daily medication|other medicine/i.test(turn.text) && !base.questionsAsked.includes('conditions_meds')) {
          base.questionsAsked.push('conditions_meds');
        }
      }
    }
  }

  const foundSymptoms = extractSymptomsFromText(norm);
  for (const s of foundSymptoms) {
    if (!base.symptoms.includes(s)) {
      if (base.symptoms.length === 0) base.symptoms.push(s);
      else if (!base.associatedSymptoms.includes(s)) base.associatedSymptoms.push(s);
    }
  }

  // Also backfill symptoms from earlier user turns if memory was empty
  if (base.symptoms.length === 0 && Array.isArray(params.history)) {
    for (const turn of params.history) {
      if (turn.role !== 'user') continue;
      const pastSymptoms = extractSymptomsFromText(normalizeSpokenOrTypedText(turn.text));
      for (const s of pastSymptoms) {
        if (!base.symptoms.includes(s)) {
          if (base.symptoms.length === 0) base.symptoms.push(s);
          else if (!base.associatedSymptoms.includes(s)) base.associatedSymptoms.push(s);
        }
      }
    }
  }

  // Add profile checkboxes into symptoms
  if (params.profile?.fever && !base.symptoms.includes('fever')) base.symptoms.push('fever');
  if (params.profile?.cough && !base.symptoms.includes('cough')) base.symptoms.push('cough');
  if (params.profile?.fatigue && !base.symptoms.includes('fatigue')) base.symptoms.push('fatigue');
  if (params.profile?.difficultyBreathing && !base.symptoms.includes('difficulty breathing')) {
    base.symptoms.push('difficulty breathing');
  }

  const dur = extractDurationFromText(norm);
  const onsetMatch = norm.match(/\b(suddenly|sudden|abruptly|abrupt|directly|all at once|all of a sudden|gradually|gradual|slowly|slow|over time|built up)\b/);
  const onsetLabel = onsetMatch
    ? /\b(sudden|suddenly|abrupt|abruptly|directly|all at once|all of a sudden)\b/.test(onsetMatch[1])
      ? 'sudden onset'
      : 'gradual onset'
    : null;

  if (dur && onsetLabel) {
    base.duration = `${dur} (${onsetLabel})`;
  } else if (dur) {
    if (base.duration && /onset/.test(base.duration) && !dur.includes('onset')) {
      const existingOnset = base.duration.match(/(sudden onset|gradual onset)/)?.[1];
      base.duration = existingOnset ? `${dur} (${existingOnset})` : dur;
    } else {
      base.duration = dur;
    }
  } else if (onsetLabel) {
    if (base.duration && !base.duration.includes(onsetLabel)) {
      base.duration = `${base.duration} (${onsetLabel})`;
    } else if (!base.duration) {
      base.duration = onsetLabel;
    }
  }

  const sev = extractSeverityFromText(norm);
  if (sev) base.severity = sev;

  if (/\b(constant|continuous|all day|non-stop|nonstop|intermittent|comes and goes|every day|daily|occasional)\b/.test(norm)) {
    const freqMatch = norm.match(/\b(constant|continuous|all day|intermittent|comes and goes|every day|daily|occasional)\b/);
    if (freqMatch) base.frequency = freqMatch[1];
  }

  if (/\b(no fever|no vomiting|no nausea|no vision|no other symptoms|none of those|no red flags)\b/.test(norm)) {
    if (!base.associatedSymptoms.includes('no red-flag symptoms reported')) {
      base.associatedSymptoms.push('no red-flag symptoms reported');
    }
  }

  const medMatch = norm.match(/\b(taking\s+[a-z0-9\s]+|on\s+(?:metformin|insulin|blood pressure medication|aspirin|blood thinner)|no medications|no other medicines|no daily medications)\b/);
  if (medMatch) base.currentMedications = medMatch[1];

  const condMatch = norm.match(/\b(history of\s+[a-z\s]+|i have\s+(?:diabetes|asthma|hypertension|high bp|thyroid|heart disease|ulcer|kidney|liver)|no existing conditions|no conditions|no medical conditions|none|no allergies)\b/);
  if (condMatch) base.existingConditions = condMatch[1];

  const ageMatch = norm.match(/\b(?:i am|i'm|age)\s*(\d{1,3})\b/);
  if (ageMatch && Number(ageMatch[1]) <= 120) base.age = Number(ageMatch[1]);

  // Update active topic cleanly
  if (base.symptoms.length > 0) {
    base.activeTopic = base.symptoms[0];
  } else if (params.intent === 'Disease information' || params.intent === 'Medicine-related question') {
    const topicMatch = norm.match(new RegExp(`${DISEASE_NOUNS_REGEX.source}|${MEDICINE_REGEX.source}`));
    if (topicMatch) base.activeTopic = topicMatch[0];
  }

  base.activeIntent = params.intent;
  return base;
}

// ---------------------------------------------------------------------------
// Signal Extraction & Clinical Dataset Scoring
// ---------------------------------------------------------------------------
function extractSignals(query: string, profile?: SymptomProfileInput) {
  const q = normalizeSpokenOrTypedText(query);

  const fever = profile?.fever ?? /\bfever\b|high temp|chills|pyrexia/.test(q);
  const cough = profile?.cough ?? /\bcough\b|phlegm|wheez|bronch|sore throat/.test(q);
  const fatigue = profile?.fatigue ?? /\bfatigue\b|tired|exhaust|weakness|letharg/.test(q);
  const difficultyBreathing =
    profile?.difficultyBreathing ??
    /breath|shortness of breath|can't breathe|cannot breathe|dyspnea|choking|asthma|suffocat|pneumothorax|chest tight/.test(q);

  const bpHigh =
    profile?.bloodPressure === 'High' ||
    /high blood pressure|high bp|hypertension|bp spike/.test(q);
  const bpLow =
    profile?.bloodPressure === 'Low' || /low blood pressure|low bp|hypotension|fainting/.test(q);
  const cholHigh =
    profile?.cholesterol === 'High' || /high cholesterol|cholesterol|lipid/.test(q);

  const isCardiacRedFlag =
    /chest pain|heart attack|myocardial|angina|crushing chest|left arm pain|chest tightness|cardiac/.test(q);
  const isNeuroRedFlag =
    /stroke|face droop|facial droop|slurred speech|seizure|unconscious|paralysis|sudden severe headache|thunderclap|brain tumor/.test(q);
  const isTraumaRedFlag =
    /heavy bleeding|uncontrolled bleeding|hemorrhage|severe trauma|anaphylaxis|poison|overdose|throat swelling/.test(q);
  const isMentalCrisis =
    /suicid|self-harm|self harm|end my life|kill myself|panic attack|panic disorder|severe anxiety|depress|bipolar|overwhelmed|can't sleep|hopeless|stress/.test(q) ||
    (profile?.stressLevel !== undefined && profile.stressLevel >= 7) ||
    (profile?.moodScore !== undefined && profile.moodScore <= 4);
  const isEyeOncologyOrVision =
    profile?.visionConcern === true ||
    /eye|vision|ocular|retinoblastoma|melanoma|lymphoma|blurry|blind|floaters|pupil|eye pain|eye tumor|eye cancer|cataract|glaucoma/.test(q);
  const isPediatric =
    (profile?.age !== undefined && profile.age < 18) ||
    /\bchild\b|\bbaby\b|\binfant\b|\btoddler\b|\bpediatric\b|\bkid\b/.test(q);
  const isOrtho =
    /bone|joint|knee|shoulder|spine|back pain|backache|sciatica|slipped disc|neck pain|spondylosis|heel pain|plantar|carpal tunnel|sprain|fracture|arthritis|osteoporosis|scoliosis/.test(q);
  const isDiabetes =
    profile?.diabetesConcern === true ||
    /diabet|blood sugar|glucose|a1c|insulin|metformin|ketoacidosis|hypoglycemia|hyperglycemia|excessive thirst/.test(q);
  const smoker = profile?.smoker === true || /\bsmok|cigarette|tobacco|vaping/.test(q);
  const isTumorOrCancer =
    profile?.tumorConcern === true ||
    /cancer|tumor|lump|mass|biopsy|malignant|benign|mammogram|breast|carcinoma|oncology/.test(q);
  const isStrokeConcern =
    isNeuroRedFlag ||
    /mini-stroke|tia|numbness|confusion|slurred|weakness one side|cerebrovascular/.test(q) ||
    (bpHigh && (profile?.age ?? 38) >= 55);
  const isHeartRiskConcern =
    isCardiacRedFlag ||
    bpHigh ||
    cholHigh ||
    /heart disease|heart attack|coronary|palpitation|arrhythmia|angina|chest tightness|cardiac/.test(q);
  const isPulmonary =
    /asthma|bronch|pneumon|copd|lung|wheez|respiratory|shortness of breath|whooping cough/.test(q);
  const isDermatology =
    /\brash\b|\bskin\b|eczema|psoriasis|acne|dermatit|hives|urticaria|ringworm|fungal|scabies|hair fall|hair loss|alopecia|\bitch/.test(q);
  const isGastro =
    /stomach|abdom|nausea|vomit|ulcer|gastri|liver|fatty liver|gallstone|pancreati|bowel|ibs|diarrhea|constipation|bloating|reflux|gerd|indigestion|hernia/.test(q);
  const isHeadacheOrNeuro =
    /headache|migraine|dizziness|dizzy|vertigo|tingling|parkinson|alzheimer|dementia|fibromyalgia/.test(q);
  const isColdOrUpperResp =
    /\b(cold|common cold|runny nose|stuffy nose|nasal congestion|sneezing|sore throat|sinus|sinusitis|tonsillitis|laryngitis|hoarse|allergic rhinitis|hay fever|allergy|flu|influenza|phlegm|viral fever|chikungunya|dengue|typhoid|malaria)\b/.test(q);
  const isEntOrEyeMinor =
    /\b(ear pain|earache|ear infection|otitis|pink eye|conjunctivitis|red eye|watery eyes|dry eyes?|stye|eye strain|toothache|mouth ulcer)\b/.test(q);
  const isUrinary =
    /\b(uti|urinary|burning urination|painful urination|frequent urination|kidney stone|kidney infection|prostate)\b/.test(q);

  return {
    fever,
    cough,
    fatigue,
    difficultyBreathing,
    bpHigh,
    bpLow,
    cholHigh,
    age: profile?.age ?? (isPediatric ? 8 : 38),
    stressLevel: profile?.stressLevel,
    moodScore: profile?.moodScore,
    isCardiacRedFlag,
    isNeuroRedFlag,
    isTraumaRedFlag,
    isMentalCrisis,
    isEyeOncologyOrVision,
    isPediatric,
    isOrtho,
    isDiabetes,
    smoker,
    isTumorOrCancer,
    isStrokeConcern,
    isHeartRiskConcern,
    isPulmonary,
    isDermatology,
    isGastro,
    isHeadacheOrNeuro,
    isColdOrUpperResp,
    isEntOrEyeMinor,
    isUrinary,
  };
}

// ---------------------------------------------------------------------------
// Strict Guardrails: NEVER allow doctor names or internal debug jargon in prose
// ---------------------------------------------------------------------------
function getAllDoctorNames(db: DatabaseSync): string[] {
  try {
    const rows = db.prepare('SELECT full_name FROM Doctors').all() as Array<{ full_name: string }>;
    return rows.map((r) => r.full_name).filter(Boolean);
  } catch {
    return [];
  }
}

export function sanitizeProseNoDoctorNames(text: string, doctorNames: string[]): string {
  let out = text.trim();

  // Strip any exact doctor full names or surname-with-Dr references from prose
  for (const fullName of doctorNames) {
    const escapedFull = fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escapedFull, 'gi'), 'an available specialist listed in the table below');

    const withoutDr = fullName.replace(/^Dr\.?\s+/i, '').trim();
    if (withoutDr.length >= 4) {
      const escapedPlain = withoutDr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(
        new RegExp(`(?:Dr\\.?\\s+)?${escapedPlain}`, 'gi'),
        'an available specialist listed in the table below'
      );
    }
  }

  // Catch any generic "Dr. First Last" if Gemini invents a name
  out = out.replace(/\bDr\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}/g, 'a qualified specialist (see table below)');

  // Strip accidental raw technical/DB leak phrases
  out = out.replace(/\b(SELECT|FROM|WHERE|JOIN)\s+[A-Za-z_]+/g, '');
  out = out.replace(/risk_score_pct|matched_conditions|detected_intent/gi, '');

  return out.replace(/\s{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function ensureConsultDoctorNoticeForClinical(text: string): string {
  const cleaned = text.trim();
  const hasMistake = /mistake|error|inaccura|not a substitute/i.test(cleaned);
  const hasConsult =
    /consult.*doctor|speak.*doctor|see.*doctor|qualified doctor|qualified physician|medical professional|healthcare provider/i.test(
      cleaned
    );
  if (hasMistake && hasConsult) {
    return cleaned;
  }
  return `${cleaned}\n\n${MANDATORY_DOCTOR_CONSULT_NOTICE}`;
}

// ---------------------------------------------------------------------------
// Curated & 116-Disease Clinical Symptom Knowledge Lookup
// ---------------------------------------------------------------------------
interface DiseaseGuideEntry {
  keywords: RegExp;
  title: string;
  overview: string;
  symptoms: string;
  causes: string;
  whenToSeeDoctor: string;
}

const CURATED_DISEASE_KNOWLEDGE: DiseaseGuideEntry[] = [
  {
    keywords: /\bdengue\b/,
    title: 'Dengue Fever',
    overview:
      'Dengue is a mosquito-borne viral infection common in tropical and subtropical areas that causes high fever and flu-like illness.',
    symptoms:
      'Sudden high fever, severe headache, pain behind the eyes, intense muscle and joint pain ("breakbone fever"), nausea or vomiting, fatigue, and a flat red skin rash.',
    causes: 'Transmitted by the bite of an infected Aedes mosquito.',
    whenToSeeDoctor:
      'Seek medical care promptly for blood/platelet monitoring, and go to emergency care (112/108) immediately if warning signs appear: severe abdominal pain, persistent vomiting, bleeding gums or nose, blood in vomit/stool, or extreme drowsiness.',
  },
  {
    keywords: /\bmalaria\b/,
    title: 'Malaria',
    overview:
      'Malaria is a serious mosquito-borne parasitic infection affecting red blood cells.',
    symptoms:
      'Cyclical high fever with intense chills and shivering followed by heavy sweating, headache, muscle aches, nausea, vomiting, diarrhea, and fatigue.',
    causes: 'Plasmodium parasites transmitted through the bite of infected Anopheles mosquitoes.',
    whenToSeeDoctor:
      'See a doctor immediately for a blood smear or rapid malaria test, as early treatment prevents severe complications like anemia or organ involvement.',
  },
  {
    keywords: /\btyphoid\b/,
    title: 'Typhoid Fever',
    overview:
      'Typhoid fever is a bacterial infection caused by Salmonella Typhi that affects the digestive tract and bloodstream.',
    symptoms:
      'Gradually rising sustained high fever, weakness, stomach pain, headache, loss of appetite, constipation or diarrhea, and occasionally faint rose-colored spots on the chest.',
    causes: 'Contaminated food or drinking water carrying Salmonella Typhi bacteria.',
    whenToSeeDoctor:
      'Consult a physician promptly for diagnostic blood/stool testing and prescribed antibiotics, and stay well hydrated.',
  },
  {
    keywords: /\bfever\b/,
    title: 'Fever',
    overview:
      'Fever is a temporary rise in body temperature—usually 100.4°F (38°C) or higher—often triggered by the immune system fighting an infection or inflammation.',
    symptoms:
      'Elevated body temperature, chills or shivering, sweating, headache, muscle or body aches, general weakness or fatigue, flushed skin, and loss of appetite.',
    causes:
      'Viral or bacterial infections (common cold, flu, dengue, typhoid, throat or urinary infections), heat exhaustion, or inflammatory conditions.',
    whenToSeeDoctor:
      'Consult a doctor if a fever exceeds 103°F (39.4°C), lasts longer than 3 days, occurs in an infant under 3 months, or is accompanied by severe headache, stiff neck, rash, confusion, chest pain, or trouble breathing.',
  },
  {
    keywords: /\bdiabetes\b|\bhyperglycemia\b/,
    title: 'Diabetes',
    overview:
      'Diabetes is a long-term metabolic condition where blood sugar (glucose) remains higher than normal because the body makes too little insulin or cannot use it effectively.',
    symptoms:
      'Frequent urination, excessive thirst, unexplained weight loss, increased hunger, blurred vision, slow-healing cuts, tingling in hands or feet, and persistent fatigue.',
    causes:
      'Autoimmune insulin deficiency (Type 1) or insulin resistance linked to genetics, diet, low activity, or excess weight (Type 2).',
    whenToSeeDoctor:
      'Consult a doctor for fasting glucose and HbA1c testing; seek urgent emergency care if you notice confusion, fruity breath, rapid breathing, or persistent vomiting.',
  },
  {
    keywords: /\bhypertension\b|\bhigh blood pressure\b/,
    title: 'Hypertension (High Blood Pressure)',
    overview:
      'Hypertension happens when the force of blood pushing against artery walls stays consistently elevated over time.',
    symptoms:
      'Often causes no obvious symptoms ("silent condition"), though very high readings may cause morning headaches, dizziness, nosebleeds, blurred vision, or chest discomfort.',
    causes:
      'Genetics, high sodium intake, chronic stress, kidney or hormonal conditions, obesity, and aging.',
    whenToSeeDoctor:
      'Monitor readings regularly with a doctor; call 112 immediately if blood pressure exceeds 180/120 mmHg with chest pain, shortness of breath, vision changes, or weakness.',
  },
  {
    keywords: /\basthma\b/,
    title: 'Asthma',
    overview:
      'Asthma is a chronic condition in which the airways become inflamed, swollen, and narrowed, making breathing harder.',
    symptoms:
      'Shortness of breath, whistling or wheezing sound when exhaling, chest tightness or pain, and coughing (especially at night or early morning).',
    causes:
      'Allergens (dust, pollen, pet dander), cold air, exercise, smoke, air pollution, or viral respiratory infections.',
    whenToSeeDoctor:
      'Work with a doctor on a controller/reliever inhaler plan; seek emergency care (112) if wheezing worsens rapidly or speaking in full sentences becomes difficult.',
  },
  {
    keywords: /\bmigraine\b/,
    title: 'Migraine',
    overview:
      'A migraine is a neurological headache disorder causing recurring attacks of moderate-to-severe head pain.',
    symptoms:
      'Throbbing or pulsing pain (often on one side of the head), nausea or vomiting, sensitivity to light, sound, or smells, and sometimes visual aura (flashes or blind spots).',
    causes:
      'Genetic sensitivity triggered by stress, sleep changes, dehydration, skipped meals, hormonal shifts, or bright lights.',
    whenToSeeDoctor:
      'Consult a doctor if migraines are frequent or disabling; seek emergency care for a sudden "thunderclap" headache, fever with stiff neck, or slurred speech.',
  },
  {
    keywords: /\bstroke\b/,
    title: 'Stroke',
    overview:
      'A stroke happens when blood flow to part of the brain is blocked or a blood vessel ruptures, depriving brain cells of oxygen.',
    symptoms:
      'Remember FAST: Face drooping on one side, Arm or leg weakness/numbness (especially one-sided), Speech difficulty or slurring, sudden vision trouble, loss of balance, or sudden severe headache.',
    causes: 'Blood clots, narrowed arteries, high blood pressure, atrial fibrillation, or ruptured brain vessels.',
    whenToSeeDoctor:
      'A stroke is an immediate medical emergency—call 112 or 108 right away because every minute matters.',
  },
  {
    keywords: /\bpneumonia\b/,
    title: 'Pneumonia',
    overview:
      'Pneumonia is an infection that inflames the air sacs (alveoli) in one or both lungs, which may fill with fluid or pus.',
    symptoms:
      'Cough (often with yellow, green, or bloody mucus), fever with sweating and chills, shortness of breath, sharp chest pain when breathing or coughing, and fatigue.',
    causes: 'Bacterial, viral, or fungal respiratory infections.',
    whenToSeeDoctor:
      'See a doctor promptly for lung examination or chest X-ray, and seek urgent care if breathing is labored, lips turn bluish, or fever stays high.',
  },
  {
    keywords: /\btuberculosis\b|\btb\b/,
    title: 'Tuberculosis (TB)',
    overview:
      'Tuberculosis is an infectious bacterial disease (Mycobacterium tuberculosis) that most commonly affects the lungs.',
    symptoms:
      'Persistent cough lasting 3 weeks or more, coughing up blood or sputum, chest pain, unintentional weight loss, night sweats, fever, and fatigue.',
    causes: 'Airborne spread of Mycobacterium tuberculosis bacteria from close prolonged contact.',
    whenToSeeDoctor:
      'Consult a doctor promptly for sputum testing and chest imaging, as a full prescribed antibiotic course cures TB safely.',
  },
  {
    keywords: /\bcommon cold\b|\bhead cold\b|\bcold\b|\brunny nose\b|\bstuffy nose\b/,
    title: 'Common Cold',
    overview:
      'The common cold is a mild, contagious viral infection of the nose, sinuses, and upper throat.',
    symptoms:
      'Runny or stuffy (blocked) nose, frequent sneezing, sore or scratchy throat, mild dry or wet cough, watery eyes, mild headache or body aches, fatigue, and occasionally a low-grade fever.',
    causes: 'Rhinoviruses and other common upper respiratory viruses spread through airborne droplets or contaminated surfaces.',
    whenToSeeDoctor:
      'Most colds clear in 7–10 days with rest, warm fluids, and saline nasal rinses; consult a doctor if symptoms worsen after 10 days, high fever develops, ear/sinus pain intensifies, or breathing feels tight.',
  },
  {
    keywords: /\binfluenza\b|\bflu\b/,
    title: 'Influenza (Flu)',
    overview:
      'Influenza is a contagious viral respiratory illness affecting the nose, throat, and sometimes lungs.',
    symptoms:
      'Sudden high fever, chills, sore throat, dry cough, body and muscle aches, headache, nasal congestion, and marked exhaustion.',
    causes: 'Influenza A or B viruses spread through respiratory droplets.',
    whenToSeeDoctor:
      'Consult a doctor early if you are older, pregnant, or have asthma/heart disease; seek urgent care for breathing trouble or persistent chest pain.',
  },
  {
    keywords: /\bcovid\b|\bcoronavirus\b/,
    title: 'COVID-19',
    overview:
      'COVID-19 is a contagious respiratory illness caused by the SARS-CoV-2 coronavirus.',
    symptoms:
      'Fever or chills, dry cough, sore throat, fatigue, body aches, headache, nasal congestion, loss of taste or smell, nausea, and in some cases shortness of breath.',
    causes: 'SARS-CoV-2 viral transmission via airborne droplets and aerosols.',
    whenToSeeDoctor:
      'Seek urgent medical care if you develop trouble breathing, persistent chest pressure, confusion, or low oxygen saturation.',
  },
  {
    keywords: /\bthyroid\b|\bhypothyroidism\b|\bhyperthyroidism\b/,
    title: 'Thyroid Disorders (Hypo- / Hyperthyroidism)',
    overview:
      'Thyroid disorders occur when the butterfly-shaped thyroid gland in the neck makes too little hormone (hypothyroidism) or too much (hyperthyroidism).',
    symptoms:
      'Underactive (Hypothyroidism): fatigue, weight gain, cold sensitivity, dry skin, constipation, hair thinning. Overactive (Hyperthyroidism): unintended weight loss, rapid heartbeat, sweating, tremors, heat intolerance, anxiety.',
    causes: 'Autoimmune thyroid conditions, iodine imbalance, or thyroid nodules.',
    whenToSeeDoctor:
      'Ask a doctor for a simple TSH/T3/T4 blood panel if these symptoms persist.',
  },
  {
    keywords: /\banemia\b/,
    title: 'Anemia',
    overview:
      'Anemia develops when the body lacks enough healthy red blood cells or hemoglobin to carry adequate oxygen to tissues.',
    symptoms:
      'Ongoing tiredness and weakness, pale or yellowish skin, dizziness or lightheadedness, shortness of breath on mild exertion, cold hands and feet, and fast heartbeat.',
    causes: 'Iron, vitamin B12, or folate deficiency, chronic blood loss, or inherited blood conditions.',
    whenToSeeDoctor:
      'Consult a physician for a Complete Blood Count (CBC) and iron study before starting supplements.',
  },
  {
    keywords: /\buti\b|\burinary tract infection\b/,
    title: 'Urinary Tract Infection (UTI)',
    overview:
      'A UTI is a bacterial infection in any part of the urinary system—most commonly the bladder and urethra.',
    symptoms:
      'Burning or pain during urination, frequent urgent need to urinate, cloudy or strong-smelling urine, lower pelvic pressure, and occasionally blood-tinged urine.',
    causes: 'Bacteria (most often E. coli) entering the urinary tract.',
    whenToSeeDoctor:
      'See a doctor for a urine test and targeted antibiotics; seek urgent care if you develop fever, chills, nausea, or back/flank pain (possible kidney involvement).',
  },
  {
    keywords: /\bgastritis\b|\bacid reflux\b|\bgerd\b|\bulcer\b/,
    title: 'Gastritis / Acid Reflux (GERD)',
    overview:
      'Gastritis is stomach lining inflammation, while acid reflux (GERD) happens when stomach acid repeatedly flows back into the food pipe.',
    symptoms:
      'Burning chest or upper stomach discomfort (heartburn), sour regurgitation, bloating, nausea, early fullness after meals, and belching.',
    causes: 'Spicy or acidic meals, NSAID painkillers, H. pylori bacteria, stress, or lying down right after eating.',
    whenToSeeDoctor:
      'See a doctor if symptoms occur more than twice a week, and seek urgent care for black stools, vomiting blood, trouble swallowing, or chest pain.',
  },
  {
    keywords: /\bfood poisoning\b|\bgastroenteritis\b/,
    title: 'Gastroenteritis / Food Poisoning',
    overview:
      'Gastroenteritis is inflammation of the stomach and intestines, often caused by viruses or contaminated food.',
    symptoms:
      'Watery diarrhea, nausea, vomiting, stomach cramps, low-grade fever, headache, and fatigue.',
    causes: 'Norovirus, rotavirus, or bacteria such as Salmonella or E. coli in food or water.',
    whenToSeeDoctor:
      'Focus on oral rehydration fluids; consult a doctor if vomiting prevents keeping liquids down for 24 hours, stools contain blood, or dehydration signs appear.',
  },
  {
    keywords: /\bjaundice\b|\bhepatitis\b/,
    title: 'Jaundice / Hepatitis',
    overview:
      'Jaundice is yellowing of the skin and eyes caused by elevated bilirubin, often linked to liver inflammation (hepatitis) or bile duct blockage.',
    symptoms:
      'Yellowing of the whites of the eyes and skin, dark tea-colored urine, pale stools, upper right abdominal discomfort, nausea, loss of appetite, and fatigue.',
    causes: 'Viral hepatitis (A, B, C, E), gallstones, medications, or alcohol-related liver stress.',
    whenToSeeDoctor:
      'Always have jaundice evaluated promptly by a doctor for liver function tests and imaging.',
  },
  {
    keywords: /\bappendicitis\b/,
    title: 'Appendicitis',
    overview:
      'Appendicitis is sudden inflammation of the appendix, a small pouch attached to the large intestine.',
    symptoms:
      'Pain that often begins around the navel and shifts to the lower right abdomen, worsening with movement or coughing, along with nausea, vomiting, loss of appetite, and low fever.',
    causes: 'Blockage inside the appendix leading to swelling and bacterial overgrowth.',
    whenToSeeDoctor:
      'Appendicitis requires urgent medical evaluation—go to an Emergency Department promptly if lower-right abdominal pain escalates.',
  },
  {
    keywords: /\barthritis\b|\bosteoarthritis\b|\brheumatoid arthritis\b/,
    title: 'Arthritis',
    overview:
      'Arthritis refers to inflammation or wear-and-tear degeneration of one or more joints.',
    symptoms:
      'Joint pain, morning stiffness, swelling, warmth or redness around joints, and reduced range of motion.',
    causes: 'Cartilage wear over time (osteoarthritis), autoimmune inflammation (rheumatoid arthritis), or uric acid crystals (gout).',
    whenToSeeDoctor:
      'Consult a doctor or orthopedic/rheumatology specialist for joint evaluation and safe long-term management.',
  },
  {
    keywords: /\bheart disease\b|\bheart attack\b|\bcoronary\b/,
    title: 'Coronary / Heart Disease',
    overview:
      'Heart disease most often involves narrowing of the coronary arteries that supply oxygen-rich blood to the heart muscle.',
    symptoms:
      'Chest pressure, tightness, or squeezing (angina), shortness of breath, unusual fatigue, dizziness, and pain radiating to the left arm, neck, jaw, or back.',
    causes: 'Plaque buildup (cholesterol), high blood pressure, diabetes, smoking, and family history.',
    whenToSeeDoctor:
      'If active chest pain or shortness of breath occurs right now, call 112 / 108 immediately; otherwise schedule a cardiology checkup.',
  },
  {
    keywords: /\bheadache\b/,
    title: 'Headache',
    overview:
      'A headache is pain or discomfort in the head, scalp, or upper neck region and has many everyday and medical causes.',
    symptoms:
      'Dull aching or tightness across the forehead/temples (tension), throbbing one-sided pain with nausea/light sensitivity (migraine), or pressure around cheeks and brow (sinus).',
    causes: 'Stress, dehydration, lack of sleep, eye strain, sinus congestion, or migraine.',
    whenToSeeDoctor:
      'Consult a doctor if headaches become frequent; seek emergency care (112) for sudden worst-ever headache, fever with stiff neck, vision loss, or weakness.',
  },
  {
    keywords: /\bcough\b/,
    title: 'Cough',
    overview:
      'A cough is a protective airway reflex that clears mucus, irritants, or microbes from the throat and lungs.',
    symptoms:
      'Dry hacking cough or wet cough bringing up phlegm, throat tickle or soreness, chest tightness, and hoarseness.',
    causes: 'Viral upper respiratory colds, allergies/post-nasal drip, asthma, acid reflux, or bronchitis.',
    whenToSeeDoctor:
      'See a doctor if a cough lasts longer than 2–3 weeks, produces blood, or comes with high fever or shortness of breath.',
  },
  {
    keywords: /\ballergic rhinitis\b|\bhay fever\b|\ballergy\b|\ballergies\b/,
    title: 'Allergic Rhinitis (Allergies)',
    overview:
      'Allergic rhinitis occurs when the immune system overreacts to harmless airborne particles like pollen, dust mites, or pet dander.',
    symptoms:
      'Repeated sneezing, clear watery runny nose, nasal congestion, itchy eyes/nose/throat, watery red eyes, and post-nasal drip without high fever.',
    causes: 'Seasonal pollen, household dust mites, mold spores, or pet dander.',
    whenToSeeDoctor:
      'Consult a doctor if symptoms disturb sleep or daily work, or if wheezing develops; seek immediate emergency care (112) for tongue/throat swelling or trouble breathing.',
  },
  {
    keywords: /\bsinusitis\b|\bsinus infection\b|\bsinus\b/,
    title: 'Sinusitis (Sinus Infection)',
    overview:
      'Sinusitis is inflammation or swelling of the air-filled sinus cavities around the forehead, cheeks, and eyes.',
    symptoms:
      'Facial pressure or pain around the cheeks, forehead, or bridge of the nose, thick nasal congestion, headache that worsens when bending forward, reduced sense of smell, and cough from post-nasal drip.',
    causes: 'Follows a common cold, allergies, viral infection, or secondary bacterial growth in blocked sinuses.',
    whenToSeeDoctor:
      'See a doctor if facial pain and fever last more than 10 days, worsen after initial improvement, or cause swelling around the eyes or severe headache.',
  },
  {
    keywords: /\bbronchitis\b/,
    title: 'Bronchitis',
    overview:
      'Bronchitis is inflammation of the bronchial tubes that carry air to and from the lungs.',
    symptoms:
      'Persistent cough (often bringing up clear, yellow, or greenish mucus), chest soreness or mild tightness, fatigue, mild fever/chills, and slight wheezing.',
    causes: 'Usually viral infections following a cold or flu; chronic bronchitis is commonly linked to smoking or air pollutants.',
    whenToSeeDoctor:
      'Consult a physician if cough lasts beyond 3 weeks, fever rises above 100.4°F (38°C), mucus contains blood, or breathing becomes difficult.',
  },
  {
    keywords: /\btonsillitis\b|\bpharyngitis\b|\bsore throat\b/,
    title: 'Tonsillitis / Sore Throat',
    overview:
      'Tonsillitis is inflammation of the tonsils at the back of the throat, often alongside viral or bacterial throat infections.',
    symptoms:
      'Throat pain, painful or difficult swallowing, red swollen tonsils (sometimes with white/yellow spots), fever, swollen neck glands, and muffled voice.',
    causes: 'Common cold/flu viruses or bacterial infection such as Group A Streptococcus (strep throat).',
    whenToSeeDoctor:
      'Consult a doctor if a severe sore throat comes with high fever, white patches, or lasts over 48 hours; seek urgent care for drooling or difficulty breathing/swallowing.',
  },
  {
    keywords: /\bconjunctivitis\b|\bpink eye\b/,
    title: 'Conjunctivitis (Pink Eye)',
    overview:
      'Conjunctivitis is inflammation of the clear thin membrane covering the white of the eye and inner eyelids.',
    symptoms:
      'Pink or red appearance in one or both eyes, gritty or itchy feeling, watery or sticky discharge that crusts eyelashes overnight, and mild light sensitivity.',
    causes: 'Viral infections (often alongside a cold), bacterial infections, or eye allergies.',
    whenToSeeDoctor:
      'Consult an eye doctor if there is moderate-to-severe eye pain, blurred vision, intense light sensitivity, thick pus discharge, or if you wear contact lenses.',
  },
  {
    keywords: /\botitis media\b|\bear infection\b|\bearache\b|\bear pain\b/,
    title: 'Otitis Media (Ear Infection)',
    overview:
      'Otitis media is inflammation or infection of the middle ear space behind the eardrum, often following a cold or sinus congestion.',
    symptoms:
      'Throbbing ear pain, muffled hearing or fullness in the ear, fever, fluid draining from the ear, and fussiness or tugging at the ear in children.',
    causes: 'Fluid trapped behind a swollen Eustachian tube after a cold, sore throat, or allergy flare.',
    whenToSeeDoctor:
      'See a doctor promptly for severe ear pain, fever, fluid/blood drainage from the ear, or symptoms in young children.',
  },
  {
    keywords: /\beczema\b|\bdermatitis\b/,
    title: 'Eczema (Atopic Dermatitis)',
    overview:
      'Eczema is a common non-contagious skin condition that makes the skin barrier dry, inflamed, and itchy.',
    symptoms:
      'Dry cracked skin, intense itching, red or brownish-gray patches, small raised bumps that may ooze or crust when scratched, commonly on hands, elbows, knees, or neck.',
    causes: 'Sensitive skin barrier combined with genetics, dry weather, harsh soaps, allergens, or stress.',
    whenToSeeDoctor:
      'Consult a doctor or dermatologist if itching disrupts sleep, home moisturizing fails, or skin develops yellow crusting, warmth, or pus (signs of infection).',
  },
  {
    keywords: /\bpsoriasis\b/,
    title: 'Psoriasis',
    overview:
      'Psoriasis is a chronic immune-mediated skin condition that speeds up skin cell turnover, forming raised scaly plaques.',
    symptoms:
      'Red inflamed patches topped with silvery-white scales (often on elbows, knees, scalp, or lower back), dry cracked skin, itching or soreness, and ridged or pitted nails.',
    causes: 'Immune system signaling triggered by genetics, stress, skin injury, or infections.',
    whenToSeeDoctor:
      'See a dermatologist for targeted topical or systemic care, especially if plaques spread widely or joints become stiff and painful.',
  },
  {
    keywords: /\bacne\b/,
    title: 'Acne',
    overview:
      'Acne is a common skin condition caused when hair follicles become clogged with natural skin oil (sebum) and dead skin cells.',
    symptoms:
      'Whiteheads, blackheads, small red tender bumps (papules), pus-filled pimples, or deeper painful nodules on the face, chest, or upper back.',
    causes: 'Excess oil production, clogged pores, skin bacteria, and hormonal shifts.',
    whenToSeeDoctor:
      'Consult a dermatologist if over-the-counter gentle cleansers fail or if deep cystic acne is leaving scars.',
  },
  {
    keywords: /\bchickenpox\b/,
    title: 'Chickenpox (Varicella)',
    overview:
      'Chickenpox is a very contagious viral illness caused by the varicella-zoster virus that produces an itchy blister-like rash.',
    symptoms:
      'Fever, tiredness, headache, and loss of appetite followed by crops of itchy red spots that turn into fluid-filled blisters and then crust over.',
    causes: 'Varicella-zoster virus spread easily through coughing, sneezing, or blister fluid.',
    whenToSeeDoctor:
      'Consult a doctor promptly—especially for adults, pregnant individuals, newborns, or weak immunity—and seek urgent care for breathing trouble, confusion, or infected blisters.',
  },
  {
    keywords: /\bmeasles\b/,
    title: 'Measles',
    overview:
      'Measles is a highly contagious viral respiratory disease preventable by the MMR vaccine.',
    symptoms:
      'High fever, cough, runny nose, red watery eyes (conjunctivitis), tiny white spots inside the mouth, and a blotchy red rash spreading from the face downward.',
    causes: 'Airborne measles virus.',
    whenToSeeDoctor:
      'Contact a doctor immediately (call ahead before visiting to prevent clinic spread) for evaluation and supportive care.',
  },
  {
    keywords: /\bmumps\b/,
    title: 'Mumps',
    overview:
      'Mumps is a contagious viral infection best known for causing painful swelling of the salivary glands near the jaw.',
    symptoms:
      'Puffy, tender swelling of one or both cheeks/jawline, fever, headache, muscle aches, fatigue, and pain while chewing or swallowing.',
    causes: 'Mumps virus spread via saliva and respiratory droplets.',
    whenToSeeDoctor:
      'Consult a doctor for confirmation and rest guidance; seek urgent care for severe headache, stiff neck, abdominal pain, or testicular swelling.',
  },
  {
    keywords: /\bdiarrhea\b|\bloose motion\b/,
    title: 'Diarrhea',
    overview:
      'Diarrhea is frequent loose or watery bowel movements, most commonly triggered by mild stomach infections or food intolerance.',
    symptoms:
      'Frequent watery stools, abdominal cramps or urgency, bloating, nausea, and sometimes low-grade fever.',
    causes: 'Viral/bacterial gastroenteritis, contaminated food or water, medication side effects (such as antibiotics), or food sensitivities.',
    whenToSeeDoctor:
      'Stay hydrated with ORS/fluids; see a doctor if diarrhea lasts over 2 days (or 24 hours in children), includes high fever, severe belly pain, black/bloody stools, or dizziness/dry mouth.',
  },
  {
    keywords: /\bconstipation\b/,
    title: 'Constipation',
    overview:
      'Constipation means infrequent bowel movements (fewer than 3 per week) or stools that are hard, dry, and difficult to pass.',
    symptoms:
      'Hard lumpy stools, straining during bowel movements, feeling of incomplete emptying, and mild abdominal fullness or cramping.',
    causes: 'Low dietary fiber, inadequate water intake, low physical activity, ignoring urges, travel, or certain medications.',
    whenToSeeDoctor:
      'Consult a doctor if constipation lasts longer than 2–3 weeks, causes severe abdominal pain, or is accompanied by blood in stool or unexplained weight loss.',
  },
  {
    keywords: /\bkidney stone\b|\bkidney stones\b|\bkidney disease\b/,
    title: 'Kidney Stones / Kidney Disease',
    overview:
      'Kidney stones are hard mineral deposits formed inside the kidneys, while chronic kidney disease reflects gradual loss of kidney filtering function.',
    symptoms:
      'Kidney stones: sharp cramping pain in the back/side radiating to the lower belly or groin, pink/red urine, painful urination, and nausea. Chronic kidney disease: ankle swelling, fatigue, foamy urine, and blood pressure changes.',
    causes: 'Dehydration, high salt/oxalate diet, metabolic factors, or uncontrolled diabetes and hypertension.',
    whenToSeeDoctor:
      'Consult a doctor for urine tests and ultrasound; seek urgent care if pain is unbearable or accompanied by fever, chills, or inability to pass urine.',
  },
  {
    keywords: /\bgout\b/,
    title: 'Gout',
    overview:
      'Gout is a painful form of inflammatory arthritis caused by uric acid crystals building up inside a joint.',
    symptoms:
      'Sudden intense joint pain (most famously at the base of the big toe, often starting at night), swelling, warmth, redness, and lingering tenderness.',
    causes: 'Elevated blood uric acid levels linked to genetics, kidney clearance, sugary drinks, alcohol, or purine-rich foods.',
    whenToSeeDoctor:
      'Consult a doctor for proper uric acid testing and safe flare/preventive medication; seek prompt care if joint pain comes with fever.',
  },
  {
    keywords: /\bpcos\b|\bpcod\b|\bpolycystic ovary\b/,
    title: 'Polycystic Ovary Syndrome (PCOS / PCOD)',
    overview:
      'PCOS is a common hormonal condition affecting ovulation, insulin sensitivity, and androgen balance in women of reproductive age.',
    symptoms:
      'Irregular, infrequent, or prolonged menstrual periods, excess facial/body hair, acne, thinning scalp hair, weight changes, and difficulty conceiving.',
    causes: 'Hormonal and insulin resistance interplay with genetic factors.',
    whenToSeeDoctor:
      'Consult a gynecologist or endocrinologist for hormone and ultrasound evaluation and a personalized lifestyle/medical plan.',
  },
  {
    keywords: /\bhemorrhoids\b|\bpiles\b/,
    title: 'Hemorrhoids (Piles)',
    overview:
      'Hemorrhoids are swollen veins in the lower rectum or around the anus, similar to varicose veins.',
    symptoms:
      'Bright red painless blood on toilet tissue or in the bowl, itching or irritation around the anus, swelling, or tender lumps near the anal area.',
    causes: 'Straining during constipation, prolonged sitting, low fiber intake, or pregnancy.',
    whenToSeeDoctor:
      'Consult a doctor whenever rectal bleeding occurs to rule out other causes, or if pain and swelling persist.',
  },
  {
    keywords: /\bsleep apnea\b/,
    title: 'Sleep Apnea',
    overview:
      'Sleep apnea is a sleep disorder in which breathing repeatedly stops and restarts briefly during sleep.',
    symptoms:
      'Loud chronic snoring, gasping or choking sounds during sleep, morning headaches, dry mouth on waking, and heavy daytime sleepiness or poor focus.',
    causes: 'Relaxation of throat muscles narrowing the airway (obstructive sleep apnea) or brain breathing-signal pauses.',
    whenToSeeDoctor:
      'See a doctor for a sleep study evaluation, as treating sleep apnea protects long-term heart and blood pressure health.',
  },
  {
    keywords: /\bcopd\b|\bchronic obstructive pulmonary\b/,
    title: 'Chronic Obstructive Pulmonary Disease (COPD)',
    overview:
      'COPD is a long-term progressive lung condition that obstructs airflow and makes breathing steadily harder.',
    symptoms:
      'Ongoing shortness of breath (especially during light activity), chronic cough with mucus, wheezing, chest tightness, and frequent respiratory infections.',
    causes: 'Long-term tobacco smoke exposure, biomass/cooking smoke, dust, or chemical fumes.',
    whenToSeeDoctor:
      'Work with a pulmonologist for spirometry testing and inhalers; call 112 immediately if breathlessness worsens suddenly or lips turn bluish.',
  },
  {
    keywords: /\bhypoglycemia\b|\blow blood sugar\b/,
    title: 'Hypoglycemia (Low Blood Sugar)',
    overview:
      'Hypoglycemia occurs when blood glucose drops below safe levels (typically under 70 mg/dL), depriving the brain and body of fuel.',
    symptoms:
      'Shakiness, cold sweats, fast heartbeat, dizziness, sudden hunger, irritability, tingling lips, and in severe cases confusion or fainting.',
    causes: 'Excess insulin or diabetes medication dose, skipped meals, or heavy exercise without fuel.',
    whenToSeeDoctor:
      'If conscious and able to swallow, fast-acting glucose (juice/glucose tablets) helps quickly; call 112 immediately if confusion, seizure, or unconsciousness occurs, and review medication dosing with your doctor.',
  },
  {
    keywords: /\bcataracts?\b|\bglaucoma\b/,
    title: 'Cataracts & Glaucoma (Common Eye Conditions)',
    overview:
      'Cataracts cloud the natural lens of the eye, while glaucoma damages the optic nerve—often linked to raised eye pressure.',
    symptoms:
      'Cataracts: cloudy or dim vision, glare/halos around night lights, faded colors. Glaucoma: gradual loss of side (peripheral) vision—or in acute attacks, sudden severe eye pain, headache, halos, and nausea.',
    causes: 'Aging, UV exposure, diabetes, genetics, or elevated intraocular pressure.',
    whenToSeeDoctor:
      'Schedule regular eye exams with an ophthalmologist; seek emergency eye care immediately for sudden eye pain, halos, or abrupt vision loss.',
  },
  {
    keywords: /\bdepression\b|\banxiety\b/,
    title: 'Anxiety & Depression Overview',
    overview:
      'Anxiety disorders and depression are common, treatable medical mental health conditions affecting mood, energy, sleep, and daily well-being.',
    symptoms:
      'Depression: persistent sadness or emptiness, loss of interest in activities, sleep/appetite changes, fatigue, and low concentration. Anxiety: excessive ongoing worry, restlessness, muscle tension, rapid heartbeat, and poor sleep.',
    causes: 'Interaction of brain chemistry, life stress, trauma, genetics, and medical factors like thyroid imbalance.',
    whenToSeeDoctor:
      'Speak with a doctor or mental health specialist—counseling and medical care are highly effective. In crisis or self-harm thoughts, call 112 or Tele-MANAS (14416) immediately.',
  },
  {
    keywords: /\bcholera\b/,
    title: 'Cholera',
    overview:
      'Cholera is an acute bacterial intestinal infection caused by Vibrio cholerae that can trigger rapid severe dehydration.',
    symptoms:
      'Sudden profuse watery diarrhea ("rice-water" stools), vomiting, leg cramps, intense thirst, and rapid signs of dehydration.',
    causes: 'Water or food contaminated with Vibrio cholerae bacteria.',
    whenToSeeDoctor:
      'Cholera requires urgent medical rehydration and doctor-prescribed care—seek emergency hospital care immediately for profuse watery diarrhea.',
  },
  {
    keywords: /\bepilepsy\b/,
    title: 'Epilepsy',
    overview:
      'Epilepsy is a neurological condition marked by recurrent, unprovoked seizures caused by bursts of abnormal electrical activity in the brain.',
    symptoms:
      'Temporary confusion, staring spells, uncontrollable jerking movements of arms and legs, loss of consciousness or awareness, and odd sensations before episodes.',
    causes: 'Genetics, prior head injury, stroke, brain infection, or unknown factors.',
    whenToSeeDoctor:
      'Work with a neurologist on anti-seizure treatment; call 112 immediately if a seizure lasts over 5 minutes, breathing does not resume, or injury occurs.',
  },
  {
    keywords: /\bviral fever\b/,
    title: 'Viral Fever',
    overview:
      'Viral fever is a general rise in body temperature caused by common seasonal or airborne viral infections.',
    symptoms:
      'Fever (typically 100°F–103°F), chills, body and muscle aches, headache, fatigue, sore throat, mild nasal congestion, and poor appetite.',
    causes: 'Seasonal respiratory or enteroviral infections transmitted through droplets or close contact.',
    whenToSeeDoctor:
      'Rest, stay hydrated, and consult a doctor if fever lasts beyond 3 days, spikes above 103°F (39.4°C), or comes with rash, severe headache, vomiting, or breathlessness.',
  },
  {
    keywords: /\bchikungunya\b/,
    title: 'Chikungunya',
    overview:
      'Chikungunya is a mosquito-borne viral illness known for causing sudden fever alongside intense, lingering joint pain.',
    symptoms:
      'Sudden high fever, severe symmetric joint pain and swelling (hands, wrists, ankles, knees), muscle aches, headache, fatigue, and rash.',
    causes: 'Bite of infected Aedes mosquitoes.',
    whenToSeeDoctor:
      'Consult a physician for blood testing to distinguish chikungunya from dengue before taking painkillers (especially NSAIDs/aspirin).',
  },
  {
    keywords: /\bwhooping cough\b|\bpertussis\b/,
    title: 'Whooping Cough (Pertussis)',
    overview:
      'Whooping cough is a contagious bacterial respiratory infection causing severe, uncontrollable coughing fits.',
    symptoms:
      'Starts like a mild cold with runny nose and mild fever, followed by prolonged coughing bursts ending in a high-pitched "whoop" inhale, vomiting after coughing, and exhaustion.',
    causes: 'Bordetella pertussis bacteria spread by coughing or sneezing; preventable with DTaP/Tdap vaccination.',
    whenToSeeDoctor:
      'See a doctor promptly for antibiotics and isolation guidance; seek emergency care (112) immediately if an infant turns bluish or pauses breathing.',
  },
  {
    keywords: /\bshingles\b|\bherpes zoster\b/,
    title: 'Shingles (Herpes Zoster)',
    overview:
      'Shingles is a reactivation of the chickenpox virus along a nerve path, causing a painful localized blistering rash.',
    symptoms:
      'Burning, tingling, or sharp nerve pain on one side of the body or face followed within days by a band of red fluid-filled blisters, itching, and mild fever.',
    causes: 'Reactivation of dormant varicella-zoster virus triggered by aging, stress, or lowered immunity.',
    whenToSeeDoctor:
      'See a doctor within 72 hours for antiviral medication (which eases pain and speeds healing)—and urgently if the rash appears near an eye or forehead.',
  },
  {
    keywords: /\bhand foot and mouth\b|\bhfmd\b/,
    title: 'Hand, Foot, and Mouth Disease (HFMD)',
    overview:
      'HFMD is a mild, common contagious viral infection seen especially in young children.',
    symptoms:
      'Fever, sore throat, painful mouth sores on the tongue/gums, poor appetite, and flat red spots or small blisters on the palms of hands and soles of feet.',
    causes: 'Coxsackieviruses and related enteroviruses spread via saliva, stool, or blister fluid.',
    whenToSeeDoctor:
      'Ensure cool fluids for hydration and consult a pediatrician if a child refuses fluids, appears drowsy, or fever lasts more than 3 days.',
  },
  {
    keywords: /\bmeningitis\b/,
    title: 'Meningitis',
    overview:
      'Meningitis is serious inflammation of the protective membranes covering the brain and spinal cord.',
    symptoms:
      'Sudden high fever, severe headache, stiff neck, nausea or vomiting, sensitivity to bright light, confusion, drowsiness, and sometimes a purplish skin rash.',
    causes: 'Viral or bacterial infections (such as meningococcal or pneumococcal bacteria).',
    whenToSeeDoctor:
      'Suspected meningitis is a medical emergency—go to the nearest Emergency Department or call 112 immediately for fever with stiff neck, confusion, or rash.',
  },
  {
    keywords: /\btetanus\b/,
    title: 'Tetanus',
    overview:
      'Tetanus is a serious bacterial nerve infection often entering through dirty cuts or puncture wounds.',
    symptoms:
      'Painful jaw muscle stiffness ("lockjaw"), neck/abdominal rigidity, trouble swallowing, fever, sweating, and painful whole-body muscle spasms.',
    causes: 'Clostridium tetani spores in soil/dust entering wounds when booster vaccination is overdue.',
    whenToSeeDoctor:
      'Seek immediate emergency care (112) for jaw stiffness or spasms; ask a doctor promptly after any deep or contaminated wound if your tetanus booster is over 5–10 years old.',
  },
  {
    keywords: /\brabies\b/,
    title: 'Rabies (Exposure Prevention)',
    overview:
      'Rabies is a fatal viral infection affecting the nervous system—yet 100% preventable with timely post-exposure vaccination.',
    symptoms:
      'Early nonspecific fever and tingling at a bite site progressing to anxiety, confusion, swallowing spasms (hydrophobia), and paralysis once symptoms start.',
    causes: 'Saliva from bites or scratches of infected mammals (such as dogs, cats, monkeys, or bats).',
    whenToSeeDoctor:
      'Wash any animal bite or scratch immediately with soap and running water for 15 minutes and go straight to a hospital for rabies vaccine/immunoglobulin without delay.',
  },
  {
    keywords: /\bsepsis\b/,
    title: 'Sepsis',
    overview:
      'Sepsis is a life-threatening emergency in which the body’s extreme response to an infection injures organs and drops blood pressure.',
    symptoms:
      'High fever or very low temperature, rapid heartbeat, fast breathing, confusion or extreme sleepiness, shivering, clammy or mottled skin, and low urine output.',
    causes: 'Severe complications of untreated lung, urinary, abdominal, or skin infections.',
    whenToSeeDoctor:
      'Call 112 / 108 or go to the Emergency Department immediately—rapid IV antibiotics and hospital monitoring save lives.',
  },
  {
    keywords: /\bvertigo\b|\bbppv\b/,
    title: 'Vertigo (Dizziness / BPPV)',
    overview:
      'Vertigo creates a false spinning sensation—as though you or the room is moving—most often from an inner-ear balance issue.',
    symptoms:
      'Spinning dizziness triggered by turning the head or rolling over in bed, unsteadiness, nausea, vomiting, and involuntary eye flickering (nystagmus).',
    causes: 'Benign paroxysmal positional vertigo (BPPV inner-ear crystals), inner-ear viral inflammation (vestibular neuritis), migraine, or rarely stroke.',
    whenToSeeDoctor:
      'Consult a doctor or ENT/neurology specialist for simple repositioning maneuvers; seek emergency care (112) if spinning comes with slurred speech, double vision, weakness, or fainting.',
  },
  {
    keywords: /\btoothache\b|\bdental cavity\b|\bgingivitis\b/,
    title: 'Toothache, Cavity & Gum Inflammation',
    overview:
      'Toothaches typically signal tooth decay, a cracked filling, exposed tooth nerve, or gum infection.',
    symptoms:
      'Sharp or throbbing pain when biting or drinking hot/cold items, swollen red gums, bad breath, foul taste, or cheek/jaw tenderness.',
    causes: 'Dental cavities (plaque bacteria), gum inflammation (gingivitis), trapped food, or impacted wisdom teeth.',
    whenToSeeDoctor:
      'Schedule a dental exam promptly; seek urgent medical care if facial swelling spreads, fever develops, or swallowing/breathing becomes difficult.',
  },
  {
    keywords: /\bmouth ulcers?\b|\bcanker sores?\b/,
    title: 'Mouth Ulcers (Canker Sores)',
    overview:
      'Mouth ulcers are small, shallow, non-contagious painful sores inside the cheeks, lips, or tongue.',
    symptoms:
      'Round white or yellow-centered sore with a red border causing stinging pain while eating spicy or acidic foods.',
    causes: 'Minor accidental cheek bites, stress, acidic foods, vitamin B12/iron/folate deficiency, or viral irritation.',
    whenToSeeDoctor:
      'Most heal in 7–14 days; consult a doctor if an ulcer lasts longer than 2 weeks, recurs frequently, or prevents drinking fluids.',
  },
  {
    keywords: /\blaryngitis\b|\bhoarse voice\b/,
    title: 'Laryngitis (Voice Box Inflammation)',
    overview:
      'Laryngitis is swelling of the vocal cords (larynx), causing a hoarse, raspy, or temporarily lost voice.',
    symptoms:
      'Hoarse or weak voice, dry tickly throat, mild sore throat, dry cough, and frequent throat clearing.',
    causes: 'Viral upper respiratory colds, voice overuse/shouting, acid reflux, or dry smoky air.',
    whenToSeeDoctor:
      'Rest your voice and stay hydrated; see a doctor if hoarseness lasts more than 2 weeks, or seek emergency care for breathing difficulty or stridor.',
  },
  {
    keywords: /\bdry eyes?\b|\beye strain\b/,
    title: 'Dry Eye Syndrome & Digital Eye Strain',
    overview:
      'Dry eye happens when tear glands do not produce enough quality tears, often worsened by prolonged screen focus.',
    symptoms:
      'Burning, stinging, or gritty feeling in the eyes, redness, mild blurry vision that improves with blinking, watery reflex tearing, and tired eyes.',
    causes: 'Extended computer/phone use (reduced blinking), dry AC air, aging, contact lenses, or certain medications.',
    whenToSeeDoctor:
      'Consult an ophthalmologist if lubricating preservative-free drops do not relieve discomfort or if you notice eye pain or persistent blurred vision.',
  },
  {
    keywords: /\bstye\b|\bchalazion\b/,
    title: 'Stye / Chalazion (Eyelid Bump)',
    overview:
      'A stye is a tender red bump near the edge of the eyelid caused by a blocked or infected oil gland.',
    symptoms:
      'Swollen, tender, red bump on the upper or lower eyelid, mild watering, and feeling like something is in the eye.',
    causes: 'Blocked eyelash follicle or oil gland, sometimes linked to rubbing eyes or leftover eye makeup.',
    whenToSeeDoctor:
      'Apply clean warm compresses 3–4 times daily (never squeeze it); see a doctor if swelling spreads across the eyelid, vision blurs, or it fails to shrink in a week.',
  },
  {
    keywords: /\bpeptic ulcer\b|\bstomach ulcer\b|\bgastric ulcer\b/,
    title: 'Peptic (Stomach) Ulcer',
    overview:
      'A peptic ulcer is an open sore on the inner lining of the stomach or the upper small intestine.',
    symptoms:
      'Gnawing or burning upper abdominal pain (often between meals or at night), bloating, nausea, heartburn, and early fullness.',
    causes: 'Helicobacter pylori (H. pylori) bacterial infection or frequent use of NSAID painkillers such as ibuprofen or aspirin.',
    whenToSeeDoctor:
      'Consult a gastroenterologist for H. pylori testing and acid-suppressing care; call 112 immediately for vomiting blood, coffee-ground vomit, or black tarry stools.',
  },
  {
    keywords: /\bibs\b|\birritable bowel\b/,
    title: 'Irritable Bowel Syndrome (IBS)',
    overview:
      'IBS is a common, chronic functional disorder affecting how the gut nerves and muscles squeeze, without damaging the bowel lining.',
    symptoms:
      'Recurrent abdominal cramping or pain linked to bowel movements, bloating, gas, alternating diarrhea and/or constipation, and mucus in stool.',
    causes: 'Gut-brain sensitivity, stress, prior stomach infections, and trigger foods (such as dairy or high-FODMAP carbs).',
    whenToSeeDoctor:
      'See a doctor to confirm IBS and rule out inflammatory bowel disease—especially if you have blood in stool, fever, nighttime diarrhea, or unintended weight loss.',
  },
  {
    keywords: /\bgallstones?\b|\bcholecystitis\b/,
    title: 'Gallstones / Gallbladder Inflammation',
    overview:
      'Gallstones are hardened digestive-fluid deposits formed inside the gallbladder, which can block bile flow and cause pain.',
    symptoms:
      'Sudden steady pain in the upper right abdomen or center below the breastbone (often after fatty meals), pain spreading to the right shoulder/back, nausea, and vomiting.',
    causes: 'Cholesterol or bilirubin imbalances in bile, rapid weight changes, genetics, or gallbladder inflammation (cholecystitis).',
    whenToSeeDoctor:
      'Consult a physician for abdominal ultrasound; go to urgent care immediately if pain lasts over a few hours or includes fever, chills, or yellowing eyes/skin.',
  },
  {
    keywords: /\bfatty liver\b|\bnafld\b|\bliver disease\b/,
    title: 'Fatty Liver Disease',
    overview:
      'Fatty liver occurs when excess fat builds up inside liver cells, commonly linked to metabolism or alcohol intake.',
    symptoms:
      'Often silent in early stages; may cause mild fatigue or dull fullness in the upper right abdomen.',
    causes: 'Insulin resistance, Type 2 diabetes, obesity, high triglycerides, or regular alcohol consumption.',
    whenToSeeDoctor:
      'Consult a doctor for liver enzyme tests and ultrasound—gradual healthy weight management, exercise, and balanced diet can often reverse early fatty liver.',
  },
  {
    keywords: /\bpancreatitis\b/,
    title: 'Pancreatitis',
    overview:
      'Pancreatitis is inflammation of the pancreas—the organ that makes digestive enzymes and insulin.',
    symptoms:
      'Severe upper abdominal pain radiating straight through to the back, worsening after eating, along with nausea, vomiting, fever, and tender abdomen.',
    causes: 'Gallstones blocking the pancreatic duct, alcohol use, very high triglycerides, or certain medications.',
    whenToSeeDoctor:
      'Acute pancreatitis requires prompt hospital evaluation and IV care—seek urgent medical attention for severe upper belly pain radiating to the back.',
  },
  {
    keywords: /\bhernia\b/,
    title: 'Hernia',
    overview:
      'A hernia occurs when an internal organ or fatty tissue pushes through a weak spot in the surrounding muscle wall (commonly groin or navel).',
    symptoms:
      'A noticeable soft bulge in the groin or abdomen that enlarges when coughing, standing, or lifting and flattens when lying down, plus aching or heaviness.',
    causes: 'Muscle wall weakness combined with chronic straining, heavy lifting, coughing, or pregnancy.',
    whenToSeeDoctor:
      'Consult a doctor or general surgeon for assessment; go to the ER (112) immediately if the bulge turns hard, red, very painful, cannot be pushed back, or causes vomiting.',
  },
  {
    keywords: /\bsciatica\b|\blow back pain\b|\blower back pain\b|\bslipped disc\b|\bherniated disc\b/,
    title: 'Sciatica & Lower Back Pain',
    overview:
      'Sciatica is nerve pain radiating along the sciatic nerve from the lower back down one leg, often from a bulging disc pressing on the nerve.',
    symptoms:
      'Lower back ache, sharp shooting or burning pain down one buttock and leg, numbness or pins-and-needles tingling in the leg/foot, and worsening pain when sitting or coughing.',
    causes: 'Lumbar slipped (herniated) disc, muscle strain, prolonged poor posture, or spinal narrowing.',
    whenToSeeDoctor:
      'Consult an orthopedic specialist if pain lasts over 1–2 weeks; seek EMERGENCY care (112) immediately for sudden leg weakness or loss of bladder/bowel control.',
  },
  {
    keywords: /\bcervical spondylosis\b|\bspondylosis\b|\bneck pain\b/,
    title: 'Cervical Spondylosis (Neck Pain)',
    overview:
      'Cervical spondylosis is age- or posture-related wear and tear of the neck joints and spinal discs.',
    symptoms:
      'Neck stiffness and aching, pain spreading to the shoulders or upper back, tension headaches, or tingling/numbness down an arm or fingers.',
    causes: 'Disc dehydration over time, prolonged forward-head screen posture, or mild bone spurs pressing near nerves.',
    whenToSeeDoctor:
      'See an orthopedic specialist for posture/physiotherapy guidance; seek urgent care for arm weakness, walking unsteadiness, or neck pain after an accident.',
  },
  {
    keywords: /\bosteoporosis\b/,
    title: 'Osteoporosis',
    overview:
      'Osteoporosis makes bones gradually thinner, more porous, and easier to fracture even from minor falls.',
    symptoms:
      'Usually silent until a fracture occurs (wrist, hip, or spine), sometimes causing gradual height loss or a curved upper back.',
    causes: 'Aging, post-menopausal estrogen drop, low calcium/vitamin D, lack of weight-bearing exercise, or long-term steroid use.',
    whenToSeeDoctor:
      'Ask a doctor about a DEXA bone density scan and safe calcium, vitamin D, and strength plans.',
  },
  {
    keywords: /\bsprain\b|\bmuscle strain\b|\bligament injury\b/,
    title: 'Muscle Strain & Ligament Sprain',
    overview:
      'A sprain stretches or tears tough joint ligaments (often ankle or wrist), while a strain affects muscles or tendons.',
    symptoms:
      'Localized pain, swelling, bruising, tenderness, stiffness, and trouble moving or bearing weight on the injured joint.',
    causes: 'Twisting an ankle, sudden heavy lifting, falls, or sports overextension.',
    whenToSeeDoctor:
      'See an orthopedic doctor for X-rays if you cannot walk 4 steps, the joint looks crooked, or swelling worsens after 48 hours.',
  },
  {
    keywords: /\bplantar fasciitis\b|\bheel pain\b/,
    title: 'Plantar Fasciitis (Heel Pain)',
    overview:
      'Plantar fasciitis is irritation of the thick band of tissue running across the bottom of the foot.',
    symptoms:
      'Sharp stabbing pain on the underside of the heel—typically worst during your very first steps out of bed in the morning.',
    causes: 'Long standing on hard floors, unsupportive flat footwear, tight calf muscles, or sudden increases in walking/running.',
    whenToSeeDoctor:
      'Gentle calf stretching, cushioned arch support, and ice help most cases; consult an orthopedic doctor if heel pain persists beyond 2–3 weeks.',
  },
  {
    keywords: /\bcarpal tunnel\b/,
    title: 'Carpal Tunnel Syndrome',
    overview:
      'Carpal tunnel syndrome occurs when the median nerve gets compressed inside a narrow passage in the wrist.',
    symptoms:
      'Numbness, tingling ("pins and needles"), or burning in the thumb, index, and middle fingers—often waking people up at night—plus weak grip.',
    causes: 'Repetitive wrist typing/gripping, wrist swelling, diabetes, hypothyroidism, or pregnancy fluid retention.',
    whenToSeeDoctor:
      'Consult an orthopedic or neurology doctor early, as wrist splinting and ergonomics prevent lasting nerve weakness.',
  },
  {
    keywords: /\bparkinson'?s?\b/,
    title: "Parkinson's Disease",
    overview:
      "Parkinson's disease is a progressive neurological condition affecting dopamine-producing cells that coordinate smooth movement.",
    symptoms:
      'Resting tremor (shaking in a hand or fingers), slowed movement, muscle stiffness, small cramped handwriting, softer voice, and stooped posture/balance difficulty.',
    causes: 'Gradual loss of dopamine neurons from combined genetic and environmental factors.',
    whenToSeeDoctor:
      'Consult a neurologist for accurate movement evaluation and medications that greatly improve daily mobility.',
  },
  {
    keywords: /\balzheimer'?s?\b|\bdementia\b/,
    title: "Alzheimer's Disease & Dementia",
    overview:
      "Dementia describes a decline in memory and thinking that interferes with daily life, with Alzheimer's disease being the most common cause.",
    symptoms:
      'Forgetting recent conversations or appointments, repeating questions, misplacing items, confusion with time or familiar routes, and mood or judgment changes.',
    causes: 'Progressive brain cell changes; treatable look-alikes like vitamin B12 deficiency, thyroid issues, or sleep apnea should always be checked first.',
    whenToSeeDoctor:
      'Schedule a neurology or geriatric assessment early to check reversible causes and start supportive care.',
  },
  {
    keywords: /\bfibromyalgia\b/,
    title: 'Fibromyalgia',
    overview:
      'Fibromyalgia is a long-term pain sensitivity condition affecting how the brain and spinal cord amplify normal pain signals.',
    symptoms:
      'Widespread dull muscle and soft-tissue aching on both sides of the body, unrefreshing sleep, heavy fatigue, and "fibro fog" (memory/focus trouble).',
    causes: 'Heightened central nervous system pain processing often triggered after physical trauma, infection, or chronic stress.',
    whenToSeeDoctor:
      'Consult a doctor to rule out thyroid, anemia, or autoimmune conditions and build a combined gentle exercise, sleep, and medical plan.',
  },
  {
    keywords: /\bringworm\b|\bfungal infection\b|\btinea\b|\bathlete'?s foot\b/,
    title: 'Ringworm / Fungal Skin Infection (Tinea)',
    overview:
      'Ringworm is a common superficial fungal skin infection—not an actual worm—affecting warm, moist skin areas, feet, or scalp.',
    symptoms:
      'Itchy, circular or ring-shaped red/scaly rash with slightly raised edges and clearer skin in the middle, or peeling skin between toes.',
    causes: 'Dermatophyte fungi caught from damp surfaces, shared towels, gym floors, or pets.',
    whenToSeeDoctor:
      'Consult a dermatologist or physician for proper antifungal creams (avoid applying steroid creams on fungal rashes, which make them worse).',
  },
  {
    keywords: /\burticaria\b|\bhives\b/,
    title: 'Urticaria (Hives)',
    overview:
      'Hives are raised, itchy skin welts that appear suddenly when histamine is released into the skin.',
    symptoms:
      'Itchy red or skin-colored raised welts of varying sizes that change shape, fade, and reappear over hours.',
    causes: 'Food or medication allergies, insect stings, viral infections, cold/heat triggers, or stress.',
    whenToSeeDoctor:
      'Consult a doctor if hives last over several days; call 112 IMMEDIATELY if hives come with lip/tongue swelling, dizziness, or trouble breathing (anaphylaxis).',
  },
  {
    keywords: /\bscabies\b/,
    title: 'Scabies',
    overview:
      'Scabies is a very itchy, contagious skin condition caused by tiny microscopic mites burrowing into the top layer of skin.',
    symptoms:
      'Intense itching (typically much worse at night), tiny pimple-like bumps, and thin burrow lines between fingers, wrists, waist, or armpits.',
    causes: 'Sarcoptes scabiei mites spread through prolonged close skin-to-skin contact or shared bedding.',
    whenToSeeDoctor:
      'See a doctor for prescription medicated skin lotion—household close contacts usually need coordinated treatment and hot-water laundry.',
  },
  {
    keywords: /\balopecia\b|\bhair fall\b|\bhair loss\b/,
    title: 'Hair Fall / Alopecia',
    overview:
      'Excessive hair shedding or thinning has many everyday nutritional, hormonal, and stress-related causes.',
    symptoms:
      'Widening hair part, noticeably more hair in drains or on pillows, thinning crown, or smooth round bald patches.',
    causes: 'Iron, ferritin, vitamin D/B12 deficiency, thyroid imbalance, recent fever/stress (telogen effluvium), PCOS, or hereditary thinning.',
    whenToSeeDoctor:
      'Consult a dermatologist or physician to check iron, thyroid, and vitamin levels before starting treatments.',
  },
  {
    keywords: /\banaphylaxis\b|\bsevere allergic reaction\b/,
    title: 'Anaphylaxis (Severe Allergic Reaction)',
    overview:
      'Anaphylaxis is a rapid, life-threatening whole-body allergic reaction that requires emergency adrenaline/epinephrine.',
    symptoms:
      'Sudden hives or flushing, swelling of lips, tongue, or throat, hoarse voice, wheezing or trouble breathing, dizziness, drop in blood pressure, and abdominal cramps.',
    causes: 'Severe reactions to peanuts/shellfish/foods, insect stings, or medications like penicillin.',
    whenToSeeDoctor:
      'Anaphylaxis is an immediate emergency—use an epinephrine auto-injector if available and call 112 / 108 right away.',
  },
  {
    keywords: /\bvitamin d deficiency\b|\bvitamin d\b/,
    title: 'Vitamin D Deficiency',
    overview:
      'Vitamin D deficiency happens when the body lacks enough vitamin D to maintain strong bones, muscles, and immune function.',
    symptoms:
      'Often subtle; may include deep bone aches (lower back, hips), muscle weakness or cramps, persistent fatigue, and low mood.',
    causes: 'Limited sunlight exposure, indoor work, darker skin with low sun, or poor dietary absorption.',
    whenToSeeDoctor:
      'Ask a doctor for a 25-hydroxy vitamin D blood test so safe dosing can be recommended (excess vitamin D can harm kidneys).',
  },
  {
    keywords: /\bvitamin b12 deficiency\b|\bvitamin b12\b|\bb12 deficiency\b/,
    title: 'Vitamin B12 Deficiency',
    overview:
      'Vitamin B12 is vital for healthy red blood cells, DNA synthesis, and nerve insulation.',
    symptoms:
      'Fatigue, pale skin, tingling or numbness ("pins and needles") in hands and feet, sore smooth tongue, memory fog, and dizziness.',
    causes: 'Strict vegetarian/vegan diet without fortification, poor stomach absorption (pernicious anemia), or long-term metformin/acid-blocker use.',
    whenToSeeDoctor:
      'Consult a physician for a B12 and CBC blood test before starting supplements, especially if tingling or balance changes appear.',
  },
  {
    keywords: /\bhigh cholesterol\b|\bhyperlipidemia\b|\bcholesterol\b/,
    title: 'High Cholesterol (Hyperlipidemia)',
    overview:
      'High cholesterol means elevated LDL or triglyceride fats in the blood, which over years can narrow arteries.',
    symptoms:
      'Usually causes NO physical symptoms at all and is discovered through a routine fasting lipid profile blood test.',
    causes: 'High saturated/trans fat diet, low exercise, genetics, diabetes, hypothyroidism, or smoking.',
    whenToSeeDoctor:
      'Review a lipid panel with a doctor or cardiologist to determine heart risk and whether diet/exercise or medication is appropriate.',
  },
  {
    keywords: /\bhypotension\b|\blow blood pressure\b/,
    title: 'Hypotension (Low Blood Pressure)',
    overview:
      'Low blood pressure (often under 90/60 mmHg) becomes a concern when it reduces steady blood flow to the brain and organs.',
    symptoms:
      'Lightheadedness or dizziness when standing up quickly, blurry vision, cold clammy skin, weakness, nausea, or fainting.',
    causes: 'Dehydration, blood loss, prolonged standing, sudden posture shifts, or heart/medication effects.',
    whenToSeeDoctor:
      'Consult a doctor for repeated dizziness; call 112 immediately if someone faints, looks pale/blue, or has chest pain or confusion.',
  },
  {
    keywords: /\barrhythmia\b|\bpalpitations\b|\batrial fibrillation\b/,
    title: 'Heart Palpitations & Arrhythmia',
    overview:
      'An arrhythmia is an irregular, too-fast, or too-slow heartbeat caused by changes in the heart’s electrical signaling.',
    symptoms:
      'Fluttering, racing, pounding, or "skipped" heartbeats, lightheadedness, mild fatigue, or shortness of breath.',
    causes: 'Stress, excess caffeine, dehydration, thyroid imbalance, electrolyte changes, or underlying cardiac rhythm conditions like atrial fibrillation.',
    whenToSeeDoctor:
      'See a cardiologist for an ECG; call 112 / 108 immediately if palpitations come with chest pain, severe breathlessness, or fainting.',
  },
  {
    keywords: /\bdvt\b|\bdeep vein thrombosis\b/,
    title: 'Deep Vein Thrombosis (DVT)',
    overview:
      'DVT is a blood clot that forms inside a deep vein, usually in the lower leg or thigh.',
    symptoms:
      'Noticeable swelling in one leg (rarely both), cramping or aching calf pain that worsens when standing/walking, warmth, and reddish or darkened skin.',
    causes: 'Long flights/immobility, recent surgery, hormone therapy, smoking, or clotting conditions.',
    whenToSeeDoctor:
      'DVT needs urgent ultrasound evaluation today; call 112 IMMEDIATELY if leg swelling comes with sudden shortness of breath, sharp chest pain, or coughing blood (possible pulmonary embolism).',
  },
  {
    keywords: /\bvaricose veins?\b/,
    title: 'Varicose Veins',
    overview:
      'Varicose veins are enlarged, twisted surface veins—most often in the legs—when tiny vein valves weaken.',
    symptoms:
      'Visible bulging bluish-purple leg veins, heavy aching legs after standing long hours, mild ankle swelling, and itching or muscle cramps.',
    causes: 'Prolonged standing, family genetics, aging, pregnancy, or excess weight putting pressure on leg veins.',
    whenToSeeDoctor:
      'Consult a doctor if legs ache persistently, skin near the ankle darkens/ulcerates, or a vein becomes hard, hot, and painful.',
  },
  {
    keywords: /\bkidney infection\b|\bpyelonephritis\b/,
    title: 'Kidney Infection (Pyelonephritis)',
    overview:
      'A kidney infection is a more serious type of urinary tract infection that spreads upward from the bladder to one or both kidneys.',
    symptoms:
      'High fever, shaking chills, deep aching pain in the back, side (flank), or groin, nausea/vomiting, and painful frequent urination.',
    causes: 'Untreated bladder UTI bacteria (such as E. coli) traveling up the ureters.',
    whenToSeeDoctor:
      'Seek prompt medical care—kidney infections require doctor-prescribed antibiotics and sometimes hospital IV treatment if fever or vomiting is severe.',
  },
  {
    keywords: /\bbph\b|\benlarged prostate\b|\bprostate\b/,
    title: 'Enlarged Prostate (BPH)',
    overview:
      'Benign prostatic hyperplasia (BPH) is common non-cancerous prostate gland growth in older men that presses on the urine channel.',
    symptoms:
      'Frequent urination (especially waking up at night), weak or interrupted urine stream, trouble starting urination, dribbling, and feeling the bladder is not empty.',
    causes: 'Natural age-related hormonal shifts around the prostate gland.',
    whenToSeeDoctor:
      'Consult a doctor for prostate and urine screening; seek urgent care if you suddenly cannot pass urine at all or see blood in urine.',
  },
  {
    keywords: /\bendometriosis\b|\bmenstrual cramps\b|\bdysmenorrhea\b|\bperiod pain\b/,
    title: 'Menstrual Cramps (Dysmenorrhea) & Endometriosis',
    overview:
      'Menstrual cramps are lower belly aches during periods; endometriosis occurs when tissue similar to the womb lining grows outside the uterus.',
    symptoms:
      'Lower abdominal cramping, lower back or pelvic pain, heavy menstrual bleeding, pain during bowel movements/urination during periods, and fatigue.',
    causes: 'Uterine prostaglandin contractions (primary cramps) or pelvic inflammation/adhesions (endometriosis).',
    whenToSeeDoctor:
      'Consult a gynecologist if period pain disrupts daily activities, requires high painkiller doses, or worsens over time.',
  },
  {
    keywords: /\bdehydration\b|\bheatstroke\b|\bheat exhaustion\b/,
    title: 'Dehydration, Heat Exhaustion & Heatstroke',
    overview:
      'Dehydration happens when fluid loss outpaces intake; heatstroke is a severe medical emergency when body temperature rises above 104°F (40°C).',
    symptoms:
      'Dehydration / Heat Exhaustion: extreme thirst, dark urine, dry mouth, dizziness, heavy sweating, nausea, and muscle cramps. Heatstroke: very high body heat, confusion, hot flushed skin, rapid pulse, or fainting.',
    causes: 'Hot humid weather, heavy exertion without water/electrolytes, fever, vomiting, or diarrhea.',
    whenToSeeDoctor:
      'Move to cool shade and sip oral rehydration fluids for mild heat exhaustion; call 112 / 108 IMMEDIATELY for confusion, vomiting, or suspected heatstroke.',
  },
  {
    keywords: /\binsomnia\b|\bsleep disorder\b/,
    title: 'Insomnia & Sleep Disorders',
    overview:
      'Insomnia is ongoing difficulty falling asleep, staying asleep, or waking up too early without feeling rested.',
    symptoms:
      'Lying awake at night, frequent awakenings, daytime tiredness, irritability, poor concentration, and tension headaches.',
    causes: 'Stress, irregular sleep schedules, late-day caffeine, bright screens at night, anxiety, depression, or underlying sleep apnea.',
    whenToSeeDoctor:
      'Consult a doctor if poor sleep lasts longer than 3–4 weeks or occurs alongside loud snoring and daytime exhaustion.',
  },
  {
    keywords: /\blupus\b|\bsystemic lupus\b/,
    title: 'Systemic Lupus Erythematosus (Lupus)',
    overview:
      'Lupus is a chronic autoimmune condition in which the immune system mistakenly causes inflammation in healthy joints, skin, or organs.',
    symptoms:
      'Extreme fatigue, joint pain and swelling, sun sensitivity, fever, hair thinning, and sometimes a butterfly-shaped rash across the cheeks and nose.',
    causes: 'Complex autoimmune triggers involving genetics, hormones, UV sunlight, and infections.',
    whenToSeeDoctor:
      'Consult a physician or rheumatologist if unexplained fatigue, joint swelling, and sun-sensitive rashes persist.',
  },
  {
    keywords: /\bcancer\b|\btumor\b/,
    title: 'Cancer & Tumor Screening Overview',
    overview:
      'Cancer occurs when abnormal cells grow uncontrollably; early detection through screenings dramatically improves outcomes.',
    symptoms:
      'Warning signs to get checked include an unexplained lump, persistent cough or hoarseness over 3 weeks, unexplained weight loss, abnormal bleeding, or a changing mole.',
    causes: 'Genetic mutations influenced by age, tobacco, UV radiation, chronic infections, or family history.',
    whenToSeeDoctor:
      'Consult a doctor promptly if you notice any persistent unexplained lump, bleeding, or lasting symptom—early evaluation does not always mean cancer, and catching issues early saves lives.',
  },
  {
    keywords: /\bindigestion\b|\bbloat(?:ed|ing)?\b|\bdyspepsia\b|\bacidity\b|\bheartburn\b/,
    title: 'Acidity, Heartburn & Indigestion (Dyspepsia)',
    overview:
      'Indigestion and acidity cause uncomfortable burning or fullness in the upper abdomen and lower chest, typically triggered by stomach acid irritating the lining.',
    symptoms:
      'Burning feeling behind the breastbone (heartburn), upper belly bloating, sour burps, early fullness while eating, mild nausea, and discomfort when lying flat.',
    causes: 'Large, spicy, fried, or late-night meals, caffeine, NSAID painkillers, stress, or acid reflux (GERD).',
    whenToSeeDoctor:
      'Consult a doctor if acidity happens more than twice a week or wakes you at night; call 112 immediately if chest burning radiates to arm/jaw or comes with sweating and shortness of breath.',
  },
  {
    keywords: /\bmuscle cramps?\b|\bleg cramps?\b|\bcharley horse\b/,
    title: 'Muscle Cramps & Spasms',
    overview:
      'A muscle cramp is a sudden, tight, involuntary contraction of one or more muscles—often in the calf or foot at night or during exercise.',
    symptoms:
      'Sudden sharp tightening or knotting sensation in the calf, thigh, or foot lasting seconds to several minutes, followed by brief soreness.',
    causes: 'Dehydration, low electrolytes (potassium, magnesium, calcium), muscle fatigue, prolonged sitting/standing, or side effects of certain blood pressure medicines.',
    whenToSeeDoctor:
      'Gentle stretching, warm compresses, and hydration help mild cramps; see a doctor if cramps are frequent, wake you nightly, or cause leg swelling or weakness.',
  },
  {
    keywords: /\bsunburn\b|\bheat rash\b|\bprickly heat\b/,
    title: 'Sunburn & Heat Rash (Prickly Heat)',
    overview:
      'Sunburn is UV radiation skin inflammation, while heat rash happens when sweat ducts get blocked in hot humid weather.',
    symptoms:
      'Sunburn: warm red tender skin that may blister after sun exposure. Heat rash: clusters of tiny prickly itchy red bumps in skin folds, neck, or back.',
    causes: 'Unprotected UV sunlight exposure (sunburn) or trapped sweat under tight clothing in high humidity (heat rash).',
    whenToSeeDoctor:
      'Use cool showers, breathable cotton clothing, and soothing moisturizer; seek medical care if wide blistering, fever, chills, or pus signs develop.',
  },
  {
    keywords: /\bmotion sickness\b|\btravel sickness\b|\bsea sickness\b/,
    title: 'Motion Sickness',
    overview:
      'Motion sickness happens when your inner ear balance sensors, eyes, and muscles send conflicting movement signals to the brain while traveling.',
    symptoms:
      'Queasiness, cold sweats, dizziness, yawning, pallor, and nausea or vomiting during car, bus, boat, or air travel.',
    causes: 'Reading in a moving vehicle, bumpy travel, winding roads, or rough seas.',
    whenToSeeDoctor:
      'Sitting in the front seat looking at the distant horizon and sipping water helps; ask a doctor or pharmacist before travel about safe preventative options.',
  },
  {
    keywords: /\biron deficiency\b|\blow ferritin\b|\blow iron\b/,
    title: 'Iron Deficiency (Low Iron Stores / Ferritin)',
    overview:
      'Iron deficiency occurs before or alongside anemia when the body’s stored iron (ferritin) runs low, reducing oxygen delivery and cellular energy.',
    symptoms:
      'Unusual tiredness, shortness of breath climbing stairs, dizziness, hair thinning, pale inner eyelids, brittle nails, and restless legs.',
    causes: 'Heavy menstrual periods, low dietary iron, frequent blood donation, pregnancy, or poor gut absorption.',
    whenToSeeDoctor:
      'Ask a doctor for serum ferritin and CBC tests before starting iron tablets so the right dose and underlying cause are confirmed safely.',
  },
  {
    keywords: /\bseasonal cold vs flu\b|\bcold vs flu\b|\bdifference between cold and flu\b/,
    title: 'Common Cold vs. Seasonal Flu Guide',
    overview:
      'Both common cold and influenza are viral respiratory infections, though influenza usually begins much more abruptly and feels noticeably more intense.',
    symptoms:
      'Common Cold: gradual start, runny/stuffy nose, sneezing, mild sore throat, rare high fever. Flu: sudden onset, high fever/chills, heavy muscle aches, dry cough, headache, and marked fatigue.',
    causes: 'Rhinoviruses (colds) vs. Influenza A/B viruses (flu), both spread via respiratory droplets.',
    whenToSeeDoctor:
      'See a doctor early if high fever lasts over 3 days, or seek urgent care for chest pain, shortness of breath, confusion, or dizziness.',
  },
  {
    keywords: /\bchronic fatigue\b|\balways tired\b|\bconstant tiredness\b/,
    title: 'Persistent Fatigue & Low Energy',
    overview:
      'Ongoing daytime exhaustion that does not improve after a full night of rest often points to an underlying nutritional, sleep, hormonal, or stress factor.',
    symptoms:
      'Heavy tiredness lasting weeks, poor focus ("brain fog"), low stamina during routine errands, and unrefreshing sleep.',
    causes: 'Anemia/low iron, vitamin D or B12 deficiency, thyroid imbalance, sleep apnea, diabetes, viral recovery, or chronic stress.',
    whenToSeeDoctor:
      'Consult a physician for a basic fatigue panel (CBC, thyroid TSH, vitamin B12/D, blood glucose) if tiredness persists beyond 2 weeks.',
  },
];

function extractRequestedTopicTerm(rawQuery: string): string {
  const cleaned = normalizeSpokenOrTypedText(rawQuery)
    .replace(/[?!.,]+/g, ' ')
    .trim()
    .replace(
      /^(?:what are (?:the )?symptoms? of|what is (?:the )?symptoms? of|give me (?:the )?symptoms? of|tell me (?:the )?symptoms? of|show (?:me )?(?:the )?symptoms? of|symptoms? of|signs? of|what causes|causes of|what is|what are|who is|who are|tell me about|explain|define|do you have (?:any |a |an )?(?:data (?:on|for) )?|is there (?:any |a |an )?|are there (?:any )?|check if|is|are|find (?:me )?(?:a |an |the )?|show (?:me )?(?:available |all |data for |data on )?|list (?:all )?|search (?:for )?|look ?up|check (?:data for |data on )?|get (?:data for |data on )?|any)\s+/i,
      ''
    )
    .trim()
    .replace(/\s+(?:symptoms?|available(?:\s+right now|\s+today)?|on duty(?:\s+right now|\s+today)?|in (?:the )?hospital|right now|today|please)$/i, '')
    .trim();
  return cleaned.slice(0, 60);
}

function lookupCuratedOrTrainedDiseaseInfo(
  norm: string,
  artifact: TrainedClinicalArtifact | null
): string | null {
  // Score every curated guide by longest specific phrase match so multi-word terms
  // like "hay fever", "viral fever", "whooping cough", or "peptic ulcer" NEVER
  // collide with shorter generic words like "fever", "cough", or "ulcer".
  let bestGuide: DiseaseGuideEntry | null = null;
  let bestScore = 0;

  for (const guide of CURATED_DISEASE_KNOWLEDGE) {
    const flags = guide.keywords.flags.includes('g') ? guide.keywords.flags : `${guide.keywords.flags}g`;
    const globalRe = new RegExp(guide.keywords.source, flags);
    const matches = Array.from(norm.matchAll(globalRe));
    if (matches.length === 0) continue;

    let maxLen = 0;
    let wordBonus = 0;
    for (const m of matches) {
      const text = (m[0] || '').trim();
      if (text.length > maxLen) maxLen = text.length;
      const words = text.split(/\s+/).filter(Boolean).length;
      if (words > 1 && words * 8 > wordBonus) wordBonus = words * 8;
    }
    const score = maxLen + wordBonus;
    if (score > bestScore) {
      bestScore = score;
      bestGuide = guide;
    }
  }

  if (bestGuide) {
    return `${bestGuide.title}: ${bestGuide.overview}\n\nCommon symptoms: ${bestGuide.symptoms}\n\nCommon causes: ${bestGuide.causes}\n\nWhen to consult a doctor: ${bestGuide.whenToSeeDoctor}`;
  }

  // Search all 116 diseases in trained_clinical_model.json
  if (artifact?.disease_symptom_profiles?.diseases) {
    const topic = extractRequestedTopicTerm(norm);
    const matched = artifact.disease_symptom_profiles.diseases.find((d) => {
      const dl = d.disease.toLowerCase().replace(/\.\.\.$/, '');
      if (norm.includes(dl)) return true;
      if (topic.length >= 4 && (dl.includes(topic) || topic.includes(dl))) return true;
      const tokens = dl.split(/[^a-z0-9]+/).filter((t) => t.length >= 5);
      return tokens.length > 0 && tokens.every((t) => norm.includes(t));
    });

    if (matched) {
      const p = matched.symptom_probs;
      const prominentSymptoms: string[] = [];
      if (p.fever >= 0.35) prominentSymptoms.push('fever');
      if (p.cough >= 0.35) prominentSymptoms.push('cough');
      if (p.fatigue >= 0.35) prominentSymptoms.push('fatigue or weakness');
      if (p.difficulty_breathing >= 0.3) prominentSymptoms.push('difficulty breathing or shortness of breath');
      if (p.bp_high >= 0.4) prominentSymptoms.push('elevated blood pressure');
      if (p.bp_low >= 0.35) prominentSymptoms.push('low blood pressure');
      if (p.cholesterol_high >= 0.4) prominentSymptoms.push('elevated cholesterol');

      const symptomText =
        prominentSymptoms.length > 0
          ? `Key clinical indicators tracked for ${matched.disease} commonly include ${prominentSymptoms.join(', ')}, alongside condition-specific signs depending on stage and severity.`
          : `${matched.disease} is tracked in our clinical reference profiles (typical patient age ~${matched.avg_age} years), though specific physical symptoms vary by individual and stage.`;

      return `${matched.disease} (Clinical Overview): ${symptomText}\n\nRecommended priority: ${matched.urgency_hint}. If you or someone else are experiencing symptoms, a qualified physician can perform proper clinical tests to confirm and guide safe treatment.`;
    }
  }

  // Check Mental Health or Eye Oncology trained entries
  if (artifact?.mental_health_triage?.diagnoses) {
    const mh = artifact.mental_health_triage.diagnoses.find((m) =>
      norm.includes(m.diagnosis.toLowerCase())
    );
    if (mh) {
      return `${mh.diagnosis}: Common signs can include ${mh.common_emotional_states.join(', ').toLowerCase()} feelings, sleep or concentration changes, and persistent distress affecting daily life. Evidence-based therapies such as ${mh.top_therapies.slice(0, 2).join(' and ')} under professional care show strong recovery outcomes.`;
    }
  }

  if (artifact?.eye_cancer_oncology?.cancer_types) {
    const eye = artifact.eye_cancer_oncology.cancer_types.find((c) =>
      norm.includes(c.cancer_type.toLowerCase())
    );
    if (eye) {
      return `Ocular ${eye.cancer_type}: An uncommon eye oncology condition that may present with blurry vision, floaters, eye pain, pupil changes, or visible spots. Early specialist ophthalmology examination and imaging are essential.`;
    }
  }

  return null;
}

const SPECIALTY_ALIAS_MAP: Array<[RegExp, string]> = [
  [/\b(cardiolog[a-z]*|heart|cardiac)\b/, 'DEPT-CRD'],
  [/\b(neurolog[a-z]*|neurosurg[a-z]*|brain|stroke|migraine)\b/, 'DEPT-NEU'],
  [/\b(orthoped[a-z]*|ortho|bone|joint|spine|sciatica)\b/, 'DEPT-ORT'],
  [/\b(pediatr[a-z]*|paediatr[a-z]*|child|kid)\b/, 'DEPT-PED'],
  [/\b(dermatolog[a-z]*|skin|rash|eczema|hair)\b/, 'DEPT-DER'],
  [/\b(gastro[a-z]*|stomach|digest[a-z]*|liver|ulcer)\b/, 'DEPT-GAS'],
  [/\b(ophthalm[a-z]*|eye|vision|ocular)\b/, 'DEPT-OPH'],
  [/\b(pulmon[a-z]*|lung|respirat[a-z]*|asthma)\b/, 'DEPT-PUL'],
  [/\b(endocrin[a-z]*|diabet[a-z]*|thyroid|hormone)\b/, 'DEPT-END'],
  [/\b(psychiatr[a-z]*|mental|psycholog[a-z]*|counsel[a-z]*)\b/, 'DEPT-PSY'],
  [/\b(oncolog[a-z]*|cancer|tumor)\b/, 'DEPT-ONC'],
  [/\b(emergenc[a-z]*|trauma|er)\b/, 'DEPT-EMG'],
  [/\b(general medicine|general physician|internal medicine|fever|cold|flu|primary care)\b/, 'DEPT-GEN'],
  [/\b(general surgery|surgeon|surgery)\b/, 'DEPT-SUR'],
];

function matchesKnownDoctorName(norm: string, doctorNames: string[]): boolean {
  for (const full of doctorNames) {
    const plain = full.replace(/^Dr\.?\s+/i, '').trim().toLowerCase();
    if (!plain) continue;
    if (norm.includes(plain)) return true;
    const parts = plain.split(/\s+/).filter((p) => p.length >= 5);
    if (parts.some((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm))) {
      return true;
    }
  }
  return false;
}

function isExplicitHospitalDataLookup(rawQuery: string, doctorNames: string[] = []): boolean {
  const norm = normalizeSpokenOrTypedText(rawQuery);
  if (/\b(symptoms? of|signs? of)\b/.test(norm)) return false;
  if (/\b(i have|i am having|my chest|cannot breathe|can't breathe)\b/.test(norm)) return false;
  if (/\b(without asking a doctor|asking a doctor|safe to take|consult a doctor|see a doctor)\b/.test(norm)) {
    return false;
  }

  if (doctorNames.length > 0 && matchesKnownDoctorName(norm, doctorNames)) {
    return true;
  }

  const asksDirectoryAction =
    /\b(find|show|list|search|lookup|look up|check|get|give|available|any|who are|which|is|do you have|where is|how do i reach|how to get to|directions to|cost of|price of|estimate|fees? for|how to prepare|upcoming)\b/.test(
      norm
    );
  const mentionsHospitalEntity =
    /\b(doctors?|dr\.?|specialists?|departments?|slots?|appointments?|cardiolog[a-z]*|neurolog[a-z]*|orthoped[a-z]*|pediatr[a-z]*|paediatr[a-z]*|dermatolog[a-z]*|gastro[a-z]*|ophthalm[a-z]*|pulmon[a-z]*|endocrin[a-z]*|psychiatr[a-z]*|psycholog[a-z]*|oncolog[a-z]*|dentists?|urologists?|gynecologists?|nephrologists?|ent|radiologists?|surgeons?|hospital data|patient data|clinical data|dataset|records?|data|icu|pharmacy|laboratory|radiology|operation theatre|billing|cafeteria|restroom|parking|reception|floor map|navigation|insurance|cashless|tpa|cost estimate|treatment pricing|preparation guide|health camps?|blood donation|vaccination drive|events?)\b/.test(
      norm
    );
  return asksDirectoryAction && mentionsHospitalEntity;
}

// ---------------------------------------------------------------------------
// Fast, Accurate Non-Clinical & General Knowledge Helpers
// ---------------------------------------------------------------------------
function answerCasualOrKnowledgeDeterministically(
  intent: ConversationIntent,
  rawQuery: string,
  memory: ConversationMemoryState
): string | null {
  const norm = normalizeSpokenOrTypedText(rawQuery);

  if (intent === 'Greeting') {
    if (/how are you|how's it going|how do you do/.test(norm)) {
      return "I'm doing well, thank you for asking! How are you feeling today, and how can I help you?";
    }
    if (/good morning/.test(norm)) {
      return 'Good morning! Welcome to LifePulse. How can I help you today?';
    }
    if (/good afternoon/.test(norm)) {
      return 'Good afternoon! Welcome to LifePulse. How can I help you today?';
    }
    if (/good evening/.test(norm)) {
      return 'Good evening! Welcome to LifePulse. How can I help you today?';
    }
    return 'Hello! Welcome to LifePulse. How can I help you with your health or questions today?';
  }

  if (intent === 'Goodbye') {
    return 'Take care! Wishing you good health. Feel free to reach out anytime you need help.';
  }

  if (intent === 'General conversation') {
    if (/how are you|how's it going|how is it going|how do you do|how's your day|how is your day/.test(norm)) {
      return "I'm doing great, thank you for asking! How are you feeling today, and what can I help you with?";
    }
    if (/^(?:i am doing |i'm doing |i am |i'm |doing )?(?:fine|good|great|well|okay|ok|alright|not bad|pretty good|feeling good|feeling great)\b/.test(norm)) {
      return "Glad to hear you're doing well! Feel free to ask me anytime about symptoms, disease details, medications, hospital doctors, or general questions.";
    }
    if (/thank|thanks|appreciate|very helpful|good job|well done/.test(norm)) {
      return "You're very welcome! I'm glad I could help. Let me know if there is anything else you would like to ask.";
    }
    if (/who are you|what are you|what is your name|what's your name|tell me about yourself|introduce yourself|are you (?:a |an )?(?:ai|bot|robot|assistant|doctor|human|real)|who made you|who created you/.test(norm)) {
      return "I'm the LifePulse AI healthcare assistant—a digital assistant (not a human doctor) designed to answer health questions, explain disease symptoms, share medication safety tips, connect you with live LifePulse doctors, and help with everyday questions.";
    }
    if (/how can you help|how could you help|how do you help|what can you help|what can you do|how do you work|how does this work|how does lifepulse work|can you help me|can you help|i need (?:your )?help|please help me|what do you do|what services|tell me about lifepulse|what is lifepulse/.test(norm)) {
      return "I'm happy to help! Here is what I can do for you:\n• Check symptoms and match you with available LifePulse specialists\n• Explain symptoms and causes of diseases (such as fever, dengue, diabetes, or asthma)\n• Share safe general medication guidance\n• Look up available hospital doctors, departments, and open slots\n• Answer everyday health and general knowledge questions\n\nWhat would you like help with right now?";
    }
    if (/can you hear me|do you understand me|testing|just testing|just checking/.test(norm)) {
      return "Yes, I can hear and understand you clearly! Go ahead and ask your question—or tap the microphone to speak anytime.";
    }
    if (/^(ok|okay|alright|got it|understood|sounds good|fine|cool|nice|great|awesome|sure|yes|no|nope|yeah|yep|maybe|never mind|no worries|sorry)\b/.test(norm)) {
      return "Got it! Let me know whenever you have a question about your health, symptoms, doctors, or anything else.";
    }
    return "I'm here to help! Feel free to ask about any symptoms, a disease like fever or dengue, medicine safety, available doctors, or an everyday question.";
  }

  if (intent === 'General knowledge') {
    if (/capital of india/.test(norm)) return 'The capital of India is New Delhi.';
    if (/capital of france/.test(norm)) return 'The capital of France is Paris.';
    if (/capital of japan/.test(norm)) return 'The capital of Japan is Tokyo.';
    if (/capital of (usa|united states|america)/.test(norm)) return 'The capital of the United States is Washington, D.C.';
    if (/capital of (uk|united kingdom|england|britain)/.test(norm)) return 'The capital of the United Kingdom is London.';
    if (/who invented the telephone/.test(norm)) return 'Alexander Graham Bell is credited with patenting the first practical telephone in 1876.';
    if (/planets\b.*\bsolar system/.test(norm)) return 'There are 8 recognized planets in our solar system: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, and Neptune.';
    if (/photosynthesis/.test(norm)) return 'Photosynthesis is the process by which green plants, algae, and some bacteria use sunlight, water, and carbon dioxide to produce glucose (energy) and release oxygen.';
    if (/largest ocean/.test(norm)) return 'The Pacific Ocean is the largest and deepest ocean on Earth.';
    if (/speed of light/.test(norm)) return 'The speed of light in a vacuum is approximately 299,792 kilometers per second (about 186,282 miles per second).';
    if (/normal blood pressure/.test(norm)) return 'A normal adult resting blood pressure reading is typically below 120/80 mmHg. Readings consistently at or above 130/80 mmHg should be reviewed by a doctor.';
    if (/normal (?:body )?temperature/.test(norm)) return 'Normal average human body temperature is around 98.6°F (37°C), with healthy daily variation roughly between 97°F (36.1°C) and 99°F (37.2°C). A reading of 100.4°F (38°C) or higher is generally considered a fever.';
    if (/normal heart rate|normal pulse/.test(norm)) return 'A normal resting heart rate for adults ranges from 60 to 100 beats per minute.';
    if (/normal (?:blood )?sugar|normal glucose/.test(norm)) return 'A normal fasting blood glucose level for most adults is between 70 and 99 mg/dL (3.9 to 5.5 mmol/L).';
    if (/emergency number|ambulance number/.test(norm)) return 'In India, call 112 for national emergency services or 108 for an ambulance, and 14416 (Tele-MANAS) for mental health support.';
    if (/how many bones\b.*\bhuman body/.test(norm)) return 'An adult human body has 206 bones.';
    if (/chambers\b.*\bheart/.test(norm)) return 'The human heart has 4 chambers: two upper atria and two lower ventricles.';
    if (/largest organ/.test(norm)) return 'The skin is the largest organ of the human body.';
    if (/how many continents/.test(norm)) return 'There are 7 continents on Earth: Asia, Africa, North America, South America, Antarctica, Europe, and Australia.';
    const mathMatch = norm.match(/\b(\d+)\s*([\+\-\*\/])\s*(\d+)\b/);
    if (mathMatch) {
      const a = Number(mathMatch[1]);
      const op = mathMatch[2];
      const b = Number(mathMatch[3]);
      const val = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b !== 0 ? a / b : NaN;
      if (!Number.isNaN(val)) return `${a} ${op} ${b} equals ${Number.isInteger(val) ? val : val.toFixed(2)}.`;
    }
  }

  if (intent === 'Medicine-related question') {
    if (/paracetamol|acetaminophen/.test(norm)) {
      return `Paracetamol (acetaminophen) is commonly used to relieve mild-to-moderate pain and reduce fever. However, the safe dose depends on your age, weight, liver health, and any other cold or pain medicines you may already be taking (to avoid accidental double-dosing).\n\nTo give you safer general guidance: who is this medicine for (adult or child), what symptoms are you treating, and do you have any liver conditions or take other daily medications?\n\nNever exceed the maximum daily limit on the package, and consult a doctor or pharmacist before taking it if you have liver problems or take regular prescriptions.`;
    }
    if (/ibuprofen/.test(norm)) {
      return `Ibuprofen is an anti-inflammatory pain reliever (NSAID) used for fever, headaches, and muscle or joint aches. Because NSAIDs can irritate the stomach, affect the kidneys, or raise blood pressure in some people, it is not safe for everyone—especially those with stomach ulcers, kidney disease, asthma triggered by NSAIDs, pregnancy, or uncontrolled high blood pressure.\n\nCould you share what symptom you are treating and whether you have high blood pressure, stomach issues, or take blood thinners or other medications?\n\nPlease check with a doctor or pharmacist before using ibuprofen if you have any ongoing medical conditions.`;
    }
    if (/metformin|insulin|blood pressure medication|amlodipine|losartan|atorvastatin|antibiotic/.test(norm)) {
      return `Prescription medications like diabetes, blood pressure, cholesterol, or antibiotic treatments must be taken exactly as prescribed by your doctor. You should never start, stop, or change the dose of a prescription medicine on your own, as doing so can cause unsafe blood sugar, blood pressure, or infection rebound.\n\nCould you share what question or side effect you are noticing? If you are experiencing severe symptoms such as dizziness, swelling, or trouble breathing after taking a medicine, seek prompt medical attention.`;
    }
    if (/cetirizine|loratadine|antihistamine|cough syrup|cold medicine|decongestant/.test(norm)) {
      return `Common allergy and cold medicines (like antihistamines or cough syrups) are meant for short-term symptom relief and should match your exact symptom and age group. First-generation antihistamines and some cough syrups can cause drowsiness, while oral decongestants can raise blood pressure—and multi-symptom cold remedies often contain paracetamol already.\n\nAlways check the active ingredients so you do not double-dose, avoid sedating syrups in young children without pediatric guidance, and check with a doctor or pharmacist if you have high blood pressure, asthma, or pregnancy.`;
    }
    if (/antacid|omeprazole|pantoprazole|acid reducer|ors|oral rehydration|aspirin/.test(norm)) {
      if (/ors|oral rehydration/.test(norm)) {
        return `Oral Rehydration Solution (ORS) restores essential water and electrolytes safely during diarrhea, vomiting, or heat exhaustion. Mix pre-packaged ORS packets strictly with the exact amount of clean drinking water stated on the label and take frequent small sips rather than large gulps.\n\nConsult a doctor urgently if fluids cannot be kept down, urine stops, or blood appears in stool.`;
      }
      if (/aspirin/.test(norm)) {
        return `Aspirin can irritate the stomach lining and thin the blood, and it should NEVER be given to children or teens with viral fevers due to the risk of Reye’s syndrome, nor taken casually during suspected dengue because of bleeding risk.\n\nAlways confirm safe dosing with a physician before starting or stopping aspirin.`;
      }
      return `Over-the-counter antacids and acid reducers (such as omeprazole or pantoprazole) calm stomach acid, though relying on them daily beyond 2 weeks can mask underlying ulcers or reflux.\n\nConsult a physician if heartburn persists, causes trouble swallowing, or comes with black stools or chest pain.`;
    }
  }

  if (intent === 'Disease information') {
    const info = lookupCuratedOrTrainedDiseaseInfo(norm, loadTrainedClinicalArtifact());
    if (info) return info;
  }

  if (intent === 'Health advice') {
    if (/cholesterol|heart/.test(norm)) {
      return `To support healthy cholesterol levels naturally, focus on soluble fiber (oats, beans, fruits, vegetables), replace saturated and trans fats with healthy fats (olive oil, nuts, seeds, fatty fish), aim for at least 150 minutes of moderate physical activity per week, maintain a healthy weight, and avoid smoking.\n\nA doctor can review your lipid panel and advise whether lifestyle changes alone are enough for your personal risk profile.`;
    }
    if (/blood pressure|bp control|dash diet/.test(norm)) {
      return `To help keep blood pressure in a healthy range, aim for lower sodium intake (under 1,500–2,000 mg/day), add potassium-rich produce (bananas, spinach, beans), get 30 minutes of brisk daily movement, manage stress, limit alcohol, and keep home cuff readings at consistent seated times.\n\nIf readings consistently exceed 130/80 mmHg, consult a physician for a tailored care plan.`;
    }
    if (/sleep|insomnia/.test(norm)) {
      return `For better sleep quality, try keeping a consistent wake-up and bedtime schedule, dimming screens at least 45 minutes before bed, keeping your bedroom cool and dark, avoiding caffeine after mid-afternoon, and getting morning daylight exposure.\n\nIf poor sleep lasts more than a few weeks or leaves you exhausted during the day, discussing it with a doctor can help rule out sleep apnea or stress-related causes.`;
    }
    if (/water|hydrat/.test(norm)) {
      return `Most healthy adults do well with around 2 to 3 liters (roughly 8 to 12 cups) of fluids per day from water, other drinks, and water-rich foods—though needs increase in hot weather, exercise, fever, or illness. Pale yellow urine is usually a practical sign of good hydration.\n\nNote that people with certain heart or kidney conditions may need specific fluid limits recommended by their doctor.`;
    }
    if (/eye strain|screen|eyesight|vision care/.test(norm)) {
      return `For screen-related eye comfort, follow the 20-20-20 rule: every 20 minutes, look at something 20 feet away for 20 seconds, blink consciously to keep the tear film fresh, position screens slightly below eye level, and avoid harsh overhead glare.\n\nSchedule an ophthalmology exam if blurry vision, halos, or eye pain persist.`;
    }
    if (/immunity|immune|vitamin/.test(norm)) {
      return `Steady immune health rests on 7–9 hours of quality sleep, balanced whole foods rich in protein, zinc, vitamin C, and leafy greens, regular moderate exercise, hand hygiene, staying current on recommended vaccinations, and managing chronic stress.\n\nCheck with a physician before starting high-dose vitamin supplements, as targeted blood testing ensures safe dosing.`;
    }
  }

  if (intent === 'Mental and emotional support') {
    if (/panic/.test(norm)) {
      return `I'm really sorry you're going through a panic attack—that sensation can feel terrifying, even though panic waves usually peak within several minutes. Try focusing on slow, steady breathing: inhale gently for 4 seconds, pause briefly, and exhale slowly for 6 seconds, while keeping your feet grounded on the floor.\n\nIf you are also having chest pain, fainting, or trouble catching your breath that does not settle, please seek urgent medical care or call 112. Otherwise, would you like to share what triggered this or how long you've been feeling this way?`;
    }
    return `I'm sorry you're feeling this way, and I'm glad you reached out. Carrying stress, sadness, or overwhelm on your own can feel heavy, and taking things one small step at a time is completely okay.\n\nIf you feel comfortable sharing, what has been weighing on you most lately? Speaking with a qualified doctor or mental health counselor can also provide steady, personalized support.`;
  }

  if (intent === 'Follow-up question' && memory.activeTopic === 'diabetes') {
    return `Managing or preventing diabetes typically centers on balanced meals rich in non-starchy vegetables, whole grains, and lean protein, regular daily movement such as brisk walking, staying hydrated, and tracking blood sugar or HbA1c as advised by a physician.\n\nPlease let me know if you are asking for general knowledge or if you are experiencing any active symptoms.`;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Main Conversational, Safety & Clinical Assistant Entry Point
// ---------------------------------------------------------------------------
export async function runClinicalTriageAgent(params: {
  db: DatabaseSync;
  query: string;
  profile?: SymptomProfileInput;
  history?: ConversationTurn[];
  conversationState?: Partial<ConversationMemoryState>;
  todayDate: (offsetDays?: number) => string;
  getDoctorSlotSchedule: (
    doctorId: string,
    dateStr: string
  ) => { isDayAvailable: boolean; slots: Array<{ time: string; available: boolean; reason?: string }> };
}): Promise<ClinicalTriageResult> {
  const { db, query, profile, history, conversationState, todayDate, getDoctorSlotSchedule } = params;
  const artifact = loadTrainedClinicalArtifact();

  const intent = classifyIntent({
    query,
    profile,
    history,
    memory: conversationState,
  });

  const updatedMemory = mergeConversationMemory({
    query,
    intent,
    previous: conversationState,
    history,
    profile,
  });

  const historyAnalysis = analyzeConversationHistory(history, updatedMemory, query);

  const combinedClinicalContext = [
    query,
    updatedMemory.symptoms.join(' '),
    updatedMemory.associatedSymptoms.join(' '),
    updatedMemory.duration ? `duration ${updatedMemory.duration}` : '',
    updatedMemory.severity ? `severity ${updatedMemory.severity}` : '',
    updatedMemory.existingConditions ? `conditions ${updatedMemory.existingConditions}` : '',
    updatedMemory.currentMedications ? `medications ${updatedMemory.currentMedications}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const criticalRedFlags = detectMedicalEmergencyFlags(query);
  const voiceEmotion = detectVoiceEmotion(query, intent, criticalRedFlags);
  const voiceProfile = getVoiceProfileForEmotion(voiceEmotion);
  const allDoctorNames = getAllDoctorNames(db);

  const modelSummary = {
    total_unique_records: artifact?.total_unique_clinical_records ?? 366996,
    datasets_trained: artifact?.datasets_trained ?? 8,
    trained_at: artifact?.trained_at ?? new Date().toISOString().slice(0, 19),
    quietest_hours: artifact?.appointment_crowd?.quietest_hours ?? ['09:00', '16:00'],
  };

  // Handle explicit meta-queries asking to analyze/recap previous questions & answers (unless emergency!)
  if (criticalRedFlags.length === 0 && historyAnalysis.isHistoryRecallQuery) {
    let recallReply = '';
    let poweredBy: 'gemini' | 'trained-clinical-model' = 'trained-clinical-model';
    if (hasConfiguredGeminiKey() && historyAnalysis.previousUserQuestions.length > 0) {
      try {
        const prompt = `You are LifePulse, a careful healthcare AI assistant.
Analyze ALL previous user questions and assistant answers below, then clearly answer the user's meta-question.

FULL CONVERSATION HISTORY:
${historyAnalysis.formattedTranscript}

CONVERSATION ANALYSIS:
${historyAnalysis.structuredSummary}

User request: "${query}"

Rules:
- Directly reference the user's previous questions AND your previous answers accurately.
- Never invent facts that are not in the conversation history.
- Never write any doctor names in prose.
- Be concise, warm, and well-structured.`;
        const aiRes = await Promise.race([
          geminiClient.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
        ]);
        if (aiRes?.text?.trim()) {
          recallReply = sanitizeProseNoDoctorNames(aiRes.text.trim(), allDoctorNames);
          if (updatedMemory.symptoms.length > 0) {
            recallReply = ensureConsultDoctorNoticeForClinical(recallReply);
          }
          poweredBy = 'gemini';
        }
      } catch {
        // deterministic recall below
      }
    }

    if (!recallReply) {
      recallReply = buildHistoryRecallReply(
        historyAnalysis,
        updatedMemory,
        normalizeSpokenOrTypedText(query),
        allDoctorNames
      );
    }

    return {
      reply: recallReply,
      detected_intent: 'Follow-up question',
      voice_emotion: 'normal',
      show_clinical_details: false,
      updated_memory: updatedMemory,
      urgency_hint: 'Routine',
      risk_score_pct: 0,
      critical_red_flags: [],
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: null,
      recommended_doctors: [],
      model_summary: modelSummary,
      powered_by: poweredBy,
      disclaimer: updatedMemory.symptoms.length > 0 ? MANDATORY_DOCTOR_CONSULT_NOTICE : '',
    };
  }

  // Live real-time SQLite hospital snapshot — updates immediately as Head-Coordinator edits data
  const liveSnapshot = buildLiveHospitalKnowledgeSnapshot(db);

  // =========================================================================
  // FAST PATH 0: Live Hospital & Basic Patient Questions (Hours, Booking,
  // QR Bank Payment, PDF Downloads, Family Doctor, Campus Guide, Queue, Costs)
  // Skip when the user is directly answering a clinical follow-up question asked by the agent!
  // =========================================================================
  const isAnsweringClinicalAgentQuestion =
    intent === 'Follow-up question' &&
    historyAnalysis.isAnsweringLastQuestion &&
    updatedMemory.symptoms.length > 0 &&
    !/\b(visiting hours?|qr code|how to pay|bank account|download|pdf|family doctor|campus guide|where is)\b/.test(
      normalizeSpokenOrTypedText(query)
    );

  if (criticalRedFlags.length === 0 && !isAnsweringClinicalAgentQuestion) {
    const faqMatch = matchBasicPatientFaq(query, liveSnapshot);
    if (faqMatch) {
      return {
        reply: faqMatch.reply,
        detected_intent: faqMatch.intent,
        voice_emotion: 'normal',
        show_clinical_details: false,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }
  }

  // =========================================================================
  // FAST PATH 1: Non-clinical conversational & general knowledge intents
  // NEVER activate medical diagnosis scoring or doctor tables for these!
  // =========================================================================
  if (
    !isExplicitHospitalDataLookup(query, allDoctorNames) &&
    (intent === 'Greeting' ||
      intent === 'General conversation' ||
      intent === 'Goodbye' ||
      intent === 'General knowledge')
  ) {
    let reply = answerCasualOrKnowledgeDeterministically(intent, query, updatedMemory) || '';

    if (!reply && intent === 'General knowledge' && hasConfiguredGeminiKey()) {
      try {
        const prompt = `You are a helpful, friendly, intelligent healthcare assistant for ${liveSnapshot.hospital_name}.
${liveSnapshot.prompt_context}

${historyAnalysis.formattedTranscript ? `FULL CONVERSATION SO FAR:\n${historyAnalysis.formattedTranscript}\n\n` : ''}${historyAnalysis.structuredSummary ? `CONVERSATION ANALYSIS:\n${historyAnalysis.structuredSummary}\n\n` : ''}User question: "${query}"
Analyze any previously asked questions and previous answers above before replying. Use the live hospital snapshot above whenever the question touches hospital details, services, hours, doctors, payments, campus directions, family doctor features, or documents. Answer accurately, clearly, and concisely in plain English (1-3 sentences). If you are uncertain of an exact fact, say so honestly.`;
        const aiRes = await Promise.race([
          geminiClient.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
        ]);
        if (aiRes && aiRes.text?.trim()) {
          reply = sanitizeProseNoDoctorNames(aiRes.text.trim(), allDoctorNames);
        }
      } catch {
        // fallback below
      }
    }

    if (!reply) {
      reply =
        "I don't have exact details on that specific question right now, though I can help immediately with health symptoms, diseases (such as fever, dengue, or diabetes), medication safety, available hospital doctors, or wellness advice. How else can I help you?";
    }

    return {
      reply,
      detected_intent: intent,
      voice_emotion: voiceEmotion,
      show_clinical_details: false,
      updated_memory: updatedMemory,
      urgency_hint: 'Routine',
      risk_score_pct: 0,
      critical_red_flags: [],
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: null,
      recommended_doctors: [],
      model_summary: modelSummary,
      powered_by: hasConfiguredGeminiKey() && intent === 'General knowledge' ? 'gemini' : 'trained-clinical-model',
      disclaimer: '',
    };
  }

  // =========================================================================
  // FAST PATH 2: Medical Emergency (Immediate Safety Priority — 112 / 108)
  // Stop questioning, no lengthy diagnosis, no false reassurance, no doctor names in prose!
  // =========================================================================
  const queryLiveDoctors = (targetDeptId: string, secondaryDeptId: string) => {
    const deptRow =
      (db
        .prepare('SELECT department_id, name, avg_consult_minutes FROM Departments WHERE department_id = ?')
        .get(targetDeptId) as { department_id: string; name: string; avg_consult_minutes: number } | undefined) ||
      (db
        .prepare("SELECT department_id, name, avg_consult_minutes FROM Departments WHERE department_id = 'DEPT-GEN'")
        .get() as { department_id: string; name: string; avg_consult_minutes: number } | undefined);

    const rawDocs = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, doc.status, doc.experience_years,
                doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.is_active = 1 AND doc.status != 'Off Shift'
         ORDER BY
           CASE
             WHEN doc.department_id = ? THEN 0
             WHEN doc.department_id = ? THEN 1
             WHEN doc.department_id = 'DEPT-EMG' THEN 2
             WHEN doc.department_id = 'DEPT-GEN' THEN 3
             ELSE 4
           END,
           CASE
             WHEN doc.status = 'Emergency Duty' THEN 0
             WHEN doc.status = 'Available' THEN 1
             ELSE 2
           END,
           doc.experience_years DESC,
           doc.full_name ASC
         LIMIT 6`
      )
      .all(deptRow?.department_id || targetDeptId, secondaryDeptId) as Array<{
      doctor_id: string;
      full_name: string;
      specialty: string;
      department_id: string;
      department_name: string;
      status: string;
      experience_years: number;
      consultation_fee: number;
      photo_url: string;
      avg_consult_minutes: number;
    }>;

    const deptWaitCache = new Map<string, number>();
    const getDeptWait = (departmentId: string, avgMin: number) => {
      if (deptWaitCache.has(departmentId)) return deptWaitCache.get(departmentId)!;
      const waitingQ = db
        .prepare("SELECT COUNT(*) AS c FROM QueueTokens WHERE department_id = ? AND status = 'Waiting'")
        .get(departmentId) as { c: number };
      const docCnt = db
        .prepare("SELECT COUNT(*) AS c FROM Doctors WHERE department_id = ? AND is_active = 1 AND status != 'Off Shift'")
        .get(departmentId) as { c: number };
      const est = Math.round((waitingQ.c * Math.max(8, avgMin)) / Math.max(1, docCnt.c));
      deptWaitCache.set(departmentId, est);
      return est;
    };

    const doctors: LiveDoctorMatch[] = rawDocs.slice(0, 4).map((doc) => {
      let nextAvailableDate = todayDate(0);
      let nextSlots: string[] = [];
      for (let offset = 0; offset <= 3; offset++) {
        const candidateDate = todayDate(offset);
        const sched = getDoctorSlotSchedule(doc.doctor_id, candidateDate);
        const open = sched.slots.filter((s) => s.available).map((s) => s.time);
        if (sched.isDayAvailable && open.length > 0) {
          nextAvailableDate = candidateDate;
          nextSlots = open.slice(0, 4);
          break;
        }
      }
      return {
        doctor_id: doc.doctor_id,
        full_name: doc.full_name,
        specialty: doc.specialty,
        department_id: doc.department_id,
        department_name: doc.department_name,
        status: doc.status,
        experience_years: doc.experience_years,
        consultation_fee: doc.consultation_fee,
        photo_url: doc.photo_url,
        estimated_wait_minutes: getDeptWait(doc.department_id, doc.avg_consult_minutes),
        next_available_date: nextAvailableDate,
        next_available_slots: nextSlots,
      };
    });

    const estWait = deptRow ? getDeptWait(deptRow.department_id, deptRow.avg_consult_minutes) : 10;
    return {
      recommendedDepartment: deptRow
        ? { department_id: deptRow.department_id, name: deptRow.name, estimated_wait_minutes: estWait }
        : null,
      recommendedDoctors: doctors,
    };
  };

  // =========================================================================
  // FAST PATH 1B: Explicit Hospital Data / Doctor / Department / Dataset Lookup
  // Returns live matching records in table form, or clear "No data found"
  // =========================================================================
  if (
    intent !== 'Greeting' &&
    intent !== 'Goodbye' &&
    intent !== 'Medical emergency' &&
    intent !== 'Follow-up question' &&
    intent !== 'Disease information' &&
    intent !== 'Medicine-related question' &&
    intent !== 'Health advice' &&
    isExplicitHospitalDataLookup(query, allDoctorNames)
  ) {
    const norm = normalizeSpokenOrTypedText(query);

    // 1. Department list request
    if (/\b(departments?|all departments|list departments)\b/.test(norm) && !/\bdoctor\b/.test(norm)) {
      const deptRows = db
        .prepare(
          `SELECT d.department_id, d.name, d.floor,
                  COUNT(CASE WHEN doc.is_active = 1 AND doc.status != 'Off Shift' THEN 1 END) AS active_docs
           FROM Departments d
           LEFT JOIN Doctors doc ON doc.department_id = d.department_id
           GROUP BY d.department_id
           ORDER BY d.floor ASC, d.name ASC`
        )
        .all() as Array<{ department_id: string; name: string; floor: number; active_docs: number }>;

      if (deptRows.length === 0) {
        return {
          reply: 'No data found for hospital departments right now. How can I help you with anything else?',
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }

      const deptListText = deptRows
        .map((d) => `• ${d.name} (Floor ${d.floor}) — ${d.active_docs} specialist(s) on duty`)
        .join('\n');

      return {
        reply: `LifePulse Hospital has ${deptRows.length} active departments:\n\n${deptListText}\n\nLet me know if you would like to view available doctors in any of these departments or check your symptoms.`,
        detected_intent: 'General conversation',
        voice_emotion: 'normal',
        show_clinical_details: false,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }

    // 1B. Interactive Hospital Floor Navigation & Facility Directions Lookup
    if (
      /\b(where is|how do i reach|how to get to|directions to|floor map|navigation|icu|pharmacy|laboratory|radiology|operation theatre|billing|cafeteria|restroom|parking|reception)\b/.test(
        norm
      ) &&
      !/\bdoctor\b/.test(norm)
    ) {
      const locs = db
        .prepare('SELECT name, category, floor_number, wing, room_code, wheelchair_accessible, directions_note, hours FROM HospitalLocations ORDER BY floor_number ASC')
        .all() as Array<{
        name: string;
        category: string;
        floor_number: number;
        wing: string;
        room_code: string;
        wheelchair_accessible: number;
        directions_note: string;
        hours: string;
      }>;
      const matches = locs.filter((l) => {
        const hay = `${l.name} ${l.category} ${l.wing}`.toLowerCase();
        return norm.split(/\s+/).some((w) => w.length >= 3 && hay.includes(w));
      });
      const shown = (matches.length > 0 ? matches : locs.filter((l) => l.category !== 'Connector')).slice(0, 6);
      if (shown.length > 0) {
        const lines = shown.map(
          (l) =>
            `• ${l.name} (${l.floor_number === 0 ? 'Ground Floor' : `Floor ${l.floor_number}`} · ${l.wing} · Room ${l.room_code}${l.wheelchair_accessible ? ' · Step-free' : ''}): ${l.directions_note}`
        );
        return {
          reply: `Here is the LifePulse Campus Floor Directory & Walking Guidance:\n\n${lines.join('\n')}\n\nYou can also open the Interactive Hospital Navigation Map section on our homepage for step-by-step floor routing and emergency exit highlights.`,
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }
    }

    // 1C. Treatment Cost & Room Rate Estimator Lookup
    if (/\b(cost|price|pricing|estimate|fees?|charges?|room rate|billing estimate)\b/.test(norm) && !/\bdoctor\b/.test(norm)) {
      const prices = db
        .prepare('SELECT category, title, min_cost, max_cost, unit_label, included_notes FROM TreatmentPricing WHERE is_active = 1 ORDER BY category ASC')
        .all() as Array<{ category: string; title: string; min_cost: number; max_cost: number; unit_label: string; included_notes: string }>;
      if (prices.length > 0) {
        const matchedP = prices.filter((p) => {
          const hay = `${p.category} ${p.title}`.toLowerCase();
          return norm.split(/\s+/).some((w) => w.length >= 3 && hay.includes(w));
        });
        const shownP = (matchedP.length > 0 ? matchedP : prices).slice(0, 6);
        const lines = shownP.map(
          (p) => `• ${p.title} (${p.category}): $${p.min_cost}–$${p.max_cost} ${p.unit_label} — Includes: ${p.included_notes}`
        );
        return {
          reply: `Indicative Hospital Pricing Ranges:\n\n${lines.join('\n')}\n\nNote: These are administrative estimates, not a guaranteed final bill. Use the Treatment Cost Estimator tool on our website to combine consultations, room categories, and lab tests.`,
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }
    }

    // 1D. Insurance & Cashless Desk Lookup
    if (/\b(insurance|cashless|tpa|reimbursement)\b/.test(norm)) {
      const providers = db
        .prepare('SELECT provider_name, cashless_available, plan_types, desk_phone, processing_hours FROM InsuranceProviders WHERE is_active = 1')
        .all() as Array<{ provider_name: string; cashless_available: number; plan_types: string; desk_phone: string; processing_hours: string }>;
      if (providers.length > 0) {
        const lines = providers.map(
          (p) => `• ${p.provider_name} (${p.cashless_available ? 'Cashless Desk Available' : 'Reimbursement'}) — ${p.plan_types} · Desk: ${p.desk_phone} (${p.processing_hours})`
        );
        return {
          reply: `Accepted Insurance Partners & TPA Desk Details:\n\n${lines.join('\n')}\n\nNote: Final claim or cashless approval always depends on direct verification by your insurance provider. Visit our Insurance Eligibility Portal for required documents and enquiry submission.`,
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }
    }

    // 1E. Hospital Events & Health Camps Lookup
    if (/\b(health camps?|blood donation|vaccination drive|events?|workshops?)\b/.test(norm)) {
      const events = db
        .prepare("SELECT title, category, event_date, start_time, end_time, venue, seats_remaining FROM HospitalEvents WHERE status = 'Upcoming' ORDER BY event_date ASC LIMIT 5")
        .all() as Array<{ title: string; category: string; event_date: string; start_time: string; end_time: string; venue: string; seats_remaining: number }>;
      if (events.length > 0) {
        const lines = events.map(
          (e) => `• ${e.title} (${e.category}) — ${e.event_date} ${e.start_time}–${e.end_time} at ${e.venue} (${e.seats_remaining} seats left)`
        );
        return {
          reply: `Upcoming LifePulse Events & Health Camps:\n\n${lines.join('\n')}\n\nYou can reserve your seat directly in the Hospital Events & Health Camps section.`,
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }
    }

    // 1F. Patient Preparation Guides Lookup
    if (/\b(preparation guide|prepare for|fasting|before you visit|required documents)\b/.test(norm)) {
      const guides = db
        .prepare('SELECT category, title, summary, department_contact FROM PatientPreparationGuides LIMIT 6')
        .all() as Array<{ category: string; title: string; summary: string; department_contact: string }>;
      if (guides.length > 0) {
        const lines = guides.map((g) => `• ${g.category}: ${g.summary} (${g.department_contact})`);
        return {
          reply: `Staff-Reviewed Patient Preparation Guides:\n\n${lines.join('\n')}\n\nAlways follow your ordering physician's specific fasting or medication guidance. Open the Before You Visit portal for downloadable checklists.`,
          detected_intent: 'General conversation',
          voice_emotion: 'normal',
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      }
    }

    // 2. Trained dataset statistics summary
    if (/\b(dataset|clinical data|trained data)\b/.test(norm) && !/\bdoctor\b/.test(norm)) {
      const statsReply = `Our clinical reference model covers ${modelSummary.total_unique_records.toLocaleString()} records across ${modelSummary.datasets_trained} healthcare datasets (including ${artifact?.disease_symptom_profiles?.unique_diseases ?? 116} disease symptom profiles, heart indicators, diabetes encounters, brain stroke cohorts, cancer morphology, ocular oncology, and mental health triage).\n\nYou can ask me for symptoms of any condition, available doctors by specialty, or describe symptoms you're experiencing.`;
      return {
        reply: statsReply,
        detected_intent: 'General conversation',
        voice_emotion: 'normal',
        show_clinical_details: false,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }

    // 3. Doctor / Specialty / Unknown record search
    const hasSpecificDoctorName = matchesKnownDoctorName(norm, allDoctorNames);
    const matchedAliasDept = hasSpecificDoctorName
      ? null
      : SPECIALTY_ALIAS_MAP.find(([re]) => re.test(norm))?.[1] || null;
    const isGenericAllDoctors =
      /\b(all|available|any|show|list)\s+(hospital\s+)?doctors\b/.test(norm) &&
      !matchedAliasDept &&
      !hasSpecificDoctorName &&
      !/\bdr\.?\s+[a-z]+/i.test(query);

    let matchedRows: Array<{
      doctor_id: string;
      full_name: string;
      specialty: string;
      department_id: string;
      department_name: string;
      status: string;
      experience_years: number;
      consultation_fee: number;
      photo_url: string;
      avg_consult_minutes: number;
    }> = [];

    if (matchedAliasDept) {
      matchedRows = db
        .prepare(
          `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                  d.name AS department_name, doc.status, doc.experience_years,
                  doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
           FROM Doctors doc
           JOIN Departments d ON d.department_id = doc.department_id
           WHERE doc.is_active = 1 AND doc.status != 'Off Shift' AND doc.department_id = ?
           ORDER BY CASE WHEN doc.status = 'Available' THEN 0 ELSE 1 END, doc.experience_years DESC
           LIMIT 8`
        )
        .all(matchedAliasDept) as typeof matchedRows;

      if (matchedRows.length === 0 && matchedAliasDept === 'DEPT-GEN') {
        matchedRows = db
          .prepare(
            `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                    d.name AS department_name, doc.status, doc.experience_years,
                    doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
             FROM Doctors doc
             JOIN Departments d ON d.department_id = doc.department_id
             WHERE doc.is_active = 1 AND doc.status != 'Off Shift'
             ORDER BY CASE WHEN doc.status = 'Available' THEN 0 ELSE 1 END, doc.experience_years DESC
             LIMIT 6`
          )
          .all() as typeof matchedRows;
      }
    } else if (isGenericAllDoctors) {
      matchedRows = db
        .prepare(
          `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                  d.name AS department_name, doc.status, doc.experience_years,
                  doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
           FROM Doctors doc
           JOIN Departments d ON d.department_id = doc.department_id
           WHERE doc.is_active = 1 AND doc.status != 'Off Shift'
           ORDER BY CASE WHEN doc.status = 'Available' THEN 0 ELSE 1 END, doc.experience_years DESC
           LIMIT 12`
        )
        .all() as typeof matchedRows;
    } else {
      // Exact search by doctor name, unknown specialty (e.g. dentist, urologist), or unknown data term
      const rawTopic = extractRequestedTopicTerm(query);
      const searchTerm = rawTopic
        .replace(/^(?:doctor|dr\.?|specialist|patient|record|data|with|book)\s+/i, '')
        .replace(/\s+(?:slots?|schedule|today|please)$/i, '')
        .trim();
      if (searchTerm.length >= 2) {
        const likeTerm = `%${searchTerm}%`;
        matchedRows = db
          .prepare(
            `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                    d.name AS department_name, doc.status, doc.experience_years,
                    doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
             FROM Doctors doc
             JOIN Departments d ON d.department_id = doc.department_id
             WHERE doc.is_active = 1 AND doc.status != 'Off Shift'
               AND (LOWER(doc.full_name) LIKE LOWER(?) OR LOWER(doc.specialty) LIKE LOWER(?) OR LOWER(d.name) LIKE LOWER(?))
             ORDER BY CASE WHEN doc.status = 'Available' THEN 0 ELSE 1 END, doc.experience_years DESC
             LIMIT 8`
          )
          .all(likeTerm, likeTerm, likeTerm) as typeof matchedRows;
      }
      if (matchedRows.length === 0 && hasSpecificDoctorName) {
        const matchedNames = allDoctorNames.filter((full) => {
          const plain = full.replace(/^Dr\.?\s+/i, '').trim().toLowerCase();
          return plain && (norm.includes(plain) || plain.split(/\s+/).some((p) => p.length >= 5 && norm.includes(p)));
        });
        if (matchedNames.length > 0) {
          const placeholders = matchedNames.map(() => '?').join(', ');
          matchedRows = db
            .prepare(
              `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                      d.name AS department_name, doc.status, doc.experience_years,
                      doc.consultation_fee, doc.photo_url, doc.avg_consult_minutes
               FROM Doctors doc
               JOIN Departments d ON d.department_id = doc.department_id
               WHERE doc.is_active = 1 AND doc.full_name IN (${placeholders})`
            )
            .all(...matchedNames) as typeof matchedRows;
        }
      }
    }

    if (matchedRows.length === 0) {
      if (!/\b(doctors?|dr\.?|specialists?|dentist|surgeon|urologist|gynecologist|nephrologist|ent|radiologist)\b/.test(norm)) {
        const diseaseInfo = lookupCuratedOrTrainedDiseaseInfo(norm, artifact);
        if (diseaseInfo) {
          return {
            reply: ensureConsultDoctorNoticeForClinical(diseaseInfo),
            detected_intent: 'Disease information',
            voice_emotion: 'normal',
            show_clinical_details: false,
            updated_memory: updatedMemory,
            urgency_hint: 'Routine',
            risk_score_pct: 0,
            critical_red_flags: [],
            matched_conditions: [],
            trained_dataset_insights: [],
            recommended_department: null,
            recommended_doctors: [],
            model_summary: modelSummary,
            powered_by: 'trained-clinical-model',
            disclaimer: MANDATORY_DOCTOR_CONSULT_NOTICE,
          };
        }
      }

      const requestedLabel = extractRequestedTopicTerm(query) || 'your request';
      return {
        reply: `No data found for "${requestedLabel}" in our hospital database. How can I help you with anything else?`,
        detected_intent: 'General conversation',
        voice_emotion: 'normal',
        show_clinical_details: false,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }

    const mappedDoctors: LiveDoctorMatch[] = matchedRows.slice(0, 12).map((doc) => {
      let nextAvailableDate = todayDate(0);
      let nextSlots: string[] = [];
      for (let offset = 0; offset <= 3; offset++) {
        const candidateDate = todayDate(offset);
        const sched = getDoctorSlotSchedule(doc.doctor_id, candidateDate);
        const open = sched.slots.filter((s) => s.available).map((s) => s.time);
        if (sched.isDayAvailable && open.length > 0) {
          nextAvailableDate = candidateDate;
          nextSlots = open.slice(0, 4);
          break;
        }
      }
      return {
        doctor_id: doc.doctor_id,
        full_name: doc.full_name,
        specialty: doc.specialty,
        department_id: doc.department_id,
        department_name: doc.department_name,
        status: doc.status,
        experience_years: doc.experience_years,
        consultation_fee: doc.consultation_fee,
        photo_url: doc.photo_url,
        estimated_wait_minutes: 12,
        next_available_date: nextAvailableDate,
        next_available_slots: nextSlots,
      };
    });

    const deptInfo = matchedRows[0]
      ? {
          department_id: matchedRows[0].department_id,
          name: matchedRows[0].department_name,
          estimated_wait_minutes: 12,
        }
      : null;

    return {
      reply: `Found ${mappedDoctors.length} active specialist(s) matching your request. Please review the table below to check availability, fees, and book an open consultation slot.`,
      detected_intent: 'General conversation',
      voice_emotion: 'normal',
      show_clinical_details: true,
      updated_memory: updatedMemory,
      urgency_hint: 'Routine',
      risk_score_pct: 0,
      critical_red_flags: [],
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: deptInfo,
      recommended_doctors: mappedDoctors,
      model_summary: modelSummary,
      powered_by: 'trained-clinical-model',
      disclaimer: '',
    };
  }

  if (intent === 'Medical emergency') {
    const sig = extractSignals(combinedClinicalContext, profile);
    const isSuicideCrisis = /suicid|self-harm|self harm|end my life|kill myself|want to die|don't want to live/.test(
      normalizeSpokenOrTypedText(query)
    );
    const targetDept = isSuicideCrisis
      ? 'DEPT-PSY'
      : sig.isCardiacRedFlag
        ? 'DEPT-CRD'
        : sig.isNeuroRedFlag
          ? 'DEPT-NEU'
          : 'DEPT-EMG';
    const { recommendedDepartment, recommendedDoctors } = queryLiveDoctors(targetDept, 'DEPT-EMG');

    const emergencyReply = isSuicideCrisis
      ? `Your safety matters right now. Please seek immediate emergency help—call 112 (India national emergency) or 108, reach out to Tele-MANAS (14416) or Kiran (1800-599-0019), or go to the nearest hospital emergency department immediately. If someone you trust is nearby, please ask them to stay with you.\n\nOn-duty specialists are shown in the table below, or you can trigger emergency triage dispatch immediately.`
      : `This sounds like a potential medical emergency that needs immediate in-person evaluation (${criticalRedFlags[0] || 'urgent warning signs'}). Please do not wait—call 112 (national emergency number in India) or 108 for an ambulance, or go to the nearest Emergency Department immediately.\n\nWhile waiting for emergency care, rest calmly and do not drive yourself. If needed, you can use the Emergency Triage Dispatch button or review the on-duty specialists in the table below.\n\n${MANDATORY_DOCTOR_CONSULT_NOTICE}`;

    return {
      reply: sanitizeProseNoDoctorNames(emergencyReply, allDoctorNames),
      detected_intent: 'Medical emergency',
      voice_emotion: 'serious',
      show_clinical_details: true,
      updated_memory: updatedMemory,
      urgency_hint: 'Urgent Emergency',
      risk_score_pct: 95,
      critical_red_flags: criticalRedFlags,
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: recommendedDepartment,
      recommended_doctors: recommendedDoctors,
      model_summary: modelSummary,
      powered_by: 'trained-clinical-model',
      disclaimer: MANDATORY_DOCTOR_CONSULT_NOTICE,
    };
  }

  // =========================================================================
  // FAST PATH 3: Medicine-related, Disease info, Health advice, Emotional support
  // Give clear, safe, accurate answers WITHOUT dumping noisy risk indices
  // =========================================================================
  if (
    intent === 'Medicine-related question' ||
    intent === 'Disease information' ||
    intent === 'Health advice' ||
    intent === 'Mental and emotional support'
  ) {
    let reply = answerCasualOrKnowledgeDeterministically(intent, query, updatedMemory) || '';
    let poweredBy: 'gemini' | 'trained-clinical-model' = 'trained-clinical-model';

    const requestedDiseaseTopic = intent === 'Disease information' ? extractRequestedTopicTerm(query) : '';
    const isSyntheticOrCodeTopic =
      Boolean(requestedDiseaseTopic) &&
      /\d/.test(requestedDiseaseTopic) &&
      !/\b(covid|type\s*[12]|b12|h1n1|h5n1|hepatitis\s*[abcde])\b/i.test(requestedDiseaseTopic);

    if (!reply && !isSyntheticOrCodeTopic && hasConfiguredGeminiKey()) {
      try {
        const prompt = `You are LifePulse, a compassionate, medically responsible healthcare AI assistant.
${liveSnapshot.prompt_context}

Detected intent: ${intent}
Detected emotional tone (for empathetic tone only—never treat as diagnosis): ${voiceEmotion} (${voiceProfile.label})
${historyAnalysis.formattedTranscript ? `FULL CONVERSATION HISTORY:\n${historyAnalysis.formattedTranscript}\n\n` : ''}${historyAnalysis.structuredSummary ? `CONVERSATION ANALYSIS (review prior questions AND previous answers):\n${historyAnalysis.structuredSummary}\n\n` : ''}User message: "${query}"

Strict Rules:
1. Carefully analyze ALL previously asked user questions AND your previous answers above before writing your reply. If the user is answering your prior question, acknowledge it explicitly and adjust your guidance accordingly.
2. Plain, warm, easy-to-understand English. Keep response concise and well-structured. Do not repeat answered questions or repeat paragraphs verbatim from your previous reply.
3. NEVER claim a definite diagnosis. NEVER tell the user to start or stop prescription medications without doctor supervision.
4. For medicine questions: give general safety information, warn against exceeding safe limits or mixing interacting medicines, and ask 1 short safety question (e.g., age, reason, other meds, allergies/conditions) ONLY if not already answered above.
5. For disease questions: explain clearly in plain English (including common symptoms, causes, and when to see a doctor). If the requested condition/term is fictional, nonsensical, or not recognized medical knowledge, reply EXACTLY with: NO_DATA_FOUND
6. For emotional support: be genuinely compassionate, calm, and non-judgmental without pretending to have human feelings.
7. NEVER include any doctor names in your prose text. NEVER expose internal scores, system rules, or database details.
8. Include a brief natural reminder that AI is not a substitute for consulting a qualified doctor.`;

        const aiRes = await Promise.race([
          geminiClient.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
        ]);
        const aiText = aiRes?.text?.trim() || '';
        if (aiText && !/NO_DATA_FOUND/i.test(aiText)) {
          reply = sanitizeProseNoDoctorNames(aiText, allDoctorNames);
          poweredBy = 'gemini';
        }
      } catch {
        // fall through cleanly
      }
    }

    if (!reply) {
      if (intent === 'Medicine-related question') {
        reply = `Safe use of any medication depends on your age, weight, the symptoms being treated, allergies, liver or kidney health, and other medicines you take. Please do not start, stop, or adjust prescription doses without a physician's guidance.\n\nCould you share who the medicine is for, what symptoms you are treating, and any other medications or health conditions you have?`;
      } else if (intent === 'Disease information') {
        const requestedTopic = extractRequestedTopicTerm(query);
        return {
          reply: requestedTopic
            ? `No data found for "${requestedTopic}" in our medical knowledge base or clinical records. How can I help you with anything else?`
            : 'No data found for that condition in our medical knowledge base. How can I help you with anything else?',
          detected_intent: intent,
          voice_emotion: voiceEmotion,
          show_clinical_details: false,
          updated_memory: updatedMemory,
          urgency_hint: 'Routine',
          risk_score_pct: 0,
          critical_red_flags: [],
          matched_conditions: [],
          trained_dataset_insights: [],
          recommended_department: null,
          recommended_doctors: [],
          model_summary: modelSummary,
          powered_by: 'trained-clinical-model',
          disclaimer: '',
        };
      } else if (intent === 'Health advice') {
        reply = `Good everyday preventive habits include balanced whole-food nutrition, regular physical activity, consistent sleep, staying hydrated, and routine preventive checkups with a doctor.\n\nIf you share your specific health goal or any existing medical conditions, I can tailor general wellness tips more closely.`;
      } else {
        reply = `I'm sorry you're going through a difficult moment. Please take a slow breath—you do not have to carry everything alone, and speaking with a caring doctor or counselor can really help.\n\nWould you like to share a bit more about what you're experiencing right now?`;
      }
    }

    const fastPathCtxAck = buildContextAcknowledgment(historyAnalysis, query, updatedMemory);
    if (fastPathCtxAck && poweredBy === 'trained-clinical-model' && !reply.includes(fastPathCtxAck.slice(0, 28))) {
      reply = `${fastPathCtxAck}\n\n${reply}`;
    }

    reply = ensureConsultDoctorNoticeForClinical(sanitizeProseNoDoctorNames(reply, allDoctorNames));

    // Only surface specialist table for mental/emotional support when explicit crisis/panic or user requests doctor
    const includePsychTable =
      intent === 'Mental and emotional support' &&
      /panic|doctor|appointment|counselor|therapist|psychiatr|help me find/.test(normalizeSpokenOrTypedText(query));
    const docsResult = includePsychTable ? queryLiveDoctors('DEPT-PSY', 'DEPT-GEN') : null;

    return {
      reply,
      detected_intent: intent,
      voice_emotion: voiceEmotion,
      show_clinical_details: Boolean(includePsychTable),
      updated_memory: updatedMemory,
      urgency_hint: includePsychTable ? 'Prompt' : 'Routine',
      risk_score_pct: 0,
      critical_red_flags: [],
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: docsResult?.recommendedDepartment ?? null,
      recommended_doctors: docsResult?.recommendedDoctors ?? [],
      model_summary: modelSummary,
      powered_by: poweredBy,
      disclaimer: MANDATORY_DOCTOR_CONSULT_NOTICE,
    };
  }

  // =========================================================================
  // CLINICAL PATH: Medical symptoms, Medical diagnosis assistance, Follow-up
  // =========================================================================

  // Check if user wants to ask 1 focused question first before full assessment
  const normQuery = normalizeSpokenOrTypedText(query);
  const explicitDiagnosisRequest =
    intent === 'Medical diagnosis assistance' ||
    hasActiveProfileFlags(profile) ||
    /\b(what could|possible cause|possible explanation|diagnos|recommend.*doctor|find.*doctor|which doctor|what should i do)\b/.test(
      normQuery
    );

  const hasDuration = Boolean(updatedMemory.duration);
  const hasSeverityOrAssociated =
    Boolean(updatedMemory.severity) ||
    updatedMemory.associatedSymptoms.length > 0 ||
    updatedMemory.symptoms.length >= 2;

  // If the user sent a vague complaint with zero concrete symptoms and no profile flags, gently ask for clarification
  if (
    updatedMemory.symptoms.length === 0 &&
    !hasActiveProfileFlags(profile) &&
    !explicitDiagnosisRequest
  ) {
    return {
      reply:
        "I'm here to help. Could you share a little more about what feels wrong or which specific symptoms you are noticing right now?",
      detected_intent: intent,
      voice_emotion: voiceEmotion,
      show_clinical_details: false,
      requires_follow_up: true,
      updated_memory: updatedMemory,
      urgency_hint: 'Routine',
      risk_score_pct: 0,
      critical_red_flags: [],
      matched_conditions: [],
      trained_dataset_insights: [],
      recommended_department: null,
      recommended_doctors: [],
      model_summary: modelSummary,
      powered_by: 'trained-clinical-model',
      disclaimer: '',
    };
  }

  if (!explicitDiagnosisRequest && updatedMemory.symptoms.length > 0 && (!hasDuration || !hasSeverityOrAssociated)) {
    const symptomLabel = updatedMemory.symptoms[0];
    // Ask ONE focused question that has NOT been asked yet!
    if (!hasDuration && !updatedMemory.questionsAsked.includes('duration')) {
      updatedMemory.questionsAsked.push('duration');
      const followUpReply = `I'm sorry you're dealing with ${symptomLabel}. When did it start, and did it come on gradually or suddenly?`;
      return {
        reply: followUpReply,
        detected_intent: intent,
        voice_emotion: voiceEmotion,
        show_clinical_details: false,
        requires_follow_up: true,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }

    if (!hasSeverityOrAssociated && !updatedMemory.questionsAsked.includes('severity_red_flags')) {
      updatedMemory.questionsAsked.push('severity_red_flags');
      const redFlagExample =
        symptomLabel.includes('headache')
          ? 'fever, nausea, stiff neck, vision changes, or weakness'
          : symptomLabel.includes('stomach') || symptomLabel.includes('abdominal')
            ? 'fever, persistent vomiting, blood in stool, or severe localized pain'
            : symptomLabel.includes('fever') || symptomLabel.includes('cough')
              ? 'shortness of breath, chest pain, or severe fatigue'
              : 'fever, shortness of breath, dizziness, or other new symptoms';

      const durText = updatedMemory.duration || '';
      const onsetLead =
        durText === 'sudden onset'
          ? `Thank you for answering — knowing your ${symptomLabel} came on suddenly is very important. Because sudden-onset symptoms can occasionally need prompt medical evaluation if severe or worsening, let's check one quick thing:`
          : durText === 'gradual onset'
            ? `Thank you for answering — knowing your ${symptomLabel} came on gradually helps narrow things down.`
            : /sudden onset/.test(durText)
              ? `Thank you for sharing that your ${symptomLabel} started ${durText.replace(/\s*\(sudden onset\)/, '')} with a sudden onset.`
              : /gradual onset/.test(durText)
                ? `Thank you for sharing that your ${symptomLabel} started ${durText.replace(/\s*\(gradual onset\)/, '')} and developed gradually.`
                : `Thank you—knowing it has been going on ${durText || 'recently'} helps.`;

      const followUpReply = `${onsetLead} How severe is the ${symptomLabel} right now (mild, moderate, or severe), and are you having any ${redFlagExample}?`;
      return {
        reply: followUpReply,
        detected_intent: intent,
        voice_emotion: voiceEmotion,
        show_clinical_details: false,
        requires_follow_up: true,
        updated_memory: updatedMemory,
        urgency_hint: 'Routine',
        risk_score_pct: 0,
        critical_red_flags: [],
        matched_conditions: [],
        trained_dataset_insights: [],
        recommended_department: null,
        recommended_doctors: [],
        model_summary: modelSummary,
        powered_by: 'trained-clinical-model',
        disclaimer: '',
      };
    }
  }

  // Run Trained Multi-Dataset Clinical Grounding (preserving trained JSON untouched)
  const sig = extractSignals(combinedClinicalContext, profile);
  const qLower = combinedClinicalContext.toLowerCase();

  let riskScorePct = 42;
  if (artifact?.disease_symptom_profiles?.risk_classifier?.weights?.length === 9) {
    const w = artifact.disease_symptom_profiles.risk_classifier.weights;
    const x = [
      sig.fever ? 1 : 0,
      sig.cough ? 1 : 0,
      sig.fatigue ? 1 : 0,
      sig.difficultyBreathing ? 1 : 0,
      (sig.age - 42) / 18,
      sig.bpHigh ? 1 : 0,
      sig.bpLow ? 1 : 0,
      sig.cholHigh ? 1 : 0,
    ];
    const z = w[0] + x.reduce((acc, v, idx) => acc + v * w[idx + 1], 0);
    riskScorePct = Math.round(sigmoid(z) * 100);
  }

  const matchedConditions: ClinicalTriageResult['matched_conditions'] = [];
  const trainedInsights: string[] = [];

  if (artifact?.disease_symptom_profiles?.diseases) {
    const scored = artifact.disease_symptom_profiles.diseases.map((d) => {
      const nameLower = d.disease.toLowerCase();
      let logScore = Math.log(Math.max(0.05, d.positive_rate));

      const nameTokens = nameLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
      const tokenHits = nameTokens.filter((t) => qLower.includes(t)).length;
      if (tokenHits > 0) logScore += 4.2 * tokenHits;
      if (qLower.includes(nameLower)) logScore += 6.0;

      const p = d.symptom_probs;
      logScore += sig.fever ? Math.log(p.fever) : Math.log(1 - p.fever * 0.5);
      logScore += sig.cough ? Math.log(p.cough) : Math.log(1 - p.cough * 0.5);
      logScore += sig.fatigue ? Math.log(p.fatigue) : Math.log(1 - p.fatigue * 0.5);
      logScore += sig.difficultyBreathing
        ? Math.log(p.difficulty_breathing) * 1.4
        : Math.log(1 - p.difficulty_breathing * 0.5);
      if (sig.bpHigh) logScore += Math.log(p.bp_high);
      if (sig.bpLow) logScore += Math.log(p.bp_low);
      if (sig.cholHigh) logScore += Math.log(p.cholesterol_high);

      if (sig.isCardiacRedFlag && d.department_id === 'DEPT-CRD') logScore += 2.2;
      if (sig.isOrtho && d.department_id === 'DEPT-ORT') logScore += 2.2;
      if (sig.isPediatric && d.department_id === 'DEPT-PED') logScore += 2.0;
      if (
        sig.isColdOrUpperResp &&
        /\b(common cold|allergic rhinitis|sinusitis|tonsillitis|influenza|bronchitis)\b/.test(nameLower)
      ) {
        logScore += 3.6;
      }
      if (sig.isEntOrEyeMinor && /\b(conjunctivitis|otitis media)\b/.test(nameLower)) logScore += 4.0;
      if (sig.isUrinary && /\burinary tract infection\b/.test(nameLower)) logScore += 4.2;
      if (sig.isGastro && /\b(gastroenteritis|gastritis|ulcer|crohn)\b/.test(nameLower)) logScore += 3.0;
      if (sig.isDermatology && /\b(eczema|psoriasis|acne)\b/.test(nameLower)) logScore += 3.6;
      if (sig.isHeadacheOrNeuro && /\b(migraine)\b/.test(nameLower)) logScore += 3.0;

      return { entry: d, score: logScore };
    });

    scored.sort((a, b) => b.score - a.score);
    const topDiseases = scored.slice(0, 3);
    const maxS = topDiseases[0]?.score ?? 0;

    for (const item of topDiseases) {
      const rel = Math.round(Math.min(94, Math.max(38, 78 + (item.score - maxS) * 12)));
      matchedConditions.push({
        name: item.entry.disease,
        source_dataset: 'Disease & Symptom Profiles',
        confidence_pct: rel,
        urgency_hint: item.entry.urgency_hint,
        summary: `Common clinical profile (typical age ${item.entry.avg_age}y).`,
      });
    }
  }

  if (sig.isMentalCrisis && artifact?.mental_health_triage) {
    const sev = sig.stressLevel ?? 7;
    const stress = sig.stressLevel ?? 7;
    const mood = sig.moodScore ?? 4;
    const w = artifact.mental_health_triage.severity_classifier.weights;
    let mhCrisisPct = 68;
    if (w?.length === 5) {
      const z =
        w[0] +
        w[1] * ((sev - 5.5) / 2.5) +
        w[2] * ((stress - 5.5) / 2.5) +
        w[3] * ((5.5 - mood) / 2.5) +
        w[4] * 0.4;
      mhCrisisPct = Math.round(sigmoid(z) * 100);
    }
    riskScorePct = Math.max(riskScorePct, mhCrisisPct);
    const mhMatched = artifact.mental_health_triage.diagnoses[0];
    if (mhMatched) {
      matchedConditions.unshift({
        name: mhMatched.diagnosis,
        source_dataset: 'Mental Health Triage',
        confidence_pct: Math.min(90, Math.max(55, mhCrisisPct)),
        urgency_hint: 'Prompt',
        summary: `Structured mental health care & therapy support may help.`,
      });
    }
  }

  if (sig.isEyeOncologyOrVision && artifact?.eye_cancer_oncology) {
    const isMinorEyeComplaint =
      /\b(dry eyes?|eye strain|stye|chalazion|pink eye|conjunctivitis|watery eyes)\b/.test(qLower) &&
      !/\b(tumor|cancer|melanoma|retinoblastoma|lymphoma|sudden vision loss)\b/.test(qLower);
    const cancerMatch = artifact.eye_cancer_oncology.cancer_types[0];
    if (cancerMatch) {
      matchedConditions.unshift({
        name:
          !isMinorEyeComplaint && /tumor|cancer|melanoma|retinoblastoma|lymphoma/.test(qLower)
            ? `Ocular ${cancerMatch.cancer_type} Screening Profile`
            : isMinorEyeComplaint
              ? 'Ophthalmology / Anterior Eye Care'
              : 'Ophthalmology / Vision Evaluation',
        source_dataset: isMinorEyeComplaint ? 'Disease & Symptom Profiles' : 'Ocular Oncology Clinical',
        confidence_pct: isMinorEyeComplaint ? 74 : 72,
        urgency_hint: /sudden vision loss|eye tumor|retinoblastoma/.test(qLower)
          ? 'Urgent Emergency'
          : isMinorEyeComplaint
            ? 'Routine'
            : 'Prompt',
        summary: isMinorEyeComplaint
          ? 'Routine eye drop guidance and specialist ophthalmology check if symptoms persist.'
          : 'Specialist eye examination and imaging recommended.',
      });
    }
  }

  if (sig.isStrokeConcern && artifact?.brain_stroke_risk?.stroke_classifier?.weights?.length === 7) {
    matchedConditions.unshift({
      name: 'Cerebrovascular / Neurological Evaluation',
      source_dataset: 'Brain Stroke Clinical',
      confidence_pct: 78,
      urgency_hint: 'Prompt',
      summary: 'Blood pressure and neurological screening advised.',
    });
  }

  if (sig.isHeartRiskConcern && artifact?.heart_disease_indicators?.cardiac_classifier?.weights?.length === 12) {
    matchedConditions.unshift({
      name: 'Cardiovascular Risk Evaluation',
      source_dataset: 'Heart Disease Indicators',
      confidence_pct: 78,
      urgency_hint: 'Prompt',
      summary: 'Cardiac checkup for blood pressure, cholesterol, or chest symptoms.',
    });
  }

  if (sig.isDiabetes && artifact?.diabetes_clinical?.readmission_classifier?.weights?.length === 9) {
    matchedConditions.unshift({
      name: 'Metabolic / Blood Sugar Evaluation',
      source_dataset: 'Diabetes Clinical Encounters',
      confidence_pct: 76,
      urgency_hint: 'Prompt',
      summary: 'Physician glucose & A1C evaluation recommended.',
    });
  }

  if (sig.isTumorOrCancer && !sig.isEyeOncologyOrVision && artifact?.cancer_diagnostics) {
    matchedConditions.unshift({
      name: 'Oncology / Tissue Evaluation',
      source_dataset: 'Cancer Tumor Morphology',
      confidence_pct: 76,
      urgency_hint: 'Prompt',
      summary: 'Clinical breast/tissue exam and diagnostic imaging recommended.',
    });
  }

  const isPrompt =
    riskScorePct >= 58 ||
    sig.fever ||
    sig.isMentalCrisis ||
    sig.isEyeOncologyOrVision ||
    sig.isDiabetes ||
    sig.isTumorOrCancer ||
    sig.isHeartRiskConcern ||
    sig.isStrokeConcern ||
    updatedMemory.severity === 'severe' ||
    matchedConditions.some((c) => c.urgency_hint === 'Prompt');

  const urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency' = isPrompt ? 'Prompt' : 'Routine';

  const isSystemicFever =
    sig.fever || /\b(viral fever|dengue|typhoid|malaria|chikungunya|infection|weakness)\b/.test(qLower);

  let targetDeptId = 'DEPT-GEN';
  let secondaryDeptId = 'DEPT-EMG';
  if (sig.isStrokeConcern || sig.isHeadacheOrNeuro) {
    targetDeptId = 'DEPT-NEU';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isCardiacRedFlag || sig.bpHigh || sig.cholHigh || sig.isHeartRiskConcern) {
    targetDeptId = 'DEPT-CRD';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isEyeOncologyOrVision) {
    targetDeptId = 'DEPT-OPH';
    secondaryDeptId = sig.isTumorOrCancer ? 'DEPT-ONC' : 'DEPT-GEN';
  } else if (sig.isTumorOrCancer) {
    targetDeptId = 'DEPT-ONC';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isDiabetes) {
    targetDeptId = 'DEPT-END';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isMentalCrisis) {
    targetDeptId = 'DEPT-PSY';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isPulmonary || (sig.cough && sig.difficultyBreathing)) {
    targetDeptId = 'DEPT-PUL';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isPediatric) {
    targetDeptId = 'DEPT-PED';
  } else if (sig.isOrtho) {
    targetDeptId = 'DEPT-ORT';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isDermatology) {
    targetDeptId = 'DEPT-DER';
    secondaryDeptId = 'DEPT-GEN';
  } else if (sig.isGastro) {
    targetDeptId = 'DEPT-GAS';
    secondaryDeptId = 'DEPT-GEN';
  } else if (isSystemicFever) {
    targetDeptId = 'DEPT-GEN';
    secondaryDeptId = 'DEPT-FTK';
  } else if (sig.isColdOrUpperResp || sig.isEntOrEyeMinor || sig.isUrinary) {
    targetDeptId = /\b(eye|vision|stye|conjunctivitis|pink eye)\b/.test(qLower) ? 'DEPT-OPH' : 'DEPT-GEN';
    secondaryDeptId = 'DEPT-FTK';
  } else if (matchedConditions[0]?.source_dataset === 'Disease & Symptom Profiles') {
    const found = diseaseByNameMap?.get(matchedConditions[0].name.toLowerCase());
    targetDeptId = found?.department_id || 'DEPT-GEN';
  }

  const { recommendedDepartment, recommendedDoctors } = queryLiveDoctors(targetDeptId, secondaryDeptId);

  // Generate Structured 6-Part Medical Guidance (NEVER naming doctors in prose!)
  let reply = '';
  let poweredBy: 'gemini' | 'trained-clinical-model' = 'trained-clinical-model';

  const memorySummary = [
    updatedMemory.symptoms.length ? `Symptoms: ${updatedMemory.symptoms.join(', ')}` : null,
    updatedMemory.duration ? `Duration: ${updatedMemory.duration}` : null,
    updatedMemory.severity ? `Severity: ${updatedMemory.severity}` : null,
    updatedMemory.associatedSymptoms.length
      ? `Additional notes: ${updatedMemory.associatedSymptoms.join(', ')}`
      : null,
    updatedMemory.age ? `Age: ${updatedMemory.age}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const historyFingerprint = `${history?.length ?? 0}:${historyAnalysis.lastAssistantQuestion.slice(0, 60)}:${historyAnalysis.previousUserQuestions.length}`;
  const cacheKey = `${normQuery.slice(0, 150)}|${memorySummary}|${targetDeptId}|${urgency_hint}|${historyFingerprint}`;
  const cachedReply = narrativeCache.get(cacheKey);
  if (cachedReply && cachedReply.expiresAt > Date.now()) {
    reply = cachedReply.reply;
    poweredBy = cachedReply.poweredBy;
  }

  if (!reply && hasConfiguredGeminiKey()) {
    try {
      const prompt = `You are LifePulse, an emotionally intelligent, medically responsible clinical healthcare assistant.
Intent: ${intent}
Tone cue (do not use emotion as clinical evidence): ${voiceEmotion} (${voiceProfile.label})
Remembered clinical context: ${memorySummary || query}
Recommended hospital department: ${recommendedDepartment?.name || 'General Medicine'} (available doctors are displayed separately in a structured table below your message).
${historyAnalysis.formattedTranscript ? `FULL CONVERSATION HISTORY:\n${historyAnalysis.formattedTranscript}\n\n` : ''}${historyAnalysis.structuredSummary ? `CONVERSATION ANALYSIS (analyze ALL prior questions AND previous answers):\n${historyAnalysis.structuredSummary}\n\n` : ''}Latest user message: "${query}"

Format your response clearly in plain, warm English with these concise sections:
1. Context & understanding: Briefly analyze how this message connects to any previously asked questions, your previous answer${historyAnalysis.lastAssistantQuestion ? ` ("${historyAnalysis.lastAssistantQuestion}")` : ''}, and the symptoms shared${updatedMemory.duration ? ` (${updatedMemory.duration})` : ''}.
2. Possible explanations: Separate Common causes vs Less common possibilities clearly. Do NOT claim a definite diagnosis.
3. Safe next steps: Practical, safe self-care steps tailored to everything shared so far.
4. When to consult a doctor: Note the recommended department (${recommendedDepartment?.name || 'General Medicine'}) and tell them available specialists and open slots are shown in the table below.
5. Emergency warning signs: Clear red-flag signs where they should call 112 / 108 or go to the ER immediately.

CRITICAL RULES:
- Directly analyze and integrate the user's previous questions AND your previous answers — especially the exact question you just asked${historyAnalysis.lastAssistantQuestion ? ` ("${historyAnalysis.lastAssistantQuestion}")` : ''}. Never jump to a new topic when the patient answers your question (for example, if you asked whether symptoms started gradually or suddenly and they answer "suddenly" or "directly", stay on those exact symptoms and incorporate that sudden onset into your reasoning and urgency advice).
- NEVER write any doctor's name in your text sentences (all doctor names are shown ONLY in the UI table below).
- NEVER repeat questions the patient already answered in the conversation.
- NEVER mention internal risk percentages, confidence numbers, or database/model details.
- Include at most 1 brief helpful question only if important context (like existing medical conditions or current medicines) is still missing.`;

      const aiRes = await Promise.race([
        geminiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);
      if (aiRes && aiRes.text?.trim()) {
        reply = sanitizeProseNoDoctorNames(aiRes.text.trim(), allDoctorNames);
        reply = ensureConsultDoctorNoticeForClinical(reply);
        poweredBy = 'gemini';
        if (narrativeCache.size >= MAX_NARRATIVE_CACHE) {
          const oldestKey = narrativeCache.keys().next().value;
          if (oldestKey) narrativeCache.delete(oldestKey);
        }
        narrativeCache.set(cacheKey, {
          reply,
          poweredBy,
          expiresAt: Date.now() + NARRATIVE_TTL_MS,
        });
      }
    } catch {
      // seamless deterministic clinical fallback below
    }
  }

  if (!reply) {
    const symptomPhrase =
      updatedMemory.symptoms.length > 0
        ? updatedMemory.symptoms.join(', ')
        : 'these symptoms';
    const durationPhrase = updatedMemory.duration ? ` (${updatedMemory.duration})` : '';
    const severityPhrase = updatedMemory.severity ? `, described as ${updatedMemory.severity}` : '';

    let commonCauses =
      'mild viral infections, dehydration, tension/fatigue, or routine digestive/musculoskeletal irritation';
    let lessCommonCauses =
      'persistent bacterial infection, metabolic imbalance, or an underlying inflammatory condition';
    let warningSigns =
      'sudden severe worsening, chest pain, difficulty breathing, confusion, fainting, or high persistent fever';

    if (sig.isHeadacheOrNeuro) {
      commonCauses = 'tension headache, dehydration, eye strain, sinus congestion, or migraine';
      lessCommonCauses = 'blood pressure elevation, neurological inflammation, or vascular headache';
      warningSigns =
        'a sudden "thunderclap" severe headache, fever with stiff neck, vision loss, slurred speech, or one-sided weakness (call 112 immediately)';
    } else if (sig.isColdOrUpperResp) {
      commonCauses = 'common cold (viral upper respiratory infection), seasonal allergies (allergic rhinitis), sinus congestion, or mild throat irritation';
      lessCommonCauses = 'influenza (flu), bacterial sinusitis or strep tonsillitis, bronchitis, or ear infection';
      warningSigns =
        'difficulty breathing, chest pain, persistent high fever above 102°F (39°C), severe ear/facial swelling, or symptoms worsening after 10 days';
    } else if (sig.isEntOrEyeMinor) {
      commonCauses = 'viral or allergic conjunctivitis (pink eye), Eustachian tube congestion after a cold, or mild ear/eye irritation';
      lessCommonCauses = 'bacterial ear or eye infection requiring targeted prescription drops or oral treatment';
      warningSigns =
        'sudden blurred vision, severe eye pain, light sensitivity, thick pus discharge, or severe ear pain with high fever';
    } else if (sig.isUrinary) {
      commonCauses = 'uncomplicated urinary tract infection (UTI) or mild bladder irritation/dehydration';
      lessCommonCauses = 'kidney infection (pyelonephritis) or urinary stone';
      warningSigns =
        'high fever, shaking chills, back or side (flank) pain, nausea/vomiting, or inability to pass urine';
    } else if (sig.fever || sig.cough) {
      commonCauses = 'viral upper respiratory infection (cold/flu), seasonal bronchitis, or throat irritation';
      lessCommonCauses = 'bacterial respiratory infection, pneumonia, or asthma flare';
      warningSigns = 'trouble breathing, chest pain, bluish lips, or confusion (seek urgent ER care / call 112)';
    } else if (sig.isGastro) {
      commonCauses = 'gastritis, acid reflux, viral stomach upset, or mild food intolerance';
      lessCommonCauses = 'peptic ulcer, gallbladder inflammation, or appendicitis';
      warningSigns =
        'severe or worsening localized pain, persistent vomiting, vomiting blood, black stools, or dizziness (seek urgent care)';
    } else if (sig.isDermatology) {
      commonCauses = 'eczema, contact dermatitis, heat/allergic rash, acne, or psoriasis flare';
      lessCommonCauses = 'skin infection (cellulitis/impetigo) or systemic viral rash such as chickenpox';
      warningSigns =
        'rapidly spreading hives with lip/throat swelling or breathing difficulty (call 112), high fever, or oozing yellow-crusted blisters';
    } else if (sig.isOrtho) {
      commonCauses = 'mild muscle strain, posture fatigue, minor sprain, or early joint wear/arthritis';
      lessCommonCauses = 'gout flare, nerve compression, tendon tear, or bone fracture';
      warningSigns =
        'inability to bear weight, visible deformity, numbness/tingling in limbs, or hot red swollen joint with fever';
    } else if (sig.isDiabetes) {
      commonCauses = 'blood sugar fluctuations, insulin resistance, hydration changes, or diet/medication timing';
      lessCommonCauses = 'diabetic ketoacidosis or severe hyperglycemia/hypoglycemia';
      warningSigns = 'confusion, fruity breath, rapid breathing, persistent vomiting, or extreme drowsiness (call 112)';
    } else if (sig.isHeartRiskConcern) {
      commonCauses = 'blood pressure variability, stress, mild muscular strain, or metabolic risk factors';
      lessCommonCauses = 'coronary artery narrowing or cardiac rhythm disturbance';
      warningSigns =
        'crushing chest pain, pain spreading to arm/jaw, cold sweats, or shortness of breath (call 112 immediately)';
    }

    const needContextQuestion =
      !updatedMemory.existingConditions &&
      !updatedMemory.currentMedications &&
      !updatedMemory.questionsAsked.includes('conditions_meds');
    if (needContextQuestion) updatedMemory.questionsAsked.push('conditions_meds');

    const ctxAck = buildContextAcknowledgment(historyAnalysis, query, updatedMemory);
    const previousQuestionsNote =
      historyAnalysis.previousUserQuestions.length > 0
        ? ` Combined with your ${historyAnalysis.previousUserQuestions.length} earlier message(s)${
            updatedMemory.existingConditions ? ` and reported conditions (${updatedMemory.existingConditions})` : ''
          }${
            updatedMemory.currentMedications ? ` / medications (${updatedMemory.currentMedications})` : ''
          },`
        : '';

    const deptName = recommendedDepartment?.name || 'General Medicine';
    reply = [
      ctxAck,
      `Understanding your symptoms:${previousQuestionsNote} you reported ${symptomPhrase}${durationPhrase}${severityPhrase}.`,
      `Possible explanations: Common causes include ${commonCauses}. Less common possibilities include ${lessCommonCauses}.`,
      needContextQuestion
        ? `Important question: Do you have any existing medical conditions or take any daily medications?`
        : null,
      `Safe next steps: Rest, stay well hydrated with water, avoid self-medicating without checking safety, and monitor how your symptoms change.`,
      `When to consult a doctor: We recommend scheduling a consultation with our ${deptName} department. Available specialists and open consultation slots are listed in the table below so you can book directly.`,
      `Emergency warning signs: Seek emergency care or call 112 / 108 immediately if you notice ${warningSigns}.`,
      MANDATORY_DOCTOR_CONSULT_NOTICE,
    ]
      .filter(Boolean)
      .join('\n\n');

    reply = sanitizeProseNoDoctorNames(reply, allDoctorNames);
  }

  return {
    reply,
    detected_intent: intent,
    voice_emotion: voiceEmotion,
    show_clinical_details: true,
    updated_memory: updatedMemory,
    urgency_hint,
    risk_score_pct: riskScorePct,
    critical_red_flags: criticalRedFlags,
    matched_conditions: matchedConditions.slice(0, 4),
    trained_dataset_insights: trainedInsights,
    recommended_department: recommendedDepartment,
    recommended_doctors: recommendedDoctors,
    model_summary: modelSummary,
    powered_by: poweredBy,
    disclaimer: MANDATORY_DOCTOR_CONSULT_NOTICE,
  };
}

// ---------------------------------------------------------------------------
// Module 4: High-Quality Emotionally Intelligent Voice Synthesis
// Uses v1beta Interactions API with gemini-3.8-flash-lite-tts (24kHz WAV)
// ---------------------------------------------------------------------------
function prepareCleanSpokenText(rawText: string, maxChars = 1400): string {
  let s = rawText
    .replace(/https?:\/\/\S+/g, '') // drop raw URLs
    .replace(/```[\s\S]*?```/g, '') // drop code blocks
    .replace(/`([^`]+)`/g, '$1') // unwrap inline code
    .replace(/\*\*([^*]+)\*\*/g, '$1') // strip bold markdown
    .replace(/\*([^*]+)\*/g, '$1') // strip italic markdown
    .replace(/^#{1,6}\s+/gm, '') // strip headings
    .replace(/^\s*[-*•]\s+/gm, '') // strip bullet markers
    .replace(/^\s*\d+\.\s+/gm, (m) => `${m.trim()} `)
    .replace(/\|/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, '. ')
    .replace(/\s*\.\s*\./g, '.')
    // Expand common healthcare & portal abbreviations for natural speech flow
    .replace(/\bDr\.\s*/g, 'Doctor ')
    .replace(/\bDept\.\s*/g, 'Department ')
    .replace(/\bmin\b/gi, 'minutes')
    .replace(/\bhrs\b/gi, 'hours')
    .replace(/\bSpO2\b/gi, 'oxygen saturation')
    .replace(/\bBP\b/g, 'blood pressure')
    .replace(/\bOPD\b/g, 'O P D')
    .replace(/\bICU\b/g, 'I C U')
    .replace(/\bIFSC\b/g, 'I F S C')
    .replace(/\bUPI\b/g, 'U P I')
    .replace(/\bPDF\b/g, 'P D F')
    .replace(/\bQR\b/g, 'Q R')
    .replace(/\bID\b/g, 'I D')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length <= maxChars) return s;
  const slice = s.slice(0, maxChars);
  const lastPeriod = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
  return (lastPeriod > maxChars * 0.55 ? slice.slice(0, lastPeriod + 1) : slice).trim();
}

export async function synthesizeEnglishVoice(
  text: string,
  voiceGender: AiVoiceGender = 'female',
  emotion: VoiceEmotionStyle = 'normal'
): Promise<{
  audioBase64: string;
  mimeType: string;
  spokenText: string;
  voiceGender: AiVoiceGender;
  emotion: VoiceEmotionStyle;
  voiceProfile: { rate: number; pitchOffset: number; label: string };
}> {
  const normalizedGender: AiVoiceGender = voiceGender === 'male' ? 'male' : 'female';
  const normalizedEmotion: VoiceEmotionStyle = (
    ['happy', 'sad', 'angry', 'scared', 'pain', 'normal', 'serious'].includes(emotion)
      ? emotion
      : 'normal'
  ) as VoiceEmotionStyle;
  const profile = getVoiceProfileForEmotion(normalizedEmotion);

  if (!hasConfiguredGeminiKey()) {
    const err = new Error('Server speech synthesis key is not configured.') as Error & {
      status?: number;
      voiceProfile?: { rate: number; pitchOffset: number; label: string };
      emotion?: VoiceEmotionStyle;
    };
    err.status = 503;
    err.voiceProfile = profile;
    err.emotion = normalizedEmotion;
    throw err;
  }

  // Preprocess markdown, symbols & abbreviations cleanly and trim at sentence boundary
  const spokenText = prepareCleanSpokenText(text, 1400);
  const ttsKey = `v2:${normalizedGender}:${normalizedEmotion}:${spokenText}`;
  const cachedTts = ttsAudioCache.get(ttsKey);
  if (cachedTts && cachedTts.expiresAt > Date.now()) {
    return {
      audioBase64: cachedTts.audioBase64,
      mimeType: cachedTts.mimeType,
      spokenText: cachedTts.spokenText,
      voiceGender: cachedTts.voiceGender,
      emotion: cachedTts.emotion,
      voiceProfile: cachedTts.voiceProfile,
    };
  }

  // Kore (warm, clear female) and Puck (natural, articulate male)
  const voiceName = normalizedGender === 'male' ? 'Puck' : 'Kore';

  let base64Audio: string | undefined;

  // Primary: v1beta Interactions API with gemini-3.8-flash-lite-tts (unary returns complete 24kHz WAV)
  try {
    const interaction = await ttsAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: spokenText,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${profile.ttsStyle}, studio-clean warm healthcare concierge narration, crisp natural pacing, smooth pauses between sentences`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: voiceName,
          },
        ],
      },
      store: false,
    });
    base64Audio = interaction.output_audio?.data;
  } catch (interactionErr) {
    // Throw so route cleanly handles quota/availability or delegates to tuned browser neural voice
    const err = (interactionErr instanceof Error ? interactionErr : new Error(String(interactionErr))) as Error & {
      status?: number;
      voiceProfile?: { rate: number; pitchOffset: number; label: string };
      emotion?: VoiceEmotionStyle;
    };
    err.status = err.status || (/429|quota|RESOURCE_EXHAUSTED/i.test(err.message) ? 429 : 502);
    err.voiceProfile = profile;
    err.emotion = normalizedEmotion;
    throw err;
  }

  if (!base64Audio) {
    const err = new Error('Voice synthesis returned empty audio.') as Error & {
      status?: number;
      voiceProfile?: { rate: number; pitchOffset: number; label: string };
      emotion?: VoiceEmotionStyle;
    };
    err.status = 502;
    err.voiceProfile = profile;
    err.emotion = normalizedEmotion;
    throw err;
  }

  // Unary gemini-3.8-flash-lite-tts already includes a 44-byte RIFF WAV header (24kHz mono 16-bit)
  const entry: TtsCacheEntry = {
    audioBase64: base64Audio,
    mimeType: 'audio/wav',
    spokenText,
    voiceGender: normalizedGender,
    emotion: normalizedEmotion,
    voiceProfile: { rate: profile.rate, pitchOffset: profile.pitchOffset, label: profile.label },
    expiresAt: Date.now() + TTS_TTL_MS,
  };
  if (ttsAudioCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(ttsKey, entry);

  return {
    audioBase64: entry.audioBase64,
    mimeType: entry.mimeType,
    spokenText: entry.spokenText,
    voiceGender: entry.voiceGender,
    emotion: entry.emotion,
    voiceProfile: entry.voiceProfile,
  };
}

// ---------------------------------------------------------------------------
// Module 5: Spoken English Audio Transcription (Gemini Audio Transcription)
// ---------------------------------------------------------------------------
export async function transcribeEnglishAudio(
  audioBase64: string,
  mimeType = 'audio/webm'
): Promise<{ text: string }> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error('Voice transcription service key is not configured.') as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64) {
    const err = new Error('Recorded audio is empty.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const rawMime = (mimeType.split(';')[0] || 'audio/webm').trim().toLowerCase();
  const normalizedMime =
    rawMime === 'audio/x-wav' || rawMime === 'audio/wave'
      ? 'audio/wav'
      : rawMime === 'audio/x-m4a'
        ? 'audio/mp4'
        : rawMime || 'audio/webm';

  const contents = {
    parts: [
      {
        inlineData: {
          mimeType: normalizedMime,
          data: cleanBase64,
        },
      },
      {
        text: 'Transcribe the spoken English accurately in plain text without adding commentary or timestamps. If no clear speech is audible, return an empty string.',
      },
    ],
  };

  let response;
  try {
    response = await ttsAi.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents,
    });
  } catch {
    try {
      response = await geminiClient.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents,
      });
    } catch {
      response = await geminiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
      });
    }
  }

  const text = (response.text || '').replace(/^["'\s]+|["'\s]+$/g, '').trim();
  return { text };
}
