/**
 * SmartEye AI Assistant.
 *
 * Replies come from the backend `/assistant/chat` endpoint, which calls the
 * Gemini Interactions API with the server-side API key. If the backend or
 * model is unavailable, the assistant falls back to the built-in eye-health
 * knowledge base below so the chat keeps working offline (English or Tamil).
 */

import { apiRequest } from './api'
import { normalizeLanguage, translateText } from '../i18n'

export const SUGGESTED_PROMPTS = [
  'How does eye screening work?',
  'What does my report mean?',
  'How can I keep my eyes healthy?',
  'How do I take a good eye photo?',
]

export const ADMIN_SUGGESTED_PROMPTS = [
  'How do I review a screening?',
  'How do I manage user accounts?',
  'What does the dashboard show?',
  'How does eye screening work?',
]

/** Suggested starter questions for the signed-in audience, in the active language. */
export function getSuggestedPrompts(role, language = 'en') {
  const prompts = role === 'admin' ? ADMIN_SUGGESTED_PROMPTS : SUGGESTED_PROMPTS
  return prompts.map((prompt) => translateText(language, prompt))
}

const DISCLAIMER =
  'I can share general eye-health information, but I cannot diagnose conditions or replace an eye-care professional.'

const RULES = [
  {
    id: 'greeting',
    test: /\b(hi|hello|hey|hiya|good\s+(morning|afternoon|evening)|vanakkam)\b|வணக்கம்|ஹலோ/i,
    reply: ({ firstName }) =>
      `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your eye-health assistant.\n\nI can help you understand how eye screening works, explain what your screening report means, share practical eye-care tips, or guide you through taking a clear eye photo.\n\nWhat would you like to know?`,
  },
  {
    id: 'thanks',
    test: /\b(thank|thanks|thank you|appreciate)\b|நன்றி/i,
    reply: () =>
      `You're welcome! Take care of your eyes, and feel free to ask me anything else about your screening or eye health.`,
  },
  {
    id: 'bye',
    test: /\b(bye|goodbye|see you|good night)\b|பை|விடைபெறுகிறேன்/i,
    reply: () =>
      `Goodbye! Remember to schedule regular eye check-ups, especially if you have diabetes or a family history of eye disease.`,
  },
  {
    id: 'about',
    test: /\b(what can you do|who are you|your name|help me|how can you help|what do you do)\b|உதவி|யார் நீ|உன்னால் என்ன செய்ய முடியும்/i,
    reply: () =>
      `I'm SmartEye AI, your eye-health assistant. Here's what I can help with:\n\n• Explaining how SmartEye's AI eye screening works\n• Helping you understand your screening report\n• Sharing tips for protecting your eyes\n• Guiding you on taking clear eye photos\n• Answering general questions about accounts and the portal\n\nJust type your question and I'll do my best to help.`,
  },
  {
    id: 'emergency',
    test: /\b(pain|painful|blurr|blurred|blind|blindness|vision loss|lost my vision|lose my vision|flashes|floaters|red eye|bloodshot|injury|chemical|emergency)\b|வலி|பார்வை|அவசரம்|காயம்/i,
    reply: () =>
      `⚠️ Some symptoms need urgent attention.\n\nSudden vision loss, severe eye pain, a sudden flood of floaters or flashes of light, a curtain over your vision, or a chemical injury to the eye are eye emergencies. Please contact your local emergency services or an eye-care professional immediately — don't wait for a screening.\n\nThis assistant cannot assess urgent symptoms.`,
  },
  {
    id: 'conditions',
    test: /\b(diabet|retinopath|glaucoma|cataract|macular|amd|disease|condition)\b|கண்புரை|நோய்|கிளௌகோமா/i,
    reply: () =>
      `Eye screening looks for early signs of common eye conditions:\n\n• Diabetic retinopathy — damage to the blood vessels in the retina, often linked to diabetes\n• Glaucoma — increased pressure or damage to the optic nerve\n• Age-related macular degeneration (AMD) — affects the central part of the retina\n• Cataracts — clouding of the eye's lens\n\nMany of these develop slowly without obvious symptoms, which is why regular screening is important. ${DISCLAIMER}`,
  },
  {
    id: 'report',
    test: /\b(report|result|results|finding|findings|outcome|risk|score|heatmap|grading|grade)\b|அறிக்கை|முடிவு|மதிப்பெண்/i,
    reply: ({ firstName }) =>
      `Screening reports help you and your clinician understand your eye health.\n\nWhen a screening is complete, your report will include:\n• The date and quality of each eye image\n• An AI risk level (low, moderate or high)\n• A heatmap highlighting areas the AI focused on\n• A clear next-step recommendation\n\nYou can find your reports in the Reports tab of the sidebar. If no report is listed yet, you haven't completed a screening — once you do, it will appear there automatically.\n\nA low risk result is reassuring but doesn't replace a full eye exam. ${DISCLAIMER}`,
  },
  {
    id: 'screening',
    test: /\b(screen|screening|how.*work|process|test|check.?up|exam)\b|பரிசோதனை|சோதனை|எப்படி வேலை/i,
    reply: () =>
      `SmartEye's AI eye screening is quick and non-invasive:\n\n1. Take or upload a clear photo of each eye.\n2. The AI checks image quality and analyzes the retina.\n3. You receive a risk assessment with a visual heatmap.\n4. If anything needs attention, the report recommends seeing an eye-care professional.\n\nScreening is a helpful early-warning tool, not a diagnosis. A normal result doesn't rule out every condition. ${DISCLAIMER}`,
  },
  {
    id: 'photo',
    test: /\b(photo|image|upload|camera|picture|photo quality|blurry image|capture)\b|புகைப்படம்|படம்|கேமரா/i,
    reply: () =>
      `For the best eye-screening photos:\n\n• Use bright, even lighting and avoid glare\n• Hold the camera steady at eye level and focus on the eye\n• Look straight ahead with your eye wide open\n• Remove glasses or contact lenses if possible\n• Keep your hair away from your eyes\n• Take separate, clear photos of each eye\n\nIf the photo is too blurry or dark, the AI may ask you to retake it.`,
  },
  {
    id: 'doctor',
    test: /\b(doctor|appointment|clinic|ophthalm|optometrist|specialist|hospital|visit|refer)\b|மருத்துவர்|மருத்துவமனை/i,
    reply: () =>
      `If your report recommends a follow-up, contact an eye-care professional such as an ophthalmologist or optometrist. Even with a low-risk result, routine check-ups are a good habit.\n\nIf you have diabetes, an annual dilated eye exam is often recommended. ${DISCLAIMER}`,
  },
  {
    id: 'tips',
    test: /\b(protect|prevent|tips|healthy|diet|exercise|screen time|eye strain|tired eyes|dry eyes|20.?20.?20|food|vitamin|lifestyle)\b|ஆரோக்கியம்|உடல்நலம்|உணவு/i,
    reply: () =>
      `Simple habits that help protect your eyes:\n\n• Follow the 20-20-20 rule: every 20 minutes, look at something 20 feet away for at least 20 seconds\n• Wear sunglasses with UV protection outdoors\n• Eat leafy greens, colorful vegetables and fish rich in omega-3\n• Stay active and keep blood sugar and blood pressure in check\n• Avoid smoking\n• Get regular eye check-ups, especially if you have diabetes or a family history of eye disease\n\nWould you like tips for taking a good eye photo or an explanation of your report?`,
  },
  {
    id: 'account',
    test: /\b(account|profile|email|password|login|log in|sign in|sign out|logout|delete account|register)\b|கணக்கு|கடவுச்சொல்|உள்நுழை/i,
    reply: () =>
      `You can view your account details in the Profile tab of the sidebar, where you'll find your name, email and account status.\n\nIf you forgot your password, password reset isn't available in the app yet — please contact your SmartEye administrator for help. To end your session, use the Sign Out button at the bottom of the sidebar.`,
  },
  {
    id: 'diabetes',
    test: /\b(diabetes|sugar|blood pressure|pregnan)\b|நீரிழிவு|சர்க்கரை/i,
    reply: () =>
      `Diabetes, high blood pressure and pregnancy can affect eye health. Diabetes in particular is a leading cause of diabetic retinopathy, so regular eye screening and good blood-sugar control are important.\n\nIf you have any of these conditions, let your eye-care professional know and ask how often you should be screened. ${DISCLAIMER}`,
  },
]

const ADMIN_RULES = [
  {
    id: 'admin.greeting',
    test: /\b(hi|hello|hey|hiya|good\s+(morning|afternoon|evening)|vanakkam)\b|வணக்கம்|ஹலோ/i,
    reply: ({ firstName }) =>
      `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your admin console assistant.\n\nI can walk you through the dashboard, user management, screenings and the review queue, or answer general eye-screening and eye-health questions.\n\nWhat would you like to know?`,
  },
  {
    id: 'admin.about',
    test: /\b(what can you do|who are you|your name|how can you help|what do you do)\b|உதவி|யார் நீ|உன்னால் என்ன செய்ய முடியும்/i,
    reply: () =>
      `I'm SmartEye AI, your assistant for the SmartEye admin console. Here's what I can help with:\n\n• Explaining the dashboard counters, model-usage chart and outcomes breakdown\n• Walking you through the human-review queue and Accept / Reject decisions\n• Managing user accounts (searching, activating and deactivating)\n• Finding and filtering screenings on the Screenings page\n• Explaining how the AI screening pipeline works and what reports contain\n\nJust ask a question about any of these.`,
  },
  {
    id: 'admin.review',
    test: /\b(review|review queue|human review|pending|accept|reject|queue|specialist decision)\b|மதிப்பாய்வு|வரிசை/i,
    reply: () =>
      `The human-review queue lives on the Dashboard and lists every screening whose AI confidence fell in the review band (60–90%) or was produced by the demo heuristic classifier.\n\nTo review a case:\n1. Open the Dashboard and find the case under Human review queue.\n2. Click Review case to open the eye image alongside the AI suggestion, confidence and reasons for review.\n3. Add an optional reviewer note, then choose Accept result or Reject result.\n\n• Accept confirms the AI result, updates the patient's report with your name and marks the case Reviewed.\n• Reject removes the pending report, records the case as rejected and asks the patient to retake the photo.\n\nEvery decision is final for that case — a reviewed screening leaves the queue immediately.`,
  },
  {
    id: 'admin.dashboard',
    test: /\b(dashboard|overview|statistic|stats|metric|kpi|model usage|usage chart|activity chart|class distribution|average confidence|avg\.? confidence|decision split|outcomes?)\b|டாஷ்போர்டு|புள்ளிவிவரம்/i,
    reply: () =>
      `The Dashboard gives you a live snapshot of the whole clinic:\n\n• Top cards: total users (patients and admins), total screenings, pending reviews and average confidence across analysed images.\n• Model usage: a 7-day chart of screening runs stacked by decision — accepted (green), human review (amber) and rejected (red).\n• Model & outcomes: predicted-class distribution (Normal, Cataract, Pterygium), the accepted / in-review / rejected split and the classifier currently in use.\n• Human review queue and Recent screenings for quick follow-up.\n\nCounters refresh whenever you return to the Dashboard or finish a review.`,
  },
  {
    id: 'admin.users',
    test: /\b(user management|manage users|user accounts?|add (a )?user|create (a )?user|new user|register|activate|deactivate|disabl|enabl|block|unblock|last admin|search users|list users)\b|பயனர்|கணக்கு|செயலிழக்க/i,
    reply: () =>
      `Open Users from the sidebar to see every registered account with its role, status, screening count and join date.\n\n• Search by name or email to narrow the list.\n• Use Deactivate to block sign-in and Activate to restore it — the change applies immediately.\n• Safety rules: you cannot deactivate your own account, and the last active administrator cannot be deactivated.\n\nNew patient accounts are created through the public Register page. The console does not create accounts, change roles or reset passwords yet.`,
  },
  {
    id: 'admin.screenings',
    test: /\b(all screenings|screening history|screenings page|screenings tab|filter|filtering|search screenings|list of screenings|recent screenings|view screenings|find (a )?screening)\b|பரிசோதனைகள்|வடிகட்ட/i,
    reply: () =>
      `The Screenings page shows every patient's AI screening runs, newest first, with patient name and email, AI result, confidence, decision, review status and submission time.\n\nUse the decision dropdown to filter by Accepted, Human review or Rejected, and search by patient name or email. The page lists up to the latest 100 matching runs.\n\nThe latest few runs also appear in the Recent screenings panel on the Dashboard. For a case that still needs a decision, use the Human review queue instead.`,
  },
  {
    id: 'admin.report',
    test: /\b(report|result|results|finding|findings|outcome|risk|heatmap|grading|grade)\b|அறிக்கை|முடிவு/i,
    reply: () =>
      `Each analysed screening produces a report for the patient containing the predicted class, confidence level, risk level, findings and next-step recommendation.\n\nWhat review decisions do to reports:\n• Pending human review — the patient sees a preliminary report marked as waiting for a specialist.\n• Accept — the report is updated to a confirmed specialist-reviewed result with your note.\n• Reject — the pending report is removed and the patient is asked to retake the photo.\n\nYou can see every screening's current decision and review state on the Screenings page; image-level reports stay private to the patient who owns them.`,
  },
  {
    id: 'admin.account',
    test: /\b(account|profile|email|password|login|log in|sign in|sign out|logout)\b|கணக்கு|கடவுச்சொல்|உள்நுழை/i,
    reply: () =>
      `Your administrator name and email are shown at the bottom of the sidebar, and the top bar confirms you are signed in as an Administrator.\n\nUse Sign Out at the bottom of the sidebar to end your session. The admin console does not currently include profile editing or password reset — contact another administrator if your credentials need updating.`,
  },
]

const FALLBACK_IDS = {
  patient: 'fallback.patient',
  admin: 'fallback.admin',
  empty: 'fallback.empty',
}

/** English source replies for the local knowledge base, keyed by rule id. */
const LOCAL_REPLIES = {
  'fallback.patient': () =>
    `I'm still learning, so I don't have a specific answer for that yet.\n\nI can help with questions about:\n• How SmartEye eye screening works\n• Understanding your screening report\n• Tips for healthy eyes and clear eye photos\n• Your account and profile\n\nCould you try rephrasing your question? ${DISCLAIMER}`,
  'fallback.admin': () =>
    `I'm still learning, so I don't have a specific answer for that yet.\n\nI can help with questions about:\n• Dashboard counters, model usage and outcomes\n• Reviewing screenings in the human-review queue\n• Managing user accounts and browsing all screenings\n• How SmartEye eye screening works and what reports contain\n\nCould you try rephrasing your question? ${DISCLAIMER}`,
  'fallback.empty': () => 'Please type a question and I’ll do my best to help.',
}

for (const rule of [...RULES, ...ADMIN_RULES]) {
  LOCAL_REPLIES[rule.id] = rule.reply
}

/** Tamil translations of the local replies, keyed by rule id. */
const LOCAL_REPLIES_TA = {
  greeting: ({ firstName }) =>
    `வணக்கம்${firstName ? ` ${firstName}` : ''}! நான் SmartEye AI, உங்கள் கண் ஆரோக்கிய உதவியாளர்.\n\nகண் பரிசோதனை எப்படி வேலை செய்கிறது என்பதைப் புரிந்துகொள்ளவும், உங்கள் பரிசோதனை அறிக்கையின் அர்த்தத்தை அறியவும், நடைமுறை கண் பராமரிப்பு குறிப்புகளைப் பெறவும், தெளிவான கண் புகைப்படம் எடுப்பதற்கான வழிகாட்டலைப் பெறவும் நான் உதவ முடியும்.\n\nநீங்கள் என்ன தெரிந்து கொள்ள விரும்புகிறீர்கள்?`,
  thanks: () =>
    `பரவாயில்லை! உங்கள் கண்களைப் பராமரித்துக் கொள்ளுங்கள். பரிசோதனை அல்லது கண் ஆரோக்கியம் பற்றி வேறு ஏதாவது கேட்க வேண்டுமானால் தயங்காமல் கேளுங்கள்.`,
  bye: () =>
    `போய் வருக! குறிப்பாக நீரிழிவு நோய் அல்லது குடும்பத்தில் கண் நோய் வரலாறு இருந்தால், வழக்கமான கண் பரிசோதனைகளைத் தவறாமல் செய்து கொள்ளுங்கள்.`,
  about: () =>
    `நான் SmartEye AI, உங்கள் கண் ஆரோக்கிய உதவியாளர். நான் இவற்றில் உதவ முடியும்:\n\n• SmartEye-இன் AI கண் பரிசோதனை எப்படி வேலை செய்கிறது என்பதை விளக்குதல்\n• உங்கள் பரிசோதனை அறிக்கையைப் புரிந்துகொள்ள உதவுதல்\n• உங்கள் கண்களைப் பாதுகாக்க குறிப்புகளைப் பகிர்தல்\n• தெளிவான கண் புகைப்படங்கள் எடுப்பதற்கு வழிகாட்டுதல்\n• கணக்கு மற்றும் தளம் பற்றிய பொதுவான கேள்விகளுக்குப் பதிலளித்தல்\n\nஉங்கள் கேள்வியைத் தட்டச்சு செய்யுங்கள்; என்னால் முடிந்தவரை உதவுகிறேன்.`,
  emergency: () =>
    `⚠️ சில அறிகுறிகளுக்கு உடனடி கவனம் தேவை.\n\nதிடீர் பார்வை இழப்பு, கடுமையான கண் வலி, திடீரென நிறைய மிதவைப் பொருட்கள் அல்லது ஒளிச் சுடர்கள், பார்வையில் திரை விழுவது, அல்லது கண்ணில் ரசாயனக் காயம் ஆகியவை கண் அவசரநிலைகள். உடனடியாக உங்கள் உள்ளூர் அவசர சேவைகளை அல்லது கண் மருத்துவரைத் தொடர்பு கொள்ளுங்கள் — பரிசோதனைக்காகக் காத்திருக்க வேண்டாம்.\n\nஅவசர அறிகுறிகளை இந்த உதவியாளரால் மதிப்பிட முடியாது.`,
  conditions: () =>
    `கண் பரிசோதனை பொதுவான கண் பிரச்சினைகளின் ஆரம்ப அறிகுறிகளைத் தேடுகிறது:\n\n• நீரிழிவு விழித்திரை நோய் — விழித்திரையின் இரத்தக் குழாய்களுக்கு ஏற்படும் பாதிப்பு, பெரும்பாலும் நீரிழிவுடன் தொடர்புடையது\n• கிளௌகோமா — கண் நரம்பு அழுத்தம் அதிகரிப்பு அல்லது பாதிப்பு\n• வயது சார்ந்த மாகுலா சிதைவு (AMD) — விழித்திரையின் மத்திய பகுதியைப் பாதிக்கிறது\n• கண்புரை — கண்ணின் லென்ஸ் மேகமூட்டமடைதல்\n\nஇவற்றில் பல அறிகுறிகளே இல்லாமல் மெதுவாக வளரும்; அதனால்தான் வழக்கமான பரிசோதனை முக்கியம். ${DISCLAIMER}`,
  report: () =>
    `பரிசோதனை அறிக்கைகள் உங்களுக்கும் உங்கள் மருத்துவருக்கும் உங்கள் கண் ஆரோக்கியத்தைப் புரிந்துகொள்ள உதவுகின்றன.\n\nபரிசோதனை முடிந்ததும், உங்கள் அறிக்கையில் இவை இருக்கும்:\n• ஒவ்வொரு கண் படத்தின் தேதி மற்றும் தரம்\n• AI ஆபத்து நிலை (குறைவு, மிதமானது அல்லது அதிகம்)\n• AI கவனம் செலுத்திய பகுதிகளைக் காட்டும் ஹீட்மேப்\n• அடுத்ததாக என்ன செய்ய வேண்டும் என்ற தெளிவான பரிந்துரை\n\nபக்கப்பட்டியில் உள்ள அறிக்கைகள் பகுதியில் உங்கள் அறிக்கைகளைக் காணலாம். இன்னும் அறிக்கை இல்லை என்றால் நீங்கள் பரிசோதனை முடிக்கவில்லை — முடித்ததும் அது தானாகவே அங்கே தோன்றும்.\n\nகுறைந்த ஆபத்து முடிவு நிம்மதி அளிக்கும், ஆனால் அது முழு கண் பரிசோதனைக்கு மாற்றாகாது. ${DISCLAIMER}`,
  screening: () =>
    `SmartEye-இன் AI கண் பரிசோதனை விரைவானது மற்றும் வலியற்றது:\n\n1. ஒவ்வொரு கண்ணின் தெளிவான புகைப்படத்தை எடுக்கவும் அல்லது பதிவேற்றவும்.\n2. AI படத்தின் தரத்தைச் சரிபார்த்து விழித்திரையைப் பகுப்பாய்வு செய்யும்.\n3. காட்சி ஹீட்மேப்புடன் ஆபத்து மதிப்பீடு கிடைக்கும்.\n4. கவனம் தேவைப்படும் ஏதேனும் இருந்தால், கண் மருத்துவரைப் பார்க்க அறிக்கை பரிந்துரைக்கும்.\n\nபரிசோதனை ஒரு பயனுள்ள முன்னெச்சரிக்கைக் கருவி மட்டுமே, நோயறிதல் அல்ல. இயல்பான முடிவு எல்லா நோய்களையும் விலக்கிவிடாது. ${DISCLAIMER}`,
  photo: () =>
    `சிறந்த கண் பரிசோதனை புகைப்படங்களுக்கு:\n\n• பிரகாசமான, சீரான வெளிச்சத்தைப் பயன்படுத்தவும்; பிரதிபலிப்பைத் தவிர்க்கவும்\n• கேமராவை கண் மட்டத்தில் நிலையாகப் பிடித்து கண்ணில் குவியப்படுத்தவும்\n• கண்ணை அகலமாகத் திறந்து நேராகப் பார்க்கவும்\n• முடிந்தால் கண்ணாடி அல்லது காண்டாக்ட் லென்ஸ்களை அகற்றவும்\n• முடி கண்களை மறைக்காமல் பார்த்துக் கொள்ளவும்\n• ஒவ்வொரு கண்ணின் தனித்தனி தெளிவான புகைப்படங்களை எடுக்கவும்\n\nபடம் மிகவும் மங்கலாகவோ இருளாகவோ இருந்தால், AI அதை மீண்டும் எடுக்கச் சொல்லலாம்.`,
  doctor: () =>
    `உங்கள் அறிக்கை தொடர்ந்து பரிசோதனைக்கு பரிந்துரைத்தால், கண் மருத்துவர் (ophthalmologist) அல்லது ஆப்டோமெட்ரிஸ்ட் போன்ற கண் பராமரிப்பு நிபுணரைத் தொடர்பு கொள்ளுங்கள். குறைந்த ஆபத்து முடிவு கிடைத்தாலும் வழக்கமான பரிசோதனை நல்ல பழக்கம்.\n\nஉங்களுக்கு நீரிழிவு இருந்தால், ஆண்டுதோறும் விரிவான கண் பரிசோதனை பரிந்துரைக்கப்படுகிறது. ${DISCLAIMER}`,
  tips: () =>
    `உங்கள் கண்களைப் பாதுகாக்க உதவும் எளிய பழக்கங்கள்:\n\n• 20-20-20 விதியைப் பின்பற்றவும்: ஒவ்வொரு 20 நிமிடத்திற்கும் 20 அடி தொலைவில் உள்ள ஒன்றை குறைந்தது 20 வினாடிகள் பார்க்கவும்\n• வெளியில் UV பாதுகாப்புள்ள கூல்டஸ் அணியவும்\n• கீரை வகைகள், வண்ணமிகு காய்கறிகள் மற்றும் ஒமேகா-3 நிறைந்த மீன் சாப்பிடவும்\n• சுறுசுறுப்பாக இருந்து, இரத்த சர்க்கரை மற்றும் இரத்த அழுத்தத்தைக் கட்டுப்பாட்டில் வைக்கவும்\n• புகைபிடிப்பதைத் தவிர்க்கவும்\n• வழக்கமான கண் பரிசோதனைகளைச் செய்யவும்; குறிப்பாக நீரிழிவு அல்லது குடும்பத்தில் கண் நோய் வரலாறு இருந்தால்\n\nநல்ல கண் புகைப்படம் எடுப்பதற்கான குறிப்புகளா அல்லது உங்கள் அறிக்கையின் விளக்கமா வேண்டும்?`,
  account: () =>
    `பக்கப்பட்டியில் உள்ள சுயவிவரம் பகுதியில் உங்கள் கணக்கு விவரங்களைப் பார்க்கலாம்; அங்கே உங்கள் பெயர், மின்னஞ்சல் மற்றும் கணக்கு நிலை இருக்கும்.\n\nகடவுச்சொல்லை மறந்துவிட்டால், செயலியில் கடவுச்சொல் மீட்டமைப்பு இன்னும் இல்லை — உதவிக்கு உங்கள் SmartEye நிர்வாகியைத் தொடர்பு கொள்ளவும். அமர்வை முடிக்க பக்கப்பட்டியின் கீழே உள்ள வெளியேறு பொத்தானைப் பயன்படுத்தவும்.`,
  diabetes: () =>
    `நீரிழிவு, அதிக இரத்த அழுத்தம் மற்றும் கர்ப்பம் ஆகியவை கண் ஆரோக்கியத்தைப் பாதிக்கலாம். குறிப்பாக நீரிழிவு நீரிழிவு விழித்திரை நோய்க்கு முக்கிய காரணம்; அதனால் வழக்கமான கண் பரிசோதனையும் நல்ல இரத்த சர்க்கரைக் கட்டுப்பாடும் முக்கியம்.\n\nஇந்த நிலைகளில் ஏதேனும் இருந்தால், உங்கள் கண் பராமரிப்பு நிபுணரிடம் தெரிவித்து எவ்வளவு அடிக்கடி பரிசோதனை செய்ய வேண்டும் என்று கேட்டுக் கொள்ளுங்கள். ${DISCLAIMER}`,
  'admin.greeting': ({ firstName }) =>
    `வணக்கம்${firstName ? ` ${firstName}` : ''}! நான் SmartEye AI, உங்கள் நிர்வாக பலகை உதவியாளர்.\n\nடாஷ்போர்டு, பயனர் மேலாண்மை, பரிசோதனைகள் மற்றும் மதிப்பாய்வு வரிசை பற்றி நான் வழிகாட்ட முடியும், அல்லது பொதுவான கண் பரிசோதனை மற்றும் கண் ஆரோக்கியக் கேள்விகளுக்குப் பதிலளிக்க முடியும்.\n\nநீங்கள் என்ன தெரிந்து கொள்ள விரும்புகிறீர்கள்?`,
  'admin.about': () =>
    `நான் SmartEye AI, SmartEye நிர்வாக பலகைக்கான உங்கள் உதவியாளர். நான் இவற்றில் உதவ முடியும்:\n\n• டாஷ்போர்டு காட்டிகள், மாடல் பயன்பாட்டு வரைபடம் மற்றும் முடிவுப் பங்கீட்டை விளக்குதல்\n• மனித மதிப்பாய்வு வரிசை மற்றும் ஏற்றுக்கொள் / நிராகரி முடிவுகளில் வழிகாட்டுதல்\n• பயனர் கணக்குகளை நிர்வகித்தல் (தேடுதல், செயல்படுத்துதல், செயலிழக்கச் செய்தல்)\n• பரிசோதனைகள் பக்கத்தில் பரிசோதனைகளைக் கண்டறிந்து வடிகட்டுதல்\n• AI பரிசோதனை செயல்முறை எப்படி வேலை செய்கிறது, அறிக்கைகளில் என்ன இருக்கிறது என்பதை விளக்குதல்\n\nஇவற்றில் எதைப் பற்றியும் கேளுங்கள்.`,
  'admin.review': () =>
    `மனித மதிப்பாய்வு வரிசை டாஷ்போர்டில் உள்ளது; AI நம்பிக்கை மதிப்பாய்வு வரம்பிற்குள் (60–90%) விழுந்த அல்லது டெமோ ஹியூரிஸ்டிக் வகைப்படுத்தியால் உருவாக்கப்பட்ட ஒவ்வொரு பரிசோதனையையும் இது பட்டியலிடுகிறது.\n\nஒரு வழக்கை மதிப்பாய்வு செய்ய:\n1. டாஷ்போர்டைத் திறந்து, மனித மதிப்பாய்வு வரிசையில் வழக்கைக் கண்டறியவும்.\n2. Review case என்பதைக் கிளிக் செய்து, AI பரிந்துரை, நம்பிக்கை மற்றும் மதிப்பாய்வுக்கான காரணங்களுடன் கண் படத்தைப் பார்க்கவும்.\n3. விருப்பப்பட்டால் மதிப்பாய்வாளர் குறிப்பைச் சேர்த்து, பின்னர் முடிவை ஏற்றுக்கொள் அல்லது முடிவை நிராகரி என்பதைத் தேர்ந்தெடுக்கவும்.\n\n• ஏற்றுக்கொள்வது AI முடிவை உறுதிப்படுத்தி, உங்கள் பெயருடன் நோயாளரின் அறிக்கையைப் புதுப்பித்து, வழக்கை மதிப்பாய்வு முடிந்ததாகக் குறிக்கும்.\n• நிராகரிப்பது நிலுவையில் உள்ள அறிக்கையை நீக்கி, வழக்கை நிராகரிக்கப்பட்டதாகப் பதிவு செய்து, நோயாளரை புகைப்படத்தை மீண்டும் எடுக்கச் சொல்லும்.\n\nஅந்த வழக்கிற்கு ஒவ்வொரு முடிவும் இறுதியானது — மதிப்பாய்வு செய்யப்பட்ட பரிசோதனை உடனே வரிசையிலிருந்து வெளியேறும்.`,
  'admin.dashboard': () =>
    `டாஷ்போர்டு முழு மருத்துவமனையின் நேரடி பார்வையைத் தருகிறது:\n\n• மேல் அட்டைகள்: மொத்த பயனர்கள் (நோயாளிகள் மற்றும் நிர்வாகிகள்), மொத்த பரிசோதனைகள், நிலுவையில் உள்ள மதிப்பாய்வுகள் மற்றும் பகுப்பாய்வு செய்யப்பட்ட படங்களின் சராசரி நம்பிக்கை.\n• மாடல் பயன்பாடு: முடிவின் அடிப்படையில் அடுக்கப்பட்ட 7 நாள் பரிசோதனை வரைபடம் — ஏற்கப்பட்டது (பச்சை), மனித மதிப்பாய்வு (மஞ்சள்) மற்றும் நிராகரிக்கப்பட்டது (சிவப்பு).\n• மாடல் மற்றும் முடிவுகள்: கணிக்கப்பட்ட வகுப்புப் பங்கீடு (இயல்பானது, கண்புரை, டெரிஜியம்), ஏற்கப்பட்டது / மதிப்பாய்வில் / நிராகரிக்கப்பட்டது பங்கீடு மற்றும் தற்போது பயன்படுத்தப்படும் வகைப்படுத்தி.\n• விரைவான தொடர்ச்சிக்கு மனித மதிப்பாய்வு வரிசை மற்றும் சமீபத்திய பரிசோதனைகள்.\n\nடாஷ்போர்டுக்கு திரும்பும்போதோ அல்லது மதிப்பாய்வை முடிக்கும்போதோ காட்டிகள் புதுப்பிக்கப்படும்.`,
  'admin.users': () =>
    `பக்கப்பட்டியிலிருந்து பயனர்களைத் திறந்து, ஒவ்வொரு பதிவு செய்யப்பட்ட கணக்கையும் அதன் பங்கு, நிலை, பரிசோதனை எண்ணிக்கை மற்றும் இணைந்த தேதியுடன் பார்க்கவும்.\n\n• பெயர் அல்லது மின்னஞ்சல் மூலம் தேடி பட்டியலைக் குறைக்கவும்.\n• உள்நுழைவைத் தடுக்க செயலிழக்கச் செய் என்பதையும், மீண்டும் அனுமதிக்க செயல்படுத்து என்பதையும் பயன்படுத்தவும் — மாற்றம் உடனே அமலாகும்.\n• பாதுகாப்பு விதிகள்: உங்கள் சொந்த கணக்கை நீங்கள் செயலிழக்கச் செய்ய முடியாது; கடைசி செயலில் உள்ள நிர்வாகியையும் செயலிழக்கச் செய்ய முடியாது.\n\nபுதிய நோயாளர் கணக்குகள் பொது பதிவு பக்கத்தின் மூலம் உருவாக்கப்படுகின்றன. பலகையால் கணக்குகளை உருவாக்கவோ, பங்குகளை மாற்றவோ, கடவுச்சொற்களை மீட்டமைக்கவோ இன்னும் முடியவில்லை.`,
  'admin.screenings': () =>
    `பரிசோதனைகள் பக்கம் அனைத்து நோயாளிகளின் AI பரிசோதனைகளையும், புதியதில் தொடங்கி, நோயாளர் பெயர் மற்றும் மின்னஞ்சல், AI முடிவு, நம்பிக்கை, முடிவு, மதிப்பாய்வு நிலை மற்றும் சமர்ப்பித்த நேரத்துடன் காட்டுகிறது.\n\nமுடிவு பட்டியலைப் பயன்படுத்தி ஏற்கப்பட்டது, மனித மதிப்பாய்வு அல்லது நிராகரிக்கப்பட்டது என வடிகட்டவும், நோயாளர் பெயர் அல்லது மின்னஞ்சல் மூலம் தேடவும். இப்பக்கம் பொருந்தும் சமீபத்திய 100 பரிசோதனைகள் வரை பட்டியலிடும்.\n\nசமீபத்திய சில பரிசோதனைகள் டாஷ்போர்டில் உள்ள சமீபத்திய பரிசோதனைகள் பலகையிலும் தோன்றும். இன்னும் முடிவு தேவைப்படும் வழக்கிற்கு மனித மதிப்பாய்வு வரிசையைப் பயன்படுத்தவும்.`,
  'admin.report': () =>
    `பகுப்பாய்வு செய்யப்பட்ட ஒவ்வொரு பரிசோதனையும் நோயாளருக்கு கணிக்கப்பட்ட வகுப்பு, நம்பிக்கை நிலை, ஆபத்து நிலை, கண்டுபிடிப்புகள் மற்றும் அடுத்த படி பரிந்துரையுடன் ஒரு அறிக்கையை உருவாக்குகிறது.\n\nமதிப்பாய்வு முடிவுகள் அறிக்கைகளில் என்ன செய்கின்றன:\n• மனித மதிப்பாய்வு நிலுவையில் — நிபுணருக்காகக் காத்திருக்கும் பூர்வாங்க அறிக்கையாக நோயாளர் பார்க்கிறார்.\n• ஏற்றுக்கொள் — உங்கள் குறிப்புடன் நிபுணர் மதிப்பாய்வு செய்த உறுதிப்படுத்தப்பட்ட முடிவாக அறிக்கை புதுப்பிக்கப்படும்.\n• நிராகரி — நிலுவையில் உள்ள அறிக்கை நீக்கப்பட்டு, நோயாளர் புகைப்படத்தை மீண்டும் எடுக்கச் சொல்லப்படுவார்.\n\nஒவ்வொரு பரிசோதனையின் தற்போதைய முடிவு மற்றும் மதிப்பாய்வு நிலையை பரிசோதனைகள் பக்கத்தில் காணலாம்; பட அளவிலான அறிக்கைகள் அதன் உரிமையாளர் நோயாளருக்கே தனிப்பட்டதாக இருக்கும்.`,
  'admin.account': () =>
    `உங்கள் நிர்வாகி பெயரும் மின்னஞ்சலும் பக்கப்பட்டியின் கீழே காட்டப்படும், மேல்பட்டி நீங்கள் நிர்வாகியாக உள்நுழைந்துள்ளதை உறுதிப்படுத்துகிறது.\n\nஅமர்வை முடிக்க பக்கப்பட்டியின் கீழே உள்ள வெளியேறு பொத்தானைப் பயன்படுத்தவும். நிர்வாக பலகையில் தற்போது சுயவிவரத் திருத்தமோ கடவுச்சொல் மீட்டமைப்போ இல்லை — உங்கள் உள்நுழைவு விவரங்களைப் புதுப்பிக்க வேண்டுமானால் மற்றொரு நிர்வாகியைத் தொடர்பு கொள்ளவும்.`,
  'fallback.patient': () =>
    `நான் இன்னும் கற்றுக் கொண்டிருக்கிறேன், அதனால் அதற்கு குறிப்பிட்ட பதில் இன்னும் என்னிடம் இல்லை.\n\nநான் இவை பற்றிய கேள்விகளில் உதவ முடியும்:\n• SmartEye கண் பரிசோதனை எப்படி வேலை செய்கிறது\n• உங்கள் பரிசோதனை அறிக்கையைப் புரிந்துகொள்வது\n• ஆரோக்கியமான கண்கள் மற்றும் தெளிவான கண் புகைப்படங்களுக்கான குறிப்புகள்\n• உங்கள் கணக்கு மற்றும் சுயவிவரம்\n\nஉங்கள் கேள்வியை வேறு வார்த்தைகளில் கேட்டுப் பார்க்க முடியுமா? ${DISCLAIMER}`,
  'fallback.admin': () =>
    `நான் இன்னும் கற்றுக் கொண்டிருக்கிறேன், அதனால் அதற்கு குறிப்பிட்ட பதில் இன்னும் என்னிடம் இல்லை.\n\nநான் இவை பற்றிய கேள்விகளில் உதவ முடியும்:\n• டாஷ்போர்டு காட்டிகள், மாடல் பயன்பாடு மற்றும் முடிவுகள்\n• மனித மதிப்பாய்வு வரிசையில் பரிசோதனைகளை மதிப்பாய்வு செய்வது\n• பயனர் கணக்குகளை நிர்வகிப்பது மற்றும் அனைத்து பரிசோதனைகளையும் பார்க்கிறது\n• SmartEye கண் பரிசோதனை எப்படி வேலை செய்கிறது, அறிக்கைகளில் என்ன இருக்கிறது\n\nஉங்கள் கேள்வியை வேறு வார்த்தைகளில் கேட்டுப் பார்க்க முடியுமா? ${DISCLAIMER}`,
  'fallback.empty': () => 'ஒரு கேள்வியைத் தட்டச்சு செய்யுங்கள்; என்னால் முடிந்தவரை உதவுகிறேன்.',
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/** Local rule-based reply used when the Gemini-backed endpoint is unreachable. */
function localAssistantReply(text, { userName = '', role = 'patient', language = 'en' } = {}) {
  const fullName = userName || ''
  const firstName = fullName.trim().split(/\s+/)[0] || ''
  const isAdmin = role === 'admin'
  const lang = normalizeLanguage(language)
  const replies = lang === 'ta' ? LOCAL_REPLIES_TA : LOCAL_REPLIES

  if (!text) return replies[FALLBACK_IDS.empty]({ firstName, fullName })

  // Administrators get console-specific answers first, then the shared
  // eye-health knowledge base.
  const rules = isAdmin ? [...ADMIN_RULES, ...RULES] : RULES
  const rule = rules.find((candidate) => candidate.test.test(text))
  const replyId = rule ? rule.id : FALLBACK_IDS[isAdmin ? 'admin' : 'patient']
  return replies[replyId]({ firstName, fullName })
}

/**
 * Returns an assistant reply for the given user message.
 *
 * @param {string} message
 * @param {{
 *   userName?: string,
 *   role?: 'patient' | 'admin',
 *   language?: 'en' | 'ta',
 *   previousInteractionId?: string | null,
 *   history?: Array<{ role: 'user' | 'assistant', content: string }>,
 * }} [context]
 * @returns {Promise<{ reply: string, interactionId: string | null }>}
 */
export async function getAssistantReply(message, context = {}) {
  const text = String(message || '').trim()
  const language = normalizeLanguage(context.language)
  if (!text) {
    return {
      reply: localAssistantReply('', { ...context, language }),
      interactionId: null,
    }
  }

  const history = Array.isArray(context.history)
    ? context.history
        .filter(
          (turn) =>
            turn &&
            (turn.role === 'user' || turn.role === 'assistant') &&
            typeof turn.content === 'string' &&
            turn.content.trim().length > 0,
        )
        .slice(-16)
        .map((turn) => ({
          role: turn.role,
          content: turn.content.trim().slice(0, 4000),
        }))
    : []

  try {
    const data = await apiRequest('/assistant/chat', {
      method: 'POST',
      body: {
        message: text.slice(0, 2000),
        language,
        previous_interaction_id: context.previousInteractionId || undefined,
        history,
      },
    })
    const reply = typeof data?.reply === 'string' ? data.reply.trim() : ''
    if (reply) {
      return {
        reply,
        interactionId: typeof data?.interaction_id === 'string' ? data.interaction_id : null,
      }
    }
  } catch {
    // Backend / Gemini unavailable — fall through to the local knowledge base.
  }

  // Small human-like pause so the typing indicator is visible.
  const thinkMs = Math.min(1200, 550 + text.length * 12)
  await delay(thinkMs)
  return {
    reply: localAssistantReply(text, { ...context, language }),
    interactionId: null,
  }
}
