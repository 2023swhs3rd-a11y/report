/* 설정: Apps Script 웹 앱 주소. 비워 두면 미리보기 모드(이 기기에만 저장)로 동작합니다. */
const API_URL = "https://script.google.com/macros/s/AKfycby6lFf3y0eTchXF0D8Vcg8EiYgdzVCQP3IxuMp1ccHrEw0UYYhU8idAk6ZP3kgF4Hmd/exec";
/* 제출 마감 시각(한국 시각). 이 시각이 지나면 학생은 저장된 보고서를 보기만 합니다.
   바꿀 때는 apps-script/Code.template.gs 의 CLOSE_AT 도 같은 값으로 바꿔 재배포합니다(README '제출 마감'). */
const CLOSE_AT = "2026-12-31T17:00:00+09:00";
const CLOSE_LABEL = "12월 31일(목) 오후 5시";
const CLOSED = Date.now() >= Date.parse(CLOSE_AT);
