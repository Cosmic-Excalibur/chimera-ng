import { describe, expect, test } from "bun:test";
import { xsampaToIpa } from "../src/ui/xsampa.ts";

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

  test("clicks", () => {
    expect(xsampaToIpa("O\\`")).toBe("ʘ");
    expect(xsampaToIpa("|\\`")).toBe("ǀ");
    expect(xsampaToIpa("!\\`")).toBe("ǃ");
    expect(xsampaToIpa("=\\`")).toBe("ǂ");
    expect(xsampaToIpa("|\\|\\`")).toBe("ǁ");
  });
});
