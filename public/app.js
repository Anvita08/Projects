// DOM Elements
const incidentInput = document.getElementById('incidentInput');
const actionsInput = document.getElementById('actionsInput');
const submitButton = document.getElementById('submitButton');
const demoButton = document.getElementById('demoButton');
const voiceButton = document.getElementById('voiceButton');
const treatmentText = document.getElementById('treatmentText') || document.getElementById('firstAidText');
const hospitalList = document.getElementById('hospitalList');
const statusBadge = document.getElementById('statusBadge');
const locationFallback = document.getElementById('locationFallback');
const languageSelect = document.getElementById('languageSelect');
const severityIndicator = document.getElementById('severityIndicator');
const emergencyContactBtn = document.getElementById('emergencyContactBtn');
const emergencyContactList = document.getElementById('emergencyContactList');
const ambulanceBtn = document.getElementById('ambulanceBtn');
const callAmbulanceBtn = document.getElementById('callAmbulanceBtn');

// State
let emergencyContacts = JSON.parse(localStorage.getItem('emergencyContacts')) || [];
let currentLanguage = localStorage.getItem('language') || 'en';
let isListening = false;
let recognition = null;

// Initialize language
if (languageSelect) languageSelect.value = currentLanguage;

// Speech Recognition Setup
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onstart = () => {
    isListening = true;
    if (voiceButton) voiceButton.textContent = '🎤 Listening...';
  };
  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    if (incidentInput) incidentInput.value = transcript;
  };
  recognition.onend = () => {
    isListening = false;
    if (voiceButton) voiceButton.textContent = '🎤 Voice input';
  };
  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
    updateStatus(`Voice error: ${event.error}`, 'danger');
    isListening = false;
    if (voiceButton) voiceButton.textContent = '🎤 Voice input';
  };
}

const sampleIncidents = [
  'My child swallowed a button battery and is drooling heavily, refusing to eat.',
  'A person collapsed and is unresponsive after slipping on the floor.',
  'Someone has a deep cut on their arm and is bleeding heavily.',
  'My family member is having severe chest pain and difficulty breathing.',
  'Someone is choking on food and cannot cough or speak.'
];

// Event Listeners
submitButton?.addEventListener('click', handleSubmit);
demoButton?.addEventListener('click', handleSampleIncident);
voiceButton?.addEventListener('click', handleVoiceInput);
languageSelect?.addEventListener('change', (e) => {
  currentLanguage = e.target.value;
  localStorage.setItem('language', currentLanguage);
  updateStatus(`Language changed to ${currentLanguage.toUpperCase()}`, 'success');
});
emergencyContactBtn?.addEventListener('click', handleEmergencyContactForm);
ambulanceBtn?.addEventListener('click', handleAmbulanceRequest);
callAmbulanceBtn?.addEventListener('click', handleAmbulanceRequest);
// Remove login/logout flow for a single-page experience

// Load emergency contacts on page load
function loadEmergencyContacts() {
  if (!emergencyContactList) return;
  emergencyContactList.innerHTML = '';
  
  if (emergencyContacts.length === 0) {
    emergencyContactList.innerHTML = '<li class="empty-state">No emergency contacts registered. Add one now!</li>';
    return;
  }

  emergencyContacts.forEach((contact, index) => {
    const li = document.createElement('li');
    li.className = 'contact-item';
    li.innerHTML = `
      <div>
        <strong>${contact.name}</strong>
        <div>${contact.phone}</div>
      </div>
      <button class="delete-contact-btn" data-index="${index}">✕</button>
    `;
    emergencyContactList.appendChild(li);
  });

  document.querySelectorAll('.delete-contact-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      emergencyContacts.splice(index, 1);
      localStorage.setItem('emergencyContacts', JSON.stringify(emergencyContacts));
      loadEmergencyContacts();
    });
  });
}

function getOfflineIncidentResponse(clientLocation) {
  return {
    llm_response: `Unable to reach the backend API. Use these first-aid steps until the service is available:\n\n` +
      '1. Keep the patient calm and stable.\n' +
      '2. Control bleeding with direct pressure.\n' +
      '3. Keep airway clear and monitor breathing.\n' +
      '4. Call emergency services immediately if the situation is critical.',
    severity: 'moderate',
    facilities: [
      {
        name: 'Central City Hospital',
        address: '123 Main Street',
        eta_minutes: 9,
        open_now: true,
        tags: ['24/7 Emergency'],
        navigation_url: 'https://www.google.com/maps/search/?api=1&query=Central+City+Hospital'
      },
      {
        name: 'Northside Medical Center',
        address: '456 Elm Avenue',
        eta_minutes: 14,
        open_now: true,
        tags: ['Trauma Center'],
        navigation_url: 'https://www.google.com/maps/search/?api=1&query=Northside+Medical+Center'
      }
    ]
  };
}

async function handleSubmit() {
  const userMessage = incidentInput?.value?.trim();
  const actionsTaken = actionsInput?.value?.trim() || '';
  if (!userMessage) {
    updateStatus('Please describe the emergency before submitting.', 'danger');
    return;
  }

  updateStatus('Analyzing emergency and locating hospitals...', 'default');
  if (treatmentText) {
    treatmentText.value = 'Processing...';
  }

  const clientLocation = await getCurrentLocation();
  if (clientLocation) {
    locationFallback.textContent = 'Location source: GPS';
  } else {
    locationFallback.textContent = 'Location source: cell tower fallback';
  }

  try {
    const response = await fetch('/api/incident', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userMessage,
        actionsTaken,
        clientLocation,
        cellTowerData: clientLocation ? null : [{ mcc: '310', mnc: '260', lac: '404', cid: '1001' }],
        language: currentLanguage,
        emergencyContacts: emergencyContacts
      })
    });

    const responseText = await response.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (jsonErr) {
      console.warn('API returned non-JSON response:', responseText);
    }

    if (!response.ok || !data) {
      throw new Error(data?.error || 'Unable to fetch incident response');
    }

    renderResponse(data);
    updateSeverityIndicator(data.severity);
    updateStatus('Emergency guidance ready', 'success');
  } catch (error) {
    const fallbackData = getOfflineIncidentResponse(clientLocation);
    renderResponse(fallbackData);
    updateSeverityIndicator(fallbackData.severity);
    updateStatus('Offline demo mode: API unavailable', 'warning');
  }
}

function updateSeverityIndicator(severity) {
  if (!severityIndicator) return;
  
  const severityMap = {
    'critical': { color: '#ff4444', label: 'CRITICAL - IMMEDIATE ACTION REQUIRED' },
    'high': { color: '#ff9900', label: 'HIGH PRIORITY - Seek medical attention' },
    'moderate': { color: '#ffcc00', label: 'MODERATE - Monitor and seek care' },
    'low': { color: '#44dd44', label: 'LOW RISK - Observe and follow guidance' }
  };

  const info = severityMap[severity] || severityMap['low'];
  severityIndicator.style.backgroundColor = info.color;
  severityIndicator.style.color = severity === 'critical' || severity === 'high' ? '#fff' : '#000';
  severityIndicator.textContent = info.label;
}

async function handleVoiceInput() {
  if (!recognition) {
    updateStatus('Voice input not supported in this browser', 'danger');
    return;
  }

  if (isListening) {
    recognition.stop();
  } else {
    recognition.start();
  }
}

async function handleAmbulanceRequest() {
  const clientLocation = await getCurrentLocation();
  if (!clientLocation) {
    updateStatus('Location required for ambulance request', 'danger');
    return;
  }

  try {
    updateStatus('Requesting ambulance...', 'default');
    
    const response = await fetch('/api/emergency-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        location: clientLocation,
        serviceType: 'ambulance',
        emergencyContacts: emergencyContacts
      })
    });

    const data = await response.json();
    updateStatus(`AMBULANCE DISPATCHED: ${data.service.number} | ETA: ${data.service.eta_minutes}`, 'success');
    alert(`🚑 AMBULANCE DISPATCHED\n\nCall: ${data.service.number}\nETA: ${data.service.eta_minutes}\n\nEmergency contacts have been notified.`);
  } catch (error) {
    updateStatus('Ambulance request failed', 'danger');
  }
}

function handleEmergencyContactForm() {
  const name = prompt('Enter contact name:');
  if (!name) return;

  const phone = prompt('Enter phone number:');
  if (!phone) return;

  emergencyContacts.push({ name, phone });
  localStorage.setItem('emergencyContacts', JSON.stringify(emergencyContacts));
  loadEmergencyContacts();
  updateStatus(`Added emergency contact: ${name}`, 'success');
}

async function getIPLocation() {
  try {
    const res = await fetch('https://ipapi.co/json/');
    const data = await res.json();
    if (data.latitude && data.longitude) {
      console.log('IP Geolocation resolved:', data.latitude, data.longitude);
      return { lat: data.latitude, lng: data.longitude };
    }
  } catch (e) {
    console.error('IP Geolocation failed:', e);
  }
  return null;
}

async function getCurrentLocation() {
  if (!navigator.geolocation) {
    return await getIPLocation();
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      async () => {
        console.warn('Browser GPS geolocation failed or was denied. Falling back to IP-based location.');
        const ipLoc = await getIPLocation();
        resolve(ipLoc);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 10000 }
    );
  });
}

function renderResponse(data) {
  if (treatmentText) {
    treatmentText.value = data.llm_response || 'MediPrompt AI could not generate emergency treatment guidance.';
  }

  if (!Array.isArray(data.facilities) || data.facilities.length === 0) {
    hospitalList.innerHTML = '<li class="empty-state">No nearby emergency hospitals were found.</li>';
    return;
  }

  hospitalList.innerHTML = data.facilities.map((hospital) => `
    <li class="hospital-card">
      <strong>${hospital.name}</strong>
      <div>${hospital.address}</div>
      <div>${hospital.eta_minutes} min away · ${hospital.open_now ? 'ER open now' : 'Check availability'}</div>
      <div>${hospital.tags?.join(' · ') || 'Emergency capable hospital'}</div>
      <a href="${hospital.navigation_url}" target="_blank" rel="noreferrer">Start Navigation</a>
    </li>
  `).join('');
}

function updateStatus(message, state) {
  statusBadge.textContent = message;
  statusBadge.style.background = state === 'danger' ? 'rgba(251, 113, 133, 0.18)' : state === 'success' ? 'rgba(52, 211, 153, 0.16)' : 'rgba(56, 189, 248, 0.12)';
  statusBadge.style.color = state === 'danger' ? '#fecaca' : state === 'success' ? '#a7f3d0' : '#38bdf8';
}

function handleSampleIncident() {
  const index = Math.floor(Math.random() * sampleIncidents.length);
  if (incidentInput) incidentInput.value = sampleIncidents[index];
  incidentInput?.focus();
}

// Initialize
loadEmergencyContacts();
