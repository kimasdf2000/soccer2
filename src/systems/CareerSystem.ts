export interface CareerStats {
  trophies: number;
  wins: number;
  goals: number;
  bestGkChallengeScore: number;
  bestSaveStreak: number;
  bestFkChallengeScore: number;
  bestRefRating: number;
  sRankRefCount: number;
}

const STORAGE_KEY = 'fwc3d_career_records_v1';

const DEFAULT_STATS: CareerStats = {
  trophies: 0,
  wins: 0,
  goals: 0,
  bestGkChallengeScore: 0,
  bestSaveStreak: 0,
  bestFkChallengeScore: 0,
  bestRefRating: 0,
  sRankRefCount: 0
};

export class CareerSystem {
  public stats: CareerStats = { ...DEFAULT_STATS };

  constructor() {
    this.load();
  }

  public load(): void {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CareerStats>;
        this.stats = {
          trophies: Number(parsed.trophies) || 0,
          wins: Number(parsed.wins) || 0,
          goals: Number(parsed.goals) || 0,
          bestGkChallengeScore: Number(parsed.bestGkChallengeScore) || 0,
          bestSaveStreak: Number(parsed.bestSaveStreak) || 0,
          bestFkChallengeScore: Number(parsed.bestFkChallengeScore) || 0,
          bestRefRating: Number(parsed.bestRefRating) || 0,
          sRankRefCount: Number(parsed.sRankRefCount) || 0
        };
      }
    } catch {
      this.stats = { ...DEFAULT_STATS };
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
    } catch {
      // Ignore storage quota errors
    }
    this.renderLobbyBadgeBar();
  }

  public recordGoal(): void {
    this.stats.goals++;
    this.save();
  }

  public recordMatchWin(isWorldCupTrophy: boolean = false): void {
    this.stats.wins++;
    if (isWorldCupTrophy) {
      this.stats.trophies++;
    }
    this.save();
  }

  public recordSaveStreak(streak: number): void {
    if (streak > this.stats.bestSaveStreak) {
      this.stats.bestSaveStreak = streak;
      this.save();
    }
  }

  public recordGkChallengeScore(score: number): void {
    if (score > this.stats.bestGkChallengeScore) {
      this.stats.bestGkChallengeScore = score;
      this.save();
    }
  }

  public recordFkChallengeScore(score: number): void {
    if (score > this.stats.bestFkChallengeScore) {
      this.stats.bestFkChallengeScore = score;
      this.save();
    }
  }

  public recordRefereeMatch(finalRating: number): void {
    let changed = false;
    if (finalRating > this.stats.bestRefRating) {
      this.stats.bestRefRating = Number(finalRating.toFixed(1));
      changed = true;
    }
    if (finalRating >= 9.0) {
      this.stats.sRankRefCount++;
      changed = true;
    }
    if (changed) {
      this.save();
    } else {
      this.renderLobbyBadgeBar();
    }
  }

  public renderLobbyBadgeBar(): void {
    const el = document.getElementById('career-stats-bar');
    if (!el) return;
    const refText = this.stats.bestRefRating > 0 ? `${this.stats.bestRefRating.toFixed(1)}` : '-';
    el.innerHTML = `
      <span class="c-chip">🏆 우승 <b>${this.stats.trophies}</b></span>
      <span class="c-chip">⚽ 승리 <b>${this.stats.wins}</b> · 통산골 <b>${this.stats.goals}</b></span>
      <span class="c-chip">🧤 GK챌린지 <b>${this.stats.bestGkChallengeScore}</b>PT · 연속선방 <b>${this.stats.bestSaveStreak}</b></span>
      <span class="c-chip">🎯 FK최고 <b>${this.stats.bestFkChallengeScore}</b>PT</span>
      <span class="c-chip">👨‍⚖️ 주심최고 <b>${refText}</b> (S등급 <b>${this.stats.sRankRefCount}</b>회)</span>
    `;
  }
}
