/*!
 * calc.js — 아이 키·몸무게 성장 백분위수 계산기 (110호 /baby-growth/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.BabyGrowthCalc 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(math.erf 정규분포 CDF·직접 구현한 LMS)으로 전 필드를 대조합니다.
 *
 * ── 성장도표 자료 (이 앱의 단일 기준) ─────────────────────────────────────
 *  출처: 질병관리청·대한소아청소년과학회 「2017 소아청소년 성장도표」
 *        — 해설집 별첨 ‘성장도표 데이터테이블’ 표1(연령별 신장 남)·표2(여)·표3(연령별 체중 남)·
 *          표4(여)·표5(연령별 체질량지수 남)·표6(여)의 LMS 값을 그대로 옮겼다.
 *  대상: 0~71개월(만 0~6세). BMI는 24~71개월(2017 성장도표의 BMI는 24개월부터 제공).
 *  2017 성장도표 구성: 0~35개월 신장·체중은 WHO Growth Standards, 24~35개월 BMI는 WHO Growth Standards,
 *  36개월부터(신장·체중·BMI)는 2017 소아청소년 성장도표(1997·2005 신체발육측정조사).
 *  월령: 만나이(개월) — 그 달을 다 채운 개월 수. 신장은 24개월부터 누운 키→선 키.
 *  표시값: 공식 성장표와 같이 소수점 첫째 자리에서 반올림(round1).
 *
 * ── 계산식 ────────────────────────────────────────────────────────────────
 *  Z = ((측정값 / M)^L − 1) ÷ (L × S)          (|L| < 1e-9 이면 ln(측정값 / M) ÷ S)
 *  백분위수 = 표준정규분포 누적확률(Z) × 100
 *  백분위수 경계값(3·10·25·50·75·90·97) = M × (1 + L × S × z_p)^(1/L)  (z_p 는 표준정규분포 분위수)
 *  BMI = 몸무게(kg) ÷ (키(m) × 키(m))  — 백분위수는 반올림 전 BMI로 계산
 *
 * ── 예상 키 간이 참고 (부모 키 기준, Tanner mid-parental height) ───────────
 *  남아 = (아빠 키 + 엄마 키 + 13) ÷ 2,  여아 = (아빠 키 + 엄마 키 − 13) ÷ 2,  참고 범위 ±5cm
 *  ※ 유전적으로 가능한 키 범위를 어림하는 통계적 참고값이며 실제 키를 예측하지 않는다.
 *
 * ── 성장 기록장 (localStorage, 키 babyGrowth.v1) ──────────────────────────
 *  { v: 1, profile: { sex: 'm'|'f'|'', birth: 'YYYY-MM-DD'|'' },
 *    records: [{ id, date, height, weight, createdAt, updatedAt }] }  — 최대 100개
 *  기록은 날짜 오름차순으로 보관. 같은 날짜를 다시 넣으면 그 날짜 기록을 바꾼다.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'baby-growth';
  var DATA_DATE = '2026-12-31';
  var SOURCE = '질병관리청·대한소아청소년과학회 「2017 소아청소년 성장도표」';

  var MIN_MONTH = 0, MAX_MONTH = 71, BMI_MIN_MONTH = 24;
  var HEIGHT_MIN = 35, HEIGHT_MAX = 150;
  var WEIGHT_MIN = 1, WEIGHT_MAX = 60;
  var PARENT_MIN = 130, PARENT_MAX = 220;
  var MAX_RECORDS = 100;
  var MIN_YEAR = 2000, MAX_YEAR = 2100;

  /* 백분위수 경계(3·10·25·50·75·90·97)의 표준정규분포 분위수 z_p */
  var P_LABELS = [3, 10, 25, 50, 75, 90, 97];
  var P_Z = { 3: -1.8807936, 10: -1.2815516, 25: -0.6744898, 50: 0, 75: 0.6744898, 90: 1.2815516, 97: 1.8807936 };

  /* ══════════════════════════════════════════════════════════════
   * 2017 소아청소년 성장도표 LMS (0~71개월)
   *   h: 연령별 신장(cm), w: 연령별 체중(kg) — index = 개월(0~71)
   *   b: 연령별 체질량지수(kg/m²) — index = 개월 − 24 (24~71개월)
   *   [L, M, S] — 해설집 성장도표 데이터테이블 원문 값(소수 넷째 자리)
   * ══════════════════════════════════════════════════════════════ */
  var LMS = {
    h: {
      m: [[1,49.8842,0.038],[1,54.7244,0.0356],[1,58.4249,0.0342],[1,61.4292,0.0333],[1,63.886,0.0326],[1,65.9026,0.032],[1,67.6236,0.0317],[1,69.1645,0.0314],[1,70.5994,0.0312],[1,71.9687,0.0312],[1,73.2812,0.0312],[1,74.5388,0.0313],[1,75.7488,0.0314],[1,76.9186,0.0315],[1,78.0497,0.0317],[1,79.1458,0.032],[1,80.2113,0.0322],[1,81.2487,0.0325],[1,82.2587,0.0328],[1,83.2418,0.0331],[1,84.1996,0.0334],[1,85.1348,0.0338],[1,86.0477,0.0341],[1,86.941,0.0345],[1,87.1161,0.0351],[1,87.972,0.0354],[1,88.8065,0.0358],[1,89.6197,0.0361],[1,90.412,0.0364],[1,91.1828,0.0367],[1,91.9327,0.037],[1,92.6631,0.0373],[1,93.3753,0.0376],[1,94.0711,0.0379],[1,94.7532,0.0381],[1,95.4236,0.0384],[-1.0915,96.4961,0.0403],[-1.0011,97.0464,0.0403],[-0.9126,97.5965,0.0402],[-0.8262,98.1463,0.0402],[-0.7418,98.6959,0.0402],[-0.6592,99.2452,0.0402],[-0.5827,99.793,0.0401],[-0.5077,100.3406,0.0401],[-0.4343,100.8881,0.0401],[-0.3625,101.4353,0.0401],[-0.2921,101.9824,0.0401],[-0.2232,102.5294,0.04],[-0.1597,103.0749,0.04],[-0.0975,103.6204,0.04],[-0.0364,104.1657,0.04],[0.0234,104.7109,0.0399],[0.0822,105.256,0.0399],[0.1398,105.8009,0.0399],[0.1897,106.344,0.0399],[0.2387,106.8869,0.0399],[0.2868,107.4298,0.0398],[0.3341,107.9726,0.0398],[0.3805,108.5153,0.0398],[0.4261,109.0579,0.0398],[0.4242,109.5896,0.0398],[0.4223,110.1212,0.0399],[0.4205,110.6529,0.0399],[0.4187,111.1846,0.0399],[0.4169,111.7162,0.04],[0.4151,112.2479,0.04],[0.3787,112.7735,0.04],[0.3429,113.299,0.0401],[0.3074,113.8245,0.0401],[0.2724,114.3501,0.0402],[0.2378,114.8756,0.0402],[0.2036,115.401,0.0403]],
      f: [[1,49.1477,0.0379],[1,53.6872,0.0364],[1,57.0673,0.0357],[1,59.8029,0.0352],[1,62.0899,0.0349],[1,64.0301,0.0346],[1,65.7311,0.0345],[1,67.2873,0.0344],[1,68.7498,0.0344],[1,70.1435,0.0344],[1,71.4818,0.0345],[1,72.771,0.0346],[1,74.015,0.0348],[1,75.2176,0.035],[1,76.3817,0.0351],[1,77.5099,0.0353],[1,78.6055,0.0356],[1,79.671,0.0358],[1,80.7079,0.036],[1,81.7182,0.0362],[1,82.7036,0.0364],[1,83.6654,0.0367],[1,84.604,0.0369],[1,85.5202,0.0371],[1,85.7153,0.0376],[1,86.5904,0.0379],[1,87.4462,0.0381],[1,88.283,0.0383],[1,89.1004,0.0385],[1,89.8991,0.0387],[1,90.6797,0.0389],[1,91.443,0.0391],[1,92.1906,0.0393],[1,92.9239,0.0395],[1,93.6444,0.0397],[1,94.3533,0.0399],[0.5472,95.4078,0.0413],[0.4997,95.9472,0.0412],[0.4525,96.4867,0.0411],[0.4056,97.0262,0.041],[0.359,97.5658,0.0409],[0.3126,98.1054,0.0408],[0.2825,98.6465,0.0407],[0.2526,99.1877,0.0406],[0.2229,99.7288,0.0405],[0.1934,100.27,0.0404],[0.164,100.8113,0.0403],[0.1348,101.3525,0.0402],[0.1129,101.8943,0.0401],[0.0912,102.4361,0.04],[0.0695,102.9779,0.0399],[0.048,103.5197,0.0398],[0.0267,104.0616,0.0397],[0.0054,104.6034,0.0396],[-0.0216,105.1425,0.0395],[-0.0484,105.6816,0.0395],[-0.0751,106.2208,0.0394],[-0.1016,106.76,0.0393],[-0.128,107.2992,0.0392],[-0.1543,107.8384,0.0391],[-0.1404,108.3714,0.039],[-0.1266,108.9045,0.039],[-0.113,109.4375,0.0389],[-0.0994,109.9706,0.0389],[-0.086,110.5036,0.0388],[-0.0726,111.0366,0.0388],[-0.0272,111.5656,0.0388],[0.0175,112.0946,0.0388],[0.0614,112.6235,0.0388],[0.1047,113.1523,0.0388],[0.1472,113.6811,0.0388],[0.1891,114.2098,0.0388]]
    },
    w: {
      m: [[0.3487,3.3464,0.146],[0.2297,4.4709,0.134],[0.197,5.5675,0.1239],[0.1738,6.3762,0.1173],[0.1553,7.0023,0.1132],[0.1395,7.5105,0.1108],[0.1257,7.934,0.1096],[0.1134,8.297,0.109],[0.1021,8.6151,0.1088],[0.0917,8.9014,0.1088],[0.082,9.1649,0.1089],[0.073,9.4122,0.1091],[0.0644,9.6479,0.1093],[0.0563,9.8749,0.1095],[0.0487,10.0953,0.1098],[0.0413,10.3108,0.1101],[0.0343,10.5228,0.1104],[0.0275,10.7319,0.1108],[0.0211,10.9385,0.1112],[0.0148,11.143,0.1116],[0.0087,11.3462,0.1121],[0.0029,11.5486,0.1126],[-0.0028,11.7504,0.1131],[-0.0083,11.9514,0.1137],[-0.0137,12.1515,0.1143],[-0.0189,12.3502,0.1149],[-0.024,12.5466,0.1154],[-0.0289,12.7401,0.116],[-0.0337,12.9303,0.1166],[-0.0385,13.1169,0.1172],[-0.0431,13.3,0.1178],[-0.0476,13.4798,0.1184],[-0.052,13.6567,0.119],[-0.0564,13.8309,0.1195],[-0.0606,14.0031,0.1201],[-0.0648,14.1736,0.1206],[0.0567,14.7381,0.0969],[-0.0147,14.911,0.0981],[-0.0804,15.0839,0.0993],[-0.1409,15.2569,0.1005],[-0.1966,15.4299,0.1016],[-0.248,15.603,0.1027],[-0.299,15.7775,0.1038],[-0.3461,15.9521,0.1049],[-0.3895,16.1268,0.106],[-0.4297,16.3015,0.107],[-0.4669,16.4763,0.108],[-0.5013,16.6512,0.1089],[-0.5361,16.8276,0.1099],[-0.5684,17.0041,0.1108],[-0.5983,17.1807,0.1118],[-0.6261,17.3573,0.1127],[-0.6518,17.534,0.1136],[-0.6758,17.7108,0.1144],[-0.6998,17.8888,0.1153],[-0.7222,18.067,0.1161],[-0.743,18.2452,0.117],[-0.7623,18.4235,0.1178],[-0.7803,18.6018,0.1186],[-0.7971,18.7802,0.1194],[-0.8162,18.9625,0.1202],[-0.8339,19.1449,0.1211],[-0.8503,19.3274,0.1219],[-0.8655,19.51,0.1227],[-0.8797,19.6926,0.1235],[-0.893,19.8753,0.1242],[-0.9106,20.0814,0.1254],[-0.9264,20.2877,0.1265],[-0.9407,20.4941,0.1275],[-0.9536,20.7007,0.1286],[-0.9653,20.9073,0.1296],[-0.9757,21.1141,0.1306]],
      f: [[0.3809,3.2322,0.1417],[0.1714,4.1873,0.1372],[0.0962,5.1282,0.13],[0.0402,5.8458,0.1262],[-0.005,6.4237,0.124],[-0.043,6.8985,0.1227],[-0.0756,7.297,0.122],[-0.1039,7.6422,0.1218],[-0.1288,7.9487,0.1218],[-0.1507,8.2254,0.122],[-0.17,8.48,0.1222],[-0.1872,8.7192,0.1225],[-0.2024,8.9481,0.1227],[-0.2158,9.1699,0.1228],[-0.2278,9.387,0.1229],[-0.2384,9.6008,0.123],[-0.2478,9.8124,0.123],[-0.2562,10.0226,0.1231],[-0.2637,10.2315,0.1231],[-0.2703,10.4393,0.1232],[-0.2762,10.6464,0.1232],[-0.2815,10.8534,0.1234],[-0.2862,11.0608,0.1235],[-0.2903,11.2688,0.1237],[-0.2941,11.4775,0.1239],[-0.2975,11.6864,0.1241],[-0.3005,11.8947,0.1244],[-0.3032,12.1015,0.1247],[-0.3057,12.3059,0.1251],[-0.308,12.5073,0.1255],[-0.3101,12.7055,0.1259],[-0.312,12.9006,0.1263],[-0.3138,13.093,0.1268],[-0.3155,13.2837,0.1274],[-0.3171,13.4731,0.1279],[-0.3186,13.6618,0.1286],[0.5656,14.1998,0.0991],[0.4441,14.3701,0.1004],[0.3317,14.5405,0.1017],[0.2276,14.7108,0.103],[0.1312,14.8813,0.1042],[0.0419,15.0518,0.1053],[-0.0428,15.2236,0.1064],[-0.1212,15.3956,0.1075],[-0.1938,15.5676,0.1085],[-0.2611,15.7399,0.1095],[-0.3236,15.9123,0.1105],[-0.3816,16.0848,0.1114],[-0.4372,16.2585,0.1124],[-0.4888,16.4324,0.1133],[-0.5367,16.6064,0.1142],[-0.5812,16.7806,0.115],[-0.6227,16.9549,0.1159],[-0.6613,17.1294,0.1167],[-0.6987,17.3046,0.1175],[-0.7335,17.48,0.1183],[-0.766,17.6555,0.119],[-0.7962,17.8311,0.1198],[-0.8245,18.0069,0.1205],[-0.8509,18.1827,0.1212],[-0.876,18.3616,0.122],[-0.8993,18.5405,0.1228],[-0.921,18.7196,0.1236],[-0.9412,18.8988,0.1243],[-0.96,19.078,0.125],[-0.9776,19.2574,0.1257],[-0.984,19.4555,0.127],[-0.9894,19.6537,0.1281],[-0.9941,19.8519,0.1293],[-0.9981,20.0502,0.1304],[-1.0014,20.2485,0.1315],[-1.0041,20.4468,0.1326]]
    },
    b: { /* index = 개월 − 24 (24~71개월) */
      m: [[-0.6187,16.0189,0.0779],[-0.584,15.98,0.0779],[-0.5497,15.9414,0.078],[-0.5166,15.9036,0.0781],[-0.485,15.8667,0.0782],[-0.4552,15.8306,0.0783],[-0.4274,15.7953,0.0784],[-0.4016,15.7606,0.0785],[-0.3782,15.7267,0.0787],[-0.3572,15.6934,0.0788],[-0.3388,15.661,0.079],[-0.3231,15.6294,0.0791],[1.8637,15.9455,0.0665],[1.7284,15.9431,0.0672],[1.5969,15.9406,0.0679],[1.4694,15.9381,0.0686],[1.3456,15.9355,0.0692],[1.2257,15.9328,0.0699],[1.1096,15.9302,0.0706],[0.9972,15.9275,0.0712],[0.8886,15.9248,0.0719],[0.7835,15.9222,0.0725],[0.6821,15.9195,0.0731],[0.5841,15.9169,0.0737],[0.4885,15.9165,0.0744],[0.3966,15.9162,0.075],[0.3084,15.916,0.0757],[0.2237,15.9158,0.0763],[0.1425,15.9156,0.0769],[0.0647,15.9156,0.0775],[-0.01,15.9156,0.0781],[-0.0815,15.9156,0.0788],[-0.15,15.9158,0.0793],[-0.2156,15.916,0.0799],[-0.2784,15.9163,0.0805],[-0.3385,15.9167,0.0811],[-0.3931,15.9217,0.0818],[-0.4449,15.9268,0.0824],[-0.4942,15.932,0.0831],[-0.5409,15.9373,0.0838],[-0.5853,15.9426,0.0844],[-0.6274,15.948,0.0851],[-0.6673,15.9535,0.0857],[-0.7053,15.9591,0.0863],[-0.7413,15.9647,0.087],[-0.7754,15.9704,0.0876],[-0.8078,15.9762,0.0883],[-0.8385,15.982,0.0889]],
      f: [[-0.5684,15.6881,0.0845],[-0.5684,15.659,0.0845],[-0.5684,15.6308,0.0845],[-0.5684,15.6037,0.0845],[-0.5684,15.5777,0.0844],[-0.5684,15.5523,0.0844],[-0.5684,15.5276,0.0844],[-0.5684,15.5034,0.0845],[-0.5684,15.4798,0.0846],[-0.5684,15.4572,0.0847],[-0.5684,15.4356,0.0848],[-0.5684,15.4155,0.0851],[1.7658,15.7543,0.0677],[1.6248,15.7529,0.0685],[1.4878,15.7514,0.0694],[1.3549,15.7497,0.0702],[1.2261,15.7478,0.071],[1.1013,15.7459,0.0718],[0.9805,15.7438,0.0726],[0.8636,15.7417,0.0734],[0.7507,15.7395,0.0741],[0.6416,15.7373,0.0749],[0.5363,15.735,0.0757],[0.4348,15.7327,0.0764],[0.3375,15.7321,0.0772],[0.2441,15.7315,0.0779],[0.1545,15.7309,0.0787],[0.0685,15.7303,0.0794],[-0.0139,15.7298,0.0801],[-0.0928,15.7293,0.0808],[-0.1684,15.7288,0.0815],[-0.2408,15.7284,0.0822],[-0.31,15.728,0.0829],[-0.3762,15.7277,0.0836],[-0.4395,15.7275,0.0843],[-0.5,15.7273,0.085],[-0.5537,15.7308,0.0857],[-0.6047,15.7343,0.0865],[-0.6531,15.7379,0.0872],[-0.699,15.7416,0.0879],[-0.7425,15.7453,0.0886],[-0.7838,15.7491,0.0894],[-0.8229,15.753,0.0901],[-0.86,15.757,0.0908],[-0.8951,15.761,0.0915],[-0.9283,15.7651,0.0922],[-0.9598,15.7692,0.0929],[-0.9896,15.7734,0.0936]]
    }
  };

  function lmsFor(sex, kind, month) {
    if (sex !== 'm' && sex !== 'f') return null;
    if (!isFinite(month) || month !== Math.floor(month)) return null;
    month = Number(month);
    var arr = LMS[kind] && LMS[kind][sex];
    if (!arr) return null;
    if (kind === 'b') {
      if (month < BMI_MIN_MONTH || month > MAX_MONTH) return null;
      var row = arr[month - BMI_MIN_MONTH];
      return row ? { L: row[0], M: row[1], S: row[2] } : null;
    }
    if (month < MIN_MONTH || month > MAX_MONTH) return null;
    var r = arr[month];
    return r ? { L: r[0], M: r[1], S: r[2] } : null;
  }

  /* ══════════════════════════════════════════════════════════════
   * 숫자·날짜 도우미
   * ══════════════════════════════════════════════════════════════ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function kstKey(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function kstTime(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  /** 'YYYY-MM-DD' → UTC 정오 Date (잘못된 날짜면 null) */
  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1000 || y > 9999) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function isValidKey(key) { return parseKey(key) !== null; }
  function keyOf(dt) {
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function isLeapYear(y) {
    y = Number(y);
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }
  function daysInMonth(y, m) {
    m = Number(m);
    if (m === 2) return isLeapYear(y) ? 29 : 28;
    if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
    if (m >= 1 && m <= 12) return 31;
    return 0;
  }
  /** 달력 기준 n개월 뒤(앞) — 그 달에 같은 일이 없으면 말일로 맞춤 (1월 31일 + 1개월 = 2월 말일) */
  function addMonthsClamped(key, n) {
    var dt = parseKey(key);
    if (!dt || !isFinite(Number(n))) return '';
    var total = dt.getUTCFullYear() * 12 + dt.getUTCMonth() + Number(n);
    var y = Math.floor(total / 12);
    var m = total - y * 12 + 1;
    var d = Math.min(dt.getUTCDate(), daysInMonth(y, m));
    if (y < 1000 || y > 9999) return '';
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  function addDays(key, n) {
    var dt = parseKey(key);
    if (!dt) return '';
    dt.setUTCDate(dt.getUTCDate() + Number(n));
    return keyOf(dt);
  }
  function diffDays(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  function weekdayOf(key) {
    var dt = parseKey(key);
    return dt ? WEEKDAYS[dt.getUTCDay()] : '';
  }
  function fmtDateLong(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return dt.getUTCFullYear() + '년 ' + (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }
  function fmtDateShort(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일';
  }

  function cleanStr(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function hasVal(v) { return v !== null && v !== undefined && String(v).trim() !== ''; }
  function josaEul(word) {
    var s = String(word == null ? '' : word);
    if (!s) return '을';
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '을';
    return ((c - 0xAC00) % 28) !== 0 ? '을' : '를';
  }
  /** 숫자 문자열 → 유한한 수 (아니면 null). 쉼표·공백·전각 숫자를 정리한다. */
  function parseNum(v) {
    if (v === null || v === undefined) return null;
    var s = String(v).trim().replace(/,/g, '').replace(/，/g, '');
    if (!s) return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function parseIntStrict(v) {
    var s = String(v == null ? '' : v).trim();
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function round1(v) { return Math.round((Number(v) + (Number(v) >= 0 ? 1e-9 : -1e-9)) * 10) / 10; }
  function round2(v) { return Math.round((Number(v) + (Number(v) >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function fmtNum(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var d = digits === undefined ? 1 : digits;
    return Number(v).toFixed(d);
  }
  function signed(v, digits) {
    var d = digits === undefined ? 1 : digits;
    if (Math.abs(v) < Math.pow(10, -d) / 2) v = 0;
    return (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(Number(v)).toFixed(d);
  }
  function groupDigits(s) { return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function checkDate(key, label) {
    if (!hasVal(key)) return { ok: false, error: label + josaEul(label) + ' 입력해 주세요.' };
    var dt = parseKey(key);
    if (!dt) return { ok: false, error: label + josaEul(label) + ' 올바른 날짜(YYYY-MM-DD)로 골라 주세요.' };
    var y = dt.getUTCFullYear();
    if (y < MIN_YEAR || y > MAX_YEAR) return { ok: false, error: label + '은 2000~2100년 사이로 골라 주세요.' };
    return { ok: true };
  }

  /* ══════════════════════════════════════════════════════════════
   * 표준정규분포 — erf(Abramowitz & Stegun 7.1.26, 오차 < 1.5e-7)
   * ══════════════════════════════════════════════════════════════ */
  function erf(x) {
    var sign = x < 0 ? -1 : 1;
    x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return sign * y;
  }
  function normCdf(z) { return 0.5 * (1 + erf(Number(z) / Math.SQRT2)); }

  /* ══════════════════════════════════════════════════════════════
   * LMS → Z점수 · 백분위수 · 경계값
   * ══════════════════════════════════════════════════════════════ */
  function zFromLMS(y, L, M, S) {
    if (Math.abs(L) < 1e-9) return Math.log(y / M) / S;
    return (Math.pow(y / M, L) - 1) / (L * S);
  }
  function valueFromZ(z, L, M, S) {
    if (Math.abs(L) < 1e-9) return M * Math.exp(S * z);
    return M * Math.pow(1 + L * S * z, 1 / L);
  }
  /** z → 표시용 백분위 문구 */
  function pctText(p) {
    if (p < 0.1) return '<0.1백분위';
    if (p > 99.9) return '>99.9백분위';
    return Number(p).toFixed(1) + '백분위';
  }
  function zText(z) {
    var s = (Number(z) > 0 ? '+' : (Number(z) < 0 ? '−' : '')) + Math.abs(Number(z)).toFixed(2);
    if (Number(z) === 0) s = '0.00';
    return s + ' SD';
  }
  /** 또래 내 위치 구간 (공식 백분위 경계 3·10·25·50·75·90·97 기준) */
  function bandOf(p) {
    if (p < 3) return '3백분위수 미만';
    if (p < 10) return '3~10백분위수';
    if (p < 25) return '10~25백분위수';
    if (p < 50) return '25~50백분위수';
    if (p < 75) return '50~75백분위수';
    if (p < 90) return '75~90백분위수';
    if (p < 97) return '90~97백분위수';
    return '97백분위수 이상';
  }
  /** 그 성별·개월 수의 백분위수 경계값 표 (공식 표와 같이 소수 첫째 자리 반올림) */
  function refTable(sex, month) {
    var out = { h: null, w: null, b: null };
    ['h', 'w', 'b'].forEach(function (kind) {
      var l = lmsFor(sex, kind, month);
      if (!l) return;
      var o = {};
      P_LABELS.forEach(function (p) {
        o['p' + p] = round1(valueFromZ(P_Z[p], l.L, l.M, l.S));
      });
      out[kind] = o;
    });
    return out;
  }

  /* ══════════════════════════════════════════════════════════════
   * 만나이(개월) — 그 달을 다 채운 개월 수
   * ══════════════════════════════════════════════════════════════ */
  function ageMonths(birthKey, onKey) {
    if (!isValidKey(birthKey) || !isValidKey(onKey) || onKey < birthKey) return null;
    var bd = parseKey(birthKey), od = parseKey(onKey);
    var n = (od.getUTCFullYear() - bd.getUTCFullYear()) * 12 + (od.getUTCMonth() - bd.getUTCMonth());
    if (addMonthsClamped(birthKey, n) > onKey) n -= 1;
    return n;
  }
  /** 67 → '만 5세 7개월' */
  function ageLabel(months) {
    var m = Number(months);
    var y = Math.floor(m / 12), r = m % 12;
    if (y === 0) return '만 ' + r + '개월';
    return '만 ' + y + '세' + (r ? ' ' + r + '개월' : '');
  }

  /* ══════════════════════════════════════════════════════════════
   * 1) 성장 백분위수 계산
   * ══════════════════════════════════════════════════════════════ */
  function metricOf(sex, kind, y, month) {
    var l = lmsFor(sex, kind, month);
    if (!l) return null;
    var z = zFromLMS(y, l.L, l.M, l.S);
    var p = normCdf(z) * 100;
    return {
      kind: kind, value: y, z: round2(z), zText: zText(z),
      pct: round2(p), pctText: pctText(p), band: bandOf(p),
      median: round1(l.M), diff: round1(y - l.M)
    };
  }

  function growthCalc(input) {
    input = input || {};
    var sex = input.sex === 'f' ? 'f' : (input.sex === 'm' ? 'm' : '');
    if (!sex) return { ok: false, field: 'sex', error: '아이 성별(남아·여아)을 골라 주세요.' };

    var month, ageSource;
    if (input.mode === 'months') {
      ageSource = 'months';
      var mm = parseIntStrict(input.months);
      if (mm === null) return { ok: false, field: 'months', error: '개월 수는 0~71 사이의 정수로 적어 주세요. (예: 36)' };
      if (mm < MIN_MONTH || mm > MAX_MONTH) return { ok: false, field: 'months', error: '이 계산기는 0~71개월(만 0~6세)까지 계산해요. 개월 수를 0~71 사이로 적어 주세요.' };
      month = mm;
    } else {
      ageSource = 'birth';
      var b = checkDate(input.birth, '생년월일');
      if (!b.ok) return { ok: false, field: 'birth', error: b.error };
      var c = checkDate(input.on, '측정일');
      if (!c.ok) return { ok: false, field: 'on', error: c.error };
      if (input.birth > input.on) return { ok: false, field: 'birth', error: '생년월일이 측정일보다 늦을 수 없어요.' };
      var am = ageMonths(input.birth, input.on);
      if (am > MAX_MONTH) {
        return { ok: false, field: 'birth', error: '이 계산기는 0~71개월(만 0~6세)까지예요. 측정일 기준 ' + ageLabel(am) + '이라 계산할 수 없어요.' };
      }
      month = am;
    }

    var hasH = hasVal(input.height), hasW = hasVal(input.weight);
    if (!hasH && !hasW) return { ok: false, field: 'height', error: '키(cm) 또는 몸무게(kg) 중 하나 이상을 적어 주세요.' };
    var h = null, w = null;
    if (hasH) {
      h = parseNum(input.height);
      if (h === null) return { ok: false, field: 'height', error: '키는 숫자로 적어 주세요. (예: 110.5)' };
      if (h < HEIGHT_MIN || h > HEIGHT_MAX) return { ok: false, field: 'height', error: '키는 35~150cm 사이로 적어 주세요.' };
    }
    if (hasW) {
      w = parseNum(input.weight);
      if (w === null) return { ok: false, field: 'weight', error: '몸무게는 숫자로 적어 주세요. (예: 18.5)' };
      if (w < WEIGHT_MIN || w > WEIGHT_MAX) return { ok: false, field: 'weight', error: '몸무게는 1~60kg 사이로 적어 주세요.' };
    }

    var hm = hasH ? metricOf(sex, 'h', h, month) : null;
    var wm = hasW ? metricOf(sex, 'w', w, month) : null;
    var bmi = null;
    if (hasH && hasW) {
      var bmiRaw = w / Math.pow(h / 100, 2);
      var bm = (month >= BMI_MIN_MONTH) ? metricOf(sex, 'b', bmiRaw, month) : null;
      bmi = {
        value: round1(bmiRaw),
        bmiRaw: round2(bmiRaw),
        hasPct: !!bm,
        pct: bm ? bm.pct : null, pctText: bm ? bm.pctText : '', band: bm ? bm.band : '', z: bm ? bm.z : null, zText: bm ? bm.zText : '',
        median: bm ? bm.median : null, diff: bm ? bm.diff : null
      };
    }

    return {
      ok: true, sex: sex, sexLabel: sex === 'm' ? '남아' : '여아',
      month: month, ageSource: ageSource,
      ageText: ageLabel(month), ageMonthsText: month + '개월',
      height: hm, weight: wm, bmi: bmi,
      head: hm || wm,
      ref: refTable(sex, month)
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 예상 키 간이 참고 (부모 키 기준 Mid-Parental Height)
   * ══════════════════════════════════════════════════════════════ */
  function midParental(input) {
    input = input || {};
    var sex = input.sex === 'f' ? 'f' : (input.sex === 'm' ? 'm' : '');
    if (!sex) return { ok: false, field: 'sex', error: '아이 성별(남아·여아)을 골라 주세요.' };
    if (!hasVal(input.father)) return { ok: false, field: 'father', error: '아빠 키를 적어 주세요.' };
    var f = parseNum(input.father);
    if (f === null) return { ok: false, field: 'father', error: '아빠 키는 숫자(cm)로 적어 주세요. (예: 175)' };
    if (f < PARENT_MIN || f > PARENT_MAX) return { ok: false, field: 'father', error: '아빠 키는 130~220cm 사이로 적어 주세요.' };
    if (!hasVal(input.mother)) return { ok: false, field: 'mother', error: '엄마 키를 적어 주세요.' };
    var m = parseNum(input.mother);
    if (m === null) return { ok: false, field: 'mother', error: '엄마 키는 숫자(cm)로 적어 주세요. (예: 162)' };
    if (m < PARENT_MIN || m > PARENT_MAX) return { ok: false, field: 'mother', error: '엄마 키는 130~220cm 사이로 적어 주세요.' };

    var delta = sex === 'm' ? 13 : -13;
    var mid = (f + m + delta) / 2;
    return {
      ok: true, sex: sex, sexLabel: sex === 'm' ? '남아' : '여아',
      father: f, mother: m, delta: delta,
      mid: round1(mid), low: round1(mid - 5), high: round1(mid + 5),
      formula: '(' + f + ' + ' + m + (delta > 0 ? ' + 13' : ' − 13') + ') ÷ 2 = ' + fmtNum(mid, 1) + 'cm'
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) 성장 기록장 (localStorage babyGrowth.v1)
   * ══════════════════════════════════════════════════════════════ */
  function defaultState() { return { v: 1, profile: { sex: '', birth: '' }, records: [] }; }
  function sanitizeProfile(p) {
    var out = { sex: '', birth: '' };
    if (p && typeof p === 'object') {
      if (p.sex === 'm' || p.sex === 'f') out.sex = p.sex;
      if (isValidKey(p.birth)) out.birth = p.birth;
    }
    return out;
  }
  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    if (!isValidKey(r.date)) return null;
    var h = hasVal(r.height) ? parseNum(r.height) : null;
    var w = hasVal(r.weight) ? parseNum(r.weight) : null;
    if (h !== null && (h < HEIGHT_MIN || h > HEIGHT_MAX)) h = null;
    if (w !== null && (w < WEIGHT_MIN || w > WEIGHT_MAX)) w = null;
    if (h === null && w === null) return null;
    var t = Number(r.createdAt) || Date.now();
    return {
      id: String(r.id || ('r' + t)).slice(0, 40),
      date: r.date,
      height: h === null ? null : round1(h),
      weight: w === null ? null : round1(w),
      createdAt: t,
      updatedAt: Number(r.updatedAt) || t
    };
  }
  function sanitizeState(raw) {
    var out = defaultState();
    if (!raw || typeof raw !== 'object') return out;
    out.profile = sanitizeProfile(raw.profile);
    var list = Array.isArray(raw.records) ? raw.records : [];
    var seen = {}, recs = [];
    for (var i = 0; i < list.length && recs.length < MAX_RECORDS; i++) {
      var r = sanitizeRecord(list[i]);
      if (!r) continue;
      if (seen[r.date]) continue;          // 같은 날짜는 먼저 것 유지
      seen[r.date] = true;
      recs.push(r);
    }
    out.records = sortRecordsAsc(recs);
    return out;
  }
  function genRecordId(list, now) {
    var base = 'r' + now, id = base, n = 1;
    var ids = {};
    list.forEach(function (r) { ids[r.id] = true; });
    while (ids[id]) { n += 1; id = base + '-' + n; }
    return id;
  }
  function findRecord(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function findRecordByDate(list, dateKey) {
    for (var i = 0; i < list.length; i++) if (list[i].date === dateKey) return list[i];
    return null;
  }
  function sortRecordsAsc(list) {
    return list.slice().sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  }
  function sortRecordsDesc(list) {
    return list.slice().sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
  }
  /** 기록 추가 — 같은 날짜 기록이 있으면 새 값으로 바꾼다(없는 항목은 그대로). */
  function buildRecord(dateKey, heightVal, weightVal, now, existing) {
    if (!hasVal(dateKey)) return { ok: false, field: 'date', error: '측정한 날짜를 골라 주세요.' };
    if (!isValidKey(dateKey)) return { ok: false, field: 'date', error: '측정일을 올바른 날짜(YYYY-MM-DD)로 골라 주세요.' };
    var y = parseKey(dateKey).getUTCFullYear();
    if (y < MIN_YEAR || y > MAX_YEAR) return { ok: false, field: 'date', error: '날짜는 2000~2100년 사이로 골라 주세요.' };
    var hasH = hasVal(heightVal), hasW = hasVal(weightVal);
    if (!hasH && !hasW) return { ok: false, field: 'height', error: '키(cm) 또는 몸무게(kg) 중 하나 이상을 적어 주세요.' };
    var h = null, w = null;
    if (hasH) {
      h = parseNum(heightVal);
      if (h === null) return { ok: false, field: 'height', error: '키는 숫자로 적어 주세요. (예: 100.5)' };
      if (h < HEIGHT_MIN || h > HEIGHT_MAX) return { ok: false, field: 'height', error: '키는 35~150cm 사이로 적어 주세요.' };
    }
    if (hasW) {
      w = parseNum(weightVal);
      if (w === null) return { ok: false, field: 'weight', error: '몸무게는 숫자로 적어 주세요. (예: 15.2)' };
      if (w < WEIGHT_MIN || w > WEIGHT_MAX) return { ok: false, field: 'weight', error: '몸무게는 1~60kg 사이로 적어 주세요.' };
    }
    var prev = findRecordByDate(existing || [], dateKey);
    var t = Number(now) || Date.now();
    if (prev) {
      return {
        ok: true, replaced: true,
        item: {
          id: prev.id, date: dateKey,
          height: h === null ? prev.height : round1(h),
          weight: w === null ? prev.weight : round1(w),
          createdAt: prev.createdAt, updatedAt: t
        }
      };
    }
    if ((existing || []).length >= MAX_RECORDS) {
      return { ok: false, field: 'date', error: '기록은 최대 ' + MAX_RECORDS + '개까지 저장할 수 있어요. 오래된 기록을 지우거나 JSON으로 백업한 뒤 지워 주세요.' };
    }
    return {
      ok: true, replaced: false,
      item: { id: genRecordId(existing || [], t), date: dateKey, height: h === null ? null : round1(h), weight: w === null ? null : round1(w), createdAt: t, updatedAt: t }
    };
  }
  function upsertRecord(list, item) {
    var out = [], found = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === item.id || list[i].date === item.date) { out.push(item); found = true; }
      else out.push(list[i]);
    }
    if (!found) out.push(item);
    return sortRecordsAsc(out);
  }
  function deleteRecord(list, id) {
    return list.filter(function (r) { return r.id !== id; });
  }
  /** 기록 통계 — 최근(날짜가 가장 늦은) 기록의 키·몸무게와 전체 개수 */
  function recordStats(records) {
    var asc = sortRecordsAsc(records || []);
    var latest = asc.length ? asc[asc.length - 1] : null;
    var latestH = null, latestW = null;
    for (var i = asc.length - 1; i >= 0; i--) {
      if (latestH === null && asc[i].height !== null && asc[i].height !== undefined) latestH = asc[i];
      if (latestW === null && asc[i].weight !== null && asc[i].weight !== undefined) latestW = asc[i];
      if (latestH && latestW) break;
    }
    var first = asc.length ? asc[0] : null;
    return {
      total: asc.length, latest: latest, first: first,
      latestH: latestH, latestW: latestW,
      latestHeight: latestH ? latestH.height : null, latestWeight: latestW ? latestW.weight : null,
      hChange: (latestH && first && first.height !== null) ? round1(latestH.height - first.height) : null,
      wChange: (latestW && first && first.weight !== null) ? round1(latestW.weight - first.weight) : null
    };
  }
  /** 차트용 — 날짜 오름차순의 [{date, value}] (값이 없는 기록은 건너뜀) */
  function chartSeries(records, field) {
    var asc = sortRecordsAsc(records || []);
    var out = [];
    asc.forEach(function (r) {
      var v = field === 'weight' ? r.weight : r.height;
      if (v !== null && v !== undefined) out.push({ date: r.date, value: v });
    });
    return out;
  }
  /** 기록 하나의 백분위수 — 설정(성별·생년월일)이 있으면 계산, 없거나 범위 밖이면 null */
  function recordMetrics(record, profile) {
    if (!record || !profile || !profile.sex || !isValidKey(profile.birth)) return null;
    if (record.date < profile.birth) return null;
    var am = ageMonths(profile.birth, record.date);
    if (am === null || am < MIN_MONTH || am > MAX_MONTH) return null;
    var res = growthCalc({ sex: profile.sex, mode: 'months', months: am, height: record.height, weight: record.weight });
    return res.ok ? res : null;
  }
  function summaryText(state, todayKey) {
    var s = state || defaultState();
    var recs = sortRecordsDesc(s.records || []);
    var lines = [];
    lines.push('아이 성장 기록 (' + (todayKey || DATA_DATE) + ' 기준)');
    if (s.profile && s.profile.sex && s.profile.birth) {
      lines.push('아이: ' + (s.profile.sex === 'm' ? '남아' : '여아') + ' · ' + s.profile.birth + '생');
    }
    lines.push('기록 ' + recs.length + '개' + (recs.length ? ' · 최근 ' + recs[0].date : ''));
    recs.forEach(function (r) {
      var parts = [];
      if (r.height !== null) parts.push('키 ' + fmtNum(r.height, 1) + 'cm');
      if (r.weight !== null) parts.push('몸무게 ' + fmtNum(r.weight, 1) + 'kg');
      var m = recordMetrics(r, s.profile);
      var tag = '';
      if (m) {
        if (m.height) tag += ' · 키 ' + m.height.pctText;
        if (m.weight) tag += ' · 몸무게 ' + m.weight.pctText;
      }
      lines.push('- ' + r.date + ' ' + parts.join(' / ') + tag);
    });
    if (!recs.length) lines.push('아직 저장한 기록이 없어요.');
    lines.push('기준: ' + SOURCE + ' (참고용, 소아청소년과 전문의 진료를 대체하지 않아요)');
    return lines.join('\n');
  }

  function csvCell(s) {
    s = String(s == null ? '' : s);
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function toCsv(records, profile) {
    var asc = sortRecordsAsc(records || []);
    var out = ['날짜,개월수,키(cm),키 백분위수,몸무게(kg),몸무게 백분위수,BMI,BMI 백분위수'];
    asc.forEach(function (r) {
      var m = recordMetrics(r, profile);
      var row = [r.date];
      if (m) {
        row.push(m.month);
        row.push(r.height === null ? '' : fmtNum(r.height, 1));
        row.push(m.height ? fmtNum(m.height.pct, 1) : '');
        row.push(r.weight === null ? '' : fmtNum(r.weight, 1));
        row.push(m.weight ? fmtNum(m.weight.pct, 1) : '');
        row.push(m.bmi ? fmtNum(m.bmi.value, 1) : '');
        row.push(m.bmi && m.bmi.hasPct ? fmtNum(m.bmi.pct, 1) : '');
      } else {
        row.push('');
        row.push(r.height === null ? '' : fmtNum(r.height, 1));
        row.push('');
        row.push(r.weight === null ? '' : fmtNum(r.weight, 1));
        row.push('');
        row.push('');
        row.push('');
      }
      out.push(row.map(csvCell).join(','));
    });
    return '\uFEFF' + out.join('\r\n') + '\r\n';
  }
  function toBackup(state) {
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: sanitizeState(state) };
  }
  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === APP_SLUG && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  /* ══════════════════════════════════════════════════════════════
   * 공개 API
   * ══════════════════════════════════════════════════════════════ */
  var api = {
    APP_SLUG: APP_SLUG, DATA_DATE: DATA_DATE, SOURCE: SOURCE,
    MIN_MONTH: MIN_MONTH, MAX_MONTH: MAX_MONTH, BMI_MIN_MONTH: BMI_MIN_MONTH,
    HEIGHT_MIN: HEIGHT_MIN, HEIGHT_MAX: HEIGHT_MAX, WEIGHT_MIN: WEIGHT_MIN, WEIGHT_MAX: WEIGHT_MAX,
    PARENT_MIN: PARENT_MIN, PARENT_MAX: PARENT_MAX, MAX_RECORDS: MAX_RECORDS,
    MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR,
    P_LABELS: P_LABELS, P_Z: P_Z, WEEKDAYS: WEEKDAYS, LMS: LMS,

    pad2: pad2, kstKey: kstKey, kstTime: kstTime, parseKey: parseKey, isValidKey: isValidKey,
    isLeapYear: isLeapYear, daysInMonth: daysInMonth, addMonthsClamped: addMonthsClamped,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf, fmtDateLong: fmtDateLong, fmtDateShort: fmtDateShort,
    cleanStr: cleanStr, hasVal: hasVal, josaEul: josaEul, parseNum: parseNum, parseIntStrict: parseIntStrict,
    round1: round1, round2: round2, fmtNum: fmtNum, signed: signed, groupDigits: groupDigits, checkDate: checkDate,

    erf: erf, normCdf: normCdf, zFromLMS: zFromLMS, valueFromZ: valueFromZ,
    pctText: pctText, zText: zText, bandOf: bandOf, lmsFor: lmsFor, refTable: refTable,

    ageMonths: ageMonths, ageLabel: ageLabel,
    growthCalc: growthCalc, midParental: midParental,

    defaultState: defaultState, sanitizeProfile: sanitizeProfile, sanitizeRecord: sanitizeRecord,
    sanitizeState: sanitizeState, genRecordId: genRecordId, findRecord: findRecord, findRecordByDate: findRecordByDate,
    sortRecordsAsc: sortRecordsAsc, sortRecordsDesc: sortRecordsDesc,
    buildRecord: buildRecord, upsertRecord: upsertRecord, deleteRecord: deleteRecord,
    recordStats: recordStats, chartSeries: chartSeries, recordMetrics: recordMetrics,
    summaryText: summaryText, csvCell: csvCell, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BabyGrowthCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
