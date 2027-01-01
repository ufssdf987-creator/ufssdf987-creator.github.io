/*!
 * calc.js — 숨은 돈 4곳 체크리스트 계산
 * 브라우저와 테스트(QuickJS)에서 함께 쓰는 순수 계산 모듈입니다.
 * 금액 합계·이용 시간 판정·다음 할 일만 담당하고, 화면은 app.js 가 그립니다.
 */
(function (global) {
  'use strict';

  var ITEMS = [
    {
      key: 'cardpoint',
      name: '카드포인트',
      site: 'cardpoint.or.kr',
      url: 'https://cardpoint.or.kr/',
      hoursText: '조회 24시간 · 입금 신청 00:30~23:30',
      pay: '1P = 1원, 본인 계좌 입금',
      placeholder: '예: 12,400',
      open: { type: 'daily', from: 30, to: 1410 }
    },
    {
      key: 'insure',
      name: '숨은보험금',
      site: 'cont.insure.or.kr',
      url: 'https://cont.insure.or.kr/',
      hoursText: '24시간 조회 · 간편청구 후 3영업일 내 지급',
      pay: '중도·만기·휴면보험금',
      placeholder: '예: 84,000',
      open: { type: 'always' }
    },
    {
      key: 'smartchoice',
      name: '통신비 미환급금',
      site: 'smartchoice.or.kr',
      url: 'https://www.smartchoice.or.kr/',
      hoursText: '평일 09:00~20:00 (일·공휴일 제외)',
      pay: '회원가입 후 계좌 환급',
      placeholder: '예: 32,000',
      open: { type: 'weekday', from: 540, to: 1200 }
    },
    {
      key: 'hometax',
      name: '국세 환급금',
      site: '홈택스',
      url: 'https://www.hometax.go.kr/',
      hoursText: '24시간 · 5년 지나면 국고 귀속',
      pay: '환급계좌 신고 또는 우체국',
      placeholder: '예: 21,000',
      open: { type: 'always' }
    }
  ];

  var BY_KEY = {};
  ITEMS.forEach(function (it) { BY_KEY[it.key] = it; });

  function minutesOf(date) {
    return date.getHours() * 60 + date.getMinutes();
  }

  /** 해당 조회처가 지금 열려 있는지. date 를 넣지 않으면 현재 시각(기기 기준, 한국 시간). */
  function isOpen(key, date) {
    var it = BY_KEY[key];
    if (!it) return false;
    var d = date || new Date();
    var rule = it.open;
    if (rule.type === 'always') return true;
    var m = minutesOf(d);
    if (rule.type === 'daily') return m >= rule.from && m <= rule.to;
    if (rule.type === 'weekday') {
      var day = d.getDay();
      return day >= 1 && day <= 5 && m >= rule.from && m <= rule.to;
    }
    return false;
  }

  /** '지금 조회 가능' / '지금은 닫힘' / '평일 09:00부터' 같은 짧은 안내 */
  function openLabel(key, date) {
    var it = BY_KEY[key];
    if (!it) return '';
    if (isOpen(key, date)) return '지금 가능';
    var d = date || new Date();
    if (it.open.type === 'daily') {
      return '00:30부터 가능';
    }
    if (it.open.type === 'weekday') {
      var day = d.getDay();
      if (day === 0 || day === 6) return '평일 09:00부터';
      return minutesOf(d) < it.open.from ? '09:00부터 가능' : '내일 09:00부터';
    }
    return '이용 시간 확인';
  }

  /** 오늘 남은 시간 안에 조회할 수 있는 곳 수 */
  function openCount(date) {
    return ITEMS.filter(function (it) { return isOpen(it.key, date); }).length;
  }

  /**
   * state: {cardpoint: 0, insure: 0, smartchoice: 0, hometax: 0}
   *        + {done: {cardpoint: true, ...}}
   */
  function summarize(state, date) {
    var amounts = state || {};
    var done = amounts.done || {};
    var rows = [];
    var total = 0;
    var counted = 0;
    var finished = 0;
    ITEMS.forEach(function (it) {
      var v = Math.max(0, Math.round(Number(amounts[it.key]) || 0));
      if (v > 0) counted += 1;
      if (done[it.key]) finished += 1;
      total += v;
      rows.push({
        key: it.key,
        name: it.name,
        amount: v,
        done: !!done[it.key],
        open: isOpen(it.key, date || new Date()),
        label: openLabel(it.key, date || new Date())
      });
    });
    return {
      total: total,
      counted: counted,
      finished: finished,
      openNow: openCount(date || new Date()),
      rows: rows
    };
  }

  function badge(total, counted) {
    if (!counted && !total) return { key: 'ready', label: '시작 전' };
    if (total >= 200000) return { key: 'big', label: '큰돈 찾음' };
    if (total >= 50000) return { key: 'good', label: '알찾음' };
    if (total > 0) return { key: 'found', label: '찾았어요' };
    return { key: 'zero', label: '0원' };
  }

  /** 지금 바로 할 수 있는 일을 우선순위대로. 최대 4개. */
  function nextSteps(state, date) {
    var d = date || new Date();
    var amounts = state || {};
    var done = amounts.done || {};
    var out = [];

    function push(title, text) { out.push({ title: title, text: text }); }

    if (!done.cardpoint) {
      if (isOpen('cardpoint', d)) {
        push('1. 카드포인트 계좌입금 신청',
          (amounts.cardpoint > 0
            ? '조회된 ' + Number(amounts.cardpoint).toLocaleString('ko-KR') + '원을 본인 계좌로 받으세요. '
            : '조회만 하고 넘기면 그대로 남습니다. ') +
          '입금 신청은 23:30에 마감되고, 카드사별 하루 1회만 됩니다.');
      } else {
        push('1. 카드포인트는 00:30부터',
          '지금은 입금 신청 시간이 아닙니다. 조회는 언제든 되니 금액만 확인해 두고, 00:30 이후에 신청하세요.');
      }
    }

    if (!done.insure) {
      push('2. 숨은보험금 조회·청구',
        '중도·만기·휴면보험금을 한 번에 조회합니다. 금액이 나오면 그 자리에서 간편청구하면 3영업일 안에 지급됩니다.');
    }

    if (!done.smartchoice) {
      if (isOpen('smartchoice', d)) {
        push('3. 통신비 미환급금 조회',
          '과오납금·보증금을 확인하세요. 환급 신청은 회원가입이 필요하고, 미납금이 있으면 차감 후 지급됩니다.');
      } else {
        push('3. 통신비는 평일 09:00~20:00',
          '주말·공휴일에는 조회가 열리지 않습니다. 지금은 알뜰폰이 썼던 망 통신사(SKT·KT·LG유플러스)를 메모해 두세요.');
      }
    }

    if (!done.hometax) {
      push('4. 국세 환급금 5년치 조회',
        '홈택스에서 이름과 주민등록번호만 넣으면 최근 5년치가 나옵니다. 5년이 지나면 국고로 귀속되니 올해 안에 확인하세요. 지방세는 위택스에서 따로 봅니다.');
    }

    if (out.length < 3) {
      push('가족 명의도 확인',
        '숨은보험금은 가입 사실을 잊은 경우가 많습니다. 부모님·배우자 명의도 함께 조회해 보세요.');
    }
    return out.slice(0, 4);
  }

  /** 그해 12월 31일까지 남은 일수(오늘이 12/31이면 0) — 카드포인트 연말 소멸까지 남은 날 */
  function daysToYearEnd(date) {
    var d = date || new Date();
    var end = new Date(d.getFullYear(), 11, 31);
    var base = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.max(0, Math.round((end - base) / 86400000));
  }

  global.HiddenMoneyCalc = {
    ITEMS: ITEMS,
    isOpen: isOpen,
    openLabel: openLabel,
    openCount: openCount,
    summarize: summarize,
    badge: badge,
    nextSteps: nextSteps,
    daysToYearEnd: daysToYearEnd
  };
})(this);
