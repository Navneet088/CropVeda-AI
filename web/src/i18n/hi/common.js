// Shared interface copy: actions, statuses, field labels, crop and soil names,
// soil-health labels and common server messages. Domain pages keep their own
// copy in the sibling files.

export default {
  // Common actions and states
  'Loading…': 'लोड हो रहा है…',
  'Fetching the saved result.': 'सेव किया गया नतीजा लाया जा रहा है।',
  'Try again': 'फिर कोशिश करें',
  'Try again.': 'फिर कोशिश करें।',
  'Save': 'सेव करें',
  'Saving…': 'सेव हो रहा है…',
  'Saved': 'सेव हो गया',
  'Cancel': 'रद्द करें',
  'Confirm': 'पक्का करें',
  'Working…': 'काम जारी है…',
  'Select…': 'चुनें…',
  'Back': 'वापस',
  'Close': 'बंद करें',
  'Remove': 'हटाएं',
  'View': 'देखें',
  'Continue': 'आगे बढ़ें',
  'Refresh': 'रीफ़्रेश करें',
  'Optional': 'वैकल्पिक',
  'Required': 'ज़रूरी',
  'Show more': 'और दिखाएं',
  'Show less': 'कम दिखाएं',
  'Note': 'ध्यान दें',
  'Tip': 'सुझाव',
  'New': 'नया',
  'Done': 'हो गया',
  'Edit': 'बदलें',
  'Delete': 'हटाएं',
  'Open': 'खोलें',

  // Common server / request errors
  'Could not reach the server. Check your connection and try again.':
    'सर्वर से संपर्क नहीं हो सका। अपना कनेक्शन जांचें और फिर कोशिश करें।',
  'Something went wrong. Please try again.': 'कुछ गड़बड़ हो गई। कृपया फिर कोशिश करें।',
  'Session expired. Please sign in again.': 'सत्र समाप्त हो गया। कृपया दोबारा साइन इन करें।',
  'You need to sign in again.': 'आपको दोबारा साइन इन करना होगा।',
  'Not found.': 'नहीं मिला।',
  'Too many requests. Please wait a moment and try again.':
    'बहुत ज़्यादा अनुरोध हो गए। थोड़ी देर रुककर फिर कोशिश करें।',
  'The request timed out. Please try again.': 'अनुरोध का समय समाप्त हो गया। कृपया फिर कोशिश करें।',
  'The server is busy right now. Please try again in a moment.':
    'सर्वर इस समय व्यस्त है। कृपया थोड़ी देर बाद फिर कोशिश करें।',
  'Request failed.': 'अनुरोध विफल रहा।',

  // Exact server messages (auth, profile, uploads, weather, mandi)
  'Enter a valid email address.': 'मान्य ईमेल पता लिखें।',
  'Password must be at least 10 characters.': 'पासवर्ड कम से कम 10 अक्षरों का होना चाहिए।',
  'Password must be at most 128 characters.': 'पासवर्ड अधिकतम 128 अक्षरों का हो सकता है।',
  'Enter your full name.': 'अपना पूरा नाम लिखें।',
  'Name must be at most 120 characters.': 'नाम अधिकतम 120 अक्षरों का हो सकता है।',
  'Password must include at least one letter and one number.': 'पासवर्ड में कम से कम एक अक्षर और एक अंक होना चाहिए।',
  'Choose a less common password.': 'कोई कम आम पासवर्ड चुनें।',
  'Enter your password.': 'अपना पासवर्ड लिखें।',
  'Google credential is missing.': 'Google की पुष्टि नहीं मिली।',
  'Choose a supported language.': 'समर्थित भाषा चुनें।',
  'Provide at least one field to update.': 'बदलने के लिए कम से कम एक जानकारी दें।',
  'Timezone name is too long.': 'टाइमज़ोन का नाम बहुत लंबा है।',
  'Choose a valid state.': 'मान्य राज्य चुनें।',
  'Choose a valid Indian state or union territory.': 'भारत का मान्य राज्य या केंद्रशासित प्रदेश चुनें।',
  'Choose a specific state or union territory.': 'कोई खास राज्य या केंद्रशासित प्रदेश चुनें।',
  'Choose a valid anaaj.': 'मान्य अनाज चुनें।',
  'Choose a valid state and anaaj.': 'मान्य राज्य और अनाज चुनें।',
  'Choose a soil photo to analyse.': 'विश्लेषण के लिए मिट्टी की फोटो चुनें।',
  'A JPG, PNG or WebP photo is required.': 'JPG, PNG या WebP फोटो ज़रूरी है।',
  'Please choose a photo to upload.': 'अपलोड करने के लिए फोटो चुनें।',
  'Latitude must be between -90 and 90.': 'अक्षांश -90 और 90 के बीच होना चाहिए।',
  'Longitude must be between -180 and 180.': 'देशांतर -180 और 180 के बीच होना चाहिए।',

  // Field / validation labels (also used by server message patterns)
  'Search text': 'खोज शब्द',
  'Location name': 'स्थान का नाम',
  'Soil pH': 'मिट्टी का pH',
  'Organic carbon': 'जैविक कार्बन',
  'Electrical conductivity': 'विद्युत चालकता',
  'Fertilizer used last season': 'पिछले सीज़न में इस्तेमाल की गई खाद',
  'Yield last season': 'पिछले सीज़न की उपज',
  'Farm name': 'खेत का नाम',
  'Location': 'स्थान',
  'soil type': 'मिट्टी का प्रकार',
  'crop type': 'फसल का प्रकार',
  'growth stage': 'वृद्धि अवस्था',
  'season': 'सीज़न',
  'irrigation type': 'सिंचाई का प्रकार',
  'previous crop': 'पिछली फसल',
  'region': 'क्षेत्र',
  'Nitrogen': 'नाइट्रोजन',
  'Phosphorus': 'फॉस्फोरस',
  'Potassium': 'पोटैशियम',
  'pH': 'pH',
  'Moisture': 'नमी',
  'Temperature': 'तापमान',
  'Humidity': 'हवा की नमी',
  'Rainfall': 'वर्षा',
  'Soil type': 'मिट्टी का प्रकार',
  'Crop type': 'फसल का प्रकार',
  'Growth stage': 'वृद्धि अवस्था',
  'Season': 'सीज़न',
  'Irrigation type': 'सिंचाई का प्रकार',
  'Previous crop': 'पिछली फसल',
  'Region': 'क्षेत्र',

  // Validation sentences used on the client
  '{label} is required.': '{label} ज़रूरी है।',
  'Enter {label} as a number.': '{label} एक संख्या में लिखें।',
  '{label} must be between {min} and {max}.': '{label} {min} और {max} के बीच होना चाहिए।',

  // Soil classes
  'Black Soil': 'काली मिट्टी',
  'Cinder Soil': 'सिंडर मिट्टी',
  'Laterite Soil': 'लेटराइट मिट्टी',
  'Peat Soil': 'पीट मिट्टी',
  'Yellow Soil': 'पीली मिट्टी',

  // Crops
  'Apple': 'सेब',
  'Banana': 'केला',
  'Black Gram': 'उड़द',
  'Chickpea': 'चना',
  'Coconut': 'नारियल',
  'Coffee': 'कॉफ़ी',
  'Cotton': 'कपास',
  'Grapes': 'अंगूर',
  'Jute': 'जूट',
  'Kidney Beans': 'राजमा',
  'Lentil': 'मसूर',
  'Maize': 'मक्का',
  'Mango': 'आम',
  'Moth Beans': 'मोठ',
  'Mung Bean': 'मूंग',
  'Muskmelon': 'खरबूजा',
  'Orange': 'संतरा',
  'Papaya': 'पपीता',
  'Pigeon Peas': 'अरहर',
  'Pomegranate': 'अनार',
  'Rice': 'धान',
  'Watermelon': 'तरबूज़',

  // Fertilizers
  'Urea': 'यूरिया',
  'DAP': 'DAP',
  'MOP': 'MOP (पोटाश)',
  'NPK': 'NPK',
  'SSP': 'SSP',
  'Compost': 'कंपोस्ट',
  'Zinc Sulphate': 'जिंक सल्फेट',

  // Categorical options
  'Clay': 'चिकनी मिट्टी',
  'Loamy': 'दोमट मिट्टी',
  'Sandy': 'बलुई मिट्टी',
  'Silt': 'गाद मिट्टी',
  'Potato': 'आलू',
  'Sugarcane': 'गन्ना',
  'Tomato': 'टमाटर',
  'Wheat': 'गेहूं',
  'Flowering': 'फूल आने की अवस्था',
  'Harvest': 'कटाई',
  'Sowing': 'बुवाई',
  'Vegetative': 'बढ़वार की अवस्था',
  'Kharif': 'खरीफ़',
  'Rabi': 'रबी',
  'Zaid': 'ज़ायद',
  'Canal': 'नहर',
  'Drip': 'ड्रिप',
  'Rainfed': 'वर्षा आधारित',
  'Sprinkler': 'स्प्रिंकलर',
  'Central': 'मध्य',
  'East': 'पूर्व',
  'North': 'उत्तर',
  'South': 'दक्षिण',
  'West': 'पश्चिम',

  // Soil health statuses
  'Low': 'कम',
  'Medium': 'मध्यम',
  'High': 'अधिक',
  'Optimal': 'आदर्श',
  'Moderate': 'मध्यम',
  'Poor': 'खराब',
  'Normal': 'सामान्य',
  'Excellent': 'उत्कृष्ट',
  'Good': 'अच्छा',
  'Very low': 'बहुत कम',
  'Very high': 'बहुत अधिक',
  'Slightly low': 'थोड़ी कम',
  'Slightly high': 'थोड़ी अधिक',

  // Soil health advice from the server
  'Increase nitrogen availability using suitable nitrogen fertilizer or organic manure.':
    'उपयुक्त नाइट्रोजन खाद या जैविक खाद से नाइट्रोजन की उपलब्धता बढ़ाएं।',
  'Improve phosphorus availability using an appropriate phosphorus source.':
    'उपयुक्त फॉस्फोरस स्रोत से फॉस्फोरस की उपलब्धता सुधारें।',
  'Consider potassium supplementation based on crop requirement.':
    'फसल की ज़रूरत के अनुसार पोटैशियम देने पर विचार करें।',
  'Increase organic matter using compost, FYM or suitable organic amendments.':
    'कंपोस्ट, गोबर की खाद या अन्य उपयुक्त जैविक पदार्थों से मिट्टी में जैविक पदार्थ बढ़ाएं।',
  'pH requires correction based on soil testing and local agronomic recommendations.':
    'मिट्टी परीक्षण और स्थानीय कृषि सलाह के आधार पर pH सुधारें।',
  'Improve irrigation and soil-water management.':
    'सिंचाई और मिट्टी में पानी के प्रबंधन को सुधारें।',
  'Monitor salinity and improve drainage/irrigation management.':
    'लवणता पर नज़र रखें और जल निकास व सिंचाई का प्रबंधन सुधारें।',
  'Maintain current soil management practices and monitor soil parameters regularly.':
    'मिट्टी की मौजूदा देखभाल जारी रखें और मिट्टी के मानकों की नियमित निगरानी करें।',

  // Upload / camera
  'Add a photo of your soil': 'अपनी मिट्टी की फोटो जोड़ें',
  'A clear, well-lit close-up of topsoil from your field works best — a handful on a plain sheet or in your palm, with the whole frame filled by soil.':
    'अपने खेत की ऊपरी मिट्टी की साफ़, अच्छी रोशनी में ली गई नज़दीकी फोटो सबसे अच्छी रहती है — एक मुट्ठी मिट्टी सादे कागज़ या हथेली पर रखें और पूरी फ्रेम में मिट्टी भर दें।',
  'Take a soil photo': 'मिट्टी की फोटो लें',
  'Hold the camera close to the soil in even daylight and keep the frame steady.':
    'दिन की समान रोशनी में कैमरे को मिट्टी के पास रखें और फ्रेम स्थिर रखें।',
  'Photos are used only for this prediction and are kept in a temporary cache that clears itself.':
    'फोटो सिर्फ़ इस अनुमान के लिए इस्तेमाल होती हैं और एक अस्थायी कैश में रखी जाती हैं जो अपने आप साफ़ हो जाता है।',
  'Choose photo': 'फोटो चुनें',
  'Take photo': 'फोटो लें',
  'Upload a JPG, PNG or WebP photo.': 'JPG, PNG या WebP फोटो अपलोड करें।',
  'That photo is larger than {size}. Choose a smaller one.':
    'यह फोटो {size} से बड़ी है। छोटी फोटो चुनें।',
  'JPG, PNG or WebP · up to {size}': 'JPG, PNG या WebP · अधिकतम {size}',
  'Close camera': 'कैमरा बंद करें',
  'Capture photo': 'फोटो खींचें',
  'Camera capture needs a secure connection (HTTPS or localhost). Upload a photo instead.':
    'कैमरा इस्तेमाल करने के लिए सुरक्षित कनेक्शन (HTTPS या localhost) ज़रूरी है। इसके बजाय फोटो अपलोड करें।',
  'Camera capture is not supported in this browser. Upload a photo instead.':
    'इस ब्राउज़र में कैमरा काम नहीं करता। इसके बजाय फोटो अपलोड करें।',
  'Could not open the camera. Allow camera access in your browser, or upload a photo instead.':
    'कैमरा नहीं खुल सका। ब्राउज़र में कैमरे की अनुमति दें, या इसके बजाय फोटो अपलोड करें।',
  'Could not capture the photo. Please try again.': 'फोटो नहीं खींची जा सकी। कृपया फिर कोशिश करें।',

  // Saved artifacts
  'Image no longer kept': 'तस्वीर अब सेव नहीं रखी गई',
  'Grad-CAM overlay no longer available': 'Grad-CAM ओवरले अब उपलब्ध नहीं है',
  'Photos and charts are cleared automatically about {minutes} minutes after your last step. Your saved scores and notes stay in your history.':
    'आपके आख़िरी चरण के लगभग {minutes} मिनट बाद फोटो और चार्ट अपने आप हटा दिए जाते हैं। आपके सेव किए स्कोर और नोट्स इतिहास में बने रहते हैं।',
  'Soil photo used for the analysis': 'विश्लेषण में इस्तेमाल की गई मिट्टी की फोटो',
  'Grad-CAM overlay showing which parts of the photo influenced the prediction':
    'Grad-CAM ओवरले जो दिखाता है कि फोटो के किन हिस्सों ने अनुमान को प्रभावित किया',
  'Grad-CAM': 'Grad-CAM',
  'Original': 'मूल फोटो',
  'Compare the original soil photo with the Grad-CAM overlay':
    'मूल मिट्टी की फोटो की Grad-CAM ओवरले से तुलना करें',
  '{pos}% Grad-CAM overlay': '{pos}% Grad-CAM ओवरले',
  'Warm areas in the overlay had the most influence on the soil-type prediction; cooler areas had less. Drag the handle to compare. Grad-CAM shows where the model looked, not a measured soil property.':
    'ओवरले के गर्म हिस्सों ने मिट्टी के प्रकार के अनुमान पर सबसे ज़्यादा असर डाला; ठंडे हिस्सों का असर कम रहा। तुलना के लिए हैंडल खींचें। Grad-CAM बताता है कि मॉडल ने कहां देखा, यह मिट्टी का मापा गुण नहीं है।',

  // Health gauge
  'Soil health score {score} out of 100, rated {status}':
    'मिट्टी स्वास्थ्य स्कोर 100 में से {score}, रेटिंग {status}',
  'out of 100': '100 में से',

  // Test steps
  'Test steps': 'जांच के चरण',
  'Step one': 'पहला चरण',
  'Step two': 'दूसरा चरण',
  'Step three': 'तीसरा चरण',
  'Soil photo': 'मिट्टी की फोटो',
  'Crop match': 'फसल मिलान',
  'Fertilizer & deficiency': 'खाद और कमी जांच',
  '(completed)': '(पूरा हुआ)',

  // AI explanation panel
  'Field note': 'फ़ील्ड नोट',
  'Based only on this test’s values. It is a decision aid, not a laboratory report':
    'सिर्फ़ इस जांच के आंकड़ों पर आधारित। यह एक सहायक सलाह है, लैब रिपोर्ट नहीं',
  'AI-assisted · {provider}': 'AI की मदद से · {provider}',
  'Agronomy guide': 'कृषि गाइड',
  'Rewrite note': 'नोट दोबारा लिखें',
  'Rewriting…': 'दोबारा लिखा जा रहा है…',
  'The note could not be rewritten right now. Please try again.':
    'नोट अभी दोबारा नहीं लिखा जा सका। कृपया फिर कोशिश करें।',
  'Medicine options': 'दवा के विकल्प',
  'Medicine options · active ingredients only': 'दवा के विकल्प · केवल सक्रिय तत्व',
  'No brand names or fixed doses. Follow the product label and confirm with a local agriculture officer before buying or spraying.':
    'ब्रांड के नाम या तय मात्रा नहीं दी गई है। खरीदने या छिड़काव से पहले उत्पाद का लेबल पढ़ें और स्थानीय कृषि अधिकारी से पुष्टि करें।',
  'What it does': 'यह क्या करती है',
  'How to use': 'कैसे इस्तेमाल करें',
  'Safety': 'सुरक्षा',
  'Next steps': 'आगे के कदम',
  'AI-assisted explanation ({provider})': 'AI की मदद से लिखा गया विवरण ({provider})',
  'The live AI note was unavailable, so this uses the built-in agronomy guide':
    'लाइव AI नोट उपलब्ध नहीं था, इसलिए यह अंदरूनी कृषि गाइड से लिखा गया है',
  'Written from the CropVeda AI agronomy guide': 'CropVeda AI की कृषि गाइड से लिखा गया',
  'Read in both languages': 'दोनों भाषाओं में पढ़ें',
  'Show this note in Hindi and English together': 'इस नोट को हिंदी और अंग्रेज़ी दोनों में एक साथ देखें',
  'English': 'English',
  'Hindi': 'हिंदी',
  'This saved note has no Hindi version yet. Tap “Rewrite note” to generate both languages.':
    'इस सेव किए गए नोट का हिंदी संस्करण अभी नहीं है। दोनों भाषाओं में नया नोट बनाने के लिए “नोट दोबारा लिखें” दबाएं।',
  'This part is shown in English because a Hindi version is not available.':
    'यह हिस्सा अंग्रेज़ी में दिख रहा है क्योंकि हिंदी संस्करण उपलब्ध नहीं है।',
  'Read the title, summary, sections and next steps in the selected language.':
    'चुनी हुई भाषा में शीर्षक, सारांश, हिस्से और आगे के कदम पढ़ें।',
  'Fungicide': 'फफूंदनाशक',
  'Bactericide': 'जीवाणुनाशक',
  'Insecticide': 'कीटनाशक',
  'Acaricide': 'माइटनाशक',
  'Botanical spray': 'वनस्पति आधारित स्प्रे',
  'Botanical': 'वनस्पति आधारित',
  'Plant extract': 'पौध आधारित अर्क',
  'Mineral oil': 'मिनरल ऑयल',
  'Bio-fungicide': 'जैव फफूंदनाशक',
  'Bio fungicide': 'जैव फफूंदनाशक',
  'Bio-pesticide': 'जैव कीटनाशक',
  'Biopesticide': 'जैव कीटनाशक',
  'Bio-insecticide': 'जैव कीटनाशक',
  'Bio insecticide': 'जैव कीटनाशक',
  'Nematicide': 'सूत्रकृमिनाशक',
  'Herbicide': 'खरपतवारनाशी',

  // Weather note panel
  'your farm': 'आपका खेत',
  'The weather note could not be written right now. Please try again.':
    'मौसम का नोट अभी नहीं लिखा जा सका। कृपया फिर कोशिश करें।',
  'The weather note could not be written right now.':
    'मौसम का नोट अभी नहीं लिखा जा सका।',
  'Reading the weather for your field': 'आपके खेत का मौसम पढ़ा जा रहा है',
  'Preparing note': 'नोट तैयार हो रहा है',
  'Writing your field weather note…': 'आपके खेत का मौसम नोट लिखा जा रहा है…',
  'Turning the forecast and advisories into plain-language next steps.':
    'पूर्वानुमान और सलाह को आसान भाषा में अगले कदमों में बदला जा रहा है।',
  'Weather field note': 'मौसम फ़ील्ड नोट',
  'Writing…': 'लिखा जा रहा है…',
  'The forecast, advisories and charts above do not depend on this note and are ready to use.':
    'ऊपर दिया पूर्वानुमान, सलाह और चार्ट इस नोट पर निर्भर नहीं हैं और इस्तेमाल के लिए तैयार हैं।',
  'Could not rewrite the note: {error} Showing the previous note.':
    'नोट दोबारा नहीं लिखा जा सका: {error} पिछला नोट दिखाया जा रहा है।',
  'Based on the forecast for {place} and the advisories shown above. It is a decision aid — official warnings and local field conditions come first.':
    '{place} के पूर्वानुमान और ऊपर दिखाई गई सलाह पर आधारित। यह एक सहायक सलाह है — आधिकारिक चेतावनियां और खेत की ज़मीनी स्थिति सबसे पहले आती हैं।',

  // Weather helpers in lib/weather.js
  'recently': 'हाल ही में',
  'just now': 'अभी-अभी',
  '{minutes} min ago': '{minutes} मिनट पहले',
  '{hours} h ago': '{hours} घंटे पहले',
  'over a day ago': 'एक दिन से ज़्यादा पहले',
  'Extreme': 'अत्यधिक',
  'Warning': 'चेतावनी',
  'Caution': 'सावधानी',

  // Language switch (used on public and settings screens too)
  'App language': 'ऐप की भाषा',
  'Read the app in English': 'ऐप को अंग्रेज़ी में पढ़ें',
  'Read the app in Hindi': 'ऐप को हिंदी में पढ़ें',
  'App language: English or Hindi': 'ऐप की भाषा: अंग्रेज़ी या हिंदी',
};
