"use strict";

// 兼容中文/CJK 全角标点与汉字紧邻时的 * / ** 强调开闭判定（CommonMark 常见中文兼容问题）。
// 仅放宽 `*` 定界符在非空白中文标点/汉字边界处的判定，不影响 `_` 或纯 ASCII CommonMark 语义。

const NON_ASCII_OPEN_PUNCT = /[\p{Ps}\p{Pi}]/u;
const NON_ASCII_CLOSE_PUNCT = /[\p{Pe}\p{Pf}\p{Po}\p{Pd}]/u;
const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const ASCII_OPEN_PUNCT = /[([{'"`]/;
const ASCII_CLOSE_PUNCT = /[)\]}.,!?;:'"]/;
const WHITESPACE = /\s/u;

function codePointBefore(src, pos) {
  if (pos <= 0) return 0x20;
  const low = src.charCodeAt(pos - 1);
  if (pos >= 2 && (low & 0xfc00) === 0xdc00) {
    const high = src.charCodeAt(pos - 2);
    if ((high & 0xf800) === 0xd800) {
      return 0x10000 + ((high - 0xd800) << 10) + (low - 0xdc00);
    }
  }
  return (low & 0xf800) === 0xd800 ? 0xfffd : low;
}

function codePointAt(src, pos) {
  if (pos >= src.length) return 0x20;
  const high = src.charCodeAt(pos);
  if (pos + 1 < src.length && (high & 0xf800) === 0xd800) {
    const low = src.charCodeAt(pos + 1);
    if ((low & 0xfc00) === 0xdc00) {
      return 0x10000 + ((high - 0xd800) << 10) + (low - 0xdc00);
    }
  }
  return (high & 0xf800) === 0xd800 ? 0xfffd : high;
}

function cjkEmphasis(md) {
  const proto = md.inline.State.prototype;
  if (proto._cjkFriendlyEmphasis) return;
  const origScanDelims = proto.scanDelims;

  proto.scanDelims = function scanDelimsCjk(start, canSplitWord) {
    const res = origScanDelims.call(this, start, canSplitWord);
    if (!canSplitWord || this.src.charCodeAt(start) !== 0x2a /* * */) {
      return res;
    }

    const lastCp = codePointBefore(this.src, start);
    const nextCp = codePointAt(this.src, start + res.length);
    const lastCh = String.fromCodePoint(lastCp);
    const nextCh = String.fromCodePoint(nextCp);

    const lastNonWhite = !WHITESPACE.test(lastCh);
    const nextNonWhite = !WHITESPACE.test(nextCh);

    if (
      !res.can_open &&
      lastNonWhite &&
      ((nextCp > 0x7f && NON_ASCII_OPEN_PUNCT.test(nextCh)) ||
        (nextCp <= 0x7f && ASCII_OPEN_PUNCT.test(nextCh) && lastCp > 0x7f && CJK_SCRIPT.test(lastCh)))
    ) {
      res.can_open = true;
    }

    if (
      !res.can_close &&
      nextNonWhite &&
      ((lastCp > 0x7f && NON_ASCII_CLOSE_PUNCT.test(lastCh)) ||
        (lastCp <= 0x7f && ASCII_CLOSE_PUNCT.test(lastCh) && nextCp > 0x7f && CJK_SCRIPT.test(nextCh)))
    ) {
      res.can_close = true;
    }

    return res;
  };

  Object.defineProperty(proto, "_cjkFriendlyEmphasis", { value: true });
}

module.exports = { cjkEmphasis };
