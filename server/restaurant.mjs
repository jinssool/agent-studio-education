import { timeLabel } from '../public/lib/restaurant.mjs';

// 토요일 독립실의 수업용 고정 자료. 전화 또는 외부 예약 API는 없다.
const slots = [
  { hour: 18, seats: 6, parking: 2 },
  { hour: 19, seats: 8, parking: 2 },
];
const ko = {
  영: 0, 한: 1, 하나: 1, 일: 1, 두: 2, 둘: 2, 이: 2, 세: 3, 셋: 3, 삼: 3, 네: 4, 넷: 4, 사: 4,
  다섯: 5, 오: 5, 여섯: 6, 육: 6, 일곱: 7, 칠: 7, 여덟: 8, 팔: 8, 아홉: 9, 구: 9, 열: 10, 십: 10,
};
const spoken = Object.keys(ko).join('|');
function amount(text, unit) {
  // Take the final correction for each field, never a number from the agent's reply.
  const match = [...text.matchAll(new RegExp('(\\d+|' + spoken + ')\\s*' + unit, 'g'))].at(-1);
  return match && (ko[match[1]] ?? Number(match[1]));
}

export function reviseRequest(previous, text) {
  const next = { ...previous };
  const people = amount(text, '(?:명|사람|인(?:실|분|이|용|으로|석|까지|(?=\\s|[,.!?]|$))|분이)');
  const cars = amount(text, '대');
  // 대안을 거절하거나 보류하는 말은 희망 시각을 변경하는 지시가 아니다.
  const times = text.replace(
    /(?:\d{1,2}:\d{2}|(?:\d+|여섯|일곱|육|칠)\s*시)(?:에|로)?(?:는|가|도)?\s*(?:일단\s*)?(?:어려|안\s*돼|안\s*됩니다|곤란|보류|말고|싫|힘들|불가|아니라|아직|취소|생각해|다시\s*생각)/g,
    '',
  );
  const hour = amount(times, '시');
  const colon = times.match(/(?:^|[^\d])(\d{1,2}):(\d\d)/);
  if (people != null) next.people = people;
  if (cars != null) next.cars = cars;
  if (/(?:주차|차량|자동차|차는|차가)\s*(?:는|가|도|를)?\s*(?:필요\s*없|안\s*해|없|없이)/.test(text))
    next.cars = 0;
  if (hour != null || colon) {
    const h = hour ?? Number(colon[1]);
    const partial = /시\s*(?:반|[1-9]\d*분)/.test(text) || (colon && colon[2] !== '00');
    next.hour = partial || /오전|새벽|아침/.test(text) ? 0 : h === 6 || h === 7 ? h + 12 : h;
  }
  const day = text.match(/[월화수목금토일]요일/g)?.at(-1);
  if (day) next.day = day;
  return next;
}

export function checkAvailability({ people, hour, cars, day = '토요일' }) {
  if (day !== '토요일' || (hour != null && !slots.some((slot) => slot.hour === hour)))
    return { error: '수업용 예약표는 토요일 오후 6시와 7시만 조회할 수 있습니다.' };
  if (![people, hour, cars].every(Number.isSafeInteger) || people < 1 || cars < 0 || people > 99 || cars > 99)
    return { error: '희망 시각, 인원, 주차 대수를 알려 주세요. 예를 들어 “오후 6시, 6명, 주차 2대”입니다.' };
  const fits = (slot) => slot.seats >= people && slot.parking >= cars;
  const available = slots.some((slot) => slot.hour === hour && fits(slot));
  const alternative = available ? null : slots.find(fits)?.hour ?? null;
  return { people, hour, cars, day, room: '독립실', available, alternative, confirmed: false };
}
export function describeAvailability(slot) {
  if (slot.error) return slot.error;
  const request = '토요일 ' + timeLabel(slot.hour) + '에 ' + slot.people + '명 독립실과 주차 ' + slot.cars + '대';
  if (slot.available) return request + '가 가능합니다. 아직 예약하지 않았습니다.';
  if (slot.alternative)
    return request + '는 어렵습니다. ' + timeLabel(slot.alternative) + '에는 가능합니다. 시간을 옮겨도 될까요?';
  return '토요일 오후 6시와 7시 모두 이 조건을 충족하는 독립실이 없습니다.';
}
export const method = {
  name: 'checkAvailability',
  description: '수업용 토요일 독립실 조회 전용. 최신 인원과 희망 시각, 주차 대수를 전달한다. 제안 시각은 희망 시각에 덮어쓰지 않는다.',
  parameters: {
    type: 'OBJECT',
    required: ['people', 'hour', 'cars'],
    properties: {
      people: { type: 'INTEGER', description: '요청 인원' },
      hour: { type: 'INTEGER', description: '희망 시각. 24시간제 18 또는 19' },
      cars: { type: 'INTEGER', description: '주차할 차량 대수. 없으면 0' },
    },
  },
};
