import type { Language } from '@/types';

export interface TranslationDictionary {
  brand: {
    name: string;
    shortName: string;
    tagline: string;
    motto: string;
  };
  nav: {
    dashboard: string;
    students: string;
    staff: string;
    academics: string;
    attendance: string;
    homework: string;
    exams: string;
    fees: string;
    announcements: string;
    timetables: string;
    leaves: string;
    calendar: string;
    settings: string;
    more: string;
  };
  header: {
    searchPlaceholder: string;
    notifications: string;
    profile: string;
    accountSettings: string;
    signOut: string;
    phaseBadge: string;
    collapseSidebar: string;
    expandSidebar: string;
    noSearchResults: string;
  };
  common: {
    add: string;
    edit: string;
    delete: string;
    save: string;
    saving: string;
    cancel: string;
    close: string;
    refresh: string;
    search: string;
    all: string;
    active: string;
    inactive: string;
    actions: string;
    status: string;
    loading: string;
    readOnly: string;
    noSchoolTitle: string;
    noSchoolBody: string;
    setupSchoolBtn: string;
    liveTag: string;
    empty: string;
  };
  login: {
    welcomeBack: string;
    subtitle: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    rolePreviewLabel: string;
    rememberMe: string;
    forgotPassword: string;
    forgotNotice: string;
    signIn: string;
    demoNote: string;
    feature1Title: string;
    feature1Desc: string;
    feature2Title: string;
    feature2Desc: string;
    feature3Title: string;
    feature3Desc: string;
    footerNote: string;
  };
  dashboard: {
    greeting: string;
    overviewSubtitle: string;
    phaseBannerTitle: string;
    phaseBannerBody: string;
    kpiStudents: string;
    kpiTeachers: string;
    kpiAttendance: string;
    kpiFees: string;
    chartTitle: string;
    chartSubtitle: string;
    feeChartTitle: string;
    feeChartSubtitle: string;
    quickModulesTitle: string;
    sampleDataTag: string;
    comingInPhase: string;
    backToDashboard: string;
    setupTitle: string;
    setupBody: string;
    noAttendanceTitle: string;
    noAttendanceBody: string;
    noFeesTitle: string;
    noFeesBody: string;
    collected: string;
    pending: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    brand: {
      name: 'The Blossoms Global School',
      shortName: 'Blossoms Global',
      tagline: 'School Management Portal',
      motto: 'Modeling Excellence',
    },
    nav: {
      dashboard: 'Dashboard',
      students: 'Students',
      staff: 'Teachers & Staff',
      academics: 'Academics',
      attendance: 'Attendance',
      homework: 'Homework',
      exams: 'Exams & Grades',
      fees: 'Fees & Billing',
      announcements: 'Notices',
      timetables: 'Timetables',
      leaves: 'Leave Requests',
      calendar: 'Calendar',
      settings: 'Settings',
      more: 'Menu',
    },
    header: {
      searchPlaceholder: 'Search students, classes, notices...',
      notifications: 'Notifications',
      profile: 'My Profile',
      accountSettings: 'Account Settings',
      signOut: 'Sign Out',
      phaseBadge: 'Live Portal',
      collapseSidebar: 'Collapse',
      expandSidebar: 'Expand sidebar',
      noSearchResults: 'No matching modules found',
    },
    common: {
      add: 'Add New',
      edit: 'Edit',
      delete: 'Delete',
      save: 'Save Changes',
      saving: 'Saving...',
      cancel: 'Cancel',
      close: 'Close',
      refresh: 'Refresh',
      search: 'Search...',
      all: 'All',
      active: 'Active',
      inactive: 'Inactive',
      actions: 'Actions',
      status: 'Status',
      loading: 'Loading...',
      readOnly: 'Read Only',
      noSchoolTitle: 'No School Profile Found',
      noSchoolBody:
        'Create your school profile in School Setup / Academics first to manage sessions, classes, students, and staff.',
      setupSchoolBtn: 'Go to School Setup',
      liveTag: 'Live Data',
      empty: 'No records found',
    },
    login: {
      welcomeBack: 'Sign in to your portal',
      subtitle: 'Access academics, attendance, fees, and school updates.',
      emailLabel: 'Email or Admission / Employee ID',
      emailPlaceholder: 'BGS-2026-001 or name@blossomsglobal.edu',
      passwordLabel: 'Password',
      passwordPlaceholder: 'Enter your password',
      rolePreviewLabel: 'Portal Role',
      rememberMe: 'Remember me',
      forgotPassword: 'Forgot password?',
      forgotNotice:
        'Please contact your School Administrator to reset your password.',
      signIn: 'Sign In to Portal',
      demoNote:
        'Secured with Supabase Auth & PostgreSQL RLS. Your role (Super Admin, School Admin, Teacher, or Student) is verified from your account profile.',
      feature1Title: 'Unified 4-Role Portal',
      feature1Desc: 'Tailored access for Super Admin, School Admin, Teachers, and Students.',
      feature2Title: 'Row-Level Security Ready',
      feature2Desc: 'Architected for Supabase Auth and PostgreSQL RLS policies.',
      feature3Title: 'Bilingual & Installable PWA',
      feature3Desc: 'Full English / Hindi bilingual support with responsive mobile-first design.',
      footerNote: '© 2026 The Blossoms Global School. All rights reserved.',
    },
    dashboard: {
      greeting: 'Welcome back',
      overviewSubtitle: 'Live school metrics and management overview powered by Supabase.',
      phaseBannerTitle: 'Get Started with School Setup',
      phaseBannerBody:
        'Your database is connected. Start by configuring your school profile, academic session, classes & sections, then enroll students and faculty.',
      kpiStudents: 'Total Students',
      kpiTeachers: 'Faculty & Staff',
      kpiAttendance: 'Avg. Attendance',
      kpiFees: 'Fee Collection',
      chartTitle: 'Attendance Trend',
      chartSubtitle: 'Daily attendance rate calculated from student attendance records',
      feeChartTitle: 'Fee Collection Overview',
      feeChartSubtitle: 'Collected vs. pending dues aggregated from student fee invoices',
      quickModulesTitle: 'School Modules',
      sampleDataTag: 'Live Supabase Data',
      comingInPhase: 'Available in your portal.',
      backToDashboard: 'Back to Dashboard',
      setupTitle: 'Get Started with School Setup',
      setupBody:
        'No student or faculty records found yet. Create your academic session, classes, sections, and add your first records.',
      noAttendanceTitle: 'No attendance records yet',
      noAttendanceBody:
        'Daily attendance trend will appear here automatically once attendance is marked.',
      noFeesTitle: 'No fee invoices yet',
      noFeesBody:
        'Collected vs. pending fee bars will appear here automatically once fee records are created.',
      collected: 'Collected',
      pending: 'Pending',
    },
  },
  hi: {
    brand: {
      name: 'द ब्लॉसम्स ग्लोबल स्कूल',
      shortName: 'ब्लॉसम्स ग्लोबल',
      tagline: 'विद्यालय प्रबंधन पोर्टल',
      motto: 'मॉडलिंग एक्सीलेंस',
    },
    nav: {
      dashboard: 'डैशबोर्ड',
      students: 'छात्र',
      staff: 'शिक्षक व स्टाफ',
      academics: 'शिक्षण कार्य',
      attendance: 'उपस्थिति',
      homework: 'गृहकार्य',
      exams: 'परीक्षा व परिणाम',
      fees: 'शुल्क व बिलिंग',
      announcements: 'सूचनाएं',
      timetables: 'समय-सारणी',
      leaves: 'अवकाश आवेदन',
      calendar: 'कैलेंडर',
      settings: 'सेटिंग्स',
      more: 'मेनू',
    },
    header: {
      searchPlaceholder: 'छात्र, कक्षा, सूचना खोजें...',
      notifications: 'सूचनाएं',
      profile: 'मेरी प्रोफ़ाइल',
      accountSettings: 'खाता सेटिंग्स',
      signOut: 'लॉग आउट',
      phaseBadge: 'लाइव पोर्टल',
      collapseSidebar: 'संकुचित करें',
      expandSidebar: 'साइडबार खोलें',
      noSearchResults: 'कोई मेल खाने वाला मॉड्यूल नहीं मिला',
    },
    common: {
      add: 'नया जोड़ें',
      edit: 'संपादित करें',
      delete: 'हटाएं',
      save: 'सहेजें',
      saving: 'सहेजा जा रहा है...',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      refresh: 'रीफ़्रेश',
      search: 'खोजें...',
      all: 'सभी',
      active: 'सक्रिय',
      inactive: 'निष्क्रिय',
      actions: 'कार्रवाई',
      status: 'स्थिति',
      loading: 'लोड हो रहा है...',
      readOnly: 'केवल पठन',
      noSchoolTitle: 'कोई विद्यालय प्रोफ़ाइल नहीं मिली',
      noSchoolBody:
        'सत्र, कक्षाएं, छात्र और स्टाफ प्रबंधित करने के लिए पहले शिक्षण कार्य / स्कूल सेटअप में विद्यालय प्रोफ़ाइल बनाएं।',
      setupSchoolBtn: 'स्कूल सेटअप पर जाएं',
      liveTag: 'लाइव डेटा',
      empty: 'कोई रिकॉर्ड नहीं मिला',
    },
    login: {
      welcomeBack: 'पोर्टल में साइन इन करें',
      subtitle: 'शिक्षण, उपस्थिति, शुल्क और विद्यालय अपडेट देखें।',
      emailLabel: 'ईमेल या प्रवेश / कर्मचारी आईडी',
      emailPlaceholder: 'BGS-2026-001 या name@blossomsglobal.edu',
      passwordLabel: 'पासवर्ड',
      passwordPlaceholder: 'अपना पासवर्ड दर्ज करें',
      rolePreviewLabel: 'पोर्टल भूमिका',
      rememberMe: 'मुझे याद रखें',
      forgotPassword: 'पासवर्ड भूल गए?',
      forgotNotice:
        'अपना पासवर्ड रीसेट करने के लिए कृपया अपने स्कूल एडमिनिस्ट्रेटर से संपर्क करें।',
      signIn: 'पोर्टल में साइन इन करें',
      demoNote:
        'Supabase Auth और PostgreSQL RLS द्वारा सुरक्षित। आपकी भूमिका (सुपर एडमिन, स्कूल एडमिन, शिक्षक या छात्र) आपके खाते के प्रोफ़ाइल से सत्यापित होती है।',
      feature1Title: '4-भूमिका एकीकृत पोर्टल',
      feature1Desc: 'सुपर एडमिन, स्कूल एडमिन, शिक्षक और छात्रों के लिए उपयुक्त एक्सेस।',
      feature2Title: 'RLS सुरक्षा के लिए तैयार',
      feature2Desc: 'Supabase Auth और PostgreSQL RLS नीतियों के लिए संरचित।',
      feature3Title: 'द्विभाषी एवं PWA समर्थित',
      feature3Desc: 'पूर्ण अंग्रेज़ी / हिंदी द्विभाषी समर्थन और मोबाइल-अनुकूल डिज़ाइन।',
      footerNote: '© 2026 द ब्लॉसम्स ग्लोबल स्कूल। सर्वाधिकार सुरक्षित।',
    },
    dashboard: {
      greeting: 'पुनः स्वागत है',
      overviewSubtitle: 'Supabase से संचालित लाइव विद्यालय मेट्रिक्स और प्रबंधन अवलोकन।',
      phaseBannerTitle: 'स्कूल सेटअप के साथ शुरुआत करें',
      phaseBannerBody:
        'आपका डेटाबेस कनेक्ट है। विद्यालय प्रोफ़ाइल, शैक्षणिक सत्र, कक्षाएं व सेक्शन बनाकर छात्रों व शिक्षकों को जोड़ें।',
      kpiStudents: 'कुल छात्र',
      kpiTeachers: 'शिक्षक व स्टाफ',
      kpiAttendance: 'औसत उपस्थिति',
      kpiFees: 'शुल्क संग्रह',
      chartTitle: 'उपस्थिति रुझान',
      chartSubtitle: 'छात्र उपस्थिति रिकॉर्ड से गणना की गई दैनिक उपस्थिति दर',
      feeChartTitle: 'शुल्क संग्रह अवलोकन',
      feeChartSubtitle: 'शुल्क इनवॉइस से प्राप्त बनाम बकाया राशि',
      quickModulesTitle: 'विद्यालय मॉड्यूल',
      sampleDataTag: 'लाइव Supabase डेटा',
      comingInPhase: 'आपके पोर्टल में उपलब्ध।',
      backToDashboard: 'डैशबोर्ड पर लौटें',
      setupTitle: 'स्कूल सेटअप के साथ शुरुआत करें',
      setupBody:
        'अभी तक कोई छात्र या स्टाफ रिकॉर्ड नहीं है। अपना शैक्षणिक सत्र, कक्षाएं, सेक्शन और पहले रिकॉर्ड जोड़ें।',
      noAttendanceTitle: 'अभी कोई उपस्थिति रिकॉर्ड नहीं',
      noAttendanceBody:
        'उपस्थिति दर्ज होने के बाद दैनिक उपस्थिति रुझान यहाँ स्वतः दिखाई देगा।',
      noFeesTitle: 'अभी कोई शुल्क इनवॉइस नहीं',
      noFeesBody:
        'शुल्क रिकॉर्ड बनने के बाद संग्रह बनाम बकाया चार्ट यहाँ स्वतः दिखाई देगा।',
      collected: 'प्राप्त',
      pending: 'बकाया',
    },
  },
};
