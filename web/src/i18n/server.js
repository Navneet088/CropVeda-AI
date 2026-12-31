// Hindi renderings for server messages that contain numbers or field names and
// therefore cannot be looked up as exact strings. Exact server messages live in
// hi/common.js with the rest of the interface copy.

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

const PATTERNS = [
  {
    test: /^The request failed \((\d+)\)\. Please try again\.$/,
    hi: ([, status]) => `अनुरोध विफल रहा (${status})। कृपया फिर कोशिश करें।`,
  },
  {
    test: /^(.+) must be at least (\d+) characters\.$/,
    hi: ([, label, min]) => `${label} कम से कम ${min} अक्षरों का होना चाहिए।`,
  },
  {
    test: /^(.+) must be at most (\d+) characters\.$/,
    hi: ([, label, max]) => `${label} अधिकतम ${max} अक्षरों का हो सकता है।`,
  },
  {
    test: /^(.+) must be at least (-?\d+(?:\.\d+)?)\.$/,
    hi: ([, label, min]) => `${label} कम से कम ${min} होना चाहिए।`,
  },
  {
    test: /^(.+) must be at most (-?\d+(?:\.\d+)?)\.$/,
    hi: ([, label, max]) => `${label} अधिकतम ${max} हो सकता है।`,
  },
  {
    test: /^(.+) must be a number\.$/,
    hi: ([, label]) => `${label} एक संख्या होनी चाहिए।`,
  },
  {
    test: /^(.+) must be a valid number\.$/,
    hi: ([, label]) => `${label} एक मान्य संख्या होनी चाहिए।`,
  },
  {
    test: /^(.+) is required\.$/,
    hi: ([, label]) => `${label} ज़रूरी है।`,
  },
  {
    test: /^(.+) is too short\.$/,
    hi: ([, label]) => `${label} बहुत छोटा है।`,
  },
  {
    test: /^(.+) is too long\.$/,
    hi: ([, label]) => `${label} बहुत लंबा है।`,
  },
  {
    test: /^(.+) has unsupported characters\.$/,
    hi: ([, label]) => `${label} में ऐसे अक्षर हैं जो समर्थित नहीं हैं।`,
  },
  {
    test: /^Choose a valid (.+)\.$/,
    hi: ([, label]) => `मान्य ${label} चुनें।`,
  },
  {
    test: /^Fetching the latest mandi rates for (.+) from CEDA Agmarknet\. Cards fill in as each anaaj arrives\.$/,
    hi: ([, state]) => `${stateHi(state)} के लिए CEDA Agmarknet से ताज़ा मंडी भाव लाए जा रहे हैं। हर अनाज आते ही कार्ड भरते जाएंगे।`,
  },
  {
    test: /^CEDA Agmarknet's hourly quota is used up, so some anaaj could not be refreshed yet\. Saved prices are shown where available; refresh again (.+)\.$/,
    hi: ([, when]) => `CEDA Agmarknet का घंटेवार कोटा खत्म हो गया है, इसलिए कुछ अनाज अभी ताज़ा नहीं हो सके। जहां उपलब्ध है वहां सेव भाव दिख रहे हैं; ${waitHi(when)} फिर रिफ्रेश करें।`,
  },
  {
    test: /^Showing the last saved prices for this state\. The live feed refreshes after its hourly quota resets(?: \((.+)\))?\.$/,
    hi: ([, wait]) => `इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। घंटेवार कोटा रीसेट होने के बाद लाइव फ़ीड रिफ्रेश होगी${wait ? ` (${waitHi(wait)})` : ''}।`,
  },
];

// Oblique (पूरे भारत) because every notice template puts the state before
// "के लिए" / similar postpositions. The standalone label lives in hi/mandi.js.
const STATE_HI = {
  'All India': 'पूरे भारत',
  'Jammu & Kashmir': 'जम्मू और कश्मीर',
  'Himachal Pradesh': 'हिमाचल प्रदेश',
  'Punjab': 'पंजाब',
  'Chandigarh': 'चंडीगढ़',
  'Uttarakhand': 'उत्तराखंड',
  'Haryana': 'हरियाणा',
  'NCT of Delhi': 'दिल्ली (NCT)',
  'Rajasthan': 'राजस्थान',
  'Uttar Pradesh': 'उत्तर प्रदेश',
  'Bihar': 'बिहार',
  'Sikkim': 'सिक्किम',
  'Arunachal Pradesh': 'अरुणाचल प्रदेश',
  'Nagaland': 'नगालैंड',
  'Manipur': 'मणिपुर',
  'Mizoram': 'मिज़ोरम',
  'Tripura': 'त्रिपुरा',
  'Meghalaya': 'मेघालय',
  'Assam': 'असम',
  'West Bengal': 'पश्चिम बंगाल',
  'Jharkhand': 'झारखंड',
  'Odisha': 'ओडिशा',
  'Chhattisgarh': 'छत्तीसगढ़',
  'Madhya Pradesh': 'मध्य प्रदेश',
  'Gujarat': 'गुजरात',
  'Daman & Diu': 'दमन और दीव',
  'Dadra & Nagar Haveli': 'दादरा और नगर हवेली',
  'Maharashtra': 'महाराष्ट्र',
  'Andhra Pradesh': 'आंध्र प्रदेश',
  'Karnataka': 'कर्नाटक',
  'Goa': 'गोवा',
  'Lakshadweep': 'लक्षद्वीप',
  'Kerala': 'केरल',
  'Tamil Nadu': 'तमिलनाडु',
  'Puducherry': 'पुदुचेरी',
  'Andaman & Nicobar Islands': 'अंडमान और निकोबार द्वीपसमूह',
  'Telangana': 'तेलंगाना',
};

function stateHi(name) {
  return STATE_HI[name] || name;
}

// Server quota text: "in about 40 minutes" or "a little later".
function waitHi(text) {
  const raw = String(text || '').trim();
  if (raw === 'a little later') return 'थोड़ी देर बाद';
  const match = /^in about (\d+) minutes?$/.exec(raw);
  return match ? `लगभग ${match[1]} मिनट में` : raw;
}

const FIELD_LABELS = {
  'Search text': 'खोज शब्द',
  'Location name': 'स्थान का नाम',
  'Soil pH': 'मिट्टी का pH',
  'Organic carbon': 'जैविक कार्बन',
  'Electrical conductivity': 'विद्युत चालकता',
  'Fertilizer used last season': 'पिछले सीज़न में इस्तेमाल की गई खाद',
  'Yield last season': 'पिछले सीज़न की उपज',
  'Farm name': 'खेत का नाम',
  Location: 'स्थान',
  Nitrogen: 'नाइट्रोजन',
  Phosphorus: 'फॉस्फोरस',
  Potassium: 'पोटैशियम',
  Moisture: 'नमी',
  Temperature: 'तापमान',
  Humidity: 'हवा की नमी',
  Rainfall: 'वर्षा',
  Password: 'पासवर्ड',
  Name: 'नाम',
  Latitude: 'अक्षांश',
  Longitude: 'देशांतर',
  'soil type': 'मिट्टी का प्रकार',
  'crop type': 'फसल का प्रकार',
  'growth stage': 'वृद्धि अवस्था',
  season: 'सीज़न',
  'irrigation type': 'सिंचाई का प्रकार',
  'previous crop': 'पिछली फसल',
  region: 'क्षेत्र',
};

export function localizeServerMessage(message) {
  const text = String(message || '').trim();
  if (!text) return text;
  for (const pattern of PATTERNS) {
    const match = pattern.test.exec(text);
    if (match) {
      const args = match.map((part) => FIELD_LABELS[part] || NUMBER_WORDS[part] || part);
      return pattern.hi(args);
    }
  }
  return text;
}
