// Hindi companion for the deterministic rules explanations. Every AI
// explanation stores English plus a Hindi block; when no provider is available
// the rules fallback is built from these Hindi notes so the Hindi reader still
// gets a complete note. Kept separate from ai.js so the prompts and provider
// chain stay readable.

const SOIL_HI = {
  'Black Soil': {
    name: 'काली मिट्टी (रेगुर)',
    alsoKnownAs: 'रेगुर या काली कपास मिट्टी',
    summary: 'यह चिकनी मिट्टी (क्ले-प्रधान) है, जो अपक्षयित बेसाल्ट से बनती है और पानी देर तक रोककर रखती है। यह दक्कन के पठार में आम है।',
    strengths: ['पानी रोकने की क्षमता बहुत अच्छी', 'कैल्शियम, मैग्नीशियम और पोटाश से भरपूर', 'सूखने पर दरारें पड़ती हैं जिससे हवा अंदर जाती है'],
    watchouts: ['ज़्यादा गीली होने पर चिपचिपी और जलभराव वाली हो सकती है', 'अक्सर नाइट्रोजन, फॉस्फोरस और जैविक पदार्थ की कमी', 'जुताई का समय सोच-समझकर चुनना ज़रूरी'],
    bestCrops: ['कपास', 'सोयाबीन', 'चना', 'ज्वार', 'गेहूं'],
  },
  'Cinder Soil': {
    name: 'सिंडर मिट्टी (ज्वालामुखीय राख)',
    alsoKnownAs: 'ज्वालामुखीय सिंडर मिट्टी',
    summary: 'यह दानेदार और झरझरी मिट्टी ज्वालामुखीय सिंडर और राख से बनती है; इसमें पानी जल्दी निकल जाता है और रोकने की क्षमता कम होती है।',
    strengths: ['जल निकास और हवा का आवागमन बहुत अच्छा', 'सुबह जल्दी गर्म होती है', 'उपयुक्त फसलों की जड़ों को भरपूर ऑक्सीजन'],
    watchouts: ['जल्दी सूखती है और पोषक तत्व बह जाते हैं', 'स्वाभाविक उपजाऊपन और जैविक पदार्थ कम', 'बार-बार सिंचाई और जैविक खाद की ज़रूरत'],
    bestCrops: ['सब्ज़ियां', 'कंद-मूल', 'बाग़ के फल', 'सिंचाई वाली बाग़ान फसलें'],
  },
  'Laterite Soil': {
    name: 'लैटेराइट मिट्टी',
    alsoKnownAs: 'लेटराइट मिट्टी',
    summary: 'यह लोहे से भरपूर अपक्षयित मिट्टी गर्म-नम क्षेत्रों और भारी मौसमी बारिश वाले इलाकों में आम है।',
    strengths: ['जल निकास अच्छा', 'नमी रहने पर जोतने लायक', 'प्रबंधन के साथ बाग़ान और बाग़वानी फसलों के लिए उपयुक्त'],
    watchouts: ['अम्लीय और नाइट्रोजन, फॉस्फोरस, पोटैशियम की कमी', 'खुली रहने पर कड़ी हो जाती है और कटाव का खतरा', 'चूने और जैविक पदार्थ की ज़रूरत'],
    bestCrops: ['चाय', 'कॉफ़ी', 'काजू', 'रबर', 'अनानास', 'टैपिओका'],
  },
  'Peat Soil': {
    name: 'पीट मिट्टी (जैविक/दलदली)',
    alsoKnownAs: 'जैविक या दलदली मिट्टी',
    summary: 'यह गीली मिट्टी है जिसमें आधे सड़े जैविक पदार्थ की मात्रा ज़्यादा होती है; यह आमतौर पर अम्लीय और नमी से भरपूर रहती है।',
    strengths: ['जैविक पदार्थ और नमी रोकने की क्षमता बहुत ज़्यादा', 'जल निकास के बाद अच्छी बनावट', 'प्रबंधन के साथ बाग़वानी के लिए उपयुक्त'],
    watchouts: ['जल निकास और अम्लता सुधारना ज़रूरी', 'ज़रूरत से ज़्यादा निकास से धंस सकती है', 'पोषक तत्वों की उपलब्धता असमान हो सकती है'],
    bestCrops: ['धान', 'सब्ज़ियां', 'जल निकास और चूना देने के बाद बाग़वानी फसलें'],
  },
  'Yellow Soil': {
    name: 'पीली मिट्टी',
    alsoKnownAs: 'पीली-भूरी मिट्टी',
    summary: 'यह पीली-भूरी मिट्टी में जलयोजित लौह ऑक्साइड होते हैं; यह आमतौर पर बलुई दोमट से चिकनी तक होती है और मध्यम उपजाऊ होती है।',
    strengths: ['आमतौर पर जोतने में आसान और मध्यम जल निकास', 'जैविक पदार्थ पर अच्छी प्रतिक्रिया', 'कई खेत फसलों के लिए उपयुक्त'],
    watchouts: ['पोषक तत्व बहने और ढलान पर कटाव का खतरा', 'अक्सर थोड़ी अम्लीय', 'संतुलित खाद और जैविक पदार्थ की ज़रूरत'],
    bestCrops: ['धान', 'मक्का', 'बाजरा', 'मूंगफली', 'दालें', 'सब्ज़ियां'],
  },
};

const CROP_HI = {
  rice: 'धान एक मुख्य अनाज फसल है, जो गर्म-नम मौसम और भरोसेमंद पानी के साथ pH 6.0–7.0 पर अच्छी होती है।',
  maize: 'मक्का गर्म सीज़न की बहुमुखी अनाज फसल है, जिसे मध्यम बारिश और पर्याप्त नाइट्रोजन चाहिए।',
  chickpea: 'चना रबी की दलहन फसल है, जो हवा से नाइट्रोजन जमा करती है और घटती नमी वाली मिट्टी में अच्छी होती है।',
  kidneybeans: 'राजमा कम अवधि की दलहन फसल है, जो ठंडे, अच्छे जल निकास वाले मौसम और मध्यम उपजाऊपन में अच्छी होती है।',
  pigeonpeas: 'अरहर (तुअर) खरीफ की सख्त दलहन फसल है, जो सूखा सह लेती है और मिट्टी में नाइट्रोजन बढ़ाती है।',
  mothbeans: 'मोठ दलहन सूखा सहने वाली फसल है, जो हल्की मिट्टी और कम बारिश वाले इलाकों के लिए उपयुक्त है।',
  mungbean: 'मूंग कम अवधि की दलहन फसल है, जो मुख्य फसलों के बीच फिट होती है और मिट्टी में नाइट्रोजन सुधारती है।',
  blackgram: 'उड़द गर्म सीज़न की दलहन फसल है, जो अच्छे जल निकास वाली दोमट मिट्टी में अच्छी होती है।',
  lentil: 'मसूर ठंडे सीज़न की दलहन फसल है, जो रबी में नमी रोकने वाली दोमट मिट्टी के लिए उपयुक्त है।',
  pomegranate: 'अनार सूखे-अर्ध क्षेत्रों के लिए सख्त फल फसल है, जिसे अच्छा जल निकास और धूप चाहिए।',
  banana: 'केला पानी और पोषक तत्व मांगने वाली फल फसल है, जिसे उपजाऊ मिट्टी और नियमित सिंचाई चाहिए।',
  mango: 'आम उष्णकटिबंधीय, पाला रहित जलवायु की बहुवर्षीय फल फसल है, जिसे अच्छे जल निकास वाली मिट्टी चाहिए।',
  grapes: 'अंगूर को पकने के समय सूखा-धूप वाला मौसम और पत्तों व पानी का सावधानी से प्रबंधन चाहिए।',
  watermelon: 'तरबूज़ गर्म सीज़न का फल है, जिसे बलुई दोमट मिट्टी, धूप और शुरुआत में लगातार नमी चाहिए।',
  muskmelon: 'खरबूजा गर्म सीज़न का फल है, जिसे अच्छे जल निकास वाली मिट्टी और मध्यम नमी चाहिए।',
  apple: 'सेब समशीतोष्ण फल फसल है, जिसे ठंड के घंटे और अच्छे जल निकास वाली उपजाऊ मिट्टी चाहिए।',
  orange: 'संतरा उपोष्णकटिबंधीय नींबू वर्गीय फल है, जिसे अच्छे जल निकास वाली मिट्टी और नियमित सिंचाई पसंद है।',
  papaya: 'पपीता तेज़ी से बढ़ने वाला फल है, जिसे गर्म जलवायु और अच्छे जल निकास वाली जैविक-समृद्ध मिट्टी चाहिए।',
  coconut: 'नारियल तटीय बहुवर्षीय फसल है, जो बलुई, अच्छे जल निकास वाली मिट्टी और ज़्यादा नमी में पनपता है।',
  cotton: 'कपास गर्म सीज़न की रेशा फसल है, जो गहरी, नमी रोकने वाली काली मिट्टी में अच्छी होती है।',
  jute: 'जूट गर्म-नम सीज़न की रेशा फसल है, जो उपजाऊ, नमी रोकने वाली दोमट मिट्टी में अच्छी होती है।',
  coffee: 'कॉफ़ी छाया पसंद करने वाली बाग़ान फसल है, जिसे नम, अच्छे जल निकास वाली जैविक-समृद्ध मिट्टी चाहिए।',
};

const FERTILIZER_HI = {
  Urea: 'यूरिया नाइट्रोजन का गाढ़ा स्रोत है, जो पत्तियों की बढ़त और हरियाली बढ़ाता है। छिड़काव (टॉप-ड्रेसिंग) और मिट्टी में मिलाने से नुकसान कम होता है।',
  DAP: 'DAP में नाइट्रोजन और फॉस्फोरस दोनों होते हैं; यह मुख्यतः बुवाई के समय जड़ों की शुरुआती बढ़त के लिए दिया जाता है।',
  MOP: 'MOP (पोटाश) पोटैशियम देता है, जो दाना भरने, पानी के संतुलन और तनाव सहने की क्षमता बढ़ाता है।',
  NPK: 'NPK एक संतुलित मिश्रित खाद है जिसमें नाइट्रोजन, फॉस्फोरस और पोटैशियम साथ मिलते हैं; इसका ग्रेड स्थानीय सिफारिश से मिलाकर चुनें।',
  SSP: 'सिंगल सुपर फॉस्फेट फॉस्फोरस के साथ कैल्शियम और सल्फर भी देता है; यह आमतौर पर बुवाई के समय जड़ क्षेत्र के पास डाला जाता है।',
  Compost: 'कंपोस्ट जैविक पदार्थ और धीरे-धीरे मिलने वाले पोषक तत्व देता है, जिससे मिट्टी की बनावट, पानी रोकने की क्षमता और सूक्ष्मजीव सक्रियता सुधरती है।',
  'Zinc Sulphate': 'जिंक सल्फेट जिंक की कमी पूरी करता है, जिससे अनाज और अन्य फसलों की बढ़त व उपज प्रभावित हो सकती है।',
};

const FERTILIZER_LABEL_HI = {
  Urea: 'यूरिया',
  DAP: 'DAP',
  MOP: 'MOP (पोटाश)',
  NPK: 'NPK',
  SSP: 'SSP (सिंगल सुपर फॉस्फेट)',
  Compost: 'कंपोस्ट',
  'Zinc Sulphate': 'जिंक सल्फेट',
};

const PARAM_LABEL_HI = {
  nitrogen: 'नाइट्रोजन',
  phosphorus: 'फॉस्फोरस',
  potassium: 'पोटैशियम',
  ph: 'मिट्टी का pH',
  organicCarbon: 'जैविक कार्बन',
  moisture: 'नमी',
  electricalConductivity: 'विद्युत चालकता',
};

const FEATURE_LABEL_HI = {
  soilPh: 'मिट्टी का pH',
  ph: 'मिट्टी का pH',
  nitrogen: 'नाइट्रोजन',
  phosphorus: 'फॉस्फोरस',
  potassium: 'पोटैशियम',
  organicCarbon: 'जैविक कार्बन',
  moisture: 'नमी',
  electricalConductivity: 'विद्युत चालकता',
  temperature: 'तापमान',
  humidity: 'हवा की नमी',
  rainfall: 'वर्षा',
  soilType: 'मिट्टी का प्रकार',
  cropType: 'फसल का प्रकार',
  growthStage: 'वृद्धि अवस्था',
  season: 'सीज़न',
  irrigationType: 'सिंचाई का प्रकार',
  previousCrop: 'पिछली फसल',
  region: 'क्षेत्र',
  fertilizerUsedLastSeason: 'पिछले सीज़न की खाद',
  yieldLastSeason: 'पिछले सीज़न की उपज',
};

const STATUS_HI = {
  Low: 'कम',
  Medium: 'मध्यम',
  High: 'अधिक',
  Optimal: 'आदर्श',
  Moderate: 'मध्यम',
  Poor: 'खराब',
  Normal: 'सामान्य',
  Excellent: 'उत्कृष्ट',
  Good: 'अच्छा',
};

const CONDITION_TYPE_HI = {
  'Fungal disease': 'फफूंद जनित रोग',
  'Bacterial disease': 'जीवाणु जनित रोग',
  'Viral disease': 'विषाणु जनित रोग',
  'Insect pest': 'कीट',
  'Healthy leaf': 'स्वस्थ पत्ती',
  'Pest damage': 'कीट से नुकसान',
};

const WEATHER_CONDITION_HI = [
  [/partly cloudy|partly sunny|mostly sunny/i, 'आंशिक बादल'],
  [/mostly cloudy|overcast|cloudy/i, 'बादल'],
  [/scattered (?:showers|thunderstorms)|isolated/i, 'कहीं-कहीं बारिश'],
  [/thunderstorm|thunder/i, 'आंधी-तूफान'],
  [/drizzle|light rain|shower/i, 'हल्की बारिश'],
  [/heavy rain|rain/i, 'बारिश'],
  [/snow|sleet|flurries/i, 'बर्फ़'],
  [/fog|mist/i, 'कोहरा'],
  [/haze|smoke|dust/i, 'धुंध'],
  [/windy|wind/i, 'तेज़ हवा'],
  [/clear|sunny/i, 'साफ़'],
];

const WIND_DIR_HI = {
  n: 'उत्तर', north: 'उत्तर', ne: 'उत्तर-पूर्व', northeast: 'उत्तर-पूर्व',
  e: 'पूर्व', east: 'पूर्व', se: 'दक्षिण-पूर्व', southeast: 'दक्षिण-पूर्व',
  s: 'दक्षिण', south: 'दक्षिण', sw: 'दक्षिण-पश्चिम', southwest: 'दक्षिण-पश्चिम',
  w: 'पश्चिम', west: 'पश्चिम', nw: 'उत्तर-पश्चिम', northwest: 'उत्तर-पश्चिम',
};

function pct(value, digits = 1) {
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

function deg(value) {
  return value === null || value === undefined ? null : `${Math.round(Number(value))}°C`;
}

function kmh(value) {
  return value === null || value === undefined ? null : `${Math.round(Number(value))} km/h`;
}

function clockLabelHi(local) {
  if (!local) return null;
  const hour = ((local.hours % 24) + 24) % 24;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  let part = 'रात';
  if (hour >= 5 && hour < 12) part = 'सुबह';
  else if (hour >= 12 && hour < 16) part = 'दोपहर';
  else if (hour >= 16 && hour < 20) part = 'शाम';
  return `${part} ${hour12} बजे`;
}

function weatherConditionHi(text) {
  if (!text) return '';
  for (const [pattern, hi] of WEATHER_CONDITION_HI) {
    if (pattern.test(text)) return hi;
  }
  return String(text).toLowerCase();
}

function windDirHi(text) {
  if (!text) return '';
  return WIND_DIR_HI[String(text).trim().toLowerCase()] || String(text).toLowerCase();
}

function soilNameHi(soilType) {
  return SOIL_HI[soilType]?.name || soilType;
}

function cropNameHi(key, fallback) {
  const label = fallback || key;
  // The five-option list uses the English crop label from context; keep the
  // Hindi name alongside it so the farmer can match it to seed packets.
  return label;
}

function fertilizerLabelHi(name) {
  return FERTILIZER_LABEL_HI[name] || name;
}

function featureLabelHi(feature) {
  return FEATURE_LABEL_HI[feature] || feature;
}

export function cropNoteHi(crop) {
  return CROP_HI[String(crop).toLowerCase()] || '';
}

export function fertilizerNoteHi(fertilizer) {
  return FERTILIZER_HI[fertilizer] || '';
}

function soilRulesHi(context) {
  const { soilType, confidence, probabilities = [] } = context;
  const info = SOIL_HI[soilType] || {};
  const name = soilNameHi(soilType);
  const others = probabilities.slice(1, 4).map((p) => `${p.soilType} (${pct(p.probability)})`).join(', ');
  const confident = confidence >= 0.75;
  return {
    title: `${name}: आपके खेत के लिए इसका क्या मतलब है`,
    summary: `फोटो मॉडल इस नमूने को ${pct(confidence)} विश्वास के साथ ${name} मानता है। ${info.summary || ''} फसल चुनने और इस मिट्टी की देखभाल की योजना बनाने के लिए नीचे दी गई बातें पढ़ें।`.replace(/\s+/g, ' ').trim(),
    sections: [
      {
        heading: 'यह मिट्टी क्या दर्शाती है',
        body: `${name}${info.alsoKnownAs ? ` (${info.alsoKnownAs})` : ''} ${info.summary || 'आपकी फोटो से अनुमानित मिट्टी का प्रकार है।'} इसकी मुख्य खूबियां हैं: ${(info.strengths || []).join('; ') || 'फसल नोट्स में बताई गई हैं'}।`,
      },
      {
        heading: 'इस मिट्टी के लिए उपयुक्त फसलें',
        body: `मिट्टी की जानकारी के अनुसार ${(info.bestCrops || []).join(', ') || 'स्थानीय परिस्थितियों के अनुसार फसलें'} उपयुक्त हैं। अंतिम चुनाव अपने सीज़न, सिंचाई और फसल सिफारिश वाले चरण से मिलाकर करें, जो आपके N, P, K, pH और मौसम के आंकड़े इस्तेमाल करता है।`,
      },
      {
        heading: 'Grad-CAM को कैसे पढ़ें',
        body: `Grad-CAM ओवरले फोटो के उन हिस्सों को रंगता है जिन्होंने मिट्टी-प्रकार मॉडल को सबसे ज़्यादा प्रभावित किया; गहरे/गर्म रंगों का असर ज़्यादा था। यह मॉडल का ध्यान समझाता है, मिट्टी का लैब परीक्षण नहीं है। मॉडल इस नतीजे पर ${confident ? 'काफ़ी भरोसेमंद' : 'सिर्फ़ मध्यम भरोसेमंद'} है${others ? `; अगली सबसे करीबी श्रेणियां थीं ${others}` : ''}।`,
      },
      {
        heading: 'देखभाल और सावधानी',
        body: `${info.watchouts?.length ? `इस मिट्टी में ध्यान रखने वाली बातें: ${info.watchouts.join('; ')}।` : 'बड़े खर्च या खाद देने से पहले स्थानीय मिट्टी की जांच करें।'} यह नतीजा केवल एक सहायक सलाह है; मिट्टी और खाद से जुड़े बड़े फैसले स्थानीय कृषि अधिकारी या लैब मिट्टी परीक्षण से पक्के करें।`,
      },
    ],
    actions: [
      'अपने खेत के आंकड़ों के साथ फसल सिफारिश वाले चरण पर आगे बढ़ें।',
      'बड़े फैसलों से पहले स्थानीय कृषि अधिकारी से मिट्टी के प्रकार की पुष्टि करें।',
      'अगर फोटो कम रोशनी में ली गई है, तो दिन की समान रोशनी में दोबारा लें।',
    ],
  };
}

function cropRulesHi(context) {
  const { topCrops = [], inputs = {}, soilType } = context;
  const top = topCrops[0];
  const second = topCrops[1];
  const gap = second ? top.probability - second.probability : 1;
  const cropList = topCrops
    .map((item, index) => `${index + 1}. ${cropNameHi(item.crop, item.label)} (${pct(item.probability)}): ${cropNoteHi(item.crop) || 'दिए गए खेत के आंकड़ों के लिए उपयुक्त'}`)
    .join('\n');
  const inputText = `N ${inputs.nitrogen} किग्रा/हेक्टेयर, P ${inputs.phosphorus} किग्रा/हेक्टेयर, K ${inputs.potassium} किग्रा/हेक्टेयर, pH ${inputs.ph}, ${inputs.temperature}°C, ${inputs.humidity}% नमी और ${inputs.rainfall} मिमी वर्षा`;
  const topName = top.label;
  const soilName = soilType ? soilNameHi(soilType) : '';
  return {
    title: `${topName} समेत आपकी मिट्टी के लिए शीर्ष फसल विकल्प`,
    summary: `मॉडल ${topName} को ${pct(top.probability)} अंकों के साथ पहले स्थान पर रखता है, उसके बाद ${topCrops.slice(1).map((item) => `${item.label} (${pct(item.probability)})`).join(', ')}। ये आपकी मिट्टी और मौसम की जानकारी से निकले मॉडल के अंक हैं, पकी हुई उपज की गारंटी नहीं।`,
    sections: [
      {
        heading: 'शीर्ष फसल आगे क्यों है',
        body: `${topName} आपके दर्ज आंकड़ों ${inputText}${soilName ? ` और ${soilName} मिट्टी` : ''} से मेल खाती है। ${cropNoteHi(top.crop) || top.note || ''} ${gap < 0.1 && second ? `${second.label} के मुकाबले बढ़त कम (${pct(gap)}) है, इसलिए शीर्ष दोनों को स्थानीय स्तर पर तुलना करने लायक विकल्प मानें।` : `यह दूसरे विकल्प ${second?.label || 'अगली फसल'} से ${pct(gap)} आगे है।`}`.replace(/\s+/g, ' ').trim(),
      },
      {
        heading: 'पांच विकल्प',
        body: cropList,
      },
      {
        heading: 'इन अंकों को कैसे पढ़ें',
        body: 'हर प्रतिशत आपके आंकड़ों से मेल खाने वाली फसलों के बीच मॉडल की सापेक्ष पसंद दिखाता है। यह अंक उपज का पूर्वानुमान नहीं है और इसमें बाज़ार भाव, मज़दूरी या पानी की उपलब्धता शामिल नहीं है, इसलिए बुवाई से पहले उन पर भी विचार करें।',
      },
      {
        heading: 'बुवाई से पहले',
        body: 'अपने सीज़न के लिए स्थानीय स्तर पर मंज़ूरशुदा किस्म चुनें और बीजोपचार व बुवाई का समय नज़दीकी कृषि विज्ञान केंद्र (KVK) या कृषि अधिकारी से पक्का करें। इसके बाद चुनी गई फसल की पोषण योजना के लिए खाद और कमी जांच वाला चरण चलाएं।',
      },
    ],
    actions: [
      `${topName}${second ? ` और ${second.label}` : ''} की स्थानीय उपज व बाज़ार की सलाह से तुलना करें।`,
      'इस टेस्ट के लिए खाद और कमी जांच वाले चरण पर आगे बढ़ें।',
      'बुवाई से पहले अंतिम फसल का चुनाव स्थानीय कृषि विशेषज्ञ से पक्का करें।',
    ],
  };
}

function fertilizerRulesHi(context) {
  const { topFertilizers = [], topFeatures = [], health, soilType, recommendedCrop } = context;
  const top = topFertilizers[0];
  const second = topFertilizers[1];
  const gap = second ? top.probability - second.probability : 1;
  const deficiencies = health.deficiencies || [];
  const topName = fertilizerLabelHi(top.fertilizer);
  const statusHi = STATUS_HI[health.status] || health.status;
  const deficiencyText = deficiencies.length
    ? deficiencies.map((item) => `${PARAM_LABEL_HI[item.key] || item.label} ${STATUS_HI[item.status] || item.status} है (${item.key === 'electricalConductivity' ? 'नमक की मात्रा ज़्यादा होने पर जल निकास सुधारें और सिंचाई का पानी जांचें।' : item.key === 'ph' ? 'मिट्टी परीक्षण और स्थानीय सलाह के अनुसार pH सुधारें।' : item.key === 'moisture' ? 'सिंचाई और मिट्टी में पानी रोकने की क्षमता सुधारें।' : item.key === 'organicCarbon' ? 'कंपोस्ट, गोबर की खाद या अन्य जैविक पदार्थ बढ़ाएं।' : `फसल की ज़रूरत के अनुसार ${PARAM_LABEL_HI[item.key] || item.label} की उपलब्धता बढ़ाएं।`})`).join(' ')
    : 'नाइट्रोजन, फॉस्फोरस, पोटैशियम, जैविक कार्बन, pH, नमी या लवणता में कोई बड़ी कमी नहीं मिली है।';
  const healthy = Object.entries(health.parameters || {})
    .filter(([, param]) => param.score === 100)
    .map(([key, param]) => PARAM_LABEL_HI[key] || param.label);
  const featureText = topFeatures
    .slice(0, 5)
    .map((feature) => `${featureLabelHi(feature.feature)} (${feature.shapValue > 0 ? 'सिफारिश की ओर' : 'सिफारिश से दूर'}, ${feature.shapValue.toFixed(3)})`)
    .join(', ');
  const soilName = soilType ? soilNameHi(soilType) : '';
  return {
    title: `मिट्टी स्वास्थ्य ${statusHi}: ${topName} की सिफारिश`,
    summary: `मिट्टी स्वास्थ्य स्कोर ${health.score}/100 (${statusHi}) है। ${pct(top.probability)} विश्वास के साथ ${topName} सबसे उपयुक्त खाद है${deficiencies.length ? `, और ${deficiencies.length} मानकों पर ध्यान देने की ज़रूरत है` : ', और कोई बड़ी कमी नहीं मिली'}।`,
    sections: [
      {
        heading: 'कमी की जांच',
        body: `सात मानकों में से ${healthy.length} पूरे अंक पाने वाले हैं${healthy.length ? ` (${healthy.join(', ')})` : ''}। ${deficiencyText}`,
      },
      {
        heading: `${topName} क्यों`,
        body: `${fertilizerNoteHi(top.fertilizer)} ${topName} का अंक ${pct(top.probability)} है${second ? ` और ${fertilizerLabelHi(second.fertilizer)} का ${pct(second.probability)}` : ''}; ${gap < 0.1 && second ? `शीर्ष दोनों करीब हैं (अंतर ${pct(gap)}), इसलिए उपलब्धता और कीमत की स्थानीय तुलना करें।` : 'मॉडल की पसंद साफ़ है।'} ${recommendedCrop ? `यह योजना आपकी सुझाई गई फसल ${recommendedCrop} के अनुरूप है।` : ''}`.replace(/\s+/g, ' ').trim(),
      },
      {
        heading: 'मॉडल को किसने प्रभावित किया',
        body: `SHAP मान बताते हैं कि हर आंकड़े ने इस खेत${soilName ? ` (${soilName})` : ''} की खाद सिफारिश को कितना प्रभावित किया। सबसे मज़बूत कारण रहे: ${featureText || 'आपके आंकड़ों के मुख्य पोषक तत्व'}। धनात्मक मान ${topName} की ओर धकेलते हैं और ऋणात्मक मान उससे दूर। जैविक कार्बन, नमी और मिट्टी का pH जैसे आंकड़े अक्सर सीधे पोषक तत्वों जितने ही मायने रखते हैं।`,
      },
      {
        heading: 'सुरक्षित इस्तेमाल',
        body: 'सही मात्रा, ग्रेड और समय स्थानीय कृषि अधिकारी या अपनी मिट्टी परीक्षण रिपोर्ट से पक्का करें; सिर्फ़ खुराक बढ़ाकर न दें। जहां सलाह हो वहां नाइट्रोजन को हिस्सों में दें, अच्छी तरह सड़ी कंपोस्ट या गोबर की खाद मिलाएं और ज़रूरत से ज़्यादा खाद से बचें जिससे पैसा बर्बाद हो या मिट्टी को नुकसान पहुंचे। बदलाव देखने के लिए सीज़न के बाद दोबारा मिट्टी जांच कराएं।',
      },
    ],
    actions: [
      `खरीदने से पहले ${topName} के बारे में स्थानीय विक्रेता या कृषि अधिकारी से सलाह लें।`,
      'PDF रिपोर्ट डाउनलोड करके अपने खेत के रिकॉर्ड के साथ रखें।',
      'फसल कटाई के बाद मिट्टी की दोबारा जांच कराएं और स्वास्थ्य स्कोर की तुलना करें।',
    ],
  };
}

function weatherRulesHi(context) {
  const current = context.current || {};
  const today = context.today || null;
  const next24 = context.next24h || {};
  const outlook = context.rainOutlook || null;
  const history = context.history24h || null;
  const advisories = Array.isArray(context.advisories) ? context.advisories : [];
  const alerts = Array.isArray(context.officialAlerts) ? context.officialAlerts : [];
  const nextDays = Array.isArray(context.nextDays) ? context.nextDays : [];
  const place = context.location || 'आपका खेत';

  const nowParts = [];
  if (current.condition) nowParts.push(weatherConditionHi(current.condition));
  if (deg(current.temperatureC)) nowParts.push(`${deg(current.temperatureC)}${deg(current.feelsLikeC) && deg(current.feelsLikeC) !== deg(current.temperatureC) ? ` (महसूस होगा ${deg(current.feelsLikeC)})` : ''}`);
  if (current.humidity !== null && current.humidity !== undefined) nowParts.push(`${Math.round(current.humidity)}% नमी`);
  if (kmh(current.windKmh)) nowParts.push(`हवा ${kmh(current.windKmh)}${current.windDirection ? ` (${windDirHi(current.windDirection)} दिशा से)` : ''}`);
  if (current.rainChancePercent !== null && current.rainChancePercent !== undefined) nowParts.push(`${Math.round(current.rainChancePercent)}% बारिश की संभावना`);
  const nowText = nowParts.length
    ? `इस समय ${place} में मौसम ${nowParts.join(', ')} है।`
    : `${place} के मौसम के आंकड़े इस समय सीमित हैं।`;

  const todayText = today
    ? `आज अधिकतम तापमान ${deg(today.maxC) || 'उपलब्ध नहीं'} और न्यूनतम ${deg(today.minC) || 'उपलब्ध नहीं'} रह सकता है${today.condition ? `, मुख्य रूप से ${weatherConditionHi(today.condition)}` : ''}${today.rainChancePercent !== null && today.rainChancePercent !== undefined ? `, ${Math.round(today.rainChancePercent)}% बारिश की संभावना` : ''}।`
    : '';
  let rainText = '';
  if (outlook && outlook.maxProbability !== null && outlook.maxProbability !== undefined) {
    if (outlook.firstRain) {
      const first = outlook.firstRain;
      const when = clockLabelHi(first.local);
      rainText = `बारिश ${when ? `लगभग ${when}` : 'अगले 24 घंटों में'} शुरू हो सकती है (${Math.round(first.probabilityPercent)}% संभावना)${outlook.totalMm > 0 ? `, अगले 24 घंटों में लगभग ${outlook.totalMm} मिमी बारिश की उम्मीद` : ''}।`;
    } else if (outlook.maxProbability >= 25) {
      rainText = `अगले 24 घंटों में बारिश की संभावना ${Math.round(outlook.maxProbability)}% तक पहुंच सकती है${outlook.totalMm > 0 ? `, लगभग ${outlook.totalMm} मिमी बारिश हो सकती है` : ''}।`;
    } else {
      rainText = `अगले 24 घंटों में कोई खास बारिश की उम्मीद नहीं है (अधिकतम संभावना ${Math.round(outlook.maxProbability)}%)।`;
    }
  }
  const trendText = next24.maxTempC !== null && next24.maxTempC !== undefined && next24.minTempC !== null && next24.minTempC !== undefined
    ? `अगले 24 घंटों में तापमान लगभग ${deg(next24.minTempC)} से ${deg(next24.maxTempC)} के बीच रह सकता है${kmh(next24.maxGustKmh) ? `, और हवा के झोंके ${kmh(next24.maxGustKmh)} तक जा सकते हैं` : ''}।`
    : '';

  const advisoryLines = advisories
    .slice(0, 4)
    .map((item) => `${item.titleHi || item.title}${(item.windowHi || item.window) ? ` (${item.windowHi || item.window})` : ''}: ${item.actionHi || item.action}`);
  const actionLines = advisories.slice(0, 3).map((item) => item.actionHi || item.action);
  const alertText = alerts.length
    ? `आधिकारिक चेतावनियां: ${alerts.map((alert) => `${alert.title}${alert.area ? ` (${alert.area})` : ''}`).join('; ')}। स्थानीय प्रशासन के निर्देश मानें।`
    : '';

  const dayLines = nextDays.slice(0, 3).map((day) => (
    `${day.date || 'आने वाला दिन'}: ${weatherConditionHi(day.condition) || 'मौसम की जानकारी उपलब्ध'}${deg(day.maxC) ? `, अधिकतम ${deg(day.maxC)}` : ''}${deg(day.minC) ? ` / न्यूनतम ${deg(day.minC)}` : ''}${day.rainChancePercent !== null && day.rainChancePercent !== undefined ? `, ${Math.round(day.rainChancePercent)}% बारिश की संभावना` : ''}`
  )).join('। ');
  const historyText = history && history.totalRainMm !== null && history.totalRainMm !== undefined
    ? `पिछले 24 घंटों में तापमान ${deg(history.minTempC) || 'उपलब्ध नहीं'} से ${deg(history.maxTempC) || 'उपलब्ध नहीं'} के बीच रहा, ${history.totalRainMm} मिमी बारिश हुई${history.maxGustKmh ? ` और हवा के झोंके ${kmh(history.maxGustKmh)} तक पहुंचे` : ''}।`
    : '';

  return {
    title: `${place} के लिए मौसम फील्ड नोट`,
    summary: `${nowText} ${todayText} ${rainText}`.replace(/\s+/g, ' ').trim(),
    sections: [
      {
        heading: 'अभी का मौसम',
        body: nowText,
      },
      {
        heading: 'अगले 24 घंटे और बारिश',
        body: [todayText, rainText, trendText].filter(Boolean).join(' ') || 'इस समय घंटेवार पूर्वानुमान की जानकारी उपलब्ध नहीं है।',
      },
      {
        heading: 'खेत में क्या करें',
        body: advisoryLines.length
          ? `${advisoryLines.join(' ')}${alertText ? ` ${alertText}` : ''}`
          : 'अगले 24 घंटों में मौसम का कोई बड़ा तनाव संकेत नहीं है। अपना सामान्य खेत काम जारी रखें और छिड़काव या सिंचाई से पहले फिर देखें।',
      },
      {
        heading: 'आगे का अनुमान',
        body: [
          dayLines ? `आने वाले दिन — ${dayLines}` : '',
          historyText,
          alertText && !advisoryLines.length ? alertText : '',
          'यह नोट इस पेज पर दिख रहे मौसम आंकड़ों पर आधारित सहायक सलाह है। काम शुरू करने से पहले आधिकारिक चेतावनियां और खेत की असली स्थिति देखें।',
        ].filter(Boolean).join(' '),
      },
    ],
    actions: [
      ...(actionLines.length ? actionLines : ['छिड़काव या सिंचाई से पहले मौसम पेज फिर देखें।']),
      alertText ? 'स्थानीय प्रशासन के निर्देश और मौसम चेतावनियां मानें।' : 'बड़े खेत फैसलों की पुष्टि स्थानीय कृषि अधिकारी से करें।',
      'खेत का काम या सिंचाई शुरू करने से पहले पूर्वानुमान दोबारा देखें।',
    ].slice(0, 4),
  };
}

function plantDiseaseRulesHi(context) {
  const { crop, condition, healthy, confidence = 0, predictions = [], guide = {} } = context;
  const second = predictions[1];
  const confident = Number(confidence) >= 0.75;
  const runnerUp = second
    ? `${second.crop} ${second.healthy ? 'स्वस्थ पत्ती' : second.condition} (${pct(second.probability)})`
    : 'अगला विकल्प';
  const confidenceText = confident
    ? 'मॉडल को इस शीर्ष नतीजे पर काफ़ी भरोसा है'
    : `मॉडल को सिर्फ़ मध्यम भरोसा है${second ? `; सबसे करीबी विकल्प ${runnerUp} है, इसलिए दिखने वाले लक्षण ध्यान से मिलाएं` : ''}`;
  const typeHi = CONDITION_TYPE_HI[guide.conditionType] || 'पौधों की समस्या';
  const label = healthy ? `${crop} · स्वस्थ` : `${crop} · ${condition}`;
  const title = healthy
    ? `${crop} की पत्ती स्वस्थ दिखती है`
    : `${crop} पर ${condition}: क्या देखें और आगे क्या करें`;
  const summary = (healthy
    ? `पत्ती फोटो मॉडल ${crop} की इस पत्ती को ${pct(confidence)} विश्वास के साथ स्वस्थ मानता है। शुरुआती समस्याओं को पकड़ने के लिए नज़र बनाए रखें।`
    : `पत्ती फोटो मॉडल ${crop} पर ${condition} को ${pct(confidence)} विश्वास के साथ पहचानता है (${typeHi})। नीचे दी गई बातें पढ़ें और किसी भी इलाज की पुष्टि स्थानीय स्तर पर कराएं।`
  ).replace(/\s+/g, ' ').trim();
  const riskText = healthy
    ? 'फसल स्वस्थ रहे तो इस पत्ती से कोई नुकसान की उम्मीद नहीं है, लेकिन शुरुआती धब्बे या कीट आसानी से छूट जाते हैं और जल्दी पकड़ने पर उन्हें संभालना सस्ता पड़ता है।'
    : `अनदेखा छोड़ने पर ${guide.conditionType === 'Insect pest' ? 'यह कीट' : 'यह रोग'} और पत्तियों तक फैल सकता है और पौधे का स्वस्थ पत्ती क्षेत्र घटाता है, जिससे बढ़त कमज़ोर होती है और उपज व गुणवत्ता गिर सकती है।`;
  const remedyText = healthy
    ? 'साप्ताहिक निगरानी रखें, संतुलित पोषण और पौधों के बीच उचित दूरी बनाए रखें, और ज़्यादा नाइट्रोजन से बचें जिससे नरम बढ़त होती है।'
    : 'सबसे पहले कम खर्च वाले और बिना दवा वाले कदम उठाएं: प्रभावित पत्तियां या पौधे हटाकर नष्ट करें, खेत की सफाई रखें, पौधों के बीच हवा का आवागमन बढ़ाएं, पानी सही तरीके से दें, रोग सहने वाली किस्में चुनें और नियमित निगरानी करें।';
  const medicineText = healthy
    ? 'स्वस्थ पत्ती के लिए किसी दवा की ज़रूरत नहीं है। साप्ताहिक निगरानी रखें, संतुलित खाद और उचित दूरी बनाए रखें और ज़्यादा नाइट्रोजन से बचें।'
    : `इस ऑफ़लाइन गाइड से किसी खास दवा का नाम नहीं बताया जा सकता। स्थानीय कृषि अधिकारी या कृषि विज्ञान केंद्र से ${crop} पर ${condition} के लिए लेबल किए गए उत्पाद की सलाह लें। सिर्फ़ लेबल पर लिखी मात्रा ही इस्तेमाल करें, दिन के ठंडे समय में पत्तियों के दोनों तरफ अच्छी तरह छिड़काव करें, बताया गया अंतराल और फसल कटाई से पहले की प्रतीक्षा अवधि मानें, और सक्रिय तत्व बदलते रहें ताकि प्रतिरोध न बने। छिड़काव के समय पूरी बाजू के कपड़े, दस्ताने और मास्क पहनें, और बच्चों व पशुओं को दूर रखें।`;
  // Mirrors the English actions array length: two practical steps plus the
  // officer confirmation, and the extra scan tip for a diseased leaf.
  const actions = healthy
    ? [
      'साप्ताहिक निगरानी रखें और पत्तियों के नीचे की तरफ शुरुआती कीट या धब्बे देखें।',
      'संतुलित खाद और पौधों के बीच उचित दूरी बनाए रखें।',
      'किसी भी रासायनिक इलाज, उत्पाद और मात्रा की पुष्टि स्थानीय कृषि अधिकारी से करें।',
    ]
    : [
      'प्रभावित पत्तियां या पौधे हटाकर नष्ट करें और खेत की सफाई रखें।',
      'नियमित निगरानी रखें और पौधों के बीच हवा का आवागमन ठीक रखें।',
      'किसी भी रासायनिक इलाज, उत्पाद और मात्रा की पुष्टि स्थानीय कृषि अधिकारी से करें।',
      'अगर धब्बे या नुकसान फैल रहे हैं तो दूसरी पत्ती भी स्कैन करें।',
    ];

  return {
    title,
    summary,
    sections: [
      {
        heading: 'पत्ती क्या दिखाती है',
        body: `${label} शीर्ष मेल है (${pct(confidence)})। ${confidenceText}। यह ${typeHi} की श्रेणी में आता है। ${riskText}`.replace(/\s+/g, ' ').trim(),
      },
      {
        heading: 'यह कैसे फैलता है',
        body: healthy
          ? 'स्वस्थ पत्ती संक्रमण का स्रोत नहीं है, लेकिन आसपास के पौधों पर शुरुआती लक्षण हो सकते हैं जो आसानी से नज़र नहीं आते।'
          : 'यह समस्या हवा, पानी की बौछार, संक्रमित बीज-पौध या कीटों के ज़रिए पास के पौधों तक पहुंच सकती है। ज़्यादा नमी, लंबे समय तक गीली पत्तियां और पौधों के बीच कम हवा इसके फैलाव को बढ़ाते हैं। अपने क्षेत्र और सीज़न में इसके फैलाव के बारे में स्थानीय कृषि अधिकारी से पूछें।',
      },
      {
        heading: 'तुरंत करने वाले उपाय',
        body: `पहले कम खर्च वाले और बिना दवा वाले कदम उठाएं। ${remedyText}`,
      },
      {
        heading: 'दवा और उसका सही इस्तेमाल',
        body: medicineText,
      },
      {
        heading: 'कदम उठाने से पहले',
        body: `यह नोट एक ही पत्ती की फोटो से बना है, इसलिए यह पक्का निदान नहीं बल्कि सहायक सलाह है। ${confident ? 'भरोसा ज़्यादा है, फिर भी दूसरी समस्याएं मिलती-जुलती दिख सकती हैं।' : 'भरोसा मध्यम है, इसलिए पत्ती को ऊपर बताए लक्षणों से मिलाएं और करीबी विकल्पों से तुलना करें।'} बड़े इलाज के फैसले स्थानीय कृषि अधिकारी या कृषि विज्ञान केंद्र से पक्के करें।`,
      },
    ],
    actions: actions.slice(0, 4),
  };
}

export function buildHindiRules(stage, context) {
  if (stage === 'soil') return soilRulesHi(context);
  if (stage === 'crop') return cropRulesHi(context);
  if (stage === 'fertilizer') return fertilizerRulesHi(context);
  if (stage === 'weather') return weatherRulesHi(context);
  if (stage === 'plant_disease') return plantDiseaseRulesHi(context);
  throw new Error(`Unknown explanation stage: ${stage}`);
}

export {
  CROP_HI,
  FERTILIZER_HI,
  SOIL_HI,
  STATUS_HI,
  PARAM_LABEL_HI,
};
