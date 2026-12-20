/**
 * hizuke の公開 API の設計型と契約（pre-alpha）。
 *
 * このファイルは hizuke の設計型と契約を置く正本。
 * 層・policy の解決順・decision モデルの契約は `packages/hizuke/README.md`、
 * 決定は `data/decisions.yaml`、人が決める点は `data/policies.yaml` にある。
 * 公開 API の名前は実装時に決める（D-109 → D-132）。
 */

/** 曜日。曜日の値は `data/policies.yaml` の `week-start` などと対応する。 */
export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

/** 決まった候補（何も打っていないとき）の 1 行。 */
export type DefaultToken =
  | "today"
  | "offset:+1d"
  | "offset:+2d"
  | "start-of-next-week"
  | "offset:+7d"
  | "end-of-month";

/**
 * 組み込む人が設定できる policy。
 *
 * 項目は `data/policies.yaml` の policies と 1 対 1 に対応させる。
 * invariant（`data/policies.yaml` の invariants）は型に出さない。設定で外せると
 * 製品の主張を保証できないため。
 * ui の policy は部品を出さないので含めない（D-120）。
 */
export type Policy = {
  /** 表示の週の始まり。解決順は option → locale → cldr。 */
  weekStart?: "locale" | "iso" | Weekday;
  /** 読みの週の始まり。解決順は option → pack → week-start。 */
  weekReckoning?: "pack" | "iso" | Weekday;
  /** 週末の曜日。解決順は option → cldr。 */
  weekend?: "locale" | Weekday[];
  /** 読み・表示に使う暦。 */
  calendar?: "gregory" | "locale";
  /** 「今日」の取り方。 */
  today?: "device" | { timeZone: string } | { date: string };
  /** 読んでよい年の範囲。 */
  yearWindow?:
    | "fixed:1900..2100"
    | { relative: { from: number; to: number } };
  /** 月をまたぐ計算で存在しない日を拒否するか月末に寄せるか。 */
  monthOverflow?: "clamp" | "reject";
  /** 年を省いた月日の並び順と、先頭を選択中にするか。 */
  yearOmitted?: {
    order: "next-first" | "this-year-first";
    select: "first" | "none";
  };
  /** 数字だけの入力の読みの並び。 */
  bareNumber?: ("day-of-month" | "day-offset")[];
  /** 「来週」の読みの並び。 */
  nextWeek?: ("start-of-next-week" | "plus-7-days")[];
  /** 「次の金曜」の読みの並び。 */
  nextWeekday?: ("weekday-of-next-week" | "coming-weekday")[];
  /** 入れ直すとき、差分の言い方を何から数えるか。 */
  offsetAnchor?: "base" | "today" | "shift:base,relative:both";
  /** 何も打っていないときに出す決まった候補。 */
  defaults?: DefaultToken[];
  /** 読めない入力に近い候補を出すか。 */
  fuzzy?: "on" | "off";
  /** どの入力を decision モデルへ送るか。 */
  resolverReasons?: ("unreadable" | "ambiguous")[];
};

/** 解決して実効値になった policy。`data/policies.yaml` の全項目が埋まる。 */
export type ResolvedPolicy = Required<Policy>;

/** 差分の単位。 */
export type ReadingUnit = "day" | "week" | "month" | "year";

/** 差分の言い方。遅れ・早めはずらす言い方、後・前は相対の言い方。 */
export type OffsetDirection = "after" | "before" | "delay" | "early";

/**
 * ロケールの束が返す中間表現（読み）。
 *
 * 日付への解決・検証（I-1）・寄せた印（I-4）・policy の適用は層 1 が行う。
 * ここには語の意味だけを置き、日付の計算結果は置かない。
 */
export type Reading =
  | { op: "date"; y: number; m: number; d: number }
  | { op: "monthDay"; m: number; d: number }
  | { op: "dayOfMonth"; d: number }
  | { op: "monthDayOffset"; months: number; d: number }
  | { op: "day"; offset: number }
  | {
      op: "offset";
      n: number;
      unit: ReadingUnit;
      direction: OffsetDirection;
      /** "today" は fuzzy などで policy の基準日を使わず今日から数える。 */
      anchor?: "policy" | "today";
    }
  | { op: "week"; which: "last" | "this" | "next" | "after-next" }
  | { op: "weekday"; weekday: Weekday; which: "coming" | "this-week" | "next-week" }
  | { op: "nextWeekday"; weekday: Weekday }
  | { op: "bareNumber"; n: number }
  | { op: "endOfMonth"; months: number }
  | { op: "weekend"; which: "this" | "next" };

/** 中間表現に、ロケールの束が付ける「何と読んだか」の文言を添えたもの。 */
export interface ParsedReading {
  reading: Reading;
  label: string;
}

/**
 * 層 2 のロケールの束。
 *
 * `parse` は入力を中間表現の読みの並びに写す。`near` は読めない入力に近い読みを返す。
 * `weekReckoning` は policy `week-reckoning` の `pack` が使う既定。
 */
export interface LocalePack {
  /** BCP 47 のタグ。 */
  locale: string;
  weekReckoning?: Weekday;
  parse(input: string): ParsedReading[];
  near?(input: string): ParsedReading[];
  defaultLabel?(token: DefaultToken, resolved: ResolvedPolicy): string;
  /** 数字だけの入力の読みごとのラベル。無いときは `parse` が付けた label を使う。 */
  bareNumberLabel?(
    reading: Extract<Reading, { op: "bareNumber" }>,
    option: "day-of-month" | "day-offset",
    resolved: ResolvedPolicy,
  ): string;
  /** 月末に寄せたときの note。無いときはロケール非依存の `clamped` を使う。 */
  monthClampedNote?(resolved: ResolvedPolicy): string;
}

/** 候補の種類。`model` は 1.0 の前に union へ入れておく（D-120）。 */
export type DateCandidateKind = "exact" | "fuzzy" | "model";

/** 候補 1 行。日付の値は `YYYY-MM-DD` の文字列（D-115）。 */
export interface DateCandidate {
  /** `YYYY-MM-DD`。 */
  iso: string;
  kind: DateCandidateKind;
  /** 何と読んだか。 */
  label: string;
  /** 月末に寄せたときなど、入力と違う形で日付にしたことの表示（I-4）。 */
  note?: string;
  /** `kind === "model"` のときだけ。モデルの ID と確からしさ。 */
  source?: { model: string; confidence?: number };
}

/**
 * 読み取りの結果と、選択中の候補。
 *
 * `selected` は決まらないとき `-1`。`status` は decision モデルへ回すか、
 * どのエラー文を出すかを決めるために足す（`data/review.yaml` の G-14）。
 */
export type SuggestionStatus =
  | "decided"
  | "ambiguous"
  | "unreadable"
  | "nonexistent"
  | "empty";

/** 読み取りの結果。 */
export interface DateSuggestion {
  candidates: DateCandidate[];
  /** 選択中の候補の添字。決まらないときは `-1`。 */
  selected: number;
  status: SuggestionStatus;
}

/** 読み取りの文脈。`today` と `base` は `YYYY-MM-DD`。 */
export interface DateSuggestContext {
  today?: string;
  base?: string;
  /** BCP 47 のタグ。 */
  locale?: string;
  policy?: Policy;
}

/** 読み取りの入口。`createDateReader(pack)` が返す。 */
export interface DateReader {
  suggest(input: string, context?: DateSuggestContext): DateSuggestion;
  resolvePolicy(context?: DateSuggestContext): ResolvedPolicy;
}

/** decision モデルへ渡す要求。 */
export interface DateResolverRequest {
  input: string;
  /** `YYYY-MM-DD`。 */
  today: string;
  /** `YYYY-MM-DD`。 */
  base: string;
  reason: "unreadable" | "ambiguous";
  /** 規則が出した閉じた候補の集合（近い候補を含む）。 */
  candidates: DateCandidate[];
  /** 候補の元の中間表現。モデルには言語によらない形で選ばせる。 */
  readings: Reading[];
  /** BCP 47 のタグ。 */
  locale: string;
}

/**
 * decision モデルの答え。
 *
 * 候補から選ぶ `pick`、部品だけ読む `parts`、答えない `abstain` のどれか。
 * 暦の計算と検証は core（層 0〜1）が行う。
 */
export type DateResolverResult =
  | { kind: "pick"; iso: string; confidence?: number; model: string }
  | {
      kind: "parts";
      y?: number;
      m?: number;
      d?: number;
      weekday?: number;
      model: string;
    }
  | { kind: "abstain" };

/**
 * 層 4 の decision モデルのアダプター。
 *
 * core はネットワークを持たない。入力を外へ出すかどうかとモデルは利用者が渡す。
 * 失敗・タイムアウト・拒否は元の suggestion を返し、投げるのは abort だけ。
 */
export interface DateResolver {
  resolve(
    req: DateResolverRequest,
    signal: AbortSignal,
  ): Promise<DateResolverResult>;
}

/** `refineSuggestion` の options。`reasons` の既定は `["unreadable"]`。 */
export interface RefineSuggestionOptions {
  timeoutMs: number;
  signal?: AbortSignal;
  reasons?: ("unreadable" | "ambiguous")[];
}

/**
 * 規則の結果に decision モデルの答えを足す関数の契約。
 *
 * `status: "decided"` の入力は送らない。モデルの答えは `kind: "model"` の
 * 候補として足すだけで、`selected` は変えない（I-5）。
 */
export type RefineSuggestion = (
  suggestion: DateSuggestion,
  input: string,
  context: DateSuggestContext,
  resolver: DateResolver,
  options: RefineSuggestionOptions,
) => Promise<DateSuggestion>;
