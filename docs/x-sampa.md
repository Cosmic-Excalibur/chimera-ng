# X-SAMPA

X-SAMPA is John C. Wells's 1995 ASCII encoding of the IPA. This file is only the notation
reference: ASCII spelling → IPA. The Chinese input mode, its UI and the tone-value handling are documented separately in the
workspace notes `docs/chinese-tone-ipa.md`.

Rules:

- Match the longest X-SAMPA unit first (`tS`, `dZ`, `` s\` `` before `t`, `d`, `s`).
- `_` joins an affricate/double articulation; it is also the prefix of diacritics. The tie bar
  itself is not written in IPA output.
- `-` separates a consonant cluster (`t-s`); it is not written in IPA output.
- Unknown characters are left as they are.

## Consonants

```text
p p    b b    t t    d d    c c    J\ ɟ   k k    g g    q q    G\ ɢ   ? ʔ   >\ ʡ
m m    F ɱ    n n    n\` ɳ   J ɲ    N ŋ    N\ ɴ
p\ ɸ   B β    f f    v v    T θ    D ð
t\` ʈ   d\` ɖ
s s    z z    S ʃ    Z ʒ    s\` ʂ   z\` ʐ   s\ ɕ   z\ ʑ
C ç    j\ ʝ   x x    G ɣ    x\ ɣ   X χ    R ʁ
X\ ħ   ?\ ʕ   h h    h\ ɦ   H\ ʜ   <\ ʢ
K ɬ    K\ ɮ   v\ ʋ   P ʋ    r\ ɹ   r\` ɻ   j j    M\ ɰ
l l    l\ ɺ   l\` ɭ   L ʎ    L\ ʟ    4 ɾ    r r    r` ɽ
B\ ʙ   R\ ʀ   H ɥ    W ʍ    w w    5 ɫ
O\ ʘ   |\ ǀ   !\ ǃ   =\ ǂ   |\|\` ǁ
b_< ɓ  d_< ɗ  J\_< ʄ  g_< ɠ  G\_< ʛ
_>  ʼ  (ejective diacritic; e.g. p_> pʼ)
```

`ȶ ȡ ȵ ȴ` are pre-1920s alveolo-palatal "curly-tail" letters; the Chinese extensions below give
their ASCII spellings.

## Vowels

```text
i i    I ɪ    e e    E ɛ    { æ    a a    A ɑ    O ɔ    o o
U ʊ    u u    y y    Y ʏ    2 ø    9 œ    & ɶ
@ ə    @\ ɘ   @\` ɚ   3 ɜ    3\ ɞ   3\` ɝ
V ʌ    6 ɐ    7 ɤ    8 ɵ    M ɯ    1 ɨ    } ʉ    Q ɒ
```

## Diacritics

```text
_N  ̼    _d  ̪    _a  ̺    _m  ̻
_+  ̟    _-  ̠    _r  ̝    _o  ̞
_t  ̤    _0  ̥    _v  ̬    _k  ̰
_h  ʰ    _n  ⁿ    _l  ˡ    _}  ̚
_w  ʷ    _O  ̹    _c  ̜
_=  ̩    _^  ̯
_j  ʲ    _G  ˠ    _e  ˠ    _?\ ˤ    _?  ˀ
_~  ̃    `   ˞
_A  ̘    _q  ̙
_X  ̆    _"  ̈
```

## Suprasegmentals

```text
:  ː      :\  ˑ      ::  ːː
"  ˈ      %   ˌ
-\ ‿
_T 5  _H 4  _M 3  _L 2  _B 1
_R 15  _F 51  _R_F 343
!  ꜜ      ^  ꜛ
<R> ↗     <F> ↘
```

## Chinese extensions

The 1995 table has no `ȶ ȡ ȴ ȵ`, `ᴀ ᴇ ᴏ`, `ɿ ʅ`, `ʮ ʯ`, or their syllabic/devoiced variants. The
Chinese mode uses `^` as the extension marker:

```text
t^ ȶ    d^ ȡ    n^ ȵ    l^ ȴ
A^ ᴀ    E^ ᴇ    O^ ᴏ
1^ ɿ    2^ ʅ
1^w ʮ   2^w ʯ
1^_= ɿ̩  2^_= ʅ̩
z_= z̩   z\`_= ʐ̩
1^_0 ɿ̥  2^_0 ʅ̥
@\` ɚ
```

- `1` and `2` without `^` remain standard X-SAMPA `ɨ` and `ø`.
- `1^`/`2^` are the apical vowels; `1^w`/`2^w` their rounded counterparts.
- `1^_=`, `2^_=`, `z_=`, ``z\`_=`` are the syllabic/fricativised transcriptions; `1^_0`/`2^_0` are
  the devoiced variants.
- `A^`/`E^`/`O^` are the small-cap "between" vowels.
- The `^` composites take precedence over a bare `^` (upstep).

When several spellings are equivalent, the converter outputs the primary one: `v\` (not `P`),
`G` (not `x\`), `_G` (not `_e`), `_j` (not `'`), `_~` (not `~`). `t_s` and `t-s` lose the
optional tie bar/separator. The alternatives still parse to the same IPA.

Chinese tone values are written `_` + value at the **end of a syllable**: `ni_25`, ``s\`2^_51``,
`)_51`. Fricative vowels (Suzhou `iᶻ`, `yᶻ`) use the CHIMERA extension `_z`: `i_z`, `y_z`.
These are extensions, not standard X-SAMPA; a bare digit is a base symbol
(`1` = ɨ, `2` = ø, `3` = ɜ, `4` = ɾ, `5` = ɫ, …), so unprefixed digits are never tones. The
standard X-SAMPA tone marks `_T/_H/_M/_L/_B/_R/_F/_R_F` remain available.

## Sources

- Wells, *Computer-coding the IPA: a proposed extension of SAMPA*:
  <http://www.phon.ucl.ac.uk/home/sampa/x-sampa.htm>
- Wells, PDF revision: <http://www.phon.ucl.ac.uk/home/sampa/ipasam-x.pdf>
- espeak-ng X-SAMPA table (cross-check):
  <https://github.com/espeak-ng/espeak-ng/blob/master/docs/phonemes/xsampa.md>
- <https://en.wikipedia.org/wiki/X-SAMPA>
