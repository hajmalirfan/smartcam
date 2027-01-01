/**
 * Administrator console strings: dashboard, users, screenings and review.
 */
export default {
  // Shared decisions + classes
  Accepted: 'ஏற்கப்பட்டது',
  'Human review': 'மனித மதிப்பாய்வு',
  Rejected: 'நிராகரிக்கப்பட்டது',
  Normal: 'இயல்பானது',
  Cataract: 'கண்புரை',
  Pterygium: 'டெரிஜியம்',
  Unclassified: 'வகைப்படுத்தப்படவில்லை',

  // Admin dashboard
  'Screening activity over the last {days} days: {summary}.':
    'கடந்த {days} நாட்களில் பரிசோதனை செயல்பாடு: {summary}.',
  'Total {total} · {accepted} accepted · {review} in review · {rejected} rejected':
    'மொத்தம் {total} · {accepted} ஏற்கப்பட்டது · {review} மதிப்பாய்வில் · {rejected} நிராகரிக்கப்பட்டது',
  'No screening activity in the last {days} days':
    'கடந்த {days} நாட்களில் பரிசோதனை செயல்பாடு இல்லை',
  'Screening decisions in this period': 'இந்தக் காலகட்டத்தில் பரிசோதனை முடிவுகள்',
  'Trained classifier': 'பயிற்சி பெற்ற வகைப்படுத்தி',
  'Demo heuristic': 'டெமோ ஹியூரிஸ்டிக்',
  'Not run yet': 'இன்னும் இயக்கப்படவில்லை',
  'Model & outcomes': 'மாடல் மற்றும் முடிவுகள்',
  'Classification results and decision split':
    'வகைப்பாடு முடிவுகள் மற்றும் முடிவுப் பங்கீடு',
  'Predicted classes': 'கணிக்கப்பட்ட வகுப்புகள்',
  'In review': 'மதிப்பாய்வில்',
  'No classifier runs yet': 'இன்னும் வகைப்படுத்தி இயக்கப்படவில்லை',
  'Unknown classifier': 'தெரியாத வகைப்படுத்தி',
  'Unable to load the admin dashboard. Please try again.':
    'நிர்வாக டாஷ்போர்டை ஏற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  'Total users': 'மொத்த பயனர்கள்',
  '{count} patient': '{count} நோயாளி',
  '{count} patients': '{count} நோயாளிகள்',
  '{count} admin': '{count} நிர்வாகி',
  '{count} admins': '{count} நிர்வாகிகள்',
  '{count} active': '{count} செயலில்',
  'Total screenings': 'மொத்த பரிசோதனைகள்',
  '{count} in the last {days} days': 'கடந்த {days} நாட்களில் {count}',
  'Pending reviews': 'நிலுவையில் உள்ள மதிப்பாய்வுகள்',
  'Awaiting a specialist decision': 'நிபுணரின் முடிவுக்காகக் காத்திருக்கிறது',
  'No cases waiting for review': 'மதிப்பாய்வுக்காகக் காத்திருக்கும் வழக்குகள் இல்லை',
  'Avg. confidence': 'சராசரி நம்பிக்கை',
  'Across {count} analysed image': 'பகுப்பாய்வு செய்யப்பட்ட {count} படத்தின் அடிப்படையில்',
  'Across {count} analysed images': 'பகுப்பாய்வு செய்யப்பட்ட {count} படங்களின் அடிப்படையில்',
  'No analysed images yet': 'இன்னும் பகுப்பாய்வு செய்யப்பட்ட படங்கள் இல்லை',
  'Welcome back, {name}': 'மீண்டும் வருக, {name}',
  Admin: 'நிர்வாகி',
  'Monitor patients, screening activity and the human-review queue.':
    'நோயாளிகள், பரிசோதனை செயல்பாடு மற்றும் மனித மதிப்பாய்வு வரிசையைக் கண்காணிக்கவும்.',
  'Loading admin dashboard...': 'நிர்வாக டாஷ்போர்டு ஏற்றப்படுகிறது...',
  'Could not load the dashboard': 'டாஷ்போர்டை ஏற்ற முடியவில்லை',
  'AI screening runs over the last {days} days':
    'கடந்த {days} நாட்களில் AI பரிசோதனை இயக்கங்கள்',
  'Human review queue': 'மனித மதிப்பாய்வு வரிசை',
  'HUMAN REVIEW cases waiting for a specialist decision':
    'நிபுணரின் முடிவுக்காகக் காத்திருக்கும் மனித மதிப்பாய்வு வழக்குகள்',
  '{count} pending': '{count} நிலுவையில்',
  'All caught up': 'அனைத்தும் முடிந்தது',
  'No screenings are waiting for human review right now.':
    'தற்போது மனித மதிப்பாய்வுக்காகக் காத்திருக்கும் பரிசோதனைகள் எதுவும் இல்லை.',
  'Unnamed patient': 'பெயரிடப்படாத நோயாளி',
  'Screening #{id} · {date}': 'பரிசோதனை #{id} · {date}',
  'Review case': 'வழக்கை மதிப்பாய்வு செய்',
  'Recent screenings': 'சமீபத்திய பரிசோதனைகள்',
  'Latest AI screening runs across all patients':
    'அனைத்து நோயாளிகளின் சமீபத்திய AI பரிசோதனைகள்',
  'View all': 'அனைத்தையும் பார்',
  'No screenings yet': 'இன்னும் பரிசோதனைகள் இல்லை',
  'Patient screening runs will appear here as soon as they are submitted.':
    'நோயாளர் பரிசோதனைகள் சமர்ப்பிக்கப்பட்டவுடன் இங்கே தோன்றும்.',

  // Users page + table
  'Unable to load users. Please try again.':
    'பயனர்களை ஏற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  'The account status could not be updated.': 'கணக்கு நிலையைப் புதுப்பிக்க முடியவில்லை.',
  'Review patient and administrator accounts, and control who can sign in.':
    'நோயாளர் மற்றும் நிர்வாகி கணக்குகளை மதிப்பாய்வு செய்து, யார் உள்நுழையலாம் என்பதைக் கட்டுப்படுத்தவும்.',
  '{count} user': '{count} பயனர்',
  '{count} users': '{count} பயனர்கள்',
  'All accounts': 'அனைத்து கணக்குகள்',
  'Deactivated accounts cannot sign in until they are reactivated.':
    'செயலிழக்கப்பட்ட கணக்குகள் மீண்டும் செயல்படுத்தப்படும் வரை உள்நுழைய முடியாது.',
  'Search by name or email': 'பெயர் அல்லது மின்னஞ்சல் மூலம் தேடுக',
  'Search users by name or email': 'பெயர் அல்லது மின்னஞ்சல் மூலம் பயனர்களைத் தேடுக',
  Search: 'தேடுக',
  'Loading users...': 'பயனர்கள் ஏற்றப்படுகிறார்கள்...',
  'Could not load users': 'பயனர்களை ஏற்ற முடியவில்லை',
  'No users found': 'பயனர்கள் யாரும் கண்டறியப்படவில்லை',
  'No account matches “{query}”. Try a different name or email.':
    '“{query}” உடன் பொருந்தும் கணக்கு எதுவும் இல்லை. வேறு பெயர் அல்லது மின்னஞ்சலை முயற்சிக்கவும்.',
  'Registered accounts will appear here.': 'பதிவு செய்யப்பட்ட கணக்குகள் இங்கே தோன்றும்.',
  User: 'பயனர்',
  Role: 'பங்கு',
  Status: 'நிலை',
  Screenings: 'பரிசோதனைகள்',
  Joined: 'இணைந்த தேதி',
  Action: 'செயல்',
  'Unnamed user': 'பெயரிடப்படாத பயனர்',
  Active: 'செயலில்',
  Inactive: 'செயலிழந்தது',
  'Current account': 'தற்போதைய கணக்கு',
  'Saving...': 'சேமிக்கிறது...',
  Deactivate: 'செயலிழக்கச் செய்',
  Activate: 'செயல்படுத்து',

  // Screenings page + table
  'All decisions': 'அனைத்து முடிவுகள்',
  'Unable to load screenings. Please try again.':
    'பரிசோதனைகளை ஏற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  'Every AI eye-screening run across all patients, newest first.':
    'அனைத்து நோயாளிகளின் ஒவ்வொரு AI கண் பரிசோதனையும், புதியதில் தொடங்கி.',
  '{count} screening': '{count} பரிசோதனை',
  '{count} screenings': '{count} பரிசோதனைகள்',
  'Screening history': 'பரிசோதனை வரலாறு',
  'Latest 100 runs matching the filters below.':
    'கீழே உள்ள வடிகட்டிகளுடன் பொருந்தும் சமீபத்திய 100 பரிசோதனைகள்.',
  'Filter by decision': 'முடிவின் அடிப்படையில் வடிகட்டு',
  'Search by patient name or email': 'நோயாளர் பெயர் அல்லது மின்னஞ்சல் மூலம் தேடுக',
  'Search screenings by patient name or email':
    'நோயாளர் பெயர் அல்லது மின்னஞ்சல் மூலம் பரிசோதனைகளைத் தேடுக',
  'Loading screenings...': 'பரிசோதனைகள் ஏற்றப்படுகின்றன...',
  'Could not load screenings': 'பரிசோதனைகளை ஏற்ற முடியவில்லை',
  'No screenings found': 'பரிசோதனைகள் எதுவும் கண்டறியப்படவில்லை',
  'No screening matches these filters. Try changing the decision or search.':
    'இந்த வடிகட்டிகளுடன் பொருந்தும் பரிசோதனை இல்லை. முடிவு அல்லது தேடலை மாற்றி முயற்சிக்கவும்.',
  'Patient screening runs will appear here once images are submitted.':
    'படங்கள் சமர்ப்பிக்கப்பட்டவுடன் நோயாளர் பரிசோதனைகள் இங்கே தோன்றும்.',
  'AI result': 'AI முடிவு',
  Confidence: 'நம்பிக்கை',
  Decision: 'முடிவு',
  Review: 'மதிப்பாய்வு',
  Date: 'தேதி',
  'Pending review': 'மதிப்பாய்வு நிலுவையில்',
  Reviewed: 'மதிப்பாய்வு முடிந்தது',
  'Not analysed': 'பகுப்பாய்வு செய்யப்படவில்லை',

  // Review modal
  'The eye image could not be loaded.': 'கண் படத்தை ஏற்ற முடியவில்லை.',
  'The review could not be saved. Please try again.':
    'மதிப்பாய்வைச் சேமிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  'Review screening #{id}': 'பரிசோதனை #{id} ஐ மதிப்பாய்வு செய்',
  'Close review dialog': 'மதிப்பாய்வு உரையாடலை மூடு',
  'Loading eye image...': 'கண் படம் ஏற்றப்படுகிறது...',
  'Eye image submitted for screening {id}':
    'பரிசோதனை {id} க்கு சமர்ப்பிக்கப்பட்ட கண் படம்',
  'This patient uploaded a PDF document.':
    'இந்த நோயாளர் ஒரு PDF ஆவணத்தைப் பதிவேற்றியுள்ளார்.',
  'Open PDF': 'PDF ஐத் திற',
  'AI suggestion: {label}': 'AI பரிந்துரை: {label}',
  'Confidence {value}': 'நம்பிக்கை {value}',
  'Submitted {date}': 'சமர்ப்பிக்கப்பட்டது {date}',
  'Why a human is reviewing': 'ஏன் ஒரு மனிதர் மதிப்பாய்வு செய்கிறார்',
  'Reviewer note (optional)': 'மதிப்பாய்வாளர் குறிப்பு (விருப்பத்தேர்வு)',
  'Add a short note for the patient record...':
    'நோயாளர் பதிவுக்கு ஒரு சிறு குறிப்பைச் சேர்க்கவும்...',
  "Accepting confirms the AI result and updates the patient's report. Rejecting removes the pending report and asks the patient to retake the photo.":
    'ஏற்றுக்கொள்வது AI முடிவை உறுதிப்படுத்தி நோயாளரின் அறிக்கையைப் புதுப்பிக்கும். நிராகரிப்பது நிலுவையில் உள்ள அறிக்கையை நீக்கி, நோயாளரை புகைப்படத்தை மீண்டும் எடுக்கச் சொல்லும்.',
  'Rejecting...': 'நிராகரிக்கிறது...',
  'Reject result': 'முடிவை நிராகரி',
  'Accepting...': 'ஏற்றுக்கொள்கிறது...',
  'Accept result': 'முடிவை ஏற்றுக்கொள்',
}
