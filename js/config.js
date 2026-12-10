/* ============================================================
   설정 — Supabase 프로젝트 · 기본 반 · 학기
   ============================================================ */
window.APP_CONFIG = {
  appName: '방과후 컴퓨터 교실 관리',
  version: '1.5.1',

  /* 성희 님 Supabase 프로젝트 (neukddori's Project) */
  supabaseUrl: 'https://eufusduqrzgejwvkxlxh.supabase.co',
  supabaseKey: 'sb_publishable_qSYxfWPM9YTeKIP_Ct2mQg_UM_v7cZr',

  /* 학교 · 학기 표기 (상단 바 · 홈) */
  school: '대구대명초등학교',
  year: '2026',
  termLabel: '2026학년도 2학기',

  /* 운영 단위 — 처음 만들어지는 기본 6분기 (시간 순서).
     이후 [+ 분기 추가]로 계속 늘리고 이름 · 기간 · 인원 · 수강료를 고칠 수 있다.
     (추가한 분기는 as_calc 의 meta 행에 함께 저장 · 동기화되므로 SQL 재실행이 필요 없다) */
  terms: [
    { key: 'q1', label: '1분기', short: '1분기', months: [3, 4, 5] },
    { key: 'q2', label: '2분기', short: '2분기', months: [6, 7, 8] },
    { key: 'summer', label: '여름방학 특강', short: '여름특강', months: [7, 8] },
    { key: 'q3', label: '3분기', short: '3분기', months: [9, 10, 11] },
    { key: 'q4', label: '4분기', short: '4분기', months: [12, 1, 2] },
    { key: 'winter', label: '겨울방학 특강', short: '겨울특강', months: [12, 1] }
  ],

  /* 분기 기본값 (분기 관리에서 고칠 수 있음) */
  termDefaults: {
    fee: 13000,        // 수강료(단가)
    halfFee: 14500,    // 반액
    seats: 36          // 과정 정원 기본값
  },
  /* 과정 구분 */
  classKind: { reg: '정규반', qual: '자격반' },

  /* 선생님 계정을 새로 만들면 분기마다 자동으로 생기는 기본 과정 7개 */
  defaultClasses: [
    { name: '월수 A반', short: '월수 A', days: '월·수', start: '13:30', end: '15:00', color: 'a' },
    { name: '월수 B반', short: '월수 B', days: '월·수', start: '15:10', end: '16:40', color: 'b' },
    { name: '화목 A반', short: '화목 A', days: '화·목', start: '13:30', end: '15:00', color: 'c' },
    { name: '화목 B반', short: '화목 B', days: '화·목', start: '15:10', end: '16:40', color: 'a' },
    { name: '수금 A반', short: '수금 A', days: '수·금', start: '14:00', end: '15:30', color: 'b' },
    { name: '금요 A반', short: '금요 A', days: '금', start: '13:30', end: '15:00', color: 'c' },
    { name: '금요 B반', short: '금요 B', days: '금', start: '15:10', end: '16:40', color: 'a' }
  ],

  /* 자격증 입력 도우미 (직접 입력도 가능) */
  certSubjects: [
    'ITQ 한글', 'ITQ 엑셀', 'ITQ 파워포인트', 'ITQ 인터넷',
    'DIAT', '컴퓨터활용능력', 'GTQ', 'MOS', '정보처리기능사', '코딩능력시험'
  ],
  certGrades: ['A등급', 'B등급', 'C등급', '초급', '중급', '고급', '1급', '2급', '3급', '합격'],
  certStatus: { done: '취득완료', plan: '응시예정', cancel: '취소' },
  studentStatus: { active: '수강중', cancel: '수강취소' },
  /* 신규 / 재수강 (학생 등록 · 다음 분기 이월) */
  studentKind: { new: '신규', retake: '재수강' },
  /* 하교 후 이동장소 자주 쓰는 값 (직접 입력도 가능) */
  goPlaces: ['돌봄교실', '귀가', '태권도', '학원', '방과후교실', '형제와 함께'],

  lessonKind: { reg: '정규수업', makeup: '보강', off: '휴강' },
  eventKind: { exam: '시험', term: '교육기간', etc: '기타' }
};
