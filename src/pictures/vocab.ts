// Closed picture vocabulary. Each Easy Read line is matched to one picture by keywords,
// in plain code. Pictures are made once, in the cloud, from these non-personal scenes only,
// then reviewed by a person before they ship. No letter text is ever sent to make a picture.

import type { Category } from '../pipeline';

export interface PicturePhrase {
  id: string;
  /** Short name a person reviewing the picture sees. */
  label: string;
  /** What the picture shows. Sent to the image model. Never contains letter content. */
  scene: string;
  /** Lines that match this go to this picture. Checked in list order: specific first. */
  match: RegExp;
}

// Order matters: the first match wins, so specific pictures come before general ones.
export const VOCAB: PicturePhrase[] = [
  { id: 'fine-penalty', label: 'Fine or extra cost', scene: 'a red warning triangle next to a pile of coins, meaning you may have to pay extra', match: /\b(fine|fined|penalty|extra (cost|charge)|charges may apply|cost you more|added cost)\b/i },
  { id: 'court', label: 'Court', scene: 'a simple court building with columns', match: /\b(court|summons|legal action|bailiffs?|enforcement)\b/i },
  { id: 'meter', label: 'Prepayment meter', scene: 'an electricity meter fixed on a wall at home', match: /\bmeters?\b/i },
  { id: 'no-food', label: 'Do not eat', scene: 'an empty plate and cutlery with a big red cross over them, meaning do not eat', match: /\b(do not eat|don't eat|not eat|no food|fasting|fast for)\b/i },
  { id: 'blood-test', label: 'Blood test', scene: 'a nurse gently taking a small blood sample from the arm of a seated adult', match: /\bblood\b/i },
  { id: 'medicine', label: 'Medicines', scene: 'a few medicine boxes and a pill bottle next to a written list', match: /\b(medicines?|medications?|tablets|pills|prescriptions?)\b/i },
  { id: 'water', label: 'Drink water', scene: 'a clear glass of water', match: /\b(drink|water)\b/i },
  { id: 'missed', label: 'Missed or cannot come', scene: 'an empty chair in a waiting room with a clock on the wall, meaning a missed appointment', match: /\b(?:miss\s+(?:it|the|your|an?|this|that|appointments?|tests?|payments?)|missed|missing|can'?t (come|go|attend)|cannot (come|go|attend)|unable to attend|not able to come)\b/i },
  { id: 'someone-you-trust', label: 'Ask someone you trust', scene: 'two adult friends sitting together at a kitchen table, one helping the other read a letter', match: /\b(someone you trust|ask someone|a friend|family|support worker|carer)\b/i },
  { id: 'direct-debit', label: 'Direct Debit or monthly payment', scene: 'a bank card next to a calendar with a tick on the same day of every month', match: /\b(direct debit|monthly|each month|every month|instal(l)?ments?)\b/i },
  { id: 'refund', label: 'Money back', scene: 'coins going back into an open hand, meaning a refund', match: /\b(refund|money back|credit(ed)?|overpaid)\b/i },
  { id: 'discount', label: 'Discount or reduction', scene: 'a price tag with the price crossed out and a smaller price below it', match: /\b(discount|reduction|reduced|single person|single occupancy|cheaper|less to pay)\b/i },
  { id: 'owe-money', label: 'Money you owe', scene: 'an adult looking at a paper bill marked with a red stamp, meaning money is owed', match: /\b(owe|owed|arrears|debt|outstanding|overdue|balance)\b/i },
  { id: 'council-tax', label: 'Council Tax', scene: 'a house next to a town hall building with a pound coin between them', match: /\bcouncil tax\b/i },
  { id: 'assessment', label: 'Assessment', scene: 'an adult talking with a friendly assessor across a table, with a form between them', match: /\b(assessment|assessed|assess|consultation)\b/i },
  { id: 'benefits-money', label: 'Benefits', scene: 'a caring hand giving coins to another hand, meaning support money', match: /\b(benefits?|pip|dla|universal credit|allowance|pension|award(ed)?|dwp|personal independence)\b/i },
  { id: 'phone-call', label: 'Phone call', scene: 'an adult making a phone call on a mobile phone', match: /\b(call|phone|ring|telephone|textphone)\b|\b0\d{3} ?\d{3} ?\d{4}\b/i },
  { id: 'website', label: 'Website', scene: 'a laptop screen showing a simple web page', match: /\b(website|online|internet|www\.|\.gov\.uk|\.co\.uk|email)\b/i },
  { id: 'write-letter', label: 'Write to them', scene: 'an adult writing a letter with a pen at a table', match: /\b(write to|write back|reply|in writing)\b/i },
  { id: 'tell-us', label: 'Tell them', scene: 'an adult talking to a friendly person at a help desk', match: /\b(tell us|tell them|let us know|let them know|contact us|contact them|inform)\b/i },
  { id: 'help-advice', label: 'Help and advice', scene: 'a friendly advisor helping an adult, both smiling', match: /\b(help|advice|adviser|advisor|support|citizens advice)\b/i },
  { id: 'appointment', label: 'Appointment', scene: 'a calendar page and a clock side by side, meaning an appointment', match: /\b(appointment|booked|visit us|come in|attend)\b/i },
  { id: 'time', label: 'Time', scene: 'a round wall clock', match: /(?<![£$€\d.,])\b\d{1,2}:\d{2}\s?(am|pm)?\b|(?<![£$€\d.,])\b\d{1,2}(\.\d{2})?\s?(am|pm)\b|\bo'?clock\b/i },
  { id: 'pay-bill', label: 'Pay', scene: 'an adult paying with a bank card at a card machine', match: /\b(pay|paid|payment|payments)\b/i },
  { id: 'bill', label: 'Bill', scene: 'a paper bill with a pound sign on it', match: /£|\b(bill|bills|charge|charges|cost|costs|fee|fees|amount)\b/i },
  { id: 'nurse', label: 'Nurse', scene: 'a friendly nurse in uniform', match: /\bnurse\b/i },
  { id: 'hospital', label: 'Hospital', scene: 'a hospital building', match: /\b(hospital|ward|clinic)\b/i },
  { id: 'doctor', label: 'Doctor', scene: 'a friendly doctor talking with an adult patient', match: /\b(doctor|gp|surgery|health|treatment|check ?up)\b/i },
  { id: 'energy', label: 'Gas and electricity', scene: 'a light bulb and an electric plug', match: /\b(electricity|energy|gas|power|heating)\b/i },
  { id: 'home', label: 'Home', scene: 'a small friendly house', match: /\b(home|house|property|flat|address|rent|landlord)\b/i },
  { id: 'form', label: 'Fill in a form', scene: 'an adult filling in a paper form with a pen', match: /\b(form|fill in|apply|application|claim|sign)\b/i },
  { id: 'change', label: 'Changes in your life', scene: 'an adult with two arrows turning in a circle beside them, meaning something has changed', match: /\b(change|changes|changed|move house|moving)\b/i },
  { id: 'bring', label: 'Bring with you', scene: 'an adult carrying a bag with papers in it', match: /\b(bring|take with you)\b/i },
  { id: 'id-number', label: 'Reference or account number', scene: 'a small card with a row of blank boxes, meaning a reference number', match: /\b(reference|account number|national insurance|ni number|customer number|nhs number)\b/i },
  { id: 'deadline', label: 'Deadline', scene: 'a calendar with one day circled in red', match: /\b(by|before|deadline|due|until|no later than)\b/i },
  { id: 'date', label: 'Date', scene: 'a calendar page', match: /\b(date|day|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/i },
  { id: 'council', label: 'Council', scene: 'a town hall building', match: /\bcouncil\b/i },
  { id: 'warning', label: 'Important', scene: 'a red warning triangle with an exclamation mark', match: /\b(must|important|warning|do not ignore|need to)\b/i },
  { id: 'not-sure', label: 'Not sure', scene: 'an adult scratching their head with a question mark above', match: /\b(not sure|unsure|question|questions)\b/i },
  { id: 'letter', label: 'Letter', scene: 'an envelope with a letter coming out of it', match: /\b(letter|sent|from|writes)\b/i },
];

/** Picture for each category when no phrase matches. */
export const CATEGORY_FALLBACK: Record<Category, string> = {
  money: 'bill',
  health: 'doctor',
  benefits: 'benefits-money',
  council: 'council',
  home: 'home',
  contact: 'phone-call',
  date: 'date',
  warning: 'warning',
  other: 'letter',
};

export function matchPicture(text: string, category: Category): string {
  return VOCAB.find((p) => p.match.test(text))?.id ?? CATEGORY_FALLBACK[category];
}

/** One style for every picture, so the library looks like one set. */
export function picturePrompt(scene: string): string {
  return `Make one square picture for an Easy Read leaflet for adults with a learning disability.
The picture shows: ${scene}.
Style: simple, friendly flat illustration. Bold clear dark outlines. Soft solid colours.
One clear subject in the middle with plenty of space around it. Plain white background.
No text, no letters, no numbers, no words, no logos, no signs with writing.
Any people are adults, shown with respect, with a mix of ages, skin tones and body types.`;
}
