import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

const burmese = {
  "Home": "ပင်မ",
  "Chores": "အိမ်မှုကိစ္စများ",
  "Expenses": "အသုံးစရိတ်",
  "Power": "မီးအခြေအနေ",
  "Settings": "ဆက်တင်များ",
  "Profile": "ကိုယ်ရေးအချက်အလက်",
  "Electricity": "လျှပ်စစ်မီး",
  "Power is on": "မီးလာနေပါသည်",
  "Power is off": "မီးပျက်နေပါသည်",
  "No status recorded": "အခြေအနေ မမှတ်တမ်းတင်ရသေးပါ",
  "Checking status…": "အခြေအနေ စစ်ဆေးနေပါသည်…",
  "Status unavailable": "အခြေအနေ မရရှိနိုင်ပါ",
  "View power history": "မီးအခြေအနေ မှတ်တမ်းကြည့်ရန်",
  "Shared expenses": "မျှဝေထားသော အသုံးစရိတ်",
  "Household outstanding": "အိမ်အတွက် ပေးရန်ကျန်ငွေ",
  "You owe": "သင်ပေးရန်ငွေ",
  "Loading balances…": "လက်ကျန်ငွေများ ရယူနေပါသည်…",
  "Net balances between current members.": "လက်ရှိအဖွဲ့ဝင်များအကြား ပေးရန်နှင့် ရရန် အသားတင်ငွေ။",
  "View expenses": "အသုံးစရိတ် ကြည့်ရန်",
  "Household community": "အိမ်အဖွဲ့",
  "Switch apartment": "အိမ် ပြောင်းရန်",
  "Your apartments": "သင်၏အိမ်များ",
  "Apartment name": "အိမ်အမည်",
  "Address (optional)": "လိပ်စာ (ထည့်လိုပါက)",
  "Invite code": "ဖိတ်ခေါ်ကုဒ်",
  "Create an apartment": "အိမ်အသစ် ဖန်တီးရန်",
  "Create apartment": "အိမ် ဖန်တီးရန်",
  "Join apartment": "အိမ်အဖွဲ့ ဝင်ရန်",
  "Join with an invite code": "ဖိတ်ခေါ်ကုဒ်ဖြင့် ဝင်ရန်",
  "Create or join an apartment from Home.": "ပင်မစာမျက်နှာတွင် အိမ်ဖန်တီးပါ သို့မဟုတ် အိမ်အဖွဲ့ဝင်ပါ။",
  "My chores": "ကျွန်ုပ်၏တာဝန်များ",
  "All": "အားလုံး",
  "Done": "ပြီးစီးပြီး",
  "No open chores assigned to you.": "သင့်အတွက် လုပ်ရန်ကျန်သော တာဝန်မရှိပါ။",
  "No open chores in this apartment.": "ဤအိမ်တွင် လုပ်ရန်ကျန်သော တာဝန်မရှိပါ။",
  "No completed chores yet.": "ပြီးစီးသော တာဝန်မရှိသေးပါ။",
  "Add a chore": "တာဝန်ထည့်ရန်",
  "Chore": "တာဝန်",
  "Details (optional)": "အသေးစိတ် (ထည့်လိုပါက)",
  "Due date (optional)": "နောက်ဆုံးရက် (ထည့်လိုပါက)",
  "Weekly rotation on": "အပတ်စဉ် တာဝန်လှည့်ခြင်း ဖွင့်ထားသည်",
  "Weekly rotation off": "အပတ်စဉ် တာဝန်လှည့်ခြင်း ပိတ်ထားသည်",
  "Creates one assignment per week, due Sunday in Yangon.": "တစ်ပတ်လျှင် တာဝန်တစ်ခု ဖန်တီးပြီး ရန်ကုန်စံတော်ချိန် တနင်္ဂနွေနေ့တွင် ပြီးရပါမည်။",
  "Assigned to": "တာဝန်ပေးထားသူ",
  "Unassigned": "တာဝန် မပေးထားပါ",
  "Pending": "လုပ်ရန်ကျန်",
  "Complete": "ပြီးစီးပြီး",
  "Save chore": "တာဝန် သိမ်းရန်",
  "Mark complete": "ပြီးစီးကြောင်း မှတ်ရန်",
  "Reopen": "ပြန်ဖွင့်ရန်",
  "Edit": "ပြင်ရန်",
  "Delete": "ဖျက်ရန်",
  "Expense name": "အသုံးစရိတ်အမည်",
  "Total (MMK)": "စုစုပေါင်း (ကျပ်)",
  "Date paid": "ပေးချေသည့်ရက်",
  "Paid by": "ပေးချေသူ",
  "Participants": "ပါဝင်သူများ",
  "Split preview": "ခွဲဝေမှု ကြိုကြည့်ရန်",
  "Monthly report": "လစဉ်အစီရင်ခံစာ",
  "Add an expense": "အသုံးစရိတ် ထည့်ရန်",
  "Balances": "လက်ကျန်ငွေများ",
  "Outstanding shares": "ပေးရန်ကျန်သော ခွဲဝေငွေများ",
  "Owed to you": "သင်ရရန်ငွေ",
  "Your role": "သင့်အခန်းကဏ္ဍ",
  "Members": "အဖွဲ့ဝင်များ",
  "Due": "နောက်ဆုံးရက်",
  "admin": "စီမံသူ",
  "member": "အဖွဲ့ဝင်",
  "guest": "ဧည့်သည်",
  "Category": "အမျိုးအစား",
  "electricity": "မီတာခ",
  "water": "ရေဖိုး",
  "internet": "အင်တာနက်ခ",
  "rent": "အိမ်ငှားခ",
  "other": "အခြား",
  "Include": "ထည့်ရန်",
  "Exclude": "ချန်ရန်",
  "Total expenses": "စုစုပေါင်း အသုံးစရိတ်",
  "Currently unpaid shares": "လက်ရှိ ပေးရန်ကျန်ငွေ",
  "Entries": "အရေအတွက်",
  "Total": "စုစုပေါင်း",
  "Invalid email or password": "အီးမေးလ် သို့မဟုတ် စကားဝှက် မမှန်ပါ။",
  "Please sign in again.": "အကောင့် ပြန်ဝင်ပါ။",
  "The server is taking too long to respond. Try again.": "ဆာဗာ တုံ့ပြန်မှု ကြာနေပါသည်။ ပြန်ကြိုးစားပါ။",
  "You are not authorized": "ဤလုပ်ဆောင်ချက်အတွက် ခွင့်ပြုချက် မရှိပါ။",
  "Receipt storage is not configured": "ပြေစာသိမ်းဆည်းမှု မပြင်ဆင်ရသေးပါ။",
  "Could not save the expense.": "အသုံးစရိတ်ကို မသိမ်းနိုင်ပါ။",
  "Could not save the settlement.": "ပေးချေမှုကို မသိမ်းနိုင်ပါ။",
  "Could not export the report.": "အစီရင်ခံစာကို မထုတ်နိုင်ပါ။",
  "No expenses recorded.": "အသုံးစရိတ် မမှတ်တမ်းတင်ရသေးပါ။",
  "Newer expenses": "ပိုသစ်သော အသုံးစရိတ်များ",
  "Older expenses": "ပိုဟောင်းသော အသုံးစရိတ်များ",
  "Save expense": "အသုံးစရိတ် သိမ်းရန်",
  "Attach receipt": "ပြေစာ ပူးတွဲရန်",
  "View receipt": "ပြေစာ ကြည့်ရန်",
  "Hide receipt": "ပြေစာ ဖျောက်ရန်",
  "Mark share paid": "ပေးချေပြီးကြောင်း မှတ်ရန်",
  "Reopen share": "ပေးရန်အဖြစ် ပြန်မှတ်ရန်",
  "Use equal split": "အညီအမျှ ခွဲဝေရန်",
  "Use custom split": "စိတ်ကြိုက် ခွဲဝေရန်",
  "Community": "အိမ်အဖွဲ့",
  "Notices": "ကြေညာချက်များ",
  "Polls": "မဲပေးမှုများ",
  "Chat": "စကားပြောခန်း",
  "Notice": "ကြေညာချက်",
  "Message": "စာတို",
  "Poll question": "မေးခွန်း",
  "Choices, one per line": "ရွေးချယ်စရာ တစ်ကြောင်းလျှင် တစ်ခု",
  "Send message": "စာပို့ရန်",
  "Create poll": "မဲပေးမှု ဖန်တီးရန်",
  "Post notice": "ကြေညာချက် တင်ရန်",
  "No messages yet.": "စာတို မရှိသေးပါ။",
  "Newer entries": "ပိုသစ်သော မှတ်တမ်းများ",
  "Older entries": "ပိုဟောင်းသော မှတ်တမ်းများ",
  "Back to Home": "ပင်မသို့ ပြန်ရန်",
  "Back to Expenses": "အသုံးစရိတ်သို့ ပြန်ရန်",
  "Export PDF": "PDF ထုတ်ရန်",
  "Preparing PDF…": "PDF ပြင်ဆင်နေပါသည်…",
  "Choose a date": "ရက်စွဲ ရွေးရန်",
  "Previous": "ယခင်",
  "Next": "နောက်",
  "Today": "ယနေ့",
  "Clear date": "ရက်စွဲ ဖယ်ရန်",
  "Cancel": "မလုပ်တော့ပါ",
  "Saving…": "သိမ်းနေပါသည်…",
  "Working…": "လုပ်ဆောင်နေပါသည်…",
  "Confirm": "အတည်ပြုရန်",
  "Try again": "ပြန်ကြိုးစားရန်",
  "Note (optional)": "မှတ်စု (ထည့်လိုပါက)",
  "Record power on": "မီးလာကြောင်း မှတ်ရန်",
  "Record power off": "မီးပျက်ကြောင်း မှတ်ရန်",
  "Newer records": "ပိုသစ်သော မှတ်တမ်းများ",
  "Older records": "ပိုဟောင်းသော မှတ်တမ်းများ",
  "Rotate invite code": "ဖိတ်ခေါ်ကုဒ် ပြောင်းရန်",
  "Loading members…": "အဖွဲ့ဝင်များ ရယူနေပါသည်…",
  "Replace the current invite code?": "လက်ရှိ ဖိတ်ခေါ်ကုဒ်ကို ပြောင်းမည်လား။",
  "Replace code": "ကုဒ် ပြောင်းရန်",
  "Leave apartment": "အိမ်အဖွဲ့မှ ထွက်ရန်",
  "Remove member": "အဖွဲ့ဝင် ဖယ်ရှားရန်",
  "Sign out": "အကောင့်မှ ထွက်ရန်",
  "Signing out…": "အကောင့်မှ ထွက်နေပါသည်…",
  "Restoring your session…": "အကောင့် ပြန်ချိတ်ဆက်နေပါသည်…",
  "Create an account": "အကောင့် ဖန်တီးရန်",
  "Create account": "အကောင့် ဖန်တီးရန်",
  "Sign in to Eain Su": "Eain Su သို့ ဝင်ရန်",
  "Sign in": "ဝင်ရန်",
  "Back to sign in": "အကောင့်ဝင်ရန် ပြန်သွားပါ",
  "Use at least 8 characters for your password.": "စကားဝှက်အတွက် အနည်းဆုံး စာလုံး ၈ လုံး သုံးပါ။",
  "Display name": "ဖော်ပြမည့် အမည်",
  "Email": "အီးမေးလ်",
  "Password": "စကားဝှက်",
  "Please wait…": "ခေတ္တ စောင့်ပါ…"
} as Record<string, string>;

type Locale = 'en' | 'my';
const key = 'eainsu.language';
const LanguageContext = createContext({ locale: 'en' as Locale, toggle: () => {}, t: (label: string) => label });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('en');
  useEffect(() => {
    let current = true;
    const read = async () => {
      const value = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : await SecureStore.getItemAsync(key);
      if (current && value === 'my') setLocale('my');
    };
    void read().catch(() => {});
    return () => { current = false; };
  }, []);

  function toggle() {
    const next = locale === 'en' ? 'my' : 'en';
    setLocale(next);
    if (Platform.OS === 'web') {
      try { globalThis.localStorage?.setItem(key, next); } catch { /* Keep the current preference in memory. */ }
    } else {
      void SecureStore.setItemAsync(key, next).catch(() => {});
    }
  }

  return <LanguageContext.Provider value={{ locale, toggle, t: (label) => locale === 'my' && Object.hasOwn(burmese, label) ? burmese[label] : label }}>
    {children}
  </LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
