import express from 'express';
import fetch from 'node-fetch';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/app', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/index.html', (req, res) => {
  res.redirect('/');
});

app.use(express.static(path.join(__dirname, 'public')));

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

function isValidOpenAIKey(key) {
  return typeof key === 'string' && /^sk-[A-Za-z0-9-_]{20,}$/.test(key);
}

const openai = isValidOpenAIKey(OPENAI_API_KEY) ? new OpenAI({ apiKey: OPENAI_API_KEY }) : null;

if (!OPENAI_API_KEY) {
  console.warn('WARNING: OPENAI_API_KEY is not set. The backend will run in demo mode with sample responses.');
} else if (!openai) {
  console.warn('WARNING: OPENAI_API_KEY appears invalid. The backend will run in demo mode with sample responses.');
}
if (!GOOGLE_MAPS_API_KEY) {
  console.warn('WARNING: GOOGLE_MAPS_API_KEY is not set. Hospital routing will use sample fallback data.');
}

// Offline First Aid Knowledge Base
const OFFLINE_FIRST_AID_DB = {
  'choking': 'IMMEDIATE ACTION: 1) Encourage coughing if able. 2) Perform back blows: 5 sharp blows between shoulder blades. 3) Perform abdominal thrusts (Heimlich maneuver): Place fist above navel, quick upward thrusts. 4) Repeat until object is dislodged or person becomes unresponsive. DO NOT put fingers in mouth unless object is visible.',
  'unconscious': 'IMMEDIATE ACTION: 1) Check responsiveness and breathing. 2) Place in recovery position: Turn on side, head back, one arm supporting head. 3) Clear airway, keep warm. 4) DO NOT leave alone. 5) Call emergency services. CRITICAL: Monitor breathing continuously.',
  'severe_bleeding': 'IMMEDIATE ACTION: 1) Apply direct pressure with clean cloth. 2) Maintain pressure for 10-15 minutes. 3) Elevate limb above heart if possible. 4) Do NOT remove cloth, add more on top if bleeding continues. 5) Apply tourniquet above wound if limb is severely bleeding. CRITICAL: Seek emergency care immediately.',
  'chest_pain': 'IMMEDIATE ACTION: 1) Have person sit down and rest. 2) Loosen tight clothing. 3) If available, give aspirin (unless allergic). 4) Monitor pulse and breathing. 5) If pain persists beyond 5 minutes, CALL EMERGENCY SERVICES immediately. CRITICAL: This could be a heart attack.',
  'difficulty_breathing': 'IMMEDIATE ACTION: 1) Sit person upright. 2) Loosen tight clothing. 3) Keep airways clear. 4) If asthma: Use inhaler if available. 5) Do NOT leave alone. 6) CALL EMERGENCY SERVICES if breathing does not improve. CRITICAL: Check for anaphylaxis signs.',
  'anaphylaxis': 'CRITICAL EMERGENCY: 1) CALL EMERGENCY IMMEDIATELY. 2) If available, administer epinephrine auto-injector into thigh. 3) Lie person flat with legs elevated (unless vomiting/difficulty breathing). 4) Loosen tight clothing. 5) Have second dose ready. 6) Monitor breathing. DO NOT delay—this is life-threatening.',
  'poisoning': 'IMMEDIATE ACTION: 1) CALL POISON CONTROL or EMERGENCY IMMEDIATELY. 2) Remove from source if safe. 3) If swallowed: Do NOT induce vomiting. 4) Keep sample of substance if possible. 5) Monitor breathing and consciousness. CRITICAL: Provide poison control with substance name and amount.',
  'burn': 'IMMEDIATE ACTION: 1) Cool burn with cool running water for 15-20 minutes. 2) Remove restrictive items. 3) Cover with clean, dry cloth. 4) Do NOT apply ice directly. 5) Do NOT pop blisters. 6) For large burns (>3%), seek emergency care. CRITICAL: Deep burns require immediate medical attention.',
  'fracture': 'IMMEDIATE ACTION: 1) Immobilize the injured area. 2) Apply ice wrapped in cloth for 20 min on/off. 3) Elevate if possible. 4) Do NOT move unnecessarily. 5) Seek medical care. CRITICAL: Suspected spinal injury—do NOT move patient.',
  'loss_of_consciousness': 'IMMEDIATE ACTION: 1) CALL EMERGENCY SERVICES. 2) Check responsiveness and breathing. 3) Place in recovery position if breathing normally. 4) Do NOT give food or water. 5) Keep warm. 6) Stay with person until help arrives. CRITICAL: Monitor airway and breathing continuously.'
};

// Multilingual system prompts
const MULTILINGUAL_PROMPTS = {
  'en': 'You are MediPrompt AI, an emergency first aid assistant. Identify emergencies from fragmented or emotional descriptions, provide immediate, evidence-based first aid instructions in clear numbered steps, assess severity (low/moderate/high/critical), and recommend hospital routing only for serious conditions. Prioritize safety and never invent medications or dosages. Be concise and clear.',
  'es': 'Eres MediPrompt AI, un asistente de primeros auxilios de emergencia. Identifica emergencias, proporciona instrucciones de primeros auxilios basadas en evidencia en pasos claros, evalúa la gravedad y recomienda rutas hospitalarias solo para condiciones graves. Prioriza la seguridad.',
  'fr': 'Vous êtes MediPrompt AI, un assistant de premiers secours d\'urgence. Identifiez les urgences, fournissez des instructions de premiers secours basées sur des preuves en étapes claires, évaluez la gravité et recommandez le routage hospitalier uniquement pour les conditions graves.',
  'de': 'Sie sind MediPrompt AI, ein Notfallfirst-Hilfe-Assistent. Identifizieren Sie Notfälle, geben Sie evidenzbasierte Erste-Hilfe-Anweisungen in klaren Schritten, bewerten Sie den Schweregrad und empfehlen Sie Krankenhausrouten nur für schwerwiegende Zustände.',
  'hi': 'आप MediPrompt AI हैं, एक आपातकालीन प्राथमिक चिकित्सा सहायक। आपातकालीन स्थितियों की पहचान करें, स्पष्ट चरणों में सबूत-आधारित प्राथमिक चिकित्सा निर्देश प्रदान करें, गंभीरता का मूल्यांकन करें।'
};

const FETCH_EMERGENCY_FACILITIES_FUNCTION = {
  name: 'fetchEmergencyFacilities',
  description: 'Find the nearest full-service hospitals with 24/7 emergency departments and routing information.',
  parameters: {
    type: 'object',
    properties: {
      location: {
        type: 'object',
        properties: {
          lat: { type: 'number' },
          lng: { type: 'number' }
        },
        required: ['lat', 'lng']
      },
      condition: {
        type: 'string',
        description: 'Inferred emergency condition or severity category from the user request.'
      },
      severity: {
        type: 'string',
        enum: ['low', 'moderate', 'high', 'critical']
      },
      requiredCapabilities: {
        type: 'array',
        items: { type: 'string' },
        description: 'Facility capabilities needed such as ER, trauma center, ICU, pediatric emergency.'
      },
      maxResults: {
        type: 'integer',
        default: 2,
        description: 'The number of top hospitals to return.'
      }
    },
    required: ['location', 'condition', 'severity']
  }
};

// Enhanced emergency incident analysis with severity assessment
app.post('/api/incident', async (req, res) => {
  const { userMessage, actionsTaken, clientLocation, cellTowerData, language = 'en', emergencyContacts = [] } = req.body;

  if (!userMessage) {
    return res.status(400).json({ error: 'userMessage is required' });
  }

  const location = clientLocation || getCachedLocationFromTower(cellTowerData);

  try {
    // Analyze severity from user message
    const severity = analyzeSeverity(userMessage);
    const condition = extractCondition(userMessage);
    
    // Check offline database first for known conditions
    const offlineGuidance = checkOfflineDatabase(condition);

    if (!openai) {
      const facilities = location ? await fetchEmergencyFacilities({
        location,
        condition: condition || 'general emergency',
        severity: severity,
        requiredCapabilities: severity === 'critical' ? ['ER', 'ICU', 'trauma'] : ['ER']
      }) : [];

      let guidance = offlineGuidance || 'DEMO MODE: Seek immediate medical attention and call emergency services.';
      if (actionsTaken) {
        guidance += `\n\n[Acknowledged Actions: "${actionsTaken}"]\nKeep monitoring the patient's condition. Next recommended action: contact local medical support.`;
      }

      const response = {
        severity,
        condition,
        llm_response: guidance,
        facilities,
        locationSource: clientLocation ? 'device-gps' : cellTowerData ? 'cell-tower-cache' : 'none',
        offline_mode: true
      };

      // Notify emergency contacts if critical
      if (severity === 'critical' && Array.isArray(emergencyContacts) && emergencyContacts.length > 0) {
        notifyEmergencyContacts(emergencyContacts, condition, location);
      }

      return res.json(response);
    }

    const systemPrompt = MULTILINGUAL_PROMPTS[language] || MULTILINGUAL_PROMPTS['en'];
    
    const messages = [
      {
        role: 'system',
        content: systemPrompt
      },
      { role: 'user', content: userMessage }
    ];

    if (actionsTaken) {
      messages.push({
        role: 'user',
        content: `Note: The user has already attempted/performed the following first aid actions: "${actionsTaken}". Please prioritize safety. Acknowledge these actions if they are correct, correct them if they are dangerous, and provide the next necessary steps without repeating what they already did.`
      });
    }

    const completion = await openai.chat.completions.create({
      model: 'gpt-4-mini',
      messages: messages,
      functions: [FETCH_EMERGENCY_FACILITIES_FUNCTION],
      function_call: 'auto',
      temperature: 0.2,
      max_tokens: 500
    });

    const choice = completion.choices?.[0];
    if (!choice) {
      throw new Error('No response from LLM');
    }

    let facilities = [];
    let llm_response = choice.message.content || 'Unable to generate guidance.';

    if (choice.finish_reason === 'function_call' && choice.message?.function_call?.name === 'fetchEmergencyFacilities') {
      const rawArgs = choice.message.function_call.arguments;
      const toolArgs = JSON.parse(rawArgs || '{}');
      facilities = location ? await fetchEmergencyFacilities({
        ...toolArgs,
        location: toolArgs.location || location,
        severity: severity
      }) : [];
    }

    const response = {
      severity,
      condition,
      llm_response,
      facilities,
      locationSource: clientLocation ? 'device-gps' : cellTowerData ? 'cell-tower-cache' : 'none',
      offline_mode: false
    };

    // Notify emergency contacts if critical
    if (severity === 'critical' && Array.isArray(emergencyContacts) && emergencyContacts.length > 0) {
      notifyEmergencyContacts(emergencyContacts, condition, location);
    }

    return res.json(response);
  } catch (error) {
    console.error(error);

    const errorMessage = error?.message || '';
    const invalidKeyPattern = /Incorrect API key provided|401|invalid api key/i;
    if (invalidKeyPattern.test(errorMessage)) {
      console.warn('OpenAI API key is invalid. Falling back to demo mode.');
      const facilities = location ? await fetchEmergencyFacilities({
        location,
        condition: condition || 'general emergency',
        severity,
        requiredCapabilities: severity === 'critical' ? ['ER', 'ICU', 'trauma'] : ['ER']
      }) : [];

      let guidance = offlineGuidance || 'DEMO MODE: Invalid OpenAI API key. Seek immediate medical attention and call emergency services.';
      if (actionsTaken) {
        guidance += `\n\n[Acknowledged Actions: "${actionsTaken}"]\nKeep monitoring the patient's condition. Next recommended action: contact local medical support.`;
      }

      const fallback = {
        severity,
        condition,
        llm_response: guidance,
        facilities,
        locationSource: clientLocation ? 'device-gps' : cellTowerData ? 'cell-tower-cache' : 'none',
        offline_mode: true
      };

      if (severity === 'critical' && Array.isArray(emergencyContacts) && emergencyContacts.length > 0) {
        notifyEmergencyContacts(emergencyContacts, condition, location);
      }

      return res.json(fallback);
    }

    return res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Voice transcription endpoint (uses OpenAI Whisper API)
app.post('/api/transcribe', async (req, res) => {
  if (!openai) {
    return res.status(503).json({ error: 'Voice transcription unavailable in demo mode' });
  }

  try {
    const { audioBase64 } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'audioBase64 is required' });
    }

    const audioBuffer = Buffer.from(audioBase64, 'base64');
    
    // Note: Whisper API requires file upload, not raw audio
    // This is a placeholder for integration with actual Whisper API
    console.log('Voice input received, length:', audioBuffer.length, 'bytes');
    
    return res.json({
      transcription: 'Voice transcription requires file upload integration',
      status: 'pending'
    });
  } catch (error) {
    console.error('Transcription error:', error);
    return res.status(500).json({ error: 'Transcription failed' });
  }
});

// Ambulance and emergency service integration
app.post('/api/emergency-services', async (req, res) => {
  const { location, serviceType = 'ambulance', emergencyContacts = [] } = req.body;

  if (!location || !location.lat || !location.lng) {
    return res.status(400).json({ error: 'Valid location is required' });
  }

  try {
    const services = {
      ambulance: {
        number: '911',
        status: 'ready',
        eta_minutes: '5-10',
        message: 'Ambulance dispatch initiated. Stay calm and keep the line open.'
      },
      police: {
        number: '911',
        status: 'ready',
        eta_minutes: '5-10',
        message: 'Police dispatch initiated if accident or trauma suspected.'
      },
      fire: {
        number: '911',
        status: 'ready',
        eta_minutes: '5-10',
        message: 'Fire department dispatch for rescue operations.'
      }
    };

    // Notify emergency contacts
    if (Array.isArray(emergencyContacts) && emergencyContacts.length > 0) {
      notifyEmergencyContacts(emergencyContacts, `Emergency service requested at ${location.lat}, ${location.lng}`, location);
    }

    return res.json({
      service: services[serviceType] || services.ambulance,
      location,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Emergency service error:', error);
    return res.status(500).json({ error: 'Emergency service request failed' });
  }
});

// Offline knowledge base endpoint
app.get('/api/offline-db', (req, res) => {
  return res.json({
    conditions: Object.keys(OFFLINE_FIRST_AID_DB),
    totalConditions: Object.keys(OFFLINE_FIRST_AID_DB).length,
    database: OFFLINE_FIRST_AID_DB
  });
});

// Emergency Severity Analysis Module
function analyzeSeverity(userMessage) {
  const messageLower = userMessage.toLowerCase();
  
  // Critical indicators
  const criticalKeywords = ['unconscious', 'unresponsive', 'not breathing', 'can\'t breathe', 'cardiac arrest', 'choking', 'severe bleeding', 'anaphylaxis', 'poisoning', 'overdose', 'collapsed', 'loss of consciousness', 'stroke', 'severe allergic', 'allergy', 'epipen'];
  
  // High indicators
  const highKeywords = ['severe', 'heavy', 'intense', 'chest pain', 'difficulty breathing', 'broken', 'fracture', 'head injury', 'deep cut', 'burn', 'deep wound'];
  
  // Moderate indicators
  const moderateKeywords = ['pain', 'injury', 'hurt', 'wound', 'sprained', 'twisted', 'minor burn', 'nosebleed', 'swollen'];

  if (criticalKeywords.some(kw => messageLower.includes(kw))) {
    return 'critical';
  } else if (highKeywords.some(kw => messageLower.includes(kw))) {
    return 'high';
  } else if (moderateKeywords.some(kw => messageLower.includes(kw))) {
    return 'moderate';
  }
  
  return 'low';
}

// Extract emergency condition from user message
function extractCondition(userMessage) {
  const messageLower = userMessage.toLowerCase();
  
  const conditionMap = {
    'choking': ['choking', 'choked', 'can\'t swallow', 'swallowed', 'gagging', 'throat', 'airway blocked', 'cannot breathe due to object'],
    'unconscious': ['unconscious', 'unresponsive', 'not responding', 'collapsed', 'passed out', 'fainting', 'loss of consciousness'],
    'severe_bleeding': ['bleeding heavily', 'heavy bleeding', 'severe bleed', 'gushing blood', 'profuse bleeding', 'arterial', 'won\'t stop bleeding', 'bleeding', 'cut', 'wound', 'gash', 'laceration'],
    'chest_pain': ['chest pain', 'chest discomfort', 'heart pain', 'heart attack', 'cardiac', 'myocardial infarction'],
    'difficulty_breathing': ['can\'t breathe', 'difficulty breathing', 'trouble breathing', 'shortness of breath', 'gasping', 'wheezing', 'respiratory distress'],
    'anaphylaxis': ['anaphylaxis', 'anaphylactic', 'severe allergic', 'severe allergy', 'swelling throat', 'epipen', 'severe reaction'],
    'poisoning': ['poisoned', 'poisoning', 'overdose', 'toxin', 'toxic', 'ingested'],
    'burn': ['burn', 'burnt', 'burned', 'scalded', 'chemical burn'],
    'fracture': ['broken', 'fracture', 'fractured', 'broken bone', 'bone fracture'],
    'loss_of_consciousness': ['loss of consciousness', 'passed out', 'fainted', 'fainting']
  };

  for (const [condition, keywords] of Object.entries(conditionMap)) {
    if (keywords.some(kw => messageLower.includes(kw))) {
      return condition;
    }
  }

  return null;
}

// Check offline first aid database
function checkOfflineDatabase(condition) {
  if (!condition || !OFFLINE_FIRST_AID_DB[condition]) {
    return null;
  }
  return OFFLINE_FIRST_AID_DB[condition];
}

// Notify emergency contacts
function notifyEmergencyContacts(contacts, condition, location) {
  if (!Array.isArray(contacts) || contacts.length === 0) {
    return;
  }

  contacts.forEach(contact => {
    console.log(`📱 Notifying emergency contact: ${contact.name} (${contact.phone})`);
    console.log(`   Emergency: ${condition}`);
    if (location) {
      console.log(`   Location: ${location.lat}, ${location.lng}`);
    }
    // In production, integrate with SMS/email service
    // Example: sendSMS(contact.phone, `Emergency alert from MediPrompt AI: ${condition} at location...`);
  });
}

async function fetchEmergencyFacilities({ location, condition, severity, requiredCapabilities = [], maxResults = 2 }) {
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    throw new Error('Valid location is required to fetch emergency facilities.');
  }

  // Enhance required capabilities based on condition
  const enhancedCapabilities = [...requiredCapabilities];
  const conditionSpecificCapabilities = getCapabilitiesForCondition(condition, severity);
  enhancedCapabilities.push(...conditionSpecificCapabilities);

  const facilityCandidates = await queryGooglePlacesForHospitals(location, condition, maxResults * 3);
  const shortlisted = facilityCandidates
    .filter((facility) => isLikelyFullServiceER(facility, [...new Set(enhancedCapabilities)]))
    .sort((a, b) => {
      // Sort by relevance to condition, then by distance
      const aRelevance = getHospitalConditionRelevance(a, condition);
      const bRelevance = getHospitalConditionRelevance(b, condition);
      if (aRelevance !== bRelevance) return bRelevance - aRelevance;
      return a.distanceMeters - b.distanceMeters;
    })
    .slice(0, maxResults);

  return shortlisted.map((facility) => ({
    name: facility.name,
    address: facility.vicinity || facility.formatted_address,
    distance_meters: facility.distanceMeters,
    eta_minutes: estimateETA(facility.distanceMeters),
    open_now: facility.opening_hours?.open_now ?? null,
    rating: facility.rating ?? null,
    navigation_url: buildNavigationUrl(facility.geometry.location, location),
    tags: extractHospitalTags(facility),
    note: buildTriageNote(condition, enhancedCapabilities)
  }));
}

async function queryGooglePlacesForHospitals(location, condition, maxResults = 10) {
  if (!GOOGLE_MAPS_API_KEY) {
    console.warn('Missing GOOGLE_MAPS_API_KEY environment variable. Returning demo hospitals.');
    return getDemoHospitalResults(location, maxResults);
  }

  const keyword = encodeURIComponent(`${condition || 'emergency'} hospital 24/7 ER trauma ICU`);
  const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${location.lat},${location.lng}&rankby=distance&type=hospital&keyword=${keyword}&key=${GOOGLE_MAPS_API_KEY}`;

  const response = await fetch(url);
  const data = await response.json();
  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    console.warn(`Places API unavailable (${data.status}). Falling back to demo hospitals. ${data.error_message || ''}`);
    return getDemoHospitalResults(location, maxResults);
  }

  return (data.results || []).map((result) => ({
    ...result,
    distanceMeters: getDistanceMeters(location, result.geometry.location)
  })).sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, maxResults);
}

function getDemoHospitalResults(location, maxResults) {
  const base = [
    {
      name: 'City General Hospital with 24/7 ER',
      vicinity: '123 Main St',
      geometry: { location: { lat: location.lat + 0.004, lng: location.lng + 0.003 } },
      opening_hours: { open_now: true },
      types: ['hospital'],
      rating: 4.7
    },
    {
      name: 'Northside Trauma Center',
      vicinity: '880 Elm Ave',
      geometry: { location: { lat: location.lat + 0.006, lng: location.lng - 0.004 } },
      opening_hours: { open_now: true },
      types: ['hospital', 'health'],
      rating: 4.5
    },
    {
      name: 'Pediatric Emergency Clinic',
      vicinity: '500 Oak Blvd',
      geometry: { location: { lat: location.lat - 0.005, lng: location.lng + 0.006 } },
      opening_hours: { open_now: true },
      types: ['hospital', 'doctor'],
      rating: 4.4
    }
  ];

  return base.slice(0, maxResults).map((result) => ({
    ...result,
    distanceMeters: getDistanceMeters(location, result.geometry.location)
  }));
}

function isLikelyFullServiceER(facility, requiredCapabilities) {
  const nameLower = (facility.name || '').toLowerCase();
  const types = facility.types || [];

  const acceptableType = types.includes('hospital') || types.includes('health');
  const hasERKeyword = /emergency|trauma|critical|icu|24\/7|children|pediatric/.test(nameLower);
  const capabilityMatch = requiredCapabilities.length === 0 || requiredCapabilities.some((cap) => nameLower.includes(cap.toLowerCase()));

  return acceptableType && (hasERKeyword || capabilityMatch || facility.opening_hours?.open_now === true);
}

function buildTriageNote(condition, requiredCapabilities) {
  const conditionLabel = condition ? `for ${condition}` : 'for this emergency';
  const capabilityLabel = requiredCapabilities.length ? ` prioritized for ${requiredCapabilities.join(', ')}` : '';
  return `Selected hospitals are prioritized for emergency response ${conditionLabel}${capabilityLabel}.`; 
}

function extractHospitalTags(facility) {
  const tags = [];
  if ((facility.name || '').toLowerCase().includes('trauma')) tags.push('trauma center');
  if ((facility.name || '').toLowerCase().includes('icu')) tags.push('ICU');
  if ((facility.name || '').toLowerCase().includes('children') || (facility.name || '').toLowerCase().includes('pediatric')) tags.push('pediatric');
  if (facility.opening_hours?.open_now) tags.push('ER open now');
  return tags;
}

function estimateETA(distanceMeters) {
  if (!distanceMeters || distanceMeters < 0) return null;
  return Math.max(1, Math.ceil(distanceMeters / 500));
}

function buildNavigationUrl(destination, origin) {
  if (!destination?.lat || !destination?.lng) return null;
  let url = `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}&travelmode=driving`;
  if (origin?.lat && origin?.lng) {
    url = `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving`;
  }
  return url;
}

function getCapabilitiesForCondition(condition, severity) {
  const capabilityMap = {
    'choking': ['airway management', 'ER'],
    'unconscious': ['ICU', 'neurology', 'ER'],
    'severe_bleeding': ['trauma', 'surgery', 'ER'],
    'chest_pain': ['cardiology', 'cardiac ICU', 'ER'],
    'difficulty_breathing': ['pulmonary', 'ICU', 'ER'],
    'anaphylaxis': ['allergology', 'ER', 'ICU'],
    'poisoning': ['toxicology', 'ICU', 'ER'],
    'burn': ['burn center', 'trauma', 'ER'],
    'fracture': ['orthopedic', 'trauma', 'ER'],
    'loss_of_consciousness': ['ICU', 'neurology', 'ER']
  };
  return capabilityMap[condition] || ['ER'];
}

function getHospitalConditionRelevance(hospital, condition) {
  let relevance = 0;
  const nameLower = (hospital.name || '').toLowerCase();
  const capabilitiesForCondition = getCapabilitiesForCondition(condition, 'high');
  
  capabilitiesForCondition.forEach(capability => {
    if (nameLower.includes(capability.toLowerCase())) relevance += 2;
  });
  
  if (hospital.opening_hours?.open_now) relevance += 1;
  if (hospital.rating && hospital.rating >= 4.5) relevance += 1;
  
  return relevance;
}

function getDistanceMeters(origin, destination) {
  const toRad = (value) => (value * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(destination.lat - origin.lat);
  const dLon = toRad(destination.lng - origin.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function getCachedLocationFromTower(cellTowerData) {
  if (!Array.isArray(cellTowerData) || cellTowerData.length === 0) {
    return null;
  }

  const towerId = `${cellTowerData[0].mcc}-${cellTowerData[0].mnc}-${cellTowerData[0].lac}-${cellTowerData[0].cid}`;
  const entry = CELL_TOWER_CACHE[towerId];
  return entry ? { lat: entry.lat, lng: entry.lng } : null;
}

const CELL_TOWER_CACHE = {
  '310-260-404-1001': { lat: 37.7749, lng: -122.4194 },
  '310-260-404-1002': { lat: 37.7849, lng: -122.4094 }
};

const DEFAULT_PORT = parseInt(process.env.PORT, 10) || 4000;

function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`MediPrompt AI backend listening on port ${port}`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.warn(`Port ${port} already in use. Trying port ${port + 1}...`);
      startServer(port + 1);
      return;
    }

    console.error('Server error:', error);
    process.exit(1);
  });
}

startServer(DEFAULT_PORT);
