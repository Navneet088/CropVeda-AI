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
  'No trade reported for this state in the latest data.gov.in feed.':
    'ताज़ा data.gov.in फ़ीड में इस राज्य के लिए कोई व्यापार दर्ज नहीं।',
  'No trade reported for this state on {date}.': '{date} पर इस राज्य के लिए कोई व्यापार दर्ज नहीं।',
  'Fetching the latest rate from data.gov.in…': 'data.gov.in से ताज़ा भाव लाया जा रहा है…',
  'Fetching the rate for {date} from data.gov.in…': 'data.gov.in से {date} का भाव लाया जा रहा है…',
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
  'Anaaj photos are self-hosted WebP copies of Wikimedia Commons files (cropped and compressed) and are shown under their own licences. Rates come from data.gov.in (Agmarknet, Ministry of Agriculture and Farmers Welfare).':
    'अनाज की फोटो Wikimedia Commons फ़ाइलों की खुद होस्ट की गई WebP प्रतियां हैं (काटी और दबाई गई) और उनके अपने लाइसेंस के तहत दिखाई जाती हैं। भाव data.gov.in (Agmarknet, कृषि एवं किसान कल्याण मंत्रालय) से आते हैं।',
  'source photo': 'मूल फोटो',

  // Skeleton
  'Loading mandi rates…': 'मंडी भाव लोड हो रहे हैं…',
  'The first load fetches the latest daily rates for 25 anaaj from data.gov.in. The board opens right away and cards fill in as rates arrive.':
    'पहली लोडिंग में data.gov.in से 25 अनाजों के ताज़ा दैनिक भाव लाए जाते हैं। बोर्ड तुरंत खुलता है और भाव आते ही कार्ड भरते जाते हैं।',

  // Setup card
  'Setup needed': 'सेटअप ज़रूरी',
  'Mandi Bhav is not connected yet': 'मंडी भाव अभी जुड़ा नहीं है',
  "Add DATA_GOV_API_KEY to the server's .env file, run npm run db:setup once to create the price cache table, then restart the server. The key stays on the server and is never sent to the browser.":
    'सर्वर की .env फ़ाइल में DATA_GOV_API_KEY जोड़ें, भाव कैश तालिका बनाने के लिए एक बार npm run db:setup चलाएं, फिर सर्वर रीस्टार्ट करें। कुंजी सर्वर पर ही रहती है और कभी ब्राउज़र पर नहीं भेजी जाती।',
  'Still not detected. Check that DATA_GOV_API_KEY is set in the server environment and restart the Node server.':
    'अब भी नहीं मिला। जांचें कि सर्वर के वातावरण में DATA_GOV_API_KEY सेट है और Node सर्वर रीस्टार्ट करें।',
  'Checking…': 'जांचा जा रहा है…',

  // Board banners
  'Latest available rates: {date}': 'नवीनतम उपलब्ध भाव: {date}',
  'Mandi rates for {date}': '{date} के मंडी भाव',
  'Fetching latest mandi rates': 'ताज़ा मंडी भाव लाए जा रहे हैं',
  'Fetching mandi rates for {date}': '{date} के मंडी भाव लाए जा रहे हैं',
  'Rates are not available for this state yet': 'इस राज्य के भाव अभी उपलब्ध नहीं हैं',
  'No trade reported for {date}': '{date} पर कोई व्यापार दर्ज नहीं',
  'Modal (most common) mandi rate per quintal (100 kg) for {date}, from data.gov.in.':
    '{date} के लिए data.gov.in से प्रति क्विंटल (100 kg) मंडी का सामान्य (सबसे आम) भाव।',
  'Rates for {date} from data.gov.in are loading. This board updates on its own as each anaaj arrives.':
    'data.gov.in से {date} के भाव लोड हो रहे हैं। हर अनाज आते ही यह बोर्ड अपने आप अपडेट होता है।',
  'This day has no reported trade in the data.gov.in feed. Try another date or choose another state.':
    'data.gov.in फ़ीड में इस दिन कोई व्यापार दर्ज नहीं है। दूसरी तारीख या दूसरा राज्य चुनें।',
  '{count} day before today': 'आज से {count} दिन पहले',
  '{count} days before today': 'आज से {count} दिन पहले',
  'Modal (most common) mandi rate per quintal (100 kg) from data.gov.in.':
    'data.gov.in से प्रति क्विंटल (100 kg) मंडी का सामान्य (सबसे आम) भाव।',
  'Feed snapshot from data.gov.in{age}. Newer daily rates are not in the feed yet, so these are the latest available. Modal rate per quintal (100 kg).':
    'data.gov.in से फ़ीड स्नैपशॉट{age}। नए दैनिक भाव अभी फ़ीड में नहीं हैं, इसलिए ये नवीनतम उपलब्ध भाव हैं। प्रति क्विंटल (100 kg) सामान्य भाव।',
  'Rates from data.gov.in are loading. This board updates on its own as each anaaj arrives.':
    'data.gov.in से भाव लोड हो रहे हैं। हर अनाज आते ही यह बोर्ड अपने आप अपडेट होता है।',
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

  // Date calendar
  'Mandi date': 'मंडी तारीख',
  'Latest available': 'नवीनतम उपलब्ध',
  'Choose a mandi date': 'मंडी तारीख चुनें',
  'Previous month': 'पिछला महीना',
  'Next month': 'अगला महीना',
  'Latest feed date': 'नवीनतम फ़ीड तारीख',
  '{date} · latest feed date': '{date} · नवीनतम फ़ीड तारीख',
  '{date} · saved day': '{date} · सेव किया दिन',
  '{date} · not saved': '{date} · सेव नहीं है',
  'Latest feed date: {date}': 'नवीनतम फ़ीड तारीख: {date}',
  'No feed day is loaded yet.': 'अभी फ़ीड का कोई दिन लोड नहीं हुआ।',
  "data.gov.in shares only the current day's prices, so only the latest day and days already saved on this board can be opened.":
    'data.gov.in केवल आज के दिन के भाव देते हैं, इसलिए सिर्फ़ नवीनतम दिन और इस बोर्ड पर पहले से सेव दिन ही खोले जा सकते हैं।',
  'Show latest available': 'नवीनतम उपलब्ध दिखाएं',

  // Page header and errors
  'Mandi Bhav · Anaaj price board': 'मंडी भाव · अनाज भाव बोर्ड',
  'Wholesale mandi rates for 25 anaaj — cereals, pulses and oilseeds — in rupees per quintal from data.gov.in. Pick a state and a day from the calendar to see that date\'s rates, and add what you plan to sell to the basket to estimate what your produce could fetch.':
    'data.gov.in से 25 अनाजों — अनाज व मोटे अनाज, दालें और तिलहन — के थोक मंडी भाव, रुपये प्रति क्विंटल में। राज्य और कैलेंडर से दिन चुनकर उस तारीख के भाव देखें, और जो बेचने की योजना है उसे टोकरी में जोड़कर अनुमान लगाएं कि आपकी उपज को कितना मिल सकता है।',
  'Mandi state': 'मंडी राज्य',
  'Mandi rates could not be loaded right now.': 'मंडी भाव अभी लोड नहीं हो सके।',
  'Prices are cached on the server and shared across users. You can also pick another state or date above — the latest day and saved days load straight from the cache.':
    'भाव सर्वर पर कैश रहते हैं और सभी उपयोगकर्ताओं में साझा होते हैं। आप ऊपर से दूसरा राज्य या तारीख भी चुन सकते हैं — नवीनतम दिन और सेव दिन सीधे कैश से लोड होते हैं।',
  '{name} added to basket, 1 quintal.': '{name} टोकरी में जोड़ा गया, 1 क्विंटल।',
  '{name} removed from basket.': '{name} टोकरी से हटाया गया।',
  'Basket cleared.': 'टोकरी खाली कर दी गई।',

  // Exact server messages shown on the board or setup card
  'Mandi Bhav is not configured on this server yet. Add DATA_GOV_API_KEY to the server environment and restart.':
    'मंडी भाव अभी इस सर्वर पर सेट नहीं है। सर्वर के वातावरण में DATA_GOV_API_KEY जोड़ें और रीस्टार्ट करें।',
  'The data.gov.in API key was rejected. Check DATA_GOV_API_KEY on the server.':
    'data.gov.in की API कुंजी अस्वीकार कर दी गई। सर्वर पर DATA_GOV_API_KEY जांचें।',
  'Mandi prices are not available right now. Please try again shortly.':
    'मंडी भाव अभी उपलब्ध नहीं हैं। कृपया थोड़ी देर बाद फिर कोशिश करें।',
  'The data.gov.in mandi price feed is busy right now. Please try again shortly.':
    'data.gov.in की मंडी भाव फ़ीड अभी व्यस्त है। कृपया थोड़ी देर बाद फिर कोशिश करें।',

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
  'Nagaland': 'नागालैंड',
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
  'Kodo Millet': 'कोदो',
  'Kutki': 'कुटकी',
  'Barley': 'जौ',
  'Bengal Gram': 'चना',
  'Arhar (Tur)': 'अरहर (तूर)',
  'Green Gram': 'मूंग',
  'Field Pea': 'मटर',
  'Cowpea': 'लोबिया',
  'Field Bean': 'सेम',
  'Guar Seed': 'ग्वार',
  'Groundnut': 'मूंगफली',
  'Mustard': 'सरसों',
  'Sesamum': 'तिल',
  'Sunflower': 'सूरजमुखी',
  'Castor': 'अरंडी',

  // Commodity local names
  'Gehun': 'गेहूं',
  'Dhan': 'धान',
  'Chawal': 'चावल',
  'Makka': 'मक्का',
  'Sorghum': 'ज्वार (सोरघम)',
  'Pearl millet': 'बाजरा',
  'Finger millet': 'रागी',
  'Kodo': 'कोदो',
  'Little millet': 'कुटकी',
  'Jau': 'जौ',
  'Chana': 'चना',
  'Tur': 'तूर',
  'Urad': 'उड़द',
  'Moong': 'मूंग',
  'Masoor': 'मसूर',
  'Matar': 'मटर',
  'Lobia': 'लोबिया',
  'Sem': 'सेम',
  'Gwar': 'ग्वार',
  'Moongfali': 'मूंगफली',
  'Sarson': 'सरसों',
  'Soyabean': 'सोयाबीन',
  'Til': 'तिल',
  'Surajmukhi': 'सूरजमुखी',
  'Arandi': 'अरंडी',

  // Commodity photo alt text
  'Close-up of wheat grains': 'गेहूं के दानों की नज़दीकी तस्वीर',
  'Unhusked paddy grains spread out to dry': 'सुखाने के लिए फैलाए बिना छिलके वाले धान के दाने',
  'Raw white rice grains close-up': 'कच्चे सफेद चावल के दानों की नज़दीकी तस्वीर',
  'Golden maize kernels close-up': 'सुनहरे मक्का दानों की नज़दीकी तस्वीर',
  'Sorghum (jowar) grain head on the plant': 'पौधे पर ज्वार की बाली',
  'Pearl millet (bajra) grains in a bowl': 'कटोरी में बाजरे के दाने',
  'Ragi (finger millet) grains in a plate': 'प्लेट में रागी के दाने',
  'Kodo millet grains in bowls': 'कटोरी में कोदो मिलेट के दाने',
  'Little millet (kutki) grains in bowls': 'कटोरी में कुटकी (लिटिल मिलेट) के दाने',
  'Barley grains on a dark surface': 'गहरी सतह पर जौ के दाने',
  'Chickpea (chana) grains': 'चने के दाने',
  'Whole dried pigeon peas (tur) on a white surface': 'सफेद सतह पर साबुत सूखी अरहर (तूर)',
  'Black gram (urad) seeds close-up': 'उड़द के दानों की नज़दीकी तस्वीर',
  'Green gram (moong) beans': 'मूंग की दाल',
  'Three types of lentils, including orange masoor dal': 'तीन तरह की मसूर, जिसमें नारंगी मसूर दाल भी शामिल',
  'Dried yellow field peas': 'सूखी पीली मटर',
  'Cowpea (lobia) seeds': 'लोबिया के बीज',
  'Field bean (sem) seeds': 'सेम के बीज',
  'Guar (cluster bean) seeds': 'ग्वार (गवार फली) के बीज',
  'Peanuts in shell and shelled groundnut kernels': 'छिलके सहित मूंगफली और छिले हुए दाने',
  'Mustard seeds close-up': 'सरसों के दानों की नज़दीकी तस्वीर',
  'Soybean seeds with a metal scoop': 'धातु के चम्मच के साथ सोयाबीन के दाने',
  'White sesame (til) seeds close-up': 'सफेद तिल के दानों की नज़दीकी तस्वीर',
  'Striped sunflower seeds close-up': 'धारीदार सूरजमुखी के बीजों की नज़दीकी तस्वीर',
  'Castor seeds close-up': 'अरंडी के बीजों की नज़दीकी तस्वीर',
};
