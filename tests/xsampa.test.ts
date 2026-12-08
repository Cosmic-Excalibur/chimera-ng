import { describe, expect, test } from "bun:test";
import { ipaChineseToXsampa, ipaToXsampa, xsampaChineseToIpa, xsampaToIpa } from "../src/ui/xsampa.ts";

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

  test("Chinese tone-IPA keeps tone digits and group annotations", () => {
    expect(xsampaChineseToIpa("ni25 hAu212")).toBe("ni25 hɑu212");
    expect(xsampaChineseToIpa("(ni25 hAu212)51")).toBe("(ni25 hɑu212)51");
    expect(xsampaChineseToIpa("(ni25 hAu212)51*1.2")).toBe("(ni25 hɑu212)51*1.2");
    expect(xsampaChineseToIpa("(s\\`2^51 pA55)51")).toBe("(ʂʅ51 pɑ55)51");
  });

  test("Chinese IPA and X-SAMPA round-trip both ways", () => {
    expect(ipaChineseToXsampa("ni25 hɑu212")).toBe("ni25 hAu212");
    expect(xsampaChineseToIpa("ni25 hAu212")).toBe("ni25 hɑu212");
    expect(ipaChineseToXsampa("ʂʅ51")).toBe("s\\`2^51");
    expect(xsampaChineseToIpa("s\\`2^51")).toBe("ʂʅ51");
    expect(ipaChineseToXsampa("ȵi25")).toBe("n^i25");
    expect(xsampaChineseToIpa("n^i25")).toBe("ȵi25");
    expect(ipaChineseToXsampa("ɿ55")).toBe("1^55");
    expect(xsampaChineseToIpa("1^55")).toBe("ɿ55");
    expect(ipaChineseToXsampa("(ni25 hɑu212)51")).toBe("(ni25 hAu212)51");
  });

  test("general IPA to X-SAMPA", () => {
    expect(ipaToXsampa("ˈhɛloʊ")).toBe('"hEloU');
    expect(ipaToXsampa("ȵi")).toBe("n^i");
  });

  test("clicks", () => {
    expect(xsampaToIpa("O\\`")).toBe("ʘ");
    expect(xsampaToIpa("|\\`")).toBe("ǀ");
    expect(xsampaToIpa("!\\`")).toBe("ǃ");
    expect(xsampaToIpa("=\\`")).toBe("ǂ");
    expect(xsampaToIpa("|\\|\\`")).toBe("ǁ");
  });
});
