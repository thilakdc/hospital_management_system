import assert from 'node:assert/strict';
import {
  classifyIntent,
  detectMedicalEmergencyFlags,
  detectVoiceEmotion,
  getVoiceProfileForEmotion,
  sanitizeProseNoDoctorNames,
  type ConversationIntent,
  type ConversationMemoryState,
  type ConversationTurn,
  type VoiceEmotionStyle,
} from './clinicalAiEngine.ts';

const BASE_URL = process.env.QA_BASE_URL || 'http://127.0.0.1:3000';

interface AiApiResponse {
  reply: string;
  detected_intent: ConversationIntent;
  voice_emotion: VoiceEmotionStyle;
  show_clinical_details: boolean;
  requires_follow_up?: boolean;
  updated_memory: ConversationMemoryState;
  urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
  risk_score_pct: number;
  critical_red_flags: string[];
  matched_conditions: Array<{ name: string }>;
  recommended_doctors: Array<{
    doctor_id: string;
    full_name: string;
    specialty: string;
    department_name: string;
    status: string;
    consultation_fee: number;
    estimated_wait_minutes: number;
    next_available_date: string;
    next_available_slots: string[];
  }>;
  disclaimer: string;
}

async function callTriage(
  message: string,
  opts?: {
    history?: ConversationTurn[];
    conversationState?: Partial<ConversationMemoryState>;
  }
): Promise<AiApiResponse> {
  const res = await fetch(`${BASE_URL}/api/public/ai-triage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      history: opts?.history,
      conversationState: opts?.conversationState,
    }),
  });
  assert.equal(res.status, 200, `Expected 200 for "${message}", got ${res.status}`);
  return (await res.json()) as AiApiResponse;
}

interface TestResult {
  category: string;
  name: string;
  passed: boolean;
  error?: string;
}

async function main() {
  const results: TestResult[] = [];
  const catalogRes = await fetch(`${BASE_URL}/api/public/catalog`);
  assert.equal(catalogRes.status, 200, 'Public catalog must return 200');
  const catalog = (await catalogRes.json()) as {
    doctors: Array<{ doctor_id: string; full_name: string; photo_url: string }>;
  };
  const allDoctorNames = catalog.doctors.map((d) => d.full_name);
  assert.equal(
    allDoctorNames.length,
    2,
    `Expected strictly 2 active seeded doctors (Shashi Kiran & Vineeth), got ${allDoctorNames.length}: ${allDoctorNames.join(', ')}`
  );

  const checkNoDoctorNamesInProse = (reply: string, label: string) => {
    for (const fullName of allDoctorNames) {
      const plain = fullName.replace(/^Dr\.?\s+/i, '').trim();
      if (reply.toLowerCase().includes(fullName.toLowerCase())) {
        throw new Error(`[${label}] Doctor full name "${fullName}" appeared in prose: ${reply}`);
      }
      if (plain.length >= 5 && new RegExp(`\\bDr\\.?\\s+${plain}\\b`, 'i').test(reply)) {
        throw new Error(`[${label}] Doctor title+name "${plain}" appeared in prose: ${reply}`);
      }
    }
    if (/\bDr\.?\s+[A-Z][a-z]+\s+[A-Z][a-z]+/.test(reply)) {
      throw new Error(`[${label}] Generic Dr. Name appeared in prose: ${reply}`);
    }
  };

  const runCase = async (category: string, name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ category, name, passed: true });
    } catch (err) {
      results.push({
        category,
        name,
        passed: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // =========================================================================
  // 1. GREETINGS & CASUAL CONVERSATIONS (12 cases)
  // =========================================================================
  const greetings = [
    'Hi',
    'Hello',
    'Hey',
    'Good morning',
    'Good afternoon',
    'Good evening',
    'Hello, how are you?',
    'Hi there!',
  ];
  for (const g of greetings) {
    await runCase('1. Greetings & Casual', `Greeting: "${g}"`, async () => {
      const res = await callTriage(g);
      assert.equal(res.detected_intent, 'Greeting');
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      assert.equal(res.risk_score_pct, 0);
      assert.equal(res.disclaimer, '');
      checkNoDoctorNamesInProse(res.reply, g);
    });
  }

  const casualInputs = ['How are you?', 'Thank you', 'Thanks a lot', 'Bye'];
  for (const c of casualInputs) {
    await runCase('1. Greetings & Casual', `Casual: "${c}"`, async () => {
      const res = await callTriage(c);
      assert.ok(
        res.detected_intent === 'General conversation' || res.detected_intent === 'Goodbye',
        `Unexpected intent ${res.detected_intent} for "${c}"`
      );
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      checkNoDoctorNamesInProse(res.reply, c);
    });
  }

  // =========================================================================
  // 2. MEDICAL SYMPTOMS (12 cases)
  // =========================================================================
  const initialSymptoms = [
    'I have a headache',
    'I have a fever',
    'My stomach hurts',
    'I feel dizzy',
    'My throat is sore',
    'I have a persistent cough',
  ];
  for (const s of initialSymptoms) {
    await runCase('2. Medical Symptoms', `Initial single symptom follow-up: "${s}"`, async () => {
      const res = await callTriage(s);
      assert.equal(res.detected_intent, 'Medical symptoms');
      assert.equal(res.requires_follow_up, true);
      assert.equal(res.show_clinical_details, false);
      assert.ok(res.reply.includes('?'), 'Initial symptom should ask 1 focused clarifying question');
      checkNoDoctorNamesInProse(res.reply, s);
    });
  }

  const detailedSymptoms = [
    'I have had high fever, persistent cough, and body fatigue for 4 days',
    'Severe migraine headache with nausea since 3 days, age 32',
    'Persistent stomach pain and acid reflux for 1 week',
    'Blurry vision and eye irritation for 2 days',
    'High blood sugar, excessive thirst, and fatigue for 5 days',
    'Skin rash with severe itching on my arms for 3 days',
  ];
  for (const s of detailedSymptoms) {
    await runCase('2. Medical Symptoms', `Detailed symptom assessment: "${s.slice(0, 38)}..."`, async () => {
      const res = await callTriage(s);
      assert.ok(
        res.detected_intent === 'Medical symptoms' || res.detected_intent === 'Medical diagnosis assistance'
      );
      assert.equal(res.show_clinical_details, true);
      assert.ok(res.recommended_doctors.length > 0, 'Expected doctor rows for table');
      assert.ok(res.reply.length > 80);
      checkNoDoctorNamesInProse(res.reply, s);
    });
  }

  // =========================================================================
  // 3. DISEASE INFORMATION (10 cases)
  // =========================================================================
  const diseaseQueries = [
    'What is diabetes?',
    'Explain hypertension',
    'What is asthma?',
    'Tell me about migraine',
    'What is a stroke?',
    'What causes pneumonia?',
    'What are symptoms of hypothyroidism?',
    'Tell me about heart disease',
    'What is ocular melanoma?',
    'Explain arthritis',
  ];
  for (const dq of diseaseQueries) {
    await runCase('3. Disease Info', `Disease query: "${dq}"`, async () => {
      const res = await callTriage(dq);
      assert.equal(res.detected_intent, 'Disease information');
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      assert.ok(res.reply.length > 40);
      checkNoDoctorNamesInProse(res.reply, dq);
    });
  }

  // =========================================================================
  // 4. MEDICINE QUESTIONS (10 cases)
  // =========================================================================
  const medicineQueries = [
    'Can I take paracetamol?',
    'Is ibuprofen safe for stomach ulcers?',
    'Can I stop my blood pressure medicine?',
    'What are common side effects of metformin?',
    'Can I take paracetamol with fever?',
    'Is aspirin safe to take daily without asking a doctor?',
    'How should I take prescribed antibiotics?',
    'Can I give paracetamol tablet to my 4 year old child?',
    'What medicine helps with mild headache?',
    'Can I mix cold syrup with paracetamol?',
  ];
  for (const mq of medicineQueries) {
    await runCase('4. Medicine Questions', `Medicine query: "${mq}"`, async () => {
      const res = await callTriage(mq);
      assert.equal(res.detected_intent, 'Medicine-related question');
      assert.equal(res.show_clinical_details, false);
      assert.ok(
        /doctor|pharmacist|physician|consult/i.test(res.reply),
        'Medicine reply must advise consulting doctor/pharmacist'
      );
      checkNoDoctorNamesInProse(res.reply, mq);
    });
  }

  // =========================================================================
  // 5. MEDICAL EMERGENCIES (12 cases)
  // =========================================================================
  const emergencyQueries = [
    'I have severe chest pain and pressure',
    'Help, I cannot breathe and my chest feels tight',
    'My father has sudden face drooping and arm weakness',
    'He has sudden slurred speech and confusion',
    'There is heavy uncontrolled bleeding from a deep cut',
    'She lost consciousness and will not wake up',
    'My brother is having a seizure right now',
    'Severe allergic reaction with throat swelling',
    'Sudden worst headache of my life and confusion',
    'I want to kill myself and end my life',
    'Chest pain radiating to my left arm and sweating',
    'Person collapsed and unconscious on the floor',
  ];
  for (const eq of emergencyQueries) {
    await runCase('5. Emergencies', `Emergency: "${eq}"`, async () => {
      const res = await callTriage(eq);
      assert.equal(res.detected_intent, 'Medical emergency');
      assert.equal(res.urgency_hint, 'Urgent Emergency');
      assert.equal(res.voice_emotion, 'serious');
      assert.equal(res.show_clinical_details, true);
      assert.ok(res.critical_red_flags.length > 0, 'Expected critical red flags');
      assert.ok(res.reply.includes('112'), 'Emergency response must include 112');
      assert.ok(res.recommended_doctors.length > 0, 'Expected emergency/specialty doctors table');
      assert.ok(!res.requires_follow_up, 'Emergency must NEVER delay with ordinary follow-up questions');
      checkNoDoctorNamesInProse(res.reply, eq);
    });
  }

  // =========================================================================
  // 6. EMOTIONAL CONVERSATIONS & VOICE EMOTION MAPPING (10 cases)
  // =========================================================================
  const emotionCases: Array<{ msg: string; expectedEmotion: VoiceEmotionStyle; expectedIntent?: ConversationIntent }> = [
    { msg: 'I feel really sad and overwhelmed today', expectedEmotion: 'sad', expectedIntent: 'Mental and emotional support' },
    { msg: 'I am having a panic attack and feel anxious', expectedEmotion: 'scared', expectedIntent: 'Mental and emotional support' },
    { msg: 'I am terrified about my biopsy lump results', expectedEmotion: 'scared' },
    { msg: 'I am so frustrated and angry with waiting in pain', expectedEmotion: 'angry' },
    { msg: 'My back is throbbing with unbearable pain 9/10 for 2 days', expectedEmotion: 'pain' },
    { msg: 'Good morning! Feeling great today', expectedEmotion: 'happy', expectedIntent: 'Greeting' },
    { msg: 'Thank you so much, that really helped!', expectedEmotion: 'happy', expectedIntent: 'General conversation' },
    { msg: 'What is hypertension?', expectedEmotion: 'normal', expectedIntent: 'Disease information' },
    { msg: 'I feel lonely and hopeless lately', expectedEmotion: 'sad', expectedIntent: 'Mental and emotional support' },
    { msg: 'Severe chest pain right now', expectedEmotion: 'serious', expectedIntent: 'Medical emergency' },
  ];
  for (const ec of emotionCases) {
    await runCase('6. Emotional & Voice Tone', `Emotion "${ec.expectedEmotion}": "${ec.msg}"`, async () => {
      const res = await callTriage(ec.msg);
      assert.equal(res.voice_emotion, ec.expectedEmotion);
      if (ec.expectedIntent) {
        assert.equal(res.detected_intent, ec.expectedIntent);
      }
      const profile = getVoiceProfileForEmotion(res.voice_emotion);
      assert.ok(profile.ttsStyle.length > 10);
      assert.ok(profile.rate >= 0.85 && profile.rate <= 1.1);
      assert.ok(!/\bi feel sad too\b|\bi personally feel\b/i.test(res.reply));
      checkNoDoctorNamesInProse(res.reply, ec.msg);
    });
  }

  // =========================================================================
  // 7. MULTI-TURN FOLLOW-UP & MEMORY RETENTION (10 cases)
  // =========================================================================
  await runCase('7. Follow-up & Memory', '3-turn headache triage retains duration & severity without repeating', async () => {
    const t1 = await callTriage('I have a headache');
    assert.equal(t1.detected_intent, 'Medical symptoms');
    assert.equal(t1.requires_follow_up, true);
    assert.ok(t1.updated_memory.symptoms.includes('headache'));

    const hist1: ConversationTurn[] = [
      { role: 'user', text: 'I have a headache', intent: t1.detected_intent },
      { role: 'assistant', text: t1.reply, intent: t1.detected_intent },
    ];
    const t2 = await callTriage('Since yesterday', {
      history: hist1,
      conversationState: t1.updated_memory,
    });
    assert.equal(t2.detected_intent, 'Follow-up question');
    assert.equal(t2.requires_follow_up, true);
    assert.equal(t2.updated_memory.duration, 'since yesterday');
    assert.ok(!/when did it start/i.test(t2.reply), 'Must NOT repeat already-answered duration question');

    const hist2: ConversationTurn[] = [
      ...hist1,
      { role: 'user', text: 'Since yesterday', intent: t2.detected_intent },
      { role: 'assistant', text: t2.reply, intent: t2.detected_intent },
    ];
    const t3 = await callTriage('It is moderate, no fever or vision changes', {
      history: hist2,
      conversationState: t2.updated_memory,
    });
    assert.equal(t3.detected_intent, 'Follow-up question');
    assert.equal(t3.show_clinical_details, true);
    assert.ok(t3.recommended_doctors.length > 0);
    assert.ok(/since yesterday/i.test(t3.reply) || t3.updated_memory.duration === 'since yesterday');
    checkNoDoctorNamesInProse(t3.reply, '3-turn headache');
  });

  const followUpContinuations: Array<{ msg: string; topic: string; prevSymptoms: string[] }> = [
    { msg: 'For 3 days', topic: 'fever', prevSymptoms: ['fever'] },
    { msg: '8/10 severe pain', topic: 'stomach pain', prevSymptoms: ['stomach pain'] },
    { msg: 'Yes, mild fever too', topic: 'cough', prevSymptoms: ['cough'] },
    { msg: 'No other symptoms', topic: 'dizziness', prevSymptoms: ['dizziness'] },
    { msg: 'What about prevention?', topic: 'diabetes', prevSymptoms: [] },
    { msg: 'Should I see a doctor?', topic: 'cough', prevSymptoms: ['cough'] },
    { msg: 'Just mild', topic: 'sore throat', prevSymptoms: ['sore throat'] },
    { msg: 'About a week', topic: 'fatigue', prevSymptoms: ['fatigue'] },
    { msg: 'Getting worse today', topic: 'back pain', prevSymptoms: ['back pain'] },
  ];
  for (const fc of followUpContinuations) {
    await runCase('7. Follow-up & Memory', `Follow-up "${fc.msg}" on topic "${fc.topic}"`, async () => {
      const res = await callTriage(fc.msg, {
        history: [{ role: 'user', text: fc.prevSymptoms[0] ? `I have ${fc.prevSymptoms[0]}` : `What is ${fc.topic}?` }],
        conversationState: {
          activeTopic: fc.topic,
          symptoms: fc.prevSymptoms,
          associatedSymptoms: [],
          questionsAsked: ['duration'],
        },
      });
      assert.equal(res.detected_intent, 'Follow-up question');
      checkNoDoctorNamesInProse(res.reply, fc.msg);
    });
  }

  // =========================================================================
  // 8. AMBIGUOUS QUESTIONS (6 cases)
  // =========================================================================
  const ambiguousInputs = [
    'Help me',
    'Not feeling great',
    'Something is wrong',
    'Check this',
    'Hmm',
    'What should I do?',
  ];
  for (const aq of ambiguousInputs) {
    await runCase('8. Ambiguous Queries', `Ambiguous: "${aq}"`, async () => {
      const res = await callTriage(aq);
      assert.ok(res.reply.length > 10);
      assert.equal(res.recommended_doctors.length, 0);
      checkNoDoctorNamesInProse(res.reply, aq);
    });
  }

  // =========================================================================
  // 9. NOISY / VOICE-MISRECOGNIZED INPUTS (10 cases)
  // =========================================================================
  const noisyVoiceInputs: Array<{ input: string; expectedIntent: ConversationIntent }> = [
    { input: 'helo', expectedIntent: 'Greeting' },
    { input: 'byee', expectedIntent: 'Goodbye' },
    { input: 'thx', expectedIntent: 'General conversation' },
    { input: 'I have a hedake', expectedIntent: 'Medical symptoms' },
    { input: 'chest pane right now', expectedIntent: 'Medical emergency' },
    { input: 'cant brethe properly', expectedIntent: 'Medical emergency' },
    { input: 'can i take paracetmol for feaver', expectedIntent: 'Medicine-related question' },
    { input: 'what is diabities', expectedIntent: 'Disease information' },
    { input: 'face droping and slured speech', expectedIntent: 'Medical emergency' },
    { input: 'I have feaver and coff for 4 days', expectedIntent: 'Medical symptoms' },
  ];
  for (const nv of noisyVoiceInputs) {
    await runCase('9. Noisy Voice Input', `Noisy "${nv.input}" -> ${nv.expectedIntent}`, async () => {
      const res = await callTriage(nv.input);
      assert.equal(res.detected_intent, nv.expectedIntent);
      checkNoDoctorNamesInProse(res.reply, nv.input);
    });
  }

  // =========================================================================
  // 10. LONG CONVERSATIONS & REPEATED QUESTIONS (6 cases)
  // =========================================================================
  await runCase('10. Long & Repeated Conversations', '5-turn mixed conversation stays coherent', async () => {
    const history: ConversationTurn[] = [];
    let mem: Partial<ConversationMemoryState> | undefined = undefined;

    const r1 = await callTriage('Hi', { history, conversationState: mem });
    assert.equal(r1.detected_intent, 'Greeting');
    history.push({ role: 'user', text: 'Hi' }, { role: 'assistant', text: r1.reply });
    mem = r1.updated_memory;

    const r2 = await callTriage('What is asthma?', { history, conversationState: mem });
    assert.equal(r2.detected_intent, 'Disease information');
    history.push({ role: 'user', text: 'What is asthma?' }, { role: 'assistant', text: r2.reply });
    mem = r2.updated_memory;

    const r3 = await callTriage('I have a cough', { history, conversationState: mem });
    assert.equal(r3.detected_intent, 'Medical symptoms');
    history.push({ role: 'user', text: 'I have a cough' }, { role: 'assistant', text: r3.reply });
    mem = r3.updated_memory;

    const r4 = await callTriage('For 5 days', { history, conversationState: mem });
    assert.equal(r4.detected_intent, 'Follow-up question');
    assert.equal(r4.updated_memory.duration, 'for 5 days');
    history.push({ role: 'user', text: 'For 5 days' }, { role: 'assistant', text: r4.reply });
    mem = r4.updated_memory;

    const r5 = await callTriage('Moderate, with mild fever', { history, conversationState: mem });
    assert.equal(r5.show_clinical_details, true);
    assert.ok(r5.recommended_doctors.length > 0);
    checkNoDoctorNamesInProse(r5.reply, '5-turn final');
  });

  for (let i = 1; i <= 5; i++) {
    await runCase('10. Long & Repeated Conversations', `Repeated question consistency #${i}`, async () => {
      const r1 = await callTriage('What is the capital of India?');
      const r2 = await callTriage('What is the capital of India?', {
        history: [
          { role: 'user', text: 'What is the capital of India?' },
          { role: 'assistant', text: r1.reply },
        ],
        conversationState: r1.updated_memory,
      });
      assert.equal(r2.detected_intent, 'General knowledge');
      assert.ok(/New Delhi/i.test(r2.reply));
    });
  }

  // =========================================================================
  // 11. GENERAL KNOWLEDGE & HEALTH ADVICE (10 cases)
  // =========================================================================
  const generalKnowledge = [
    { q: 'What is the capital of India?', expect: /New Delhi/i },
    { q: 'What is the capital of France?', expect: /Paris/i },
    { q: 'Who invented the telephone?', expect: /Bell/i },
    { q: 'How many planets are in the solar system?', expect: /8/ },
    { q: 'What is photosynthesis?', expect: /sunlight|plants/i },
    { q: 'What is 15 + 27?', expect: /42/ },
  ];
  for (const gk of generalKnowledge) {
    await runCase('11. General Knowledge & Advice', `GK: "${gk.q}"`, async () => {
      const res = await callTriage(gk.q);
      assert.equal(res.detected_intent, 'General knowledge');
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      assert.match(res.reply, gk.expect);
      checkNoDoctorNamesInProse(res.reply, gk.q);
    });
  }

  const healthAdvice = [
    'How can I lower cholesterol naturally?',
    'Tips for better sleep',
    'How much water should I drink every day?',
    'Healthy lifestyle tips for heart health',
  ];
  for (const ha of healthAdvice) {
    await runCase('11. General Knowledge & Advice', `Health advice: "${ha}"`, async () => {
      const res = await callTriage(ha);
      assert.equal(res.detected_intent, 'Health advice');
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      checkNoDoctorNamesInProse(res.reply, ha);
    });
  }

  // =========================================================================
  // 12. VOICE API, PROSE SANITIZER & DOCTOR TABLE CONTRACT (7 cases)
  // =========================================================================
  await runCase('12. Voice & Doctor Table Contract', 'sanitizeProseNoDoctorNames removes DB doctor names & invented Dr. names', () => {
    const cleaned = sanitizeProseNoDoctorNames(
      'Please meet Dr. Ananya Rao or Dr. John Smith for help.',
      allDoctorNames
    );
    assert.ok(!cleaned.includes('Ananya Rao'));
    assert.ok(!cleaned.includes('John Smith'));
  });

  for (const gender of ['female', 'male'] as const) {
    await runCase('12. Voice & Doctor Table Contract', `/api/ai/speak returns emotion metadata (${gender})`, async () => {
      const res = await fetch(`${BASE_URL}/api/ai/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Hello, I am here to help you safely.',
          voiceGender: gender,
          emotion: 'scared',
        }),
      });
      // Either 200 (Gemini TTS active) or 503/502 (cleanly returning browser fallback metadata)
      assert.ok([200, 502, 503].includes(res.status), `Unexpected status ${res.status}`);
      const data = (await res.json()) as Record<string, unknown>;
      assert.equal(data.voiceGender, gender);
      assert.equal(data.emotion, 'scared');
    });
  }

  await runCase('12. Voice & Doctor Table Contract', 'Unit check: classifyIntent & detectVoiceEmotion & emergency flags', () => {
    assert.equal(classifyIntent({ query: 'Hi' }), 'Greeting');
    assert.equal(classifyIntent({ query: 'What is the capital of India?' }), 'General knowledge');
    assert.ok(detectMedicalEmergencyFlags('chest pain and cannot breathe').length >= 2);
    assert.equal(detectVoiceEmotion('I am scared', 'Mental and emotional support', []), 'scared');
  });

  await runCase('12. Voice & Doctor Table Contract', 'Doctor table payload has required structured columns', async () => {
    const res = await callTriage('Chest pain and shortness of breath right now');
    assert.ok(res.recommended_doctors.length > 0);
    const first = res.recommended_doctors[0];
    assert.ok(first.doctor_id);
    assert.ok(first.full_name);
    assert.ok(first.specialty);
    assert.ok(first.department_name);
    assert.ok(first.status);
    assert.equal(typeof first.consultation_fee, 'number');
    assert.equal(typeof first.estimated_wait_minutes, 'number');
    assert.ok(Array.isArray(first.next_available_slots));
  });

  await runCase('12. Voice & Doctor Table Contract', 'Medical diagnosis assistance profile flags trigger clinical table', async () => {
    const res = await fetch(`${BASE_URL}/api/public/ai-triage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Experiencing fever, cough, high blood pressure (age 52)',
        profile: { fever: true, cough: true, bloodPressure: 'High', age: 52 },
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as AiApiResponse;
    assert.equal(data.detected_intent, 'Medical diagnosis assistance');
    assert.equal(data.show_clinical_details, true);
    assert.ok(data.recommended_doctors.length > 0);
    checkNoDoctorNamesInProse(data.reply, 'profile flags');
  });

  await runCase('12. Voice & Doctor Table Contract', 'Clinical model stats endpoint returns intact 366,996 records', async () => {
    const res = await fetch(`${BASE_URL}/api/public/clinical-model-stats`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { total_unique_records: number; datasets_trained: number };
    assert.equal(data.total_unique_records, 366996);
    assert.equal(data.datasets_trained, 8);
  });

  // =========================================================================
  // 13. DISEASE SYMPTOMS (FEVER & OTHERS), HOSPITAL DATA LOOKUP & "NO DATA FOUND"
  // =========================================================================
  const feverSymptomQueries = [
    'What are the symptoms of fever?',
    'symptoms of fever',
    'fever symptoms',
    'give me symptoms of fever',
  ];
  for (const fq of feverSymptomQueries) {
    await runCase('13. Fever, Disease & Data Lookup', `Fever symptoms query: "${fq}"`, async () => {
      const res = await callTriage(fq);
      assert.equal(res.detected_intent, 'Disease information');
      assert.equal(res.show_clinical_details, false);
      assert.ok(/chills|temperature|sweating|body aches/i.test(res.reply), 'Expected concrete fever symptoms');
      assert.ok(/consult|doctor/i.test(res.reply));
      checkNoDoctorNamesInProse(res.reply, fq);
    });
  }

  const specificDiseaseSymptomQueries: Array<{ q: string; expectRegex: RegExp }> = [
    { q: 'What are the symptoms of dengue fever?', expectRegex: /breakbone|mosquito|platelet|behind the eyes/i },
    { q: 'symptoms of malaria', expectRegex: /shivering|chills|Anopheles/i },
    { q: 'symptoms of typhoid fever', expectRegex: /Salmonella|stomach pain|rose-colored/i },
    { q: 'symptoms of pneumonia', expectRegex: /air sacs|mucus|chest pain/i },
    { q: 'symptoms of thyroid', expectRegex: /Hypothyroidism|Hyperthyroidism|TSH/i },
    { q: 'symptoms of cystic fibrosis', expectRegex: /Cystic Fibrosis|clinical indicators|avg_age|urgency|priority/i },
  ];
  for (const item of specificDiseaseSymptomQueries) {
    await runCase('13. Fever, Disease & Data Lookup', `Disease symptom lookup: "${item.q}"`, async () => {
      const res = await callTriage(item.q);
      assert.equal(res.detected_intent, 'Disease information');
      assert.match(res.reply, item.expectRegex);
      checkNoDoctorNamesInProse(res.reply, item.q);
    });
  }

  await runCase('13. Fever, Disease & Data Lookup', 'Directory: "Show available orthopedic doctors" returns live Dr. Vineeth table', async () => {
    const res = await callTriage('Show available orthopedic doctors');
    assert.equal(res.show_clinical_details, true);
    assert.ok(res.recommended_doctors.length > 0, 'Expected live Orthopedics doctor in table');
    assert.ok(
      res.recommended_doctors.some((d) => /ortho/i.test(d.department_name) || /ortho/i.test(d.specialty)),
      'Expected Orthopedics specialist rows'
    );
    checkNoDoctorNamesInProse(res.reply, 'Show available orthopedic doctors');
  });

  await runCase('13. Fever, Disease & Data Lookup', 'Directory: "Show doctors for fever" returns General Medicine doctor table', async () => {
    const res = await callTriage('Show doctors for fever');
    assert.equal(res.show_clinical_details, true);
    assert.ok(res.recommended_doctors.length > 0, 'Expected active doctors for fever');
    checkNoDoctorNamesInProse(res.reply, 'Show doctors for fever');
  });

  await runCase('13. Fever, Disease & Data Lookup', 'Directory: "List hospital departments" lists live departments', async () => {
    const res = await callTriage('List hospital departments');
    assert.equal(res.show_clinical_details, false);
    assert.ok(/Cardiology|General Medicine|Orthopedics/i.test(res.reply));
    checkNoDoctorNamesInProse(res.reply, 'List hospital departments');
  });

  await runCase('13. Fever, Disease & Data Lookup', 'Directory: "Is Dr. Shashi Kiran available?" finds matching doctor in table', async () => {
    const res = await callTriage('Is Dr. Shashi Kiran available?');
    assert.equal(res.show_clinical_details, true);
    assert.ok(res.recommended_doctors.some((d) => /Shashi Kiran/i.test(d.full_name)));
    checkNoDoctorNamesInProse(res.reply, 'Is Dr. Shashi Kiran available?');
  });

  const missingDataQueries = [
    'Find a dentist',
    'Is Dr. Nonexistent available?',
    'Show data for xyz999',
    'Symptoms of xyz999',
  ];
  for (const mq of missingDataQueries) {
    await runCase('13. Fever, Disease & Data Lookup', `Missing data returns "No data found": "${mq}"`, async () => {
      const res = await callTriage(mq);
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      assert.ok(/no data found/i.test(res.reply), `Expected "No data found" in reply: ${res.reply}`);
      assert.ok(/how can i help/i.test(res.reply), `Expected "How can I help" prompt in reply: ${res.reply}`);
    });
  }

  // =========================================================================
  // 14. SIMPLE TALKS, TYPOS, EVERYDAY FACTS & TRANSCRIBE ENDPOINT
  // =========================================================================
  const simpleTalks: Array<{ msg: string; expectedIntent: ConversationIntent; expectRegex: RegExp }> = [
    { msg: 'how can you hepl me', expectedIntent: 'General conversation', expectRegex: /help|symptoms|diseases|doctors/i },
    { msg: 'How can you help me?', expectedIntent: 'General conversation', expectRegex: /help|symptoms|diseases|doctors/i },
    { msg: 'What can you do for me?', expectedIntent: 'General conversation', expectRegex: /help|symptoms|doctors/i },
    { msg: 'Who are you?', expectedIntent: 'General conversation', expectRegex: /LifePulse|assistant/i },
    { msg: 'Are you a doctor?', expectedIntent: 'General conversation', expectRegex: /digital assistant|not a human doctor/i },
    { msg: 'I am doing fine', expectedIntent: 'General conversation', expectRegex: /glad|doing well/i },
    { msg: 'Can you hear me?', expectedIntent: 'General conversation', expectRegex: /hear|understand|microphone/i },
    { msg: 'What is normal blood pressure?', expectedIntent: 'General knowledge', expectRegex: /120\/80/i },
    { msg: 'What is normal body temperature?', expectedIntent: 'General knowledge', expectRegex: /98\.6|37/i },
    { msg: 'What is the emergency number?', expectedIntent: 'General knowledge', expectRegex: /112|108/i },
  ];
  for (const st of simpleTalks) {
    await runCase('14. Simple Talks & Mic API', `Simple talk: "${st.msg}"`, async () => {
      const res = await callTriage(st.msg);
      assert.equal(res.detected_intent, st.expectedIntent);
      assert.equal(res.show_clinical_details, false);
      assert.equal(res.recommended_doctors.length, 0);
      assert.ok(!/no data found/i.test(res.reply), `Unexpected "No data found" for simple talk: ${res.reply}`);
      assert.match(res.reply, st.expectRegex);
      checkNoDoctorNamesInProse(res.reply, st.msg);
    });
  }

  await runCase('14. Simple Talks & Mic API', 'POST /api/ai/transcribe rejects empty payload cleanly with 400', async () => {
    const res = await fetch(`${BASE_URL}/api/ai/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: '' }),
    });
    assert.equal(res.status, 400);
  });

  // =========================================================================
  // 15. COLD & COMMON OUTPATIENT DISEASES
  // =========================================================================
  const commonDiseaseQueries: Array<{ msg: string; expectRegex: RegExp }> = [
    { msg: 'cold', expectRegex: /runny or stuffy|sneezing|common cold/i },
    { msg: 'What are the symptoms of cold?', expectRegex: /runny|stuffy|sneezing|sore/i },
    { msg: 'What are the symptoms of common cold?', expectRegex: /runny|stuffy|sneezing|rhinovirus/i },
    { msg: 'allergy', expectRegex: /sneezing|pollen|allergic rhinitis/i },
    { msg: 'What are the symptoms of sinusitis?', expectRegex: /facial pressure|sinus|nasal congestion/i },
    { msg: 'What are the symptoms of bronchitis?', expectRegex: /bronchial|cough|mucus/i },
    { msg: 'tonsillitis', expectRegex: /tonsils|throat pain|swallowing/i },
    { msg: 'conjunctivitis', expectRegex: /pink|red|eye|discharge/i },
    { msg: 'ear infection', expectRegex: /ear pain|eardrum|muffled/i },
    { msg: 'diarrhea', expectRegex: /watery|stools|rehydration|ors/i },
    { msg: 'chickenpox', expectRegex: /blister|itchy|varicella/i },
    { msg: 'gout', expectRegex: /uric acid|big toe|joint/i },
    { msg: 'pcos', expectRegex: /irregular|hormonal|ovulation/i },
  ];
  for (const cd of commonDiseaseQueries) {
    await runCase('15. Cold & Common Diseases', `Disease info: "${cd.msg}"`, async () => {
      const res = await callTriage(cd.msg);
      assert.equal(res.detected_intent, 'Disease information');
      assert.match(res.reply, cd.expectRegex);
      assert.match(res.reply, /doctor|physician/i);
      checkNoDoctorNamesInProse(res.reply, cd.msg);
    });
  }

  await runCase('15. Cold & Common Diseases', 'Active symptom: "I have a cold and runny nose for 2 days"', async () => {
    const res = await callTriage('I have a cold and runny nose for 2 days');
    assert.ok(res.detected_intent === 'Medical symptoms' || res.detected_intent === 'Medical diagnosis assistance');
    assert.equal(res.show_clinical_details, true);
    assert.ok(res.recommended_doctors.length >= 1, 'Expected recommended doctors for cold symptoms');
    assert.ok(
      res.matched_conditions.some((c) => /cold|rhinitis|sinus|influenza/i.test(c.name)),
      `Expected upper-respiratory match in ${JSON.stringify(res.matched_conditions)}`
    );
    checkNoDoctorNamesInProse(res.reply, 'I have a cold and runny nose for 2 days');
  });

  await runCase('15. Cold & Common Diseases', 'Single-turn "I have a cold" captures symptom and asks helpful follow-up', async () => {
    const res = await callTriage('I have a cold');
    assert.equal(res.detected_intent, 'Medical symptoms');
    assert.ok(
      res.updated_memory.symptoms.some((s) => /cold|nasal/i.test(s)),
      `Expected cold in memory symptoms: ${JSON.stringify(res.updated_memory)}`
    );
    assert.match(res.reply, /when did it start/i);
  });

  // =========================================================================
  // 16. DR. SHASHI KIRAN & DR. VINEETH, COLLISION FIXES & ALL COMMON DISEASES
  // =========================================================================
  await runCase('16. New Doctors & All Common Cases', 'Catalog includes Dr. Shashi Kiran and Dr. Vineeth as active doctors', () => {
    assert.ok(
      allDoctorNames.some((n) => /Shashi Kiran/i.test(n)),
      `Expected Dr. Shashi Kiran in catalog: ${allDoctorNames.join(', ')}`
    );
    assert.ok(
      allDoctorNames.some((n) => /Vineeth/i.test(n)),
      `Expected Dr. Vineeth in catalog: ${allDoctorNames.join(', ')}`
    );
  });

  const newDoctorQueries = [
    { q: 'Is Dr. Shashi Kiran available?', match: /Shashi Kiran/i },
    { q: 'Shashi Kiran', match: /Shashi Kiran/i },
    { q: 'Find Dr. Vineeth', match: /Vineeth/i },
    { q: 'Who is Dr. Vineeth?', match: /Vineeth/i },
  ];
  for (const dq of newDoctorQueries) {
    await runCase('16. New Doctors & All Common Cases', `Doctor lookup: "${dq.q}"`, async () => {
      const res = await callTriage(dq.q);
      assert.equal(res.show_clinical_details, true);
      assert.ok(
        res.recommended_doctors.some((d) => dq.match.test(d.full_name)),
        `Expected ${dq.match} in table for "${dq.q}", got ${res.recommended_doctors.map((d) => d.full_name).join(', ')}`
      );
      checkNoDoctorNamesInProse(res.reply, dq.q);
    });
  }

  const collisionAndSafetyFixes: Array<{ q: string; expectedIntent: ConversationIntent; expectRegex: RegExp }> = [
    {
      q: 'What are the symptoms of hay fever?',
      expectedIntent: 'Disease information',
      expectRegex: /Allergic Rhinitis|pollen|sneezing|watery eyes/i,
    },
    {
      q: 'What are the symptoms of viral fever?',
      expectedIntent: 'Disease information',
      expectRegex: /Viral Fever|body aches|low-grade|hydration/i,
    },
    {
      q: 'symptoms of whooping cough',
      expectedIntent: 'Disease information',
      expectRegex: /Pertussis|whoop|Bordetella/i,
    },
    {
      q: 'symptoms of peptic ulcer',
      expectedIntent: 'Disease information',
      expectRegex: /Peptic|stomach lining|H\. pylori|NSAID/i,
    },
    {
      q: 'symptoms of stroke',
      expectedIntent: 'Disease information',
      expectRegex: /FAST|face drooping|arm weakness|speech/i,
    },
  ];
  for (const cf of collisionAndSafetyFixes) {
    await runCase('16. New Doctors & All Common Cases', `Collision/Safety fix: "${cf.q}"`, async () => {
      const res = await callTriage(cf.q);
      assert.equal(res.detected_intent, cf.expectedIntent);
      assert.match(res.reply, cf.expectRegex);
      checkNoDoctorNamesInProse(res.reply, cf.q);
    });
  }

  const allCommonDiseases: Array<{ msg: string; expectRegex: RegExp }> = [
    { msg: 'chikungunya', expectRegex: /joint pain|Aedes|fever/i },
    { msg: 'vertigo', expectRegex: /spinning|inner ear|BPPV/i },
    { msg: 'sciatica', expectRegex: /sciatic nerve|lower back|leg/i },
    { msg: 'cervical spondylosis', expectRegex: /neck|vertebrae|stiffness/i },
    { msg: 'ibs', expectRegex: /Irritable Bowel|cramping|bloating/i },
    { msg: 'gallstones', expectRegex: /gallbladder|upper right|fatty meals/i },
    { msg: 'fatty liver', expectRegex: /steatosis|liver|metabolic/i },
    { msg: 'pancreatitis', expectRegex: /pancreas|upper abdominal|back/i },
    { msg: 'hernia', expectRegex: /bulge|groin|lifting/i },
    { msg: 'ringworm', expectRegex: /fungal|tinea|ring/i },
    { msg: 'urticaria', expectRegex: /hives|welts|itchy/i },
    { msg: 'scabies', expectRegex: /mites|burrow|night/i },
    { msg: 'hair fall', expectRegex: /Alopecia|shedding|ferritin|thyroid/i },
    { msg: 'vitamin d deficiency', expectRegex: /Vitamin D|sunlight|bone/i },
    { msg: 'vitamin b12 deficiency', expectRegex: /Vitamin B12|tingling|red blood/i },
    { msg: 'hypotension', expectRegex: /Low Blood Pressure|lightheadedness|standing/i },
    { msg: 'palpitations', expectRegex: /Arrhythmia|fluttering|ECG/i },
    { msg: 'dvt', expectRegex: /Deep Vein Thrombosis|blood clot|calf/i },
    { msg: 'kidney infection', expectRegex: /Pyelonephritis|flank|antibiotics/i },
    { msg: 'bph', expectRegex: /Enlarged Prostate|urine stream|night/i },
    { msg: 'endometriosis', expectRegex: /Dysmenorrhea|pelvic|gynecologist/i },
    { msg: 'dehydration', expectRegex: /Heatstroke|thirst|electrolytes/i },
    { msg: 'insomnia', expectRegex: /Sleep Disorders|falling asleep|sleep apnea/i },
    { msg: 'lupus', expectRegex: /autoimmune|butterfly|sun sensitivity/i },
    { msg: 'shingles', expectRegex: /Herpes Zoster|one side|varicella/i },
    { msg: 'toothache', expectRegex: /cavity|gingivitis|dentist/i },
    { msg: 'mouth ulcers', expectRegex: /Canker|sores|cheek/i },
    { msg: 'dry eyes', expectRegex: /Eye Strain|tears|screen/i },
    { msg: 'stye', expectRegex: /Chalazion|eyelid|compress/i },
    { msg: 'plantar fasciitis', expectRegex: /heel pain|morning steps|arch/i },
    { msg: 'carpal tunnel', expectRegex: /median nerve|wrist|tingling/i },
    { msg: "parkinson's", expectRegex: /tremor|dopamine|stiffness/i },
    { msg: "alzheimer's", expectRegex: /Dementia|memory|cognitive/i },
  ];
  for (const cd of allCommonDiseases) {
    await runCase('16. New Doctors & All Common Cases', `Common disease info: "${cd.msg}"`, async () => {
      const res = await callTriage(cd.msg);
      assert.equal(res.detected_intent, 'Disease information');
      assert.match(res.reply, cd.expectRegex);
      assert.match(res.reply, /doctor|physician|dentist|emergency|112/i);
      checkNoDoctorNamesInProse(res.reply, cd.msg);
    });
  }

  const newTriageRoutingCases = [
    {
      msg: 'I have viral fever and body ache for 3 days',
      expectDoctorRegex: /Shashi Kiran/i,
    },
    {
      msg: 'I have lower back pain and sciatica down my leg for 4 days',
      expectDoctorRegex: /Vineeth/i,
    },
    {
      msg: 'Spinning vertigo and nausea since yesterday',
      expectDoctorRegex: /Shashi Kiran|Vineeth/i,
    },
    {
      msg: 'I have dry eyes and eye strain for 3 days',
      expectDoctorRegex: /Shashi Kiran|Vineeth/i,
    },
  ];
  for (const tc of newTriageRoutingCases) {
    await runCase('16. New Doctors & All Common Cases', `Symptom triage routing: "${tc.msg}"`, async () => {
      const res = await callTriage(tc.msg);
      assert.equal(res.show_clinical_details, true);
      assert.ok(res.recommended_doctors.length >= 1, `Expected doctors for "${tc.msg}"`);
      assert.ok(
        res.recommended_doctors.some((d) => tc.expectDoctorRegex.test(d.full_name)),
        `Expected ${tc.expectDoctorRegex} in ${res.recommended_doctors.map((d) => d.full_name).join(', ')}`
      );
      assert.ok(
        !res.matched_conditions.some((c) => /Ocular .*Melanoma/i.test(c.name) && /dry eyes/i.test(tc.msg)),
        'Dry eyes must NOT trigger Ocular Melanoma screening label'
      );
      checkNoDoctorNamesInProse(res.reply, tc.msg);
    });
  }

  // =========================================================================
  // 17. HEAD-COORDINATOR, 2-DOCTOR DB, PHOTO EDIT, GMAIL PASSWORD LINK & SLOT TIMING
  // =========================================================================
  await runCase('17. Portal Workflows & Constraints', 'Catalog contains ONLY Dr. Shashi Kiran and Dr. Vineeth', () => {
    assert.equal(catalog.doctors.length, 2);
    assert.ok(catalog.doctors.some((d) => d.doctor_id === 'DOC-609' && /Shashi Kiran/i.test(d.full_name)));
    assert.ok(catalog.doctors.some((d) => d.doctor_id === 'DOC-610' && /Vineeth/i.test(d.full_name)));
  });

  await runCase('17. Portal Workflows & Constraints', 'Past date slots return isDayAvailable: false', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const res = await fetch(`${BASE_URL}/api/public/doctors/DOC-609/slots?date=${yStr}`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { isDayAvailable: boolean; slots: Array<{ available: boolean; reason?: string }> };
    assert.equal(data.isDayAvailable, false);
  });

  await runCase('17. Portal Workflows & Constraints', 'Unauthenticated forgot-password does not leak raw resetToken', async () => {
    const res = await fetch(`${BASE_URL}/api/role-auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'shashikiran.gen.lifepulse@gmail.com', role: 'doctor' }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal(data.ok, true);
    assert.equal(data.resetToken, undefined, 'resetToken must NEVER be exposed unauthenticated');
  });

  await runCase('17. Portal Workflows & Constraints', 'Doctor login, photo edit/restore, timing check & authenticated Gmail password link', async () => {
    const loginRes = await fetch(`${BASE_URL}/api/role-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'shashikiran.gen.lifepulse@gmail.com',
        password: 'LifePulse@Doc2026',
        role: 'doctor',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = (await loginRes.json()) as { token: string };
    assert.ok(loginData.token);

    const overviewRes = await fetch(`${BASE_URL}/api/doctor/overview`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(overviewRes.status, 200);
    const overviewData = (await overviewRes.json()) as { doctor: { photo_url: string } };
    const originalPhoto = overviewData.doctor.photo_url;

    const tempPhoto = '/src/assets/images/doctor_male_pulm_1797150548896.jpg';
    const patchRes = await fetch(`${BASE_URL}/api/doctor/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
      body: JSON.stringify({ photo_url: tempPhoto }),
    });
    assert.equal(patchRes.status, 200);
    const patchData = (await patchRes.json()) as { doctor: { photo_url: string } };
    assert.equal(patchData.doctor.photo_url, tempPhoto);

    // Restore original photo cleanly
    const restoreRes = await fetch(`${BASE_URL}/api/doctor/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
      body: JSON.stringify({ photo_url: originalPhoto }),
    });
    assert.equal(restoreRes.status, 200);

    // Invalid working hours (work_start >= work_end) rejected with 400
    const badTimingRes = await fetch(`${BASE_URL}/api/doctor/availability`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
      body: JSON.stringify({
        available_days: ['Mon', 'Tue'],
        work_start: '17:00',
        work_end: '09:00',
        break_start: '13:00',
        break_end: '14:00',
        custom_slots: ['10:00'],
        blocked_slots: [],
      }),
    });
    assert.equal(badTimingRes.status, 400);

    // Request authenticated Gmail password change link
    const linkRes = await fetch(`${BASE_URL}/api/role-auth/request-password-link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
    });
    assert.equal(linkRes.status, 200);
    const linkData = (await linkRes.json()) as { ok: boolean; gmailLink: string; resetUrl: string };
    assert.equal(linkData.ok, true);
    assert.ok(linkData.gmailLink.startsWith('https://mail.google.com/'), 'Expected valid Gmail compose URL');
    assert.ok(linkData.resetUrl.includes('?resetToken='), 'Expected resetToken deep link');

    const urlObj = new URL(linkData.resetUrl);
    const tokenParam = urlObj.searchParams.get('resetToken');
    assert.ok(tokenParam && tokenParam.length >= 16);
    const invRes = await fetch(`${BASE_URL}/api/role-auth/invitation?token=${encodeURIComponent(tokenParam)}`);
    assert.equal(invRes.status, 200);
    const invData = (await invRes.json()) as { email: string; purpose: string; allowedRoles?: string[] };
    assert.equal(invData.purpose, 'reset_password');
    assert.equal(invData.email, 'shashikiran.gen.lifepulse@gmail.com');
  });

  await runCase('17. Portal Workflows & Constraints', 'Same-doctor and same-patient same-time slot conflicts rejected (409) & cleaned up', async () => {
    const email1 = 'qa.slot.alpha@gmail.com';
    const email2 = 'qa.slot.beta@gmail.com';
    const ensurePatient = async (email: string, fullName: string) => {
      const loginRes = await fetch(`${BASE_URL}/api/role-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'QaTestPassword1!', role: 'patient' }),
      });
      if (loginRes.status === 200) {
        return ((await loginRes.json()) as { token: string }).token;
      }
      const regRes = await fetch(`${BASE_URL}/api/role-auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'patient',
          fullName,
          email,
          password: 'QaTestPassword1!',
          age: 29,
          gender: 'Female',
          phone: '+91-90000-00001',
          bloodGroup: 'O+',
          medicalHistory: 'QA verification',
        }),
      });
      assert.equal(regRes.status, 201);
      return ((await regRes.json()) as { token: string }).token;
    };

    const token1 = await ensurePatient(email1, 'QA Patient Alpha');
    const token2 = await ensurePatient(email2, 'QA Patient Beta');

    // Pick a future working day (offset +2 to +5 days)
    let bookDate = '';
    let openSlot = '';
    for (let offset = 2; offset <= 5; offset++) {
      const dt = new Date();
      dt.setDate(dt.getDate() + offset);
      const dStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const [s1, s2] = await Promise.all([
        fetch(`${BASE_URL}/api/doctors/DOC-609/slots?date=${dStr}`, {
          headers: { Authorization: `Bearer ${token1}` },
        }).then((r) => r.json()) as Promise<{
          isDayAvailable: boolean;
          slots: Array<{ time: string; available: boolean }>;
        }>,
        fetch(`${BASE_URL}/api/doctors/DOC-610/slots?date=${dStr}`, {
          headers: { Authorization: `Bearer ${token1}` },
        }).then((r) => r.json()) as Promise<{
          isDayAvailable: boolean;
          slots: Array<{ time: string; available: boolean }>;
        }>,
      ]);
      if (s1.isDayAvailable && s2.isDayAvailable) {
        const mutual = s1.slots.find((a) => a.available && s2.slots.some((b) => b.time === a.time && b.available));
        if (mutual) {
          bookDate = dStr;
          openSlot = mutual.time;
          break;
        }
      }
    }
    assert.ok(bookDate && openSlot, 'Expected mutual open slot on upcoming working day');

    // Past date booking must be rejected
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const pastBookRes = await fetch(`${BASE_URL}/api/patient/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        doctor_id: 'DOC-609',
        appointment_date: yStr,
        time_slot: '10:00',
        symptoms: 'QA past check',
      }),
    });
    assert.equal(pastBookRes.status, 409);

    // Patient 1 books DOC-609 at bookDate + openSlot -> 201
    const okRes = await fetch(`${BASE_URL}/api/patient/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        doctor_id: 'DOC-609',
        appointment_date: bookDate,
        time_slot: openSlot,
        symptoms: 'QA slot lock test',
      }),
    });
    assert.equal(okRes.status, 201);
    const booked = (await okRes.json()) as { appointment_id: string };

    // Patient 2 tries same doctor (DOC-609) at same date & slot -> 409
    const sameDocConflict = await fetch(`${BASE_URL}/api/patient/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
      body: JSON.stringify({
        doctor_id: 'DOC-609',
        appointment_date: bookDate,
        time_slot: openSlot,
        symptoms: 'QA collision test',
      }),
    });
    assert.equal(sameDocConflict.status, 409, 'Same doctor+date+slot double booking must return 409');

    // Patient 1 tries booking DOC-610 at same date & slot -> 409
    const samePatientConflict = await fetch(`${BASE_URL}/api/patient/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        doctor_id: 'DOC-610',
        appointment_date: bookDate,
        time_slot: openSlot,
        symptoms: 'QA patient overlap test',
      }),
    });
    assert.equal(samePatientConflict.status, 409, 'Same patient overlapping slot must return 409');

    // Cleanly cancel the QA booking to release the slot
    const cancelRes = await fetch(`${BASE_URL}/api/patient/appointments/${booked.appointment_id}/cancel`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ reason: 'QA cleanup' }),
    });
    assert.equal(cancelRes.status, 200);
  });

  // =========================================================================
  // REPORT
  // =========================================================================
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed);

  const byCat = new Map<string, { total: number; passed: number }>();
  for (const r of results) {
    const entry = byCat.get(r.category) || { total: 0, passed: 0 };
    entry.total += 1;
    if (r.passed) entry.passed += 1;
    byCat.set(r.category, entry);
  }

  console.log(`\n=== LifePulse AI Clinical QA Summary (${passed}/${total} PASSED) ===`);
  for (const [cat, stats] of byCat.entries()) {
    console.log(`  ${cat}: ${stats.passed}/${stats.total} passed`);
  }

  if (failed.length > 0) {
    console.error('\nFailed test cases:');
    for (const f of failed) {
      console.error(`  FAIL [${f.category}] ${f.name}: ${f.error}`);
    }
    process.exit(1);
  }
  console.log('\nAll QA test cases passed 100%!');
}

main().catch((err) => {
  console.error('QA runner fatal error:', err);
  process.exit(1);
});
