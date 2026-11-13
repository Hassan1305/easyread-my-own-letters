// Synthetic letters only. All names, addresses and numbers are made up.

export interface Sample {
  id: string;
  title: string;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'council-tax',
    title: 'Council tax bill',
    text: `Exampleton Borough Council
Council Tax Department

Dear Sam Example,

Council Tax Bill 2026/27 - Account reference CT-000-1234

Your annual Council Tax liability for the property at 1 Sample Road, Exampleton EX1 1AA is £1,250.00. This has been calculated in accordance with the valuation band (Band B) assigned to your dwelling.

You have elected to pay by ten monthly instalments. Your first instalment of £125.00 is due on or before 14 December 2026. Subsequent instalments of £125.00 are due on the 14th of each month.

If payment is not received by the due date, a reminder notice will be issued. Failure to pay following a reminder may result in the full annual amount becoming payable immediately and a summons being issued, which may incur additional costs of £70.

If you are experiencing difficulty paying, or believe you may be entitled to a discount or Council Tax Support, please contact us on 0100 000 0000 or visit www.exampleton.example/counciltax.

Yours sincerely,
Revenues Manager`,
  },
  {
    id: 'gp-appointment',
    title: 'Doctor (GP) blood test',
    text: `Example Street Surgery

Dear Mr Alex Sample,

Following your recent consultation, your GP has requested that you attend for a fasting blood test to review your cholesterol and HbA1c levels.

An appointment has been booked for you on Tuesday 2 December 2026 at 8:40am with the practice nurse. Please do not eat anything for 10 to 12 hours prior to your appointment. You may drink water.

If you are unable to attend, please telephone the surgery on 0100 000 0001 at least 24 hours in advance so that the appointment can be offered to another patient. Missed appointments may result in a delay to your treatment.

Please bring a list of your current medications.

Kind regards,
Reception Team`,
  },
  {
    id: 'energy-debt',
    title: 'Energy bill arrears',
    text: `Sample Energy Ltd

Dear Customer,

Account number: 0000 1111 2222

Our records indicate that your electricity account is in arrears by £312.47. Despite previous correspondence, this balance remains outstanding.

To avoid further action, please pay the outstanding balance in full or contact us to arrange an affordable payment plan by 5 January 2027.

If we do not hear from you by this date, we may apply to install a prepayment meter at your property. Additional charges may apply.

You can call us free on 0800 000 0002, Monday to Friday 8am to 6pm. If you are struggling to pay, free independent advice is available from Citizens Advice.

Customer Accounts Team`,
  },
];
