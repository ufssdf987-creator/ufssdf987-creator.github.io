/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법 수치는 calc.js 의 RULES 가 단일 출처입니다.
 */
window.SME_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-15',
  examples: {
    youth: {
      type: 'youth', startYear: '2023', startMonth: '3', gross: '36000000', months: '12',
      share: '100', mode: 'gross', deductions: '5200000', tax: '', paidTax: '',
      pastYears: '0', pastGross: {}
    },
    midYear: {
      type: 'youth', startYear: '2026', startMonth: '4', gross: '50000000', months: '12',
      share: '75', mode: 'gross', deductions: '4000000', tax: '', paidTax: '682200',
      pastYears: '0', pastGross: {}
    },
    senior: {
      type: 'senior', startYear: '2024', startMonth: '2', gross: '42000000', months: '12',
      share: '100', mode: 'gross', deductions: '3000000', tax: '', paidTax: '',
      pastYears: '5', pastGross: { '2025': '38000000', '2024': '30000000' }
    }
  }
};
