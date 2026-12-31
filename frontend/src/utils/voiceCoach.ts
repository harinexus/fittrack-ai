import { fetchRegionalTtsAudio } from '../api/workouts'

export type VoiceCommandAction =
  | 'start'
  | 'pause'
  | 'resume'
  | 'finish'
  | 'cancel'
  | 'select_squat'
  | 'select_pushup'

const LOCALIZED_CUES: Record<string, Record<string, string>> = {
  'en-IN': {
    good_posture: 'Good posture.',
    go_lower: 'Go a little lower.',
    keep_back_straight: 'Keep your back straight.',
    maintain_alignment: 'Maintain proper alignment.',
    complete_movement: 'Complete the movement.',
    low_visibility: 'Step into full camera view.',
    session_started: 'Workout started. Keep steady form.',
    session_paused: 'Workout paused.',
    session_resumed: 'Workout resumed.',
    session_completed: 'Workout completed. Great effort!',
    language_selected: 'English voice coaching enabled.',
    camera_required: 'Please enable your camera before starting.',
    squat_selected: 'Squats selected.',
    pushup_selected: 'Push-ups selected.',
  },
  'ta-IN': {
    good_posture: 'நல்ல நிலை. தொடருங்கள்.',
    go_lower: 'இன்னும் சிறிது கீழே இறங்குங்கள்.',
    keep_back_straight: 'உங்கள் முதுகை நேராக வைத்திருங்கள்.',
    maintain_alignment: 'உடலை நேர்கோட்டில் வைத்திருங்கள்.',
    complete_movement: 'அசைவை முழுமையாக முடியுங்கள்.',
    low_visibility: 'முழு உடலும் கேமராவில் தெரியும்படி நில்லுங்கள்.',
    session_started: 'பயிற்சி தொடங்கியது.',
    session_paused: 'பயிற்சி இடைநிறுத்தப்பட்டது.',
    session_resumed: 'பயிற்சி மீண்டும் தொடங்கியது.',
    session_completed: 'பயிற்சி முடிந்தது. நன்று!',
    language_selected: 'தமிழ் குரல் பயிற்சி தயார்.',
    camera_required: 'தொடங்கும் முன் கேமராவை இயக்கவும்.',
    squat_selected: 'ஸ்குவாட் பயிற்சி தேர்ந்தெடுக்கப்பட்டது.',
    pushup_selected: 'புஷ் அப் பயிற்சி தேர்ந்தெடுக்கப்பட்டது.',
  },
  'hi-IN': {
    good_posture: 'बहुत बढ़िया मुद्रा।',
    go_lower: 'थोड़ा और नीचे जाएं।',
    keep_back_straight: 'अपनी पीठ सीधी रखें।',
    maintain_alignment: 'शरीर को सीधी रेखा में रखें।',
    complete_movement: 'पूरा मूवमेंट पूरा करें।',
    low_visibility: 'कैमरे में पूरा शरीर दिखाएं।',
    session_started: 'वर्कआउट शुरू हो गया है।',
    session_paused: 'वर्कआउट रोका गया।',
    session_resumed: 'वर्कआउट फिर से शुरू।',
    session_completed: 'वर्कआउट पूरा हुआ। बहुत अच्छा!',
    language_selected: 'हिन्दी वॉइस कोचिंग तैयार है।',
    camera_required: 'शुरू करने से पहले कैमरा चालू करें।',
    squat_selected: 'स्क्वाट चुना गया।',
    pushup_selected: 'पुश अप चुना गया।',
  },
  'te-IN': {
    good_posture: 'మంచి భంగిమ. కొనసాగించండి.',
    go_lower: 'కొంచెం కిందకు వెళ్ళండి.',
    keep_back_straight: 'మీ వీపును నిటారుగా ఉంచండి.',
    maintain_alignment: 'శరీరాన్ని సరైన వరుసలో ఉంచండి.',
    complete_movement: 'కదలికను పూర్తిగా చేయండి.',
    low_visibility: 'కెమెరాలో పూర్తి శరీరం కనిపించేలా నిలబడండి.',
    session_started: 'వ్యాయామం ప్రారంభమైంది.',
    session_paused: 'వ్యాయామం ఆపబడింది.',
    session_resumed: 'వ్యాయామం మళ్ళీ ప్రారంభమైంది.',
    session_completed: 'వ్యాయామం పూర్తయింది!',
    language_selected: 'తెలుగు వాయిస్ కోచింగ్ సిద్ధంగా ఉంది.',
    camera_required: 'ప్రారంభించే ముందు కెమెరాను ఆన్ చేయండి.',
    squat_selected: 'స్క్వాట్ ఎంచుకోబడింది.',
    pushup_selected: 'పుష్ అప్ ఎంచుకోబడింది.',
  },
  'kn-IN': {
    good_posture: 'ಉತ್ತಮ ಭಂಗಿ. ಮುಂದುವರಿಸಿ.',
    go_lower: 'ಸ್ವಲ್ಪ ಕೆಳಗೆ ಹೋಗಿ.',
    keep_back_straight: 'ನಿಮ್ಮ ಬೆನ್ನನ್ನು ನೇರವಾಗಿಡಿ.',
    maintain_alignment: 'ದೇಹವನ್ನು ನೇರ ಸಾಲಿನಲ್ಲಿಡಿ.',
    complete_movement: 'ಚಲನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.',
    low_visibility: 'ಕ್ಯಾಮೆರಾದಲ್ಲಿ ಪೂರ್ಣ ದೇಹ ಕಾಣುವಂತೆ ನಿಲ್ಲಿ.',
    session_started: 'ವ್ಯಾಯಾಮ ಪ್ರಾರಂಭವಾಗಿದೆ.',
    session_paused: 'ವ್ಯಾಯಾಮ ವಿರಾಮದಲ್ಲಿದೆ.',
    session_resumed: 'ವ್ಯಾಯಾಮ ಪುನರಾರಂಭವಾಗಿದೆ.',
    session_completed: 'ವ್ಯಾಯಾಮ ಪೂರ್ಣಗೊಂಡಿದೆ!',
    language_selected: 'ಕನ್ನಡ ಧ್ವನಿ ತರಬೇತಿ ಸಿದ್ಧವಾಗಿದೆ.',
    camera_required: 'ಪ್ರಾರಂಭಿಸುವ ಮೊದಲು ಕ್ಯಾಮೆರಾ ಆನ್ ಮಾಡಿ.',
    squat_selected: 'ಸ್ಕ್ವಾಟ್ ಆಯ್ಕೆಮಾಡಲಾಗಿದೆ.',
    pushup_selected: 'ಪುಶ್ ಅಪ್ ಆಯ್ಕೆಮಾಡಲಾಗಿದೆ.',
  },
  'ml-IN': {
    good_posture: 'നല്ല നില. തുടരുക.',
    go_lower: 'കുറച്ചുകൂടി താഴേക്ക് പോകുക.',
    keep_back_straight: 'നിങ്ങളുടെ നട്ടെല്ല് നേരെ വയ്ക്കുക.',
    maintain_alignment: 'ശരീരം നേർരേഖയിൽ നിലനിർത്തുക.',
    complete_movement: 'ചലനം പൂർത്തിയാക്കുക.',
    low_visibility: 'ക്യാമറയിൽ മുഴുവൻ ശരീരവും കാണുന്ന വിധം നിൽക്കുക.',
    session_started: 'വ്യായാമം ആരംഭിച്ചു.',
    session_paused: 'വ്യായാമം താൽക്കാലികമായി നിർത്തി.',
    session_resumed: 'വ്യായാമം പുനരാരംഭിച്ചു.',
    session_completed: 'വ്യായാമം പൂർത്തിയായി!',
    language_selected: 'മലയാളം വോയ്‌സ് കോച്ചിംഗ് തയ്യാറാണ്.',
    camera_required: 'ആരംഭിക്കുന്നതിന് മുമ്പ് ക്യാമറ ഓണാക്കുക.',
    squat_selected: 'സ്ക്വാറ്റ് തിരഞ്ഞെടുത്തു.',
    pushup_selected: 'പുഷ് അപ്പ് തിരഞ്ഞെടുത്തു.',
  },
}

const TA_NUMBERS = [
  '',
  'ஒன்று',
  'இரண்டு',
  'மூன்று',
  'நான்கு',
  'ஐந்து',
  'ஆறு',
  'ஏழு',
  'எட்டு',
  'ஒன்பது',
  'பத்து',
  'பதினொன்று',
  'பன்னிரண்டு',
  'பதின்மூன்று',
  'பதினான்கு',
  'பதினைந்து',
  'பதினாறு',
  'பதினேழு',
  'பதினெட்டு',
  'பத்தொன்பது',
  'இருபது',
]

const REGIONAL_NUMBER_WORDS: Record<string, string[]> = {
  'hi-IN': ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस'],
  'te-IN': ['', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది'],
  'kn-IN': ['', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು', 'ಹತ್ತು'],
  'ml-IN': ['', 'ഒന്ന്', 'രണ്ട്', 'മൂന്ന്', 'നാല്', 'അഞ്ച്', 'ആറ്', 'ഏഴ്', 'എട്ട്', 'ഒമ്പത്', 'പത്ത്'],
}

const REGIONAL_COUNT_PREFIX: Record<string, string> = {
  'ta-IN': 'எண்ணிக்கை',
  'hi-IN': 'गिनती',
  'te-IN': 'లెక్క',
  'kn-IN': 'ಎಣಿಕೆ',
  'ml-IN': 'എണ്ണം',
}

export const REGIONAL_SAMPLE_COMMANDS: Record<string, string> = {
  'en-IN': 'Say: "Start", "Pause", "Resume", "Finish", "Squat", or "Push-up"',
  'ta-IN':
    'பேசுங்கள்: "தொடங்கு" (Start), "நிறுத்து" (Pause), "தொடர்" (Resume), "முடி" (Finish), "ஸ்குவாட்", "புஷ் அப்"',
  'hi-IN': 'बोलें: "शुरू", "रोको", "जारी", "समाप्त", "स्क्वाट", "पुश अप"',
  'te-IN': 'చెప్పండి: "ప్రారంభించు", "ఆపు", "కొనసాగించు", "పూర్తి", "స్క్వాట్"',
  'kn-IN': 'ಹೇಳಿ: "ಪ್ರಾರಂಭಿಸಿ", "ನಿಲ್ಲಿಸಿ", "ಮುಂದುವರಿಸಿ", "ಮುಗಿಸಿ", "ಸ್ಕ್ವಾಟ್"',
  'ml-IN': 'പറയുക: "തുടങ്ങുക", "നിർത്തുക", "തുടരുക", "പൂർത്തിയാക്കുക", "സ്ക്വാറ്റ്"',
}

const VOICE_COMMAND_KEYWORDS: Array<{ action: VoiceCommandAction; phrases: string[] }> = [
  {
    action: 'select_squat',
    phrases: [
      'squat',
      'squats',
      'ஸ்குவாட்',
      'ஸ்குவாட்ஸ்',
      'स्क्वाट',
      'స్క్వాట్',
      'ಸ್ಕ್ವಾಟ್',
      'സ്ക്വാറ്റ്',
    ],
  },
  {
    action: 'select_pushup',
    phrases: [
      'push up',
      'push-up',
      'pushup',
      'pushups',
      'புஷ் அப்',
      'புஷ்அப்',
      'புஷ் அப்ஸ்',
      'पुश अप',
      'పుష్ అప్',
      'ಪುಶ್ ಅಪ್',
      'പുഷ് അപ്പ്',
    ],
  },
  {
    action: 'resume',
    phrases: [
      'resume',
      'continue',
      'மீண்டும் தொடங்கு',
      'பயிற்சி தொடர்',
      'தொடருங்கள்',
      'தொடர்',
      'மீண்டும்',
      'ரெஸ்யூம்',
      'கண்டினியூ',
      'जारी',
      'फिर शुरू',
      'కొనసాగించు',
      'ಮುಂದುವರಿಸಿ',
      'തുടരുക',
    ],
  },
  {
    action: 'pause',
    phrases: [
      'pause',
      'hold',
      'நிறுத்துங்கள்',
      'நிறுத்தவும்',
      'நிறுத்து',
      'நில்லு',
      'இடைநிறுத்து',
      'வெயிட்',
      'பாஸ்',
      'ஸ்டாப்',
      'रोको',
      'रुको',
      'पॉज़',
      'ఆపు',
      'పాజ్',
      'ನಿಲ್ಲಿಸಿ',
      'ಪಾಸ್',
      'നിർത്തുക',
      'പോസ്',
    ],
  },
  {
    action: 'finish',
    phrases: [
      'finish',
      'complete',
      'save',
      'stop workout',
      'பயிற்சி முடி',
      'முடியுங்கள்',
      'முடிந்தது',
      'முடிஞ்சது',
      'போதும்',
      'முடி',
      'சேமி',
      'சேவ்',
      'ஃபினிஷ்',
      'பினிஷ்',
      'கம்ப்ளீட்',
      'समाप्त',
      'खत्म',
      'పూర్తి',
      'ಮುಗಿಸಿ',
      'പൂർത്തിയാക്കുക',
    ],
  },
  {
    action: 'cancel',
    phrases: [
      'cancel',
      'discard',
      'ரத்து செய்',
      'ரத்து',
      'கேன்சல்',
      'रद्द',
      'రద్దు',
      'ರದ್ದು',
      'റദ്ദാക്കുക',
    ],
  },
  {
    action: 'start',
    phrases: [
      'start',
      'begin',
      'பயிற்சி தொடங்கு',
      'தொடங்குங்கள்',
      'தொடங்கு',
      'தொடங்க',
      'ஆரம்பிக்கவும்',
      'ஆரம்பி',
      'ஸ்டார்ட்',
      'ஸ்டார்',
      'शुरू',
      'स्टार्ट',
      'ప్రారంభించు',
      'ప్రారంభం',
      'ಸ್ಟಾರ್ಟ್',
      'ಪ್ರಾರಂಭಿಸಿ',
      'തുടങ്ങുക',
      'ആരംഭിക്കുക',
    ],
  },
]

const clientTtsUrlCache = new Map<string, string>()
const pendingPreloads = new Set<string>()
let preloadGeneration = 0
let speechGeneration = 0
let activeAudio: HTMLAudioElement | null = null
let activeAbortController: AbortController | null = null
let isFetchingAudio = false

export function isVoiceSpeaking(): boolean {
  const htmlPlaying = Boolean(activeAudio && !activeAudio.paused && !activeAudio.ended)
  const synthSpeaking =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.speaking
  return htmlPlaying || isFetchingAudio || synthSpeaking
}

export function getLocalizedCue(
  languageCode: string,
  code: string,
  fallback: string,
): string {
  const langMap = LOCALIZED_CUES[languageCode] ?? LOCALIZED_CUES['en-IN']
  return langMap[code] ?? LOCALIZED_CUES['en-IN'][code] ?? fallback
}

export function formatRepAnnouncement(
  repCount: number,
  languageCode: string,
  localizedCue: string,
): string {
  if (languageCode === 'ta-IN') {
    const word = TA_NUMBERS[repCount] ?? `${REGIONAL_COUNT_PREFIX['ta-IN']} ${repCount}`
    return `${word}. ${localizedCue}`
  }

  const regionalWords = REGIONAL_NUMBER_WORDS[languageCode]
  if (regionalWords) {
    const word =
      regionalWords[repCount] ?? `${REGIONAL_COUNT_PREFIX[languageCode] ?? ''} ${repCount}`.trim()
    return `${word}. ${localizedCue}`
  }

  return `${repCount}. ${localizedCue}`
}

export function hasNativeBrowserVoice(languageCode: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false
  }
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return false
  const exact = languageCode.toLowerCase()
  const baseLang = exact.split('-')[0]
  return voices.some(
    (v) => v.lang.toLowerCase() === exact || v.lang.toLowerCase().startsWith(`${baseLang}-`) || v.lang.toLowerCase() === baseLang,
  )
}

export function stopSpeaking(): void {
  speechGeneration += 1
  isFetchingAudio = false
  if (activeAbortController) {
    activeAbortController.abort()
    activeAbortController = null
  }
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.currentTime = 0
    activeAudio = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

function storeCachedUrl(cacheKey: string, objectUrl: string): void {
  if (clientTtsUrlCache.size >= 160) {
    const oldestKey = clientTtsUrlCache.keys().next().value
    if (oldestKey) {
      const oldUrl = clientTtsUrlCache.get(oldestKey)
      if (oldUrl) URL.revokeObjectURL(oldUrl)
      clientTtsUrlCache.delete(oldestKey)
    }
  }
  clientTtsUrlCache.set(cacheKey, objectUrl)
}

export async function preloadWorkoutVoiceCues(languageCode: string): Promise<void> {
  if (
    typeof window === 'undefined' ||
    typeof Audio === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return
  }
  if (languageCode.toLowerCase().startsWith('en') && hasNativeBrowserVoice(languageCode)) {
    return
  }

  preloadGeneration += 1
  const myPreloadGen = preloadGeneration
  const goodPosture = getLocalizedCue(languageCode, 'good_posture', 'Good posture.')
  const phrases = [
    getLocalizedCue(languageCode, 'session_started', 'Workout started.'),
    getLocalizedCue(languageCode, 'go_lower', 'Go a little lower.'),
    getLocalizedCue(languageCode, 'keep_back_straight', 'Keep your back straight.'),
    getLocalizedCue(languageCode, 'maintain_alignment', 'Maintain proper alignment.'),
    getLocalizedCue(languageCode, 'complete_movement', 'Complete the movement.'),
    ...([1, 2, 3].map((n) => formatRepAnnouncement(n, languageCode, goodPosture))),
  ]

  const uncached = phrases.filter((phrase) => {
    const key = `${languageCode}::${phrase}`
    return !clientTtsUrlCache.has(key) && !pendingPreloads.has(key)
  })

  for (let i = 0; i < uncached.length; i += 2) {
    if (myPreloadGen !== preloadGeneration) return
    const batch = uncached.slice(i, i + 2)
    await Promise.allSettled(
      batch.map(async (phrase) => {
        const key = `${languageCode}::${phrase}`
        pendingPreloads.add(key)
        try {
          const blob = await fetchRegionalTtsAudio(phrase, languageCode)
          storeCachedUrl(key, URL.createObjectURL(blob))
        } catch {
          // Ignore background warmup failures; live cues fall back cleanly
        } finally {
          pendingPreloads.delete(key)
        }
      }),
    )
  }
}

function speakWithBrowserSynthesis(text: string, languageCode: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return
  }
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = languageCode
  utterance.rate = 1.0
  const voices = window.speechSynthesis.getVoices()
  const baseLang = languageCode.split('-')[0].toLowerCase()
  const exactVoice = voices.find((v) => v.lang.toLowerCase() === languageCode.toLowerCase())
  const baseVoice = voices.find((v) => v.lang.toLowerCase().startsWith(baseLang))
  if (exactVoice ?? baseVoice) {
    utterance.voice = exactVoice ?? baseVoice ?? null
  }
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
}

async function playCachedOrServerTts(
  text: string,
  languageCode: string,
  generationId: number,
): Promise<boolean> {
  if (
    typeof Audio === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false
  }

  const cacheKey = `${languageCode}::${text}`
  let objectUrl = clientTtsUrlCache.get(cacheKey)

  if (!objectUrl) {
    const controller = new AbortController()
    activeAbortController = controller
    isFetchingAudio = true
    try {
      const audioBlob = await fetchRegionalTtsAudio(text, languageCode, controller.signal)
      if (generationId !== speechGeneration) {
        return true
      }
      objectUrl = URL.createObjectURL(audioBlob)
      storeCachedUrl(cacheKey, objectUrl)
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null
        isFetchingAudio = false
      }
    }
  }

  if (generationId !== speechGeneration) {
    return true
  }

  const audio = new Audio(objectUrl)
  activeAudio = audio
  audio.onended = () => {
    if (activeAudio === audio) {
      activeAudio = null
    }
  }
  await audio.play()
  return true
}

export function speakCue(
  text: string,
  languageCode: string,
  enabled: boolean,
  options?: { interrupt?: boolean },
): void {
  if (!enabled || !text.trim() || typeof window === 'undefined') {
    if (!enabled) stopSpeaking()
    return
  }

  const interrupt = options?.interrupt ?? true
  if (!interrupt && isVoiceSpeaking()) {
    return
  }

  stopSpeaking()
  const myGeneration = speechGeneration
  const isEnglish = languageCode.toLowerCase().startsWith('en')

  // For Indian regional languages (ta-IN, hi-IN, te-IN, kn-IN, ml-IN), always prefer
  // the backend regional neural voice first so Windows/Linux browsers without native
  // language voice packs still speak full Tamil/Hindi/Telugu/Kannada/Malayalam audio.
  if (!isEnglish || !hasNativeBrowserVoice(languageCode)) {
    void playCachedOrServerTts(text, languageCode, myGeneration)
      .then((played) => {
        if (!played && myGeneration === speechGeneration) {
          speakWithBrowserSynthesis(text, languageCode)
        }
      })
      .catch(() => {
        if (myGeneration === speechGeneration) {
          speakWithBrowserSynthesis(text, languageCode)
        }
      })
    return
  }

  speakWithBrowserSynthesis(text, languageCode)
}

export function parseVoiceCommand(transcript: string): VoiceCommandAction | null {
  const normalized = transcript
    .trim()
    .toLowerCase()
    .replace(/[.,!?।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!normalized) return null

  for (const entry of VOICE_COMMAND_KEYWORDS) {
    if (entry.phrases.some((phrase) => normalized.includes(phrase.toLowerCase()))) {
      return entry.action
    }
  }
  return null
}

const COACH_ECHO_FRAGMENTS = [
  'நல்ல நிலை',
  'கீழே இறங்குங்கள்',
  'முதுகை நேராக',
  'நேர்கோட்டில் வைத்திருங்கள்',
  'பயிற்சி தயார்',
  'பயிற்சி தொடங்கியது',
  'good posture',
  'keep your back straight',
  'go a little lower',
]

function isCoachEchoTranscript(transcript: string): boolean {
  const lower = transcript.trim().toLowerCase()
  return COACH_ECHO_FRAGMENTS.some((frag) => lower.includes(frag.toLowerCase()))
}

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionInstanceLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives?: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null
}

export interface VoiceCommandSession {
  stop: () => void
}

export function startVoiceCommandListener(options: {
  languageCode: string
  onTranscript: (transcript: string, action: VoiceCommandAction | null) => void
  onError: (message: string) => void
}): VoiceCommandSession | null {
  const Ctor = getSpeechRecognitionCtor()
  if (!Ctor) return null

  let stoppedManually = false
  const recognition = new Ctor()
  recognition.lang = options.languageCode
  recognition.continuous = true
  recognition.interimResults = false
  recognition.maxAlternatives = 5

  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i]
      if (result.isFinal) {
        const altCount = Math.min(result.length || 1, 5)
        let primaryTranscript = result[0]?.transcript ?? ''
        if (isCoachEchoTranscript(primaryTranscript)) {
          continue
        }
        let matchedAction: VoiceCommandAction | null = null
        let matchedTranscript = primaryTranscript
        for (let a = 0; a < altCount; a += 1) {
          const candidate = result[a]?.transcript ?? ''
          const parsed = parseVoiceCommand(candidate)
          if (parsed) {
            matchedAction = parsed
            matchedTranscript = candidate
            break
          }
        }
        options.onTranscript(matchedTranscript, matchedAction)
      }
    }
  }

  recognition.onerror = (event) => {
    const errCode = event.error ?? 'unknown'
    if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
      stoppedManually = true
      options.onError('Microphone permission denied for voice commands.')
    } else if (errCode === 'audio-capture') {
      stoppedManually = true
      options.onError('No microphone found for voice commands.')
    } else if (errCode === 'language-not-supported') {
      stoppedManually = true
      options.onError(
        `Speech recognition does not support ${options.languageCode} in this browser.`,
      )
    }
  }

  recognition.onend = () => {
    if (!stoppedManually) {
      try {
        recognition.start()
      } catch {
        // Browser may pause continuous recognition automatically
      }
    }
  }

  recognition.start()

  return {
    stop: () => {
      stoppedManually = true
      try {
        recognition.stop()
      } catch {
        // Ignore stop errors if already ended
      }
    },
  }
}
