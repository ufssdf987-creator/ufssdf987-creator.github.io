/*!
 * config.js — 앱 메타데이터·상황별 예시 입력
 * 세법 수치는 calc.js 의 MidyearTax.RULES 가 단일 출처입니다.
 */
window.MIDYEAR_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-10',
  examples: {
    join: {
      scenario: 'join', startMonth: '7', endMonth: '12', monthlyPay: '3000000', dependents: '0',
      paidTax: '', prevGross: '', prevMonths: '0', prevPaid: '',
      cardCredit: '6000000', cardDebit: '2000000', medical: '1000000', insurance: '300000',
      pensionAccount: '0', donation: '0', nationalPension: '0'
    },
    leave: {
      scenario: 'leave', startMonth: '1', endMonth: '6', monthlyPay: '3000000', dependents: '0',
      paidTax: '', prevGross: '', prevMonths: '0', prevPaid: '',
      cardCredit: '6000000', cardDebit: '2000000', medical: '1000000', insurance: '300000',
      pensionAccount: '1500000', donation: '0', nationalPension: '0'
    },
    move: {
      scenario: 'move', startMonth: '8', endMonth: '12', monthlyPay: '3000000', dependents: '0',
      paidTax: '', prevGross: '12000000', prevMonths: '5', prevPaid: '250000',
      cardCredit: '5000000', cardDebit: '1000000', medical: '600000', insurance: '250000',
      pensionAccount: '0', donation: '0', nationalPension: '0'
    }
  }
};
