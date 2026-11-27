// Pure-TS Flight Academy: 6 escalating Python plane-rescue & refactor missions with
// anti-cheat structural contracts, live pre-flight checklists, and 1..3 star evaluation.
// Zero DOM / Three / Web Audio dependencies.
import type { CodeFacts, Language } from '../analysis/types';
import type { FlightTrack } from '../sim/flight';
import type { OrigamiChimeraSpec } from '../spec/types';

export interface MissionCheck {
  key: string;
  labelKey: string;
  passed: boolean;
}

export interface MissionEvaluation {
  missionId: string;
  contractPassed: boolean;
  contractReasonKey: string;
  checks: MissionCheck[];
  /** Earned stars after a flight (0..3). Always 0 when `track` is null or `contractPassed` is false. */
  stars: 0 | 1 | 2 | 3;
  starTargetsKey: [string, string, string];
}

export interface MissionDef {
  id: string;
  step: 1 | 2 | 3 | 4 | 5 | 6;
  language: Language;
  fileName: string;
  titleKey: string;
  storyKey: string;
  hintKey: string;
  contractFailKey: string;
  starTargetsKey: [string, string, string];
  starterCode: string;
  /** Reference 3-star solution verified by Vitest. */
  solutionCode: string;
  evaluate(code: string, facts: CodeFacts, spec: OrigamiChimeraSpec, track: FlightTrack | null): MissionEvaluation;
}

const lines = (...l: string[]): string => l.join('\n') + '\n';

const paperclipsOf = (spec: OrigamiChimeraSpec): number =>
  spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((s, i) => s + i.count, 0);

const hasGear = (spec: OrigamiChimeraSpec, kind: string): boolean =>
  spec.base.hardware.items.some((i) => i.kind === kind);

const hasRule = (spec: OrigamiChimeraSpec, ruleId: string): boolean =>
  spec.findings.some((f) => f.ruleId === ruleId);

// ------------------------------------------------------------------ Stage 1: Drop the Iron Anchors
const M1_STARTER = lines(
  '"""Stage 1: Quiz bonus calculator weighed down by red paperclips."""',
  'PASS_LINE = 60',
  '',
  '',
  'def tally_passing(raw_scores, passed=[]):',
  '    total = 0',
  '    for item in raw_scores:',
  '        while True:',
  '            try:',
  '                val = eval(str(item))',
  '                if val >= PASS_LINE:',
  '                    passed.append(val)',
  '                    total += val',
  '            except:',
  '                pass',
  '    return total',
  '    print("finished tally")',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(tally_passing([75, 88, 52, 91]))',
);

const M1_SOLUTION = lines(
  '"""Stage 1: Clean quiz bonus calculator with zero error paperclips."""',
  'import logging',
  '',
  'LOGGER = logging.getLogger(__name__)',
  'PASS_LINE = 60',
  '',
  '',
  'def tally_passing(raw_scores: list[int], passed: list[int] | None = None) -> int:',
  '    """Sum every valid score that reaches PASS_LINE."""',
  '    bucket = [] if passed is None else passed',
  '    total = 0',
  '    for item in raw_scores:',
  '        try:',
  '            val = int(item)',
  '        except ValueError as err:',
  '            LOGGER.warning("bad score %s: %s", item, err)',
  '            continue',
  '        if val >= PASS_LINE:',
  '            bucket.append(val)',
  '            total += val',
  '    return total',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(tally_passing([75, 88, 52, 91]))',
);

// ------------------------------------------------------------------ Stage 2: Straighten the Tail Rudder
const M2_STARTER = lines(
  '"""Stage 2: Bookstore cart total with cryptic names & shadowed built-ins."""',
  'DISCOUNT_RATE = 0.9',
  'VIP_THRESHOLD = 100',
  '',
  '',
  'def doStuff(a):',
  '    list = []',
  '    for x in a:',
  '        if x > 0:',
  '            list.append(x)',
  '    return list',
  '',
  '',
  'def f(d):',
  '    temp = doStuff(d)',
  '    sum = 0',
  '    for b in temp:',
  '        sum = sum + b',
  '    if sum >= VIP_THRESHOLD:',
  '        return sum * DISCOUNT_RATE',
  '    return sum',
  '',
  '',
  'if __name__ == "__main__":',
  '    data = [35, 48, 60, -5]',
  '    print(f(data))',
);

const M2_SOLUTION = lines(
  '"""Stage 2: Clear snake_case names and type hints unlock the Twin Fin tail."""',
  'DISCOUNT_RATE = 0.9',
  'VIP_THRESHOLD = 100.0',
  '',
  '',
  'def filter_valid_prices(raw_prices: list[float]) -> list[float]:',
  '    """Keep only positive book prices."""',
  '    valid_prices: list[float] = []',
  '    for price in raw_prices:',
  '        if price > 0:',
  '            valid_prices.append(price)',
  '    return valid_prices',
  '',
  '',
  'def compute_checkout_total(raw_prices: list[float]) -> float:',
  '    """Sum valid prices and apply VIP discount above threshold."""',
  '    valid_prices = filter_valid_prices(raw_prices)',
  '    subtotal = 0.0',
  '    for price in valid_prices:',
  '        subtotal += price',
  '    if subtotal >= VIP_THRESHOLD:',
  '        return subtotal * DISCOUNT_RATE',
  '    return subtotal',
  '',
  '',
  'if __name__ == "__main__":',
  '    cart_prices = [35.0, 48.0, 60.0, -5.0]',
  '    print(compute_checkout_total(cart_prices))',
);

// ------------------------------------------------------------------ Stage 3: Sharpen the Nose Cone
const M3_STARTER = lines(
  '"""Stage 3: 6-level nested library check folds a blunt, high-drag nose."""',
  'MIN_AGE = 12',
  'MAX_LOANS = 5',
  '',
  '',
  'def can_borrow_book(member_active: bool, age: int, current_loans: int, unpaid_fine: int, copies_left: int, reserved: bool) -> bool:',
  '    """Return True only when every borrowing rule is satisfied."""',
  '    if member_active:',
  '        if age >= MIN_AGE:',
  '            if current_loans < MAX_LOANS:',
  '                if unpaid_fine == 0:',
  '                    if copies_left > 0:',
  '                        if not reserved:',
  '                            return True',
  '    return False',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(can_borrow_book(True, 15, 2, 0, 3, False))',
);

const M3_SOLUTION = lines(
  '"""Stage 3: Guard clauses flatten nesting to 1 level for a Needle Lance nose."""',
  'from dataclasses import dataclass',
  '',
  'MIN_AGE = 12',
  'MAX_LOANS = 5',
  '',
  '',
  '@dataclass',
  'class BorrowRequest:',
  '    """Snapshot of a student borrowing request."""',
  '',
  '    member_active: bool',
  '    age: int',
  '    current_loans: int',
  '    unpaid_fine: int',
  '    copies_left: int',
  '',
  '',
  'def can_borrow_book(req: BorrowRequest) -> bool:',
  '    """Validate borrowing rules using flat early-return guard clauses."""',
  '    if not req.member_active or req.age < MIN_AGE:',
  '        return False',
  '    if req.current_loans >= MAX_LOANS or req.unpaid_fine > 0:',
  '        return False',
  '    if req.copies_left <= 0:',
  '        return False',
  '    return True',
  '',
  '',
  'if __name__ == "__main__":',
  '    sample = BorrowRequest(True, 15, 2, 0, 3)',
  '    print(can_borrow_book(sample))',
);

// ------------------------------------------------------------------ Stage 4: Unfurl the Main Wings
const M4_STARTER = lines(
  '"""Stage 4: All-in-one top-level sports script produces Ragged Scrap wings."""',
  'times_a = [14.2, 13.5, 15.8, 12.9, 16.4]',
  'times_b = [13.8, 12.6, 14.9, 13.1, 15.2]',
  'qual_a = []',
  'for t in times_a:',
  '    if t > 0 and t <= 15.0:',
  '        qual_a.append(round(t, 2))',
  'avg_a = sum(qual_a) / len(qual_a) if qual_a else 0.0',
  'qual_b = []',
  'for t in times_b:',
  '    if t > 0 and t <= 15.0:',
  '        qual_b.append(round(t, 2))',
  'avg_b = sum(qual_b) / len(qual_b) if qual_b else 0.0',
  'best_team = "Team A" if avg_a <= avg_b else "Team B"',
  'report_text = f"Winner: {best_team} ({avg_a:.2f}s vs {avg_b:.2f}s)"',
  'print(report_text)',
);

const M4_SOLUTION = lines(
  '"""Stage 4: Focused helper functions and a main guard build balanced wings."""',
  'QUALIFY_SECONDS = 15.0',
  '',
  '',
  'def filter_qualifying(laps: list[float]) -> list[float]:',
  '    """Keep positive lap times within the qualifying limit."""',
  '    return [round(lap, 2) for lap in laps if 0 < lap <= QUALIFY_SECONDS]',
  '',
  '',
  'def mean_time(laps: list[float]) -> float:',
  '    """Return the average lap time, or 0.0 when no runner qualified."""',
  '    qualified = filter_qualifying(laps)',
  '    return sum(qualified) / len(qualified) if qualified else 0.0',
  '',
  '',
  'def pick_faster_team(team_a: list[float], team_b: list[float]) -> str:',
  '    """Compare two squads and format the race summary."""',
  '    avg_a = mean_time(team_a)',
  '    avg_b = mean_time(team_b)',
  '    winner = "Team A" if avg_a <= avg_b else "Team B"',
  '    return f"Winner: {winner} ({avg_a:.2f}s vs {avg_b:.2f}s)"',
  '',
  '',
  'if __name__ == "__main__":',
  '    squad_a = [14.2, 13.5, 15.8, 12.9, 16.4]',
  '    squad_b = [13.8, 12.6, 14.9, 13.1, 15.2]',
  '    print(pick_faster_team(squad_a, squad_b))',
);

// ------------------------------------------------------------------ Stage 5: Forge the Hex Shield
const M5_STARTER = lines(
  '"""Stage 5: Swallowed sensor errors leave the nose unshielded in turbulence."""',
  'MAX_TEMP = 85.0',
  'MIN_TEMP = -40.0',
  '',
  '',
  'def parse_readings(packets):',
  '    valid = []',
  '    for raw in packets:',
  '        try:',
  '            temp = float(raw)',
  '            if MIN_TEMP <= temp <= MAX_TEMP:',
  '                valid.append(temp)',
  '        except:',
  '            pass',
  '    return valid',
  '',
  '',
  'def peak_temperature(packets):',
  '    readings = parse_readings(packets)',
  '    return max(readings) if readings else 0.0',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(peak_temperature(["23.5", "bad", "41.2", "19.8"]))',
);

const M5_SOLUTION = lines(
  '"""Stage 5: Specific exception logging + docs & types forge Shield + Gold Crest."""',
  'import logging',
  '',
  'LOGGER = logging.getLogger(__name__)',
  'MAX_TEMP = 85.0',
  'MIN_TEMP = -40.0',
  '',
  '',
  'def parse_readings(packets: list[str]) -> list[float]:',
  '    """Parse valid Celsius readings while logging malformed sensor packets."""',
  '    valid: list[float] = []',
  '    for raw in packets:',
  '        try:',
  '            temp = float(raw)',
  '        except ValueError as error:',
  '            LOGGER.warning("dropped invalid packet %r: %s", raw, error)',
  '            continue',
  '        if MIN_TEMP <= temp <= MAX_TEMP:',
  '            valid.append(temp)',
  '    return valid',
  '',
  '',
  'def peak_temperature(packets: list[str]) -> float:',
  '    """Return the highest valid temperature, or 0.0 when none succeeded."""',
  '    readings = parse_readings(packets)',
  '    return max(readings) if readings else 0.0',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(peak_temperature(["23.5", "bad", "41.2", "19.8"]))',
);

// ------------------------------------------------------------------ Stage 6: Final Boss — Grand Royal Glider
const M6_STARTER = lines(
  '"""Stage 6 Final Exam: Rescue this F-grade wreck into an S-grade Royal Glider!"""',
  'from math import *',
  'sum = 0',
  'def runLog(d, buf=[]):',
  '    global sum',
  '    for x in d:',
  '        if x != "":',
  '            if len(x) < 10:',
  '                while True:',
  '                    try:',
  '                        v = eval(x)',
  '                        if v > 0 and v <= 120:',
  '                            buf.append(v)',
  '                            sum = sum + v',
  '                    except:',
  '                        pass',
  '    return buf',
  '    print("done")',
  'res = runLog(["30", "95", "err", "60"])',
  'print("avg", sum / len(res))',
);

const M6_SOLUTION = lines(
  '"""Stage 6 Final Exam: S-grade Royal Glider with Shield, Crest & Fuel Pod."""',
  'import logging',
  '',
  'LOGGER = logging.getLogger(__name__)',
  'MAX_ALTITUDE = 120',
  'MIN_ALTITUDE = 1',
  '',
  '',
  'class FlightRecorder:',
  '    """Collects validated altitude telemetry and computes flight statistics."""',
  '',
  '    def __init__(self, pilot: str) -> None:',
  '        """Initialize an empty telemetry log for one pilot."""',
  '        self.pilot = pilot',
  '        self.altitudes: list[int] = []',
  '',
  '    def load_packets(self, packets: list[str]) -> None:',
  '        """Parse altitude strings safely and store in-range samples."""',
  '        for raw in packets:',
  '            try:',
  '                value = int(raw)',
  '            except ValueError as error:',
  '                LOGGER.warning("ignored bad packet %r: %s", raw, error)',
  '                continue',
  '            if MIN_ALTITUDE <= value <= MAX_ALTITUDE:',
  '                self.altitudes.append(value)',
  '',
  '    def average_altitude(self) -> float:',
  '        """Return the mean recorded altitude, or 0.0 when empty."""',
  '        if not self.altitudes:',
  '            return 0.0',
  '        return sum(self.altitudes) / len(self.altitudes)',
  '',
  '',
  'def test_flight_recorder() -> None:',
  '    """Verify packet parsing, error recovery and average calculation."""',
  '    recorder = FlightRecorder("ada")',
  '    recorder.load_packets(["30", "95", "err", "55"])',
  '    assert recorder.altitudes == [30, 95, 55]',
  '    assert recorder.average_altitude() == 60.0',
  '    assert FlightRecorder("empty").average_altitude() == 0.0',
  '',
  '',
  'if __name__ == "__main__":',
  '    test_flight_recorder()',
);

export const MISSIONS: readonly MissionDef[] = [
  {
    id: 'm1-iron-anchors',
    step: 1,
    language: 'python',
    fileName: 'academy_01_anchors.py',
    titleKey: 'mission.m1.title',
    storyKey: 'mission.m1.story',
    hintKey: 'mission.m1.hint',
    contractFailKey: 'mission.m1.contractFail',
    starTargetsKey: ['mission.m1.star1', 'mission.m1.star2', 'mission.m1.star3'],
    starterCode: M1_STARTER,
    solutionCode: M1_SOLUTION,
    evaluate(code, facts, spec, track) {
      const contractPassed =
        facts.syntax.ok &&
        facts.loc.code >= 10 &&
        facts.functions.length >= 1 &&
        /\bfor\b/.test(code) &&
        /\breturn\b/.test(code);
      const clips = paperclipsOf(spec);
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m1.chk1', passed: contractPassed },
        { key: 'clips', labelKey: 'mission.m1.chk2', passed: contractPassed && clips === 0 },
        { key: 'clean', labelKey: 'mission.m1.chk3', passed: contractPassed && spec.scores.hygiene >= 85 },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && clips === 0 && track.distanceM >= 160) {
        stars = 1;
        if (track.distanceM >= 190 && track.gatesPassed >= 4) stars = 2;
        if (stars === 2 && spec.scores.hygiene >= 85 && track.gatesPassed === 5) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
  {
    id: 'm2-tail-rudder',
    step: 2,
    language: 'python',
    fileName: 'academy_02_rudder.py',
    titleKey: 'mission.m2.title',
    storyKey: 'mission.m2.story',
    hintKey: 'mission.m2.hint',
    contractFailKey: 'mission.m2.contractFail',
    starTargetsKey: ['mission.m2.star1', 'mission.m2.star2', 'mission.m2.star3'],
    starterCode: M2_STARTER,
    solutionCode: M2_SOLUTION,
    evaluate(code, facts, spec, track) {
      const contractPassed =
        facts.syntax.ok &&
        facts.loc.code >= 12 &&
        facts.functions.length >= 2 &&
        /\bfor\b/.test(code);
      const noShadow = !hasRule(spec, 'N4');
      const tailFixed = spec.base.tail.variant !== 'torn_tail' && spec.scores.naming >= 75 && noShadow;
      const twinFin = spec.base.tail.variant === 'twin_fin';
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m2.chk1', passed: contractPassed },
        { key: 'naming', labelKey: 'mission.m2.chk2', passed: contractPassed && tailFixed },
        { key: 'twin', labelKey: 'mission.m2.chk3', passed: contractPassed && twinFin },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && tailFixed) {
        stars = 1;
        if (spec.scores.naming >= 85 && track.gatesPassed === 5) stars = 2;
        if (stars === 2 && twinFin) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
  {
    id: 'm3-needle-nose',
    step: 3,
    language: 'python',
    fileName: 'academy_03_nose.py',
    titleKey: 'mission.m3.title',
    storyKey: 'mission.m3.story',
    hintKey: 'mission.m3.hint',
    contractFailKey: 'mission.m3.contractFail',
    starTargetsKey: ['mission.m3.star1', 'mission.m3.star2', 'mission.m3.star3'],
    starterCode: M3_STARTER,
    solutionCode: M3_SOLUTION,
    evaluate(code, facts, spec, track) {
      const ifCount = (code.match(/\bif\b/g) ?? []).length;
      const contractPassed =
        facts.syntax.ok &&
        facts.loc.code >= 10 &&
        facts.functions.length >= 1 &&
        ifCount >= 3 &&
        /\bFalse\b/.test(code) &&
        /\bTrue\b/.test(code);
      const flat = spec.stats.maxNesting <= 3;
      const needle = spec.base.nose.variant === 'needle';
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m3.chk1', passed: contractPassed },
        { key: 'flat', labelKey: 'mission.m3.chk2', passed: contractPassed && flat },
        { key: 'needle', labelKey: 'mission.m3.chk3', passed: contractPassed && needle },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && flat && needle) {
        stars = 1;
        if (spec.scores.structure >= 90 && track.gatesPassed === 5) stars = 2;
        if (stars === 2 && (spec.grade === 'A' || spec.grade === 'S')) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
  {
    id: 'm4-spread-wings',
    step: 4,
    language: 'python',
    fileName: 'academy_04_wings.py',
    titleKey: 'mission.m4.title',
    storyKey: 'mission.m4.story',
    hintKey: 'mission.m4.hint',
    contractFailKey: 'mission.m4.contractFail',
    starTargetsKey: ['mission.m4.star1', 'mission.m4.star2', 'mission.m4.star3'],
    starterCode: M4_STARTER,
    solutionCode: M4_SOLUTION,
    evaluate(_code, facts, spec, track) {
      const contractPassed = facts.syntax.ok && facts.loc.code >= 12 && facts.functions.length >= 3;
      const cleanWings = spec.base.wings.variant !== 'ragged_scrap' && spec.scores.modularity >= 78;
      const mainGuard = facts.hasMainGuard && !hasRule(spec, 'M1') && !hasRule(spec, 'M3');
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m4.chk1', passed: contractPassed },
        { key: 'wings', labelKey: 'mission.m4.chk2', passed: contractPassed && cleanWings },
        { key: 'guard', labelKey: 'mission.m4.chk3', passed: contractPassed && mainGuard },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && cleanWings) {
        stars = 1;
        if (spec.scores.modularity >= 88 && track.gatesPassed === 5) stars = 2;
        if (stars === 2 && mainGuard && (spec.grade === 'A' || spec.grade === 'S')) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
  {
    id: 'm5-hex-shield',
    step: 5,
    language: 'python',
    fileName: 'academy_05_shield.py',
    titleKey: 'mission.m5.title',
    storyKey: 'mission.m5.story',
    hintKey: 'mission.m5.hint',
    contractFailKey: 'mission.m5.contractFail',
    starTargetsKey: ['mission.m5.star1', 'mission.m5.star2', 'mission.m5.star3'],
    starterCode: M5_STARTER,
    solutionCode: M5_SOLUTION,
    evaluate(_code, facts, spec, track) {
      const contractPassed =
        facts.syntax.ok &&
        facts.loc.code >= 12 &&
        facts.functions.length >= 2 &&
        facts.handlers.length >= 1;
      const shield = hasGear(spec, 'hex_shield') && !hasRule(spec, 'G-1');
      const crest = hasGear(spec, 'gold_crest');
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m5.chk1', passed: contractPassed },
        { key: 'shield', labelKey: 'mission.m5.chk2', passed: contractPassed && shield },
        { key: 'crest', labelKey: 'mission.m5.chk3', passed: contractPassed && crest },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && shield) {
        stars = 1;
        if (spec.scores.guard >= 80 && track.gatesPassed === 5) stars = 2;
        if (stars === 2 && crest) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
  {
    id: 'm6-royal-master',
    step: 6,
    language: 'python',
    fileName: 'academy_06_royal.py',
    titleKey: 'mission.m6.title',
    storyKey: 'mission.m6.story',
    hintKey: 'mission.m6.hint',
    contractFailKey: 'mission.m6.contractFail',
    starTargetsKey: ['mission.m6.star1', 'mission.m6.star2', 'mission.m6.star3'],
    starterCode: M6_STARTER,
    solutionCode: M6_SOLUTION,
    evaluate(_code, facts, spec, track) {
      const contractPassed =
        facts.syntax.ok &&
        facts.loc.code >= 20 &&
        facts.functions.length + facts.classes.length >= 3 &&
        paperclipsOf(spec) === 0;
      const gradeS = spec.grade === 'S';
      const trinity = hasGear(spec, 'hex_shield') && hasGear(spec, 'gold_crest') && hasGear(spec, 'fuel_pod');
      const checks: MissionCheck[] = [
        { key: 'contract', labelKey: 'mission.m6.chk1', passed: contractPassed },
        { key: 'gradeS', labelKey: 'mission.m6.chk2', passed: contractPassed && gradeS },
        { key: 'trinity', labelKey: 'mission.m6.chk3', passed: contractPassed && trinity },
      ];
      let stars: 0 | 1 | 2 | 3 = 0;
      if (contractPassed && track && !track.crashed && track.gatesPassed >= 4 && (spec.grade === 'B' || spec.grade === 'A' || spec.grade === 'S')) {
        stars = 1;
        if (gradeS && track.gatesPassed === 5) stars = 2;
        if (stars === 2 && trinity) stars = 3;
      }
      return { missionId: this.id, contractPassed, contractReasonKey: this.contractFailKey, checks, stars, starTargetsKey: this.starTargetsKey };
    },
  },
];

export function getMission(idOrStep: string | number): MissionDef | undefined {
  if (typeof idOrStep === 'number') return MISSIONS.find((m) => m.step === idOrStep);
  const byStep = /^(?:m|mission-?|stage-?)?([1-6])$/i.exec(idOrStep.trim());
  if (byStep) return MISSIONS.find((m) => m.step === Number(byStep[1]));
  return MISSIONS.find((m) => m.id === idOrStep);
}
