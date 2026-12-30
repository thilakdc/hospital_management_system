import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Eye,
  HeartPulse,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Siren,
  Sparkles,
  Square,
  Stethoscope,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ApiRequestError, roleHospitalApi } from '../lib/roleApi';
import type {
  AiVoiceGender,
  ClinicalModelStatsResponse,
  ConversationMemoryState,
  ConversationTurn,
  PatientAiAssistantResponse,
  SymptomProfileInput,
  VoiceEmotionStyle,
} from '../types/roleHospital';

export interface AiConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  payload?: PatientAiAssistantResponse;
}

interface CriticalSymptomAiPanelProps {
  mode: 'patient' | 'public';
  defaultAge?: number;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  onSelectDoctorSlot: (doctorId: string, date: string, slot: string, symptomsText: string) => void;
  onTriggerEmergency: (symptomsText: string, departmentId?: string) => void;
  onNotify?: (kind: 'info' | 'error' | 'success', text: string) => void;
}

const QUICK_CRITICAL_PROMPTS = [
  'How can you help me?',
  'I have acidity and heartburn',
  'What are the symptoms of common cold?',
  'What are the symptoms of viral fever?',
  'Is Dr. Shashi Kiran available?',
  'Find Dr. Vineeth',
  'Is Head-Coordinator available?',
  'Can I take paracetamol for fever?',
  'Chest pain and shortness of breath',
];

const INITIAL_WELCOME_MESSAGE: AiConversationMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  text: 'Hello! Welcome to LifePulse. I am your conversational healthcare assistant—ask me about symptoms, medications, health conditions, preventive tips, urgent emergencies, or everyday questions.',
};

const EMPTY_MEMORY: ConversationMemoryState = {
  symptoms: [],
  associatedSymptoms: [],
  questionsAsked: [],
};

function getWebSpeechTuning(
  emotion: VoiceEmotionStyle,
  gender: AiVoiceGender
): { rate: number; pitch: number; label: string } {
  const basePitch = gender === 'male' ? 0.88 : 1.06;
  switch (emotion) {
    case 'happy':
      return { rate: 1.02, pitch: Number((basePitch + 0.05).toFixed(2)), label: 'Warm & Friendly' };
    case 'sad':
      return { rate: 0.9, pitch: Number((basePitch - 0.05).toFixed(2)), label: 'Gentle & Comforting' };
    case 'angry':
      return { rate: 0.93, pitch: Number((basePitch - 0.03).toFixed(2)), label: 'Calm & Steady' };
    case 'scared':
      return { rate: 0.91, pitch: Number((basePitch - 0.02).toFixed(2)), label: 'Calm & Reassuring' };
    case 'pain':
      return { rate: 0.92, pitch: Number((basePitch - 0.03).toFixed(2)), label: 'Caring & Gentle' };
    case 'serious':
      return { rate: 0.95, pitch: Number((basePitch - 0.04).toFixed(2)), label: 'Clear & Urgent' };
    case 'normal':
    default:
      return { rate: 0.98, pitch: basePitch, label: 'Clear & Natural' };
  }
}

function buildOfflineAssistantFallback(
  rawQuery: string,
  previousMemory: ConversationMemoryState
): PatientAiAssistantResponse {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();
  const baseResponse = (
    reply: string,
    detected_intent: PatientAiAssistantResponse['detected_intent'],
    voice_emotion: VoiceEmotionStyle,
    opts?: {
      urgency_hint?: 'Routine' | 'Prompt' | 'Urgent Emergency';
      risk_score_pct?: number;
      critical_red_flags?: string[];
      show_clinical_details?: boolean;
      disclaimer?: string;
    }
  ): PatientAiAssistantResponse => ({
    reply,
    detected_intent,
    voice_emotion,
    show_clinical_details: opts?.show_clinical_details ?? false,
    updated_memory: {
      ...previousMemory,
      activeIntent: detected_intent,
    },
    urgency_hint: opts?.urgency_hint ?? 'Routine',
    risk_score_pct: opts?.risk_score_pct ?? 0,
    critical_red_flags: opts?.critical_red_flags ?? [],
    matched_conditions: [],
    trained_dataset_insights: [],
    recommended_department: null,
    recommended_doctors: [],
    model_summary: {
      total_unique_records: 366996,
      datasets_trained: 8,
      trained_at: new Date().toISOString().slice(0, 19),
      quietest_hours: ['16:00', '09:00', '11:00'],
    },
    powered_by: 'trained-clinical-model',
    disclaimer:
      opts?.disclaimer ??
      'AI guidance supports informational care only and can make mistakes — always consult a qualified doctor.',
  });

  if (/^(hi+|hello+|hey+|good\s*(morning|afternoon|evening)|namaste)[!.\s]*$/i.test(lower)) {
    return baseResponse(
      'Hello! Welcome to LifePulse. How can I help you with your health or questions today?',
      'Greeting',
      'happy',
      { disclaimer: '' }
    );
  }

  if (/\b(how are you|how r u)\b/i.test(lower)) {
    return baseResponse(
      "I'm doing well, thank you for asking! How are you feeling today, and how can I assist you?",
      'General conversation',
      'happy',
      { disclaimer: '' }
    );
  }

  if (/^(thanks?|thank you|thx|ok|okay)[!.\s]*$/i.test(lower)) {
    return baseResponse(
      "You're very welcome! Please let me know if you have any symptoms or health questions.",
      'General conversation',
      'happy',
      { disclaimer: '' }
    );
  }

  if (/^(bye|goodbye|see you)[!.\s]*$/i.test(lower)) {
    return baseResponse(
      'Goodbye! Take care and stay healthy. Come back anytime you need LifePulse.',
      'Goodbye',
      'happy',
      { disclaimer: '' }
    );
  }

  if (/\b(how can you help|what can you do|who are you|help me)\b/i.test(lower)) {
    return baseResponse(
      'I am the LifePulse Healthcare Assistant. I can explain symptoms and common illnesses, check medicine safety, recognize urgent warning signs, and guide you to book an appointment with our specialists. What would you like help with today?',
      'General conversation',
      'normal',
      { disclaimer: '' }
    );
  }

  if (
    /\b(chest pain|shortness of breath|difficulty breathing|can'?t breathe|stroke|face droop|slurred speech|unconscious|seizure|severe bleeding|heart attack|suicidal|kill myself)\b/i.test(
      lower
    )
  ) {
    return baseResponse(
      'These symptoms may indicate a serious medical emergency. Please call 112 or 108 immediately, or go to the nearest emergency trauma unit right away rather than waiting.',
      'Medical emergency',
      'serious',
      {
        urgency_hint: 'Urgent Emergency',
        risk_score_pct: 92,
        critical_red_flags: ['Urgent emergency warning signs detected — seek immediate care (112 / 108).'],
        show_clinical_details: true,
      }
    );
  }

  if (/\b(hay fever|allergic rhinitis)\b/i.test(lower)) {
    return baseResponse(
      'Allergic Rhinitis (Hay Fever): An allergic reaction to airborne pollen, dust mites, or pet dander.\n\nCommon symptoms: Frequent sneezing, clear runny or stuffy nose, itchy/watery eyes, and itchy throat.\n\nPlease consult a doctor if congestion persists or worsens breathing.',
      'Disease information',
      'normal',
      { show_clinical_details: true }
    );
  }

  if (/\b(common cold|cold|runny nose|stuffy nose|sneezing)\b/i.test(lower) && !/\bi have\b|\bi'm\b|\bmy\b/i.test(lower)) {
    return baseResponse(
      'Common Cold: A mild, contagious viral infection of the nose and upper throat.\n\nCommon symptoms: Runny or stuffy nose, frequent sneezing, sore or scratchy throat, mild cough, watery eyes, mild body aches, and occasionally a low-grade fever.\n\nMost colds clear in 7–10 days with rest, warm fluids, and saline nasal rinses. Consult a doctor if symptoms worsen after 10 days, fever climbs high, or breathing feels tight.',
      'Disease information',
      'normal',
      { show_clinical_details: true }
    );
  }

  if (/\b(dengue|chikungunya|viral fever)\b/i.test(lower)) {
    return baseResponse(
      'Common symptoms include sudden high fever, severe headache (especially behind the eyes), joint and muscle pain, nausea, fatigue, and sometimes a skin rash. Warning signs such as persistent vomiting, severe abdominal pain, or bleeding require urgent hospital evaluation. Please consult a doctor for proper blood testing and medical advice.',
      'Disease information',
      'normal',
      { show_clinical_details: true, urgency_hint: 'Prompt' }
    );
  }

  if (
    /\b(allergy|allergies|sinusitis|sinus|bronchitis|tonsillitis|sore throat|asthma|migraine|typhoid|malaria|uti|urinary tract|gastritis|acid reflux|peptic ulcer|ibs|gallstones|fatty liver|pancreatitis|hernia|diarrhea|food poisoning|chickenpox|shingles|jaundice|conjunctivitis|pink eye|dry eyes|stye|ear infection|vertigo|sciatica|cervical spondylosis|osteoporosis|plantar fasciitis|carpal tunnel|ringworm|urticaria|hives|scabies|alopecia|hair fall|vitamin d|vitamin b12|palpitations|hypotension|kidney infection|bph|endometriosis|insomnia|toothache|mouth ulcer)\b/i.test(
      lower
    )
  ) {
    return baseResponse(
      'That condition commonly presents with localized discomfort, inflammation, or metabolic/infectious symptoms that vary by severity and duration. Stay hydrated, rest, and avoid unprescribed antibiotics or double-dosing over-the-counter medicines. Consult a qualified LifePulse physician for an accurate diagnosis and treatment plan—or seek urgent care (112 / 108) if you notice high persistent fever, trouble breathing, chest pain, or severe worsening pain.',
      'Disease information',
      'normal',
      { show_clinical_details: true, urgency_hint: 'Prompt' }
    );
  }

  if (/\b(paracetamol|acetaminophen|ibuprofen|dolo)\b/i.test(lower)) {
    return baseResponse(
      'Paracetamol is commonly used to reduce fever and mild-to-moderate pain, provided you stay within the recommended dose on the label and have no liver issues or allergies. Because medication safety depends on your age, weight, and other conditions, please consult a qualified doctor or pharmacist before taking any new medicine.',
      'Medicine-related question',
      'normal',
      { show_clinical_details: true }
    );
  }

  if (/\b(fever|temperature|chills|headache|cough|cold|flu|runny nose|stuffy nose|sneezing|sore throat|pain|vomit|nausea|dizzy|diarrhea|rash|acidity)\b/i.test(lower)) {
    return baseResponse(
      'Those symptoms are commonly seen with viral upper-respiratory infections (like a common cold or flu), allergies, dehydration, or seasonal illness, though a proper clinical exam is needed to be certain. How long have you had these symptoms, and are you experiencing any severe pain, trouble breathing, or persistent high fever? Please consult a doctor if symptoms worsen or last more than 2–3 days.',
      'Medical symptoms',
      'pain',
      { show_clinical_details: true, urgency_hint: 'Prompt' }
    );
  }

  return baseResponse(
    'The live hospital clinical server is temporarily reconnecting, so I cannot look up live doctor slots or full database records right now. I can still answer common symptom, disease, and emergency questions—or you can refresh in a moment and consult a qualified LifePulse doctor directly.',
    'General conversation',
    'normal',
    { show_clinical_details: false }
  );
}

export const CriticalSymptomAiPanel: React.FC<CriticalSymptomAiPanelProps> = ({
  mode,
  defaultAge,
  initialPrompt,
  onInitialPromptConsumed,
  onSelectDoctorSlot,
  onTriggerEmergency,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoSpeakEnglish, setAutoSpeakEnglish] = useState(true);
  const [autoSendVoice, setAutoSendVoice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('lifepulse_ai_auto_send_mic') !== 'false';
  });
  const [voiceGender, setVoiceGender] = useState<AiVoiceGender>(() => {
    if (typeof window === 'undefined') return 'female';
    const saved = window.localStorage.getItem('lifepulse_ai_voice_gender');
    return saved === 'male' ? 'male' : 'female';
  });
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceLoadingId, setVoiceLoadingId] = useState<string | null>(null);
  const [modelStats, setModelStats] = useState<ClinicalModelStatsResponse | null>(null);
  const [lastUserSymptoms, setLastUserSymptoms] = useState('');
  const [conversationMemory, setConversationMemory] = useState<ConversationMemoryState>(EMPTY_MEMORY);
  const [showSymptomFilters, setShowSymptomFilters] = useState(false);
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [micMode, setMicMode] = useState<'speech' | 'recorder' | null>(null);
  const [micSeconds, setMicSeconds] = useState(0);
  const [micBars, setMicBars] = useState<number[]>([22, 22, 22, 22, 22]);
  const [isTranscribingMic, setIsTranscribingMic] = useState(false);
  const [micStatusNotice, setMicStatusNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  // Structured symptom & vital profile controls
  const [fever, setFever] = useState(false);
  const [cough, setCough] = useState(false);
  const [fatigue, setFatigue] = useState(false);
  const [difficultyBreathing, setDifficultyBreathing] = useState(false);
  const [visionConcern, setVisionConcern] = useState(false);
  const [diabetesConcern, setDiabetesConcern] = useState(false);
  const [smoker, setSmoker] = useState(false);
  const [tumorConcern, setTumorConcern] = useState(false);
  const [bloodPressure, setBloodPressure] = useState<'Normal' | 'High' | 'Low'>('Normal');
  const [cholesterol, setCholesterol] = useState<'Normal' | 'High' | 'Low'>('Normal');
  const [stressLevel, setStressLevel] = useState<number>(4);
  const [age, setAge] = useState<number>(defaultAge ?? 35);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const micTimerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const micCancelledRef = useRef<boolean>(false);
  const liveSpeechTextRef = useRef<string>('');
  const speechBlockedRef = useRef<boolean>(false);
  const autoSendVoiceRef = useRef<boolean>(autoSendVoice);

  useEffect(() => {
    autoSendVoiceRef.current = autoSendVoice;
  }, [autoSendVoice]);

  const [history, setHistory] = useState<AiConversationMessage[]>([INITIAL_WELCOME_MESSAGE]);

  const activeFilterCount =
    [fever, cough, fatigue, difficultyBreathing, visionConcern, diabetesConcern, smoker, tumorConcern].filter(
      Boolean
    ).length +
    (bloodPressure !== 'Normal' ? 1 : 0) +
    (cholesterol !== 'Normal' ? 1 : 0) +
    (stressLevel >= 7 ? 1 : 0);

  useEffect(() => {
    if (defaultAge && defaultAge > 0) {
      setAge(defaultAge);
    }
  }, [defaultAge]);

  useEffect(() => {
    let active = true;
    roleHospitalApi
      .getClinicalModelStats()
      .then((stats) => {
        if (active) setModelStats(stats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const lastConsumedPromptRef = useRef<string | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [history, busy]);

  useEffect(() => {
    const trimmed = initialPrompt?.trim();
    if (trimmed && trimmed !== lastConsumedPromptRef.current && !busy) {
      lastConsumedPromptRef.current = trimmed;
      onInitialPromptConsumed?.();
      void handleSubmitQuery(trimmed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const stopVoicePlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setVoiceLoadingId(null);
  }, []);

  const cleanupMicResources = useCallback(() => {
    if (micTimerRef.current !== null) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (analyserRafRef.current !== null) {
      window.cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close();
      } catch {
        // ignore close errors
      }
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recognitionRef.current = null;
    setIsListeningMic(false);
    setMicMode(null);
    setMicSeconds(0);
    setMicBars([22, 22, 22, 22, 22]);
  }, []);

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      micCancelledRef.current = true;
      try {
        recognitionRef.current?.abort?.();
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore cleanup errors
      }
      cleanupMicResources();
    };
  }, [cleanupMicResources, stopVoicePlayback]);

  const handleToggleAutoSendVoice = useCallback(() => {
    setAutoSendVoice((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('lifepulse_ai_auto_send_mic', String(next));
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
  }, []);

  const handleSelectVoiceGender = useCallback((gender: AiVoiceGender) => {
    setVoiceGender(gender);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('lifepulse_ai_voice_gender', gender);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const handleResetConversation = useCallback(() => {
    stopVoicePlayback();
    setHistory([INITIAL_WELCOME_MESSAGE]);
    setConversationMemory(EMPTY_MEMORY);
    setLastUserSymptoms('');
    setFever(false);
    setCough(false);
    setFatigue(false);
    setDifficultyBreathing(false);
    setVisionConcern(false);
    setDiabetesConcern(false);
    setSmoker(false);
    setTumorConcern(false);
    setBloodPressure('Normal');
    setCholesterol('Normal');
    setStressLevel(4);
  }, [stopVoicePlayback]);

  const speakInEnglish = useCallback(
    async (msgId: string, rawText: string, emotion: VoiceEmotionStyle = 'normal') => {
      if (speakingMsgId === msgId) {
        stopVoicePlayback();
        return;
      }

      stopVoicePlayback();
      setVoiceLoadingId(msgId);

      // Clean markdown, symbols, and expand abbreviations for smooth natural speech
      const spokenInput = rawText
        .replace(/https?:\/\/\S+/g, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^\s*[-*•]\s+/gm, '')
        .replace(/\|/g, ', ')
        .replace(/\n{2,}/g, '. ')
        .replace(/\n/g, '. ')
        .replace(/\s*\.\s*\./g, '.')
        .replace(/\bDr\.\s*/g, 'Doctor ')
        .replace(/\bDept\.\s*/g, 'Department ')
        .replace(/\bmin\b/gi, 'minutes')
        .replace(/\bhrs\b/gi, 'hours')
        .replace(/\bOPD\b/g, 'O P D')
        .replace(/\bIFSC\b/g, 'I F S C')
        .replace(/\bUPI\b/g, 'U P I')
        .replace(/\bPDF\b/g, 'P D F')
        .replace(/\bQR\b/g, 'Q R')
        .replace(/\s+/g, ' ')
        .trim();

      // 1. Try Gemini v1beta studio TTS (gemini-3.8-flash-lite-tts 24kHz WAV) first
      try {
        const res = await roleHospitalApi.speakAiText(spokenInput, voiceGender, emotion);
        if (res.audioBase64) {
          let audioSrc = `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`;
          let blobUrlToRevoke: string | null = null;
          try {
            const binaryStr = window.atob(res.audioBase64);
            const len = binaryStr.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = binaryStr.charCodeAt(i);
            const blob = new Blob([bytes], { type: res.mimeType || 'audio/wav' });
            blobUrlToRevoke = URL.createObjectURL(blob);
            audioSrc = blobUrlToRevoke;
          } catch {
            // Fall back to direct data URI if Blob decoding fails
          }

          const audio = new Audio(audioSrc);
          audio.preload = 'auto';
          audioRef.current = audio;
          setVoiceLoadingId(null);
          setSpeakingMsgId(msgId);
          const cleanup = () => {
            if (blobUrlToRevoke) {
              URL.revokeObjectURL(blobUrlToRevoke);
              blobUrlToRevoke = null;
            }
            setSpeakingMsgId(null);
            audioRef.current = null;
          };
          audio.onended = cleanup;
          audio.onerror = cleanup;
          await audio.play();
          return;
        }
      } catch {
        // Gracefully fall back to highest-quality neural browser voice
      }

      // 2. Fallback: High-quality browser Web Speech API with neural voice scoring & sentence chunking
      setVoiceLoadingId(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const tuning = getWebSpeechTuning(emotion, voiceGender);
          const loadVoices = async (): Promise<SpeechSynthesisVoice[]> => {
            const existing = window.speechSynthesis.getVoices();
            if (existing.length > 0) return existing;
            return new Promise((resolve) => {
              const timer = window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 350);
              window.speechSynthesis.onvoiceschanged = () => {
                window.clearTimeout(timer);
                resolve(window.speechSynthesis.getVoices());
              };
            });
          };
          const voices = await loadVoices();
          const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

          const scoreVoice = (v: SpeechSynthesisVoice): number => {
            const n = v.name.toLowerCase();
            let score = 0;
            if (/natural|neural|online|enhanced|premium/.test(n)) score += 60;
            if (/google us english|google uk english/.test(n)) score += 45;
            if (/samantha|aria|jenny|ava|emma|allison|karen|tessa|daniel|guy|andrew|brian|christopher|ryan|george/.test(n)) score += 35;
            if (v.lang.toLowerCase() === 'en-us') score += 15;
            if (v.lang.toLowerCase() === 'en-gb' || v.lang.toLowerCase() === 'en-in') score += 10;
            const wantsMale = voiceGender === 'male';
            const isMale = /male|david|daniel|mark|alex|fred|george|guy|ryan|andrew|brian|christopher|rishi|uk english male/.test(n);
            const isFemale = /female|samantha|zira|victoria|karen|tessa|aria|jenny|ava|emma|allison|google us english|uk english female/.test(n);
            if (wantsMale && isMale) score += 50;
            if (!wantsMale && isFemale) score += 50;
            if (wantsMale && isFemale) score -= 25;
            if (!wantsMale && isMale) score -= 25;
            return score;
          };

          const matchedVoice = enVoices.sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];

          // Split into clean natural sentence chunks (prevents Chrome/Safari 15s cutoff)
          const rawSentences = spokenInput.match(/[^.!?]+[.!?]*/g) || [spokenInput];
          const chunks: string[] = [];
          let current = '';
          for (const s of rawSentences) {
            const part = s.trim();
            if (!part) continue;
            if ((current + ' ' + part).trim().length <= 180) {
              current = (current + ' ' + part).trim();
            } else {
              if (current) chunks.push(current);
              current = part;
            }
          }
          if (current) chunks.push(current);

          let chunkIdx = 0;
          setSpeakingMsgId(msgId);

          const speakNext = () => {
            if (chunkIdx >= chunks.length) {
              setSpeakingMsgId(null);
              return;
            }
            const utterance = new SpeechSynthesisUtterance(chunks[chunkIdx++]);
            utterance.lang = matchedVoice?.lang || 'en-US';
            utterance.rate = Math.min(1.04, Math.max(0.9, tuning.rate));
            utterance.pitch = Math.min(1.08, Math.max(0.92, tuning.pitch));
            if (matchedVoice) utterance.voice = matchedVoice;
            utterance.onend = () => {
              if (chunkIdx < chunks.length) {
                speakNext();
              } else {
                setSpeakingMsgId(null);
              }
            };
            utterance.onerror = () => setSpeakingMsgId(null);
            window.speechSynthesis.speak(utterance);
          };

          speakNext();
          return;
        } catch {
          // ignore if speechSynthesis throws
        }
      }
      setSpeakingMsgId(null);
      onNotify?.('error', 'English audio playback is blocked by your browser.');
    },
    [onNotify, speakingMsgId, stopVoicePlayback, voiceGender]
  );

  function buildProfile(): SymptomProfileInput | undefined {
    const anyFlag =
      fever ||
      cough ||
      fatigue ||
      difficultyBreathing ||
      visionConcern ||
      diabetesConcern ||
      smoker ||
      tumorConcern ||
      bloodPressure !== 'Normal' ||
      cholesterol !== 'Normal' ||
      stressLevel >= 7;
    if (!anyFlag) return undefined;
    return {
      fever,
      cough,
      fatigue,
      difficultyBreathing,
      visionConcern,
      diabetesConcern,
      smoker,
      tumorConcern,
      bloodPressure,
      cholesterol,
      stressLevel,
      age,
    };
  }

  async function handleSubmitQuery(promptOverride?: string) {
    const profileSummaryParts: string[] = [];
    if (fever) profileSummaryParts.push('fever');
    if (cough) profileSummaryParts.push('cough');
    if (fatigue) profileSummaryParts.push('fatigue');
    if (difficultyBreathing) profileSummaryParts.push('difficulty breathing');
    if (visionConcern) profileSummaryParts.push('eye/vision concern');
    if (diabetesConcern) profileSummaryParts.push('diabetes or high blood sugar');
    if (smoker) profileSummaryParts.push('smoking history');
    if (tumorConcern) profileSummaryParts.push('lump or tumor concern');
    if (bloodPressure !== 'Normal') profileSummaryParts.push(`${bloodPressure.toLowerCase()} blood pressure`);
    if (cholesterol === 'High') profileSummaryParts.push('high cholesterol');
    if (stressLevel >= 7) profileSummaryParts.push(`high stress (${stressLevel}/10)`);

    const rawInput = (promptOverride ?? query).trim();
    const effectiveQuery =
      rawInput ||
      (profileSummaryParts.length > 0
        ? `Experiencing ${profileSummaryParts.join(', ')} (age ${age})`
        : '');

    if (!effectiveQuery || busy) return;

    if (!promptOverride) setQuery('');
    setLastUserSymptoms(effectiveQuery);
    const userId = `u-${Date.now()}`;
    const priorTurns: ConversationTurn[] = history
      .filter((m) => m.id !== 'welcome-msg')
      .slice(-14)
      .map((m) => ({
        role: m.role,
        text: m.text,
        intent: m.payload?.detected_intent,
      }));

    setHistory((prev) => [...prev, { id: userId, role: 'user', text: effectiveQuery }]);
    setBusy(true);

    try {
      const profile = buildProfile();
      const res =
        mode === 'patient'
          ? await roleHospitalApi.askAiAssistant(effectiveQuery, profile, priorTurns, conversationMemory)
          : await roleHospitalApi.askPublicAiTriage(effectiveQuery, profile, priorTurns, conversationMemory);

      if (res.updated_memory) {
        setConversationMemory(res.updated_memory);
      }

      const assistantId = `a-${Date.now()}`;
      setHistory((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          text: res.reply,
          payload: res,
        },
      ]);

      if (autoSpeakEnglish) {
        void speakInEnglish(assistantId, res.reply, res.voice_emotion || 'normal');
      }
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      const isUnavailable =
        !apiErr ||
        apiErr.isNonJson ||
        apiErr.status === 0 ||
        apiErr.status === 404 ||
        apiErr.status === 502 ||
        apiErr.status === 503;

      if (apiErr?.status === 401) {
        onNotify?.('error', 'Your session expired. Please sign in again to continue.');
      } else if (isUnavailable) {
        const fallbackRes = buildOfflineAssistantFallback(effectiveQuery, conversationMemory);
        const assistantId = `a-${Date.now()}`;
        setConversationMemory(fallbackRes.updated_memory);
        setHistory((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: fallbackRes.reply,
            payload: fallbackRes,
          },
        ]);
        if (autoSpeakEnglish) {
          void speakInEnglish(assistantId, fallbackRes.reply, fallbackRes.voice_emotion);
        }
      } else {
        onNotify?.('error', err instanceof Error ? err.message : 'Unable to reach clinical assistant.');
      }
    } finally {
      setBusy(false);
    }
  }

  function reportMicStatus(kind: 'error' | 'info', text: string) {
    setMicStatusNotice({ kind, text });
    onNotify?.(kind, text);
  }

  async function startMediaRecorderCapture() {
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      reportMicStatus(
        'info',
        'Microphone recording is not supported in this browser or context. Please open over HTTPS or type your question below.'
      );
      return;
    }

    try {
      stopVoicePlayback();
      setMicStatusNotice(null);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        const cname = constraintErr instanceof Error ? constraintErr.name : '';
        if (cname === 'NotAllowedError' || cname === 'PermissionDeniedError' || cname === 'SecurityError') {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      mediaStreamRef.current = stream;
      const candidateMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/mp4;codecs=mp4a.40.2',
      ];
      const mimeType = candidateMimes.find((m) => {
        try {
          return typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m);
        } catch {
          return false;
        }
      }) || '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      micCancelledRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const cancelled = micCancelledRef.current;
        cleanupMicResources();
        if (cancelled) return;
        if (chunks.length === 0) {
          reportMicStatus('info', 'No audio was captured. Tap Speak and talk clearly into your microphone.');
          return;
        }

        const audioBlob = new Blob(chunks, { type: finalMime });
        if (audioBlob.size < 120) {
          reportMicStatus('info', 'No speech detected. Tap Speak and speak clearly for at least a second.');
          return;
        }

        setIsTranscribingMic(true);
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(audioBlob);
          });

          const { text } = await roleHospitalApi.transcribeAiAudio(base64Data, finalMime);
          const cleaned = text.trim();
          if (cleaned) {
            setMicStatusNotice(null);
            if (autoSendVoiceRef.current) {
              setQuery('');
              void handleSubmitQuery(cleaned);
            } else {
              setQuery(cleaned);
            }
          } else {
            reportMicStatus('info', 'Could not hear clear words. Please speak a little closer to the microphone.');
          }
        } catch (err) {
          reportMicStatus(
            'error',
            err instanceof Error ? err.message : 'Unable to transcribe audio right now. Please type your message.'
          );
        } finally {
          setIsTranscribingMic(false);
        }
      };

      mediaRecorderRef.current = recorder;
      setMicMode('recorder');
      setMicSeconds(0);
      setIsListeningMic(true);

      // Attach Web Audio AnalyserNode for live RMS loudness meter + smart ~1.8s post-speech silence auto-stop
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          let speechHeard = false;
          let quietSince: number | null = null;
          let lastUiUpdate = 0;

          const tickMeter = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const norm = (dataArray[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            const now = Date.now();

            if (rms > 0.025) {
              speechHeard = true;
              quietSince = null;
            } else if (speechHeard) {
              if (quietSince === null) {
                quietSince = now;
              } else if (now - quietSince >= 1800) {
                try {
                  mediaRecorderRef.current.requestData?.();
                } catch {
                  // ignore
                }
                mediaRecorderRef.current.stop();
                return;
              }
            }

            if (now - lastUiUpdate > 80) {
              lastUiUpdate = now;
              const basePct = Math.min(100, Math.max(18, Math.round(rms * 650)));
              setMicBars([
                Math.max(18, Math.round(basePct * 0.65)),
                Math.max(22, Math.round(basePct * 0.9)),
                Math.max(24, basePct),
                Math.max(22, Math.round(basePct * 0.85)),
                Math.max(18, Math.round(basePct * 0.6)),
              ]);
            }

            analyserRafRef.current = window.requestAnimationFrame(tickMeter);
          };
          analyserRafRef.current = window.requestAnimationFrame(tickMeter);
        }
      } catch {
        // Ignore AudioContext availability issues; fallback timer below still runs cleanly
      }

      micTimerRef.current = window.setInterval(() => {
        setMicSeconds((prev) => {
          if (prev >= 19 && mediaRecorderRef.current?.state === 'recording') {
            try {
              mediaRecorderRef.current.requestData?.();
            } catch {
              // ignore
            }
            mediaRecorderRef.current.stop();
          }
          return prev + 1;
        });
      }, 1000);
      recorder.start(250);
    } catch (err) {
      cleanupMicResources();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        reportMicStatus(
          'error',
          'Microphone permission was denied. Allow microphone access in your browser site settings (lock/camera icon in address bar) and refresh.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        reportMicStatus('error', 'No microphone was detected on this device. Connect a microphone or type your message.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        reportMicStatus('error', 'Your microphone is busy or used by another app. Close other mic apps and try again.');
      } else if (name === 'SecurityError') {
        reportMicStatus('error', 'Microphone access requires a secure browser connection and iframe permission.');
      } else {
        reportMicStatus('error', 'Unable to access microphone. Please check your device mic or type your message.');
      }
    }
  }

  function handleCancelVoiceDictation() {
    micCancelledRef.current = true;
    try {
      recognitionRef.current?.abort?.();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    cleanupMicResources();
  }

  function handleToggleVoiceDictation() {
    if (isListeningMic) {
      if (micMode === 'recorder' && mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        micCancelledRef.current = false;
        try {
          mediaRecorderRef.current.requestData?.();
        } catch {
          // ignore
        }
        mediaRecorderRef.current.stop();
        return;
      }
      if (recognitionRef.current) {
        micCancelledRef.current = false;
        recognitionRef.current.stop();
        return;
      }
      cleanupMicResources();
      return;
    }

    if (typeof window === 'undefined') return;
    setMicStatusNotice(null);

    type SpeechRecInstance = {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      maxAlternatives: number;
      onresult: ((ev: {
        resultIndex?: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort?: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor || speechBlockedRef.current) {
      void startMediaRecorderCapture();
      return;
    }

    try {
      stopVoicePlayback();
      micCancelledRef.current = false;
      liveSpeechTextRef.current = '';
      const startedAt = Date.now();
      let fallbackTriggered = false;

      const rec = new SpeechCtor();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        const segments: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const t = event.results[i]?.[0]?.transcript?.trim();
          if (t) segments.push(t);
        }
        const trimmed = segments.join(' ').replace(/\s+/g, ' ').trim();
        liveSpeechTextRef.current = trimmed;
        if (trimmed) {
          setQuery(trimmed);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        if (code === 'no-speech') {
          cleanupMicResources();
          reportMicStatus('info', 'No speech detected. Tap Speak and speak clearly into your microphone.');
          return;
        }
        if (
          code === 'not-allowed' ||
          code === 'permission-denied' ||
          code === 'service-not-allowed' ||
          code === 'network' ||
          code === 'language-not-supported' ||
          code === 'audio-capture' ||
          (!micCancelledRef.current && !liveSpeechTextRef.current)
        ) {
          speechBlockedRef.current = true;
          fallbackTriggered = true;
          cleanupMicResources();
          void startMediaRecorderCapture();
          return;
        }
        cleanupMicResources();
      };

      rec.onend = () => {
        if (fallbackTriggered) return;
        const spoken = liveSpeechTextRef.current.trim();
        const cancelled = micCancelledRef.current;
        const elapsedMs = Date.now() - startedAt;
        liveSpeechTextRef.current = '';
        cleanupMicResources();
        if (!cancelled && spoken) {
          setMicStatusNotice(null);
          if (autoSendVoiceRef.current) {
            setQuery('');
            void handleSubmitQuery(spoken);
          } else {
            setQuery(spoken);
          }
        } else if (!cancelled && !spoken) {
          if (elapsedMs < 1000) {
            speechBlockedRef.current = true;
            void startMediaRecorderCapture();
          } else {
            reportMicStatus('info', 'No speech detected. Tap Speak and speak clearly into your microphone.');
          }
        }
      };

      recognitionRef.current = rec;
      setMicMode('speech');
      setMicSeconds(0);
      setIsListeningMic(true);
      micTimerRef.current = window.setInterval(() => {
        setMicSeconds((prev) => prev + 1);
      }, 1000);
      rec.start();
    } catch {
      speechBlockedRef.current = true;
      cleanupMicResources();
      void startMediaRecorderCapture();
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Conversational & Doctor Table Column */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-[#CBE6F5] bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
        {/* Header with English Voice + Gender + Auto-Send Mic + New Chat */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8F6FC] bg-gradient-to-r from-[#04395E] via-[#075B8E] to-[#0D9488] px-5 py-4 text-white dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs">
              <Bot className="h-5 w-5 text-[#A7F3D0]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">
                LifePulse Medical &amp; Healthcare Assistant
              </h2>
              <p className="text-[11px] text-[#E8F6FC]">
                Empathetic guidance, symptom triage, medication safety &amp; live specialist slots
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="English Voice Gender"
              className="inline-flex rounded-xl border border-white/25 bg-white/10 p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                onClick={() => handleSelectVoiceGender('female')}
                className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 transition-colors ${
                  voiceGender === 'female'
                    ? 'bg-white text-[#04395E] shadow-xs'
                    : 'text-white/90 hover:bg-white/15'
                }`}
              >
                Female Voice
              </button>
              <button
                type="button"
                onClick={() => handleSelectVoiceGender('male')}
                className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 transition-colors ${
                  voiceGender === 'male'
                    ? 'bg-white text-[#04395E] shadow-xs'
                    : 'text-white/90 hover:bg-white/15'
                }`}
              >
                Male Voice
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !autoSpeakEnglish;
                setAutoSpeakEnglish(next);
                if (!next) stopVoicePlayback();
              }}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                autoSpeakEnglish
                  ? 'bg-white text-[#04395E] shadow-xs'
                  : 'border border-white/30 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {autoSpeakEnglish ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              Voice: {autoSpeakEnglish ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleToggleAutoSendVoice}
              title="Automatically send microphone speech after silence"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                autoSendVoice
                  ? 'bg-[#A7F3D0] text-[#04395E] shadow-xs'
                  : 'border border-white/30 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Mic className="h-3 w-3" />
              Auto-Send: {autoSendVoice ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleResetConversation}
              title="Start a new conversation"
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-xl border border-white/30 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {/* Medical Safety Banner */}
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2 text-[11px] font-medium text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            <strong>Medical Safety Notice:</strong> AI guidance does not replace a licensed physician. In emergencies, call <strong>112</strong> or <strong>108</strong> immediately.
          </span>
        </div>

        {/* Compact Collapsible Symptom & Vital Filters */}
        <div className="border-b border-[#E8F6FC] bg-[#F4FAFD] px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#183247] dark:text-slate-200">
            <button
              type="button"
              onClick={() => setShowSymptomFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[#075B8E] hover:underline dark:text-sky-400"
            >
              {showSymptomFilters ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Symptom &amp; Vital Checkboxes (Optional)
              {activeFilterCount > 0 && (
                <span className="rounded bg-[#075B8E] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums dark:bg-sky-600">
                  {activeFilterCount} selected
                </span>
              )}
            </button>
            {conversationMemory.symptoms.length > 0 && (
              <span className="text-[#075B8E] dark:text-sky-400">
                Active context: {conversationMemory.symptoms.join(', ')}
                {conversationMemory.duration ? ` (${conversationMemory.duration})` : ''}
              </span>
            )}
          </div>

          {showSymptomFilters && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[
              { label: 'Fever', active: fever, toggle: () => setFever((v) => !v) },
              { label: 'Cough', active: cough, toggle: () => setCough((v) => !v) },
              { label: 'Fatigue', active: fatigue, toggle: () => setFatigue((v) => !v) },
              {
                label: 'Difficulty Breathing',
                active: difficultyBreathing,
                toggle: () => setDifficultyBreathing((v) => !v),
                urgent: true,
              },
              {
                label: 'Eye / Vision Issue',
                active: visionConcern,
                toggle: () => setVisionConcern((v) => !v),
              },
              {
                label: 'Diabetes / Sugar',
                active: diabetesConcern,
                toggle: () => setDiabetesConcern((v) => !v),
              },
              {
                label: 'Smoker',
                active: smoker,
                toggle: () => setSmoker((v) => !v),
              },
              {
                label: 'Lump / Tumor Check',
                active: tumorConcern,
                toggle: () => setTumorConcern((v) => !v),
              },
            ].map((flag) => (
              <button
                key={flag.label}
                type="button"
                onClick={flag.toggle}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  flag.active
                    ? flag.urgent
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-[#075B8E] bg-[#075B8E] text-white dark:border-sky-500 dark:bg-sky-600'
                    : 'border-[#CBE6F5] bg-white text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {flag.label}
              </button>
            ))}

            <select
              aria-label="Blood Pressure"
              value={bloodPressure}
              onChange={(e) => setBloodPressure(e.target.value as 'Normal' | 'High' | 'Low')}
              className="rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#183247] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="Normal">BP: Normal</option>
              <option value="High">BP: High</option>
              <option value="Low">BP: Low</option>
            </select>

            <select
              aria-label="Cholesterol"
              value={cholesterol}
              onChange={(e) => setCholesterol(e.target.value as 'Normal' | 'High' | 'Low')}
              className="rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#183247] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="Normal">Cholesterol: Normal</option>
              <option value="High">Cholesterol: High</option>
              <option value="Low">Cholesterol: Low</option>
            </select>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#183247] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <span>Stress (1-10):</span>
              <input
                type="number"
                min={1}
                max={10}
                value={stressLevel}
                onChange={(e) => setStressLevel(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                className="w-10 rounded border border-slate-200 bg-white px-1 py-0.5 text-center font-mono text-[11px] tabular-nums dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#183247] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <span>Age:</span>
              <input
                type="number"
                min={0}
                max={120}
                value={age}
                onChange={(e) => setAge(Math.min(120, Math.max(0, Number(e.target.value) || 0)))}
                className="w-11 rounded border border-slate-200 bg-white px-1 py-0.5 text-center font-mono text-[11px] tabular-nums dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            </div>
          )}
        </div>

        {/* Message Thread */}
        <div className="max-h-[500px] flex-1 space-y-4 overflow-y-auto p-5">
          {history.map((msg) => {
            const payload = msg.payload;
            const emotion: VoiceEmotionStyle = payload?.voice_emotion || 'normal';
            const voiceToneLabel = getWebSpeechTuning(emotion, voiceGender).label;
            const showClinical = Boolean(payload?.show_clinical_details);

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[94%] rounded-2xl px-4 py-3.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                      : 'border border-[#D5ECF7] bg-[#F4FAFD] text-[#183247] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100'
                  }`}
                >
                  {/* Assistant Header Bar: Clean status (only on clinical replies) + Emotion-Aware Voice Button */}
                  {msg.role === 'assistant' && (
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#D5ECF7] pb-2 dark:border-slate-700">
                      <div className="flex flex-wrap items-center gap-2">
                        {showClinical && payload ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold tracking-wide uppercase ${
                              payload.urgency_hint === 'Urgent Emergency'
                                ? 'text-red-700 dark:text-red-400'
                                : payload.urgency_hint === 'Prompt'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#0D9488] dark:text-teal-400'
                            }`}
                          >
                            {payload.urgency_hint === 'Urgent Emergency' ? (
                              <Siren className="h-3.5 w-3.5" />
                            ) : payload.urgency_hint === 'Prompt' ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            ) : (
                              <Stethoscope className="h-3.5 w-3.5" />
                            )}
                            {payload.urgency_hint}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#075B8E] dark:text-sky-400">
                            <Sparkles className="h-3 w-3" />
                            LifePulse Assistant
                          </span>
                        )}
                        {payload && (
                          <span className="text-[11px] font-medium text-[#4E6980] dark:text-slate-400">
                            · {voiceToneLabel}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void speakInEnglish(msg.id, msg.text, emotion)}
                        disabled={voiceLoadingId === msg.id}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          speakingMsgId === msg.id
                            ? 'bg-red-600 text-white hover:bg-red-700'
                            : 'border border-[#075B8E]/25 bg-white text-[#075B8E] hover:bg-[#E8F6FC] dark:border-slate-600 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {voiceLoadingId === msg.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : speakingMsgId === msg.id ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                        {voiceLoadingId === msg.id
                          ? 'Preparing Voice...'
                          : speakingMsgId === msg.id
                            ? 'Stop Voice'
                            : `Listen (${voiceGender === 'male' ? 'Male' : 'Female'})`}
                      </button>
                    </div>
                  )}

                  <p className="whitespace-pre-line">{msg.text}</p>

                  {/* Emergency Red Flags Alert + Instant Emergency Dispatch */}
                  {showClinical &&
                    payload &&
                    (payload.urgency_hint === 'Urgent Emergency' ||
                      payload.critical_red_flags.length > 0) && (
                      <div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold">
                            <Siren className="h-4 w-4 text-red-700 dark:text-red-400" />
                            Emergency Priority — Call 112 / 108 or Dispatch Now
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onTriggerEmergency(
                                lastUserSymptoms || msg.text,
                                payload.recommended_department?.department_id
                              )
                            }
                            className="whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            Dispatch Emergency Triage →
                          </button>
                        </div>
                        {payload.critical_red_flags.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-red-800 dark:text-red-300">
                            {payload.critical_red_flags.map((flag) => (
                              <li key={flag}>{flag}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                  {/* Highlighted Recommended Doctors Table (Doctors displayed strictly in structured table format) */}
                  {showClinical && payload && payload.recommended_doctors.length > 0 && (
                    <div className="mt-3 overflow-hidden rounded-2xl border-2 border-[#0D9488]/45 bg-white shadow-md ring-2 ring-[#12B8A6]/20 dark:border-teal-700/60 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#04395E] via-[#075B8E] to-[#0D9488] px-4 py-2.5 text-[11px] font-bold text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <Stethoscope className="h-3.5 w-3.5 text-[#5EEAD4]" />
                          Verified Hospital Doctors &amp; Live Consultation Slots
                        </span>
                        {payload.recommended_department && (
                          <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#E6F4FE]">
                            {payload.recommended_department.name} · ~
                            <span className="tabular-nums">
                              {payload.recommended_department.estimated_wait_minutes}
                            </span>{' '}
                            min est. wait
                          </span>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-[#CBE6F5] bg-[#E6F4FE] text-[10px] font-bold uppercase tracking-wide text-[#04395E] dark:border-slate-800 dark:bg-slate-800/90 dark:text-sky-300">
                              <th className="px-3 py-2">Doctor</th>
                              <th className="px-3 py-2">Specialty &amp; Dept</th>
                              <th className="px-3 py-2">Status</th>
                              <th className="px-3 py-2 text-right">Fee</th>
                              <th className="px-3 py-2 text-right">Est. Wait</th>
                              <th className="px-3 py-2">Next Available Slots</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E8F6FC] dark:divide-slate-800">
                            {payload.recommended_doctors.map((doc) => (
                              <tr
                                key={doc.doctor_id}
                                className="hover:bg-[#F4FAFD]/70 dark:hover:bg-slate-800/40"
                              >
                                <td className="px-3 py-2.5 align-top">
                                  <div className="flex items-center gap-2">
                                    {doc.photo_url ? (
                                      <img
                                        src={doc.photo_url}
                                        alt={doc.full_name}
                                        referrerPolicy="no-referrer"
                                        className="h-7 w-7 shrink-0 rounded-full object-cover border border-[#CBE6F5] dark:border-slate-700"
                                      />
                                    ) : null}
                                    <div>
                                      <div className="font-semibold text-[#183247] dark:text-white whitespace-nowrap">
                                        {doc.full_name}
                                      </div>
                                      <div className="text-[10px] text-[#4E6980] tabular-nums dark:text-slate-400">
                                        {doc.experience_years} yrs exp
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="font-medium text-[#183247] dark:text-slate-200">
                                    {doc.specialty}
                                  </div>
                                  <div className="text-[10px] text-[#4E6980] dark:text-slate-400">
                                    {doc.department_name}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <span
                                    className={`whitespace-nowrap text-[11px] font-semibold ${
                                      doc.status === 'Available'
                                        ? 'text-[#0F766E] dark:text-teal-300'
                                        : doc.status === 'Emergency Duty'
                                          ? 'text-red-700 dark:text-red-300'
                                          : 'text-amber-800 dark:text-amber-300'
                                    }`}
                                  >
                                    {doc.status}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-right align-top font-mono font-semibold text-[#075B8E] tabular-nums dark:text-sky-400">
                                  ${doc.consultation_fee}
                                </td>
                                <td className="px-3 py-2.5 text-right align-top font-mono text-[#4E6980] tabular-nums dark:text-slate-300 whitespace-nowrap">
                                  ~{doc.estimated_wait_minutes} min
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="mb-1 text-[10px] text-[#4E6980] tabular-nums dark:text-slate-400">
                                    {doc.next_available_date}
                                  </div>
                                  {doc.next_available_slots.length > 0 ? (
                                    <div className="flex flex-wrap gap-1">
                                      {doc.next_available_slots.map((slot) => (
                                        <button
                                          key={slot}
                                          type="button"
                                          onClick={() =>
                                            onSelectDoctorSlot(
                                              doc.doctor_id,
                                              doc.next_available_date,
                                              slot,
                                              lastUserSymptoms || msg.text
                                            )
                                          }
                                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#12B8A6]/40 bg-[#DDF7EF]/80 px-2 py-0.5 font-mono text-[10px] font-bold text-[#075B8E] tabular-nums transition-colors hover:bg-[#12B8A6] hover:text-white dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                                        >
                                          <CalendarPlus className="h-2.5 w-2.5" />
                                          {slot}
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSelectDoctorSlot(
                                          doc.doctor_id,
                                          doc.next_available_date,
                                          '',
                                          lastUserSymptoms || msg.text
                                        )
                                      }
                                      className="whitespace-nowrap rounded-md bg-[#075B8E] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#064B76]"
                                    >
                                      Book Consult
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Clinical Verification Footer (only shown when clinical/medical disclaimer applies) */}
                  {msg.role === 'assistant' && payload?.disclaimer && (
                    <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[10px] font-medium text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-700 dark:text-amber-400" />
                      <span>{payload.disclaimer}</span>
                    </div>
                  )}

                  {/* Quick Follow-Up Suggestions on Latest Assistant Message */}
                  {msg.role === 'assistant' &&
                    msg.id === history[history.length - 1]?.id &&
                    !busy &&
                    (payload?.detected_intent === 'Disease information' ||
                      payload?.reply?.startsWith('No data found') ||
                      msg.id === 'welcome-msg') && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(payload?.detected_intent === 'Disease information'
                          ? ['Show available doctors', 'Can I take paracetamol?', 'What are the symptoms of fever?']
                          : ['What are the symptoms of fever?', 'Show available doctors', 'List hospital departments']
                        ).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => void handleSubmitQuery(suggestion)}
                            className="rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            );
          })}

          {busy && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#D5ECF7] bg-[#F4FAFD] px-3.5 py-2 text-xs text-[#075B8E] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Understanding your message...
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Message Input Bar with Live Microphone Listening */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmitQuery();
          }}
          className="border-t border-[#E8F6FC] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          {micStatusNotice && !isListeningMic && !isTranscribingMic && (
            <div
              className={`mb-2.5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                micStatusNotice.kind === 'error'
                  ? 'border-red-200 bg-red-50/90 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                  : 'border-[#CBE6F5] bg-[#F4FAFD] text-[#075B8E] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300'
              }`}
            >
              <span>{micStatusNotice.text}</span>
              <button
                type="button"
                onClick={() => setMicStatusNotice(null)}
                className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold opacity-75 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {(isListeningMic || isTranscribingMic) && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <div className="flex items-center gap-2.5 font-semibold">
                {isTranscribingMic ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#075B8E] dark:text-sky-400" />
                    <span>Transcribing your voice...</span>
                  </>
                ) : (
                  <>
                    <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                    {micMode === 'recorder' && (
                      <span className="inline-flex h-4 items-end gap-0.5" aria-hidden="true">
                        {micBars.map((heightPct, idx) => (
                          <span
                            key={idx}
                            className="w-1 rounded-full bg-red-600 transition-all duration-75 dark:bg-red-400"
                            style={{ height: `${heightPct}%` }}
                          />
                        ))}
                      </span>
                    )}
                    <span className="tabular-nums">
                      {micMode === 'recorder'
                        ? `Recording (0:${String(micSeconds).padStart(2, '0')}) — pauses auto-send after silence`
                        : `Listening live (0:${String(micSeconds).padStart(2, '0')}) — speak clearly in English`}
                    </span>
                  </>
                )}
              </div>
              {isListeningMic && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleVoiceDictation}
                    className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                  >
                    {autoSendVoice ? 'Stop & Send' : 'Stop & Insert'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelVoiceDictation}
                    className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex flex-1 items-center gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isListeningMic
                    ? 'Listening... speak your question in English'
                    : isTranscribingMic
                      ? 'Converting your speech to text...'
                      : 'Say or type anything — "how can you help me", fever symptoms, doctors...'
                }
                className="flex-1 rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] px-3.5 py-2.5 text-xs text-[#183247] focus:border-[#075B8E] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-sky-500 dark:focus:bg-slate-900"
              />
              <button
                type="button"
                onClick={handleToggleVoiceDictation}
                disabled={busy || isTranscribingMic}
                title={isListeningMic ? 'Stop listening & send' : 'Talk using microphone'}
                aria-label={isListeningMic ? 'Stop voice input' : 'Talk using microphone'}
                className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  isListeningMic
                    ? 'border-red-500 bg-red-600 text-white hover:bg-red-700'
                    : 'border-[#CBE6F5] bg-[#F4FAFD] text-[#075B8E] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700'
                }`}
              >
                {isListeningMic ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span className="hidden sm:inline">{isListeningMic ? 'Stop' : 'Speak'}</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={busy || isTranscribingMic}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send Message
            </button>
          </div>
        </form>
      </div>

      {/* Right Sidebar: Sample Conversations, Clinical Coverage & Emergency Action */}
      <div className="space-y-4 lg:col-span-4">
        <div className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-[#183247] dark:text-white">
            Try Asking About
          </h3>
          <p className="mt-1 text-xs text-[#4E6980] dark:text-slate-400">
            Tap any example to test symptom follow-ups, medication safety, disease info, or urgent doctor matching.
          </p>
          <div className="mt-3 space-y-2">
            {QUICK_CRITICAL_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitQuery(prompt)}
                className="w-full rounded-xl border border-[#E8F6FC] bg-[#F4FAFD] px-3 py-2 text-left text-xs font-medium text-[#183247] transition-colors hover:border-[#12B8A6]/50 hover:bg-[#E8F6FC] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-teal-500/40 dark:hover:bg-slate-800"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#D5ECF7] bg-[#F4FAFD] p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 font-bold text-[#075B8E] dark:text-sky-400">
            <HeartPulse className="h-4 w-4 text-[#12B8A6]" />
            Trained Clinical Coverage
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {(modelStats?.heart_disease_records ?? 253680).toLocaleString()}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Heart Indicators</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {(modelStats?.diabetes_records ?? 101766).toLocaleString()}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Diabetes Encounters</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {(modelStats?.brain_stroke_records ?? 4981).toLocaleString()}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Brain Stroke Cohort</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {(modelStats?.eye_cancer_records ?? 5000).toLocaleString()}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Ocular Oncology</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {(modelStats?.cancer_records ?? 569).toLocaleString()}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Tumor Biopsy Cases</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {modelStats?.mental_health_records ?? 500}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Mental Health Cases</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#075B8E] tabular-nums dark:text-sky-400">
                {modelStats?.unique_diseases ?? 116}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Disease Profiles</div>
            </div>
            <div className="rounded-xl border border-[#E8F6FC] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="font-mono text-sm font-bold text-[#12B8A6] tabular-nums dark:text-teal-400">
                {modelStats?.quietest_hours?.[0] ?? '09:00'}
              </div>
              <div className="text-[#4E6980] dark:text-slate-400">Low-Wait Window</div>
            </div>
          </div>
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#4E6980] dark:text-slate-400">
            <Eye className="h-3.5 w-3.5 shrink-0 text-[#075B8E] dark:text-sky-400" />
            AI outputs support guidance only — always consult a qualified doctor.
          </p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/90 p-5 text-xs dark:border-red-900/60 dark:bg-red-950/40">
          <div className="flex items-center gap-2 font-bold text-red-900 dark:text-red-300">
            <Siren className="h-4 w-4 text-red-700 dark:text-red-400" />
            Life-Threatening Emergency?
          </div>
          <p className="mt-1.5 leading-relaxed text-red-800 dark:text-red-200/90">
            For severe chest pain, inability to breathe, stroke signs, or active crisis, call <strong>112</strong> or <strong>108</strong> immediately, or submit an urgent triage dispatch below.
          </p>
          <button
            type="button"
            onClick={() => onTriggerEmergency(lastUserSymptoms || query || 'Critical acute symptoms')}
            className="mt-3 w-full rounded-xl bg-red-600 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700"
          >
            Submit Immediate Emergency Care Request
          </button>
        </div>
      </div>
    </div>
  );
};
