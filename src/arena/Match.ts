import { matchConfig as cfg, type Team } from '../config/arena';

export type MatchPhase = 'countdown' | 'play' | 'goal' | 'over';
const PHASES: MatchPhase[] = ['countdown', 'play', 'goal', 'over'];

export interface MatchInfo {
  /** Goes up at every kick-off. */
  round: number;
  phase: MatchPhase;
  /** Seconds left of the phase. Not used during play. */
  phaseLeft: number;
  /** Seconds left of the match. */
  timeLeft: number;
  score: [number, number];
  /** Next goal wins. */
  overtime: boolean;
  /** `by` is the player's id, or null if nobody in the scoring team touched the ball. */
  lastGoal: { team: Team; by: string | null } | null;
}

/** Clock and score. The server runs one for each online match; solo matches run their own. */
export class Match {
  info: MatchInfo = {
    round: 1, phase: 'countdown', phaseLeft: cfg.countdown, timeLeft: cfg.length, score: [0, 0], overtime: false, lastGoal: null,
  };

  get finished(): boolean {
    return this.info.phase === 'over' && this.info.phaseLeft === 0;
  }

  get leader(): Team | null {
    const [a, b] = this.info.score;
    return a === b ? null : a > b ? 0 : 1;
  }

  /** Returns true when a new phase begins. */
  step(dt: number): boolean {
    const m = this.info;
    if (m.phase === 'play') {
      if (m.overtime) return false;
      m.timeLeft = Math.max(0, m.timeLeft - dt);
      if (m.timeLeft > 0) return false;
      if (this.leader === null) {
        m.overtime = true;
        this.kickOff();
      } else this.begin('over', cfg.ending);
      return true;
    }
    m.phaseLeft = Math.max(0, m.phaseLeft - dt);
    if (m.phaseLeft > 0 || m.phase === 'over') return false;
    if (m.phase === 'countdown') this.begin('play', 0);
    else if (m.overtime || m.timeLeft === 0) this.begin('over', cfg.ending);
    else this.kickOff();
    return true;
  }

  /** Ends the celebration early. */
  skipCelebration(): void {
    if (this.info.phase === 'goal') this.info.phaseLeft = 0;
  }

  /** For online players: keeps the clock moving, but leaves the decisions to the server. */
  follow(dt: number): void {
    const m = this.info;
    if (m.phase === 'play') m.timeLeft = m.overtime ? m.timeLeft : Math.max(0, m.timeLeft - dt);
    else {
      m.phaseLeft = Math.max(0, m.phaseLeft - dt);
      if (m.phase === 'countdown' && m.phaseLeft === 0) this.begin('play', 0);
    }
  }

  /** Takes in the server's version. It can be slightly behind, but never goes back a phase. */
  sync(info: MatchInfo): void {
    const behind = info.round === this.info.round && PHASES.indexOf(info.phase) < PHASES.indexOf(this.info.phase);
    if (!behind) this.info = structuredClone(info);
  }

  /** Returns false if the goal does not count, for example because it was already reported. */
  goal(round: number, team: Team, by: string | null): boolean {
    const m = this.info;
    if (m.phase !== 'play' || m.round !== round) return false;
    m.score[team]++;
    m.lastGoal = { team, by };
    this.begin('goal', cfg.celebration);
    return true;
  }

  private kickOff(): void {
    this.info.round++;
    this.begin('countdown', cfg.countdown);
  }

  private begin(phase: MatchPhase, seconds: number): void {
    this.info.phase = phase;
    this.info.phaseLeft = seconds;
  }
}
