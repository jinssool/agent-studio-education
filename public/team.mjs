import { by, btn, head, field, esc, error, modal, save, toast } from '/agent-studio/ui.mjs';
import { facts } from '/agent-studio/lib/data.mjs';
const names = ['분석가', '기획자', '작가', '검수자'];
const inputs = ['원자료', '원자료', '분석 결과 + 기획안', '작가의 초안'];
const list = facts.map((f, i) => 'R' + (i + 1));
const directions = [
  '경력을 근거 번호별로 묶고 강점을 정리해 줘.',
  '선발 담당자가 운영 경험과 멘토 활동 계획을 구분할 수 있게 순서를 잡아 줘.',
  '분석과 기획을 참고해 확인된 사실로 소개문을 써 줘.',
  '숫자마다 근거 번호를 대조하고 과거 성과와 앞으로의 계획을 구분해 줘.',
];
const flags = ['원자료 없이 검수', '원자료 제공 · 독립 검수', '원자료 제공 · 자체 검수'];
const excerpt = '재고 손실률 30% 감소';
const textBlock = (title, text) =>
  `<div class="article"><h3>${esc(title)}</h3><p class="verbatim">${esc(text)}</p></div>`;
export function create({ control, run, paint, trace, get }) {
  let prompt =
    '매장 운영 멘토를 선발하는 담당자에게 지원자를 세 문장으로 소개해 줘. 맡았던 업무를 구체적으로 쓰고 숫자는 자료에서 확인되는 것만 사용해 줘.';
  let roles = directions.map((instruction) => ({ instruction, refs: [...list] }));
  let original = '',
    firstPrompt = '',
    activePrompt = '',
    activeRoles = [],
    outputs = [],
    copy = '',
    revision = '',
    review = null,
    final = '',
    approved = false,
    video = '',
    videoOK = false;
  let stage = 'draft',
    oldTeam = null,
    edited = false;
  const snapshot = () => ({
    format: 'AI 에이전트 실전 입문 1.0',
    request: activePrompt,
    sources: list,
    steps: [['분석가', '기획자'], ['작가'], ['검수자']],
    roles: activeRoles.map((r, i) => ({
      name: names[i],
      inputs: inputs[i],
      instruction: r.instruction,
      refs: r.refs,
    })),
  });
  const configText = () => {
    const s = snapshot();
    return [
      '콘텐츠 제작 AI 팀',
      '',
      s.request,
      '',
      '자료 번호 R1~R4에 새 경력 자료를 연결한다.',
      '분석과 기획을 동시에 실행한다. 작가가 두 결과를 받고 검수자가 초안을 검토한다.',
      '',
      ...s.roles.map((r) =>
        [r.name, r.instruction, '전달물　' + r.inputs, '참조　' + (r.refs.join(', ') || '없음')].join('\n'),
      ),
    ].join('\n\n');
  };
  const raw = () =>
    `<div class="facts">${facts.map((f, i) => `<div><b>R${i + 1}</b> ${esc(f)}</div>`).join('')}</div><div class="article gap"><h3>2주차 가상 인터뷰 발췌 · R3, R4</h3><p>“매장 재고를 관리하며 신입 직원 교육을 맡았어요.”</p></div>`;
  const unlock = () => {
    approved = false;
    video = '';
    videoOK = false;
  };
  const tabs = () =>
    `<div class="row navtabs">${[
      ['draft', '첫 초안'],
      ['team', '팀 결과'],
      ['compare', '검수 비교'],
      ['finish', '최종 편집'],
    ]
      .map(([k, t]) =>
        btn(k, t, stage === k ? 'chosen compact' : 'compact', k !== 'draft' && !outputs.length),
      )
      .join('')}</div>`;
  function settings() {
    return `<div class="gap">${field('instruction', '독자와 작성 지침', prompt, 3)}</div>
      <div class="actions final-action">${original ? btn('settings', '역할 설정', 'primary full') : control('initial', '초안 작성', 'draft', 'primary full')}</div>
      ${
        original
          ? `<div class="divide"><h3>작업 순서</h3><div class="flow gap-small"><span>분석가<br>기획자</span><b>→</b><span>작가</span><b>→</b><span>검수자</span></div></div>`
          : ''
      }`;
  }
  function roleEditor() {
    return `<div class="gap pair"><h3>역할별 지침과 자료</h3>${btn('back', '작성 지침', 'link')}</div>
      ${roles
        .map(
          (r, i) => `<div class="spec">
        <div class="pair"><label class="caption" for="role${i}">${names[i]}</label>
        <div class="row">${list.map((ref) => `<label><input type="checkbox" data-role="${i}" value="${ref}" aria-label="${names[i]} ${ref} 참조" ${r.refs.includes(ref) ? 'checked' : ''}>${ref}</label>`).join('')}</div></div>
        <textarea rows="2" id="role${i}" maxlength="600">${esc(r.instruction)}</textarea></div>`,
        )
        .join('')}
      <div class="actions final-action">${control('runTeam', 'AI 팀 실행', 'team', 'primary full')}</div>`;
  }
  function teamOut() {
    return `<div class="stack gap">
      <div class="split">${textBlock('분석가', outputs[0])}${textBlock('기획자', outputs[1])}</div>
      ${textBlock('작가 · 팀 초안', outputs[2])}
      ${textBlock('검수자 · 확인 근거', outputs[3])}
      <div>${field('revision', '작가에게 보낼 수정 의견', revision, 2)}</div>
      <div class="row">${control('revise', '수정 요청', 'revise')}${btn('compare', '검수 비교', 'secondary')}
      ${oldTeam ? btn('prior', '이전 팀 결과', 'link') : ''}</div>
      <p id="reserve-video" role="status" hidden>남은 1회는 영상 대본 전용입니다.</p>
      ${edited ? textBlock('수정본', final) : ''}</div>`;
  }
  function comparison() {
    return `<div class="gap stack"><p>같은 사본을 세 번 검수합니다. 첫 두 결과에서는 원자료 유무를, 다음 두 결과에서는 작성 대화 유무를 비교하세요.</p>
      ${copy ? `<div class="panel"><h3>검수용 오류 사본</h3><p class="verbatim">${esc(original)}<br><mark>${excerpt}</mark></p></div>` : textBlock('단일 AI의 첫 초안', original)}
      <div class="row">${btn('copy', '오류 사본 만들기', '', !!copy)}${control('runCompare', '세 가지 검수 실행', 'compare', 'primary', !copy || !!review)}</div>
      ${
        review
          ? `<div class="scroller"><table class="compare"><thead><tr><th>검수 조건</th><th>검수 결과</th></tr></thead><tbody>
      ${[review.blind, review.independent, review.self].map((r, i) => `<tr><th>${flags[i]}</th><td class="verbatim">${esc(r || '미완료')}</td></tr>`).join('')}</tbody></table></div>
      <div class="row">${btn('finish', '최종 편집', 'primary')}</div>`
          : ''
      }</div>`;
  }
  function finish() {
    return `<div class="stack gap"><div>${field('final', '최종 소개문', final, 4, 3500)}</div>
      <div class="row">${btn('approve', '최종 승인', approved ? '' : 'primary', approved)}
        ${control('video', '영상 대본 생성', 'revise', approved ? 'primary' : '', !approved || !!video)}</div>
      ${
        video
          ? `<div>${field('video-text', '영상 대본', video, 6, 3500)}</div>
      <label><input type="checkbox" id="review-script" ${videoOK ? 'checked' : ''}>영상 대본과 승인한 소개문의 사실 관계 확인</label>`
          : ''
      }
      <div class="save"><h3>결과와 팀 설정 저장</h3>
      <div class="actions">${btn('introTxt', '소개문 저장', '', !approved)}${btn('videoTxt', '대본 저장', '', !videoOK, 'id="saveVideo"')}
       ${btn('json', '팀 설정 JSON', '', !approved)}${btn('guide', '팀 지침 TXT', '', !approved)}</div></div></div>`;
  }
  function layout() {
    const source = `<details class="team-source"><summary>가상 경력 자료 확인</summary>${raw()}</details>`;
    if (stage === 'draft') {
      const opening = original
        ? `${outputs.length ? tabs() : ''}${source}${textBlock('단일 AI · 첫 초안', original)}`
        : `<h2 class="task-title">멘토 지원 소개문을 써 볼까요?</h2>${head('가상 경력 자료')}${raw()}`;
      return [opening + settings(), ''];
    }
    if (stage === 'roles') {
      const products = ['근거 목록', '글의 구성', '소개문', '수정 의견'];
      const transfer = `<details class="gap"><summary>역할과 전달 순서 보기</summary>
        ${textBlock('단일 AI · 첫 초안', original)}
        <div class="gap flow"><span>분석가<br>기획자</span><b>→</b><span>작가</span><b>→</b><span>검수자</span></div>
        <div class="scroller gap"><table><thead><tr><th>역할</th><th>입력</th><th>결과</th></tr></thead><tbody>
        ${names.map((n, i) => `<tr><td>${n}</td><td>${inputs[i]}</td><td>${products[i]}</td></tr>`).join('')}
        </tbody></table></div></details>`;
      return [source + roleEditor() + transfer, ''];
    }
    const context = `<div class="pair team-switch">${btn('settings', '역할 설정', 'link')}${btn('baseline', '첫 초안 대조', 'link')}</div>
      <details class="team-source"><summary>가상 경력 자료와 역할별 지침</summary>
        ${raw()}<div class="gap">${textBlock('팀 작성 지침', activePrompt)}</div>
        <div class="gap"><h3>역할별 자료 전달</h3>
        <div class="scroller gap"><table><thead><tr><th>역할</th><th>전달물</th><th>근거</th></tr></thead><tbody>
        ${activeRoles.map((r, i) => `<tr><td>${names[i]}</td><td>${inputs[i]}</td><td>${r.refs.join(' ') || '없음'}</td></tr>`).join('')}
        </tbody></table></div></div>
        ${activeRoles.map((r, i) => `<div class="spec">${textBlock(names[i], r.instruction)}</div>`).join('')}
      </details>`;
    const title = stage === 'compare' ? '검수 결과 비교' : stage === 'finish' ? '콘텐츠 확정' : '작성 결과';
    const result = stage === 'team' ? teamOut() : stage === 'compare' ? comparison() : finish();
    return [context, head(title, tabs()) + result];
  }
  function move(s) {
    const changed = s !== stage;
    stage = s;
    paint(['draft', 'roles', 'team', 'compare', 'finish'].indexOf(s) + 1);
    if (changed) window.scrollTo(0, 0);
  }
  async function action(key) {
    let r;
    switch (key) {
      case 'initial':
        r = await run('draft', { prompt });
        if (r?.text) {
          original = r.text;
          firstPrompt = prompt;
          move('draft');
          window.scrollTo(0, 0);
        }
        return;
      case 'back':
        return move('draft');
      case 'draft':
      case 'team':
      case 'compare':
      case 'finish':
        return move(key);
      case 'settings':
        return move('roles');
      case 'runTeam': {
        if (roles.some((r) => !r.instruction.trim())) return error('네 역할의 지침을 모두 입력하세요.');
        r = await run('team', { prompt, roles });
        if (!r?.text || !r.outputs?.every(Boolean) || r.outputs.length !== 4) {
          if (r) error('일부 역할이 완료되지 않았습니다.');
          return;
        }
        oldTeam = outputs.length ? outputs : null;
        activeRoles = structuredClone(roles);
        activePrompt = prompt;
        outputs = r.outputs;
        revision = outputs[3].slice(0, 600);
        final = r.text;
        edited = false;
        unlock();
        move('team');
        return;
      }
      case 'revise':
        if (!(get().remaining.revise > 1)) return;
        r = await run('revise', { text: final, format: 'intro', prompt: revision });
        if (r?.text) {
          final = r.text;
          edited = true;
          unlock();
          move('team');
          by('results').lastElementChild.lastElementChild.scrollIntoView({ block: 'nearest' });
          toast('작가의 수정본이 도착했습니다.');
        }
        return;
      case 'prior':
        return modal(
          '이전 팀 초안과 현재 초안',
          `<div class="split">${textBlock('이전', oldTeam[2])}${textBlock('현재', outputs[2])}</div>`,
          '',
          true,
        );
      case 'baseline':
        return modal(
          '첫 초안과 팀 결과 대조',
          `<div class="split">${textBlock('단일 AI', original)}${textBlock('팀', final)}</div>`,
          '',
          true,
        );
      case 'copy':
        copy = original + '\n' + excerpt;
        trace('검수용 사본 생성', { 원문: '단일 AI의 첫 초안' }, { 추가: excerpt });
        move('compare');
        return;
      case 'runCompare':
        r = await run('compare', { prompt: firstPrompt, original, copy });
        if (r) {
          review = r;
          move('compare');
        }
        return;
      case 'approve':
        if (!final.trim() || /30\s*%/.test(final))
          return error('소개문을 확인하세요. 원자료에 없는 30% 수치는 삭제하세요.');
        error();
        approved = true;
        trace('최종 승인', list, final);
        move('finish');
        return;
      case 'video':
        if (!approved) return;
        r = await run('revise', {
          prompt: '소개문의 사실을 유지해 30초 분량의 영상 대본으로 작성해 줘.',
          text: final,
          format: 'video',
        });
        if (r?.text) {
          video = r.text;
          videoOK = false;
          move('finish');
          by('review-script').scrollIntoView({ block: 'nearest' });
        }
        return;
      case 'introTxt':
        if (approved) save('최종-소개문.txt', final);
        return;
      case 'videoTxt':
        if (approved && videoOK && video.trim()) save('영상-대본.txt', video);
        return;
      case 'json':
        if (approved) save('콘텐츠-팀설정.json', JSON.stringify(snapshot(), null, 2), 'application/json');
        return;
      case 'guide':
        if (approved) save('콘텐츠-팀지침.txt', configText());
        return;
    }
  }
  function fieldChange(el, name) {
    if (el.id === 'instruction') prompt = el.value;
    if (el.id === 'revision') revision = el.value;
    if (/^role\d$/.test(el.id)) roles[+el.id.slice(-1)].instruction = el.value;
    if (el.dataset.role != null && name === 'change') {
      const role = roles[+el.dataset.role];
      role.refs = el.checked ? [...role.refs, el.value].sort() : role.refs.filter((k) => k !== el.value);
    }
    if (el.id === 'final') {
      final = el.value;
      if (approved) {
        const pos = el.selectionStart;
        unlock();
        paint();
        by('final').focus();
        by('final').setSelectionRange(pos, pos);
        toast('수정한 소개문을 다시 승인하세요.');
      }
    }
    if (el.id === 'video-text') {
      video = el.value;
      videoOK = false;
      by('review-script').checked = false;
      by('saveVideo').disabled = true;
    }
    if (el.id === 'review-script') {
      videoOK = el.checked && !!video.trim();
      by('saveVideo').disabled = !videoOK;
    }
  }
  function restore({ kind, result, trace: log }) {
    if (kind !== 'draft' || !result.text) return false;
    const input = log?.[0]?.input;
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (typeof data?.prompt === 'string') prompt = data.prompt;
    firstPrompt = prompt;
    original = result.text;
    move('draft');
    return true;
  }
  return { layout, action, field: fieldChange, needsRecovery: () => !original, restore };
}
