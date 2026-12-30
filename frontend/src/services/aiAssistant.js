/**
 * SmartEye AI Assistant — on-device rule-based helper.
 *
 * The project does not ship a hosted language model yet, so replies are
 * generated locally from a small eye-health knowledge base. The async API
 * mirrors what a real backend /chat endpoint would look like, so swapping in
 * a live model later only requires changing `getAssistantReply`.
 */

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

/** Suggested starter questions for the signed-in audience. */
export function getSuggestedPrompts(role) {
  return role === 'admin' ? ADMIN_SUGGESTED_PROMPTS : SUGGESTED_PROMPTS
}

const DISCLAIMER =
  'I can share general eye-health information, but I cannot diagnose conditions or replace an eye-care professional.'

const RULES = [
  {
    test: /\b(hi|hello|hey|hiya|good\s+(morning|afternoon|evening))\b/i,
    reply: ({ firstName }) =>
      `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your eye-health assistant.\n\nI can help you understand how eye screening works, explain what your screening report means, share practical eye-care tips, or guide you through taking a clear eye photo.\n\nWhat would you like to know?`,
  },
  {
    test: /\b(thank|thanks|thank you|appreciate)\b/i,
    reply: () =>
      `You're welcome! Take care of your eyes, and feel free to ask me anything else about your screening or eye health.`,
  },
  {
    test: /\b(bye|goodbye|see you|good night)\b/i,
    reply: () =>
      `Goodbye! Remember to schedule regular eye check-ups, especially if you have diabetes or a family history of eye disease.`,
  },
  {
    test: /\b(what can you do|who are you|your name|help me|how can you help)\b/i,
    reply: () =>
      `I'm SmartEye AI, your eye-health assistant. Here's what I can help with:\n\n• Explaining how SmartEye's AI eye screening works\n• Helping you understand your screening report\n• Sharing tips for protecting your eyes\n• Guiding you on taking clear eye photos\n• Answering general questions about accounts and the portal\n\nJust type your question and I'll do my best to help.`,
  },
  {
    test: /\b(pain|painful|blurr|blurred|blind|blindness|vision loss|lost my vision|lose my vision|flashes|floaters|red eye|bloodshot|injury|chemical|emergency)\b/i,
    reply: () =>
      `⚠️ Some symptoms need urgent attention.\n\nSudden vision loss, severe eye pain, a sudden flood of floaters or flashes of light, a curtain over your vision, or a chemical injury to the eye are eye emergencies. Please contact your local emergency services or an eye-care professional immediately — don't wait for a screening.\n\nThis assistant cannot assess urgent symptoms.`,
  },
  {
    test: /\b(diabet|retinopath|glaucoma|cataract|macular|amd|disease|condition)\b/i,
    reply: () =>
      `Eye screening looks for early signs of common eye conditions:\n\n• Diabetic retinopathy — damage to the blood vessels in the retina, often linked to diabetes\n• Glaucoma — increased pressure or damage to the optic nerve\n• Age-related macular degeneration (AMD) — affects the central part of the retina\n• Cataracts — clouding of the eye's lens\n\nMany of these develop slowly without obvious symptoms, which is why regular screening is important. ${DISCLAIMER}`,
  },
  {
    test: /\b(report|result|results|finding|findings|outcome|risk|score|heatmap|grading|grade)\b/i,
    reply: ({ firstName }) =>
      `Screening reports help you and your clinician understand your eye health.\n\nWhen a screening is complete, your report will include:\n• The date and quality of each eye image\n• An AI risk level (low, moderate or high)\n• A heatmap highlighting areas the AI focused on\n• A clear next-step recommendation\n\nYou can find your reports in the Reports tab of the sidebar. If no report is listed yet, you haven't completed a screening — once you do, it will appear there automatically.\n\nA low risk result is reassuring but doesn't replace a full eye exam. ${DISCLAIMER}`,
  },
  {
    test: /\b(screen|screening|how.*work|process|test|check.?up|exam)\b/i,
    reply: () =>
      `SmartEye's AI eye screening is quick and non-invasive:\n\n1. Take or upload a clear photo of each eye.\n2. The AI checks image quality and analyzes the retina.\n3. You receive a risk assessment with a visual heatmap.\n4. If anything needs attention, the report recommends seeing an eye-care professional.\n\nScreening is a helpful early-warning tool, not a diagnosis. A normal result doesn't rule out every condition. ${DISCLAIMER}`,
  },
  {
    test: /\b(photo|image|upload|camera|picture|photo quality|blurry image|capture)\b/i,
    reply: () =>
      `For the best eye-screening photos:\n\n• Use bright, even lighting and avoid glare\n• Hold the camera steady at eye level and focus on the eye\n• Look straight ahead with your eye wide open\n• Remove glasses or contact lenses if possible\n• Keep your hair away from your eyes\n• Take separate, clear photos of each eye\n\nIf the photo is too blurry or dark, the AI may ask you to retake it.`,
  },
  {
    test: /\b(doctor|appointment|clinic|ophthalm|optometrist|specialist|hospital|visit|refer)\b/i,
    reply: () =>
      `If your report recommends a follow-up, contact an eye-care professional such as an ophthalmologist or optometrist. Even with a low-risk result, routine check-ups are a good habit.\n\nIf you have diabetes, an annual dilated eye exam is often recommended. ${DISCLAIMER}`,
  },
  {
    test: /\b(protect|prevent|tips|healthy|diet|exercise|screen time|eye strain|tired eyes|dry eyes|20.?20.?20|food|vitamin|lifestyle)\b/i,
    reply: () =>
      `Simple habits that help protect your eyes:\n\n• Follow the 20-20-20 rule: every 20 minutes, look at something 20 feet away for at least 20 seconds\n• Wear sunglasses with UV protection outdoors\n• Eat leafy greens, colorful vegetables and fish rich in omega-3\n• Stay active and keep blood sugar and blood pressure in check\n• Avoid smoking\n• Get regular eye check-ups, especially if you have diabetes or a family history of eye disease\n\nWould you like tips for taking a good eye photo or an explanation of your report?`,
  },
  {
    test: /\b(account|profile|email|password|login|log in|sign in|sign out|logout|delete account|register)\b/i,
    reply: () =>
      `You can view your account details in the Profile tab of the sidebar, where you'll find your name, email and account status.\n\nIf you forgot your password, password reset isn't available in the app yet — please contact your SmartEye administrator for help. To end your session, use the Sign Out button at the bottom of the sidebar.`,
  },
  {
    test: /\b(diabetes|sugar|blood pressure|pregnan)\b/i,
    reply: () =>
      `Diabetes, high blood pressure and pregnancy can affect eye health. Diabetes in particular is a leading cause of diabetic retinopathy, so regular eye screening and good blood-sugar control are important.\n\nIf you have any of these conditions, let your eye-care professional know and ask how often you should be screened. ${DISCLAIMER}`,
  },
]

const ADMIN_RULES = [
  {
    test: /\b(hi|hello|hey|hiya|good\s+(morning|afternoon|evening))\b/i,
    reply: ({ firstName }) =>
      `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your admin console assistant.\n\nI can walk you through the dashboard, user management, screenings and the review queue, or answer general eye-screening and eye-health questions.\n\nWhat would you like to know?`,
  },
  {
    test: /\b(what can you do|who are you|your name|how can you help|what do you do)\b/i,
    reply: () =>
      `I'm SmartEye AI, your assistant for the SmartEye admin console. Here's what I can help with:\n\n• Explaining the dashboard counters, model-usage chart and outcomes breakdown\n• Walking you through the human-review queue and Accept / Reject decisions\n• Managing user accounts (searching, activating and deactivating)\n• Finding and filtering screenings on the Screenings page\n• Explaining how the AI screening pipeline works and what reports contain\n\nJust ask a question about any of these.`,
  },
  {
    test: /\b(review|review queue|human review|pending|accept|reject|queue|specialist decision)\b/i,
    reply: () =>
      `The human-review queue lives on the Dashboard and lists every screening whose AI confidence fell in the review band (60–90%) or was produced by the demo heuristic classifier.\n\nTo review a case:\n1. Open the Dashboard and find the case under Human review queue.\n2. Click Review case to open the eye image alongside the AI suggestion, confidence and reasons for review.\n3. Add an optional reviewer note, then choose Accept result or Reject result.\n\n• Accept confirms the AI result, updates the patient's report with your name and marks the case Reviewed.\n• Reject removes the pending report, records the case as rejected and asks the patient to retake the photo.\n\nEvery decision is final for that case — a reviewed screening leaves the queue immediately.`,
  },
  {
    test: /\b(dashboard|overview|statistic|stats|metric|kpi|model usage|usage chart|activity chart|class distribution|average confidence|avg\.? confidence|decision split|outcomes?)\b/i,
    reply: () =>
      `The Dashboard gives you a live snapshot of the whole clinic:\n\n• Top cards: total users (patients and admins), total screenings, pending reviews and average confidence across analysed images.\n• Model usage: a 7-day chart of screening runs stacked by decision — accepted (green), human review (amber) and rejected (red).\n• Model & outcomes: predicted-class distribution (Normal, Cataract, Pterygium), the accepted / in-review / rejected split and the classifier currently in use.\n• Human review queue and Recent screenings for quick follow-up.\n\nCounters refresh whenever you return to the Dashboard or finish a review.`,
  },
  {
    test: /\b(user management|manage users|user accounts?|add (a )?user|create (a )?user|new user|register|activate|deactivate|disabl|enabl|block|unblock|last admin|search users|list users)\b/i,
    reply: () =>
      `Open Users from the sidebar to see every registered account with its role, status, screening count and join date.\n\n• Search by name or email to narrow the list.\n• Use Deactivate to block sign-in and Activate to restore it — the change applies immediately.\n• Safety rules: you cannot deactivate your own account, and the last active administrator cannot be deactivated.\n\nNew patient accounts are created through the public Register page. The console does not create accounts, change roles or reset passwords yet.`,
  },
  {
    test: /\b(all screenings|screening history|screenings page|screenings tab|filter|filtering|search screenings|list of screenings|recent screenings|view screenings|find (a )?screening)\b/i,
    reply: () =>
      `The Screenings page shows every patient's AI screening runs, newest first, with patient name and email, AI result, confidence, decision, review status and submission time.\n\nUse the decision dropdown to filter by Accepted, Human review or Rejected, and search by patient name or email. The page lists up to the latest 100 matching runs.\n\nThe latest few runs also appear in the Recent screenings panel on the Dashboard. For a case that still needs a decision, use the Human review queue instead.`,
  },
  {
    test: /\b(report|result|results|finding|findings|outcome|risk|heatmap|grading|grade)\b/i,
    reply: () =>
      `Each analysed screening produces a report for the patient containing the predicted class, confidence level, risk level, findings and next-step recommendation.\n\nWhat review decisions do to reports:\n• Pending human review — the patient sees a preliminary report marked as waiting for a specialist.\n• Accept — the report is updated to a confirmed specialist-reviewed result with your note.\n• Reject — the pending report is removed and the patient is asked to retake the photo.\n\nYou can see every screening's current decision and review state on the Screenings page; image-level reports stay private to the patient who owns them.`,
  },
  {
    test: /\b(account|profile|email|password|login|log in|sign in|sign out|logout)\b/i,
    reply: () =>
      `Your administrator name and email are shown at the bottom of the sidebar, and the top bar confirms you are signed in as an Administrator.\n\nUse Sign Out at the bottom of the sidebar to end your session. The admin console does not currently include profile editing or password reset — contact another administrator if your credentials need updating.`,
  },
]

const ADMIN_FALLBACK_REPLY =
  `I'm still learning, so I don't have a specific answer for that yet.\n\nI can help with questions about:\n• Dashboard counters, model usage and outcomes\n• Reviewing screenings in the human-review queue\n• Managing user accounts and browsing all screenings\n• How SmartEye eye screening works and what reports contain\n\nCould you try rephrasing your question? ${DISCLAIMER}`

const FALLBACK_REPLY =
  `I'm still learning, so I don't have a specific answer for that yet.\n\nI can help with questions about:\n• How SmartEye eye screening works\n• Understanding your screening report\n• Tips for healthy eyes and clear eye photos\n• Your account and profile\n\nCould you try rephrasing your question? ${DISCLAIMER}`

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Returns an assistant reply for the given user message.
 *
 * @param {string} message
 * @param {{ userName?: string, role?: 'patient' | 'admin' }} [context]
 * @returns {Promise<string>}
 */
export async function getAssistantReply(message, context = {}) {
  const text = String(message || '').trim()
  const fullName = context.userName || ''
  const firstName = fullName.trim().split(/\s+/)[0] || ''
  const isAdmin = context.role === 'admin'

  // Small human-like pause so the typing indicator is visible.
  const thinkMs = Math.min(1200, 550 + text.length * 12)
  await delay(thinkMs)

  if (!text) return 'Please type a question and I’ll do my best to help.'

  // Administrators get console-specific answers first, then the shared
  // eye-health knowledge base; patients keep the original behaviour.
  const rules = isAdmin ? [...ADMIN_RULES, ...RULES] : RULES
  const rule = rules.find((candidate) => candidate.test.test(text))
  if (rule) {
    return typeof rule.reply === 'function' ? rule.reply({ firstName, fullName }) : rule.reply
  }

  return isAdmin ? ADMIN_FALLBACK_REPLY : FALLBACK_REPLY
}
