/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법 수치는 calc.js 의 RULES 가 단일 출처입니다.
 */
window.SME_CONFIG = {
  version: '1.0.2',
  verifiedAt: '2027-01-02',
  examples: {
    youth4: {
      regime: '2027', zone: '4',
      type: 'youth', startYear: '2027', startMonth: '1', gross: '36000000', months: '12',
      share: '100', mode: 'gross', deductions: '5200000', tax: '', paidTax: '',
      pastYears: '0', pastGross: {}
    },
    senior2: {
      regime: '2027', zone: '2',
      type: 'senior', startYear: '2027', startMonth: '3', gross: '36000000', months: '12',
      share: '100', mode: 'gross', deductions: '5200000', tax: '', paidTax: '',
      pastYears: '0', pastGross: {}
    },
    existing4: {
      regime: '2027', zone: '4',
      type: 'youth', startYear: '2023', startMonth: '3', gross: '36000000', months: '12',
      share: '100', mode: 'gross', deductions: '5200000', tax: '', paidTax: '',
      pastYears: '2', pastGross: {}
    },
    legacy2026: {
      regime: '2026', zone: '1',
      type: 'youth', startYear: '2026', startMonth: '4', gross: '50000000', months: '12',
      share: '75', mode: 'gross', deductions: '4000000', tax: '', paidTax: '682200',
      pastYears: '0', pastGross: {}
    }
  }
};
