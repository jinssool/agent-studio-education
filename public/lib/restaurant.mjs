// 좌석에서 고르는 수업용 결정이다. 실제 식당이나 예약 서비스로 전송하지 않는다.
export const timeLabel = (hour) => '오후 ' + (hour - 12) + '시';
export function roomLabel(slot) {
  if (!slot) return '조회 전';
  return slot.people + '명 · ' + timeLabel(slot.hour) + (slot.available ? ' 가능' : ' 불가');
}
export function memo(slot, decision = 'pending') {
  if (!slot) return '';
  const chosen = slot.available ? slot.hour : slot.alternative;
  const status =
    decision === 'approve' && chosen
      ? '수업용 승인 · ' + timeLabel(chosen) + ' 선택'
      : decision === 'hold'
        ? '예약 보류 · 미확정' + (slot.alternative ? ' (가족과 시간 협의 필요)' : '')
        : '미확정 · 선택 대기';
  return [
    '가족 모임 식당 문의 메모 (가상 실습)',
    '희망 조건　토요일 ' + timeLabel(slot.hour) + ' · ' + slot.people + '명 · 독립실 · 주차 ' + slot.cars + '대',
    '조회 결과　' + timeLabel(slot.hour) + (slot.available ? ' 가능' : ' 불가') +
      (slot.alternative ? ' · 대안 ' + timeLabel(slot.alternative) + ' 가능' : ''),
    '결정　' + status,
    '실제 전화 및 예약 없음',
  ].join('\n');
}
