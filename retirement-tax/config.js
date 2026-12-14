/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법 수치는 calc.js 의 RULES 가 단일 출처입니다.
 */
window.RETIRE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-14',
  examples: {
    twenty: { pay: '100000000', years: '20', pensionYears: '10', startYear: '1' },
    short: { pay: '60000000', years: '7.4', pensionYears: '10', startYear: '1' },
    senior: { pay: '250000000', years: '27', pensionYears: '20', startYear: '11' }
  }
};
