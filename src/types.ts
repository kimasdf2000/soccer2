import * as THREE from 'three';

export type WorldCupBallId =
  | 'trionda_26'
  | 'al_rihla'
  | 'telstar_18'
  | 'brazuca'
  | 'jabulani'
  | 'fevernova';

export interface WorldCupBallConfig {
  id: WorldCupBallId;
  name: string;
  year: number;
  host: string;
  subtitle: string;
  curveFactor: number;
  speedFactor: number;
  knuckleFactor: number;
  accentColor: string;
}

export interface StarPlayerProfile {
  num: number;
  name: string;
  role: 'GK' | 'DF' | 'MF' | 'FW';
  speedStat: number;   // 0.85 ~ 1.18
  shootStat: number;   // 0.85 ~ 1.20
  curveStat: number;   // 0.85 ~ 1.25
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  flag: string;
  primaryColor: number;
  secondaryColor: number;
  shortsColor: number;
  gkColor: number;
  uiHex: string;
  roster: StarPlayerProfile[];
  bench: StarPlayerProfile[];
}

export type GameMode =
  | 'EXHIBITION'
  | 'TOURNAMENT'
  | 'PENALTY_SHOOTOUT'
  | 'FREE_KICK_CHALLENGE'
  | 'GK_SAVE_CHALLENGE';

export type DifficultyLevel = 'EASY' | 'NORMAL' | 'HARD' | 'LEGEND';

export type UserPlayRole = 'PLAYER' | 'GOALKEEPER' | 'REFEREE';

export type WeatherCondition = 'NIGHT_CLEAR' | 'DAY_SUNNY' | 'RAIN' | 'SNOW' | 'WINDY';

export type FormationPreset = 'BALANCED_433' | 'COUNTER_442' | 'ATTACK_343';

export type ControllerSlot = 'NONE' | 'P1' | 'P2';

export type CoopPlayMode =
  | 'SOLO'
  | 'LOCAL_COOP'
  | 'LOCAL_VS'
  | 'LOCAL_GK_COOP'
  | 'ONLINE_COOP'
  | 'ONLINE_VS';

export type TacticalStance = 'ATTACK' | 'BALANCED' | 'DEFEND';

export type PassType = 'NONE' | 'GROUND' | 'LOFTED';

export type HeaderStyle = 'JUMP' | 'DIVING';

export type MatchState =
  | 'KICKOFF'
  | 'PLAYING'
  | 'VAR_REVIEW'
  | 'REF_VAR_DECISION'
  | 'FOUL_CINEMATIC'
  | 'FREE_KICK_SETUP'
  | 'FREE_KICK_PLAY'
  | 'PENALTY_SETUP'
  | 'PENALTY_PLAY'
  | 'CORNER_KICK_SETUP'
  | 'THROW_IN_SETUP'
  | 'GOAL_CELEBRATION'
  | 'REPLAY_PLAYBACK'
  | 'HALF_TIME'
  | 'FULL_TIME'
  | 'TROPHY_CELEBRATION';

export type CameraMode = 'BROADCAST' | 'THIRD_PERSON' | 'WIDE' | 'GK_BEHIND' | 'REF_FOLLOW';

export type CardType = 'NONE' | 'YELLOW' | 'SECOND_YELLOW_RED' | 'DIRECT_RED';

export type RefIncidentKind = 'FOUL' | 'SIMULATION' | 'OFFSIDE' | 'HANDBALL';

export type VarCameraAngle = 'SIDE' | 'GOAL_LINE' | 'OVERHEAD';

export interface RefereeCallLogItem {
  minuteLabel: string;
  description: string;
  isCorrect: boolean;
  ratingDelta: number;
}

export interface PendingRefIncident {
  id: number;
  kind: RefIncidentKind;
  offenderId: string;
  offenderTeam: 'HOME' | 'AWAY';
  victimId: string;
  position: THREE.Vector3;
  isPenaltyBox: boolean;
  recommendedCard: CardType;
  advantageRecommended: boolean;
  summaryKo: string;
  varClueKo: string;
  timeRemaining: number;
  maxTime: number;
  offsideLineX?: number;
  varReviewed: boolean;
}

export interface FoulDecision {
  offenderId: string;
  offenderTeam: 'HOME' | 'AWAY';
  victimId: string;
  foulPosition: THREE.Vector3;
  isPenaltyBox: boolean;
  cardType: CardType;
  reasonKo: string;
  severity: number;
  useVarCheck?: boolean;
}

export interface MatchSettings {
  homeTeamId: string;
  awayTeamId: string;
  teamSize: 5 | 7 | 11;
  ballId: WorldCupBallId;
  halfDurationSec: number;
  gameMode: GameMode;
  difficulty?: DifficultyLevel;
  coopMode?: CoopPlayMode;
  playRole?: UserPlayRole;
  weather?: WeatherCondition;
  formation?: FormationPreset;
  acePlayerLock?: boolean;
  handballRule?: boolean;
}

export interface ReplayActorSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  facing: number;
  rotX: number;
  kickTimer: number;
  slideTimer: number;
  diveTimer: number;
  diveDirZ: number;
  headerTimer: number;
  headerType: HeaderStyle;
}

export interface ReplayFrame {
  ballPos: THREE.Vector3;
  ballQuat: THREE.Quaternion;
  actors: ReplayActorSnapshot[];
  refPos: THREE.Vector3;
  refFacing: number;
}
