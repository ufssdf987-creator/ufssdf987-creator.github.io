/*!
 * config.js — 앱 메타데이터·예시 입력
 * 세법·보험료 수치는 calc.js 의 RULES 가 단일 출처입니다.
 */
window.DAILYPAY_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-15',
  examples: {
    min: { wage: '82560', days: '20', term: 'short', payMode: 'daily', fund: '2026' },
    typical: { wage: '200000', days: '22', term: 'short', payMode: 'lump', fund: '2026' },
    longTerm: { wage: '250000', days: '24', term: 'long', payMode: 'lump', fund: '2026' }
  }
};
