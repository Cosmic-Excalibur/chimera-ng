import { describe, expect, test } from "bun:test";
import { ipaChineseToXsampa, ipaToXsampa, xsampaChineseToIpa, xsampaToIpa } from "../src/ui/xsampa.ts";
import { canonicalIpa } from "../src/ui/ipaAliases.ts";

describe("X-SAMPA", () => {
  test("common words and affricates", () => {
    expect(xsampaToIpa('"hEloU')).toBe("ˈhɛloʊ");
    expect(xsampaToIpa("hEloU")).toBe("hɛloʊ");
    expect(xsampaToIpa("tS")).toBe("tʃ");
    expect(xsampaToIpa("dZ")).toBe("dʒ");
    expect(xsampaToIpa("aI")).toBe("aɪ");
  });

  test("consonants and vowel letters", () => {
    expect(xsampaToIpa("s\\`")).toBe("ʂ");
    expect(xsampaToIpa("s\\")).toBe("ɕ");
    expect(xsampaToIpa("r\\`")).toBe("ɻ");
    expect(xsampaToIpa("L\\")).toBe("ʟ");
    expect(xsampaToIpa("1")).toBe("ɨ");
    expect(xsampaToIpa("3")).toBe("ɜ");
    expect(xsampaToIpa("@")).toBe("ə");
    expect(xsampaToIpa("[tS aI]")).toBe("[tʃ aɪ]");
  });

  test("diacritics, tie bars, length and stress", () => {
    expect(xsampaToIpa("a~")).toBe("a\u0303");
    expect(xsampaToIpa("k_h")).toBe("kʰ");
    expect(xsampaToIpa("k_t")).toBe("kʱ");
    expect(ipaToXsampa("a̤")).toBe("a_t");
    expect(ipaToXsampa("kʱ")).toBe("k_t");
    expect(xsampaToIpa("a:")).toBe("aː");
    expect(xsampaToIpa("a:\\")).toBe("aˑ");
    expect(xsampaToIpa("t_s")).toBe("ts");
    expect(xsampaToIpa("t-s")).toBe("ts");
    expect(xsampaToIpa("_?\\")).toBe("ˤ");
  });

  test("implosives and ejectives", () => {
    expect(xsampaToIpa("b_<")).toBe("ɓ");
    expect(xsampaToIpa("d_<")).toBe("ɗ");
    expect(xsampaToIpa("g_<")).toBe("ɠ");
    expect(xsampaToIpa("J\\_<")).toBe("ʄ");
    expect(xsampaToIpa("G\\_<")).toBe("ʛ");
    expect(xsampaToIpa("p_>")).toBe("pʼ");
  });

  test("Chinese X-SAMPA tone values use _ and become digits in IPA", () => {
    expect(xsampaChineseToIpa("ni_25 hAu_212")).toBe("ni25 hɑu212");
    expect(xsampaChineseToIpa("(ni_25 hAu_212)_51")).toBe("(ni25 hɑu212)51");
    expect(xsampaChineseToIpa("(ni_25 hAu_212)_51*1.2")).toBe("(ni25 hɑu212)51*1.2");
    expect(xsampaChineseToIpa("(s\\`2^_51 pA_55)_51")).toBe("(ʂʅ51 pɑ55)51");
    expect(xsampaChineseToIpa("ni25")).toBe("niøɫ"); // unprefixed digits are X-SAMPA vowels
    expect(xsampaChineseToIpa("ni_[高平]")).toBe("ni[高平]");
    expect(xsampaChineseToIpa("ni[高平]")).toBe("ni[高平]");
  });

  test("Chinese IPA and X-SAMPA round-trip both ways", () => {
    expect(ipaChineseToXsampa("ni25 hɑu212")).toBe("ni_25 hAu_212");
    expect(xsampaChineseToIpa("ni_25 hAu_212")).toBe("ni25 hɑu212");
    expect(ipaChineseToXsampa("ʂʅ51")).toBe("s\\`2^_51");
    expect(xsampaChineseToIpa("s\\`2^_51")).toBe("ʂʅ51");
    expect(ipaChineseToXsampa("ȵi25")).toBe("n^i_25");
    expect(xsampaChineseToIpa("n^i_25")).toBe("ȵi25");
    expect(ipaChineseToXsampa("ɿ55")).toBe("1^_55");
    expect(xsampaChineseToIpa("1^_55")).toBe("ɿ55");
    expect(ipaChineseToXsampa("(ni25 hɑu212)51")).toBe("(ni_25 hAu_212)_51");
    expect(ipaChineseToXsampa("ni[高平]")).toBe("ni[高平]");
  });

  test("general IPA to X-SAMPA", () => {
    expect(ipaToXsampa("ˈhɛloʊ")).toBe('"hEloU');
    expect(ipaToXsampa("ȵi")).toBe("n^i");
  });

  test("new lateral and trilled affricates have compositional X-SAMPA", () => {
    for (const ipa of ["c𝼆", "k𝼄", "kʟ̝̊", "tɻ̝̊", "ɖ𝼅", "ʈꞎ", "ʈɽ̊"]) {
      const xs = ipaToXsampa(ipa);
      expect(/^[\x20-\x7e]+$/.test(xs)).toBe(true);
      expect(xsampaToIpa(xs)).toBe(ipa);
    }
  });

  test("clicks", () => {
    expect(xsampaToIpa("O\\`")).toBe("ʘ");
    expect(xsampaToIpa("|\\`")).toBe("ǀ");
    expect(xsampaToIpa("!\\`")).toBe("ǃ");
    expect(xsampaToIpa("=\\`")).toBe("ǂ");
    expect(xsampaToIpa("|\\|\\`")).toBe("ǁ");
  });
});

describe("historical/dialect IPA and X-SAMPA", () => {
  test("legacy spellings canonicalise to supported IPA for the engine", () => {
    expect(canonicalIpa("ȶȡȴȵ")).toBe("cɟʎȵ");
    expect(canonicalIpa("ᴀᴇᴏ")).toBe("aeo");
    expect(canonicalIpa("ʮʯ")).toBe("ʮʯ");
    expect(canonicalIpa("ɿ̩ ʅ̩ z̩ ʐ̩")).toBe("ɿ ʅ ɿ ʅ");
    expect(canonicalIpa("ɿ̥ ʅ̥")).toBe("ɿ ʅ");
    expect(canonicalIpa("ɚ")).toBe("ɚ");
  });

  test("legacy/dialect X-SAMPA round-trips with tone digits", () => {
    expect(xsampaChineseToIpa("t^_55")).toBe("ȶ55");
    expect(ipaChineseToXsampa("ȶ55")).toBe("t^_55");
    expect(xsampaChineseToIpa("d^_55")).toBe("ȡ55");
    expect(xsampaChineseToIpa("l^_55")).toBe("ȴ55");
    expect(xsampaChineseToIpa("A^_55")).toBe("ᴀ55");
    expect(ipaChineseToXsampa("ᴀ55")).toBe("A^_55");
    expect(xsampaChineseToIpa("E^_55")).toBe("ᴇ55");
    expect(xsampaChineseToIpa("O^_55")).toBe("ᴏ55");
    expect(xsampaChineseToIpa("1^w_55")).toBe("ʮ55");
    expect(ipaChineseToXsampa("ʮ55")).toBe("1^w_55");
    expect(xsampaChineseToIpa("2^w_55")).toBe("ʯ55");
    expect(xsampaChineseToIpa("1^_=_55")).toBe("ɿ̩55");
    expect(ipaChineseToXsampa("ɿ̩55")).toBe("1^_=_55");
    expect(xsampaChineseToIpa("z_=_55")).toBe("z̩55");
    expect(ipaChineseToXsampa("z̩55")).toBe("z_=_55");
    expect(xsampaChineseToIpa("z\\`_=_55")).toBe("ʐ̩55");
    expect(xsampaChineseToIpa("@\\`_55")).toBe("ɚ55");
    expect(ipaChineseToXsampa("ɚ55")).toBe("@\\`_55");
  });
});

describe("tone values", () => {
  test("digits, superscripts and IPA tone letters normalise to ASCII digits", () => {
    expect(xsampaChineseToIpa("ni_L")).toBe("ni2");
    expect(xsampaChineseToIpa("ni_⁵¹")).toBe("ni51");
    expect(xsampaChineseToIpa("ni_˨")).toBe("ni2");
    expect(xsampaChineseToIpa("ni_˥˩")).toBe("ni51");
    expect(xsampaChineseToIpa("ni_F")).toBe("ni51");
    expect(xsampaChineseToIpa("ni_R_F")).toBe("ni343");
    expect(xsampaChineseToIpa("ni_2")).toBe("ni2");
    expect(ipaChineseToXsampa("ni˨")).toBe("ni_2");
    expect(ipaChineseToXsampa("ni⁵¹")).toBe("ni_51");
    expect(ipaChineseToXsampa("ni˥˩")).toBe("ni_51");
    expect(ipaChineseToXsampa("ni5")).toBe("ni_5");
    expect(xsampaChineseToIpa("(ni_F)_51*1.2")).toBe("(ni51)51*1.2");
    expect(ipaChineseToXsampa("(ni˥˩)⁵¹*1.2")).toBe("(ni_51)_51*1.2");
  });
});

describe("X-SAMPA punctuation and canonical spellings", () => {
  test("k̚, {, ?, !, | survive the Chinese converter", () => {
    expect(ipaChineseToXsampa("k̚")).toBe("k_}");
    expect(xsampaChineseToIpa("k_}")).toBe("k̚");
    expect(ipaChineseToXsampa("[k̚]")).toBe("[k_}]");
    expect(xsampaChineseToIpa("[k_}]")).toBe("[k̚]");
    expect(ipaChineseToXsampa("æ55")).toBe("{_55");
    expect(xsampaChineseToIpa("{_55")).toBe("æ55");
    expect(ipaChineseToXsampa("ʔa55")).toBe("?a_55");
    expect(xsampaChineseToIpa("?a_55")).toBe("ʔa55");
    expect(ipaChineseToXsampa("ǃ55")).toBe("!\\`_55");
    expect(xsampaChineseToIpa("!\\`_55")).toBe("ǃ55");
    expect(ipaChineseToXsampa("ǀ55")).toBe("|\\`_55");
    expect(xsampaChineseToIpa("|\\`_55")).toBe("ǀ55");
    expect(ipaToXsampa("̈")).toBe('_"');
    expect(xsampaToIpa('_"')).toBe("̈");
  });

  test("equivalent spellings use the primary output and stay equivalent", () => {
    expect(ipaToXsampa("ʋ")).toBe("v\\");
    expect(ipaToXsampa("ɣ")).toBe("G");
    expect(ipaToXsampa("ˠ")).toBe("_G");
    expect(ipaToXsampa("ʲ")).toBe("_j");
    expect(ipaToXsampa("̃")).toBe("_~");
    expect(ipaToXsampa("ts")).toBe("ts");
    expect(xsampaToIpa("P")).toBe("ʋ");
    expect(xsampaToIpa("x\\")).toBe("ɣ");
    expect(xsampaToIpa("_e")).toBe("ˠ");
    expect(xsampaToIpa("'")).toBe("ʲ");
    expect(xsampaToIpa("~")).toBe("̃");
    expect(xsampaToIpa("t_s")).toBe("ts");
  });
});

describe("labialization", () => {
  test("ʷ ↔ _w, including the Chinese tone suffix", () => {
    expect(ipaToXsampa("kʷ")).toBe("k_w");
    expect(xsampaToIpa("k_w")).toBe("kʷ");
    expect(ipaChineseToXsampa("kʷ")).toBe("k_w");
    expect(xsampaChineseToIpa("k_w")).toBe("kʷ");
    expect(ipaChineseToXsampa("kʷ55")).toBe("k_w_55");
    expect(xsampaChineseToIpa("k_w_55")).toBe("kʷ55");
  });
});

describe("Yangzhou and Nanchang 有", () => {
  test("iu / iɤɯ and their X-SAMPA spellings", () => {
    expect(ipaToXsampa("iɤɯ")).toBe("i7M");
    expect(xsampaToIpa("i7M")).toBe("iɤɯ");
    expect(ipaToXsampa("iu")).toBe("iu");
    expect(xsampaToIpa("iu")).toBe("iu");
    expect(ipaChineseToXsampa("iɤɯ44")).toBe("i7M_44");
    expect(xsampaChineseToIpa("i7M_44")).toBe("iɤɯ44");
    expect(ipaChineseToXsampa("iu213")).toBe("iu_213");
    expect(xsampaChineseToIpa("iu_213")).toBe("iu213");
  });
});

describe("retroflex affricates", () => {
  test("ʈʂ and ɖʐ are one affricate, including tie bars", () => {
    expect(ipaToXsampa("ʈʂɑ")).toBe("t\\`s\\`A");
    expect(xsampaToIpa("t\\`s\\`A")).toBe("ʈʂɑ");
    expect(ipaChineseToXsampa("ʈʂɑ55")).toBe("t\\`s\\`A_55");
    expect(xsampaChineseToIpa("t\\`s\\`A_55")).toBe("ʈʂɑ55");
    expect(ipaToXsampa("ɖʐ")).toBe("d\\`z\\`");
    expect(xsampaToIpa("d\\`z\\`")).toBe("ɖʐ");
    expect(ipaToXsampa("tʂɑ")).toBe("ts\\`A");
    expect(xsampaToIpa("ts\\`A")).toBe("tʂɑ");
  });
});

describe("all affricates", () => {
  test("each inventory affricate round-trips through X-SAMPA", () => {
    const pairs: Array<[string, string]> = [
      ["tʂ", "ts\\`"], ["tɕ", "ts\\"], ["dʐ", "dz\\`"], ["dʑ", "dz\\"],
      ["ts", "ts"], ["dz", "dz"], ["tʃ", "tS"], ["dʒ", "dZ"], ["pf", "pf"],
    ];
    for (const [ipa, x] of pairs) {
      expect(ipaToXsampa(ipa)).toBe(x);
      expect(xsampaToIpa(x)).toBe(ipa);
    }
  });
});

describe("all X-SAMPA diacritics", () => {
  test("the whole diacritic table converts", () => {
    const pairs: Array<[string, string]> = [
      ["a_\"", "ä"], ["a_+", "a̟"], ["a_-", "a̠"], ["a_/", "ǎ"], ["a_R", "ǎ"],
      ["a_0", "ḁ"], ["a_=", "a̩"], ["a_>", "aʼ"], ["a_?\\", "aˤ"], ["a_F", "â"],
      ["a_^", "a̯"], ["a_}", "a̚"], ["a`", "a˞"], ["a~", "ã"], ["a_A", "a̘"],
      ["a_a", "a̺"], ["a_B", "ȁ"], ["a_B_L", "a᷅"], ["a_c", "a̜"], ["a_d", "a̪"],
      ["a_e", "a̴"], ["a_G", "aˠ"], ["a_H", "á"], ["a_H_T", "a᷄"], ["a_h", "aʰ"],
      ["a_j", "aʲ"], ["a_k", "a̰"], ["a_L", "à"], ["a_l", "aˡ"], ["a_M", "ā"],
      ["a_m", "a̻"], ["a_N", "a̼"], ["a_n", "aⁿ"], ["a_O", "a̹"], ["a_o", "a̞"],
      ["a_q", "a̙"], ["a_r", "a̝"], ["a_R_F", "a᷈"], ["a_T", "a̋"], ["a_t", "a̤"],
      ["a_v", "a̬"], ["a_w", "aʷ"], ["a_X", "ă"], ["a_x", "a̽"], ["a_?", "aˀ"],
      ["r\\", "ɹ"], ["<T>", "˥"], ["<H>", "˦"], ["<M>", "˧"], ["<L>", "˨"], ["<B>", "˩"],
      ["<BT>", "˩˥"], ["<TB>", "˥˩"], ["<HT>", "˧˥"], ["<BL>", "˩˧"], ["<HTH>", "˧˥˧"],
      ["<R>", "↗"], ["<F>", "↘"], ["<^>", "ꜛ"], ["<!>", "ꜜ"], ["</>", "↗"], ["<\\>", "↘"],
    ];
    for (const [x, ipa] of pairs) expect(xsampaToIpa(x)).toBe(ipa);
  });

  test("the common marks round-trip back to X-SAMPA", () => {
    for (const [x, ipa] of [
      ["t_0", "t̥"], ["t_d", "t̪"], ["a_?", "aˀ"], ["a_?\\", "aˤ"], ["a_x", "a̽"],
      ["a_/", "ǎ"], ["a_B_L", "a᷅"], ["a_H_T", "a᷄"], ["a_R_F", "a᷈"], ["a_e", "a̴"],
      ["a_G", "aˠ"], ["a_r", "a̝"], ["a_o", "a̞"], ["a_n", "aⁿ"], ["a_l", "aˡ"],
      ["a_O", "a̹"], ["a_c", "a̜"], ["a_A", "a̘"], ["a_q", "a̙"], ["a_X", "ă"],
      ["a_\"", "ä"], ["a:\\", "aˑ"], ["a_}", "a̚"], ["r\\", "ɹ"],
    ] as Array<[string, string]>) {
      expect(ipaToXsampa(ipa)).toBe(x);
    }
  });
});

describe("Suzhou fricative vowels", () => {
  test("iᶻ / yᶻ use the _z extension", () => {
    expect(xsampaToIpa("i_z")).toBe("iᶻ");
    expect(xsampaToIpa("y_z")).toBe("yᶻ");
    expect(ipaToXsampa("iᶻ")).toBe("i_z");
    expect(ipaToXsampa("yᶻ")).toBe("y_z");
    expect(xsampaChineseToIpa("i_z_44")).toBe("iᶻ44");
    expect(ipaChineseToXsampa("iᶻ44")).toBe("i_z_44");
    expect(xsampaChineseToIpa("y_z_23")).toBe("yᶻ23");
    expect(ipaChineseToXsampa("yᶻ23")).toBe("y_z_23");
  });
});

describe("Speak's default example", () => {
  test("ni25 xɑu̯2112 round-trips to the X-SAMPA form", () => {
    expect(ipaChineseToXsampa("ni25 xɑu̯2112")).toBe("ni_25 xAu_^_2112");
    expect(xsampaChineseToIpa("ni_25 xAu_^_2112")).toBe("ni25 xɑu̯2112");
  });
});
