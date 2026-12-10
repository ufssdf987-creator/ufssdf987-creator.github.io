/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법 수치는 calc.js 의 EITC.RULES 가 단일 출처입니다.
 */
window.EITC_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-10',
  examples: {
    one_earner: {
      type: 'one_earner', income: '12000000', children: '2', assets: '120000000',
      timing: 'regular', extraIncome: '', childCredit: ''
    },
    dual_cut: {
      type: 'dual_earner', income: '36000000', children: '1', assets: '190000000',
      timing: 'regular', extraIncome: '', childCredit: '250000'
    },
    solo_late: {
      type: 'solo', income: '10500000', children: '0', assets: '45000000',
      timing: 'late', extraIncome: '1200000', childCredit: ''
    }
  }
};
