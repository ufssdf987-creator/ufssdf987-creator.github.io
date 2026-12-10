/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법 수치는 calc.js 의 MortgageTax.RULES 가 단일 출처입니다.
 */
window.MORTGAGE_CONFIG = {
  version: '1.0.1',
  verifiedAt: '2026-12-10',
  examples: {
    basic: {
      acquire: 'y2024', price: '450000000', household: 'none', liveIn: 'true',
      loanAmount: '300000000', termYears: '30', graceMonths: '0', annualPrincipal: '12000000',
      fixedRate: 'yes', interest: '12000000',
      subscriptionPaid: '3000000', jeonseRepay: '', gross: '60000000', dependents: '1',
      otherDeduction: '4500000'
    },
    over: {
      acquire: 'y2024', price: '580000000', household: 'one', liveIn: 'true',
      loanAmount: '400000000', termYears: '40', graceMonths: '12', annualPrincipal: '12000000',
      fixedRate: 'no', interest: '25000000',
      subscriptionPaid: '', jeonseRepay: '', gross: '85000000', dependents: '2',
      otherDeduction: '5000000'
    },
    old: {
      acquire: 'y2019', price: '480000000', household: 'none', liveIn: 'true',
      loanAmount: '200000000', termYears: '10', graceMonths: '36', annualPrincipal: '0',
      fixedRate: 'yes', interest: '8000000',
      subscriptionPaid: '2400000', jeonseRepay: '6000000', gross: '45000000', dependents: '0',
      otherDeduction: '4000000'
    }
  }
};
