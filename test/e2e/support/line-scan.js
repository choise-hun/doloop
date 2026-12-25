// DCR G01: 화면을 그린 결과에서 "빈 배경을 사이에 둔 두 가로 구분선"을 찾는다.
// border·inset shadow·gradient·가상 요소·SVG를 구별하지 않도록 계산 스타일이 아니라 픽셀을 읽는다.
// 구분선이 아닌 것: 네 변을 두른 상자끼리의 외곽선, 버튼·입력 칸의 외곽선, 진행 막대·이미지, 화면에 고정된 바.
// 구분선 하나와 카드 외곽선 하나가 이어지면 결함이다(LOGS 탭 → 첫 카드).
'use strict';

/** 전체 페이지를 찍어 [{top, bottom, left, right, upper, lower}]를 돌려준다. 단위는 CSS px */
async function blankDoubleLines(page, { minRun = 60, maxGap = 48 } = {}) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    scrollTo(0, 0);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const png = await page.screenshot({ fullPage: true, scale: 'css', animations: 'disabled' });
  return page.evaluate(async ([base64, minRun, maxGap]) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, image.width, image.height);
    const differs = (x1, y1, x2, y2) => {
      const a = 4 * (width * y1 + x1), b = 4 * (width * y2 + x2);
      return Math.abs(data[a] - data[b]) > 4 || Math.abs(data[a + 1] - data[b + 1]) > 4 || Math.abs(data[a + 2] - data[b + 2]) > 4;
    };
    // 두께 1~3px이고 위아래가 다른 색이며 옆으로 minRun 이상 같은 색인 띠
    const lines = [];
    for (let thick = 1; thick <= 3; thick++) for (let y = 1; y + thick < height; y++) {
      for (let x = 0; x < width;) {
        let end = x;
        while (end < width && differs(end, y, end, y - 1) && differs(end, y + thick - 1, end, y + thick) &&
          !differs(end, y, end, y + thick - 1) && !differs(end, y, x, y)) end++;
        if (end - x >= minRun) lines.push({ y, end: y + thick, left: x, right: end });
        x = Math.max(end, x + 1);
      }
    }
    lines.sort((a, b) => a.y - b.y);
    const boxes = Array.from(document.querySelectorAll('body *')).map((el) => [el, el.getBoundingClientRect()]);
    const owners = (line) => boxes.filter(([, box]) => box.width && box.left <= line.left + 2 && box.right >= line.right - 2 &&
      (Math.abs(box.top + scrollY - line.y) <= 2 || Math.abs(box.bottom + scrollY - line.end) <= 2)).map(([el]) => el);
    const closed = (el) => {
      const style = getComputedStyle(el);
      return ['Top', 'Right', 'Bottom', 'Left'].every((side) => parseFloat(style['border' + side + 'Width']) > 0);
    };
    const pinned = (el) => {
      for (let node = el; node; node = node.parentElement) if (getComputedStyle(node).position === 'fixed') return true;
      return false;
    };
    for (const line of lines) {
      const list = owners(line);
      line.name = list.map((el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.getAttribute('class') || '').split(' ')[0]).slice(-2).join(' < ');
      line.ignore = list.some((el) => el.matches('progress, img, svg, svg *') || pinned(el) ||
        (closed(el) && el.matches('a, button, input, select, textarea')));
      line.box = list.some(closed);
    }
    const found = [];
    lines.forEach((upper, i) => {
      for (const lower of lines.slice(i + 1)) {
        const left = Math.max(upper.left, lower.left), right = Math.min(upper.right, lower.right);
        if (lower.y <= upper.end || lower.y - upper.end > maxGap || right - left < minRun) continue;
        if (upper.ignore || lower.ignore || (upper.box && lower.box)) continue;
        let blank = true;
        for (let y = upper.end; blank && y < lower.y; y++) for (let x = left; x < right; x++) {
          if (differs(x, y, left, upper.end)) { blank = false; break; }
        }
        if (blank) found.push({ top: upper.y, bottom: lower.y, left, right, upper: upper.name, lower: lower.name });
      }
    });
    return found;
  }, [png.toString('base64'), minRun, maxGap]);
}

module.exports = { blankDoubleLines };
