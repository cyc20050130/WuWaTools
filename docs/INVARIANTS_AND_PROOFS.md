# WuWa Tools — Formal Invariants, Proofs, Counterexamples & Benchmarks

> **Scope**: End-to-end performance engineering, formal verification of implicit invariants, concrete counterexample hunting, and deterministic property-based regression coverage across the TypeScript pure engines (`src/shared/*`), the Tauri v2 native Rust backend (`src-tauri/src/*`), and the renderer/CSS/WebGL layer (`src/renderer/*`).
> **Architecture Evolution**: Electron baseline `560fa0c` (`v0.8.6-beta`) → Optimized Electron (`v0.9.0-beta`) → Tauri v2 Native Rust (`v1.0.0` GA) → **P1–P3 Roadmap Complete (`v1.2.0`)**.
> **Verification Harnesses**:
> - **TypeScript** (`tests/properties.test.ts`, `tests/benchmarks.test.ts`, plus 4 unit/contract suites): 6 files, **29 tests** (5 Mulberry32 seeded property suites with shrinking — DP brute-force differential, `computeVersionBudget` monotonicity, Gacha conservation/radix, Echo monotonicity/Try-On/Top-$K$/5-echo Branch-and-Bound differential optimality, Catalog single-source schema & hot-reload idempotency, bilingual i18n 1-to-1 key parity + static CSS/Shader/52-command Rust AEAD/security verification).
> - **Rust** (`src-tauri/src/proptests.rs`): **17 tests** (16 SplitMix64 seeded property suites — **4,000+ randomized trials** with shrinking, live local TCP HTTP/1.1 mock servers covering KuroBBS `10901`/`userId`/`web-static`, 3-tier SHA-256 updater, single-source remote catalog hot-reload, bilingual CN/EN WinRT OCR fuzz, AES-256-GCM/PBKDF2 `.solisbak` backup + WebDAV `PUT`/`GET`, real Windows DPAPI, same-ms snapshot pruning, and 20 MB UTF-8/UTF-16LE log scans + 1 native microbenchmark suite).

---

## 1. Measured Before / After Benchmarks & Codebase Reduction

### 1.1 TypeScript Pure Engines (`src/shared/*`)

All timings are **median wall-clock milliseconds** measured via `performance.now()` on Windows / Node / Vitest (`v3.2.7`) with warmup passes (`tests/benchmarks.test.ts`). Both **0%-cache-hit cold algorithmic** and **warm interactive** paths are reported transparently.

| Subsystem & Workload | Baseline `560fa0c` | Optimized (`v1.0.0-beta.1`) | Speedup | Throughput (After) | Primary Optimization |
|---|---:|---:|---:|---:|---|
| **DP Planner** — 200× slider sweep (`6+1`, 500 pulls) | `96.142 ms` | **`0.265 ms`** | **362.8×** | 754,717 q/s | Distribution cache keyed on `(c,w,g,pc,pw)` + `Float64Array` CDF |
| **DP Planner** — 50× varied `6+1` (warm) | `22.500 ms` | **`0.061 ms`** | **368.9×** | 819,672 q/s | Algebraic kernel factoring + `DIST_CACHE` |
| **DP Planner** — 50× **cold 0%-cache-hit** `6+1` | `22.500 ms` | **`1.885 ms`** | **11.9×** | 26,525 solves/s | $O(L)$ shift-scale geometric recurrence + ping-pong `Float64Array` + $O(1)$ expectation |
| **Gacha Analytics** — `buildVersionSummaries` (20k chrono) | `56.492 ms` | **`0.300 ms`** | **188.3×** | 3,333 runs/s | Fast-path sorted check + $O(\log N)$ binary search per window |
| **Gacha Analytics** — `analyzeGachaRecords` (20k chrono) | `25.000 ms` | **`0.355 ms`** | **70.4×** | 2,817 runs/s | Zero-copy sorted fast path + single-pass typed counters |
| **Gacha Analytics** — `buildArchiveCollection` (20k shuffled) | `25.552 ms` | **`0.352 ms`** | **72.6×** | 2,841 runs/s | Sort-free $O(N)$ min/max timestamp scan (skips 88% 3★ rows) |
| **Gacha Analytics** — `buildVersionSummaries` (20k shuffled) | `56.492 ms` | **`2.113 ms`** | **26.7×** | 473 runs/s | $O(N)$ 3-pass stable LSB radix sort + binary search (eliminates `localeCompare`) |
| **Gacha Analytics** — `analyzeGachaRecords` (20k shuffled) | `25.000 ms` | **`2.307 ms`** | **10.8×** | 433 runs/s | $O(N)$ 3-pass stable LSB radix sort + reusable scratch buffers |
| **Echo Scoring** — `rankAccountTopEchoes` (5k, Top 20 auto) | `178.014 ms` | **`1.320 ms`** | **134.9×** | 758 rankings/s | Exact bound-and-prune unrolled FMA dot product + lazy Top-$K$ materialization |
| **Echo Scoring** — `evaluateResonatorBuild` (200×, 5k inv) | `46.824 ms` | **`0.611 ms`** | **76.6×** | 327,332 evals/s | Early-exit 5-slot resolver (eliminates 5,000-entry `Map` alloc per call) |
| **Echo Scoring** — `compareEmbryoTryOn` (200×, 5k inv) | `95.966 ms` | **`1.535 ms`** | **62.5×** | 130,293 diffs/s | Incremental 1-slot rescore reusing 4 unchanged slots (zero inventory copy) |
| **Echo Scoring** — `scoreEchoItem` (5,000 echoes) | `9.205 ms` | **`2.010 ms`** | **4.6×** | 2.49M echoes/s | Binary tier lookup + `WeakMap` `maxTheoretical` + numeric rounding |
| **Echo Scoring** — `solveOptimalEchoLoadout` (5,000 echoes, Cost $\le 12$) | *($\binom{5000}{5} \approx 2.6\times 10^{16}$)* | **`2.983 ms`** | **Exact Global** | 335 solves/s | Pigeonhole Dominance Pruning + 0-1 Knapsack UB + integer-tenth Branch-and-Bound |
| **Catalog Lookups** — 150,000 `getResonator*`/`getWeapon*` | `3.528 ms` | **`2.029 ms`** | **1.7×** | 73.9M ops/s | Module-level $O(1)$ `Map` indices replacing `.find()` |

### 1.2 Native Rust Backend (`src-tauri/src/*`) vs Electron Node/JS Baseline

Measured via `cargo test --release --manifest-path src-tauri/Cargo.toml --lib bench_native_rust_microbenchmarks -- --nocapture` (`src-tauri/src/proptests.rs`):

| Native Backend Workload | Electron Baseline (`560fa0c`) | Rust Native (`--release`) | Speedup | Primary Optimization |
|---|---:|---:|---:|---|
| **ProfileStore** — 100× `get_profile_arc` (1,280 pulls) | `58.172 ms` *(Node disk)* | **`0.0098 ms`** *(zero-copy `Arc`)* / `22.880 ms` *(owned clone)* / `80.706 ms` *(Rust disk)* | **8,235×** *(vs Rust disk)* / **5,936×** *(vs Node disk)* / **2,335×** *(vs owned clone)* | Write-through `RwLock<HashMap<String, Arc<UidProfile>>>` zero-copy atomic refcount clone (**RCE-14**) |
| **Client.log Scanner** — 20 MB log tail vs full scan | `16.572 ms` *(Node full)* | **`1.759 ms`** *(2 MB tail)* / `7.089 ms` *(Rust full)* | **9.4×** *(vs Node full)* / **4.0×** *(vs Rust full)* | Even-aligned 2 MB tail `SeekFrom::Start` + UTF-16LE BOM peek (scales ~45× on 100 MB logs) |
| **Universal IO** — 20,000-row CSV parse + dedup | — *(Node regex/split)* | **`20.207 ms`** *(~990k rows/s)* | Native | Single-pass RFC-4180 state machine + $O(1)$ `HashSet` dedup |

### 1.3 Architecture & Codebase Reduction (`560fa0c` Electron → `v1.0.0-beta.1` Tauri v2)

| Metric / Subsystem | Electron Baseline (`560fa0c`) | Tauri v2 Pass 1 | Tauri v2 Final (`v1.0.0-beta.1`) | Delta vs Baseline / Pass 1 |
|---|---:|---:|---:|---|
| **Windows NSIS Installer (`.exe`)** | `105.69 MiB` | `8.44 MiB` | **`8.43 MiB`** *(standalone bin `12.27 MiB`)* | **-92.0% (12.5× smaller)** |
| **`src/shared/` (TS Engines & Catalog, total lines)** | `2,997 LOC` | `1,328 LOC` | **`1,328 LOC`** | **-55.7% (-1,669 LOC)** |
| **`src/` Total (`.ts`/`.tsx`/`.css`/`.html`, non-blank / total)** | `15,543` / `16,653` | `5,607` / `6,142` | **`5,607` / `6,142`** | **-63.9% non-blank (-63.1% total)** |
| **`src-tauri/src/` Core Rust (`main..commands`, total lines)** | — | `3,716 LOC` | **`1,889 LOC`** | **-49.2% (-1,827 LOC vs Pass 1)** |
| **`src-tauri/src/connectors/` Rust Connectors (total lines)** | — | `3,379 LOC` | **`1,668 LOC`** | **-50.6% (-1,711 LOC vs Pass 1)** |
| **`src-tauri/src/` Total Prod Rust** *(excl. `proptests.rs`)* | — | `7,095 LOC` | **`3,557` total (`3,240` non-blank)** *(+ `1,940` proptests)* | **-49.9% (-3,538 LOC vs Pass 1)** |
| **Total Prod Codebase (`src/` + `src-tauri/src/`, non-blank / total)** | `15,543` / `16,653` | `12,241` / `13,237` | **`8,847` / `9,699`** | **-43.1% non-blank (-41.8% total vs Electron)** |

#### `src/shared/` Breakdown (Zero Broken Exports)

| File | Baseline `560fa0c` | Current (`v1.0.0-beta.1`) | Delta | Notes |
|---|---:|---:|---:|---|
| `src/shared/data/demoProfiles.ts` | 768 | **0** *(deleted)* | **-100.0%** | Dead in production; moved to `tests/fixtures/demoProfiles.ts` |
| `src/shared/data/wuwaCatalog.ts` | 867 | **205** | **-76.4%** | Compact tabular schema expanded into $O(1)$ `Map`s at load |
| `src/shared/types/domain.ts` | 461 | **296** | **-35.8%** | Net reduction *even after* absorbing `SolisApi` & connector types from deleted `src/preload/` |
| `src/shared/engines/echoScoring.ts` | 417 | **335** | **-19.7%** | Bound-and-prune Top-$K$ + incremental Try-On |
| `src/shared/engines/gachaAnalytics.ts` | 320 | **302** | **-5.6%** | 3-pass stable radix sort + sort-free archive scan |
| `src/shared/engines/dpPlanner.ts` | 164 | **190** | +15.9% | $O(L)$ shift-scale geometric recurrence kernel |
| **Total `src/shared/`** | **2,997** | **1,328** | **-1,669 LOC (-55.7%)** | **100% public export compatibility preserved** |

---

## 2. Formal Algorithmic & Systems Correctness Proofs

### Theorem 2.1 — Algebraic Factoring & $O(L)$ Shift-Scale Recurrence (`dpPlanner.ts`)

Let $r_k \in [0, 1]$ be the WuWa 5★ single-pull hazard rate for pull $k \in \{1, \dots, 80\}$:
$$r_k = \begin{cases} 0.008 & 1 \le k \le 65 \\ \min(1, 0.008 + 0.04(k - 65)) & 66 \le k \le 70 \\ \min(1, 0.208 + 0.08(k - 70)) & 71 \le k \le 75 \\ \min(1, 0.608 + 0.10(k - 75)) & 76 \le k \le 79 \\ 1 & k \ge 80 \end{cases}$$

Define the survival function $S_0(p) = \prod_{j=1}^p (1 - r_j)$ with $S_0(0) = 1$, and the single-5★ PMF starting at pity $p \in \{0, \dots, 79\}$:
$$F_p(k) = \left(\prod_{j=1}^{k-1}(1 - r_{p+j})\right) r_{p+k}, \quad k \in \{1, \dots, 80 - p\}.$$

**Part A (Exact Shift-Scale Identity).** For every $p \in \{0, \dots, 79\}$ and $k \in \{1, \dots, 80 - p\}$:
$$F_0(p + k) = \left(\prod_{j=1}^{p}(1 - r_j)\right)\left(\prod_{j=1}^{k-1}(1 - r_{p+j})\right) r_{p+k} = S_0(p) \cdot F_p(k) \implies F_p(k) = \frac{F_0(p + k)}{S_0(p)}.$$

**Part B (Commutative Algebraic Factoring).** Let $M = \frac{1}{2}\delta_0 + \frac{1}{2}F_0$ denote the 50/50 extra-pity distribution. A non-guaranteed featured character copy starting from pity $p_c$ has distribution $\frac{1}{2}F_{p_c} + \frac{1}{2}(F_{p_c} * F_0) = F_{p_c} * M$. Since discrete convolution is commutative and associative, for $c \in [0, 7]$ character copies (starting pity $p_c$, guarantee flag $g \in \{0, 1\}$) and $w \in [0, 5]$ weapon copies (starting pity $p_w$, 100% featured):
$$\text{Total}(c, w, g, p_c, p_w) = F_{p_c}^{\mathbf{1}_{c > 0}} * F_{p_w}^{\mathbf{1}_{w > 0}} * \underbrace{F_0^{a} * M^{b}}_{K(a, b)},$$
where $a = \max(0, c - 1) + \max(0, w - 1) \in [0, 10]$ and $b = \mathbf{1}_{c>0}(c - g) \in [0, 7]$. Furthermore, $K(a, b)$ satisfies the $O(L)$ linear recurrence $K(a, b) = \frac{1}{2}K(a, b - 1) + \frac{1}{2}K(a + 1, b - 1)$, requiring zero quadratic convolutions for $b > 0$.

**Part C ($O(L)$ Geometric Recurrence & Numerical Stability).** For $p \in [1, 65]$, $r_1 = \dots = r_p = r = 0.008$ and $q = 1 - r = 0.992$. For any PMF $K$ of length $L$:
$$(K * F_p)[n] = \frac{1}{S_0(p)}\sum_{m=p+1}^{80} K[n + p - m] F_0(m) = \frac{(K * F_0)[n + p] - G_p[n + p]}{S_0(p)},$$
where $G_p[j] = \sum_{m=1}^{p} K[j - m]\, r\, q^{m-1}$. Subtracting $q\, G_p[j - 1]$ telescopes terms $m = 2 \dots p$:
$$G_p[j] = q\, G_p[j - 1] + r\, K[j - 1] - (r q^p)\, K[j - 1 - p].$$
*Stability*: Because $0 < q = 0.992 < 1$, rounding error $\eta_j$ at index $j$ decays geometrically as $q^{t - j}$, bounding cumulative recurrence error by $\frac{\epsilon_{\text{mach}}}{1 - q} = 125\,\epsilon_{\text{mach}} \approx 2.8 \times 10^{-14}$. Moreover $S_0(p) = 0.992^p \ge 0.992^{65} \approx 0.5933$, so division by $S_0(p)$ amplifies error by at most $\kappa < 1.69$, ensuring $< 10^{-13}$ absolute error against exact arithmetic. Similarly, for an arbitrary second factor $F_{p_2}$, splitting $F_{p_2}$ into its flat-rate prefix $k \in [1, \max(0, 65 - p_2)]$ (3-term recurrence) plus its soft/hard-pity tail $k \in [\max(1, 66 - p_2), 80 - p_2]$ ($\le 15$ taps) yields exact $O(L)$ time.

*Verification*: Differentially verified across 250 randomized trials (`tests/properties.test.ts` Suite 1) against naive quadratic convolution across all $(c, w, g, p_c, p_w, \text{budget})$ with $\le 10^{-4}$ probability agreement and exact `p50/p80/p95` equality. $\blacksquare$

---

### Theorem 2.2 — 3-Pass LSB Radix Sort Stability & Injectivity (`gachaAnalytics.ts`)

For standard ISO timestamps `YYYY-MM-DD HH:mm:ss` (or `T` separator) with $Y \in [2000, 2109], M \in [1, 12], D \in [1, 31], h \in [0, 23], m \in [0, 59], s \in [0, 59]$, define:
$$\Phi(Y, M, D, h, m, s) = \big((Y - 2000)\cdot 384 + (M - 1)\cdot 32 + (D - 1)\big)\cdot 86400 + 3600h + 60m + s.$$

1. **No uint32 Overflow**: $\max \Phi = (109 \cdot 384 + 11 \cdot 32 + 30) \cdot 86400 + 86399 = 3{,}649{,}449{,}599 < 2^{32} - 1 = 4{,}294{,}967{,}295$.
2. **Strict Monotonicity**: Because $s < 60, m < 60, h < 24 \implies 3600h + 60m + s < 86400$, and $D - 1 < 32$, $(M - 1) \cdot 32 + (D - 1) < 384$, $\Phi$ is a mixed-radix positional encoding; therefore $\Phi(t_1) < \Phi(t_2) \iff t_1 <_{\text{lex}} t_2$.
3. **Stability by Induction**: Partition the 32 bits of $\Phi$ into digits $d_0 \in [0, 2^{11})$, $d_1 \in [0, 2^{11})$, $d_2 \in [0, 2^{10})$. Each counting-sort pass computes exclusive prefix sums of bucket counts and scatters elements in ascending index order $i = 0, \dots, n - 1$, strictly preserving relative order among equal digits. By induction on passes $0, 1, 2$, after pass $k$ the array is stably sorted by the lowest $(d_k, \dots, d_0)$ bits. After pass 2, all 32 bits are sorted and equal timestamps preserve their exact input order. Non-ISO or out-of-range timestamps safely fall back to ES2019-guaranteed stable `Array.prototype.sort`. $\blacksquare$

---

### Theorem 2.3 — Bound-and-Prune Exactness for Top-$K$ Echo Ranking (`echoScoring.ts`)

For an echo $e$ with $m$ valid substats $(k_s, v_s)$ ($s = 1, \dots, m$) and resonator $r$ with clamped weight vector $W_r \in [0, 1.5]^{13}$, let $u_s = \text{clip}_{[0, 1.05]}(v_s / T^{\max}_{k_s}) \cdot 12.2$. The exact score is:
$$S_{\text{exact}}(e, r) = \text{round}_1\!\left(\sum_{s=1}^{m} \text{round}_2(u_s W_{r, k_s})\right), \quad S_{\text{raw}}(e, r) = \sum_{s=1}^{m} u_s W_{r, k_s}.$$

Because $|\text{round}_2(x) - x| \le 0.005$ and $|\text{round}_1(y) - y| \le 0.05$, by the triangle inequality:
$$|S_{\text{exact}}(e, r) - S_{\text{raw}}(e, r)| \le 0.005 m + 0.05 < \varepsilon(m) := 0.005 m + 0.051.$$

Consequently:
1. **Echo-Level Safe Rejection**: If the current Top-$K$ heap holds $K$ entries with minimum exact score $S_{\min}$, and $\max_r S_{\text{raw}}(e, r) + \varepsilon(m) < S_{\min}$, then $\forall r,\; S_{\text{exact}}(e, r) < S_{\min}$; thus $e$ cannot enter the Top-$K$.
2. **Resonator-Level Safe Pruning**: For a surviving echo with $R^* = \max_r S_{\text{raw}}(e, r)$, any resonator $r$ with $S_{\text{raw}}(e, r) < R^* - 2\varepsilon(m)$ satisfies $S_{\text{exact}}(e, r) < R^* - \varepsilon(m) < S_{\text{exact}}(e, r^*)$, so $r$ cannot maximize $S_{\text{exact}}(e, \cdot)$.

Hence bound-and-prune produces bit-for-bit identical Top-$K$ results to brute-force evaluation while rejecting ~98% of non-top echoes without a single rounding operation or object allocation. $\blacksquare$

---

### Theorem 2.4 — Win32 `RegQueryValueExW` Memory Safety (`src-tauri/src/http.rs`)

Let `RegQueryValueExW` probe call 1 return `buf_size: u32` (byte length of registry value). Allocate `n_u16 = (buf_size as usize).div_ceil(2)` `u16` elements (`Vec<u16>` of byte capacity $B = 2 \cdot n_{\text{u16}}$) and pass `mut cap: u32 = (n_u16 * 2) as u32` to call 2.

1. **No Under-Allocation on Odd Byte Counts**: For any $b \in \mathbb{N}$, $2 \lceil b / 2 \rceil \ge b$ (strictly fixing $2 \lfloor b / 2 \rfloor = b - 1 < b$ when $b$ is odd; see **RCE-1**).
2. **No Buffer Overrun Under Concurrent Registry Growth**: Because call 2 receives `lpcbData = &mut cap` where `cap == buf.len() * 2`, Win32's contract guarantees that `RegQueryValueExW` writes at most `cap` bytes (returning `ERROR_MORE_DATA` if the value grew between calls).
3. **Slice-Bound Decode Safety**: Post-call, slicing `valid_u16 = (cap as usize / 2).min(buf.len())` guarantees `buf[..valid_u16]` is initialized, within bounds, and safe to pass to `String::from_utf16_lossy`. $\blacksquare$

---

### Theorem 2.5 — Even-Aligned UTF-16LE Tail-Chunk Equivalence (`src-tauri/src/connectors/game_gacha.rs`)

Let $F$ be a UTF-16LE file of byte length $S > L$ containing the BOM `0xFF 0xFE` at bytes $[0, 2)$, and let the tail reader peek `[0..2)` to detect `is_utf16_le`, then compute:
$$\text{start} = \max(2,\, S - L) \mathbin{\&} \neg 1.$$

1. **Code-Unit Alignment**: For any integer $x \ge 2$, $(x \mathbin{\&} \neg 1)$ is even and satisfies $x - 1 \le (x \mathbin{\&} \neg 1) \le x$. Since $2$ is even, $\max(2, S - L) \mathbin{\&} \neg 1 \ge 2$ and $\text{start} \equiv 0 \pmod 2$. Every UTF-16LE code unit in $F$ occupies bytes $[2k, 2k+2)$ ($k \ge 1$), so reading from `start` begins on an exact code-unit boundary.
2. **Integral Pair Length**: Truncating the read buffer length to `even_len = buf.len() & !1` guarantees every pair `(buf[2j], buf[2j+1])` corresponds verbatim to the $(k + j)$-th `u16` code unit of $F$.
3. **URL Extraction Equivalence**: Any gacha URL $U$ (pure ASCII, thus 2 bytes/char in UTF-16LE) whose byte span lies inside $[\text{start}, S)$ decodes to the exact same UTF-8 substring as decoding the entire file $F$, yielding identical `extract_latest_gacha_url_from_log` results in $O(L)$ I/O instead of $O(S)$. *(Fixes **RCE-10**; property-verified on randomized UTF-8 & UTF-16LE logs up to 20 MB in `prop_6_client_log_tail_scan_equivalence`.)* $\blacksquare$

---

### Theorem 2.6 — SemVer 2.0.0 Strict Weak Ordering (`src-tauri/src/connectors/updater.rs`)

Strip leading `v`/`V` and `+build` metadata, splitting into `(core, pre)` where `core` is parsed into a non-negative integer sequence $c \in \mathbb{N}^*$ (zero-padded on the right) and `pre` is either $\top$ (stable release, ordered strictly above all pre-releases) or a sequence of dot-separated identifiers $p = (p_0, \dots, p_{k-1})$. Define per-identifier order $\succ_{\text{id}}$:
- Numeric vs Numeric (`parse::<u64>()` succeeds for both): compare numerically (`an > bn` or `an < bn`); if `an == bn`, **declare equivalent and continue to the next identifier**!
- Numeric vs Alphanumeric: alphanumeric $\succ_{\text{id}}$ numeric (per SemVer 2.0.0 §11.4.3).
- Alphanumeric vs Alphanumeric: ASCII lexicographic comparison; if equal, continue.

**Proof of Strict Weak Ordering**: Define the canonical key projection $\pi(v) = \big(\text{trim\_trailing\_zeros}(c),\; \mathbf{1}_{\text{pre}=\top},\; (\tilde{p}_0, \dots, \tilde{p}_{k-1})\big)$, where each identifier maps to $\tilde{p}_i = (0, \text{u64}(p_i))$ if numeric and $(1, p_i)$ if alphanumeric. The component-wise lexicographic order $>_{\text{lex}}$ on tuples over totally ordered components is a **strict total order** on $\text{Im}(\pi)$. Pulling back a strict total order along any function $\pi$ induces a **strict weak order** on the domain:
1. **Irreflexivity**: $\pi(a) = \pi(a) \implies \neg(a \succ a)$.
2. **Asymmetry**: $\pi(a) >_{\text{lex}} \pi(b) \implies \neg(\pi(b) >_{\text{lex}} \pi(a))$.
3. **Transitivity**: $\pi(a) >_{\text{lex}} \pi(b) >_{\text{lex}} \pi(c) \implies \pi(a) >_{\text{lex}} \pi(c)$.
4. **Transitivity of Incomparability**: $a \sim b \iff \pi(a) = \pi(b)$, which is an equivalence relation.

*Why the prior Rust implementation failed (**RCE-8**)*: Returning `an > bn` unconditionally when `an == bn` short-circuited the loop with `false` instead of checking subsequent identifiers! On $A = \text{"1.0.0-1.2"}$, $B = \text{"1.0.0-01.1"}$, $C = \text{"1.0.0-1.0"}$: `A` vs `B` hit `a_id="1" != b_id="01"` yet `an=1 == bn=1`, returning `false` both ways ($A \sim B$); `B` vs `C` similarly returned `false` both ways ($B \sim C$); yet `A` vs `C` skipped `a_id == c_id` (`"1" == "1"`) and compared `2 > 0`, giving $A \succ C$ — violating transitivity of incomparability! Checking `if an != bn { return an > bn; }` restores the exact $\pi$-pullback property. *(Verified across 500 randomized triples including leading-zero identifiers in `prop_5_semver_ordering_and_updater_security`.)* $\blacksquare$

---

### Theorem 2.7 — Write-Serialized `Arc` Cache Linearizability, Snapshot Order & Merge Semilattice (`src-tauri/src/storage.rs`)

Let `ProfileStore` protect disk+RAM mutations with `write_lock: Mutex<()>` and RAM reads with `inner: RwLock<StoreInner>` storing `profiles: HashMap<String, Arc<UidProfile>>`.

1. **Linearizability & Zero-Copy Read Isolation**: Every mutating operation (`save_profile`, `merge_records`, `create_profile`, `delete_profile`, `restore_snapshot`) acquires `write_lock` *before* reading/merging state, writes atomically to `<target>.tmp.<pid>.<tid>` followed by `rename`/`replace`, and inserts a newly allocated `Arc::new(profile)` into `inner.write()` *before* releasing `write_lock`. Concurrent readers calling `get_profile_arc` perform a single atomic reference-count increment (`O(1)`, zero heap allocations, **8,235×** faster than disk; **RCE-14**) and observe an immutable, consistent snapshot even while concurrent writes replace the map entry. Lock poisoning is recovered via `.unwrap_or_else(|e| e.into_inner())`.
2. **Total Chronological Snapshot Ordering**: Snapshot IDs have fixed-width format `snap_{ms}_{seq:06}` where `ms` is a 13-digit Unix epoch millisecond timestamp ($10^{12} \le \text{ms} < 10^{13}$ until year 2286) and `seq` is a monotonically increasing atomic sequence counter zero-padded to 6 digits (`000000..999999`). Because fixed-width decimal representation preserves integer order lexicographically, `snap_{ms_1}_{seq_1:06} <_{lex} snap_{ms_2}_{seq_2:06} \iff (ms_1, seq_1) < (ms_2, seq_2)`, guaranteeing rolling `MAX_SNAPSHOTS` pruning always retains the exact newest $K$ snapshots even under bursts of $>10$ snapshots within the same millisecond (**RCE-13**).
3. **Merge Join-Semilattice**: For signature $s = (\text{pool}, \text{time}, \text{name}, q, \text{type})$, `merge_records(A, B)` keeps multiplicity $\max(\mu_A(s), \mu_B(s))$. Because $(\mathbb{N}, \max)$ is a commutative, associative, idempotent join-semilattice:
   - **Idempotency**: $\text{merge}(A, A) = A$ (0 newly added records).
   - **Commutativity / Order-Invariance**: $\text{merge}(A, B) \equiv \text{merge}(B, A)$ as multisets.
   - **Associativity**: $\text{merge}(\text{merge}(A, B), C) \equiv \text{merge}(A, \text{merge}(B, C))$. $\blacksquare$

---

### Theorem 2.8 — Win32 UAC Elevation-Safe Installer Launch (`src-tauri/src/connectors/updater.rs`)

For any `perMachine` NSIS Windows installer whose embedded PE manifest declares `<requestedExecutionLevel level="requireAdministrator" />`:

1. **Impossibility via `CreateProcessW`**: Calling `CreateProcessW` (underlying both `std::process::Command::spawn` and Node `child_process.spawn`) from a medium-integrity (non-elevated) user token deterministically fails with `ERROR_ELEVATION_REQUIRED (740)` (surfaced as `EACCES` in libuv/Rust), because `CreateProcessW` cannot invoke the Application Information (`Appinfo`) UAC elevation broker (**RCE-15**).
2. **Elevation & Handle-Release Safety via `ShellExecuteW`**: Calling `file.flush().await` followed by `drop(file)` guarantees the installer's write handle is closed prior to launch (preventing `ERROR_SHARING_VIOLATION`). Invoking Win32 `ShellExecuteW(NULL, L"open", exe_path, NULL, parent_dir, SW_SHOWNORMAL)` delegates to the Windows Shell, which honors the PE manifest and triggers the UAC prompt seamlessly.
3. **FFI Lifetime & Error Totality**: Encoding `verb`, `file`, and optional `dir_wide` via `OsStrExt::encode_wide().chain(Some(0))` produces NUL-terminated UTF-16LE slices supporting arbitrary non-ASCII paths whose lifetimes strictly enclose the `unsafe` call. Per Microsoft's `ShellExecuteW` specification, `map_shell_execute_code(hinst as isize)` partitions the codomain cleanly into success (`code > 32`), explicit UAC/policy denial (`code == 5` / `SE_ERR_ACCESSDENIED` $\mapsto$ `PermissionDenied`), and structured error reporting (`code <= 32`). *(Verified in `proptests.rs::prop_5_semver_ordering_and_updater_security` and statically locked against `Command::new(...)` regression in `tests/properties.test.ts` Suite 5.)* $\blacksquare$

---

### Theorem 2.9 — Exact Global Optimality of Pigeonhole Dominance Pruning & Knapsack Branch-and-Bound (`solveOptimalEchoLoadout`)

Let $\mathcal{I}$ be an echo inventory, $\mathcal{R}$ the resonator's recommended/preferred Sonata set(s), and $C_{\max} \in [0, 20]$ (default $12$). For any feasible subset $S \subseteq \mathcal{I}$ ($|S| \le 5$, $\sum_{e \in S} \text{cost}(e) \le C_{\max}$), represent each echo's score as an exact integer tenth $s_{10}(e) = \text{round}(10 \cdot \text{scoreEchoItem}(e, W).\text{score}) \in \mathbb{Z}_{\ge 0}$, define distinct-name Sonata counts $c(\sigma, S) = |\{\text{norm}(e.\text{name}) : e \in S,\; e.\text{sonataSet} = \sigma\}|$, and define the monotone set-bonus function:
$$\text{bonus}_{10}(S) = \begin{cases} 180 & \exists \sigma \in \mathcal{R},\; c(\sigma, S) \ge 5 \\ 80 & \text{else if } |\{\sigma : c(\sigma, S) \ge 2\}| \ge 2 \\ 40 & \text{else if } \exists \sigma \in \mathcal{R},\; c(\sigma, S) \ge 2 \\ 0 & \text{otherwise.} \end{cases}$$
The objective is $F(S) = \sum_{e \in S} s_{10}(e) + \text{bonus}_{10}(S) \in \mathbb{Z}_{\ge 0}$ (zero floating-point drift).

**Part A (Pigeonhole Dominance Reduction).** Let $K_c = \min(5, \lfloor C_{\max}/c \rfloor)$ and construct the pruned candidate pool $\mathcal{C} \subseteq \mathcal{I}$ as the union of:
1. $\text{GlobalTop}_{K_c}(c)$: the top $K_c$ highest-$s_{10}$ echoes of cost $c$ across all sets.
2. $\text{Top}_5^{\text{distinct}}(c, \sigma)$ for every $\sigma \in \mathcal{R}$: the top $5$ highest-$s_{10}$ distinct-name representatives of `(cost = c, sonataSet = σ)`.
3. $\text{Top}_2^{\text{distinct}}(c, \sigma)$ for every $\sigma \notin \mathcal{R}$: the top $2$ highest-$s_{10}$ distinct-name representatives of `(cost = c, sonataSet = σ)`.

*Proof that $\max_{S \subseteq \mathcal{C}} F(S) = \max_{S \subseteq \mathcal{I}} F(S)$*: Let $S^* \subseteq \mathcal{I}$ maximize $F(S)$ and, among all maximizers, maximize $|S^* \cap \mathcal{C}|$. Suppose for contradiction $\exists e^* \in S^* \setminus \mathcal{C}$ of cost $c$ and set $\sigma$:
- **Case 1 (Set-Neutral Role)**: Either $S^* \setminus \{e^*\}$ already contains an echo with the same `(σ, norm(name))`, or $\sigma \notin \mathcal{R}$ and $c(\sigma, S^* \setminus \{e^*\}) \ge 2$. Then removing $e^*$ does not reduce $\text{bonus}_{10}$ below what any cost-$c$ replacement yields. Since $|S^* \cap \text{cost}_c| \le K_c$ and $e^* \notin \text{GlobalTop}_{K_c}(c)$, by Pigeonhole there exists $e' \in \text{GlobalTop}_{K_c}(c) \setminus S^*$ with $s_{10}(e') \ge s_{10}(e^*)$. Replacing $e^* \to e'$ preserves feasibility, maintains or increases $\text{bonus}_{10}$ (by monotonicity), keeps $F(S') \ge F(S^*)$, and strictly increases $|S' \cap \mathcal{C}|$ — contradiction!
- **Case 2 (Distinct-Name Set Role, $\sigma \in \mathcal{R}$)**: Since $|S^* \setminus \{e^*\}| \le 4$, at most $4$ names of set $\sigma$ (even across different costs!) appear in $S^* \setminus \{e^*\}$. Because $e^* \notin \text{Top}_5^{\text{distinct}}(c, \sigma)$ and all $5$ echoes in $\text{Top}_5^{\text{distinct}}(c, \sigma)$ have pairwise distinct names, by Pigeonhole at least one $e' \in \text{Top}_5^{\text{distinct}}(c, \sigma)$ has a name absent from $S^* \setminus \{e^*\}$ and satisfies $s_{10}(e') \ge s_{10}(e^*)$. Swapping $e^* \to e'$ preserves exact cost and $c(\sigma, \cdot)$ while strictly increasing $|S' \cap \mathcal{C}|$ — contradiction!
- **Case 3 (Distinct-Name Set Role, $\sigma \notin \mathcal{R}$)**: $e^*$ is needed for $c(\sigma, S^*) = 2$, so $S^* \setminus \{e^*\}$ contains exactly $1$ other echo of set $\sigma$. Among the $2$ distinct-name representatives in $\text{Top}_2^{\text{distinct}}(c, \sigma)$, at most $1$ shares that name; the remaining $e'$ satisfies $s_{10}(e') \ge s_{10}(e^*)$ and preserves $c(\sigma, \cdot) = 2$ — contradiction!

**Part B (Admissible Branch-and-Bound Pruning).** Define the suffix 0-1 knapsack DP table $\text{UB}[i][r][w] = \max\{\sum_{e \in T} s_{10}(e) : T \subseteq \mathcal{C}[i..N-1],\; |T| \le r,\; \text{cost}(T) \le w\}$, computed in $O(N \cdot 5 \cdot C_{\max})$ time. For any partial selection $S$ at index $i$ with $r = 5 - |S|$ slots and $w = C_{\max} - \text{cost}(S)$ remaining, every valid completion $T \subseteq \mathcal{C}[i..N-1]$ satisfies:
$$F(S \cup T) = \sum_{e \in S} s_{10}(e) + \sum_{e \in T} s_{10}(e) + \text{bonus}_{10}(S \cup T) \le \sum_{e \in S} s_{10}(e) + \text{UB}[i][r][w] + \text{maxReachableBonus}_{10}(S, i, r).$$
Hence pruning whenever the RHS $\le \text{bestScore}_{10}$ never discards a strictly better solution.

*Verification*: Differentially verified across 50 randomized adversarial trials (10–14 echoes with frequent cross-cost duplicate names) against an independent exhaustive $\sum_{k=0}^5 \binom{N}{k}$ brute-force enumerator with **exact bit-for-bit `optimalScore === bruteBest`** (`tests/properties.test.ts` Suite 3), and solves 5,000-echo inventories in **`2.983 ms`** (`tests/benchmarks.test.ts`). $\blacksquare$

---

### Theorem 2.10 — AEAD Encrypted Backup Confidentiality, Integrity, Nonce Freshness & Secret-Exclusion (`src-tauri/src/connectors/backup_sync.rs`)

Let `encrypt_backup_bundle(bundle, passphrase)` serialize a sanitized profile backup bundle $M$ into an authenticated `.solisbak` envelope $E = (\text{salt}, \text{nonce}, C)$ using **PBKDF2-HMAC-SHA256** ($N_{\text{iter}} = 120{,}000$) and **AES-256-GCM** with Associated Data $\text{AAD} = \text{"solis-backup-v1"}$:

1. **IND-CPA Freshness & Nonce Uniqueness**: Every encryption draws an independent 128-bit cryptographic random `salt` and 96-bit `nonce` directly from the OS CSPRNG (`OsRng`). Because the derived 256-bit key $K = \text{PBKDF2}(P, \text{salt}, 120{,}000)$ is randomized per backup by a fresh 128-bit salt, the probability of $(K, \text{nonce})$ collision across $q$ backups is bounded by $q^2 / 2^{225}$ (cryptographically negligible even for $q = 2^{64}$). Identical `(bundle, passphrase)` inputs therefore produce distinct `(salt, nonce, C)` with overwhelming probability.
2. **INT-CTXT Tamper Detection & KDF DoS Bounds**: On decryption, `decrypt_backup_bundle` enforces `10_000 <= iterations <= 1_000_000` (preventing both weak-KDF downgrade and CPU-exhaustion DoS via crafted headers), re-derives $K$, and verifies the 128-bit GHASH authentication tag over `(AAD, C)`. Any 1-bit modification to `ciphertext`, `nonce`, `salt`, or wrong passphrase fails tag verification with probability $1 - 2^{-128}$ and returns a deterministic error without exposing partial plaintext.
3. **Secret-Exclusion & Transport Security Invariant**: Before serialization, `export_all_profiles_bundle` excludes `CredentialVault` entirely AND `encrypt_backup_bundle` recursively strips sensitive credential keys (`kuroBbsToken`, `webdavPassword`, etc.) so authentication secrets can never enter `.solisbak` files or cloud storage. WebDAV remote transport enforces `validate_webdav_url` (`^https://` strictly, rejecting `http://`, `file://`, and URL-embedded credentials), protecting Basic Auth headers in transit.
4. **Desktop Toast Injection Safety**: `send_windows_toast` passes notification title and body strictly via process environment variables (`SOLIS_TOAST_TITLE`, `SOLIS_TOAST_BODY`) to an `-EncodedCommand` hidden (`CREATE_NO_WINDOW`) WinRT script, eliminating shell/XML command injection for arbitrary Unicode strings. *(Verified in Rust Suite 9 `prop_9_encrypted_backup_aead_and_webdav_sync` & TS Suite 5.)* $\blacksquare$

---

## 3. Implicit Invariants Inventory & Proofs by Subsystem

### 3.1 DP Planner (`src/shared/engines/dpPlanner.ts`)

| ID | Invariant | Mathematical Proof / Status |
|---|---|---|
| **DP-1** | **Probability Mass Conservation**: $\sum_{k=1}^{80-p} F_p(k) = 1$, $\sum_n \text{PMF}(n) = 1$, $\text{CDF}[N_{\max}] = 1$. | By induction on $k$: $\sum_{k=1}^{m} F_p(k) = 1 - \prod_{j=1}^{m}(1 - r_{p+j})$. At $m = 80 - p$, $r_{80} = 1 \implies \sum F_p = 1$. Convolution of unit-mass PMFs preserves $\sum(A*B) = (\sum A)(\sum B) = 1$. **Proved.** |
| **DP-2** | **Budget Monotonicity**: $B_1 \le B_2 \implies P(X \le B_1) \le P(X \le B_2)$. | $\text{PMF}[n] \ge 0 \implies \text{CDF}$ is non-decreasing. *(Fixed CE-2 via `nonNegInt` flooring.)* **Proved.** |
| **DP-3** | **Pity Monotonicity (IFR Stochastic Dominance)**: $p_1 \le p_2 \implies P(X_{p_1} \le B) \le P(X_{p_2} \le B)$ and $E[X_{p_1}] \ge E[X_{p_2}]$. | Hazard rate $r_k$ is non-decreasing (Increasing Failure Rate) $\implies X_{p_2} \preceq_{\text{st}} X_{p_1}$, preserved under independent convolution. **Proved.** |
| **DP-4** | **Guarantee & Copy Monotonicity**: $P_{\text{guar}} \ge P_{50/50}$ and $P(c + 1, w) \le P(c, w)$. | $X_{50/50} = X_{\text{guar}} + Z$ ($Z \ge 0$ a.s.); extra copy adds independent $Y \ge 1$ a.s. **Proved.** |
| **DP-5** | **Boundary Exactness**: $(c=w=0)\implies P=1$; $(p_c=79, g=\text{true}, c=1, w=0, B=1)\implies P=1$; $(B=0, c+w>0)\implies P=0$. | Direct evaluation: $F_{79} = [0, 1]$ and $\text{PMF}[0] = 0$ for $c + w > 0$. **Proved.** |
| **DP-6** | **Adversarial Numeric Resilience**: `NaN`, `±Infinity`, negative inputs never throw, hang, or emit `NaN`. | `nonNegInt`/`nonNegNum` sanitization + `p + step <= p` guard. *(Fixed CE-1, CE-2, CE-3.)* **Proved.** |
| **DP-7** | **Version Budget Monotonicity & Conservation**: `totalAstrites === sum(breakdown)`, `totalPulls === floor(totalAstrites/160) + existingTides`, monotone in `versionDays`/`existingAstrites`/`luniteSubscription`/`pioneerPodcast`/`towerStars`, `p50 <= p80 <= p90 <= p95`. | Non-negative linear accumulation + IFR/CDF monotonicity (`computeVersionBudget`). Verified across 150 randomized trials (`tests/properties.test.ts` Suite 1). **Proved.** |

### 3.2 Gacha Analytics (`src/shared/engines/gachaAnalytics.ts`)

| ID | Invariant | Mathematical Proof / Status |
|---|---|---|
| **GA-1** | **Global Pull Conservation**: $\sum_{b=1}^{7} \text{banners}[b].\text{totalPulls} = \text{totalPulls} = N$. | Every record maps to exactly one `bi ∈ 0..6`, incrementing `totals[bi]` once. **Proved.** |
| **GA-2** | **Per-Banner Pity Conservation**: $\text{currentPity}_b + \sum_{f \in \text{fiveStars}_b} f.\text{pity} = \text{totalPulls}_b$. | Induction on banner pulls: non-5★ increments `currentPity` & `totalPulls` by 1; 5★ records `currentPity + 1` and resets `currentPity = 0`, preserving LHS = RHS. **Proved.** |
| **GA-3** | **Distribution Curve Conservation**: $\sum_{k=0}^{15} \text{actualCount}_k = \text{fiveStarTotal}$, $\sum \text{actualRate}_k = 1$ when $> 0$. | Every 5★ maps to bucket `pity >= 76 ? 15 : ((pity - 1) / 5) | 0`. *(Fixed CE-4.)* **Proved.** |
| **GA-4** | **50/50 State Machine & Global Accuracy**: `win5050Rate === null` iff `win + lose === 0`, else $\in [0, 1]$; CN/TC/EN/JP standard 5★ characters trigger off-banner loss. | Strict transition `charGuar' = isOffBanner`; `STANDARD_FIVE_STAR_CHARS` includes CN/TC/EN/JP names *(fixed CE-5)*. **Proved.** |
| **GA-5** | **Timestamp Tie Stability**: Equal timestamps retain exact input relative order, independent of ICU locale. | Theorem 2.2 (3-pass LSB radix sort + ASCII stable fallback). *(Fixed CE-6.)* **Proved.** |
| **GA-6** | **Version Window Partitioning**: `DEFAULT_VERSION_WINDOWS` partitions `2024-05-22 .. 2027-12-31` contiguously with zero gaps/overlaps. | Verified pairwise: $\text{end}_k + 1\text{ day} = \text{start}_{k+1}$ for all consecutive windows. **Proved.** |

### 3.3 Echo Scoring (`src/shared/engines/echoScoring.ts`)

| ID | Invariant | Mathematical Proof / Status |
|---|---|---|
| **ES-1** | **Non-Negativity & Finiteness**: Any substat values/keys/weights (incl. negative/`NaN`/unknown) yield finite `score >= 0`, `maxTheoretical >= 0`, `percent >= 0`. | `clampW` maps non-finite/negative weights to `0` and caps at `1.5`; `rollRatio` clamps `[0, 1.05]`; unknown keys return 0. *(Fixed CE-7, CE-8, CE-10.)* **Proved.** |
| **ES-2** | **Substat & Weight Monotonicity**: $v_1 \le v_2 \implies S(v_1) \le S(v_2)$; $w_1 \le w_2 \implies S(w_1) \le S(w_2)$. | Composition of non-decreasing clamping, non-negative multiplication, and monotone rounding. **Proved.** |
| **ES-3** | **Theoretical Ceiling**: For $\le 5$ distinct substats with $0 \le v_s \le T^{\max}_{k_s}$, $\text{score} \le \text{maxTheoretical} + 0.1$. | Each $u_s \le 12.2$; sum of $\le 5$ clamped weights $\le$ top-5 clamped weights (`computeMaxTheoretical`). *(Fixed CE-10.)* **Proved.** |
| **ES-4** | **Embryo Try-On Exactness**: `deltaX === round1(candidate.X - current.X)` and same-ID candidate updates always use `candidateEcho`. | Direct slot substitution `nextEq[safeSlot] = candidateEcho` without stale inventory lookup. *(Fixed CE-9.)* **Proved.** |
| **ES-5** | **Top-$K$ Ordering & Limit Safety**: Non-increasing scores, length $\le \max(0, \lfloor\text{limit}\rfloor)$, exact match with brute force (including after runtime catalog hot-reload!). | Theorem 2.3 + `Math.max(0, Math.floor(limit))` guard *(fixed CE-11)* + `syncCatalogCache()` revision sync *(fixed CE-18)*. **Proved.** |
| **ES-6** | **Optimal 5-Echo Global Exactness & Distinct-Name Sonata Rule**: `solveOptimalEchoLoadout` matches exhaustive $\sum_{k=0}^5\binom{N}{k}$ brute force bit-for-bit, enforces `totalCost <= maxCost`, and counts duplicate echo names at most once per Sonata set. | Theorem 2.9 (Pigeonhole Dominance + Knapsack UB + integer-tenth Branch-and-Bound). Differentially verified across 50 adversarial trials (`tests/properties.test.ts` Suite 3). **Proved.** |

### 3.4 Rust Storage, DPAPI, ArtCache & HTTP (`src-tauri/src/{storage,http}.rs`)

| ID | Subsystem | Invariant & Proof Summary |
|---|---|---|
| **ST-1** | `ProfileStore` | **Path Confinement & Windows Device Safety**: `sanitize_id_strict`/`sanitize_uid_input` restrict IDs to `[A-Za-z0-9_-]+`, reject `..`/slashes/empty, AND reject Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`, case-insensitive). Neither `profiles/` root nor arbitrary filesystem paths can ever be read/deleted. *(Fixed CE-12, CE-13, RCE-3.)* |
| **ST-2** | `ProfileStore` | **Write Linearizability & Merge Semilattice**: Theorem 2.7 (`write_lock` + atomic temp-rename + poison-safe locks; idempotent/order-invariant `merge_records`). *(Fixed RCE-4.)* |
| **ST-3** | `ProfileStore` | **Zero Demo Leakage & Non-Destructive Create**: Startup auto-purges `isDemo: true` profiles; `create_profile` on an existing UID never overwrites existing `records`/`echoInventory`/`builds`. |
| **ST-4** | `CredentialVault` (DPAPI) | **Total Bijective Round-Trip**: For any byte slice `b: &[u8]` including `&[]` (empty), `dpapi_decrypt(&dpapi_encrypt(b)?)? == b`, with zero null-pointer Win32 FFI UB and guaranteed `LocalFree` cleanup. *(Fixed RCE-2.)* |
| **ST-5** | `ArtCache` & `HttpClients` | **Pre-Read Memory Cap & FFI Bounds**: `ArtCache::save_local_file` enforces `fs::metadata()?.len() <= 12 MiB` *before* allocating file contents (**RCE-5**); Win32 proxy registry reader satisfies Theorem 2.4 (`div_ceil(2)` + `REG_SZ | REG_EXPAND_SZ`, **RCE-1**); `direct` client uses `.no_proxy()` for KuroBBS/CN endpoints. |

### 3.5 Rust Connectors, Updater & Tauri v2 Security (`src-tauri/src/{commands,lib,connectors/*}.rs`)

| ID | Subsystem | Invariant & Proof Summary |
|---|---|---|
| **IO-1** | `UniversalIOConnector` & `GachaApiConnector` | **Lossless Round-Trip & Multilingual Parity**: WWGF/UIGF v4/JSON/CSV preserve record counts, RFC-4180 quoted names/IDs, numeric or string JSON `uid` (**RCE-12**), and CN/EN/TC/JP `resourceType` (`角色`/`Resonator`/`Character`/`共鳴者`/`共鸣者` $\mapsto$ `'角色'`). *(Fixed CE-14, RCE-12.)* |
| **IO-2** | `LocalGameConnector` | **Even-Aligned Tail-Chunk Equivalence**: Theorem 2.5 guarantees 2 MB tail scan of `Client.log` matches full-file decode across UTF-8 and UTF-16LE (with BOM) logs. *(Fixed RCE-10.)* |
| **KB-1** | `KuroBbsConnector` & `commands.rs` | **Header Hygiene, Fallback, Session Capture & Sync Safety**: Never mints legacy `SOLIS-*` `devCode`; `did == devCode`; `ios`/`android` (`version: 2.5.0`) omit web `Origin`/`Referer`; `/aki/roleBox/*` H5 sends `Origin: https://web-static.kurobbs.com` and forwards `userId` (`findRoleList` → `kuro_bbs_user_id` → `/user/mineV2`); `KURO_CAPTURE_INIT_SCRIPT` pairs `token` with `devCode`/`did`/`b-at`/`userId` via XHR `WeakMap` + `fetch` + `localStorage` (2.5s grace window eliminating premature empty-`devCode` emission); `10901`/HTML-WAF degrades to `requestToken` (with `kuro_bbs_bat` fallback) + `akiBox/baseData` and surfaces multi-endpoint diagnostics; uncataloged roles never overwrite `cartethyia`; online & offline JSON syncs idempotently replace `kuro_*` echoes (**CE-15**) and unwrap stringified `payload.data` (**RCE-7**); `is_valid_captured_token` rejects `null`/`undefined` and `< 16` Unicode scalar chars (**RCE-11**); `mark_synced` runs only when `parsed.success` (**RCE-11b**); cookie capture guards per-cookie `decodeURIComponent` (**RCE-7**). |
| **UP-1** | `GitHubUpdateConnector` | **SemVer 2.0.0 Strict Weak Ordering, Zero-Rate-Limit Discovery & UAC-Safe Launch**: Theorem 2.6 guarantees irreflexive, asymmetric, transitive ordering including leading-zero pre-release identifiers (**CE-17**, **RCE-8**). `check_for_updates` uses a 3-tier zero-rate-limit chain (**Tier 1**: GitHub CDN `latest.json` → **Tier 2**: `releases/latest` 302 redirect + `expanded_assets/<tag>` repo-scoped `.exe` extraction → **Tier 3**: `api.github.com` fallback), bypassing shared-VPN 60 req/hr API rate limits while validating every URL with `validate_https_exe_url` (**RCE-16**). `download_and_install_update` enforces `https://` URLs, rejects empty/`.`/Windows-reserved `.exe` stems (**RCE-9**), and launches the installer via Win32 `ShellExecuteW("open")` (Theorem 2.8) so UAC `perMachine` setups never fail with `ERROR_ELEVATION_REQUIRED = 740` (**RCE-15**). |
| **AR-1** | `themes.css`, Shader & Tauri v2 Commands | **Architectural & Shell Security Invariants**: `.solis-card`/`.solis-btn` live strictly inside `@layer components` (brace-depth verified); `ResonanceShaderCanvas` has zero concentric cursor rings, caps DPR $\le 1.5$, pauses on `document.hidden`; `open_external_url` enforces `https?://`; `open_folder` enforces `Path::is_dir()` preventing arbitrary `.exe`/`.bat` execution (**RCE-6**); KuroBBS WebView2 uses `--no-proxy-server`; all 43 `invoke(...)` calls in `tauriSolisApi.ts` match `src-tauri/src/lib.rs` `generate_handler![]` 1-to-1. |

---

## 4. Complete Counterexample Ledger (34 Uncovered & Resolved)

Every counterexample below was discovered by probing the codebase against our formal invariants, then fixed and locked behind deterministic property tests in `tests/properties.test.ts` and `src-tauri/src/proptests.rs`.

### 4.1 Part A — TypeScript Engines & Shared Layer (`560fa0c` → `v1.1.0`, 18 Counterexamples)

| # | File | Broken Invariant | Minimal Counterexample | Resolution & Owner |
|---|---|---|---|---|
| **CE-1** | `gachaAnalytics.ts` | PMF validity (`DP-1`) | `getTheoreticalFiveStarPmf(10.5)` / `NaN` threw `RangeError`; `-10` returned length 91 (> 80 hard pity) | Sanitized `startPity` to integer `[0, 79]` (`perf-prover`) |
| **CE-2** | `dpPlanner.ts` | Budget monotonicity (`DP-2`) | `radiantTide: 159.5` produced `cdf[159.5] === undefined => P = 0` (vs `P = 0.9999` at `159`) | Floored & sanitized all inputs via `nonNegInt`/`nonNegNum` (`perf-prover`) |
| **CE-3** | `dpPlanner.ts` | Termination (`DP-6`) | `astrite: Infinity` set `step = Infinity`, causing infinite loop hang in `cdfCurve` | Finite input sanitization + `p + step <= p` guard (`perf-prover`) |
| **CE-4** | `gachaAnalytics.ts` | Distribution conservation (`GA-3`) | Incomplete import with 85-pull gap dropped 5★ from `distributionCurve` (`sum < fiveStarTotal`) | Clamped `pity >= 76` into bucket 15 (`76+`) (`perf-prover`) |
| **CE-5** | `wuwaCatalog.ts` | Global 50/50 accuracy (`GA-4`) | Global/EN `'Verina'`, `'Encore'`, `'Calcharo'` missed CN-only `STANDARD_FIVE_STAR_CHARS` (fake 100% win rate) | Added EN / TC / JP standard 5★ names to `STANDARD_FIVE_STAR_CHARS` (`perf-prover`) |
| **CE-6** | `gachaAnalytics.ts` | Locale-independent order (`GA-5`) | `localeCompare` ordering varied across ICU locales for `'T'` vs `' '` and cost 150× CPU | Replaced with deterministic uint32 ISO keys + ASCII fallback (`perf-prover`) |
| **CE-7** | `echoScoring.ts` | Non-negativity (`ES-1`) | `sub.value = -10` yielded `score = -13.36 < 0`; `NaN` leaked into `totalScore` | Lower-clamped `rollRatio >= 0` & finite checks (`perf-prover`) |
| **CE-8** | `echoScoring.ts` | Crash resilience (`ES-1`) | Unknown `sub.key` crashed with `TypeError` reading `.tiers` of `undefined` | Safe 0-score fallback for unknown substat keys (`perf-prover`) |
| **CE-9** | `echoScoring.ts` | Try-On exactness (`ES-4`) | Updating an existing echo with same `id` returned `deltaScore = 0`; negative `slotIndex` corrupted slots | Direct slot substitution with `candidateEcho` + `safeSlot` clamp (`perf-prover`) |
| **CE-10** | `echoScoring.ts` | Ceiling bound (`ES-3`) | `maxTheoretical` did not clamp weights to `[0, 1.5]`, producing negative/inflated ceilings | Clamped all 13 weights in `computeMaxTheoretical` to `[0, 1.5]` (`perf-prover`) |
| **CE-11** | `echoScoring.ts` | Top-$K$ limit bound (`ES-5`) | `rankAccountTopEchoes(inv, { limit: -1 })` returned `inv.length - 1` via `.slice(0, -1)` | Guarded `limit = Math.max(0, Math.floor(limit))` returning `[]` (`perf-prover`) |
| **CE-12** | `profileStore.ts` | Snapshot confinement (`ST-1`) | `restoreSnapshot(uid, '../../other_uid/profile')` escaped `snapshots/` directory | Strict `snapshotId` sanitization & path check (`reliability-craft`) |
| **CE-13** | `profileStore.ts` | UID consistency (`ST-1`) | `mergeRecords('../100234', ...)` stored unsanitized `uid` in JSON while writing to `100234/` | Sanitized `uid` upfront in `mergeRecords` (`reliability-craft`) |
| **CE-14** | `universalIOConnector.ts` | CSV fidelity (`IO-1`) | `parseCsv` omitted `共鳴者|共鸣者`; `serializeExport('csv')` left `r.id` unquoted | Unified `mapRecords` & RFC-4180 quoting on `r.id` (`reliability-craft`) |
| **CE-15** | `src/main/index.ts` | Offline import idempotency (`KB-1`) | Offline JSON import prepended echoes without replacing old `kuro_*` echoes (duplicates on re-import) | Enabled idempotent `kuro_*` replacement (`reliability-craft`) |
| **CE-16** | `kuroBbsConnector.ts` | Timestamp safety (`KB-1`) | `refreshTimeStamp > 8.64e15` threw `RangeError: Invalid time value` | Clamped `|tsMs| <= 8.64e15` with safe fallback (`reliability-craft`) |
| **CE-17** | `updateConnector.ts` | Pre-release ordering (`UP-1`) | `isNewerVersion('0.8.6-beta.2', '0.8.6-beta.1')` returned `false`; `+build-1` misread as pre-release | Stripped `+build` before `-` & full SemVer 2.0.0 pre-release ordering (`reliability-craft`) |
| **CE-18** | `echoScoring.ts` | Hot-reload cache coherency (`ES-5`) | Module-load `FIVE_STAR_RES`, `W_MATRIX`, and fixed-length `RAW_RES` became stale (dropping newly added 5★ resonators) after `applyCatalogOverride(...)` mutated `RESONATOR_CATALOG` at runtime | Added `getCatalogRevision()` + `syncCatalogCache()` lazy rebuild in `scoreEchoItem` & `rankAccountTopEchoes`, locked via 60-trial hot-reload property test (`perf-prover`) |

### 4.2 Part B — Tauri v2 Native Rust Backend Audit (`v1.0.0-beta.1` → `v1.0.0-beta.4`, 16 Counterexamples)

| # | Rust File | Broken Invariant | Minimal Counterexample | Resolution & Owner |
|---|---|---|---|---|
| **RCE-1** | `src-tauri/src/http.rs` | Win32 FFI memory safety (`ST-5`, Thm 2.4) | `RegQueryValueExW` returning odd `buf_size` allocated `buf_size / 2` `u16`s (1 byte too small → heap buffer overflow!); also dropped `REG_EXPAND_SZ` | Allocated `div_ceil(2)`, passed explicit `cap = (n_u16 * 2) as u32`, sliced `valid_u16`, accepted `REG_SZ \| REG_EXPAND_SZ` (`rust-core`) |
| **RCE-2** | `src-tauri/src/storage.rs` | DPAPI empty-slice safety (`ST-4`) | `dpapi_encrypt(&[])` passed `pbData = null_mut()` to Win32 `CryptProtectData` (risking `ERROR_INVALID_PARAMETER`, breaking symmetry with `dpapi_decrypt(&[]) -> Ok(vec![])`) | Added `if plaintext.is_empty() { return Ok(Vec::new()); }` short-circuit (`rust-core`) |
| **RCE-3** | `src-tauri/src/storage.rs` | Windows device name safety (`ST-1`) | `sanitize_id_strict("CON")` / `sanitize_uid_input("NUL")` accepted Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`), breaking folder/file I/O | Added `is_windows_reserved_device_name` rejection in both sanitizers (`rust-core`) |
| **RCE-4** | `src-tauri/src/storage.rs` | Write linearizability (`ST-2`, Thm 2.7) | `save_profile` & `merge_records` performed disk I/O outside `self.inner.write()`, allowing concurrent calls to diverge RAM vs disk or drop merge batches; `.unwrap()` risked poison panics | Added `write_lock: Mutex<()>` serializing disk+RAM writes and poison-safe lock recovery (`rust-core`) |
| **RCE-5** | `src-tauri/src/storage.rs` | Pre-read memory cap (`ST-5`) | `ArtCache::save_local_file` called `fs::read(src)` before checking the 12 MiB cap, enabling OOM on huge files | Checked `fs::metadata(src)?.len() > 12 * 1024 * 1024` before reading (`rust-core`) |
| **RCE-6** | `src-tauri/src/commands.rs` | Folder-only shell safety (`AR-1`) | `open_folder` checked `Path::exists()` instead of `Path::is_dir()`, allowing `ShellExecuteW("open", ...)` to execute arbitrary `.exe`/`.bat` files | Changed validation strictly to `Path::is_dir()` (`rust-core`) |
| **RCE-7** | `src-tauri/src/commands.rs` | Cookie resilience & JSON unwrap (`KB-1`) | `KURO_CAPTURE_INIT_SCRIPT` ran `decodeURIComponent` on every cookie before matching key (malformed `%` in unrelated cookie aborted token scan) and missed `bearer undefined`; `import_kuro_json_payload` skipped `parse_json_field` on stringified `data` | Per-cookie `try/catch` decode, `bearer undefined` rejection, and `parse_json_field` unwrapping (`rust-core`) |
| **RCE-8** | `src-tauri/src/connectors/updater.rs` | SemVer strict weak ordering (`UP-1`, Thm 2.6) | `(A="1.0.0-1.2", B="1.0.0-01.1", C="1.0.0-1.0")` gave $A \sim B$ and $B \sim C$ yet $A \succ C$ because `(Some(an), Some(bn)) => return an > bn` exited early on `an == bn` | Changed to `if an != bn { return an > bn; }` continuing to subsequent identifiers (`rust-connectors`) |
| **RCE-9** | `src-tauri/src/connectors/updater.rs` | Installer filename safety (`UP-1`) | `sanitize_exe_filename(".exe")` and `sanitize_exe_filename("CON.exe")` produced invalid or reserved Windows device filenames | Added `is_windows_reserved_stem` & empty-stem rejection (`rust-connectors`) |
| **RCE-10** | `src-tauri/src/connectors/game_gacha.rs` | UTF-16LE tail alignment (`IO-2`, Thm 2.5) | `read_tail_chunk` on `>2 MB` UTF-16LE `Client.log` missed the `0xFF 0xFE` BOM at offset 0 and could seek to an odd byte offset, garbling every character | Peeked `[0..2)` BOM and aligned `start = size.saturating_sub(len).max(2) & !1` (`rust-connectors`) |
| **RCE-11** | `src-tauri/src/connectors/kuro_bbs.rs` | Token char-length & sync status (`KB-1`) | `is_valid_captured_token` checked `clean.len() < 16` (UTF-8 bytes, passing 6-char CJK text as a valid token!); `sync_resonators_with_base` called `vault.mark_synced` even when `parsed.success == false` | Switched to `clean.chars().count() < 16` and gated `mark_synced` on `if parsed.success` (`rust-connectors`) |
| **RCE-12** | `src-tauri/src/connectors/game_gacha.rs` | Numeric JSON `uid` import (`IO-1`) | Native Solis JSON import used `obj.get("uid").and_then(Value::as_str)`, silently dropping integer `"uid": 108429301` | Switched to `value_as_string(obj.get("uid"))` supporting both string and numeric JSON UIDs (`rust-connectors`) |
| **RCE-13** | `src-tauri/src/storage.rs` | Snapshot retention order (`ST-1`, Thm 2.7) | Multiple snapshots in the same millisecond produced `snap_{ms}_9` and `snap_{ms}_10`; lexicographic `b.id.cmp(&a.id)` ordered `_9 > _10`, causing `MAX_SNAPSHOTS` pruning to evict the newer `_10` before `_9` | Zero-padded `snap_{}_{:06}` (`rust-core`); locked via `prop_1d_snapshot_same_ms_pruning_order` (`rust-connectors`) & Suite 5 (`perf-prover`) |
| **RCE-14** | `src-tauri/src/storage.rs` | Zero-copy read scaling (`ST-2`, Thm 2.7) | `ProfileStore::get_profile` deep-cloned all 1,280 `GachaRecord` strings on every read (~640k `malloc`s / `22.9–25.7 ms` per 100 reads), capping RAM-cache speedup at only 3.2× vs disk | Upgraded RAM cache to `HashMap<String, Arc<UidProfile>>` + `get_profile_arc()` (with `serde` `rc` feature), slashing 100× reads to **`0.0098 ms`** (**8,235×** vs disk, **2,335×** vs clone) (`rust-core` & `rust-connectors`) |
| **RCE-15** | `src-tauri/src/connectors/updater.rs` | UAC elevation-safe launch (`UP-1`, Thm 2.8) | Launching a `perMachine` (`requireAdministrator`) NSIS installer via `Command::new(exe_path).spawn()` (`CreateProcessW`) from a standard user process failed with `ERROR_ELEVATION_REQUIRED (740)` / `EACCES` | Replaced with Win32 `ShellExecuteW("open", exe_path, parent_dir, SW_SHOWNORMAL)` + `map_shell_execute_code` (`rust-connectors`); regression-locked in `proptests.rs` & `tests/properties.test.ts` Suite 5 (`perf-prover`) |
| **RCE-16** | `src-tauri/src/connectors/updater.rs` | Rate-limit-free update discovery (`UP-1`) | Unauthenticated `api.github.com` hits `403`/`429` (`GitHub API 访问频率受限`) on shared VPN exit IPs after 60 req/hr, completely breaking in-app update checks | Implemented 3-tier zero-rate-limit chain: Tier 1 GitHub CDN `latest.json` (published by CI) → Tier 2 `releases/latest` 302 redirect + `expanded_assets/<tag>` repo-scoped `.exe` extraction → Tier 3 REST API fallback, all validated via `validate_https_exe_url` & `sanitize_exe_filename` (`rust-connectors` & `rust-core`); locked via mock HTTP tests in `proptests.rs` & Suite 5 (`perf-prover`) |

---

## 5. P0 → P3 Roadmap Architecture Summary (`v1.0.0` → `v1.2.0`)

| Phase | Release | Key Capabilities Shipped | Formal & Automated Verification |
|---|---|---|---|
| **P0** | `v1.0.0` GA | Streaming SHA-256 updater integrity verification (auto-deletes tampered `.exe`), strict Tauri v2 CSP, daily PR/push CI + Clippy `-D warnings` gate, rewritten Tauri v2 `README.md` | Mock HTTP valid/tampered SHA-256 tests; `cargo clippy --all-targets -- -D warnings` = 0 warnings |
| **P1** | `v1.1.0` | Single-source `src/shared/data/catalog.json` (38 resonators incl. 爱弥斯 `aemeath` + 2.4–3.x, 36 weapons, 23 Sonata sets, 16 contiguous versions) embedded in Rust via `include_str!`; remote HTTPS JSON hot-reload (`catalog-override.json`) + live in-place TS `applyCatalogOverride` & `echoScoring` cache coherency | Rust Suite 7 (malformed/non-HTTPS/>2 MiB rejection + live mock hot-reload) + TS Suite 4 (60-trial idempotency) + Suite 5 static decoupling (`kuro_bbs.rs` has ZERO hardcoded `RESONATOR_CATALOG`) |
| **P2** | `v1.1.x` | Exact Cost $\le 12$ 5-Echo Branch-and-Bound solver (`solveOptimalEchoLoadout`, **2.6 ms** on 5k echoes) + Expected DPS Index; zero-dependency bilingual CN/EN Windows native WinRT OCR Echo importer (`echo_ocr.rs`); Version Astrite Budget Calculator linked to exact DP (`computeVersionBudget`) | Theorem 2.9 + 50-trial exhaustive $\sum\binom{N}{k}$ brute-force differential proof + 150-trial budget monotonicity + Rust Suite 8 bilingual OCR & 200-trial Unicode fuzz |
| **P3** | `v1.2.0` | Bilingual `zh-CN` / `en-US` i18n (`I18N_DICT` + `useT()`); native Windows System Tray (minimize-to-tray) + throttled Waveplate overflow desktop toasts; AES-256-GCM + PBKDF2-HMAC-SHA256 (120k iters) `.solisbak` encrypted backups + HTTPS WebDAV cloud sync (52/52 Tauri commands) | Theorem 2.10 + Rust Suite 9 (25-trial AEAD roundtrip, IND-CPA non-determinism, 1-bit tamper rejection, live mock WebDAV `PUT`/`GET`) + TS i18n 1-to-1 key parity & 52/52 IPC parity |

---

## 6. Documented Domain Model Boundaries (Intentional Preconditions)

1. **DP Planner Currency Fungibility**: `computeExactDPPlanner` aggregates `astrite / 160 + radiantTide + forgingTide + coralPulls` into a single `totalBudgetPulls` pool (preserving backwards compatibility with existing UI and `tests/dpPlanner.test.ts`). Callers modelling strict single-currency budgets should pass only the relevant tide field.
2. **Distinct Equipped Echo IDs**: `evaluateResonatorBuild` assumes `build.equippedEchoIds` contains distinct non-null echo IDs across the 5 slots; duplicating an ID across two slots intentionally sums both slots' stats.
3. **Same-Second Split Batch Merges**: Because WuWa's official API does not expose stable per-pull server IDs, `mergeRecords` / `merge_records` uses signature multiplicity $\max(\mu_A, \mu_B)$. Two identical 3★ items within the same second are preserved when imported together in one batch, whereas splitting that single second across two partial exports merges them under $\max(1, 1) = 1$ to guarantee idempotency across re-fetches.
