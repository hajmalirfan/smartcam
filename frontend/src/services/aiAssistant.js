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
 * @param {{ userName?: string }} [context]
 * @returns {Promise<string>}
 */
export async function getAssistantReply(message, context = {}) {
  const text = String(message || '').trim()
  const fullName = context.userName || ''
  const firstName = fullName.trim().split(/\s+/)[0] || ''

  // Small human-like pause so the typing indicator is visible.
  const thinkMs = Math.min(1200, 550 + text.length * 12)
  await delay(thinkMs)

  if (!text) return 'Please type a question and I’ll do my best to help.'

  const rule = RULES.find((candidate) => candidate.test.test(text))
  if (rule) {
    return typeof rule.reply === 'function' ? rule.reply({ firstName, fullName }) : rule.reply
  }

  return FALLBACK_REPLY
}
