// 소스 텍스트에서 주석·문자열·템플릿 리터럴 안쪽을 공백으로 바꾼다(줄 수와 글자 위치는 그대로).
// 쓰는 곳: 규칙이 "코드에 실제로 있는 호출"만 찾도록, 주석이나 문자열 속 이름에 속지 않게 한다.
// 한계: 정규식 리터럴은 따로 다루지 않는다(그 안의 따옴표·주석 기호에 속을 수 있다). 서버 액션 파일에는 거의 없다.

/** 주석과 문자열 내용을 공백으로 가린 같은 길이의 텍스트를 돌려준다. `${ }` 안쪽은 코드로 본다. */
export function maskNonCode(src: string): string {
  const out = src.split('');
  const n = src.length;
  const blank = (i: number) => {
    if (out[i] !== '\n') out[i] = ' ';
  };
  const openTemplates: number[] = []; // `${` 를 열 때의 중괄호 깊이
  let depth = 0;
  let inTemplate = false;
  let i = 0;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (inTemplate) {
      if (c === '\\') {
        blank(i);
        blank(i + 1);
        i += 2;
      } else if (c === '`') {
        blank(i++);
        inTemplate = false;
      } else if (c === '$' && d === '{') {
        blank(i);
        blank(i + 1);
        openTemplates.push(depth++);
        inTemplate = false;
        i += 2;
      } else blank(i++);
      continue;
    }
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') blank(i++);
    } else if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      while (i < stop) blank(i++);
    } else if (c === '"' || c === "'") {
      blank(i++);
      while (i < n && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\') blank(i++);
        blank(i++);
      }
      if (i < n && src[i] === c) blank(i++);
    } else if (c === '`') {
      blank(i++);
      inTemplate = true;
    } else {
      if (c === '{') depth++;
      if (c === '}') {
        depth--;
        if (openTemplates.length > 0 && openTemplates[openTemplates.length - 1] === depth) {
          openTemplates.pop();
          blank(i++);
          inTemplate = true;
          continue;
        }
      }
      i++;
    }
  }
  return out.join('');
}
