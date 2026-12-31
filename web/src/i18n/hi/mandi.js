// Mandi Bhav price board: page copy, basket, commodity/category/state labels,
// photo alt text and the server notices returned with an overview.
// Shared labels (Try again, Refresh, Clear search, Wheat, Rice, Maize,
// Black Gram, Lentil) live in common.js and weather.js.

export default {
  // Quantity stepper
  '{name} quantity in quintals': '{name} की मात्रा क्विंटल में',
  'Remove {name} from basket': 'टोकरी से {name} हटाएं',
  'Reduce {name} by 1 quintal': '{name} में 1 क्विंटल कम करें',
  'Add 1 quintal of {name}': '{name} का 1 क्विंटल जोड़ें',
  'Estimated value for {count} quintals': '{count} क्विंटल का अनुमानित मूल्य',

  // Price card
  'Saved rate': 'सेव किया भाव',
  'per quintal': 'प्रति क्विंटल',
  'Min': 'न्यूनतम',
  'Max': 'अधिकतम',
  'Min and max rates not reported': 'न्यूनतम और अधिकतम भाव दर्ज नहीं',
  'Rate of {date}': '{date} का भाव',
  'Arrivals {tonnes} t': 'आवक {tonnes} टन',
  'No trade reported for this state in the latest feed window.': 'ताज़ा फ़ीड अवधि में इस राज्य के लिए कोई व्यापार दर्ज नहीं।',
  'Fetching the latest rate from CEDA Agmarknet…': 'CEDA Agmarknet से ताज़ा भाव लाया जा रहा है…',
  'Rate not loaded yet. It will appear after the next refresh.': 'भाव अभी लोड नहीं हुआ। अगले रिफ्रेश के बाद दिखेगा।',
  'In your basket — quintals (100 kg)': 'आपकी टोकरी में — क्विंटल (100 kg)',
  'Add to basket': 'टोकरी में जोड़ें',
  'Rate not available': 'भाव उपलब्ध नहीं',

  // Basket
  'Sale basket': 'बिक्री की टोकरी',
  'Basket estimate': 'टोकरी का अनुमान',
  'Close basket': 'टोकरी बंद करें',
  '{count} item in basket': 'टोकरी में {count} वस्तु',
  '{count} items in basket': 'टोकरी में {count} वस्तुएं',
  'Your basket is empty': 'आपकी टोकरी खाली है',
  'Add anaaj from the board to estimate what your produce could fetch at modal mandi rates.':
    'बोर्ड से अनाज जोड़ें और अनुमान लगाएं कि आपकी उपज को मंडी के सामान्य भाव पर कितना मिल सकता है।',
  'Basket items': 'टोकरी की वस्तुएं',
  '{price} per qt · {date}': '{price} प्रति क्विं · {date}',
  'No rate for this state': 'इस राज्य के लिए भाव नहीं',
  'Total quantity': 'कुल मात्रा',
  '{count} item without a rate here is not included in the estimate.':
    'यहां भाव न होने वाली {count} वस्तु अनुमान में शामिल नहीं है।',
  '{count} items without a rate here are not included in the estimate.':
    'यहां भाव न होने वाली {count} वस्तुएं अनुमान में शामिल नहीं हैं।',
  'Estimated value': 'अनुमानित मूल्य',
  'Estimate only: modal rate × your quintals. No order is placed and no payment is taken.':
    'केवल अनुमान: सामान्य भाव × आपके क्विंटल। कोई ऑर्डर नहीं किया जाता और कोई भुगतान नहीं लिया जाता।',
  'Clear basket': 'टोकरी खाली करें',

  // Credits
  'Photo credits & data source': 'फोटो श्रेय और डेटा स्रोत',
  'Anaaj photos are self-hosted WebP copies of Wikimedia Commons files (cropped and compressed) and are shown under their own licences. Rates come from CEDA Agmarknet.':
    'अनाज की फोटो Wikimedia Commons फ़ाइलों की खुद होस्ट की गई WebP प्रतियां हैं (काटी और दबाई गई) और उनके अपने लाइसेंस के तहत दिखाई जाती हैं। भाव CEDA Agmarknet से आते हैं।',
  'source photo': 'मूल फोटो',

  // Skeleton
  'Loading mandi rates…': 'मंडी भाव लोड हो रहे हैं…',
  'The first load for a state fetches 18 anaaj from CEDA Agmarknet, which allows 40 requests an hour. The board opens right away and cards fill in as rates arrive.':
    'किसी राज्य की पहली लोडिंग में CEDA Agmarknet से 18 अनाज लाए जाते हैं, जो घंटे में 40 अनुरोध की अनुमति देता है। बोर्ड तुरंत खुलता है और भाव आते ही कार्ड भरते जाते हैं।',

  // Setup card
  'Setup needed': 'सेटअप ज़रूरी',
  'Mandi Bhav is not connected yet': 'मंडी भाव अभी जुड़ा नहीं है',
  "Add CEDA_API_KEY to the server's .env file, run npm run db:setup once to create the price cache table, then restart the server. The key stays on the server and is never sent to the browser.":
    'सर्वर की .env फ़ाइल में CEDA_API_KEY जोड़ें, भाव कैश तालिका बनाने के लिए एक बार npm run db:setup चलाएं, फिर सर्वर रीस्टार्ट करें। कुंजी सर्वर पर ही रहती है और कभी ब्राउज़र पर नहीं भेजी जाती।',
  'Still not detected. Check that CEDA_API_KEY is set in the server environment and restart the Node server.':
    'अब भी नहीं मिला। जांचें कि सर्वर के वातावरण में CEDA_API_KEY सेट है और Node सर्वर रीस्टार्ट करें।',
  'Checking…': 'जांचा जा रहा है…',

  // Board banners
  'Latest available rates: {date}': 'नवीनतम उपलब्ध भाव: {date}',
  'Fetching latest mandi rates': 'ताज़ा मंडी भाव लाए जा रहे हैं',
  'Rates are not available for this state yet': 'इस राज्य के भाव अभी उपलब्ध नहीं हैं',
  '{count} day before today': 'आज से {count} दिन पहले',
  '{count} days before today': 'आज से {count} दिन पहले',
  'Modal (most common) mandi rate per quintal (100 kg) from CEDA Agmarknet.':
    'CEDA Agmarknet से प्रति क्विंटल (100 kg) मंडी का सामान्य (सबसे आम) भाव।',
  'Feed snapshot from CEDA Agmarknet{age}. Newer daily rates are not in the feed yet, so these are the latest available. Modal rate per quintal (100 kg).':
    'CEDA Agmarknet से फ़ीड स्नैपशॉट{age}। नए दैनिक भाव अभी फ़ीड में नहीं हैं, इसलिए ये नवीनतम उपलब्ध भाव हैं। प्रति क्विंटल (100 kg) सामान्य भाव।',
  'Rates from CEDA Agmarknet are loading. This board updates on its own as each anaaj arrives.':
    'CEDA Agmarknet से भाव लोड हो रहे हैं। हर अनाज आते ही यह बोर्ड अपने आप अपडेट होता है।',
  'Choose another state from the picker or try again shortly.': 'चयनकर्ता से दूसरा राज्य चुनें या थोड़ी देर बाद फिर कोशिश करें।',

  // Toolbar and empty state
  'Filter by anaaj category': 'अनाज श्रेणी से छांटें',
  'Search anaaj by name': 'नाम से अनाज खोजें',
  'Search wheat, dhan, sarson…': 'गेहूं, धान, सरसों खोजें…',
  'Anaaj price board': 'अनाज भाव बोर्ड',
  'No anaaj matches that filter': 'इस फ़िल्टर से कोई अनाज नहीं मिला',
  'Try another name, or clear the search and category filter.': 'दूसरा नाम आज़माएं, या खोज और श्रेणी फ़िल्टर साफ़ करें।',
  'Clear filters': 'फ़िल्टर साफ़ करें',
  '{count} item · {value}': '{count} वस्तु · {value}',
  '{count} items · {value}': '{count} वस्तुएं · {value}',
  'View basket': 'टोकरी देखें',

  // Page header and errors
  'Mandi Bhav · Anaaj price board': 'मंडी भाव · अनाज भाव बोर्ड',
  'Latest available wholesale mandi rates for 18 major anaaj — cereals, pulses and oilseeds — in rupees per quintal. Add what you plan to sell to the basket to estimate what your produce could fetch.':
    '18 प्रमुख अनाजों — अनाज व मोटे अनाज, दालें और तिलहन — के नवीनतम उपलब्ध थोक मंडी भाव, रुपये प्रति क्विंटल में। जो बेचने की योजना है उसे टोकरी में जोड़ें और अनुमान लगाएं कि आपकी उपज को कितना मिल सकता है।',
  'Mandi state': 'मंडी राज्य',
  'Mandi rates could not be loaded right now.': 'मंडी भाव अभी लोड नहीं हो सके।',
  "Prices are cached on the server and shared across users, so trying again shortly uses little of the feed's hourly quota. The state picker above stays available for other states that may already be saved.":
    'भाव सर्वर पर कैश रहते हैं और सभी उपयोगकर्ताओं में साझा होते हैं, इसलिए थोड़ी देर बाद फिर कोशिश करने में फ़ीड का घंटेवार कोटा बहुत कम खर्च होता है। ऊपर दिया राज्य चयनकर्ता उन दूसरे राज्यों के लिए भी उपलब्ध रहता है जो पहले से सेव हो सकते हैं।',
  '{name} added to basket, 1 quintal.': '{name} टोकरी में जोड़ा गया, 1 क्विंटल।',
  '{name} removed from basket.': '{name} टोकरी से हटाया गया।',
  'Basket cleared.': 'टोकरी खाली कर दी गई।',

  // Server notices shown on the board
  'Showing the last saved prices for this state. CEDA Agmarknet rejected the server API key, so live rates cannot refresh until CEDA_API_KEY is updated.':
    'इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। CEDA Agmarknet ने सर्वर की API कुंजी अस्वीकार कर दी, इसलिए CEDA_API_KEY अपडेट होने तक लाइव भाव रिफ्रेश नहीं हो सकते।',
  'Fetching fresh rates from CEDA Agmarknet. Cards that have not arrived yet will fill in shortly.':
    'CEDA Agmarknet से ताज़ा भाव लाए जा रहे हैं। जो कार्ड अभी नहीं आए हैं वे थोड़ी देर में भर जाएंगे।',
  'Some anaaj could not be refreshed right now. Saved prices are shown where available; reload in a minute to retry the rest.':
    'कुछ अनाज अभी ताज़ा नहीं हो सके। जहां उपलब्ध है वहां सेव भाव दिख रहे हैं; बाकी के लिए एक मिनट बाद दोबारा लोड करें।',
  'Showing the last saved prices for this state. The live CEDA feed could not be reached just now; saved rates remain available.':
    'इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। अभी लाइव CEDA फ़ीड तक नहीं पहुंच सके; सेव भाव उपलब्ध हैं।',
  'Showing the last saved prices for this state. The live feed refreshes once its hourly quota resets.':
    'इस राज्य के लिए आख़िरी सेव भाव दिख रहे हैं। घंटेवार कोटा रीसेट होते ही लाइव फ़ीड रिफ्रेश होगी।',

  // Categories
  'All anaaj': 'सभी अनाज',
  'Cereals & millets': 'अनाज और मोटे अनाज',
  'Pulses': 'दालें',
  'Oilseeds': 'तिलहन',

  // States and union territories
  'All India': 'पूरा भारत',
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

  // Commodity names (Wheat, Rice, Maize, Black Gram and Lentil already exist in common.js)
  'Paddy (Dhan)': 'धान (पैडी)',
  'Jowar': 'ज्वार',
  'Bajra': 'बाजरा',
  'Ragi': 'रागी',
  'Barley': 'जौ',
  'Bengal Gram': 'चना',
  'Arhar (Tur)': 'अरहर (तूर)',
  'Green Gram': 'मूंग',
  'Groundnut': 'मूंगफली',
  'Mustard': 'सरसों',
  'Sesamum': 'तिल',
  'Sunflower': 'सूरजमुखी',

  // Commodity local names
  'Gehun': 'गेहूं',
  'Dhan': 'धान',
  'Chawal': 'चावल',
  'Makka': 'मक्का',
  'Sorghum': 'ज्वार (सोरघम)',
  'Pearl millet': 'बाजरा',
  'Finger millet': 'रागी',
  'Jau': 'जौ',
  'Chana': 'चना',
  'Tur': 'तूर',
  'Urad': 'उड़द',
  'Moong': 'मूंग',
  'Masoor': 'मसूर',
  'Moongfali': 'मूंगफली',
  'Sarson': 'सरसों',
  'Soyabean': 'सोयाबीन',
  'Til': 'तिल',
  'Surajmukhi': 'सूरजमुखी',

  // Commodity photo alt text
  'Close-up of wheat grains': 'गेहूं के दानों की नज़दीकी तस्वीर',
  'Unhusked paddy grains spread out to dry': 'सुखाने के लिए फैलाए बिना छिलके वाले धान के दाने',
  'Raw white rice grains close-up': 'कच्चे सफेद चावल के दानों की नज़दीकी तस्वीर',
  'Golden maize kernels close-up': 'सुनहरे मक्का दानों की नज़दीकी तस्वीर',
  'Sorghum (jowar) grain head on the plant': 'पौधे पर ज्वार की बाली',
  'Pearl millet (bajra) grains in a bowl': 'कटोरी में बाजरे के दाने',
  'Ragi (finger millet) grains in a plate': 'प्लेट में रागी के दाने',
  'Barley grains on a dark surface': 'गहरी सतह पर जौ के दाने',
  'Chickpea (chana) grains': 'चने के दाने',
  'Whole dried pigeon peas (tur) on a white surface': 'सफेद सतह पर साबुत सूखी अरहर (तूर)',
  'Black gram (urad) seeds close-up': 'उड़द के दानों की नज़दीकी तस्वीर',
  'Green gram (moong) beans': 'मूंग की दाल',
  'Three types of lentils, including orange masoor dal': 'तीन तरह की मसूर, जिसमें नारंगी मसूर दाल भी शामिल',
  'Peanuts in shell and shelled groundnut kernels': 'छिलके सहित मूंगफली और छिले हुए दाने',
  'Mustard seeds close-up': 'सरसों के दानों की नज़दीकी तस्वीर',
  'Soybean seeds with a metal scoop': 'धातु के चम्मच के साथ सोयाबीन के दाने',
  'White sesame (til) seeds close-up': 'सफेद तिल के दानों की नज़दीकी तस्वीर',
  'Striped sunflower seeds close-up': 'धारीदार सूरजमुखी के बीजों की नज़दीकी तस्वीर',
};
