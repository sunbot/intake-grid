/**
 * Korean UI strings, kept separate from layout (spec section 08).
 * Tone: warm, polite 해요체; short sentences; familiar words (section 07).
 * Wording marked [spec] is quoted from the specification and should not be
 * changed without updating docs/design-decisions.md.
 */
export const ko = {
  nav: {
    back: '이전으로', // [spec]
    home: '처음으로',
  },
  home: {
    title: '무엇을 도와드릴까요?',
    explain: '이게 뭐예요?', // [spec]
    today: '오늘 할 일', // [spec]
    nextAppointment: '다음 병원 예약', // [spec]
    familyHelp: '가족에게 도움 요청', // [spec]
  },
  actions: {
    listen: '소리로 듣기', // [spec]
    pause: '잠시 멈추기',
    resume: '이어서 듣기',
    replay: '처음부터 다시 듣기',
    stop: '그만 듣기',
    askMore: '더 물어보기', // [spec]
    checkWithFamily: '가족에게 확인하기', // [spec]
    retry: '다시 해 보기',
  },
  status: {
    paid: '납부 완료', // [spec]
    autopayScheduled: '자동 납부 예정', // [spec]
    autopayEnabled: '자동 납부: 켜짐', // [spec]
    attention: '확인 필요', // [spec]
    scam: '사기 의심', // [spec]
    notVerified: '아직 확인되지 않았어요', // [spec]
    paymentFailed: '납부 실패',
    notPaid: '아직 내지 않았어요',
    paymentUnknown: '납부 여부를 아직 모르겠어요',
  },
  source: {
    label: '출처', // [spec] "출처: USAA 이메일, 11월 28일"
    kinds: {
      email: '이메일',
      text_message: '문자',
      photo: '사진',
      letter: '우편물',
      voicemail: '음성 메시지',
    },
    original: '원문 보기 (영문)', // [spec]
    originalHide: '원문 접기',
  },
  sender: {
    verified: (name: string) => `진짜 ${name} 이메일이에요`, // [spec] only with independent verification
    verifiedGeneric: (name: string, kind: string) => `진짜 ${name} ${kind}예요`,
    notVerified: '보낸 곳이 진짜인지 아직 확인되지 않았어요',
  },
  insurance: {
    title: '보험 청구서를 설명해드릴게요', // [spec]
    isBill: (insurer: string, policy: string) => `${insurer} ${policy} 청구서예요.`,
    attentionNone: '지금 따로 하실 일은 없어요.',
    attentionNeeded: '확인이 필요해요.',
    amountDueNow: '지금 내야 할 금액',
    dueDate: '납부 기한',
    totalBalance: '전체 잔액',
    sixMonthPremium: '6개월 보험료',
    annualPremium: '연간 보험료',
    referenceOnly: '(참고용)',
    unknownAmount: '아직 확인되지 않았어요',
    whatIsIt: '무엇인가요?', // [spec]
    whyItMatters: '왜 중요한가요?', // [spec]
    whatToDo: '해야 할 일', // [spec]
    // [spec] Only when the known payment arrangement means no action is required.
    noActionAutopay: '자동 납부가 켜져 있으니 따로 하실 일은 없어요.',
    // [spec] Only when follow-up monitoring is configured.
    willNotifyAfter: (date: string) => `${date} 이후에 납부가 되었는지 알려드릴게요.`,
    paymentNotConfirmed: '납부가 되었는지는 아직 확인되지 않았어요.',
    askFamilyToCheck: '가족에게 납부가 되었는지 확인해 달라고 하세요.',
    payBy: (amount: string, date: string) => `${date}까지 ${amount}을 내야 해요.`,
    payByNoDate: (amount: string) => `${amount}을 내야 해요. 기한은 아직 확인되지 않았어요.`,
    alreadyPaid: '이미 냈어요. 따로 하실 일은 없어요.',
    failedPayment: '자동 납부가 되지 않았어요. 가족에게 바로 알려 주세요.',
  },
  scam: {
    screenTitle: '사기 의심', // [spec]
    riskLabel: '위험도',
    risk: { high: '높음', medium: '보통', low_but_unconfirmed: '낮음 (확실하지 않음)' },
    doNot: '하지 마세요',
    whatToDo: '어떻게 할까요?',
    why: '왜 의심되나요?',
  },
  states: {
    loading: '잠시만 기다려 주세요. 내용을 살펴보고 있어요.',
    offline: '인터넷에 연결되어 있지 않아요. 와이파이를 확인해 주세요.',
    error: '문제가 생겨서 설명하지 못했어요.',
    speechUnavailable: '지금은 소리로 들려드릴 수 없어요.',
    notReady: '이 기능은 아직 준비 중이에요.',
    notReadyDetail: '가족이 준비하고 있어요. 지금은 이전 화면으로 돌아가 주세요.',
  },
  speech: {
    playing: '읽어 드리는 중이에요',
    paused: '잠시 멈췄어요',
  },
} as const;
