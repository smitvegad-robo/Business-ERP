import type { LanguageCode } from '../types/erp';

type TargetLang = Exclude<LanguageCode, 'en'>;

interface LangPair {
  hi: string;
  gu: string;
}

/**
 * Multi-word UI, ERP, appliance-repair, and Hinglish/Gujlish phrases.
 * Longest keys are matched first at word boundaries (case-insensitive).
 */
const PHRASE_DICTIONARY: Record<string, LangPair> = {
  // UI & static <TText> labels
  'send bill pdf on whatsapp': {
    hi: 'व्हाट्सएप पर बिल पीडीएफ भेजें',
    gu: 'વોટ્સએપ પર બિલ પીડીએફ મોકલો',
  },
  'share pdf to whatsapp': {
    hi: 'व्हाट्सएप पर पीडीएफ शेयर करें',
    gu: 'વોટ્સએપ પર પીડીએફ શેર કરો',
  },
  'download pdf & open whatsapp': {
    hi: 'पीडीएफ डाउनलोड करें और व्हाट्सएप खोलें',
    gu: 'પીડીએફ ડાઉનલોડ કરો અને વોટ્સએપ ખોલો',
  },
  'record partial or full payment': {
    hi: 'आंशिक या पूरा भुगतान दर्ज करें',
    gu: 'આંશિક અથવા પૂર્ણ ચુકવણી નોંધો',
  },
  'low stock alert threshold': {
    hi: 'कम स्टॉक अलर्ट सीमा',
    gu: 'ઓછા સ્ટોકની ચેતવણી મર્યાદા',
  },
  'apply stock update': {
    hi: 'स्टॉक अपडेट लागू करें',
    gu: 'સ્ટોક અપડેટ લાગુ કરો',
  },
  'customer mobile:': {
    hi: 'ग्राहक मोबाइल:',
    gu: 'ગ્રાહક મોબાઇલ:',
  },
  'choose customer mobile:': {
    hi: 'ग्राहक मोबाइल चुनें:',
    gu: 'ગ્રાહક મોબાઇલ પસંદ કરો:',
  },
  'remaining balance': {
    hi: 'बकाया राशि',
    gu: 'બાકી રકમ',
  },
  'authorised signature': {
    hi: 'अधिकृत हस्ताक्षर',
    gu: 'અધિકૃત સહી',
  },
  'terms & conditions': {
    hi: 'नियम एवं शर्तें',
    gu: 'નિયમો અને શરતો',
  },
  'priya electricals': {
    hi: 'प्रिया इलेक्ट्रिकल्स',
    gu: 'પ્રિયા ઇલેક્ટ્રિકલ્સ',
  },
  'business workspace': {
    hi: 'बिजनेस वर्कस्पेस',
    gu: 'બિઝનેસ વર્કસ્પેસ',
  },
  'modular erp architecture': {
    hi: 'मॉड्यूलर ईआरपी आर्किटेक्चर',
    gu: 'મોડ્યુલર ઈઆરપી આર્કિટેક્ચર',
  },
  'back to billing': {
    hi: 'बिलिंग पर वापस जाएं',
    gu: 'બિલિંગ પર પાછા જાઓ',
  },
  'preparing pdf...': {
    hi: 'पीडीएफ तैयार हो रहा है...',
    gu: 'પીડીએફ તૈયાર થઈ રહી છે...',
  },
  'issue bill now': {
    hi: 'अभी बिल जारी करें',
    gu: 'અત્યારે બિલ જારી કરો',
  },
  'void invoice': {
    hi: 'बिल रद्द करें',
    gu: 'બિલ રદ કરો',
  },
  'delete record': {
    hi: 'रिकॉर्ड हटाएं',
    gu: 'રેકોર્ડ કાઢી નાખો',
  },
  'adjust stock': {
    hi: 'स्टॉक समायोजित करें',
    gu: 'સ્ટોક એડજસ્ટ કરો',
  },
  'current stock:': {
    hi: 'वर्तमान स्टॉक:',
    gu: 'હાલનો સ્ટોક:',
  },
  'add stock': {
    hi: 'स्टॉक जोड़ें',
    gu: 'સ્ટોક ઉમેરો',
  },
  'deduct stock': {
    hi: 'स्टॉक घटाएं',
    gu: 'સ્ટોક ઘટાડો',
  },
  'unit price / amount': {
    hi: 'इकाई मूल्य / राशि',
    gu: 'એકમ કિંમત / રકમ',
  },
  'sku / part code': {
    hi: 'एसकेयू / पार्ट कोड',
    gu: 'એસકેયુ / પાર્ટ કોડ',
  },
  'notes (optional)': {
    hi: 'नोट्स (वैकल्पिक)',
    gu: 'નોંધો (વૈકલ્પિક)',
  },
  'item name': {
    hi: 'आइटम का नाम',
    gu: 'વસ્તુનું નામ',
  },
  'stock qty': {
    hi: 'स्टॉक मात्रा',
    gu: 'સ્ટોક જથ્થો',
  },
  'copy number': {
    hi: 'नंबर कॉपी करें',
    gu: 'નંબર કોપી કરો',
  },
  'open chat': {
    hi: 'चैट खोलें',
    gu: 'ચેટ ખોલો',
  },
  'mark paid': {
    hi: 'भुगतान चिह्नित करें',
    gu: 'ચૂકવેલ તરીકે નોંધો',
  },
  'sr. no': {
    hi: 'क्र. सं.',
    gu: 'ક્રમ નં.',
  },

  // Appliance / ERP Hinglish & Gujlish phrases
  'bali gayu chhe': {
    hi: 'जल गया है',
    gu: 'બળી ગયું છે',
  },
  'bali gayu che': {
    hi: 'जल गया है',
    gu: 'બળી ગયું છે',
  },
  'bali gai chhe': {
    hi: 'जल गई है',
    gu: 'બળી ગઈ છે',
  },
  'badi gayu chhe': {
    hi: 'जल गया है',
    gu: 'બળી ગયું છે',
  },
  'joye chhe': {
    hi: 'चाहिए',
    gu: 'જોઈએ છે',
  },
  'joiye chhe': {
    hi: 'चाहिए',
    gu: 'જોઈએ છે',
  },
  'joye che': {
    hi: 'चाहिए',
    gu: 'જોઈએ છે',
  },
  'joi chhe': {
    hi: 'चाहिए',
    gu: 'જોઈએ છે',
  },
  'chalti nathi': {
    hi: 'चल नहीं रही है',
    gu: 'ચાલતી નથી',
  },
  'chalati nathi': {
    hi: 'चल नहीं रही है',
    gu: 'ચાલતી નથી',
  },
  'chalu nathi': {
    hi: 'चालू नहीं हो रहा है',
    gu: 'ચાલુ નથી થતું',
  },
  'khabar nathi': {
    hi: 'पता नहीं',
    gu: 'ખબર નથી',
  },
  'kharab chhe': {
    hi: 'खराब है',
    gu: 'ખરાબ છે',
  },
  'kharaab chhe': {
    hi: 'खराब है',
    gu: 'ખરાબ છે',
  },
  'bandh chhe': {
    hi: 'बंद है',
    gu: 'બંધ છે',
  },
  'bandh padya chhe': {
    hi: 'बंद हो गया है',
    gu: 'બંધ પડી ગયું છે',
  },
  'bandh padi gayu chhe': {
    hi: 'बंद हो गया है',
    gu: 'બંધ પડી ગયું છે',
  },
  'pani nathi aavtu': {
    hi: 'पानी नहीं आ रहा है',
    gu: 'પાણી નથી આવતું',
  },
  'garam nathi thatu': {
    hi: 'गर्म नहीं हो रहा है',
    gu: 'ગરમ નથી થતું',
  },
  'thandu nathi thatu': {
    hi: 'ठंडा नहीं हो रहा है',
    gu: 'ઠંડુ નથી થતું',
  },
  'not working properly': {
    hi: 'ठीक से काम नहीं कर रहा है',
    gu: 'બરાબર કામ કરતું નથી',
  },
  'is not working': {
    hi: 'काम नहीं कर रहा है',
    gu: 'ચાલતી નથી',
  },
  'not working': {
    hi: 'काम नहीं कर रहा है',
    gu: 'ચાલતી નથી',
  },
  'water leaking': {
    hi: 'पानी लीक हो रहा है',
    gu: 'પાણી લીક થાય છે',
  },
  'water leak': {
    hi: 'पानी लीकेज',
    gu: 'પાણી લીકેજ',
  },
  'low flow': {
    hi: 'कम प्रवाह',
    gu: 'ઓછો પ્રવાહ',
  },
  'no power': {
    hi: 'बिजली नहीं आ रही',
    gu: 'પાવર આવતો નથી',
  },
  'power issue': {
    hi: 'बिजली की समस्या',
    gu: 'પાવરની સમસ્યા',
  },
  'short circuit': {
    hi: 'शॉर्ट सर्किट',
    gu: 'શોર્ટ સર્કિટ',
  },
  'gas geyser': {
    hi: 'गैस गीज़र',
    gu: 'ગેસ ગીઝર',
  },
  'domestic flour mill': {
    hi: 'घरेलू आटा चक्की',
    gu: 'ઘરેલું ઘંટી',
  },
  'flour mill': {
    hi: 'आटा चक्की',
    gu: 'ઘંટી',
  },
  'soda machine': {
    hi: 'सोडा मशीन',
    gu: 'સોડા મશીન',
  },
  'tea machine': {
    hi: 'चाय मशीन',
    gu: 'ચા મશીન',
  },
  'ro filter': {
    hi: 'आरओ फिल्टर',
    gu: 'આરઓ ફિલ્ટર',
  },
  'ro membrane': {
    hi: 'आरओ मेम्ब्रेन',
    gu: 'આરઓ મેમ્બ્રેન',
  },
  'pre-filter housing': {
    hi: 'प्री-फिल्टर हाउसिंग',
    gu: 'પ્રી-ફિલ્ટર હાઉસિંગ',
  },
  'lake view': {
    hi: 'लेक व्यू',
    gu: 'લેક વ્યુ',
  },
  'yogi chowk': {
    hi: 'योगी चौक',
    gu: 'યોગી ચોક',
  },
  'varachha road': {
    hi: 'वराछा रोड',
    gu: 'વરાછા રોડ',
  },
  'dabholi gam': {
    hi: 'डभोली गाम',
    gu: 'ડભોલી ગામ',
  },
  'copied': {
    hi: 'कॉपी किया गया',
    gu: 'કોપી થયું',
  },
  'quantity': {
    hi: 'मात्रा',
    gu: 'જથ્થો',
  },
  'updating...': {
    hi: 'अपडेट हो रहा है...',
    gu: 'અપડેટ થઈ રહ્યું છે...',
  },
  'message': {
    hi: 'संदेश',
    gu: 'સંદેશ',
  },
  'name': {
    hi: 'नाम',
    gu: 'નામ',
  },
  'unit': {
    hi: 'इकाई',
    gu: 'એકમ',
  },
  'user': {
    hi: 'उपयोगकर्ता',
    gu: 'વપરાશકર્તા',
  },
};

const WORD_DICTIONARY: Record<string, LangPair> = {
  ghanti: { hi: 'चक्की', gu: 'ઘંટી' },
  geyser: { hi: 'गीज़र', gu: 'ગીઝર' },
  heater: { hi: 'हीटर', gu: 'હીટર' },
  filter: { hi: 'फिल्टर', gu: 'ફિલ્ટર' },
  membrane: { hi: 'मेम्ब्रेन', gu: 'મેમ્બ્રેન' },
  motor: { hi: 'मोटर', gu: 'મોટર' },
  pump: { hi: 'पंप', gu: 'પંપ' },
  coil: { hi: 'कॉइल', gu: 'કોઇલ' },
  thermostat: { hi: 'थर्मोस्टैट', gu: 'થર્મોસ્ટેટ' },
  burner: { hi: 'बर्नर', gu: 'બર્નર' },
  lighter: { hi: 'लाइटर', gu: 'લાઇટર' },
  sensor: { hi: 'सेंसर', gu: 'સેન્સર' },
  relay: { hi: 'रिले', gu: 'રિલે' },
  capacitor: { hi: 'कैपेसिटर', gu: 'કેપેસીટર' },
  adapter: { hi: 'एडाप्टर', gu: 'એડેપ્ટર' },
  battery: { hi: 'बैटरी', gu: 'બેટરી' },
  switch: { hi: 'स्विच', gu: 'સ્વિચ' },
  wire: { hi: 'वायर', gu: 'વાયર' },
  cable: { hi: 'केबल', gu: 'કેબલ' },
  pipe: { hi: 'पाइप', gu: 'પાઇપ' },
  valve: { hi: 'वाल्व', gu: 'વાલ્વ' },
  tap: { hi: 'नल', gu: 'નળ' },
  tank: { hi: 'टैंक', gu: 'ટાંકી' },
  machine: { hi: 'मशीन', gu: 'મશીન' },
  service: { hi: 'सर्विस', gu: 'સર્વિસ' },
  repair: { hi: 'मरम्मत', gu: 'રિપેરિંગ' },
  replace: { hi: 'बदलें', gu: 'બદલો' },
  replaced: { hi: 'बदला गया', gu: 'બદલવામાં આવ્યું' },
  leakage: { hi: 'लीकेज', gu: 'લીકેજ' },
  leaking: { hi: 'लीक हो रहा है', gu: 'લીક થાય છે' },
  water: { hi: 'पानी', gu: 'પાણી' },
  pressure: { hi: 'प्रेशर', gu: 'પ્રેશર' },
  noise: { hi: 'आवाज़', gu: 'અવાજ' },
  sound: { hi: 'आवाज़', gu: 'અવાજ' },
  smell: { hi: 'बदबू', gu: 'વાસ' },
  broken: { hi: 'टूटा हुआ', gu: 'તૂટેલું' },
  damaged: { hi: 'खराब', gu: 'નુકસાન થયેલ' },
  burnt: { hi: 'जला हुआ', gu: 'બળી ગયેલું' },
  new: { hi: 'नया', gu: 'નવું' },
  old: { hi: 'पुराना', gu: 'જૂનું' },
  ltr: { hi: 'लीटर', gu: 'લીટર' },
  ltrs: { hi: 'लीटर', gu: 'લીટર' },
  liter: { hi: 'लीटर', gu: 'લીટર' },
  litre: { hi: 'लीटर', gu: 'લીટર' },
  liters: { hi: 'लीटर', gu: 'લીટર' },
  pcs: { hi: 'पीस', gu: 'નંગ' },
  piece: { hi: 'पीस', gu: 'નંગ' },
  pieces: { hi: 'पीस', gu: 'નંગ' },
  hp: { hi: 'एचपी', gu: 'એચપી' },
  ro: { hi: 'आरओ', gu: 'આરઓ' },
  ac: { hi: 'एसी', gu: 'એસી' },
  tds: { hi: 'टीडीएस', gu: 'ટીડીએસ' },
  gpd: { hi: 'जीपीडी', gu: 'જીપીડી' },
  erp: { hi: 'ईआरपी', gu: 'ઈઆરપી' },
  pdf: { hi: 'पीडीएफ', gu: 'પીડીએફ' },
  sku: { hi: 'एसकेयू', gu: 'એસકેયુ' },
  gst: { hi: 'जीएसटी', gu: 'જીએસટી' },
  // Common Indian address terms & abbreviations
  hights: { hi: 'हाइट्स', gu: 'હાઈટ્સ' },
  heights: { hi: 'हाइट्स', gu: 'હાઈટ્સ' },
  residency: { hi: 'रेजीडेंसी', gu: 'રેસિડેન્સી' },
  apartments: { hi: 'अपार्टमेंट्स', gu: 'એપાર્ટમેન્ટ્સ' },
  apartment: { hi: 'अपार्टमेंट', gu: 'એપાર્ટમેન્ટ' },
  society: { hi: 'सोसायटी', gu: 'સોસાયટી' },
  soc: { hi: 'सो.', gu: 'સો.' },
  opp: { hi: 'सामने', gu: 'ઓપ્પ.' },
  opposite: { hi: 'सामने', gu: 'સામે' },
  near: { hi: 'पास', gu: 'પાસે' },
  behind: { hi: 'पीछे', gu: 'પાછળ' },
  gam: { hi: 'गाम', gu: 'ગામ' },
  gaon: { hi: 'गांव', gu: 'ગામ' },
  road: { hi: 'रोड', gu: 'રોડ' },
  rd: { hi: 'रोड', gu: 'રોડ' },
  street: { hi: 'स्ट्रीट', gu: 'શેરી' },
  chowk: { hi: 'चौक', gu: 'ચોક' },
  circle: { hi: 'सर्कल', gu: 'સર્કલ' },
  nagar: { hi: 'नगर', gu: 'નગર' },
  park: { hi: 'पार्क', gu: 'પાર્ક' },
  plaza: { hi: 'प्लाजा', gu: 'પ્લાઝા' },
  tower: { hi: 'टावर', gu: 'ટાવર' },
  floor: { hi: 'मंजिल', gu: 'માળ' },
  flat: { hi: 'फ्लैट', gu: 'ફ્લેટ' },
  shop: { hi: 'दुकान', gu: 'દુકાન' },
  complex: { hi: 'कॉम्प्लेक्स', gu: 'કોમ્પ્લેક્સ' },
  surat: { hi: 'सूरत', gu: 'સુરત' },
  katargam: { hi: 'कतारगाम', gu: 'કતારગામ' },
  dabholi: { hi: 'डभोली', gu: 'ડભોલી' },
  varachha: { hi: 'वराछा', gu: 'વરાછા' },
  adajan: { hi: 'अडाजन', gu: 'અડાજણ' },
  vesu: { hi: 'वेसू', gu: 'વેસુ' },
  amroli: { hi: 'अमरोली', gu: 'અમરોલી' },
  sarjan: { hi: 'सर्जन', gu: 'સર્જન' },
  lake: { hi: 'लेक', gu: 'લેક' },
  view: { hi: 'व्यू', gu: 'વ્યુ' },
  // Common customer / technician names & honorifics
  kanti: { hi: 'कांति', gu: 'કાંતિ' },
  kantibhai: { hi: 'कांतिभाई', gu: 'કાંતિભાઈ' },
  rakesh: { hi: 'राकेश', gu: 'રાકેશ' },
  rakeshbhai: { hi: 'राकेशभाई', gu: 'રાકેશભાઈ' },
  bhautik: { hi: 'भौतिक', gu: 'ભૌતિક' },
  mahesh: { hi: 'महेश', gu: 'મહેશ' },
  rohan: { hi: 'रोहन', gu: 'રોહન' },
  patel: { hi: 'पटेल', gu: 'પટેલ' },
  shah: { hi: 'शाह', gu: 'શાહ' },
  jain: { hi: 'जैन', gu: 'જૈન' },
  bhai: { hi: 'भाई', gu: 'ભાઈ' },
  ben: { hi: 'बेन', gu: 'બેન' },
  shri: { hi: 'श्री', gu: 'શ્રી' },
  chhe: { hi: 'है', gu: 'છે' },
  che: { hi: 'है', gu: 'છે' },
  nathi: { hi: 'नहीं है', gu: 'નથી' },
  ma: { hi: 'में', gu: 'માં' },
  thi: { hi: 'से', gu: 'થી' },
  ne: { hi: 'को', gu: 'ને' },
  no: { hi: 'का', gu: 'નો' },
  ni: { hi: 'की', gu: 'ની' },
  nu: { hi: 'का', gu: 'નું' },
  ane: { hi: 'और', gu: 'અને' },
  and: { hi: 'और', gu: 'અને' },
  from: { hi: 'से', gu: 'માંથી' },
  with: { hi: 'के साथ', gu: 'સાથે' },
  for: { hi: 'के लिए', gu: 'માટે' },
  in: { hi: 'में', gu: 'માં' },
  on: { hi: 'पर', gu: 'પર' },
  not: { hi: 'नहीं', gu: 'નથી' },
  working: { hi: 'काम कर रहा है', gu: 'કામ કરે છે' },
  bill: { hi: 'बिल', gu: 'બિલ' },
  paid: { hi: 'भुगतान हो गया', gu: 'ચૂકવાયેલ' },
  pending: { hi: 'बाकी', gu: 'બાકી' },
  open: { hi: 'खुला', gu: 'ખુલ્લું' },
  closed: { hi: 'बंद', gu: 'બંધ' },
};

const SORTED_PHRASE_ENTRIES = Object.entries(PHRASE_DICTIONARY).sort(
  ([a], [b]) => b.length - a.length
);

interface ScriptTable {
  vowelsIndependent: Record<string, string>;
  vowelMatras: Record<string, string>;
  consonants: Record<string, string>;
  halant: string;
  anusvara: string;
  englishLetters: Record<string, string>;
}

const GUJARATI_TABLE: ScriptTable = {
  vowelsIndependent: {
    aa: 'આ',
    ai: 'ઐ',
    au: 'ઔ',
    ou: 'ઔ',
    ee: 'ઈ',
    ii: 'ઈ',
    oo: 'ઊ',
    uu: 'ઊ',
    a: 'અ',
    i: 'ઇ',
    u: 'ઉ',
    e: 'એ',
    o: 'ઓ',
  },
  vowelMatras: {
    aa: 'ા',
    ai: 'ૈ',
    ei: 'ૈ',
    au: 'ૌ',
    ou: 'ૌ',
    ee: 'ી',
    ii: 'ી',
    oo: 'ૂ',
    uu: 'ૂ',
    a: '',
    i: 'િ',
    u: 'ુ',
    e: 'ે',
    o: 'ો',
  },
  consonants: {
    ksh: 'ક્ષ',
    chh: 'છ',
    shh: 'ષ',
    gy: 'જ્ઞ',
    kh: 'ખ',
    gh: 'ઘ',
    ch: 'ચ',
    jh: 'ઝ',
    th: 'થ',
    dh: 'ધ',
    ph: 'ફ',
    bh: 'ભ',
    sh: 'શ',
    k: 'ક',
    g: 'ગ',
    c: 'ક',
    j: 'જ',
    t: 'ત',
    d: 'દ',
    n: 'ન',
    p: 'પ',
    f: 'ફ',
    b: 'બ',
    m: 'મ',
    y: 'ય',
    r: 'ર',
    l: 'લ',
    v: 'વ',
    w: 'વ',
    s: 'સ',
    h: 'હ',
    z: 'ઝ',
    q: 'ક',
    x: 'ક્સ',
  },
  halant: '્',
  anusvara: 'ં',
  englishLetters: {
    a: 'એ',
    b: 'બી',
    c: 'સી',
    d: 'ડી',
    e: 'ઈ',
    f: 'એફ',
    g: 'જી',
    h: 'એચ',
    i: 'આઈ',
    j: 'જે',
    k: 'કે',
    l: 'એલ',
    m: 'એમ',
    n: 'એન',
    o: 'ઓ',
    p: 'પી',
    q: 'ક્યુ',
    r: 'આર',
    s: 'એસ',
    t: 'ટી',
    u: 'યુ',
    v: 'વી',
    w: 'ડબલ્યુ',
    x: 'એક્સ',
    y: 'વાય',
    z: 'ઝેડ',
  },
};

const HINDI_TABLE: ScriptTable = {
  vowelsIndependent: {
    aa: 'आ',
    ai: 'ऐ',
    au: 'औ',
    ou: 'औ',
    ee: 'ई',
    ii: 'ई',
    oo: 'ऊ',
    uu: 'ऊ',
    a: 'अ',
    i: 'इ',
    u: 'उ',
    e: 'ए',
    o: 'ओ',
  },
  vowelMatras: {
    aa: 'ा',
    ai: 'ै',
    ei: 'ै',
    au: 'ौ',
    ou: 'ौ',
    ee: 'ी',
    ii: 'ी',
    oo: 'ू',
    uu: 'ू',
    a: '',
    i: 'ि',
    u: 'ु',
    e: 'े',
    o: 'ो',
  },
  consonants: {
    ksh: 'क्ष',
    chh: 'छ',
    shh: 'ष',
    gy: 'ज्ञ',
    kh: 'ख',
    gh: 'घ',
    ch: 'च',
    jh: 'झ',
    th: 'थ',
    dh: 'ध',
    ph: 'फ',
    bh: 'भ',
    sh: 'श',
    k: 'क',
    g: 'ग',
    c: 'क',
    j: 'ज',
    t: 'त',
    d: 'द',
    n: 'न',
    p: 'प',
    f: 'फ',
    b: 'ब',
    m: 'म',
    y: 'य',
    r: 'र',
    l: 'ल',
    v: 'व',
    w: 'व',
    s: 'स',
    h: 'ह',
    z: 'ज़',
    q: 'क',
    x: 'क्स',
  },
  halant: '्',
  anusvara: 'ं',
  englishLetters: {
    a: 'ए',
    b: 'बी',
    c: 'सी',
    d: 'डी',
    e: 'ई',
    f: 'एफ',
    g: 'जी',
    h: 'एच',
    i: 'आई',
    j: 'जे',
    k: 'के',
    l: 'एल',
    m: 'एम',
    n: 'एन',
    o: 'ओ',
    p: 'पी',
    q: 'क्यू',
    r: 'आर',
    s: 'एस',
    t: 'टी',
    u: 'यू',
    v: 'वी',
    w: 'डब्ल्यू',
    x: 'एक्स',
    y: 'वाई',
    z: 'ज़ेड',
  },
};

const CONSONANT_KEYS = Object.keys(GUJARATI_TABLE.consonants).sort((a, b) => b.length - a.length);
const VOWEL_MATRA_KEYS = Object.keys(GUJARATI_TABLE.vowelMatras).sort((a, b) => b.length - a.length);
const VOWEL_INDEP_KEYS = Object.keys(GUJARATI_TABLE.vowelsIndependent).sort((a, b) => b.length - a.length);

function matchKeyAt(word: string, index: number, keys: string[]): string | null {
  for (const key of keys) {
    if (word.startsWith(key, index)) {
      return key;
    }
  }
  return null;
}

/**
 * Phonetic Latin-to-Gujarati / Latin-to-Devanagari word transliterator
 * for customer names, Indian street/society names, and Romanized words.
 */
export function transliterateWord(word: string, lang: TargetLang): string {
  const lower = word.toLowerCase();
  const table = lang === 'gu' ? GUJARATI_TABLE : HINDI_TABLE;

  // Preserve pure digits or non-Latin words
  if (!/[a-z]/i.test(word)) return word;

  // Short uppercase acronyms without vowels (HP, TDS, PVC, MCB) -> spell out letters
  if (/^[A-Z]{2,4}$/.test(word) && !/[AEIOU]/.test(word)) {
    return Array.from(lower)
      .map((ch) => table.englishLetters[ch] || ch)
      .join('');
  }

  let out = '';
  let i = 0;

  while (i < lower.length) {
    // Handle context-sensitive 'c': ci/ce/cy -> s, otherwise k
    if (lower[i] === 'c' && !lower.startsWith('ch', i)) {
      const next = lower[i + 1] || '';
      const mapped = next === 'i' || next === 'e' || next === 'y'
        ? table.consonants.s
        : table.consonants.k;
      out += mapped;
      i += 1;
      const vowelAfterC = matchKeyAt(lower, i, VOWEL_MATRA_KEYS);
      if (vowelAfterC) {
        if (!(vowelAfterC === 'e' && i + 1 === lower.length && out.length >= 2)) {
          out += table.vowelMatras[vowelAfterC];
        }
        i += vowelAfterC.length;
      } else if (i < lower.length && matchKeyAt(lower, i, CONSONANT_KEYS)) {
        out += table.halant;
      }
      continue;
    }

    // Handle doubled identical consonant (e.g. 'tt', 'll', 'ss', 'pp') -> single sound or nasal
    const cKey = matchKeyAt(lower, i, CONSONANT_KEYS);
    if (cKey) {
      // Nasal 'n' or 'm' directly followed by another consonant (e.g. 'kanti' -> કાંતિ)
      if (
        (cKey === 'n' || cKey === 'm') &&
        i > 0 &&
        i + 1 < lower.length &&
        matchKeyAt(lower, i + 1, CONSONANT_KEYS) &&
        !lower.startsWith('nh', i) &&
        !lower.startsWith('mh', i)
      ) {
        out += table.anusvara;
        i += 1;
        continue;
      }

      const baseCons = table.consonants[cKey];
      i += cKey.length;

      // Collapse repeated single letter (e.g. Sarjj -> Sarj)
      if (cKey.length === 1 && lower[i] === cKey) {
        i += 1;
      }

      const vKey = matchKeyAt(lower, i, VOWEL_MATRA_KEYS);
      if (vKey) {
        // Silent trailing 'e' in English-like words (e.g., 'lake', 'pipe') when preceded by consonant + vowel
        if (vKey === 'e' && i + 1 === lower.length && lower.length > 3) {
          out += baseCons;
          i += 1;
          continue;
        }
        out += baseCons + table.vowelMatras[vKey];
        i += vKey.length;
      } else {
        out += baseCons;
        if (i < lower.length && matchKeyAt(lower, i, CONSONANT_KEYS)) {
          out += table.halant;
        }
      }
      continue;
    }

    const indepVowel = matchKeyAt(lower, i, VOWEL_INDEP_KEYS);
    if (indepVowel) {
      out += table.vowelsIndependent[indepVowel];
      i += indepVowel.length;
      continue;
    }

    out += lower[i];
    i += 1;
  }

  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isProtectedToken(token: string): boolean {
  // Emails, URLs, ticket/invoice codes like CMP-102 or INV-2026-1001
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(token)) return true;
  if (/^(?:https?:\/\/|www\.)/i.test(token)) return true;
  if (/^[A-Z]{2,6}-\d[\w-]*$/.test(token)) return true;
  return false;
}

/**
 * Translates any remaining Latin words/phrases inside text (including Hinglish/Gujlish)
 * using the domain glossary + phonetic transliterator while preserving non-Latin text,
 * numbers, emails, and ticket codes.
 */
export function translateRemainingLatin(lang: TargetLang, text: string): string {
  if (!text || !/[A-Za-z]/.test(text)) return text;

  // Step 1: Protect ticket codes, emails, URLs before replacements
  const protectedTokens: string[] = [];
  let working = text.replace(
    /\b(?:https?:\/\/\S+|www\.\S+|[^\s@]+@[^\s@]+\.[^\s@]+|[A-Z]{2,6}-\d[\w-]*)\b/g,
    (match) => {
      if (!isProtectedToken(match)) return match;
      const idx = protectedTokens.push(match) - 1;
      return `\u0000PROT${idx}\u0000`;
    }
  );

  // Step 2: Longest multi-word phrase match first (only where Latin letters exist)
  for (const [phrase, pair] of SORTED_PHRASE_ENTRIES) {
    if (!/[A-Za-z]/.test(working)) break;
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(phrase)}(?![A-Za-z0-9])`, 'gi');
    working = working.replace(pattern, pair[lang]);
  }

  // Step 3: Word-level dictionary + phonetic transliteration for remaining Latin words
  working = working.replace(/\b([A-Za-z]+)\b/g, (word) => {
    const dictHit = WORD_DICTIONARY[word.toLowerCase()];
    if (dictHit) {
      return dictHit[lang];
    }
    return transliterateWord(word, lang);
  });

  // Restore protected tokens
  return working.replace(/\u0000PROT(\d+)\u0000/g, (_m, idxStr) => {
    const idx = Number(idxStr);
    return protectedTokens[idx] ?? '';
  });
}

/**
 * Pure offline translation & Hinglish/Gujlish -> Gujarati/Hindi conversion.
 */
export function translateOffline(lang: TargetLang, rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';
  return translateRemainingLatin(lang, trimmed);
}
