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
    test: /^Fetching the latest mandi rates for (.+) from data\.gov\.in\. Cards fill in as each anaaj arrives\.$/,
    hi: ([, state]) => `${stateHi(state)} के लिए data.gov.in से ताज़ा मंडी भाव लाए जा रहे हैं। हर अनाज आते ही कार्ड भरते जाएंगे।`,
  },
  {
    test: /^Fetching mandi rates for (.+) on (\d{4}-\d{2}-\d{2}) from data\.gov\.in\. Cards fill in as each anaaj arrives\.$/,
    hi: ([, state, date]) => `${stateHi(state)} के लिए ${date} के मंडी भाव data.gov.in से लाए जा रहे हैं। हर अनाज आते ही कार्ड भरते जाएंगे।`,
  },
  {
    test: /^Showing the last saved prices for this state while fresh rates load from data\.gov\.in\.$/,
    hi: () => 'इस राज्य के आख़िरी सेव भाव दिख रहे हैं और data.gov.in से ताज़ा भाव लोड हो रहे हैं।',
  },
  {
    test: /^Showing the last saved prices for (\d{4}-\d{2}-\d{2}) while fresh rates load from data\.gov\.in\.$/,
    hi: ([, date]) => `${date} के आख़िरी सेव भाव दिख रहे हैं और data.gov.in से ताज़ा भाव लोड हो रहे हैं।`,
  },
  {
    test: /^Showing the last saved prices for this state\. data\.gov\.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated\.$/,
    hi: () => 'इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। data.gov.in ने सर्वर की API कुंजी अस्वीकार कर दी, इसलिए DATA_GOV_API_KEY अपडेट होने तक लाइव भाव रिफ्रेश नहीं हो सकते।',
  },
  {
    test: /^Showing the last saved prices for (\d{4}-\d{2}-\d{2})\. data\.gov\.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated\.$/,
    hi: ([, date]) => `${date} के लिए आख़िरी सेव भाव दिख रहे हैं। data.gov.in ने सर्वर की API कुंजी अस्वीकार कर दी, इसलिए DATA_GOV_API_KEY अपडेट होने तक लाइव भाव रिफ्रेश नहीं हो सकते।`,
  },
  {
    test: /^The data\.gov\.in mandi price feed is busy right now\. Showing the last saved prices for this state; refresh again (.+)\.$/,
    hi: ([, when]) => `data.gov.in की मंडी भाव फ़ीड अभी व्यस्त है। इस राज्य के आख़िरी सेव भाव दिख रहे हैं; ${waitHi(when)} फिर रिफ्रेश करें।`,
  },
  {
    test: /^The data\.gov\.in mandi price feed is busy right now\. Showing the last saved prices for (\d{4}-\d{2}-\d{2}); refresh again (.+)\.$/,
    hi: ([, date, when]) => `data.gov.in की मंडी भाव फ़ीड अभी व्यस्त है। ${date} के आख़िरी सेव भाव दिख रहे हैं; ${waitHi(when)} फिर रिफ्रेश करें।`,
  },
  {
    test: /^Showing the last saved prices for this state\. The live data\.gov\.in feed could not be reached just now; saved rates remain available\.$/,
    hi: () => 'इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। अभी लाइव data.gov.in फ़ीड तक नहीं पहुंच सके; सेव भाव उपलब्ध हैं।',
  },
  {
    test: /^Showing the last saved prices for (\d{4}-\d{2}-\d{2})\. The live data\.gov\.in feed could not be reached just now; saved rates remain available\.$/,
    hi: ([, date]) => `${date} के लिए आख़िरी सेव भाव दिख रहे हैं। अभी लाइव data.gov.in फ़ीड तक नहीं पहुंच सके; सेव भाव उपलब्ध हैं।`,
  },
  {
    test: /^The data\.gov\.in mandi price feed is busy right now\. Please try again in about (\d+) minutes?\.$/,
    hi: ([, minutes]) => `data.gov.in की मंडी भाव फ़ीड अभी व्यस्त है। कृपया लगभग ${minutes} मिनट में फिर कोशिश करें।`,
  },
  {
    test: /^The data\.gov\.in mandi price feed is busy right now\.$/,
    hi: () => 'data.gov.in की मंडी भाव फ़ीड अभी व्यस्त है।',
  },
  {
    test: /^Mandi rates for (\d{4}-\d{2}-\d{2}) were not saved\. data\.gov\.in publishes only the current day's prices, so pick the latest available day or a day already saved on this board\.$/,
    hi: ([, date]) => `${date} के मंडी भाव सेव नहीं किए गए थे। data.gov.in केवल आज के दिन के भाव प्रकाशित करता है, इसलिए नवीनतम उपलब्ध दिन या इस बोर्ड पर पहले से सेव कोई दिन चुनें।`,
  },
  {
    test: /^Mandi rates are only available up to (\d{4}-\d{2}-\d{2})\. Choose that date or an earlier day\.$/,
    hi: ([, date]) => `मंडी भाव केवल ${date} तक उपलब्ध हैं। वही या उससे पहले की तारीख चुनें।`,
  },
  {
    test: /^Choose a date on or before (\d{4}-\d{2}-\d{2})\.$/,
    hi: ([, date]) => `${date} या उससे पहले की तारीख चुनें।`,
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

// Server retry text: "in about 40 minutes" or "a little later".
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
  date: 'तारीख',
  'Indian state or union territory': 'भारतीय राज्य या केंद्र शासित प्रदेश',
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
