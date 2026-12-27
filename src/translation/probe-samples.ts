const korean = [
  '학교', '사과', '눈', '배', '말', '밤', '차', '쓰다', '맞다', '들다',
  '수업', '과제', '기숙사', '약속', '연락처', '춥다', '어렵다', '급하다',
  '먹었어요', '바빴어요', '도와주세요', '기다리고 있어요', '갈 수 있어요', '먹어 봤어요',
  '눈이 오다', '배가 고프다', '배를 타다', '밤이 깊다', '사과를 먹다', '사과를 하다',
  '약속을 지키다', '마음에 들다', '길을 잃다', '수업이 끝나다', '시간이 나다', '손이 많이 가다',
];

export const probeSamples = [
  { source: 'ko', target: 'ru', label: '한국어 → Русский', text: korean.join('\n') },
  { source: 'ko', target: 'en', label: '한국어 → English', text: korean.join('\n') },
  { source: 'es', target: 'en', label: 'Español → English', text: ['banco', 'banco de madera', 'sacar dinero del banco'].join('\n') },
] as const;
